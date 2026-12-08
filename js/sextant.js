(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Pure 2D optical ray-tracing and sextant alignment calculations.
   * All alignment states are computed from live mirror angles, ray reflections, and obstacles.
   */
  const SextantSystem = {
    MIRROR_HIT_RADIUS: 24,
    TARGET_HIT_RADIUS: 28,

    /**
     * Computes the ideal mirror surface angle (radians) to reflect a ray from `fromPt`
     * at `mirrorPt` directly toward `toPt`.
     * @param {{ x: number, y: number }} fromPt
     * @param {{ x: number, y: number }} mirrorPt
     * @param {{ x: number, y: number }} toPt
     * @returns {number}
     */
    computeIdealMirrorAngle(fromPt, mirrorPt, toPt) {
      const inVec = this._normalize(mirrorPt.x - fromPt.x, mirrorPt.y - fromPt.y);
      const outVec = this._normalize(toPt.x - mirrorPt.x, toPt.y - mirrorPt.y);
      const normal = this._normalize(outVec.x - inVec.x, outVec.y - inVec.y);
      return Math.atan2(normal.y, normal.x) - Math.PI / 2;
    },

    /**
     * Reflects unit direction `dir` across a mirror surface oriented at `mirrorAngleRad`.
     * @param {{ x: number, y: number }} dir
     * @param {number} mirrorAngleRad
     * @returns {{ x: number, y: number }}
     */
    reflectRay(dir, mirrorAngleRad) {
      const nx = -Math.sin(mirrorAngleRad);
      const ny = Math.cos(mirrorAngleRad);
      const dot = dir.x * nx + dir.y * ny;
      return this._normalize(dir.x - 2 * dot * nx, dir.y - 2 * dot * ny);
    },

    /**
     * Traces the sighting beam from `emitterPos` through `mirrors` toward `targetPos`.
     * @param {{ x: number, y: number }} emitterPos
     * @param {Array<{ x: number, y: number, w: number, h: number, angleRad: number, label?: string }>} mirrors
     * @param {{ x: number, y: number }} targetPos
     * @param {Array<{ x: number, y: number, w: number, h: number }>} obstacles
     * @param {{ LEFT: number, TOP: number, RIGHT: number, BOTTOM: number }} playArea
     * @returns {Object}
     */
    traceAlignment(emitterPos, mirrors, targetPos, obstacles, playArea) {
      const segments = [];
      const mirrorStates = mirrors.map((m) => ({
        id: m.id,
        angleDeg: this.angleToDegrees(m.angleRad),
        hit: false,
        aligned: false
      }));

      if (!mirrors || mirrors.length === 0) {
        return {
          aligned: false,
          stage: 'NO_MIRRORS',
          statusLabel: 'NO MIRRORS',
          statusClass: 'misaligned',
          errorDeg: 180,
          segments,
          mirrorStates,
          blockedByObstacle: false
        };
      }

      const m1Center = this.getMirrorCenter(mirrors[0]);
      const dirToM1 = this._normalize(m1Center.x - emitterPos.x, m1Center.y - emitterPos.y);
      const distToM1 = Math.hypot(m1Center.x - emitterPos.x, m1Center.y - emitterPos.y);

      const obsHit0 = this._nearestObstacleDistance(emitterPos, dirToM1, obstacles, distToM1);
      if (obsHit0 !== null) {
        segments.push({
          x1: emitterPos.x,
          y1: emitterPos.y,
          x2: emitterPos.x + dirToM1.x * obsHit0,
          y2: emitterPos.y + dirToM1.y * obsHit0,
          hit: false
        });
        return {
          aligned: false,
          stage: 'BLOCKED',
          statusLabel: 'BEAM BLOCKED',
          statusClass: 'misaligned',
          errorDeg: 180,
          segments,
          mirrorStates,
          blockedByObstacle: true
        };
      }

      segments.push({
        x1: emitterPos.x,
        y1: emitterPos.y,
        x2: m1Center.x,
        y2: m1Center.y,
        hit: true
      });
      mirrorStates[0].hit = true;

      // Reflect off Mirror #1
      const refl1 = this.reflectRay(dirToM1, mirrors[0].angleRad);

      if (mirrors.length === 1) {
        return this._evaluateFinalLeg(
          m1Center,
          refl1,
          targetPos,
          obstacles,
          playArea,
          segments,
          mirrorStates,
          0
        );
      }

      // Check whether Mirror #1's reflected ray reaches Mirror #2 without obstacle blockage
      const m2Center = this.getMirrorCenter(mirrors[1]);
      const tM2 = this._intersectRayCircle(m1Center, refl1, m2Center, this.MIRROR_HIT_RADIUS);
      const wallDist1 = this._intersectRayPlayArea(m1Center, refl1, playArea);
      const obsDist1 = this._nearestObstacleDistance(m1Center, refl1, obstacles, tM2 !== null ? tM2 : wallDist1);

      if (obsDist1 !== null && (tM2 === null || obsDist1 < tM2)) {
        segments.push({
          x1: m1Center.x,
          y1: m1Center.y,
          x2: m1Center.x + refl1.x * obsDist1,
          y2: m1Center.y + refl1.y * obsDist1,
          hit: false
        });
        return {
          aligned: false,
          stage: 'MIRROR_1_BLOCKED',
          statusLabel: 'M1 BLOCKED',
          statusClass: 'misaligned',
          errorDeg: this._angleBetweenDeg(refl1, this._normalize(m2Center.x - m1Center.x, m2Center.y - m1Center.y)),
          segments,
          mirrorStates,
          blockedByObstacle: true
        };
      }

      if (tM2 === null) {
        const endDist = wallDist1;
        const err1 = this._angleBetweenDeg(
          refl1,
          this._normalize(m2Center.x - m1Center.x, m2Center.y - m1Center.y)
        );
        segments.push({
          x1: m1Center.x,
          y1: m1Center.y,
          x2: m1Center.x + refl1.x * endDist,
          y2: m1Center.y + refl1.y * endDist,
          hit: false
        });
        return {
          aligned: false,
          stage: 'MIRROR_1_OFF',
          statusLabel: `M1 OFF (${Math.round(err1)}°)`,
          statusClass: err1 <= 24 ? 'close' : 'misaligned',
          errorDeg: err1,
          segments,
          mirrorStates,
          blockedByObstacle: false
        };
      }

      // Mirror #1 successfully bounced ray onto Mirror #2
      mirrorStates[0].aligned = true;
      mirrorStates[1].hit = true;
      segments.push({
        x1: m1Center.x,
        y1: m1Center.y,
        x2: m2Center.x,
        y2: m2Center.y,
        hit: true
      });

      const refl2 = this.reflectRay(refl1, mirrors[1].angleRad);
      return this._evaluateFinalLeg(
        m2Center,
        refl2,
        targetPos,
        obstacles,
        playArea,
        segments,
        mirrorStates,
        1
      );
    },

    getMirrorCenter(mirror) {
      return { x: mirror.x + mirror.w * 0.5, y: mirror.y + mirror.h * 0.5 };
    },

    angleToDegrees(rad) {
      return Math.round(((rad * 180) / Math.PI + 360) % 360);
    },

    _evaluateFinalLeg(origin, rayDir, targetPos, obstacles, playArea, segments, mirrorStates, mirrorIndex) {
      const tTarget = this._intersectRayCircle(origin, rayDir, targetPos, this.TARGET_HIT_RADIUS);
      const wallDist = this._intersectRayPlayArea(origin, rayDir, playArea);
      const obsDist = this._nearestObstacleDistance(
        origin,
        rayDir,
        obstacles,
        tTarget !== null ? tTarget : wallDist
      );
      const errDeg = this._angleBetweenDeg(
        rayDir,
        this._normalize(targetPos.x - origin.x, targetPos.y - origin.y)
      );

      if (obsDist !== null && (tTarget === null || obsDist < tTarget)) {
        segments.push({
          x1: origin.x,
          y1: origin.y,
          x2: origin.x + rayDir.x * obsDist,
          y2: origin.y + rayDir.y * obsDist,
          hit: false
        });
        return {
          aligned: false,
          stage: `MIRROR_${mirrorIndex + 1}_BLOCKED`,
          statusLabel: `M${mirrorIndex + 1} BLOCKED`,
          statusClass: 'misaligned',
          errorDeg: errDeg,
          segments,
          mirrorStates,
          blockedByObstacle: true
        };
      }

      if (tTarget === null) {
        segments.push({
          x1: origin.x,
          y1: origin.y,
          x2: origin.x + rayDir.x * wallDist,
          y2: origin.y + rayDir.y * wallDist,
          hit: false
        });
        return {
          aligned: false,
          stage: `MIRROR_${mirrorIndex + 1}_OFF`,
          statusLabel: `M${mirrorIndex + 1} OFF (${Math.round(errDeg)}°)`,
          statusClass: errDeg <= 24 ? 'close' : 'misaligned',
          errorDeg: errDeg,
          segments,
          mirrorStates,
          blockedByObstacle: false
        };
      }

      mirrorStates[mirrorIndex].aligned = true;
      segments.push({
        x1: origin.x,
        y1: origin.y,
        x2: targetPos.x,
        y2: targetPos.y,
        hit: true
      });

      return {
        aligned: true,
        stage: 'ALIGNED',
        statusLabel: 'OPTICAL LOCK',
        statusClass: 'aligned',
        errorDeg: errDeg,
        segments,
        mirrorStates,
        blockedByObstacle: false
      };
    },

    _intersectRayCircle(origin, dir, center, radius) {
      const ocX = origin.x - center.x;
      const ocY = origin.y - center.y;
      const b = ocX * dir.x + ocY * dir.y;
      const c = ocX * ocX + ocY * ocY - radius * radius;
      const disc = b * b - c;
      if (disc < 0) return null;
      const sqrtDisc = Math.sqrt(disc);
      const t1 = -b - sqrtDisc;
      const t2 = -b + sqrtDisc;
      if (t1 > 4) return t1;
      if (t2 > 4) return t2;
      return null;
    },

    _intersectRayBox(origin, dir, box) {
      const invX = dir.x !== 0 ? 1 / dir.x : Infinity;
      const invY = dir.y !== 0 ? 1 / dir.y : Infinity;

      const t1 = (box.x - origin.x) * invX;
      const t2 = (box.x + box.w - origin.x) * invX;
      const t3 = (box.y - origin.y) * invY;
      const t4 = (box.y + box.h - origin.y) * invY;

      const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4));
      const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4));
      if (tmax < 0 || tmin > tmax) return null;
      return tmin > 4 ? tmin : tmax > 4 ? tmax : null;
    },

    _nearestObstacleDistance(origin, dir, obstacles, maxDist) {
      let nearest = null;
      for (const box of obstacles || []) {
        const dist = this._intersectRayBox(origin, dir, box);
        if (dist !== null && dist < maxDist && (nearest === null || dist < nearest)) {
          nearest = dist;
        }
      }
      return nearest;
    },

    _intersectRayPlayArea(origin, dir, area) {
      let tMin = 900;
      if (dir.x > 1e-6) tMin = Math.min(tMin, (area.RIGHT - origin.x) / dir.x);
      else if (dir.x < -1e-6) tMin = Math.min(tMin, (area.LEFT - origin.x) / dir.x);
      if (dir.y > 1e-6) tMin = Math.min(tMin, (area.BOTTOM - origin.y) / dir.y);
      else if (dir.y < -1e-6) tMin = Math.min(tMin, (area.TOP - origin.y) / dir.y);
      return Math.max(0, tMin);
    },

    _normalize(x, y) {
      const len = Math.hypot(x, y);
      if (len < 1e-8) return { x: 1, y: 0 };
      return { x: x / len, y: y / len };
    },

    _angleBetweenDeg(a, b) {
      const dot = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y));
      return (Math.acos(dot) * 180) / Math.PI;
    }
  };

  GS.SextantSystem = SextantSystem;
})(window);
