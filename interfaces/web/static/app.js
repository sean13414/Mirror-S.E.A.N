/* MIRROR 1.0 — S.E.A.N. Workspace Controller */

const mirrorBody = document.getElementById("mirror-body");
const sidebar = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");
const sidebarToggleBtn = document.getElementById("sidebar-toggle-btn");
const rightPanelToggleBtn = document.getElementById("right-panel-toggle-btn");
const studioPropBtns = document.querySelectorAll(".studio-prop-btn");

const navPills = document.querySelectorAll(".nav-pill");
const sideNavBtns = document.querySelectorAll(".side-nav-btn");
const viewHome = document.getElementById("view-home");
const viewMemory = document.getElementById("view-memory");
const viewIntelligence = document.getElementById("view-intelligence");
const viewNavigation = document.getElementById("view-navigation");
const viewMusic = document.getElementById("view-music");
const viewSettings = document.getElementById("view-settings");

const avatarModePane = document.getElementById("avatar-mode-pane");
const chatModePane = document.getElementById("chat-mode-pane");
const modeAvatarBtn = document.getElementById("mode-avatar-btn");
const modeChatBtn = document.getElementById("mode-chat-btn");

const heroGreetingCard = document.getElementById("hero-greeting-card");
const heroStatePill = document.getElementById("hero-state-pill");
const heroReplyText = document.getElementById("hero-reply-text");
const heroCopyBtn = document.getElementById("hero-copy-btn");
const heroPlanSlot = document.getElementById("hero-plan-slot");
let heroSpeechHideTimer = null;

const chatLog = document.getElementById("chat-log");
const emptyState = document.getElementById("empty-state");
const chatForm = document.getElementById("chat-form");
const messageInput = document.getElementById("message-input");
const sendBtn = document.getElementById("send-btn");
const newChatBtn = document.getElementById("new-chat-btn");
const deleteChatBtn = document.getElementById("delete-chat-btn");
const voiceChatBtn = document.getElementById("voice-chat-btn");
const micBtn = document.getElementById("mic-btn");
const attachBtn = document.getElementById("attach-btn");
const fileAttachInput = document.getElementById("file-attach-input");
const attachmentPreview = document.getElementById("attachment-preview");
const attachmentName = document.getElementById("attachment-name");
const attachmentClearBtn = document.getElementById("attachment-clear-btn");

const expressionCoachDrawer = document.getElementById("expression-coach-drawer");
const modeCoachToggleBtn = document.getElementById("mode-coach-toggle-btn");
const ecCloseBtn = document.getElementById("ec-close-btn");
const ecSituationInput = document.getElementById("ec-situation");
const ecFeelingInput = document.getElementById("ec-feeling");
const ecReasonInput = document.getElementById("ec-reason");
const ecNeedInput = document.getElementById("ec-need");
const ecPreview = document.getElementById("ec-preview");
const ecClearBtn = document.getElementById("ec-clear-btn");
const ecCopyBtn = document.getElementById("ec-copy-btn");
const ecInsertBtn = document.getElementById("ec-insert-btn");
const ecPracticeBtn = document.getElementById("ec-practice-btn");
const ecPresetBtns = document.querySelectorAll(".ec-preset-btn");
const ecFeelingChips = document.querySelectorAll(".ec-chip");
let ecDismissedForTurn = false;

const statusBadge = document.getElementById("status-badge");
const setupBanner = document.getElementById("setup-banner");
const sidebarOnlinePill = document.getElementById("sidebar-online-pill");
const sidebarOnlineText = document.getElementById("sidebar-online-text");
const statusWaveform = document.getElementById("status-waveform");
const conversationList = document.getElementById("conversation-list");

const memoryList = document.getElementById("memory-list");
const memorySearchForm = document.getElementById("memory-search-form");
const memorySearchInput = document.getElementById("memory-search-input");
const memoryResetBtn = document.getElementById("memory-reset-btn");
const memoryAddForm = document.getElementById("memory-add-form");
const memoryContentInput = document.getElementById("memory-content-input");
const memoryCategoryInput = document.getElementById("memory-category-input");

const profileList = document.getElementById("profile-list");
const profileAddForm = document.getElementById("profile-add-form");
const boundaryList = document.getElementById("boundary-list");
const boundaryAddForm = document.getElementById("boundary-add-form");
const ruleList = document.getElementById("rule-list");

const voiceToggleBtn = document.getElementById("voice-toggle-btn");
const voiceStopBtn = document.getElementById("voice-stop-btn");
const ecoToggleBtn = document.getElementById("eco-toggle-btn");
const voiceSelect = document.getElementById("voice-select");
const voiceRateInput = document.getElementById("voice-rate-input");
const voiceRateLabel = document.getElementById("voice-rate-label");
const voiceTestBtn = document.getElementById("voice-test-btn");
const voiceEngineStatus = document.getElementById("voice-engine-status");
const voiceDatasetBtn = document.getElementById("voice-dataset-btn");
const voiceDatasetStatus = document.getElementById("voice-dataset-status");

const glowIntensitySelect = document.getElementById("glow-intensity-select");
const workspaceThemeSelect = document.getElementById("workspace-theme-select");
const weatherCityForm = document.getElementById("weather-city-form");
const weatherCityInput = document.getElementById("weather-city-input");
const settingsModelInfo = document.getElementById("settings-model-info");

const mirrorClock = document.getElementById("mirror-clock");
const mirrorDate = document.getElementById("mirror-date");
const weatherWidget = document.getElementById("weather-widget");
const weatherTemp = document.getElementById("weather-temp");
const weatherCityLabel = document.getElementById("weather-city-label");
const weatherIcon = document.getElementById("weather-icon");
const rightOngoingList = document.getElementById("right-ongoing-list");
const ongoingBadge = document.getElementById("ongoing-badge");
const rightActivityList = document.getElementById("right-activity-list");

const CONV_STORAGE_KEY = "sean_active_conversation_id";
const VOICE_ENABLED_KEY = "sean_voice_enabled";
const VOICE_NAME_KEY = "sean_voice_name";
const VOICE_RATE_KEY = "sean_voice_rate";
const HOME_MODE_KEY = "mirror_home_mode";
const GLOW_KEY = "mirror_glow_intensity";
const WORKSPACE_THEME_KEY = "mirror_workspace_theme";
const WEATHER_CITY_KEY = "mirror_weather_city";
const RIGHT_COLLAPSED_KEY = "mirror_right_collapsed";
const ECO_MODE_KEY = "mirror_eco_mode";

let activeConversationId = localStorage.getItem(CONV_STORAGE_KEY) || null;
let voiceEnabled = localStorage.getItem(VOICE_ENABLED_KEY) === "true";
let selectedVoiceName = localStorage.getItem(VOICE_NAME_KEY) || "";
let voiceRate = parseFloat(localStorage.getItem(VOICE_RATE_KEY) || "1.0");
if (Number.isNaN(voiceRate)) voiceRate = 1.0;

let activeSection = "home";
let homeMode = localStorage.getItem(HOME_MODE_KEY) === "chat" ? "chat" : "avatar";
const savedEcoPref = localStorage.getItem(ECO_MODE_KEY);
let ecoMode =
  savedEcoPref !== null
    ? savedEcoPref === "true"
    : !navigator.deviceMemory || navigator.deviceMemory <= 8;
let pendingAttachment = null;
let lastHeroReplyRaw = "";
let lastPlanEvent = null;

const speechSupported = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
let recognition = null;
let isListening = false;
let voiceChatActive = false;
let isSendingMessage = false;
let voiceResumeTimer = null;
let activeUtterances = 0;
let serverTtsReady = false;
let serverTtsProvider = "browser";
let audioQueue = Promise.resolve();
let activeAudio = null;
let audioPlaybackGeneration = 0;
let currentSpeechStyle = "casual";
let currentSpeechExpression = "neutral";
let therapistPreviewOn = false;

function updateActiveChatControls() {
  if (deleteChatBtn) {
    deleteChatBtn.classList.toggle("hidden", !activeConversationId);
  }
}

function updateVoiceChatButtonUI() {
  if (!voiceChatBtn) return;
  if (!SpeechRec) {
    voiceChatBtn.disabled = true;
    voiceChatBtn.textContent = "🎙 Voice Chat N/A";
    voiceChatBtn.title = "SpeechRecognition is unavailable in this browser (use Chrome or Edge).";
    return;
  }
  voiceChatBtn.disabled = false;
  voiceChatBtn.classList.toggle("voice-live", voiceChatActive);
  voiceChatBtn.textContent = voiceChatActive ? "🎙 Voice Chat: On" : "🎙 Voice Chat";
}

function scheduleVoiceChatResume(delayMs = 360) {
  if (!voiceChatActive || isSendingMessage || isListening) return;
  if (activeAudio || activeUtterances > 0) return;
  if (voiceResumeTimer) {
    clearTimeout(voiceResumeTimer);
  }
  voiceResumeTimer = setTimeout(() => {
    voiceResumeTimer = null;
    if (voiceChatActive && !isSendingMessage && !isListening && !activeAudio && activeUtterances === 0) {
      startMicCapture({ autoSubmit: true });
    }
  }, delayMs);
}

function stopVoiceChat() {
  voiceChatActive = false;
  if (voiceResumeTimer) {
    clearTimeout(voiceResumeTimer);
    voiceResumeTimer = null;
  }
  if (isListening && recognition) {
    try {
      recognition.abort();
    } catch {
      // Ignore already stopped recognition
    }
  }
  updateVoiceChatButtonUI();
}

function showHeroSpeechBox(stateLabel = null) {
  if (!heroGreetingCard) return;
  if (heroSpeechHideTimer) {
    clearTimeout(heroSpeechHideTimer);
    heroSpeechHideTimer = null;
  }
  heroGreetingCard.classList.remove("hero-speech-hidden");
  if (stateLabel && heroStatePill) {
    heroStatePill.textContent = stateLabel;
  }
}

function hideHeroSpeechBox(clearText = false) {
  if (heroSpeechHideTimer) {
    clearTimeout(heroSpeechHideTimer);
    heroSpeechHideTimer = null;
  }
  if (heroGreetingCard) {
    heroGreetingCard.classList.add("hero-speech-hidden");
  }
  if (clearText) {
    lastHeroReplyRaw = "";
    if (heroReplyText) heroReplyText.textContent = "";
    if (heroCopyBtn) heroCopyBtn.classList.add("hidden");
    if (heroPlanSlot) heroPlanSlot.textContent = "";
  }
}

function scheduleHideHeroSpeechBox(delayMs = 1800) {
  if (heroSpeechHideTimer) {
    clearTimeout(heroSpeechHideTimer);
  }
  heroSpeechHideTimer = setTimeout(() => {
    heroSpeechHideTimer = null;
    if (isSendingMessage || activeAudio || activeUtterances > 0) return;
    hideHeroSpeechBox(false);
  }, delayMs);
}

function setWaveformActive(active, stateLabel = null) {
  if (statusWaveform) {
    statusWaveform.classList.toggle("active", Boolean(active));
  }
  if (stateLabel && heroStatePill) {
    heroStatePill.textContent = stateLabel;
  }
}

function openSidebarDrawer(open) {
  if (!sidebar) return;
  const shouldOpen = Boolean(open);
  sidebar.classList.toggle("open", shouldOpen);
  if (sidebarBackdrop) {
    sidebarBackdrop.classList.toggle("hidden", !shouldOpen);
  }
}

function applyWorkspaceTheme(themeName) {
  const resolved = themeName === "midnight" ? "midnight" : "studio";
  document.body.dataset.theme = resolved;
  const bg = resolved === "midnight" ? "#080d19" : "#121513";
  document.documentElement.style.background = bg;
  if (workspaceThemeSelect) {
    workspaceThemeSelect.value = resolved;
  }
}

