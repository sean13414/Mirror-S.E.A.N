/* MIRROR 1.0 — Opt-In Local Camera Guide & Hand-Tracking Engine (Phase 4) */

(() => {
  const MEDIAPIPE_ESM_URL =
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
  const MEDIAPIPE_WASM_ROOT =
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
  const HAND_MODEL_URL =
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

  const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17],
  ];

  let videoEl = null;
  let canvasEl = null;
  let ctx2d = null;
  let offscreenCanvas = null;
  let offscreenCtx = null;
  let prevLuma = null;
  let mediaStream = null;
  let timerId = null;
  let activeInstrument = "guitar";
  let onFrameCb = null;
  let active = false;

  let handLandmarker = null;
  let landmarksLoading = false;
  let landmarksFailed = false;
  let capturingAttempt = false;
  let capture = null;

  function resetCapture() {
    capture = {
      frames: 0,
      brightnessSum: 0,
      handsDetectedFrames: 0,
      handsCountSum: 0,
      inGuideFrames: 0,
      frettingFrames: 0,
      leftFrames: 0,
      rightFrames: 0,
      strumMotionSamples: [],
      archSamples: [],
    };
  }

  async function initHandLandmarkerAsync() {
    if (handLandmarker || landmarksLoading || landmarksFailed) return;
    if (navigator.onLine === false) {
      landmarksFailed = true;
      return;
    }
    landmarksLoading = true;
    try {
      const vision = await import(MEDIAPIPE_ESM_URL);
      const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT);
      handLandmarker = await vision.HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: "CPU" },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.45,
        minHandPresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });
    } catch {
      landmarksFailed = true;
    } finally {
      landmarksLoading = false;
    }
  }

  function computeLumaAndMotion(w, h) {
    if (!offscreenCtx) {
      offscreenCanvas = document.createElement("canvas");
      offscreenCanvas.width = w;
      offscreenCanvas.height = h;
      offscreenCtx = offscreenCanvas.getContext("2d", { willReadFrequently: true });
    }
    offscreenCtx.drawImage(videoEl, 0, 0, w, h);
    const imgData = offscreenCtx.getImageData(0, 0, w, h).data;
    const nPixels = w * h;
    const curLuma = new Uint8Array(nPixels);
    let lumaSum = 0;
    let rightMotionSum = 0;
    let rightCount = 0;

    for (let i = 0; i < nPixels; i += 2) {
      const p = i * 4;
      const y = (imgData[p] * 77 + imgData[p + 1] * 150 + imgData[p + 2] * 29) >> 8;
      curLuma[i] = y;
      lumaSum += y;
      if (prevLuma && i % w >= w * 0.48) {
        rightMotionSum += Math.abs(y - prevLuma[i]);
        rightCount += 1;
      }
    }
    prevLuma = curLuma;

    const brightness = lumaSum / Math.max(1, nPixels / 2);
    const strumMotion = rightCount ? Math.min(1, rightMotionSum / (rightCount * 28)) : 0;
    let lightingQuality = "good";
    if (brightness < 42) lightingQuality = "too_dark";
    else if (brightness > 235) lightingQuality = "overexposed";
    return { brightness, lightingQuality, strumMotion };
  }

  function drawPositioningGuide(w, h) {
    if (!ctx2d) return;
    ctx2d.save();
    ctx2d.lineWidth = 1.6;
    ctx2d.setLineDash([6, 4]);
    ctx2d.font = "11px sans-serif";

    if (activeInstrument === "guitar") {
      // Mirrored selfie preview: left zone = Fretting neck, right zone = Strumming body
      ctx2d.strokeStyle = "rgba(53, 191, 255, 0.78)";
      ctx2d.strokeRect(w * 0.06, h * 0.14, w * 0.42, h * 0.72);
      ctx2d.fillStyle = "rgba(103, 232, 249, 0.9)";
      ctx2d.fillText("Fretting Hand Zone", w * 0.08, h * 0.11);

      ctx2d.strokeStyle = "rgba(137, 85, 255, 0.78)";
      ctx2d.strokeRect(w * 0.52, h * 0.22, w * 0.42, h * 0.64);
      ctx2d.fillStyle = "rgba(196, 181, 253, 0.9)";
      ctx2d.fillText("Strumming Zone", w * 0.54, h * 0.19);
    } else {
      ctx2d.strokeStyle = "rgba(53, 191, 255, 0.82)";
      ctx2d.strokeRect(w * 0.07, h * 0.22, w * 0.86, h * 0.66);
      ctx2d.fillStyle = "rgba(103, 232, 249, 0.92)";
      ctx2d.fillText("Piano Keys & Both Hands Zone", w * 0.09, h * 0.17);
    }
    ctx2d.restore();
  }

  function estimateFingerArch(landmarks) {
    // Compare distance between wrist(0)->fingertip(8,12) vs full finger chain length
    const wrist = landmarks[0];
    const mcp = landmarks[9];
    const tip = landmarks[12];
    if (!wrist || !mcp || !tip) return null;
    const dMcp = Math.hypot(mcp.x - wrist.x, mcp.y - wrist.y);
    const dTip = Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
    if (dMcp < 1e-4) return null;
    const extRatio = dTip / dMcp;
    // Gently arched fingertips sit around ~1.35-1.65 vs stiff straight ~1.9+
    return Number(Math.max(0, Math.min(1, 2.0 - extRatio)).toFixed(2));
  }

  function drawHandLandmarks(hands, w, h) {
    if (!ctx2d || !hands?.length) return;
    ctx2d.save();
    hands.forEach((lm) => {
      ctx2d.strokeStyle = "rgba(53, 191, 255, 0.85)";
      ctx2d.lineWidth = 1.6;
      HAND_CONNECTIONS.forEach(([a, b]) => {
        const pa = lm[a];
        const pb = lm[b];
        if (!pa || !pb) return;
        ctx2d.beginPath();
        ctx2d.moveTo((1 - pa.x) * w, pa.y * h);
        ctx2d.lineTo((1 - pb.x) * w, pb.y * h);
        ctx2d.stroke();
      });
      ctx2d.fillStyle = "#67e8f9";
      lm.forEach((pt) => {
        ctx2d.beginPath();
        ctx2d.arc((1 - pt.x) * w, pt.y * h, 2.3, 0, Math.PI * 2);
        ctx2d.fill();
      });
    });
    ctx2d.restore();
  }

  function stepVision() {
    if (!active || !videoEl || !canvasEl || !ctx2d || videoEl.readyState < 2) return;
    const w = canvasEl.width;
    const h = canvasEl.height;

    // Mirror preview horizontally so moving left/right feels natural like a mirror
    ctx2d.save();
    ctx2d.translate(w, 0);
    ctx2d.scale(-1, 1);
    ctx2d.drawImage(videoEl, 0, 0, w, h);
    ctx2d.restore();

    const { brightness, lightingQuality, strumMotion } = computeLumaAndMotion(160, 90);
    drawPositioningGuide(w, h);

    let hands = [];
    if (handLandmarker) {
      try {
        const res = handLandmarker.detectForVideo(videoEl, performance.now());
        hands = res?.landmarks || [];
      } catch {
        hands = [];
      }
    }
    drawHandLandmarks(hands, w, h);

    let inGuide = false;
    let leftVis = false;
    let rightVis = false;
    const arches = [];

    hands.forEach((lm) => {
      const wrist = lm[0];
      if (!wrist) return;
      const mx = 1 - wrist.x;
      if (mx >= 0.06 && mx <= 0.94 && wrist.y >= 0.12 && wrist.y <= 0.92) inGuide = true;
      if (mx < 0.5) leftVis = true;
      else rightVis = true;
      const arch = estimateFingerArch(lm);
      if (arch !== null) arches.push(arch);
    });

    if (capturingAttempt && capture) {
      capture.frames += 1;
      capture.brightnessSum += brightness;
      capture.strumMotionSamples.push(strumMotion);
      if (hands.length > 0) {
        capture.handsDetectedFrames += 1;
        capture.handsCountSum += hands.length;
      }
      if (inGuide) capture.inGuideFrames += 1;
      if (leftVis || (activeInstrument === "guitar" && hands.length > 0)) capture.frettingFrames += 1;
      if (leftVis) capture.leftFrames += 1;
      if (rightVis) capture.rightFrames += 1;
      arches.forEach((a) => capture.archSamples.push(a));
    }

    onFrameCb?.({
      active,
      brightness: Math.round(brightness),
      lightingQuality,
      landmarksAvailable: Boolean(handLandmarker),
      landmarksLoading,
      handsCount: hands.length,
      inGuide,
      strumMotion,
    });
  }

  async function enableCamera({ video, canvas, instrument, onFrame }) {
    videoEl = video;
    canvasEl = canvas;
    ctx2d = canvas?.getContext("2d") || null;
    activeInstrument = instrument === "piano" ? "piano" : "guitar";
    onFrameCb = onFrame || onFrameCb;

    if (active) return { ok: true };
    if (!navigator.mediaDevices?.getUserMedia) {
      return { ok: false, error: "Camera API is unavailable in this browser." };
    }

    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: "user" },
        audio: false,
      });
      videoEl.srcObject = mediaStream;
      await videoEl.play();
      prevLuma = null;
      active = true;
      initHandLandmarkerAsync();
      timerId = setInterval(stepVision, 150);
      return { ok: true };
    } catch (err) {
      disableCamera();
      const denied = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError";
      return {
        ok: false,
        error: denied
          ? "Camera permission was denied. Allow webcam access in browser settings to use visual posture hints."
          : `Could not open camera: ${err?.message || "device unavailable"}`,
      };
    }
  }

  function disableCamera() {
    active = false;
    capturingAttempt = false;
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    if (videoEl) {
      videoEl.srcObject = null;
    }
    if (ctx2d && canvasEl) {
      ctx2d.clearRect(0, 0, canvasEl.width, canvasEl.height);
    }
    prevLuma = null;
    onFrameCb?.({ active: false });
  }

  function startAttemptCapture() {
    resetCapture();
    capturingAttempt = true;
  }

  function finishAttemptCapture(lessonId) {
    capturingAttempt = false;
    if (!active || !capture || capture.frames === 0) {
      return { lesson_id: lessonId, camera_active: false };
    }
    const frames = Math.max(1, capture.frames);
    const brightness = Number((capture.brightnessSum / frames).toFixed(1));
    let lightingQuality = "good";
    if (brightness < 42) lightingQuality = "too_dark";
    else if (brightness > 235) lightingQuality = "overexposed";

    const handsRatio = Number((capture.handsDetectedFrames / frames).toFixed(2));
    const inGuideRatio = Number((capture.inGuideFrames / frames).toFixed(2));
    const strumMean = capture.strumMotionSamples.length
      ? Number(
          (
            capture.strumMotionSamples.reduce((a, b) => a + b, 0) /
            capture.strumMotionSamples.length
          ).toFixed(2)
        )
      : 0;
    const archMean = capture.archSamples.length
      ? Number(
          (capture.archSamples.reduce((a, b) => a + b, 0) / capture.archSamples.length).toFixed(2)
        )
      : null;

    const occlusion = Boolean(handLandmarker) && handsRatio < 0.25;
    const visualConf = handLandmarker
      ? Number(Math.max(0, Math.min(1, handsRatio * 0.65 + inGuideRatio * 0.35)).toFixed(2))
      : 0.25;

    return {
      lesson_id: lessonId,
      camera_active: true,
      landmarks_available: Boolean(handLandmarker),
      hands_detected_ratio: handsRatio,
      avg_hands_count: Number((capture.handsCountSum / frames).toFixed(2)),
      in_guide_ratio: inGuideRatio,
      brightness,
      lighting_quality: lightingQuality,
      fretting_hand_visible: capture.frettingFrames >= Math.max(1, frames * 0.25),
      strumming_motion_level: strumMean,
      finger_arch_ratio: archMean,
      left_hand_visible: capture.leftFrames >= Math.max(1, frames * 0.2),
      right_hand_visible: capture.rightFrames >= Math.max(1, frames * 0.2),
      occlusion_suspected: occlusion,
      visual_confidence: visualConf,
    };
  }

  window.seanMusicVision = {
    enableCamera,
    disableCamera,
    setInstrument(inst) {
      activeInstrument = inst === "piano" ? "piano" : "guitar";
    },
    isCameraActive: () => active,
    startAttemptCapture,
    finishAttemptCapture,
  };

  window.addEventListener("beforeunload", disableCamera);
})();
