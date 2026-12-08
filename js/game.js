(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Coordinates the game loop, menu navigation, sextant reflection, shoal collisions,
   * safe sea-lane charting progress, objective completion, and HUD updates.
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
      this.completedLevels = new Set();
      this.levelRecords = new Map();
      this._storageKey = 'galleon_sextant_progress_v1';
      this._loadProgression();
      this.elapsedTime = 0;
      this.lastFrameTime = 0;
      this.actionCount = 0;
      this.totalValidActions = 0;
      this.gravityIndex = 0;
      this.gravityDirection = this.cfg.GRAVITY_DIRECTIONS[0].id;
      this.gravityShiftCount = 0;
      this.visualGravityAngle = this.cfg.GRAVITY_DIRECTIONS[0].angleRad;
      this.gravityTransition = null;
      this.remainingTimeSec = this.cfg.LEVELS[0].timeLimitSec;
      this.horizonMirrors = [];
      this.fixedCannonBallasts = [];
      this.movableBallasts = [];
      this.movingShoals = [];
      this.sextantTrace = null;
      this.routeAnalysis = null;
      this.chartingProgress = 0;
      this.routeCharted = false;
      this.collisionCount = 0;
      this.hazardHitCount = 0;
      this.damageHits = 0;
      this.failureReason = null;
      this.failureMessage = '';
      this.alignmentEffect = null;
      this.collisionFlash = null;
      this.victoryEffect = null;
      this.collisionState = {
        wallHits: 0,
        solidHits: 0,
        ballastHits: 0,
        shoalHits: 0,
        totalCollisions: 0,
        lastEvent: 'None'
      };
      this._collisionCooldown = 0;
      this._hazardCooldown = 0;
      this._hazardGraceTimer = 0;
      this.selectedObject = null;
      this.hoveredObject = null;
      this.feedback = { text: 'Ready to dive.', tone: 'neutral', ripple: null };
      this._draggingMirror = null;
      this._dragRotated = false;
      this._wasAlreadySelectedOnDown = false;
      this._rafId = null;
      this._resizeObserver = null;
      this._onResize = null;
      this._hudCache = Object.create(null);

      // Reusable per-frame scratch containers to prevent GC churn
      this._sextantPedestalScratch = { x: 0, y: 0, w: 56, h: 56 };
      this._singleShoalScratch = [null];
      this._ballastSolidsScratch = [];
      this._vesselSolidsScratch = [];
      this._sextantObstaclesScratch = [];
      this._routeMidScratch = { x: 0, y: 0 };
      this._routeSegmentsScratch = [];
      this._routeAnalysisScratch = {
        segments: this._routeSegmentsScratch,
        dangerNear: false,
        hazardCount: 0,
        condition: 'CLEAR'
      };
      this._renderCannonScratch = [];
      this._renderEnvScratch = {
        brokenStructures: [],
        rigging: [],
        cannonBallasts: this._renderCannonScratch,
        horizonMirrors: null
      };
      this._renderFrameScratch = {};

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

    /**
     * Releases timers, animation frames, observers, and DOM listeners cleanly.
     */
    destroy() {
      if (this._rafId !== null && typeof global.cancelAnimationFrame === 'function') {
        global.cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
      if (this._resizeObserver && typeof this._resizeObserver.disconnect === 'function') {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }
      if (this._onResize && typeof global.removeEventListener === 'function') {
        global.removeEventListener('resize', this._onResize);
        this._onResize = null;
      }
      if (this.input && typeof this.input.destroy === 'function') {
        this.input.destroy();
      }
      if (this.sound && typeof this.sound.destroy === 'function') {
        this.sound.destroy();
      }
    }

    getCurrentLevel() {
      return this.cfg.LEVELS.find((lvl) => lvl.id === this.selectedLevelId) || this.cfg.LEVELS[0];
    }

    getGravityState() {
      return this.cfg.GRAVITY_DIRECTIONS[this.gravityIndex] || this.cfg.GRAVITY_DIRECTIONS[0];
    }

    /**
     * Returns the upcoming gravity direction after the next 90° clockwise shift.
     * @returns {{ id: string, label: string, angleRad: number }}
     */
    getNextGravityState() {
      const nextIdx = (this.gravityIndex + 1) % this.cfg.GRAVITY_DIRECTIONS.length;
      return this.cfg.GRAVITY_DIRECTIONS[nextIdx];
    }

    /**
     * True when 1 valid action remains before the 5th-action gravity shift.
     * @returns {boolean}
     */
    isGravityWarningActive() {
      return (
        this.state === this.cfg.GAME_STATES.PLAYING &&
        this.actionCount === this.cfg.GRAVITY_ACTIONS_PER_SHIFT - 1
      );
    }

    isLevelUnlocked(levelId) {
      return this.unlockedLevels.has(levelId);
    }

    isLevelCompleted(levelId) {
      return this.completedLevels.has(levelId);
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
      const level = this.getCurrentLevel();
      this._applyLevelSetup(level);
      this.state = this.cfg.GAME_STATES.PLAYING;
      this.sound.startMusic();
      this.sound.playLaunch();
      this._setFeedback(
        level.isTutorial
          ? 'Welcome to the Sunken Galleon! Click Horizon Mirror #1 to begin Tutorial Step 1/5.'
          : `Level ${levelId} active — align Horizon Mirrors to begin charting.`,
        'info'
      );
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

    playNextLevel() {
      const nextId = this.selectedLevelId + 1;
      const nextLevel = this.cfg.LEVELS.find((l) => l.id === nextId);
      if (nextLevel && this.isLevelUnlocked(nextId)) {
        return this.play(nextId);
      }
      this.returnToMainMenu();
      return false;
    }

    /**
     * Records one valid gameplay action during PLAYING state and rotates gravity
     * 90 degrees clockwise after every fifth valid action, resetting the counter.
     * Menu clicks and invalid actions must never call this method.
     * @returns {boolean} True if a gravity shift occurred on this action.
     */
    registerValidAction() {
      if (this.state !== this.cfg.GAME_STATES.PLAYING) return false;

      this.actionCount += 1;
      this.totalValidActions += 1;

      if (this.actionCount >= this.cfg.GRAVITY_ACTIONS_PER_SHIFT) {
        this.actionCount = 0;
        this.shiftGravityClockwise();
        return true;
      }

      if (this.actionCount === this.cfg.GRAVITY_ACTIONS_PER_SHIFT - 1) {
        const nextGrav = this.getNextGravityState();
        this._setFeedback(
          `GRAVITY WARNING: 1 valid action before 90° shift to ${nextGrav.label}!`,
          'warn'
        );
      }
      return false;
    }

    /**
     * Rotates gravity 90 degrees clockwise (Down -> Left -> Up -> Right -> Down)
     * and starts an animated gravity transition.
     */
    shiftGravityClockwise() {
      const fromAngle = this.visualGravityAngle;
      this.gravityIndex = (this.gravityIndex + 1) % this.cfg.GRAVITY_DIRECTIONS.length;
      this.gravityShiftCount += 1;
      const grav = this.getGravityState();
      this.gravityDirection = grav.id;

      for (const ballast of this.movableBallasts) {
        ballast.onGravityShift();
      }

      this.gravityTransition = {
        active: true,
        fromAngle,
        delta: Math.PI / 2,
        targetAngle: grav.angleRad,
        elapsed: 0,
        duration: this.cfg.GRAVITY_TRANSITION_SEC,
        label: grav.label
      };

      this.sound.playGravityShift();
      this._setFeedback(
        `5th valid action! Gravity rotated 90° clockwise to ${grav.label}.`,
        'info'
      );
      this._syncHud();
    }

    rotateSelected(dir, stepRad = Math.PI / 12) {
      if (this.state !== this.cfg.GAME_STATES.PLAYING) return;
      if (!this.selectedObject) {
        this.sound.playLocked();
        this._setFeedback('Select a Horizon Mirror first (click it) to rotate with Q / E.', 'warn');
        this._syncHud();
        return;
      }

      if (this.selectedObject.kind === 'mirror') {
        const mirror = this.selectedObject.ref;
        mirror.angleRad = this._normalizeAngle(mirror.angleRad + dir * stepRad);
        this._recomputeSextantAlignment();
        this._updateChartingProgress();
        this.sound.playClick();
        const shifted = this.registerValidAction();
        if (!shifted) {
          this._setFeedback(
            `Rotated ${this.selectedObject.label} to ${this._angleDegLabel(mirror.angleRad)}° (${this.sextantTrace.statusLabel}).`,
            this.sextantTrace.aligned ? 'good' : 'info'
          );
        }
      } else if (this.selectedObject.kind === 'sextant') {
        this.waypoint.armOffset = (this.waypoint.armOffset || 0) + dir * 0.2;
        this.sound.playClick();
        const shifted = this.registerValidAction();
        if (!shifted) {
          this._setFeedback(`Adjusted ${this.selectedObject.label} vernier arm.`, 'good');
        }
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
      this._renderLevelCards();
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

    toggleMusic() {
      this.sound.toggleMusic();
      this._syncSoundButtons();
    }

    toggleSfx() {
      this.sound.toggleSfx();
      this._syncSoundButtons();
    }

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
     * Returns the current step-by-step tutorial instruction when playing Level 1.
     * @returns {{ step: number, total: number, completed: boolean, title: string, text: string } | null}
     */
    getTutorialStep() {
      const level = this.getCurrentLevel();
      if (!level.isTutorial) return null;

      if (this.routeCharted) {
        return {
          step: 5,
          total: 5,
          completed: true,
          title: 'Tutorial Complete!',
          text: 'You mastered horizon mirror alignment and charted your first Safe Sea-Lane!'
        };
      }

      const trace = this.sextantTrace || { aligned: false, mirrorStates: [] };
      if (trace.aligned) {
        if (this.chartingProgress >= 45) {
          return {
            step: 5,
            total: 5,
            completed: false,
            title: 'Step 5/5 · Reach Polaris Sighting',
            text: 'Steer into Polaris Sighting along the emerald lane while the shoal is clear!'
          };
        }
        return {
          step: 4,
          total: 5,
          completed: false,
          title: 'Step 4/5 · Sail Past the Simple Shoal',
          text: 'Optical Lock achieved! Use W/S and A/D to navigate the Safe Sea-Lane around the shoal.'
        };
      }

      if (trace.mirrorStates && trace.mirrorStates[0] && trace.mirrorStates[0].aligned) {
        return {
          step: 3,
          total: 5,
          completed: false,
          title: 'Step 3/5 · Basic Horizon Alignment',
          text: 'Mirror #1 hits Mirror #2! Now click Mirror #2 and rotate (Click/Drag or Q) to lock Polaris.'
        };
      }

      if (this.selectedObject && this.selectedObject.kind === 'mirror' && this.selectedObject.ref.id === 1) {
        return {
          step: 2,
          total: 5,
          completed: false,
          title: 'Step 2/5 · Rotate Horizon Mirror #1',
          text: 'Click Mirror #1 again, drag it, or press E twice to aim the beam onto Mirror #2.'
        };
      }

      return {
        step: 1,
        total: 5,
        completed: false,
        title: 'Step 1/5 · Welcome to the Galleon',
        text: 'Click Horizon Mirror #1 (left brass plate) to select it and learn mirror rotation.'
      };
    }

    /**
     * Evaluates whether the route is currently safe for charting and completion.
     * @returns {{ safe: boolean, reason: string, inLane: boolean, rawProgress: number }}
     */
    evaluateChartingSafety() {
      const trace = this.sextantTrace || this._recomputeSextantAlignment();
      if (!trace.aligned) {
        return {
          safe: false,
          reason: 'Mirrors misaligned — align Horizon Mirrors before charting.',
          inLane: false,
          rawProgress: 0
        };
      }

      const level = this.getCurrentLevel();
      const start = level.startPos;
      const end = level.waypoint;
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq <= 0) {
        return { safe: false, reason: 'Invalid sea-lane.', inLane: false, rawProgress: 0 };
      }

      const t = ((this.galleon.x - start.x) * dx + (this.galleon.y - start.y) * dy) / lenSq;
      const clampedT = Math.max(0, Math.min(1, t));
      const projX = start.x + clampedT * dx;
      const projY = start.y + clampedT * dy;
      const distFromLane = Math.hypot(this.galleon.x - projX, this.galleon.y - projY);
      const laneHalfWidth = level.laneHalfWidth || this.cfg.SEXTANT_THRESHOLDS.LANE_HALF_WIDTH;
      const inLane = distFromLane <= laneHalfWidth;

      const route = this.routeAnalysis || this.analyzeSafeRoutes();
      const shipColliding = this.movingShoals.some((s) =>
        s.collidesWithCircle(this.galleon, this.cfg.PLAY_AREA.SHIP_RADIUS)
      );

      if (shipColliding || route.dangerNear) {
        return {
          safe: false,
          reason: 'Route unsafe — moving shoal danger near vessel!',
          inLane,
          rawProgress: Math.round(clampedT * 100)
        };
      }

      if (route.hazardCount > 0) {
        return {
          safe: false,
          reason: 'Route unsafe — moving shoal crossing the Safe Sea-Lane.',
          inLane,
          rawProgress: Math.round(clampedT * 100)
        };
      }

      if (!inLane) {
        return {
          safe: false,
          reason: 'Vessel outside Safe Sea-Lane corridor.',
          inLane: false,
          rawProgress: Math.round(clampedT * 50)
        };
      }

      return {
        safe: true,
        reason: 'Safe sea-lane clear.',
        inLane: true,
        rawProgress: Math.round(clampedT * 100)
      };
    }

    /**
     * Updates charting progress monotonically while mirrors are aligned and vessel is in a safe lane,
     * and prevents completion whenever the route is unsafe.
     * @returns {number}
     */
    _updateChartingProgress() {
      const trace = this.sextantTrace || this._recomputeSextantAlignment();
      if (!trace.aligned) {
        this.chartingProgress = 0;
        return 0;
      }

      const safety = this.evaluateChartingSafety();
      const level = this.getCurrentLevel();
      const distToTarget = Math.hypot(this.galleon.x - level.waypoint.x, this.galleon.y - level.waypoint.y);
      const arrived = distToTarget <= this.cfg.SEXTANT_THRESHOLDS.WAYPOINT_ARRIVAL_RADIUS;

      if (safety.inLane && !this.movingShoals.some((s) => s.collidesWithCircle(this.galleon, this.cfg.PLAY_AREA.SHIP_RADIUS))) {
        const cap = safety.safe ? 99 : 95;
        this.chartingProgress = Math.max(this.chartingProgress, Math.min(cap, safety.rawProgress));
      }

      if (arrived || this.chartingProgress >= 96) {
        this.attemptCompleteCharting();
      }

      return this.chartingProgress;
    }

    /**
     * Attempts to complete the level's Safe Sea-Lane charting objective.
     * Rejects completion if mirror alignment or shoal route safety fails.
     * @returns {{ completed: boolean, reason: string }}
     */
    attemptCompleteCharting() {
      if (this.routeCharted) {
        return { completed: true, reason: 'Already charted.' };
      }

      const trace = this._recomputeSextantAlignment();
      if (!trace.aligned) {
        this._setFeedback('Cannot complete charting: Horizon Mirrors are not aligned.', 'warn');
        return { completed: false, reason: 'Mirrors not aligned' };
      }

      const level = this.getCurrentLevel();
      const distToTarget = Math.hypot(this.galleon.x - level.waypoint.x, this.galleon.y - level.waypoint.y);
      if (distToTarget > this.cfg.SEXTANT_THRESHOLDS.WAYPOINT_ARRIVAL_RADIUS) {
        return { completed: false, reason: 'Vessel has not reached the Sextant Mechanism.' };
      }

      const safety = this.evaluateChartingSafety();
      if (!safety.safe) {
        this._setFeedback(`Cannot complete charting: ${safety.reason}`, 'bad');
        return { completed: false, reason: safety.reason };
      }

      // All objectives satisfied: mark route charted, unlock next level, show Victory overlay!
      this.chartingProgress = 100;
      this.routeCharted = true;
      this.completedLevels.add(level.id);
      this.levelRecords.set(level.id, {
        actions: this.actionCount,
        timeRemaining: Math.ceil(this.remainingTimeSec),
        collisions: this.collisionCount
      });

      const nextLevel = this.cfg.LEVELS.find((l) => l.id === level.id + 1);
      if (nextLevel) {
        this.unlockedLevels.add(nextLevel.id);
      }
      this._saveProgression();

      this.state = this.cfg.GAME_STATES.VICTORY;
      this.activeView = this.cfg.MENU_VIEWS.VICTORY;
      this.victoryEffect = { active: true, elapsed: 0 };
      this.sound.playVictory();
      this._setFeedback(`Safe Sea-Lane Charted for Level ${level.id}: ${level.name}!`, 'good');
      this._renderLevelCards();
      this._syncOverlay();
      this._syncHud();
      return { completed: true, reason: 'Route successfully charted!' };
    }

    getSafeLaneProgress() {
      const trace = this.sextantTrace || this._recomputeSextantAlignment();
      if (!trace.aligned) {
        return 0;
      }
      if (this.routeCharted) {
        return 100;
      }

      const safety = this.evaluateChartingSafety();
      const progress = Math.max(this.chartingProgress, safety.inLane ? safety.rawProgress : 0);
      return safety.safe ? Math.min(99, progress) : Math.min(95, progress);
    }

    _recomputeSextantAlignment() {
      const level = this.getCurrentLevel();
      const env = level.environment || {};
      const obstacles = this._sextantObstaclesScratch;
      obstacles.length = 0;
      const broken = env.brokenStructures || [];
      for (let i = 0; i < broken.length; i += 1) obstacles.push(broken[i]);
      for (let i = 0; i < this.fixedCannonBallasts.length; i += 1) {
        obstacles.push(this.fixedCannonBallasts[i]);
      }
      for (let i = 0; i < this.movableBallasts.length; i += 1) {
        obstacles.push(this.movableBallasts[i]);
      }
      const wasAligned = Boolean(this.sextantTrace && this.sextantTrace.aligned);
      this.sextantTrace = GS.SextantSystem.traceAlignment(
        level.startPos,
        this.horizonMirrors,
        this.waypoint,
        obstacles,
        this.cfg.PLAY_AREA,
        {
          minBounces: this.horizonMirrors.length,
          mirrorHalfWidth: level.mirrorHalfWidth,
          targetHitRadius: level.targetHitRadius
        }
      );
      this.waypoint.applyReflectionState(this.sextantTrace);
      if (!wasAligned && this.sextantTrace.aligned && this.state === this.cfg.GAME_STATES.PLAYING) {
        this.sound.playAlignmentLock();
        this.alignmentEffect = {
          active: true,
          elapsed: 0,
          duration: 0.9,
          x: this.waypoint.x,
          y: this.waypoint.y
        };
      }
      return this.sextantTrace;
    }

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

    detectInvalidTargetAt(pt) {
      const env = this.getCurrentLevel().environment || {};

      for (const item of env.brokenStructures || []) {
        if (this._pointInBox(pt, item)) {
          return { reason: 'Invalid selection: broken timber structure is fixed.' };
        }
      }
      for (const item of [...this.fixedCannonBallasts, ...this.movableBallasts]) {
        if (this._pointInBox(pt, item)) {
          return { reason: 'Invalid selection: heavy cannon ballast cannot be moved manually.' };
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
          this.registerValidAction();
        }
        this._syncHud();
        return;
      }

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
          this._updateChartingProgress();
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
        this._recomputeSextantAlignment();
        this._updateChartingProgress();
        this.sound.playClick();
        const shifted = this.registerValidAction();
        if (!shifted) {
          this._setFeedback(
            `Set ${mirror.label} to ${this._angleDegLabel(mirror.angleRad)}° (${this.sextantTrace.statusLabel}).`,
            this.sextantTrace.aligned ? 'good' : 'info'
          );
        }
      } else if (this._wasAlreadySelectedOnDown) {
        mirror.angleRad = this._normalizeAngle(mirror.angleRad + Math.PI / 12);
        this._recomputeSextantAlignment();
        this._updateChartingProgress();
        this.sound.playClick();
        const shifted = this.registerValidAction();
        if (!shifted) {
          this._setFeedback(
            `Rotated ${mirror.label} to ${this._angleDegLabel(mirror.angleRad)}° (${this.sextantTrace.statusLabel}).`,
            this.sextantTrace.aligned ? 'good' : 'info'
          );
        }
      } else {
        // Initial click selection of a mirror counts as 1 valid action
        this.registerValidAction();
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

      // Offset initial angles cleanly across all N mirrors so every chamber starts uncalibrated.
      for (let i = 0; i < this.horizonMirrors.length; i += 1) {
        const fromPt =
          i === 0
            ? level.startPos
            : GS.SextantSystem.getMirrorCenter(this.horizonMirrors[i - 1]);
        const currPt = GS.SextantSystem.getMirrorCenter(this.horizonMirrors[i]);
        const toPt =
          i === this.horizonMirrors.length - 1
            ? level.waypoint
            : GS.SextantSystem.getMirrorCenter(this.horizonMirrors[i + 1]);
        const ideal = GS.SextantSystem.computeIdealMirrorAngle(fromPt, currPt, toPt);
        const offset = i % 2 === 0 ? -Math.PI / 6 : Math.PI / 4;
        const startAngle = this._normalizeAngle(ideal + offset);
        this.horizonMirrors[i].angleRad = startAngle;
        this.horizonMirrors[i].visualAngleRad = startAngle;
      }

      const cannonSpecs = env.cannonBallasts || [];
      const diffScale = level.cannonDifficulty || 1;
      this.fixedCannonBallasts = cannonSpecs.filter((c) => c.variant === 'balls');
      this.movableBallasts = cannonSpecs
        .filter((c) => c.variant === 'cannon' || c.variant === 'ballast')
        .map((c) => new GS.BallastObject(c, this.cfg, diffScale));
      this.movingShoals = (env.movingShoals || []).map((spec) => new GS.MovingShoal(spec));
      this.selectedObject = null;
      this.hoveredObject = null;
      this._draggingMirror = null;
      this.actionCount = 0;
      this.totalValidActions = 0;
      this.gravityShiftCount = 0;
      this.collisionCount = 0;
      this.hazardHitCount = 0;
      this.damageHits = 0;
      this.failureReason = null;
      this.failureMessage = '';
      this.alignmentEffect = null;
      this.collisionFlash = null;
      this.victoryEffect = null;
      this.collisionState = {
        wallHits: 0,
        solidHits: 0,
        ballastHits: 0,
        shoalHits: 0,
        totalCollisions: 0,
        lastEvent: 'None'
      };
      this._collisionCooldown = 0;
      this._hazardCooldown = 0;
      this._hazardGraceTimer = this.cfg.BALLAST_PHYSICS.SPAWN_GRACE_SEC;
      this.chartingProgress = 0;
      this.routeCharted = false;
      this.remainingTimeSec = level.timeLimitSec;
      const idx = this.cfg.GRAVITY_DIRECTIONS.findIndex((g) => g.id === level.initialGravity);
      this.gravityIndex = idx >= 0 ? idx : 0;
      this.gravityDirection = this.getGravityState().id;
      this.visualGravityAngle = this.getGravityState().angleRad;
      this.gravityTransition = null;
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

      if (el.nextLevelBtn) {
        el.nextLevelBtn.addEventListener('click', () => this.playNextLevel());
      }
      if (el.victoryRestartBtn) {
        el.victoryRestartBtn.addEventListener('click', () => this.restartLevel());
      }
      if (el.victoryMenuBtn) {
        el.victoryMenuBtn.addEventListener('click', () => this.returnToMainMenu());
      }
      if (el.retryBtn) {
        el.retryBtn.addEventListener('click', () => this.restartLevel());
      }
      if (el.failureMenuBtn) {
        el.failureMenuBtn.addEventListener('click', () => this.returnToMainMenu());
      }

      el.hudPauseBtn.addEventListener('click', () => this.togglePause());
      el.hudRestartBtn.addEventListener('click', () => this.restartLevel());
      el.soundToggleBtn.addEventListener('click', () => this.toggleSound());
      el.hudSoundBtn.addEventListener('click', () => this.toggleSound());
      el.pauseSoundBtn.addEventListener('click', () => this.toggleSound());
      if (el.musicToggleBtn) {
        el.musicToggleBtn.addEventListener('click', () => this.toggleMusic());
      }
      if (el.sfxToggleBtn) {
        el.sfxToggleBtn.addEventListener('click', () => this.toggleSfx());
      }

      this.input.onPauseToggle(() => this.togglePause());
      this.input.onRestart(() => {
        if (
          [
            this.cfg.GAME_STATES.PLAYING,
            this.cfg.GAME_STATES.PAUSED,
            this.cfg.GAME_STATES.VICTORY,
            this.cfg.GAME_STATES.FAILURE
          ].includes(this.state)
        ) {
          this.restartLevel();
        }
      });
      this.input.onSoundToggle(() => this.toggleSound());
      this.input.onRotate((payload) => {
        if (typeof payload === 'number') this.rotateSelected(payload);
        else this.rotateSelected(payload.dir, payload.stepRad);
      });
      this.input.onAction(() => {
        if (this.state === this.cfg.GAME_STATES.PLAYING) {
          this.registerValidAction();
          this._syncHud();
        }
      });

      this.input.onPointerDown((pt) => this._handlePointerDown(pt));
      this.input.onPointerMove((pt) => this._handlePointerMove(pt));
      this.input.onPointerUp((pt) => this._handlePointerUp(pt));

      this._onResize = () => this.renderer.resize();
      global.addEventListener('resize', this._onResize);
      if (typeof global.ResizeObserver === 'function') {
        this._resizeObserver = new global.ResizeObserver(this._onResize);
        this._resizeObserver.observe(el.canvas);
      }
    }

    _renderLevelCards() {
      const grid = this.elements.levelsGrid;
      grid.innerHTML = '';

      for (const level of this.cfg.LEVELS) {
        const unlocked = this.isLevelUnlocked(level.id);
        const completed = this.isLevelCompleted(level.id);
        const isSelected = level.id === this.selectedLevelId;

        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'level-card';
        if (!unlocked) card.classList.add('locked');
        if (completed) card.classList.add('completed');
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
        badge.className = `level-badge ${completed ? 'charted' : unlocked ? 'unlocked' : 'locked'}`;
        badge.textContent = completed ? 'Charted' : unlocked ? 'Unlocked' : 'Locked';

        topRow.append(numSpan, badge);

        const nameSpan = document.createElement('span');
        nameSpan.className = 'level-name';
        nameSpan.textContent = level.name;

        const descSpan = document.createElement('span');
        descSpan.className = 'level-desc';
        descSpan.textContent = level.subtitle;

        const metaSpan = document.createElement('span');
        metaSpan.className = 'level-meta';
        const tierText = level.difficultyLabel ? `${level.difficultyLabel} · ` : '';
        metaSpan.textContent = `${tierText}Depth ${level.depthMeters} m · Time ${this._formatTime(level.timeLimitSec)}`;

        card.append(topRow, nameSpan, descSpan, metaSpan);
        card.addEventListener('click', () => this.selectLevel(level.id));
        grid.appendChild(card);
      }

      const active = this.getCurrentLevel();
      const total = this.cfg.LEVELS.length;
      this.elements.selectedLevelHint.textContent =
        `Active Chart: Level ${active.id} — ${active.name} · Completed: ${this.completedLevels.size}/${total}`;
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

      if (this.elements.musicToggleBtn) {
        const musicOn = enabled && this.sound.musicEnabled;
        this.elements.musicToggleBtn.textContent = musicOn ? 'Music: ON' : 'Music: OFF';
        this.elements.musicToggleBtn.setAttribute('aria-pressed', String(this.sound.musicEnabled));
      }
      if (this.elements.sfxToggleBtn) {
        const sfxOn = enabled && this.sound.sfxEnabled;
        this.elements.sfxToggleBtn.textContent = sfxOn ? 'SFX: ON' : 'SFX: OFF';
        this.elements.sfxToggleBtn.setAttribute('aria-pressed', String(this.sound.sfxEnabled));
      }
    }

    _update(dt) {
      const level = this.getCurrentLevel();
      this.elapsedTime += dt;
      this.renderer.updateAmbient(dt, level.currentAngleRad, this.visualGravityAngle);
      this.waypoint.update(dt);
      this._updateVisualEffects(dt);

      if (this.feedback.ripple) {
        this.feedback.ripple.ttl -= dt;
        if (this.feedback.ripple.ttl <= 0) {
          this.feedback.ripple = null;
        }
      }

      if (this.state !== this.cfg.GAME_STATES.PLAYING) {
        return;
      }

      this._updateGravityTransition(dt);
      this.remainingTimeSec = Math.max(0, this.remainingTimeSec - dt);
      if (this._collisionCooldown > 0) {
        this._collisionCooldown = Math.max(0, this._collisionCooldown - dt);
      }
      if (this._hazardCooldown > 0) {
        this._hazardCooldown = Math.max(0, this._hazardCooldown - dt);
      }
      if (this._hazardGraceTimer > 0) {
        this._hazardGraceTimer = Math.max(0, this._hazardGraceTimer - dt);
      }
      const activeGravityAngle = this.visualGravityAngle;
      const env = level.environment || {};
      const sextantPedestal = this._sextantPedestalScratch;
      sextantPedestal.x = this.waypoint.x - 28;
      sextantPedestal.y = this.waypoint.y - 28;

      const ballastSolids = this._ballastSolidsScratch;
      ballastSolids.length = 0;
      const broken = env.brokenStructures || [];
      for (let i = 0; i < broken.length; i += 1) ballastSolids.push(broken[i]);
      for (let i = 0; i < this.fixedCannonBallasts.length; i += 1) {
        ballastSolids.push(this.fixedCannonBallasts[i]);
      }
      for (let i = 0; i < this.horizonMirrors.length; i += 1) {
        ballastSolids.push(this.horizonMirrors[i]);
      }
      for (let i = 0; i < this.movableBallasts.length; i += 1) {
        ballastSolids.push(this.movableBallasts[i]);
      }
      ballastSolids.push(sextantPedestal);

      for (let i = 0; i < this.movableBallasts.length; i += 1) {
        this.movableBallasts[i].update(dt, activeGravityAngle, ballastSolids);
      }
      for (let i = 0; i < this.movingShoals.length; i += 1) {
        this.movingShoals[i].update(dt, activeGravityAngle);
      }
      const controls = {
        steer: this.input.getSteerAxis(),
        sail: this.input.getSailAxis()
      };
      this.galleon.update(dt, controls, level.currentAngleRad, activeGravityAngle);
      this._resolveAllCollisions(env);
      this._recomputeSextantAlignment();
      this.routeAnalysis = this.analyzeSafeRoutes();
      this._updateChartingProgress();

      if (this.state === this.cfg.GAME_STATES.PLAYING && this.remainingTimeSec <= 0) {
        this.triggerFailure(
          'TIME_EXPIRED',
          'Time expired before the Safe Sea-Lane could be charted.'
        );
      }

      this._syncHud();
    }

    /**
     * Transitions the game into the FAILURE state with an explicit reason and refreshes UI.
     * @param {string} reasonKey
     * @param {string} message
     */
    triggerFailure(reasonKey, message) {
      if (this.state === this.cfg.GAME_STATES.VICTORY || this.state === this.cfg.GAME_STATES.FAILURE) {
        return;
      }
      this.failureReason = reasonKey;
      this.failureMessage = message;
      this.routeCharted = false;
      this.state = this.cfg.GAME_STATES.FAILURE;
      this.activeView = this.cfg.MENU_VIEWS.FAILURE;
      this.sound.playLocked();
      this._setFeedback(message, 'bad');
      this._syncOverlay();
      this._syncHud();
    }

    _updateVisualEffects(dt) {
      // Smoothly interpolate visual mirror plate angles without altering physical angleRad
      const lerpAlpha = Math.min(1, 1 - Math.exp(-14 * dt));
      for (const mirror of this.horizonMirrors) {
        if (typeof mirror.visualAngleRad !== 'number') {
          mirror.visualAngleRad = mirror.angleRad;
          continue;
        }
        const diff = this._normalizeAngle(mirror.angleRad - mirror.visualAngleRad);
        if (Math.abs(diff) < 0.002) {
          mirror.visualAngleRad = mirror.angleRad;
        } else {
          mirror.visualAngleRad = this._normalizeAngle(mirror.visualAngleRad + diff * lerpAlpha);
        }
      }

      if (this.alignmentEffect && this.alignmentEffect.active) {
        this.alignmentEffect.elapsed += dt;
        if (this.alignmentEffect.elapsed >= this.alignmentEffect.duration) {
          this.alignmentEffect.active = false;
        }
      }

      if (this.collisionFlash && this.collisionFlash.active) {
        this.collisionFlash.elapsed += dt;
        if (this.collisionFlash.elapsed >= this.collisionFlash.duration) {
          this.collisionFlash.active = false;
        }
      }

      if (this.victoryEffect && this.victoryEffect.active) {
        this.victoryEffect.elapsed += dt;
      }
    }

    _updateGravityTransition(dt) {
      if (!this.gravityTransition || !this.gravityTransition.active) {
        this.visualGravityAngle = this.getGravityState().angleRad;
        return;
      }
      this.gravityTransition.elapsed += dt;
      const rawT = Math.min(1, this.gravityTransition.elapsed / this.gravityTransition.duration);
      const easedT = 1 - Math.pow(1 - rawT, 3);
      this.visualGravityAngle = this.gravityTransition.fromAngle + this.gravityTransition.delta * easedT;

      if (rawT >= 1) {
        this.visualGravityAngle = this.getGravityState().angleRad;
        this.gravityTransition.active = false;
      }
    }

    /**
     * Runs unified sprite-to-sprite, object-to-wall, cannon-ballast, and shoal collision checks
     * consistently across every level.
     * @param {Object} env
     */
    _resolveAllCollisions(env) {
      const area = this.cfg.PLAY_AREA;
      const rest = this.cfg.BALLAST_PHYSICS.RESTITUTION;

      // 1. Pairwise Ballast <-> Ballast sprite-to-sprite separation
      for (let i = 0; i < this.movableBallasts.length; i += 1) {
        for (let j = i + 1; j < this.movableBallasts.length; j += 1) {
          if (
            GS.CollisionSystem.resolveMovablePair(
              this.movableBallasts[i],
              this.movableBallasts[j],
              area,
              rest
            )
          ) {
            this.collisionState.lastEvent = 'ballast-pair';
          }
        }
      }

      // 2. Cannon Ballast hazards, shoal deflections & anti-pinning separation
      this._handleBallastHazards();

      // 3. Vessel <-> solid structures, cannons, ballasts & chamber walls (anti-stuck passes)
      const vesselSolids = this._vesselSolidsScratch;
      vesselSolids.length = 0;
      const broken = env.brokenStructures || [];
      for (let i = 0; i < broken.length; i += 1) vesselSolids.push(broken[i]);
      for (let i = 0; i < this.fixedCannonBallasts.length; i += 1) {
        vesselSolids.push(this.fixedCannonBallasts[i]);
      }
      for (let i = 0; i < this.movableBallasts.length; i += 1) {
        vesselSolids.push(this.movableBallasts[i]);
      }
      const solidRes = this.galleon.resolveSolidCollisions(vesselSolids);
      if (solidRes.hitBoxes.length > 0) {
        this.collisionState.solidHits += 1;
        this.collisionState.totalCollisions += 1;
        this.collisionState.lastEvent = 'vessel-solid';
      }
      if (solidRes.hitWalls.length > 0) {
        this.collisionState.wallHits += 1;
        this.collisionState.totalCollisions += 1;
        this.collisionState.lastEvent = `wall-${solidRes.hitWalls[0]}`;
      }

      // 4. Vessel <-> Moving Shoals dangerous interactions
      this._handleShoalCollisions();
    }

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
        this.damageHits += 1;
        this.collisionState.shoalHits += 1;
        this.collisionState.totalCollisions += 1;
        this.collisionState.lastEvent = 'vessel-shoal';
        this._collisionCooldown = 1.0;
        this.remainingTimeSec = Math.max(0, this.remainingTimeSec - 3);

        this._singleShoalScratch[0] = hitShoal;
        GS.CollisionSystem.resolveCircleAgainstWorld(
          this.galleon,
          shipRadius,
          this._singleShoalScratch,
          this.cfg.PLAY_AREA
        );
        this._singleShoalScratch[0] = null;
        this.galleon.speed *= 0.35;

        this.sound.playCollision();
        this.collisionFlash = {
          active: true,
          elapsed: 0,
          duration: 0.35,
          x: this.galleon.x,
          y: this.galleon.y
        };
        this._setFeedback(
          'COLLISION! Struck a moving shoal (-3s, -1 Hull). Follow emerald safe route markers.',
          'bad',
          { x: this.galleon.x, y: this.galleon.y, color: '#f28482' }
        );

        const maxHits = this.getCurrentLevel().maxDamageHits || 3;
        if (this.damageHits >= maxHits) {
          this.triggerFailure(
            'HULL_BREACH',
            `Hull integrity lost after ${this.damageHits}/${maxHits} dangerous collisions.`
          );
        }
      }

      return hitShoal;
    }

    /**
     * Evaluates shifting cannon & ballast hazard warnings, vessel collisions,
     * anti-pinning fairness separation, and shoal deflections.
     * @returns {Object | null}
     */
    _handleBallastHazards() {
      const shipRadius = this.cfg.PLAY_AREA.SHIP_RADIUS;
      const phys = this.cfg.BALLAST_PHYSICS;
      let hitHazard = null;

      for (const ballast of this.movableBallasts) {
        const cx = ballast.x + ballast.w * 0.5;
        const cy = ballast.y + ballast.h * 0.5;
        const dist = Math.hypot(this.galleon.x - cx, this.galleon.y - cy);
        const speed = Math.hypot(ballast.vx, ballast.vy);

        ballast.isWarning =
          speed >= phys.CANNON_SPEED_THRESHOLD || dist <= phys.WARNING_RADIUS;
        ballast.isCollidingWithVessel = ballast.collidesWithCircle(this.galleon, shipRadius);

        if (ballast.isCollidingWithVessel && !hitHazard) {
          hitHazard = ballast;
        }

        // Cannon ballast colliding with a moving shoal separates and reverses the shoal
        for (const shoal of this.movingShoals) {
          if (GS.CollisionSystem.aabbIntersectsAABB(ballast, shoal)) {
            const scx = shoal.x + shoal.w * 0.5;
            const scy = shoal.y + shoal.h * 0.5;
            const overlapX = Math.min(ballast.x + ballast.w, shoal.x + shoal.w) - Math.max(ballast.x, shoal.x);
            const overlapY = Math.min(ballast.y + ballast.h, shoal.y + shoal.h) - Math.max(ballast.y, shoal.y);
            if (overlapX <= overlapY) {
              shoal.dir = scx >= cx ? 1 : -1;
              shoal.x += shoal.dir * (overlapX + 2);
            } else {
              shoal.dir = scy >= cy ? 1 : -1;
              shoal.y += shoal.dir * (overlapY + 2);
            }
            GS.CollisionSystem.clampBoxToBounds(shoal, this.cfg.PLAY_AREA, 0);
            this.collisionState.lastEvent = 'ballast-shoal';
          }
        }
      }

      if (hitHazard) {
        const bx = hitHazard.x + hitHazard.w * 0.5;
        const by = hitHazard.y + hitHazard.h * 0.5;
        const dx = this.galleon.x - bx;
        const dy = this.galleon.y - by;
        const len = Math.hypot(dx, dy) || 1;
        const nx = dx / len;
        const ny = dy / len;

        // Anti-pinning fairness: push vessel out AND push cannon away if vessel is pinned near a wall
        this.galleon.x += nx * 24;
        this.galleon.y += ny * 24;
        this.galleon._clampToPlayArea();
        if (hitHazard.collidesWithCircle(this.galleon, shipRadius)) {
          const pushDist = shipRadius + Math.max(hitHazard.w, hitHazard.h) * 0.5 + 8 - len;
          const stepBack = Math.max(24, pushDist);
          hitHazard.x -= nx * stepBack;
          hitHazard.y -= ny * stepBack;
          hitHazard._resolveAxisCollisions('x', []);
          hitHazard._resolveAxisCollisions('y', []);
        }

        if (this._hazardGraceTimer <= 0 && this._hazardCooldown <= 0 && hitHazard.isHazardActive()) {
          this.hazardHitCount += 1;
          this.damageHits += 1;
          this.collisionState.ballastHits += 1;
          this.collisionState.totalCollisions += 1;
          this.collisionState.lastEvent = 'vessel-ballast';
          this._hazardCooldown = phys.HAZARD_COOLDOWN_SEC;
          this.remainingTimeSec = Math.max(0, this.remainingTimeSec - phys.HAZARD_TIME_PENALTY_SEC);
          this.galleon.speed *= 0.3;
          this.sound.playCollision();
          this.collisionFlash = {
            active: true,
            elapsed: 0,
            duration: 0.35,
            x: this.galleon.x,
            y: this.galleon.y
          };
          this._setFeedback(
            `HAZARD! Struck shifting ${hitHazard.variant === 'cannon' ? 'cannon' : 'ballast'} (-${phys.HAZARD_TIME_PENALTY_SEC}s, -1 Hull).`,
            'bad',
            { x: this.galleon.x, y: this.galleon.y, color: '#f28482' }
          );

          const maxHits = this.getCurrentLevel().maxDamageHits || 3;
          if (this.damageHits >= maxHits) {
            this.triggerFailure(
              'HULL_BREACH',
              `Hull integrity lost after ${this.damageHits}/${maxHits} dangerous collisions.`
            );
          }
        }
      }

      return hitHazard;
    }

    analyzeSafeRoutes() {
      const level = this.getCurrentLevel();
      const start = level.startPos;
      const end = level.waypoint;
      const steps = level.laneSampleSteps || 8;
      const checkRadius = level.laneCheckRadius || 34;
      const segments = this._routeSegmentsScratch;
      const mid = this._routeMidScratch;
      let hazardCount = 0;

      for (let i = 0; i < steps; i += 1) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const x1 = start.x + (end.x - start.x) * t0;
        const y1 = start.y + (end.y - start.y) * t0;
        const x2 = start.x + (end.x - start.x) * t1;
        const y2 = start.y + (end.y - start.y) * t1;
        mid.x = (x1 + x2) * 0.5;
        mid.y = (y1 + y2) * 0.5;

        let blockedByShoal = false;
        for (let sIdx = 0; sIdx < this.movingShoals.length; sIdx += 1) {
          if (this.movingShoals[sIdx].collidesWithCircle(mid, checkRadius)) {
            blockedByShoal = true;
            break;
          }
        }
        if (blockedByShoal) hazardCount += 1;

        let seg = segments[i];
        if (!seg) {
          seg = { x1, y1, x2, y2, midX: mid.x, midY: mid.y, safe: !blockedByShoal };
          segments[i] = seg;
        } else {
          seg.x1 = x1;
          seg.y1 = y1;
          seg.x2 = x2;
          seg.y2 = y2;
          seg.midX = mid.x;
          seg.midY = mid.y;
          seg.safe = !blockedByShoal;
        }
      }
      segments.length = steps;

      let dangerNear = false;
      for (let i = 0; i < this.movingShoals.length; i += 1) {
        if (this.movingShoals[i].isDangerNear) {
          dangerNear = true;
          break;
        }
      }
      const condition =
        dangerNear || hazardCount >= 3 ? 'HAZARD' : hazardCount > 0 ? 'SHIFTING' : 'CLEAR';
      this._routeAnalysisScratch.dangerNear = dangerNear;
      this._routeAnalysisScratch.hazardCount = hazardCount;
      this._routeAnalysisScratch.condition = condition;
      return this._routeAnalysisScratch;
    }

    _render() {
      const level = this.getCurrentLevel();
      const renderCannons = this._renderCannonScratch;
      renderCannons.length = 0;
      for (let i = 0; i < this.fixedCannonBallasts.length; i += 1) {
        renderCannons.push(this.fixedCannonBallasts[i]);
      }
      for (let i = 0; i < this.movableBallasts.length; i += 1) {
        renderCannons.push(this.movableBallasts[i]);
      }

      const renderEnv = this._renderEnvScratch;
      renderEnv.brokenStructures = level.environment ? level.environment.brokenStructures : [];
      renderEnv.rigging = level.environment ? level.environment.rigging : [];
      renderEnv.horizonMirrors = this.horizonMirrors;

      const frame = this._renderFrameScratch;
      frame.galleon = this.galleon;
      frame.waypoint = this.waypoint;
      frame.startPos = level.startPos;
      frame.laneHalfWidth = level.laneHalfWidth || this.cfg.SEXTANT_THRESHOLDS.LANE_HALF_WIDTH;
      frame.environment = renderEnv;
      frame.movingShoals = this.movingShoals;
      frame.sextantTrace = this.sextantTrace;
      frame.routeAnalysis = this.routeAnalysis;
      frame.routeCharted = this.routeCharted;
      frame.alignmentEffect = this.alignmentEffect;
      frame.collisionFlash = this.collisionFlash;
      frame.victoryEffect = this.victoryEffect;
      frame.tutorialStep = this.state === this.cfg.GAME_STATES.PLAYING ? this.getTutorialStep() : null;
      frame.gravityWarning = this.isGravityWarningActive() ? this.getNextGravityState() : null;
      frame.selectedObject = this.selectedObject;
      frame.hoveredObject = this.hoveredObject;
      frame.feedbackRipple = this.feedback.ripple;
      frame.gravityTransition = this.gravityTransition;
      frame.elapsedTime = this.elapsedTime;
      frame.windAngle = level.currentAngleRad;
      frame.gravityAngle = this.visualGravityAngle;

      this.renderer.render(frame);
    }

    _syncOverlay() {
      const el = this.elements;
      const { PLAYING, PAUSED, VICTORY, FAILURE } = this.cfg.GAME_STATES;
      const VIEWS = this.cfg.MENU_VIEWS;

      if (this.state === PLAYING) {
        el.overlay.classList.remove('visible');
        return;
      }

      el.overlay.classList.add('visible');
      let targetView = this.activeView;
      if (this.state === PAUSED) targetView = VIEWS.PAUSED;
      else if (this.state === VICTORY) targetView = VIEWS.VICTORY;
      else if (this.state === FAILURE) targetView = VIEWS.FAILURE;

      if (targetView === VIEWS.VICTORY && el.victorySummary) {
        const level = this.getCurrentLevel();
        const total = this.cfg.LEVELS.length;
        const prefix = level.isTutorial
          ? 'Tutorial Complete! You mastered horizon alignment & safe sea-lane charting. '
          : level.isMasterLevel
            ? 'GALLEON MASTER CHALLENGE COMPLETE! Master Astrolabe unlocked! '
            : `Level ${level.id} (${level.name}) charted! `;
        el.victorySummary.textContent =
          `${prefix}Actions: ${this.totalValidActions} · Time Left: ${this._formatTime(this.remainingTimeSec)} · Objectives: ${this.completedLevels.size}/${total}`;
        if (el.nextLevelBtn) {
          const hasNext = this.cfg.LEVELS.some((l) => l.id === level.id + 1);
          el.nextLevelBtn.hidden = !hasNext;
        }
      }

      if (targetView === VIEWS.FAILURE) {
        const level = this.getCurrentLevel();
        const maxHits = level.maxDamageHits || 3;
        const remainingHull = Math.max(0, maxHits - this.damageHits);
        if (el.failureTitle) {
          el.failureTitle.textContent =
            this.failureReason === 'HULL_BREACH' ? 'Hull Breached' : 'Time Expired';
        }
        if (el.failureReason) {
          el.failureReason.textContent =
            this.failureMessage || 'The expedition could not complete the chart.';
        }
        if (el.failureSummary) {
          el.failureSummary.textContent =
            `Level ${level.id} (${level.name}) · Hull: ${remainingHull}/${maxHits} · Progress: ${this.chartingProgress}%`;
        }
      }

      const viewMap = {
        [VIEWS.MAIN]: el.viewMain,
        [VIEWS.LEVELS]: el.viewLevels,
        [VIEWS.HOW_TO_PLAY]: el.viewHowTo,
        [VIEWS.CONTROLS]: el.viewControls,
        [VIEWS.PAUSED]: el.viewPaused,
        [VIEWS.VICTORY]: el.viewVictory,
        [VIEWS.FAILURE]: el.viewFailure
      };

      for (const [name, viewEl] of Object.entries(viewMap)) {
        if (!viewEl) continue;
        const isCurrent = name === targetView;
        viewEl.hidden = !isCurrent;
        viewEl.classList.toggle('active', isCurrent);
      }
    }

    _setCachedText(key, node, value) {
      if (!node || this._hudCache[key] === value) return;
      this._hudCache[key] = value;
      node.textContent = value;
    }

    _syncHud() {
      const el = this.elements;
      const cache = this._hudCache;
      const level = this.getCurrentLevel();
      const gravity = this.getGravityState();
      const alignment = this.getSextantAlignment();
      const laneProgress = this.getSafeLaneProgress();
      const headingDeg = Math.round(this.galleon.getCompassDegrees())
        .toString()
        .padStart(3, '0');
      const speedKnots = this.galleon.getSpeedKnots().toFixed(1);

      this._setCachedText('level', el.hudLevel, `${level.id} · ${level.name}`);
      this._setCachedText('actions', el.hudActions, `${this.actionCount} / ${this.cfg.GRAVITY_ACTIONS_PER_SHIFT}`);
      this._setCachedText('gravity', el.hudGravity, gravity.label);

      const gravShifting = Boolean(this.gravityTransition && this.gravityTransition.active);
      const gravImminent = this.isGravityWarningActive();
      if (cache.gravShifting !== gravShifting && el.hudGravity.classList) {
        cache.gravShifting = gravShifting;
        el.hudGravity.classList.toggle('gravity-shifting', gravShifting);
      }
      if (cache.gravImminent !== gravImminent) {
        cache.gravImminent = gravImminent;
        if (el.hudGravity.classList) el.hudGravity.classList.toggle('gravity-imminent', gravImminent);
        if (el.hudActions.classList) el.hudActions.classList.toggle('gravity-imminent', gravImminent);
      }

      this._setCachedText('sextant', el.hudSextant, alignment.label);
      const sextantClass = `metric-value status-badge ${alignment.statusClass}`;
      if (cache.sextantClass !== sextantClass) {
        cache.sextantClass = sextantClass;
        el.hudSextant.className = sextantClass;
      }

      this._setCachedText('timer', el.hudTimer, this._formatTime(this.remainingTimeSec));
      const lanePct = `${laneProgress}%`;
      this._setCachedText('laneProgress', el.hudLaneProgress, lanePct);
      if (cache.laneBarWidth !== lanePct) {
        cache.laneBarWidth = lanePct;
        el.hudLaneBar.style.width = lanePct;
      }
      this._setCachedText('heading', el.hudHeading, `${headingDeg}°`);
      this._setCachedText('speed', el.hudSpeed, `${speedKnots} kn`);

      if (el.hudObjectives) {
        this._setCachedText('objectives', el.hudObjectives, `${this.completedLevels.size} / ${this.cfg.LEVELS.length}`);
      }
      if (el.hudHull) {
        const maxHits = level.maxDamageHits || 3;
        const remainingHull = Math.max(0, maxHits - this.damageHits);
        this._setCachedText('hull', el.hudHull, `${remainingHull} / ${maxHits}`);
        const hullCritical = remainingHull <= 1;
        if (cache.hullCritical !== hullCritical && el.hudHull.classList) {
          cache.hullCritical = hullCritical;
          el.hudHull.classList.toggle('hull-critical', hullCritical);
        }
      }
      if (el.hudSelected) {
        this._setCachedText('selected', el.hudSelected, this.selectedObject ? this.selectedObject.label : 'None');
      }
      if (el.hudFeedback) {
        this._setCachedText('feedback', el.hudFeedback, this.feedback.text);
        const fbClass = `feedback-value tone-${this.feedback.tone}`;
        if (cache.fbClass !== fbClass) {
          cache.fbClass = fbClass;
          el.hudFeedback.className = fbClass;
        }
      }

      const { TITLE, PAUSED, VICTORY, FAILURE } = this.cfg.GAME_STATES;
      const pauseDisabled = this.state === TITLE || this.state === VICTORY || this.state === FAILURE;
      if (cache.pauseDisabled !== pauseDisabled) {
        cache.pauseDisabled = pauseDisabled;
        el.hudPauseBtn.disabled = pauseDisabled;
      }
      this._setCachedText('pauseLabel', el.hudPauseBtn, this.state === PAUSED ? 'Resume' : 'Pause');

      let ballastNear = false;
      const warnRad = this.cfg.BALLAST_PHYSICS.WARNING_RADIUS;
      for (let i = 0; i < this.movableBallasts.length; i += 1) {
        const b = this.movableBallasts[i];
        if (
          b.isWarning &&
          Math.hypot(this.galleon.x - (b.x + b.w * 0.5), this.galleon.y - (b.y + b.h * 0.5)) <= warnRad
        ) {
          ballastNear = true;
          break;
        }
      }

      let instructionsText;
      if (this.state === TITLE) {
        instructionsText =
          'Press Play to enter the sunken galleon. Align Horizon Mirrors to unlock the Safe Sea-Lane.';
      } else if (this.state === VICTORY) {
        instructionsText =
          `Route charted! Completed ${this.completedLevels.size}/${this.cfg.LEVELS.length} Safe Sea-Lane objectives.`;
      } else if (this.state === FAILURE) {
        instructionsText =
          `${this.failureMessage || 'Voyage failed'} — click Retry (R) or Main Menu.`;
      } else if (this.state === PAUSED) {
        instructionsText =
          'Voyage paused — click Resume, Restart (R), or press P / Esc to continue.';
      } else if (ballastNear) {
        instructionsText =
          'WARNING: Shifting cannon ballast nearby — steer clear of dashed trajectory arrows!';
      } else if (gravImminent) {
        const nextGrav = this.getNextGravityState();
        instructionsText =
          `GRAVITY WARNING (4/5): Next valid action shifts gravity 90° clockwise to ${nextGrav.label}!`;
      } else if (this.routeAnalysis && this.routeAnalysis.dangerNear) {
        instructionsText =
          'DANGER: Moving shoal nearby! Steer into emerald safe-route segments.';
      } else if (level.isTutorial) {
        const tut = this.getTutorialStep();
        instructionsText = `${tut.title}: ${tut.text}`;
      } else if (!alignment.opticalAligned) {
        instructionsText =
          'Rotate Horizon Mirrors (Click/Drag or Shift+Q/E for fine aim) to lock onto the Sextant.';
      } else if (this.routeAnalysis && this.routeAnalysis.hazardCount > 0) {
        instructionsText =
          `Sea-lane shifting (${this.routeAnalysis.hazardCount}/8 blocked) — watch hazard diamonds and time your crossing!`;
      } else if (alignment.statusClass === 'aligned') {
        instructionsText =
          `Sextant ALIGNED & Safe Sea-Lane ACTIVE — follow safe route chevrons to ${level.waypoint.label}!`;
      } else {
        instructionsText =
          `Optical Lock achieved! Steer toward ${level.waypoint.label} along the Safe Sea-Lane.`;
      }
      this._setCachedText('instructions', el.hudInstructions, instructionsText);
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

    _loadProgression() {
      try {
        if (!global.localStorage) return;
        const raw = global.localStorage.getItem(this._storageKey);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.unlocked)) {
          for (const id of parsed.unlocked) {
            if (this.cfg.LEVELS.some((l) => l.id === id)) this.unlockedLevels.add(id);
          }
        }
        if (Array.isArray(parsed.completed)) {
          for (const id of parsed.completed) {
            if (this.cfg.LEVELS.some((l) => l.id === id)) this.completedLevels.add(id);
          }
        }
      } catch (err) {
        // Ignore storage read errors in restricted environments.
      }
    }

    _saveProgression() {
      try {
        if (!global.localStorage) return;
        global.localStorage.setItem(
          this._storageKey,
          JSON.stringify({
            unlocked: [...this.unlockedLevels],
            completed: [...this.completedLevels]
          })
        );
      } catch (err) {
        // Ignore storage write errors in restricted environments.
      }
    }
  }

  GS.Game = Game;
})(window);
