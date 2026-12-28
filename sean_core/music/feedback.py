"""Combined Audio + Visual Exercise Evaluation & S.E.A.N. Feedback Generator (Phase 5)."""

from typing import Literal

from pydantic import BaseModel, Field

from sean_core.llm.base import ChatMessage, LLMProvider, LLMProviderError
from sean_core.music.audio_eval import (
    AudioAttemptSummary,
    AudioEvaluationResult,
    evaluate_audio_attempt,
)
from sean_core.music.lessons import MusicLessonSpec, list_lessons
from sean_core.music.vision_eval import (
    VisualAttemptSummary,
    VisualEvaluationResult,
    evaluate_visual_attempt,
)


class CombinedAttemptRequest(BaseModel):
    """Combined audio and optional camera evidence from one practice attempt."""

    audio: AudioAttemptSummary
    visual: VisualAttemptSummary | None = None


class CombinedAttemptFeedback(BaseModel):
    """Unified after-attempt feedback combining audio, visual, and progression state."""

    lesson_id: str
    instrument: str
    overall_status: Literal["passed", "needs_work", "uncertain"]
    score: int = Field(default=0, ge=0, le=100)
    mastered_now: bool = False
    audio_result: AudioEvaluationResult
    visual_result: VisualEvaluationResult | None = None
    priority_improvements: list[str] = Field(default_factory=list)
    suggested_next_lesson_id: str | None = None
    feedback_message: str
    speech_text: str


def get_next_lesson(lesson: MusicLessonSpec) -> MusicLessonSpec | None:
    """Return the next ordered lesson for the same instrument, if any."""
    ordered = list_lessons(instrument=lesson.instrument)
    for idx, item in enumerate(ordered):
        if item.id == lesson.id and idx + 1 < len(ordered):
            return ordered[idx + 1]
    return None


_COMBINED_COACH_PROMPT = """\
You are S.E.A.N. coaching Sean right after he finished a music practice attempt.
Speak in S.E.A.N.'s natural, casual, supportive Personality 2.0 voice (2-3 crisp spoken sentences,
no lists or markdown). Strictly base your feedback ONLY on the verified observations below:
- Never pretend to hear notes/chords or see fingers that were marked uncertain or off.
- Give max 1-2 clear, honest fixes if needed, or genuine hype if he nailed it.
"""


async def evaluate_combined_attempt(
    lesson: MusicLessonSpec,
    request: CombinedAttemptRequest,
    *,
    llm: LLMProvider | None = None,
) -> CombinedAttemptFeedback:
    """Combine audio + optional camera evaluation into grounded S.E.A.N. coaching feedback."""
    audio_res = evaluate_audio_attempt(lesson, request.audio)
    visual_res: VisualEvaluationResult | None = None
    if request.visual is not None and request.visual.camera_active:
        visual_res = evaluate_visual_attempt(lesson, request.visual)

    priority_improvements: list[str] = []
    for issue in audio_res.confirmed_issues:
        if len(priority_improvements) < 2:
            priority_improvements.append(issue)
    if visual_res is not None and visual_res.status == "posture_issue":
        for obs in visual_res.posture_observations:
            if len(priority_improvements) < 2:
                priority_improvements.append(obs)

    # Calculate honest mastery & score (audio drives mastery; camera never blocks valid audio)
    if audio_res.status == "uncertain":
        overall_status: Literal["passed", "needs_work", "uncertain"] = "uncertain"
        score = int(round(audio_res.confidence * 45))
        mastered_now = False
    elif audio_res.status == "needs_work":
        overall_status = "needs_work"
        total_targets = max(1, len(lesson.target_notes))
        hit_ratio = len(audio_res.matched_notes) / total_targets
        score = max(25, min(74, int(round(35 + hit_ratio * 38))))
        mastered_now = False
    else:
        overall_status = "passed"
        base_score = 88 if audio_res.rhythm_note.startswith("Steady") else 82
        if visual_res is not None and visual_res.status == "posture_issue":
            base_score = max(76, base_score - 6)
        elif visual_res is not None and visual_res.status == "usable":
            base_score = min(98, base_score + 6)
        score = base_score
        mastered_now = True

    next_lesson = get_next_lesson(lesson) if mastered_now else None

    fallback_msg = audio_res.feedback_message
    if visual_res is not None:
        if visual_res.status == "posture_issue":
            fallback_msg = f"{fallback_msg} Also on camera: {visual_res.guidance_message}"
        elif visual_res.status == "usable" and overall_status == "passed":
            fallback_msg = f"{fallback_msg} Posture & framing looked solid too!"
        elif visual_res.status == "uncertain" and audio_res.status != "uncertain":
            fallback_msg = f"{fallback_msg} (Camera angle was unclear, so I scored from audio.)"

    final_msg = fallback_msg
    if llm is not None:
        facts = [
            f"Instrument: {lesson.instrument} | Lesson: {lesson.title}",
            f"Overall result: {overall_status} (score={score}/100)",
            f"Matched notes: {', '.join(audio_res.matched_notes) or 'none'}",
            f"Missing notes: {', '.join(audio_res.missing_notes) or 'none'}",
            f"Tuning note: {audio_res.tuning_note or 'n/a'}",
            f"Rhythm note: {audio_res.rhythm_note or 'n/a'}",
            f"Audio uncertain: {', '.join(audio_res.uncertain_notes) or 'none'}",
            f"Visual status: {visual_res.status if visual_res else 'camera_off'}",
            f"Priority improvements: {'; '.join(priority_improvements) or 'none'}",
        ]
        try:
            res = await llm.generate(
                [ChatMessage(role="user", content="\n".join(facts))],
                system_prompt=_COMBINED_COACH_PROMPT,
                temperature=0.55,
            )
            if res.text.strip():
                final_msg = res.text.strip()
        except LLMProviderError:
            final_msg = fallback_msg

    return CombinedAttemptFeedback(
        lesson_id=lesson.id,
        instrument=lesson.instrument,
        overall_status=overall_status,
        score=score,
        mastered_now=mastered_now,
        audio_result=audio_res,
        visual_result=visual_res,
        priority_improvements=priority_improvements,
        suggested_next_lesson_id=next_lesson.id if next_lesson else None,
        feedback_message=final_msg,
        speech_text=final_msg,
    )
