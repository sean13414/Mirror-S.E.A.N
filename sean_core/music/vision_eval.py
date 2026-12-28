"""Visual posture/hand-tracking evaluation with strict uncertainty guards."""

from typing import Literal

from pydantic import BaseModel, Field

from sean_core.music.lessons import MusicLessonSpec

LightingQuality = Literal["unknown", "too_dark", "good", "overexposed"]


class VisualAttemptSummary(BaseModel):
    """Structured non-recording visual summary computed locally in browser."""

    lesson_id: str
    camera_active: bool = False
    landmarks_available: bool = False
    hands_detected_ratio: float = Field(default=0.0, ge=0.0, le=1.0)
    avg_hands_count: float = Field(default=0.0, ge=0.0, le=2.0)
    in_guide_ratio: float = Field(default=0.0, ge=0.0, le=1.0)
    brightness: float = Field(default=0.0, ge=0.0, le=255.0)
    lighting_quality: LightingQuality = "unknown"
    fretting_hand_visible: bool = False
    strumming_motion_level: float = Field(default=0.0, ge=0.0, le=1.0)
    finger_arch_ratio: float | None = Field(default=None, ge=0.0, le=1.0)
    left_hand_visible: bool = False
    right_hand_visible: bool = False
    occlusion_suspected: bool = False
    visual_confidence: float = Field(default=0.0, ge=0.0, le=1.0)


class VisualEvaluationResult(BaseModel):
    """Conservative camera evaluation that never invents invisible finger positions."""

    lesson_id: str
    status: Literal["usable", "posture_issue", "uncertain"]
    confidence: float
    camera_quality_note: str
    posture_observations: list[str] = Field(default_factory=list)
    uncertain_notes: list[str] = Field(default_factory=list)
    guidance_message: str


def evaluate_visual_attempt(
    lesson: MusicLessonSpec,
    summary: VisualAttemptSummary,
) -> VisualEvaluationResult:
    """Assess hand visibility, framing, lighting, and coarse posture conservatively."""
    if not summary.camera_active:
        return VisualEvaluationResult(
            lesson_id=lesson.id,
            status="uncertain",
            confidence=0.0,
            camera_quality_note="Camera was off.",
            uncertain_notes=["Camera was disabled during this attempt."],
            guidance_message="Camera was off, so I evaluated audio only.",
        )

    if summary.lighting_quality == "too_dark" or (
        summary.brightness > 0 and summary.brightness < 42
    ):
        return VisualEvaluationResult(
            lesson_id=lesson.id,
            status="uncertain",
            confidence=0.15,
            camera_quality_note="Lighting was too dim to see your hand clearly.",
            uncertain_notes=["Low frame brightness prevents reliable finger visibility."],
            guidance_message=(
                "The camera view looked pretty dark, so I can't tell your finger posture safely. "
                "Add a little front light and try again!"
            ),
        )

    if summary.lighting_quality == "overexposed" or summary.brightness > 235:
        return VisualEvaluationResult(
            lesson_id=lesson.id,
            status="uncertain",
            confidence=0.2,
            camera_quality_note="Bright backlight/glare washed out hand details.",
            uncertain_notes=["Overexposed video hides finger edges."],
            guidance_message=(
                "Camera glare washed out your hand—angle slightly away from the bright window/lamp."
            ),
        )

    if (
        not summary.landmarks_available
        or summary.hands_detected_ratio < 0.25
        or summary.occlusion_suspected
        or summary.visual_confidence < 0.35
    ):
        reasons: list[str] = []
        if not summary.landmarks_available:
            reasons.append("Hand-landmark tracking was unavailable (framing & motion check only).")
        elif summary.occlusion_suspected or summary.hands_detected_ratio < 0.25:
            reasons.append("Hand left the camera view or was partially blocked by the instrument.")
        else:
            reasons.append("Camera angle or motion blur made finger tracking uncertain.")
        return VisualEvaluationResult(
            lesson_id=lesson.id,
            status="uncertain",
            confidence=round(min(0.35, summary.visual_confidence), 2),
            camera_quality_note=reasons[0],
            uncertain_notes=reasons,
            guidance_message=(
                f"I couldn't clearly track exact finger posture ({reasons[0].rstrip('.')}). "
                "Tilt the camera slightly down toward the "
                + ("neck & strumming hand" if lesson.instrument == "guitar" else "keys & hands")
                + " inside the guide box."
            ),
        )

    posture_notes: list[str] = []
    uncertain: list[str] = []
    has_issue = False

    if summary.in_guide_ratio < 0.55:
        has_issue = True
        posture_notes.append(
            "Your hands drifted near the edge of the guide box—scoot slightly back so both "
            "stay centered."
        )

    if lesson.instrument == "guitar":
        if not summary.fretting_hand_visible:
            uncertain.append("Fretting hand wasn't clearly visible in the neck zone.")
        elif (
            summary.finger_arch_ratio is not None
            and summary.finger_arch_ratio < 0.32
            and ("chord" in lesson.id or "finger" in lesson.id or "barre" in lesson.id)
        ):
            has_issue = True
            posture_notes.append(
                "Fretting fingers looked slightly flat—arch your knuckles more so neighbouring "
                "strings don't get muted."
            )
        if "strum" in lesson.id and summary.strumming_motion_level < 0.06:
            uncertain.append("Strumming-zone movement looked faint from this angle.")
        uncertain.append("Exact fret number cannot be confirmed from 2D camera alone; audio rules.")
    else:
        needs_two_hands = "coordination" in lesson.id or "improv" in lesson.id
        if needs_two_hands and not (summary.left_hand_visible and summary.right_hand_visible):
            has_issue = True
            posture_notes.append(
                "Only one hand stayed inside frame—widen the angle slightly so both left and "
                "right hands sit over the keyboard."
            )
        if summary.finger_arch_ratio is not None and summary.finger_arch_ratio < 0.3:
            has_issue = True
            posture_notes.append(
                "Fingers looked a bit stiff/flat—keep a relaxed curved 'bubble' hand shape."
            )
        uncertain.append("Exact pressed piano key is judged by audio, not 2D camera pixels.")

    if has_issue:
        return VisualEvaluationResult(
            lesson_id=lesson.id,
            status="posture_issue",
            confidence=round(summary.visual_confidence, 2),
            camera_quality_note="Hands visible inside guide.",
            posture_observations=posture_notes,
            uncertain_notes=uncertain,
            guidance_message=" ".join(posture_notes[:2]),
        )

    return VisualEvaluationResult(
        lesson_id=lesson.id,
        status="usable",
        confidence=round(summary.visual_confidence, 2),
        camera_quality_note="Good lighting and framing.",
        posture_observations=["Hands stayed framed cleanly with natural curved posture."],
        uncertain_notes=uncertain,
        guidance_message="Posture and framing looked comfortable and well inside the camera guide!",
    )