function setActiveSection(section) {
  activeSection = section;
  openSidebarDrawer(false);

  const effectiveNav = section;
  navPills.forEach((btn) => btn.classList.toggle("active", btn.dataset.nav === effectiveNav));
  sideNavBtns.forEach((btn) => btn.classList.toggle("active", btn.dataset.nav === effectiveNav));

  const showHomeOrChat = section === "home" || section === "chat";
  viewHome.classList.toggle("hidden", !showHomeOrChat);
  viewMemory.classList.toggle("hidden", section !== "memory");
  viewIntelligence.classList.toggle("hidden", section !== "intelligence");
  viewNavigation.classList.toggle("hidden", section !== "navigation");
  if (viewMusic) {
    viewMusic.classList.toggle("hidden", section !== "music");
  }
  viewSettings.classList.toggle("hidden", section !== "settings");

  if (section !== "music") {
    window.seanMusic?.onLeave?.();
  }

  if (section === "chat") {
    setHomeMode("chat");
  } else if (section === "home") {
    setHomeMode(homeMode);
  } else if (section === "memory") {
    Promise.all([loadMemories(), loadProfile(), loadBoundaries()]);
  } else if (section === "intelligence") {
    Promise.all([loadSystemOverview(), loadRules()]);
  } else if (section === "navigation") {
    Promise.all([loadSystemOverview(), loadBoundaries()]);
  } else if (section === "music") {
    window.seanMusic?.onEnter?.();
  } else if (section === "settings") {
    loadSystemOverview();
  }

  // Dock S.E.A.N.'s 3D avatar smoothly on the side inside Music Helper, or return it to Home
  const avatarStage = document.getElementById("avatar-stage");
  const avatarHeroHost = document.getElementById("avatar-hero-host");
  const musicAvatarHost = document.getElementById("music-avatar-host");
  if (avatarStage && avatarHeroHost && musicAvatarHost) {
    if (section === "music" && avatarStage.parentElement !== musicAvatarHost) {
      musicAvatarHost.appendChild(avatarStage);
      setTimeout(() => window.seanAvatar?.resize?.(), 40);
    } else if (section !== "music" && avatarStage.parentElement !== avatarHeroHost) {
      avatarHeroHost.insertBefore(avatarStage, avatarHeroHost.querySelector("#hero-greeting-card"));
      setTimeout(() => window.seanAvatar?.resize?.(), 40);
    }
  }

  const avatarActive =
    (activeSection === "home" && homeMode === "avatar") || activeSection === "music";
  window.seanAvatar?.setPaused?.(!avatarActive);
}

function setHomeMode(nextMode) {
  homeMode = nextMode === "chat" ? "chat" : "avatar";
  localStorage.setItem(HOME_MODE_KEY, homeMode);
  const isAvatar = homeMode === "avatar";

  avatarModePane.classList.toggle("hidden", !isAvatar);
  chatModePane.classList.toggle("hidden", isAvatar);
  modeAvatarBtn.classList.toggle("active", isAvatar);
  modeChatBtn.classList.toggle("active", !isAvatar);
  window.seanAvatar?.setPaused?.(!(activeSection === "home" && isAvatar));

  if (isAvatar) {
    setTimeout(() => window.seanAvatar?.resize?.(), 40);
  } else {
    chatLog.scrollTop = chatLog.scrollHeight;
  }
}

function applyEcoModeUI() {
  document.body.dataset.eco = ecoMode ? "true" : "false";
  if (ecoToggleBtn) {
    ecoToggleBtn.textContent = ecoMode ? "🌿 Eco: On" : "🌿 Eco: Off";
    ecoToggleBtn.classList.toggle("badge-ok", ecoMode);
  }
  window.seanAvatar?.setEcoMode?.(ecoMode);
}

/* ---------------- Voice Output & Mic Input ---------------- */

function updateVoiceControlsUI() {
  const canSpeak = speechSupported || serverTtsReady;
  if (!canSpeak) {
    voiceToggleBtn.textContent = "🔇 Voice N/A";
    voiceToggleBtn.disabled = true;
    voiceToggleBtn.title = "Speech synthesis is not supported in this browser.";
    return;
  }
  voiceToggleBtn.disabled = false;
  voiceToggleBtn.textContent = voiceEnabled ? "🔊 Voice On" : "🔇 Voice Off";
  voiceToggleBtn.classList.toggle("badge-ok", voiceEnabled);
  if (voiceRateInput) voiceRateInput.value = String(voiceRate);
  if (voiceRateLabel) voiceRateLabel.textContent = `${voiceRate.toFixed(2)}x`;

  const voiceLabel = document.getElementById("stat-voice-label");
  const voiceBar = document.getElementById("stat-voice-bar");
  if (voiceLabel && voiceBar) {
    voiceLabel.textContent = voiceEnabled
      ? serverTtsReady
        ? serverTtsProvider
        : "Browser"
      : "Muted";
    voiceBar.style.width = voiceEnabled ? (serverTtsReady ? "100%" : "75%") : "25%";
  }
}

function stopSpeaking() {
  audioPlaybackGeneration += 1;
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }
  if (speechSupported) {
    window.speechSynthesis.cancel();
  }
  activeUtterances = 0;
  voiceStopBtn.classList.add("hidden");
  window.seanAvatar?.endSpeechSession?.();
  setWaveformActive(isListening, isListening ? "Listening" : "Ready");
  if (!isSendingMessage) {
    hideHeroSpeechBox(false);
  }
}

async function loadVoiceStatus() {
  try {
    const res = await fetch("/api/voice/status");
    if (!res.ok) return;
    const data = await res.json();
    serverTtsProvider = data.provider;
    serverTtsReady = data.provider !== "browser" && Boolean(data.ready);
    if (voiceEngineStatus) {
      const modelsNote =
        data.available_models && data.available_models.length > 0
          ? ` Found models: ${data.available_models.join(", ")}.`
          : "";
      voiceEngineStatus.textContent = data.detail + modelsNote;
    }
    updateVoiceControlsUI();
  } catch {
    // Keep browser fallback
  }
}

function populateVoices() {
  if (!speechSupported || !voiceSelect) return;
  const voices = window.speechSynthesis.getVoices();
  voiceSelect.textContent = "";
  const defaultOpt = document.createElement("option");
  defaultOpt.value = "";
  defaultOpt.textContent = "System default voice";
  voiceSelect.appendChild(defaultOpt);

  for (const voice of voices) {
    const opt = document.createElement("option");
    opt.value = voice.name;
    opt.textContent = `${voice.name} (${voice.lang})`;
    if (voice.name === selectedVoiceName) {
      opt.selected = true;
    }
    voiceSelect.appendChild(opt);
  }
}

function cleanForSpeechClient(text) {
  return text
    .replace(/```[\w-]*\n?[\s\S]*?```/g, " code example shown on screen. ")
    .replace(/\[([^\]]+)\]\(https?:\/\/[^\s)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "the shared link")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*(?:[-*•]|\d+\.)\s+/gm, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|\*([^*]+)\*/g, "$1$2$3")
    .replace(/\bS\.E\.A\.N\.?/g, "Sean")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function pumpAudioAmplitudeToAvatar(audio) {
  if (window.seanAvatar?.attachAudioElement) {
    return window.seanAvatar.attachAudioElement(audio, () => activeAudio === audio);
  }
  return () => {};
}

function speakSentence(sentence) {
  if (!sentence || !sentence.trim()) return;
  const trimmed = sentence.trim();
  if (serverTtsReady) {
    const myGen = audioPlaybackGeneration;
    audioQueue = audioQueue.then(async () => {
      if (myGen !== audioPlaybackGeneration) return;
      try {
        const res = await fetch("/api/voice/speak", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: trimmed, skip_code_blocks: true }),
        });
        if (!res.ok || myGen !== audioPlaybackGeneration) return;
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        await new Promise((resolve) => {
          const audio = new Audio(url);
          audio.playbackRate = voiceRate;
          activeAudio = audio;
          voiceStopBtn.classList.remove("hidden");
          showHeroSpeechBox("Speaking");
          window.seanAvatar?.startSpeechSession?.({
            contextStyle: currentSpeechStyle,
            expression: currentSpeechExpression,
          });
          setWaveformActive(true, "Speaking");
          const stopPump = pumpAudioAmplitudeToAvatar(audio);
          const cleanup = () => {
            stopPump();
            URL.revokeObjectURL(url);
            if (activeAudio === audio) activeAudio = null;
            if (isSendingMessage) {
              window.seanAvatar?.setSpeechPause?.(".", true);
            } else {
              voiceStopBtn.classList.add("hidden");
              window.seanAvatar?.endSpeechSession?.();
              setWaveformActive(false, "Ready");
              scheduleHideHeroSpeechBox(1600);
            }
            resolve();
            if (!activeAudio && activeUtterances === 0) {
              scheduleVoiceChatResume();
            }
          };
          audio.onended = cleanup;
          audio.onerror = cleanup;
          audio.play().catch(cleanup);
        });
      } catch {
        // Ignore audio interruption
      }
    });
    return;
  }

  if (!speechSupported) return;
  const utterance = new SpeechSynthesisUtterance(trimmed);
  utterance.rate = voiceRate;
  if (selectedVoiceName) {
    const match = window.speechSynthesis.getVoices().find((v) => v.name === selectedVoiceName);
    if (match) utterance.voice = match;
  }
  utterance.onstart = () => {
    activeUtterances += 1;
    voiceStopBtn.classList.remove("hidden");
    showHeroSpeechBox("Speaking");
    window.seanAvatar?.startSpeechSession?.({
      contextStyle: currentSpeechStyle,
      expression: currentSpeechExpression,
    });
    setWaveformActive(true, "Speaking");
  };
  utterance.onboundary = (ev) => {
    if (ev.name && ev.name !== "word") return;
    const idx = ev.charIndex || 0;
    const len = ev.charLength || 6;
    const word = trimmed.slice(idx, idx + len);
    const tail = trimmed.slice(idx + len, idx + len + 2);
    const punctHit = tail.match(/^[,.?!]/);
    window.seanAvatar?.notifyWordSpoken?.(word, punctHit ? punctHit[0] : "");
  };
  utterance.onpause = () => {
    window.seanAvatar?.setSpeechPause?.(",", true);
  };
  const onDone = () => {
    activeUtterances = Math.max(0, activeUtterances - 1);
    const tailPunct = trimmed.slice(-1).match(/[,.?!]/)?.[0] || ".";
    if (activeUtterances > 0 || isSendingMessage) {
      // Hold posture smoothly during inter-sentence / punctuation pauses without walking
      window.seanAvatar?.setSpeechPause?.(tailPunct, true);
    } else {
      voiceStopBtn.classList.add("hidden");
      window.seanAvatar?.endSpeechSession?.();
      setWaveformActive(false, "Ready");
      scheduleHideHeroSpeechBox(1600);
      scheduleVoiceChatResume();
    }
  };
  utterance.onend = onDone;
  utterance.onerror = onDone;
  window.speechSynthesis.speak(utterance);
}

async function speakFullReply(rawText) {
  if (!speechSupported && !serverTtsReady) return;
  stopSpeaking();
  if (serverTtsReady) {
    speakSentence(rawText);
    return;
  }
  try {
    const res = await fetch("/api/voice/prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: rawText, skip_code_blocks: true }),
    });
    if (res.ok) {
      const payload = await res.json();
      for (const sentence of payload.sentences || []) {
        speakSentence(sentence);
      }
      return;
    }
  } catch {
    // Fallback below
  }
  const cleaned = cleanForSpeechClient(rawText);
  if (cleaned) speakSentence(cleaned);
}

window.seanSpeakLine = (rawText, { force = false } = {}) => {
  if ((!voiceEnabled && !force) || (!speechSupported && !serverTtsReady)) return false;
  stopSpeaking();
  const cleaned = cleanForSpeechClient(rawText);
  if (!cleaned) return false;
  speakSentence(cleaned);
  return true;
};

