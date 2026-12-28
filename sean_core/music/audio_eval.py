"""Audio signal analysis helpers & grounded attempt evaluator for Music Helper."""

import math
from typing import Literal

import numpy as np
from pydantic import BaseModel, Field

from sean_core.music.lessons import MusicLessonSpec

_NOTE_NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
_ENHARMONICS = {"DB": "C#", "EB": "D#", "GB": "F#", "AB": "G#", "BB": "A#"}


def normalize_pitch_class(note: str) -> str:
    """Normalize note names like 'G3' or 'Bb2' into sharp pitch class 'G' / 'A#'."""
    cleaned = note.strip()
    if not cleaned:
        return ""
    while cleaned and (cleaned[-1].isdigit() or cleaned[-1] == "-"):
        cleaned = cleaned[:-1]
    upper = cleaned.upper()
    return _ENHARMONICS.get(upper, upper)


def _build_chord_templates() -> list[tuple[str, int, int, int, int | None]]:
    """Return (name, root_idx, third_idx, fifth_idx, clash_third_idx) for 24 triads + Cmaj7."""
    templates: list[tuple[str, int, int, int, int | None]] = []
    for r, root_name in enumerate(_NOTE_NAMES):
        templates.append((f"{root_name} major", r, (r + 4) % 12, (r + 7) % 12, (r + 3) % 12))
        minor_label = f"{root_name}m"
        templates.append((minor_label, r, (r + 3) % 12, (r + 7) % 12, (r + 4) % 12))
    return templates


_CHORD_TEMPLATES = _build_chord_templates()


def score_chroma_chord(
    chroma: list[float] | np.ndarray,
    *,
    bass_pc: str | None = None,
) -> tuple[str | None, float]:
    """Match a 12-bin pitch-class energy vector against all 24 major/minor triads + Cmaj7."""
    vec = np.asarray(chroma, dtype=np.float64)
    norm = float(np.linalg.norm(vec))
    if vec.size != 12 or norm < 1e-8:
        return None, 0.0
    unit = vec / norm

    best_name: str | None = None
    best_score = 0.0
    bass_idx = _NOTE_NAMES.index(bass_pc) if bass_pc in _NOTE_NAMES else -1

    for name, r, t3, f5, clash in _CHORD_TEMPLATES:
        # Must clearly hear root, 3rd, AND 5th (stops single open strings like E2 triggering chords)
        if unit[r] < 0.26 or unit[t3] < 0.16 or unit[f5] < 0.16:
            continue
        score = float(unit[r] * 1.0 + unit[t3] * 0.92 + unit[f5] * 0.78)
        if clash is not None:
            score -= float(unit[clash] * 0.48)
        if bass_idx == r:
            score += 0.22
        if score > best_score:
            best_score = score
            best_name = name

    # Check Cmaj7 (C, E, G, B) explicitly when all 4 tones ring cleanly
    if unit[0] >= 0.22 and unit[4] >= 0.15 and unit[7] >= 0.15 and unit[11] >= 0.16:
        cmaj7_score = float(unit[0] + unit[4] * 0.85 + unit[7] * 0.75 + unit[11] * 0.7)
        if bass_idx == 0:
            cmaj7_score += 0.2
        if cmaj7_score > best_score:
            best_score = cmaj7_score
            best_name = "Cmaj7"

    if best_name is None:
        return None, 0.0
    conf = round(max(0.0, min(1.0, best_score / 2.2)), 2)
    return best_name, conf


