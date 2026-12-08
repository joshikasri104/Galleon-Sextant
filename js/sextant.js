(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Pure 2D optical ray-tracing and horizon mirror reflection system.
   * Uses tilted mirror segment intersections and true specular reflection laws.
   */
  const SextantSystem = {
    MIRROR_HALF_WIDTH: 24,
    TARGET_HIT_RADIUS: 28,
    MIN_GRAZING_DOT: 0.08,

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
     * Returns the two endpoints of a mirror's tilted reflective segment.
     * @param {{ x: number, y: number, w: number, h: number, angleRad: number }} mirror
     * @param {number} [halfWidth]
     * @returns {{ p1: { x: number, y: number }, p2: { x: number, y: number }, center: { x: number, y: number } }}
     */
    getMirrorSegment(mirror, halfWidth = this.MIRROR_HALF_WIDTH) {
      const center = this.getMirrorCenter(mirror);
      const tx = Math.cos(mirror.angleRad) * halfWidth;
      const ty = Math.sin(mirror.angleRad) * halfWidth;
      return {
        center,
        p1: { x: center.x - tx, y: center.y - ty },
        p2: { x: center.x + tx, y: center.y + ty }
      };
    },

    /**
     * Traces light/sight rays from `emitterPos` across `mirrors` toward `targetPos`,
     * evaluating nearest physical intersections with mirrors, obstacles, target, and bounds.
     * @param {{ x: number, y: number }} emitterPos
     * @param {Array<Object>} mirrors
     * @param {{ x: number, y: number }} targetPos
     * @param {Array<Object>} obstacles
     * @param {{ LEFT: number, TOP: number, RIGHT: number, BOTTOM: number }} playArea
     * @param {{ x: number, y: number }} [initialAimPoint]
     * @returns {Object}
     */
    traceAlignment(emitterPos, mirrors, targetPos, obstacles, playArea, options = {}) {
      const opts =
        options && typeof options.x === 'number'
          ? { initialAimPoint: options }
          : options || {};
      const minBounces = typeof opts.minBounces === 'number' ? opts.minBounces : 1;
      const mirrorHalfWidth =
        typeof opts.mirrorHalfWidth === 'number' ? opts.mirrorHalfWidth : this.MIRROR_HALF_WIDTH;
      const targetHitRadius =
        typeof opts.targetHitRadius === 'number' ? opts.targetHitRadius : this.TARGET_HIT_RADIUS;
      const segments = [];
      const pathMirrorIds = [];
      const mirrorStates = (mirrors || []).map((m, idx) => ({
        id: m.id || idx + 1,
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
          pathMirrorIds,
          bounces: 0,
          blockedByObstacle: false,
          incomingRayAngle: null,
          missPoint: null
        };
      }

      const firstAim = opts.initialAimPoint || this.getMirrorCenter(mirrors[0]);
      let origin = { x: emitterPos.x, y: emitterPos.y };
      let dir = this._normalize(firstAim.x - origin.x, firstAim.y - origin.y);
      let lastHitMirrorIdx = -1;
      const visitedMirrors = new Set();
      const maxSteps = mirrors.length + 2;

      for (let step = 0; step < maxSteps; step += 1) {
        const hit = this._castNearestRay(
          origin,
          dir,
          mirrors,
          targetPos,
          obstacles,
          playArea,
          lastHitMirrorIdx,
          step > 0,
          mirrorHalfWidth,
          targetHitRadius
        );

        if (hit.kind === 'target') {
          if (lastHitMirrorIdx >= 0) {
            mirrorStates[lastHitMirrorIdx].aligned = true;
          }
          segments.push({
            x1: origin.x,
            y1: origin.y,
            x2: hit.point.x,
            y2: hit.point.y,
            hit: true
          });
          const errDeg = this._angleBetweenDeg(
            dir,
            this._normalize(targetPos.x - origin.x, targetPos.y - origin.y)
          );
          if (pathMirrorIds.length < minBounces) {
            return this._buildFailureResult({
              stage: 'INSUFFICIENT_BOUNCES',
              statusLabel: `BOUNCE ${pathMirrorIds.length}/${minBounces}`,
              statusClass: 'close',
              errorDeg: errDeg + 20,
              segments,
              mirrorStates,
              pathMirrorIds,
              blockedByObstacle: false,
              missPoint: hit.point
            });
          }
          return {
            aligned: true,
            stage: 'ALIGNED',
            statusLabel: 'OPTICAL LOCK',
            statusClass: 'aligned',
            errorDeg: errDeg,
            segments,
            mirrorStates,
            pathMirrorIds,
            bounces: pathMirrorIds.length,
            blockedByObstacle: false,
            incomingRayAngle: Math.atan2(dir.y, dir.x),
            missPoint: null
          };
        }

        if (hit.kind === 'mirror') {
          const idx = hit.mirrorIndex;
          // Prevent infinite loop if two mirrors bounce directly back and forth
          if (visitedMirrors.has(idx)) {
            segments.push({
              x1: origin.x,
              y1: origin.y,
              x2: hit.point.x,
              y2: hit.point.y,
              hit: false
            });
            return this._buildFailureResult({
              stage: 'LOOP',
              statusLabel: 'MIRROR LOOP',
              statusClass: 'misaligned',
              errorDeg: 180,
              segments,
              mirrorStates,
              pathMirrorIds,
              blockedByObstacle: false,
              missPoint: hit.point
            });
          }

          if (lastHitMirrorIdx >= 0) {
            mirrorStates[lastHitMirrorIdx].aligned = true;
          }
          visitedMirrors.add(idx);
          mirrorStates[idx].hit = true;
          pathMirrorIds.push(mirrorStates[idx].id);

          segments.push({
            x1: origin.x,
            y1: origin.y,
            x2: hit.point.x,
            y2: hit.point.y,
            hit: true
          });

          origin = hit.point;
          dir = this.reflectRay(dir, mirrors[idx].angleRad);
          lastHitMirrorIdx = idx;
          continue;
        }

        // Ray hit either an obstacle or the chamber wall without reaching target
        const isEdgeOnMiss = lastHitMirrorIdx < 0 && hit.kind === 'wall';
        const errTarget = this._pickReferencePoint(mirrors, visitedMirrors, targetPos);
        const errDeg = isEdgeOnMiss
          ? 90
          : this._angleBetweenDeg(
              dir,
              this._normalize(errTarget.x - origin.x, errTarget.y - origin.y)
            );
        const isBlocked = hit.kind === 'obstacle';
        const activeNum = lastHitMirrorIdx >= 0 ? mirrorStates[lastHitMirrorIdx].id : 1;

        segments.push({
          x1: origin.x,
          y1: origin.y,
          x2: hit.point.x,
          y2: hit.point.y,
          hit: false
        });

        const stage =
          lastHitMirrorIdx < 0
            ? isBlocked
              ? 'BLOCKED'
              : 'MIRROR_1_OFF'
            : isBlocked
              ? `MIRROR_${activeNum}_BLOCKED`
              : `MIRROR_${activeNum}_OFF`;

        const statusLabel = isBlocked
          ? lastHitMirrorIdx < 0
            ? 'BEAM BLOCKED'
            : `M${activeNum} BLOCKED`
          : isEdgeOnMiss
            ? 'M1 EDGE-ON'
            : `M${activeNum} OFF (${Math.round(errDeg)}°)`;

        return this._buildFailureResult({
          stage,
          statusLabel,
          statusClass: !isBlocked && errDeg <= 24 ? 'close' : 'misaligned',
          errorDeg: errDeg,
          segments,
          mirrorStates,
          pathMirrorIds,
          blockedByObstacle: isBlocked,
          missPoint: hit.point
        });
      }

      return this._buildFailureResult({
        stage: 'MAX_BOUNCES',
        statusLabel: 'MISALIGNED',
        statusClass: 'misaligned',
        errorDeg: 180,
        segments,
        mirrorStates,
        pathMirrorIds,
        blockedByObstacle: false,
        missPoint: origin
      });
    },

    getMirrorCenter(mirror) {
      return { x: mirror.x + mirror.w * 0.5, y: mirror.y + mirror.h * 0.5 };
    },

    angleToDegrees(rad) {
      return Math.round(((rad * 180) / Math.PI + 360) % 360);
    },

    _castNearestRay(
      origin,
      dir,
      mirrors,
      targetPos,
      obstacles,
      playArea,
      ignoreMirrorIdx,
      canHitTarget,
      mirrorHalfWidth = this.MIRROR_HALF_WIDTH,
      targetHitRadius = this.TARGET_HIT_RADIUS
    ) {
      const wallDist = this._intersectRayPlayArea(origin, dir, playArea);
      let best = {
        kind: 'wall',
        t: wallDist,
        point: { x: origin.x + dir.x * wallDist, y: origin.y + dir.y * wallDist }
      };

      const obsDist = this._nearestObstacleDistance(origin, dir, obstacles, best.t);
      if (obsDist !== null && obsDist < best.t) {
        best = {
          kind: 'obstacle',
          t: obsDist,
          point: { x: origin.x + dir.x * obsDist, y: origin.y + dir.y * obsDist }
        };
      }

      if (canHitTarget) {
        const targetDist = this._intersectRayCircle(origin, dir, targetPos, targetHitRadius);
        if (targetDist !== null && targetDist < best.t) {
          best = {
            kind: 'target',
            t: targetDist,
            point: { x: targetPos.x, y: targetPos.y }
          };
        }
      }

      for (let i = 0; i < mirrors.length; i += 1) {
        if (i === ignoreMirrorIdx) continue;
        const mirror = mirrors[i];
        const nx = -Math.sin(mirror.angleRad);
        const ny = Math.cos(mirror.angleRad);
        if (Math.abs(dir.x * nx + dir.y * ny) < this.MIN_GRAZING_DOT) continue;

        const seg = this.getMirrorSegment(mirror, mirrorHalfWidth);
        const tMirror = this._intersectRaySegment(origin, dir, seg.p1, seg.p2);
        if (tMirror !== null && tMirror < best.t) {
          best = {
            kind: 'mirror',
            mirrorIndex: i,
            t: tMirror,
            point: { x: origin.x + dir.x * tMirror, y: origin.y + dir.y * tMirror }
          };
        }
      }

      return best;
    },

    _pickReferencePoint(mirrors, visitedMirrors, targetPos) {
      for (let i = 0; i < mirrors.length; i += 1) {
        if (!visitedMirrors.has(i)) {
          return this.getMirrorCenter(mirrors[i]);
        }
      }
      return targetPos;
    },

    _buildFailureResult(data) {
      return {
        aligned: false,
        stage: data.stage,
        statusLabel: data.statusLabel,
        statusClass: data.statusClass,
        errorDeg: data.errorDeg,
        segments: data.segments,
        mirrorStates: data.mirrorStates,
        pathMirrorIds: data.pathMirrorIds,
        bounces: data.pathMirrorIds.length,
        blockedByObstacle: data.blockedByObstacle,
        incomingRayAngle: null,
        missPoint: data.missPoint
      };
    },

    _intersectRaySegment(origin, dir, p1, p2) {
      const vx = p2.x - p1.x;
      const vy = p2.y - p1.y;
      const denom = dir.x * vy - dir.y * vx;
      if (Math.abs(denom) < 1e-6) return null;

      const wx = p1.x - origin.x;
      const wy = p1.y - origin.y;
      const t = (wx * vy - wy * vx) / denom;
      const u = (wx * dir.y - wy * dir.x) / denom;
      if (t > 4 && u >= 0 && u <= 1) {
        return t;
      }
      return null;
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
      let tMin = 1500;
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