function startMicCapture({ autoSubmit = false } = {}) {
  if (!SpeechRec || isListening) return;
  let capturedTranscript = "";
  let submitted = false;

  recognition = new SpeechRec();
  recognition.lang = "en-US";
  recognition.interimResults = true;
  recognition.continuous = false;

  recognition.onstart = () => {
    isListening = true;
    if (micBtn) micBtn.classList.add("listening");
    window.seanAvatar?.setState("listening");
    setWaveformActive(true, voiceChatActive ? "Voice Chat: Listening..." : "Listening...");
  };
  recognition.onresult = (event) => {
    const transcript = Array.from(event.results)
      .map((r) => r[0]?.transcript || "")
      .join(" ")
      .trim();
    capturedTranscript = transcript;
    messageInput.value = transcript;

    const lastResult = event.results[event.results.length - 1];
    if (autoSubmit && lastResult?.isFinal && transcript && !submitted) {
      submitted = true;
      messageInput.value = "";
      messageInput.style.height = "auto";
      try {
        recognition.stop();
      } catch {
        // Ignore
      }
      sendMessage(transcript);
    }
  };
  recognition.onerror = (event) => {
    isListening = false;
    if (micBtn) micBtn.classList.remove("listening");
    window.seanAvatar?.setState("idle");
    setWaveformActive(false, "Ready");
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      stopVoiceChat();
      if (heroReplyText) {
        heroReplyText.textContent =
          "Microphone permission was blocked. Allow microphone access in your browser to use Voice Chat.";
        showHeroSpeechBox("Notice");
        scheduleHideHeroSpeechBox(5500);
      }
      return;
    }
    if (voiceChatActive && event.error === "no-speech") {
      scheduleVoiceChatResume(500);
    }
  };
  recognition.onend = () => {
    isListening = false;
    if (micBtn) micBtn.classList.remove("listening");
    if (!isSendingMessage && !activeAudio && activeUtterances === 0) {
      window.seanAvatar?.setState("idle");
      setWaveformActive(false, "Ready");
    }
    if (autoSubmit && capturedTranscript && !submitted && voiceChatActive) {
      submitted = true;
      messageInput.value = "";
      messageInput.style.height = "auto";
      sendMessage(capturedTranscript);
      return;
    }
    if (voiceChatActive && !submitted && !isSendingMessage) {
      scheduleVoiceChatResume(450);
    } else if (!autoSubmit) {
      messageInput.focus();
    }
  };
  recognition.start();
}

function setupMicInput() {
  updateVoiceChatButtonUI();
  if (!micBtn) return;
  if (!SpeechRec) {
    micBtn.disabled = true;
    micBtn.title = "Voice input (SpeechRecognition) is unavailable in this browser.";
    return;
  }
  micBtn.addEventListener("click", () => {
    if (isListening && recognition) {
      recognition.stop();
      return;
    }
    startMicCapture({ autoSubmit: voiceChatActive });
  });
}

/* ---------------- Health, System Overview & Right Panel ---------------- */

function updateClockAndDate() {
  const now = new Date();
  if (mirrorClock) {
    mirrorClock.textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  if (mirrorDate) {
    mirrorDate.textContent = now.toLocaleDateString([], {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }
}

async function refreshWeatherIfConfigured() {
  const city = (localStorage.getItem(WEATHER_CITY_KEY) || "").trim();
  if (weatherCityInput) weatherCityInput.value = city;
  if (!city) {
    weatherWidget.classList.add("hidden");
    return;
  }
  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`
    );
    if (!geoRes.ok) return;
    const geo = await geoRes.json();
    const hit = geo.results?.[0];
    if (!hit) return;

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&current_weather=true`
    );
    if (!wxRes.ok) return;
    const wx = await wxRes.json();
    const cur = wx.current_weather;
    if (!cur) return;

    weatherTemp.textContent = `${Math.round(cur.temperature)}°C`;
    weatherCityLabel.textContent = hit.name;
    weatherIcon.textContent = cur.weathercode <= 1 ? "☀" : cur.weathercode <= 3 ? "⛅" : "🌧";
    weatherWidget.classList.remove("hidden");
  } catch {
    weatherWidget.classList.add("hidden");
  }
}

async function checkHealth() {
  try {
    const res = await fetch("/api/health");
    const data = await res.json();
    statusBadge.textContent = `${data.provider} · ${data.model}`;
    statusBadge.classList.remove("badge-loading", "badge-ok", "badge-warn");

    const aiLabel = document.getElementById("stat-ai-label");
    const aiBar = document.getElementById("stat-ai-bar");
    if (data.ready) {
      statusBadge.classList.add("badge-ok");
      setupBanner.classList.add("hidden");
      sidebarOnlinePill.classList.add("online");
      sidebarOnlineText.textContent = "Online";
      if (aiLabel && aiBar) {
        aiLabel.textContent = data.provider;
        aiBar.style.width = "100%";
      }
    } else {
      statusBadge.classList.add("badge-warn");
      setupBanner.textContent = data.detail;
      setupBanner.classList.remove("hidden");
      sidebarOnlinePill.classList.remove("online");
      sidebarOnlineText.textContent = "Setup Needed";
      if (aiLabel && aiBar) {
        aiLabel.textContent = "Key Missing";
        aiBar.style.width = "22%";
      }
    }
  } catch {
    statusBadge.textContent = "Server offline";
    statusBadge.classList.add("badge-warn");
    sidebarOnlinePill.classList.remove("online");
    sidebarOnlineText.textContent = "Offline";
  }
}

async function loadSystemOverview() {
  try {
    const res = await fetch("/api/system/overview");
    if (!res.ok) return;
    const data = await res.json();

    const c = data.counts || {};
    const memLabel = document.getElementById("stat-mem-label");
    const memBar = document.getElementById("stat-mem-bar");
    if (memLabel && memBar) {
      memLabel.textContent = `${c.memories ?? 0} saved`;
      memBar.style.width = `${Math.min(100, Math.max(15, (c.memories || 0) * 5))}%`;
    }

    const adaptLabel = document.getElementById("stat-adapt-label");
    const adaptBar = document.getElementById("stat-adapt-bar");
    if (adaptLabel && adaptBar) {
      adaptLabel.textContent = `${c.profile_traits ?? 0}t · ${c.approved_rules ?? 0}r`;
      adaptBar.style.width = `${Math.min(100, Math.max(15, ((c.profile_traits || 0) + (c.approved_rules || 0) * 4) * 3))}%`;
    }

    // Settings Model Card
    if (settingsModelInfo && data.llm) {
      settingsModelInfo.textContent = `Active Provider: ${data.llm.provider} (${data.llm.model}) — ${data.llm.detail}`;
    }

    // Intelligence Capabilities
    const capList = document.getElementById("intel-capabilities-list");
    if (capList) {
      capList.textContent = "";
      for (const cap of data.capabilities || []) {
        const li = document.createElement("li");
        li.className = "item-card";
        const top = document.createElement("div");
        top.className = "item-card-top";
        const title = document.createElement("strong");
        title.textContent = cap.name;
        const badge = document.createElement("span");
        badge.className = `cap-badge cap-${cap.status}`;
        badge.textContent = cap.status;
        const desc = document.createElement("div");
        desc.className = "item-meta";
        desc.textContent = cap.detail;
        top.append(title, badge);
        li.append(top, desc);
        capList.appendChild(li);
      }
    }

    // Tools lists (Intelligence + Navigation)
    for (const targetId of ["intel-tools-list", "nav-tools-list"]) {
      const ul = document.getElementById(targetId);
      if (!ul) continue;
      ul.textContent = "";
      for (const tool of data.tools || []) {
        const li = document.createElement("li");
        li.className = "item-card";
        const top = document.createElement("div");
        top.className = "item-card-top";
        const name = document.createElement("strong");
        name.textContent = tool.name;
        const perm = document.createElement("span");
        perm.className = "item-meta";
        perm.textContent = tool.permission;
        const desc = document.createElement("div");
        desc.className = "item-meta";
        desc.textContent = tool.description;
        top.append(name, perm);
        li.append(top, desc);
        ul.appendChild(li);
      }
    }

    // Recent Feedback log
    const fbList = document.getElementById("intel-feedback-list");
    if (fbList) {
      fbList.textContent = "";
      if (!data.recent_feedback || data.recent_feedback.length === 0) {
        const empty = document.createElement("li");
        empty.className = "item-meta";
        empty.textContent = "No feedback submitted yet. Use 👍 or 👎 on any reply in Chat Mode.";
        fbList.appendChild(empty);
      } else {
        for (const fb of data.recent_feedback) {
          const li = document.createElement("li");
          li.className = "item-card";
          const top = document.createElement("div");
          top.className = "item-card-top";
          top.innerHTML = "";
          const rateEl = document.createElement("strong");
          rateEl.textContent = fb.rating === "positive" ? "👍 Helpful" : "👎 Correction";
          const timeEl = document.createElement("span");
          timeEl.className = "item-meta";
          timeEl.textContent = formatShortTime(fb.created_at);
          top.append(rateEl, timeEl);
          const body = document.createElement("div");
          body.className = "item-meta";
          body.textContent = fb.correction_note || fb.user_prompt;
          li.append(top, body);
          fbList.appendChild(li);
        }
      }
    }

    // Right Panel Recent Activity & Navigation Conversations
    renderRecentActivity(data.recent_conversations || []);
  } catch {
    // Non-critical diagnostic fetch
  }
}

function formatShortTime(isoStr) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatShortDate(isoStr) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function renderRecentActivity(conversations) {
  if (rightActivityList) {
    rightActivityList.textContent = "";
    if (conversations.length === 0) {
      const li = document.createElement("li");
      li.className = "item-meta";
      li.textContent = "No conversations recorded yet.";
      rightActivityList.appendChild(li);
    } else {
      for (const conv of conversations) {
        const li = document.createElement("li");
        li.className = "activity-item";
        const title = document.createElement("span");
        title.className = "activity-title";
        title.textContent = conv.title;
        const rightWrap = document.createElement("span");
        rightWrap.className = "activity-right";
        const tm = document.createElement("span");
        tm.className = "activity-time";
        tm.textContent = formatShortTime(conv.updated_at);
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn-icon";
        delBtn.textContent = "×";
        delBtn.title = "Delete chat";
        delBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          deleteConversationById(conv.id);
        });
        rightWrap.append(tm, delBtn);
        li.append(title, rightWrap);
        li.addEventListener("click", async () => {
          setActiveSection("chat");
          await selectConversation(conv.id);
        });
        rightActivityList.appendChild(li);
      }
    }
  }

  const navConvs = document.getElementById("nav-convs-list");
  if (navConvs) {
    navConvs.textContent = "";
    for (const conv of conversations) {
      const li = document.createElement("li");
      li.className = "item-card";
      const top = document.createElement("div");
      top.className = "item-card-top";
      const t = document.createElement("strong");
      t.textContent = conv.title;
      const rightWrap = document.createElement("span");
      rightWrap.className = "activity-right";
      const d = document.createElement("span");
      d.className = "item-meta";
      d.textContent = `${formatShortDate(conv.updated_at)} ${formatShortTime(conv.updated_at)}`;
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn-icon";
      delBtn.textContent = "×";
      delBtn.title = "Delete chat";
      delBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        deleteConversationById(conv.id);
      });
      rightWrap.append(d, delBtn);
      top.append(t, rightWrap);
      li.appendChild(top);
      li.style.cursor = "pointer";
      li.addEventListener("click", async () => {
        setActiveSection("chat");
        await selectConversation(conv.id);
      });
      navConvs.appendChild(li);
    }
  }
}

/* ---------------- Markdown Rendering & Chat ---------------- */

