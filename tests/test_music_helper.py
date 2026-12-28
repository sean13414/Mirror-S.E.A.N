"""Phase 1 & 2 tests for S.E.A.N. Music Helper curriculum, UI, diagrams & state workflow."""

import asyncio
from collections.abc import AsyncIterator
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from config.settings import Settings
from interfaces.web.app import create_app
from sean_core.llm import ChatMessage, LLMProvider, LLMResponse
from sean_core.memory import MemoryRetriever, MemoryStore
from sean_core.music import (
    INSTRUMENT_OVERVIEW,
    AudioAttemptSummary,
    VisualAttemptSummary,
    analyze_pcm_window,
    evaluate_audio_attempt,
    evaluate_visual_attempt,
    generate_teaching_line,
    get_lesson,
    list_lessons,
    transition_practice_state,
)
from sean_core.orchestrator import SeanOrchestrator


class _DummyLLM(LLMProvider):
    @property
    def provider_name(self) -> str:
        return "stub"

    @property
    def model_name(self) -> str:
        return "stub-music"

    async def generate(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> LLMResponse:
        return LLMResponse(text="ok", model=self.model_name, provider=self.provider_name)

    async def stream(
        self,
        messages: list[ChatMessage],
        *,
        system_prompt: str | None = None,
        temperature: float = 0.7,
    ) -> AsyncIterator[str]:
        yield "ok"


def _build_client(tmp_path: Path) -> TestClient:
    store = MemoryStore(tmp_path / "music_phase1.db")
    retriever = MemoryRetriever(store)
    orch = SeanOrchestrator(_DummyLLM(), memory_store=store, retriever=retriever)
    settings = Settings(_env_file=None, data_dir=tmp_path)
    return TestClient(
        create_app(
            settings=settings,
            orchestrator=orch,
            memory_store=store,
            retriever=retriever,
        )
    )


def test_curriculum_has_progressive_guitar_and_piano_lessons() -> None:
    assert set(INSTRUMENT_OVERVIEW) == {"guitar", "piano"}
    seen_ids: set[str] = set()

    for instrument in ("guitar", "piano"):
        for level in ("beginner", "intermediate", "advanced"):
            lessons = list_lessons(instrument=instrument, level=level)
            assert len(lessons) >= 2, f"Missing lessons for {instrument} {level}"
            orders = [lesson.order for lesson in lessons]
            assert orders == list(range(1, len(lessons) + 1))
            for lesson in lessons:
                assert lesson.id not in seen_ids
                seen_ids.add(lesson.id)

    g_chord = get_lesson("guitar-beg-open-chords")
    assert g_chord is not None
    assert g_chord.expected_chord == "G major"
    assert get_lesson("unknown-lesson") is None


def test_music_curriculum_api_and_phase1_ui_shell(tmp_path: Path) -> None:
    client = _build_client(tmp_path)

    full = client.get("/api/music/curriculum")
    assert full.status_code == 200
    payload = full.json()
    assert set(payload["instruments"]) == {"guitar", "piano"}
    assert len(payload["lessons"]) >= 16

    piano_int = client.get(
        "/api/music/curriculum",
        params={"instrument": "piano", "level": "intermediate"},
    )
    assert piano_int.status_code == 200
    assert all(
        item["instrument"] == "piano" and item["level"] == "intermediate"
        for item in piano_int.json()["lessons"]
    )

    detail = client.get("/api/music/lessons/guitar-beg-open-chords")
    assert detail.status_code == 200
    assert "G major" in (detail.json()["expected_chord"] or "")
    assert client.get("/api/music/lessons/missing-id").status_code == 404

    page = client.get("/")
    assert page.status_code == 200
    assert 'data-nav="music"' in page.text
    assert 'id="view-music"' in page.text
    assert 'id="music-card-guitar"' in page.text
    assert 'id="music-card-piano"' in page.text
    assert 'id="music-back-btn"' in page.text
    assert "/static/music_helper.js" in page.text

    js_res = client.get("/static/music_helper.js")
    assert js_res.status_code == 200
    assert "selectInstrument" in js_res.text
    assert "backToInstruments" in js_res.text
    assert "onLeave" in js_res.text

    assert 'id="music-avatar-host"' in page.text
    assert 'id="music-diagram-host"' in page.text
    assert 'id="music-guitar-tone-wrap"' in page.text
    assert 'id="music-btn-finish"' in page.text
    assert "/static/music_diagrams.js" in page.text

    diag_js = client.get("/static/music_diagrams.js")
    assert diag_js.status_code == 200
    assert "renderGuitarDiagram" in diag_js.text
    assert "renderPianoDiagram" in diag_js.text
    assert "playKarplusStrongGuitar" in diag_js.text
    assert "playAcousticPiano" in diag_js.text
    assert "playSampledNote" in diag_js.text
    assert "setGuitarTone" in diag_js.text

    assert client.get("/static/samples/guitar-acoustic/E2.mp3").status_code == 200
    assert client.get("/static/samples/guitar-electric/E2.mp3").status_code == 200
    assert client.get("/static/samples/piano/C4.mp3").status_code == 200
    assert 'id="music-mic-toggle-btn"' in page.text
    assert 'id="music-cam-toggle-btn"' in page.text
    assert 'id="music-cam-canvas"' in page.text
    assert 'id="music-progress-toggle-btn"' in page.text
    assert 'id="music-progress-panel"' in page.text
    assert 'id="music-goal-form"' in page.text
    assert "/static/music_audio.js" in page.text
    assert "/static/music_vision.js" in page.text

    audio_js = client.get("/static/music_audio.js")
    assert audio_js.status_code == 200
    assert "extractPolyphonicChroma" in audio_js.text
    assert "detectPitchYIN" in audio_js.text
    assert "scoreBestChord" in audio_js.text
    assert "disableMic" in audio_js.text

    vision_js = client.get("/static/music_vision.js")
    assert vision_js.status_code == 200
    assert "drawPositioningGuide" in vision_js.text
    assert "disableCamera" in vision_js.text


def test_practice_state_machine_and_teach_endpoint(tmp_path: Path) -> None:
    state = "LESSON_INTRODUCTION"
    state = transition_practice_state(state, "explain")
    assert state == "EXPLANATION"
    state = transition_practice_state(state, "demonstrate")
    assert state == "DEMONSTRATION"
    state = transition_practice_state(state, "prepare")
    assert state == "READY_TO_PRACTISE"
    state = transition_practice_state(state, "start_attempt")
    assert state == "ATTEMPT_IN_PROGRESS"

    # Attempting to skip straight to feedback without finishing attempt must raise
    with pytest.raises(ValueError, match="Cannot handle"):
        transition_practice_state(state, "deliver_feedback")

    state = transition_practice_state(state, "finish_attempt")
    state = transition_practice_state(state, "begin_analysis")
    state = transition_practice_state(state, "deliver_feedback")
    assert state == "FEEDBACK"
    assert transition_practice_state(state, "continue_next") == "RETRY_OR_CONTINUE"

    lesson = get_lesson("guitar-beg-open-chords")
    assert lesson is not None
    auto_line = asyncio.run(generate_teaching_line(lesson, "explanation"))
    assert "G major" in auto_line.message

    client = _build_client(tmp_path)
    teach_res = client.post(
        "/api/music/teach",
        json={"lesson_id": "guitar-beg-open-chords", "stage": "demonstration"},
    )
    assert teach_res.status_code == 200
    assert teach_res.json()["lesson_id"] == "guitar-beg-open-chords"

    ask_res = client.post(
        "/api/music/teach",
        json={
            "lesson_id": "piano-beg-basic-chords",
            "stage": "re_explain",
            "question": "Why skip a key?",
        },
    )
    assert ask_res.status_code == 200
    assert ask_res.json()["message"] == "ok"

    assert (
        client.post("/api/music/teach", json={"lesson_id": "nope", "stage": "explanation"})
        .status_code
        == 404
    )


def test_audio_dsp_guitar_piano_and_analyze_endpoint(tmp_path: Path) -> None:
    sr = 44100
    t = np.linspace(0, 0.25, int(sr * 0.25), endpoint=False)

    # Guitar single low E2 (82.41 Hz) with harmonics must stay monophonic (no phantom chord)
    e2_wave = (
        0.55 * np.sin(2 * np.pi * 82.41 * t)
        + 0.25 * np.sin(2 * np.pi * 164.81 * t)
        + 0.14 * np.sin(2 * np.pi * 247.23 * t)
    )
    e2_res = analyze_pcm_window(e2_wave, sr)
    assert "E" in e2_res["pitch_classes"]
    assert e2_res["chord"] is None

    # Realistic E major (loud E2/B2 + quieter G#3) vs Em (E2/B2 + G3) vs G major
    e_maj_wave = (
        0.40 * np.sin(2 * np.pi * 82.41 * t)
        + 0.32 * np.sin(2 * np.pi * 123.47 * t)
        + 0.25 * np.sin(2 * np.pi * 164.81 * t)
        + 0.14 * np.sin(2 * np.pi * 207.65 * t)
        + 0.18 * np.sin(2 * np.pi * 246.94 * t)
    )
    e_maj_res = analyze_pcm_window(e_maj_wave, sr)
    assert e_maj_res["chord"] == "E major"

    em_wave = (
        0.40 * np.sin(2 * np.pi * 82.41 * t)
        + 0.30 * np.sin(2 * np.pi * 123.47 * t)
        + 0.20 * np.sin(2 * np.pi * 196.0 * t)
        + 0.18 * np.sin(2 * np.pi * 246.94 * t)
    )
    em_res = analyze_pcm_window(em_wave, sr)
    assert em_res["chord"] == "Em"

    g_chord_wave = (
        0.3 * np.sin(2 * np.pi * 98.0 * t)
        + 0.3 * np.sin(2 * np.pi * 123.47 * t)
        + 0.3 * np.sin(2 * np.pi * 146.83 * t)
    )
    g_res = analyze_pcm_window(g_chord_wave, sr)
    assert {"G", "B", "D"}.issubset(set(g_res["pitch_classes"]))
    assert g_res["chord"] == "G major"

    # Piano simultaneous C major triad (C4 + E4 + G4)
    c_piano_wave = (
        0.3 * np.sin(2 * np.pi * 261.63 * t)
        + 0.3 * np.sin(2 * np.pi * 329.63 * t)
        + 0.3 * np.sin(2 * np.pi * 392.0 * t)
    )
    c_res = analyze_pcm_window(c_piano_wave, sr)
    assert {"C", "E", "G"}.issubset(set(c_res["pitch_classes"]))

    guitar_lesson = get_lesson("guitar-beg-open-chords")
    piano_lesson = get_lesson("piano-beg-basic-chords")
    assert guitar_lesson is not None and piano_lesson is not None

    # Clean G chord passes; missing B string spots muted tone; quiet audio reports uncertainty
    g_ok = evaluate_audio_attempt(
        guitar_lesson,
        AudioAttemptSummary(
            lesson_id=guitar_lesson.id,
            mic_active=True,
            peak_rms=0.09,
            mean_snr_db=14.0,
            clarity_confidence=0.82,
            detected_pitch_classes=["G", "B", "D"],
            avg_cents_offset=2.0,
            onset_count=1,
        ),
    )
    assert g_ok.status == "passed"

    g_muted = evaluate_audio_attempt(
        guitar_lesson,
        AudioAttemptSummary(
            lesson_id=guitar_lesson.id,
            mic_active=True,
            peak_rms=0.07,
            mean_snr_db=11.0,
            clarity_confidence=0.72,
            detected_pitch_classes=["G", "D"],
            onset_count=1,
        ),
    )
    assert g_muted.status == "needs_work"
    assert "B" in g_muted.missing_notes

    uncertain = evaluate_audio_attempt(
        piano_lesson,
        AudioAttemptSummary(
            lesson_id=piano_lesson.id,
            mic_active=True,
            peak_rms=0.003,
            mean_snr_db=1.5,
            clarity_confidence=0.15,
            detected_pitch_classes=["C"],
        ),
    )
    assert uncertain.status == "uncertain"

    # Web endpoint check
    client = _build_client(tmp_path)
    ok_res = client.post(
        "/api/music/analyze-audio",
        json={
            "lesson_id": "piano-beg-basic-chords",
            "mic_active": True,
            "peak_rms": 0.08,
            "mean_snr_db": 12.0,
            "clarity_confidence": 0.8,
            "detected_pitch_classes": ["C", "E", "G"],
            "onset_count": 3,
            "rhythm_consistency": 0.86,
        },
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["status"] == "passed"
    assert client.post(
        "/api/music/analyze-audio",
        json={"lesson_id": "nonexistent", "mic_active": False},
    ).status_code == 404


def test_visual_evaluation_honesty_and_endpoint(tmp_path: Path) -> None:
    guitar_chord = get_lesson("guitar-beg-open-chords")
    piano_two_hand = get_lesson("piano-int-coordination")
    assert guitar_chord is not None and piano_two_hand is not None

    # Camera off or too dark must never claim to see exact hand positions
    off = evaluate_visual_attempt(
        guitar_chord,
        VisualAttemptSummary(lesson_id=guitar_chord.id, camera_active=False),
    )
    assert off.status == "uncertain"

    dark = evaluate_visual_attempt(
        guitar_chord,
        VisualAttemptSummary(
            lesson_id=guitar_chord.id,
            camera_active=True,
            brightness=24.0,
            lighting_quality="too_dark",
            landmarks_available=True,
            hands_detected_ratio=0.8,
            visual_confidence=0.8,
        ),
    )
    assert dark.status == "uncertain"

    no_lm = evaluate_visual_attempt(
        guitar_chord,
        VisualAttemptSummary(
            lesson_id=guitar_chord.id,
            camera_active=True,
            brightness=120.0,
            lighting_quality="good",
            landmarks_available=False,
            visual_confidence=0.25,
        ),
    )
    assert no_lm.status == "uncertain"

    flat_fingers = evaluate_visual_attempt(
        guitar_chord,
        VisualAttemptSummary(
            lesson_id=guitar_chord.id,
            camera_active=True,
            brightness=125.0,
            lighting_quality="good",
            landmarks_available=True,
            hands_detected_ratio=0.85,
            in_guide_ratio=0.8,
            fretting_hand_visible=True,
            finger_arch_ratio=0.18,
            visual_confidence=0.82,
        ),
    )
    assert flat_fingers.status == "posture_issue"
    assert "arch" in flat_fingers.guidance_message.lower()

    one_hand_piano = evaluate_visual_attempt(
        piano_two_hand,
        VisualAttemptSummary(
            lesson_id=piano_two_hand.id,
            camera_active=True,
            brightness=130.0,
            lighting_quality="good",
            landmarks_available=True,
            hands_detected_ratio=0.9,
            in_guide_ratio=0.85,
            left_hand_visible=False,
            right_hand_visible=True,
            finger_arch_ratio=0.45,
            visual_confidence=0.85,
        ),
    )
    assert one_hand_piano.status == "posture_issue"
    assert "both left" in one_hand_piano.guidance_message.lower()

    client = _build_client(tmp_path)
    vis_res = client.post(
        "/api/music/analyze-visual",
        json={
            "lesson_id": "guitar-beg-open-chords",
            "camera_active": True,
            "landmarks_available": True,
            "hands_detected_ratio": 0.9,
            "in_guide_ratio": 0.85,
            "brightness": 130.0,
            "lighting_quality": "good",
            "fretting_hand_visible": True,
            "finger_arch_ratio": 0.55,
            "visual_confidence": 0.86,
        },
    )
    assert vis_res.status_code == 200
    assert vis_res.json()["status"] == "usable"
    assert client.post(
        "/api/music/analyze-visual",
        json={"lesson_id": "missing", "camera_active": False},
    ).status_code == 404


def test_combined_feedback_mastery_gating_and_goals_crud(tmp_path: Path) -> None:
    client = _build_client(tmp_path)

    # Attempt 1: Failed audio (muted B in G major) + flat camera posture must NOT master lesson
    fail_res = client.post(
        "/api/music/complete-attempt",
        json={
            "audio": {
                "lesson_id": "guitar-beg-open-chords",
                "mic_active": True,
                "peak_rms": 0.08,
                "mean_snr_db": 12.0,
                "clarity_confidence": 0.72,
                "detected_pitch_classes": ["G", "D"],
                "onset_count": 1,
            },
            "visual": {
                "lesson_id": "guitar-beg-open-chords",
                "camera_active": True,
                "landmarks_available": True,
                "hands_detected_ratio": 0.9,
                "in_guide_ratio": 0.85,
                "brightness": 120.0,
                "lighting_quality": "good",
                "fretting_hand_visible": True,
                "finger_arch_ratio": 0.2,
                "visual_confidence": 0.8,
            },
        },
    )
    assert fail_res.status_code == 200
    fail_body = fail_res.json()
    assert fail_body["overall_status"] == "needs_work"
    assert fail_body["mastered_now"] is False
    assert len(fail_body["priority_improvements"]) == 2

    prog1 = client.get("/api/music/progress").json()
    assert prog1["summary"]["guitar_mastered"] == 0
    assert prog1["lessons_progress"][0]["attempts_count"] == 1
    assert prog1["lessons_progress"][0]["mastered"] is False

    # Attempt 2: Passing attempt masters the lesson cleanly
    pass_res = client.post(
        "/api/music/complete-attempt",
        json={
            "audio": {
                "lesson_id": "guitar-beg-open-chords",
                "mic_active": True,
                "peak_rms": 0.1,
                "mean_snr_db": 15.0,
                "clarity_confidence": 0.85,
                "detected_pitch_classes": ["G", "B", "D"],
                "avg_cents_offset": 1.0,
                "onset_count": 3,
                "rhythm_consistency": 0.85,
            }
        },
    )
    assert pass_res.status_code == 200
    pass_body = pass_res.json()
    assert pass_body["overall_status"] == "passed"
    assert pass_body["mastered_now"] is True
    assert pass_body["suggested_next_lesson_id"] == "guitar-beg-strumming"

    prog2 = client.get("/api/music/progress").json()
    assert prog2["summary"]["guitar_mastered"] == 1
    assert prog2["lessons_progress"][0]["attempts_count"] == 2
    assert prog2["lessons_progress"][0]["mastered"] is True
    assert len(prog2["recent_attempts"]) == 2

    # Practice goals CRUD
    g_res = client.post(
        "/api/music/goals",
        json={"instrument": "guitar", "goal_text": "Switch G -> C cleanly on beat 1"},
    )
    assert g_res.status_code == 200
    gid = g_res.json()["id"]
    patched = client.patch(f"/api/music/goals/{gid}", json={"done": True})
    assert patched.status_code == 200 and patched.json()["done"] is True
    assert client.delete(f"/api/music/goals/{gid}").status_code == 200
