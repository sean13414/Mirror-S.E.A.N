/* MIRROR 1.0 — Interactive Guitar/Piano SVG Diagrams & Web Audio Synth (Phase 2) */

(() => {
  const NOTE_SEMITONES = {
    C: 0,
    "C#": 1,
    Db: 1,
    D: 2,
    "D#": 3,
    Eb: 3,
    E: 4,
    F: 5,
    "F#": 6,
    Gb: 6,
    G: 7,
    "G#": 8,
    Ab: 8,
    A: 9,
    "A#": 10,
    Bb: 10,
    B: 11,
  };
  const SEMITONE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const GUITAR_OPEN_MIDI = [40, 45, 50, 55, 59, 64]; // E2, A2, D3, G3, B3, E4
  const GUITAR_STRING_NAMES = ["6th E", "5th A", "4th D", "3rd G", "2nd B", "1st e"];

  const SAMPLE_NOTES = {
    "guitar-acoustic": [
      [40, "E2"], [43, "G2"], [45, "A2"], [47, "B2"], [48, "C3"],
      [50, "D3"], [52, "E3"], [55, "G3"], [57, "A3"], [59, "B3"],
      [62, "D4"], [64, "E4"], [67, "G4"], [69, "A4"], [72, "C5"],
    ],
    "guitar-electric": [
      [40, "E2"], [42, "Fs2"], [45, "A2"], [48, "C3"], [51, "Ds3"],
      [54, "Fs3"], [57, "A3"], [60, "C4"], [63, "Ds4"], [66, "Fs4"],
      [69, "A4"], [72, "C5"],
    ],
    piano: [
      [48, "C3"], [51, "Ds3"], [54, "Fs3"], [57, "A3"],
      [60, "C4"], [63, "Ds4"], [66, "Fs4"], [69, "A4"],
      [72, "C5"], [75, "Ds5"], [78, "Fs5"], [81, "A5"], [84, "C6"],
    ],
  };

  let audioCtx = null;
  let masterBus = null;
  let demoTimers = [];
  let demoSessionToken = 0;
  let guitarTone = localStorage.getItem("mirror_guitar_tone") === "electric" ? "electric" : "acoustic";
  const decodedSamples = { "guitar-acoustic": {}, "guitar-electric": {}, piano: {} };
  const bankLoadPromises = {};

  function ensureAudioCtx() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
      const comp = audioCtx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.16;

      const outGain = audioCtx.createGain();
      outGain.gain.value = 0.88;
      comp.connect(outGain);
      outGain.connect(audioCtx.destination);
      masterBus = comp;
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function noteNameToMidi(name) {
    const cleaned = String(name || "").trim();
    const m = cleaned.match(/^([A-Ga-g])([#b]?)(-?\d)?$/);
    if (!m) return null;
    const base = m[1].toUpperCase() + (m[2] || "");
    const semi = NOTE_SEMITONES[base];
    if (semi === undefined) return null;
    const octave = m[3] !== undefined ? Number(m[3]) : 4;
    return (octave + 1) * 12 + semi;
  }

  function midiToName(midi) {
    const octave = Math.floor(midi / 12) - 1;
    return `${SEMITONE_NAMES[((midi % 12) + 12) % 12]}${octave}`;
  }

  function midiToFreq(midi) {
    return 440 * 2 ** ((midi - 69) / 12);
  }

  function playKarplusStrongGuitar(ctx, freq, durationSec) {
    const sr = ctx.sampleRate;
    const isElectric = guitarTone === "electric";
    const totalSamples = Math.max(1024, Math.floor(sr * (durationSec + 0.4)));
    const buffer = ctx.createBuffer(1, totalSamples, sr);
    const data = buffer.getChannelData(0);

    const period = Math.max(2, sr / freq);
    const delayLen = Math.floor(period);
    const delayLine = new Float32Array(delayLen);

    // Acoustic gets soft, smoothed nylon/wooden pluck impulse; electric keeps crisp pick attack
    let smoothNoise = 0;
    for (let i = 0; i < delayLen; i += 1) {
      const raw = Math.random() * 2 - 1;
      smoothNoise = smoothNoise * (isElectric ? 0.25 : 0.72) + raw * (isElectric ? 0.75 : 0.28);
      const tri = 1 - Math.abs((2 * i) / delayLen - 1) * 2;
      delayLine[i] = isElectric ? smoothNoise * 0.8 + tri * 0.2 : smoothNoise * 0.55 + tri * 0.45;
    }
    if (!isElectric) {
      // Extra pre-smoothing passes remove metallic electric harmonics on acoustic wood strings
      for (let pass = 0; pass < 2; pass += 1) {
        for (let i = 1; i < delayLen; i += 1) {
          delayLine[i] = 0.5 * (delayLine[i] + delayLine[i - 1]);
        }
      }
    }

    const damping = Math.min(
      0.9985,
      Math.max(0.985, 0.06 ** (1 / (Math.max(1.2, durationSec) * freq)))
    );
    let ptr = 0;
    let prev = 0;
    for (let i = 0; i < totalSamples; i += 1) {
      const curr = delayLine[ptr];
      const filtered = damping * 0.5 * (curr + prev);
      delayLine[ptr] = filtered;
      prev = curr;
      data[i] = filtered;
      ptr = (ptr + 1) % delayLen;
    }

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const bodyEq = ctx.createBiquadFilter();
    bodyEq.type = "peaking";
    bodyEq.frequency.setValueAtTime(isElectric ? 950 : 125, now);
    bodyEq.Q.setValueAtTime(isElectric ? 1.1 : 1.3, now);
    bodyEq.gain.setValueAtTime(isElectric ? 2.4 : 4.5, now);

    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = "lowpass";
    if (isElectric) {
      toneFilter.frequency.setValueAtTime(Math.min(5200, Math.max(1800, freq * 9)), now);
    } else {
      toneFilter.frequency.setValueAtTime(Math.min(2600, Math.max(950, freq * 5.2)), now);
      toneFilter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 2.1), now + 0.55);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isElectric ? 0.36 : 0.48, now + (isElectric ? 0.005 : 0.011));
    gain.gain.setValueAtTime(isElectric ? 0.36 : 0.46, now + Math.max(0.12, durationSec * 0.55));
    gain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec + 0.34);

    src.connect(bodyEq);
    bodyEq.connect(toneFilter);
    toneFilter.connect(gain);
    gain.connect(masterBus || ctx.destination);
    src.start(now);
    src.stop(now + durationSec + 0.4);
  }

  function playAcousticPiano(ctx, freq, durationSec) {
    const now = ctx.currentTime;
    const outGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    // Bright hammer strike settles rapidly into warm string sustain
    filter.frequency.setValueAtTime(Math.min(6200, Math.max(1800, freq * 10)), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(550, freq * 2.8), now + 0.38);

    outGain.gain.setValueAtTime(0.001, now);
    outGain.gain.linearRampToValueAtTime(0.34, now + 0.007);
    outGain.gain.exponentialRampToValueAtTime(0.08, now + Math.max(0.25, durationSec * 0.45));
    outGain.gain.exponentialRampToValueAtTime(0.0007, now + durationSec + 0.35);

    filter.connect(outGain);
    outGain.connect(masterBus || ctx.destination);

    // Weighted harmonic partials + tiny detuned unison string feel
    const partials = [
      { mult: 1.0, amp: 1.0, type: "sine", detune: 0, stop: durationSec + 0.35 },
      { mult: 1.0, amp: 0.36, type: "sine", detune: 3.5, stop: durationSec + 0.25 },
      { mult: 2.0, amp: 0.42, type: "sine", detune: -1.5, stop: durationSec * 0.72 + 0.15 },
      { mult: 3.0, amp: 0.18, type: "sine", detune: 2.0, stop: durationSec * 0.45 + 0.1 },
      { mult: 4.0, amp: 0.08, type: "triangle", detune: 0, stop: Math.min(0.38, durationSec * 0.3) },
    ];

    partials.forEach((p) => {
      if (freq * p.mult > 11000) return;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = p.type;
      osc.frequency.setValueAtTime(freq * p.mult, now);
      if (p.detune) osc.detune.setValueAtTime(p.detune, now);
      g.gain.setValueAtTime(p.amp, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + p.stop);
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      osc.stop(now + p.stop + 0.02);
    });

    // Subtle soft felt hammer thump (~14 ms)
    const thumpLen = Math.floor(ctx.sampleRate * 0.018);
    const thumpBuf = ctx.createBuffer(1, thumpLen, ctx.sampleRate);
    const td = thumpBuf.getChannelData(0);
    for (let i = 0; i < thumpLen; i += 1) {
      td[i] = (Math.random() * 2 - 1) * (1 - i / thumpLen);
    }
    const thump = ctx.createBufferSource();
    thump.buffer = thumpBuf;
    const thumpFilter = ctx.createBiquadFilter();
    thumpFilter.type = "bandpass";
    thumpFilter.frequency.setValueAtTime(380, now);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.075, now);
    thump.connect(thumpFilter);
    thumpFilter.connect(thumpGain);
    thumpGain.connect(masterBus || ctx.destination);
    thump.start(now);
  }

  function getBankKey(instrument = "piano") {
    if (instrument !== "guitar") return "piano";
    return guitarTone === "electric" ? "guitar-electric" : "guitar-acoustic";
  }

  function ensureSampleBank(bankKey) {
    if (bankLoadPromises[bankKey]) return bankLoadPromises[bankKey];
    const entries = SAMPLE_NOTES[bankKey] || [];
    const ctx = ensureAudioCtx();
    if (!ctx || !entries.length) return Promise.resolve(false);

    bankLoadPromises[bankKey] = Promise.all(
      entries.map(async ([midi, fileStem]) => {
        try {
          const res = await fetch(`./static/samples/${bankKey}/${fileStem}.mp3`);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const buf = await ctx.decodeAudioData(arr);
          decodedSamples[bankKey][midi] = buf;
        } catch {
          // Keep graceful synthesis fallback if a sample fails offline
        }
      })
    ).then(() => Object.keys(decodedSamples[bankKey]).length > 0);
    return bankLoadPromises[bankKey];
  }

  function playSampledNote(ctx, bankKey, midi, durationSec) {
    const bank = decodedSamples[bankKey];
    if (!bank) return false;
    const keys = Object.keys(bank);
    if (!keys.length) return false;

    let bestMidi = Number(keys[0]);
    let bestDist = Math.abs(midi - bestMidi);
    for (let i = 1; i < keys.length; i += 1) {
      const m = Number(keys[i]);
      const d = Math.abs(midi - m);
      if (d < bestDist) {
        bestDist = d;
        bestMidi = m;
      }
    }

    const buffer = bank[bestMidi];
    if (!buffer) return false;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(2 ** ((midi - bestMidi) / 12), now);

    const holdSec = Math.max(1.2, durationSec);
    const tailSec = bankKey === "piano" ? 0.45 : 0.65;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.85, now + 0.006);
    gain.gain.setValueAtTime(0.85, now + Math.max(0.4, holdSec * 0.72));
    gain.gain.exponentialRampToValueAtTime(0.0008, now + holdSec + tailSec);

    src.connect(gain);
    gain.connect(masterBus || ctx.destination);
    src.start(now);
    src.stop(now + Math.min(buffer.duration + 0.2, holdSec + tailSec + 0.08));
    return true;
  }

  function playNote(midi, instrument = "piano", durationSec = 1.15) {
    const ctx = ensureAudioCtx();
    if (!ctx || !Number.isFinite(midi)) return;
    const bankKey = getBankKey(instrument);
    ensureSampleBank(bankKey);
    if (playSampledNote(ctx, bankKey, midi, durationSec)) {
      return;
    }
    const freq = midiToFreq(midi);
    if (instrument === "guitar") {
      playKarplusStrongGuitar(ctx, freq, Math.max(0.95, durationSec));
      return;
    }
    playAcousticPiano(ctx, freq, Math.max(0.95, durationSec));
  }

  function stopDemoPlayback() {
    demoSessionToken += 1;
    demoTimers.forEach((id) => clearTimeout(id));
    demoTimers = [];
  }

  function flashElement(el, ms = 360) {
    if (!el) return;
    el.classList.add("music-flash");
    setTimeout(() => el.classList.remove("music-flash"), ms);
  }

  function renderGuitarDiagram(container, lesson) {
    const cfg = lesson?.diagram_config || {};
    const frets = Array.isArray(cfg.frets) ? cfg.frets : [0, 0, 0, 0, 0, 0];
    const fingers = Array.isArray(cfg.fingers) ? cfg.fingers : [0, 0, 0, 0, 0, 0];
    const positiveFrets = frets.filter((f) => f > 0);
    const minFret = positiveFrets.length ? Math.max(1, Math.min(...positiveFrets)) : 1;
    const baseFret = minFret > 3 ? minFret : 1;
    const visibleFrets = 5;

    const width = 560;
    const height = 220;
    const leftPad = 68;
    const rightPad = 24;
    const topPad = 32;
    const boardW = width - leftPad - rightPad;
    const fretW = boardW / visibleFrets;
    const stringGap = 28;

    let svg = `<svg class="music-svg-board" viewBox="0 0 ${width} ${height}" role="img" aria-label="Interactive guitar fretboard">`;
    svg += `<rect x="${leftPad}" y="${topPad - 10}" width="${boardW}" height="${stringGap * 5 + 20}" rx="8" fill="#171c18" stroke="rgba(245,198,122,0.38)" />`;

    // Fret wires & numbers
    for (let f = 0; f <= visibleFrets; f += 1) {
      const x = leftPad + f * fretW;
      const isNut = f === 0 && baseFret === 1;
      svg += `<line x1="${x}" y1="${topPad - 10}" x2="${x}" y2="${topPad + stringGap * 5 + 10}" stroke="${isNut ? "#fcd34d" : "rgba(168,166,157,0.35)"}" stroke-width="${isNut ? 4 : 1.5}" />`;
      if (f > 0) {
        svg += `<text x="${x - fretW / 2}" y="${height - 12}" fill="#a8a69d" font-size="11" text-anchor="middle">Fret ${baseFret + f - 1}</text>`;
      }
    }

    // Strings rendered high e (index 5) on top -> low E (index 0) on bottom like guitar tab
    for (let idx = 0; idx < 6; idx += 1) {
      const row = 5 - idx;
      const y = topPad + row * stringGap;
      const strokeW = 1.2 + (5 - idx) * 0.32;
      const fretNum = frets[idx] ?? 0;
      const fingerNum = fingers[idx] ?? 0;
      const openMidi = GUITAR_OPEN_MIDI[idx];
      const targetMidi = fretNum >= 0 ? openMidi + fretNum : null;

      svg += `<text x="10" y="${y + 4}" fill="#a8a69d" font-size="11" font-weight="600">${GUITAR_STRING_NAMES[idx]}</text>`;
      svg += `<line x1="${leftPad}" y1="${y}" x2="${width - rightPad}" y2="${y}" stroke="rgba(245,242,235,0.58)" stroke-width="${strokeW}" />`;

      // Open / Muted indicator on nut side
      if (fretNum === 0) {
        svg += `<circle cx="${leftPad - 14}" cy="${y}" r="7" fill="rgba(245,158,11,0.2)" stroke="#f59e0b" stroke-width="1.8" class="music-hit-target" data-midi="${targetMidi}" data-string="${idx}" />`;
      } else if (fretNum < 0) {
        svg += `<text x="${leftPad - 14}" y="${y + 4}" fill="#f87171" font-size="13" font-weight="700" text-anchor="middle">×</text>`;
      }

      // Clickable fret dots (highlights target fret and lets user tap any fret 0..visibleFrets)
      for (let f = 1; f <= visibleFrets; f += 1) {
        const absFret = baseFret + f - 1;
        const cx = leftPad + (f - 0.5) * fretW;
        const cellMidi = openMidi + absFret;
        const isTarget = fretNum === absFret;
        if (isTarget) {
          svg += `<g class="music-hit-target music-active-note" data-midi="${cellMidi}" data-string="${idx}">`;
          svg += `<circle cx="${cx}" cy="${y}" r="11" fill="url(#guitarDotGrad)" stroke="#fcd34d" stroke-width="1.8" />`;
          svg += `<text x="${cx}" y="${y + 4}" fill="#121513" font-size="11" font-weight="800" text-anchor="middle">${fingerNum || absFret}</text>`;
          svg += `</g>`;
        } else {
          svg += `<circle cx="${cx}" cy="${y}" r="8" fill="transparent" class="music-hit-target" data-midi="${cellMidi}" data-string="${idx}" />`;
        }
      }
    }

    svg += `<defs><linearGradient id="guitarDotGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#6ee7b7"/></linearGradient></defs>`;
    svg += `</svg>`;

    container.innerHTML = svg;
    container.querySelectorAll(".music-hit-target").forEach((el) => {
      el.addEventListener("click", () => {
        const midi = Number(el.dataset.midi);
        if (Number.isFinite(midi)) {
          playNote(midi, "guitar", 0.9);
          flashElement(el);
        }
      });
    });
  }

  function renderPianoDiagram(container, lesson) {
    const cfg = lesson?.diagram_config || {};
    const startMidi = Number(cfg.start_midi) || 60;
    const activeMidis = new Set(
      (cfg.active_notes || []).map((n) => noteNameToMidi(n)).filter((m) => m !== null)
    );
    const fingersByMidi = {};
    Object.entries(cfg.fingers || {}).forEach(([note, finger]) => {
      const m = noteNameToMidi(note);
      if (m !== null) fingersByMidi[m] = finger;
    });

    // Build 15 white keys starting at nearest C <= startMidi (2+ octaves cleanly)
    const baseOctaveMidi = Math.floor(startMidi / 12) * 12;
    const whiteOffsets = [0, 2, 4, 5, 7, 9, 11];
    const blackAfterWhite = new Map([
      [0, 1],
      [2, 3],
      [5, 6],
      [7, 8],
      [9, 10],
    ]);

    const whiteKeys = [];
    const blackKeys = [];
    const whiteW = 36;
    const whiteH = 148;
    const blackW = 22;
    const blackH = 92;

    let whiteIdx = 0;
    for (let oct = 0; oct < 2; oct += 1) {
      for (const semi of whiteOffsets) {
        const midi = baseOctaveMidi + oct * 12 + semi;
        const x = 14 + whiteIdx * whiteW;
        whiteKeys.push({ midi, x, name: midiToName(midi) });
        if (blackAfterWhite.has(semi)) {
          const bMidi = baseOctaveMidi + oct * 12 + blackAfterWhite.get(semi);
          blackKeys.push({
            midi: bMidi,
            x: x + whiteW - blackW / 2,
            name: midiToName(bMidi),
          });
        }
        whiteIdx += 1;
      }
    }
    // Include top C
    const topC = baseOctaveMidi + 24;
    whiteKeys.push({ midi: topC, x: 14 + whiteIdx * whiteW, name: midiToName(topC) });

    const totalW = 28 + (whiteIdx + 1) * whiteW;
    const totalH = 178;
    let svg = `<svg class="music-svg-board" viewBox="0 0 ${totalW} ${totalH}" role="img" aria-label="Interactive piano keyboard">`;

    whiteKeys.forEach((k) => {
      const isActive = activeMidis.has(k.midi);
      const isMiddleC = k.midi === 60;
      const fill = isActive ? "#f59e0b" : "#f5f2eb";
      svg += `<g class="music-hit-target${isActive ? " music-active-note" : ""}" data-midi="${k.midi}">`;
      svg += `<rect x="${k.x}" y="12" width="${whiteW - 2}" height="${whiteH}" rx="6" fill="${fill}" stroke="#1c211d" stroke-width="1.5" />`;
      if (isMiddleC) {
        svg += `<text x="${k.x + (whiteW - 2) / 2}" y="28" fill="${isActive ? "#121513" : "#b45309"}" font-size="9" font-weight="800" text-anchor="middle">MID C</text>`;
      }
      svg += `<text x="${k.x + (whiteW - 2) / 2}" y="${whiteH + 3}" fill="${isActive ? "#121513" : "#4b5563"}" font-size="10" font-weight="700" text-anchor="middle">${k.name}</text>`;
      if (fingersByMidi[k.midi]) {
        svg += `<circle cx="${k.x + (whiteW - 2) / 2}" cy="${whiteH - 22}" r="9" fill="#6ee7b7" />`;
        svg += `<text x="${k.x + (whiteW - 2) / 2}" y="${whiteH - 18}" fill="#121513" font-size="10" font-weight="800" text-anchor="middle">${fingersByMidi[k.midi]}</text>`;
      }
      svg += `</g>`;
    });

    blackKeys.forEach((k) => {
      const isActive = activeMidis.has(k.midi);
      const fill = isActive ? "#6ee7b7" : "#181c19";
      svg += `<g class="music-hit-target${isActive ? " music-active-note" : ""}" data-midi="${k.midi}">`;
      svg += `<rect x="${k.x}" y="12" width="${blackW}" height="${blackH}" rx="4" fill="${fill}" stroke="#334155" stroke-width="1.2" />`;
      if (fingersByMidi[k.midi]) {
        svg += `<text x="${k.x + blackW / 2}" y="${blackH - 8}" fill="${isActive ? "#121513" : "#f5f2eb"}" font-size="10" font-weight="800" text-anchor="middle">${fingersByMidi[k.midi]}</text>`;
      }
      svg += `</g>`;
    });

    svg += `</svg>`;
    container.innerHTML = svg;
    container.querySelectorAll(".music-hit-target").forEach((el) => {
      el.addEventListener("click", () => {
        const midi = Number(el.dataset.midi);
        if (Number.isFinite(midi)) {
          playNote(midi, "piano", 0.85);
          flashElement(el);
        }
      });
    });
  }

  function renderDiagram(container, lesson) {
    if (!container || !lesson) return;
    if (lesson.instrument === "piano") {
      renderPianoDiagram(container, lesson);
    } else {
      renderGuitarDiagram(container, lesson);
    }
  }

  async function demonstrateLesson(container, lesson, onDone) {
    stopDemoPlayback();
    const myToken = demoSessionToken;
    if (!lesson) {
      onDone?.();
      return;
    }

    const bankKey = getBankKey(lesson.instrument);
    await Promise.race([
      ensureSampleBank(bankKey),
      new Promise((resolve) => setTimeout(resolve, 1400)),
    ]);
    if (myToken !== demoSessionToken) return;

    const targets = [];
    if (lesson.instrument === "guitar") {
      const frets = lesson.diagram_config?.frets;
      if (Array.isArray(frets) && frets.some((f) => f >= 0)) {
        frets.forEach((f, idx) => {
          if (f >= 0) targets.push(GUITAR_OPEN_MIDI[idx] + f);
        });
      }
    }
    if (!targets.length) {
      (lesson.target_notes || []).forEach((n) => {
        const m = noteNameToMidi(n);
        if (m !== null) targets.push(m);
      });
    }
    if (!targets.length) {
      targets.push(lesson.instrument === "piano" ? 60 : 40);
    }

    const isChord = Boolean(lesson.expected_chord);
    const isArpeggio =
      lesson.id.includes("arpeggios") || lesson.id.includes("fingerstyle");
    const stepMs = !isChord || isArpeggio ? 380 : lesson.instrument === "guitar" ? 26 : 0;

    targets.forEach((midi, idx) => {
      const tid = setTimeout(() => {
        if (myToken !== demoSessionToken) return;
        playNote(midi, lesson.instrument, isChord ? 1.85 : 1.0);
        const el = container?.querySelector(`[data-midi="${midi}"]`);
        flashElement(el, isChord ? 1200 : 380);
      }, idx * stepMs);
      demoTimers.push(tid);
    });

    const totalMs = targets.length * stepMs + (isChord ? 1250 : 450);
    demoTimers.push(
      setTimeout(() => {
        if (myToken === demoSessionToken) onDone?.();
      }, totalMs)
    );
  }

  window.seanMusicDiagrams = {
    noteNameToMidi,
    midiToFreq,
    playNote,
    renderDiagram,
    demonstrateLesson,
    stopDemoPlayback,
    preloadInstrument(instrument) {
      return ensureSampleBank(getBankKey(instrument));
    },
    setGuitarTone(tone) {
      guitarTone = tone === "electric" ? "electric" : "acoustic";
      localStorage.setItem("mirror_guitar_tone", guitarTone);
      ensureSampleBank(getBankKey("guitar"));
      return guitarTone;
    },
    getGuitarTone() {
      return guitarTone;
    },
  };
})();
