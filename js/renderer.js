(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Handles HiDPI scaling and all 2D HTML5 Canvas drawing layers.
   */
  class Renderer {
    constructor(canvas, config) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.cfg = config;
      this.windParticles = this._createWindParticles();
      this.resize();
    }

    /**
     * Matches internal backing buffer to device pixel ratio while preserving logical units.
     */
    resize() {
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      this.canvas.width = this.cfg.WORLD_WIDTH * dpr;
      this.canvas.height = this.cfg.WORLD_HEIGHT * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    /**
     * Advances decorative ambient wave/wind motion.
     * @param {number} dt
     * @param {number} windAngle
     */
    updateAmbient(dt, windAngle) {
      const speed = 55;
      const dx = Math.cos(windAngle) * speed * dt;
      const dy = Math.sin(windAngle) * speed * dt;

      for (const p of this.windParticles) {
        p.x = (p.x + dx + this.cfg.WORLD_WIDTH) % this.cfg.WORLD_WIDTH;
        p.y = (p.y + dy + this.cfg.WORLD_HEIGHT) % this.cfg.WORLD_HEIGHT;
      }
    }

    /**
     * Renders the complete frame for the current world state.
     * @param {{ galleon: Object, waypoint: Object, elapsedTime: number, windAngle: number }} scene
     */
    render(scene) {
      const { ctx } = this;
      const { WORLD_WIDTH: w, WORLD_HEIGHT: h } = this.cfg;

      ctx.clearRect(0, 0, w, h);
      this._drawOcean(scene.elapsedTime);
      this._drawChartGrid();
      this._drawWindStreams(scene.windAngle);
      this._drawWaypoint(scene.waypoint, scene.galleon);
      this._drawWake(scene.galleon.wake);
      this._drawGalleon(scene.galleon);
      this._drawCompassRose(w - 78, h - 78, 42, scene.galleon.heading, scene.windAngle);
    }

    _createWindParticles() {
      const particles = [];
      for (let i = 0; i < this.cfg.WIND.STREAM_COUNT; i += 1) {
        particles.push({
          x: Math.random() * this.cfg.WORLD_WIDTH,
          y: Math.random() * this.cfg.WORLD_HEIGHT,
          length: 18 + Math.random() * 26
        });
      }
      return particles;
    }

    _drawOcean(elapsedTime) {
      const { ctx } = this;
      const { WORLD_WIDTH: w, WORLD_HEIGHT: h, COLORS } = this.cfg;

      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, COLORS.OCEAN_TOP);
      grad.addColorStop(1, COLORS.OCEAN_BOTTOM);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle animated ocean swells
      ctx.strokeStyle = COLORS.WAVE_CREST;
      ctx.lineWidth = 1.5;
      for (let row = 48; row < h; row += 72) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 32) {
          const yOffset = Math.sin(x * 0.015 + elapsedTime * 1.4 + row * 0.1) * 6;
          if (x === 0) ctx.moveTo(x, row + yOffset);
          else ctx.lineTo(x, row + yOffset);
        }
        ctx.stroke();
      }
    }

    _drawChartGrid() {
      const { ctx } = this;
      const { WORLD_WIDTH: w, WORLD_HEIGHT: h, COLORS } = this.cfg;
      const step = 80;

      ctx.strokeStyle = COLORS.GRID_LINE;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = step; x < w; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = step; y < h; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
    }

    _drawWindStreams(windAngle) {
      const { ctx } = this;
      const cos = Math.cos(windAngle);
      const sin = Math.sin(windAngle);

      ctx.strokeStyle = this.cfg.COLORS.WIND_STREAM;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (const p of this.windParticles) {
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + cos * p.length, p.y + sin * p.length);
      }
      ctx.stroke();
    }

    _drawWaypoint(waypoint, galleon) {
      if (!waypoint) return;
      const { ctx } = this;
      const pulse = 1 + Math.sin(waypoint.pulsePhase) * 0.15;

      // Dashed sextant sight line from galleon to celestial waypoint
      ctx.save();
      ctx.setLineDash([6, 8]);
      ctx.strokeStyle = 'rgba(230, 194, 110, 0.28)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(galleon.x, galleon.y);
      ctx.lineTo(waypoint.x, waypoint.y);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(waypoint.x, waypoint.y);
      ctx.strokeStyle = this.cfg.COLORS.BEACON_GOLD;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 16 * pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = this.cfg.COLORS.BEACON_GOLD;
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '600 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(waypoint.label, 0, -24);
      ctx.restore();
    }

    _drawWake(wakePoints) {
      const { ctx } = this;
      for (let i = 0; i < wakePoints.length; i += 1) {
        const pt = wakePoints[i];
        const radius = 2.5 + (1 - pt.alpha) * 6;
        ctx.fillStyle = `rgba(210, 235, 250, ${(pt.alpha * 0.28).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawGalleon(galleon) {
      const { ctx } = this;
      const { COLORS } = this.cfg;

      ctx.save();
      ctx.translate(galleon.x, galleon.y);
      ctx.rotate(galleon.heading);

      // Wooden hull
      ctx.fillStyle = COLORS.HULL_FILL;
      ctx.strokeStyle = COLORS.HULL_STROKE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.quadraticCurveTo(10, 12, -18, 10);
      ctx.lineTo(-22, 0);
      ctx.lineTo(-18, -10);
      ctx.quadraticCurveTo(10, -12, 24, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Main sail (bills outward with sailTrim)
      const sailBillow = 5 + galleon.sailTrim * 9;
      ctx.fillStyle = COLORS.SAIL_FILL;
      ctx.beginPath();
      ctx.moveTo(2, -14);
      ctx.quadraticCurveTo(2 + sailBillow, 0, 2, 14);
      ctx.lineTo(-2, 14);
      ctx.quadraticCurveTo(-2 + sailBillow * 0.45, 0, -2, -14);
      ctx.closePath();
      ctx.fill();

      // Bowsprit & mast marker
      ctx.strokeStyle = COLORS.HULL_STROKE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(31, 0);
      ctx.stroke();

      ctx.restore();
    }

    _drawCompassRose(cx, cy, radius, heading, windAngle) {
      const { ctx } = this;
      ctx.save();
      ctx.translate(cx, cy);

      ctx.fillStyle = 'rgba(6, 16, 28, 0.72)';
      ctx.strokeStyle = this.cfg.COLORS.COMPASS_RING;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Cardinal ticks
      ctx.fillStyle = '#e6c26e';
      ctx.font = '700 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', 0, -radius + 10);
      ctx.fillText('S', 0, radius - 10);
      ctx.fillText('E', radius - 10, 0);
      ctx.fillText('W', -radius + 10, 0);

      // Wind indicator arrow
      ctx.save();
      ctx.rotate(windAngle);
      ctx.strokeStyle = 'rgba(143, 198, 232, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-radius * 0.45, 0);
      ctx.lineTo(radius * 0.55, 0);
      ctx.stroke();
      ctx.restore();

      // Ship heading needle
      ctx.save();
      ctx.rotate(heading);
      ctx.fillStyle = '#e6c26e';
      ctx.beginPath();
      ctx.moveTo(radius * 0.55, 0);
      ctx.lineTo(-6, -4);
      ctx.lineTo(-6, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }
  }

  GS.Renderer = Renderer;
})(window);
