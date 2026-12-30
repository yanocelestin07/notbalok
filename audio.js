/* ================================================================
   CatatDrum — Web Audio API Drum Synthesizer & Accurate Scheduler
   Zero external audio files — works 100% offline!
   ================================================================ */
(function () {
  window.CatatDrum = window.CatatDrum || {};

  class DrumAudioEngine {
    constructor() {
      this.ctx = null;
      this.noiseBuffer = null;
      this.masterGain = null;
      this.isPlaying = false;
      this.timerId = null;
      this.scheduleAheadTime = 0.12;
      this.lookaheadMs = 25;

      // Scheduler state
      this.queue = []; // Expanded playback sequence of bar indices
      this.queuePos = 0;
      this.stepInBar = 0;
      this.nextNoteTime = 0;
      this.countInRemaining = 0;
      this.tapTimes = [];

      // Callbacks & getters provided by app
      this.getState = null;
      this.onVisualStep = null;
      this.onStop = null;
      this.speechReady = typeof window !== "undefined" && "speechSynthesis" in window;
      this.lastSpokenBar = -1;
    }

    speak(text, opts) {
      if (!this.speechReady || !text) return;
      try {
        const clean = String(text).replace(/[()[\]!]+/g, " ").trim();
        if (!clean) return;
        const synth = window.speechSynthesis;
        if (opts && opts.cancel) synth.cancel();
        const utt = new SpeechSynthesisUtterance(clean);
        utt.rate = (opts && opts.rate) || 1.25;
        utt.pitch = (opts && opts.pitch) || 1.05;
        utt.volume = (opts && opts.volume) || 0.95;

        const isEnglishCount = /^(one|two|three|four|five|six|seven|eight|nine|ten|guitar|chorus|verse|intro|outro|bridge|solo|stop|break|fill)$/i.test(clean);
        const voices = synth.getVoices ? synth.getVoices() : [];
        if (voices.length) {
          const want = isEnglishCount ? /^en/i : /^id/i;
          const match = voices.find((v) => want.test(v.lang)) || voices.find((v) => /^en/i.test(v.lang));
          if (match) utt.voice = match;
        }
        utt.lang = isEnglishCount ? "en-US" : "id-ID";
        synth.speak(utt);
      } catch (_) {}
    }

    cancelSpeech() {
      if (this.speechReady) {
        try { window.speechSynthesis.cancel(); } catch (_) {}
      }
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.85;
        this.masterGain.connect(this.ctx.destination);
        this.createNoiseBuffer();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume();
      }
    }

    createNoiseBuffer() {
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 1.5;
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    // Play a single drum hit at scheduled AudioContext time
    trigger(instId, time, velMode) {
      this.ensureContext();
      const t = time !== undefined ? time : this.ctx.currentTime;
      const vel = velMode === 2 ? 1.2 : velMode === 3 ? 0.34 : 0.9;

      switch (instId) {
        case "kick":
          this.playKick(t, vel);
          break;
        case "snare":
          this.playSnare(t, vel);
          break;
        case "xstick":
          this.playCrossStick(t, vel);
          break;
        case "hh_closed":
          this.playHiHat(t, vel, 0.055, 7800);
          break;
        case "hh_open":
          this.playHiHat(t, vel * 0.95, 0.34, 6200);
          break;
        case "hh_pedal":
          this.playHiHat(t, vel * 0.65, 0.04, 5200);
          break;
        case "ride":
          this.playRide(t, vel);
          break;
        case "crash":
          this.playCrash(t, vel);
          break;
        case "tom_hi":
          this.playTom(t, vel, 230, 125, 0.24);
          break;
        case "tom_mid":
          this.playTom(t, vel, 165, 92, 0.28);
          break;
        case "tom_floor":
          this.playTom(t, vel, 118, 62, 0.36);
          break;
        default:
          break;
      }
    }

    playClick(t, isDownbeat) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(isDownbeat ? 1560 : 1040, t);
      gain.gain.setValueAtTime(isDownbeat ? 0.36 : 0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.04);
    }

    playKick(t, vel) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(155, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.095);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.28);

      gain.gain.setValueAtTime(Math.min(1.15, 0.95 * vel), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.32);

      // Subtle beater click
      const click = this.ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 1800;
      filter.Q.value = 1.4;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.18 * vel, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.015);
      click.connect(filter);
      filter.connect(cg);
      cg.connect(this.masterGain);
      click.start(t);
      click.stop(t + 0.02);
    }

    playSnare(t, vel) {
      // Noise wires
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 1200;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.55 * vel, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      noise.connect(hp);
      hp.connect(ng);
      ng.connect(this.masterGain);
      noise.start(t);
      noise.stop(t + 0.18);

      // Drum body tone
      const osc = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(215, t);
      osc.frequency.exponentialRampToValueAtTime(125, t + 0.065);
      og.gain.setValueAtTime(0.5 * vel, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(og);
      og.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.12);
    }

    playCrossStick(t, vel) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(860, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.018);

      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1550;
      bp.Q.value = 4.2;

      gain.gain.setValueAtTime(0.45 * vel, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
      osc.connect(bp);
      bp.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.04);
    }

    playHiHat(t, vel, decay, freq) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = freq;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.32 * vel, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + decay);
      noise.connect(hp);
      hp.connect(gain);
      gain.connect(this.masterGain);
      noise.start(t);
      noise.stop(t + decay + 0.02);
    }

    playRide(t, vel) {
      // Shimmer
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 6400;
      bp.Q.value = 1.6;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.18 * vel, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      noise.start(t);
      noise.stop(t + 0.48);

      // Metallic ping
      const freqs = [3420, 4880, 7120];
      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const og = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = f;
        og.gain.setValueAtTime((idx === 0 ? 0.065 : 0.03) * vel, t);
        og.gain.exponentialRampToValueAtTime(0.0008, t + (idx === 0 ? 0.48 : 0.25));
        osc.connect(og);
        og.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.5);
      });
    }

    playCrash(t, vel) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 3400;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.42 * vel, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 1.05);
      noise.connect(hp);
      hp.connect(ng);
      ng.connect(this.masterGain);
      noise.start(t);
      noise.stop(t + 1.1);
    }

    playTom(t, vel, startFreq, endFreq, decay) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + decay * 0.65);
      gain.gain.setValueAtTime(0.75 * vel, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + decay);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + decay + 0.02);
    }

    // Build expanded playback bar index queue respecting |: :| repeats
    buildPlayQueue(song, loopBarOnly, activeBarIndex) {
      if (loopBarOnly) return [activeBarIndex];
      const bars = song.bars;
      const queue = [];
      let i = 0;
      let lastSectionStart = 0;
      while (i < bars.length) {
        if (bars[i].repeatStart) {
          // Find matching repeatEnd
          let endIdx = -1;
          for (let j = i; j < bars.length; j++) {
            if (bars[j].repeatEnd) {
              endIdx = j;
              break;
            }
          }
          if (endIdx !== -1) {
            const countRaw = parseInt(String(bars[endIdx].repeatCount || "2").replace(/[^\d]/g, ""), 10);
            const times = Math.min(8, Math.max(2, countRaw || 2));
            for (let t = 0; t < times; t++) {
              for (let j = i; j <= endIdx; j++) queue.push(j);
            }
            i = endIdx + 1;
            lastSectionStart = i;
            continue;
          }
        }
        // Unmatched repeatEnd repeats from the start of the current section
        if (bars[i].repeatEnd && i >= lastSectionStart) {
          const countRaw = parseInt(String(bars[i].repeatCount || "2").replace(/[^\d]/g, ""), 10);
          const times = Math.min(8, Math.max(2, countRaw || 2));
          queue.push(i);
          for (let t = 1; t < times; t++) {
            for (let j = lastSectionStart; j <= i; j++) queue.push(j);
          }
          i++;
          lastSectionStart = i;
          continue;
        }
        queue.push(i);
        i++;
      }
      return queue.length ? queue : [0];
    }

    resolveBar(song, barIdx) {
      const bars = song.bars;
      let idx = barIdx;
      let guard = 0;
      while (idx > 0 && bars[idx] && bars[idx].mode === "simile" && guard < 32) {
        idx--;
        guard++;
      }
      return bars[idx] || bars[barIdx];
    }

    start(getState, onVisualStep, onStop, opts) {
      this.ensureContext();
      this.getState = getState;
      this.onVisualStep = onVisualStep;
      this.onStop = onStop;
      const startOpts = opts || {};

      const st = getState();
      this.queue = this.buildPlayQueue(st.song, st.loopBar, st.activeBarIndex);
      if (startOpts.startBarIndex && !st.loopBar) {
        const found = this.queue.indexOf(startOpts.startBarIndex);
        this.queuePos = found >= 0 ? found : 0;
      } else {
        this.queuePos = 0;
      }
      this.stepInBar = 0;
      this.isPlaying = true;
      this.onCountInDone = startOpts.onCountInDone || null;

      const { num } = window.CatatDrum.parseTimeSig(st.song.timeSig);
      this.countInRemaining = st.countIn ? num : 0;
      this.lastSpokenBar = -1;
      this.nextNoteTime = this.ctx.currentTime + 0.06;

      if (this.countInRemaining === 0 && this.onCountInDone) {
        const cb = this.onCountInDone;
        this.onCountInDone = null;
        cb();
      }

      this.timerId = setInterval(() => this.scheduler(), this.lookaheadMs);
    }

    stop() {
      this.isPlaying = false;
      this.cancelSpeech();
      if (this.timerId) {
        clearInterval(this.timerId);
        this.timerId = null;
      }
      if (this.onStop) this.onStop();
    }

    scheduler() {
      if (!this.isPlaying || !this.getState) return;
      const st = this.getState();
      const song = st.song;
      const bpm = Math.min(260, Math.max(40, Number(song.bpm) || 120));
      const speed = Number(st.speed) || 1;
      const { num, den } = window.CatatDrum.parseTimeSig(song.timeSig);
      const secPerQuarter = 60.0 / (bpm * speed);
      const secPerBeat = den === 8 ? secPerQuarter / 2 : secPerQuarter;

      while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadTime) {
        // Count-in phase
        if (this.countInRemaining > 0) {
          const isFirst = this.countInRemaining === num;
          const beatNum = num - this.countInRemaining + 1;
          this.playClick(this.nextNoteTime, isFirst);
          if (st.voiceCountIn) {
            const words = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
            const word = words[beatNum] || String(beatNum);
            const delayMs = Math.max(0, (this.nextNoteTime - this.ctx.currentTime) * 1000 - 35);
            const rate = Math.min(2.1, Math.max(1.1, (bpm * speed) / 82));
            setTimeout(() => {
              if (this.isPlaying) this.speak(word, { rate, cancel: true, pitch: isFirst ? 1.15 : 1.0 });
            }, delayMs);
          }
          this.countInRemaining--;
          this.nextNoteTime += secPerBeat;
          if (this.countInRemaining === 0 && this.onCountInDone) {
            const cb = this.onCountInDone;
            this.onCountInDone = null;
            const fireMs = Math.max(0, (this.nextNoteTime - this.ctx.currentTime) * 1000);
            setTimeout(() => {
              if (this.isPlaying) cb();
            }, fireMs);
          }
          continue;
        }

        // Rebuild loop bar dynamically if needed
        if (st.loopBar) {
          this.queue = [st.activeBarIndex];
          this.queuePos = 0;
        } else if (this.queuePos >= this.queue.length) {
          this.queuePos = 0;
        }

        const barIdx = this.queue[this.queuePos];
        const bar = song.bars[barIdx];
        if (!bar) {
          this.stop();
          return;
        }

        const sourceBar = this.resolveBar(song, barIdx);
        const subdiv = sourceBar.mode === "slash" ? 1 : sourceBar.subdiv || 2;
        const totalSteps = window.CatatDrum.getTotalSteps(song.timeSig, subdiv);
        const stepsPerBeat = totalSteps / num;
        const baseStepDur = secPerBeat / stepsPerBeat;

        // Apply gentle swing delay to off-beats
        const swingRatio = (Number(song.swing) || 0) / 100;
        let stepDur = baseStepDur;
        if (swingRatio > 0 && stepsPerBeat === 2) {
          stepDur = this.stepInBar % 2 === 0
            ? baseStepDur * (1 + swingRatio * 0.45)
            : baseStepDur * (1 - swingRatio * 0.45);
        } else if (swingRatio > 0 && stepsPerBeat === 4) {
          const posInPair = this.stepInBar % 2;
          stepDur = posInPair === 0
            ? baseStepDur * (1 + swingRatio * 0.35)
            : baseStepDur * (1 - swingRatio * 0.35);
        }

        const isBeatStart = this.stepInBar % stepsPerBeat === 0;
        const isBarStart = this.stepInBar === 0;

        // Metronome click
        if (st.metronome && isBeatStart) {
          this.playClick(this.nextNoteTime, isBarStart);
        }

        // Spoken voice cue at start of bar (e.g. "Guitar", "Chorus", "Stop!")
        if (st.voiceCue && isBarStart && (bar.cue || bar.section)) {
          const hasUsefulCue = bar.cue && !/^(2x|3x|4x|pelan|kencang|\(p\)|\(f\))/i.test(bar.cue.trim());
          const textToSay = (hasUsefulCue ? bar.cue : (bar.section || bar.cue)).trim();
          if (textToSay && !/^\d+x$/i.test(textToSay)) {
            const delayMs = Math.max(0, (this.nextNoteTime - this.ctx.currentTime) * 1000 - 20);
            const sayBar = barIdx;
            setTimeout(() => {
              if (this.isPlaying && this.lastSpokenBar !== sayBar) {
                this.lastSpokenBar = sayBar;
                this.speak(textToSay, { rate: 1.25, cancel: false, pitch: 1.05 });
              }
            }, delayMs);
          }
        }

        // Drum notes
        if (sourceBar.mode !== "slash") {
          const stepObj = (sourceBar.steps && sourceBar.steps[this.stepInBar]) || null;
          if (stepObj) {
            Object.keys(stepObj).forEach((instId) => {
              const v = stepObj[instId];
              if (v) this.trigger(instId, this.nextNoteTime, v);
            });
          }
        }

        // Schedule UI playhead update roughly at audio time
        const visualBarIdx = barIdx;
        const visualStep = this.stepInBar;
        const visualTotal = totalSteps;
        const delayMs = Math.max(0, (this.nextNoteTime - this.ctx.currentTime) * 1000);
        setTimeout(() => {
          if (this.isPlaying && this.onVisualStep) {
            this.onVisualStep(visualBarIdx, visualStep, visualTotal);
          }
        }, delayMs);

        // Advance
        this.nextNoteTime += Math.max(0.02, stepDur);
        this.stepInBar++;
        if (this.stepInBar >= totalSteps) {
          this.stepInBar = 0;
          this.queuePos++;
        }
      }
    }

    tapTempo() {
      const now = performance.now();
      if (this.tapTimes.length > 0 && now - this.tapTimes[this.tapTimes.length - 1] > 2000) {
        this.tapTimes = [];
      }
      this.tapTimes.push(now);
      if (this.tapTimes.length > 6) this.tapTimes.shift();
      if (this.tapTimes.length < 2) return null;

      let sum = 0;
      for (let i = 1; i < this.tapTimes.length; i++) {
        sum += this.tapTimes[i] - this.tapTimes[i - 1];
      }
      const avg = sum / (this.tapTimes.length - 1);
      const bpm = Math.round(60000 / avg);
      return Math.min(260, Math.max(40, bpm));
    }
  }

  window.CatatDrum.DrumAudioEngine = DrumAudioEngine;
})();