function clearChatMessages() {
  chatLog
    .querySelectorAll(".message, .plan-box, .message-meta, .feedback-row, .feedback-form")
    .forEach((node) => node.remove());
  if (emptyState) {
    emptyState.classList.remove("hidden");
  }
}

function appendInlineFormatted(parent, text) {
  const tokenRegex =
    /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
  let lastIndex = 0;
  let match;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      const code = document.createElement("code");
      code.textContent = token.slice(1, -1);
      parent.appendChild(code);
    } else if (token.startsWith("**") && token.endsWith("**")) {
      const strong = document.createElement("strong");
      strong.textContent = token.slice(2, -2);
      parent.appendChild(strong);
    } else if (token.startsWith("*") && token.endsWith("*")) {
      const em = document.createElement("em");
      em.textContent = token.slice(1, -1);
      parent.appendChild(em);
    } else if (token.startsWith("[")) {
      const closeBracket = token.indexOf("](");
      const label = token.slice(1, closeBracket);
      const url = token.slice(closeBracket + 2, -1);
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = label;
      parent.appendChild(link);
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function renderFormattedText(container, markdown) {
  container.textContent = "";
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trimStart().startsWith("```")) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trimStart().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      const pre = document.createElement("pre");
      const code = document.createElement("code");
      code.textContent = codeLines.join("\n");
      pre.appendChild(code);
      container.appendChild(pre);
      continue;
    }

    const headingMatch = line.match(/^\s{0,3}(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length <= 3 ? "h3" : "h4";
      const h = document.createElement(level);
      h.className = "md-heading";
      appendInlineFormatted(h, headingMatch[2].trim());
      container.appendChild(h);
      i += 1;
      continue;
    }

    if (/^\s*[-*•]\s+/.test(line)) {
      const ul = document.createElement("ul");
      ul.className = "md-list";
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        const itemText = lines[i].replace(/^\s*[-*•]\s+/, "");
        const li = document.createElement("li");
        appendInlineFormatted(li, itemText);
        ul.appendChild(li);
        i += 1;
      }
      container.appendChild(ul);
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const ol = document.createElement("ol");
      ol.className = "md-list";
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const itemText = lines[i].replace(/^\s*\d+\.\s+/, "");
        const li = document.createElement("li");
        appendInlineFormatted(li, itemText);
        ol.appendChild(li);
        i += 1;
      }
      container.appendChild(ol);
      continue;
    }

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trimStart().startsWith("```") &&
      !/^\s{0,3}#{1,6}\s+/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    const p = document.createElement("p");
    p.className = "md-para";
    appendInlineFormatted(p, paraLines.join(" "));
    container.appendChild(p);
  }
}

function appendMessage(role, text = "") {
  if (emptyState) emptyState.classList.add("hidden");
  const el = document.createElement("div");
  el.className = `message message-${role}`;
  if (role === "assistant" && text && text !== "...") {
    renderFormattedText(el, text);
  } else {
    el.textContent = text;
  }
  chatLog.appendChild(el);
  chatLog.scrollTop = chatLog.scrollHeight;
  return el;
}

async function copyToClipboard(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    const orig = btn.textContent;
    btn.textContent = "✓ Copied";
    setTimeout(() => {
      btn.textContent = orig;
    }, 1500);
  } catch {
    // Ignore clipboard rejection
  }
}

async function deleteConversationById(convId) {
  if (!convId) return;
  const res = await fetch(`/api/conversations/${convId}`, { method: "DELETE" });
  if (!res.ok) return;
  if (activeConversationId === convId) {
    startNewChat();
  }
  await Promise.all([loadConversations(), loadSystemOverview()]);
}

async function loadConversations() {
  const res = await fetch("/api/conversations");
  if (!res.ok) return;
  const items = await res.json();
  conversationList.textContent = "";

  for (const conv of items) {
    const li = document.createElement("li");
    li.className = "conv-item" + (conv.id === activeConversationId ? " active" : "");

    const titleSpan = document.createElement("span");
    titleSpan.className = "conv-title";
    titleSpan.textContent = conv.title;
    titleSpan.addEventListener("click", () => selectConversation(conv.id));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-icon";
    delBtn.textContent = "×";
    delBtn.title = "Delete conversation";
    delBtn.addEventListener("click", async (event) => {
      event.stopPropagation();
      await deleteConversationById(conv.id);
    });

    li.append(titleSpan, delBtn);
    conversationList.appendChild(li);
  }
  updateActiveChatControls();
}

async function selectConversation(convId) {
  const res = await fetch(`/api/conversations/${convId}`);
  if (!res.ok) {
    startNewChat();
    return;
  }
  const data = await res.json();
  activeConversationId = data.conversation.id;
  localStorage.setItem(CONV_STORAGE_KEY, activeConversationId);
  updateActiveChatControls();
  clearChatMessages();
  let lastUserPrompt = "";
  let lastReply = "";
  for (const msg of data.messages) {
    if (msg.role === "user") {
      lastUserPrompt = msg.content;
      appendMessage("user", msg.content);
    } else if (msg.role === "assistant") {
      lastReply = msg.content;
      appendMessage("assistant", msg.content);
      if (lastUserPrompt) {
        appendFeedbackBar(lastUserPrompt, msg.content);
      }
    }
  }
  if (lastReply && heroReplyText) {
    lastHeroReplyRaw = lastReply;
    renderFormattedText(heroReplyText, lastReply);
    heroCopyBtn.classList.remove("hidden");
  }
  hideHeroSpeechBox(false);
  await loadConversations();
}

function startNewChat() {
  stopSpeaking();
  activeConversationId = null;
  localStorage.removeItem(CONV_STORAGE_KEY);
  updateActiveChatControls();
  clearChatMessages();
  hideHeroSpeechBox(true);
  window.seanAvatar?.wave("Fresh thread started!");
  loadConversations();
  messageInput.focus();
}

function buildPlanElements(planEvent) {
  const wrap = document.createElement("div");
  wrap.className = "plan-box";
  const title = document.createElement("div");
  title.className = "plan-title";
  title.textContent = "Task Plan";
  wrap.appendChild(title);

  const icons = {
    pending: "○",
    in_progress: "⏳",
    done: "✓",
    failed: "✗",
    skipped: "–",
  };

  for (const step of planEvent.steps || []) {
    const row = document.createElement("div");
    row.className = `plan-step ${step.status}`;
    row.textContent = `${icons[step.status] || "○"} ${step.step_id}. ${step.description}`;
    wrap.appendChild(row);
  }
  return wrap;
}

function renderPlanEverywhere(existingChatBox, planEvent, beforeEl) {
  lastPlanEvent = planEvent;
  let box = existingChatBox;
  if (!box) {
    box = buildPlanElements(planEvent);
    chatLog.insertBefore(box, beforeEl);
  } else {
    const fresh = buildPlanElements(planEvent);
    box.replaceWith(fresh);
    box = fresh;
  }
  chatLog.scrollTop = chatLog.scrollHeight;

  if (heroPlanSlot) {
    heroPlanSlot.textContent = "";
    heroPlanSlot.appendChild(buildPlanElements(planEvent));
  }
  if (rightOngoingList && ongoingBadge) {
    const steps = planEvent.steps || [];
    const doneCount = steps.filter((s) => s.status === "done").length;
    const anyRunning = steps.some((s) => s.status === "in_progress");
    ongoingBadge.textContent = anyRunning ? "Active" : `${doneCount}/${steps.length} Done`;
    rightOngoingList.textContent = "";
    rightOngoingList.appendChild(buildPlanElements(planEvent));
  }
  const navPlan = document.getElementById("nav-plan-detail");
  if (navPlan) {
    navPlan.textContent = "";
    navPlan.appendChild(buildPlanElements(planEvent));
  }
  return box;
}

