/* ================================================================
   CatatDrum — Offline Audio Drum Analyzer (Web Audio API)
   Mendeteksi BPM, posisi Kick / Snare / Hi-Hat / Crash,
   energi bagian lagu (Intro/Break/Chorus), & auto simile (%)
   langsung di browser dari file MP3/WAV/M4A/OGG/FLAC.
   ================================================================ */
(function () {
  window.CatatDrum = window.CatatDrum || {};

  // Cache decoded buffer per file so user can tweak sensitivity instantaneously
  async function decodeAudioFile(file) {
    const arrayBuffer = await file.arrayBuffer();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      return decoded;
    } finally {
      if (ctx.close) ctx.close().catch(() => {});
    }
  }

  // Render a mono filtered copy of the audio buffer via OfflineAudioContext
  async function renderFilteredMono(audioBuffer, filterChain) {
    const length = audioBuffer.length;
    const sr = audioBuffer.sampleRate;
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const offline = new OfflineCtx(1, length, sr);

    const src = offline.createBufferSource();
    src.buffer = audioBuffer;

    let node = src;
    filterChain.forEach((f) => {
      const bq = offline.createBiquadFilter();
      bq.type = f.type;
      bq.frequency.value = f.freq;
      if (f.q !== undefined) bq.Q.value = f.q;
      node.connect(bq);
      node = bq;
    });
    node.connect(offline.destination);
    src.start(0);

    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  }

  // Compute RMS envelope in hop frames (e.g. 10ms)
  function computeEnvelope(samples, sampleRate, hopSec) {
    const hop = Math.max(64, Math.floor(sampleRate * hopSec));
    const numFrames = Math.floor(samples.length / hop);
    const env = new Float32Array(numFrames);
    for (let i = 0; i < numFrames; i++) {
      let sum = 0;
      const start = i * hop;
      const end = Math.min(samples.length, start + hop);
      for (let j = start; j < end; j++) {
        const v = samples[j];
        sum += v * v;
      }
      env[i] = Math.sqrt(sum / Math.max(1, end - start));
    }
    return env;
  }

  // Positive first-order energy difference (onset strength curve)
  function computeOnset(env) {
    const onset = new Float32Array(env.length);
    for (let i = 1; i < env.length; i++) {
      const d = env[i] - env[i - 1];
      onset[i] = d > 0 ? d : 0;
    }
    return onset;
  }

  // Auto-estimate BPM via autocorrelation on combined onset strength
  function estimateBPM(onsetLow, onsetMid, hopSec) {
    const len = Math.min(onsetLow.length, onsetMid.length);
    // Limit analysis window to first 45 seconds for speed and stability
    const maxFrames = Math.min(len, Math.floor(45 / hopSec));
    const combo = new Float32Array(maxFrames);
    let maxVal = 0;
    for (let i = 0; i < maxFrames; i++) {
      const v = onsetLow[i] * 1.2 + onsetMid[i] * 0.9;
      combo[i] = v;
      if (v > maxVal) maxVal = v;
    }
    if (maxVal <= 1e-6) return 120;
    for (let i = 0; i < maxFrames; i++) combo[i] /= maxVal;

    const minBpm = 68;
    const maxBpm = 186;
    let bestBpm = 120;
    let bestScore = -1;

    for (let bpm = minBpm; bpm <= maxBpm; bpm += 1) {
      const lag = Math.round(60 / (bpm * hopSec));
      if (lag < 4 || lag >= maxFrames) continue;

      let corr = 0;
      const limit = maxFrames - lag;
      for (let i = 0; i < limit; i++) {
        corr += combo[i] * combo[i + lag];
      }
      // Also reward double-lag (2 beats) for rhythmic stability
      const lag2 = lag * 2;
      if (lag2 < maxFrames) {
        let corr2 = 0;
        const limit2 = maxFrames - lag2;
        for (let i = 0; i < limit2; i++) {
          corr2 += combo[i] * combo[i + lag2];
        }
        corr = corr * 0.72 + corr2 * 0.42;
      }

      // Gentle perceptual prior centering around 118 BPM to reduce half/double-time errors
      const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 118) / 0.55, 2));
      const score = corr * (0.65 + 0.35 * prior);
      if (score > bestScore) {
        bestScore = score;
        bestBpm = bpm;
      }
    }

    return bestBpm;
  }

  // Find first downbeat offset (0..1 bar) aligning Kick to beat 1 & Snare to backbeats
  function estimatePhaseOffset(onsetLow, onsetMid, bpm, hopSec, beatsPerBar) {
    const beatFrames = (60 / bpm) / hopSec;
    const maxFrames = Math.min(onsetLow.length, Math.floor(35 / hopSec));
    const numCandidates = Math.max(8, Math.round(beatFrames));
    let bestBeatOffset = 0;
    let bestScore = -1;

    for (let off = 0; off < numCandidates; off++) {
      let score = 0;
      for (let t = off; t < maxFrames; t += beatFrames) {
        const idx = Math.round(t);
        if (idx >= maxFrames) break;
        score += onsetLow[idx] * 1.4 + onsetMid[idx];
        if (idx > 0) score += (onsetLow[idx - 1] + onsetMid[idx - 1]) * 0.35;
        if (idx + 1 < maxFrames) score += (onsetLow[idx + 1] + onsetMid[idx + 1]) * 0.35;
      }
      if (score > bestScore) {
        bestScore = score;
        bestBeatOffset = off;
      }
    }

    // Refine which beat in the bar is beat 1 (maximize Kick on beat 1 & Snare on beat 2/4)
    const bpb = Math.max(2, beatsPerBar || 4);
    let bestShift = 0;
    let bestBarScore = -1;
    for (let shift = 0; shift < bpb; shift++) {
      let score = 0;
      let beatIdx = 0;
      for (let t = bestBeatOffset + shift * beatFrames; t < maxFrames; t += beatFrames) {
        const idx = Math.round(t);
        if (idx >= maxFrames) break;
        const pos = beatIdx % bpb;
        if (pos === 0) score += onsetLow[idx] * 2.2 - onsetMid[idx] * 0.6;
        else if (bpb === 4 && (pos === 1 || pos === 3)) score += onsetMid[idx] * 1.8 - onsetLow[idx] * 0.4;
        else if (bpb === 4 && pos === 2) score += onsetLow[idx] * 1.2;
        beatIdx++;
      }
      if (score > bestBarScore) {
        bestBarScore = score;
        bestShift = shift;
      }
    }

    return (bestBeatOffset + bestShift * beatFrames) * hopSec;
  }

  // Compute adaptive percentile threshold for a band's onset array
  function computeGlobalStats(arr) {
    const nonZero = [];
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] > 1e-6) nonZero.push(arr[i]);
    }
    if (!nonZero.length) return { mean: 0, p75: 0, p90: 0, p97: 0, max: 0 };
    nonZero.sort((a, b) => a - b);
    const pick = (p) => nonZero[Math.min(nonZero.length - 1, Math.floor(nonZero.length * p))];
    const mean = nonZero.reduce((a, b) => a + b, 0) / nonZero.length;
    return {
      mean,
      p75: pick(0.75),
      p90: pick(0.9),
      p97: pick(0.97),
      max: nonZero[nonZero.length - 1],
    };
  }

  // Compare similarity of two bars' step maps (for auto-simile %)
  function barSimilarity(barA, barB, totalSteps) {
    const a = barA.steps || {};
    const b = barB.steps || {};
    let matches = 0;
    let total = 0;
    for (let s = 0; s < totalSteps; s++) {
      const ca = a[s] || {};
      const cb = b[s] || {};
      const keys = new Set([...Object.keys(ca), ...Object.keys(cb)]);
      keys.forEach((k) => {
        // Ignore crash on beat 1 when comparing groove feel
        if (k === "crash") return;
        total++;
        const va = ca[k] ? 1 : 0;
        const vb = cb[k] ? 1 : 0;
        if (va === vb) matches++;
      });
    }
    if (total === 0) return 1;
    return matches / total;
  }

  function hasAnyNotes(bar) {
    const st = bar.steps || {};
    return Object.keys(st).some((s) => st[s] && Object.keys(st[s]).some((k) => st[s][k]));
  }

  function countBarHits(bar) {
    const counts = { kick: 0, snare: 0, hh: 0, crash: 0 };
    const st = bar.steps || {};
    Object.keys(st).forEach((s) => {
      Object.keys(st[s]).forEach((k) => {
        if (!st[s][k]) return;
        if (k === "kick") counts.kick++;
        else if (k === "snare") counts.snare++;
        else if (k === "crash") counts.crash++;
        else counts.hh++;
      });
    });
    return counts;
  }

  // Main analysis pipeline
  async function analyzeAudioBuffer(audioBuffer, options, onProgress) {
    const opts = Object.assign(
      {
        sourceType: "fullband", // "fullband" | "stem"
        timeSig: "4/4",
        subdiv: 2, // 2 = 1/8, 4 = 1/16
        manualBpm: 0, // 0 = auto
        sensitivity: 50, // 10..90
        maxBars: 32, // 0 = all
        autoSimile: true,
        autoSections: true,
      },
      options || {}
    );

    const progress = onProgress || (() => {});
    const hopSec = 0.01; // 10 ms resolution
    const sr = audioBuffer.sampleRate;

    progress(10, "Memisahkan frekuensi Kick, Snare & Hi-Hat...");

    const lowData = await renderFilteredMono(audioBuffer, [
      { type: "lowpass", freq: opts.sourceType === "stem" ? 145 : 120, q: 1.0 },
    ]);
    progress(28, "Menganalisis transient Snare...");

    const midData = await renderFilteredMono(audioBuffer, [
      { type: "highpass", freq: 180, q: 0.7 },
      { type: "bandpass", freq: opts.sourceType === "stem" ? 1900 : 2400, q: 0.9 },
    ]);
    progress(46, "Menganalisis Hi-Hat & Simbal...");

    const highData = await renderFilteredMono(audioBuffer, [
      { type: "highpass", freq: opts.sourceType === "stem" ? 6000 : 7200, q: 0.85 },
    ]);
    progress(64, "Menghitung tempo (BPM) otomatis...");

    const envLow = computeEnvelope(lowData, sr, hopSec);
    const envMid = computeEnvelope(midData, sr, hopSec);
    const envHigh = computeEnvelope(highData, sr, hopSec);

    const onsetLow = computeOnset(envLow);
    const onsetMid = computeOnset(envMid);
    const onsetHigh = computeOnset(envHigh);

    const detectedBpm =
      opts.manualBpm && opts.manualBpm >= 40 && opts.manualBpm <= 260
        ? Math.round(opts.manualBpm)
        : estimateBPM(onsetLow, onsetMid, hopSec);

    const { num, den } = window.CatatDrum.parseTimeSig(opts.timeSig);
    const phaseSec = estimatePhaseOffset(onsetLow, onsetMid, detectedBpm, hopSec, num);

    progress(80, "Menyusun birama & not balok...");

    const totalSteps = window.CatatDrum.getTotalSteps(opts.timeSig, opts.subdiv);
    const stepsPerBeat = totalSteps / num;
    const secPerBeat = den === 8 ? 30 / detectedBpm : 60 / detectedBpm;
    const secPerBar = secPerBeat * num;
    const secPerStep = secPerBeat / stepsPerBeat;

    const availDuration = Math.max(0, audioBuffer.duration - phaseSec);
    let totalBars = Math.floor(availDuration / secPerBar);
    if (totalBars < 1) totalBars = 1;
    if (opts.maxBars && opts.maxBars > 0) {
      totalBars = Math.min(totalBars, opts.maxBars);
    }
    totalBars = Math.min(totalBars, 128);

    // Thresholds tuned by sourceType and user sensitivity slider (10..90)
    const sensNorm = (Math.max(10, Math.min(90, Number(opts.sensitivity) || 50)) - 50) / 40; // -1..+1
    const baseMult = opts.sourceType === "stem" ? 0.58 : 0.78;
    const mult = Math.max(0.28, baseMult - sensNorm * 0.34);

    const sLow = computeGlobalStats(onsetLow);
    const sMid = computeGlobalStats(onsetMid);
    const sHigh = computeGlobalStats(onsetHigh);

    // Use max-capped adaptive thresholds so clean drum stems (with silence between hits) still trigger accurately
    const calcThr = (stats, m) => {
      if (!stats.max) return Infinity;
      const raw = Math.max(stats.max * 0.16, stats.p90 * m);
      return Math.min(stats.max * 0.68, raw);
    };

    const thrLow = calcThr(sLow, mult);
    const thrMid = calcThr(sMid, mult * 1.04);
    const thrHigh = calcThr(sHigh, mult * 0.9);
    const crashThr = Math.max(thrHigh * 1.75, sHigh.p75 * 1.45);

    function peakInWindow(arr, tStart, tEnd) {
      const i0 = Math.max(0, Math.floor(tStart / hopSec));
      const i1 = Math.min(arr.length - 1, Math.ceil(tEnd / hopSec));
      let mx = 0;
      for (let i = i0; i <= i1; i++) {
        if (arr[i] > mx) mx = arr[i];
      }
      return mx;
    }

    function avgEnergy(arr, tStart, tEnd) {
      const i0 = Math.max(0, Math.floor(tStart / hopSec));
      const i1 = Math.min(arr.length - 1, Math.ceil(tEnd / hopSec));
      if (i1 <= i0) return 0;
      let sum = 0;
      for (let i = i0; i <= i1; i++) sum += arr[i];
      return sum / (i1 - i0 + 1);
    }

    const rawBars = [];
    const barEnergies = [];
    const totals = { kick: 0, snare: 0, hh: 0, crash: 0 };

    for (let b = 0; b < totalBars; b++) {
      const barStart = phaseSec + b * secPerBar;
      const barEnd = barStart + secPerBar;
      const steps = {};

      // Overall energy for auto-section detection
      const eLow = avgEnergy(envLow, barStart, barEnd);
      const eMid = avgEnergy(envMid, barStart, barEnd);
      const eHigh = avgEnergy(envHigh, barStart, barEnd);
      barEnergies.push(eLow * 1.1 + eMid + eHigh * 0.9);

      for (let s = 0; s < totalSteps; s++) {
        const stCenter = barStart + s * secPerStep;
        const winHalf = Math.min(secPerStep * 0.44, 0.065);
        const w0 = stCenter - winHalf;
        const w1 = stCenter + winHalf;

        const pL = peakInWindow(onsetLow, w0, w1);
        const pM = peakInWindow(onsetMid, w0, w1);
        const pH = peakInWindow(onsetHigh, w0, w1);

        const cell = {};
        if (pL > thrLow && thrLow > 0) {
          cell.kick = pL > thrLow * 1.85 ? 2 : 1;
          totals.kick++;
        }
        if (pM > thrMid && thrMid > 0) {
          // Only mark snare when mid isn't overwhelmingly weaker than pure kick boom
          const ratioOk = opts.sourceType === "stem" || pM > pL * 0.14;
          if (ratioOk) {
            cell.snare = pM > thrMid * 1.9 ? 2 : 1;
            totals.snare++;
          }
        }
        if (pH > thrHigh && thrHigh > 0) {
          // Promote huge downbeat shimmer burst to Crash
          if (s === 0 && pH > crashThr) {
            cell.crash = 2;
            totals.crash++;
          } else {
            cell.hh_closed = 1;
            totals.hh++;
          }
        }

        if (Object.keys(cell).length) {
          steps[s] = cell;
        }
      }

      rawBars.push(
        window.CatatDrum.createEmptyBar({
          mode: "notes",
          subdiv: opts.subdiv,
          steps,
        })
      );
    }

    // Auto-sections & energy cues
    if (opts.autoSections && rawBars.length) {
      const sortedE = [...barEnergies].sort((a, b) => a - b);
      const medE = sortedE[Math.floor(sortedE.length * 0.5)] || 0.001;
      const highE = sortedE[Math.floor(sortedE.length * 0.78)] || medE * 1.3;
      let sawFirstDrum = false;
      let prevLabel = "";

      rawBars.forEach((bar, i) => {
        const e = barEnergies[i];
        const prevE = i > 0 ? barEnergies[i - 1] : 0;
        const empty = !hasAnyNotes(bar);

        if (i === 0) {
          bar.section = "Intro";
          if (empty) bar.cue = "One Two Three Four";
          else sawFirstDrum = true;
          prevLabel = "Intro";
          return;
        }

        if (empty && e < medE * 0.35) {
          if (prevLabel !== "Break") {
            bar.cue = "Break / Stop!";
            prevLabel = "Break";
          }
          return;
        }

        if (!sawFirstDrum && !empty) {
          bar.section = "Drum Masuk";
          sawFirstDrum = true;
          prevLabel = "Drum Masuk";
          return;
        }

        // Detect big energy jump into a chorus/loud section (only every >=4 bars)
        if (i >= 4 && e > highE && prevE < medE * 0.92 && prevLabel !== "Chorus") {
          bar.section = "Chorus";
          bar.cue = "Kencang (f)";
          prevLabel = "Chorus";
        } else if (i === rawBars.length - 1 && !empty) {
          if (!bar.cue) bar.cue = "Ending";
        }
      });
    }

    // Auto-simile (%) for consecutive nearly-identical bars (keep charts super clean!)
    let finalBars = rawBars;
    if (opts.autoSimile && rawBars.length > 1) {
      finalBars = [];
      let lastPatternBar = null;
      for (let i = 0; i < rawBars.length; i++) {
        const cur = rawBars[i];
        const canSimile =
          i > 0 &&
          lastPatternBar &&
          !cur.section &&
          !cur.cue &&
          hasAnyNotes(cur) &&
          hasAnyNotes(lastPatternBar) &&
          barSimilarity(lastPatternBar, cur, totalSteps) >= 0.9;

        if (canSimile) {
          finalBars.push(
            window.CatatDrum.createEmptyBar({
              mode: "simile",
              subdiv: opts.subdiv,
            })
          );
        } else {
          finalBars.push(cur);
          lastPatternBar = cur;
        }
      }
    }

    progress(100, "Selesai!");

    return {
      bpm: detectedBpm,
      phaseSec,
      duration: audioBuffer.duration,
      bars: finalBars,
      totals,
    };
  }

  window.CatatDrum.decodeAudioFile = decodeAudioFile;
  window.CatatDrum.analyzeAudioBuffer = analyzeAudioBuffer;
})();