def analyze_pcm_window(
    samples: np.ndarray,
    sample_rate: int = 44100,
) -> dict[str, object]:
    """Extract active pitch classes, fundamental Hz, and chord from mono PCM via compressed HPCP."""
    arr = np.asarray(samples, dtype=np.float64)
    if arr.size < 256 or sample_rate <= 0:
        return {"rms": 0.0, "pitch_classes": [], "fundamental_hz": None, "chord": None}

    rms = float(np.sqrt(np.mean(arr * arr)))
    if rms < 1e-4:
        return {"rms": rms, "pitch_classes": [], "fundamental_hz": None, "chord": None}

    windowed = arr * np.hanning(arr.size)
    n_fft = max(arr.size, 16384)
    spectrum = np.abs(np.fft.rfft(windowed, n=n_fft))
    freqs = np.fft.rfftfreq(n_fft, d=1.0 / sample_rate)

    band_mask = (freqs >= 68.0) & (freqs <= 1650.0)
    band_spec = spectrum[band_mask]
    band_freqs = freqs[band_mask]
    if band_spec.size == 0 or float(np.max(band_spec)) <= 0.0:
        return {"rms": rms, "pitch_classes": [], "fundamental_hz": None, "chord": None}

    compressed = np.sqrt(band_spec)
    peak_comp = float(np.max(compressed))
    noise_gate = max(peak_comp * 0.14, float(np.median(compressed)) * 2.2)

    chroma = np.zeros(12, dtype=np.float64)
    for idx in range(1, compressed.size - 1):
        val = float(compressed[idx])
        if val >= noise_gate and val >= compressed[idx - 1] and val >= compressed[idx + 1]:
            f = float(band_freqs[idx])
            midi_exact = 69.0 + 12.0 * math.log2(f / 440.0)
            midi_near = round(midi_exact)
            weight = (val / peak_comp) * max(0.2, 1.0 - abs(midi_exact - midi_near) * 1.4)
            chroma[midi_near % 12] += weight

    chroma_norm = float(np.linalg.norm(chroma))
    unit = chroma / chroma_norm if chroma_norm > 1e-8 else chroma
    ranked = sorted(
        ((_NOTE_NAMES[i], float(unit[i])) for i in range(12) if unit[i] >= 0.17),
        key=lambda item: (-item[1], item[0]),
    )

    fund_idx = int(np.argmax(band_spec))
    fundamental_hz = round(float(band_freqs[fund_idx]), 2)
    bass_midi = round(69.0 + 12.0 * math.log2(fundamental_hz / 440.0))
    bass_pc = _NOTE_NAMES[bass_midi % 12]
    chord, chord_conf = score_chroma_chord(unit, bass_pc=bass_pc)

    return {
        "rms": round(rms, 5),
        "pitch_classes": [pc for pc, _ in ranked[:6]],
        "fundamental_hz": fundamental_hz,
        "chord": chord,
        "chord_confidence": chord_conf,
    }


class AudioAttemptSummary(BaseModel):
    """Compact structured metrics from browser Web Audio mic analysis."""

    lesson_id: str
    mic_active: bool = True
    duration_ms: float = Field(default=0.0, ge=0.0)
    peak_rms: float = Field(default=0.0, ge=0.0)
    mean_snr_db: float = 0.0
    clarity_confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    detected_pitch_classes: list[str] = Field(default_factory=list)
    dominant_notes: list[str] = Field(default_factory=list)
    detected_chord: str | None = None
    chord_confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    avg_cents_offset: float | None = None
    onset_count: int = Field(default=0, ge=0)
    rhythm_consistency: float | None = Field(default=None, ge=0.0, le=1.0)
    avg_note_duration_ms: float | None = None
    suspected_noise_or_buzz: bool = False


class AudioEvaluationResult(BaseModel):
    """Evidence-grounded audio coaching evaluation (separating confirmed vs uncertain)."""

    lesson_id: str
    status: Literal["passed", "needs_work", "uncertain"]
    confidence: float
    matched_notes: list[str] = Field(default_factory=list)
    missing_notes: list[str] = Field(default_factory=list)
    extra_notes: list[str] = Field(default_factory=list)
    tuning_note: str = ""
    rhythm_note: str = ""
    confirmed_issues: list[str] = Field(default_factory=list)
    uncertain_notes: list[str] = Field(default_factory=list)
    feedback_message: str


