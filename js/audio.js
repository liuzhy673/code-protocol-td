/* 零依赖 Web Audio 战术塔防音效引擎 */
(function () {
  class TacAudio {
    constructor() {
      this.enabled = true;
      this.ctx = null;
      this._lastShot = 0;
    }

    ensure() {
      if (!this.enabled) return null;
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

    snap() {
      this.beep(520, 0.05, "triangle", 0.06, 0, 840);
    }

    remove() {
      this.beep(420, 0.05, "sine", 0.05, 0, 220);
    }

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

    ricochet() {
      this.beep(1550, 0.05, "triangle", 0.05, 0, 2100);
    }

    shieldBreak() {
      this.beep(780, 0.09, "sawtooth", 0.06, 0, 220);
      this.beep(1340, 0.07, "sine", 0.05, 0.03, 620);
    }

    kill() {
      this.beep(320, 0.07, "triangle", 0.05, 0, 620);
    }

    coreHit() {
      this.beep(160, 0.18, "sawtooth", 0.1, 0, 60);
      this.beep(120, 0.22, "square", 0.08, 0.09, 55);
    }

    tick(urgent = false) {
      this.beep(urgent ? 920 : 620, 0.04, "sine", urgent ? 0.06 : 0.035);
    }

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
