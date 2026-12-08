(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Manages master audio mute state, optional sound effects, and synthesized
   * underwater ambient background music via Web Audio API.
   */
  class SoundManager {
    constructor(initialEnabled = true) {
      this.enabled = initialEnabled;
      this.musicEnabled = true;
      this.sfxEnabled = true;
      this.musicPlaying = false;
      this._ctx = null;
      this._musicTimer = null;
      this._musicStep = 0;
      this._lastPlayedSfx = null;
    }

    /**
     * Toggles master sound (music + SFX) and returns the new enabled state.
     * @returns {boolean}
     */
    toggle() {
      this.enabled = !this.enabled;
      if (!this.enabled) {
        this.stopMusic();
      } else {
        if (this.musicEnabled) this.startMusic();
        this.playClick();
      }
      return this.enabled;
    }

    /**
     * Toggles background music independently while respecting master mute.
     * @returns {boolean}
     */
    toggleMusic() {
      this.musicEnabled = !this.musicEnabled;
      if (this.enabled && this.musicEnabled) {
        this.startMusic();
      } else {
        this.stopMusic();
      }
      return this.musicEnabled;
    }

    /**
     * Toggles optional sound effects independently.
     * @returns {boolean}
     */
    toggleSfx() {
      this.sfxEnabled = !this.sfxEnabled;
      if (this.enabled && this.sfxEnabled) {
        this.playClick();
      }
      return this.sfxEnabled;
    }

    /**
     * Starts a gentle procedural underwater chord/arpeggio loop.
     */
    startMusic() {
      if (!this.enabled || !this.musicEnabled || this.musicPlaying) return;
      this.musicPlaying = true;
      const notes = [196.0, 246.94, 293.66, 329.63, 293.66, 246.94, 220.0, 261.63];

      const scheduleNote = () => {
        if (!this.enabled || !this.musicEnabled) {
          this.stopMusic();
          return;
        }
        const freq = notes[this._musicStep % notes.length];
        this._musicStep += 1;
        this._playRawTone(freq, 0.9, 'sine', 0.025, 0);
      };

      scheduleNote();
      if (typeof global.setInterval === 'function') {
        this._musicTimer = global.setInterval(scheduleNote, 950);
      }
    }

    /**
     * Stops background music cleanly.
     */
    stopMusic() {
      this.musicPlaying = false;
      if (this._musicTimer !== null && typeof global.clearInterval === 'function') {
        global.clearInterval(this._musicTimer);
        this._musicTimer = null;
      }
    }

    playClick() {
      this._playSfx('click', 540, 0.055, 'triangle', 0.055);
    }

    playLaunch() {
      this._playSfx('launch', 440, 0.09, 'sine', 0.075);
      this._playSfx('launch', 660, 0.14, 'sine', 0.055, 0.06);
    }

    playLocked() {
      this._playSfx('locked', 170, 0.09, 'sawtooth', 0.04);
    }

    playAlignmentLock() {
      this._playSfx('align', 523.25, 0.11, 'sine', 0.07, 0);
      this._playSfx('align', 659.25, 0.13, 'sine', 0.07, 0.07);
      this._playSfx('align', 783.99, 0.2, 'sine', 0.07, 0.14);
    }

    playGravityShift() {
      this._playSfx('gravity', 220, 0.14, 'triangle', 0.065, 0);
      this._playSfx('gravity', 330, 0.16, 'triangle', 0.055, 0.08);
    }

    playCollision() {
      this._playSfx('collision', 120, 0.14, 'sawtooth', 0.07, 0);
      this._playSfx('collision', 92, 0.16, 'triangle', 0.06, 0.05);
    }

    playVictory() {
      this._playSfx('victory', 523.25, 0.12, 'triangle', 0.075, 0);
      this._playSfx('victory', 659.25, 0.12, 'triangle', 0.075, 0.1);
      this._playSfx('victory', 783.99, 0.14, 'triangle', 0.075, 0.2);
      this._playSfx('victory', 1046.5, 0.26, 'sine', 0.085, 0.3);
    }

    destroy() {
      this.stopMusic();
      if (this._ctx && typeof this._ctx.close === 'function') {
        try {
          this._ctx.close().catch(() => {});
        } catch (err) {
          // Ignore close errors in non-standard audio contexts.
        }
        this._ctx = null;
      }
    }

    _playSfx(name, freq, duration, type, volume, delay = 0) {
      if (!this.enabled || !this.sfxEnabled) return;
      this._lastPlayedSfx = name;
      this._playRawTone(freq, duration, type, volume, delay);
    }

    _ensureContext() {
      if (this._ctx) return this._ctx;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this._ctx = new AudioCtx();
      } catch (err) {
        this._ctx = null;
      }
      return this._ctx;
    }

    _playRawTone(freq, duration, type, volume, delay = 0) {
      if (!this.enabled) return;
      const ctx = this._ensureContext();
      if (!ctx) return;

      try {
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          ctx.resume().catch(() => {});
        }
        const startAt = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, startAt);

        gain.gain.setValueAtTime(volume, startAt);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startAt);
        osc.stop(startAt + duration);
      } catch (err) {
        // Ignore audio errors when autoplay policy blocks before interaction.
      }
    }
  }

  GS.SoundManager = SoundManager;
})(window);
