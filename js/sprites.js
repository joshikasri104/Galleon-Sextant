(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Reusable 2D HTML5 Canvas sprite drawing helpers for the sunken galleon environment.
   * All sprites use consistent dark-ink outlines, brass accents, and clear geometric bounds.
   */
  const Sprites = {
    _cachedDeckGrad: null,

    /**
     * Draws the wooden ship deck floorboards with plank seams, brass nails, and moss accents.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number, w: number, h: number }} bounds
     * @param {Object} colors
     */
    drawWoodenDeck(ctx, bounds, colors) {
      const { x, y, w, h } = bounds;
      ctx.save();

      if (!this._cachedDeckGrad) {
        const grad = ctx.createLinearGradient(x, y, x, y + h);
        grad.addColorStop(0, colors.WOOD_PLANK);
        grad.addColorStop(1, colors.WOOD_DARK);
        this._cachedDeckGrad = grad;
      }
      ctx.fillStyle = this._cachedDeckGrad;
      ctx.fillRect(x, y, w, h);

      // Top deck bevel highlight
      ctx.strokeStyle = colors.WOOD_HIGHLIGHT;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x, y + 1);
      ctx.lineTo(x + w, y + 1);
      ctx.stroke();

      // Horizontal plank seams + staggered vertical butt joints with brass nails
      ctx.strokeStyle = colors.WOOD_DARK;
      ctx.lineWidth = 1.8;
      const rowH = 22;
      for (let py = y + rowH; py < y + h; py += rowH) {
        ctx.beginPath();
        ctx.moveTo(x, py);
        ctx.lineTo(x + w, py);
        ctx.stroke();
      }

      const plankW = 110;
      for (let row = 0; row * rowH < h; row += 1) {
        const py = y + row * rowH;
        const offset = (row % 2) * (plankW * 0.5);
        for (let px = x + offset + plankW; px < x + w; px += plankW) {
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px, Math.min(y + h, py + rowH));
          ctx.stroke();

          ctx.fillStyle = colors.HULL_STROKE;
          ctx.beginPath();
          ctx.arc(px - 6, py + rowH * 0.5, 1.5, 0, Math.PI * 2);
          ctx.arc(px + 6, py + rowH * 0.5, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    },

    /**
     * Draws a broken ship timber structure (splintered beam, hull breach rib, or shattered bulkhead).
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number, w: number, h: number, variant?: string }} item
     * @param {Object} colors
     */
    drawBrokenStructure(ctx, item, colors) {
      const { x, y, w, h, variant = 'beam' } = item;
      ctx.save();

      ctx.fillStyle = colors.WOOD_MID;
      ctx.strokeStyle = '#180d07';
      ctx.lineWidth = 2;

      if (variant === 'rib') {
        // Curved shattered hull rib with splintered top
        ctx.beginPath();
        ctx.moveTo(x, y + h);
        ctx.lineTo(x + w * 0.22, y + h * 0.35);
        ctx.lineTo(x + w * 0.42, y);
        ctx.lineTo(x + w * 0.58, y + h * 0.22);
        ctx.lineTo(x + w * 0.78, y + h * 0.08);
        ctx.lineTo(x + w, y + h);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // Jagged broken deck beam / plank cluster
        ctx.beginPath();
        ctx.moveTo(x, y + 6);
        ctx.lineTo(x + w * 0.82, y);
        ctx.lineTo(x + w, y + h * 0.32);
        ctx.lineTo(x + w * 0.72, y + h * 0.55);
        ctx.lineTo(x + w * 0.94, y + h);
        ctx.lineTo(x + 4, y + h - 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Exposed wood grain + brass bracket
      ctx.strokeStyle = colors.WOOD_HIGHLIGHT;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + 8, y + h * 0.48);
      ctx.lineTo(x + w * 0.68, y + h * 0.45);
      ctx.stroke();

      ctx.fillStyle = colors.MOSS_GREEN;
      ctx.beginPath();
      ctx.ellipse(x + w * 0.35, y + h - 4, Math.min(22, w * 0.25), 5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    },

    /**
     * Draws nautical rigging: ratlines, pulley deadeye blocks, and gently swaying hemp ropes.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number, height: number, width?: number, kind?: string }} rig
     * @param {number} elapsedTime
     * @param {Object} colors
     */
    drawNauticalRigging(ctx, rig, elapsedTime, colors) {
      const { x, y, height, width = 34, kind = 'ratline' } = rig;
      const sway = Math.sin(elapsedTime * 1.25 + x * 0.02) * 8;
      ctx.save();

      if (kind === 'ratline') {
        // Twin vertical shrouds with horizontal rope rungs
        ctx.strokeStyle = '#735b3d';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + sway * 0.5, y + height * 0.5, x + sway, y + height);
        ctx.moveTo(x + width, y);
        ctx.quadraticCurveTo(x + width + sway * 0.5, y + height * 0.5, x + width + sway, y + height);
        ctx.stroke();

        ctx.lineWidth = 1.5;
        const rungs = Math.max(3, Math.floor(height / 24));
        for (let i = 1; i < rungs; i += 1) {
          const t = i / rungs;
          const rx = x + sway * t * t;
          const ry = y + height * t;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx + width, ry);
          ctx.stroke();
        }
      } else {
        // Hanging tackle rope with wooden pulley block
        const endX = x + sway * 1.2;
        const endY = y + height;
        ctx.strokeStyle = '#7a6142';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + sway * 0.6, y + height * 0.55, endX, endY);
        ctx.stroke();

        // Deadeye pulley block
        ctx.fillStyle = colors.WOOD_HIGHLIGHT;
        ctx.strokeStyle = colors.HULL_STROKE;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(endX, endY, 8, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    },

    /**
     * Draws a detailed brass sextant mechanism with graduated arc, index arm, and telescope.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number, label?: string, pulsePhase?: number }} sextant
     * @param {number} elapsedTime
     * @param {Object} colors
     */
    drawSextantMechanism(ctx, sextant, elapsedTime, colors) {
      const {
        x,
        y,
        label = 'Sextant',
        pulsePhase = elapsedTime * 2,
        armOffset = 0,
        isOpticallyLocked = false,
        incomingRayAngle = null
      } = sextant;
      const pulse = 1 + Math.sin(pulsePhase) * 0.1;
      const armSweep =
        isOpticallyLocked && typeof incomingRayAngle === 'number'
          ? incomingRayAngle * 0.25 + armOffset
          : Math.sin(elapsedTime * 0.9) * 0.12 + armOffset;
      const accent = isOpticallyLocked ? '#7de8b2' : colors.BEACON_GOLD;

      ctx.save();
      ctx.translate(x, y);

      // Calibration aura ring
      ctx.strokeStyle = isOpticallyLocked
        ? 'rgba(125, 232, 178, 0.65)'
        : 'rgba(230, 194, 110, 0.35)';
      ctx.lineWidth = isOpticallyLocked ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 26 * pulse, 0, Math.PI * 2);
      ctx.stroke();

      // Brass graduated arc (60-degree sector)
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, -6, 20, Math.PI * 0.2, Math.PI * 0.8);
      ctx.stroke();

      // Frame struts from apex to arc
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(Math.cos(Math.PI * 0.2) * 20, -6 + Math.sin(Math.PI * 0.2) * 20);
      ctx.moveTo(0, -6);
      ctx.lineTo(Math.cos(Math.PI * 0.8) * 20, -6 + Math.sin(Math.PI * 0.8) * 20);
      ctx.stroke();

      // Pivoting index arm + sighting telescope
      ctx.save();
      ctx.translate(0, -6);
      ctx.rotate(armSweep);
      ctx.strokeStyle = isOpticallyLocked ? '#b7f7d8' : '#ffe59c';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 23);
      ctx.stroke();

      // Brass telescope barrel
      ctx.fillStyle = accent;
      ctx.fillRect(-10, -3, 20, 4);
      ctx.restore();

      // Apex mirror hub
      ctx.fillStyle = isOpticallyLocked ? '#b7f7d8' : '#ffe59c';
      ctx.beginPath();
      ctx.arc(0, -6, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = accent;
      ctx.font = '600 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, 0, -34);

      if (isOpticallyLocked) {
        ctx.font = '700 10px "Segoe UI", sans-serif';
        ctx.fillText('LOCKED', 0, 34);
      }

      ctx.restore();
    },

    /**
     * Draws an angled brass-framed horizon mirror pedestal with live angle & alignment state.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number, w: number, h: number, angleRad?: number, id?: number }} mirror
     * @param {number} elapsedTime
     * @param {Object} colors
     * @param {{ angleDeg?: number, hit?: boolean, aligned?: boolean }} [mirrorState]
     */
    drawHorizonMirror(ctx, mirror, elapsedTime, colors, mirrorState = null) {
      const cx = mirror.x + mirror.w * 0.5;
      const cy = mirror.y + mirror.h * 0.5;
      const physAngle = typeof mirror.angleRad === 'number' ? mirror.angleRad : -0.45;
      const angle = typeof mirror.visualAngleRad === 'number' ? mirror.visualAngleRad : physAngle;
      const glint = 0.55 + Math.sin(elapsedTime * 2.4 + cx * 0.01) * 0.25;
      const deg =
        mirrorState && typeof mirrorState.angleDeg === 'number'
          ? mirrorState.angleDeg
          : Math.round(((physAngle * 180) / Math.PI + 360) % 360);

      ctx.save();
      ctx.translate(cx, cy);

      if (mirrorState && (mirrorState.aligned || mirrorState.hit)) {
        ctx.strokeStyle = mirrorState.aligned
          ? 'rgba(125, 232, 178, 0.72)'
          : 'rgba(244, 200, 104, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 25, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Timber mounting bracket / pedestal base
      ctx.fillStyle = colors.WOOD_HIGHLIGHT;
      ctx.strokeStyle = '#180d07';
      ctx.lineWidth = 1.8;
      ctx.fillRect(-10, 6, 20, 12);
      ctx.strokeRect(-10, 6, 20, 12);

      // Brass swivel mirror plate
      ctx.rotate(angle);
      ctx.save();
      ctx.globalAlpha = glint;
      ctx.fillStyle = '#b0ecff';
      ctx.fillRect(-18, -5, 36, 10);
      ctx.restore();
      ctx.strokeStyle = mirrorState && mirrorState.aligned ? '#7de8b2' : colors.BEACON_GOLD;
      ctx.lineWidth = 3;
      ctx.strokeRect(-18, -5, 36, 10);

      // Specular glass highlight line
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-13, -1.5);
      ctx.lineTo(11, -1.5);
      ctx.stroke();

      // Surface normal sight-guide tick
      ctx.strokeStyle = 'rgba(158, 224, 245, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, 14);
      ctx.stroke();

      ctx.restore();

      // Angle readout beneath mirror
      ctx.save();
      ctx.fillStyle = mirrorState && mirrorState.aligned ? '#7de8b2' : colors.BEACON_GOLD;
      ctx.font = '600 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      const prefix = mirror.id ? `M${mirror.id}: ` : '';
      ctx.fillText(`${prefix}${String(deg).padStart(3, '0')}°`, cx, cy + 32);
      ctx.restore();
    },

    /**
     * Draws heavy iron cannon ballast objects (iron cannon barrel, cannonball stack, or ballast block)
     * along with hazard warnings and velocity trajectory arrows when shifting.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number, w: number, h: number, variant?: string, vx?: number, vy?: number, isWarning?: boolean }} obj
     * @param {Object} colors
     */
    drawCannonBallast(ctx, obj, colors) {
      const { x, y, w, h, variant = 'cannon', vx = 0, vy = 0, isWarning = false } = obj;
      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      const speed = Math.hypot(vx, vy);
      ctx.save();

      if (isWarning && (variant === 'cannon' || variant === 'ballast')) {
        ctx.strokeStyle = 'rgba(242, 132, 130, 0.78)';
        ctx.fillStyle = 'rgba(242, 132, 130, 0.12)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x - 5, y - 5, w + 10, h + 10);
        ctx.fillRect(x - 5, y - 5, w + 10, h + 10);

        if (speed > 8) {
          const nx = vx / speed;
          const ny = vy / speed;
          const arrowLen = Math.min(54, 24 + speed * 0.25);
          ctx.save();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = '#f4c868';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + nx * arrowLen, cy + ny * arrowLen);
          ctx.stroke();
          ctx.restore();
        }

        ctx.fillStyle = '#f28482';
        ctx.font = '700 9.5px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('! HAZARD', cx, y - 9);
      }

      if (variant === 'balls') {
        // Pyramid of iron cannonballs on a wooden pallet
        ctx.fillStyle = colors.WOOD_MID;
        ctx.strokeStyle = '#180d07';
        ctx.lineWidth = 1.8;
        ctx.fillRect(x, y + h - 8, w, 8);
        ctx.strokeRect(x, y + h - 8, w, 8);

        const r = Math.min(8, w / 6);
        const coords = [
          [x + w * 0.28, y + h - 8 - r],
          [x + w * 0.5, y + h - 8 - r],
          [x + w * 0.72, y + h - 8 - r],
          [x + w * 0.39, y + h - 8 - r * 2.6],
          [x + w * 0.61, y + h - 8 - r * 2.6],
          [x + w * 0.5, y + h - 8 - r * 4.1]
        ];
        for (const [bx, by] of coords) {
          ctx.fillStyle = '#3c4956';
          ctx.strokeStyle = '#182129';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(bx, by, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else if (variant === 'ballast') {
        // Movable gravity-reactive iron & stone ballast block with brass straps
        ctx.fillStyle = '#485662';
        ctx.strokeStyle = colors.BEACON_GOLD;
        ctx.lineWidth = 2;
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);

        ctx.strokeStyle = '#c89d43';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x + w * 0.25, y);
        ctx.lineTo(x + w * 0.25, y + h);
        ctx.moveTo(x + w * 0.75, y);
        ctx.lineTo(x + w * 0.75, y + h);
        ctx.stroke();

        ctx.fillStyle = colors.BEACON_GOLD;
        ctx.beginPath();
        ctx.arc(x + w * 0.5, y + h * 0.5, 4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Sunken naval cannon on wooden carriage
        ctx.fillStyle = colors.WOOD_MID;
        ctx.strokeStyle = '#180d07';
        ctx.lineWidth = 1.8;
        ctx.fillRect(x + 8, y + h * 0.48, w - 16, h * 0.42);
        ctx.strokeRect(x + 8, y + h * 0.48, w - 16, h * 0.42);

        // Iron barrel
        ctx.fillStyle = '#333f4a';
        ctx.strokeStyle = '#13191f';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 4, y + h * 0.28);
        ctx.lineTo(x + w - 2, y + h * 0.22);
        ctx.lineTo(x + w - 2, y + h * 0.56);
        ctx.lineTo(x + 4, y + h * 0.52);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Carriage wheels with animated rolling spokes
        ctx.fillStyle = colors.WOOD_DARK;
        ctx.strokeStyle = colors.HULL_STROKE;
        ctx.lineWidth = 1.6;
        const wheelAngle = obj.wheelAngle || 0;
        for (const wx of [x + 14, x + w - 14]) {
          const wy = y + h - 5;
          ctx.beginPath();
          ctx.arc(wx, wy, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(wx + Math.cos(wheelAngle) * 5, wy + Math.sin(wheelAngle) * 5);
          ctx.lineTo(wx - Math.cos(wheelAngle) * 5, wy - Math.sin(wheelAngle) * 5);
          ctx.stroke();
        }
      }

      ctx.restore();
    },

    /**
     * Draws an animated moving shoal sprite (fish, eel, or silt) with danger indicator ring.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number, w: number, h: number, dir: number, phase: number, variant?: string, isDangerNear?: boolean }} shoal
     * @param {number} elapsedTime
     */
    drawMovingShoal(ctx, shoal, elapsedTime) {
      const cx = shoal.x + shoal.w * 0.5;
      const cy = shoal.y + shoal.h * 0.5;
      const variant = shoal.variant || 'fish';
      const danger = Boolean(shoal.isDangerNear);

      ctx.save();
      // Danger boundary envelope (escalates when vessel is near)
      ctx.fillStyle = danger
        ? 'rgba(242, 132, 130, 0.16)'
        : variant === 'silt'
          ? 'rgba(184, 146, 82, 0.14)'
          : 'rgba(116, 212, 232, 0.09)';
      ctx.strokeStyle = danger
        ? 'rgba(242, 132, 130, 0.88)'
        : 'rgba(242, 160, 110, 0.42)';
      ctx.lineWidth = danger ? 2 : 1.3;
      ctx.beginPath();
      ctx.ellipse(cx, cy, shoal.w * 0.5, shoal.h * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (variant === 'silt') {
        // Dense swirling silt & debris bank
        for (let i = 0; i < 8; i += 1) {
          const angle = elapsedTime * 1.6 + i * 0.78 + shoal.phase;
          const sx = cx + Math.cos(angle) * (shoal.w * 0.24);
          const sy = cy + Math.sin(angle * 1.3) * (shoal.h * 0.24);
          ctx.fillStyle = 'rgba(196, 162, 108, 0.62)';
          ctx.beginPath();
          ctx.arc(sx, sy, 4 + (i % 3) * 2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (variant === 'eel') {
        // Sinuous deep-sea eels patrolling in formation
        for (let row = -1; row <= 1; row += 1) {
          const ey = cy + row * (shoal.h * 0.24);
          const wave = Math.sin(elapsedTime * 5 + row + shoal.phase) * 4;
          ctx.save();
          ctx.translate(cx, ey);
          ctx.scale(shoal.dir, 1);
          ctx.strokeStyle = '#f4c868';
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-shoal.w * 0.28, wave);
          ctx.quadraticCurveTo(0, -wave, shoal.w * 0.28, wave * 0.5);
          ctx.stroke();
          ctx.restore();
        }
      } else {
        // Individual schooling fish inside the shoal
        const offsets = [
          [-0.26, -0.18],
          [0.05, -0.24],
          [0.24, -0.05],
          [-0.14, 0.14],
          [0.16, 0.2],
          [-0.02, 0.01]
        ];
        for (let i = 0; i < offsets.length; i += 1) {
          const [ox, oy] = offsets[i];
          const bob = Math.sin(elapsedTime * 3.5 + shoal.phase + i) * 3;
          const tailWag = Math.sin(elapsedTime * 11 + shoal.phase + i) * 1.4;
          const fx = cx + ox * shoal.w;
          const fy = cy + oy * shoal.h + bob;

          ctx.save();
          ctx.translate(fx, fy);
          ctx.scale(shoal.dir, 1);
          ctx.fillStyle = 'rgba(162, 232, 248, 0.78)';
          ctx.strokeStyle = 'rgba(12, 48, 68, 0.75)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(0, 0, 7, 3.2, 0, 0, Math.PI * 2);
          ctx.moveTo(-6, 0);
          ctx.lineTo(-11, -3.5 + tailWag);
          ctx.lineTo(-11, 3.5 + tailWag);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      if (danger) {
        ctx.fillStyle = '#f28482';
        ctx.font = '700 9.5px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('DANGER', cx, shoal.y - 6);
      }

      ctx.restore();
    },

    /**
     * Draws safe-route emerald chevrons and shoal-crossing hazard diamonds along the sea-lane.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ segments: Array<Object> }} routeAnalysis
     * @param {boolean} laneUnlocked
     */
    drawSafeRouteIndicators(ctx, routeAnalysis, laneUnlocked) {
      if (!routeAnalysis || !routeAnalysis.segments) return;
      ctx.save();

      for (const seg of routeAnalysis.segments) {
        const angle = Math.atan2(seg.y2 - seg.y1, seg.x2 - seg.x1);
        ctx.save();
        ctx.translate(seg.midX, seg.midY);

        if (seg.safe) {
          ctx.rotate(angle);
          ctx.strokeStyle = laneUnlocked
            ? 'rgba(125, 232, 178, 0.85)'
            : 'rgba(125, 232, 178, 0.35)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-5, -5);
          ctx.lineTo(3, 0);
          ctx.lineTo(-5, 5);
          ctx.stroke();
        } else {
          // Hazard diamond where a moving shoal blocks the sea-lane
          ctx.fillStyle = 'rgba(242, 132, 130, 0.3)';
          ctx.strokeStyle = '#f28482';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(0, -8);
          ctx.lineTo(8, 0);
          ctx.lineTo(0, 8);
          ctx.lineTo(-8, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        ctx.restore();
      }

      ctx.restore();
    },

    /**
     * Draws an animated highlight ring and corner brackets around an active or hovered object.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ kind: string, ref: Object }} selection
     * @param {number} elapsedTime
     * @param {boolean} [isHover]
     */
    drawSelectionHighlight(ctx, selection, elapsedTime, isHover = false) {
      if (!selection || !selection.ref) return;
      const ref = selection.ref;
      const pulse = 3 + Math.sin(elapsedTime * 5) * 2;
      const strokeColor = isHover ? 'rgba(143, 224, 240, 0.7)' : '#7de8b2';

      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = isHover ? 1.8 : 2.6;
      ctx.setLineDash(isHover ? [5, 5] : []);

      if (selection.kind === 'mirror') {
        const pad = isHover ? 6 : 8 + pulse * 0.4;
        ctx.strokeRect(ref.x - pad, ref.y - pad, ref.w + pad * 2, ref.h + pad * 2);
      } else {
        const radius = (selection.kind === 'sextant' ? 34 : 32) + (isHover ? 0 : pulse * 0.5);
        ctx.beginPath();
        ctx.arc(ref.x, ref.y, radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    },

    /**
     * Draws a brief interaction feedback ripple at the clicked world point.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number, color: string, ttl: number, maxTtl: number }} ripple
     */
    drawFeedbackRipple(ctx, ripple) {
      if (!ripple || ripple.ttl <= 0) return;
      const progress = 1 - ripple.ttl / ripple.maxTtl;
      const radius = 8 + progress * 28;
      const alpha = Math.max(0, ripple.ttl / ripple.maxTtl);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ripple.color || '#7de8b2';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(ripple.x, ripple.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    },

    /**
     * Draws the brass sighting emitter and live optical reflection segments.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number }} emitterPos
     * @param {{ aligned: boolean, blockedByObstacle?: boolean, missPoint?: Object, segments: Array<Object> }} trace
     * @param {Object} colors
     * @param {number} [elapsedTime]
     */
    drawSextantBeam(ctx, emitterPos, trace, colors, elapsedTime = 0) {
      if (!emitterPos || !trace) return;
      ctx.save();

      // Brass sighting emitter ring at deck anchor
      ctx.fillStyle = trace.aligned ? '#7de8b2' : colors.BEACON_GOLD;
      ctx.strokeStyle = '#1b242c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(emitterPos.x, emitterPos.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      for (const seg of trace.segments || []) {
        ctx.save();
        if (trace.aligned) {
          ctx.strokeStyle = 'rgba(125, 232, 178, 0.28)';
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(seg.x1, seg.y1);
          ctx.lineTo(seg.x2, seg.y2);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(125, 232, 178, 0.92)';
          ctx.lineWidth = 2.8;
          ctx.setLineDash([12, 6]);
          ctx.lineDashOffset = -elapsedTime * 42;
        } else if (seg.hit) {
          ctx.strokeStyle = 'rgba(244, 200, 104, 0.85)';
          ctx.lineWidth = 2.4;
          ctx.setLineDash([10, 6]);
          ctx.lineDashOffset = -elapsedTime * 30;
        } else {
          ctx.strokeStyle = 'rgba(242, 132, 130, 0.78)';
          ctx.lineWidth = 2.1;
          ctx.setLineDash([7, 6]);
        }

        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();

        // Impact spark at segment endpoint
        ctx.fillStyle = seg.hit ? '#ffe59c' : '#f28482';
        ctx.beginPath();
        ctx.arc(seg.x2, seg.y2, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Draw crisp X miss/blocked marker when optical alignment fails
      if (!trace.aligned && trace.missPoint) {
        const mx = trace.missPoint.x;
        const my = trace.missPoint.y;
        ctx.strokeStyle = '#f28482';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(mx - 6, my - 6);
        ctx.lineTo(mx + 6, my + 6);
        ctx.moveTo(mx + 6, my - 6);
        ctx.lineTo(mx - 6, my + 6);
        ctx.stroke();

        ctx.fillStyle = '#f28482';
        ctx.font = '700 9.5px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(trace.blockedByObstacle ? 'BLOCKED' : 'MISS', mx, my - 11);
      }

      ctx.restore();
    },

    /**
     * Draws a golden-emerald charted confirmation seal along the completed Safe Sea-Lane.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number }} startPos
     * @param {{ x: number, y: number }} waypoint
     * @param {number} elapsedTime
     */
    drawChartedConfirmation(ctx, startPos, waypoint, elapsedTime) {
      if (!startPos || !waypoint) return;
      const mx = (startPos.x + waypoint.x) * 0.5;
      const my = (startPos.y + waypoint.y) * 0.5;
      const pulse = 1 + Math.sin(elapsedTime * 4) * 0.08;

      ctx.save();
      // Luminous confirmed route line
      ctx.strokeStyle = 'rgba(125, 232, 178, 0.9)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(startPos.x, startPos.y);
      ctx.lineTo(waypoint.x, waypoint.y);
      ctx.stroke();

      // Golden confirmation seal at waypoint
      ctx.strokeStyle = '#e6c26e';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(waypoint.x, waypoint.y, 40 * pulse, 0, Math.PI * 2);
      ctx.stroke();

      // Route Charted ribbon banner at lane midpoint
      ctx.fillStyle = 'rgba(8, 28, 42, 0.9)';
      ctx.strokeStyle = '#7de8b2';
      ctx.lineWidth = 2;
      ctx.fillRect(mx - 108, my - 16, 216, 32);
      ctx.strokeRect(mx - 108, my - 16, 216, 32);

      ctx.fillStyle = '#7de8b2';
      ctx.font = '700 12px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SAFE SEA-LANE CHARTED', mx, my);

      ctx.restore();
    },

    /**
     * Renders an animated rotational pulse and directional banner during a gravity shift.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ active: boolean, fromAngle: number, delta: number, elapsed: number, duration: number, label: string }} transition
     * @param {number} worldWidth
     * @param {number} worldHeight
     */
    drawGravityTransition(ctx, transition, worldWidth, worldHeight) {
      if (!transition || !transition.active) return;
      const t = Math.min(1, transition.elapsed / transition.duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const alpha = Math.max(0, 1 - t);
      const cx = worldWidth * 0.5;
      const cy = worldHeight * 0.5;
      const currentAngle = transition.fromAngle + transition.delta * eased;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#7de8b2';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 48 + eased * 135, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(currentAngle);
      ctx.strokeStyle = '#e6c26e';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(68, 0);
      ctx.lineTo(54, -10);
      ctx.moveTo(68, 0);
      ctx.lineTo(54, 10);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#e6c26e';
      ctx.font = '700 13px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`GRAVITY SHIFT · ${transition.label.toUpperCase()}`, cx, cy - 72);
      ctx.restore();
    },

    /**
     * Draws a compact step-by-step tutorial banner in the non-playable upper skylight zone.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ step: number, total: number, title: string, text: string }} tutorialStep
     * @param {number} worldWidth
     */
    drawTutorialBanner(ctx, tutorialStep, worldWidth) {
      if (!tutorialStep) return;
      const w = 640;
      const h = 44;
      const x = (worldWidth - w) * 0.5;
      const y = 22;

      ctx.save();
      ctx.fillStyle = 'rgba(7, 22, 36, 0.9)';
      ctx.strokeStyle = '#e6c26e';
      ctx.lineWidth = 1.6;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);

      ctx.fillStyle = '#e6c26e';
      ctx.font = '700 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tutorialStep.title, worldWidth * 0.5, y + 16);

      ctx.fillStyle = '#f3ead3';
      ctx.font = '500 11px "Segoe UI", sans-serif';
      ctx.fillText(tutorialStep.text, worldWidth * 0.5, y + 34);
      ctx.restore();
    },

    /**
     * Draws an amber pre-shift warning pill in the upper ceiling zone when 1 action remains.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ label: string }} nextGravity
     * @param {number} worldWidth
     * @param {number} elapsedTime
     */
    drawGravityWarning(ctx, nextGravity, worldWidth, elapsedTime) {
      if (!nextGravity) return;
      const pulse = 0.72 + Math.sin(elapsedTime * 7) * 0.28;
      const w = 480;
      const h = 32;
      const x = (worldWidth - w) * 0.5;
      const y = 24;

      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = 'rgba(42, 24, 8, 0.92)';
      ctx.strokeStyle = '#f4c868';
      ctx.lineWidth = 1.8;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);

      ctx.fillStyle = '#f4c868';
      ctx.font = '700 11.5px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `GRAVITY SHIFT WARNING · NEXT: ${nextGravity.label.toUpperCase()} (1 ACTION LEFT)`,
        worldWidth * 0.5,
        y + h * 0.5
      );
      ctx.restore();
    },

    /**
     * Draws an expanding astrolabe starburst when optical alignment locks in.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ active: boolean, elapsed: number, duration: number, x: number, y: number }} effect
     */
    drawAlignmentEffect(ctx, effect) {
      if (!effect || !effect.active) return;
      const t = Math.min(1, effect.elapsed / effect.duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const alpha = Math.max(0, 1 - t);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#7de8b2';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, 18 + eased * 64, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#e6c26e';
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i += 1) {
        const a = (i * Math.PI) / 4 + eased * 0.5;
        ctx.beginPath();
        ctx.moveTo(effect.x + Math.cos(a) * (16 + eased * 20), effect.y + Math.sin(a) * (16 + eased * 20));
        ctx.lineTo(effect.x + Math.cos(a) * (28 + eased * 48), effect.y + Math.sin(a) * (28 + eased * 48));
        ctx.stroke();
      }
      ctx.restore();
    },

    /**
     * Draws a brief crimson edge vignette and impact sparks on collision.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ active: boolean, elapsed: number, duration: number, x: number, y: number }} flash
     * @param {number} worldWidth
     * @param {number} worldHeight
     */
    drawCollisionFlash(ctx, flash, worldWidth, worldHeight) {
      if (!flash || !flash.active) return;
      const t = Math.min(1, flash.elapsed / flash.duration);
      const alpha = Math.max(0, (1 - t) * 0.42);

      ctx.save();
      ctx.strokeStyle = `rgba(242, 132, 130, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 18;
      ctx.strokeRect(0, 0, worldWidth, worldHeight);

      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.strokeStyle = '#f28482';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(flash.x, flash.y, 16 + t * 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    },

    /**
     * Draws shimmering celebratory golden particles along a completed Safe Sea-Lane.
     * @param {CanvasRenderingContext2D} ctx
     * @param {{ x: number, y: number }} startPos
     * @param {{ x: number, y: number }} waypoint
     * @param {{ active: boolean, elapsed: number }} effect
     */
    drawVictoryCelebration(ctx, startPos, waypoint, effect) {
      if (!effect || !effect.active || !startPos || !waypoint) return;
      ctx.save();
      for (let i = 0; i < 12; i += 1) {
        const u = ((i / 12) + effect.elapsed * 0.18) % 1;
        const px = startPos.x + (waypoint.x - startPos.x) * u;
        const py = startPos.y + (waypoint.y - startPos.y) * u + Math.sin(effect.elapsed * 5 + i) * 14;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(230, 194, 110, 0.85)' : 'rgba(125, 232, 178, 0.85)';
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  };

  GS.Sprites = Sprites;
})(window);
