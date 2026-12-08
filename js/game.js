(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Coordinates the game loop, state transitions, entity updates, rendering, and HUD sync.
   */
  class Game {
    constructor(elements) {
      this.cfg = GS.CONFIG;
      this.elements = elements;
      this.state = this.cfg.GAME_STATES.TITLE;
      this.elapsedTime = 0;
      this.lastFrameTime = 0;
      this._rafId = null;

      this.input = new GS.InputManager();
      this.galleon = new GS.Galleon(this.cfg);
      this.waypoint = new GS.CelestialWaypoint(940, 210, 'Sextant Sighting');
      this.renderer = new GS.Renderer(elements.canvas, this.cfg);
      this._resizeObserver = null;

      this._bindEvents();
      this._syncOverlay();
      this._syncHud();
    }

    /**
     * Starts the requestAnimationFrame loop.
     */
    start() {
      if (this._rafId !== null) return;
      this.lastFrameTime = performance.now();
      const tick = (now) => {
        const rawDt = (now - this.lastFrameTime) / 1000;
        this.lastFrameTime = now;
        const dt = Math.min(Math.max(rawDt, 0), this.cfg.MAX_DT);

        this._update(dt);
        this._render();
        this._rafId = global.requestAnimationFrame(tick);
      };
      this._rafId = global.requestAnimationFrame(tick);
    }

    /**
     * Transitions from TITLE or PAUSED into active gameplay.
     */
    play() {
      this.state = this.cfg.GAME_STATES.PLAYING;
      this._syncOverlay();
      this._syncHud();
    }

    /**
     * Toggles between PLAYING and PAUSED states.
     */
    togglePause() {
      const { PLAYING, PAUSED } = this.cfg.GAME_STATES;
      if (this.state === PLAYING) {
        this.state = PAUSED;
      } else if (this.state === PAUSED) {
        this.state = PLAYING;
      }
      this._syncOverlay();
      this._syncHud();
    }

    _bindEvents() {
      this.elements.startBtn.addEventListener('click', () => this.play());
      this.input.onPauseToggle(() => this.togglePause());
      global.addEventListener('resize', () => this.renderer.resize());

      if (typeof global.ResizeObserver === 'function') {
        this._resizeObserver = new global.ResizeObserver(() => this.renderer.resize());
        this._resizeObserver.observe(this.elements.canvas);
      }
    }

    _update(dt) {
      this.elapsedTime += dt;
      this.renderer.updateAmbient(dt, this.cfg.WIND.ANGLE_RAD);
      this.waypoint.update(dt);

      if (this.state !== this.cfg.GAME_STATES.PLAYING) {
        return;
      }

      const controls = {
        steer: this.input.getSteerAxis(),
        sail: this.input.getSailAxis()
      };
      this.galleon.update(dt, controls, this.cfg.WIND.ANGLE_RAD);
      this._syncHud();
    }

    _render() {
      this.renderer.render({
        galleon: this.galleon,
        waypoint: this.waypoint,
        elapsedTime: this.elapsedTime,
        windAngle: this.cfg.WIND.ANGLE_RAD
      });
    }

    _syncOverlay() {
      const { overlay, overlayTitle, overlaySubtitle, startBtn } = this.elements;
      const { TITLE, PAUSED } = this.cfg.GAME_STATES;

      if (this.state === TITLE) {
        overlay.classList.add('visible');
        overlayTitle.textContent = 'Galleon Sextant';
        overlaySubtitle.textContent =
          'Explore the flooded timber cabin of the sunken galleon and align your brass sextant.';
        startBtn.textContent = 'Set Sail';
      } else if (this.state === PAUSED) {
        overlay.classList.add('visible');
        overlayTitle.textContent = 'Voyage Paused';
        overlaySubtitle.textContent = 'Press Resume or P / Esc to return to the helm.';
        startBtn.textContent = 'Resume Voyage';
      } else {
        overlay.classList.remove('visible');
      }
    }

    _syncHud() {
      const headingDeg = Math.round(this.galleon.getCompassDegrees())
        .toString()
        .padStart(3, '0');
      const speedKnots = this.galleon.getSpeedKnots().toFixed(1);
      const windDeg = Math.round(GS.radToCompassDegrees(this.cfg.WIND.ANGLE_RAD))
        .toString()
        .padStart(3, '0');

      this.elements.hudHeading.textContent = `${headingDeg}°`;
      this.elements.hudSpeed.textContent = `${speedKnots} kn`;
      this.elements.hudWind.textContent = `${windDeg}° · ${this.cfg.WIND.SPEED_KNOTS} kn`;
      this.elements.hudDepth.textContent = `${this.cfg.WIND.DEPTH_METERS} m`;
      this.elements.hudState.textContent = this.state;
    }
  }

  GS.Game = Game;
})(window);
