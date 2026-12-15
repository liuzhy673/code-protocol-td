/* 零依赖 Web Audio 战术塔防音效 + 高燃电子摇滚 BGM 引擎（内置 si-fa-mi-si-fa-mi-fa 动感主旋律，且支持可选 assets/bgm.mp3 替换） */
(function () {
  // MIDI -> Hz
  function m2f(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  class HighEnergyBgm {
    constructor(audioHost) {
      this.host = audioHost;
      this.active = false;
      this.pausedForMv = false;
      this.battleIntensity = false; // Prep: filtered stealth pulse | Wave Live: full high-energy lead & drums!
      this.timerId = null;
      this.step = 0;
      this.nextNoteTime = 0;
      this.bpm = 148;
      this.customEl = null;
      this.useCustomFile = false;
      this.masterGain = null;
      this.noiseBuf = null;

      // 32-step (2-bar, 16th-note) high-energy E-minor / Phrygian ostinato
      // Exact signature motif: si - fa - mi | si - fa - mi - fa (×3) + soaring turnaround!
      // Mapped cleanly in E minor: B5(83) - F#5(78) - E5(76), B5(83) - F#5(78) - E5(76) - F#5(78)
      this.leadA = [
        83, null, 78, 76,   83, null, 78, 76,   78, null, 83, null, 78, 76, null, null,
        83, null, 78, 76,   78, null, 83, null, 78, 76, 78, null,   86, 83, 81, 78,
      ];
      // Bar 3-4: climbs up in pitch for explosive hype energy!
      this.leadB = [
        83, null, 78, 76,   83, null, 78, 76,   78, null, 83, null, 78, 76, 78, null,
        83, null, 78, 76,   78, null, 86, null, 83, null, 81, 78,   79, 78, 76, null,
      ];
      // Driving 16th-note cyberpunk bass progression (Em -> C -> D -> Bm/B7)
      this.bassChords = [40, 40, 36, 38, 40, 40, 36, 35]; // E2, E2, C2, D2, E2, E2, C2, B1
    }

    ensureNodes() {
      const ctx = this.host.ensureAudioContext();
      if (!ctx) return null;
      if (!this.masterGain) {
        this.masterGain = ctx.createGain();
        this.masterGain.gain.value = 0.24;
        this.masterGain.connect(ctx.destination);
      }
      if (!this.noiseBuf) {
        const len = Math.floor(ctx.sampleRate * 0.25);
        this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      return ctx;
    }

    setBattleMode(isBattle) {
      this.battleIntensity = !!isBattle;
    }

    async setEnabled(on) {
      this.active = !!on;
      if (!this.active) {
        this.stopPlayback();
        return false;
      }
      if (this.pausedForMv) return true;
      await this.startPlayback();
      return true;
    }

    pauseForMv() {
      this.pausedForMv = true;
      this.stopPlayback();
    }

    resumeAfterMv() {
      this.pausedForMv = false;
      if (this.active) this.startPlayback();
    }

    async startPlayback() {
      if (this.timerId || (this.customEl && !this.customEl.paused)) return;

      // Optional user drop-in MP3 support: if assets/bgm.mp3 exists, play it seamlessly!
      if (!this.customChecked) {
        this.customChecked = true;
        try {
          if (window.location.protocol !== "file:") {
            const res = await fetch("assets/bgm.mp3", { method: "HEAD" });
            if (res.ok) this.useCustomFile = true;
          }
        } catch {}
      }

      if (this.useCustomFile) {
        if (!this.customEl) {
          this.customEl = new Audio("assets/bgm.mp3");
          this.customEl.loop = true;
          this.customEl.volume = 0.48;
        }
        try {
          await this.customEl.play();
          return;
        } catch {
          this.useCustomFile = false;
        }
      }

      const ctx = this.ensureNodes();
      if (!ctx) return;
      this.step = 0;
      this.nextNoteTime = ctx.currentTime + 0.05;
      this.timerId = setInterval(() => this.scheduler(), 30);
    }

    stopPlayback() {
      if (this.timerId) {
        clearInterval(this.timerId);
        this.timerId = null;
      }
      if (this.customEl) {
        try { this.customEl.pause(); } catch {}
      }
    }

    scheduler() {
      if (!this.active || this.pausedForMv) return;
      const ctx = this.ensureNodes();
      if (!ctx || ctx.state !== "running") return;
      const stepDur = 60 / this.bpm / 4; // 16th note
      while (this.nextNoteTime < ctx.currentTime + 0.14) {
        this.scheduleStep(ctx, this.step, this.nextNoteTime, stepDur);
        this.nextNoteTime += stepDur;
        this.step = (this.step + 1) % 64;
      }
    }

    scheduleStep(ctx, step, t, dur) {
      const intense = this.battleIntensity;
      const beatStep = step % 16;
      const barIdx = Math.floor(step / 8) % this.bassChords.length;
      const rootMidi = this.bassChords[barIdx];

      // 1. Punchy Kick (four-on-the-floor + syncopated double kick in battle!)
      const isKick = beatStep === 0 || beatStep === 4 || beatStep === 8 || beatStep === 12 || (intense && beatStep === 14);
      if (isKick) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(145, t);
        osc.frequency.exponentialRampToValueAtTime(38, t + 0.11);
        g.gain.setValueAtTime(intense ? 0.52 : 0.32, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.15);
      }

      // 2. Crisp Snare / Clap on beats 2 & 4
      if (beatStep === 4 || beatStep === 12) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const filt = ctx.createBiquadFilter();
        filt.type = "bandpass";
        filt.frequency.value = 1800;
        const g = ctx.createGain();
        g.gain.setValueAtTime(intense ? 0.22 : 0.1, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        src.connect(filt);
        filt.connect(g);
        g.connect(this.masterGain);
        src.start(t);
        src.stop(t + 0.12);
      }

      // 3. Driving 16th-note Hi-Hats
      if (intense || beatStep % 2 === 0) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 7200;
        const g = ctx.createGain();
        const accent = beatStep % 4 === 2 ? 0.085 : 0.04;
        g.gain.setValueAtTime(intense ? accent : accent * 0.55, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.038);
        src.connect(hp);
        hp.connect(g);
        g.connect(this.masterGain);
        src.start(t);
        src.stop(t + 0.045);
      }

      // 4. Rolling Cyberpunk Sawtooth Bass (octave bounce on offbeats)
      const bassNote = beatStep % 2 === 1 ? rootMidi + 12 : rootMidi;
      {
        const osc = ctx.createOscillator();
        const flt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(m2f(bassNote), t);
        flt.type = "lowpass";
        flt.frequency.setValueAtTime(intense ? 1150 : 520, t);
        flt.frequency.exponentialRampToValueAtTime(220, t + dur * 0.9);
        g.gain.setValueAtTime(intense ? 0.22 : 0.15, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.92);
        osc.connect(flt);
        flt.connect(g);
        g.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + dur);
      }

      // 5. High-Energy Dual-Detuned Supersaw Lead playing "si-fa-mi, si-fa-mi-fa"!
      const leadArr = step < 32 ? this.leadA : this.leadB;
      const leadMidi = leadArr[step % 32];
      if (leadMidi != null) {
        const freq = m2f(intense ? leadMidi : leadMidi - 12);
        const detunes = intense ? [-8, 8] : [0];
        const flt = ctx.createBiquadFilter();
        flt.type = "lowpass";
        flt.frequency.setValueAtTime(intense ? 4400 : 1400, t);
        flt.Q.value = 2.4;
        const g = ctx.createGain();
        const peak = intense ? 0.13 : 0.085;
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(peak, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur * 1.75);
        flt.connect(g);
        g.connect(this.masterGain);

        for (const dt of detunes) {
          const osc = ctx.createOscillator();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(freq, t);
          osc.detune.setValueAtTime(dt, t);
          osc.connect(flt);
          osc.start(t);
          osc.stop(t + dur * 1.85);
        }
      }
    }
  }

  class TacAudio {
    constructor() {
      this.enabled = true;
      this.ctx = null;
      this._lastShot = 0;
      this.bgm = new HighEnergyBgm(this);
    }

    ensureAudioContext() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    ensure() {
      if (!this.enabled) return null;
      return this.ensureAudioContext();
    }

    beep(freq, dur = 0.08, type = "triangle", vol = 0.06, delay = 0, toFreq = null) {
      const ctx = this.ensure();
      if (!ctx) return;
      const t = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (toFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(25, toFreq), t + dur);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.01);
    }

    snap() { this.beep(520, 0.05, "triangle", 0.06, 0, 840); }
    remove() { this.beep(420, 0.05, "sine", 0.05, 0, 220); }
    deploy() {
      this.beep(260, 0.07, "square", 0.05, 0, 520);
      this.beep(520, 0.08, "triangle", 0.06, 0.05, 780);
    }
    coin() {
      this.beep(980, 0.06, "sine", 0.05, 0);
      this.beep(1320, 0.09, "sine", 0.05, 0.05);
    }
    upgradePulse() {
      this.beep(440, 0.08, "sine", 0.06, 0, 880);
      this.beep(660, 0.12, "triangle", 0.06, 0.06, 1320);
    }
    shot(kind) {
      const now = performance.now();
      if (now - this._lastShot < 42) return;
      this._lastShot = now;
      if (kind === "emp") this.beep(1150, 0.06, "sawtooth", 0.045, 0, 340);
      else if (kind === "fire") this.beep(260, 0.08, "sawtooth", 0.045, 0, 110);
      else if (kind === "ice") this.beep(920, 0.07, "sine", 0.045, 0, 1480);
      else if (kind === "sniper") this.beep(680, 0.11, "sawtooth", 0.055, 0, 140);
      else this.beep(480, 0.05, "square", 0.038, 0, 190);
    }
    ricochet() { this.beep(1550, 0.05, "triangle", 0.05, 0, 2100); }
    shieldBreak() {
      this.beep(780, 0.09, "sawtooth", 0.06, 0, 220);
      this.beep(1340, 0.07, "sine", 0.05, 0.03, 620);
    }
    kill() { this.beep(320, 0.07, "triangle", 0.05, 0, 620); }
    coreHit() {
      this.beep(160, 0.18, "sawtooth", 0.1, 0, 60);
      this.beep(120, 0.22, "square", 0.08, 0.09, 55);
    }
    tick(urgent = false) { this.beep(urgent ? 920 : 620, 0.04, "sine", urgent ? 0.06 : 0.035); }
    waveHorn() {
      this.beep(330, 0.16, "sawtooth", 0.06, 0, 440);
      this.beep(440, 0.24, "triangle", 0.07, 0.12, 554);
    }
    cableSnap() {
      this.beep(680, 0.07, "sawtooth", 0.07, 0, 180);
      this.beep(880, 0.12, "triangle", 0.07, 0.07, 1320);
    }
    win() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this.beep(f, i === 3 ? 0.35 : 0.12, "triangle", 0.08, i * 0.1);
      });
    }
    lose() {
      [293.66, 261.63, 220, 164.81].forEach((f, i) => {
        this.beep(f, 0.2, "sawtooth", 0.07, i * 0.14);
      });
    }
  }

  window.TacAudio = new TacAudio();
})();
