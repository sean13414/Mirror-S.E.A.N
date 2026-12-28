/* MIRROR 1.0 — Local Web Audio Mic Engine (YIN Pitch, 24-Chord HPCP & Rhythm — Phase 3) */

(() => {
  const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const CHORD_TEMPLATES = [];
  for (let r = 0; r < 12; r += 1) {
    const rootName = NOTE_NAMES[r];
    CHORD_TEMPLATES.push([`${rootName} major`, r, (r + 4) % 12, (r + 7) % 12, (r + 3) % 12]);
    CHORD_TEMPLATES.push([`${rootName}m`, r, (r + 3) % 12, (r + 7) % 12, (r + 4) % 12]);
  }

  let audioCtx = null;
  let mediaStream = null;
  let sourceNode = null;
  let analyser = null;
  let timeBuf = null;
  let freqBuf = null;
  let pollTimer = null;
  let listenerCb = null;

  let active = false;
  let noiseFloorRms = 0.006;
  let prevRms = 0;
  let lastOnsetAt = 0;
  let smoothedChroma = new Float64Array(12);
  let capturingAttempt = false;
  let capture = null;

  function resetCapture() {
    smoothedChroma.fill(0);
    capture = {
      startedAt: performance.now(),
      peakRms: 0,
      snrSamples: [],
      claritySamples: [],
      chromaEnergy: new Float64Array(12),
      noteCounts: {},
      centsSamples: [],
      onsets: [],
      activeFrames: 0,
      buzzFrames: 0,
    };
  }

  function freqToNoteInfo(freq) {
    if (!Number.isFinite(freq) || freq < 55 || freq > 2200) return null;
    const exactMidi = 69 + 12 * Math.log2(freq / 440);
    const midi = Math.round(exactMidi);
    const cents = Math.round((exactMidi - midi) * 100);
    const octave = Math.floor(midi / 12) - 1;
    const pitchClass = NOTE_NAMES[((midi % 12) + 12) % 12];
    return { midi, pitchClass, noteName: `${pitchClass}${octave}`, cents };
  }

  function detectPitchYIN(buf, sampleRate) {
    const winStart = Math.max(0, buf.length - 4096);
    const len = buf.length - winStart;
    let sumSq = 0;
    for (let i = winStart; i < buf.length; i += 1) sumSq += buf[i] * buf[i];
    const rms = Math.sqrt(sumSq / Math.max(1, len));
    if (rms < Math.max(0.007, noiseFloorRms * 1.4)) {
      return { rms, freq: null, clarity: 0 };
    }

    const minLag = Math.max(4, Math.floor(sampleRate / 1050));
    const maxLag = Math.min(Math.floor(len / 2) - 2, Math.floor(sampleRate / 70));
    if (maxLag <= minLag + 2) return { rms, freq: null, clarity: 0 };

    const cmndf = new Float32Array(maxLag + 2);
    cmndf[0] = 1;
    let runningSum = 0;
    const compareN = Math.min(2048, len - maxLag - 1);

    for (let lag = 1; lag <= maxLag + 1; lag += 1) {
      let diff = 0;
      for (let i = 0; i < compareN; i += 2) {
        const d = buf[winStart + i] - buf[winStart + i + lag];
        diff += d * d;
      }
      runningSum += diff;
      cmndf[lag] = runningSum > 1e-9 ? (diff * lag) / runningSum : 1;
    }

    let bestLag = -1;
    for (let lag = minLag; lag <= maxLag; lag += 1) {
      if (cmndf[lag] < 0.18) {
        while (lag + 1 <= maxLag && cmndf[lag + 1] < cmndf[lag]) {
          lag += 1;
        }
        bestLag = lag;
        break;
      }
    }

    if (bestLag === -1) {
      let minVal = 1;
      for (let lag = minLag; lag <= maxLag; lag += 1) {
        if (cmndf[lag] < minVal) {
          minVal = cmndf[lag];
          bestLag = lag;
        }
      }
      if (minVal > 0.36 || bestLag <= 0) {
        return { rms, freq: null, clarity: Math.max(0, 1 - minVal) };
      }
    }

    const s0 = cmndf[Math.max(1, bestLag - 1)];
    const s1 = cmndf[bestLag];
    const s2 = cmndf[Math.min(maxLag, bestLag + 1)];
    const denom = s0 - 2 * s1 + s2;
    const shift = Math.abs(denom) > 1e-8 ? Math.max(-0.5, Math.min(0.5, (s0 - s2) / (2 * denom))) : 0;
    const refinedLag = bestLag + shift;
    const clarity = Math.max(0, Math.min(1, 1 - s1));
    return { rms, freq: sampleRate / refinedLag, clarity };
  }

  function scoreBestChord(chromaVec, bassPc) {
    let normSq = 0;
    for (let i = 0; i < 12; i += 1) normSq += chromaVec[i] * chromaVec[i];
    const norm = Math.sqrt(normSq);
    if (norm < 1e-8) return { bestChord: null, chordConfidence: 0 };

    const unit = new Float64Array(12);
    for (let i = 0; i < 12; i += 1) unit[i] = chromaVec[i] / norm;

    let bestChord = null;
    let bestScore = 0;
    const bassIdx = bassPc ? NOTE_NAMES.indexOf(bassPc) : -1;

    for (let i = 0; i < CHORD_TEMPLATES.length; i += 1) {
      const [name, r, t3, f5, clash] = CHORD_TEMPLATES[i];
      // Require root, 3rd, and 5th so a single open string (e.g. E2) never mimics a chord
      if (unit[r] < 0.26 || unit[t3] < 0.16 || unit[f5] < 0.16) continue;

      let score = unit[r] * 1.0 + unit[t3] * 0.92 + unit[f5] * 0.78 - unit[clash] * 0.48;
      if (bassIdx === r) score += 0.22;
      if (score > bestScore) {
        bestScore = score;
        bestChord = name;
      }
    }

    if (unit[0] >= 0.22 && unit[4] >= 0.15 && unit[7] >= 0.15 && unit[11] >= 0.16) {
      let cmaj7Score = unit[0] + unit[4] * 0.85 + unit[7] * 0.75 + unit[11] * 0.7;
      if (bassIdx === 0) cmaj7Score += 0.2;
      if (cmaj7Score > bestScore) {
        bestScore = cmaj7Score;
        bestChord = "Cmaj7";
      }
    }

    if (!bestChord) return { bestChord: null, chordConfidence: 0 };
    return {
      bestChord,
      chordConfidence: Number(Math.max(0, Math.min(1, bestScore / 2.2)).toFixed(2)),
    };
  }

  function extractPolyphonicChroma(specDb, sampleRate, fftSize, monoFreq = null, monoClarity = 0, rmsActive = false) {
    const binHz = sampleRate / fftSize;
    const minBin = Math.max(3, Math.floor(70 / binHz));
    const maxBin = Math.min(specDb.length - 3, Math.ceil(1650 / binHz));

    // Convert dB -> compressed linear magnitude sqrt(10^(dB/20)) so quiet chord 3rds (e.g. G#3 in E major) stay clear
    const compVals = new Float64Array(maxBin - minBin + 1);
    let maxComp = 0;
    for (let b = minBin; b <= maxBin; b += 1) {
      const db = Math.max(-110, specDb[b]);
      const c = 10 ** (db / 40);
      compVals[b - minBin] = c;
      if (c > maxComp) maxComp = c;
    }

    const sortedCopy = Float64Array.from(compVals).sort();
    const medianComp = sortedCopy[Math.floor(sortedCopy.length * 0.5)] || 0;
    const noiseFloorComp = Math.max(maxComp * 0.14, medianComp * 2.1, 0.008);

    const instant = new Float64Array(12);
    let highPeakCount = 0;

    if (rmsActive && maxComp > noiseFloorComp * 1.15) {
      for (let b = minBin + 1; b <= maxBin - 1; b += 1) {
        const idx = b - minBin;
        const val = compVals[idx];
        if (val >= noiseFloorComp && val >= compVals[idx - 1] && val >= compVals[idx + 1]) {
          // Quadratic interpolation in compressed-magnitude space for clean sub-bin tuning
          const a = compVals[idx - 1];
          const g = compVals[idx + 1];
          const denom = a - 2 * val + g;
          const shift = Math.abs(denom) > 1e-9 ? Math.max(-0.5, Math.min(0.5, 0.5 * ((a - g) / denom))) : 0;
          const freq = (b + shift) * binHz;
          const exactMidi = 69 + 12 * Math.log2(freq / 440);
          const nearMidi = Math.round(exactMidi);
          const pcIdx = ((nearMidi % 12) + 12) % 12;
          const distPenalty = Math.max(0.25, 1 - Math.abs(exactMidi - nearMidi) * 1.35);
          instant[pcIdx] += (val / maxComp) * distPenalty;
          if (freq > 950) highPeakCount += 1;
        }
      }
    }

    const monoInfo = monoFreq && monoClarity >= 0.58 ? freqToNoteInfo(monoFreq) : null;
    if (rmsActive && monoInfo) {
      const mIdx = NOTE_NAMES.indexOf(monoInfo.pitchClass);
      if (mIdx >= 0) instant[mIdx] = Math.max(instant[mIdx], 0.9);
    }

    // 250ms temporal strum EMA so fast staggered bass->treble strums merge naturally without lag
    for (let i = 0; i < 12; i += 1) {
      smoothedChroma[i] = rmsActive
        ? smoothedChroma[i] * 0.55 + instant[i] * 0.45
        : smoothedChroma[i] * 0.45;
    }

    let normSq = 0;
    for (let i = 0; i < 12; i += 1) normSq += smoothedChroma[i] * smoothedChroma[i];
    const norm = Math.sqrt(normSq);
    if (norm < 1e-4) {
      return { pitchClasses: [], chromaSnapshot: instant, bestChord: null, chordConfidence: 0, suspectedBuzz: false };
    }

    const activePcs = [];
    for (let i = 0; i < 12; i += 1) {
      const u = smoothedChroma[i] / norm;
      if (u >= 0.18) activePcs.push([NOTE_NAMES[i], u]);
    }
    activePcs.sort((a, b) => b[1] - a[1]);
    const topPcs = activePcs.slice(0, 5).map(([pc]) => pc);

    const isSingleString = monoClarity >= 0.86 && topPcs.length <= 2;
    const matched = isSingleString
      ? { bestChord: null, chordConfidence: 0 }
      : scoreBestChord(smoothedChroma, monoInfo?.pitchClass || topPcs[0] || null);

    return {
      pitchClasses: topPcs,
      chromaSnapshot: instant,
      bestChord: matched.bestChord,
      chordConfidence: matched.chordConfidence,
      suspectedBuzz: highPeakCount >= 9 && topPcs.length >= 4,
    };
  }

  function stepAnalysis() {
    if (!active || !analyser || !audioCtx) return;
    analyser.getFloatTimeDomainData(timeBuf);
    analyser.getFloatFrequencyData(freqBuf);

    const mono = detectPitchYIN(timeBuf, audioCtx.sampleRate);
    const rms = mono.rms;

    if (rms < noiseFloorRms * 1.4 && rms > 0.0005) {
      noiseFloorRms = noiseFloorRms * 0.92 + rms * 0.08;
    }

    const snrDb = 20 * Math.log10(Math.max(rms, 1e-6) / Math.max(noiseFloorRms, 1e-4));
    const noteInfo = mono.freq ? freqToNoteInfo(mono.freq) : null;
    const nowMs = performance.now();
    const gate = Math.max(0.012, noiseFloorRms * 2.1);
    const rmsActive = rms >= gate * 0.8;

    const chroma = extractPolyphonicChroma(
      freqBuf,
      audioCtx.sampleRate,
      analyser.fftSize,
      mono.freq,
      mono.clarity,
      rmsActive
    );

    const isOnset = rms > gate && rms > prevRms * 1.35 && nowMs - lastOnsetAt > 140;
    if (isOnset) lastOnsetAt = nowMs;
    prevRms = rms;

    if (capturingAttempt && capture) {
      if (rms > capture.peakRms) capture.peakRms = rms;
      if (rmsActive) {
        capture.activeFrames += 1;
        capture.snrSamples.push(snrDb);
        if (mono.clarity > 0) capture.claritySamples.push(mono.clarity);
        if (noteInfo) {
          capture.noteCounts[noteInfo.noteName] = (capture.noteCounts[noteInfo.noteName] || 0) + 1;
          capture.centsSamples.push(noteInfo.cents);
        }
        for (let i = 0; i < 12; i += 1) {
          capture.chromaEnergy[i] += chroma.chromaSnapshot[i];
        }
        if (chroma.suspectedBuzz) capture.buzzFrames += 1;
      }
      if (isOnset) capture.onsets.push(nowMs);
    }

    listenerCb?.({
      active,
      rms,
      snrDb,
      noteName: noteInfo?.noteName || null,
      cents: noteInfo?.cents ?? null,
      clarity: mono.clarity,
      pitchClasses: chroma.pitchClasses,
      bestChord: chroma.bestChord,
      isOnset,
    });
  }

  async function enableMic(onFrame) {
    listenerCb = onFrame || listenerCb;
    if (active) return { ok: true };
    if (!navigator.mediaDevices?.getUserMedia) {
      return { ok: false, error: "Microphone API is unavailable in this browser." };
    }

    try {
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
      } catch {
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
      if (audioCtx.state === "suspended") await audioCtx.resume();

      sourceNode = audioCtx.createMediaStreamSource(mediaStream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 16384;
      analyser.smoothingTimeConstant = 0.42;
      sourceNode.connect(analyser);

      timeBuf = new Float32Array(analyser.fftSize);
      freqBuf = new Float32Array(analyser.frequencyBinCount);
      noiseFloorRms = 0.006;
      prevRms = 0;
      active = true;

      pollTimer = setInterval(stepAnalysis, 50);
      return { ok: true };
    } catch (err) {
      disableMic();
      const denied = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError";
      return {
        ok: false,
        error: denied
          ? "Mic permission was denied. Allow microphone access in browser settings to practise with audio."
          : `Could not open microphone: ${err?.message || "device unavailable"}`,
      };
    }
  }

  function disableMic() {
    active = false;
    capturingAttempt = false;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    try {
      sourceNode?.disconnect();
    } catch {
      // Ignore already disconnected node
    }
    sourceNode = null;
    analyser = null;
    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop());
      mediaStream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    listenerCb?.({ active: false, rms: 0, snrDb: 0, pitchClasses: [] });
  }

  function startAttemptCapture() {
    resetCapture();
    capturingAttempt = true;
  }

  function finishAttemptCapture(lessonId) {
    capturingAttempt = false;
    if (!active || !capture) {
      return { lesson_id: lessonId, mic_active: false };
    }

    const durationMs = Math.max(0, performance.now() - capture.startedAt);
    const meanSnr = capture.snrSamples.length
      ? capture.snrSamples.reduce((a, b) => a + b, 0) / capture.snrSamples.length
      : 0;
    const meanClarity = capture.claritySamples.length
      ? capture.claritySamples.reduce((a, b) => a + b, 0) / capture.claritySamples.length
      : 0;

    let capNormSq = 0;
    for (let i = 0; i < 12; i += 1) capNormSq += capture.chromaEnergy[i] * capture.chromaEnergy[i];
    const capNorm = Math.sqrt(capNormSq);

    const rankedPcs = [];
    if (capNorm > 1e-4) {
      for (let i = 0; i < 12; i += 1) {
        const u = capture.chromaEnergy[i] / capNorm;
        if (u >= 0.18) rankedPcs.push([NOTE_NAMES[i], u]);
      }
      rankedPcs.sort((a, b) => b[1] - a[1]);
    }
    const sortedPcs = rankedPcs.slice(0, 5).map(([pc]) => pc);

    const dominantNotes = Object.entries(capture.noteCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([note]) => note);

    let avgCents = null;
    if (capture.centsSamples.length) {
      const sorted = [...capture.centsSamples].sort((a, b) => a - b);
      avgCents = sorted[Math.floor(sorted.length / 2)];
    }

    let rhythmConsistency = null;
    if (capture.onsets.length >= 3) {
      const gaps = [];
      for (let i = 1; i < capture.onsets.length; i += 1) {
        gaps.push(capture.onsets[i] - capture.onsets[i - 1]);
      }
      const meanGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      if (meanGap > 60) {
        const variance = gaps.reduce((acc, g) => acc + (g - meanGap) ** 2, 0) / gaps.length;
        const cv = Math.sqrt(variance) / meanGap;
        rhythmConsistency = Number(Math.max(0, Math.min(1, 1 - cv)).toFixed(2));
      }
    }

    const bassPc = dominantNotes[0] ? dominantNotes[0].replace(/-?\d+$/, "") : sortedPcs[0] || null;
    const chordMatch = scoreBestChord(capture.chromaEnergy, bassPc);
    const detectedChord = chordMatch.bestChord;
    const chordConfidence = chordMatch.chordConfidence;

    const polyConfidence = sortedPcs.length >= 2 && capture.activeFrames >= 4 ? 0.65 : 0;
    const clarityConfidence = Number(
      Math.max(0, Math.min(1, Math.max(meanClarity, polyConfidence))).toFixed(2)
    );

    const avgDurMs =
      capture.onsets.length > 0
        ? Math.round((capture.activeFrames * 50) / capture.onsets.length)
        : Math.round(capture.activeFrames * 50);

    return {
      lesson_id: lessonId,
      mic_active: true,
      duration_ms: Math.round(durationMs),
      peak_rms: Number(capture.peakRms.toFixed(4)),
      mean_snr_db: Number(meanSnr.toFixed(1)),
      clarity_confidence: clarityConfidence,
      detected_pitch_classes: sortedPcs,
      dominant_notes: dominantNotes,
      detected_chord: detectedChord,
      chord_confidence: Number(chordConfidence.toFixed(2)),
      avg_cents_offset: avgCents,
      onset_count: capture.onsets.length,
      rhythm_consistency: rhythmConsistency,
      avg_note_duration_ms: avgDurMs,
      suspected_noise_or_buzz: capture.buzzFrames > Math.max(4, capture.activeFrames * 0.45),
    };
  }

  window.seanMusicAudio = {
    enableMic,
    disableMic,
    isMicActive: () => active,
    startAttemptCapture,
    finishAttemptCapture,
  };

  window.addEventListener("beforeunload", disableMic);
})();
