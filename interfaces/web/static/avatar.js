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
  renderer.setClearColor(0x000000, 0);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, STAGE_W / STAGE_H, 0.1, 30);
  camera.position.set(0, 1.12, isHero ? 2.95 : 3.45);
  camera.lookAt(0, isHero ? 0.98 : 1.05, 0);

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

  // Warm 3-point human lighting
  const hemiLight = new THREE.HemisphereLight(0xfffbeb, 0x1e293b, 0.88);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff7ed, 0.95);
  keyLight.position.set(2.8, 5.2, 4.4);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.35);
  fillLight.position.set(-3.2, 2.2, 2.8);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.38);
  rimLight.position.set(-2.0, 3.5, -3.5);
  scene.add(rimLight);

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
    const laptopProp = new THREE.Group();
    const laptopBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.30, 0.015, 0.21),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.3 })
    );
    const laptopLid = new THREE.Mesh(
      new THREE.BoxGeometry(0.30, 0.19, 0.012),
      new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.6, roughness: 0.35 })
    );
    laptopLid.position.set(0, 0.095, -0.10);
    laptopLid.rotation.x = -0.24;
    const laptopGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.27, 0.16),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    laptopGlow.position.set(0, 0.095, -0.092);
    laptopGlow.rotation.x = -0.24;
    laptopProp.add(laptopBase, laptopLid, laptopGlow);
    laptopProp.position.set(0, -0.43, 0.29);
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

    // Soft ground shadow
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.36, 24),
      new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.32 })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.01;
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
        root.position.x = 0;
        root.position.y = 0;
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

    // Preserve seated/standing posture cleanly during speaking & punctuation pauses!
    const holdCurrentPosture =
      behaviourState === "SPEAKING" ||
      behaviourState === "EXPLAINING" ||
      behaviourState === "SPEECH_PAUSE";

    const isSeatedActivity =
      !isDragging &&
      !forceStandForAction &&
      (emotionalSupportActive ||
        activeName === "sleep" ||
        activeName === "show_code" ||
        activeName === "coffee_break" ||
        (holdCurrentPosture
          ? sitBlend > 0.5
          : activity === "sitting_idle" ||
            activity === "working_laptop" ||
            activity === "reading_book"));

    // Emotional Support Outfit & Soft Cushion Smooth Transition
    supportOutfitBlend = lerp(supportOutfitBlend, emotionalSupportActive ? 1 : 0, dt * 3.8);
    applyOutfitMode(supportOutfitBlend >= 0.45);

    const showOfficeChair = isSeatedActivity && supportOutfitBlend < 0.35;
    const showSupportCushion = isSeatedActivity && supportOutfitBlend >= 0.35;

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
    chairGroup.visible = chairVisible;
    if (chairVisible) {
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
    let targetYaw = 0.16;
    if (
      isDragging ||
      isSpeakingOrPaused ||
      emotionalSupportActive ||
      chatState === "listening" ||
      chatState === "thinking" ||
      waveTimer > 0 ||
      (isOverlay && (typingPause || hoverPause)) ||
      (activeCommand && activeName !== "walk")
    ) {
      targetYaw = 0.06;
    } else if (isSeatedActivity) {
      targetYaw = 0.22;
    } else if (activity === "walking" && mode === "walk" && !pinnedCustomSpot) {
      targetYaw = walkDir > 0 ? 1.15 : -1.15;
    }
    facingYaw = lerp(facingYaw, targetYaw, dt * 5.5);
    if (activeName !== "spin") {
      root.rotation.y = facingYaw;
    }

    // Props visibility (work props hide during speech & emotional support)
    const showLaptop =
      !activeCommand &&
      !isSpeakingOrPaused &&
      !emotionalSupportActive &&
      sitBlend > 0.7 &&
      activity === "working_laptop" &&
      chatState === "idle" &&
      waveTimer === 0;
    const showBook =
      !activeCommand &&
      !isSpeakingOrPaused &&
      !emotionalSupportActive &&
      sitBlend > 0.7 &&
      activity === "reading_book" &&
      chatState === "idle" &&
      waveTimer === 0;
    parts.laptopProp.visible = showLaptop;
    parts.bookProp.visible = showBook;

    // Layer 1: Continuous Chest & Shoulder Breathing + Subtle Weight Shift
    const breathAmp = emotionalSupportActive ? 0.017 : 0.014;
    parts.torsoGroup.scale.y = 1 + breathWave * breathAmp;
    parts.torsoGroup.scale.z = 1 + breathWave * (breathAmp * 1.15);
    parts.leftArm.shoulder.position.y = 0.255 + breathWave * 0.0055;
    parts.rightArm.shoulder.position.y = 0.255 + breathWave * 0.0055;

    const isActivelyWalking =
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
      waveTimer === 0;

    const walkBob = isActivelyWalking ? Math.abs(Math.sin(animClock * 6.4)) * 0.04 : breathWave * 0.006;
    const seatedDrop = emotionalSupportActive ? (usingCustomGlb ? -0.40 : -0.31) : usingCustomGlb ? -0.36 : -0.27;
    bodyGroup.position.y = lerp(walkBob, seatedDrop, sitBlend);
    bodyGroup.position.z = lerp(0, 0.03, sitBlend);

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
      root.position.x = 0;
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
      } else if (activeName === "swim_pool") {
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
      }

      renderFrame();
      return;
    }

    hideAllContextualProps();
    root.position.x = lerp(root.position.x, 0, dt * 8);
    root.position.y = 0;
    root.rotation.x = 0;

    // Legs animation
    if (isDragging) {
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
      !pinnedCustomSpot &&
      mode === "walk" &&
      activity === "walking" &&
      chatState === "idle" &&
      waveTimer === 0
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

    if (isDragging) {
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
      torsoX = 0.12;
      lShX = -0.78;
      rShX = -0.78;
      lShZ = -0.06;
      rShZ = 0.06;
      lElX = -0.72 + Math.sin(animClock * 16) * 0.09;
      rElX = -0.72 + Math.cos(animClock * 17) * 0.09;
      headX = 0.18;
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

    // Smoothly blend all joints (zero snapping or jitter)
    const blendRate = dt * 7.5;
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

  hitbox.addEventListener("pointerdown", (event) => {
    ensureAudio();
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

    if (!isDragging || isHero) return;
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
    () => {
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
    { passive: true }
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
          bodyGroup.add(model);

          const matWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
          const { laptopProp, bookProp } = createWorkProps(bodyGroup, matWhite);
          laptopProp.position.set(0, 0.96, 0.38);
          bookProp.position.set(0, 1.18, 0.38);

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
    if (isHero) {
      resizeRendererToStage();
      if (mode === "walk") activity = "sitting_idle";
      waveTimer = 1.6;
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
      return;
    }
    if (cmd.action === "work_laptop") {
      activity = "working_laptop";
      activityTimer = 14;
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

  initAvatar();
})();
