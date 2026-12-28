/* MIRROR 1.0 — S.E.A.N. Music Helper Controller (Phase 2: Simple Side-Avatar + 9-State Workflow) */

(() => {
  const MUSIC_INST_KEY = "mirror_music_instrument";
  const MUSIC_LEVEL_KEY = "mirror_music_level";
  const MUSIC_LESSON_KEY = "mirror_music_lesson_id";

  const STATE_LABELS = {
    LESSON_INTRODUCTION: "1 · Intro",
    EXPLANATION: "2 · Explain",
    DEMONSTRATION: "3 · Demo",
    READY_TO_PRACTISE: "4 · Ready",
    ATTEMPT_IN_PROGRESS: "5 · Practicing...",
    ATTEMPT_COMPLETED: "6 · Attempt Done",
    ANALYSING: "7 · Analysing...",
    FEEDBACK: "8 · Feedback",
    RETRY_OR_CONTINUE: "9 · Next Step",
  };

  const viewMusic = document.getElementById("view-music");
  if (!viewMusic) return;

  const instrumentScreen = document.getElementById("music-instrument-screen");
  const instrumentWorkspace = document.getElementById("music-instrument-workspace");
  const instrumentCards = document.querySelectorAll(".music-instrument-card");
  const backBtn = document.getElementById("music-back-btn");

  const wsBadge = document.getElementById("music-workspace-badge");
  const wsTitle = document.getElementById("music-workspace-title");
  const guitarToneWrap = document.getElementById("music-guitar-tone-wrap");
  const guitarToneBtns = document.querySelectorAll(".music-tone-btn");
  const levelBtns = document.querySelectorAll(".music-level-btn");
  const lessonSelect = document.getElementById("music-lesson-select");
  const diagramHost = document.getElementById("music-diagram-host");

  const statePill = document.getElementById("music-state-pill");
  const detailTitle = document.getElementById("music-detail-title");
  const detailFocusLine = document.getElementById("music-detail-focus-line");
  const detailPracticeText = document.getElementById("music-detail-practice");

  const btnExplain = document.getElementById("music-btn-explain");
  const btnDemo = document.getElementById("music-btn-demo");
  const btnStartAttempt = document.getElementById("music-btn-start");
  const btnFinishAttempt = document.getElementById("music-btn-finish");
  const btnRetry = document.getElementById("music-btn-retry");
  const btnNextLesson = document.getElementById("music-btn-next");

  const coachText = document.getElementById("music-coach-text");
  const coachSpeakBtn = document.getElementById("music-coach-speak-btn");
  const askForm = document.getElementById("music-ask-form");
  const askInput = document.getElementById("music-ask-input");

  const micToggleBtn = document.getElementById("music-mic-toggle-btn");
  const micStatusChip = document.getElementById("music-mic-status");
  const earMeter = document.getElementById("music-ear-meter");
  const meterFill = document.getElementById("music-meter-fill");
  const tunerReadout = document.getElementById("music-tuner-readout");
  const detectedNotesLabel = document.getElementById("music-detected-notes");

  const camToggleBtn = document.getElementById("music-cam-toggle-btn");
  const camStatusChip = document.getElementById("music-cam-status");
  const cameraBox = document.getElementById("music-camera-box");
  const camVideo = document.getElementById("music-cam-video");
  const camCanvas = document.getElementById("music-cam-canvas");
  const camGuideReadout = document.getElementById("music-cam-guide-readout");

  const cardGuitarProg = document.getElementById("music-card-guitar-prog");
  const cardPianoProg = document.getElementById("music-card-piano-prog");
  const progToggleBtn = document.getElementById("music-progress-toggle-btn");
  const progPanel = document.getElementById("music-progress-panel");
  const progSummary = document.getElementById("music-progress-summary");
  const improvementList = document.getElementById("music-improvement-list");
  const attemptsList = document.getElementById("music-attempts-list");
  const goalForm = document.getElementById("music-goal-form");
  const goalInput = document.getElementById("music-goal-input");
  const goalsList = document.getElementById("music-goals-list");

  let curriculum = null;
  let progressData = null;
  let selectedInstrument = localStorage.getItem(MUSIC_INST_KEY) || "";
  let selectedLevel = localStorage.getItem(MUSIC_LEVEL_KEY) || "beginner";
  let selectedLessonId = localStorage.getItem(MUSIC_LESSON_KEY) || "";
  let practiceState = "LESSON_INTRODUCTION";
  let lastCoachLine = "Hey! Pick Guitar or Piano and we'll jump right in.";

  async function ensureCurriculum() {
    if (curriculum) return curriculum;
    try {
      const res = await fetch("/api/music/curriculum");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      curriculum = await res.json();
    } catch {
      curriculum = { instruments: {}, lessons: [] };
    }
    return curriculum;
  }

  function getFilteredLessons() {
    if (!curriculum || !Array.isArray(curriculum.lessons)) return [];
    return curriculum.lessons.filter(
      (l) => l.instrument === selectedInstrument && l.level === selectedLevel
    );
  }

  function getActiveLesson() {
    const lessons = getFilteredLessons();
    if (!lessons.length) return null;
    const found = lessons.find((l) => l.id === selectedLessonId) || lessons[0];
    if (found && found.id !== selectedLessonId) {
      selectedLessonId = found.id;
      localStorage.setItem(MUSIC_LESSON_KEY, selectedLessonId);
    }
    return found;
  }

  function setCoachSpeech(text, { speakAuto = true, wave = false } = {}) {
    lastCoachLine = text || "";
    if (coachText) coachText.textContent = lastCoachLine;
    if (lastCoachLine) {
      window.seanAvatar?.showBubble?.(lastCoachLine);
      if (wave) window.seanAvatar?.wave?.();
      if (speakAuto) window.seanSpeakLine?.(lastCoachLine);
    }
  }

  function setPracticeState(nextState) {
    practiceState = nextState;
    if (statePill) {
      statePill.textContent = STATE_LABELS[practiceState] || practiceState;
    }

    const inAttempt = practiceState === "ATTEMPT_IN_PROGRESS";
    const inAnalysing = practiceState === "ANALYSING";
    const postFeedback = practiceState === "FEEDBACK" || practiceState === "RETRY_OR_CONTINUE";

    if (btnExplain) btnExplain.disabled = inAttempt || inAnalysing;
    if (btnDemo) btnDemo.disabled = inAttempt || inAnalysing;
    if (btnStartAttempt) {
      btnStartAttempt.classList.toggle("hidden", inAttempt || postFeedback);
      btnStartAttempt.disabled = inAnalysing;
    }
    if (btnFinishAttempt) {
      btnFinishAttempt.classList.toggle("hidden", !inAttempt);
    }
    if (btnRetry) {
      btnRetry.classList.toggle("hidden", !postFeedback);
    }
    if (btnNextLesson) {
      btnNextLesson.classList.toggle("hidden", !postFeedback);
    }
  }

  async function requestTeachLine(lesson, stage, question = "", { speakAuto = true } = {}) {
    if (!lesson) return;
    try {
      const res = await fetch("/api/music/teach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lesson_id: lesson.id, stage, question }),
      });
      if (res.ok) {
        const data = await res.json();
        setCoachSpeech(data.message, { speakAuto, wave: stage === "introduction" });
        return;
      }
    } catch {
      // Fall back to local prompt cleanly
    }
    setCoachSpeech(lesson.intro_prompt || lesson.summary, { speakAuto });
  }

  function isLessonMastered(lessonId) {
    const rows = progressData?.lessons_progress || [];
    return rows.some((r) => r.lesson_id === lessonId && r.mastered);
  }

  async function loadMusicProgress() {
    try {
      const res = await fetch("/api/music/progress");
      if (!res.ok) return;
      progressData = await res.json();
      renderMusicProgress();
    } catch {
      // Ignore offline hiccup
    }
  }

  function renderMusicProgress() {
    const s = progressData?.summary || {};
    if (cardGuitarProg) {
      cardGuitarProg.textContent = `${s.guitar_mastered || 0} / ${s.guitar_total || 12} mastered`;
    }
    if (cardPianoProg) {
      cardPianoProg.textContent = `${s.piano_mastered || 0} / ${s.piano_total || 9} mastered`;
    }
    if (progSummary) {
      const curMastered =
        selectedInstrument === "piano" ? s.piano_mastered || 0 : s.guitar_mastered || 0;
      const curTotal = selectedInstrument === "piano" ? s.piano_total || 9 : s.guitar_total || 12;
      progSummary.textContent = `${curMastered} / ${curTotal} mastered`;
    }

    const filteredRows = (progressData?.lessons_progress || []).filter(
      (r) => !selectedInstrument || r.instrument === selectedInstrument
    );
    if (improvementList) {
      improvementList.innerHTML = "";
      const seenIssues = [];
      filteredRows.forEach((r) => {
        (r.improvement_areas || []).forEach((issue) => {
          if (!seenIssues.includes(issue)) seenIssues.push(issue);
        });
      });
      if (!seenIssues.length) {
        const li = document.createElement("li");
        li.className = "item-card";
        li.textContent = "No recurring issues logged yet—nice and clean!";
        improvementList.appendChild(li);
      } else {
        seenIssues.slice(0, 4).forEach((issue) => {
          const li = document.createElement("li");
          li.className = "item-card";
          li.textContent = issue;
          improvementList.appendChild(li);
        });
      }
    }

    if (attemptsList) {
      attemptsList.innerHTML = "";
      const recents = (progressData?.recent_attempts || []).filter(
        (a) => !selectedInstrument || a.instrument === selectedInstrument
      );
      if (!recents.length) {
        const li = document.createElement("li");
        li.className = "item-card";
        li.textContent = "Finish a practice attempt to record history here.";
        attemptsList.appendChild(li);
      } else {
        recents.slice(0, 5).forEach((a) => {
          const li = document.createElement("li");
          li.className = "item-card";
          const icon = a.status === "passed" ? "✓" : a.status === "uncertain" ? "?" : "•";
          li.textContent = `${icon} ${a.lesson_id} — ${a.score}% (${a.status})`;
          attemptsList.appendChild(li);
        });
      }
    }

    if (goalsList) {
      goalsList.innerHTML = "";
      const goals = (progressData?.goals || []).filter(
        (g) => !selectedInstrument || g.instrument === selectedInstrument
      );
      if (!goals.length) {
        const li = document.createElement("li");
        li.className = "item-card";
        li.textContent = "No practice goals yet. Add one above!";
        goalsList.appendChild(li);
      } else {
        goals.forEach((g) => {
          const li = document.createElement("li");
          li.className = "item-card music-goal-row";
          const label = document.createElement("label");
          label.className = `music-goal-label${g.done ? " music-goal-done" : ""}`;
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = Boolean(g.done);
          cb.addEventListener("change", async () => {
            await fetch(`/api/music/goals/${g.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ done: cb.checked }),
            });
            loadMusicProgress();
          });
          const span = document.createElement("span");
          span.textContent = g.goal_text;
          label.appendChild(cb);
          label.appendChild(span);

          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "micro-btn";
          delBtn.textContent = "×";
          delBtn.addEventListener("click", async () => {
            await fetch(`/api/music/goals/${g.id}`, { method: "DELETE" });
            loadMusicProgress();
          });

          li.appendChild(label);
          li.appendChild(delBtn);
          goalsList.appendChild(li);
        });
      }
    }
  }

  function renderActiveLesson({ announce = true } = {}) {
    const lessons = getFilteredLessons();
    if (lessonSelect) {
      lessonSelect.innerHTML = "";
      lessons.forEach((l) => {
        const opt = document.createElement("option");
        opt.value = l.id;
        opt.textContent = `${l.order}. ${l.title}${isLessonMastered(l.id) ? " ✓" : ""}`;
        if (l.id === selectedLessonId) opt.selected = true;
        lessonSelect.appendChild(opt);
      });
    }

    const lesson = getActiveLesson();
    if (!lesson) return;

    if (detailTitle) detailTitle.textContent = lesson.title;
    if (detailFocusLine) {
      detailFocusLine.textContent = (lesson.focus_points || []).slice(0, 2).join(" · ");
    }
    if (detailPracticeText) {
      detailPracticeText.textContent = lesson.practice_instruction || "";
    }

    window.seanMusicDiagrams?.renderDiagram?.(diagramHost, lesson);
    setPracticeState("LESSON_INTRODUCTION");
    if (announce) {
      requestTeachLine(lesson, "introduction", "", { speakAuto: false });
    }
  }

  function renderInstrumentWorkspaceHeader() {
    const label = selectedInstrument === "piano" ? "Piano" : "Guitar";
    const isGuitar = selectedInstrument === "guitar";
    if (wsBadge) wsBadge.textContent = isGuitar ? "🎸 Guitar" : "🎹 Piano";
    if (wsTitle) wsTitle.textContent = `${label} Studio`;
    if (guitarToneWrap) guitarToneWrap.classList.toggle("hidden", !isGuitar);
    const activeTone = window.seanMusicDiagrams?.getGuitarTone?.() || "acoustic";
    guitarToneBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tone === activeTone);
    });
    levelBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.level === selectedLevel);
    });
  }

  guitarToneBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextTone = window.seanMusicDiagrams?.setGuitarTone?.(btn.dataset.tone) || "acoustic";
      guitarToneBtns.forEach((b) => b.classList.toggle("active", b.dataset.tone === nextTone));
    });
  });

  async function showWorkspace() {
    await ensureCurriculum();
    if (!selectedInstrument || (selectedInstrument !== "guitar" && selectedInstrument !== "piano")) {
      if (instrumentScreen) instrumentScreen.classList.remove("hidden");
      if (instrumentWorkspace) instrumentWorkspace.classList.add("hidden");
      setCoachSpeech("Pick Guitar or Piano and let's practice together!", {
        speakAuto: false,
        wave: true,
      });
      return;
    }
    if (instrumentScreen) instrumentScreen.classList.add("hidden");
    if (instrumentWorkspace) instrumentWorkspace.classList.remove("hidden");
    window.seanMusicDiagrams?.preloadInstrument?.(selectedInstrument);
    renderInstrumentWorkspaceHeader();
    renderActiveLesson({ announce: true });
  }

  async function selectInstrument(instrument) {
    if (instrument !== "guitar" && instrument !== "piano") return;
    selectedInstrument = instrument;
    localStorage.setItem(MUSIC_INST_KEY, selectedInstrument);
    window.seanMusicDiagrams?.preloadInstrument?.(instrument);
    window.seanMusicVision?.setInstrument?.(instrument);
    await showWorkspace();
  }

  function backToInstruments() {
    window.seanMusicDiagrams?.stopDemoPlayback?.();
    selectedInstrument = "";
    localStorage.removeItem(MUSIC_INST_KEY);
    if (instrumentScreen) instrumentScreen.classList.remove("hidden");
    if (instrumentWorkspace) instrumentWorkspace.classList.add("hidden");
    setCoachSpeech("Switched back — ready whenever you want Guitar or Piano!", { speakAuto: false });
  }

  instrumentCards.forEach((card) => {
    card.addEventListener("click", () => selectInstrument(card.dataset.instrument));
  });

  if (backBtn) backBtn.addEventListener("click", backToInstruments);

  levelBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedLevel = btn.dataset.level || "beginner";
      localStorage.setItem(MUSIC_LEVEL_KEY, selectedLevel);
      renderInstrumentWorkspaceHeader();
      renderActiveLesson({ announce: true });
    });
  });

  if (lessonSelect) {
    lessonSelect.addEventListener("change", () => {
      selectedLessonId = lessonSelect.value;
      localStorage.setItem(MUSIC_LESSON_KEY, selectedLessonId);
      renderActiveLesson({ announce: true });
    });
  }

  if (btnExplain) {
    btnExplain.addEventListener("click", () => {
      const lesson = getActiveLesson();
      if (!lesson) return;
      setPracticeState("EXPLANATION");
      requestTeachLine(lesson, "explanation", "", { speakAuto: true });
    });
  }

  if (btnDemo) {
    btnDemo.addEventListener("click", () => {
      const lesson = getActiveLesson();
      if (!lesson) return;
      setPracticeState("DEMONSTRATION");
      requestTeachLine(lesson, "demonstration", "", { speakAuto: true });
      window.seanMusicDiagrams?.demonstrateLesson?.(diagramHost, lesson, () => {
        if (practiceState === "DEMONSTRATION") {
          setPracticeState("READY_TO_PRACTISE");
        }
      });
    });
  }

  if (btnStartAttempt) {
    btnStartAttempt.addEventListener("click", () => {
      const lesson = getActiveLesson();
      if (!lesson) return;
      window.seanMusicDiagrams?.stopDemoPlayback?.();
      window.seanMusicAudio?.startAttemptCapture?.();
      window.seanMusicVision?.startAttemptCapture?.();
      setPracticeState("ATTEMPT_IN_PROGRESS");
      // Do NOT interrupt mid-attempt; update quiet prompt text without auto voice interruption
      requestTeachLine(lesson, "practice_prompt", "", { speakAuto: false });
    });
  }

  if (btnFinishAttempt) {
    btnFinishAttempt.addEventListener("click", async () => {
      const lesson = getActiveLesson();
      if (!lesson) return;
      setPracticeState("ATTEMPT_COMPLETED");
      setPracticeState("ANALYSING");

      const audioSummary = window.seanMusicAudio?.finishAttemptCapture?.(lesson.id) || {
        lesson_id: lesson.id,
        mic_active: false,
      };
      const visualSummary = window.seanMusicVision?.finishAttemptCapture?.(lesson.id) || {
        lesson_id: lesson.id,
        camera_active: false,
      };

      try {
        const res = await fetch("/api/music/complete-attempt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audio: audioSummary,
            visual: visualSummary.camera_active ? visualSummary : null,
          }),
        });
        if (res.ok) {
          const combined = await res.json();
          setPracticeState("FEEDBACK");
          setCoachSpeech(combined.feedback_message, {
            speakAuto: true,
            wave: combined.mastered_now,
          });
          await loadMusicProgress();
          renderActiveLesson({ announce: false });
          return;
        }
      } catch {
        // Fallback below
      }
      setPracticeState("FEEDBACK");
      requestTeachLine(lesson, "attempt_placeholder", "", { speakAuto: true });
    });
  }

  function updateCamUI(isOn, errMsg = "") {
    if (camToggleBtn) {
      camToggleBtn.textContent = isOn ? "⏹ Stop Cam" : "📷 Enable Camera";
      camToggleBtn.classList.toggle("voice-live", isOn);
    }
    if (camStatusChip) {
      camStatusChip.textContent = isOn ? "📷 Camera: Live" : "📷 Camera: Off";
      camStatusChip.classList.toggle("badge-ok", isOn);
    }
    if (cameraBox) cameraBox.classList.toggle("hidden", !isOn);
    if (errMsg) setCoachSpeech(errMsg, { speakAuto: false });
  }

  function onVisionFrame(frame) {
    if (!frame?.active) {
      updateCamUI(false);
      return;
    }
    if (!camGuideReadout) return;
    if (frame.lightingQuality === "too_dark") {
      camGuideReadout.textContent = "Too dark — add a little front light";
    } else if (frame.lightingQuality === "overexposed") {
      camGuideReadout.textContent = "Bright glare — tilt slightly away from light";
    } else if (frame.landmarksLoading) {
      camGuideReadout.textContent = "Loading hand landmark tracker...";
    } else if (!frame.landmarksAvailable) {
      camGuideReadout.textContent = "Framing & motion mode (hand landmarks offline)";
    } else if (frame.handsCount === 0) {
      camGuideReadout.textContent = "Keep hands visible inside the guide box";
    } else if (!frame.inGuide) {
      camGuideReadout.textContent = "Hand near edge — center inside guide box";
    } else {
      camGuideReadout.textContent = `Tracking ${frame.handsCount} hand(s) clearly`;
    }
  }

  if (camToggleBtn) {
    camToggleBtn.addEventListener("click", async () => {
      if (window.seanMusicVision?.isCameraActive?.()) {
        window.seanMusicVision.disableCamera();
        updateCamUI(false);
        return;
      }
      const res = await window.seanMusicVision?.enableCamera?.({
        video: camVideo,
        canvas: camCanvas,
        instrument: selectedInstrument || "guitar",
        onFrame: onVisionFrame,
      });
      if (res?.ok) {
        updateCamUI(true);
      } else {
        updateCamUI(false, res?.error || "Could not start camera.");
      }
    });
  }

  function updateMicUI(isOn, errMsg = "") {
    if (micToggleBtn) {
      micToggleBtn.textContent = isOn ? "⏹ Stop Mic" : "🎤 Enable Mic";
      micToggleBtn.classList.toggle("voice-live", isOn);
    }
    if (micStatusChip) {
      micStatusChip.textContent = isOn ? "🎤 Mic: Live" : "🎤 Mic: Off";
      micStatusChip.classList.toggle("badge-ok", isOn);
    }
    if (earMeter) earMeter.classList.toggle("hidden", !isOn);
    if (!isOn && meterFill) meterFill.style.width = "0%";
    if (errMsg) setCoachSpeech(errMsg, { speakAuto: false });
  }

  function onAudioFrame(frame) {
    if (!frame?.active) {
      updateMicUI(false);
      return;
    }
    if (meterFill) {
      const pct = Math.min(100, Math.round((frame.rms || 0) * 650));
      meterFill.style.width = `${pct}%`;
    }
    if (tunerReadout) {
      if (frame.noteName) {
        const c = frame.cents >= 0 ? `+${frame.cents}c` : `${frame.cents}c`;
        tunerReadout.textContent = `${frame.noteName} (${c})`;
      } else {
        tunerReadout.textContent = "Listening...";
      }
    }
    if (detectedNotesLabel) {
      if (frame.bestChord && frame.pitchClasses?.length >= 2) {
        detectedNotesLabel.textContent = `Chord: ${frame.bestChord} · [${frame.pitchClasses.join(" ")}]`;
      } else if (frame.pitchClasses?.length) {
        detectedNotesLabel.textContent = `Notes: ${frame.pitchClasses.join(" · ")}`;
      } else {
        detectedNotesLabel.textContent = "Play a note or chord";
      }
    }
  }

  if (micToggleBtn) {
    micToggleBtn.addEventListener("click", async () => {
      if (window.seanMusicAudio?.isMicActive?.()) {
        window.seanMusicAudio.disableMic();
        updateMicUI(false);
        return;
      }
      const res = await window.seanMusicAudio?.enableMic?.(onAudioFrame);
      if (res?.ok) {
        updateMicUI(true);
      } else {
        updateMicUI(false, res?.error || "Could not start microphone.");
      }
    });
  }

  if (btnRetry) {
    btnRetry.addEventListener("click", () => {
      const lesson = getActiveLesson();
      setPracticeState("READY_TO_PRACTISE");
      if (lesson) requestTeachLine(lesson, "practice_prompt", "", { speakAuto: false });
    });
  }

  if (btnNextLesson) {
    btnNextLesson.addEventListener("click", () => {
      const lessons = getFilteredLessons();
      if (!lessons.length) return;
      const idx = lessons.findIndex((l) => l.id === selectedLessonId);
      const next = lessons[(idx + 1) % lessons.length];
      selectedLessonId = next.id;
      localStorage.setItem(MUSIC_LESSON_KEY, selectedLessonId);
      setPracticeState("RETRY_OR_CONTINUE");
      renderActiveLesson({ announce: true });
    });
  }

  if (coachSpeakBtn) {
    coachSpeakBtn.addEventListener("click", () => {
      if (lastCoachLine) window.seanSpeakLine?.(lastCoachLine, { force: true });
    });
  }

  if (askForm && askInput) {
    askForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const q = askInput.value.trim();
      const lesson = getActiveLesson();
      if (!q || !lesson) return;
      askInput.value = "";
      setCoachSpeech("Let me think...", { speakAuto: false });
      requestTeachLine(lesson, "re_explain", q, { speakAuto: true });
    });
  }

  if (progToggleBtn && progPanel) {
    progToggleBtn.addEventListener("click", () => {
      progPanel.classList.toggle("hidden");
      if (!progPanel.classList.contains("hidden")) {
        loadMusicProgress();
      }
    });
  }

  if (goalForm && goalInput) {
    goalForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = goalInput.value.trim();
      if (!text) return;
      goalInput.value = "";
      await fetch("/api/music/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instrument: selectedInstrument || "guitar",
          goal_text: text,
        }),
      });
      loadMusicProgress();
    });
  }

  window.seanMusic = {
    async onEnter() {
      await showWorkspace();
      await loadMusicProgress();
    },
    onLeave() {
      window.seanMusicDiagrams?.stopDemoPlayback?.();
      window.seanMusicAudio?.disableMic?.();
      window.seanMusicVision?.disableCamera?.();
      updateMicUI(false);
      updateCamUI(false);
    },
    selectInstrument,
    backToInstruments,
    getState() {
      return {
        instrument: selectedInstrument || null,
        level: selectedLevel,
        lessonId: selectedLessonId || null,
        practiceState,
      };
    },
  };
})();
