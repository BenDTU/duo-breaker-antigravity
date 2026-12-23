// Bright, friendly Wii-era Web Audio API synthesizer (no external audio files needed).
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.unlocked = false;
  }

  unlock() {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.unlocked = true;
    } catch {
      // Ignore audio errors on restricted devices
    }
  }

  setMuted(m) {
    this.muted = !!m;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _tone({ type = 'sine', freq = 440, endFreq = null, duration = 0.12, gain = 0.14, delay = 0 }) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playPaddle() {
    this._tone({ type: 'triangle', freq: 240, endFreq: 390, duration: 0.09, gain: 0.16 });
    this._tone({ type: 'sine', freq: 520, endFreq: 420, duration: 0.06, gain: 0.07 });
  }

  playWall() {
    this._tone({ type: 'sine', freq: 310, endFreq: 220, duration: 0.06, gain: 0.09 });
  }

  playBrickBreak(combo = 1) {
    // Rising pentatonic Wii-marimba chime on combos
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
    const idx = Math.min(scale.length - 1, Math.max(0, combo - 1));
    const f = scale[idx];
    this._tone({ type: 'triangle', freq: f, endFreq: f * 1.06, duration: 0.11, gain: 0.14 });
    this._tone({ type: 'sine', freq: f * 2, endFreq: f * 1.98, duration: 0.075, gain: 0.06 });
  }

  playMetalHit(indestructible = false) {
    if (indestructible) {
      this._tone({ type: 'square', freq: 920, endFreq: 860, duration: 0.07, gain: 0.065 });
      this._tone({ type: 'sine', freq: 1480, endFreq: 1320, duration: 0.09, gain: 0.055 });
    } else {
      this._tone({ type: 'triangle', freq: 680, endFreq: 480, duration: 0.09, gain: 0.12 });
      this._tone({ type: 'sine', freq: 1120, endFreq: 980, duration: 0.07, gain: 0.06 });
    }
  }

  playExplosion() {
    this._tone({ type: 'sawtooth', freq: 170, endFreq: 48, duration: 0.28, gain: 0.16 });
    this._tone({ type: 'triangle', freq: 340, endFreq: 95, duration: 0.22, gain: 0.14, delay: 0.015 });
    this._tone({ type: 'sine', freq: 880, endFreq: 220, duration: 0.16, gain: 0.07 });
  }

  playLaser() {
    this._tone({ type: 'sawtooth', freq: 1120, endFreq: 340, duration: 0.09, gain: 0.07 });
  }

  playLaunch() {
    this._tone({ type: 'sine', freq: 290, endFreq: 720, duration: 0.13, gain: 0.12 });
  }

  playPowerup(isRisk = false) {
    if (isRisk) {
      this._tone({ type: 'triangle', freq: 440, endFreq: 330, duration: 0.1, gain: 0.13 });
      this._tone({ type: 'triangle', freq: 330, endFreq: 247, duration: 0.14, gain: 0.13, delay: 0.08 });
      return;
    }
    this._tone({ type: 'sine', freq: 523.25, duration: 0.09, gain: 0.12 });
    this._tone({ type: 'sine', freq: 659.25, duration: 0.09, gain: 0.12, delay: 0.065 });
    this._tone({ type: 'sine', freq: 783.99, duration: 0.11, gain: 0.12, delay: 0.13 });
    this._tone({ type: 'triangle', freq: 1046.5, duration: 0.2, gain: 0.14, delay: 0.195 });
  }

  playLifeLost() {
    this._tone({ type: 'triangle', freq: 440, endFreq: 392, duration: 0.16, gain: 0.14 });
    this._tone({ type: 'triangle', freq: 349, endFreq: 294, duration: 0.18, gain: 0.14, delay: 0.14 });
    this._tone({ type: 'sine', freq: 262, endFreq: 196, duration: 0.28, gain: 0.14, delay: 0.28 });
  }

  playStageClear() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5];
    const times = [0, 0.09, 0.18, 0.27, 0.39, 0.48];
    const durs = [0.1, 0.1, 0.1, 0.14, 0.1, 0.36];
    notes.forEach((f, i) => {
      this._tone({ type: 'triangle', freq: f, duration: durs[i], gain: 0.14, delay: times[i] });
      this._tone({ type: 'sine', freq: f * 2, duration: durs[i] * 0.85, gain: 0.045, delay: times[i] });
    });
  }

  playClick() {
    this._tone({ type: 'sine', freq: 780, endFreq: 1020, duration: 0.045, gain: 0.07 });
  }
}

export const sound = new SoundEngine();
