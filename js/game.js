(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Coordinates the game loop, menu navigation, level state, selection/interaction, and HUD updates.
   */
  class Game {
    constructor(elements) {
      this.cfg = GS.CONFIG;
      this.elements = elements;
      this.state = this.cfg.GAME_STATES.TITLE;
      this.activeView = this.cfg.MENU_VIEWS.MAIN;
      this.selectedLevelId = this.cfg.LEVELS[0].id;
      this.unlockedLevels = new Set(
        this.cfg.LEVELS.filter((level) => level.unlockedByDefault).map((level) => level.id)
      );
      this.elapsedTime = 0;
      this.lastFrameTime = 0;
      this.actionCount = 0;
      this.gravityIndex = 0;
      this.remainingTimeSec = this.cfg.LEVELS[0].timeLimitSec;
      this.horizonMirrors = [];
      this.movingShoals = [];
      this.sextantTrace = null;
      this.routeAnalysis = null;
      this.collisionCount = 0;
      this._collisionCooldown = 0;
      this.selectedObject = null;
      this.hoveredObject = null;
      this.feedback = { text: 'Ready to dive.', tone: 'neutral', ripple: null };
      this._draggingMirror = null;
      this._dragRotated = false;
      this._wasAlreadySelectedOnDown = false;
      this._rafId = null;
      this._resizeObserver = null;

      this.sound = new GS.SoundManager(true);
      this.input = new GS.InputManager(elements.canvas, this.cfg);
      this.galleon = new GS.Galleon(this.cfg);
      this.waypoint = new GS.CelestialWaypoint(
        this.cfg.LEVELS[0].waypoint.x,
        this.cfg.LEVELS[0].waypoint.y,
        this.cfg.LEVELS[0].waypoint.label
      );
      this.renderer = new GS.Renderer(elements.canvas, this.cfg);

      this._applyLevelSetup(this.getCurrentLevel());
      this._bindEvents();
      this._renderLevelCards();
      this._syncSoundButtons();
      this._syncOverlay();
      this._syncHud();
    }

    /**
     * Starts the requestAnimationFrame loop.
     */
    start() {
      if (this._rafId !== null) return;
      this.lastFrameTime = performance.now();
      const tick = (now) => {
        const rawDt = (now - this.lastFrameTime) / 1000;
        this.lastFrameTime = now;
        const dt = Math.min(Math.max(rawDt, 0), this.cfg.MAX_DT);

        this._update(dt);
        this._render();
        this._rafId = global.requestAnimationFrame(tick);
      };
      this._rafId = global.requestAnimationFrame(tick);
    }

    getCurrentLevel() {
      return this.cfg.LEVELS.find((lvl) => lvl.id === this.selectedLevelId) || this.cfg.LEVELS[0];
    }

    getGravityState() {
      return this.cfg.GRAVITY_DIRECTIONS[this.gravityIndex] || this.cfg.GRAVITY_DIRECTIONS[0];
    }

    isLevelUnlocked(levelId) {
      return this.unlockedLevels.has(levelId);
    }

    play(levelId = this.selectedLevelId) {
      if (!this.isLevelUnlocked(levelId)) {
        this.sound.playLocked();
        this.elements.levelsStatus.textContent = `Level ${levelId} is locked. Complete earlier chambers to unlock it.`;
        return false;
      }

      if (this.state === this.cfg.GAME_STATES.PAUSED && levelId === this.selectedLevelId) {
        this.sound.playClick();
        this.state = this.cfg.GAME_STATES.PLAYING;
        this._setFeedback('Voyage resumed.', 'info');
        this._syncOverlay();
        this._syncHud();
        return true;
      }

      this.selectedLevelId = levelId;
      this._applyLevelSetup(this.getCurrentLevel());
      this.state = this.cfg.GAME_STATES.PLAYING;
      this.sound.playLaunch();
      this._setFeedback(`Level ${levelId} active — click a Horizon Mirror or Sextant to inspect.`, 'info');
      this._renderLevelCards();
      this._syncOverlay();
      this._syncHud();
      return true;
    }

    restartLevel() {
      if (!this.isLevelUnlocked(this.selectedLevelId)) return;
      this.sound.playLaunch();
      this._applyLevelSetup(this.getCurrentLevel());
      this.state = this.cfg.GAME_STATES.PLAYING;
      this._setFeedback('Chamber restarted.', 'info');
      this._syncOverlay();
      this._syncHud();
    }

    shiftGravity() {
      if (this.state !== this.cfg.GAME_STATES.PLAYING) return;
      this.gravityIndex = (this.gravityIndex + 1) % this.cfg.GRAVITY_DIRECTIONS.length;
      const grav = this.getGravityState();
      this.sound.playClick();
      this._setFeedback(`Gravity shifted to ${grav.label}.`, 'info');
      this._syncHud();
    }

    /**
     * Rotates the currently selected mirror or sextant arm via keyboard Q (-1) / E (+1).
     * @param {number} dir
     */
    rotateSelected(dir) {
      if (this.state !== this.cfg.GAME_STATES.PLAYING) return;
      if (!this.selectedObject) {
        this.sound.playLocked();
        this._setFeedback('Select a Horizon Mirror first (click it) to rotate with Q / E.', 'warn');
        this._syncHud();
        return;
      }

      if (this.selectedObject.kind === 'mirror') {
        const mirror = this.selectedObject.ref;
        mirror.angleRad = this._normalizeAngle(mirror.angleRad + dir * (Math.PI / 12));
        this._recomputeSextantAlignment();
        this.sound.playClick();
        this._setFeedback(
          `Rotated ${this.selectedObject.label} to ${this._angleDegLabel(mirror.angleRad)}° (${this.sextantTrace.statusLabel}).`,
          this.sextantTrace.aligned ? 'good' : 'info'
        );
      } else if (this.selectedObject.kind === 'sextant') {
        this.waypoint.armOffset = (this.waypoint.armOffset || 0) + dir * 0.2;
        this.sound.playClick();
        this._setFeedback(`Adjusted ${this.selectedObject.label} vernier arm.`, 'good');
      } else {
        this.sound.playLocked();
        this._setFeedback('Use A / D or Arrow keys to steer the vessel.', 'warn');
      }
      this._syncHud();
    }

    selectLevel(levelId) {
      const level = this.cfg.LEVELS.find((lvl) => lvl.id === levelId);
      if (!level) return;

      if (!this.isLevelUnlocked(levelId)) {
        this.sound.playLocked();
        this.elements.levelsStatus.textContent = `Level ${level.id} (${level.name}) is locked. Complete earlier chambers first.`;
        return;
      }

      this.sound.playClick();
      this.selectedLevelId = level.id;
      this._applyLevelSetup(level);
      this.elements.levelsStatus.textContent = `Level ${level.id} — ${level.name} selected. Ready to dive.`;
      this._renderLevelCards();
      this._syncHud();
    }

    showMenuView(viewName) {
      if (!Object.values(this.cfg.MENU_VIEWS).includes(viewName)) return;
      this.sound.playClick();
      this.activeView = viewName;
      if (viewName === this.cfg.MENU_VIEWS.LEVELS) {
        this._renderLevelCards();
      }
      this._syncOverlay();
    }

    returnToMainMenu() {
      this.sound.playClick();
      this.state = this.cfg.GAME_STATES.TITLE;
      this.activeView = this.cfg.MENU_VIEWS.MAIN;
      this._applyLevelSetup(this.getCurrentLevel());
      this._syncOverlay();
      this._syncHud();
    }

    togglePause() {
      const { TITLE, PLAYING, PAUSED } = this.cfg.GAME_STATES;
      const { MAIN, PAUSED: PAUSED_VIEW } = this.cfg.MENU_VIEWS;

      if (this.state === PLAYING) {
        this.state = PAUSED;
        this.activeView = PAUSED_VIEW;
        this._draggingMirror = null;
        this.sound.playClick();
        this._setFeedback('Voyage paused.', 'info');
      } else if (this.state === PAUSED) {
        this.state = PLAYING;
        this.sound.playClick();
        this._setFeedback('Voyage resumed.', 'info');
      } else if (this.state === TITLE && this.activeView !== MAIN) {
        this.activeView = MAIN;
        this.sound.playClick();
      }
      this._syncOverlay();
      this._syncHud();
    }

    toggleSound() {
      this.sound.toggle();
      this._syncSoundButtons();
    }

    /**
     * Evaluates sextant optical lock from live mirror reflections and vessel heading.
     * @returns {{ label: string, statusClass: string, opticalAligned: boolean, deltaDeg: number }}
     */
    getSextantAlignment() {
      const trace = this._recomputeSextantAlignment();
      const deltaDeg = this.galleon.getBearingDeltaDegrees(this.waypoint);

      if (!trace.aligned) {
        return {
          label: trace.statusLabel,
          statusClass: trace.statusClass,
          opticalAligned: false,
          deltaDeg: trace.errorDeg
        };
      }

      if (deltaDeg <= this.cfg.SEXTANT_THRESHOLDS.ALIGNED_DEG) {
        return {
          label: `ALIGNED (±${Math.round(deltaDeg)}°)`,
          statusClass: 'aligned',
          opticalAligned: true,
          deltaDeg
        };
      }

      return {
        label: `OPTICAL LOCK · STEER (${Math.round(deltaDeg)}°)`,
        statusClass: 'close',
        opticalAligned: true,
        deltaDeg
      };
    }

    /**
     * Computes Safe Sea-Lane progress [0, 100] gated on live sextant optical alignment.
     * @returns {number}
     */
    getSafeLaneProgress() {
      const trace = this.sextantTrace || this._recomputeSextantAlignment();
      if (!trace.aligned) {
        return 0;
      }

      const level = this.getCurrentLevel();
      const start = level.startPos;
      const end = level.waypoint;
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq <= 0) return 0;

      const t = ((this.galleon.x - start.x) * dx + (this.galleon.y - start.y) * dy) / lenSq;
      const clampedT = Math.max(0, Math.min(1, t));

      const projX = start.x + clampedT * dx;
      const projY = start.y + clampedT * dy;
      const distFromLane = Math.hypot(this.galleon.x - projX, this.galleon.y - projY);
      const halfWidth = this.cfg.SEXTANT_THRESHOLDS.LANE_HALF_WIDTH;
      const laneFactor =
        distFromLane <= halfWidth ? 1 : Math.max(0.25, 1 - (distFromLane - halfWidth) / 180);

      return Math.round(clampedT * laneFactor * 100);
    }

    /**
     * Recomputes the optical reflection chain using current mirror angles and obstacles.
     * @returns {Object}
     */
    _recomputeSextantAlignment() {
      const level = this.getCurrentLevel();
      const env = level.environment || {};
      const obstacles = [...(env.brokenStructures || []), ...(env.cannonBallasts || [])];
      const wasAligned = Boolean(this.sextantTrace && this.sextantTrace.aligned);
      this.sextantTrace = GS.SextantSystem.traceAlignment(
        level.startPos,
        this.horizonMirrors,
        this.waypoint,
        obstacles,
        this.cfg.PLAY_AREA,
        { minBounces: this.horizonMirrors.length }
      );
      this.waypoint.applyReflectionState(this.sextantTrace);
      if (!wasAligned && this.sextantTrace.aligned && this.state === this.cfg.GAME_STATES.PLAYING) {
        this.sound.playLaunch();
      }
      return this.sextantTrace;
    }

    /**
     * Detects valid selectable objects at the given world point.
     * @param {{ x: number, y: number }} pt
     * @returns {{ kind: string, ref: Object, label: string } | null}
     */
    detectSelectableAt(pt) {
      for (const mirror of this.horizonMirrors) {
        const pad = 10;
        if (
          pt.x >= mirror.x - pad &&
          pt.x <= mirror.x + mirror.w + pad &&
          pt.y >= mirror.y - pad &&
          pt.y <= mirror.y + mirror.h + pad
        ) {
          return { kind: 'mirror', ref: mirror, label: mirror.label };
        }
      }

      if (Math.hypot(pt.x - this.waypoint.x, pt.y - this.waypoint.y) <= 36) {
        return { kind: 'sextant', ref: this.waypoint, label: this.waypoint.label };
      }

      if (Math.hypot(pt.x - this.galleon.x, pt.y - this.galleon.y) <= 34) {
        return { kind: 'galleon', ref: this.galleon, label: 'Exploration Vessel' };
      }

      return null;
    }

    /**
     * Identifies non-selectable / invalid targets so invalid clicks are cleanly rejected.
     * @param {{ x: number, y: number }} pt
     * @returns {{ reason: string }}
     */
    detectInvalidTargetAt(pt) {
      const env = this.getCurrentLevel().environment || {};

      for (const item of env.brokenStructures || []) {
        if (this._pointInBox(pt, item)) {
          return { reason: 'Invalid selection: broken timber structure is fixed.' };
        }
      }
      for (const item of env.cannonBallasts || []) {
        if (this._pointInBox(pt, item)) {
          return { reason: 'Invalid selection: heavy cannon ballast cannot be moved.' };
        }
      }
      for (const shoal of this.movingShoals) {
        if (this._pointInBox(pt, shoal.getBounds())) {
          return { reason: 'Invalid selection: moving shoals cannot be selected.' };
        }
      }

      return { reason: 'No selectable mechanism there. Click a Horizon Mirror, Sextant, or Vessel.' };
    }

    _handlePointerDown(pt) {
      if (this.state !== this.cfg.GAME_STATES.PLAYING) return;

      const hit = this.detectSelectableAt(pt);
      if (hit) {
        this._wasAlreadySelectedOnDown = Boolean(
          this.selectedObject && this.selectedObject.ref === hit.ref
        );
        this.selectedObject = hit;
        this.sound.playClick();
        this._setFeedback(`Selected ${hit.label}.`, 'good', {
          x: pt.x,
          y: pt.y,
          color: '#7de8b2'
        });

        if (hit.kind === 'mirror') {
          this._draggingMirror = hit.ref;
          this._dragRotated = false;
        } else {
          this._draggingMirror = null;
        }
        this._syncHud();
        return;
      }

      // Prevent invalid selection — preserve previous valid selection if clicking a hazard, or clear on empty water.
      const invalid = this.detectInvalidTargetAt(pt);
      const hitObstacle = !invalid.reason.startsWith('No selectable mechanism');
      if (!hitObstacle) {
        this.selectedObject = null;
      }

      this._draggingMirror = null;
      this.sound.playLocked();
      this._setFeedback(invalid.reason, 'bad', {
        x: pt.x,
        y: pt.y,
        color: '#f28482'
      });
      this._syncHud();
    }

    _handlePointerMove(pt) {
      if (this.state !== this.cfg.GAME_STATES.PLAYING) {
        this.hoveredObject = null;
        if (this.elements.canvas.style) this.elements.canvas.style.cursor = 'default';
        return;
      }

      if (this._draggingMirror && this.input.pointer.isDown) {
        const cx = this._draggingMirror.x + this._draggingMirror.w * 0.5;
        const cy = this._draggingMirror.y + this._draggingMirror.h * 0.5;
        if (Math.hypot(pt.x - cx, pt.y - cy) >= 12) {
          this._draggingMirror.angleRad = this._normalizeAngle(Math.atan2(pt.y - cy, pt.x - cx));
          this._dragRotated = true;
          this._recomputeSextantAlignment();
          this._setFeedback(
            `Rotating ${this._draggingMirror.label}: ${this._angleDegLabel(this._draggingMirror.angleRad)}° (${this.sextantTrace.statusLabel})`,
            this.sextantTrace.aligned ? 'good' : 'info'
          );
          this._syncHud();
        }
        return;
      }

      this.hoveredObject = this.detectSelectableAt(pt);
      if (this.elements.canvas.style) {
        this.elements.canvas.style.cursor = this.hoveredObject ? 'pointer' : 'default';
      }
    }

    _handlePointerUp() {
      if (!this._draggingMirror) return;
      const mirror = this._draggingMirror;
      this._draggingMirror = null;

      if (this.state !== this.cfg.GAME_STATES.PLAYING) return;

      if (this._dragRotated) {
        this.actionCount += 1;
        this._recomputeSextantAlignment();
        this.sound.playClick();
        this._setFeedback(
          `Set ${mirror.label} to ${this._angleDegLabel(mirror.angleRad)}° (${this.sextantTrace.statusLabel}).`,
          this.sextantTrace.aligned ? 'good' : 'info'
        );
      } else if (this._wasAlreadySelectedOnDown) {
        mirror.angleRad = this._normalizeAngle(mirror.angleRad + Math.PI / 12);
        this.actionCount += 1;
        this._recomputeSextantAlignment();
        this.sound.playClick();
        this._setFeedback(
          `Rotated ${mirror.label} to ${this._angleDegLabel(mirror.angleRad)}° (${this.sextantTrace.statusLabel}).`,
          this.sextantTrace.aligned ? 'good' : 'info'
        );
      }
      this._syncHud();
    }

    _applyLevelSetup(level) {
      const initialBearing = Math.atan2(
        level.waypoint.y - level.startPos.y,
        level.waypoint.x - level.startPos.x
      );
      this.galleon.reset(level.startPos, initialBearing - 0.35);
      this.waypoint = new GS.CelestialWaypoint(
        level.waypoint.x,
        level.waypoint.y,
        level.waypoint.label
      );
      const env = level.environment || {};
      const mirrorSpecs = env.horizonMirrors || [];
      this.horizonMirrors = mirrorSpecs.map((m, idx) => ({
        x: m.x,
        y: m.y,
        w: m.w,
        h: m.h,
        angleRad: m.angleRad,
        id: idx + 1,
        label: `Horizon Mirror #${idx + 1}`
      }));

      // Offset initial angles cleanly from exact reflection angles so every level starts genuinely uncalibrated.
      if (this.horizonMirrors.length >= 2) {
        const c1 = GS.SextantSystem.getMirrorCenter(this.horizonMirrors[0]);
        const c2 = GS.SextantSystem.getMirrorCenter(this.horizonMirrors[1]);
        const ideal1 = GS.SextantSystem.computeIdealMirrorAngle(level.startPos, c1, c2);
        const ideal2 = GS.SextantSystem.computeIdealMirrorAngle(c1, c2, level.waypoint);
        this.horizonMirrors[0].angleRad = this._normalizeAngle(ideal1 - Math.PI / 6);
        this.horizonMirrors[1].angleRad = this._normalizeAngle(ideal2 + Math.PI / 4);
      }

      this.movingShoals = (env.movingShoals || []).map((spec) => new GS.MovingShoal(spec));
      this.selectedObject = null;
      this.hoveredObject = null;
      this._draggingMirror = null;
      this.actionCount = 0;
      this.collisionCount = 0;
      this._collisionCooldown = 0;
      this.remainingTimeSec = level.timeLimitSec;
      const idx = this.cfg.GRAVITY_DIRECTIONS.findIndex((g) => g.id === level.initialGravity);
      this.gravityIndex = idx >= 0 ? idx : 0;
      this._recomputeSextantAlignment();
      this.routeAnalysis = this.analyzeSafeRoutes();
    }

    _bindEvents() {
      const el = this.elements;
      const VIEWS = this.cfg.MENU_VIEWS;

      el.playBtn.addEventListener('click', () => this.play(this.selectedLevelId));
      el.levelsBtn.addEventListener('click', () => this.showMenuView(VIEWS.LEVELS));
      el.howToPlayBtn.addEventListener('click', () => this.showMenuView(VIEWS.HOW_TO_PLAY));
      el.controlsBtn.addEventListener('click', () => this.showMenuView(VIEWS.CONTROLS));

      el.levelsBackBtn.addEventListener('click', () => this.showMenuView(VIEWS.MAIN));
      el.playSelectedBtn.addEventListener('click', () => this.play(this.selectedLevelId));
      el.howToBackBtn.addEventListener('click', () => this.showMenuView(VIEWS.MAIN));
      el.gotoControlsBtn.addEventListener('click', () => this.showMenuView(VIEWS.CONTROLS));
      el.controlsBackBtn.addEventListener('click', () => this.showMenuView(VIEWS.MAIN));

      el.resumeBtn.addEventListener('click', () => this.play(this.selectedLevelId));
      el.pauseRestartBtn.addEventListener('click', () => this.restartLevel());
      el.mainMenuBtn.addEventListener('click', () => this.returnToMainMenu());

      el.hudPauseBtn.addEventListener('click', () => this.togglePause());
      el.hudRestartBtn.addEventListener('click', () => this.restartLevel());
      el.soundToggleBtn.addEventListener('click', () => this.toggleSound());
      el.hudSoundBtn.addEventListener('click', () => this.toggleSound());
      el.pauseSoundBtn.addEventListener('click', () => this.toggleSound());

      this.input.onPauseToggle(() => this.togglePause());
      this.input.onRestart(() => {
        if (this.state === this.cfg.GAME_STATES.PLAYING || this.state === this.cfg.GAME_STATES.PAUSED) {
          this.restartLevel();
        }
      });
      this.input.onSoundToggle(() => this.toggleSound());
      this.input.onGravityShift(() => this.shiftGravity());
      this.input.onRotate((dir) => this.rotateSelected(dir));
      this.input.onAction(() => {
        if (this.state === this.cfg.GAME_STATES.PLAYING) {
          this.actionCount += 1;
          this._syncHud();
        }
      });

      this.input.onPointerDown((pt) => this._handlePointerDown(pt));
      this.input.onPointerMove((pt) => this._handlePointerMove(pt));
      this.input.onPointerUp((pt) => this._handlePointerUp(pt));

      global.addEventListener('resize', () => this.renderer.resize());
      if (typeof global.ResizeObserver === 'function') {
        this._resizeObserver = new global.ResizeObserver(() => this.renderer.resize());
        this._resizeObserver.observe(el.canvas);
      }
    }

    _renderLevelCards() {
      const grid = this.elements.levelsGrid;
      grid.innerHTML = '';

      for (const level of this.cfg.LEVELS) {
        const unlocked = this.isLevelUnlocked(level.id);
        const isSelected = level.id === this.selectedLevelId;

        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'level-card';
        if (!unlocked) card.classList.add('locked');
        if (isSelected) card.classList.add('selected');
        card.dataset.levelId = String(level.id);
        card.setAttribute('aria-disabled', String(!unlocked));
        card.setAttribute('role', 'listitem');

        const topRow = document.createElement('div');
        topRow.className = 'level-card-top';

        const numSpan = document.createElement('span');
        numSpan.className = 'level-number';
        numSpan.textContent = `Level ${level.id}`;

        const badge = document.createElement('span');
        badge.className = `level-badge ${unlocked ? 'unlocked' : 'locked'}`;
        badge.textContent = unlocked ? 'Unlocked' : 'Locked';

        topRow.append(numSpan, badge);

        const nameSpan = document.createElement('span');
        nameSpan.className = 'level-name';
        nameSpan.textContent = level.name;

        const descSpan = document.createElement('span');
        descSpan.className = 'level-desc';
        descSpan.textContent = level.subtitle;

        const metaSpan = document.createElement('span');
        metaSpan.className = 'level-meta';
        metaSpan.textContent = `Depth ${level.depthMeters} m · Time ${this._formatTime(level.timeLimitSec)}`;

        card.append(topRow, nameSpan, descSpan, metaSpan);
        card.addEventListener('click', () => this.selectLevel(level.id));
        grid.appendChild(card);
      }

      const active = this.getCurrentLevel();
      this.elements.selectedLevelHint.textContent = `Active Chart: Level ${active.id} — ${active.name} (Unlocked)`;
    }

    _syncSoundButtons() {
      const enabled = this.sound.enabled;
      const label = enabled ? 'Sound: ON' : 'Sound: OFF';
      const buttons = [
        this.elements.soundToggleBtn,
        this.elements.hudSoundBtn,
        this.elements.pauseSoundBtn
      ];

      for (const btn of buttons) {
        btn.textContent = label;
        btn.setAttribute('aria-pressed', String(enabled));
      }
    }

    _update(dt) {
      const level = this.getCurrentLevel();
      this.elapsedTime += dt;
      this.renderer.updateAmbient(dt, level.currentAngleRad);
      this.waypoint.update(dt);

      if (this.feedback.ripple) {
        this.feedback.ripple.ttl -= dt;
        if (this.feedback.ripple.ttl <= 0) {
          this.feedback.ripple = null;
        }
      }

      if (this.state !== this.cfg.GAME_STATES.PLAYING) {
        return;
      }

      this.remainingTimeSec = Math.max(0, this.remainingTimeSec - dt);
      if (this._collisionCooldown > 0) {
        this._collisionCooldown = Math.max(0, this._collisionCooldown - dt);
      }
      for (const shoal of this.movingShoals) {
        shoal.update(dt);
      }
      const controls = {
        steer: this.input.getSteerAxis(),
        sail: this.input.getSailAxis()
      };
      this.galleon.update(dt, controls, level.currentAngleRad, this.getGravityState().angleRad);
      this._handleShoalCollisions();
      this.routeAnalysis = this.analyzeSafeRoutes();
      this._syncHud();
    }

    /**
     * Evaluates collisions between the exploration vessel and moving shoals.
     * @returns {Object | null}
     */
    _handleShoalCollisions() {
      const shipRadius = this.cfg.PLAY_AREA.SHIP_RADIUS;
      let hitShoal = null;

      for (const shoal of this.movingShoals) {
        const cx = shoal.x + shoal.w * 0.5;
        const cy = shoal.y + shoal.h * 0.5;
        const dist = Math.hypot(this.galleon.x - cx, this.galleon.y - cy);
        shoal.isDangerNear = dist <= Math.max(shoal.w, shoal.h) * 0.5 + 56;

        if (!hitShoal && shoal.collidesWithCircle(this.galleon, shipRadius)) {
          hitShoal = shoal;
        }
      }

      if (hitShoal && this._collisionCooldown <= 0) {
        this.collisionCount += 1;
        this._collisionCooldown = 0.75;
        this.remainingTimeSec = Math.max(0, this.remainingTimeSec - 3);

        const sx = hitShoal.x + hitShoal.w * 0.5;
        const sy = hitShoal.y + hitShoal.h * 0.5;
        const dx = this.galleon.x - sx;
        const dy = this.galleon.y - sy;
        const len = Math.hypot(dx, dy) || 1;

        this.galleon.x += (dx / len) * 28;
        this.galleon.y += (dy / len) * 28;
        this.galleon.speed *= 0.35;
        this.galleon._clampToPlayArea();

        this.sound.playLocked();
        this._setFeedback(
          'COLLISION! Struck a moving shoal (-3s). Follow emerald safe route markers.',
          'bad',
          { x: this.galleon.x, y: this.galleon.y, color: '#f28482' }
        );
      }

      return hitShoal;
    }

    /**
     * Identifies safe sea-lane route segments between moving shoals and marks hazard crossings.
     * @returns {{ segments: Array<Object>, dangerNear: boolean, hazardCount: number }}
     */
    analyzeSafeRoutes() {
      const level = this.getCurrentLevel();
      const start = level.startPos;
      const end = level.waypoint;
      const steps = 8;
      const segments = [];
      let hazardCount = 0;

      for (let i = 0; i < steps; i += 1) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const x1 = start.x + (end.x - start.x) * t0;
        const y1 = start.y + (end.y - start.y) * t0;
        const x2 = start.x + (end.x - start.x) * t1;
        const y2 = start.y + (end.y - start.y) * t1;
        const mid = { x: (x1 + x2) * 0.5, y: (y1 + y2) * 0.5 };

        let blockedByShoal = false;
        for (const shoal of this.movingShoals) {
          if (shoal.collidesWithCircle(mid, 34)) {
            blockedByShoal = true;
            break;
          }
        }
        if (blockedByShoal) hazardCount += 1;

        segments.push({
          x1,
          y1,
          x2,
          y2,
          midX: mid.x,
          midY: mid.y,
          safe: !blockedByShoal
        });
      }

      const dangerNear = this.movingShoals.some((s) => s.isDangerNear);
      return { segments, dangerNear, hazardCount };
    }

    _render() {
      const level = this.getCurrentLevel();
      const renderEnv = {
        brokenStructures: level.environment ? level.environment.brokenStructures : [],
        rigging: level.environment ? level.environment.rigging : [],
        cannonBallasts: level.environment ? level.environment.cannonBallasts : [],
        horizonMirrors: this.horizonMirrors
      };
      this.renderer.render({
        galleon: this.galleon,
        waypoint: this.waypoint,
        startPos: level.startPos,
        environment: renderEnv,
        movingShoals: this.movingShoals,
        sextantTrace: this.sextantTrace,
        routeAnalysis: this.routeAnalysis,
        selectedObject: this.selectedObject,
        hoveredObject: this.hoveredObject,
        feedbackRipple: this.feedback.ripple,
        elapsedTime: this.elapsedTime,
        windAngle: level.currentAngleRad,
        gravityAngle: this.getGravityState().angleRad
      });
    }

    _syncOverlay() {
      const el = this.elements;
      const { PLAYING, PAUSED } = this.cfg.GAME_STATES;
      const VIEWS = this.cfg.MENU_VIEWS;

      if (this.state === PLAYING) {
        el.overlay.classList.remove('visible');
        return;
      }

      el.overlay.classList.add('visible');
      const targetView = this.state === PAUSED ? VIEWS.PAUSED : this.activeView;

      const viewMap = {
        [VIEWS.MAIN]: el.viewMain,
        [VIEWS.LEVELS]: el.viewLevels,
        [VIEWS.HOW_TO_PLAY]: el.viewHowTo,
        [VIEWS.CONTROLS]: el.viewControls,
        [VIEWS.PAUSED]: el.viewPaused
      };

      for (const [name, viewEl] of Object.entries(viewMap)) {
        const isCurrent = name === targetView;
        viewEl.hidden = !isCurrent;
        viewEl.classList.toggle('active', isCurrent);
      }
    }

    _syncHud() {
      const el = this.elements;
      const level = this.getCurrentLevel();
      const gravity = this.getGravityState();
      const alignment = this.getSextantAlignment();
      const laneProgress = this.getSafeLaneProgress();
      const headingDeg = Math.round(this.galleon.getCompassDegrees())
        .toString()
        .padStart(3, '0');
      const speedKnots = this.galleon.getSpeedKnots().toFixed(1);

      el.hudLevel.textContent = `${level.id} · ${level.name}`;
      el.hudActions.textContent = String(this.actionCount);
      el.hudGravity.textContent = gravity.label;
      el.hudSextant.textContent = alignment.label;
      el.hudSextant.className = `metric-value status-badge ${alignment.statusClass}`;
      el.hudTimer.textContent = this._formatTime(this.remainingTimeSec);
      el.hudLaneProgress.textContent = `${laneProgress}%`;
      el.hudLaneBar.style.width = `${laneProgress}%`;
      el.hudHeading.textContent = `${headingDeg}°`;
      el.hudSpeed.textContent = `${speedKnots} kn`;

      if (el.hudSelected) {
        el.hudSelected.textContent = this.selectedObject ? this.selectedObject.label : 'None';
      }
      if (el.hudFeedback) {
        el.hudFeedback.textContent = this.feedback.text;
        el.hudFeedback.className = `feedback-value tone-${this.feedback.tone}`;
      }

      const { TITLE, PAUSED } = this.cfg.GAME_STATES;
      el.hudPauseBtn.disabled = this.state === TITLE;
      el.hudPauseBtn.textContent = this.state === PAUSED ? 'Resume' : 'Pause';

      if (this.state === TITLE) {
        el.hudInstructions.textContent =
          'Press Play to enter the sunken galleon. Align Horizon Mirrors to unlock the Safe Sea-Lane.';
      } else if (this.state === PAUSED) {
        el.hudInstructions.textContent =
          'Voyage paused — click Resume, Restart (R), or press P / Esc to continue.';
      } else if (this.routeAnalysis && this.routeAnalysis.dangerNear) {
        el.hudInstructions.textContent =
          'DANGER: Moving shoal nearby! Steer into emerald safe-route segments.';
      } else if (!alignment.opticalAligned) {
        el.hudInstructions.textContent =
          'Rotate Horizon Mirrors (Click/Drag or Q/E) until the sighting beam locks onto the Sextant.';
      } else if (alignment.statusClass === 'aligned') {
        el.hudInstructions.textContent =
          `Sextant ALIGNED & Safe Sea-Lane ACTIVE — follow safe route chevrons to ${level.waypoint.label}!`;
      } else {
        el.hudInstructions.textContent =
          `Optical Lock achieved! Steer toward ${level.waypoint.label} along the Safe Sea-Lane.`;
      }
    }

    _setFeedback(text, tone = 'neutral', ripplePos = null) {
      this.feedback.text = text;
      this.feedback.tone = tone;
      if (ripplePos) {
        this.feedback.ripple = {
          x: ripplePos.x,
          y: ripplePos.y,
          color: ripplePos.color,
          ttl: 0.45,
          maxTtl: 0.45
        };
      }
    }

    _pointInBox(pt, box) {
      return pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h;
    }

    _normalizeAngle(rad) {
      let a = rad;
      while (a > Math.PI) a -= Math.PI * 2;
      while (a <= -Math.PI) a += Math.PI * 2;
      return a;
    }

    _angleDegLabel(rad) {
      return Math.round(((rad * 180) / Math.PI + 360) % 360);
    }

    _formatTime(totalSeconds) {
      if (totalSeconds <= 0) return '00:00';
      const whole = Math.max(0, Math.ceil(totalSeconds - 1e-6));
      const mins = Math.floor(whole / 60)
        .toString()
        .padStart(2, '0');
      const secs = (whole % 60).toString().padStart(2, '0');
      return `${mins}:${secs}`;
    }
  }

  GS.Game = Game;
})(window);
