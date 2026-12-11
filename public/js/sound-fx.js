/**
 * Lightweight Web Audio API Synthesizer for Şehirler Yarışıyor
 *
 * Zero external audio files — purely procedural, broadcast-safe sound effects.
 * Respects browser autoplay policies (AudioContext initializes/resumes only
 * after a user gesture, and defaults to muted in OBS mode).
 */

export class SoundFX {
  constructor({ enabled = false } = {}) {
    this.enabled = Boolean(enabled);
    this.ctx = null;
    this.lastBuildSoundAt = 0;
    this._bindUnlock();
  }

  _bindUnlock() {
    if (typeof window === "undefined") return;
    const unlock = () => {
      if (this.enabled) {
        this._ensureContext();
      }
    };
    window.addEventListener("pointerdown", unlock, { passive: true, once: false });
    window.addEventListener("keydown", unlock, { passive: true, once: false });
  }

  _ensureContext() {
    if (typeof window === "undefined") return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setEnabled(nextEnabled) {
    this.enabled = Boolean(nextEnabled);
    if (this.enabled) {
      this._ensureContext();
    }
    return this.enabled;
  }

  toggle() {
    return this.setEnabled(!this.enabled);
  }

  isEnabled() {
    return this.enabled;
  }

  /**
   * Subtle percussive pop when houses are built.
   * Throttled to prevent audio clipping during rapid TikTok gift storms.
   */
  playBuild(housesAdded = 1) {
    if (!this.enabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastBuildSoundAt < 90) return;
    this.lastBuildSoundAt = nowMs;

    const ctx = this._ensureContext();
    if (!ctx || ctx.state !== "running") return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    // Higher pitch & richer decay for larger gifts
    const isBig = housesAdded >= 50;
    const isMedium = housesAdded >= 10;

    osc.type = isBig ? "triangle" : "sine";
    const baseFreq = isBig ? 523.25 : isMedium ? 440 : 349.23;
    const endFreq = isBig ? 783.99 : isMedium ? 587.33 : 493.88;
    const duration = isBig ? 0.34 : isMedium ? 0.2 : 0.13;

    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(endFreq, t + duration * 0.65);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(isBig ? 0.11 : 0.065, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t);
    osc.stop(t + duration + 0.02);

    if (isBig) {
      this._playChordNote(ctx, 659.25, t + 0.06, 0.32, 0.08);
      this._playChordNote(ctx, 1046.5, t + 0.12, 0.4, 0.07);
    }
  }

  /**
   * Warm broadcast fanfare when a new city takes #1 leadership.
   */
  playTakeover() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx || ctx.state !== "running") return;

    const t = ctx.currentTime;
    // Crisp 4-note Anatolian-bright broadcast triad arpeggio (C5 - E5 - G5 - C6)
    const notes = [
      { freq: 523.25, delay: 0.0, dur: 0.18, vol: 0.08 },
      { freq: 659.25, delay: 0.09, dur: 0.18, vol: 0.08 },
      { freq: 783.99, delay: 0.18, dur: 0.24, vol: 0.09 },
      { freq: 1046.5, delay: 0.28, dur: 0.45, vol: 0.1 },
    ];
    for (const n of notes) {
      this._playChordNote(ctx, n.freq, t + n.delay, n.dur, n.vol);
    }
  }

  /**
   * Low rumble/strike sound for sabotage attacks (or metallic ping if blocked by shield).
   */
  playSabotage(blocked = false) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx || ctx.state !== "running") return;

    const t = ctx.currentTime;
    if (blocked) {
      this._playChordNote(ctx, 880, t, 0.14, 0.08);
      this._playChordNote(ctx, 1174.66, t + 0.06, 0.22, 0.07);
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(58, t + 0.34);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.09, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.38);
  }

  /**
   * Crisp rising chime when a city activates a protective shield.
   */
  playShield() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx || ctx.state !== "running") return;

    const t = ctx.currentTime;
    this._playChordNote(ctx, 587.33, t, 0.16, 0.07);
    this._playChordNote(ctx, 880, t + 0.08, 0.26, 0.08);
  }

  _playChordNote(ctx, freq, startTime, duration, peakGain) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }
}
