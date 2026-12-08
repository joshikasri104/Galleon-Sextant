(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Manages keyboard and canvas pointer/mouse input, translating screen coordinates
   * to logical 1280x720 world coordinates.
   */
  class InputManager {
    constructor(canvas, config) {
      this.canvas = canvas;
      this.cfg = config || GS.CONFIG;
      this.keysDown = new Set();
      this.pointer = { x: 0, y: 0, isDown: false };

      this._pauseListeners = [];
      this._restartListeners = [];
      this._soundListeners = [];
      this._rotateListeners = [];
      this._actionListeners = [];
      this._pointerDownListeners = [];
      this._pointerMoveListeners = [];
      this._pointerUpListeners = [];

      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onKeyUp = this._handleKeyUp.bind(this);
      this._onBlur = this._handleBlur.bind(this);
      this._onWheel = this._handleWheel.bind(this);
      this._onMouseDown = this._handleMouseDown.bind(this);
      this._onMouseMove = this._handleMouseMove.bind(this);
      this._onMouseUp = this._handleMouseUp.bind(this);

      global.addEventListener('keydown', this._onKeyDown);
      global.addEventListener('keyup', this._onKeyUp);
      global.addEventListener('blur', this._onBlur);
      global.addEventListener('wheel', this._onWheel, { passive: false });

      if (this.canvas) {
        this.canvas.addEventListener('mousedown', this._onMouseDown);
        this.canvas.addEventListener('mousemove', this._onMouseMove);
      }
      global.addEventListener('mouseup', this._onMouseUp);
    }

    onPauseToggle(callback) {
      this._pauseListeners.push(callback);
    }

    onRestart(callback) {
      this._restartListeners.push(callback);
    }

    onSoundToggle(callback) {
      this._soundListeners.push(callback);
    }

    /**
     * Registers a callback for keyboard rotation (-1 CCW via Q, +1 CW via E).
     * @param {Function} callback
     */
    onRotate(callback) {
      this._rotateListeners.push(callback);
    }

    /**
     * Registers a callback for discrete movement/helm actions (WASD / Arrow keys).
     * @param {Function} callback
     */
    onAction(callback) {
      this._actionListeners.push(callback);
    }

    onPointerDown(callback) {
      this._pointerDownListeners.push(callback);
    }

    onPointerMove(callback) {
      this._pointerMoveListeners.push(callback);
    }

    onPointerUp(callback) {
      this._pointerUpListeners.push(callback);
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
     * Converts client/viewport coordinates to logical 1280x720 canvas coordinates.
     * @param {number} clientX
     * @param {number} clientY
     * @returns {{ x: number, y: number }}
     */
    clientToWorld(clientX, clientY) {
      if (!this.canvas || !this.canvas.getBoundingClientRect) {
        return { x: clientX, y: clientY };
      }
      const rect = this.canvas.getBoundingClientRect();
      const width = rect.width > 0 ? rect.width : this.cfg.WORLD_WIDTH;
      const height = rect.height > 0 ? rect.height : this.cfg.WORLD_HEIGHT;
      return {
        x: ((clientX - rect.left) / width) * this.cfg.WORLD_WIDTH,
        y: ((clientY - rect.top) / height) * this.cfg.WORLD_HEIGHT
      };
    }

    destroy() {
      global.removeEventListener('keydown', this._onKeyDown);
      global.removeEventListener('keyup', this._onKeyUp);
      global.removeEventListener('blur', this._onBlur);
      global.removeEventListener('wheel', this._onWheel);
      if (this.canvas) {
        this.canvas.removeEventListener('mousedown', this._onMouseDown);
        this.canvas.removeEventListener('mousemove', this._onMouseMove);
      }
      global.removeEventListener('mouseup', this._onMouseUp);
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

      if (!event.repeat) {
        if (event.code === 'KeyP' || event.code === 'Escape') {
          this._emit(this._pauseListeners);
        } else if (event.code === 'KeyR') {
          this._emit(this._restartListeners);
        } else if (event.code === 'KeyM') {
          this._emit(this._soundListeners);
        } else if (event.code === 'KeyQ') {
          this._emit(this._rotateListeners, {
            dir: -1,
            stepRad: event.shiftKey ? Math.PI / 60 : Math.PI / 12
          });
        } else if (event.code === 'KeyE') {
          this._emit(this._rotateListeners, {
            dir: 1,
            stepRad: event.shiftKey ? Math.PI / 60 : Math.PI / 12
          });
        }

        const movementActionKeys = [
          'KeyW',
          'KeyA',
          'KeyS',
          'KeyD',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight'
        ];
        if (movementActionKeys.includes(event.code)) {
          this._emit(this._actionListeners, event.code);
        }
      }

      this.keysDown.add(event.code);
    }

    _handleKeyUp(event) {
      this.keysDown.delete(event.code);
    }

    _handleBlur() {
      this.keysDown.clear();
      this.pointer.isDown = false;
    }

    _handleWheel(event) {
      event.preventDefault();
    }

    _handleMouseDown(event) {
      if (typeof event.button === 'number' && event.button !== 0) return;
      const worldPt = this.clientToWorld(event.clientX, event.clientY);
      this.pointer.x = worldPt.x;
      this.pointer.y = worldPt.y;
      this.pointer.isDown = true;
      this._emit(this._pointerDownListeners, worldPt);
    }

    _handleMouseMove(event) {
      const worldPt = this.clientToWorld(event.clientX, event.clientY);
      this.pointer.x = worldPt.x;
      this.pointer.y = worldPt.y;
      this._emit(this._pointerMoveListeners, worldPt);
    }

    _handleMouseUp(event) {
      if (!this.pointer.isDown) return;
      const worldPt = this.clientToWorld(event.clientX, event.clientY);
      this.pointer.x = worldPt.x;
      this.pointer.y = worldPt.y;
      this.pointer.isDown = false;
      this._emit(this._pointerUpListeners, worldPt);
    }

    _emit(listeners, payload) {
      for (const listener of listeners) {
        listener(payload);
      }
    }
  }

  GS.InputManager = InputManager;
})(window);
