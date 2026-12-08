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
      this._updateWake(dt, gravityAngle);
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

    _updateWake(dt, gravityAngle = Math.PI / 2) {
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

      const buoyantX = -Math.cos(gravityAngle) * 12 * dt;
      const buoyantY = -Math.sin(gravityAngle) * 12 * dt;
      for (let i = this.wake.length - 1; i >= 0; i -= 1) {
        this.wake[i].alpha -= dt * 0.55;
        this.wake[i].x += buoyantX;
        this.wake[i].y += buoyantY;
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
   * Animated patrol shoal supporting horizontal, vertical, and oscillating movement patterns.
   */
  class MovingShoal {
    constructor(spec) {
      this.x = spec.x;
      this.y = spec.y;
      this.w = spec.w;
      this.h = spec.h;
      this.anchorX = spec.x;
      this.anchorY = spec.y;
      this.speed = Math.abs(spec.speed);
      this.dir = spec.speed >= 0 ? 1 : -1;
      this.pattern = spec.pattern || 'horizontal';
      this.variant = spec.variant || 'fish';
      this.minX = typeof spec.minX === 'number' ? spec.minX : 120;
      this.maxX = typeof spec.maxX === 'number' ? spec.maxX : 1160;
      this.minY = typeof spec.minY === 'number' ? spec.minY : 110;
      this.maxY = typeof spec.maxY === 'number' ? spec.maxY : 590;
      this.ampX = typeof spec.ampX === 'number' ? spec.ampX : 90;
      this.ampY = typeof spec.ampY === 'number' ? spec.ampY : 55;
      this.phase = 0;
      this.isDangerNear = false;
    }

    /**
     * Continuously updates shoal position according to its movement pattern and active gravity.
     * @param {number} dt
     * @param {number} [gravityAngle]
     */
    update(dt, gravityAngle = Math.PI / 2) {
      if (this.pattern === 'vertical') {
        const gravBoost = 1 + Math.sin(gravityAngle) * this.dir * 0.18;
        this.y += this.speed * gravBoost * this.dir * dt;
        if (this.y <= this.minY) {
          this.y = this.minY;
          this.dir = 1;
        } else if (this.y + this.h >= this.maxY) {
          this.y = this.maxY - this.h;
          this.dir = -1;
        }
        return;
      }

      if (this.pattern === 'oscillate') {
        const angularRate = this.speed / Math.max(40, this.ampX);
        const prevX = this.x;
        this.phase += angularRate * dt;
        this.x = this.anchorX + Math.sin(this.phase) * this.ampX + Math.cos(gravityAngle) * 14;
        this.y = this.anchorY + Math.sin(this.phase * 2) * this.ampY * 0.65 + Math.sin(gravityAngle) * 10;
        this.dir = this.x >= prevX ? 1 : -1;
        return;
      }

      // Default horizontal patrol modulated by horizontal gravity component
      const gravBoost = 1 + Math.cos(gravityAngle) * this.dir * 0.18;
      this.x += this.speed * gravBoost * this.dir * dt;
      if (this.x <= this.minX) {
        this.x = this.minX;
        this.dir = 1;
      } else if (this.x + this.w >= this.maxX) {
        this.x = this.maxX - this.w;
        this.dir = -1;
      }
    }

    /**
     * Checks circle-vs-AABB overlap against a circular object (e.g. vessel or mirror/target).
     * @param {{ x: number, y: number }} center
     * @param {number} radius
     * @returns {boolean}
     */
    collidesWithCircle(center, radius) {
      const closestX = Math.max(this.x, Math.min(center.x, this.x + this.w));
      const closestY = Math.max(this.y, Math.min(center.y, this.y + this.h));
      const dx = center.x - closestX;
      const dy = center.y - closestY;
      return dx * dx + dy * dy <= radius * radius;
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
