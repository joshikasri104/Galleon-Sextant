(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Handles responsive HiDPI canvas scaling and renders the underwater sunken galleon scene.
   */
  class Renderer {
    constructor(canvas, config) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.cfg = config;
      this.windParticles = this._createWindParticles();
      this.bubbles = this._createBubbles();
      this.motes = this._createMotes();
      this.kelpStrands = this._createKelpStrands();
      this.fish = this._createFish();
      this._cachedOceanGrad = null;
      this._cachedWinGrad = null;
      this._cachedRayGrad = null;
      this.resize();
    }

    /**
     * Scales backing canvas resolution to match the responsive CSS box and devicePixelRatio
     * while preserving a 1280x720 logical coordinate system.
     */
    resize() {
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const rect = this.canvas.getBoundingClientRect ? this.canvas.getBoundingClientRect() : null;
      const cssWidth = rect && rect.width > 0 ? rect.width : this.cfg.WORLD_WIDTH;
      const cssHeight = rect && rect.height > 0 ? rect.height : this.cfg.WORLD_HEIGHT;

      const targetW = Math.max(1, Math.round(cssWidth * dpr));
      const targetH = Math.max(1, Math.round(cssHeight * dpr));
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }

      const scaleX = targetW / this.cfg.WORLD_WIDTH;
      const scaleY = targetH / this.cfg.WORLD_HEIGHT;
      this.ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    }

    /**
     * Advances ambient underwater motion (currents, bubbles rising opposite gravity, motes, and fish).
     * @param {number} dt
     * @param {number} currentAngle
     * @param {number} [gravityAngle]
     */
    updateAmbient(dt, currentAngle, gravityAngle = Math.PI / 2) {
      const { WORLD_WIDTH: w, WORLD_HEIGHT: h } = this.cfg;
      const dx = Math.cos(currentAngle) * 42 * dt;
      const dy = Math.sin(currentAngle) * 42 * dt;
      const riseX = -Math.cos(gravityAngle);
      const riseY = -Math.sin(gravityAngle);

      for (const p of this.windParticles) {
        p.x = (p.x + dx + w) % w;
        p.y = (p.y + dy + h) % h;
      }

      for (const b of this.bubbles) {
        b.x = (b.x + riseX * b.speed * dt + w) % w;
        b.y = (b.y + riseY * b.speed * dt + h) % h;
      }

      const gravX = Math.cos(gravityAngle) * 14 * dt;
      const gravY = Math.sin(gravityAngle) * 14 * dt;
      for (const m of this.motes) {
        m.x = (m.x + (dx * 0.35 + gravX + m.vx * dt) + w) % w;
        m.y = (m.y + (gravY + m.vy * dt) + h) % h;
      }

      for (const f of this.fish) {
        f.x += f.speed * f.dir * dt;
        if (f.dir > 0 && f.x > w + 80) f.x = -80;
        if (f.dir < 0 && f.x < -80) f.x = w + 80;
      }
    }

    /**
     * Renders every visual layer of the sunken galleon environment and active entities.
     * @param {{ galleon: Object, waypoint: Object, elapsedTime: number, windAngle: number }} scene
     */
    render(scene) {
      const { ctx } = this;
      const { WORLD_WIDTH: w, WORLD_HEIGHT: h } = this.cfg;

      ctx.clearRect(0, 0, w, h);
      ctx.save();
      if (scene.collisionFlash && scene.collisionFlash.active) {
        const t = scene.collisionFlash.elapsed / scene.collisionFlash.duration;
        const mag = (1 - t) * 4;
        ctx.translate(Math.sin(t * 40) * mag, Math.cos(t * 32) * mag);
      }
      this._drawAbyssalOceanBackdrop(scene.elapsedTime);
      this._drawSternGalleryWindows(scene.elapsedTime);
      this._drawOceanLightShafts(scene.elapsedTime);
      this._drawWoodenCabinInterior(scene.elapsedTime);
      this._drawNauticalProps(scene.elapsedTime);
      this._drawPlayAreaFrame();
      this._drawSafeSeaLane(
        scene.startPos,
        scene.waypoint,
        Boolean(scene.sextantTrace && scene.sextantTrace.aligned),
        scene.laneHalfWidth
      );
      GS.Sprites.drawSafeRouteIndicators(
        ctx,
        scene.routeAnalysis,
        Boolean(scene.sextantTrace && scene.sextantTrace.aligned)
      );
      GS.Sprites.drawSextantBeam(
        ctx,
        scene.startPos,
        scene.sextantTrace,
        this.cfg.COLORS,
        scene.elapsedTime
      );
      this._drawEnvironmentSprites(
        scene.environment,
        scene.movingShoals,
        scene.elapsedTime,
        scene.sextantTrace
      );
      this._drawUnderwaterParticles(scene.windAngle);
      this._drawWaypoint(scene.waypoint, scene.galleon, scene.elapsedTime);
      this._drawWake(scene.galleon.wake);
      this._drawGalleon(scene.galleon);
      if (scene.hoveredObject && (!scene.selectedObject || scene.hoveredObject.ref !== scene.selectedObject.ref)) {
        GS.Sprites.drawSelectionHighlight(ctx, scene.hoveredObject, scene.elapsedTime, true);
      }
      if (scene.selectedObject) {
        GS.Sprites.drawSelectionHighlight(ctx, scene.selectedObject, scene.elapsedTime, false);
      }
      if (scene.alignmentEffect && scene.alignmentEffect.active) {
        GS.Sprites.drawAlignmentEffect(ctx, scene.alignmentEffect);
      }
      if (scene.routeCharted) {
        GS.Sprites.drawChartedConfirmation(ctx, scene.startPos, scene.waypoint, scene.elapsedTime);
        GS.Sprites.drawVictoryCelebration(ctx, scene.startPos, scene.waypoint, scene.victoryEffect);
      }
      if (scene.gravityTransition && scene.gravityTransition.active) {
        GS.Sprites.drawGravityTransition(ctx, scene.gravityTransition, w, h);
      }
      if (scene.tutorialStep) {
        GS.Sprites.drawTutorialBanner(ctx, scene.tutorialStep, w);
      } else if (scene.gravityWarning) {
        GS.Sprites.drawGravityWarning(ctx, scene.gravityWarning, w, scene.elapsedTime);
      }
      if (scene.feedbackRipple) {
        GS.Sprites.drawFeedbackRipple(ctx, scene.feedbackRipple);
      }
      if (scene.collisionFlash && scene.collisionFlash.active) {
        GS.Sprites.drawCollisionFlash(ctx, scene.collisionFlash, w, h);
      }
      this._drawCompassRose(
        w - 146,
        h - 134,
        38,
        scene.galleon.heading,
        scene.windAngle,
        scene.gravityAngle,
        scene.gravityWarning ? scene.gravityWarning.angleRad : null
      );
      ctx.restore();
    }

    _createWindParticles() {
      const particles = [];
      for (let i = 0; i < this.cfg.WIND.STREAM_COUNT; i += 1) {
        particles.push({
          x: Math.random() * this.cfg.WORLD_WIDTH,
          y: Math.random() * this.cfg.WORLD_HEIGHT,
          length: 16 + Math.random() * 24
        });
      }
      return particles;
    }

    _createBubbles() {
      const bubbles = [];
      for (let i = 0; i < this.cfg.UNDERWATER.BUBBLE_COUNT; i += 1) {
        bubbles.push({
          x: 110 + Math.random() * (this.cfg.WORLD_WIDTH - 220),
          y: Math.random() * this.cfg.WORLD_HEIGHT,
          r: 1.8 + Math.random() * 4.2,
          speed: 22 + Math.random() * 38,
          phase: Math.random() * Math.PI * 2
        });
      }
      return bubbles;
    }

    _createMotes() {
      const motes = [];
      for (let i = 0; i < this.cfg.UNDERWATER.MOTE_COUNT; i += 1) {
        motes.push({
          x: Math.random() * this.cfg.WORLD_WIDTH,
          y: Math.random() * this.cfg.WORLD_HEIGHT,
          r: 0.8 + Math.random() * 1.8,
          vx: -8 + Math.random() * 16,
          vy: -6 + Math.random() * 12,
          alpha: 0.15 + Math.random() * 0.35
        });
      }
      return motes;
    }

    _createKelpStrands() {
      const strands = [];
      const count = this.cfg.UNDERWATER.KELP_COUNT;
      for (let i = 0; i < count; i += 1) {
        strands.push({
          x: 240 + (i / (count - 1)) * 800 + (Math.random() - 0.5) * 35,
          baseY: 560,
          height: 120 + Math.random() * 150,
          phase: Math.random() * Math.PI * 2
        });
      }
      return strands;
    }

    _createFish() {
      const fish = [];
      for (let i = 0; i < this.cfg.UNDERWATER.FISH_COUNT; i += 1) {
        fish.push({
          x: Math.random() * this.cfg.WORLD_WIDTH,
          y: 165 + Math.random() * 270,
          size: 8 + Math.random() * 10,
          speed: 18 + Math.random() * 22,
          dir: i % 2 === 0 ? 1 : -1
        });
      }
      return fish;
    }

    _drawAbyssalOceanBackdrop(elapsedTime) {
      const { ctx } = this;
      const { WORLD_WIDTH: w, WORLD_HEIGHT: h, COLORS } = this.cfg;

      if (!this._cachedOceanGrad) {
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, COLORS.OCEAN_SURFACE);
        grad.addColorStop(0.32, COLORS.OCEAN_TOP);
        grad.addColorStop(1, COLORS.OCEAN_BOTTOM);
        this._cachedOceanGrad = grad;
      }
      ctx.fillStyle = this._cachedOceanGrad;
      ctx.fillRect(0, 0, w, h);

      // Swaying distant kelp and coral silhouettes visible outside the hull windows
      ctx.strokeStyle = 'rgba(12, 54, 62, 0.55)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      for (const strand of this.kelpStrands) {
        ctx.beginPath();
        ctx.moveTo(strand.x, strand.baseY);
        const sway1 = Math.sin(elapsedTime * 1.1 + strand.phase) * 16;
        const sway2 = Math.sin(elapsedTime * 1.1 + strand.phase + 1.2) * 24;
        ctx.bezierCurveTo(
          strand.x + sway1,
          strand.baseY - strand.height * 0.4,
          strand.x - sway1,
          strand.baseY - strand.height * 0.75,
          strand.x + sway2,
          strand.baseY - strand.height
        );
        ctx.stroke();
      }

      // Distant swimming fish silhouettes
      ctx.fillStyle = 'rgba(8, 30, 44, 0.55)';
      for (const f of this.fish) {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.scale(f.dir, 1);
        ctx.beginPath();
        ctx.ellipse(0, 0, f.size, f.size * 0.42, 0, 0, Math.PI * 2);
        ctx.moveTo(-f.size * 0.85, 0);
        ctx.lineTo(-f.size * 1.45, -f.size * 0.38);
        ctx.lineTo(-f.size * 1.45, f.size * 0.38);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    _drawSternGalleryWindows(elapsedTime) {
      const { ctx } = this;
      const { COLORS } = this.cfg;

      // Recessed stern wooden wainscoting around arched gallery windows
      ctx.fillStyle = 'rgba(26, 17, 11, 0.68)';
      ctx.fillRect(92, 92, 1096, 530);

      // Cut open 3 large arched stern gallery windows revealing deep ocean water
      const windows = [
        { x: 245, w: 220 },
        { x: 530, w: 220 },
        { x: 815, w: 220 }
      ];

      for (const win of windows) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(win.x, 455);
        ctx.lineTo(win.x, 210);
        ctx.arc(win.x + win.w / 2, 210, win.w / 2, Math.PI, 0, false);
        ctx.lineTo(win.x + win.w, 455);
        ctx.closePath();

        if (!this._cachedWinGrad) {
          const winGrad = ctx.createLinearGradient(0, 100, 0, 460);
          winGrad.addColorStop(0, 'rgba(18, 92, 128, 0.52)');
          winGrad.addColorStop(1, 'rgba(6, 36, 56, 0.72)');
          this._cachedWinGrad = winGrad;
        }
        ctx.fillStyle = this._cachedWinGrad;
        ctx.fill();

        // Clip swaying ocean shimmer inside window
        ctx.clip();
        ctx.strokeStyle = COLORS.WAVE_CREST;
        ctx.lineWidth = 1.5;
        for (let y = 140; y < 440; y += 44) {
          ctx.beginPath();
          for (let x = win.x; x <= win.x + win.w; x += 22) {
            const dy = Math.sin(x * 0.03 + elapsedTime * 1.6 + y) * 4;
            if (x === win.x) ctx.moveTo(x, y + dy);
            else ctx.lineTo(x, y + dy);
          }
          ctx.stroke();
        }
        ctx.restore();

        // Timber arch frame + leaded mullion panes
        ctx.strokeStyle = COLORS.WOOD_HIGHLIGHT;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(win.x, 455);
        ctx.lineTo(win.x, 210);
        ctx.arc(win.x + win.w / 2, 210, win.w / 2, Math.PI, 0, false);
        ctx.lineTo(win.x + win.w, 455);
        ctx.closePath();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(56, 35, 20, 0.85)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(win.x + win.w * 0.5, 100);
        ctx.lineTo(win.x + win.w * 0.5, 455);
        ctx.moveTo(win.x, 275);
        ctx.lineTo(win.x + win.w, 275);
        ctx.moveTo(win.x, 365);
        ctx.lineTo(win.x + win.w, 365);
        ctx.stroke();
      }
    }

    _drawOceanLightShafts(elapsedTime) {
      const { ctx } = this;
      const { WORLD_HEIGHT: h, COLORS } = this.cfg;

      if (!this._cachedRayGrad) {
        const rayGrad = ctx.createLinearGradient(0, 0, 0, h);
        rayGrad.addColorStop(0, COLORS.LIGHT_RAY);
        rayGrad.addColorStop(0.65, 'rgba(110, 210, 232, 0.04)');
        rayGrad.addColorStop(1, 'rgba(110, 210, 232, 0)');
        this._cachedRayGrad = rayGrad;
      }

      ctx.save();
      ctx.fillStyle = this._cachedRayGrad;
      ctx.beginPath();
      for (let i = 0; i < this.cfg.UNDERWATER.LIGHT_SHAFT_COUNT; i += 1) {
        const sway = Math.sin(elapsedTime * 0.45 + i * 1.3) * 28;
        const topX = 210 + i * 205 + sway;
        const topW = 55 + (i % 2) * 32;
        const bottomX = topX + 125;
        const bottomW = topW * 2.1;

        ctx.moveTo(topX, 0);
        ctx.lineTo(topX + topW, 0);
        ctx.lineTo(bottomX + bottomW, h);
        ctx.lineTo(bottomX, h);
        ctx.closePath();
      }
      ctx.fill();

      // Subtle caustic shimmer across the wooden cabin deck
      ctx.strokeStyle = COLORS.CAUSTIC_GLOW;
      ctx.lineWidth = 1.5;
      for (let row = 636; row <= 696; row += 24) {
        ctx.beginPath();
        for (let x = 100; x <= 1180; x += 40) {
          const offset = Math.sin(x * 0.022 + elapsedTime * 1.9 + row) * 3.5;
          if (x === 100) ctx.moveTo(x, row + offset);
          else ctx.lineTo(x, row + offset);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawWoodenCabinInterior(elapsedTime) {
      const { ctx } = this;
      const { WORLD_WIDTH: w, WORLD_HEIGHT: h, COLORS } = this.cfg;

      // Bottom oak deck floorboards via reusable sprite helper
      GS.Sprites.drawWoodenDeck(ctx, { x: 0, y: 620, w, h: h - 620 }, COLORS);

      // Overhead timber deck beams with breached central skylight
      ctx.fillStyle = COLORS.WOOD_MID;
      ctx.fillRect(0, 0, 390, 86);
      ctx.fillRect(890, 0, 390, 86);
      ctx.fillRect(390, 0, 500, 24);

      // Crossbeam ribs along ceiling
      ctx.fillStyle = COLORS.WOOD_DARK;
      for (let bx = 60; bx < w; bx += 145) {
        ctx.fillRect(bx, 0, 26, bx > 390 && bx < 870 ? 28 : 90);
      }

      // Left & right curved wooden hull ribs
      this._drawHullSideWall(0, 92, 1);
      this._drawHullSideWall(w, 92, -1);

      // Subtle seabed sand drifts & sea moss in lower hull corners
      ctx.fillStyle = COLORS.SAND_FLOOR;
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.quadraticCurveTo(95, 595, 215, h);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(w, h);
      ctx.quadraticCurveTo(w - 95, 595, w - 215, h);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = COLORS.MOSS_GREEN;
      ctx.beginPath();
      ctx.ellipse(115, 626, 48, 10, 0, 0, Math.PI * 2);
      ctx.ellipse(w - 130, 628, 56, 11, 0, 0, Math.PI * 2);
      ctx.fill();

      // Swaying tattered rigging rope from upper breach
      const ropeSway = Math.sin(elapsedTime * 1.3) * 14;
      ctx.strokeStyle = '#6c563a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(410, 24);
      ctx.quadraticCurveTo(425 + ropeSway, 115, 405 + ropeSway * 1.4, 195);
      ctx.stroke();
    }

    _drawHullSideWall(edgeX, thickness, dir) {
      const { ctx } = this;
      const { WORLD_HEIGHT: h, COLORS } = this.cfg;

      ctx.fillStyle = COLORS.WOOD_MID;
      ctx.beginPath();
      ctx.moveTo(edgeX, 0);
      ctx.lineTo(edgeX + dir * thickness, 0);
      ctx.quadraticCurveTo(edgeX + dir * (thickness - 16), h * 0.5, edgeX + dir * (thickness + 10), h);
      ctx.lineTo(edgeX, h);
      ctx.closePath();
      ctx.fill();

      // Timber hull knees and brass rivets
      ctx.fillStyle = COLORS.WOOD_DARK;
      for (let y = 105; y < 600; y += 92) {
        ctx.fillRect(dir > 0 ? 12 : edgeX - thickness + 12, y, thickness - 24, 18);
        ctx.fillStyle = COLORS.HULL_STROKE;
        ctx.beginPath();
        ctx.arc(edgeX + dir * (thickness - 20), y + 9, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = COLORS.WOOD_DARK;
      }

      // Brass porthole in each side bulkhead
      const portX = edgeX + dir * 46;
      const portY = 350;
      ctx.fillStyle = '#0a3a54';
      ctx.strokeStyle = COLORS.HULL_STROKE;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(portX, portY, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    _drawNauticalProps(elapsedTime) {
      const { ctx } = this;
      const { COLORS } = this.cfg;

      // Hanging brass ship's lantern (upper-left cabin) with warm underwater glow
      const lanternSway = Math.sin(elapsedTime * 1.4) * 5;
      const lx = 215 + lanternSway;
      const ly = 138;

      ctx.strokeStyle = '#4c3e2c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(215, 86);
      ctx.lineTo(lx, ly - 12);
      ctx.stroke();

      const glow = ctx.createRadialGradient(lx, ly, 4, lx, ly, 78);
      glow.addColorStop(0, COLORS.LANTERN_GLOW);
      glow.addColorStop(1, 'rgba(255, 196, 98, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lx, ly, 78, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffd480';
      ctx.strokeStyle = COLORS.HULL_STROKE;
      ctx.lineWidth = 2;
      ctx.fillRect(lx - 7, ly - 9, 14, 18);
      ctx.strokeRect(lx - 7, ly - 9, 14, 18);

      // Submerged Captain's Chart Table (lower-left foreground)
      ctx.fillStyle = COLORS.WOOD_HIGHLIGHT;
      ctx.strokeStyle = COLORS.WOOD_DARK;
      ctx.lineWidth = 2;
      ctx.fillRect(150, 548, 175, 16);
      ctx.strokeRect(150, 548, 175, 16);
      ctx.fillStyle = COLORS.WOOD_MID;
      ctx.fillRect(172, 564, 16, 56);
      ctx.fillRect(288, 564, 16, 56);

      // Parchment scroll & brass sextant silhouette resting on chart table
      ctx.fillStyle = 'rgba(235, 220, 184, 0.72)';
      ctx.fillRect(184, 540, 82, 8);
      ctx.strokeStyle = COLORS.BEACON_GOLD;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(282, 540, 12, Math.PI, 0, false);
      ctx.lineTo(282, 540);
      ctx.closePath();
      ctx.stroke();

      // Brass Ship's Wheel (Helm) mounted near lower-right bulkhead
      const wx = 1096;
      const wy = 556;
      ctx.save();
      ctx.translate(wx, wy);
      ctx.strokeStyle = '#8b5e34';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * 41, Math.sin(a) * 41);
        ctx.stroke();
      }
      ctx.fillStyle = COLORS.HULL_STROKE;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Subtle compass rose medallion carved into the center cabin floor
      ctx.save();
      ctx.translate(640, 624);
      ctx.scale(1, 0.25);
      ctx.strokeStyle = 'rgba(217, 181, 108, 0.22)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 90, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    _drawEnvironmentSprites(environment, movingShoals, elapsedTime, sextantTrace) {
      const { ctx } = this;
      const { COLORS } = this.cfg;
      const env = environment || {};
      const mirrorStates = (sextantTrace && sextantTrace.mirrorStates) || [];

      for (const rig of env.rigging || []) {
        GS.Sprites.drawNauticalRigging(ctx, rig, elapsedTime, COLORS);
      }
      for (const structure of env.brokenStructures || []) {
        GS.Sprites.drawBrokenStructure(ctx, structure, COLORS);
      }
      for (const obj of env.cannonBallasts || []) {
        GS.Sprites.drawCannonBallast(ctx, obj, COLORS);
      }
      const mirrors = env.horizonMirrors || [];
      for (let i = 0; i < mirrors.length; i += 1) {
        GS.Sprites.drawHorizonMirror(ctx, mirrors[i], elapsedTime, COLORS, mirrorStates[i] || null);
      }
      for (const shoal of movingShoals || []) {
        GS.Sprites.drawMovingShoal(ctx, shoal, elapsedTime);
      }
    }

    _drawSafeSeaLane(startPos, waypoint, isUnlocked = false, halfWidthOverride = null) {
      if (!startPos || !waypoint) return;
      const { ctx } = this;
      const baseHalf = halfWidthOverride || this.cfg.SEXTANT_THRESHOLDS.LANE_HALF_WIDTH;
      const laneWidth = baseHalf * 1.1;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = isUnlocked
        ? 'rgba(125, 232, 178, 0.2)'
        : 'rgba(158, 179, 200, 0.06)';
      ctx.lineWidth = laneWidth;
      ctx.beginPath();
      ctx.moveTo(startPos.x, startPos.y);
      ctx.lineTo(waypoint.x, waypoint.y);
      ctx.stroke();

      ctx.setLineDash([10, 10]);
      ctx.strokeStyle = isUnlocked
        ? 'rgba(125, 232, 178, 0.65)'
        : 'rgba(158, 179, 200, 0.2)';
      ctx.lineWidth = isUnlocked ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(startPos.x, startPos.y);
      ctx.lineTo(waypoint.x, waypoint.y);
      ctx.stroke();
      ctx.restore();
    }

    _drawEnvironmentSprites(environment, movingShoals, elapsedTime) {
      const { ctx } = this;
      const { COLORS } = this.cfg;
      const env = environment || {};

      for (const rig of env.rigging || []) {
        GS.Sprites.drawNauticalRigging(ctx, rig, elapsedTime, COLORS);
      }
      for (const structure of env.brokenStructures || []) {
        GS.Sprites.drawBrokenStructure(ctx, structure, COLORS);
      }
      for (const obj of env.cannonBallasts || []) {
        GS.Sprites.drawCannonBallast(ctx, obj, COLORS);
      }
      for (const mirror of env.horizonMirrors || []) {
        GS.Sprites.drawHorizonMirror(ctx, mirror, elapsedTime, COLORS);
      }
      for (const shoal of movingShoals || []) {
        GS.Sprites.drawMovingShoal(ctx, shoal, elapsedTime);
      }
    }

    _drawPlayAreaFrame() {
      const { ctx } = this;
      const { LEFT, TOP, RIGHT, BOTTOM } = this.cfg.PLAY_AREA;
      const w = RIGHT - LEFT;
      const h = BOTTOM - TOP;

      // Subtle brass corner brackets marking the active cabin navigation zone
      ctx.save();
      ctx.strokeStyle = 'rgba(230, 194, 110, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(LEFT, TOP, w, h);

      ctx.strokeStyle = 'rgba(158, 200, 214, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = LEFT + 80; x < RIGHT; x += 80) {
        ctx.moveTo(x, TOP);
        ctx.lineTo(x, BOTTOM);
      }
      for (let y = TOP + 80; y < BOTTOM; y += 80) {
        ctx.moveTo(LEFT, y);
        ctx.lineTo(RIGHT, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    _drawEnvironmentSprites(environment, movingShoals, elapsedTime, sextantTrace) {
      const { ctx } = this;
      const { COLORS } = this.cfg;
      const env = environment || {};
      const mirrorStates = (sextantTrace && sextantTrace.mirrorStates) || [];

      for (const rig of env.rigging || []) {
        GS.Sprites.drawNauticalRigging(ctx, rig, elapsedTime, COLORS);
      }
      for (const structure of env.brokenStructures || []) {
        GS.Sprites.drawBrokenStructure(ctx, structure, COLORS);
      }
      for (const obj of env.cannonBallasts || []) {
        GS.Sprites.drawCannonBallast(ctx, obj, COLORS);
      }
      const mirrors = env.horizonMirrors || [];
      for (let i = 0; i < mirrors.length; i += 1) {
        GS.Sprites.drawHorizonMirror(ctx, mirrors[i], elapsedTime, COLORS, mirrorStates[i] || null);
      }
      for (const shoal of movingShoals || []) {
        GS.Sprites.drawMovingShoal(ctx, shoal, elapsedTime);
      }
    }

    _drawSafeSeaLane(startPos, waypoint, isUnlocked = false, halfWidthOverride = null) {
      if (!startPos || !waypoint) return;
      const { ctx } = this;
      const baseHalf = halfWidthOverride || this.cfg.SEXTANT_THRESHOLDS.LANE_HALF_WIDTH;
      const laneWidth = baseHalf * 1.1;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = isUnlocked
        ? 'rgba(125, 232, 178, 0.2)'
        : 'rgba(158, 179, 200, 0.06)';
      ctx.lineWidth = laneWidth;
      ctx.beginPath();
      ctx.moveTo(startPos.x, startPos.y);
      ctx.lineTo(waypoint.x, waypoint.y);
      ctx.stroke();

      ctx.setLineDash([10, 10]);
      ctx.strokeStyle = isUnlocked
        ? 'rgba(125, 232, 178, 0.65)'
        : 'rgba(158, 179, 200, 0.2)';
      ctx.lineWidth = isUnlocked ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(startPos.x, startPos.y);
      ctx.lineTo(waypoint.x, waypoint.y);
      ctx.stroke();
      ctx.restore();
    }

    _drawEnvironmentSprites(environment, movingShoals, elapsedTime) {
      const { ctx } = this;
      const { COLORS } = this.cfg;
      const env = environment || {};

      for (const rig of env.rigging || []) {
        GS.Sprites.drawNauticalRigging(ctx, rig, elapsedTime, COLORS);
      }
      for (const structure of env.brokenStructures || []) {
        GS.Sprites.drawBrokenStructure(ctx, structure, COLORS);
      }
      for (const obj of env.cannonBallasts || []) {
        GS.Sprites.drawCannonBallast(ctx, obj, COLORS);
      }
      for (const mirror of env.horizonMirrors || []) {
        GS.Sprites.drawHorizonMirror(ctx, mirror, elapsedTime, COLORS);
      }
      for (const shoal of movingShoals || []) {
        GS.Sprites.drawMovingShoal(ctx, shoal, elapsedTime);
      }
    }

    _drawUnderwaterParticles(currentAngle) {
      const { ctx } = this;
      const cos = Math.cos(currentAngle);
      const sin = Math.sin(currentAngle);

      // Gentle ocean current drift lines
      ctx.strokeStyle = this.cfg.COLORS.WIND_STREAM;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (const p of this.windParticles) {
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + cos * p.length, p.y + sin * p.length);
      }
      ctx.stroke();

      // Marine snow / plankton motes (batched without per-frame rgba string allocations)
      ctx.save();
      ctx.fillStyle = '#b6e8f5';
      for (const m of this.motes) {
        ctx.globalAlpha = m.alpha;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Rising air bubbles
      ctx.strokeStyle = 'rgba(198, 242, 255, 0.55)';
      ctx.fillStyle = 'rgba(198, 242, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const b of this.bubbles) {
        ctx.moveTo(b.x + b.r, b.y);
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();
    }

    _drawWaypoint(waypoint, galleon, elapsedTime = 0) {
      if (!waypoint) return;
      const { ctx } = this;

      ctx.save();
      ctx.setLineDash([6, 8]);
      ctx.strokeStyle = 'rgba(230, 194, 110, 0.34)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(galleon.x, galleon.y);
      ctx.lineTo(waypoint.x, waypoint.y);
      ctx.stroke();
      ctx.restore();

      GS.Sprites.drawSextantMechanism(ctx, waypoint, elapsedTime, this.cfg.COLORS);
    }

    _drawWake(wakePoints) {
      if (!wakePoints || wakePoints.length === 0) return;
      const { ctx } = this;
      ctx.save();
      ctx.fillStyle = '#c6f0ff';
      for (let i = 0; i < wakePoints.length; i += 1) {
        const pt = wakePoints[i];
        const radius = 2.2 + (1 - pt.alpha) * 5.5;
        ctx.globalAlpha = Math.max(0, pt.alpha * 0.32);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawGalleon(galleon) {
      const { ctx } = this;
      const { COLORS } = this.cfg;

      ctx.save();
      ctx.translate(galleon.x, galleon.y);
      ctx.rotate(galleon.heading);

      // Soft underwater headlamp cone ahead of bow
      const beam = ctx.createRadialGradient(24, 0, 4, 52, 0, 74);
      beam.addColorStop(0, 'rgba(255, 224, 150, 0.22)');
      beam.addColorStop(1, 'rgba(255, 224, 150, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(108, -34);
      ctx.lineTo(108, 34);
      ctx.closePath();
      ctx.fill();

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

      // Sail / propulsion vane
      const sailBillow = 5 + galleon.sailTrim * 9;
      ctx.fillStyle = COLORS.SAIL_FILL;
      ctx.beginPath();
      ctx.moveTo(2, -14);
      ctx.quadraticCurveTo(2 + sailBillow, 0, 2, 14);
      ctx.lineTo(-2, 14);
      ctx.quadraticCurveTo(-2 + sailBillow * 0.45, 0, -2, -14);
      ctx.closePath();
      ctx.fill();

      // Brass bowsprit
      ctx.strokeStyle = COLORS.HULL_STROKE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(31, 0);
      ctx.stroke();

      ctx.restore();
    }

    _drawCompassRose(cx, cy, radius, heading, windAngle, gravityAngle = Math.PI / 2, nextGravityAngle = null) {
      const { ctx } = this;
      ctx.save();
      ctx.translate(cx, cy);

      ctx.fillStyle = 'rgba(4, 16, 26, 0.78)';
      ctx.strokeStyle = this.cfg.COLORS.COMPASS_RING;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e6c26e';
      ctx.font = '700 9.5px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', 0, -radius + 9);
      ctx.fillText('S', 0, radius - 9);
      ctx.fillText('E', radius - 9, 0);
      ctx.fillText('W', -radius + 9, 0);

      // Upcoming gravity preview vector when 1 action remains before shift
      if (typeof nextGravityAngle === 'number') {
        ctx.save();
        ctx.rotate(nextGravityAngle);
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(244, 200, 104, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(radius * 0.56, 0);
        ctx.stroke();
        ctx.restore();
      }

      // Gravity vector indicator
      ctx.save();
      ctx.rotate(gravityAngle);
      ctx.strokeStyle = 'rgba(125, 232, 178, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(radius * 0.45, 0);
      ctx.stroke();
      ctx.restore();

      // Ocean current vector
      ctx.save();
      ctx.rotate(windAngle);
      ctx.strokeStyle = 'rgba(143, 210, 238, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-radius * 0.42, 0);
      ctx.lineTo(radius * 0.52, 0);
      ctx.stroke();
      ctx.restore();

      // Vessel heading needle
      ctx.save();
      ctx.rotate(heading);
      ctx.fillStyle = '#e6c26e';
      ctx.beginPath();
      ctx.moveTo(radius * 0.52, 0);
      ctx.lineTo(-5, -3.5);
      ctx.lineTo(-5, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }
  }

  GS.Renderer = Renderer;
})(window);
