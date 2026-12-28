"""9-state Music Helper practice workflow & S.E.A.N.-voiced teaching helpers."""

from typing import Literal

from pydantic import BaseModel

from sean_core.llm.base import ChatMessage, LLMProvider, LLMProviderError
from sean_core.music.lessons import MusicLessonSpec

PracticeState = Literal[
    "LESSON_INTRODUCTION",
    "EXPLANATION",
    "DEMONSTRATION",
    "READY_TO_PRACTISE",
    "ATTEMPT_IN_PROGRESS",
    "ATTEMPT_COMPLETED",
    "ANALYSING",
    "FEEDBACK",
    "RETRY_OR_CONTINUE",
]

PracticeEvent = Literal[
    "select_lesson",
    "explain",
    "demonstrate",
    "prepare",
    "start_attempt",
    "finish_attempt",
    "begin_analysis",
    "deliver_feedback",
    "retry",
    "continue_next",
]

_TRANSITIONS: dict[PracticeState, dict[PracticeEvent, PracticeState]] = {
    "LESSON_INTRODUCTION": {
        "explain": "EXPLANATION",
        "demonstrate": "DEMONSTRATION",
        "prepare": "READY_TO_PRACTISE",
    },
    "EXPLANATION": {
        "explain": "EXPLANATION",
        "demonstrate": "DEMONSTRATION",
        "prepare": "READY_TO_PRACTISE",
        "start_attempt": "ATTEMPT_IN_PROGRESS",
    },
    "DEMONSTRATION": {
        "demonstrate": "DEMONSTRATION",
        "explain": "EXPLANATION",
        "prepare": "READY_TO_PRACTISE",
        "start_attempt": "ATTEMPT_IN_PROGRESS",
    },
    "READY_TO_PRACTISE": {
        "start_attempt": "ATTEMPT_IN_PROGRESS",
        "demonstrate": "DEMONSTRATION",
        "explain": "EXPLANATION",
    },
    "ATTEMPT_IN_PROGRESS": {
        "finish_attempt": "ATTEMPT_COMPLETED",
        "retry": "READY_TO_PRACTISE",
    },
    "ATTEMPT_COMPLETED": {
        "begin_analysis": "ANALYSING",
        "retry": "READY_TO_PRACTISE",
    },
    "ANALYSING": {
        "deliver_feedback": "FEEDBACK",
    },
    "FEEDBACK": {
        "retry": "READY_TO_PRACTISE",
        "explain": "EXPLANATION",
        "demonstrate": "DEMONSTRATION",
        "continue_next": "RETRY_OR_CONTINUE",
    },
    "RETRY_OR_CONTINUE": {
        "select_lesson": "LESSON_INTRODUCTION",
        "retry": "READY_TO_PRACTISE",
    },
}


def transition_practice_state(current: PracticeState, event: PracticeEvent) -> PracticeState:
    """Advance the practice workflow cleanly according to valid state transitions."""
    if event == "select_lesson":
        return "LESSON_INTRODUCTION"
    allowed = _TRANSITIONS.get(current, {})
    if event not in allowed:
        raise ValueError(f"Cannot handle event '{event}' while in state '{current}'.")
    return allowed[event]


class MusicTeachResponse(BaseModel):
    """Structured coaching line returned for a lesson step."""

    lesson_id: str
    stage: str
    message: str
    speech_text: str


def build_deterministic_teaching_line(lesson: MusicLessonSpec, stage: str) -> str:
    """Return S.E.A.N.'s grounded, natural-sounding teaching line for a lesson stage."""
    steps = " ".join(lesson.demonstration_steps)
    focus = "; ".join(lesson.focus_points[:2])

    if stage == "introduction":
        return (
            f"Okay dude, let's tackle {lesson.title}! {lesson.intro_prompt} "
            "Hit Explain or Show Demo whenever you're ready."
        )
    if stage == "explanation":
        target_note_hint = (
            f" Keep an ear out for: {', '.join(lesson.target_notes)}."
            if lesson.target_notes
            else ""
        )
        return (
            f"Here's the game plan for {lesson.title}: {focus}.{target_note_hint} "
            "Check the diagram—you can tap any string or key to hear it, then tell me when you "
            "want to hear the demo!"
        )
    if stage == "demonstration":
        demo_note = steps or lesson.summary
        return (
            f"Watch the highlighted shapes and listen closely! {demo_note} "
            "When that clicks, hit Start Practice and give it a shot."
        )
    if stage == "practice_prompt":
        return f"Alright, now it's your turn! {lesson.practice_instruction} Take your time!"
    if stage == "attempt_placeholder":
        return (
            "Nice—you finished the attempt cleanly! Real microphone & camera analysis arrive "
            "in Phases 3 and 4, so right now double-check the diagram tones if anything sounded "
            "off, then hit Retry or move to the next lesson!"
        )
    return lesson.intro_prompt


_MUSIC_TEACH_PROMPT = """\
You are S.E.A.N. coaching Sean on music (Guitar/Piano). Keep S.E.A.N.'s natural, casual,
expressive Personality 2.0 voice — friendly and direct, NEVER like a stiff music textbook.
Write 2-3 punchy spoken sentences (no markdown bullets, no lists) for the requested stage.
Only reference actual details in the lesson info provided.
"""


async def generate_teaching_line(
    lesson: MusicLessonSpec,
    stage: str,
    *,
    llm: LLMProvider | None = None,
    question: str = "",
) -> MusicTeachResponse:
    """Produce a conversational S.E.A.N. explanation, optionally using LLM rephrasing."""
    fallback = build_deterministic_teaching_line(lesson, stage)
    text = fallback

    if llm is not None and (question.strip() or stage == "re_explain"):
        prompt = (
            f"Instrument: {lesson.instrument}\n"
            f"Lesson: {lesson.title} ({lesson.level})\n"
            f"Focus points: {', '.join(lesson.focus_points)}\n"
            f"Demo steps: {', '.join(lesson.demonstration_steps)}\n"
            f"Practice target: {lesson.practice_instruction}\n"
            f"Stage: {stage}\n"
            f"Learner question: {question.strip() or 'Explain it simply one more way.'}"
        )
        try:
            res = await llm.generate(
                [ChatMessage(role="user", content=prompt)],
                system_prompt=_MUSIC_TEACH_PROMPT,
                temperature=0.65,
            )
            if res.text.strip():
                text = res.text.strip()
        except LLMProviderError:
            text = fallback

    return MusicTeachResponse(
        lesson_id=lesson.id,
        stage=stage,
        message=text,
        speech_text=text,
    )