async function sendMessage(rawText) {
  let outgoing = rawText;
  let attachmentsPayload = [];
  let userBubbleText = rawText;
  if (pendingAttachment) {
    if (pendingAttachment.kind === "text") {
      outgoing = `${rawText}\n\n[Attached file: ${pendingAttachment.name}]\n\`\`\`\n${pendingAttachment.content}\n\`\`\``;
    } else {
      attachmentsPayload = [
        {
          name: pendingAttachment.name,
          mime_type: pendingAttachment.mime_type,
          data_base64: pendingAttachment.data_base64,
        },
      ];
      userBubbleText = rawText === "Please check this attached file."
        ? `📎 ${pendingAttachment.name}`
        : `${rawText}\n[Attached: ${pendingAttachment.name}]`;
    }
    clearAttachment();
  }

  stopSpeaking();
  window.seanAvatar?.setState("thinking");
  setWaveformActive(true, "Thinking...");
  appendMessage("user", userBubbleText);
  const assistantEl = appendMessage("assistant", "...");

  if (heroReplyText) {
    heroReplyText.textContent = "Thinking...";
    heroCopyBtn.classList.add("hidden");
  }
  if (heroPlanSlot) heroPlanSlot.textContent = "";
  showHeroSpeechBox("Thinking...");

  isSendingMessage = true;
  sendBtn.disabled = true;
  messageInput.disabled = true;

  let fullReply = "";
  let firstChunk = true;
  let turnMeta = null;
  let planBox = null;
  let spokenOffset = 0;
  let actionsPlayed = false;

  function flushSpeakableSentences(finalFlush = false) {
    if (!voiceEnabled || (!speechSupported && !serverTtsReady)) return;
    const openFences = (fullReply.match(/```/g) || []).length;
    if (!finalFlush && openFences % 2 === 1) return;

    const unseen = fullReply.slice(spokenOffset);
    if (!unseen) return;

    if (finalFlush) {
      const cleaned = cleanForSpeechClient(unseen);
      if (cleaned) speakSentence(cleaned);
      spokenOffset = fullReply.length;
      return;
    }

    const sentenceBoundary = /([.!?])\s+|\n+/g;
    let lastCut = 0;
    let match;
    while ((match = sentenceBoundary.exec(unseen)) !== null) {
      const rawSentence = unseen.slice(lastCut, match.index + match[0].length);
      const cleaned = cleanForSpeechClient(rawSentence);
      if (cleaned) speakSentence(cleaned);
      lastCut = match.index + match[0].length;
    }
    spokenOffset += lastCut;
  }

  try {
    const response = await fetch("/api/chat/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: outgoing,
        conversation_id: activeConversationId,
        attachments: attachmentsPayload,
      }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.detail || `HTTP ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop() || "";

      for (const rawEvent of events) {
        const line = rawEvent.split("\n").find((item) => item.startsWith("data: "));
        if (!line) continue;

        const payload = JSON.parse(line.slice(6));
        if (payload.conversation_id) {
          activeConversationId = payload.conversation_id;
          localStorage.setItem(CONV_STORAGE_KEY, activeConversationId);
          updateActiveChatControls();
        }
        if (payload.meta) {
          turnMeta = payload.meta;
          const isSupportPersona =
            ["listen_only", "encourage", "reflect_and_cope", "safety_escalation"].includes(
              turnMeta.support_mode
            ) ||
            (turnMeta.support_mode === "expression_coach" &&
              ["identify_emotion", "understand_situation", "manage_reaction"].includes(
                turnMeta.emotional_intent
              )) ||
            ["sad", "distressed", "stressed"].includes(turnMeta.mood);
          if (!therapistPreviewOn) {
            window.seanAvatar?.setEmotionalSupport?.(
              isSupportPersona,
              turnMeta.mood || "neutral"
            );
          }
          if (isSupportPersona) {
            currentSpeechStyle = "reassuring";
            currentSpeechExpression = "concerned";
          } else if (turnMeta.mood === "excited") {
            currentSpeechStyle = "excited";
            currentSpeechExpression = "excited";
          } else if (
            turnMeta.plan_used ||
            (Array.isArray(turnMeta.tools_used) && turnMeta.tools_used.length > 0) ||
            (Array.isArray(turnMeta.avatar_actions) &&
              turnMeta.avatar_actions.some((a) =>
                ["show_code", "teach_board", "science_lab"].includes(a.action)
              ))
          ) {
            currentSpeechStyle = "technical";
            currentSpeechExpression = "thoughtful";
          } else {
            currentSpeechStyle = "casual";
            currentSpeechExpression = "neutral";
          }
          window.seanAvatar?.setContextStyle?.(currentSpeechStyle);
          window.seanAvatar?.setExpression?.(currentSpeechExpression);
          if (
            !actionsPlayed &&
            Array.isArray(turnMeta.avatar_actions) &&
            turnMeta.avatar_actions.length > 0 &&
            window.seanAvatar?.performActions
          ) {
            actionsPlayed = true;
            window.seanAvatar.performActions(turnMeta.avatar_actions);
          }
        }
        if (payload.plan_event) {
          planBox = renderPlanEverywhere(planBox, payload.plan_event, assistantEl);
        }
        if (payload.error) {
          throw new Error(payload.error);
        }
        if (payload.delta) {
          if (firstChunk) {
            assistantEl.textContent = "";
            firstChunk = false;
            // Only open mouth when real audio plays; keep thoughtful/attentive expression in text-only mode
            if (!voiceEnabled) {
              window.seanAvatar?.setState("idle");
            }
          }
          fullReply += payload.delta;
          renderFormattedText(assistantEl, fullReply);
          if (heroReplyText) {
            lastHeroReplyRaw = fullReply;
            renderFormattedText(heroReplyText, fullReply);
            showHeroSpeechBox(voiceEnabled ? "Speaking" : "Replying");
          }
          flushSpeakableSentences(false);
          chatLog.scrollTop = chatLog.scrollHeight;
        }
      }
    }

    flushSpeakableSentences(true);
    if (heroCopyBtn && fullReply) {
      heroCopyBtn.classList.remove("hidden");
    }

    const hasCustomActions =
      turnMeta && Array.isArray(turnMeta.avatar_actions) && turnMeta.avatar_actions.length > 0;
    if (!hasCustomActions && turnMeta?.plan_used && lastPlanEvent) {
      const allDone = (lastPlanEvent.steps || []).every((s) => s.status === "done");
      if (allDone) {
        window.seanAvatar?.performActions([{ action: "celebrate", duration_seconds: 2.2 }]);
      }
    }

    if (turnMeta) {
      const tags = [];
      if (turnMeta.support_mode && turnMeta.support_mode !== "standard") {
        tags.push(`mode=${turnMeta.support_mode}`);
      }
      if (turnMeta.critique_used) tags.push("independent-critique");
      if (turnMeta.plan_used) tags.push("multi-step-plan");
      if (turnMeta.tools_used && turnMeta.tools_used.length > 0) {
        tags.push(`tools=${turnMeta.tools_used.join(",")}`);
      }
      if (Array.isArray(turnMeta.learned_items) && turnMeta.learned_items.length > 0) {
        tags.push(`auto-learned=${turnMeta.learned_items.length}`);
      }
      if (tags.length > 0) {
        const metaEl = document.createElement("div");
        metaEl.className = "message-meta";
        metaEl.textContent = tags.join(" · ");
        chatLog.appendChild(metaEl);
      }
    }
    if (fullReply) {
      appendFeedbackBar(rawText, fullReply, turnMeta);
      if (
        !ecDismissedForTurn &&
        ["express_feelings", "communicate_to_person"].includes(turnMeta?.emotional_intent)
      ) {
        setExpressionDrawerOpen(true);
      }
    }
    const refreshCalls = [loadConversations(), loadSystemOverview(), loadProjectsAndTasks()];
    if (Array.isArray(turnMeta?.learned_items) && turnMeta.learned_items.length > 0) {
      refreshCalls.push(loadMemories(), loadProfile());
    }
    await Promise.all(refreshCalls);
  } catch (err) {
    const errText = `Error: ${err.message}`;
    assistantEl.textContent = errText;
    if (heroReplyText) {
      heroReplyText.textContent = errText;
      showHeroSpeechBox("Notice");
      scheduleHideHeroSpeechBox(6000);
    }
  } finally {
    isSendingMessage = false;
    sendBtn.disabled = false;
    messageInput.disabled = false;
    if (activeUtterances === 0 && !activeAudio) {
      window.seanAvatar?.setState("idle");
      setWaveformActive(false, "Ready");
      if (!voiceEnabled || (!speechSupported && !serverTtsReady)) {
        const readDelay = fullReply ? Math.min(10000, Math.max(4200, fullReply.length * 42)) : 1400;
        scheduleHideHeroSpeechBox(readDelay);
      } else {
        scheduleHideHeroSpeechBox(2200);
      }
      scheduleVoiceChatResume();
    }
    if (!voiceChatActive) {
      messageInput.focus();
    }
  }
}

function appendFeedbackBar(userPrompt, assistantReply, turnMeta = null) {
  const row = document.createElement("div");
  row.className = "feedback-row";

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "feedback-btn";
  copyBtn.textContent = "📋 Copy";
  copyBtn.addEventListener("click", () => copyToClipboard(assistantReply, copyBtn));

  const upBtn = document.createElement("button");
  upBtn.type = "button";
  upBtn.className = "feedback-btn";
  upBtn.textContent = "👍";
  upBtn.title = "Helpful";

  const downBtn = document.createElement("button");
  downBtn.type = "button";
  downBtn.className = "feedback-btn";
  downBtn.textContent = "👎 Correct";
  downBtn.title = "Needs improvement";

  const speakBtn = document.createElement("button");
  speakBtn.type = "button";
  speakBtn.className = "feedback-btn";
  speakBtn.textContent = "🔊 Speak";
  speakBtn.disabled = !speechSupported && !serverTtsReady;
  speakBtn.addEventListener("click", () => speakFullReply(assistantReply));

  const statusSpan = document.createElement("span");

  upBtn.addEventListener("click", async () => {
    upBtn.disabled = true;
    downBtn.disabled = true;
    await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_prompt: userPrompt,
        assistant_reply: assistantReply,
        rating: "positive",
        conversation_id: activeConversationId,
      }),
    });
    statusSpan.textContent = "Saved feedback.";
    loadSystemOverview();
  });

  downBtn.addEventListener("click", () => {
    if (row.nextElementSibling && row.nextElementSibling.classList.contains("feedback-form")) {
      return;
    }
    const form = document.createElement("form");
    form.className = "feedback-form";
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = "What should S.E.A.N. do differently next time?";
    input.required = true;
    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "btn-primary";
    submitBtn.textContent = "Teach";

    form.append(input, submitBtn);
    row.insertAdjacentElement("afterend", form);
    input.focus();

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submitBtn.disabled = true;
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_prompt: userPrompt,
          assistant_reply: assistantReply,
          rating: "negative",
          correction_note: input.value.trim(),
          conversation_id: activeConversationId,
        }),
      });
      form.remove();
      upBtn.disabled = true;
      downBtn.disabled = true;
      if (res.ok) {
        const outcome = await res.json();
        statusSpan.textContent = outcome.rule
          ? `Learned rule: ${outcome.rule.rule_text}`
          : "Feedback saved.";
        await Promise.all([loadRules(), loadSystemOverview()]);
      }
    });
  });

  row.append(copyBtn, upBtn, downBtn, speakBtn);
  if (turnMeta?.support_mode === "expression_coach") {
    const coachBtn = document.createElement("button");
    coachBtn.type = "button";
    coachBtn.className = "feedback-btn";
    coachBtn.textContent = "🧩 Expression Builder";
    coachBtn.title = "Build a Situation → Feeling → Reason → Need message";
    coachBtn.addEventListener("click", () => {
      ecDismissedForTurn = false;
      setExpressionDrawerOpen(true);
    });
    row.append(coachBtn);
  }
  row.append(statusSpan);
  chatLog.appendChild(row);
}

/* ---------------- Emotional Expression Builder (#6) ---------------- */

const EC_PRESETS = {
  friend: {
    situation: "you interrupted me while I was explaining my idea",
    feeling: "frustrated",
    reason: "I was really excited to share what I built",
    need: "I'd appreciate it if you let me finish before jumping in",
  },
  school: {
    situation: "you laughed in front of everyone when I presented my project",
    feeling: "embarrassed",
    reason: "I worked hard on it and felt put on the spot",
    need: "Next time, can we talk about feedback one-on-one instead?",
  },
  family: {
    situation: "my plans changed without anyone checking with me first",
    feeling: "overwhelmed",
    reason: "I already planned my evening around finishing my work",
    need: "Could you give me a heads-up earlier next time?",
  },
  boundary: {
    situation: "you asked me to cover extra work right before my deadline",
    feeling: "stressed",
    reason: "I don't have enough time left to finish my own tasks well",
    need: "I need to say no this time, though I can help after I wrap mine up",
  },
};

function setExpressionDrawerOpen(open) {
  if (!expressionCoachDrawer) return;
  expressionCoachDrawer.classList.toggle("hidden", !open);
  modeCoachToggleBtn?.classList.toggle("active", open);
  requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
}

function assembleExpressionDraft() {
  const sRaw = ecSituationInput?.value.trim() || "";
  const fRaw = ecFeelingInput?.value.trim() || "";
  const rRaw = ecReasonInput?.value.trim() || "";
  const nRaw = ecNeedInput?.value.trim() || "";

  if (!sRaw && !fRaw && !rRaw && !nRaw) return "";

  const sentences = [];
  const leadParts = [];
  if (sRaw) {
    const cleanS = sRaw.replace(/[.!?]+$/, "");
    leadParts.push(/^when\b/i.test(cleanS) ? cleanS : `When ${cleanS}`);
  }
  if (fRaw) {
    const cleanF = fRaw.replace(/[.!?]+$/, "");
    leadParts.push(/^i\s+feel|^i\s+felt/i.test(cleanF) ? cleanF : `I felt ${cleanF}`);
  }
  if (leadParts.length > 0) {
    let firstSentence = leadParts.join(", ");
    if (rRaw) {
      const cleanR = rRaw.replace(/[.!?]+$/, "");
      firstSentence += /^because\b/i.test(cleanR) ? ` ${cleanR}` : ` because ${cleanR}`;
    }
    sentences.push(`${firstSentence}.`);
  } else if (rRaw) {
    const cleanR = rRaw.replace(/[.!?]+$/, "");
    sentences.push(`${cleanR}.`);
  }

  if (nRaw) {
    const cleanN = nRaw.replace(/[.!?]+$/, "");
    const needFormatted = cleanN.charAt(0).toUpperCase() + cleanN.slice(1);
    sentences.push(`${needFormatted}.`);
  }
  return sentences.join(" ");
}

function updateExpressionPreview() {
  if (!ecPreview) return;
  const draft = assembleExpressionDraft();
  ecPreview.textContent =
    draft || "Fill any parts above (or click a preset) to assemble a clear message.";

  const hasDraft = Boolean(draft);
  if (ecCopyBtn) ecCopyBtn.disabled = !hasDraft;
  if (ecInsertBtn) ecInsertBtn.disabled = !hasDraft;
  if (ecPracticeBtn) ecPracticeBtn.disabled = !hasDraft;

  const currentFeeling = (ecFeelingInput?.value || "").trim().toLowerCase();
  ecFeelingChips.forEach((chip) => {
    chip.classList.toggle("active", (chip.dataset.feeling || "").toLowerCase() === currentFeeling);
  });
}

if (modeCoachToggleBtn && expressionCoachDrawer) {
  modeCoachToggleBtn.addEventListener("click", () => {
    const willOpen = expressionCoachDrawer.classList.contains("hidden");
    if (willOpen) ecDismissedForTurn = false;
    setExpressionDrawerOpen(willOpen);
  });
}

