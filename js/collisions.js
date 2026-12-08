(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  const NO_WORLD_COLLISION = Object.freeze({
    collided: false,
    hitBoxes: Object.freeze([]),
    hitWalls: Object.freeze([])
  });

  /**
   * Unified 2D collision detection and anti-stuck resolution utilities.
   */
  const CollisionSystem = {
    SKIN_BUFFER: 1.5,
    RELAXATION_PASSES: 3,

    /**
     * Checks circle-vs-AABB intersection.
     * @param {{ x: number, y: number }} circle
     * @param {number} radius
     * @param {{ x: number, y: number, w: number, h: number }} box
     * @returns {boolean}
     */
    circleIntersectsAABB(circle, radius, box) {
      const closestX = Math.max(box.x, Math.min(circle.x, box.x + box.w));
      const closestY = Math.max(box.y, Math.min(circle.y, box.y + box.h));
      const dx = circle.x - closestX;
      const dy = circle.y - closestY;
      return dx * dx + dy * dy < radius * radius;
    },

    /**
     * Checks AABB-vs-AABB intersection.
     * @param {{ x: number, y: number, w: number, h: number }} a
     * @param {{ x: number, y: number, w: number, h: number }} b
     * @returns {boolean}
     */
    aabbIntersectsAABB(a, b) {
      return (
        a.x < b.x + b.w &&
        a.x + a.w > b.x &&
        a.y < b.y + b.h &&
        a.y + a.h > b.y
      );
    },

    /**
     * Clamps a circular sprite inside playArea bounds and reports which walls were hit.
     * @param {{ x: number, y: number }} circle
     * @param {number} radius
     * @param {{ LEFT: number, TOP: number, RIGHT: number, BOTTOM: number }} area
     * @returns {{ hit: boolean, walls: Array<string> }}
     */
    clampCircleToBounds(circle, radius, area) {
      const walls = [];
      const minX = area.LEFT + radius;
      const maxX = area.RIGHT - radius;
      const minY = area.TOP + radius;
      const maxY = area.BOTTOM - radius;

      if (circle.x < minX) {
        circle.x = minX;
        walls.push('LEFT');
      } else if (circle.x > maxX) {
        circle.x = maxX;
        walls.push('RIGHT');
      }

      if (circle.y < minY) {
        circle.y = minY;
        walls.push('TOP');
      } else if (circle.y > maxY) {
        circle.y = maxY;
        walls.push('BOTTOM');
      }

      return { hit: walls.length > 0, walls };
    },

    /**
     * Clamps an AABB object inside playArea bounds with optional bounce restitution.
     * @param {{ x: number, y: number, w: number, h: number, vx?: number, vy?: number }} box
     * @param {{ LEFT: number, TOP: number, RIGHT: number, BOTTOM: number }} area
     * @param {number} [restitution]
     * @returns {{ hit: boolean, walls: Array<string> }}
     */
    clampBoxToBounds(box, area, restitution = 0) {
      const walls = [];
      if (box.x < area.LEFT) {
        box.x = area.LEFT;
        if (typeof box.vx === 'number' && box.vx < 0) box.vx = -box.vx * restitution;
        walls.push('LEFT');
      } else if (box.x + box.w > area.RIGHT) {
        box.x = area.RIGHT - box.w;
        if (typeof box.vx === 'number' && box.vx > 0) box.vx = -box.vx * restitution;
        walls.push('RIGHT');
      }

      if (box.y < area.TOP) {
        box.y = area.TOP;
        if (typeof box.vy === 'number' && box.vy < 0) box.vy = -box.vy * restitution;
        walls.push('TOP');
      } else if (box.y + box.h > area.BOTTOM) {
        box.y = area.BOTTOM - box.h;
        if (typeof box.vy === 'number' && box.vy > 0) box.vy = -box.vy * restitution;
        walls.push('BOTTOM');
      }

      return { hit: walls.length > 0, walls };
    },

    /**
     * Resolves circle-vs-AABB overlap across multiple relaxation passes to prevent getting stuck.
     * @param {{ x: number, y: number, vx?: number, vy?: number, speed?: number }} circle
     * @param {number} radius
     * @param {Array<{ x: number, y: number, w: number, h: number }>} solidBoxes
     * @param {{ LEFT: number, TOP: number, RIGHT: number, BOTTOM: number }} area
     * @returns {{ collided: boolean, hitBoxes: Array<Object>, hitWalls: Array<string> }}
     */
    resolveCircleAgainstWorld(circle, radius, solidBoxes, area) {
      let hitBoxes = null;
      let hitWalls = null;
      const boxes = solidBoxes || [];
      const minX = area.LEFT + radius;
      const maxX = area.RIGHT - radius;
      const minY = area.TOP + radius;
      const maxY = area.BOTTOM - radius;

      for (let pass = 0; pass < this.RELAXATION_PASSES; pass += 1) {
        let movedThisPass = false;

        for (let i = 0; i < boxes.length; i += 1) {
          const box = boxes[i];
          // Fast broad-phase AABB reject before exact closest-point distance
          if (
            circle.x + radius <= box.x ||
            circle.x - radius >= box.x + box.w ||
            circle.y + radius <= box.y ||
            circle.y - radius >= box.y + box.h
          ) {
            continue;
          }
          if (!this.circleIntersectsAABB(circle, radius, box)) continue;
          movedThisPass = true;
          if (!hitBoxes) hitBoxes = [box];
          else if (!hitBoxes.includes(box)) hitBoxes.push(box);

          const closestX = Math.max(box.x, Math.min(circle.x, box.x + box.w));
          const closestY = Math.max(box.y, Math.min(circle.y, box.y + box.h));
          const dx = circle.x - closestX;
          const dy = circle.y - closestY;
          const distSq = dx * dx + dy * dy;

          if (distSq < 1e-6) {
            const candidates = [
              { x: box.x - radius - this.SKIN_BUFFER, y: circle.y, pen: circle.x - box.x },
              { x: box.x + box.w + radius + this.SKIN_BUFFER, y: circle.y, pen: box.x + box.w - circle.x },
              { x: circle.x, y: box.y - radius - this.SKIN_BUFFER, pen: circle.y - box.y },
              { x: circle.x, y: box.y + box.h + radius + this.SKIN_BUFFER, pen: box.y + box.h - circle.y }
            ].filter(
              (c) =>
                c.x >= minX &&
                c.x <= maxX &&
                c.y >= minY &&
                c.y <= maxY
            );

            candidates.sort((p, q) => p.pen - q.pen);
            if (candidates.length > 0) {
              circle.x = candidates[0].x;
              circle.y = candidates[0].y;
            } else {
              circle.x = box.x + box.w + radius + this.SKIN_BUFFER;
            }
          } else {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const ny = dy / dist;
            const push = radius - dist + this.SKIN_BUFFER;
            circle.x += nx * push;
            circle.y += ny * push;
          }
        }

        let wallHitThisPass = false;
        if (circle.x < minX) {
          circle.x = minX;
          wallHitThisPass = true;
          if (!hitWalls) hitWalls = ['LEFT'];
          else if (!hitWalls.includes('LEFT')) hitWalls.push('LEFT');
        } else if (circle.x > maxX) {
          circle.x = maxX;
          wallHitThisPass = true;
          if (!hitWalls) hitWalls = ['RIGHT'];
          else if (!hitWalls.includes('RIGHT')) hitWalls.push('RIGHT');
        }

        if (circle.y < minY) {
          circle.y = minY;
          wallHitThisPass = true;
          if (!hitWalls) hitWalls = ['TOP'];
          else if (!hitWalls.includes('TOP')) hitWalls.push('TOP');
        } else if (circle.y > maxY) {
          circle.y = maxY;
          wallHitThisPass = true;
          if (!hitWalls) hitWalls = ['BOTTOM'];
          else if (!hitWalls.includes('BOTTOM')) hitWalls.push('BOTTOM');
        }

        if (!movedThisPass && !wallHitThisPass) break;
      }

      if (!hitBoxes && !hitWalls) {
        return NO_WORLD_COLLISION;
      }

      // Final anti-stuck guarantee if corner/wall pinching prevented clean single-axis ejection
      if (hitBoxes && boxes.some((b) => this.circleIntersectsAABB(circle, radius, b))) {
        this._findNearestFreeSpot(circle, radius, boxes, area);
      }

      return {
        collided: true,
        hitBoxes: hitBoxes || [],
        hitWalls: hitWalls || []
      };
    },

    _findNearestFreeSpot(circle, radius, solidBoxes, area) {
      const originX = circle.x;
      const originY = circle.y;
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [0.707, 0.707],
        [-0.707, 0.707],
        [0.707, -0.707],
        [-0.707, -0.707]
      ];
      for (let dist = radius; dist <= 160; dist += 8) {
        for (const [dx, dy] of dirs) {
          const cand = { x: originX + dx * dist, y: originY + dy * dist };
          this.clampCircleToBounds(cand, radius, area);
          if (!(solidBoxes || []).some((b) => this.circleIntersectsAABB(cand, radius, b))) {
            circle.x = cand.x;
            circle.y = cand.y;
            return;
          }
        }
      }
    },

    /**
     * Resolves pairwise AABB-vs-AABB overlaps between two movable objects symmetrically.
     * @param {{ x: number, y: number, w: number, h: number, vx: number, vy: number }} a
     * @param {{ x: number, y: number, w: number, h: number, vx: number, vy: number }} b
     * @param {{ LEFT: number, TOP: number, RIGHT: number, BOTTOM: number }} area
     * @param {number} [restitution]
     * @returns {boolean}
     */
    resolveMovablePair(a, b, area, restitution = 0.14) {
      if (!this.aabbIntersectsAABB(a, b)) return false;

      const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      const aCx = a.x + a.w * 0.5;
      const aCy = a.y + a.h * 0.5;
      const bCx = b.x + b.w * 0.5;
      const bCy = b.y + b.h * 0.5;

      if (overlapX <= overlapY) {
        const half = overlapX * 0.5 + 0.5;
        const dir = aCx <= bCx ? -1 : 1;
        a.x += dir * half;
        b.x -= dir * half;
        const relVx = a.vx - b.vx;
        if ((dir < 0 && relVx > 0) || (dir > 0 && relVx < 0)) {
          const avgVx = (a.vx + b.vx) * 0.5;
          a.vx = avgVx - relVx * restitution * 0.5;
          b.vx = avgVx + relVx * restitution * 0.5;
        }
      } else {
        const half = overlapY * 0.5 + 0.5;
        const dir = aCy <= bCy ? -1 : 1;
        a.y += dir * half;
        b.y -= dir * half;
        const relVy = a.vy - b.vy;
        if ((dir < 0 && relVy > 0) || (dir > 0 && relVy < 0)) {
          const avgVy = (a.vy + b.vy) * 0.5;
          a.vy = avgVy - relVy * restitution * 0.5;
          b.vy = avgVy + relVy * restitution * 0.5;
        }
      }

      this.clampBoxToBounds(a, area, restitution);
      this.clampBoxToBounds(b, area, restitution);
      return true;
    }
  };

  GS.CollisionSystem = CollisionSystem;
})(window);
