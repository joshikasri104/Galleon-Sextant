(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Tracks keyboard state and exposes normalized helm/sail actions.
   */
  class InputManager {
    constructor() {
      this.keysDown = new Set();
      this._pauseListeners = [];
      this._soundListeners = [];
      this._gravityListeners = [];
      this._actionListeners = [];
      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onKeyUp = this._handleKeyUp.bind(this);
      this._onBlur = this._handleBlur.bind(this);
      this._onWheel = this._handleWheel.bind(this);

      global.addEventListener('keydown', this._onKeyDown);
      global.addEventListener('keyup', this._onKeyUp);
      global.addEventListener('blur', this._onBlur);
      global.addEventListener('wheel', this._onWheel, { passive: false });
    }

    /**
     * Registers a callback triggered when the user presses a pause key.
     * @param {Function} callback
     */
    onPauseToggle(callback) {
      this._pauseListeners.push(callback);
    }

    /**
     * Registers a callback triggered when the user presses the mute toggle key.
     * @param {Function} callback
     */
    onSoundToggle(callback) {
      this._soundListeners.push(callback);
    }

    /**
     * Registers a callback triggered when the user shifts gravity direction (KeyG).
     * @param {Function} callback
     */
    onGravityShift(callback) {
      this._gravityListeners.push(callback);
    }

    /**
     * Registers a callback triggered on discrete gameplay control actions.
     * @param {Function} callback
     */
    onAction(callback) {
      this._actionListeners.push(callback);
    }

    /**
     * Returns -1 (port/left), 0 (neutral), or +1 (starboard/right).
     * @returns {number}
     */
    getSteerAxis() {
      const left = this.isPressed('KeyA') || this.isPressed('ArrowLeft');
      const right = this.isPressed('KeyD') || this.isPressed('ArrowRight');
      return (right ? 1 : 0) - (left ? 1 : 0);
    }

    /**
     * Returns +1 (unfurl sails), 0 (hold), or -1 (reef sails).
     * @returns {number}
     */
    getSailAxis() {
      const forward = this.isPressed('KeyW') || this.isPressed('ArrowUp');
      const back = this.isPressed('KeyS') || this.isPressed('ArrowDown');
      return (forward ? 1 : 0) - (back ? 1 : 0);
    }

    /**
     * @param {string} code
     * @returns {boolean}
     */
    isPressed(code) {
      return this.keysDown.has(code);
    }

    /**
     * Releases all tracked keys and detaches DOM listeners.
     */
    destroy() {
      global.removeEventListener('keydown', this._onKeyDown);
      global.removeEventListener('keyup', this._onKeyUp);
      global.removeEventListener('blur', this._onBlur);
      global.removeEventListener('wheel', this._onWheel);
      this.keysDown.clear();
    }

    _handleKeyDown(event) {
      const scrollKeys = [
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Space',
        'PageUp',
        'PageDown',
        'Home',
        'End'
      ];
      if (scrollKeys.includes(event.code)) {
        event.preventDefault();
      }

      if (!event.repeat && (event.code === 'KeyP' || event.code === 'Escape')) {
        for (const listener of this._pauseListeners) {
          listener();
        }
      }

      if (!event.repeat && event.code === 'KeyM') {
        for (const listener of this._soundListeners) {
          listener();
        }
      }

      if (!event.repeat && event.code === 'KeyG') {
        for (const listener of this._gravityListeners) {
          listener();
        }
      }

      const actionKeys = [
        'KeyW',
        'KeyA',
        'KeyS',
        'KeyD',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'KeyG'
      ];
      if (!event.repeat && actionKeys.includes(event.code)) {
        for (const listener of this._actionListeners) {
          listener(event.code);
        }
      }

      this.keysDown.add(event.code);
    }

    _handleWheel(event) {
      event.preventDefault();
    }

    _handleKeyUp(event) {
      this.keysDown.delete(event.code);
    }

    _handleBlur() {
      this.keysDown.clear();
    }
  }

  GS.InputManager = InputManager;
})(window);
