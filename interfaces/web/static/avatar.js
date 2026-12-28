/**
 * S.E.A.N. 3D Interactive Companion (Phase 8 - Draggable, Click-to-Talk, Human-Like)
 * Stylized human-proportioned 14-15 year-old boy in a yellow-top / blue-bottom hoodie
 * and black pants. Supports dragging anywhere on screen, click-to-talk speech,
 * eye cursor-tracking, autonomous chair sitting, and laptop/book work poses.
 */

(function initSeanAvatarModule() {
  const stage = document.getElementById("avatar-stage");
  const hitbox = document.getElementById("avatar-hitbox");
  const bubble = document.getElementById("avatar-bubble");
  const modeBtn = document.getElementById("avatar-mode-btn");

  if (!stage || !hitbox || !bubble || !modeBtn) return;

  const isOverlay = stage.dataset.overlay === "true";
  const isHero = stage.dataset.hero === "true";
  const AVATAR_MODE_KEY = isOverlay ? "sean_pet_mode" : "sean_avatar_mode";
  const AVATAR_POS_KEY = isOverlay ? "sean_pet_pos" : "sean_avatar_pos";
  const MODES = isOverlay ? ["walk", "dock"] : ["walk", "dock", "off"];
  const STAGE_W = 320;
  const STAGE_H = 380;
  const OVERLAY_WIN_W = 340;
  const OVERLAY_WIN_H = 490;

  let overlayBounds = {
    width: window.screen?.availWidth || window.innerWidth || 1366,
    height: window.screen?.availHeight || window.innerHeight || 768,
  };
  let lastWindowX = null;
  let lastWindowY = null;
  let lastMoveIpcAt = 0;
  let overlayDragInFlight = false;
  let useNativeDrag = false;
  let typingPause = false;
  let hoverPause = false;
  let idleChatterTimer = 14;

  function getViewportWidth() {
    return isOverlay ? overlayBounds.width : window.innerWidth;
  }

  function getViewportHeight() {
    return isOverlay ? overlayBounds.height : window.innerHeight;
  }

  function getStageTopMin() {
    return isOverlay ? 0 : 48;
  }

  function getStageOuterWidth() {
    return isOverlay ? OVERLAY_WIN_W : STAGE_W;
  }

  function getStageOuterHeight() {
    return isOverlay ? OVERLAY_WIN_H : STAGE_H;
  }

  let mode = localStorage.getItem(AVATAR_MODE_KEY) || "walk";
  if (!MODES.includes(mode)) mode = "walk";

  let chatState = "idle"; // idle | listening | thinking | talking
  let activity = "walking"; // walking | sitting_idle | working_laptop | reading_book | stretching
  let activityTimer = 5.0;
  let sitBlend = 0;
  let chairScale = 0;
  let chairVisible = false;

  // Central Avatar Behaviour Controller & Presence Engine state
  let behaviourState = "IDLE"; // IDLE | LISTENING | THINKING | SPEAKING | SPEECH_PAUSE | EXPLAINING | WALKING | SITTING | EMOTIONAL_SUPPORT
  let speechSessionActive = false;
  let speechAudioPlaying = false;
  let speechCooldownTimer = 0;
  let speechPauseTimer = 0;
  let speechPausePunct = "";
  let speechContextStyle = "casual"; // casual | technical | excited | serious | reassuring
  let facialExpression = "neutral"; // neutral | curious | thoughtful | concerned | excited | confused | warm

  // Audio-driven & word-driven lip sync state (closed unless real audio is playing)
  let lipRmsLevel = 0;
  let lipWordPulse = 0;
  let lipWordWidth = 1.05;
  let lipCurrentOpen = 0.16;
  let lipCurrentWidth = 1.08;
  let lipHasSignalThisSession = false;
  let glbMouthRig = null;
  let sharedLipAudioCtx = null;

  // Eye intelligence & micro-saccades
  let gazeSaccadeX = 0;
  let gazeSaccadeY = 0;
  let nextSaccadeAt = 3.2;

  // Context-aware gesture cycle state
  let activeGestureType = "open_palm";
  let nextGestureSwitchAt = 2.4;
  let listenNodTimer = 2.2;

  // Classic British Gentleman Emotional Support Persona state
  let emotionalSupportActive = false;
  let supportOutfitBlend = 0;
  let cushionScale = 0;
  let cushionVisible = false;

  let rafId = null;
  let lastFrameTime = 0;
  let externalPaused = false;
  const isMobileTouch =
    Boolean(window.matchMedia?.("(pointer: coarse)")?.matches) ||
    /iPad|iPhone|Android/i.test(navigator.userAgent || "");
  let ecoMode = localStorage.getItem("mirror_eco_mode") !== "false" || isMobileTouch;
  let bubbleTimer = null;
  let waveTimer = 0;
  let actionQueue = [];
  let activeCommand = null;
  let commandElapsed = 0;
  let commandDuration = 2.4;

  // Screen position of the floating stage (or desktop OS window in overlay mode)
  let stageX = Math.max(16, Math.min(getViewportWidth() - getStageOuterWidth() - 24, 260));
  let stageY = Math.max(getStageTopMin(), getViewportHeight() - getStageOuterHeight());
  let walkDir = 1;
  let pinnedCustomSpot = false;

  try {
    const saved = JSON.parse(localStorage.getItem(AVATAR_POS_KEY) || "null");
    if (saved && typeof saved.x === "number" && typeof saved.y === "number") {
      stageX = saved.x;
      stageY = saved.y;
      pinnedCustomSpot = Boolean(saved.pinned);
    }
  } catch {
    // Ignore invalid saved coordinates
  }

  // Pointer drag state & cursor look target
  let isDragging = false;
  let dragStartClientX = 0;
  let dragStartClientY = 0;
  let dragStartStageX = 0;
  let dragStartStageY = 0;
  let dragMoved = false;
  let dragPickupSfxPlayed = false;
  let isFalling = false;
  let fallTargetY = 0;
  let fallVelY = 0;
  let fallVisualY = 0;
  let hurtTimer = 0;
  let hurtBounce = 0;
  let bzzzCooldown = 0;
  let danceBeatCooldown = 0;
  let typingCooldown = 0;
  let pointerNormX = 0;
  let pointerNormY = 0;

  const YELL_QUIPS = [
    "Oww!! Hey! Why did you drop me like that?!",
    "Ow!! My knees! Put me down gently next time!",
    "Oww! Hey! I'm not a sack of potatoes, stop dropping me!",
    "HEY!! Watch where you drop me — that actually hurt!",
  ];
  let yellIndex = 0;

  const HOVER_QUIPS = [
    "Hey... are you planning to move me somewhere?!",
    "Whoa, easy with that mouse cursor — what are you up to?",
    "Hold on! Don't even think about dropping me again!",
    "Wait... why are you hovering over me like that?",
  ];
  let hoverIndex = 0;
  let lastHoverAt = 0;

  const PUNCH_QUIPS = [
    "Oww!! Why did you punch me?!",
    "Ow!! Hey! Stop hitting me — just type in chat!",
    "Oww! Double-clicking my head actually hurts!",
    "HEY!! What was that punch for?!",
  ];
  let punchIndex = 0;

  const RIGHTCLICK_QUIPS = [
    "Whoa! Trying to inspect my brain? Use the chat box!",
    "Hey, right-click tickles! Did you need a shortcut?",
    "No secret menu back here — just me!",
  ];
  let rightClickIndex = 0;

  const WHEEL_QUIPS = [
    "Haha, hey — stop spinning me, I'm getting dizzy!",
    "Whoa! Easy on the scroll wheel!",
  ];
  let wheelIndex = 0;
  let lastWheelAt = 0;
  let pendingClickTimer = null;

  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(ctx, { type = "sine", f0 = 440, f1 = 440, dur = 0.12, vol = 0.1, delay = 0 }) {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t0);
    if (f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.015, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function playNoiseBurst(ctx, { dur = 0.1, vol = 0.08, cutoff = 1200, filterType = "lowpass" }) {
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  function playSfx(kind, { background = false } = {}) {
    const ctx = ensureAudio();
    if (!ctx) return;
    if (background && ctx.state !== "running") return;

    if (kind === "pickup") {
      playTone(ctx, { type: "sine", f0: 270, f1: 520, dur: 0.11, vol: 0.09 });
    } else if (kind === "fall") {
      playTone(ctx, { type: "triangle", f0: 620, f1: 150, dur: 0.28, vol: 0.12 });
    } else if (kind === "thud") {
      playTone(ctx, { type: "sine", f0: 145, f1: 38, dur: 0.18, vol: 0.22 });
      playNoiseBurst(ctx, { dur: 0.12, vol: 0.14, cutoff: 420, filterType: "lowpass" });
    } else if (kind === "punch") {
      playNoiseBurst(ctx, { dur: 0.08, vol: 0.22, cutoff: 950, filterType: "lowpass" });
      playTone(ctx, { type: "triangle", f0: 240, f1: 52, dur: 0.15, vol: 0.22 });
    } else if (kind === "hover") {
      playTone(ctx, { type: "sine", f0: 380, f1: 470, dur: 0.09, vol: 0.06 });
    } else if (kind === "tickle") {
      playTone(ctx, { type: "sine", f0: 560, f1: 820, dur: 0.09, vol: 0.08 });
      playTone(ctx, { type: "sine", f0: 760, f1: 580, dur: 0.09, vol: 0.07, delay: 0.08 });
    } else if (kind === "bzzz") {
      const t0 = ctx.currentTime;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(118, t0);
      osc.frequency.linearRampToValueAtTime(98, t0 + 0.55);
      filter.type = "lowpass";
      filter.frequency.value = 380;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.065, t0 + 0.12);
      gain.gain.linearRampToValueAtTime(0.055, t0 + 0.42);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.62);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.65);
    } else if (kind === "jump") {
      playTone(ctx, { type: "sine", f0: 230, f1: 600, dur: 0.18, vol: 0.13 });
    } else if (kind === "backflip") {
      playTone(ctx, { type: "triangle", f0: 300, f1: 780, dur: 0.26, vol: 0.12 });
      playTone(ctx, { type: "sine", f0: 587, f1: 880, dur: 0.14, vol: 0.1, delay: 0.22 });
    } else if (kind === "spin") {
      playNoiseBurst(ctx, { dur: 0.24, vol: 0.08, cutoff: 1400, filterType: "bandpass" });
      playTone(ctx, { type: "sine", f0: 340, f1: 540, dur: 0.22, vol: 0.08 });
    } else if (kind === "celebrate") {
      playTone(ctx, { type: "triangle", f0: 523.25, f1: 523.25, dur: 0.11, vol: 0.11, delay: 0 });
      playTone(ctx, { type: "triangle", f0: 659.25, f1: 659.25, dur: 0.11, vol: 0.11, delay: 0.11 });
      playTone(ctx, { type: "triangle", f0: 783.99, f1: 1046.5, dur: 0.24, vol: 0.13, delay: 0.22 });
    } else if (kind === "dance") {
      playTone(ctx, { type: "triangle", f0: 150, f1: 95, dur: 0.08, vol: 0.07 });
      playTone(ctx, { type: "sine", f0: 440, f1: 520, dur: 0.06, vol: 0.04, delay: 0.04 });
    } else if (kind === "wave" || kind === "click") {
      playTone(ctx, { type: "sine", f0: 520, f1: 660, dur: 0.09, vol: 0.08 });
      playTone(ctx, { type: "sine", f0: 660, f1: 780, dur: 0.1, vol: 0.08, delay: 0.08 });
    } else if (kind === "bow") {
      playTone(ctx, { type: "sine", f0: 440, f1: 370, dur: 0.2, vol: 0.08 });
    } else if (kind === "stretch" || kind === "stand") {
      playTone(ctx, { type: "sine", f0: 260, f1: 420, dur: 0.22, vol: 0.08 });
    } else if (kind === "chair" || kind === "sit") {
      playNoiseBurst(ctx, { dur: 0.09, vol: 0.05, cutoff: 600, filterType: "lowpass" });
      playTone(ctx, { type: "sine", f0: 210, f1: 145, dur: 0.11, vol: 0.06 });
    } else if (kind === "typing") {
      playNoiseBurst(ctx, { dur: 0.025, vol: 0.035, cutoff: 2600, filterType: "highpass" });
    } else if (kind === "page") {
      playNoiseBurst(ctx, { dur: 0.14, vol: 0.05, cutoff: 2200, filterType: "bandpass" });
    } else if (kind === "swim_pool" || kind === "splash") {
      playNoiseBurst(ctx, { dur: 0.28, vol: 0.14, cutoff: 1350, filterType: "bandpass" });
      playTone(ctx, { type: "sine", f0: 290, f1: 680, dur: 0.16, vol: 0.09, delay: 0.05 });
    } else if (kind === "teach_board") {
      playNoiseBurst(ctx, { dur: 0.16, vol: 0.06, cutoff: 820, filterType: "lowpass" });
      playTone(ctx, { type: "triangle", f0: 440, f1: 587, dur: 0.14, vol: 0.07, delay: 0.08 });
    } else if (kind === "show_code") {
      playTone(ctx, { type: "sine", f0: 520, f1: 880, dur: 0.12, vol: 0.08 });
      playTone(ctx, { type: "sine", f0: 780, f1: 1120, dur: 0.14, vol: 0.07, delay: 0.08 });
    } else if (kind === "science_lab" || kind === "idea_bulb") {
      playTone(ctx, { type: "sine", f0: 587, f1: 880, dur: 0.14, vol: 0.08 });
      playTone(ctx, { type: "sine", f0: 880, f1: 1320, dur: 0.18, vol: 0.09, delay: 0.09 });
    } else if (kind === "rocket_launch") {
      playNoiseBurst(ctx, { dur: 0.48, vol: 0.14, cutoff: 520, filterType: "lowpass" });
      playTone(ctx, { type: "sawtooth", f0: 95, f1: 260, dur: 0.42, vol: 0.08 });
    } else if (kind === "music_vibe") {
      playTone(ctx, { type: "triangle", f0: 523.25, f1: 659.25, dur: 0.16, vol: 0.09 });
      playTone(ctx, { type: "triangle", f0: 783.99, f1: 987.77, dur: 0.18, vol: 0.08, delay: 0.11 });
    } else if (kind === "coffee_break") {
      playTone(ctx, { type: "sine", f0: 392, f1: 523.25, dur: 0.18, vol: 0.07 });
    }
  }

  const ACTIVITY_QUIPS = {
    working_laptop: [
      "I'm testing a new Python function right now. Need anything?",
      "Checking my memory index so I can help faster.",
      "Reviewing our code cleanly — click send whenever you're ready.",
    ],
    reading_book: [
      "Just reading up on AI architecture notes.",
      "Reviewing what we learned so far — what's next?",
      "Taking a quick study break in my chair.",
    ],
    sitting_idle: [
      "Hey! I'm just relaxing here. What are we working on?",
      "Familiar outside, exceptional inside. Ask me anything!",
      "Drag me anywhere on your screen if you want a better spot.",
    ],
    stretching: [
      "Quick stretch break! Ready whenever you are.",
      "Back in action — what should we build next?",
    ],
    walking: [
      "Hey! Click or drag me anywhere you want.",
      "Need me to calculate something or search the web?",
      "Got an assumption you want me to double-check?",
    ],
  };
  const HERO_CLICK_QUIPS = [
    "Familiar outside, exceptional inside. Ask me anything!",
    "Need me to calculate something, explore an idea, or check your code?",
    "Always ready when you want to test an assumption!",
  ];
  let quipIndex = 0;

  const SPONTANEOUS_QUIPS = [
    "Hey! Ask me anything in that box above my head.",
    "You know you can drag me anywhere on screen — just don't drop me!",
    "Double-click me if you dare... actually, please don't punch me.",
    "Got a tough math or Python bug? Type it right above me!",
    "Tell me to jump, spin, dance, or do a backflip whenever you want.",
    "I'm keeping an eye on your cursor — thinking about moving me?",
  ];
  let chatterIndex = 0;

  function clampStagePosition(forceIpc = false) {
    if (isHero) return;
    stageX = Math.max(0, Math.min(getViewportWidth() - getStageOuterWidth(), stageX));
    stageY = Math.max(getStageTopMin(), Math.min(getViewportHeight() - getStageOuterHeight(), stageY));
    const rx = Math.round(stageX);
    const ry = Math.round(stageY);
    if (isOverlay) {
      const nowMs = performance.now();
      if (
        window.pywebview?.api?.move_to &&
        (rx !== lastWindowX || ry !== lastWindowY) &&
        (forceIpc || nowMs - lastMoveIpcAt >= 50)
      ) {
        lastWindowX = rx;
        lastWindowY = ry;
        lastMoveIpcAt = nowMs;
        window.pywebview.api.move_to(rx, ry);
      }
    } else {
      stage.style.left = `${rx}px`;
      stage.style.top = `${ry}px`;
    }
  }

  function saveStagePosition() {
    try {
      localStorage.setItem(
        AVATAR_POS_KEY,
        JSON.stringify({ x: Math.round(stageX), y: Math.round(stageY), pinned: pinnedCustomSpot })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  function showBubble(text, durationMs = 5200) {
    bubble.textContent = text;
    bubble.classList.remove("hidden");
    if (bubbleTimer) clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      bubble.classList.add("hidden");
    }, text.length > 90 ? Math.max(durationMs, 8500) : durationMs);
  }

  function updateModeButton() {
    const labels = {
      walk: "🧍 Avatar: Auto",
      dock: "🧍 Avatar: Sit",
      off: "🧍 Avatar: Off",
    };
    modeBtn.textContent = labels[mode] || "🧍 Avatar: Auto";
    modeBtn.classList.toggle("badge-ok", mode !== "off");
    stage.classList.toggle("hidden", mode === "off");
  }

  if (typeof window.THREE === "undefined") {
    modeBtn.textContent = "🧍 Avatar N/A";
    modeBtn.disabled = true;
    stage.classList.add("hidden");
    return;
  }

  const THREE = window.THREE;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !isMobileTouch,
      powerPreference: "low-power",
    });
  } catch {
    modeBtn.textContent = "🧍 WebGL N/A";
    modeBtn.disabled = true;
    stage.classList.add("hidden");
    return;
  }

  renderer.setPixelRatio(
    ecoMode || isMobileTouch ? 1 : Math.min(window.devicePixelRatio || 1, 2)
  );
  renderer.setSize(STAGE_W, STAGE_H);
  renderer.setClearColor(0x000000, isHero ? 1 : 0);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = isHero ? 0.96 : 1.18;
  if (isHero) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  if (isHero) {
    scene.background = new THREE.Color(0x111311);
  }
  // 3/4 Corner Perspective so walls, bed, desk, floor & S.E.A.N. read cleanly in deep 3D!
  const camera = new THREE.PerspectiveCamera(isHero ? 42 : 36, STAGE_W / STAGE_H, 0.1, 35);
  const HERO_CAM_DEFAULTS = {
    theta: -0.29,
    phi: 0.163,
    dist: 4.32,
    targetX: 0.14,
    targetY: 0.86,
    targetZ: -0.35,
  };
  const heroCamOrbit = {
    theta: HERO_CAM_DEFAULTS.theta,
    phi: HERO_CAM_DEFAULTS.phi,
    dist: HERO_CAM_DEFAULTS.dist,
    targetX: HERO_CAM_DEFAULTS.targetX,
    targetY: HERO_CAM_DEFAULTS.targetY,
    targetZ: HERO_CAM_DEFAULTS.targetZ,
  };

  function applyHeroCamera() {
    if (!isHero) return;
    // Strict front-hemisphere clamps: allow horizontal & vertical orbit, NEVER behind back wall!
    heroCamOrbit.theta = Math.max(-0.56, Math.min(0.56, heroCamOrbit.theta));
    heroCamOrbit.phi = Math.max(0.06, Math.min(0.76, heroCamOrbit.phi));
    heroCamOrbit.dist = Math.max(2.25, Math.min(5.2, heroCamOrbit.dist));

    const cosPhi = Math.cos(heroCamOrbit.phi);
    const sinPhi = Math.sin(heroCamOrbit.phi);
    let cx = heroCamOrbit.targetX + heroCamOrbit.dist * cosPhi * Math.sin(heroCamOrbit.theta);
    let cy = heroCamOrbit.targetY + heroCamOrbit.dist * sinPhi;
    let cz = heroCamOrbit.targetZ + heroCamOrbit.dist * cosPhi * Math.cos(heroCamOrbit.theta);

    // Keep camera strictly inside open front half of room (z >= 1.55, x in [-2.52, 2.52], y in [0.45, 2.66])
    cx = Math.max(-2.52, Math.min(2.52, cx));
    cy = Math.max(0.45, Math.min(2.66, cy));
    cz = Math.max(1.55, cz);

    camera.position.set(cx, cy, cz);
    camera.lookAt(heroCamOrbit.targetX, heroCamOrbit.targetY, heroCamOrbit.targetZ);
  }

  function resetHeroCamera() {
    heroCamOrbit.theta = HERO_CAM_DEFAULTS.theta;
    heroCamOrbit.phi = HERO_CAM_DEFAULTS.phi;
    heroCamOrbit.dist = HERO_CAM_DEFAULTS.dist;
    applyHeroCamera();
  }

  if (isHero) {
    applyHeroCamera();
  } else {
    camera.position.set(0, 1.12, 3.45);
    camera.lookAt(0, 1.05, 0);
  }

  function resizeRendererToStage() {
    if (!isHero) return;
    const w = Math.max(220, stage.clientWidth || STAGE_W);
    const h = Math.max(220, stage.clientHeight || STAGE_H);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  if (isHero && typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => resizeRendererToStage());
    ro.observe(stage);
  }

  // Moody Chiaroscuro Room Lighting (Low ambient fill + Crisp Directional Shadow Key + Warm Lamp Pools)
  const hemiLight = new THREE.HemisphereLight(
    isHero ? 0xdbeafe : 0xfffbeb,
    isHero ? 0x1a130d : 0x1e293b,
    isHero ? 0.24 : 0.88
  );
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(isHero ? 0xbfd8ff : 0xfff7ed, isHero ? 0.85 : 0.95);
  keyLight.position.set(isHero ? -2.6 : 2.8, isHero ? 3.4 : 5.2, isHero ? 1.8 : 4.4);
  if (isHero) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(ecoMode ? 1024 : 2048, ecoMode ? 1024 : 2048);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.camera.left = -3.4;
    keyLight.shadow.camera.right = 3.4;
    keyLight.shadow.camera.top = 3.2;
    keyLight.shadow.camera.bottom = -2.0;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    keyLight.shadow.radius = 2.8;
  }
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(isHero ? 0xffdfb8 : 0x93c5fd, isHero ? 0.22 : 0.35);
  fillLight.position.set(2.4, 2.0, 2.6);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(isHero ? 0xffa73b : 0x38bdf8, isHero ? 0.28 : 0.38);
  rimLight.position.set(isHero ? 1.2 : -2.0, isHero ? 1.8 : 3.5, isHero ? -1.8 : -3.5);
  scene.add(rimLight);

  function enableShadowsOnObject(obj, { cast = true, receive = true } = {}) {
    if (!isHero || !obj) return;
    obj.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = cast;
        child.receiveShadow = receive;
      }
    });
  }

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const chairGroup = new THREE.Group();
  const cushionGroup = new THREE.Group();
  root.add(chairGroup);
  root.add(cushionGroup);
  root.add(bodyGroup);
  scene.add(root);

  const scenePropsGroup = new THREE.Group();
  scene.add(scenePropsGroup);

  const HERO_BED_SIT = { x: 0.48, z: 0.72, yaw: -0.14 };
  const HERO_BED_CORNER = { x: 0.18, z: 0.72, yaw: 0.06 };
  const HERO_DESK_PICKUP = { x: -0.58, z: -0.78, yaw: Math.PI };
  const HERO_CODE_RIGHT = { x: 0.88, z: 0.72, yaw: -0.24 };

  let heroPos = { x: HERO_BED_SIT.x, z: HERO_BED_SIT.z };
  let heroWalkQueue = [];
  let heroLaptopState = "on_desk"; // on_desk | to_desk_get | grabbing | to_bed_get | with_sean | to_desk_put | putting | to_bed_idle
  let heroLaptopChoreoTimer = 0;
  let heroHasLaptop = false;
  let heroWorldMode = "bedroom"; // bedroom | pool
  let heroCodeOverlayActive = false;
  let sceneOverlayCallback = null;

  function makeErosionNoiseMaps() {
    const size = 128;
    const bumpC = document.createElement("canvas");
    const roughC = document.createElement("canvas");
    bumpC.width = roughC.width = size;
    bumpC.height = roughC.height = size;
    const bc = bumpC.getContext("2d");
    const rc = roughC.getContext("2d");
    const bImg = bc.createImageData(size, size);
    const rImg = rc.createImageData(size, size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const nx = (x / size) * Math.PI * 2;
        const ny = (y / size) * Math.PI * 2;
        const fbm =
          Math.sin(nx * 2 + Math.cos(ny * 3)) * 0.45 +
          Math.cos(ny * 5 - Math.sin(nx * 4)) * 0.30 +
          Math.sin((x * 12.9898 + y * 78.233)) * 0.25;
        const bv = Math.max(0, Math.min(255, Math.round(128 + fbm * 28)));
        const rv = Math.max(140, Math.min(250, Math.round(205 + fbm * 32)));
        const idx = (y * size + x) * 4;
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
        bImg.data[idx + 3] = 255;
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    bc.putImageData(bImg, 0, 0);
    rc.putImageData(rImg, 0, 0);
    const wrap = (c) => {
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(6, 4);
      return t;
    };
    return { bumpMap: wrap(bumpC), roughnessMap: wrap(roughC) };
  }

  function makePosterArtTexture(variant = 1) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 320;
    const cx = c.getContext("2d");
    if (variant === 1) {
      // Warm Golden-Hour Ridge + Night Stars Poster
      const sky = cx.createLinearGradient(0, 0, 0, 320);
      sky.addColorStop(0, "#243b61");
      sky.addColorStop(0.50, "#8f4e38");
      sky.addColorStop(1, "#f59e0b");
      cx.fillStyle = sky;
      cx.fillRect(0, 0, 256, 320);
      cx.fillStyle = "#fde68a";
      cx.beginPath();
      cx.arc(172, 112, 36, 0, Math.PI * 2);
      cx.fill();
      cx.fillStyle = "#ffffff";
      for (const [sx, sy] of [[38, 42], [92, 28], [210, 56], [64, 88], [134, 52], [224, 92]]) {
        cx.fillRect(sx, sy, 4, 4);
      }
      cx.fillStyle = "#2b3831";
      cx.beginPath();
      cx.moveTo(0, 240);
      cx.lineTo(78, 158);
      cx.lineTo(148, 212);
      cx.lineTo(208, 148);
      cx.lineTo(256, 206);
      cx.lineTo(256, 320);
      cx.lineTo(0, 320);
      cx.closePath();
      cx.fill();
      cx.fillStyle = "#0e1311";
      cx.fillRect(0, 265, 256, 55);
      cx.fillStyle = "rgba(245, 242, 235, 0.85)";
      cx.font = "bold 18px sans-serif";
      cx.fillText("HORIZON", 22, 298);
    } else {
      // Minimalist Studio Acoustic Vinyl & Soundwave Print
      const bg = cx.createLinearGradient(0, 0, 256, 320);
      bg.addColorStop(0, "#121c22");
      bg.addColorStop(1, "#1e2e2a");
      cx.fillStyle = bg;
      cx.fillRect(0, 0, 256, 320);
      cx.strokeStyle = "#f59e0b";
      cx.lineWidth = 5;
      cx.beginPath();
      cx.arc(128, 132, 68, 0, Math.PI * 2);
      cx.stroke();
      cx.fillStyle = "#0f171a";
      cx.beginPath();
      cx.arc(128, 132, 54, 0, Math.PI * 2);
      cx.fill();
      cx.fillStyle = "#6ee7b7";
      cx.beginPath();
      cx.arc(128, 132, 16, 0, Math.PI * 2);
      cx.fill();
      cx.fillStyle = "#f59e0b";
      for (let i = 0; i < 16; i += 1) {
        const h = 14 + Math.round(Math.abs(Math.sin(i * 0.7)) * 38);
        cx.fillRect(26 + i * 13, 255 - h / 2, 7, h);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function makeWoodPbrMaps(baseRgb = [108, 72, 43]) {
    const size = 128;
    const diffC = document.createElement("canvas");
    const roughC = document.createElement("canvas");
    const bumpC = document.createElement("canvas");
    diffC.width = roughC.width = bumpC.width = size;
    diffC.height = roughC.height = bumpC.height = size;
    const dc = diffC.getContext("2d");
    const rc = roughC.getContext("2d");
    const bc = bumpC.getContext("2d");
    dc.fillStyle = `rgb(${baseRgb[0]}, ${baseRgb[1]}, ${baseRgb[2]})`;
    dc.fillRect(0, 0, size, size);
    rc.fillStyle = "rgb(138, 138, 138)";
    rc.fillRect(0, 0, size, size);
    bc.fillStyle = "rgb(128, 128, 128)";
    bc.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 2) {
      const wave = Math.sin(y * 0.28) * 14 + Math.cos(y * 0.65) * 7;
      const d = Math.max(-24, Math.min(24, Math.round(wave)));
      dc.fillStyle = `rgb(${Math.max(10, baseRgb[0] + d)}, ${Math.max(8, baseRgb[1] + Math.round(d * 0.7))}, ${Math.max(6, baseRgb[2] + Math.round(d * 0.45))})`;
      dc.fillRect(0, y, size, 2);
      const rVal = 115 + (d > 0 ? 32 : -18);
      rc.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rc.fillRect(0, y, size, 2);
      const bVal = 128 + d * 2;
      bc.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bc.fillRect(0, y, size, 2);
    }

    const wrap = (canvas, isColor) => {
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      if (isColor) tex.encoding = THREE.sRGBEncoding;
      return tex;
    };
    return {
      map: wrap(diffC, true),
      roughnessMap: wrap(roughC, false),
      bumpMap: wrap(bumpC, false),
    };
  }

  function makeFabricPbrMaps(baseHex, weaveHex, repeatCount = 5) {
    const size = 128;
    const diffC = document.createElement("canvas");
    const bumpC = document.createElement("canvas");
    diffC.width = bumpC.width = size;
    diffC.height = bumpC.height = size;
    const dc = diffC.getContext("2d");
    const bc = bumpC.getContext("2d");
    dc.fillStyle = baseHex;
    dc.fillRect(0, 0, size, size);
    bc.fillStyle = "#686868";
    bc.fillRect(0, 0, size, size);
    dc.fillStyle = weaveHex;
    bc.fillStyle = "#b8b8b8";
    for (let y = 0; y < size; y += 4) {
      for (let x = y % 8 === 0 ? 0 : 2; x < size; x += 4) {
        dc.fillRect(x, y, 2, 1);
        bc.fillRect(x, y, 2, 2);
      }
    }
    const wrap = (c, isColor) => {
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatCount, repeatCount);
      if (isColor) t.encoding = THREE.sRGBEncoding;
      return t;
    };
    return { map: wrap(diffC, true), bumpMap: wrap(bumpC, false) };
  }

  function makeRugTexture() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const cx = c.getContext("2d");
    cx.fillStyle = "#262c2b";
    cx.fillRect(0, 0, 128, 128);
    cx.strokeStyle = "#b47b38";
    cx.lineWidth = 6;
    cx.strokeRect(10, 10, 108, 108);
    cx.strokeStyle = "#3c4a47";
    cx.lineWidth = 2;
    for (let i = 20; i <= 108; i += 14) {
      cx.beginPath();
      cx.moveTo(20, i);
      cx.lineTo(108, i);
      cx.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function makeTileTexture(c1, c2) {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const cx = c.getContext("2d");
    cx.fillStyle = c1;
    cx.fillRect(0, 0, 128, 128);
    cx.strokeStyle = c2;
    cx.lineWidth = 2;
    for (let i = 0; i <= 128; i += 32) {
      cx.beginPath();
      cx.moveTo(i, 0);
      cx.lineTo(i, 128);
      cx.moveTo(0, i);
      cx.lineTo(128, i);
      cx.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 5);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function createLaptopMesh(screenHex = 0x38bdf8, openAngle = -0.35, faceBack = false) {
    const grp = new THREE.Group();
    const aluMat = new THREE.MeshPhysicalMaterial({
      color: 0x6b7788,
      metalness: 0.84,
      roughness: 0.22,
      clearcoat: 0.65,
      clearcoatRoughness: 0.16,
      envMapIntensity: 1.35,
    });
    const darkKey = new THREE.MeshStandardMaterial({ color: 0x161b22, roughness: 0.65 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.015, 0.22), aluMat);
    const kbPad = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.004, 0.12), darkKey);
    kbPad.position.set(0, 0.009, -0.02);
    const trackpad = new THREE.Mesh(
      new THREE.BoxGeometry(0.10, 0.003, 0.065),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.5, roughness: 0.28 })
    );
    trackpad.position.set(0, 0.009, 0.068);

    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.008, -0.105);
    lidPivot.rotation.x = openAngle;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.21, 0.011), aluMat);
    lid.position.set(0, 0.105, 0);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.29, 0.18),
      new THREE.MeshStandardMaterial({
        color: screenHex,
        emissive: screenHex,
        emissiveIntensity: 0.92,
        roughness: 0.12,
      })
    );
    screen.position.set(0, 0.105, 0.0065);
    const lidLogo = new THREE.Mesh(
      new THREE.CircleGeometry(0.014, 14),
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.85,
        roughness: 0.2,
      })
    );
    lidLogo.rotation.y = Math.PI;
    lidLogo.position.set(0, 0.11, -0.0068);
    lidPivot.add(lid, screen, lidLogo);
    grp.add(base, kbPad, trackpad, lidPivot);
    if (faceBack) {
      grp.rotation.y = Math.PI;
    }
    return grp;
  }

  function buildGiEnvironmentMaps() {
    if (!isHero || typeof THREE.PMREMGenerator !== "function") return null;
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();

      const buildBake = (builder) => {
        const giScene = new THREE.Scene();
        builder(giScene);
        const rt = pmrem.fromScene(giScene, 0.045);
        return rt;
      };

      const bedroomRT = buildBake((s) => {
        s.background = new THREE.Color(0x232621);
        const floorBounce = new THREE.Mesh(
          new THREE.PlaneGeometry(12, 12),
          new THREE.MeshBasicMaterial({ color: 0x7a5130 })
        );
        floorBounce.rotation.x = -Math.PI / 2;
        floorBounce.position.y = -2.5;
        const windowGlow = new THREE.Mesh(
          new THREE.PlaneGeometry(5, 4),
          new THREE.MeshBasicMaterial({ color: 0x9cc3ec })
        );
        windowGlow.rotation.y = Math.PI / 2;
        windowGlow.position.set(-5.5, 1.2, -0.5);
        const deskLampOrb = new THREE.Mesh(
          new THREE.SphereGeometry(1.1, 12, 10),
          new THREE.MeshBasicMaterial({ color: 0xffb347 })
        );
        deskLampOrb.position.set(-2.5, 1.5, -3.5);
        const bedLampOrb = new THREE.Mesh(
          new THREE.SphereGeometry(0.95, 12, 10),
          new THREE.MeshBasicMaterial({ color: 0xffa03a })
        );
        bedLampOrb.position.set(4.5, 0.8, -2.0);
        s.add(floorBounce, windowGlow, deskLampOrb, bedLampOrb);
      });

      const poolRT = buildBake((s) => {
        s.background = new THREE.Color(0x8fd6fb);
        const waterBounce = new THREE.Mesh(
          new THREE.PlaneGeometry(12, 12),
          new THREE.MeshBasicMaterial({ color: 0x22d3ee })
        );
        waterBounce.rotation.x = -Math.PI / 2;
        waterBounce.position.y = -2.5;
        const sunDisc = new THREE.Mesh(
          new THREE.SphereGeometry(1.2, 12, 10),
          new THREE.MeshBasicMaterial({ color: 0xfff8dc })
        );
        sunDisc.position.set(3, 5, 3);
        s.add(waterBounce, sunDisc);
      });

      pmrem.dispose();
      return { bedroomRT, poolRT };
    } catch {
      return null;
    }
  }

  function createHeroEnvironments() {
    if (!isHero) return null;

    const giMaps = buildGiEnvironmentMaps();
    if (giMaps?.bedroomRT?.texture) {
      scene.environment = giMaps.bedroomRT.texture;
    }

    // Real-time Spherical Harmonics LightProbe + Soft Indirect Bounce Lights (Global Illumination)
    let heroLightProbe = null;
    if (typeof THREE.LightProbe === "function" && typeof THREE.SphericalHarmonics3 === "function") {
      heroLightProbe = new THREE.LightProbe();
      heroLightProbe.intensity = 0.24;
      const sh = heroLightProbe.sh;
      sh.coefficients[0].set(0.32, 0.28, 0.24); // Deep moody sage room GI
      sh.coefficients[1].set(0.11, 0.06, -0.02); // Oak floor warm upward bounce
      sh.coefficients[2].set(-0.06, -0.02, 0.12); // Window cool sky fill
      sh.coefficients[3].set(0.14, 0.07, -0.03); // Warm lamp side bounce
      scene.add(heroLightProbe);
    }

    const woodPbr = makeWoodPbrMaps([144, 98, 58]);
    woodPbr.map.repeat.set(2, 1);
    woodPbr.roughnessMap.repeat.set(2, 1);
    woodPbr.bumpMap.repeat.set(2, 1);
    const erosionPbr = makeErosionNoiseMaps();
    const fabricWallPbr = makeFabricPbrMaps("#2b302a", "#252a24", 8);
    const fabricBedPbr = makeFabricPbrMaps("#2a3b4c", "#21303f", 5);
    const poster1ArtTex = makePosterArtTexture(1);
    const poster2ArtTex = makePosterArtTexture(2);

    // ============ 1. TEENAGER BEDROOM (PBR + InstancedMesh + Emissive + GI) ============
    const bedroomGroup = new THREE.Group();
    const proceduralShellGroup = new THREE.Group();
    bedroomGroup.add(proceduralShellGroup);

    // #1 PROCEDURAL INSTANCING: 75 Free-Roaming Dust Motes drifting across the whole room (falling/rising several inches)
    const moteCount = 75;
    const dustMotes = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.008, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe9c2, transparent: true, opacity: 0.42 }),
      moteCount
    );
    dustMotes.userData.isNonInteractive = true;
    const dustMoteData = [];
    const moteDummy = new THREE.Object3D();
    for (let m = 0; m < moteCount; m += 1) {
      const s1 = Math.sin(m * 12.9898) * 43758.5453;
      const s2 = Math.sin(m * 78.233) * 19341.123;
      const r1 = s1 - Math.floor(s1);
      const r2 = s2 - Math.floor(s2);
      const baseX = -2.5 + r1 * 4.9;
      const baseY = 0.30 + r2 * 2.05;
      const baseZ = -1.72 + (((m * 0.37) % 1) * 3.45);
      dustMoteData.push({
        x: baseX,
        baseY,
        z: baseZ,
        vx: (r1 - 0.5) * 0.11,
        vz: (r2 - 0.5) * 0.11,
        ampY: 0.16 + (m % 5) * 0.032, // falls & rises ~6-12 inches cleanly!
        freqY: 0.38 + (m % 7) * 0.07,
        phase: m * 1.17,
        scale: 0.65 + (m % 4) * 0.18,
      });
      moteDummy.position.set(baseX, baseY, baseZ);
      moteDummy.scale.setScalar(dustMoteData[m].scale);
      moteDummy.updateMatrix();
      dustMotes.setMatrixAt(m, moteDummy.matrix);
    }
    dustMotes.instanceMatrix.needsUpdate = true;
    bedroomGroup.add(dustMotes);

    // Outside Window Daylight (soft directional key through open window + soft gradient light mist)
    const oakBounceLight = new THREE.PointLight(0xb8773c, 0.22, 5.2, 1.8);
    oakBounceLight.position.set(0.1, 0.35, 0.4);
    const windowBounceLight = new THREE.PointLight(0xaad4ff, 0.68, 6.2, 1.5);
    windowBounceLight.position.set(-2.45, 1.58, -0.35);

    const windowSunLight = new THREE.DirectionalLight(0xfff1d6, 1.05);
    windowSunLight.position.set(-4.8, 3.1, 0.15);
    windowSunLight.target.position.set(0.35, 0.0, -0.05);
    windowSunLight.castShadow = true;
    windowSunLight.shadow.mapSize.set(ecoMode ? 1024 : 2048, ecoMode ? 1024 : 2048);
    windowSunLight.shadow.camera.near = 0.8;
    windowSunLight.shadow.camera.far = 11.0;
    windowSunLight.shadow.camera.left = -2.8;
    windowSunLight.shadow.camera.right = 2.8;
    windowSunLight.shadow.camera.top = 2.6;
    windowSunLight.shadow.camera.bottom = -2.2;
    windowSunLight.shadow.bias = -0.0004;
    windowSunLight.shadow.radius = 3.6;

    const beamC = document.createElement("canvas");
    beamC.width = 128;
    beamC.height = 128;
    const bcx = beamC.getContext("2d");
    const bGrad = bcx.createLinearGradient(0, 0, 128, 0);
    bGrad.addColorStop(0.0, "rgba(220, 238, 255, 0.38)");
    bGrad.addColorStop(0.55, "rgba(220, 238, 255, 0.12)");
    bGrad.addColorStop(1.0, "rgba(220, 238, 255, 0.0)");
    bcx.fillStyle = bGrad;
    bcx.fillRect(0, 0, 128, 128);
    const vFade = bcx.createLinearGradient(0, 0, 0, 128);
    vFade.addColorStop(0.0, "rgba(0,0,0,1)");
    vFade.addColorStop(0.22, "rgba(0,0,0,0)");
    vFade.addColorStop(0.78, "rgba(0,0,0,0)");
    vFade.addColorStop(1.0, "rgba(0,0,0,1)");
    bcx.globalCompositeOperation = "destination-out";
    bcx.fillStyle = vFade;
    bcx.fillRect(0, 0, 128, 128);
    const beamTex = new THREE.CanvasTexture(beamC);
    beamTex.encoding = THREE.sRGBEncoding;

    const windowSunBeam = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 1.35),
      new THREE.MeshBasicMaterial({
        map: beamTex,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    windowSunBeam.position.set(-1.55, 1.25, -0.35);
    windowSunBeam.rotation.set(0.0, 0.0, -0.34);
    windowSunBeam.userData.isNonInteractive = true;

    bedroomGroup.add(oakBounceLight, windowBounceLight, windowSunLight, windowSunLight.target, windowSunBeam);

    // Dark subfloor base under beveled instanced planks
    const subfloorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(8.5, 6.8),
      new THREE.MeshStandardMaterial({ color: 0x1a120b, roughness: 0.9 })
    );
    subfloorMesh.rotation.x = -Math.PI / 2;
    subfloorMesh.position.y = -0.002;
    subfloorMesh.receiveShadow = true;
    proceduralShellGroup.add(subfloorMesh);

    // #1 PROCEDURAL INSTANCING: 96 Beveled 3D Oak Floor Planks (1 draw call!)
    const plankCols = 8;
    const plankRows = 12;
    const plankGeom = new THREE.BoxGeometry(0.98, 0.016, 0.49);
    const plankMat = new THREE.MeshStandardMaterial({
      map: woodPbr.map,
      roughnessMap: woodPbr.roughnessMap,
      bumpMap: woodPbr.bumpMap,
      bumpScale: 0.01,
      roughness: 0.46,
      metalness: 0.04,
      envMapIntensity: 0.95,
    });
    const instancedPlanks = new THREE.InstancedMesh(plankGeom, plankMat, plankCols * plankRows);
    instancedPlanks.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();
    let plankIdx = 0;
    for (let r = 0; r < plankRows; r += 1) {
      const zPos = -2.2 + r * 0.51;
      const offset = (r % 2) * 0.48;
      for (let c = 0; c < plankCols; c += 1) {
        const xPos = -3.8 + c * 1.01 + offset;
        dummy.position.set(xPos, 0.004, zPos);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        instancedPlanks.setMatrixAt(plankIdx, dummy.matrix);
        const tintShift = (((r * 7 + c * 13) % 9) - 4) * 0.015;
        tmpCol.setRGB(1.0 + tintShift, 0.96 + tintShift * 0.8, 0.9 + tintShift * 0.6);
        instancedPlanks.setColorAt(plankIdx, tmpCol);
        plankIdx += 1;
      }
    }
    instancedPlanks.instanceMatrix.needsUpdate = true;
    if (instancedPlanks.instanceColor) instancedPlanks.instanceColor.needsUpdate = true;
    proceduralShellGroup.add(instancedPlanks);

    const rugMesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.014, 1.75),
      new THREE.MeshStandardMaterial({
        map: makeRugTexture(),
        bumpMap: fabricWallPbr.bumpMap,
        bumpScale: 0.016,
        roughness: 0.94,
        envMapIntensity: 0.55,
      })
    );
    rugMesh.position.set(-0.22, 0.016, 0.42);
    rugMesh.receiveShadow = true;
    proceduralShellGroup.add(rugMesh);

    const wallMat = new THREE.MeshStandardMaterial({
      map: fabricWallPbr.map,
      bumpMap: fabricWallPbr.bumpMap,
      bumpScale: 0.008,
      roughness: 0.88,
      envMapIntensity: 0.65,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      map: woodPbr.map,
      roughness: 0.55,
      color: 0x5c4636,
    });
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 3.6), wallMat);
    backWall.position.set(0, 1.8, -1.95);
    backWall.receiveShadow = true;
    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 3.6), wallMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-2.78, 1.8, 0.6);
    leftWall.receiveShadow = true;
    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 3.6), wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(2.78, 1.8, 0.6);
    rightWall.receiveShadow = true;

    const backBaseboard = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.12, 0.04), trimMat);
    backBaseboard.position.set(0, 0.06, -1.93);
    const leftBaseboard = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 6.8), trimMat);
    leftBaseboard.position.set(-2.76, 0.06, 0.6);
    const rightBaseboard = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 6.8), trimMat);
    rightBaseboard.position.set(2.76, 0.06, 0.6);
    proceduralShellGroup.add(backWall, leftWall, rightWall, backBaseboard, leftBaseboard, rightBaseboard);

    // #1 PROCEDURAL INSTANCING: Recessed Architectural Wainscoting Wall Moldings on Back Wall
    const wainscotCount = 5;
    const instancedMoldings = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.12, 0.62, 0.025),
      new THREE.MeshStandardMaterial({ color: 0x323830, roughness: 0.8, envMapIntensity: 0.7 }),
      wainscotCount
    );
    for (let w = 0; w < wainscotCount; w += 1) {
      dummy.position.set(-2.2 + w * 1.18, 0.46, -1.935);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      instancedMoldings.setMatrixAt(w, dummy.matrix);
    }
    instancedMoldings.instanceMatrix.needsUpdate = true;
    proceduralShellGroup.add(instancedMoldings);

    // Left bedroom window with PBR glass & emissive daylight
    const winGroup = new THREE.Group();
    winGroup.position.set(-2.75, 1.48, -0.35);
    winGroup.rotation.y = Math.PI / 2;
    const winFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.36, 1.12, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x45392e, roughness: 0.58 })
    );
    const winSky = new THREE.Mesh(
      new THREE.PlaneGeometry(1.22, 0.98),
      new THREE.MeshPhysicalMaterial({
        color: 0x8bb6e8,
        emissive: 0x6f9ed2,
        emissiveIntensity: 0.62,
        roughness: 0.08,
        metalness: 0.1,
        clearcoat: 1.0,
        envMapIntensity: 1.2,
      })
    );
    winSky.position.z = 0.032;
    const winMullionV = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.98, 0.04), trimMat);
    winMullionV.position.z = 0.036;
    const winMullionH = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.04, 0.04), trimMat);
    winMullionH.position.z = 0.036;
    winGroup.add(winFrame, winSky, winMullionV, winMullionH);
    proceduralShellGroup.add(winGroup);

    // Framed wall posters & shelf with Instanced Books
    const poster1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.76, 0.025),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.3 })
    );
    poster1.position.set(-1.55, 1.56, -1.92);
    const poster1Art = new THREE.Mesh(
      new THREE.PlaneGeometry(0.48, 0.66),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 })
    );
    poster1Art.position.set(-1.55, 1.56, -1.905);
    const poster2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.52, 0.025),
      new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.4, metalness: 0.3 })
    );
    poster2.position.set(0.65, 1.62, -1.92);
    const poster2Art = new THREE.Mesh(
      new THREE.PlaneGeometry(0.58, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })
    );
    poster2Art.position.set(0.65, 1.62, -1.905);

    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.04, 0.22),
      new THREE.MeshStandardMaterial({ map: woodPbr.map, color: 0x6b4d35, roughness: 0.5 })
    );
    shelf.position.set(1.62, 1.56, -1.82);

    // #1 PROCEDURAL INSTANCING: 7 Shelf Books
    const bookColors = [0x2563eb, 0xd97706, 0x059669, 0xdc2626, 0x64748b, 0x8b5cf6, 0x0284c7];
    const instancedBooks = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.044, 0.20, 0.15),
      new THREE.MeshStandardMaterial({ roughness: 0.62, envMapIntensity: 0.8 }),
      bookColors.length
    );
    for (let b = 0; b < bookColors.length; b += 1) {
      dummy.position.set(1.26 + b * 0.052, 1.68, -1.82);
      dummy.rotation.set(0, 0, b === bookColors.length - 1 ? 0.18 : 0);
      dummy.scale.set(1, 0.9 + (b % 3) * 0.12, 1);
      dummy.updateMatrix();
      instancedBooks.setMatrixAt(b, dummy.matrix);
      tmpCol.setHex(bookColors[b]);
      instancedBooks.setColorAt(b, tmpCol);
    }
    instancedBooks.instanceMatrix.needsUpdate = true;
    if (instancedBooks.instanceColor) instancedBooks.instanceColor.needsUpdate = true;
    dummy.scale.set(1, 1, 1);
    proceduralShellGroup.add(poster1, poster1Art, poster2, poster2Art, shelf, instancedBooks);

    // Subtle teenager acoustic guitar leaning against left back wall
    const bgGuitar = new THREE.Group();
    const gWood = new THREE.MeshPhysicalMaterial({
      color: 0xc27738,
      roughness: 0.34,
      clearcoat: 0.55,
      clearcoatRoughness: 0.2,
    });
    const gNeckMat = new THREE.MeshStandardMaterial({ color: 0x3a2415, roughness: 0.6 });
    const gBodyLow = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 16), gWood);
    gBodyLow.rotation.x = Math.PI / 2;
    gBodyLow.position.y = 0.22;
    const gBodyHi = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.08, 16), gWood);
    gBodyHi.rotation.x = Math.PI / 2;
    gBodyHi.position.y = 0.39;
    const gNeck = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.48, 0.028), gNeckMat);
    gNeck.position.y = 0.68;
    bgGuitar.add(gBodyLow, gBodyHi, gNeck);
    bgGuitar.position.set(-2.35, 0.02, -1.35);
    bgGuitar.rotation.set(-0.18, 0.58, -0.08);
    bedroomGroup.add(bgGuitar);

    // ---- DESK IN THE BACK (PBR Wood + Instanced Mechanical Keyboard + Emissive RGB + Ceramic Mug + Lamp) ----
    const deskGroup = new THREE.Group();
    deskGroup.position.set(-0.58, 0, -1.42);
    const deskWoodMat = new THREE.MeshStandardMaterial({
      map: woodPbr.map,
      roughnessMap: woodPbr.roughnessMap,
      bumpMap: woodPbr.bumpMap,
      bumpScale: 0.01,
      color: 0x7c5738,
      roughness: 0.44,
      metalness: 0.05,
      envMapIntensity: 1.0,
    });
    const deskLegMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.35, metalness: 0.72 });

    const desktop = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.055, 0.68), deskWoodMat);
    desktop.position.set(0, 0.74, 0);
    deskGroup.add(desktop);
    for (const [lx, lz] of [
      [-0.71, -0.28],
      [0.71, -0.28],
      [-0.71, 0.28],
      [0.71, 0.28],
    ]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.72, 0.045), deskLegMat);
      leg.position.set(lx, 0.36, lz);
      deskGroup.add(leg);
    }

    // Dark felt desk pad
    const deskPad = new THREE.Mesh(
      new THREE.BoxGeometry(0.88, 0.008, 0.40),
      new THREE.MeshStandardMaterial({ bumpMap: fabricWallPbr.bumpMap, color: 0x1c1f22, roughness: 0.92 })
    );
    deskPad.position.set(-0.04, 0.771, 0.05);
    deskGroup.add(deskPad);

    // Mechanical Keyboard with Emissive Underglow + #1 PROCEDURAL INSTANCING: 60 Keycaps!
    const kbBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.015, 0.14),
      new THREE.MeshPhysicalMaterial({ color: 0x22262c, metalness: 0.65, roughness: 0.35, clearcoat: 0.3 })
    );
    kbBody.position.set(-0.04, 0.782, 0.14);
    const kbBacklight = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.004, 0.12),
      new THREE.MeshStandardMaterial({
        color: 0xffa73b,
        emissive: 0xff9f2e,
        emissiveIntensity: 0.95,
        roughness: 0.3,
      })
    );
    kbBacklight.position.set(-0.04, 0.789, 0.14);

    const kbCols = 15;
    const kbRows = 4;
    const instancedKeycaps = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.019, 0.009, 0.019),
      new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.08 }),
      kbCols * kbRows
    );
    let keyIdx = 0;
    for (let kr = 0; kr < kbRows; kr += 1) {
      for (let kc = 0; kc < kbCols; kc += 1) {
        dummy.position.set(-0.20 + kc * 0.023, 0.795, 0.10 + kr * 0.026);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        instancedKeycaps.setMatrixAt(keyIdx, dummy.matrix);
        tmpCol.setHex(kc === 0 || (kr === 0 && kc === 14) ? 0xd97706 : 0x1e293b);
        instancedKeycaps.setColorAt(keyIdx, tmpCol);
        keyIdx += 1;
      }
    }
    instancedKeycaps.instanceMatrix.needsUpdate = true;
    if (instancedKeycaps.instanceColor) instancedKeycaps.instanceColor.needsUpdate = true;
    deskGroup.add(kbBody, kbBacklight, instancedKeycaps);

    // PBR Ergonomic Mouse with Emissive Amber Wheel
    const mouseBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 12, 10),
      new THREE.MeshPhysicalMaterial({ color: 0x262a30, roughness: 0.28, clearcoat: 0.5 })
    );
    mouseBody.scale.set(0.85, 0.55, 1.38);
    mouseBody.position.set(0.24, 0.786, 0.14);
    const mouseLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.008, 0.008, 0.018),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 1.0 })
    );
    mouseLed.position.set(0.24, 0.802, 0.115);
    deskGroup.add(mouseBody, mouseLed);

    // Glossy PBR Glazed Ceramic Mug with Coffee + Steam
    const deskMugGroup = new THREE.Group();
    deskMugGroup.position.set(0.46, 0.768, -0.02);
    const ceramicMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4efe6,
      roughness: 0.12,
      metalness: 0.04,
      clearcoat: 0.95,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.25,
    });
    const mugBody = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.040, 0.095, 18), ceramicMat);
    mugBody.position.y = 0.048;
    const mugCoffee = new THREE.Mesh(
      new THREE.CircleGeometry(0.038, 14),
      new THREE.MeshPhysicalMaterial({ color: 0x2e1a0e, roughness: 0.1, clearcoat: 0.9 })
    );
    mugCoffee.rotation.x = -Math.PI / 2;
    mugCoffee.position.y = 0.092;
    const mugHandle = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.007, 8, 12), ceramicMat);
    mugHandle.position.set(0.046, 0.050, 0);
    const deskMugSteam = new THREE.Mesh(
      new THREE.SphereGeometry(0.024, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xfafaf9, transparent: true, opacity: 0.34 })
    );
    deskMugSteam.position.set(0, 0.13, 0);
    deskMugGroup.add(mugBody, mugCoffee, mugHandle, deskMugSteam);
    deskGroup.add(deskMugGroup);

    // Desk Lamp (Emissive shade + inner emissive bulb + PointLight)
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.022, 14), deskLegMat);
    lampBase.position.set(-0.56, 0.778, -0.14);
    const lampPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.014, 0.36, 10),
      new THREE.MeshPhysicalMaterial({ color: 0xd4a353, metalness: 0.85, roughness: 0.22, clearcoat: 0.4 })
    );
    lampPost.position.set(-0.56, 0.96, -0.14);
    const lampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.13, 16, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0xf8e7c2,
        emissive: 0xffa73b,
        emissiveIntensity: 1.35,
        roughness: 0.35,
        side: THREE.DoubleSide,
      })
    );
    lampShade.position.set(-0.53, 1.15, -0.10);
    lampShade.rotation.z = -0.25;
    const lampBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.028, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xffcc66, emissiveIntensity: 2.2 })
    );
    lampBulb.position.set(-0.53, 1.12, -0.09);
    deskGroup.add(lampBase, lampPost, lampShade, lampBulb);

    const deskLampLight = new THREE.PointLight(0xffa73b, 0.72, 2.6, 2.0);
    deskLampLight.position.set(-1.07, 1.07, -1.46);
    bedroomGroup.add(deskLampLight);

    // Interactive Mug Steam & Laptop on the Desk (world coords so Blender GLB swap preserves them!)
    deskGroup.remove(deskMugSteam);
    deskMugSteam.position.set(-0.12, 0.898, -1.44);
    bedroomGroup.add(deskMugSteam);

    const deskLaptopGroup = createLaptopMesh(0x38bdf8, -1.35, false);
    deskLaptopGroup.position.set(-0.62, 0.782, -1.50);
    bedroomGroup.add(deskLaptopGroup);
    proceduralShellGroup.add(deskGroup);

    // ---- TEENAGER BED (PBR Fabric + Wood + Emissive Nightstand Lamp + Bedside Laptop) ----
    const bedGroup = new THREE.Group();
    const bedFrameMat = new THREE.MeshStandardMaterial({
      map: woodPbr.map,
      bumpMap: woodPbr.bumpMap,
      bumpScale: 0.01,
      color: 0x523c2a,
      roughness: 0.52,
    });
    const mattressMat = new THREE.MeshStandardMaterial({
      bumpMap: fabricBedPbr.bumpMap,
      bumpScale: 0.012,
      color: 0xebe6dc,
      roughness: 0.88,
    });
    const blanketMat = new THREE.MeshStandardMaterial({
      map: fabricBedPbr.map,
      bumpMap: fabricBedPbr.bumpMap,
      bumpScale: 0.015,
      roughness: 0.9,
      envMapIntensity: 0.65,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      bumpMap: fabricBedPbr.bumpMap,
      color: 0xc2782e,
      roughness: 0.84,
    });
    const pillowMat = new THREE.MeshStandardMaterial({
      bumpMap: fabricBedPbr.bumpMap,
      color: 0xf5f2eb,
      roughness: 0.88,
    });

    // Bed positioned so front-left mattress corner rests near (x=0.05..0.15, z=0.38) at y=0.425
    const bedCenterX = 0.86;
    const bedCenterZ = -0.26;
    const bedBase = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.22, 1.94), bedFrameMat);
    bedBase.position.set(bedCenterX, 0.14, bedCenterZ);
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.92, 0.08), bedFrameMat);
    headboard.position.set(bedCenterX, 0.46, bedCenterZ - 0.97);
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.20, 1.88), mattressMat);
    mattress.position.set(bedCenterX, 0.325, bedCenterZ); // Top sits cleanly at y = 0.425
    const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.59, 0.14, 1.24), blanketMat);
    blanket.position.set(bedCenterX, 0.365, bedCenterZ + 0.30);
    const blanketFold = new THREE.Mesh(new THREE.BoxGeometry(1.595, 0.05, 0.22), stripeMat);
    blanketFold.position.set(bedCenterX, 0.415, bedCenterZ - 0.22);

    for (const px of [-0.36, 0.36]) {
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.11, 0.34), pillowMat);
      pillow.position.set(bedCenterX + px, 0.47, bedCenterZ - 0.72);
      pillow.rotation.x = 0.14;
      bedGroup.add(pillow);
    }
    bedGroup.add(bedBase, headboard, mattress, blanket, blanketFold);

    // Nightstand + small warm lamp beside bed
    const nightstand = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.44), bedFrameMat);
    nightstand.position.set(1.94, 0.26, -0.84);
    const nsShade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.12, 0.16, 14),
      new THREE.MeshStandardMaterial({
        color: 0xf7e7c4,
        emissive: 0xffa73b,
        emissiveIntensity: 0.7,
      })
    );
    nsShade.position.set(1.94, 0.68, -0.84);
    const bedLampLight = new THREE.PointLight(0xff9e38, 0.70, 2.6, 2.0);
    bedLampLight.position.set(1.98, 0.69, -0.86);
    bedroomGroup.add(bedLampLight);
    bedGroup.add(nightstand, nsShade);

    // Interactive Bedside Laptop (world coords cleanly on bed mattress beside S.E.A.N.)
    const bedsideLaptopGroup = createLaptopMesh(0x38bdf8, -0.32);
    bedsideLaptopGroup.position.set(0.56, 0.445, 0.42);
    bedsideLaptopGroup.rotation.y = -0.35;
    bedsideLaptopGroup.visible = false;
    bedroomGroup.add(bedsideLaptopGroup);

    proceduralShellGroup.add(bedGroup);
    enableShadowsOnObject(bedroomGroup, { cast: true, receive: true });
    subfloorMesh.castShadow = false;
    instancedPlanks.castShadow = false;
    rugMesh.castShadow = false;
    backWall.castShadow = false;
    leftWall.castShadow = false;
    rightWall.castShadow = false;
    scene.add(bedroomGroup);

    // ============ 2. ACTUAL OUTDOOR 3D SWIMMING POOL ============
    const poolSceneGroup = new THREE.Group();
    const deckMat = new THREE.MeshStandardMaterial({ map: makeTileTexture(0xd6cfc2, 0xbab1a1), roughness: 0.72 });
    const poolDeckLeft = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.36, 6.2), deckMat);
    poolDeckLeft.position.set(-2.15, 0.18, 0.0);
    const poolDeckBack = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.36, 2.2), deckMat);
    poolDeckBack.position.set(1.2, 0.18, -2.15);

    const poolFloorTile = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 3.6),
      new THREE.MeshStandardMaterial({ map: makeTileTexture(0x0284c7, 0x0369a1), roughness: 0.45 })
    );
    poolFloorTile.rotation.x = -Math.PI / 2;
    poolFloorTile.position.set(1.25, -0.52, 0.55);

    const copingMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 });
    const copingLeft = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 3.6), copingMat);
    copingLeft.position.set(-0.56, 0.38, 0.55);
    const copingBack = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.06, 0.16), copingMat);
    copingBack.position.set(1.25, 0.38, -1.10);

    const outdoorPoolWater = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 3.6),
      new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        transparent: true,
        opacity: 0.76,
        roughness: 0.12,
        metalness: 0.28,
      })
    );
    outdoorPoolWater.rotation.x = -Math.PI / 2;
    outdoorPoolWater.position.set(1.25, 0.28, 0.55);

    // Stainless pool ladder on coping edge
    const ladderMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });
    for (const lz of [-0.55, -0.25]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.85, 8), ladderMat);
      rail.position.set(-0.48, 0.42, lz);
      poolSceneGroup.add(rail);
    }

    // Floating swim ring in the water
    const floatRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.085, 12, 24),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.32 })
    );
    floatRing.rotation.x = Math.PI / 2;
    floatRing.position.set(1.55, 0.29, 0.25);

    const outdoorSplashDrops = [];
    const dropMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.92 });
    for (let i = 0; i < 18; i += 1) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), dropMat);
      drop.visible = false;
      poolSceneGroup.add(drop);
      const ang = (i / 18) * Math.PI * 2;
      outdoorSplashDrops.push({
        mesh: drop,
        vx: Math.cos(ang) * (0.45 + (i % 3) * 0.25),
        vz: Math.sin(ang) * (0.45 + (i % 2) * 0.22),
        vy: 1.55 + (i % 4) * 0.3,
        age: 0,
      });
    }

    poolSceneGroup.add(
      poolDeckLeft,
      poolDeckBack,
      poolFloorTile,
      copingLeft,
      copingBack,
      outdoorPoolWater,
      floatRing
    );
    enableShadowsOnObject(poolSceneGroup, { cast: false, receive: true });
    poolSceneGroup.visible = false;
    scene.add(poolSceneGroup);

    return {
      bedroomGroup,
      proceduralShellGroup,
      woodPbr,
      erosionPbr,
      fabricWallPbr,
      fabricBedPbr,
      poster1ArtTex,
      poster2ArtTex,
      dustMotes,
      dustMoteData,
      giMaps,
      heroLightProbe,
      deskLampLight,
      bedLampLight,
      deskLaptopGroup,
      bedsideLaptopGroup,
      deskMugSteam,
      poolSceneGroup,
      outdoorPoolWater,
      floatRing,
      outdoorSplashDrops,
    };
  }

  const heroWorld = createHeroEnvironments();

  // ============ HERO 3D ROOM PHYSICS, INTERACTION & SOFT-BODY BED MORPHING ============
  function createHeroPhysicsSystem() {
    if (!isHero || !heroWorld) return null;

    const raycaster = new THREE.Raycaster();
    const ndcVec = new THREE.Vector2();
    const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const dragHitVec = new THREE.Vector3();
    const tmpV3 = new THREE.Vector3();
    const tmpLocalV3 = new THREE.Vector3();

    const ROOM_LIMITS = {
      minX: -2.48,
      maxX: 2.46,
      minZ: -1.78,
      maxZ: 1.98,
      maxY: 2.45,
    };

    const PROP_RULES = [
      { id: "guitar_stand", label: "my guitar stand", pattern: /^GuitarStand/, mass: 2.0, bounce: 0.22 },
      { id: "guitar", label: "my acoustic guitar", pattern: /^Guitar/, mass: 2.4, bounce: 0.2 },
      { id: "mug", label: "my coffee mug", pattern: /^(CeramicMug|MugHandle|MugCoffee)/, mass: 0.65, bounce: 0.18 },
      { id: "desk_lamp", label: "my desk lamp", pattern: /^DeskLamp/, mass: 1.8, bounce: 0.22 },
      { id: "nightstand_lamp", label: "the nightstand lamp", pattern: /^NightstandLamp/, mass: 1.6, bounce: 0.22 },
      { id: "clock", label: "my alarm clock", pattern: /^AlarmClock/, mass: 0.7, bounce: 0.25 },
      { id: "speaker", label: "my studio speaker", pattern: /^DeskSpeaker/, mass: 1.9, bounce: 0.24 },
      { id: "pencil_cup", label: "my pencil cup", pattern: /^(PencilCup|Pen)/, mass: 0.5, bounce: 0.25 },
      { id: "keyboard", label: "my keyboard", pattern: /^(Keyboard|Key_)/, mass: 1.1, bounce: 0.2 },
      { id: "mouse", label: "my mouse", pattern: /^Mouse$/, mass: 0.35, bounce: 0.32 },
      { id: "stool", label: "the desk stool", pattern: /^(DeskStool|StoolLeg)/, mass: 4.5, bounce: 0.2, support: true },
      { id: "nightstand", label: "the nightstand", pattern: /^Nightstand/, mass: 7.5, bounce: 0.16, support: true },
      { id: "pillow_l", label: "my left pillow", pattern: /^PillowL$/, mass: 0.8, bounce: 0.14, isPillow: true },
      { id: "pillow_r", label: "my right pillow", pattern: /^PillowR$/, mass: 0.8, bounce: 0.14, isPillow: true },
      { id: "book_0", label: "my blue book", pattern: /^Book_0$/, mass: 0.7, bounce: 0.22 },
      { id: "book_1", label: "my amber book", pattern: /^Book_1$/, mass: 0.7, bounce: 0.22 },
      { id: "book_2", label: "my green book", pattern: /^Book_2$/, mass: 0.7, bounce: 0.22 },
      { id: "book_3", label: "my red book", pattern: /^Book_3$/, mass: 0.7, bounce: 0.22 },
      { id: "desk", label: "my whole desk", pattern: /^(DeskTop|DeskLeg|DeskPad)/, mass: 14.0, bounce: 0.12, support: true },
      {
        id: "bed",
        label: "my bed",
        pattern: /^(BedFrame|Headboard|Mattress|Comforter|ComforterFold)/,
        mass: 24.0,
        bounce: 0.08,
        support: true,
        isBed: true,
      },
      { id: "rug", label: "the area rug", pattern: /^(AreaRug|RugBorder)/, mass: 3.0, bounce: 0.06 },
    ];

    const items = [];
    const meshToItem = new Map();
    const softMeshes = [];
    const softRugMeshes = [];
    const bedRipples = [];
    let heldItem = null;
    const dragPlaneNormal = new THREE.Vector3(0, 0.7, 0.71).normalize();
    const dragStartWorld = new THREE.Vector3();
    const dragDeltaOffset = new THREE.Vector3();
    let holdDepthOffset = 0;
    let lastGrabClientX = 0;
    let lastGrabClientY = 0;
    const rugGrabLocal = { x: 0, z: 0 };
    let rugDrapeBlend = 0;
    let lastReactAt = 0;
    let reactCounter = 0;
    let lookTrackPos = null;
    let lookTrackTimer = 0;
    let prevSitOnBed = 0;
    let prevBodyNormsFrame = 0;

    const PICKUP_QUIPS = [
      "Hey! Where are you moving that thing to? It's mine!!",
      "Wait, hold on—why are you moving my stuff around?!",
      "Yo careful! Don't just grab my things like that!!",
      "Hold up, where are we putting that?!",
    ];
    const ITEM_QUIPS = {
      guitar: "Whoa careful with my acoustic guitar!! Where are you moving it?!",
      mug: "Hey!! Watch out—there's hot coffee in my mug!!",
      desk_laptop: "Yo leave my laptop alone, all our code is running in there!!",
      bedside_laptop: "Hey! That's my laptop right there—where are you taking it?!",
      keyboard: "Bro hands off my mechanical keyboard!! That's mine!",
      pillow_l: "Hey where are you moving my pillow to?! I was using that!",
      pillow_r: "Wait what—leave my bed pillows alone!!",
      bed: "DUDE?! Are you seriously picking up my entire bed right now?! 😂",
      desk: "Hold on—why are you dragging my whole desk across the room?! 😂",
      sean: "WHOA HEY!! Put me down right now!! 😂",
    };
    const DROP_SOFT_QUIPS = [
      "Okay, smooth drop—not a bad spot actually.",
      "Alright, nice placement.",
      "Respect for setting that down gently.",
    ];
    const DROP_HARD_QUIPS = [
      "BRO!! Watch out, you nearly broke that!!",
      "Whoa easy!! Carefulness check?!",
      "Ouch—that definitely felt like a hard drop!",
    ];

    function sayReaction(text, minIntervalMs = 2400) {
      const now = performance.now();
      if (now - lastReactAt < minIntervalMs) return;
      lastReactAt = now;
      showBubble(`S.E.A.N.: ${text}`, 4600);
      if (typeof window.seanSpeakLine === "function") {
        window.seanSpeakLine(text);
      }
    }

    function attachPreservingWorld(targetParent, child) {
      child.updateMatrixWorld(true);
      targetParent.updateMatrixWorld(true);
      if (typeof targetParent.attach === "function") {
        targetParent.attach(child);
        return;
      }
      const invParent = new THREE.Matrix4().copy(targetParent.matrixWorld).invert();
      const localMat = new THREE.Matrix4().multiplyMatrices(invParent, child.matrixWorld);
      if (child.parent) child.parent.remove(child);
      targetParent.add(child);
      localMat.decompose(child.position, child.quaternion, child.scale);
    }

    function tagSubtree(obj, item) {
      obj.traverse((n) => {
        if (n.isMesh) meshToItem.set(n, item);
      });
    }

    // Register S.E.A.N. as a movable physics character
    const seanItem = {
      id: "sean",
      label: "me",
      isSean: true,
      pivot: root,
      restPos: new THREE.Vector3(HERO_BED_SIT.x, 0, HERO_BED_SIT.z),
      pos: new THREE.Vector3(HERO_BED_SIT.x, 0, HERO_BED_SIT.z),
      vel: new THREE.Vector3(),
      rot: { x: 0, z: 0 },
      rotVel: { x: 0, z: 0 },
      halfExtents: new THREE.Vector3(0.28, 0.82, 0.24),
      mass: 6.5,
      bounce: 0.16,
      supportY: 0,
      held: false,
      airborne: false,
      customMoved: false,
      onBed: false,
    };
    items.push(seanItem);

    function registerStaticInteractiveGroup(id, label, groupObj, mass, bounce) {
      if (!groupObj) return;
      groupObj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(groupObj);
      const size = new THREE.Vector3();
      box.getSize(size);
      const item = {
        id,
        label,
        isSean: false,
        pivot: groupObj,
        restPos: groupObj.position.clone(),
        restRotY: groupObj.rotation.y || 0,
        pos: groupObj.position.clone(),
        vel: new THREE.Vector3(),
        rot: { x: 0, z: 0 },
        rotVel: { x: 0, z: 0 },
        halfExtents: new THREE.Vector3(
          Math.max(0.08, size.x * 0.5),
          Math.max(0.04, size.y * 0.5),
          Math.max(0.08, size.z * 0.5)
        ),
        mass,
        bounce,
        supportY: groupObj.position.y,
        held: false,
        airborne: false,
        resting: true,
        onBed: false,
      };
      items.push(item);
      tagSubtree(groupObj, item);
    }

    registerStaticInteractiveGroup("desk_laptop", "my laptop", heroWorld.deskLaptopGroup, 1.4, 0.2);
    registerStaticInteractiveGroup("bedside_laptop", "my laptop", heroWorld.bedsideLaptopGroup, 1.4, 0.15);

    function addSoftBedMesh(mesh, isPillow) {
      if (!mesh || !mesh.geometry?.attributes?.position) return;
      mesh.geometry = mesh.geometry.clone();
      const posAttr = mesh.geometry.attributes.position;
      const origPos = new Float32Array(posAttr.array);
      mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox;
      softMeshes.push({
        mesh,
        isPillow: Boolean(isPillow),
        origPos,
        minY: bb ? bb.min.y : -0.1,
        maxY: bb ? bb.max.y : 0.1,
      });
    }

    function spawnBedRipple(worldX, worldZ, strength = 0.022) {
      bedRipples.push({
        x: worldX,
        z: worldZ,
        bornAt: animClock,
        strength: Math.min(0.042, Math.max(0.006, strength)),
      });
      if (bedRipples.length > 6) bedRipples.shift();
    }

    function addSoftRugMesh(mesh) {
      if (!mesh || !mesh.geometry?.attributes?.position) return;
      mesh.geometry = mesh.geometry.clone();
      const posAttr = mesh.geometry.attributes.position;
      softRugMeshes.push({
        mesh,
        origPos: new Float32Array(posAttr.array),
      });
    }

    function registerBlenderRoom(blenderRoom) {
      if (!blenderRoom) return;
      blenderRoom.updateMatrixWorld(true);
      const buckets = new Map();
      const looseMeshes = [];

      blenderRoom.traverse((child) => {
        if (!child.isMesh) return;
        const nm = child.name || "";
        if (/^(Mattress|Comforter|ComforterFold|PillowL|PillowR)$/.test(nm)) {
          addSoftBedMesh(child, /^Pillow/.test(nm));
        } else if (/^(AreaRug|RugBorder)/.test(nm)) {
          addSoftRugMesh(child);
        }
        let matched = null;
        for (const rule of PROP_RULES) {
          if (rule.pattern.test(nm)) {
            matched = rule;
            break;
          }
        }
        if (matched) {
          if (!buckets.has(matched.id)) buckets.set(matched.id, { rule: matched, meshes: [] });
          buckets.get(matched.id).meshes.push(child);
        } else if (
          !/^(BackWall|LeftWall|RightWall|Ceiling|Subfloor|OakFloor|WallTrim|BackBaseboard|LeftBaseboard|ChairRail|Wainscot|SwitchPlate|SwitchToggle|Window|Blind|Poster|WallShelf)/.test(nm)
        ) {
          looseMeshes.push(child);
        }
      });

      const addGroupedItem = (id, label, meshes, rule) => {
        if (!meshes || meshes.length === 0) return;
        const box = new THREE.Box3();
        meshes.forEach((m) => box.expandByObject(m));
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const pivot = new THREE.Group();
        pivot.position.set(center.x, box.min.y, center.z);
        heroWorld.bedroomGroup.add(pivot);
        meshes.forEach((m) => attachPreservingWorld(pivot, m));

        let lightNode = null;
        let lightLocalOffset = null;
        if (id === "desk_lamp" && heroWorld.deskLampLight) {
          lightNode = heroWorld.deskLampLight;
          lightLocalOffset = lightNode.position.clone().sub(pivot.position);
        } else if (id === "nightstand_lamp" && heroWorld.bedLampLight) {
          lightNode = heroWorld.bedLampLight;
          lightLocalOffset = lightNode.position.clone().sub(pivot.position);
        }

        const item = {
          id,
          label,
          isSean: false,
          pivot,
          restPos: pivot.position.clone(),
          restRotY: 0,
          pos: pivot.position.clone(),
          vel: new THREE.Vector3(),
          rot: { x: 0, z: 0 },
          rotVel: { x: 0, z: 0 },
          halfExtents: new THREE.Vector3(
            Math.max(0.05, size.x * 0.5),
            Math.max(0.03, size.y * 0.5),
            Math.max(0.05, size.z * 0.5)
          ),
          mass: rule.mass || 1.0,
          bounce: rule.bounce || 0.2,
          isSupportSurface: Boolean(rule.support),
          isBedSurface: Boolean(rule.isBed),
          supportTopOffset: id === "bed" ? 0.425 : size.y,
          lightNode,
          lightLocalOffset,
          held: false,
          airborne: false,
          resting: true,
          onBed: id === "pillow_l" || id === "pillow_r",
        };
        items.push(item);
        tagSubtree(pivot, item);
      };

      for (const { rule, meshes } of buckets.values()) {
        addGroupedItem(rule.id, rule.label, meshes, rule);
      }
      looseMeshes.forEach((m, idx) => {
        addGroupedItem(`decor_${idx}`, "that room prop", [m], { mass: 0.6, bounce: 0.24 });
      });
    }

    function getSupportSurface(x, z, excludeItem, refBottomY) {
      let bestY = 0;
      let isBed = false;
      let surfaceItem = null;

      for (const it of items) {
        if (it === excludeItem || it.held || !it.isSupportSurface) continue;
        if (!it.pivot.visible) continue;
        const marginX = it.halfExtents.x - 0.03;
        const marginZ = it.halfExtents.z - 0.03;
        if (Math.abs(x - it.pos.x) <= marginX && Math.abs(z - it.pos.z) <= marginZ) {
          const topY = it.pos.y + it.supportTopOffset;
          if (topY <= refBottomY + 0.24 && topY > bestY) {
            bestY = topY;
            isBed = Boolean(it.isBedSurface);
            surfaceItem = it;
          }
        }
      }

      // Wall shelf (fixed on wall, supports books!) + fallback bed/desk/nightstand bounds
      if (x >= 1.18 && x <= 2.06 && z >= -1.94 && z <= -1.70 && 1.582 <= refBottomY + 0.24 && 1.582 > bestY) {
        bestY = 1.582;
        isBed = false;
      } else if (!surfaceItem) {
        const bedDx = Math.abs(x - 0.86);
        const bedDz = Math.abs(z - (-0.26));
        if (bedDx <= 0.78 && bedDz <= 0.94 && 0.425 <= refBottomY + 0.24) {
          bestY = 0.425;
          isBed = true;
        } else if (x >= -1.36 && x <= 0.20 && z >= -1.77 && z <= -1.07 && 0.768 <= refBottomY + 0.24) {
          bestY = 0.768;
        } else if (x >= 1.70 && x <= 2.18 && z >= -1.07 && z <= -0.61 && 0.52 <= refBottomY + 0.24) {
          bestY = 0.52;
        }
      }
      return { y: bestY, isBed, item: surfaceItem };
    }

    function isSeanSupportedByBed() {
      const bedItem = items.find((it) => it.id === "bed");
      const bx = bedItem ? bedItem.pos.x : 0.86;
      const bz = bedItem ? bedItem.pos.z : -0.26;
      const by = bedItem ? bedItem.pos.y : 0;
      const hx = bedItem ? bedItem.halfExtents.x : 0.84;
      const hz = bedItem ? bedItem.halfExtents.z : 0.98;
      if (bedItem && bedItem.held) return false;
      return (
        Math.abs(seanItem.pos.x - bx) <= hx + 0.16 &&
        Math.abs(seanItem.pos.z - 0.16 - bz) <= hz + 0.22 &&
        Math.abs(seanItem.pos.y - by) <= 0.20
      );
    }

    function hitTestPointer(clientX, clientY) {
      if (heroWorldMode !== "bedroom") return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      ndcVec.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndcVec.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndcVec, camera);

      const hits = raycaster.intersectObjects(heroWorld.bedroomGroup.children.concat([bodyGroup]), true);
      for (const hit of hits) {
        if (!hit.object.visible) continue;
        // Skip floating dust motes, sunbeam planes, or coffee steam
        if (
          hit.object.isInstancedMesh ||
          hit.object === heroWorld.deskMugSteam ||
          hit.object.userData?.isNonInteractive
        ) {
          continue;
        }
        let isSeanHit = false;
        let p = hit.object;
        while (p) {
          if (p === bodyGroup) {
            isSeanHit = true;
            break;
          }
          p = p.parent;
        }
        if (isSeanHit) {
          return { item: seanItem, point: hit.point.clone(), isMattressTap: false };
        }
        const matched = meshToItem.get(hit.object);
        if (matched) {
          const nm = hit.object.name || "";
          const isSoftBedTap = /^(Mattress|Comforter|ComforterFold)$/.test(nm);
          return { item: matched, point: hit.point.clone(), isMattressTap: isSoftBedTap };
        }
      }
      return null;
    }

    function getDynamicBedSit() {
      const bedItem = items.find((it) => it.id === "bed");
      const bx = bedItem ? bedItem.pos.x : 0.86;
      const bz = bedItem ? bedItem.pos.z : -0.26;
      return {
        x: Math.max(-2.1, Math.min(2.1, bx - 0.38)),
        z: Math.max(-1.4, Math.min(1.85, bz + 0.98)),
        yaw: -0.14,
      };
    }

    function getDynamicBedCorner() {
      const bedItem = items.find((it) => it.id === "bed");
      const bx = bedItem ? bedItem.pos.x : 0.86;
      const bz = bedItem ? bedItem.pos.z : -0.26;
      return {
        x: Math.max(-2.1, Math.min(2.1, bx - 0.68)),
        z: Math.max(-1.4, Math.min(1.85, bz + 0.98)),
        yaw: 0.06,
      };
    }

    function getDynamicBedSleep() {
      const bedItem = items.find((it) => it.id === "bed");
      const bx = bedItem ? bedItem.pos.x : 0.86;
      const by = bedItem ? bedItem.pos.y : 0;
      const bz = bedItem ? bedItem.pos.z : -0.26;
      return {
        x: Math.max(-2.1, Math.min(2.1, bx - 0.06)),
        y: by + 0.44,
        z: Math.max(-1.5, Math.min(1.6, bz + 0.14)),
        yaw: 0.0,
      };
    }

    function beginGrab(hitInfo, clientX, clientY) {
      if (!hitInfo || !hitInfo.item) return false;
      const item = hitInfo.item;
      heldItem = item;
      item.held = true;
      item.airborne = false;
      item.resting = false;
      item.vel.set(0, 0, 0);
      item.rotVel.x = 0;
      item.rotVel.z = 0;
      holdDepthOffset = 0;
      lastGrabClientX = clientX;
      lastGrabClientY = clientY;

      if (item.isSean) {
        heroWalkQueue = [];
        activeCommand = null;
        item.customMoved = true;
      }

      if (item.id === "rug" && softRugMeshes.length > 0) {
        rugGrabLocal.x = hitInfo.point.x - item.pos.x;
        rugGrabLocal.z = hitInfo.point.z - item.pos.z;
      }

      // Tilted view-aligned plane lets cursor drag lift ANY height smoothly (no invisible horizon line!)
      camera.getWorldDirection(tmpV3);
      const flatBackX = -tmpV3.x;
      const flatBackZ = -tmpV3.z;
      const flatLen = Math.hypot(flatBackX, flatBackZ) || 1;
      dragPlaneNormal
        .set((flatBackX / flatLen) * 0.72, 0.69, (flatBackZ / flatLen) * 0.72)
        .normalize();
      dragStartWorld.copy(hitInfo.point);
      dragDeltaOffset.copy(item.pos).sub(hitInfo.point);
      dragPlane.setFromNormalAndCoplanarPoint(dragPlaneNormal, dragStartWorld);

      playSfx("pickup");
      if (!item.isSean) {
        lookTrackPos = new THREE.Vector3(item.pos.x, item.pos.y + item.halfExtents.y, item.pos.z);
        lookTrackTimer = 4.0;
      }
      const line =
        ITEM_QUIPS[item.id] ||
        PICKUP_QUIPS[(reactCounter += 1) % PICKUP_QUIPS.length];
      sayReaction(line, item.isSean ? 1400 : 2400);
      return true;
    }

    function moveGrab(clientX, clientY) {
      if (!heldItem) return;
      lastGrabClientX = clientX;
      lastGrabClientY = clientY;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      ndcVec.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndcVec.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndcVec, camera);
      dragPlane.setFromNormalAndCoplanarPoint(dragPlaneNormal, dragStartWorld);
      if (raycaster.ray.intersectPlane(dragPlane, dragHitVec)) {
        const rawX = dragHitVec.x + dragDeltaOffset.x;
        const rawY = dragHitVec.y + dragDeltaOffset.y + 0.10;
        const rawZ = dragHitVec.z + dragDeltaOffset.z + holdDepthOffset;
        const nextX = Math.max(
          ROOM_LIMITS.minX + heldItem.halfExtents.x * 0.35,
          Math.min(ROOM_LIMITS.maxX - heldItem.halfExtents.x * 0.35, rawX)
        );
        const nextZ = Math.max(
          ROOM_LIMITS.minZ + heldItem.halfExtents.z * 0.35,
          Math.min(ROOM_LIMITS.maxZ - heldItem.halfExtents.z * 0.35, rawZ)
        );
        const sup = getSupportSurface(nextX, nextZ, heldItem, rawY + 0.35);
        const targetY = Math.max(
          sup.y + 0.02,
          Math.min(ROOM_LIMITS.maxY - heldItem.halfExtents.y * 0.5, rawY)
        );
        const invDt = 18;
        heldItem.vel.set(
          Math.max(-5.5, Math.min(5.5, (nextX - heldItem.pos.x) * invDt)),
          Math.max(-4.5, Math.min(4.5, (targetY - heldItem.pos.y) * invDt)),
          Math.max(-5.5, Math.min(5.5, (nextZ - heldItem.pos.z) * invDt))
        );
        heldItem.pos.set(nextX, targetY, nextZ);
        heldItem.pivot.position.copy(heldItem.pos);
        if (heldItem.isSean) {
          heroPos.x = nextX;
          heroPos.z = nextZ;
        }
        if (!heldItem.isSean) {
          lookTrackPos = new THREE.Vector3(
            heldItem.pos.x,
            heldItem.pos.y + heldItem.halfExtents.y,
            heldItem.pos.z
          );
          lookTrackTimer = 3.5;
        }
      }
    }

    function adjustHoldHeight(deltaY) {
      if (!heldItem) return;
      holdDepthOffset = Math.max(-1.6, Math.min(1.6, holdDepthOffset + deltaY * 0.0018));
      moveGrab(lastGrabClientX, lastGrabClientY);
    }

    function releaseGrab() {
      if (!heldItem) return;
      const item = heldItem;
      item.held = false;
      heldItem = null;
      const sup = getSupportSurface(item.pos.x, item.pos.z, item, item.pos.y + 0.35);
      const heightAboveSurface = item.pos.y - sup.y;
      const horizSpeed = Math.hypot(item.vel.x, item.vel.z);

      // Gentle placement when lowered close to a surface without throwing
      if (heightAboveSurface <= 0.14 && horizSpeed < 1.25) {
        item.pos.y = sup.y;
        item.pivot.position.copy(item.pos);
        item.vel.set(0, 0, 0);
        item.rot.x = 0;
        item.rot.z = 0;
        item.airborne = false;
        item.resting = true;
        item.onBed = Boolean(sup.isBed);
        item.supportY = sup.y;
        playSfx(sup.isBed ? "sit" : "click");
        if (sup.isBed) {
          spawnBedRipple(item.pos.x, item.pos.z, 0.014 + Math.sqrt(item.mass) * 0.005);
        }
        if (!item.isSean && Math.random() < 0.55) {
          sayReaction(DROP_SOFT_QUIPS[(reactCounter += 1) % DROP_SOFT_QUIPS.length], 2200);
        } else if (item.isSean) {
          heroPos.x = item.pos.x;
          heroPos.z = item.pos.z;
          sayReaction(
            sup.isBed ? "Oof—soft bed landing!!" : "Alright, I'm down. Don't just drop me like that!! 😂",
            1400
          );
        }
      } else {
        item.airborne = true;
        item.resting = false;
        item.vel.x *= 0.55;
        item.vel.z *= 0.55;
        item.vel.y = Math.max(-1.0, Math.min(2.8, item.vel.y * 0.35));
        if (!item.isSean) {
          item.rotVel.x = (Math.random() - 0.5) * 2.2;
          item.rotVel.z = (Math.random() - 0.5) * 2.2;
          lookTrackPos = new THREE.Vector3(item.pos.x, item.pos.y + item.halfExtents.y, item.pos.z);
          lookTrackTimer = 2.6;
        }
        playSfx("fall");
      }
    }

    function updateBedSoftBody(dt) {
      if (softMeshes.length === 0) return;
      const bedItem = items.find((it) => it.id === "bed");
      const bedCenterX = bedItem ? bedItem.pos.x : 0.86;
      const bedCenterZ = bedItem ? bedItem.pos.z : -0.26;
      const bedTopY = bedItem ? bedItem.pos.y + 0.425 : 0.425;

      // Expire finished ripples
      while (bedRipples.length > 0 && animClock - bedRipples[0].bornAt > 2.6) {
        bedRipples.shift();
      }

      // Detect S.E.A.N. sitting impact to spawn an organic mattress ripple
      const overBed =
        Math.abs(root.position.x - bedCenterX) <= 0.85 &&
        Math.abs(root.position.z - bedCenterZ) <= 1.02 &&
        root.position.y <= bedTopY + 0.16;
      const sitOnBed = overBed ? Math.max(sitBlend, root.position.y > 0.25 ? 0.55 : 0) : 0;
      if (sitOnBed > 0.48 && prevSitOnBed <= 0.48) {
        spawnBedRipple(root.position.x, Math.max(bedCenterZ - 0.85, root.position.z - 0.18), 0.022);
      }
      prevSitOnBed = sitOnBed;

      // Gather all weight dents on the mattress/comforter
      const dents = [];
      if (overBed && sitOnBed > 0.05) {
        dents.push({
          x: root.position.x,
          z: Math.max(bedCenterZ - 0.78, Math.min(bedCenterZ + 0.75, root.position.z - 0.18)),
          radius: 0.42,
          depth: 0.055 * sitOnBed,
          pinch: 0.018 * sitOnBed,
        });
      }
      for (const it of items) {
        if (it.held || it.isSean || it.isBedSurface || !it.pivot.visible) continue;
        if (
          Math.abs(it.pos.x - bedCenterX) <= 0.80 &&
          Math.abs(it.pos.z - bedCenterZ) <= 0.94 &&
          it.pos.y <= bedTopY + 0.16
        ) {
          dents.push({
            x: it.pos.x,
            z: it.pos.z,
            radius: Math.max(0.22, Math.min(0.45, Math.max(it.halfExtents.x, it.halfExtents.z) + 0.12)),
            depth: Math.min(0.048, 0.014 + Math.sqrt(it.mass) * 0.014),
            pinch: 0.01,
          });
        }
      }

      prevBodyNormsFrame += 1;
      const recomputeNormals = prevBodyNormsFrame % 2 === 0;
      const hasDynamicRipples = bedRipples.length > 0;

      for (const sm of softMeshes) {
        const geom = sm.mesh.geometry;
        const posAttr = geom.attributes.position;
        const arr = posAttr.array;
        const orig = sm.origPos;
        const spanY = Math.max(0.01, sm.maxY - sm.minY);
        const isPillow = sm.isPillow;

        for (let i = 0; i < posAttr.count; i += 1) {
          const i3 = i * 3;
          const ox = orig[i3];
          const oy = orig[i3 + 1];
          const oz = orig[i3 + 2];
          const normH = Math.max(0, Math.min(1, (oy - sm.minY) / spanY));
          if (normH <= 0.12) {
            arr[i3] = ox;
            arr[i3 + 1] = oy;
            arr[i3 + 2] = oz;
            continue;
          }

          // World XZ of rest vertex via mesh world matrix
          tmpLocalV3.set(ox, oy, oz).applyMatrix4(sm.mesh.matrixWorld);
          const wx = tmpLocalV3.x;
          const wz = tmpLocalV3.z;

          let sinkY = 0;
          let pullX = 0;
          let pullZ = 0;

          if (!isPillow) {
            // Subtle natural comforter fabric drape & plushness ripples across sheets
            const clothFold =
              Math.sin(wx * 11.5 + wz * 4.2 + animClock * 0.45) * 0.0028 +
              Math.cos(wz * 13.0 - wx * 3.5) * 0.0022;
            sinkY += clothFold * Math.max(0, normH - 0.35);
          }

          for (let d = 0; d < dents.length; d += 1) {
            const dn = dents[d];
            const dx = wx - dn.x;
            const dz = wz - dn.z;
            const distSq = dx * dx + dz * dz;
            const rSq = dn.radius * dn.radius;
            if (distSq < rSq * 4.5) {
              const w = Math.exp(-distSq / rSq) * normH;
              sinkY -= dn.depth * w;
              if (dn.pinch > 0 && distSq > 0.0004) {
                const dist = Math.sqrt(distSq);
                const pinchAmt = dn.pinch * w * (1 - w) * 2.4;
                pullX -= (dx / dist) * pinchAmt;
                pullZ -= (dz / dist) * pinchAmt;
              }
            }
          }

          if (hasDynamicRipples) {
            for (let r = 0; r < bedRipples.length; r += 1) {
              const rp = bedRipples[r];
              const age = Math.max(0, animClock - rp.bornAt);
              const dx = wx - rp.x;
              const dz = wz - rp.z;
              const dist = Math.hypot(dx, dz);
              if (dist < 1.35) {
                const wave =
                  Math.sin(dist * 19.0 - age * 10.5) *
                  Math.exp(-dist * 2.6) *
                  Math.exp(-age * 1.85) *
                  rp.strength *
                  normH;
                sinkY += wave;
              }
            }
          }

          // Map world displacement back to mesh local coordinates cleanly
          tmpLocalV3.set(wx + pullX, tmpLocalV3.y + sinkY, wz + pullZ);
          sm.mesh.worldToLocal(tmpLocalV3);
          arr[i3] = tmpLocalV3.x;
          arr[i3 + 1] = tmpLocalV3.y;
          arr[i3 + 2] = tmpLocalV3.z;
        }
        posAttr.needsUpdate = true;
        if (recomputeNormals && (dents.length > 0 || hasDynamicRipples)) {
          geom.computeVertexNormals();
        }
      }
    }

    function updateRugCloth(dt) {
      if (softRugMeshes.length === 0) return;
      const rugItem = items.find((it) => it.id === "rug");
      if (!rugItem) return;
      const targetDrape = rugItem.held ? 1.0 : rugItem.airborne ? 0.65 : 0.0;
      const prevBlend = rugDrapeBlend;
      rugDrapeBlend = lerp(rugDrapeBlend, targetDrape, dt * (rugItem.held ? 10 : 7));
      if (rugDrapeBlend <= 0.003 && prevBlend <= 0.003) return;

      const liftRatio = Math.min(1.0, Math.max(0.25, rugItem.pos.y / 0.55));
      const swayX = Math.max(-0.22, Math.min(0.22, -rugItem.vel.x * 0.055));
      const swayZ = Math.max(-0.22, Math.min(0.22, -rugItem.vel.z * 0.055));

      for (const sm of softRugMeshes) {
        const geom = sm.mesh.geometry;
        const posAttr = geom.attributes.position;
        const arr = posAttr.array;
        const orig = sm.origPos;
        for (let i = 0; i < posAttr.count; i += 1) {
          const i3 = i * 3;
          const ox = orig[i3];
          const oy = orig[i3 + 1];
          const oz = orig[i3 + 2];
          tmpLocalV3.set(ox, oy, oz).applyMatrix4(sm.mesh.matrixWorld);
          const lx = tmpLocalV3.x - rugItem.pos.x;
          const lz = tmpLocalV3.z - rugItem.pos.z;
          const dx = lx - rugGrabLocal.x;
          const dz = lz - rugGrabLocal.z;
          const dist = Math.hypot(dx, dz);
          const dNorm = Math.min(1.35, dist / 1.05);
          const drop =
            -0.52 * rugDrapeBlend * liftRatio * Math.pow(dNorm, 1.35) +
            Math.sin(dist * 11.0 - animClock * 4.5) * 0.018 * dNorm * rugDrapeBlend;
          const pinch = 0.22 * rugDrapeBlend * Math.min(1.0, dist) * (1 - 1 / (1 + dNorm));
          const px = dist > 0.01 ? -(dx / dist) * pinch + swayX * dNorm : 0;
          const pz = dist > 0.01 ? -(dz / dist) * pinch + swayZ * dNorm : 0;
          const wy = Math.max(0.012, tmpLocalV3.y + drop);
          tmpLocalV3.set(rugItem.pos.x + lx + px, wy, rugItem.pos.z + lz + pz);
          sm.mesh.worldToLocal(tmpLocalV3);
          arr[i3] = tmpLocalV3.x;
          arr[i3 + 1] = tmpLocalV3.y;
          arr[i3 + 2] = tmpLocalV3.z;
        }
        posAttr.needsUpdate = true;
        geom.computeVertexNormals();
      }
    }

    function updatePhysics(dt) {
      if (heroWorldMode !== "bedroom") return;

      // If someone pulls the bed out from under S.E.A.N., make him actually drop & react!
      if (!seanItem.held && !seanItem.airborne && sitBlend > 0.45 && !isSeanSupportedByBed()) {
        seanItem.airborne = true;
        seanItem.customMoved = true;
        seanItem.vel.set((Math.random() - 0.5) * 0.55, 0.85, 0.45);
        playSfx("fall");
        sayReaction("WHOA!! BRO!! Did you just pull my bed out from under me?! 😂", 1200);
      }

      // Update floating items under gravity & collisions
      const gravity = -9.8;
      for (const it of items) {
        if (it.held) {
          if (it.lightNode && it.lightLocalOffset) {
            it.lightNode.position.copy(it.pos).add(it.lightLocalOffset);
          }
          if (it.id === "mug" && heroWorld.deskMugSteam) {
            heroWorld.deskMugSteam.position.x = it.pos.x;
            heroWorld.deskMugSteam.position.z = it.pos.z;
          }
          continue;
        }

        // Check if support beneath a resting item moved (e.g. desk moved out under mug!)
        if (!it.airborne && !it.isSean && !it.isBedSurface) {
          const checkSup = getSupportSurface(it.pos.x, it.pos.z, it, it.pos.y + 0.15);
          if (it.pos.y - checkSup.y > 0.04) {
            it.airborne = true;
            it.resting = false;
            it.vel.y = -0.1;
          }
        }

        if (it.airborne) {
          it.vel.y += gravity * dt;
          it.pos.x += it.vel.x * dt;
          it.pos.y += it.vel.y * dt;
          it.pos.z += it.vel.z * dt;

          // Wall & ceiling bounces
          if (it.pos.x < ROOM_LIMITS.minX + it.halfExtents.x * 0.4) {
            it.pos.x = ROOM_LIMITS.minX + it.halfExtents.x * 0.4;
            it.vel.x = Math.abs(it.vel.x) * 0.45;
          } else if (it.pos.x > ROOM_LIMITS.maxX - it.halfExtents.x * 0.4) {
            it.pos.x = ROOM_LIMITS.maxX - it.halfExtents.x * 0.4;
            it.vel.x = -Math.abs(it.vel.x) * 0.45;
          }
          if (it.pos.z < ROOM_LIMITS.minZ + it.halfExtents.z * 0.4) {
            it.pos.z = ROOM_LIMITS.minZ + it.halfExtents.z * 0.4;
            it.vel.z = Math.abs(it.vel.z) * 0.45;
          } else if (it.pos.z > ROOM_LIMITS.maxZ - it.halfExtents.z * 0.4) {
            it.pos.z = ROOM_LIMITS.maxZ - it.halfExtents.z * 0.4;
            it.vel.z = -Math.abs(it.vel.z) * 0.45;
          }

          it.rot.x += it.rotVel.x * dt;
          it.rot.z += it.rotVel.z * dt;

          const sup = getSupportSurface(it.pos.x, it.pos.z, it, it.pos.y + 0.15);
          if (it.pos.y <= sup.y) {
            const impactSpeed = Math.abs(it.vel.y);
            it.pos.y = sup.y;
            it.supportY = sup.y;
            it.onBed = Boolean(sup.isBed);

            if (sup.isBed && impactSpeed > 0.4) {
              spawnBedRipple(it.pos.x, it.pos.z, Math.min(0.04, 0.01 + impactSpeed * 0.008));
            }

            const bounceFactor = sup.isBed ? it.bounce * 0.65 : it.bounce;
            if (impactSpeed > 1.15) {
              it.vel.y = impactSpeed * bounceFactor;
              it.vel.x *= 0.62;
              it.vel.z *= 0.62;
              it.rotVel.x *= 0.5;
              it.rotVel.z *= 0.5;
              playSfx(sup.isBed ? "sit" : "thud");
            } else {
              it.vel.set(0, 0, 0);
              it.rotVel.x = 0;
              it.rotVel.z = 0;
              it.rot.x = 0;
              it.rot.z = 0;
              it.airborne = false;
              it.resting = true;
              playSfx(sup.isBed ? "sit" : "thud");
              if (it.isSean) {
                heroPos.x = it.pos.x;
                heroPos.z = it.pos.z;
                sayReaction(
                  sup.isBed
                    ? "WOOAH—good thing this bed is soft!!"
                    : "Hey!! Watch where you drop me!! 😅",
                  1200
                );
              } else if (impactSpeed >= 2.1) {
                sayReaction(DROP_HARD_QUIPS[(reactCounter += 1) % DROP_HARD_QUIPS.length], 2200);
              } else if (Math.random() < 0.45) {
                sayReaction(DROP_SOFT_QUIPS[(reactCounter += 1) % DROP_SOFT_QUIPS.length], 2400);
              }
            }
          }

          it.pivot.position.copy(it.pos);
          if (!it.isSean) {
            it.pivot.rotation.x = lerp(it.pivot.rotation.x, it.rot.x, dt * 10);
            it.pivot.rotation.z = lerp(it.pivot.rotation.z, it.rot.z, dt * 10);
            lookTrackPos = new THREE.Vector3(it.pos.x, it.pos.y + it.halfExtents.y, it.pos.z);
            lookTrackTimer = 2.0;
          }
        } else if (!it.isSean) {
          it.pivot.rotation.x = lerp(it.pivot.rotation.x, 0, dt * 12);
          it.pivot.rotation.z = lerp(it.pivot.rotation.z, 0, dt * 12);
        }

        if (it.lightNode && it.lightLocalOffset) {
          it.lightNode.position.copy(it.pos).add(it.lightLocalOffset);
        }
        if (it.id === "mug" && heroWorld.deskMugSteam) {
          heroWorld.deskMugSteam.position.x = it.pos.x;
          heroWorld.deskMugSteam.position.z = it.pos.z;
        }
      }

      if (lookTrackTimer > 0) {
        lookTrackTimer = Math.max(0, lookTrackTimer - dt);
        if (lookTrackTimer <= 0 && !heldItem) {
          lookTrackPos = null;
        }
      }

      updateBedSoftBody(dt);
      updateRugCloth(dt);
    }

    function resetRoom() {
      heldItem = null;
      lookTrackPos = null;
      lookTrackTimer = 0;
      for (const it of items) {
        it.held = false;
        it.airborne = false;
        it.resting = true;
        it.vel.set(0, 0, 0);
        it.rot.x = 0;
        it.rot.z = 0;
        it.rotVel.x = 0;
        it.rotVel.z = 0;
        it.pos.copy(it.restPos);
        it.supportY = it.restPos.y;
        it.pivot.position.copy(it.restPos);
        it.pivot.rotation.x = 0;
        it.pivot.rotation.z = 0;
        if (!it.isSean) it.pivot.rotation.y = it.restRotY || 0;
        if (it.lightNode && it.lightLocalOffset) {
          it.lightNode.position.copy(it.pos).add(it.lightLocalOffset);
        }
        if (it.id === "mug" && heroWorld.deskMugSteam) {
          heroWorld.deskMugSteam.position.set(-0.12, 0.898, -1.44);
        }
      }
      seanItem.customMoved = false;
      heroPos.x = HERO_BED_SIT.x;
      heroPos.z = HERO_BED_SIT.z;
      heroWalkQueue = [];
      heroLaptopState = "on_desk";
      heroHasLaptop = false;
      spawnBedRipple(HERO_BED_SIT.x, HERO_BED_SIT.z - 0.16, 0.018);
      rugDrapeBlend = 0;
      for (const sm of softRugMeshes) {
        const posAttr = sm.mesh.geometry.attributes.position;
        posAttr.array.set(sm.origPos);
        posAttr.needsUpdate = true;
        sm.mesh.geometry.computeVertexNormals();
      }
      playSfx("celebrate");
      sayReaction("Everything's back where it belongs! Keep hands off my coffee mug 😂", 800);
    }

    return {
      registerBlenderRoom,
      hitTestPointer,
      beginGrab,
      moveGrab,
      adjustHoldHeight,
      releaseGrab,
      spawnBedRipple,
      updatePhysics,
      resetRoom,
      isHolding: () => Boolean(heldItem),
      isSeanHeld: () => Boolean(seanItem.held),
      isSeanAirborne: () => Boolean(seanItem.held || seanItem.airborne),
      isSeanCustomPlaced: () => Boolean(seanItem.customMoved),
      clearSeanCustomPlaced: () => {
        seanItem.customMoved = false;
        seanItem.supportY = 0;
      },
      getSeanPosition: () => seanItem.pos,
      setSeanXY: (x, z) => {
        seanItem.pos.x = x;
        seanItem.pos.z = z;
      },
      getLookTrackTarget: () => lookTrackPos,
      isSeanSupportedByBed,
      getDynamicBedSit,
      getDynamicBedCorner,
      getDynamicBedSleep,
      sayReaction,
    };
  }

  const heroPhysics = createHeroPhysicsSystem();

  function setHeroWorldMode(nextWorld) {
    if (!isHero || !heroWorld) return;
    heroWorldMode = nextWorld === "pool" ? "pool" : "bedroom";
    const inPool = heroWorldMode === "pool";
    heroWorld.bedroomGroup.visible = !inPool;
    heroWorld.poolSceneGroup.visible = inPool;
    if (inPool) {
      scene.background = new THREE.Color(0x7dd3fc);
      if (heroWorld.giMaps?.poolRT?.texture) scene.environment = heroWorld.giMaps.poolRT.texture;
      if (heroWorld.heroLightProbe) heroWorld.heroLightProbe.intensity = 0.85;
      hemiLight.color.setHex(0xffffff);
      hemiLight.groundColor.setHex(0x38bdf8);
      hemiLight.intensity = 1.05;
      keyLight.color.setHex(0xfffbe8);
      keyLight.intensity = 1.15;
      fillLight.color.setHex(0xbae6fd);
      fillLight.intensity = 0.6;
      rimLight.intensity = 0.15;
    } else {
      scene.background = new THREE.Color(0x111311);
      if (heroWorld.giMaps?.bedroomRT?.texture) scene.environment = heroWorld.giMaps.bedroomRT.texture;
      if (heroWorld.heroLightProbe) heroWorld.heroLightProbe.intensity = 0.24;
      hemiLight.color.setHex(0xdbeafe);
      hemiLight.groundColor.setHex(0x1a130d);
      hemiLight.intensity = 0.24;
      keyLight.color.setHex(0xbfd8ff);
      keyLight.intensity = 0.85;
      fillLight.color.setHex(0xffdfb8);
      fillLight.intensity = 0.22;
      rimLight.color.setHex(0xffa73b);
      rimLight.intensity = 0.28;
    }
  }

  function syncHeroLaptopProps(talkingOrWaving, activeName) {
    if (!isHero || !heroWorld || !parts) {
      return { showLaptop: false, showBook: false };
    }
    if (heroWorldMode === "pool") {
      heroWorld.bedsideLaptopGroup.visible = false;
      parts.laptopProp.visible = false;
      return { showLaptop: false, showBook: false };
    }
    const laptopPickedUp =
      heroHasLaptop ||
      heroLaptopState === "to_bed_get" ||
      heroLaptopState === "with_sean" ||
      heroLaptopState === "to_desk_put";

    heroWorld.deskLaptopGroup.visible = !laptopPickedUp;

    if (activeName === "show_code") {
      heroWorld.deskLaptopGroup.visible = false;
      heroWorld.bedsideLaptopGroup.visible = false;
      parts.laptopProp.visible = true;
      return { showLaptop: true, showBook: false };
    }

    if (heroLaptopState === "with_sean" && talkingOrWaving && !activeCommand) {
      parts.laptopProp.visible = false;
      heroWorld.bedsideLaptopGroup.visible = true;
      return { showLaptop: false, showBook: false };
    }
    if (
      heroLaptopState === "to_bed_get" ||
      heroLaptopState === "to_desk_put" ||
      (heroLaptopState === "with_sean" && !activeCommand && activity === "working_laptop")
    ) {
      parts.laptopProp.visible = true;
      heroWorld.bedsideLaptopGroup.visible = false;
      return { showLaptop: !activeCommand && heroLaptopState === "with_sean", showBook: false };
    }
    parts.laptopProp.visible = false;
    heroWorld.bedsideLaptopGroup.visible = false;
    return { showLaptop: false, showBook: false };
  }

  function startHeroLaptopFetch() {
    if (!isHero || !heroWorld) return;
    if (heroLaptopState === "on_desk" || heroLaptopState === "to_bed_idle") {
      heroWalkQueue = [
        { x: -0.24, z: 0.76 },
        { x: -0.34, z: -0.56 },
        { x: HERO_DESK_PICKUP.x, z: HERO_DESK_PICKUP.z },
      ];
      heroLaptopState = "to_desk_get";
      heroLaptopChoreoTimer = 0;
    } else if (heroLaptopState === "to_desk_put") {
      const bc = heroPhysics ? heroPhysics.getDynamicBedCorner() : HERO_BED_CORNER;
      heroWalkQueue = [
        { x: -0.34, z: -0.56 },
        { x: -0.24, z: 0.76 },
        { x: bc.x, z: bc.z },
      ];
      heroLaptopState = "to_bed_get";
    }
  }

  function returnHeroLaptopToDesk() {
    if (!isHero || !heroWorld) return;
    if (heroLaptopState === "with_sean" || heroLaptopState === "to_bed_get") {
      heroWalkQueue = [
        { x: -0.24, z: 0.76 },
        { x: -0.34, z: -0.56 },
        { x: HERO_DESK_PICKUP.x, z: HERO_DESK_PICKUP.z },
      ];
      heroLaptopState = "to_desk_put";
      heroLaptopChoreoTimer = 0;
    } else if (heroPhysics) {
      const bs = heroPhysics.getDynamicBedSit();
      if (Math.hypot(bs.x - heroPos.x, bs.z - heroPos.z) > 0.08) {
        heroWalkQueue = [{ x: bs.x, z: bs.z }];
        heroLaptopState = "to_bed_idle";
        heroLaptopChoreoTimer = 0;
      }
    }
  }

  let splashTriggered = false;
  let swimSplashCooldown = 0;

  function makeSlateTexture(initialTitle = "S.E.A.N.") {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 320;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#0b1120";
    ctx.fillRect(0, 0, 512, 320);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 24px monospace";
    ctx.fillText(initialTitle, 24, 48);
    const texture = new THREE.CanvasTexture(canvas);
    texture.encoding = THREE.sRGBEncoding;
    return { canvas, ctx, texture };
  }

  function updateBoardCanvas(boardObj, payload = {}) {
    const { ctx, texture } = boardObj;
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 0, 512, 320);

    // Subtle whiteboard grid dots
    ctx.fillStyle = "#e2e8f0";
    for (let x = 24; x < 500; x += 28) {
      for (let y = 64; y < 304; y += 28) {
        ctx.fillRect(x, y, 2, 2);
      }
    }

    // Header underline
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(20, 52, 472, 4);

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 23px 'Segoe UI', sans-serif";
    ctx.fillText(String(payload.title || "Concept Overview").slice(0, 34), 22, 38);

    const lines = Array.isArray(payload.lines) && payload.lines.length > 0
      ? payload.lines
      : [
          "• Step 1: Break the idea down cleanly",
          "• Step 2: Check assumptions with evidence",
          "• Step 3: Build & test incrementally",
        ];

    const colors = ["#1d4ed8", "#0f172a", "#7c3aed", "#0369a1", "#0f172a"];
    ctx.font = "600 18px 'Segoe UI', sans-serif";
    lines.slice(0, 5).forEach((line, idx) => {
      ctx.fillStyle = colors[idx % colors.length];
      ctx.fillText(String(line).slice(0, 44), 24, 92 + idx * 42);
    });
    texture.needsUpdate = true;
  }

  function updateCodeCanvas(codeObj, payload = {}) {
    const { ctx, texture } = codeObj;
    ctx.fillStyle = "#090f1d";
    ctx.fillRect(0, 0, 512, 320);

    // Editor header bar
    ctx.fillStyle = "#16223b";
    ctx.fillRect(0, 0, 512, 40);
    for (const [cx, col] of [
      [20, "#f87171"],
      [38, "#fbbf24"],
      [56, "#34d399"],
    ]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(cx, 20, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = "#93c5fd";
    ctx.font = "bold 16px Consolas, monospace";
    ctx.fillText(String(payload.title || "PYTHON · Live Example").slice(0, 38), 78, 25);

    const rawCode = String(
      payload.code ||
        "def solve_step_by_step(data):\n    clean = [x for x in data if x]\n    return len(clean)\n\nprint(solve_step_by_step([1, 2, 3]))"
    );
    const codeLines = rawCode.replace(/\r/g, "").split("\n").slice(0, 10);
    ctx.font = "16px Consolas, monospace";
    codeLines.forEach((line, idx) => {
      const y = 72 + idx * 24;
      ctx.fillStyle = "#475569";
      ctx.fillText(String(idx + 1).padStart(2, " "), 12, y);
      const trimmed = line.trim();
      if (trimmed.startsWith("#") || trimmed.startsWith("//")) {
        ctx.fillStyle = "#64748b";
      } else if (/^(def|class|return|import|from|for|if|elif|else|function|const|let)\b/.test(trimmed)) {
        ctx.fillStyle = "#38bdf8";
      } else {
        ctx.fillStyle = "#e2e8f0";
      }
      ctx.fillText(line.slice(0, 44), 46, y);
    });
    texture.needsUpdate = true;
  }

  function createContextualProps() {
    // 1. Swimming pool + water ripples + splash droplets
    const poolGroup = new THREE.Group();
    const poolWall = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.72, 0.34, 28, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45, side: THREE.DoubleSide })
    );
    poolWall.position.y = 0.17;
    const poolRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.69, 0.055, 12, 28),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3 })
    );
    poolRim.rotation.x = Math.PI / 2;
    poolRim.position.y = 0.34;
    const poolFloor = new THREE.Mesh(
      new THREE.CircleGeometry(0.70, 28),
      new THREE.MeshStandardMaterial({ color: 0x075985, roughness: 0.7 })
    );
    poolFloor.rotation.x = -Math.PI / 2;
    poolFloor.position.y = 0.02;
    const poolWater = new THREE.Mesh(
      new THREE.CircleGeometry(0.67, 28),
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.78,
        roughness: 0.15,
        metalness: 0.25,
      })
    );
    poolWater.rotation.x = -Math.PI / 2;
    poolWater.position.y = 0.28;
    poolGroup.add(poolWall, poolRim, poolFloor, poolWater);

    const splashDrops = [];
    const dropMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.9 });
    for (let i = 0; i < 14; i += 1) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), dropMat);
      drop.visible = false;
      poolGroup.add(drop);
      const angle = (i / 14) * Math.PI * 2;
      splashDrops.push({
        mesh: drop,
        vx: Math.cos(angle) * (0.45 + (i % 3) * 0.22),
        vz: Math.sin(angle) * (0.45 + (i % 2) * 0.2),
        vy: 1.45 + (i % 4) * 0.28,
        age: 0,
      });
    }
    poolGroup.visible = false;
    scenePropsGroup.add(poolGroup);

    // 2. Rolling Whiteboard with caster wheels (rolls in from left)
    const boardGroup = new THREE.Group();
    const boardSlate = makeSlateTexture("Lesson Notes");
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.3 });
    const darkWheelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });
    const frameBack = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.60, 0.035), metalMat);
    frameBack.position.set(0, 1.02, 0);
    const boardFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.88, 0.54),
      new THREE.MeshBasicMaterial({ map: boardSlate.texture })
    );
    boardFace.position.set(0, 1.02, 0.02);
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.025, 0.06), metalMat);
    tray.position.set(0, 0.71, 0.045);
    const markerBlue = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.009, 0.08, 8),
      new THREE.MeshStandardMaterial({ color: 0x2563eb })
    );
    markerBlue.rotation.z = Math.PI / 2;
    markerBlue.position.set(-0.08, 0.73, 0.055);
    const markerRed = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.009, 0.08, 8),
      new THREE.MeshStandardMaterial({ color: 0xdc2626 })
    );
    markerRed.rotation.z = Math.PI / 2;
    markerRed.position.set(0.04, 0.73, 0.055);

    boardGroup.add(frameBack, boardFace, tray, markerBlue, markerRed);
    const boardWheels = [];
    for (const sx of [-0.40, 0.40]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.24, 10), metalMat);
      post.position.set(sx, 0.66, 0);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.34), metalMat);
      foot.position.set(sx, 0.05, 0);
      boardGroup.add(post, foot);
      for (const sz of [-0.13, 0.13]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 12), darkWheelMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(sx, 0.026, sz);
        boardGroup.add(wheel);
        boardWheels.push(wheel);
      }
    }
    boardGroup.rotation.y = 0.22;
    boardGroup.visible = false;
    scenePropsGroup.add(boardGroup);

    // 3. Holographic Live Code Monitor (displays actual code)
    const codeGroup = new THREE.Group();
    const codeSlate = makeSlateTexture("CODE");
    const holoFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.62, 0.025),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        metalness: 0.5,
      })
    );
    holoFrame.position.set(0, 1.04, 0);
    const holoFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.90, 0.56),
      new THREE.MeshBasicMaterial({ map: codeSlate.texture })
    );
    holoFace.position.set(0, 1.04, 0.016);
    const holoBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.24, 0.04, 18),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.55 })
    );
    holoBase.position.set(0, 0.04, 0);
    const holoBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.14, 0.68, 14),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.25 })
    );
    holoBeam.position.set(0, 0.39, 0);
    codeGroup.add(holoFrame, holoFace, holoBase, holoBeam);
    codeGroup.rotation.y = 0.24;
    codeGroup.visible = false;
    scenePropsGroup.add(codeGroup);

    // 4. Science Lab (Orbiting Atom + Glowing Flask)
    const scienceGroup = new THREE.Group();
    const nucleus = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 16, 16),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.7 })
    );
    nucleus.position.set(0, 1.08, 0);
    scienceGroup.add(nucleus);
    const atomRings = [];
    for (const [rx, rz, col] of [
      [0.9, 0.3, 0x67e8f9],
      [-0.9, 0.4, 0xa78bfa],
      [0.2, 1.1, 0x38bdf8],
    ]) {
      const ringWrap = new THREE.Group();
      ringWrap.position.set(0, 1.08, 0);
      ringWrap.rotation.set(rx, 0, rz);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.28, 0.01, 8, 32),
        new THREE.MeshBasicMaterial({ color: col })
      );
      const electron = new THREE.Mesh(
        new THREE.SphereGeometry(0.025, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xf8fafc })
      );
      electron.position.set(0.28, 0, 0);
      ringWrap.add(ring, electron);
      scienceGroup.add(ringWrap);
      atomRings.push(ringWrap);
    }
    const beaker = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.10, 0.20, 16),
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.75, emissive: 0x0891b2 })
    );
    beaker.position.set(0.14, 0.56, 0.14);
    scienceGroup.add(beaker);
    scienceGroup.visible = false;
    scenePropsGroup.add(scienceGroup);

    // 5. Miniature Rocket Launch
    const rocketGroup = new THREE.Group();
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.26, 0.05, 18),
      metalMat
    );
    pad.position.y = 0.025;
    const rocketShip = new THREE.Group();
    const rBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.085, 0.36, 16),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 })
    );
    const rNose = new THREE.Mesh(
      new THREE.ConeGeometry(0.075, 0.16, 16),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3 })
    );
    rNose.position.y = 0.26;
    const rFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.065, 0.22, 12),
      new THREE.MeshBasicMaterial({ color: 0xf97316 })
    );
    rFlame.rotation.x = Math.PI;
    rFlame.position.y = -0.27;
    rocketShip.add(rBody, rNose, rFlame);
    for (let i = 0; i < 3; i += 1) {
      const fin = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.12, 0.09),
        new THREE.MeshStandardMaterial({ color: 0x2563eb })
      );
      const ang = (i / 3) * Math.PI * 2;
      fin.position.set(Math.cos(ang) * 0.085, -0.13, Math.sin(ang) * 0.085);
      fin.rotation.y = -ang;
      rocketShip.add(fin);
    }
    rocketShip.position.y = 0.26;
    rocketGroup.add(pad, rocketShip);
    rocketGroup.visible = false;
    scenePropsGroup.add(rocketGroup);

    // 6. Idea Lightbulb
    const ideaGroup = new THREE.Group();
    const bulbGlass = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 16, 14),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 0.9,
      })
    );
    bulbGlass.position.y = 0.07;
    const bulbBase = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 12), metalMat);
    const bulbHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.17, 0.01, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    bulbHalo.position.y = 0.07;
    ideaGroup.add(bulbGlass, bulbBase, bulbHalo);
    ideaGroup.visible = false;
    scenePropsGroup.add(ideaGroup);

    // 7. Music Notes
    const musicGroup = new THREE.Group();
    const notes = [];
    for (const [nx, nz, col] of [
      [-0.45, 0.1, 0x38bdf8],
      [0.45, 0.1, 0xa855f7],
      [-0.32, -0.1, 0x34d399],
      [0.36, -0.08, 0xfacc15],
    ]) {
      const note = new THREE.Group();
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 10, 10),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.45 })
      );
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.008, 0.15, 6),
        new THREE.MeshBasicMaterial({ color: col })
      );
      stem.position.set(0.036, 0.075, 0);
      note.add(head, stem);
      note.position.set(nx, 1.0, nz);
      musicGroup.add(note);
      notes.push(note);
    }
    musicGroup.visible = false;
    scenePropsGroup.add(musicGroup);

    // 8. Coffee Break Mug
    const coffeeGroup = new THREE.Group();
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.048, 0.11, 14),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 })
    );
    const coffeeTop = new THREE.Mesh(
      new THREE.CircleGeometry(0.048, 12),
      new THREE.MeshBasicMaterial({ color: 0x451a03 })
    );
    coffeeTop.rotation.x = -Math.PI / 2;
    coffeeTop.position.y = 0.056;
    const steam = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.65 })
    );
    steam.position.y = 0.11;
    coffeeGroup.add(mug, coffeeTop, steam);
    coffeeGroup.visible = false;
    scenePropsGroup.add(coffeeGroup);

    return {
      poolGroup,
      poolWater,
      splashDrops,
      boardGroup,
      boardSlate,
      boardWheels,
      codeGroup,
      codeSlate,
      scienceGroup,
      atomRings,
      rocketGroup,
      rocketShip,
      rFlame,
      ideaGroup,
      bulbHalo,
      musicGroup,
      notes,
      coffeeGroup,
      steam,
    };
  }

  const ctxProps = createContextualProps();
  let teacherGlasses = null;
  let pointerStick = null;

  function ensureTeacherAccessories() {
    if (!parts) return;
    if (!teacherGlasses && parts.headPivot?.isObject3D) {
      teacherGlasses = new THREE.Group();
      const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 });
      for (const sx of [-0.068, 0.068]) {
        const lens = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0055, 8, 18), glassMat);
        lens.position.set(sx, 0.275, 0.205);
        teacherGlasses.add(lens);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.007, 0.007), glassMat);
      bridge.position.set(0, 0.278, 0.205);
      teacherGlasses.add(bridge);
      teacherGlasses.visible = false;
      parts.headPivot.add(teacherGlasses);
    }
    if (!pointerStick && parts.rightArm?.handGroup?.isObject3D) {
      pointerStick = new THREE.Mesh(
        new THREE.CylinderGeometry(0.006, 0.009, 0.46, 8),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
      );
      pointerStick.rotation.x = Math.PI / 2;
      pointerStick.position.set(0, -0.02, 0.22);
      pointerStick.visible = false;
      parts.rightArm.handGroup.add(pointerStick);
    }
  }

  function hideAllContextualProps() {
    ctxProps.poolGroup.visible = false;
    ctxProps.boardGroup.visible = false;
    ctxProps.codeGroup.visible = false;
    ctxProps.scienceGroup.visible = false;
    ctxProps.rocketGroup.visible = false;
    ctxProps.ideaGroup.visible = false;
    ctxProps.musicGroup.visible = false;
    ctxProps.coffeeGroup.visible = false;
    if (teacherGlasses) teacherGlasses.visible = false;
    if (pointerStick) pointerStick.visible = false;
    if (heroCodeOverlayActive) {
      heroCodeOverlayActive = false;
      sceneOverlayCallback?.("hide_code", {});
    }
    if (heroWorldMode !== "bedroom") {
      setHeroWorldMode("bedroom");
    }
    splashTriggered = false;
  }

  let parts = null;
  let baseFps = 30;
  let targetFps = ecoMode ? 18 : 30;
  let glbRig = null;
  let usingCustomGlb = false;
  const _tmpEuler = new THREE.Euler();
  const _tmpQuatA = new THREE.Quaternion();
  const _tmpQuatB = new THREE.Quaternion();

  function createWorkProps(parent, matWhite) {
    // Realistic PBR lap laptop oriented so SCREEN faces S.E.A.N. (-z) and lid back faces viewer (+z)
    const laptopProp = createLaptopMesh(0x38bdf8, -0.32, true);
    laptopProp.position.set(0, 0.36, 0.25);
    laptopProp.rotation.x = 0.05;
    laptopProp.visible = false;
    parent.add(laptopProp);

    const bookProp = new THREE.Group();
    const coverMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.6 });
    const bookLeft = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.014, 0.19), coverMat);
    bookLeft.position.set(-0.072, 0, 0);
    bookLeft.rotation.z = 0.18;
    const bookRight = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.014, 0.19), coverMat);
    bookRight.position.set(0.072, 0, 0);
    bookRight.rotation.z = -0.18;
    const bookPages = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.018, 0.175), matWhite);
    bookPages.position.y = 0.008;
    bookProp.add(bookLeft, bookRight, bookPages);
    bookProp.position.set(0, -0.14, 0.33);
    bookProp.rotation.x = 0.55;
    bookProp.visible = false;
    parent.add(bookProp);

    return { laptopProp, bookProp };
  }

  function makeFabricTexture(baseHex, weaveHex, repeatCount = 4) {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = weaveHex;
    for (let y = 0; y < 128; y += 4) {
      for (let x = (y % 8 === 0 ? 0 : 2); x < 128; x += 4) {
        ctx.fillRect(x, y, 2, 1);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatCount, repeatCount);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeIrisTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, "#1e1b18");
    grad.addColorStop(0.35, "#5c4033");
    grad.addColorStop(0.8, "#3b2820");
    grad.addColorStop(1, "#1c1917");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function buildChair(matAccent) {
    while (chairGroup.children.length > 0) {
      chairGroup.remove(chairGroup.children[0]);
    }
    const matFrame = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.35,
      metalness: 0.65,
    });
    const matCushion = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.78,
    });

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.055, 0.44), matCushion);
    seat.position.set(0, 0.40, -0.02);
    chairGroup.add(seat);

    const seatTrim = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.016, 0.45), matAccent);
    seatTrim.position.set(0, 0.37, -0.02);
    chairGroup.add(seatTrim);

    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.40, 0.05), matCushion);
    backrest.position.set(0, 0.71, -0.23);
    backrest.rotation.x = -0.10;
    chairGroup.add(backrest);

    for (const sx of [-0.16, 0.16]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.32, 8), matFrame);
      post.position.set(sx, 0.56, -0.21);
      post.rotation.x = -0.10;
      chairGroup.add(post);
    }

    for (const sx of [-0.24, 0.24]) {
      const armPad = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.028, 0.30), matCushion);
      armPad.position.set(sx, 0.55, -0.04);
      const armSupport = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.17, 8), matFrame);
      armSupport.position.set(sx, 0.465, -0.06);
      chairGroup.add(armPad, armSupport);
    }

    for (const [lx, lz] of [
      [-0.20, -0.19],
      [0.20, -0.19],
      [-0.20, 0.15],
      [0.20, 0.15],
    ]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.39, 8), matFrame);
      leg.position.set(lx, 0.195, lz);
      chairGroup.add(leg);
    }

    chairGroup.scale.set(0.001, 0.001, 0.001);
    chairGroup.visible = false;
  }

  function buildSupportCushion() {
    while (cushionGroup.children.length > 0) {
      cushionGroup.remove(cushionGroup.children[0]);
    }
    const matVelvet = new THREE.MeshStandardMaterial({
      color: 0x3b1d2e,
      roughness: 0.88,
    });
    const matVelvetTrim = new THREE.MeshStandardMaterial({
      color: 0xb48a3e,
      roughness: 0.45,
      metalness: 0.4,
    });
    const matPillow = new THREE.MeshStandardMaterial({
      color: 0x2c1b29,
      roughness: 0.9,
    });

    const basePlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.46, 0.08, 24),
      new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.7 })
    );
    basePlinth.position.set(0, 0.04, -0.02);
    cushionGroup.add(basePlinth);

    const seatCushion = new THREE.Mesh(new THREE.SphereGeometry(0.36, 22, 14), matVelvet);
    seatCushion.scale.set(1.12, 0.56, 1.05);
    seatCushion.position.set(0, 0.24, -0.02);
    cushionGroup.add(seatCushion);

    const goldPiping = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.012, 8, 28), matVelvetTrim);
    goldPiping.rotation.x = Math.PI / 2;
    goldPiping.position.set(0, 0.27, -0.02);
    cushionGroup.add(goldPiping);

    const backBolster = new THREE.Mesh(new THREE.SphereGeometry(0.30, 18, 12), matPillow);
    backBolster.scale.set(1.08, 1.15, 0.42);
    backBolster.position.set(0, 0.58, -0.25);
    backBolster.rotation.x = -0.14;
    cushionGroup.add(backBolster);

    cushionGroup.scale.set(0.001, 0.001, 0.001);
    cushionGroup.visible = false;
  }

  function buildCharacter(cfg) {
    while (bodyGroup.children.length > 0) {
      bodyGroup.remove(bodyGroup.children[0]);
    }

    const yellowTex = makeFabricTexture(cfg.hoodie_top_color || "#ffd426", "rgba(255,255,255,0.09)");
    const blueTex = makeFabricTexture(cfg.hoodie_bottom_color || "#2563eb", "rgba(255,255,255,0.07)");
    const pantsTex = makeFabricTexture(cfg.pants_color || "#111827", "rgba(255,255,255,0.04)", 6);
    const irisTex = makeIrisTexture();

    const matYellow = new THREE.MeshStandardMaterial({
      map: yellowTex,
      roughness: 0.68,
    });
    const matBlue = new THREE.MeshStandardMaterial({
      map: blueTex,
      roughness: 0.70,
    });
    const matBlueDark = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      roughness: 0.74,
    });
    const matPants = new THREE.MeshStandardMaterial({
      map: pantsTex,
      roughness: 0.80,
    });
    const matSkin = new THREE.MeshStandardMaterial({
      color: cfg.skin_color || "#eab696",
      roughness: 0.48,
    });
    const matSkinShade = new THREE.MeshStandardMaterial({
      color: 0xd99b78,
      roughness: 0.54,
    });
    const matCheek = new THREE.MeshStandardMaterial({
      color: 0xe39b84,
      roughness: 0.58,
    });
    const matHair = new THREE.MeshStandardMaterial({
      color: cfg.hair_color || "#1f1b18",
      roughness: 0.70,
    });
    const matShoe = new THREE.MeshStandardMaterial({
      color: cfg.shoe_color || "#f8fafc",
      roughness: 0.40,
    });
    const matWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.30 });
    const matIris = new THREE.MeshStandardMaterial({ map: irisTex, roughness: 0.22 });
    const matDark = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25 });
    const matLips = new THREE.MeshStandardMaterial({ color: 0xf29ca8, roughness: 0.45 });

    buildChair(matBlue);
    buildSupportCushion();
    const hoodieMeshes = [];
    const suitMeshes = [];
    const matTweed = new THREE.MeshStandardMaterial({
      map: makeFabricTexture("#272b36", "rgba(255,255,255,0.06)", 6),
      roughness: 0.78,
    });
    const matWaistcoat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.72,
    });
    const matCravat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      roughness: 0.55,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.78,
      roughness: 0.28,
    });

    // Soft ground shadow (only needed in transparent overlay mode; Hero uses real room shadows)
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.36, 24),
      new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.32 })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.01;
    shadow.visible = !isHero;
    bodyGroup.add(shadow);

    // Hip / Pelvis anchor so torso can lean naturally
    const pelvisGroup = new THREE.Group();
    pelvisGroup.position.y = 0.74;
    bodyGroup.add(pelvisGroup);

    // Torso (Yellow top + Blue bottom hoodie)
    const torsoGroup = new THREE.Group();
    torsoGroup.position.y = 0.30;
    pelvisGroup.add(torsoGroup);

    const waistHem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.195, 0.185, 0.075, 20),
      matBlueDark
    );
    waistHem.scale.set(1.0, 1, 0.72);
    waistHem.position.y = -0.31;
    torsoGroup.add(waistHem);
    hoodieMeshes.push(waistHem);

    const lowerHoodie = new THREE.Mesh(
      new THREE.CylinderGeometry(0.198, 0.20, 0.29, 22),
      matBlue
    );
    lowerHoodie.scale.set(1.02, 1, 0.72);
    lowerHoodie.position.y = -0.14;
    torsoGroup.add(lowerHoodie);
    hoodieMeshes.push(lowerHoodie);

    // Rounded kangaroo pocket
    const pocket = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), matBlueDark);
    pocket.scale.set(1.0, 0.55, 0.25);
    pocket.position.set(0, -0.19, 0.13);
    torsoGroup.add(pocket);
    hoodieMeshes.push(pocket);

    const upperHoodie = new THREE.Mesh(
      new THREE.CylinderGeometry(0.215, 0.198, 0.30, 22),
      matYellow
    );
    upperHoodie.scale.set(1.04, 1, 0.73);
    upperHoodie.position.y = 0.15;
    torsoGroup.add(upperHoodie);
    hoodieMeshes.push(upperHoodie);

    // Smooth human shoulder & trapezius slope
    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 14), matYellow);
    shoulderCap.scale.set(1.06, 0.42, 0.72);
    shoulderCap.position.y = 0.285;
    torsoGroup.add(shoulderCap);
    hoodieMeshes.push(shoulderCap);

    // Collar & draped hood
    const hoodCollar = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.038, 12, 20), matYellow);
    hoodCollar.rotation.x = Math.PI / 2 - 0.18;
    hoodCollar.position.set(0, 0.33, -0.01);
    torsoGroup.add(hoodCollar);
    hoodieMeshes.push(hoodCollar);

    const hoodDrape = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 12), matYellow);
    hoodDrape.scale.set(1.04, 0.55, 0.84);
    hoodDrape.position.set(0, 0.31, -0.125);
    torsoGroup.add(hoodDrape);
    hoodieMeshes.push(hoodDrape);

    for (const side of [-0.044, 0.044]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.17, 6), matWhite);
      cord.position.set(side, 0.21, 0.158);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.024, 6), matDark);
      tip.position.set(side, 0.12, 0.158);
      torsoGroup.add(cord, tip);
      hoodieMeshes.push(cord, tip);
    }

    // Classic British Gentleman Therapist Suit (toggled smoothly in EMOTIONAL_SUPPORT)
    const suitGroup = new THREE.Group();
    const suitJacketBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.21, 0.62, 22),
      matTweed
    );
    suitJacketBody.scale.set(1.04, 1, 0.74);
    suitJacketBody.position.y = -0.01;
    const suitShoulders = new THREE.Mesh(new THREE.SphereGeometry(0.225, 20, 14), matTweed);
    suitShoulders.scale.set(1.08, 0.42, 0.74);
    suitShoulders.position.y = 0.285;
    const suitWaistcoat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.135, 0.36, 14),
      matWaistcoat
    );
    suitWaistcoat.scale.set(0.86, 1, 0.42);
    suitWaistcoat.position.set(0, 0.03, 0.115);
    const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.18, 0.03), matWhite);
    shirtFront.position.set(0, 0.21, 0.148);
    const cravat = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.16, 0.034), matCravat);
    cravat.position.set(0, 0.18, 0.154);
    const collarLeft = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.03, 0.038), matWhite);
    collarLeft.position.set(-0.042, 0.30, 0.142);
    collarLeft.rotation.z = -0.35;
    const collarRight = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.03, 0.038), matWhite);
    collarRight.position.set(0.042, 0.30, 0.142);
    collarRight.rotation.z = 0.35;
    const pocketSq = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.024, 0.018), matCravat);
    pocketSq.position.set(0.105, 0.125, 0.156);
    pocketSq.rotation.z = 0.15;
    suitGroup.add(
      suitJacketBody,
      suitShoulders,
      suitWaistcoat,
      shirtFront,
      cravat,
      collarLeft,
      collarRight,
      pocketSq
    );
    for (const side of [-1, 1]) {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.26, 0.025), matTweed);
      lapel.position.set(side * 0.068, 0.17, 0.155);
      lapel.rotation.z = side * -0.18;
      suitGroup.add(lapel);
    }
    for (const by of [0.06, -0.02, -0.10]) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 8), matBrass);
      btn.position.set(0, by, 0.176);
      suitGroup.add(btn);
    }
    suitGroup.visible = false;
    torsoGroup.add(suitGroup);
    suitMeshes.push(suitGroup);

    // Neck + Organic Human Head (aged 14-15)
    const headPivot = new THREE.Group();
    headPivot.position.y = 0.355;
    torsoGroup.add(headPivot);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.066, 0.13, 16), matSkinShade);
    neck.position.y = 0.045;
    headPivot.add(neck);

    // Cranium + sculpted cheekbones + tapered teen jaw/chin
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.195, 26, 22), matSkin);
    cranium.scale.set(0.90, 1.03, 0.96);
    cranium.position.y = 0.275;
    headPivot.add(cranium);

    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.145, 20, 16), matSkin);
    jaw.scale.set(0.84, 0.78, 0.88);
    jaw.position.set(0, 0.18, 0.035);
    headPivot.add(jaw);

    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), matSkin);
    chin.scale.set(0.95, 0.75, 0.85);
    chin.position.set(0, 0.115, 0.11);
    headPivot.add(chin);

    // Subtle natural cheek warmth
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), matCheek);
      cheek.scale.set(1.1, 0.75, 0.35);
      cheek.position.set(side * 0.095, 0.22, 0.145);
      headPivot.add(cheek);

      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), matSkinShade);
      ear.scale.set(0.42, 0.95, 0.68);
      ear.position.set(side * 0.175, 0.255, -0.005);
      headPivot.add(ear);
    }

    // Nose bridge + rounded nose tip
    const noseBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.055, 8), matSkinShade);
    noseBridge.position.set(0, 0.245, 0.182);
    noseBridge.rotation.x = -0.22;
    const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 10), matSkin);
    noseTip.position.set(0, 0.218, 0.194);
    headPivot.add(noseBridge, noseTip);

    // Layered human hairstyle (crown, sideburns, textured front fringe)
    const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(0.205, 22, 18), matHair);
    hairCrown.scale.set(0.94, 0.97, 0.98);
    hairCrown.position.set(0, 0.31, -0.025);
    headPivot.add(hairCrown);

    for (const side of [-1, 1]) {
      const sideHair = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), matHair);
      sideHair.scale.set(0.55, 1.35, 0.9);
      sideHair.position.set(side * 0.155, 0.29, 0.02);
      headPivot.add(sideHair);
    }

    const locks = [
      [-0.085, 0.405, 0.125, 0.13, 0.065, 0.095, 0.28, 0.22],
      [-0.02, 0.42, 0.135, 0.14, 0.07, 0.10, 0.30, 0.05],
      [0.055, 0.415, 0.13, 0.13, 0.068, 0.095, 0.28, -0.15],
      [0.115, 0.39, 0.105, 0.11, 0.06, 0.085, 0.22, -0.32],
    ];
    for (const [lx, ly, lz, w, h, d, rx, rz] of locks) {
      const lock = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), matHair);
      lock.scale.set(w, h, d);
      lock.position.set(lx, ly, lz);
      lock.rotation.set(rx, 0, rz);
      headPivot.add(lock);
    }

    // Expressive Eyes with movable pupil/iris group for cursor tracking + upper eyelids
    function createEye(xPos) {
      const eyeSocket = new THREE.Group();
      eyeSocket.position.set(xPos, 0.275, 0.168);

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.031, 14, 12), matWhite);
      sclera.scale.set(1.05, 0.88, 0.42);
      eyeSocket.add(sclera);

      const gazeGroup = new THREE.Group();
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0185, 12, 12), matIris);
      iris.scale.set(1, 1, 0.45);
      iris.position.z = 0.008;
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.010, 10, 10), matDark);
      pupil.position.z = 0.013;
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 6), matWhite);
      glint.position.set(0.005, 0.005, 0.016);
      gazeGroup.add(iris, pupil, glint);
      eyeSocket.add(gazeGroup);

      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(0.032, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.48),
        matSkinShade
      );
      lid.scale.set(1.08, 0.95, 0.55);
      lid.position.y = 0.003;
      eyeSocket.add(lid);

      headPivot.add(eyeSocket);
      return { eyeSocket, gazeGroup };
    }

    const leftEye = createEye(-0.068);
    const rightEye = createEye(0.068);

    // Classic British monocle over right eye + delicate gold chain
    const monocleGroup = new THREE.Group();
    const monocleRim = new THREE.Mesh(new THREE.TorusGeometry(0.039, 0.0045, 8, 22), matBrass);
    monocleRim.position.set(0.068, 0.275, 0.205);
    const monocleGlass = new THREE.Mesh(
      new THREE.CircleGeometry(0.036, 18),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.16 })
    );
    monocleGlass.position.set(0.068, 0.275, 0.204);
    const monocleChain = new THREE.Mesh(
      new THREE.TorusGeometry(0.075, 0.0022, 6, 16, Math.PI * 0.72),
      matBrass
    );
    monocleChain.position.set(0.145, 0.21, 0.175);
    monocleChain.rotation.z = -1.2;
    monocleGroup.add(monocleRim, monocleGlass, monocleChain);
    monocleGroup.visible = false;
    headPivot.add(monocleGroup);
    suitMeshes.push(monocleGroup);

    const leftBrow = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 6), matHair);
    leftBrow.scale.set(1.05, 0.22, 0.3);
    leftBrow.position.set(-0.068, 0.320, 0.175);
    leftBrow.rotation.z = 0.08;
    const rightBrow = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 6), matHair);
    rightBrow.scale.set(1.05, 0.22, 0.3);
    rightBrow.position.set(0.068, 0.320, 0.175);
    rightBrow.rotation.z = -0.08;
    headPivot.add(leftBrow, rightBrow);

    // Curved friendly smile + animated mouth cavity
    const mouthGroup = new THREE.Group();
    mouthGroup.position.set(0, 0.162, 0.174);
    const upperLip = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0055, 6, 12, Math.PI), matLips);
    upperLip.rotation.x = Math.PI - 0.15;
    upperLip.position.y = 0.008;
    const mouthOpen = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), matDark);
    mouthOpen.scale.set(1.1, 0.18, 0.45);
    mouthGroup.add(upperLip, mouthOpen);
    headPivot.add(mouthGroup);

    // Organic Arms & Articulated Hands
    function createArm(sideSign) {
      const shoulder = new THREE.Group();
      shoulder.position.set(sideSign * 0.245, 0.255, 0);

      const shoulderCapArm = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 12), matYellow);
      shoulder.add(shoulderCapArm);
      hoodieMeshes.push(shoulderCapArm);

      const upperSleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.060, 0.054, 0.23, 14),
        matYellow
      );
      upperSleeve.position.y = -0.115;
      shoulder.add(upperSleeve);
      hoodieMeshes.push(upperSleeve);

      const suitUpper = new THREE.Mesh(
        new THREE.CylinderGeometry(0.064, 0.056, 0.23, 14),
        matTweed
      );
      suitUpper.position.y = -0.115;
      suitUpper.visible = false;
      shoulder.add(suitUpper);
      suitMeshes.push(suitUpper);

      const suitShoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.066, 12, 10), matTweed);
      suitShoulderCap.visible = false;
      shoulder.add(suitShoulderCap);
      suitMeshes.push(suitShoulderCap);

      const elbow = new THREE.Group();
      elbow.position.y = -0.23;
      shoulder.add(elbow);

      const forearmSleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.054, 0.042, 0.195, 14),
        matBlue
      );
      forearmSleeve.position.y = -0.098;
      elbow.add(forearmSleeve);
      hoodieMeshes.push(forearmSleeve);

      const cuff = new THREE.Mesh(
        new THREE.CylinderGeometry(0.043, 0.039, 0.032, 12),
        matBlueDark
      );
      cuff.position.y = -0.20;
      elbow.add(cuff);
      hoodieMeshes.push(cuff);

      const suitForearm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.044, 0.195, 14),
        matTweed
      );
      suitForearm.position.y = -0.098;
      suitForearm.visible = false;
      elbow.add(suitForearm);
      suitMeshes.push(suitForearm);

      const suitShirtCuff = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.038, 0.034, 12),
        matWhite
      );
      suitShirtCuff.position.y = -0.20;
      suitShirtCuff.visible = false;
      elbow.add(suitShirtCuff);
      suitMeshes.push(suitShirtCuff);

      // Rounded human hand (wrist + palm + thumb + curved finger cluster)
      const handGroup = new THREE.Group();
      handGroup.position.y = -0.235;
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), matSkin);
      palm.scale.set(0.82, 1.05, 0.55);
      const fingers = new THREE.Mesh(new THREE.SphereGeometry(0.030, 10, 10), matSkinShade);
      fingers.scale.set(0.80, 1.15, 0.45);
      fingers.position.set(0, -0.038, 0.004);
      fingers.rotation.x = -0.18;
      const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), matSkin);
      thumb.scale.set(0.7, 1.4, 0.7);
      thumb.position.set(-sideSign * 0.025, -0.01, 0.012);
      thumb.rotation.z = sideSign * 0.35;
      handGroup.add(palm, fingers, thumb);
      elbow.add(handGroup);

      torsoGroup.add(shoulder);
      return { shoulder, elbow, handGroup };
    }

    const leftArm = createArm(-1);
    const rightArm = createArm(1);

    // Work props
    const { laptopProp, bookProp } = createWorkProps(torsoGroup, matWhite);

    // Legs (Black pants + rounded organic sneakers)
    function createLeg(sideSign) {
      const hip = new THREE.Group();
      hip.position.set(sideSign * 0.102, 0.74, 0);

      const thigh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.082, 0.068, 0.36, 16),
        matPants
      );
      thigh.position.y = -0.18;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.y = -0.36;
      hip.add(knee);

      const shin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.066, 0.052, 0.33, 16),
        matPants
      );
      shin.position.y = -0.165;
      knee.add(shin);

      // Rounded sneaker silhouette
      const shoeGroup = new THREE.Group();
      shoeGroup.position.set(0, -0.34, 0.032);
      const shoeMain = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 12), matShoe);
      shoeMain.scale.set(0.84, 0.54, 1.52);
      const shoeCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.045, 12), matBlue);
      shoeCollar.position.set(0, 0.02, -0.025);
      const sole = new THREE.Mesh(new THREE.SphereGeometry(0.064, 14, 10), matBlue);
      sole.scale.set(0.86, 0.24, 1.56);
      sole.position.y = -0.024;
      shoeGroup.add(shoeMain, shoeCollar, sole);
      knee.add(shoeGroup);

      bodyGroup.add(hip);
      return { hip, knee };
    }

    const leftLeg = createLeg(-1);
    const rightLeg = createLeg(1);

    parts = {
      pelvisGroup,
      torsoGroup,
      headPivot,
      leftEye,
      rightEye,
      leftBrow,
      rightBrow,
      mouthGroup,
      upperLip,
      mouthOpen,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      laptopProp,
      bookProp,
      hoodieMeshes,
      suitMeshes,
    };
  }

  function applyOutfitMode(useTherapistSuit) {
    if (!parts) return;
    if (Array.isArray(parts.hoodieMeshes)) {
      parts.hoodieMeshes.forEach((m) => {
        m.visible = !useTherapistSuit;
      });
    }
    if (Array.isArray(parts.suitMeshes)) {
      parts.suitMeshes.forEach((m) => {
        m.visible = Boolean(useTherapistSuit);
      });
    }
  }

  let facingYaw = 0.2;
  let animClock = 0;
  let nextBlinkAt = 2.2;
  let blinkElapsed = -1;

  function chooseNextActivity() {
    if (isHero) {
      // Calm natural teenager bedroom cycle — no aimless pacing!
      if (activity === "working_laptop") {
        if (heroLaptopState === "with_sean") {
          returnHeroLaptopToDesk();
        }
        activity = "sitting_idle";
        activityTimer = 14 + Math.random() * 8;
      } else {
        activity = "working_laptop";
        startHeroLaptopFetch();
        activityTimer = 16 + Math.random() * 10;
      }
      return;
    }

    if (mode === "dock" || pinnedCustomSpot) {
      const dockChoices = ["sitting_idle", "working_laptop", "reading_book"];
      activity = dockChoices[Math.floor(Math.random() * dockChoices.length)];
      activityTimer = 10 + Math.random() * 8;
      return;
    }

    if (activity === "walking") {
      const sitChoices = ["working_laptop", "reading_book", "sitting_idle"];
      activity = sitChoices[Math.floor(Math.random() * sitChoices.length)];
      activityTimer = 10 + Math.random() * 7;
    } else if (
      activity === "working_laptop" ||
      activity === "reading_book" ||
      activity === "sitting_idle"
    ) {
      activity = "stretching";
      activityTimer = 2.0;
    } else {
      activity = "walking";
      activityTimer = 4.5 + Math.random() * 4;
      if (Math.random() < 0.35) walkDir *= -1;
    }
  }

  function lerp(a, b, t) {
    return a + (b - a) * Math.min(1, t);
  }

  function applyCharDelta(entry, rx, ry, rz) {
    if (!entry) return;
    _tmpEuler.set(rx, ry, rz, "XYZ");
    _tmpQuatA.setFromEuler(_tmpEuler);
    _tmpQuatB.copy(entry.restWorldInv).multiply(_tmpQuatA).multiply(entry.restWorld);
    entry.bone.quaternion.copy(entry.restLocal).multiply(_tmpQuatB);
  }

  function syncGlbRigFromParts() {
    if (!glbRig || !parts) return;
    applyCharDelta(
      glbRig.Hips,
      parts.pelvisGroup.rotation.x,
      parts.pelvisGroup.rotation.y,
      parts.pelvisGroup.rotation.z
    );
    applyCharDelta(
      glbRig.Spine2,
      parts.torsoGroup.rotation.x + (parts.torsoGroup.scale.y - 1) * 0.6,
      parts.torsoGroup.rotation.y,
      parts.torsoGroup.rotation.z
    );
    applyCharDelta(
      glbRig.Head,
      parts.headPivot.rotation.x,
      parts.headPivot.rotation.y,
      parts.headPivot.rotation.z
    );
    applyCharDelta(
      glbRig.LeftArm,
      parts.leftArm.shoulder.rotation.x,
      parts.leftArm.shoulder.rotation.y,
      -Math.PI / 2 - parts.leftArm.shoulder.rotation.z
    );
    applyCharDelta(
      glbRig.RightArm,
      parts.rightArm.shoulder.rotation.x,
      parts.rightArm.shoulder.rotation.y,
      Math.PI / 2 - parts.rightArm.shoulder.rotation.z
    );
    applyCharDelta(
      glbRig.LeftForeArm,
      0,
      parts.leftArm.elbow.rotation.x,
      parts.leftArm.elbow.rotation.z
    );
    applyCharDelta(
      glbRig.RightForeArm,
      0,
      -parts.rightArm.elbow.rotation.x,
      -parts.rightArm.elbow.rotation.z
    );
    applyCharDelta(glbRig.LeftUpLeg, parts.leftLeg.hip.rotation.x, 0, 0);
    applyCharDelta(glbRig.RightUpLeg, parts.rightLeg.hip.rotation.x, 0, 0);
    applyCharDelta(glbRig.LeftLeg, parts.leftLeg.knee.rotation.x, 0, 0);
    applyCharDelta(glbRig.RightLeg, parts.rightLeg.knee.rotation.x, 0, 0);
    syncGlbMouth();
  }

  function setupGlbMouthRig(model) {
    // Tier 1: Native glTF morph targets (ARKit / Ready Player Me / Oculus / Blender)
    const nativeMorphs = [];
    model.traverse((node) => {
      if (!node.isMesh || !node.morphTargetDictionary || !node.morphTargetInfluences) return;
      const dict = node.morphTargetDictionary;
      const lowerMap = {};
      for (const [k, idx] of Object.entries(dict)) {
        lowerMap[k.toLowerCase()] = idx;
      }
      const openIdx =
        lowerMap.jawopen ?? lowerMap.mouthopen ?? lowerMap.viseme_aa ?? lowerMap["mouth_open"];
      if (openIdx === undefined) return;
      nativeMorphs.push({
        mesh: node,
        openIdx,
        funnelIdx: lowerMap.mouthfunnel ?? lowerMap.viseme_o ?? lowerMap.mouthpucker,
        wideIdx:
          lowerMap.mouthsmileleft ?? lowerMap.mouthstretchleft ?? lowerMap.viseme_e,
        wideIdxR: lowerMap.mouthsmileright ?? lowerMap.mouthstretchright,
      });
    });
    if (nativeMorphs.length > 0) {
      return { nativeMorphs };
    }

    // Tier 2: Dynamic jaw hinge + lip shape morphs (Avaturn sean.glb or generic humanoid GLB)
    let bodyMesh = null;
    model.traverse((node) => {
      if (bodyMesh || !node.isMesh || !node.geometry) return;
      if (
        node.name === "avaturn_body" ||
        (node.isSkinnedMesh && node.geometry.attributes?.position?.count > 4000)
      ) {
        bodyMesh = node;
      }
    });
    if (!bodyMesh || !bodyMesh.geometry?.attributes?.position) return null;

    const geom = bodyMesh.geometry;
    const pos = geom.attributes.position;
    const count = pos.count;
    geom.computeBoundingBox();
    const bb = geom.boundingBox;
    const heightSpan = bb ? bb.max.y - bb.min.y : 1.87;
    const isAvaturnPortrait =
      bodyMesh.name === "avaturn_body" && bb && bb.max.y > 1.75 && bb.max.y < 1.98;

    const seamY = isAvaturnPortrait ? 1.6872 : (bb ? bb.min.y + heightSpan * 0.898 : 1.6872);
    const chinFloor = isAvaturnPortrait ? 1.622 : seamY - heightSpan * 0.036;
    const upperCap = isAvaturnPortrait ? 1.6942 : seamY + heightSpan * 0.004;
    const minFrontZ = isAvaturnPortrait ? 0.048 : (bb ? bb.min.z + (bb.max.z - bb.min.z) * 0.45 : 0.048);

    const openDeltas = new Float32Array(count * 3);
    const wideDeltas = new Float32Array(count * 3);
    const roundDeltas = new Float32Array(count * 3);

    const jawMaxX = 0.044;
    const cornerMaxX = 0.030;

    for (let i = 0; i < count; i += 1) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const idx = i * 3;

      if (vz >= minFrontZ && Math.abs(vx) < jawMaxX && vy >= chinFloor && vy <= seamY) {
        const nx = Math.abs(vx) / jawMaxX;
        const wx = Math.cos(nx * Math.PI * 0.5) ** 2;
        const distBelow = seamY - vy;
        let wy = 0;
        if (distBelow < 0.011) {
          wy = Math.sin((distBelow / 0.011) * Math.PI * 0.5);
        } else {
          const chinT = Math.min(1, (distBelow - 0.011) / Math.max(0.01, seamY - chinFloor - 0.011));
          wy = Math.cos(chinT * Math.PI * 0.5);
        }
        openDeltas[idx + 1] = -0.0175 * wx * wy;
        openDeltas[idx + 2] = -0.0052 * wx * wy;
      } else if (
        isAvaturnPortrait &&
        vz >= 0.088 &&
        Math.abs(vx) < 0.025 &&
        vy > seamY &&
        vy <= upperCap
      ) {
        const nx = Math.abs(vx) / 0.025;
        const wx = Math.cos(nx * Math.PI * 0.5) ** 2;
        const upT = (vy - seamY) / (upperCap - seamY);
        const wy = Math.sin(upT * Math.PI);
        openDeltas[idx + 1] = 0.0028 * wx * wy;
      }

      if (
        isAvaturnPortrait &&
        vz >= 0.084 &&
        Math.abs(vx) < cornerMaxX &&
        vy >= 1.668 &&
        vy <= 1.693
      ) {
        const nx = Math.abs(vx) / cornerMaxX;
        const distY = Math.abs(vy - 1.682);
        const lipFalloff = Math.cos(Math.min(1, distY / 0.013) * Math.PI * 0.5) ** 2;
        const cornerCurve = Math.sin(nx * Math.PI);
        const centerCurve = Math.cos(nx * Math.PI * 0.5) ** 2;
        const signX = vx >= 0 ? 1 : -1;

        wideDeltas[idx] = signX * 0.0046 * cornerCurve * lipFalloff;
        wideDeltas[idx + 1] = 0.0011 * cornerCurve * lipFalloff;

        roundDeltas[idx] = -signX * 0.0048 * cornerCurve * lipFalloff;
        roundDeltas[idx + 2] = 0.0034 * centerCurve * lipFalloff;
      }
    }

    geom.morphTargetsRelative = true;
    geom.morphAttributes.position = [
      new THREE.BufferAttribute(openDeltas, 3),
      new THREE.BufferAttribute(wideDeltas, 3),
      new THREE.BufferAttribute(roundDeltas, 3),
    ];
    const mats = Array.isArray(bodyMesh.material) ? bodyMesh.material : [bodyMesh.material];
    mats.forEach((m) => {
      if (m) {
        m.morphTargets = true;
        m.needsUpdate = true;
      }
    });
    bodyMesh.updateMorphTargets();
    bodyMesh.morphTargetInfluences = [0, 0, 0];

    if (isAvaturnPortrait) {
      applyLightPinkLipTint(bodyMesh);
    }

    return { bodyMesh };
  }

  function applyLightPinkLipTint(bodyMesh) {
    const geom = bodyMesh?.geometry;
    const mat = Array.isArray(bodyMesh?.material) ? bodyMesh.material[0] : bodyMesh?.material;
    const baseTex = mat?.map;
    const img = baseTex?.image;
    const pos = geom?.attributes?.position;
    const uv = geom?.attributes?.uv;
    const index = geom?.index;
    if (!baseTex || !img || !pos || !uv || !index) return;

    const rawW = img.width || img.naturalWidth || 0;
    const rawH = img.height || img.naturalHeight || 0;
    if (!rawW || !rawH) return;
    const maxDim = isMobileTouch ? 512 : rawW;
    const scaleDown = rawW > maxDim ? maxDim / rawW : 1;
    const w = Math.max(64, Math.round(rawW * scaleDown));
    const h = Math.max(64, Math.round(rawH * scaleDown));

    const texCanvas = document.createElement("canvas");
    texCanvas.width = w;
    texCanvas.height = h;
    const ctx = texCanvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, w, h);

    // Mask strictly to triangles inside the anatomical lip contour
    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = w;
    maskCanvas.height = h;
    const mctx = maskCanvas.getContext("2d");
    if (!mctx) return;

    const isLipVert = (vi) => {
      const vx = pos.getX(vi);
      const vy = pos.getY(vi);
      const vz = pos.getZ(vi);
      if (vz < 0.094 || Math.abs(vx) > 0.021) return false;
      const taper = Math.cos((Math.abs(vx) / 0.022) * Math.PI * 0.45);
      const minY = 1.6775 + (1 - taper) * 0.006;
      const maxY = 1.6952 - (1 - taper) * 0.005;
      return vy >= minY && vy <= maxY;
    };

    const flipY = Boolean(baseTex.flipY);
    const toPx = (u, v) => [u * w, (flipY ? 1 - v : v) * h];

    mctx.fillStyle = "#ffffff";
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i);
      const b = index.getX(i + 1);
      const c = index.getX(i + 2);
      const hits = (isLipVert(a) ? 1 : 0) + (isLipVert(b) ? 1 : 0) + (isLipVert(c) ? 1 : 0);
      if (hits < 2) continue;
      const [ax, ay] = toPx(uv.getX(a), uv.getY(a));
      const [bx, by] = toPx(uv.getX(b), uv.getY(b));
      const [cx, cy] = toPx(uv.getX(c), uv.getY(c));
      mctx.beginPath();
      mctx.moveTo(ax, ay);
      mctx.lineTo(bx, by);
      mctx.lineTo(cx, cy);
      mctx.closePath();
      mctx.fill();
    }

    const tintCanvas = document.createElement("canvas");
    tintCanvas.width = w;
    tintCanvas.height = h;
    const tctx = tintCanvas.getContext("2d");
    if (!tctx) return;
    tctx.filter = `blur(${Math.max(1.5, w * 0.0022).toFixed(1)}px)`;
    tctx.drawImage(maskCanvas, 0, 0);
    tctx.filter = "none";
    tctx.globalCompositeOperation = "source-in";
    tctx.fillStyle = "#f49aa8";
    tctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.globalCompositeOperation = "soft-light";
    ctx.drawImage(tintCanvas, 0, 0);
    ctx.globalAlpha = 0.24;
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(tintCanvas, 0, 0);
    ctx.restore();

    const tintedTex = new THREE.CanvasTexture(texCanvas);
    tintedTex.flipY = baseTex.flipY;
    tintedTex.encoding = baseTex.encoding;
    tintedTex.wrapS = baseTex.wrapS;
    tintedTex.wrapT = baseTex.wrapT;
    tintedTex.needsUpdate = true;
    mat.map = tintedTex;
    mat.needsUpdate = true;
  }

  function syncGlbMouth() {
    if (!glbMouthRig) return;
    const rawOpen = Math.max(0, Math.min(1, (lipCurrentOpen - 0.16) / 0.88));
    const openNorm = Math.min(1, Math.pow(rawOpen, 0.78) * 1.18);
    const wideNorm = Math.max(0, Math.min(1, (lipCurrentWidth - 1.08) / 0.18));
    const roundNorm = Math.max(0, Math.min(1, (1.08 - lipCurrentWidth) / 0.26));

    if (Array.isArray(glbMouthRig.nativeMorphs)) {
      for (const entry of glbMouthRig.nativeMorphs) {
        const inf = entry.mesh.morphTargetInfluences;
        inf[entry.openIdx] = openNorm * 0.85;
        if (entry.funnelIdx !== undefined) inf[entry.funnelIdx] = roundNorm * 0.65;
        if (entry.wideIdx !== undefined) inf[entry.wideIdx] = wideNorm * 0.45;
        if (entry.wideIdxR !== undefined) inf[entry.wideIdxR] = wideNorm * 0.45;
      }
      return;
    }

    if (!glbMouthRig?.bodyMesh?.morphTargetInfluences) return;
    const inf = glbMouthRig.bodyMesh.morphTargetInfluences;
    inf[0] = openNorm;
    inf[1] = wideNorm * Math.min(1, 0.4 + openNorm * 0.8);
    inf[2] = roundNorm * Math.min(1, 0.4 + openNorm * 0.8);
  }

  function renderFrame() {
    if (usingCustomGlb) {
      syncGlbRigFromParts();
    }
    renderer.render(scene, camera);
  }

  function animate(now) {
    if (mode === "off" || externalPaused || document.hidden) {
      rafId = null;
      return;
    }
    rafId = requestAnimationFrame(animate);

    const minFrameMs = 1000 / targetFps;
    if (now - lastFrameTime < minFrameMs) return;
    const dt = Math.min(0.08, (now - lastFrameTime) / 1000 || 0.033);
    lastFrameTime = now;
    animClock += dt;

    if (!parts) return;

    // Varied natural breathing (continues across IDLE, LISTENING, THINKING, SPEAKING, SPEECH_PAUSE, SITTING, EMOTIONAL_SUPPORT)
    const breathPrimary = Math.sin(animClock * 1.85);
    const breathVariation = Math.sin(animClock * 0.71) * 0.32;
    const breathWave = breathPrimary * 0.68 + breathVariation;

    // Blinking (varied interval with occasional natural double-blink)
    if (animClock >= nextBlinkAt && blinkElapsed < 0) {
      blinkElapsed = 0;
    }
    let eyeScaleY = 1;
    if (blinkElapsed >= 0) {
      blinkElapsed += dt;
      if (blinkElapsed < 0.08) {
        eyeScaleY = 0.09;
      } else if (blinkElapsed < 0.16) {
        eyeScaleY = 1;
      } else {
        blinkElapsed = -1;
        nextBlinkAt = animClock + (Math.random() < 0.18 ? 0.24 : 2.3 + Math.random() * 3.2);
      }
    }
    parts.leftEye.eyeSocket.scale.y = eyeScaleY;
    parts.rightEye.eyeSocket.scale.y = eyeScaleY;

    // Eye Intelligence: micro-saccade gaze shifts blended with attentive eye contact
    if (animClock >= nextSaccadeAt) {
      nextSaccadeAt = animClock + 2.4 + Math.random() * 3.4;
      const inFocus = speechSessionActive || chatState === "listening" || emotionalSupportActive;
      const range = inFocus ? 0.0022 : 0.0045;
      gazeSaccadeX = (Math.random() - 0.5) * 2 * range;
      gazeSaccadeY = (Math.random() - 0.5) * 1.4 * range;
    }
    const targetGazeX = Math.max(-0.008, Math.min(0.008, pointerNormX * 0.009 + gazeSaccadeX));
    const targetGazeY = Math.max(-0.006, Math.min(0.006, -pointerNormY * 0.007 + gazeSaccadeY));
    parts.leftEye.gazeGroup.position.x = lerp(parts.leftEye.gazeGroup.position.x, targetGazeX, dt * 7);
    parts.leftEye.gazeGroup.position.y = lerp(parts.leftEye.gazeGroup.position.y, targetGazeY, dt * 7);
    parts.rightEye.gazeGroup.position.x = lerp(parts.rightEye.gazeGroup.position.x, targetGazeX, dt * 7);
    parts.rightEye.gazeGroup.position.y = lerp(parts.rightEye.gazeGroup.position.y, targetGazeY, dt * 7);

    // Decay speech timers & audio-driven lip sync state
    if (speechPauseTimer > 0) {
      speechPauseTimer = Math.max(0, speechPauseTimer - dt);
    }
    if (!speechSessionActive && speechCooldownTimer > 0) {
      speechCooldownTimer = Math.max(0, speechCooldownTimer - dt);
    }
    lipWordPulse = Math.max(0, lipWordPulse - dt * 3.1);
    lipRmsLevel = Math.max(0, lipRmsLevel - dt * 4.2);

    // Activity & queued command timer
    if (activeCommand) {
      commandElapsed += dt;
      if (commandElapsed >= commandDuration) {
        if (isHero) {
          const bs = activeCommand.action === "sleep" && heroPhysics ? heroPhysics.getDynamicBedSit() : heroPos;
          heroPos.x = bs.x;
          heroPos.z = bs.z;
          root.position.set(bs.x, heroPhysics ? heroPhysics.getSeanPosition().y : 0, bs.z);
          if (heroPhysics) heroPhysics.setSeanXY(bs.x, bs.z);
        } else {
          root.position.set(0, 0, 0);
        }
        root.rotation.x = 0;
        root.rotation.z = 0;
        activeCommand = null;
        hideAllContextualProps();
        startNextQueuedCommand();
      }
    } else if (actionQueue.length > 0 && !isDragging) {
      startNextQueuedCommand();
    }

    const activeName = activeCommand ? activeCommand.action : null;
    const isSpeakingOrPaused = speechSessionActive || speechCooldownTimer > 0 || chatState === "talking";

    if (waveTimer > 0) {
      waveTimer = Math.max(0, waveTimer - dt);
    } else if (
      !activeCommand &&
      !isDragging &&
      !typingPause &&
      !hoverPause &&
      !isSpeakingOrPaused &&
      !emotionalSupportActive &&
      chatState === "idle"
    ) {
      activityTimer -= dt;
      if (activityTimer <= 0) {
        chooseNextActivity();
      }
      if (isOverlay && hurtTimer === 0 && !isFalling) {
        idleChatterTimer -= dt;
        if (idleChatterTimer <= 0) {
          idleChatterTimer = 24 + Math.random() * 14;
          const line = SPONTANEOUS_QUIPS[chatterIndex % SPONTANEOUS_QUIPS.length];
          chatterIndex += 1;
          showBubble(`S.E.A.N.: ${line}`, 5800);
          if (typeof window.seanSpeakLine === "function") {
            window.seanSpeakLine(line);
          }
        }
      }
    }

    // Resolve Central Behaviour State
    if (emotionalSupportActive && !isDragging && !activeCommand) {
      behaviourState = "EMOTIONAL_SUPPORT";
    } else if (speechSessionActive) {
      if (speechPauseTimer > 0 || (!speechAudioPlaying && lipWordPulse <= 0.02)) {
        behaviourState = "SPEECH_PAUSE";
      } else if (speechContextStyle === "technical") {
        behaviourState = "EXPLAINING";
      } else {
        behaviourState = "SPEAKING";
      }
    } else if (speechCooldownTimer > 0) {
      behaviourState = "SPEECH_PAUSE";
    } else if (chatState === "talking") {
      behaviourState = speechContextStyle === "technical" ? "EXPLAINING" : "SPEAKING";
    } else if (chatState === "listening") {
      behaviourState = "LISTENING";
    } else if (chatState === "thinking") {
      behaviourState = "THINKING";
    } else if (
      activity === "sitting_idle" ||
      activity === "working_laptop" ||
      activity === "reading_book" ||
      sitBlend > 0.55
    ) {
      behaviourState = "SITTING";
    } else if (!isHero && !pinnedCustomSpot && mode === "walk" && activity === "walking" && !typingPause && !hoverPause) {
      behaviourState = "WALKING";
    } else {
      behaviourState = "IDLE";
    }

    const forceStandForAction =
      activeName &&
      [
        "jump",
        "backflip",
        "spin",
        "dance",
        "celebrate",
        "bow",
        "stretch",
        "swim_pool",
        "teach_board",
        "science_lab",
        "rocket_launch",
        "idea_bulb",
        "music_vibe",
      ].includes(activeName);

    // Update Hero 3D Room Physics & Soft-Body Bed Deformation
    if (isHero && heroPhysics) {
      heroPhysics.updatePhysics(dt);
    }

    // Update subtle desk coffee mug steam & floating dust motes in Hero bedroom
    if (isHero && heroWorld?.bedroomGroup.visible) {
      if (heroWorld.deskMugSteam) {
        const steamCycle = (animClock * 0.25) % 1;
        heroWorld.deskMugSteam.position.y = 0.895 + steamCycle * 0.08;
        heroWorld.deskMugSteam.scale.setScalar(0.85 + steamCycle * 0.65);
        heroWorld.deskMugSteam.material.opacity = (1 - steamCycle) * 0.32;
      }
      if (heroWorld.dustMotes && Array.isArray(heroWorld.dustMoteData)) {
        const dList = heroWorld.dustMoteData;
        const dDummy = new THREE.Object3D();
        for (let m = 0; m < dList.length; m += 1) {
          const p = dList[m];
          p.x += (p.vx + Math.sin(animClock * 0.35 + p.phase) * 0.04) * dt;
          p.z += (p.vz + Math.cos(animClock * 0.29 + p.phase * 1.3) * 0.04) * dt;
          if (p.x < -2.55) {
            p.x = -2.55;
            p.vx = Math.abs(p.vx);
          } else if (p.x > 2.45) {
            p.x = 2.45;
            p.vx = -Math.abs(p.vx);
          }
          if (p.z < -1.78) {
            p.z = -1.78;
            p.vz = Math.abs(p.vz);
          } else if (p.z > 1.88) {
            p.z = 1.88;
            p.vz = -Math.abs(p.vz);
          }
          // Fall several inches (~0.18-0.28m) and gently drift back up on thermal air currents
          const dy = Math.sin(animClock * p.freqY + p.phase) * p.ampY;
          const py = Math.max(0.18, Math.min(2.45, p.baseY + dy));
          dDummy.position.set(p.x, py, p.z);
          dDummy.scale.setScalar(p.scale);
          dDummy.updateMatrix();
          heroWorld.dustMotes.setMatrixAt(m, dDummy.matrix);
        }
        heroWorld.dustMotes.instanceMatrix.needsUpdate = true;
      }
    }

    // Hero Bedroom Choreography: Walk around bed via clear waypoints -> desk -> bed corner -> sit
    let heroChoreoMoving = false;
    let heroChoreoTargetYaw = null;
    if (
      isHero &&
      !activeCommand &&
      !isDragging &&
      !(heroPhysics && heroPhysics.isSeanAirborne())
    ) {
      if (heroLaptopState === "to_desk_get" || heroLaptopState === "to_desk_put") {
        const target = heroWalkQueue[0] || HERO_DESK_PICKUP;
        const dx = target.x - heroPos.x;
        const dz = target.z - heroPos.z;
        const dist = Math.hypot(dx, dz);
        if (sitBlend < 0.18 && dist > 0.04) {
          const step = Math.min(dist, dt * 1.15);
          heroPos.x += (dx / dist) * step;
          heroPos.z += (dz / dist) * step;
          heroChoreoTargetYaw = Math.atan2(dx, dz);
          heroChoreoMoving = true;
        } else if (dist <= 0.04) {
          heroPos.x = target.x;
          heroPos.z = target.z;
          if (heroWalkQueue.length > 1) {
            heroWalkQueue.shift();
          } else {
            heroWalkQueue = [];
            heroLaptopState = heroLaptopState === "to_desk_get" ? "grabbing" : "putting";
            heroLaptopChoreoTimer = 0;
            heroChoreoTargetYaw = HERO_DESK_PICKUP.yaw;
          }
        } else {
          heroChoreoTargetYaw = Math.atan2(dx, dz);
        }
      } else if (heroLaptopState === "grabbing" || heroLaptopState === "putting") {
        heroLaptopChoreoTimer += dt;
        heroChoreoTargetYaw = HERO_DESK_PICKUP.yaw;
        if (heroLaptopChoreoTimer >= 0.45) {
          if (heroLaptopState === "grabbing") {
            heroHasLaptop = true;
            playSfx("pickup", { background: true });
            const bc = heroPhysics ? heroPhysics.getDynamicBedCorner() : HERO_BED_CORNER;
            heroWalkQueue = [
              { x: -0.34, z: -0.56 },
              { x: -0.24, z: 0.76 },
              { x: bc.x, z: bc.z },
            ];
            heroLaptopState = "to_bed_get";
          } else {
            heroHasLaptop = false;
            playSfx("click", { background: true });
            const bs = heroPhysics ? heroPhysics.getDynamicBedSit() : HERO_BED_SIT;
            heroWalkQueue = [
              { x: -0.34, z: -0.56 },
              { x: -0.24, z: 0.76 },
              { x: bs.x, z: bs.z },
            ];
            heroLaptopState = "to_bed_idle";
          }
          heroLaptopChoreoTimer = 0;
        }
      } else if (heroLaptopState === "to_bed_get" || heroLaptopState === "to_bed_idle") {
        const finalDest =
          heroLaptopState === "to_bed_get"
            ? heroPhysics
              ? heroPhysics.getDynamicBedCorner()
              : HERO_BED_CORNER
            : heroPhysics
              ? heroPhysics.getDynamicBedSit()
              : HERO_BED_SIT;
        const target = heroWalkQueue[0] || finalDest;
        const dx = target.x - heroPos.x;
        const dz = target.z - heroPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.04) {
          const step = Math.min(dist, dt * 1.15);
          heroPos.x += (dx / dist) * step;
          heroPos.z += (dz / dist) * step;
          heroChoreoTargetYaw = Math.atan2(dx, dz);
          heroChoreoMoving = true;
        } else {
          heroPos.x = target.x;
          heroPos.z = target.z;
          if (heroWalkQueue.length > 1) {
            heroWalkQueue.shift();
          } else {
            heroWalkQueue = [];
            heroLaptopState = heroLaptopState === "to_bed_get" ? "with_sean" : "on_desk";
            heroChoreoTargetYaw = finalDest.yaw;
            playSfx("sit", { background: true });
          }
        }
      }
    }

    const heroBusyChoreo =
      isHero &&
      heroLaptopState !== "on_desk" &&
      heroLaptopState !== "with_sean";

    // Preserve seated/standing posture cleanly during speaking & punctuation pauses!
    const holdCurrentPosture =
      behaviourState === "SPEAKING" ||
      behaviourState === "EXPLAINING" ||
      behaviourState === "SPEECH_PAUSE";

    const isSeatedActivity =
      !isDragging &&
      !(isHero && heroPhysics && heroPhysics.isSeanAirborne()) &&
      !forceStandForAction &&
      !heroBusyChoreo &&
      (emotionalSupportActive ||
        activeName === "sleep" ||
        activeName === "show_code" ||
        activeName === "coffee_break" ||
        (isHero &&
          !activeCommand &&
          activity !== "stretching" &&
          (!heroPhysics || heroPhysics.isSeanSupportedByBed())) ||
        (holdCurrentPosture
          ? sitBlend > 0.5
          : activity === "sitting_idle" ||
            activity === "working_laptop" ||
            activity === "reading_book"));

    // Emotional Support Outfit & Soft Cushion Smooth Transition
    supportOutfitBlend = lerp(supportOutfitBlend, emotionalSupportActive ? 1 : 0, dt * 3.8);
    applyOutfitMode(supportOutfitBlend >= 0.45);

    // In Hero bedroom S.E.A.N. sits on his 3D Bed — NEVER spawn the floating grey chair!
    const showOfficeChair = !isHero && isSeatedActivity && supportOutfitBlend < 0.35;
    const showSupportCushion = !isHero && isSeatedActivity && supportOutfitBlend >= 0.35;

    const prevChairVisible = chairVisible;
    sitBlend = lerp(sitBlend, isSeatedActivity ? 1 : 0, dt * 5.2);
    if (showOfficeChair) {
      chairVisible = true;
      chairScale = lerp(chairScale, 1, dt * 7);
      if (!prevChairVisible) playSfx("chair", { background: true });
    } else {
      chairScale = lerp(chairScale, 0, dt * 8);
      if (chairScale < 0.03) chairVisible = false;
    }
    chairGroup.visible = !isHero && chairVisible;
    if (!isHero && chairVisible) {
      const s = Math.max(0.001, chairScale);
      chairGroup.scale.set(s, s, s);
    }

    if (showSupportCushion) {
      cushionVisible = true;
      cushionScale = lerp(cushionScale, 1, dt * 6);
    } else {
      cushionScale = lerp(cushionScale, 0, dt * 7);
      if (cushionScale < 0.03) cushionVisible = false;
    }
    cushionGroup.visible = cushionVisible;
    if (cushionVisible) {
      const cs = Math.max(0.001, cushionScale);
      cushionGroup.scale.set(cs, cs, cs);
    }

    // Poll native Win32 cursor drag in overlay mode (immune to WebView2 screenX/DPI quirks)
    if (
      isOverlay &&
      isDragging &&
      useNativeDrag &&
      !overlayDragInFlight &&
      window.pywebview?.api?.step_drag
    ) {
      overlayDragInFlight = true;
      window.pywebview.api
        .step_drag()
        .then((res) => {
          overlayDragInFlight = false;
          if (!isDragging || !res) return;
          if (typeof res.x === "number" && typeof res.y === "number") {
            stageX = res.x;
            stageY = res.y;
            lastWindowX = res.x;
            lastWindowY = res.y;
          }
          if (res.moved) {
            dragMoved = true;
            if (pendingClickTimer !== null) {
              clearTimeout(pendingClickTimer);
              pendingClickTimer = null;
            }
            if (!dragPickupSfxPlayed) {
              playSfx("pickup");
              dragPickupSfxPlayed = true;
            }
          }
          if (res.active === false) {
            finishDragOrClick();
          }
        })
        .catch(() => {
          overlayDragInFlight = false;
        });
    }

    // Roam stage horizontally across the screen ONLY when genuinely walking (never during speech pauses or emotional support)
    if (
      !isHero &&
      !isDragging &&
      !typingPause &&
      !hoverPause &&
      !pinnedCustomSpot &&
      !isSpeakingOrPaused &&
      !emotionalSupportActive &&
      mode === "walk" &&
      chatState === "idle" &&
      waveTimer === 0 &&
      activity === "walking" &&
      sitBlend < 0.15
    ) {
      const pxPerSec = 82;
      stageX += walkDir * pxPerSec * dt;
      const maxX = Math.max(20, getViewportWidth() - getStageOuterWidth() - 12);
      if (stageX >= maxX) {
        stageX = maxX;
        walkDir = -1;
        activity = "working_laptop";
        activityTimer = 11;
      } else if (stageX <= 12) {
        stageX = 12;
        walkDir = 1;
        activity = "reading_book";
        activityTimer = 10;
      }
      clampStagePosition();
    }

    // Smooth Facing Direction (keep facing user during speech pauses, listening, thinking, emotional support)
    let targetYaw = isHero
      ? (heroLaptopState === "with_sean" ? HERO_BED_CORNER.yaw : HERO_BED_SIT.yaw)
      : 0.16;
    if (heroChoreoTargetYaw !== null) {
      targetYaw = heroChoreoTargetYaw;
    } else if (
      isDragging ||
      isSpeakingOrPaused ||
      emotionalSupportActive ||
      chatState === "listening" ||
      chatState === "thinking" ||
      waveTimer > 0 ||
      (isOverlay && (typingPause || hoverPause)) ||
      (activeCommand && activeName !== "walk")
    ) {
      targetYaw = isHero ? -0.10 : 0.06;
    } else if (isSeatedActivity) {
      targetYaw = isHero ? (heroHasLaptop ? HERO_BED_CORNER.yaw : HERO_BED_SIT.yaw) : 0.22;
    } else if (!isHero && activity === "walking" && mode === "walk" && !pinnedCustomSpot) {
      targetYaw = walkDir > 0 ? 1.15 : -1.15;
    }
    facingYaw = lerp(facingYaw, targetYaw, dt * 5.5);
    if (activeName !== "spin" && activeName !== "cartwheel") {
      root.rotation.y = facingYaw;
    }

    // Props visibility (Bedroom laptop/bedside vs Overlay laptop/book — scoped safely for both!)
    let showLaptop = false;
    let showBook = false;
    if (isHero) {
      const talkingOrGesturing =
        isSpeakingOrPaused || waveTimer > 0 || !bubble.classList.contains("hidden");
      const heroSync = syncHeroLaptopProps(talkingOrGesturing, activeName);
      showLaptop = heroSync.showLaptop;
      showBook = heroSync.showBook;
      parts.bookProp.visible = false;
    } else {
      showLaptop =
        !activeCommand &&
        !isSpeakingOrPaused &&
        !emotionalSupportActive &&
        sitBlend > 0.7 &&
        activity === "working_laptop" &&
        chatState === "idle" &&
        waveTimer === 0;
      showBook =
        !activeCommand &&
        !isSpeakingOrPaused &&
        !emotionalSupportActive &&
        sitBlend > 0.7 &&
        activity === "reading_book" &&
        chatState === "idle" &&
        waveTimer === 0;
      parts.laptopProp.visible = showLaptop;
      parts.bookProp.visible = showBook;
    }

    // Layer 1: Continuous Chest & Shoulder Breathing + Subtle Weight Shift
    const breathAmp = emotionalSupportActive ? 0.017 : 0.014;
    parts.torsoGroup.scale.y = 1 + breathWave * breathAmp;
    parts.torsoGroup.scale.z = 1 + breathWave * (breathAmp * 1.15);
    parts.leftArm.shoulder.position.y = 0.255 + breathWave * 0.0055;
    parts.rightArm.shoulder.position.y = 0.255 + breathWave * 0.0055;

    const isActivelyWalking =
      heroChoreoMoving ||
      (!isHero &&
        !activeCommand &&
        !isDragging &&
        !typingPause &&
        !hoverPause &&
        !pinnedCustomSpot &&
        !isSpeakingOrPaused &&
        !emotionalSupportActive &&
        mode === "walk" &&
        activity === "walking" &&
        sitBlend < 0.15 &&
        chatState === "idle" &&
        waveTimer === 0);

    const walkBob = isActivelyWalking ? Math.abs(Math.sin(animClock * 6.4)) * 0.04 : breathWave * 0.006;
    const baseSeatDrop = emotionalSupportActive
      ? usingCustomGlb
        ? -0.40
        : -0.31
      : usingCustomGlb
        ? -0.36
        : -0.27;
    const heroBedSink = isHero && heroWorldMode === "bedroom" ? -0.024 * sitBlend : 0;
    const seatedDrop = baseSeatDrop + heroBedSink;
    bodyGroup.position.y = lerp(walkBob, seatedDrop, sitBlend);
    bodyGroup.position.z = lerp(0, 0.03, sitBlend);

    // Hero Desk Grab Reach Pose while standing at the desk
    if (isHero && (heroLaptopState === "grabbing" || heroLaptopState === "putting")) {
      parts.leftArm.shoulder.rotation.x = -1.05;
      parts.rightArm.shoulder.rotation.x = -1.05;
      parts.torsoGroup.rotation.x = 0.18;
    }

    // Subtle natural standing weight shift (stops smoothly when seated/walking/activeCommand)
    if (!activeCommand && !isDragging && sitBlend < 0.1 && !isActivelyWalking) {
      parts.pelvisGroup.rotation.z = lerp(parts.pelvisGroup.rotation.z, Math.sin(animClock * 0.95) * 0.022, dt * 4);
      parts.pelvisGroup.position.x = lerp(parts.pelvisGroup.position.x, Math.sin(animClock * 0.95) * 0.012, dt * 4);
    } else if (!activeCommand) {
      parts.pelvisGroup.rotation.z = lerp(parts.pelvisGroup.rotation.z, 0, dt * 5);
      parts.pelvisGroup.position.x = lerp(parts.pelvisGroup.position.x, 0, dt * 5);
    }

    // Drop physics when released after dragging
    if (isFalling) {
      fallVelY += 1650 * dt;
      if (stageY < fallTargetY) {
        stageY = Math.min(fallTargetY, stageY + fallVelY * dt);
        clampStagePosition();
      }
      if (fallVisualY > 0) {
        fallVisualY = Math.max(0, fallVisualY - 1.8 * dt);
      }
      root.position.y = fallVisualY;
      bodyGroup.position.y = walkBob;
      parts.torsoGroup.rotation.x = -0.08;
      parts.leftArm.shoulder.rotation.z = -2.2 + Math.sin(animClock * 22) * 0.25;
      parts.rightArm.shoulder.rotation.z = 2.2 - Math.sin(animClock * 22) * 0.25;
      parts.leftLeg.hip.rotation.x = Math.sin(animClock * 20) * 0.28;
      parts.rightLeg.hip.rotation.x = -Math.sin(animClock * 20) * 0.28;
      parts.leftLeg.knee.rotation.x = 0.45;
      parts.rightLeg.knee.rotation.x = 0.45;
      parts.mouthOpen.scale.y = 0.9;

      if (stageY >= fallTargetY && fallVisualY <= 0.001) {
        isFalling = false;
        root.position.y = 0;
        pinnedCustomSpot =
          stageY < getViewportHeight() - getStageOuterHeight() - 25 || mode === "dock";
        if (pinnedCustomSpot && activity === "walking") {
          activity = "working_laptop";
          activityTimer = 12;
        }
        saveStagePosition();
        playSfx("thud");
        hurtTimer = 2.8;
        hurtBounce = 1.0;
        const yellLine = YELL_QUIPS[yellIndex % YELL_QUIPS.length];
        yellIndex += 1;
        showBubble(`S.E.A.N.: ${yellLine}`);
        if (typeof window.seanSpeakLine === "function") {
          window.seanSpeakLine(yellLine, { rate: 1.14, pitch: 1.24 });
        }
      }
      renderFrame();
      return;
    }

    // Hurt / yelling reaction right after landing from a drop
    if (hurtTimer > 0 && !isDragging && !activeCommand) {
      hurtTimer = Math.max(0, hurtTimer - dt);
      hurtBounce = Math.max(0, hurtBounce - dt * 3.4);
      const squash = Math.sin(hurtBounce * Math.PI) * 0.14;
      bodyGroup.scale.set(1 + squash * 0.4, 1 - squash, 1 + squash * 0.4);
      parts.torsoGroup.rotation.x = 0.14;
      parts.headPivot.rotation.y = Math.sin(animClock * 20) * 0.22;
      parts.headPivot.rotation.z = Math.cos(animClock * 16) * 0.1;
      parts.leftBrow.position.y = 0.312;
      parts.rightBrow.position.y = 0.312;
      parts.leftArm.shoulder.rotation.z = -0.65 - Math.abs(Math.sin(animClock * 13)) * 0.6;
      parts.rightArm.shoulder.rotation.z = 0.65 + Math.abs(Math.sin(animClock * 13)) * 0.6;
      parts.leftArm.shoulder.rotation.x = -0.45;
      parts.rightArm.shoulder.rotation.x = -0.45;
      parts.leftArm.elbow.rotation.x = -0.8;
      parts.rightArm.elbow.rotation.x = -0.8;
      parts.leftLeg.hip.rotation.x = -0.18 * Math.sin(hurtBounce * Math.PI);
      parts.rightLeg.hip.rotation.x = -0.18 * Math.sin(hurtBounce * Math.PI);
      parts.leftLeg.knee.rotation.x = 0.32 * Math.sin(hurtBounce * Math.PI);
      parts.rightLeg.knee.rotation.x = 0.32 * Math.sin(hurtBounce * Math.PI);
      parts.mouthOpen.scale.y = 0.35 + Math.abs(Math.sin(animClock * 17)) * 0.85;
      if (hurtTimer === 0) {
        bodyGroup.scale.set(1, 1, 1);
      }
      renderFrame();
      return;
    }
    bodyGroup.scale.set(1, 1, 1);

    // Special action & contextual scene choreography overrides
    if (activeCommand && !isDragging) {
      const p = Math.min(1, commandElapsed / Math.max(0.2, commandDuration));
      const baseRootX = isHero ? heroPos.x : 0;
      const baseRootZ = isHero ? heroPos.z : 0;
      root.position.x = baseRootX;
      root.position.z = baseRootZ;
      root.position.y = 0;
      root.rotation.x = 0;
      root.rotation.z = 0;
      parts.torsoGroup.rotation.x = 0;
      parts.headPivot.rotation.set(0, 0, 0);
      parts.rightArm.elbow.rotation.z = 0;
      parts.leftArm.elbow.rotation.z = 0;
      parts.laptopProp.visible = activeName === "show_code";
      parts.bookProp.visible = false;

      if (activeName === "jump") {
        const arc = Math.sin(p * Math.PI);
        root.position.y = arc * 0.58;
        parts.leftArm.shoulder.rotation.z = -0.2 - arc * 1.9;
        parts.rightArm.shoulder.rotation.z = 0.2 + arc * 1.9;
        parts.leftArm.shoulder.rotation.x = -0.2 * arc;
        parts.rightArm.shoulder.rotation.x = -0.2 * arc;
        parts.leftLeg.hip.rotation.x = -0.35 * arc;
        parts.rightLeg.hip.rotation.x = -0.35 * arc;
        parts.leftLeg.knee.rotation.x = 0.55 * arc;
        parts.rightLeg.knee.rotation.x = 0.55 * arc;
        parts.mouthOpen.scale.y = 0.6;
      } else if (activeName === "backflip") {
        const arc = Math.sin(p * Math.PI);
        root.position.y = arc * 0.72;
        root.rotation.x = -p * Math.PI * 2;
        parts.leftArm.shoulder.rotation.z = -0.5;
        parts.rightArm.shoulder.rotation.z = 0.5;
        parts.leftLeg.hip.rotation.x = -0.75 * arc;
        parts.rightLeg.hip.rotation.x = -0.75 * arc;
        parts.leftLeg.knee.rotation.x = 1.15 * arc;
        parts.rightLeg.knee.rotation.x = 1.15 * arc;
        parts.mouthOpen.scale.y = 0.7;
      } else if (activeName === "spin") {
        root.rotation.y = facingYaw + p * Math.PI * 4;
        parts.leftArm.shoulder.rotation.z = -1.25;
        parts.rightArm.shoulder.rotation.z = 1.25;
        parts.leftLeg.hip.rotation.x = 0;
        parts.rightLeg.hip.rotation.x = 0;
        parts.leftLeg.knee.rotation.x = 0;
        parts.rightLeg.knee.rotation.x = 0;
      } else if (activeName === "dance") {
        danceBeatCooldown -= dt;
        if (danceBeatCooldown <= 0) {
          playSfx("dance", { background: true });
          danceBeatCooldown = 0.42;
        }
        const beat = animClock * 10;
        root.position.y = Math.abs(Math.sin(beat)) * 0.08;
        parts.pelvisGroup.rotation.z = Math.sin(beat * 0.5) * 0.14;
        parts.leftArm.shoulder.rotation.z = -0.45 + Math.sin(beat) * 0.55;
        parts.rightArm.shoulder.rotation.z = 0.45 + Math.sin(beat) * 0.55;
        parts.leftArm.elbow.rotation.x = -0.8 + Math.cos(beat) * 0.35;
        parts.rightArm.elbow.rotation.x = -0.8 - Math.cos(beat) * 0.35;
        parts.leftLeg.hip.rotation.x = Math.sin(beat) * 0.25;
        parts.rightLeg.hip.rotation.x = -Math.sin(beat) * 0.25;
        parts.leftLeg.knee.rotation.x = Math.max(0, -Math.sin(beat) * 0.45);
        parts.rightLeg.knee.rotation.x = Math.max(0, Math.sin(beat) * 0.45);
        parts.headPivot.rotation.z = Math.sin(beat * 0.5) * 0.14;
        parts.mouthOpen.scale.y = 0.5;
      } else if (activeName === "celebrate") {
        const bounce = Math.abs(Math.sin(p * Math.PI * 3));
        root.position.y = bounce * 0.32;
        parts.leftArm.shoulder.rotation.z = -2.55;
        parts.rightArm.shoulder.rotation.z = 2.55;
        parts.leftArm.elbow.rotation.z = -0.25;
        parts.rightArm.elbow.rotation.z = 0.25;
        parts.leftLeg.hip.rotation.x = -0.2 * bounce;
        parts.rightLeg.hip.rotation.x = -0.2 * bounce;
        parts.leftLeg.knee.rotation.x = 0.35 * bounce;
        parts.rightLeg.knee.rotation.x = 0.35 * bounce;
        parts.mouthOpen.scale.y = 0.85;
      } else if (activeName === "bow") {
        const bowCurve = Math.sin(p * Math.PI);
        parts.torsoGroup.rotation.x = bowCurve * 0.65;
        parts.headPivot.rotation.x = bowCurve * 0.35;
        parts.rightArm.shoulder.rotation.x = -0.9 * bowCurve;
        parts.rightArm.shoulder.rotation.z = -0.55 * bowCurve;
        parts.rightArm.elbow.rotation.x = -1.1 * bowCurve;
        parts.leftArm.shoulder.rotation.z = -0.2;
        parts.leftLeg.hip.rotation.x = 0;
        parts.rightLeg.hip.rotation.x = 0;
        parts.leftLeg.knee.rotation.x = 0;
        parts.rightLeg.knee.rotation.x = 0;
      } else if (activeName === "stretch") {
        const st = Math.sin(p * Math.PI);
        parts.torsoGroup.rotation.x = -0.08 * st;
        parts.leftArm.shoulder.rotation.z = -0.2 - st * 2.5;
        parts.rightArm.shoulder.rotation.z = 0.2 + st * 2.5;
        parts.headPivot.rotation.x = -0.18 * st;
      } else if (activeName === "wave") {
        parts.rightArm.shoulder.rotation.z = 2.45;
        parts.rightArm.shoulder.rotation.x = -0.15;
        parts.rightArm.elbow.rotation.z = Math.sin(animClock * 14) * 0.45;
        parts.leftArm.shoulder.rotation.z = -0.15;
        parts.leftArm.shoulder.rotation.x = 0;
        parts.headPivot.rotation.z = 0.08;
        parts.mouthOpen.scale.y =
          chatState === "talking" ? 0.25 + Math.abs(Math.sin(animClock * 15)) * 0.95 : 0.48;
      } else if (activeName === "sleep") {
        bzzzCooldown -= dt;
        if (bzzzCooldown <= 0) {
          playSfx("bzzz", { background: true });
          bzzzCooldown = 1.7;
        }
        parts.leftEye.eyeSocket.scale.y = 0.08;
        parts.rightEye.eyeSocket.scale.y = 0.08;
        if (isHero && heroPhysics) {
          const sleepSpot = heroPhysics.getDynamicBedSleep();
          if (p < 0.30) {
            const walkT = p / 0.30;
            root.position.set(
              lerp(heroPos.x, sleepSpot.x, walkT),
              lerp(heroPhysics.getSeanPosition().y, sleepSpot.y * 0.55, walkT),
              lerp(heroPos.z, sleepSpot.z + 0.45, walkT)
            );
            root.rotation.y = Math.atan2(sleepSpot.x - heroPos.x, sleepSpot.z - heroPos.z);
            root.rotation.x = 0;
            const stepSwing = Math.sin(animClock * 7) * 0.45;
            parts.leftLeg.hip.rotation.x = stepSwing;
            parts.rightLeg.hip.rotation.x = -stepSwing;
          } else {
            const settleT = Math.min(1, (p - 0.30) / 0.18);
            const curX = sleepSpot.x;
            const curZ = sleepSpot.z;
            heroPos.x = curX;
            heroPos.z = curZ;
            heroPhysics.setSeanXY(curX, curZ);
            root.position.set(curX, sleepSpot.y + 0.06, curZ + 0.25);
            root.rotation.y = 0;
            root.rotation.x = lerp(0, -1.42, settleT);
            parts.torsoGroup.rotation.x = 0.06;
            parts.headPivot.rotation.z = 0.14;
            parts.leftArm.shoulder.rotation.x = -0.35;
            parts.rightArm.shoulder.rotation.x = -0.35;
            parts.leftLeg.hip.rotation.x = 0.05;
            parts.rightLeg.hip.rotation.x = 0.05;
            parts.leftLeg.knee.rotation.x = 0.08;
            parts.rightLeg.knee.rotation.x = 0.08;
            if (Math.random() < 0.08) heroPhysics.spawnBedRipple(curX, curZ, 0.008);
          }
        } else {
          parts.torsoGroup.rotation.x = -0.12;
          parts.headPivot.rotation.x = 0.26 + Math.sin(animClock * 1.4) * 0.05;
          parts.headPivot.rotation.z = 0.14;
          parts.leftArm.shoulder.rotation.x = -0.45;
          parts.rightArm.shoulder.rotation.x = -0.45;
          parts.leftArm.elbow.rotation.x = -0.6;
          parts.rightArm.elbow.rotation.x = -0.6;
          parts.leftLeg.hip.rotation.x = lerp(0, -1.48, sitBlend);
          parts.rightLeg.hip.rotation.x = lerp(0, -1.48, sitBlend);
          parts.leftLeg.knee.rotation.x = lerp(0, 1.48, sitBlend);
          parts.rightLeg.knee.rotation.x = lerp(0, 1.48, sitBlend);
        }
      } else if (activeName === "swim_pool") {
        if (isHero && heroWorld) {
          setHeroWorldMode("pool");
          heroWorld.outdoorPoolWater.position.y = 0.28 + Math.sin(animClock * 6.5) * 0.018;
          heroWorld.floatRing.position.y = 0.29 + Math.sin(animClock * 4.2) * 0.025;
          heroWorld.floatRing.rotation.z = Math.sin(animClock * 1.8) * 0.08;

          if (p < 0.16) {
            // Standing on poolside stone deck before diving in
            root.position.set(-1.05, 0.36, 0.35);
            root.rotation.y = 1.15;
            parts.leftLeg.knee.rotation.x = 0.42;
            parts.rightLeg.knee.rotation.x = 0.42;
            parts.leftArm.shoulder.rotation.z = -0.3;
            parts.rightArm.shoulder.rotation.z = 0.3;
          } else if (p < 0.36) {
            // Dive arc over pool coping into deep water
            const diveP = (p - 0.16) / 0.20;
            root.position.set(
              lerp(-1.05, 0.35, diveP),
              0.36 + Math.sin(diveP * Math.PI) * 0.78 - diveP * 0.44,
              lerp(0.35, 0.45, diveP)
            );
            root.rotation.y = 1.15;
            root.rotation.x = diveP * 0.55;
            parts.leftArm.shoulder.rotation.z = -2.4;
            parts.rightArm.shoulder.rotation.z = 2.4;
            parts.leftLeg.hip.rotation.x = -0.45;
            parts.rightLeg.hip.rotation.x = -0.45;
          } else {
            if (!splashTriggered) {
              splashTriggered = true;
              playSfx("splash", { background: true });
              heroWorld.outdoorSplashDrops.forEach((d) => {
                d.age = 0;
                d.mesh.position.set(0.35, 0.36, 0.45);
                d.mesh.visible = true;
              });
            }
            heroWorld.outdoorSplashDrops.forEach((d) => {
              d.age += dt;
              if (d.age < 0.9) {
                d.mesh.position.x = 0.35 + d.vx * d.age;
                d.mesh.position.z = 0.45 + d.vz * d.age;
                d.mesh.position.y = Math.max(0.28, 0.36 + d.vy * d.age - 2.4 * d.age * d.age);
                d.mesh.visible = true;
              } else {
                d.mesh.visible = false;
              }
            });
            const swimP = (p - 0.36) / 0.64;
            root.position.set(0.35 + Math.sin(swimP * Math.PI) * 0.55, -0.32 + Math.sin(animClock * 4.2) * 0.03, 0.45);
            root.rotation.y = 0.45;
            parts.torsoGroup.rotation.x = 0.25;
            const stroke = animClock * 5.8;
            parts.leftArm.shoulder.rotation.x = -1.25 + Math.sin(stroke) * 0.85;
            parts.rightArm.shoulder.rotation.x = -1.25 - Math.sin(stroke) * 0.85;
            parts.leftArm.shoulder.rotation.z = -0.45;
            parts.rightArm.shoulder.rotation.z = 0.45;
            parts.leftLeg.hip.rotation.x = -0.75 + Math.sin(stroke * 1.5) * 0.25;
            parts.rightLeg.hip.rotation.x = -0.75 - Math.sin(stroke * 1.5) * 0.25;
            parts.mouthOpen.scale.y = 0.55;
          }
          renderFrame();
          return;
        }
        ctxProps.poolGroup.visible = true;
        const popScale =
          p < 0.14
            ? Math.sin((p / 0.14) * (Math.PI * 0.65)) * 1.06
            : p > 0.90
              ? Math.max(0.01, (1 - p) / 0.10)
              : 1.0;
        ctxProps.poolGroup.scale.setScalar(Math.max(0.01, popScale));
        ctxProps.poolWater.position.y = 0.28 + Math.sin(animClock * 7) * 0.015;

        if (p < 0.16) {
          // Anticipation before cannonball jump
          root.position.y = 0;
          parts.leftLeg.knee.rotation.x = 0.35;
          parts.rightLeg.knee.rotation.x = 0.35;
          parts.leftArm.shoulder.rotation.z = -0.3;
          parts.rightArm.shoulder.rotation.z = 0.3;
        } else if (p < 0.36) {
          // Dive arc into pool!
          const diveP = (p - 0.16) / 0.20;
          root.position.y = Math.sin(diveP * Math.PI) * 0.72 + (1 - diveP) * 0.08;
          root.rotation.x = diveP * 0.35;
          parts.leftArm.shoulder.rotation.z = -2.4;
          parts.rightArm.shoulder.rotation.z = 2.4;
          parts.leftLeg.hip.rotation.x = -0.45;
          parts.rightLeg.hip.rotation.x = -0.45;
        } else {
          // Splash + swimming strokes inside pool
          if (!splashTriggered) {
            splashTriggered = true;
            playSfx("splash", { background: true });
            ctxProps.splashDrops.forEach((d) => {
              d.age = 0;
              d.mesh.position.set(0, 0.34, 0);
              d.mesh.visible = true;
            });
          }
          ctxProps.splashDrops.forEach((d) => {
            d.age += dt;
            if (d.age < 0.85) {
              d.mesh.position.x = d.vx * d.age;
              d.mesh.position.z = d.vz * d.age;
              d.mesh.position.y = Math.max(0.28, 0.34 + d.vy * d.age - 2.4 * d.age * d.age);
              d.mesh.visible = true;
            } else {
              d.mesh.visible = false;
            }
          });
          swimSplashCooldown -= dt;
          if (swimSplashCooldown <= 0 && p < 0.86) {
            swimSplashCooldown = 1.6;
          }
          bodyGroup.position.y = -0.34 + Math.sin(animClock * 4.5) * 0.03;
          parts.torsoGroup.rotation.x = 0.22;
          const stroke = animClock * 5.8;
          parts.leftArm.shoulder.rotation.x = -1.25 + Math.sin(stroke) * 0.85;
          parts.rightArm.shoulder.rotation.x = -1.25 - Math.sin(stroke) * 0.85;
          parts.leftArm.shoulder.rotation.z = -0.45;
          parts.rightArm.shoulder.rotation.z = 0.45;
          parts.leftArm.elbow.rotation.x = -0.5;
          parts.rightArm.elbow.rotation.x = -0.5;
          parts.leftLeg.hip.rotation.x = -0.8 + Math.sin(stroke * 1.5) * 0.25;
          parts.rightLeg.hip.rotation.x = -0.8 - Math.sin(stroke * 1.5) * 0.25;
          parts.mouthOpen.scale.y = 0.55;
        }
      } else if (activeName === "teach_board") {
        ensureTeacherAccessories();
        ctxProps.boardGroup.visible = true;
        if (teacherGlasses) teacherGlasses.visible = true;
        if (pointerStick) pointerStick.visible = true;

        // Roll whiteboard cleanly in from left (-1.7 -> -0.36) and exit at end
        let boardX = -0.36;
        if (p < 0.20) {
          const easeIn = 1 - Math.pow(1 - p / 0.20, 3);
          boardX = lerp(-1.7, -0.36, easeIn);
        } else if (p > 0.88) {
          const easeOut = (p - 0.88) / 0.12;
          boardX = lerp(-0.36, -1.7, easeOut * easeOut);
        }
        ctxProps.boardGroup.position.set(boardX, 0, -0.05);
        ctxProps.boardWheels.forEach((w) => {
          w.rotation.y = boardX * 8;
        });

        root.position.x = lerp(0, 0.34, Math.min(1, p / 0.18)) * (p > 0.88 ? (1 - p) / 0.12 : 1);
        root.rotation.y = lerp(facingYaw, -0.22, 0.65);
        // Teacher pointing gesture toward the whiteboard
        parts.rightArm.shoulder.rotation.z = 0.55 + Math.sin(animClock * 3.8) * 0.12;
        parts.rightArm.shoulder.rotation.x = -0.95 + Math.cos(animClock * 3.2) * 0.16;
        parts.rightArm.elbow.rotation.x = -0.35;
        parts.leftArm.shoulder.rotation.z = -0.18;
        parts.leftArm.shoulder.rotation.x = -0.22;
        parts.headPivot.rotation.y = Math.sin(animClock * 2.1) * 0.24;
        parts.headPivot.rotation.z = Math.sin(animClock * 1.5) * 0.05;
        parts.mouthOpen.scale.y = 0.25 + Math.abs(Math.sin(animClock * 13)) * 0.85;
      } else if (activeName === "show_code") {
        if (isHero) {
          // Smooth transition moving S.E.A.N. to the right + pop up rounded HTML code card on the left!
          if (!heroCodeOverlayActive) {
            heroCodeOverlayActive = true;
            sceneOverlayCallback?.("show_code", activeCommand.payload || {});
          }
          if (heroWorld) {
            heroWorld.deskLaptopGroup.visible = false;
            heroWorld.bedsideLaptopGroup.visible = false;
          }
          const easeSlide =
            p < 0.18
              ? 1 - Math.pow(1 - p / 0.18, 3)
              : p > 0.88
                ? Math.max(0, (1 - p) / 0.12)
                : 1.0;
          root.position.x = lerp(baseRootX, HERO_CODE_RIGHT.x, easeSlide);
          root.position.z = lerp(baseRootZ, HERO_CODE_RIGHT.z, easeSlide);
          root.rotation.y = lerp(facingYaw, HERO_CODE_RIGHT.yaw, easeSlide);
          parts.torsoGroup.rotation.x = 0.12;
          parts.leftArm.shoulder.rotation.x = -0.78;
          parts.rightArm.shoulder.rotation.x = -0.78;
          parts.leftArm.elbow.rotation.x = -0.72 + Math.sin(animClock * 16) * 0.09;
          parts.rightArm.elbow.rotation.x = -0.72 + Math.cos(animClock * 17) * 0.09;
          parts.headPivot.rotation.y = lerp(-0.34, 0.04, (Math.sin(animClock * 1.6) + 1) * 0.5);
          parts.headPivot.rotation.x = 0.10;
          parts.leftLeg.hip.rotation.x = lerp(0, -1.48, sitBlend);
          parts.rightLeg.hip.rotation.x = lerp(0, -1.48, sitBlend);
          parts.leftLeg.knee.rotation.x = lerp(0, 1.48, sitBlend);
          parts.rightLeg.knee.rotation.x = lerp(0, 1.48, sitBlend);
          typingCooldown -= dt;
          if (typingCooldown <= 0) {
            playSfx("typing", { background: true });
            typingCooldown = 0.18;
          }
        } else {
          ctxProps.codeGroup.visible = true;
          const holoPop =
            p < 0.15
              ? Math.max(0.01, p / 0.15)
              : p > 0.90
                ? Math.max(0.01, (1 - p) / 0.10)
                : 1.0;
          ctxProps.codeGroup.scale.setScalar(holoPop);
          ctxProps.codeGroup.position.set(-0.35, Math.sin(animClock * 2.5) * 0.02, 0.02);

          root.position.x = lerp(0, 0.33, Math.min(1, p / 0.15)) * (p > 0.90 ? (1 - p) / 0.10 : 1);
          parts.torsoGroup.rotation.x = 0.12;
          parts.leftArm.shoulder.rotation.x = -0.78;
          parts.rightArm.shoulder.rotation.x = -0.78;
          parts.leftArm.elbow.rotation.x = -0.72 + Math.sin(animClock * 16) * 0.09;
          parts.rightArm.elbow.rotation.x = -0.72 + Math.cos(animClock * 17) * 0.09;
          parts.headPivot.rotation.y = lerp(-0.28, 0.05, (Math.sin(animClock * 1.6) + 1) * 0.5);
          parts.headPivot.rotation.x = 0.12;
          parts.leftLeg.hip.rotation.x = lerp(0, -1.48, sitBlend);
          parts.rightLeg.hip.rotation.x = lerp(0, -1.48, sitBlend);
          parts.leftLeg.knee.rotation.x = lerp(0, 1.48, sitBlend);
          parts.rightLeg.knee.rotation.x = lerp(0, 1.48, sitBlend);
          typingCooldown -= dt;
          if (typingCooldown <= 0) {
            playSfx("typing", { background: true });
            typingCooldown = 0.18;
          }
        }
      } else if (activeName === "science_lab") {
        ctxProps.scienceGroup.visible = true;
        const sc = p < 0.14 ? Math.max(0.01, p / 0.14) : p > 0.90 ? Math.max(0.01, (1 - p) / 0.10) : 1;
        ctxProps.scienceGroup.scale.setScalar(sc);
        ctxProps.scienceGroup.position.set(-0.36, Math.sin(animClock * 2.4) * 0.03, 0.05);
        ctxProps.atomRings.forEach((ring, idx) => {
          ring.rotation.y += dt * (2.2 + idx * 0.8);
          ring.rotation.x += dt * (1.1 - idx * 0.3);
        });
        root.position.x = 0.30;
        parts.leftArm.shoulder.rotation.x = -0.45 + Math.sin(animClock * 4.5) * 0.18;
        parts.rightArm.shoulder.rotation.x = -0.55 + Math.cos(animClock * 4.2) * 0.18;
        parts.rightArm.shoulder.rotation.z = 0.35;
        parts.headPivot.rotation.y = -0.22;
        parts.mouthOpen.scale.y = 0.25 + Math.abs(Math.sin(animClock * 12)) * 0.7;
      } else if (activeName === "rocket_launch") {
        ctxProps.rocketGroup.visible = true;
        ctxProps.rocketGroup.position.set(-0.38, 0, 0.04);
        let rocketY = 0.26;
        let flameScale = 0.2;
        if (p < 0.30) {
          // Pre-launch rumble
          rocketY = 0.26 + Math.sin(animClock * 45) * 0.01;
          flameScale = 0.4 + Math.random() * 0.5;
        } else {
          const flyP = (p - 0.30) / 0.70;
          rocketY = 0.26 + flyP * flyP * 2.4;
          flameScale = 1.0 + Math.sin(animClock * 38) * 0.35;
        }
        ctxProps.rocketShip.position.y = rocketY;
        ctxProps.rFlame.scale.set(1, flameScale, 1);
        root.position.x = 0.28;
        parts.headPivot.rotation.x = -Math.min(0.45, p * 0.65);
        parts.headPivot.rotation.y = -0.25;
        parts.rightArm.shoulder.rotation.z = 2.15;
        parts.leftArm.shoulder.rotation.z = -0.35;
        parts.mouthOpen.scale.y = 0.75;
      } else if (activeName === "idea_bulb") {
        ctxProps.ideaGroup.visible = true;
        const pop = p < 0.18 ? Math.sin((p / 0.18) * (Math.PI * 0.65)) * 1.1 : p > 0.88 ? Math.max(0.01, (1 - p) / 0.12) : 1;
        ctxProps.ideaGroup.scale.setScalar(Math.max(0.01, pop));
        ctxProps.ideaGroup.position.set(0, 1.88 + Math.sin(animClock * 4) * 0.04, 0.04);
        ctxProps.bulbHalo.rotation.y += dt * 3.5;
        ctxProps.bulbHalo.rotation.x += dt * 2.0;
        parts.rightArm.shoulder.rotation.z = 1.85;
        parts.rightArm.elbow.rotation.x = -0.35;
        parts.headPivot.rotation.x = -0.14;
        parts.mouthOpen.scale.y = 0.55;
      } else if (activeName === "music_vibe") {
        ctxProps.musicGroup.visible = true;
        ctxProps.notes.forEach((n, idx) => {
          n.position.y = 0.95 + ((animClock * 0.55 + idx * 0.32) % 0.85);
          n.rotation.y = animClock * 2.4 + idx;
        });
        const beat = animClock * 10;
        root.position.y = Math.abs(Math.sin(beat)) * 0.08;
        parts.pelvisGroup.rotation.z = Math.sin(beat * 0.5) * 0.14;
        parts.leftArm.shoulder.rotation.z = -0.45 + Math.sin(beat) * 0.55;
        parts.rightArm.shoulder.rotation.z = 0.45 + Math.sin(beat) * 0.55;
        parts.leftArm.elbow.rotation.x = -0.8 + Math.cos(beat) * 0.35;
        parts.rightArm.elbow.rotation.x = -0.8 - Math.cos(beat) * 0.35;
        parts.headPivot.rotation.z = Math.sin(beat * 0.5) * 0.14;
        parts.mouthOpen.scale.y = 0.5;
      } else if (activeName === "coffee_break") {
        ctxProps.coffeeGroup.visible = true;
        ctxProps.coffeeGroup.position.set(0.18, 0.72 + Math.sin(animClock * 2) * 0.015, 0.25);
        ctxProps.steam.position.y = 0.11 + ((animClock * 0.18) % 0.12);
        ctxProps.steam.scale.setScalar(1.0 + Math.sin(animClock * 3) * 0.2);
        parts.torsoGroup.rotation.x = -0.04;
        parts.rightArm.shoulder.rotation.x = -0.78;
        parts.rightArm.elbow.rotation.x = -0.85;
        parts.leftArm.shoulder.rotation.x = -0.35;
        parts.leftLeg.hip.rotation.x = lerp(0, -1.48, sitBlend);
        parts.rightLeg.hip.rotation.x = lerp(0, -1.48, sitBlend);
        parts.leftLeg.knee.rotation.x = lerp(0, 1.48, sitBlend);
        parts.rightLeg.knee.rotation.x = lerp(0, 1.48, sitBlend);
      } else if (activeName === "roll") {
        // Drop smoothly onto the floor rug and barrel-roll laterally!
        const floorTargetX = isHero ? -0.35 : 0;
        const dropT = Math.min(1, p / 0.18);
        const standT = p > 0.85 ? Math.max(0, (1 - p) / 0.15) : 1;
        const lieFactor = Math.min(dropT, standT);
        const rollPhase = Math.max(0, Math.min(1, (p - 0.15) / 0.70));
        root.position.x = floorTargetX + Math.sin(rollPhase * Math.PI * 2) * 0.45 * lieFactor;
        root.position.z = isHero ? 0.52 : 0;
        root.position.y = lerp(0, 0.18, lieFactor);
        bodyGroup.position.y = 0;
        root.rotation.x = lerp(0, Math.PI / 2, lieFactor);
        root.rotation.z = rollPhase * Math.PI * 4 * lieFactor;
        parts.leftArm.shoulder.rotation.z = -0.35 * lieFactor;
        parts.rightArm.shoulder.rotation.z = 0.35 * lieFactor;
        parts.leftArm.elbow.rotation.x = -1.2 * lieFactor;
        parts.rightArm.elbow.rotation.x = -1.2 * lieFactor;
        parts.leftLeg.hip.rotation.x = -0.3 * lieFactor;
        parts.rightLeg.hip.rotation.x = -0.3 * lieFactor;
        parts.leftLeg.knee.rotation.x = 0.55 * lieFactor;
        parts.rightLeg.knee.rotation.x = 0.55 * lieFactor;
      } else if (activeName === "pushup") {
        const pushPhase = (Math.sin(p * Math.PI * 6) + 1) * 0.5;
        root.position.set(isHero ? -0.3 : 0, 0.24, isHero ? 0.52 : 0);
        bodyGroup.position.y = 0;
        root.rotation.x = 1.48 - pushPhase * 0.18;
        parts.leftArm.shoulder.rotation.x = -1.35;
        parts.rightArm.shoulder.rotation.x = -1.35;
        parts.leftArm.elbow.rotation.x = -0.15 - pushPhase * 1.15;
        parts.rightArm.elbow.rotation.x = -0.15 - pushPhase * 1.15;
        parts.leftLeg.hip.rotation.x = 0;
        parts.rightLeg.hip.rotation.x = 0;
      } else if (activeName === "cartwheel") {
        const arc = Math.sin(p * Math.PI);
        root.position.x = (isHero ? -0.25 : 0) + (p - 0.5) * 1.1;
        root.position.y = arc * 0.55;
        root.rotation.z = -p * Math.PI * 2;
        parts.leftArm.shoulder.rotation.z = -2.4;
        parts.rightArm.shoulder.rotation.z = 2.4;
        parts.leftLeg.hip.rotation.z = -0.38;
        parts.rightLeg.hip.rotation.z = 0.38;
      } else if (activeName === "moonwalk") {
        const step = animClock * 8.5;
        root.position.x = (isHero ? -0.25 : 0) - Math.sin(p * Math.PI) * 0.55;
        root.rotation.y = 1.15;
        parts.torsoGroup.rotation.x = -0.08;
        parts.leftLeg.hip.rotation.x = Math.sin(step) * 0.38;
        parts.rightLeg.hip.rotation.x = -Math.sin(step) * 0.38;
        parts.leftLeg.knee.rotation.x = Math.max(0, Math.cos(step) * 0.52);
        parts.rightLeg.knee.rotation.x = Math.max(0, -Math.cos(step) * 0.52);
        parts.rightArm.shoulder.rotation.z = 1.45;
        parts.rightArm.elbow.rotation.x = -0.9;
      } else if (activeName === "kick") {
        const k = Math.sin(p * Math.PI);
        root.position.set(isHero ? -0.2 : 0, 0.08 * k, isHero ? 0.5 : 0);
        parts.torsoGroup.rotation.x = -0.22 * k;
        parts.rightLeg.hip.rotation.x = -1.65 * k;
        parts.rightLeg.knee.rotation.x = 0.12 * k;
        parts.leftArm.shoulder.rotation.z = -0.9 * k;
        parts.rightArm.shoulder.rotation.z = 1.1 * k;
      } else if (activeName === "clap") {
        const cl = Math.abs(Math.sin(animClock * 14));
        parts.leftArm.shoulder.rotation.x = -0.85;
        parts.rightArm.shoulder.rotation.x = -0.85;
        parts.leftArm.shoulder.rotation.z = 0.35 - cl * 0.42;
        parts.rightArm.shoulder.rotation.z = -0.35 + cl * 0.42;
        parts.leftArm.elbow.rotation.x = -0.7;
        parts.rightArm.elbow.rotation.x = -0.7;
      } else if (activeName === "salute") {
        const s = Math.sin(p * Math.PI * 0.5);
        parts.rightArm.shoulder.rotation.z = 1.45 * s;
        parts.rightArm.shoulder.rotation.x = -0.85 * s;
        parts.rightArm.elbow.rotation.x = -1.35 * s;
        parts.leftArm.shoulder.rotation.z = -0.1;
      } else if (activeName === "kneel") {
        const kn = Math.min(1, Math.sin(p * Math.PI) * 1.4);
        bodyGroup.position.y = lerp(0, -0.34, kn);
        parts.leftLeg.hip.rotation.x = -1.35 * kn;
        parts.leftLeg.knee.rotation.x = 1.45 * kn;
        parts.rightLeg.hip.rotation.x = 0.25 * kn;
        parts.rightLeg.knee.rotation.x = 1.35 * kn;
      } else if (activeName === "dab") {
        const db = Math.min(1, Math.sin(p * Math.PI) * 1.5);
        parts.rightArm.shoulder.rotation.z = 2.1 * db;
        parts.rightArm.shoulder.rotation.x = -0.25 * db;
        parts.leftArm.shoulder.rotation.z = -0.65 * db;
        parts.leftArm.shoulder.rotation.x = -1.1 * db;
        parts.leftArm.elbow.rotation.x = -1.25 * db;
        parts.headPivot.rotation.x = 0.45 * db;
        parts.headPivot.rotation.z = -0.35 * db;
      } else if (activeName === "lie_down") {
        const lieT = Math.min(1, Math.sin(p * Math.PI) * 1.6);
        root.position.set(isHero ? -0.28 : 0, lerp(0, 0.17, lieT), isHero ? 0.52 : 0);
        bodyGroup.position.y = 0;
        root.rotation.x = lerp(0, -Math.PI / 2, lieT);
        parts.leftArm.shoulder.rotation.z = -0.45 * lieT;
        parts.rightArm.shoulder.rotation.z = 0.45 * lieT;
        parts.leftEye.eyeSocket.scale.y = 0.18;
        parts.rightEye.eyeSocket.scale.y = 0.18;
      } else if (activeName === "crouch") {
        const cr = Math.min(1, Math.sin(p * Math.PI) * 1.6);
        bodyGroup.position.y = lerp(0, -0.32, cr);
        parts.torsoGroup.rotation.x = 0.35 * cr;
        parts.leftLeg.hip.rotation.x = -1.15 * cr;
        parts.rightLeg.hip.rotation.x = -1.15 * cr;
        parts.leftLeg.knee.rotation.x = 1.65 * cr;
        parts.rightLeg.knee.rotation.x = 1.65 * cr;
      } else if (activeName === "guitar_play" || activeName === "piano_play") {
        const groove = animClock * 8;
        root.position.y = Math.abs(Math.sin(groove * 0.5)) * 0.04;
        parts.headPivot.rotation.z = Math.sin(groove * 0.5) * 0.1;
        if (activeName === "guitar_play") {
          parts.leftArm.shoulder.rotation.x = -0.9;
          parts.leftArm.shoulder.rotation.z = -0.55;
          parts.rightArm.shoulder.rotation.x = -0.75;
          parts.rightArm.elbow.rotation.x = -0.55 + Math.sin(groove * 1.6) * 0.45;
        } else {
          parts.leftArm.shoulder.rotation.x = -0.82;
          parts.rightArm.shoulder.rotation.x = -0.82;
          parts.leftArm.elbow.rotation.x = -0.75 + Math.sin(groove * 1.8) * 0.22;
          parts.rightArm.elbow.rotation.x = -0.75 - Math.sin(groove * 1.8) * 0.22;
        }
      } else if (activeName === "custom") {
        // Open-ended Procedural Motion Executor for any user-requested physical action
        const m = activeCommand.payload?.motion || {};
        const bobAmp = Number(m.bob_amp) || 0.12;
        const bobFreq = Number(m.bob_freq) || 6.0;
        const wave = Math.sin(animClock * bobFreq);
        const travel = Number(m.travel_x) || 0;
        const posture = String(m.posture || "standing");
        const floorX = isHero ? -0.25 : 0;

        root.position.x = floorX + Math.sin(p * Math.PI * 2) * travel;
        root.position.z = isHero ? 0.5 : 0;
        bodyGroup.position.y = 0;

        if (posture === "lying") {
          const lieF = Math.min(1, Math.sin(p * Math.PI) * 1.6);
          root.position.y = lerp(0, 0.18 + Math.abs(wave) * bobAmp, lieF);
          root.rotation.x = lerp(0, Math.PI / 2, lieF);
        } else if (posture === "upside_down") {
          const upF = Math.min(1, Math.sin(p * Math.PI) * 1.6);
          root.position.y = lerp(0, 1.55, upF);
          root.rotation.z = lerp(0, Math.PI, upF);
        } else if (posture === "flying") {
          const flF = Math.min(1, Math.sin(p * Math.PI) * 1.6);
          root.position.y = lerp(0, 0.45 + wave * bobAmp, flF);
          root.rotation.x = lerp(0, 0.95, flF);
        } else if (posture === "crouch") {
          bodyGroup.position.y = -0.24 + Math.abs(wave) * bobAmp;
          parts.leftLeg.hip.rotation.x = -0.95;
          parts.rightLeg.hip.rotation.x = -0.95;
          parts.leftLeg.knee.rotation.x = 1.35;
          parts.rightLeg.knee.rotation.x = 1.35;
        } else if (posture === "lean_back") {
          parts.torsoGroup.rotation.x = -0.38;
          root.position.y = Math.abs(wave) * bobAmp;
        } else {
          root.position.y = Math.abs(wave) * bobAmp;
        }

        const spinAxis = String(m.spin_axis || "none");
        const spinTurns = Number(m.spin_turns) || 2;
        if (spinAxis === "z") root.rotation.z = p * Math.PI * 2 * spinTurns;
        else if (spinAxis === "x") root.rotation.x = p * Math.PI * 2 * spinTurns;
        else if (spinAxis === "y") root.rotation.y = facingYaw + p * Math.PI * 2 * spinTurns;

        const armMode = String(m.arm_mode || "wave_both");
        if (armMode === "tucked") {
          parts.leftArm.elbow.rotation.x = -1.2;
          parts.rightArm.elbow.rotation.x = -1.2;
        } else if (armMode === "flap_wings") {
          parts.leftArm.shoulder.rotation.z = -1.3 + wave * 0.95;
          parts.rightArm.shoulder.rotation.z = 1.3 - wave * 0.95;
        } else if (armMode === "cheer_pump" || armMode === "flex") {
          parts.leftArm.shoulder.rotation.z = -1.9 + wave * 0.35;
          parts.rightArm.shoulder.rotation.z = 1.9 - wave * 0.35;
          parts.leftArm.elbow.rotation.x = -1.2;
          parts.rightArm.elbow.rotation.x = -1.2;
        } else if (armMode === "reach_forward" || armMode === "pushup") {
          parts.leftArm.shoulder.rotation.x = -1.45;
          parts.rightArm.shoulder.rotation.x = -1.45;
          parts.leftArm.elbow.rotation.x = wave * 0.5;
          parts.rightArm.elbow.rotation.x = wave * 0.5;
        } else if (armMode === "hug_self" || armMode === "cover_face") {
          parts.leftArm.shoulder.rotation.x = -0.95;
          parts.rightArm.shoulder.rotation.x = -0.95;
          parts.leftArm.shoulder.rotation.z = 0.4;
          parts.rightArm.shoulder.rotation.z = -0.4;
        } else {
          parts.leftArm.shoulder.rotation.z = -0.5 + wave * 0.85;
          parts.rightArm.shoulder.rotation.z = 0.5 + wave * 0.85;
        }

        const legMode = String(m.leg_mode || "march");
        if (legMode === "tucked" || legMode === "squat") {
          parts.leftLeg.hip.rotation.x = -0.65;
          parts.rightLeg.hip.rotation.x = -0.65;
          parts.leftLeg.knee.rotation.x = 1.05;
          parts.rightLeg.knee.rotation.x = 1.05;
        } else if (legMode === "split" || legMode === "wide") {
          parts.leftLeg.hip.rotation.z = -0.35;
          parts.rightLeg.hip.rotation.z = 0.35;
        } else if (legMode === "march" || legMode === "stomp") {
          parts.leftLeg.hip.rotation.x = wave * 0.45;
          parts.rightLeg.hip.rotation.x = -wave * 0.45;
          parts.leftLeg.knee.rotation.x = Math.max(0, -wave * 0.6);
          parts.rightLeg.knee.rotation.x = Math.max(0, wave * 0.6);
        }
      }

      renderFrame();
      return;
    }

    hideAllContextualProps();
    const heroSeanAirborne = isHero && heroPhysics && heroPhysics.isSeanAirborne();
    if (isHero && heroPhysics && heroSeanAirborne) {
      const sp = heroPhysics.getSeanPosition();
      root.position.copy(sp);
    } else {
      root.position.x = lerp(root.position.x, isHero ? heroPos.x : 0, dt * 8);
      root.position.z = lerp(root.position.z, isHero ? heroPos.z : 0, dt * 8);
      const targetRestY = isHero && heroPhysics ? heroPhysics.getSeanPosition().y : 0;
      root.position.y = lerp(root.position.y, targetRestY, dt * 10);
      if (isHero && heroPhysics) {
        heroPhysics.setSeanXY(root.position.x, root.position.z);
      }
    }
    root.rotation.x = 0;
    root.rotation.z = 0;

    // Legs animation
    if (isDragging || heroSeanAirborne) {
      // Legs dangle gently while being carried
      const dangle = Math.sin(animClock * 7) * 0.18;
      parts.leftLeg.hip.rotation.x = -0.15 + dangle;
      parts.rightLeg.hip.rotation.x = -0.15 - dangle;
      parts.leftLeg.knee.rotation.x = 0.35;
      parts.rightLeg.knee.rotation.x = 0.35;
    } else if (sitBlend > 0.05) {
      const hipAngle = lerp(0, -1.48, sitBlend);
      const kneeAngle = lerp(0, 1.48, sitBlend);
      const footTap = activity === "sitting_idle" ? Math.sin(animClock * 4.2) * 0.035 : 0;
      parts.leftLeg.hip.rotation.x = hipAngle;
      parts.rightLeg.hip.rotation.x = hipAngle;
      parts.leftLeg.knee.rotation.x = kneeAngle;
      parts.rightLeg.knee.rotation.x = kneeAngle + footTap;
    } else if (
      (isHero && heroChoreoMoving) ||
      (!isHero &&
        !pinnedCustomSpot &&
        mode === "walk" &&
        activity === "walking" &&
        chatState === "idle" &&
        waveTimer === 0)
    ) {
      const phase = animClock * 6.4;
      const swing = Math.sin(phase) * 0.55;
      parts.leftLeg.hip.rotation.x = swing;
      parts.rightLeg.hip.rotation.x = -swing;
      parts.leftLeg.knee.rotation.x = Math.max(0, -Math.cos(phase) * 0.45);
      parts.rightLeg.knee.rotation.x = Math.max(0, Math.cos(phase) * 0.45);
    } else {
      parts.leftLeg.hip.rotation.x = lerp(parts.leftLeg.hip.rotation.x, 0, dt * 8);
      parts.rightLeg.hip.rotation.x = lerp(parts.rightLeg.hip.rotation.x, 0, dt * 8);
      parts.leftLeg.knee.rotation.x = lerp(parts.leftLeg.knee.rotation.x, 0, dt * 8);
      parts.rightLeg.knee.rotation.x = lerp(parts.rightLeg.knee.rotation.x, 0, dt * 8);
    }

    // Layer 5: True Audio- & Word-Driven Lip Synchronization (NEVER flaps when silent)
    let targetMouthOpen = 0.16;
    let targetMouthWidth = 1.08;
    const realAudioActive = speechAudioPlaying && speechPauseTimer <= 0;
    if (realAudioActive || lipWordPulse > 0.02) {
      let amplitude = 0;
      if (lipRmsLevel > 0.012) {
        amplitude = Math.min(1.0, lipRmsLevel * 5.2);
      } else if (lipWordPulse > 0.02) {
        amplitude = Math.min(1.0, 0.25 + lipWordPulse * 0.85);
      } else if (realAudioActive && !lipHasSignalThisSession) {
        amplitude = 0.34 + Math.abs(Math.sin(animClock * 13.6) * Math.cos(animClock * 5.7)) * 0.66;
      }
      targetMouthOpen = 0.16 + amplitude * 1.02;
      targetMouthWidth =
        lipWordPulse > 0.02
          ? lipWordWidth
          : 1.06 + Math.sin(animClock * 8.3) * 0.18;
    }
    lipCurrentOpen = lerp(lipCurrentOpen, targetMouthOpen, dt * (targetMouthOpen > lipCurrentOpen ? 22 : 14));
    lipCurrentWidth = lerp(lipCurrentWidth, targetMouthWidth, dt * 16);

    // Layer 4: Layered Upper Body, Facial Expressions, Listening, Pausing & Context Gestures
    let torsoX = 0;
    let torsoZ = 0;
    let headX = pointerNormY * 0.08;
    let headY = pointerNormX * 0.18 + Math.sin(animClock * 0.65) * 0.05;
    let headZ = 0;
    let lBrowY = 0.320;
    let rBrowY = 0.320;
    let lBrowZ = 0.08;
    let rBrowZ = -0.08;

    let lShX = sitBlend > 0.5 ? -0.34 : 0.02;
    let rShX = sitBlend > 0.5 ? -0.34 : 0.02;
    let lShZ = -0.14;
    let rShZ = 0.14;
    let lElX = sitBlend > 0.5 ? -0.52 : -0.18;
    let rElX = sitBlend > 0.5 ? -0.52 : -0.18;
    let lElZ = 0;
    let rElZ = 0;
    let lHandZ = 0;
    let rHandZ = 0;
    let lHandX = 0;
    let rHandX = 0;

    // Expression baseline modulation
    if (facialExpression === "curious" || speechPausePunct === "?") {
      headZ += 0.10;
      lBrowY += 0.008;
      rBrowY += 0.004;
      lBrowZ += 0.06;
    } else if (facialExpression === "excited" || speechPausePunct === "!") {
      lBrowY += 0.009;
      rBrowY += 0.009;
    } else if (facialExpression === "concerned" || emotionalSupportActive) {
      lBrowY -= 0.002;
      rBrowY -= 0.002;
      lBrowZ -= 0.08;
      rBrowZ += 0.08;
    } else if (facialExpression === "confused") {
      lBrowY += 0.006;
      rBrowY -= 0.005;
      headZ += 0.08;
    } else if (facialExpression === "thoughtful") {
      lBrowY += 0.003;
      rBrowY += 0.003;
    }

    if (isDragging || heroSeanAirborne) {
      lShZ = -0.55;
      rShZ = 0.55;
      lShX = -0.2;
      rShX = -0.2;
      headZ = Math.sin(animClock * 5) * 0.08;
    } else if (waveTimer > 0) {
      rShZ = 2.4;
      rShX = -0.15;
      rElZ = Math.sin(animClock * 13) * 0.42;
      lShZ = -0.15;
      headZ = 0.07;
    } else if (behaviourState === "EMOTIONAL_SUPPORT") {
      // Classic British Gentleman Therapist presentation: calm, attentive, soft cushion posture
      torsoX = 0.03;
      const talkAct = realAudioActive || lipWordPulse > 0.04;
      listenNodTimer -= dt;
      if (listenNodTimer <= 0) {
        listenNodTimer = 2.9 + Math.random() * 1.8;
      }
      const nodPulse =
        listenNodTimer > 2.35 ? Math.sin(((2.9 - listenNodTimer) / 0.55) * Math.PI) * 0.09 : 0;
      headX = 0.05 + nodPulse + pointerNormY * 0.05;
      headY = pointerNormX * 0.11 + Math.sin(animClock * 0.5) * 0.035;
      headZ = 0.055 + Math.sin(animClock * 0.65) * 0.025;
      if (talkAct) {
        // Gentle reassuring open-palm therapist gestures while speaking
        const calmWave = Math.sin(animClock * 2.8);
        lShX = -0.46 + calmWave * 0.08;
        rShX = -0.48 - calmWave * 0.08;
        lShZ = -0.18;
        rShZ = 0.18;
        lElX = -0.68 + calmWave * 0.08;
        rElX = -0.68 - calmWave * 0.08;
        lHandZ = -0.28 + calmWave * 0.12;
        rHandZ = 0.28 - calmWave * 0.12;
      } else {
        // Attentive relaxed hands resting comfortably over lap/cushion
        lShX = -0.38;
        rShX = -0.38;
        lShZ = -0.10;
        rShZ = 0.10;
        lElX = -0.78;
        rElX = -0.78;
        lHandZ = -0.12;
        rHandZ = 0.12;
      }
    } else if (behaviourState === "LISTENING") {
      // Attentive Active Listening: eye contact, subtle periodic nods, calm relaxed hands
      torsoX = 0.045;
      listenNodTimer -= dt;
      if (listenNodTimer <= 0) {
        listenNodTimer = 2.6 + Math.random() * 1.6;
      }
      const nod =
        listenNodTimer > 2.15 ? Math.sin(((2.6 - listenNodTimer) / 0.45) * Math.PI) * 0.10 : 0;
      headX = 0.04 + nod;
      headY = pointerNormX * 0.10;
      headZ = 0.04;
      lShX = sitBlend > 0.5 ? -0.38 : 0.04;
      rShX = sitBlend > 0.5 ? -0.38 : 0.04;
      lElX = sitBlend > 0.5 ? -0.62 : -0.24;
      rElX = sitBlend > 0.5 ? -0.62 : -0.24;
    } else if (behaviourState === "THINKING") {
      torsoX = 0.04;
      rShX = -1.02;
      rShZ = -0.20;
      rElX = -1.12;
      lShZ = -0.16;
      headZ = 0.12;
      headY = Math.sin(animClock * 1.5) * 0.13;
      lBrowY = 0.326;
      rBrowY = 0.314;
    } else if (
      behaviourState === "SPEAKING" ||
      behaviourState === "EXPLAINING" ||
      behaviourState === "SPEECH_PAUSE"
    ) {
      // Context-Aware Explanatory Gestures & Punctuation Pause Posture Lock
      if (animClock >= nextGestureSwitchAt) {
        nextGestureSwitchAt = animClock + 2.4 + Math.random() * 1.8;
        const pool =
          speechContextStyle === "technical"
            ? ["open_palm", "gentle_point", "hand_rotate", "open_palm"]
            : speechContextStyle === "excited"
              ? ["open_palm", "enthusiastic", "hand_rotate"]
              : ["open_palm", "relaxed", "slight_shrug", "hand_rotate"];
        activeGestureType = pool[Math.floor(Math.random() * pool.length)];
      }
      const isPausedNow = behaviourState === "SPEECH_PAUSE";
      const gScale = isPausedNow
        ? 0.25
        : speechContextStyle === "excited"
          ? 1.15
          : speechContextStyle === "technical"
            ? 0.85
            : 0.65;
      const tempo = speechContextStyle === "excited" ? 4.4 : 3.1;
      const gWave = Math.sin(animClock * tempo);
      const gAlt = Math.cos(animClock * (tempo * 0.82));

      headX = isPausedNow
        ? (speechPausePunct === "." ? 0.05 : -0.02)
        : Math.sin(animClock * 3.4) * 0.045;
      headY = pointerNormX * 0.13 + Math.sin(animClock * 1.2) * 0.04;
      headZ += isPausedNow && speechPausePunct === "?" ? 0.11 : Math.sin(animClock * 1.8) * 0.035;

      if (isPausedNow) {
        // Smooth posture hold during comma/period pauses without snapping stiffly
        lShX = sitBlend > 0.5 ? -0.38 : -0.10;
        rShX = sitBlend > 0.5 ? -0.38 : -0.10;
        lShZ = -0.16;
        rShZ = 0.16;
        lElX = sitBlend > 0.5 ? -0.60 : -0.32;
        rElX = sitBlend > 0.5 ? -0.60 : -0.32;
        lHandZ = -0.10;
        rHandZ = 0.10;
      } else if (activeGestureType === "gentle_point") {
        rShX = -0.65 + gWave * 0.14 * gScale;
        rShZ = 0.20;
        rElX = -0.52 + gAlt * 0.12 * gScale;
        rHandX = -0.15;
        lShX = sitBlend > 0.5 ? -0.36 : -0.14;
        lShZ = -0.16;
        lElX = -0.45;
      } else if (activeGestureType === "slight_shrug") {
        lShX = -0.35;
        rShX = -0.35;
        lShZ = -0.34 * gScale;
        rShZ = 0.34 * gScale;
        lElX = -0.65;
        rElX = -0.65;
        lHandZ = -0.45;
        rHandZ = 0.45;
      } else {
        // Open-palm / alternating left-right explanation + gentle wrist rotation
        lShX = -0.34 + gWave * 0.18 * gScale;
        rShX = -0.38 + gAlt * 0.20 * gScale;
        lShZ = -0.18 - Math.max(0, gWave) * 0.08 * gScale;
        rShZ = 0.18 + Math.max(0, gAlt) * 0.08 * gScale;
        lElX = -0.58 + gAlt * 0.14 * gScale;
        rElX = -0.58 + gWave * 0.14 * gScale;
        lHandZ = -0.25 + gWave * 0.18 * gScale;
        rHandZ = 0.25 - gAlt * 0.18 * gScale;
      }
    } else if (showLaptop) {
      typingCooldown -= dt;
      if (typingCooldown <= 0) {
        playSfx("typing", { background: true });
        typingCooldown = 0.16 + Math.random() * 0.18;
      }
      torsoX = 0.10;
      lShX = -0.18;
      rShX = -0.18;
      lShZ = 0.08;
      rShZ = -0.08;
      lElX = -1.02 + Math.sin(animClock * 16) * 0.09;
      rElX = -1.02 + Math.cos(animClock * 17) * 0.09;
      lElZ = 0.22;
      rElZ = -0.22;
      headX = 0.22;
      headY = Math.sin(animClock * 1.4) * 0.08;
    } else if (showBook) {
      torsoX = 0.08;
      lShX = -0.65;
      rShX = -0.65;
      lShZ = -0.04;
      rShZ = 0.04;
      lElX = -0.68;
      rElX = -0.68;
      headX = 0.26;
      headY = Math.sin(animClock * 1.1) * 0.12;
    } else if (activity === "stretching") {
      const stretchWave = Math.sin((1 - activityTimer / 2.0) * Math.PI);
      torsoX = -0.06 * stretchWave;
      lShZ = -0.2 - stretchWave * 2.4;
      rShZ = 0.2 + stretchWave * 2.4;
      lElX = -0.15;
      rElX = -0.15;
      headX = -0.14 * stretchWave;
    } else if (isActivelyWalking) {
      torsoX = 0.04;
      const swing = Math.sin(animClock * 6.4) * 0.42;
      lShX = -swing;
      rShX = swing;
      lShZ = -0.10;
      rShZ = 0.10;
      lElX = -0.25;
      rElX = -0.25;
      headX = 0;
      headY = 0;
    } else {
      // Relaxed natural IDLE / SITTING with subtle breathing & hand ease
      const sway = Math.sin(animClock * 1.05);
      lHandZ = sway * 0.05;
      rHandZ = -sway * 0.05;
    }

    // Real-time Head & Eye Tracking when user grabs/moves any room prop
    const lookTarget = isHero && heroPhysics ? heroPhysics.getLookTrackTarget() : null;
    if (lookTarget && !heroSeanAirborne) {
      const headWorldY = root.position.y + 1.44 + (bodyGroup.position.y || 0);
      const dxW = lookTarget.x - root.position.x;
      const dyW = lookTarget.y - headWorldY;
      const dzW = lookTarget.z - root.position.z;
      const cosY = Math.cos(root.rotation.y || 0);
      const sinY = Math.sin(root.rotation.y || 0);
      const localX = dxW * cosY - dzW * sinY;
      const localZ = dxW * sinY + dzW * cosY;
      headY = Math.max(-0.92, Math.min(0.92, Math.atan2(localX, Math.max(0.28, localZ))));
      headX = Math.max(-0.46, Math.min(0.52, -Math.atan2(dyW, Math.hypot(localX, localZ))));
      headZ = Math.max(-0.14, Math.min(0.14, -headY * 0.12));
      const lookEyeX = Math.max(-0.008, Math.min(0.008, headY * 0.009));
      const lookEyeY = Math.max(-0.006, Math.min(0.006, -headX * 0.009));
      parts.leftEye.gazeGroup.position.x = lerp(parts.leftEye.gazeGroup.position.x, lookEyeX, dt * 12);
      parts.leftEye.gazeGroup.position.y = lerp(parts.leftEye.gazeGroup.position.y, lookEyeY, dt * 12);
      parts.rightEye.gazeGroup.position.x = lerp(parts.rightEye.gazeGroup.position.x, lookEyeX, dt * 12);
      parts.rightEye.gazeGroup.position.y = lerp(parts.rightEye.gazeGroup.position.y, lookEyeY, dt * 12);
    }

    // Smoothly blend all joints (zero snapping or jitter)
    const blendRate = dt * (lookTarget ? 11.5 : 7.5);
    parts.torsoGroup.rotation.x = lerp(parts.torsoGroup.rotation.x, torsoX, blendRate);
    parts.torsoGroup.rotation.z = lerp(parts.torsoGroup.rotation.z, torsoZ, blendRate);
    parts.headPivot.rotation.x = lerp(parts.headPivot.rotation.x, headX, blendRate);
    parts.headPivot.rotation.y = lerp(parts.headPivot.rotation.y, headY, blendRate);
    parts.headPivot.rotation.z = lerp(parts.headPivot.rotation.z, headZ, blendRate);

    parts.leftBrow.position.y = lerp(parts.leftBrow.position.y, lBrowY, blendRate);
    parts.rightBrow.position.y = lerp(parts.rightBrow.position.y, rBrowY, blendRate);
    parts.leftBrow.rotation.z = lerp(parts.leftBrow.rotation.z, lBrowZ, blendRate);
    parts.rightBrow.rotation.z = lerp(parts.rightBrow.rotation.z, rBrowZ, blendRate);

    parts.leftArm.shoulder.rotation.x = lerp(parts.leftArm.shoulder.rotation.x, lShX, blendRate);
    parts.rightArm.shoulder.rotation.x = lerp(parts.rightArm.shoulder.rotation.x, rShX, blendRate);
    parts.leftArm.shoulder.rotation.z = lerp(parts.leftArm.shoulder.rotation.z, lShZ, blendRate);
    parts.rightArm.shoulder.rotation.z = lerp(parts.rightArm.shoulder.rotation.z, rShZ, blendRate);
    parts.leftArm.elbow.rotation.x = lerp(parts.leftArm.elbow.rotation.x, lElX, blendRate);
    parts.rightArm.elbow.rotation.x = lerp(parts.rightArm.elbow.rotation.x, rElX, blendRate);
    parts.leftArm.elbow.rotation.z = lerp(parts.leftArm.elbow.rotation.z, lElZ, blendRate);
    parts.rightArm.elbow.rotation.z = lerp(parts.rightArm.elbow.rotation.z, rElZ, blendRate);
    if (parts.leftArm.handGroup) {
      parts.leftArm.handGroup.rotation.z = lerp(parts.leftArm.handGroup.rotation.z, lHandZ, blendRate);
      parts.leftArm.handGroup.rotation.x = lerp(parts.leftArm.handGroup.rotation.x, lHandX, blendRate);
    }
    if (parts.rightArm.handGroup) {
      parts.rightArm.handGroup.rotation.z = lerp(parts.rightArm.handGroup.rotation.z, rHandZ, blendRate);
      parts.rightArm.handGroup.rotation.x = lerp(parts.rightArm.handGroup.rotation.x, rHandX, blendRate);
    }

    parts.mouthOpen.scale.y = lipCurrentOpen;
    parts.mouthOpen.scale.x = lipCurrentWidth;
    if (parts.mouthGroup) {
      parts.mouthGroup.position.y = lerp(
        parts.mouthGroup.position.y,
        0.162 - Math.max(0, lipCurrentOpen - 0.16) * 0.008,
        dt * 16
      );
    }

    renderFrame();
  }

  function startLoop() {
    if (rafId === null && mode !== "off" && !externalPaused && !document.hidden) {
      lastFrameTime = performance.now();
      rafId = requestAnimationFrame(animate);
    }
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopLoop();
    } else if (!externalPaused && mode !== "off") {
      startLoop();
    }
  });

  // Click, Double-Click, Hover, Right-Click, Scroll & Drag interactions
  hitbox.addEventListener("pointerenter", () => {
    if (isOverlay) {
      hoverPause = true;
    }
    if (isHero) return;
    const nowMs = performance.now();
    if (
      isDragging ||
      isFalling ||
      hurtTimer > 0 ||
      activeCommand ||
      nowMs - lastHoverAt < 5000
    ) {
      return;
    }
    lastHoverAt = nowMs;
    playSfx("hover", { background: true });
    const msg = HOVER_QUIPS[hoverIndex % HOVER_QUIPS.length];
    hoverIndex += 1;
    showBubble(`S.E.A.N.: ${msg}`);
    if (typeof window.seanSpeakLine === "function") {
      window.seanSpeakLine(msg, { rate: 1.05, pitch: 1.08 });
    }
  });

  hitbox.addEventListener("pointerleave", () => {
    hoverPause = false;
  });

  function finishDragOrClick() {
    if (!isDragging) return;
    isDragging = false;
    useNativeDrag = false;
    hitbox.classList.remove("dragging");
    if (isOverlay && window.pywebview?.api?.end_drag) {
      window.pywebview.api.end_drag();
    }

    if (dragMoved) {
      // Drop a few centimeters down with gravity, fall SFX, impact thud, and yell!
      const maxStageY = Math.max(getStageTopMin(), getViewportHeight() - getStageOuterHeight());
      fallTargetY = Math.min(maxStageY, stageY + 68);
      fallVisualY = fallTargetY - stageY < 20 ? 0.24 : 0;
      fallVelY = 40;
      isFalling = true;
      playSfx("fall");
      return;
    }

    // Wait briefly so a fast double-click registers as a punch instead of a wave
    if (pendingClickTimer !== null) {
      clearTimeout(pendingClickTimer);
    }
    pendingClickTimer = setTimeout(() => {
      pendingClickTimer = null;
      playSfx("click");
      waveTimer = 1.6;
      const pool = isHero ? HERO_CLICK_QUIPS : ACTIVITY_QUIPS[activity] || ACTIVITY_QUIPS.walking;
      const msg = pool[quipIndex % pool.length];
      quipIndex += 1;
      showBubble(`S.E.A.N.: ${msg}`);
      if (typeof window.seanSpeakLine === "function") {
        window.seanSpeakLine(msg);
      }
    }, 240);
  }

  let heroPointerMode = null; // "orbit" | "pending_grab" | "grab"
  let heroPendingHit = null;
  let heroOrbitLastX = 0;
  let heroOrbitLastY = 0;
  let heroOrbitMoved = false;

  hitbox.addEventListener("pointerdown", (event) => {
    ensureAudio();
    if (isHero) {
      hurtTimer = 0;
      bodyGroup.scale.set(1, 1, 1);
      dragMoved = false;
      dragStartClientX = event.clientX;
      dragStartClientY = event.clientY;
      heroOrbitLastX = event.clientX;
      heroOrbitLastY = event.clientY;
      heroOrbitMoved = false;

      if (event.button === 2) {
        heroPointerMode = "orbit";
        hitbox.classList.add("dragging");
        try {
          hitbox.setPointerCapture(event.pointerId);
        } catch {
          // Ignore expired capture
        }
        return;
      }
      if (event.button !== 0) return;

      const hitInfo = heroPhysics ? heroPhysics.hitTestPointer(event.clientX, event.clientY) : null;
      if (hitInfo) {
        heroPendingHit = hitInfo;
        heroPointerMode = "pending_grab";
        if (hitInfo.isMattressTap && heroPhysics) {
          heroPhysics.spawnBedRipple(hitInfo.point.x, hitInfo.point.z, 0.024);
        }
      } else {
        heroPendingHit = null;
        heroPointerMode = "orbit";
      }
      hitbox.classList.add("dragging");
      try {
        hitbox.setPointerCapture(event.pointerId);
      } catch {
        // Ignore expired capture
      }
      return;
    }

    if (event.button !== 0) return;
    isDragging = true;
    isFalling = false;
    hurtTimer = 0;
    bodyGroup.scale.set(1, 1, 1);
    dragMoved = false;
    dragPickupSfxPlayed = false;
    dragStartClientX = isOverlay ? event.screenX : event.clientX;
    dragStartClientY = isOverlay ? event.screenY : event.clientY;
    dragStartStageX = stageX;
    dragStartStageY = stageY;
    hitbox.classList.add("dragging");
    if (isOverlay && window.pywebview?.api?.begin_drag) {
      useNativeDrag = false;
      window.pywebview.api
        .begin_drag()
        .then((ok) => {
          useNativeDrag = Boolean(ok);
          if (!useNativeDrag && isDragging) {
            try {
              hitbox.setPointerCapture(event.pointerId);
            } catch {
              // Ignore expired pointer capture
            }
          }
        })
        .catch(() => {
          useNativeDrag = false;
        });
    } else {
      hitbox.setPointerCapture(event.pointerId);
    }
  });

  window.addEventListener("pointermove", (event) => {
    if (isOverlay) {
      pointerNormX = Math.max(-1, Math.min(1, (event.clientX - STAGE_W / 2) / 180));
      pointerNormY = Math.max(-1, Math.min(1, (event.clientY - STAGE_H / 2) / 180));
      if (!isDragging || useNativeDrag) return;
      const dx = event.screenX - dragStartClientX;
      const dy = event.screenY - dragStartClientY;
      if (Math.hypot(dx, dy) >= 6) {
        dragMoved = true;
        if (pendingClickTimer !== null) {
          clearTimeout(pendingClickTimer);
          pendingClickTimer = null;
        }
        if (!dragPickupSfxPlayed) {
          playSfx("pickup");
          dragPickupSfxPlayed = true;
        }
        stageX = dragStartStageX + dx;
        stageY = dragStartStageY + dy;
        clampStagePosition();
      }
      return;
    }
    const centerStageX = isHero ? (stage.clientWidth || STAGE_W) / 2 : stageX + STAGE_W / 2;
    const centerStageY = isHero ? (stage.clientHeight || STAGE_H) / 2 : stageY + STAGE_H / 2;
    const rect = isHero ? stage.getBoundingClientRect() : { left: 0, top: 0 };
    pointerNormX = Math.max(-1, Math.min(1, (event.clientX - rect.left - centerStageX) / 280));
    pointerNormY = Math.max(-1, Math.min(1, (event.clientY - rect.top - centerStageY) / 220));

    if (isHero) {
      if (!heroPointerMode) return;
      const totalDist = Math.hypot(event.clientX - dragStartClientX, event.clientY - dragStartClientY);
      if (heroPointerMode === "pending_grab" && totalDist >= 6) {
        if (pendingClickTimer !== null) {
          clearTimeout(pendingClickTimer);
          pendingClickTimer = null;
        }
        if (heroPhysics && heroPhysics.beginGrab(heroPendingHit, event.clientX, event.clientY)) {
          heroPointerMode = "grab";
          dragMoved = true;
        } else {
          heroPointerMode = "orbit";
        }
      }
      if (heroPointerMode === "grab" && heroPhysics) {
        heroPhysics.moveGrab(event.clientX, event.clientY);
      } else if (heroPointerMode === "orbit") {
        const odx = event.clientX - heroOrbitLastX;
        const ody = event.clientY - heroOrbitLastY;
        heroOrbitLastX = event.clientX;
        heroOrbitLastY = event.clientY;
        if (totalDist >= 4) heroOrbitMoved = true;
        heroCamOrbit.theta -= odx * 0.0052;
        heroCamOrbit.phi += ody * 0.0046;
        applyHeroCamera();
      }
      return;
    }

    if (!isDragging) return;
    const dx = event.clientX - dragStartClientX;
    const dy = event.clientY - dragStartClientY;
    if (Math.hypot(dx, dy) >= 6) {
      dragMoved = true;
      if (pendingClickTimer !== null) {
        clearTimeout(pendingClickTimer);
        pendingClickTimer = null;
      }
      if (!dragPickupSfxPlayed) {
        playSfx("pickup");
        dragPickupSfxPlayed = true;
      }
      stageX = dragStartStageX + dx;
      stageY = dragStartStageY + dy;
      clampStagePosition();
    }
  });

  function handlePointerRelease(event) {
    if (isHero) {
      if (!heroPointerMode) return;
      if (hitbox.hasPointerCapture(event.pointerId)) {
        hitbox.releasePointerCapture(event.pointerId);
      }
      hitbox.classList.remove("dragging");
      const modeNow = heroPointerMode;
      const hitWasSean = Boolean(heroPendingHit && heroPendingHit.item && heroPendingHit.item.isSean);
      const hitMattress = Boolean(heroPendingHit && heroPendingHit.isMattressTap);
      heroPointerMode = null;
      heroPendingHit = null;

      if (modeNow === "grab" && heroPhysics) {
        heroPhysics.releaseGrab();
        return;
      }
      if (modeNow === "pending_grab") {
        if (hitWasSean) {
          if (pendingClickTimer !== null) clearTimeout(pendingClickTimer);
          pendingClickTimer = setTimeout(() => {
            pendingClickTimer = null;
            playSfx("click");
            waveTimer = 1.6;
            const msg = HERO_CLICK_QUIPS[quipIndex % HERO_CLICK_QUIPS.length];
            quipIndex += 1;
            showBubble(`S.E.A.N.: ${msg}`);
            if (typeof window.seanSpeakLine === "function") window.seanSpeakLine(msg);
          }, 220);
        } else if (hitMattress && heroPhysics) {
          playSfx("sit", { background: true });
        } else if (heroPhysics) {
          heroPhysics.sayReaction("Drag that to move or drop it anywhere in the room!", 2600);
        }
      }
      return;
    }

    if (!isDragging) return;
    if (hitbox.hasPointerCapture(event.pointerId)) {
      hitbox.releasePointerCapture(event.pointerId);
    }
    finishDragOrClick();
  }

  hitbox.addEventListener("pointerup", handlePointerRelease);
  hitbox.addEventListener("pointercancel", handlePointerRelease);

  hitbox.addEventListener("dblclick", (event) => {
    event.preventDefault();
    ensureAudio();
    if (pendingClickTimer !== null) {
      clearTimeout(pendingClickTimer);
      pendingClickTimer = null;
    }
    isDragging = false;
    isFalling = false;
    activeCommand = null;

    if (isOverlay) {
      playSfx("click");
      waveTimer = 1.6;
      const openMsg = "Opening MIRROR 1.0 in your browser!";
      showBubble(`S.E.A.N.: ${openMsg}`);
      if (typeof window.seanSpeakLine === "function") {
        window.seanSpeakLine(openMsg);
      }
      if (window.pywebview?.api?.open_chat) {
        window.pywebview.api.open_chat();
      } else {
        window.open("/", "_blank");
      }
      return;
    }

    if (isHero) {
      playSfx("click");
      waveTimer = 1.6;
      const heroMsg = "Hey! Ready whenever you want to explore an idea.";
      showBubble(`S.E.A.N.: ${heroMsg}`);
      if (typeof window.seanSpeakLine === "function") {
        window.seanSpeakLine(heroMsg);
      }
      return;
    }

    waveTimer = 0;
    playSfx("punch");
    hurtTimer = 2.6;
    hurtBounce = 1.0;
    const msg = PUNCH_QUIPS[punchIndex % PUNCH_QUIPS.length];
    punchIndex += 1;
    showBubble(`S.E.A.N.: ${msg}`);
    if (typeof window.seanSpeakLine === "function") {
      window.seanSpeakLine(msg, { rate: 1.16, pitch: 1.26 });
    }
  });

  hitbox.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    if (isHero && heroOrbitMoved) {
      heroOrbitMoved = false;
      return;
    }
    ensureAudio();
    playSfx("spin");
    activeCommand = { action: "spin", duration_seconds: 1.4 };
    commandElapsed = 0;
    commandDuration = 1.4;
    const msg = RIGHTCLICK_QUIPS[rightClickIndex % RIGHTCLICK_QUIPS.length];
    rightClickIndex += 1;
    showBubble(`S.E.A.N.: ${msg}`);
    if (typeof window.seanSpeakLine === "function") {
      window.seanSpeakLine(msg, { rate: 1.06, pitch: 1.1 });
    }
  });

  hitbox.addEventListener(
    "wheel",
    (event) => {
      if (isHero) {
        event.preventDefault();
        if (heroPhysics && heroPhysics.isHolding()) {
          heroPhysics.adjustHoldHeight(event.deltaY);
        } else {
          heroCamOrbit.dist += event.deltaY * 0.0022;
          applyHeroCamera();
        }
        return;
      }
      const nowMs = performance.now();
      if (nowMs - lastWheelAt < 3500 || isDragging || isFalling) return;
      lastWheelAt = nowMs;
      ensureAudio();
      playSfx("tickle");
      activeCommand = { action: "spin", duration_seconds: 1.2 };
      commandElapsed = 0;
      commandDuration = 1.2;
      const msg = WHEEL_QUIPS[wheelIndex % WHEEL_QUIPS.length];
      wheelIndex += 1;
      showBubble(`S.E.A.N.: ${msg}`);
      if (typeof window.seanSpeakLine === "function") {
        window.seanSpeakLine(msg, { rate: 1.1, pitch: 1.15 });
      }
    },
    { passive: false }
  );

  modeBtn.addEventListener("click", () => {
    const idx = MODES.indexOf(mode);
    mode = MODES[(idx + 1) % MODES.length];
    localStorage.setItem(AVATAR_MODE_KEY, mode);
    updateModeButton();
    if (mode === "off") {
      stopLoop();
      bubble.classList.add("hidden");
    } else {
      if (mode === "walk") {
        pinnedCustomSpot = false;
        stageY = Math.max(getStageTopMin(), getViewportHeight() - getStageOuterHeight());
        clampStagePosition();
        saveStagePosition();
        activity = "walking";
        activityTimer = 5;
      } else if (mode === "dock") {
        activity = "working_laptop";
        activityTimer = 12;
      }
      startLoop();
    }
  });

  window.addEventListener("resize", () => {
    clampStagePosition();
  });

  if (isOverlay) {
    window.addEventListener("pywebviewready", async () => {
      try {
        const bounds = await window.pywebview?.api?.get_screen_bounds();
        if (bounds && bounds.width > 0 && bounds.height > 0) {
          overlayBounds = { width: bounds.width, height: bounds.height };
        }
      } catch {
        // Fallback to screen.availWidth/availHeight
      }
      if (!pinnedCustomSpot) {
        stageY = Math.max(0, getViewportHeight() - getStageOuterHeight());
      }
      lastWindowX = null;
      lastWindowY = null;
      clampStagePosition();
    });
  }

  function captureGlbRig(model) {
    const wanted = [
      "Hips",
      "Spine2",
      "Head",
      "LeftArm",
      "LeftForeArm",
      "RightArm",
      "RightForeArm",
      "LeftUpLeg",
      "LeftLeg",
      "RightUpLeg",
      "RightLeg",
    ];
    const rig = {};
    bodyGroup.updateMatrixWorld(true);
    model.traverse((node) => {
      if (!wanted.includes(node.name) || rig[node.name]) return;
      const restWorld = new THREE.Quaternion();
      node.getWorldQuaternion(restWorld);
      rig[node.name] = {
        bone: node,
        restLocal: node.quaternion.clone(),
        restWorld,
        restWorldInv: restWorld.clone().invert(),
      };
    });
    return rig;
  }

  function makeDummyParts(laptopProp, bookProp) {
    const dummyNode = () => ({
      position: new THREE.Vector3(),
      rotation: new THREE.Euler(0, 0, 0, "XYZ"),
      scale: new THREE.Vector3(1, 1, 1),
    });
    return {
      pelvisGroup: dummyNode(),
      torsoGroup: dummyNode(),
      headPivot: dummyNode(),
      leftEye: { eyeSocket: dummyNode(), gazeGroup: dummyNode() },
      rightEye: { eyeSocket: dummyNode(), gazeGroup: dummyNode() },
      leftBrow: dummyNode(),
      rightBrow: dummyNode(),
      mouthGroup: dummyNode(),
      upperLip: dummyNode(),
      mouthOpen: dummyNode(),
      leftArm: { shoulder: dummyNode(), elbow: dummyNode(), handGroup: dummyNode() },
      rightArm: { shoulder: dummyNode(), elbow: dummyNode(), handGroup: dummyNode() },
      leftLeg: { hip: dummyNode(), knee: dummyNode() },
      rightLeg: { hip: dummyNode(), knee: dummyNode() },
      laptopProp,
      bookProp,
    };
  }

  async function tryLoadCustomGlb(modelUrl, cfg) {
    if (typeof THREE.GLTFLoader === "undefined") return false;
    return new Promise((resolve) => {
      const loader = new THREE.GLTFLoader();
      loader.load(
        modelUrl,
        (gltf) => {
          while (bodyGroup.children.length > 0) {
            bodyGroup.remove(bodyGroup.children[0]);
          }
          const matAccent = new THREE.MeshStandardMaterial({
            color: cfg.hoodie_bottom_color || "#2563eb",
            roughness: 0.7,
          });
          buildChair(matAccent);
          buildSupportCushion();

          const shadow = new THREE.Mesh(
            new THREE.CircleGeometry(0.36, 24),
            new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.32 })
          );
          shadow.rotation.x = -Math.PI / 2;
          shadow.position.y = 0.01;
          shadow.visible = !isHero;
          bodyGroup.add(shadow);

          const model = gltf.scene;
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const scale = size.y > 0 ? 1.65 / size.y : 1;
          model.scale.setScalar(scale);
          model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
          enableShadowsOnObject(model, { cast: true, receive: true });
          bodyGroup.add(model);

          const matWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
          const { laptopProp, bookProp } = createWorkProps(bodyGroup, matWhite);
          laptopProp.position.set(0, 0.72, 0.27);
          laptopProp.rotation.x = 0.04;
          bookProp.position.set(0, 1.06, 0.34);

          glbRig = captureGlbRig(model);
          glbMouthRig = setupGlbMouthRig(model);
          parts = makeDummyParts(laptopProp, bookProp);
          usingCustomGlb = true;
          syncGlbRigFromParts();
          resolve(true);
        },
        undefined,
        () => resolve(false)
      );
    });
  }

  async function initAvatar() {
    usingCustomGlb = false;
    glbRig = null;
    glbMouthRig = null;
    while (bodyGroup.children.length > 0) {
      bodyGroup.remove(bodyGroup.children[0]);
    }
    updateModeButton();
    clampStagePosition();
    let cfg = {};
    try {
      const res = await fetch("/api/avatar/config");
      if (res.ok) {
        cfg = await res.json();
        if (cfg.target_fps) {
          baseFps = cfg.target_fps;
          targetFps = ecoMode ? Math.min(18, baseFps) : baseFps;
        }
      }
    } catch {
      // Fall back to default appearance
    }

    // Start instant lightweight avatar immediately so UI never blocks waiting on 4.5MB GLB
    buildCharacter(cfg);
    enableShadowsOnObject(bodyGroup, { cast: true, receive: true });
    if (isHero) {
      resizeRendererToStage();
      activity = "sitting_idle";
      activityTimer = 16;
      sitBlend = 1;
      heroPos = { x: HERO_BED_SIT.x, z: HERO_BED_SIT.z };
      root.position.set(HERO_BED_SIT.x, 0, HERO_BED_SIT.z);
      chairGroup.visible = false;
      waveTimer = 0;
    } else if (mode === "dock" || pinnedCustomSpot) {
      activity = "working_laptop";
      activityTimer = 12;
      sitBlend = 1;
      chairVisible = true;
      chairScale = 1;
    }
    if (mode !== "off") {
      startLoop();
    }

    try {
      const statusRes = await fetch("/api/avatar/status");
      if (statusRes.ok) {
        const statusData = await statusRes.json();
        if (isHero && heroWorld && statusData.has_blender_bedroom && statusData.bedroom_model_url) {
          if (typeof THREE.TextureLoader === "function" && typeof THREE.PMREMGenerator === "function") {
            new THREE.TextureLoader().load(
              "/static/assets/bedroom_cycles_env.png",
              (envTex) => {
                envTex.mapping = THREE.EquirectangularReflectionMapping;
                envTex.encoding = THREE.sRGBEncoding;
                const pmrem = new THREE.PMREMGenerator(renderer);
                pmrem.compileEquirectangularShader();
                const cyclesRT = pmrem.fromEquirectangular(envTex);
                pmrem.dispose();
                envTex.dispose();
                heroWorld.giMaps = heroWorld.giMaps || {};
                heroWorld.giMaps.bedroomRT = cyclesRT;
                if (heroWorldMode === "bedroom") {
                  scene.environment = cyclesRT.texture;
                }
              },
              undefined,
              () => {}
            );
          }
          if (typeof THREE.GLTFLoader === "function") {
            new THREE.GLTFLoader().load(
              statusData.bedroom_model_url,
              (gltf) => {
                const blenderRoom = gltf.scene;
                blenderRoom.traverse((child) => {
                  if (!child.isMesh) return;
                  const nm = child.name || "";
                  const noShadowCast = /^(BackWall|LeftWall|RightWall|Ceiling|Subfloor|AreaRug|RugBorder|OakFloor|WindowSky)/.test(nm);
                  child.castShadow = !noShadowCast;
                  child.receiveShadow = !/^WindowSky/.test(nm);
                  const mat = child.material;
                  if (mat && mat.name) {
                    if (/Poster1Art/.test(mat.name) && heroWorld.poster1ArtTex) {
                      mat.map = heroWorld.poster1ArtTex;
                      mat.emissiveMap = heroWorld.poster1ArtTex;
                      mat.emissive = new THREE.Color(0xffffff);
                      mat.emissiveIntensity = 0.22;
                      mat.roughness = 0.65;
                      mat.color.setHex(0xffffff);
                    } else if (/Poster2Art/.test(mat.name) && heroWorld.poster2ArtTex) {
                      mat.map = heroWorld.poster2ArtTex;
                      mat.emissiveMap = heroWorld.poster2ArtTex;
                      mat.emissive = new THREE.Color(0xffffff);
                      mat.emissiveIntensity = 0.22;
                      mat.roughness = 0.65;
                      mat.color.setHex(0xffffff);
                    } else if (/WindowSky/.test(mat.name)) {
                      mat.transparent = true;
                      mat.opacity = 0.28;
                      mat.roughness = 0.1;
                    } else if (/OakFloor/.test(mat.name) && heroWorld.woodPbr) {
                      mat.map = heroWorld.woodPbr.map;
                      mat.bumpMap = heroWorld.woodPbr.bumpMap;
                      mat.bumpScale = 0.004;
                      mat.roughnessMap = heroWorld.woodPbr.roughnessMap;
                      mat.roughness = 0.86;
                      mat.metalness = 0.0;
                      mat.color.setHex(mat.name.includes("Alt") ? 0xdfd4c6 : 0xffffff);
                    } else if (/WalnutWood|Guitar/.test(mat.name) && heroWorld.woodPbr) {
                      mat.bumpMap = heroWorld.woodPbr.bumpMap;
                      mat.bumpScale = 0.008;
                      mat.roughnessMap = heroWorld.woodPbr.roughnessMap;
                    } else if (/SageWall|WainscotMolding|Ceiling/.test(mat.name) && heroWorld.erosionPbr) {
                      mat.bumpMap = heroWorld.erosionPbr.bumpMap;
                      mat.bumpScale = 0.004;
                      mat.roughnessMap = heroWorld.erosionPbr.roughnessMap;
                    } else if (/Comforter|Mattress|WovenRug/.test(mat.name) && heroWorld.fabricBedPbr) {
                      mat.bumpMap = heroWorld.fabricBedPbr.bumpMap;
                      mat.bumpScale = 0.012;
                    }
                    mat.envMapIntensity = /OakFloor|SageWall|Ceiling|WovenRug|Comforter|Mattress|Poster/.test(
                      mat.name
                    )
                      ? 0.15
                      : /Ceramic|Brass|Chrome|Metal/.test(mat.name)
                        ? 0.88
                        : 0.40;
                    mat.needsUpdate = true;
                  }
                });
                if (heroWorld.proceduralShellGroup) {
                  heroWorld.proceduralShellGroup.visible = false;
                }
                heroWorld.bedroomGroup.add(blenderRoom);
                if (heroPhysics) {
                  heroPhysics.registerBlenderRoom(blenderRoom);
                }
              },
              undefined,
              () => {}
            );
          }
        }
        if (statusData.has_custom_model && statusData.model_url) {
          await tryLoadCustomGlb(statusData.model_url, cfg);
        }
      }
    } catch {
      // Keep procedural avatar fallback if GLB fetch fails
    }
  }

  function startNextQueuedCommand() {
    if (actionQueue.length === 0) return;
    const cmd = actionQueue.shift();
    if (!cmd || !cmd.action) return;
    if (isHero && heroPhysics) heroPhysics.clearSeanCustomPlaced();

    if (cmd.say) {
      showBubble(`S.E.A.N.: ${cmd.say}`);
      if (typeof window.seanSpeakLine === "function") {
        window.seanSpeakLine(cmd.say);
      }
    } else if (cmd.action === "sleep") {
      showBubble("S.E.A.N.: Bzzz..");
      if (typeof window.seanSpeakLine === "function") {
        window.seanSpeakLine("Bzzz..", { rate: 0.78, pitch: 0.75 });
      }
    }

    bzzzCooldown = 0;
    danceBeatCooldown = 0;
    if (cmd.action === "read_book") {
      playSfx("page");
    } else if (cmd.action === "sit" || cmd.action === "work_laptop") {
      playSfx("chair");
    } else if (cmd.action !== "walk") {
      playSfx(cmd.action);
    }

    if (cmd.action === "sit") {
      activity = "sitting_idle";
      activityTimer = 14;
      if (isHero) returnHeroLaptopToDesk();
      return;
    }
    if (cmd.action === "work_laptop") {
      activity = "working_laptop";
      activityTimer = 16;
      if (isHero) startHeroLaptopFetch();
      return;
    }
    if (cmd.action === "read_book") {
      activity = "reading_book";
      activityTimer = 14;
      return;
    }
    if (cmd.action === "stand") {
      activity = "stretching";
      activityTimer = 1.6;
      return;
    }
    if (cmd.action === "walk") {
      if (isHero) {
        startHeroLaptopFetch();
        return;
      }
      pinnedCustomSpot = false;
      mode = "walk";
      localStorage.setItem(AVATAR_MODE_KEY, mode);
      updateModeButton();
      activity = "walking";
      activityTimer = 6;
      return;
    }

    if (cmd.action === "teach_board") {
      updateBoardCanvas(ctxProps.boardSlate, cmd.payload || {});
    } else if (cmd.action === "show_code") {
      updateCodeCanvas(ctxProps.codeSlate, cmd.payload || {});
    }

    hideAllContextualProps();
    activeCommand = cmd;
    commandElapsed = 0;
    commandDuration = cmd.duration_seconds || 2.4;
  }

  function classifyWordLipShape(word) {
    const clean = String(word || "").toLowerCase();
    if (/[ou]/.test(clean)) return { amp: 0.85, width: 0.78 };
    if (/[a]/.test(clean)) return { amp: 0.96, width: 1.18 };
    if (/[ei]/.test(clean)) return { amp: 0.62, width: 1.28 };
    return { amp: 0.72, width: 1.05 };
  }

  window.seanAvatar = {
    setState(nextState) {
      chatState = nextState || "idle";
      if (chatState === "talking") {
        speechSessionActive = true;
        speechAudioPlaying = true;
        speechPauseTimer = 0;
      } else if (chatState === "idle") {
        speechAudioPlaying = false;
        lipRmsLevel = 0;
        if (speechSessionActive) {
          speechSessionActive = false;
          speechCooldownTimer = 1.25;
        }
      } else if (chatState === "listening" || chatState === "thinking") {
        speechSessionActive = false;
        speechAudioPlaying = false;
        lipRmsLevel = 0;
        speechPauseTimer = 0;
      }
    },
    startSpeechSession(opts = {}) {
      speechSessionActive = true;
      speechAudioPlaying = true;
      speechCooldownTimer = 0;
      speechPauseTimer = 0;
      speechPausePunct = "";
      lipHasSignalThisSession = false;
      if (opts.contextStyle) speechContextStyle = String(opts.contextStyle);
      if (opts.expression) facialExpression = String(opts.expression);
      chatState = "talking";
    },
    endSpeechSession() {
      speechSessionActive = false;
      speechAudioPlaying = false;
      lipRmsLevel = 0;
      lipWordPulse = 0;
      speechPauseTimer = 0;
      speechPausePunct = "";
      speechCooldownTimer = 1.25;
      chatState = "idle";
    },
    feedLipAudio(rms, vowelHint = "mid") {
      const level = Math.max(0, Math.min(1, Number(rms) || 0));
      if (level > 0.01) {
        lipHasSignalThisSession = true;
        speechAudioPlaying = true;
        speechPauseTimer = 0;
      }
      lipRmsLevel = level;
      if (vowelHint === "round") lipWordWidth = 0.78;
      else if (vowelHint === "wide") lipWordWidth = 1.18;
      else if (vowelHint === "spread") lipWordWidth = 1.28;
    },
    attachAudioElement(audio, isActiveFn = null) {
      if (!audio) return () => {};
      let analyser = null;
      let samples = null;
      let pumpId = null;
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          if (!sharedLipAudioCtx) sharedLipAudioCtx = new AudioCtx();
          if (sharedLipAudioCtx.state === "suspended") {
            sharedLipAudioCtx.resume().catch(() => {});
          }
          const src = sharedLipAudioCtx.createMediaElementSource(audio);
          analyser = sharedLipAudioCtx.createAnalyser();
          analyser.fftSize = 128;
          src.connect(analyser);
          analyser.connect(sharedLipAudioCtx.destination);
          samples = new Uint8Array(analyser.fftSize);
        }
      } catch {
        analyser = null;
      }
      const pump = () => {
        const activeOk = typeof isActiveFn === "function" ? isActiveFn() : true;
        if (audio.paused || audio.ended || !activeOk) {
          window.seanAvatar?.feedLipAudio?.(0);
          return;
        }
        if (analyser && samples) {
          analyser.getByteTimeDomainData(samples);
          let sumSq = 0;
          for (let i = 0; i < samples.length; i += 1) {
            const centered = (samples[i] - 128) / 128;
            sumSq += centered * centered;
          }
          window.seanAvatar?.feedLipAudio?.(Math.sqrt(sumSq / samples.length));
        } else {
          window.seanAvatar?.feedLipAudio?.(0.28);
        }
        pumpId = requestAnimationFrame(pump);
      };
      audio.addEventListener("playing", () => {
        if (pumpId) cancelAnimationFrame(pumpId);
        pump();
      });
      return () => {
        if (pumpId) cancelAnimationFrame(pumpId);
        window.seanAvatar?.feedLipAudio?.(0);
      };
    },
    notifyWordSpoken(word, punctAfter = "") {
      lipHasSignalThisSession = true;
      speechSessionActive = true;
      speechAudioPlaying = true;
      const shape = classifyWordLipShape(word);
      lipWordPulse = shape.amp;
      lipWordWidth = shape.width;
      if (punctAfter) {
        speechPausePunct = punctAfter;
        speechPauseTimer = punctAfter === "," ? 0.22 : punctAfter === "?" ? 0.52 : 0.45;
      } else {
        speechPauseTimer = 0;
        speechPausePunct = "";
      }
    },
    setSpeechPause(punctChar = ".", keepSessionAlive = true) {
      speechAudioPlaying = false;
      lipRmsLevel = 0;
      lipWordPulse = 0;
      speechSessionActive = Boolean(keepSessionAlive);
      speechPausePunct = String(punctChar || ".");
      speechPauseTimer = speechPausePunct === "," ? 0.24 : speechPausePunct === "?" ? 0.56 : 0.48;
      if (!keepSessionAlive) {
        speechCooldownTimer = 1.25;
      }
    },
    setEmotionalSupport(active, mood = "neutral") {
      emotionalSupportActive = Boolean(active);
      if (emotionalSupportActive) {
        facialExpression = "concerned";
        speechContextStyle = "reassuring";
      } else if (mood === "excited") {
        facialExpression = "excited";
      } else {
        facialExpression = "neutral";
        speechContextStyle = "casual";
      }
    },
    setExpression(expr) {
      facialExpression = expr || "neutral";
    },
    setContextStyle(style) {
      speechContextStyle = style || "casual";
    },
    getBehaviourState() {
      return {
        behaviourState,
        chatState,
        emotionalSupportActive,
        speechSessionActive,
        speechAudioPlaying,
        speechPauseTimer: Number(speechPauseTimer.toFixed(2)),
        lipCurrentOpen: Number(lipCurrentOpen.toFixed(2)),
        supportOutfitBlend: Number(supportOutfitBlend.toFixed(2)),
      };
    },
    setTypingPause(paused) {
      typingPause = Boolean(paused);
    },
    setPaused(paused) {
      externalPaused = Boolean(paused);
      if (externalPaused) {
        stopLoop();
      } else if (mode !== "off") {
        startLoop();
      }
    },
    setEcoMode(enabled) {
      ecoMode = Boolean(enabled);
      targetFps = ecoMode ? Math.min(18, baseFps) : baseFps;
      renderer.setPixelRatio(
    ecoMode || isMobileTouch ? 1 : Math.min(window.devicePixelRatio || 1, 2)
  );
      if (isHero) resizeRendererToStage();
    },
    resize() {
      resizeRendererToStage();
    },
    setSceneOverlayHandler(fn) {
      sceneOverlayCallback = typeof fn === "function" ? fn : null;
    },
    resetRoom() {
      if (heroPhysics) heroPhysics.resetRoom();
    },
    resetCamera() {
      resetHeroCamera();
    },
    reloadAppearance() {
      return initAvatar();
    },
    wave(note) {
      waveTimer = 1.6;
      if (note) showBubble(note);
    },
    performActions(commands) {
      if (!Array.isArray(commands) || commands.length === 0) return;
      ensureAudio();
      if (mode === "off") {
        mode = "walk";
        localStorage.setItem(AVATAR_MODE_KEY, mode);
        updateModeButton();
        startLoop();
      }
      actionQueue.push(...commands);
      if (!activeCommand) {
        startNextQueuedCommand();
      }
    },
  };

  if (isHero) {
    const resetViewBtn = document.getElementById("hero-reset-view-btn");
    const resetRoomBtn = document.getElementById("hero-reset-room-btn");
    if (resetViewBtn) resetViewBtn.addEventListener("click", () => resetHeroCamera());
    if (resetRoomBtn) resetRoomBtn.addEventListener("click", () => heroPhysics?.resetRoom());
  }

  initAvatar();
})();