if (ecCloseBtn) {
  ecCloseBtn.addEventListener("click", () => {
    ecDismissedForTurn = true;
    setExpressionDrawerOpen(false);
  });
}

[ecSituationInput, ecFeelingInput, ecReasonInput, ecNeedInput].forEach((el) => {
  el?.addEventListener("input", updateExpressionPreview);
});

ecFeelingChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    if (!ecFeelingInput) return;
    ecFeelingInput.value = chip.dataset.feeling || "";
    updateExpressionPreview();
  });
});

ecPresetBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const preset = EC_PRESETS[btn.dataset.ecPreset];
    if (!preset) return;
    if (ecSituationInput) ecSituationInput.value = preset.situation;
    if (ecFeelingInput) ecFeelingInput.value = preset.feeling;
    if (ecReasonInput) ecReasonInput.value = preset.reason;
    if (ecNeedInput) ecNeedInput.value = preset.need;
    updateExpressionPreview();
  });
});

ecClearBtn?.addEventListener("click", () => {
  if (ecSituationInput) ecSituationInput.value = "";
  if (ecFeelingInput) ecFeelingInput.value = "";
  if (ecReasonInput) ecReasonInput.value = "";
  if (ecNeedInput) ecNeedInput.value = "";
  updateExpressionPreview();
});

ecCopyBtn?.addEventListener("click", () => {
  const draft = assembleExpressionDraft();
  if (draft) copyToClipboard(draft, ecCopyBtn);
});

ecInsertBtn?.addEventListener("click", () => {
  const draft = assembleExpressionDraft();
  if (!draft || !messageInput) return;
  messageInput.value = draft;
  messageInput.style.height = "auto";
  messageInput.style.height = `${Math.min(110, messageInput.scrollHeight)}px`;
  setExpressionDrawerOpen(false);
  messageInput.focus();
});

ecPracticeBtn?.addEventListener("click", () => {
  const draft = assembleExpressionDraft();
  if (!draft) return;
  setExpressionDrawerOpen(false);
  sendMessage(
    `Let's practice saying this: "${draft}" — can you react honestly and tell me how it sounds?`
  );
});

updateExpressionPreview();

/* ---------------- Memory, Profile, Boundaries, Rules ---------------- */

function renderMemories(items, isSearchResult = false) {
  memoryList.textContent = "";
  for (const item of items) {
    const mem = isSearchResult ? item.memory : item;
    const li = document.createElement("li");
    li.className = "item-card";

    const top = document.createElement("div");
    top.className = "item-card-top";
    const meta = document.createElement("span");
    meta.className = "item-meta";
    const dateStr = formatShortDate(mem.created_at);
    const scorePart = isSearchResult ? ` · score=${item.score.toFixed(2)}` : "";
    meta.textContent = `[${mem.category}] ${mem.confidence}${dateStr ? ` · ${dateStr}` : ""}${scorePart}`;

    const actions = document.createElement("div");
    actions.className = "item-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "micro-btn";
    editBtn.textContent = "Edit";

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-icon";
    delBtn.textContent = "×";
    delBtn.title = "Delete memory";
    delBtn.addEventListener("click", async () => {
      await fetch(`/api/memories/${mem.id}`, { method: "DELETE" });
      await Promise.all([loadMemories(), loadSystemOverview()]);
    });

    const body = document.createElement("div");
    body.textContent = mem.content;

    editBtn.addEventListener("click", () => {
      if (li.querySelector(".inline-edit-form")) return;
      const editForm = document.createElement("form");
      editForm.className = "inline-form inline-edit-form";
      editForm.style.marginTop = "8px";
      const textInput = document.createElement("input");
      textInput.type = "text";
      textInput.value = mem.content;
      textInput.required = true;
      const catInput = document.createElement("input");
      catInput.type = "text";
      catInput.value = mem.category;
      catInput.style.maxWidth = "110px";
      const saveBtn = document.createElement("button");
      saveBtn.type = "submit";
      saveBtn.className = "btn-primary";
      saveBtn.textContent = "Save";
      editForm.append(textInput, catInput, saveBtn);
      li.appendChild(editForm);
      textInput.focus();

      editForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const res = await fetch(`/api/memories/${mem.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: textInput.value.trim(),
            category: catInput.value.trim() || "general",
          }),
        });
        if (res.ok) {
          await loadMemories();
        }
      });
    });

    actions.append(editBtn, delBtn);
    top.append(meta, actions);
    li.append(top, body);
    memoryList.appendChild(li);
  }
}

async function loadMemories() {
  const res = await fetch("/api/memories");
  if (!res.ok) return;
  renderMemories(await res.json(), false);
}

async function loadProfile() {
  const res = await fetch("/api/profile");
  if (!res.ok) return;
  const traits = await res.json();
  profileList.textContent = "";

  const grouped = new Map();
  for (const trait of traits) {
    if (!grouped.has(trait.domain)) grouped.set(trait.domain, []);
    grouped.get(trait.domain).push(trait);
  }

  for (const [domain, domainTraits] of grouped.entries()) {
    const groupCard = document.createElement("div");
    groupCard.className = "glass-card";
    const heading = document.createElement("h3");
    heading.textContent = domain.replace(/_/g, " ");
    groupCard.appendChild(heading);

    const ul = document.createElement("ul");
    ul.className = "item-list";

    for (const trait of domainTraits) {
      const li = document.createElement("li");
      li.className = "item-card";

      const top = document.createElement("div");
      top.className = "item-card-top";
      const meta = document.createElement("span");
      meta.className = "item-meta";
      meta.textContent = `${trait.key} · ${trait.confidence} · ${trait.source}`;

      const actions = document.createElement("div");
      actions.className = "item-actions";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "micro-btn";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => {
        document.getElementById("profile-domain-input").value = trait.domain;
        document.getElementById("profile-key-input").value = trait.key;
        document.getElementById("profile-value-input").value = trait.value;
        document.getElementById("profile-confidence-input").value = trait.confidence;
        document.getElementById("profile-value-input").focus();
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn-icon";
      delBtn.textContent = "×";
      delBtn.addEventListener("click", async () => {
        await fetch(
          `/api/profile/${encodeURIComponent(trait.domain)}/${encodeURIComponent(trait.key)}`,
          { method: "DELETE" }
        );
        await Promise.all([loadProfile(), loadSystemOverview()]);
      });

      const body = document.createElement("div");
      body.textContent = trait.value;

      actions.append(editBtn, delBtn);
      top.append(meta, actions);
      li.append(top, body);
      ul.appendChild(li);
    }
    groupCard.appendChild(ul);
    profileList.appendChild(groupCard);
  }
}

async function loadBoundaries() {
  const res = await fetch("/api/boundaries?active_only=false");
  if (!res.ok) return;
  const boundaries = await res.json();

  for (const target of [boundaryList, document.getElementById("nav-boundaries-list")]) {
    if (!target) continue;
    target.textContent = "";
    for (const b of boundaries) {
      const li = document.createElement("li");
      li.className = "item-card";

      const top = document.createElement("div");
      top.className = "item-card-top";
      const meta = document.createElement("span");
      meta.className = "item-meta";
      meta.textContent = `${b.name} · ${b.active ? "active" : "inactive"}`;

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn-icon";
      delBtn.textContent = "×";
      delBtn.addEventListener("click", async () => {
        await fetch(`/api/boundaries/${encodeURIComponent(b.name)}`, { method: "DELETE" });
        await Promise.all([loadBoundaries(), loadSystemOverview()]);
      });

      const body = document.createElement("div");
      body.textContent = b.reason;
      top.append(meta, delBtn);
      li.append(top, body);
      target.appendChild(li);
    }
  }
}

async function loadRules() {
  const res = await fetch("/api/rules");
  if (!res.ok) return;
  const rules = await res.json();
  ruleList.textContent = "";

  if (rules.length === 0) {
    const empty = document.createElement("li");
    empty.className = "item-meta";
    empty.textContent = "No behavioral rules learned yet.";
    ruleList.appendChild(empty);
    return;
  }

  for (const rule of rules) {
    const li = document.createElement("li");
    li.className = "item-card";

    const top = document.createElement("div");
    top.className = "item-card-top";
    const meta = document.createElement("span");
    meta.className = "item-meta";
    meta.textContent = `[${rule.scope}] ${rule.status} · conf=${rule.confidence.toFixed(2)} · seen=${rule.evidence_count}`;

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-icon";
    delBtn.textContent = "×";
    delBtn.addEventListener("click", async () => {
      await fetch(`/api/rules/${rule.id}`, { method: "DELETE" });
      await Promise.all([loadRules(), loadSystemOverview()]);
    });

    const body = document.createElement("div");
    body.textContent = rule.rule_text;

    const actions = document.createElement("div");
    actions.style.marginTop = "6px";
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "btn-secondary";
    const nextStatus = rule.status === "approved" ? "disabled" : "approved";
    toggleBtn.textContent = rule.status === "approved" ? "Disable" : "Approve";
    toggleBtn.addEventListener("click", async () => {
      await fetch(`/api/rules/${rule.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      await Promise.all([loadRules(), loadSystemOverview()]);
    });
    actions.appendChild(toggleBtn);

    top.append(meta, delBtn);
    li.append(top, body, actions);
    ruleList.appendChild(li);
  }
}

/* ---------------- Attachments & Quick Actions ---------------- */

function clearAttachment() {
  pendingAttachment = null;
  if (fileAttachInput) fileAttachInput.value = "";
  if (attachmentPreview) attachmentPreview.classList.add("hidden");
  if (attachmentName) attachmentName.textContent = "";
}

const TEXT_FILE_EXT_RE =
  /\.(txt|md|py|json|csv|html|css|js|ts|jsx|tsx|yaml|yml|toml|log|xml|ini|bat|sh|sql)$/i;

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function prepareBinaryAttachment(file) {
  const isImage = (file.type || "").startsWith("image/");
  if (isImage && file.size > 1_200_000) {
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = dataUrl;
      });
      const maxEdge = 1600;
      const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      const compressed = canvas.toDataURL("image/jpeg", 0.85);
      return {
        kind: "binary",
        name: file.name,
        mime_type: "image/jpeg",
        data_base64: compressed.split(",")[1],
      };
    } catch {
      // Fall through to raw bytes if canvas resize fails
    }
  }
  const buf = await file.arrayBuffer();
  return {
    kind: "binary",
    name: file.name,
    mime_type: file.type || "application/octet-stream",
    data_base64: arrayBufferToBase64(buf),
  };
}

if (attachBtn && fileAttachInput) {
  attachBtn.addEventListener("click", () => fileAttachInput.click());
  fileAttachInput.addEventListener("change", async () => {
    const file = fileAttachInput.files?.[0];
    if (!file) return;
    const isTextLike =
      TEXT_FILE_EXT_RE.test(file.name) ||
      (file.type || "").startsWith("text/") ||
      file.type === "application/json" ||
      file.type === "application/javascript";

    if (isTextLike) {
      const raw = await file.text();
      pendingAttachment = {
        kind: "text",
        name: file.name,
        content: raw.slice(0, 24000),
      };
      attachmentName.textContent = `📎 ${file.name} (${Math.min(raw.length, 24000)} chars)`;
    } else {
      if (file.size > 8_000_000 && !(file.type || "").startsWith("image/")) {
        attachmentName.textContent = `File too large (> 8 MB): ${file.name}`;
        attachmentPreview.classList.remove("hidden");
        pendingAttachment = null;
        return;
      }
      pendingAttachment = await prepareBinaryAttachment(file);
      const icon = (pendingAttachment.mime_type || "").startsWith("image/")
        ? "🖼️"
        : pendingAttachment.mime_type === "application/pdf"
          ? "📄"
          : (pendingAttachment.mime_type || "").startsWith("audio/")
            ? "🎵"
            : "📎";
      const approxKb = Math.max(
        1,
        Math.round((pendingAttachment.data_base64.length * 0.75) / 1024)
      );
      attachmentName.textContent = `${icon} ${file.name} (${approxKb} KB)`;
    }
    attachmentPreview.classList.remove("hidden");
    messageInput.focus();
  });
}

