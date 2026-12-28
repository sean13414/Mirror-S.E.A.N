"""S.E.A.N. Music Helper module — progressive Guitar & Piano lessons."""

from sean_core.music.audio_eval import (
    AudioAttemptSummary,
    AudioEvaluationResult,
    analyze_pcm_window,
    evaluate_audio_attempt,
    normalize_pitch_class,
)
from sean_core.music.feedback import (
    CombinedAttemptFeedback,
    CombinedAttemptRequest,
    evaluate_combined_attempt,
    get_next_lesson,
)
from sean_core.music.lessons import (
    INSTRUMENT_OVERVIEW,
    InstrumentKind,
    MusicLessonSpec,
    SkillLevel,
    get_lesson,
    list_lessons,
)
from sean_core.music.session import (
    MusicTeachResponse,
    PracticeEvent,
    PracticeState,
    build_deterministic_teaching_line,
    generate_teaching_line,
    transition_practice_state,
)
from sean_core.music.vision_eval import (
    LightingQuality,
    VisualAttemptSummary,
    VisualEvaluationResult,
    evaluate_visual_attempt,
)

__all__ = [
    "AudioAttemptSummary",
    "AudioEvaluationResult",
    "CombinedAttemptFeedback",
    "CombinedAttemptRequest",
    "INSTRUMENT_OVERVIEW",
    "InstrumentKind",
    "LightingQuality",
    "MusicLessonSpec",
    "MusicTeachResponse",
    "PracticeEvent",
    "PracticeState",
    "SkillLevel",
    "VisualAttemptSummary",
    "VisualEvaluationResult",
    "analyze_pcm_window",
    "build_deterministic_teaching_line",
    "evaluate_audio_attempt",
    "evaluate_combined_attempt",
    "evaluate_visual_attempt",
    "generate_teaching_line",
    "get_lesson",
    "get_next_lesson",
    "list_lessons",
    "normalize_pitch_class",
    "transition_practice_state",
]
