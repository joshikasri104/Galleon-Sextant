(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Player-controlled miniature exploration vessel inside the sunken galleon cabin.
   */
  class Galleon {
    constructor(config) {
      this.cfg = config.SHIP;
      this.playArea = config.PLAY_AREA;
      this.reset();
    }

    /**
     * Resets the vessel to the specified starting coordinates or default cabin anchor.
     * @param {{ x: number, y: number }} [startPos]
     * @param {number} [startHeading]
     */
    reset(startPos, startHeading) {
      this.x = startPos ? startPos.x : this.cfg.START_X;
      this.y = startPos ? startPos.y : this.cfg.START_Y;
      this.heading = typeof startHeading === 'number' ? startHeading : this.cfg.START_HEADING_RAD;
      this.sailTrim = 0.35;
      this.speed = 0;
      this.vx = 0;
      this.vy = 0;
      this.wake = [];
      this._wakeTimer = 0;
    }

    /**
     * Advances helm steering, sail propulsion, gravity drift, boundary clamping, and wake bubbles.
     * @param {number} dt
     * @param {{ steer: number, sail: number }} controls
     * @param {number} currentAngle
     * @param {number} gravityAngle
     */
    update(dt, controls, currentAngle, gravityAngle = Math.PI / 2) {
      this.sailTrim = Math.max(0, Math.min(1, this.sailTrim + controls.sail * this.cfg.SAIL_ADJUST_RATE * dt));

      const turnFactor = 0.45 + 0.55 * (this.speed / this.cfg.MAX_SPEED);
      this.heading += controls.steer * this.cfg.TURN_RATE_RAD * turnFactor * dt;

      // Underwater current alignment gives a subtle boost.
      const currentAlignment = Math.cos(this.heading - currentAngle);
      const currentMultiplier = 0.8 + 0.25 * (currentAlignment + 1) * 0.5;
      const targetSpeed = this.sailTrim * this.cfg.MAX_SPEED * currentMultiplier;

      this.speed += (targetSpeed - this.speed) * Math.min(1, this.cfg.DRAG * dt);
      const gravDriftX = Math.cos(gravityAngle) * this.cfg.GRAVITY_DRIFT;
      const gravDriftY = Math.sin(gravityAngle) * this.cfg.GRAVITY_DRIFT;

      this.vx = Math.cos(this.heading) * this.speed + gravDriftX;
      this.vy = Math.sin(this.heading) * this.speed + gravDriftY;

      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this._clampToPlayArea();
      this._updateWake(dt);
    }

    /**
     * Returns compass heading in degrees [0, 360) where 0° is North.
     * @returns {number}
     */
    getCompassDegrees() {
      return GS.radToCompassDegrees(this.heading);
    }

    /**
     * Returns current speed converted to knots.
     * @returns {number}
     */
    getSpeedKnots() {
      return this.speed * this.cfg.KNOTS_PER_PX;
    }

    /**
     * Computes absolute angular error (degrees) between vessel heading and target waypoint.
     * @param {{ x: number, y: number }} target
     * @returns {number}
     */
    getBearingDeltaDegrees(target) {
      const targetAngle = Math.atan2(target.y - this.y, target.x - this.x);
      let diff = targetAngle - this.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return Math.abs((diff * 180) / Math.PI);
    }

    _clampToPlayArea() {
      const { LEFT, TOP, RIGHT, BOTTOM, SHIP_RADIUS } = this.playArea;
      const minX = LEFT + SHIP_RADIUS;
      const maxX = RIGHT - SHIP_RADIUS;
      const minY = TOP + SHIP_RADIUS;
      const maxY = BOTTOM - SHIP_RADIUS;

      if (this.x < minX) {
        this.x = minX;
        this.speed *= 0.88;
      } else if (this.x > maxX) {
        this.x = maxX;
        this.speed *= 0.88;
      }

      if (this.y < minY) {
        this.y = minY;
        this.speed *= 0.88;
      } else if (this.y > maxY) {
        this.y = maxY;
        this.speed *= 0.88;
      }
    }

    _updateWake(dt) {
      this._wakeTimer += dt;
      if (this._wakeTimer >= this.cfg.WAKE_INTERVAL && this.speed > 12) {
        this._wakeTimer = 0;
        const sternX = this.x - Math.cos(this.heading) * 20;
        const sternY = this.y - Math.sin(this.heading) * 20;
        this.wake.push({ x: sternX, y: sternY, alpha: 1 });
        if (this.wake.length > this.cfg.MAX_WAKE_POINTS) {
          this.wake.shift();
        }
      }

      for (let i = this.wake.length - 1; i >= 0; i -= 1) {
        this.wake[i].alpha -= dt * 0.55;
        this.wake[i].y -= dt * 10;
        if (this.wake[i].alpha <= 0) {
          this.wake.splice(i, 1);
        }
      }
    }
  }

  /**
   * Celestial sextant waypoint positioned inside the sunken galleon chamber.
   */
  class CelestialWaypoint {
    constructor(x, y, label) {
      this.x = x;
      this.y = y;
      this.label = label;
      this.pulsePhase = 0;
      this.armOffset = 0;
      this.isOpticallyLocked = false;
      this.incomingRayAngle = null;
      this.reflectionErrorDeg = 180;
    }

    /**
     * Connects live horizon-mirror reflection results to the sextant mechanism.
     * @param {{ aligned: boolean, incomingRayAngle: number | null, errorDeg: number }} trace
     */
    applyReflectionState(trace) {
      if (!trace) return;
      this.isOpticallyLocked = Boolean(trace.aligned);
      this.incomingRayAngle = trace.incomingRayAngle;
      this.reflectionErrorDeg = typeof trace.errorDeg === 'number' ? trace.errorDeg : 180;
    }

    update(dt) {
      this.pulsePhase += dt * (this.isOpticallyLocked ? 3.8 : 2.2);
    }
  }

  /**
   * Animated patrol shoal moving horizontally between defined chamber bounds.
   */
  class MovingShoal {
    constructor(spec) {
      this.x = spec.x;
      this.y = spec.y;
      this.w = spec.w;
      this.h = spec.h;
      this.speed = Math.abs(spec.speed);
      this.dir = spec.speed >= 0 ? 1 : -1;
      this.minX = spec.minX;
      this.maxX = spec.maxX;
      this.phase = Math.random() * Math.PI * 2;
    }

    /**
     * Advances horizontal patrol movement and reverses cleanly at bounds.
     * @param {number} dt
     */
    update(dt) {
      this.x += this.speed * this.dir * dt;
      if (this.x <= this.minX) {
        this.x = this.minX;
        this.dir = 1;
      } else if (this.x + this.w >= this.maxX) {
        this.x = this.maxX - this.w;
        this.dir = -1;
      }
    }

    /**
     * Returns explicit axis-aligned bounds for rendering and collision checks.
     * @returns {{ x: number, y: number, w: number, h: number }}
     */
    getBounds() {
      return { x: this.x, y: this.y, w: this.w, h: this.h };
    }
  }

  GS.Galleon = Galleon;
  GS.CelestialWaypoint = CelestialWaypoint;
  GS.MovingShoal = MovingShoal;
})(window);
