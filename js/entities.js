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
     * Resolves circle-vs-AABB collisions against solid chamber obstacles so the vessel
     * slides cleanly along boundaries instead of passing through them.
     * @param {Array<{ x: number, y: number, w: number, h: number }>} solidBoxes
     */
    resolveSolidCollisions(solidBoxes) {
      const r = this.playArea.SHIP_RADIUS;
      for (const box of solidBoxes || []) {
        const closestX = Math.max(box.x, Math.min(this.x, box.x + box.w));
        const closestY = Math.max(box.y, Math.min(this.y, box.y + box.h));
        let dx = this.x - closestX;
        let dy = this.y - closestY;
        let distSq = dx * dx + dy * dy;

        if (distSq >= r * r) continue;

        if (distSq < 1e-6) {
          // Center inside box: push out along nearest edge
          const leftPen = this.x - box.x;
          const rightPen = box.x + box.w - this.x;
          const topPen = this.y - box.y;
          const bottomPen = box.y + box.h - this.y;
          const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
          if (minPen === leftPen) {
            this.x = box.x - r;
          } else if (minPen === rightPen) {
            this.x = box.x + box.w + r;
          } else if (minPen === topPen) {
            this.y = box.y - r;
          } else {
            this.y = box.y + box.h + r;
          }
          this.speed *= 0.6;
          continue;
        }

        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = r - dist;
        this.x += nx * overlap;
        this.y += ny * overlap;

        const inwardDot = this.vx * nx + this.vy * ny;
        if (inwardDot < 0) {
          this.speed *= 0.72;
        }
      }
      this._clampToPlayArea();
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

  /**
   * Movable cannon & ballast hazard object affected by gravity shifts, predictable roll
   * patterns, level difficulty scaling, and solid collision resolution.
   */
  class BallastObject {
    constructor(spec, config, difficultyScale = 1) {
      this.x = spec.x;
      this.y = spec.y;
      this.w = spec.w;
      this.h = spec.h;
      this.variant = spec.variant || 'ballast';
      this.difficultyScale = difficultyScale;
      this.vx = 0;
      this.vy = 0;
      this.rollPhase = 0;
      this.isWarning = false;
      this.isCollidingWithVessel = false;
      this.playArea = config.PLAY_AREA;
      this.physics = config.BALLAST_PHYSICS;
    }

    /**
     * Damps velocity gently at the start of a gravity transition to keep motion stable.
     */
    onGravityShift() {
      this.vx *= 0.35;
      this.vy *= 0.35;
    }

    /**
     * Advances ballast/cannon physics using fixed sub-steps, gravity pull, predictable
     * deck-roll surge for wheeled cannons, and solid AABB collision resolution.
     * @param {number} dt
     * @param {number} gravityAngle
     * @param {Array<{ x: number, y: number, w: number, h: number }>} solidBoxes
     */
    update(dt, gravityAngle, solidBoxes) {
      if (dt <= 0) return;
      const subSteps = Math.max(1, Math.ceil(dt / (1 / 60)));
      const stepDt = dt / subSteps;
      const scale = this.difficultyScale;
      const accelMag = this.physics.GRAVITY_ACCEL * (this.variant === 'cannon' ? 0.85 * scale : scale);
      const gx = Math.cos(gravityAngle) * accelMag;
      const gy = Math.sin(gravityAngle) * accelMag;

      // Wheeled naval cannons exhibit a predictable tangential deck-roll cycle perpendicular to gravity
      const perpX = -Math.sin(gravityAngle);
      const perpY = Math.cos(gravityAngle);
      const maxSpeed = this.physics.MAX_SPEED * Math.max(0.75, scale);

      for (let step = 0; step < subSteps; step += 1) {
        this.rollPhase += stepDt * 1.35 * scale;
        const rollAccel = this.variant === 'cannon' ? Math.sin(this.rollPhase) * 95 * scale : 0;

        this.vx += (gx + perpX * rollAccel) * stepDt;
        this.vy += (gy + perpY * rollAccel) * stepDt;

        const dragFactor = Math.max(0, 1 - this.physics.WATER_DRAG * stepDt);
        this.vx *= dragFactor;
        this.vy *= dragFactor;

        const speed = Math.hypot(this.vx, this.vy);
        if (speed > maxSpeed) {
          const clampRatio = maxSpeed / speed;
          this.vx *= clampRatio;
          this.vy *= clampRatio;
        }

        // X-axis sweep and solid collision resolution
        this.x += this.vx * stepDt;
        this._resolveAxisCollisions('x', solidBoxes);

        // Y-axis sweep and solid collision resolution
        this.y += this.vy * stepDt;
        this._resolveAxisCollisions('y', solidBoxes);
      }
    }

    /**
     * Returns true when this object poses an active moving hazard or cannon threat.
     * @returns {boolean}
     */
    isHazardActive() {
      const speed = Math.hypot(this.vx, this.vy);
      return this.variant === 'cannon' || speed >= this.physics.CANNON_SPEED_THRESHOLD;
    }

    /**
     * Checks circle-vs-AABB overlap against a circular entity.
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

    getBounds() {
      return { x: this.x, y: this.y, w: this.w, h: this.h };
    }

    _resolveAxisCollisions(axis, solidBoxes) {
      const rest = this.physics.RESTITUTION;
      const area = this.playArea;

      if (axis === 'x') {
        if (this.x < area.LEFT) {
          this.x = area.LEFT;
          if (this.vx < 0) this.vx = -this.vx * rest;
        } else if (this.x + this.w > area.RIGHT) {
          this.x = area.RIGHT - this.w;
          if (this.vx > 0) this.vx = -this.vx * rest;
        }
      } else {
        if (this.y < area.TOP) {
          this.y = area.TOP;
          if (this.vy < 0) this.vy = -this.vy * rest;
        } else if (this.y + this.h > area.BOTTOM) {
          this.y = area.BOTTOM - this.h;
          if (this.vy > 0) this.vy = -this.vy * rest;
        }
      }

      for (const box of solidBoxes || []) {
        if (box === this || !this._overlaps(box)) continue;

        if (axis === 'x') {
          if (this.vx > 0) {
            this.x = box.x - this.w;
            this.vx = -this.vx * rest;
          } else if (this.vx < 0) {
            this.x = box.x + box.w;
            this.vx = -this.vx * rest;
          } else {
            const pushLeft = this.x + this.w - box.x;
            const pushRight = box.x + box.w - this.x;
            this.x = pushLeft <= pushRight ? box.x - this.w : box.x + box.w;
          }
        } else {
          if (this.vy > 0) {
            this.y = box.y - this.h;
            this.vy = -this.vy * rest;
          } else if (this.vy < 0) {
            this.y = box.y + box.h;
            this.vy = -this.vy * rest;
          } else {
            const pushUp = this.y + this.h - box.y;
            const pushDown = box.y + box.h - this.y;
            this.y = pushUp <= pushDown ? box.y - this.h : box.y + box.h;
          }
        }
      }
    }

    _overlaps(box) {
      return (
        this.x < box.x + box.w &&
        this.x + this.w > box.x &&
        this.y < box.y + box.h &&
        this.y + this.h > box.y
      );
    }
  }

  GS.Galleon = Galleon;
  GS.CelestialWaypoint = CelestialWaypoint;
  GS.MovingShoal = MovingShoal;
  GS.BallastObject = BallastObject;
})(window);
