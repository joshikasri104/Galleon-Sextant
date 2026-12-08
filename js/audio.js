(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Manages audio mute state and generates lightweight Web Audio UI feedback tones.
   */
  class SoundManager {
    constructor(initialEnabled = true) {
      this.enabled = initialEnabled;
      this._ctx = null;
    }

    /**
     * Toggles sound on or off and returns the new enabled state.
     * @returns {boolean}
     */
    toggle() {
      this.enabled = !this.enabled;
      if (this.enabled) {
        this.playClick();
      }
      return this.enabled;
    }

    /**
     * Plays a subtle brass UI click when sound is enabled.
     */
    playClick() {
      this._playTone(540, 0.055, 'triangle', 0.06);
    }

    /**
     * Plays a deeper chime when launching into a level.
     */
    playLaunch() {
      this._playTone(440, 0.09, 'sine', 0.08);
      this._playTone(660, 0.14, 'sine', 0.06, 0.06);
    }

    /**
     * Plays a muted low tone when clicking a locked level.
     */
    playLocked() {
      this._playTone(170, 0.09, 'sawtooth', 0.04);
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

    _playTone(freq, duration, type, volume, delay = 0) {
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
        // Ignore audio playback errors when autoplay policy blocks before interaction.
      }
    }
  }

  GS.SoundManager = SoundManager;
})(window);