def evaluate_audio_attempt(
    lesson: MusicLessonSpec,
    summary: AudioAttemptSummary,
) -> AudioEvaluationResult:
    """Evaluate mic observations conservatively; never invent errors when signal is unclear."""
    if not summary.mic_active:
        return AudioEvaluationResult(
            lesson_id=lesson.id,
            status="uncertain",
            confidence=0.0,
            uncertain_notes=["Microphone was off during this attempt."],
            feedback_message=(
                "You kept the mic off for that try, so I couldn't hear it directly—if you want me "
                "to listen to your notes, timing, and tuning, toggle Enable Mic before trying!"
            ),
        )

    detected_pcs = [
        pc
        for pc in dict.fromkeys(
            normalize_pitch_class(n) for n in summary.detected_pitch_classes
        )
        if pc
    ]

    if (
        summary.peak_rms < 0.008
        or summary.clarity_confidence < 0.28
        or summary.mean_snr_db < 3.5
        or not detected_pcs
    ):
        uncertain_reasons = [
            "Audio signal was too quiet, brief, or noisy to identify notes reliably."
        ]
        if summary.suspected_noise_or_buzz:
            uncertain_reasons.append("Room background noise masked the string/key decay.")
        return AudioEvaluationResult(
            lesson_id=lesson.id,
            status="uncertain",
            confidence=round(min(0.4, summary.clarity_confidence), 2),
            uncertain_notes=uncertain_reasons,
            feedback_message=(
                "Wait—I couldn't hear that clearly enough to judge fairly (too quiet or room "
                "noise got in the way). Move a tiny bit closer to the mic and try once more!"
            ),
        )

    target_pcs = [
        pc for pc in dict.fromkeys(normalize_pitch_class(n) for n in lesson.target_notes) if pc
    ]
    detected_set = set(detected_pcs)
    target_set = set(target_pcs)

    matched = [pc for pc in target_pcs if pc in detected_set]
    missing = [pc for pc in target_pcs if pc not in detected_set]
    extra = [pc for pc in detected_pcs if target_set and pc not in target_set]

    confirmed_issues: list[str] = []
    uncertain_notes: list[str] = []

    tuning_note = ""
    if summary.avg_cents_offset is not None and abs(summary.avg_cents_offset) >= 18:
        direction = "sharp" if summary.avg_cents_offset > 0 else "flat"
        tuning_note = (
            f"Pitch drifted slightly {direction} (~{abs(summary.avg_cents_offset):.0f} cents)."
        )
        confirmed_issues.append(tuning_note)
    elif summary.avg_cents_offset is not None:
        tuning_note = f"Tuning looked solid ({summary.avg_cents_offset:+.0f} cents)."

    rhythm_note = ""
    if summary.rhythm_consistency is not None and summary.onset_count >= 3:
        if summary.rhythm_consistency < 0.58:
            rhythm_note = "Beat spacing jumped around a bit between hits."
            confirmed_issues.append(rhythm_note)
        elif summary.rhythm_consistency >= 0.78:
            rhythm_note = "Steady rhythmic spacing!"

    if missing:
        if len(matched) > 0 and lesson.expected_chord:
            confirmed_issues.append(
                f"Chord tone(s) {', '.join(missing)} didn't ring clearly (might be muted or light)."
            )
        else:
            confirmed_issues.append(f"Missed target note(s): {', '.join(missing)}.")

    if summary.suspected_noise_or_buzz and len(confirmed_issues) < 2:
        uncertain_notes.append(
            "Possible string buzz or background hum—double-check finger pressure near the fret."
        )

    coverage = (len(matched) / len(target_pcs)) if target_pcs else 1.0
    passed = coverage >= 0.67 and len(confirmed_issues) == 0
    if coverage >= 0.99 and len(confirmed_issues) == 0:
        status: Literal["passed", "needs_work", "uncertain"] = "passed"
        msg = (
            f"Nice!! I picked up {', '.join(matched)} clearly"
            + (f" ({rhythm_note.lower()})" if rhythm_note else "")
            + ". Ready for the next step whenever you are!"
        )
    elif passed:
        status = "passed"
        msg = (
            f"Good take! Heard {', '.join(matched)} cleanly"
            + (f", and {tuning_note.lower()}" if tuning_note else ".")
            + " Wanna polish one more rep or move on?"
        )
    else:
        status = "needs_work"
        heard_str = ", ".join(detected_pcs[:4])
        top_fix = (
            confirmed_issues[0] if confirmed_issues else "Let's tighten up those target tones."
        )
        msg = (
            f"Gotcha—I heard {heard_str}. {top_fix}"
            + (f" {uncertain_notes[0]}" if uncertain_notes and not confirmed_issues else "")
        )

    return AudioEvaluationResult(
        lesson_id=lesson.id,
        status=status,
        confidence=round(float(summary.clarity_confidence), 2),
        matched_notes=matched,
        missing_notes=missing,
        extra_notes=extra,
        tuning_note=tuning_note,
        rhythm_note=rhythm_note,
        confirmed_issues=confirmed_issues,
        uncertain_notes=uncertain_notes,
        feedback_message=msg,
    )