if (attachmentClearBtn) {
  attachmentClearBtn.addEventListener("click", clearAttachment);
}

document.querySelectorAll(".qa-tile").forEach((btn) => {
  btn.addEventListener("click", () => {
    const qa = btn.dataset.qa;
    if (qa === "new_chat") {
      setActiveSection("home");
      startNewChat();
    } else if (qa === "add_memory") {
      setActiveSection("memory");
      memoryContentInput.focus();
    } else if (qa === "start_project") {
      setActiveSection("home");
      messageInput.value = "Help me plan a new project step by step: ";
      messageInput.focus();
    } else if (qa === "learn") {
      setActiveSection("home");
      messageInput.value = "Teach me a practical Python or STEM concept with an example: ";
      messageInput.focus();
    } else if (qa === "creative") {
      setActiveSection("home");
      window.seanAvatar?.performActions([{ action: "wave", say: "Creative mode!" }]);
      messageInput.value = "Let's brainstorm an original idea for ";
      messageInput.focus();
    } else if (qa === "relax") {
      setActiveSection("home");
      setHomeMode("avatar");
      messageInput.value = "Hey Sean, just want to chat and take a break.";
      messageInput.focus();
    }
  });
});

/* ---------------- Event Listeners ---------------- */

navPills.forEach((btn) => {
  btn.addEventListener("click", () => setActiveSection(btn.dataset.nav));
});

sideNavBtns.forEach((btn) => {
  btn.addEventListener("click", () => setActiveSection(btn.dataset.nav));
});

modeAvatarBtn.addEventListener("click", () => setHomeMode("avatar"));
modeChatBtn.addEventListener("click", () => setHomeMode("chat"));

if (heroCopyBtn) {
  heroCopyBtn.addEventListener("click", () => {
    if (lastHeroReplyRaw) copyToClipboard(lastHeroReplyRaw, heroCopyBtn);
  });
}

if (sidebarToggleBtn) {
  sidebarToggleBtn.addEventListener("click", () => {
    openSidebarDrawer(!sidebar.classList.contains("open"));
  });
}

if (sidebarBackdrop) {
  sidebarBackdrop.addEventListener("click", () => openSidebarDrawer(false));
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && sidebar?.classList.contains("open")) {
    openSidebarDrawer(false);
  }
});

studioPropBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const prop = btn.dataset.prop;
    if (prop === "guitar" || prop === "piano") {
      setActiveSection("music");
      window.seanMusic?.selectInstrument?.(prop);
    } else if (prop === "memory") {
      setActiveSection("memory");
    } else if (prop === "projects") {
      setActiveSection("navigation");
    } else if (prop === "intel") {
      setActiveSection("intelligence");
    } else if (prop === "settings") {
      setActiveSection("settings");
    }
  });
});

if (rightPanelToggleBtn) {
  rightPanelToggleBtn.addEventListener("click", () => {
    const collapsed = mirrorBody.classList.toggle("right-collapsed");
    localStorage.setItem(RIGHT_COLLAPSED_KEY, String(collapsed));
    setTimeout(() => window.seanAvatar?.resize?.(), 40);
  });
}

chatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = messageInput.value.trim();
  if (!text && !pendingAttachment) return;
  const outgoingPrompt = text || "Please check this attached file.";
  messageInput.value = "";
  messageInput.style.height = "auto";
  sendMessage(outgoingPrompt);
});

messageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});

messageInput.addEventListener("input", () => {
  messageInput.style.height = "auto";
  messageInput.style.height = `${Math.min(110, messageInput.scrollHeight)}px`;
});

newChatBtn.addEventListener("click", startNewChat);
if (deleteChatBtn) {
  deleteChatBtn.addEventListener("click", () => {
    if (activeConversationId) {
      deleteConversationById(activeConversationId);
    }
  });
}
if (voiceChatBtn) {
  voiceChatBtn.addEventListener("click", () => {
    if (!SpeechRec) return;
    if (voiceChatActive) {
      stopVoiceChat();
      return;
    }
    voiceChatActive = true;
    voiceEnabled = true;
    localStorage.setItem(VOICE_ENABLED_KEY, "true");
    updateVoiceControlsUI();
    updateVoiceChatButtonUI();
    stopSpeaking();
    startMicCapture({ autoSubmit: true });
  });
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.add("hidden"));
    btn.classList.add("active");
    document.getElementById(`tab-${btn.dataset.tab}`).classList.remove("hidden");
  });
});

memorySearchForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const q = memorySearchInput.value.trim();
  if (!q) {
    await loadMemories();
    return;
  }
  const res = await fetch(`/api/memories/search?q=${encodeURIComponent(q)}`);
  if (res.ok) {
    renderMemories(await res.json(), true);
  }
});

memoryResetBtn.addEventListener("click", async () => {
  memorySearchInput.value = "";
  await loadMemories();
});

memoryAddForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const content = memoryContentInput.value.trim();
  if (!content) return;
  await fetch("/api/memories", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content,
      category: memoryCategoryInput.value.trim() || "general",
    }),
  });
  memoryContentInput.value = "";
  await Promise.all([loadMemories(), loadSystemOverview()]);
});

profileAddForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await fetch("/api/profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      domain: document.getElementById("profile-domain-input").value,
      key: document.getElementById("profile-key-input").value,
      value: document.getElementById("profile-value-input").value,
      confidence: document.getElementById("profile-confidence-input").value,
      source: "user_provided",
    }),
  });
  document.getElementById("profile-key-input").value = "";
  document.getElementById("profile-value-input").value = "";
  await Promise.all([loadProfile(), loadSystemOverview()]);
});

boundaryAddForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await fetch("/api/boundaries", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: document.getElementById("boundary-name-input").value,
      reason: document.getElementById("boundary-reason-input").value,
      active: true,
    }),
  });
  document.getElementById("boundary-name-input").value = "";
  document.getElementById("boundary-reason-input").value = "";
  await Promise.all([loadBoundaries(), loadSystemOverview()]);
});

voiceToggleBtn.addEventListener("click", () => {
  voiceEnabled = !voiceEnabled;
  localStorage.setItem(VOICE_ENABLED_KEY, String(voiceEnabled));
  if (!voiceEnabled) stopSpeaking();
  updateVoiceControlsUI();
});

voiceStopBtn.addEventListener("click", () => {
  stopVoiceChat();
  stopSpeaking();
});

if (voiceSelect) {
  voiceSelect.addEventListener("change", () => {
    selectedVoiceName = voiceSelect.value;
    localStorage.setItem(VOICE_NAME_KEY, selectedVoiceName);
  });
}

if (voiceRateInput) {
  voiceRateInput.addEventListener("input", () => {
    voiceRate = parseFloat(voiceRateInput.value);
    localStorage.setItem(VOICE_RATE_KEY, String(voiceRate));
    voiceRateLabel.textContent = `${voiceRate.toFixed(2)}x`;
  });
}

if (voiceTestBtn) {
  voiceTestBtn.addEventListener("click", () => {
    stopSpeaking();
    speakSentence("Hey, I'm Sean. Familiar outside, exceptional inside.");
  });
}

