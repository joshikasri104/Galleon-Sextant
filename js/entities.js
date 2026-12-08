(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Player-controlled sailing vessel with heading, sail trim, and wake trail.
   */
  class Galleon {
    constructor(config) {
      this.cfg = config.SHIP;
      this.worldWidth = config.WORLD_WIDTH;
      this.worldHeight = config.WORLD_HEIGHT;
      this.reset();
    }

    /**
     * Resets the galleon to its starting position and trim.
     */
    reset() {
      this.x = this.cfg.START_X;
      this.y = this.cfg.START_Y;
      this.heading = this.cfg.START_HEADING_RAD;
      this.sailTrim = 0.35;
      this.speed = 0;
      this.vx = 0;
      this.vy = 0;
      this.wake = [];
      this._wakeTimer = 0;
    }

    /**
     * Advances ship physics, helm turning, sail trim, and world wrapping.
     * @param {number} dt
     * @param {{ steer: number, sail: number }} controls
     * @param {number} windAngle
     */
    update(dt, controls, windAngle) {
      this.sailTrim = Math.max(0, Math.min(1, this.sailTrim + controls.sail * this.cfg.SAIL_ADJUST_RATE * dt));

      const turnFactor = 0.45 + 0.55 * (this.speed / this.cfg.MAX_SPEED);
      this.heading += controls.steer * this.cfg.TURN_RATE_RAD * turnFactor * dt;

      // Wind alignment gives a subtle boost when running with the wind.
      const windAlignment = Math.cos(this.heading - windAngle);
      const windMultiplier = 0.8 + 0.25 * (windAlignment + 1) * 0.5;
      const targetSpeed = this.sailTrim * this.cfg.MAX_SPEED * windMultiplier;

      this.speed += (targetSpeed - this.speed) * Math.min(1, this.cfg.DRAG * dt);
      this.vx = Math.cos(this.heading) * this.speed;
      this.vy = Math.sin(this.heading) * this.speed;

      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this._wrapAroundWorld();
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

    _wrapAroundWorld() {
      const margin = 36;
      if (this.x < -margin) this.x = this.worldWidth + margin;
      else if (this.x > this.worldWidth + margin) this.x = -margin;

      if (this.y < -margin) this.y = this.worldHeight + margin;
      else if (this.y > this.worldHeight + margin) this.y = -margin;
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
        if (this.wake[i].alpha <= 0) {
          this.wake.splice(i, 1);
        }
      }
    }
  }

  /**
   * Celestial navigation waypoint placeholder for Phase 1 sextant bearing lines.
   */
  class CelestialWaypoint {
    constructor(x, y, label) {
      this.x = x;
      this.y = y;
      this.label = label;
      this.pulsePhase = 0;
    }

    update(dt) {
      this.pulsePhase += dt * 2.2;
    }
  }

  GS.Galleon = Galleon;
  GS.CelestialWaypoint = CelestialWaypoint;
})(window);