if (voiceDatasetBtn) {
  voiceDatasetBtn.addEventListener("click", async () => {
    const res = await fetch("/api/voice/dataset/init", { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      voiceDatasetStatus.textContent = `Dataset ready at ${data.metadata_path}`;
    }
  });
}

document.querySelectorAll(".avatar-quick-cmd").forEach((btn) => {
  btn.addEventListener("click", () => {
    setActiveSection("home");
    setHomeMode("avatar");
    window.seanAvatar?.performActions([{ action: btn.dataset.cmd }]);
  });
});

const therapistPreviewBtn = document.getElementById("therapist-preview-btn");
if (therapistPreviewBtn) {
  therapistPreviewBtn.addEventListener("click", () => {
    therapistPreviewOn = !therapistPreviewOn;
    therapistPreviewBtn.textContent = therapistPreviewOn
      ? "🎩 Therapist Mode: On"
      : "🎩 Therapist Mode: Off";
    therapistPreviewBtn.classList.toggle("badge-ok", therapistPreviewOn);
    setActiveSection("home");
    setHomeMode("avatar");
    window.seanAvatar?.setEmotionalSupport?.(
      therapistPreviewOn,
      therapistPreviewOn ? "sad" : "neutral"
    );
  });
}

if (workspaceThemeSelect) {
  const savedTheme = localStorage.getItem(WORKSPACE_THEME_KEY) || "studio";
  applyWorkspaceTheme(savedTheme);
  workspaceThemeSelect.addEventListener("change", () => {
    const val = workspaceThemeSelect.value === "midnight" ? "midnight" : "studio";
    localStorage.setItem(WORKSPACE_THEME_KEY, val);
    applyWorkspaceTheme(val);
  });
}

if (glowIntensitySelect) {
  const savedGlow = localStorage.getItem(GLOW_KEY) || "balanced";
  glowIntensitySelect.value = savedGlow;
  document.body.dataset.glow = savedGlow;
  glowIntensitySelect.addEventListener("change", () => {
    const val = glowIntensitySelect.value;
    localStorage.setItem(GLOW_KEY, val);
    document.body.dataset.glow = val;
  });
}

if (weatherCityForm) {
  weatherCityForm.addEventListener("submit", (event) => {
    event.preventDefault();
    localStorage.setItem(WEATHER_CITY_KEY, weatherCityInput.value.trim());
    refreshWeatherIfConfigured();
  });
}

if (ecoToggleBtn) {
  ecoToggleBtn.addEventListener("click", () => {
    ecoMode = !ecoMode;
    localStorage.setItem(ECO_MODE_KEY, String(ecoMode));
    applyEcoModeUI();
  });
}

function setupStandaloneSettings() {
  const panel = document.getElementById("standalone-key-panel");
  if (!panel || !window.SeanStandalone?.isActive()) return;

  panel.classList.remove("hidden");
  const keyInput = document.getElementById("standalone-api-key-input");
  const modelSelect = document.getElementById("standalone-model-select");
  const saveBtn = document.getElementById("standalone-key-save-btn");
  const clearBtn = document.getElementById("standalone-key-clear-btn");
  const exportBtn = document.getElementById("standalone-export-btn");
  const importBtn = document.getElementById("standalone-import-btn");
  const importInput = document.getElementById("standalone-import-input");
  const statusMsg = document.getElementById("standalone-status-msg");

  if (keyInput) keyInput.value = window.SeanStandalone.getApiKey();
  if (modelSelect) modelSelect.value = window.SeanStandalone.getModel();

  if (setupBanner) {
    setupBanner.style.cursor = "pointer";
    setupBanner.addEventListener("click", () => setActiveSection("settings"));
  }

  saveBtn?.addEventListener("click", async () => {
    const val = (keyInput?.value || "").trim();
    if (!val) {
      if (statusMsg) statusMsg.textContent = "Paste a valid Gemini key first.";
      return;
    }
    window.SeanStandalone.setApiKey(val);
    if (modelSelect?.value) window.SeanStandalone.setModel(modelSelect.value);
    if (statusMsg) statusMsg.textContent = "Saved on this device! Ready to chat.";
    await Promise.all([checkHealth(), loadSystemOverview()]);
  });

  clearBtn?.addEventListener("click", async () => {
    window.SeanStandalone.clearApiKey();
    if (keyInput) keyInput.value = "";
    if (statusMsg) statusMsg.textContent = "Cleared device API key.";
    await Promise.all([checkHealth(), loadSystemOverview()]);
  });

  modelSelect?.addEventListener("change", async () => {
    window.SeanStandalone.setModel(modelSelect.value);
    await Promise.all([checkHealth(), loadSystemOverview()]);
  });

  exportBtn?.addEventListener("click", () => {
    const blob = new Blob([window.SeanStandalone.exportBackupJson()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "sean_ipad_backup.json";
    a.click();
    URL.revokeObjectURL(a.href);
  });

  importBtn?.addEventListener("click", () => importInput?.click());
  importInput?.addEventListener("change", async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      window.SeanStandalone.importBackupJson(await file.text());
      if (statusMsg) statusMsg.textContent = "Imported backup cleanly!";
      await Promise.all([
        loadConversations(),
        loadMemories(),
        loadProfile(),
        loadBoundaries(),
        loadSystemOverview(),
      ]);
    } catch {
      if (statusMsg) statusMsg.textContent = "Could not parse backup JSON.";
    } finally {
      importInput.value = "";
    }
  });
}

/* ---------------- Persistent Projects, Tasks & Avatar Customizer ---------------- */

async function loadProjectsAndTasks() {
  try {
    const [pRes, tRes] = await Promise.all([fetch("/api/projects"), fetch("/api/tasks")]);
    if (!pRes.ok || !tRes.ok) return;
    const projects = await pRes.json();
    const tasks = await tRes.json();

    const pList = document.getElementById("projects-list");
    const tSelect = document.getElementById("task-project-select");
    if (tSelect) {
      const prevVal = tSelect.value;
      tSelect.textContent = "";
      const noneOpt = document.createElement("option");
      noneOpt.value = "";
      noneOpt.textContent = "(No project)";
      tSelect.appendChild(noneOpt);
      for (const p of projects) {
        const opt = document.createElement("option");
        opt.value = String(p.id);
        opt.textContent = p.title;
        tSelect.appendChild(opt);
      }
      if (prevVal) tSelect.value = prevVal;
    }

    if (pList) {
      pList.textContent = "";
      if (projects.length === 0) {
        const empty = document.createElement("li");
        empty.className = "item-meta";
        empty.textContent = "No saved projects yet. Add one above or ask S.E.A.N. in chat.";
        pList.appendChild(empty);
      } else {
        for (const p of projects) {
          const li = document.createElement("li");
          li.className = "item-card";
          const top = document.createElement("div");
          top.className = "item-card-top";
          const title = document.createElement("strong");
          title.textContent = `${p.title} (${p.progress_pct}%)`;
          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "micro-btn";
          delBtn.textContent = "Delete";
          delBtn.addEventListener("click", async () => {
            await fetch(`/api/projects/${p.id}`, { method: "DELETE" });
            await Promise.all([loadProjectsAndTasks(), loadSystemOverview()]);
          });
          top.append(title, delBtn);
          const desc = document.createElement("div");
          desc.className = "item-meta";
          desc.textContent = `${p.status}${p.description ? ` · ${p.description}` : ""}`;
          li.append(top, desc);
          pList.appendChild(li);
        }
      }
    }

    const tList = document.getElementById("tasks-list");
    if (tList) {
      tList.textContent = "";
      if (tasks.length === 0) {
        const empty = document.createElement("li");
        empty.className = "item-meta";
        empty.textContent = "No tasks yet. Break a project into small steps above!";
        tList.appendChild(empty);
      } else {
        for (const t of tasks) {
          const li = document.createElement("li");
          li.className = "item-card";
          const top = document.createElement("div");
          top.className = "item-card-top";
          const label = document.createElement("label");
          label.style.display = "flex";
          label.style.alignItems = "center";
          label.style.gap = "8px";
          label.style.cursor = "pointer";
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = Boolean(t.done);
          cb.addEventListener("change", async () => {
            await fetch(`/api/tasks/${t.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ done: cb.checked }),
            });
            await Promise.all([loadProjectsAndTasks(), loadSystemOverview()]);
          });
          const span = document.createElement("span");
          span.textContent = t.title;
          if (t.done) span.style.textDecoration = "line-through";
          label.append(cb, span);
          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "micro-btn";
          delBtn.textContent = "×";
          delBtn.addEventListener("click", async () => {
            await fetch(`/api/tasks/${t.id}`, { method: "DELETE" });
            await Promise.all([loadProjectsAndTasks(), loadSystemOverview()]);
          });
          top.append(label, delBtn);
          li.appendChild(top);
          tList.appendChild(li);
        }
      }
    }

    const ongoingEl = document.getElementById("right-ongoing-list");
    const ongoingBadge = document.getElementById("ongoing-badge");
    if (ongoingEl && !isSendingMessage) {
      const openTasks = tasks.filter((t) => !t.done).slice(0, 4);
      const activeProjs = projects.filter((p) => p.status === "active").slice(0, 2);
      if (activeProjs.length > 0 || openTasks.length > 0) {
        ongoingEl.textContent = "";
        if (ongoingBadge) ongoingBadge.textContent = `${openTasks.length} open`;
        for (const p of activeProjs) {
          const card = document.createElement("div");
          card.className = "ongoing-item";
          card.textContent = `📁 ${p.title} — ${p.progress_pct}%`;
          ongoingEl.appendChild(card);
        }
        for (const t of openTasks) {
          const item = document.createElement("div");
          item.className = "item-meta";
          item.textContent = `• ${t.title}`;
          ongoingEl.appendChild(item);
        }
      }
    }
  } catch {
    // Non-critical panel load
  }
}

function setupProjectsAndTasks() {
  const pForm = document.getElementById("projects-add-form");
  const tForm = document.getElementById("tasks-add-form");
  pForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const titleEl = document.getElementById("project-title-input");
    const descEl = document.getElementById("project-desc-input");
    const title = (titleEl?.value || "").trim();
    if (!title) return;
    await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, description: (descEl?.value || "").trim() }),
    });
    if (titleEl) titleEl.value = "";
    if (descEl) descEl.value = "";
    await Promise.all([loadProjectsAndTasks(), loadSystemOverview()]);
  });

  tForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const titleEl = document.getElementById("task-title-input");
    const projSel = document.getElementById("task-project-select");
    const title = (titleEl?.value || "").trim();
    if (!title) return;
    const pid = projSel?.value ? Number(projSel.value) : null;
    await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, project_id: pid }),
    });
    if (titleEl) titleEl.value = "";
    await Promise.all([loadProjectsAndTasks(), loadSystemOverview()]);
  });
}

async function loadAvatarCustomizer() {
  const form = document.getElementById("avatar-customizer-form");
  if (!form) return;
  try {
    const res = await fetch("/api/avatar/config");
    if (!res.ok) return;
    const cfg = await res.json();
    const modeSel = document.getElementById("avatar-model-mode-select");
    const topEl = document.getElementById("avatar-hoodie-top");
    const botEl = document.getElementById("avatar-hoodie-bottom");
    const pantsEl = document.getElementById("avatar-pants");
    const skinEl = document.getElementById("avatar-skin");
    const hairEl = document.getElementById("avatar-hair");
    if (modeSel && cfg.model_mode) modeSel.value = cfg.model_mode;
    if (topEl && cfg.hoodie_top_color) topEl.value = cfg.hoodie_top_color;
    if (botEl && cfg.hoodie_bottom_color) botEl.value = cfg.hoodie_bottom_color;
    if (pantsEl && cfg.pants_color) pantsEl.value = cfg.pants_color;
    if (skinEl && cfg.skin_color) skinEl.value = cfg.skin_color;
    if (hairEl && cfg.hair_color) hairEl.value = cfg.hair_color;
  } catch {
    // Ignore if unavailable
  }
}

function setupAvatarCustomizer() {
  const form = document.getElementById("avatar-customizer-form");
  const uploadBtn = document.getElementById("avatar-glb-upload-btn");
  const uploadInput = document.getElementById("avatar-glb-upload-input");
  const resetBtn = document.getElementById("avatar-reset-btn");
  const statusEl = document.getElementById("avatar-customizer-status");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      name: "S.E.A.N.",
      age_profile: "14-15",
      model_mode: document.getElementById("avatar-model-mode-select")?.value || "auto",
      hoodie_top_color: document.getElementById("avatar-hoodie-top")?.value || "#facc15",
      hoodie_bottom_color: document.getElementById("avatar-hoodie-bottom")?.value || "#2563eb",
      pants_color: document.getElementById("avatar-pants")?.value || "#111827",
      skin_color: document.getElementById("avatar-skin")?.value || "#eab696",
      hair_color: document.getElementById("avatar-hair")?.value || "#1f1b18",
      shoe_color: "#f8fafc",
      target_fps: 30,
    };
    const res = await fetch("/api/avatar/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      if (statusEl) statusEl.textContent = "Appearance applied!";
      await window.seanAvatar?.reloadAppearance?.();
    }
  });

  uploadBtn?.addEventListener("click", () => uploadInput?.click());
  uploadInput?.addEventListener("change", async () => {
    const file = uploadInput.files?.[0];
    if (!file) return;
    if (window.SeanStandalone?.isActive()) {
      if (statusEl) statusEl.textContent = "Custom .glb upload requires the laptop server.";
      uploadInput.value = "";
      return;
    }
    const buf = await file.arrayBuffer();
    const b64 = arrayBufferToBase64(buf);
    const res = await fetch("/api/avatar/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: file.name, data_base64: b64 }),
    });
    if (res.ok) {
      if (statusEl) statusEl.textContent = `Loaded custom avatar: ${file.name}`;
      await loadAvatarCustomizer();
      await window.seanAvatar?.reloadAppearance?.();
    } else {
      const err = await res.json().catch(() => ({}));
      if (statusEl) statusEl.textContent = err.detail || "Upload failed.";
    }
    uploadInput.value = "";
  });

  resetBtn?.addEventListener("click", async () => {
    const res = await fetch("/api/avatar/reset", { method: "POST" });
    if (res.ok) {
      if (statusEl) statusEl.textContent = "Reset to default S.E.A.N. avatar.";
      await loadAvatarCustomizer();
      await window.seanAvatar?.reloadAppearance?.();
    }
  });
}

if (speechSupported) {
  populateVoices();
  window.speechSynthesis.onvoiceschanged = populateVoices;
}

async function init() {
  if (window.__MIRROR_STANDALONE__ === true && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  applyWorkspaceTheme(localStorage.getItem(WORKSPACE_THEME_KEY) || "studio");
  const rightCollapsedPref = localStorage.getItem(RIGHT_COLLAPSED_KEY);
  mirrorBody.classList.toggle("right-collapsed", rightCollapsedPref !== "false");
  updateClockAndDate();
  setInterval(updateClockAndDate, 1000);
  applyEcoModeUI();
  setupStandaloneSettings();
  setupAvatarCustomizer();
  setupProjectsAndTasks();
  setupMicInput();
  window.seanAvatar?.setSceneOverlayHandler?.((kind, payload = {}) => {
    const card = document.getElementById("hero-code-card");
    const titleEl = document.getElementById("hero-code-title");
    const bodyEl = document.getElementById("hero-code-body");
    if (!card) return;
    if (kind === "show_code") {
      if (titleEl) titleEl.textContent = String(payload.title || "LIVE CODE");
      if (bodyEl) {
        bodyEl.textContent = String(
          payload.code ||
            "def solve_step_by_step(data):\n    clean = [x for x in data if x]\n    return len(clean)\n\nprint(solve_step_by_step([1, 2, 3]))"
        );
      }
      card.classList.remove("hero-code-hidden");
    } else if (kind === "hide_code") {
      card.classList.add("hero-code-hidden");
    }
  });
  updateVoiceControlsUI();
  setHomeMode(homeMode);

  await Promise.all([
    checkHealth(),
    loadVoiceStatus(),
    loadConversations(),
    loadSystemOverview(),
    loadProjectsAndTasks(),
    loadAvatarCustomizer(),
    refreshWeatherIfConfigured(),
  ]);
  if (activeConversationId) {
    await selectConversation(activeConversationId);
  }
}

init();
