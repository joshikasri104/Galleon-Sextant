(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Coordinates the game loop, menu navigation, level state, HUD updates, and audio feedback.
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
      this._rafId = null;
      this._resizeObserver = null;

      this.sound = new GS.SoundManager(true);
      this.input = new GS.InputManager();
      this.galleon = new GS.Galleon(this.cfg);
      this.waypoint = new GS.CelestialWaypoint(
        this.cfg.LEVELS[0].waypoint.x,
        this.cfg.LEVELS[0].waypoint.y,
        this.cfg.LEVELS[0].waypoint.label
      );
      this.movingShoals = [];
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

    /**
     * Returns the configuration object for the currently selected level.
     * @returns {Object}
     */
    getCurrentLevel() {
      return this.cfg.LEVELS.find((lvl) => lvl.id === this.selectedLevelId) || this.cfg.LEVELS[0];
    }

    /**
     * Returns the active gravity descriptor from CONFIG.GRAVITY_DIRECTIONS.
     * @returns {{ id: string, label: string, angleRad: number }}
     */
    getGravityState() {
      return this.cfg.GRAVITY_DIRECTIONS[this.gravityIndex] || this.cfg.GRAVITY_DIRECTIONS[0];
    }

    /**
     * Checks whether a level ID is unlocked.
     * @param {number} levelId
     * @returns {boolean}
     */
    isLevelUnlocked(levelId) {
      return this.unlockedLevels.has(levelId);
    }

    /**
     * Launches the specified unlocked level (or resumes if already paused on it).
     * @param {number} [levelId]
     * @returns {boolean}
     */
    play(levelId = this.selectedLevelId) {
      if (!this.isLevelUnlocked(levelId)) {
        this.sound.playLocked();
        this.elements.levelsStatus.textContent = `Level ${levelId} is locked. Complete earlier chambers to unlock it.`;
        return false;
      }

      if (this.state === this.cfg.GAME_STATES.PAUSED && levelId === this.selectedLevelId) {
        this.sound.playClick();
        this.state = this.cfg.GAME_STATES.PLAYING;
        this._syncOverlay();
        this._syncHud();
        return true;
      }

      this.selectedLevelId = levelId;
      this._applyLevelSetup(this.getCurrentLevel());
      this.state = this.cfg.GAME_STATES.PLAYING;
      this.sound.playLaunch();
      this._renderLevelCards();
      this._syncOverlay();
      this._syncHud();
      return true;
    }

    /**
     * Restarts the active level immediately and enters PLAYING state.
     */
    restartLevel() {
      if (!this.isLevelUnlocked(this.selectedLevelId)) return;
      this.sound.playLaunch();
      this._applyLevelSetup(this.getCurrentLevel());
      this.state = this.cfg.GAME_STATES.PLAYING;
      this._syncOverlay();
      this._syncHud();
    }

    /**
     * Cycles gravity direction during active gameplay.
     */
    shiftGravity() {
      if (this.state !== this.cfg.GAME_STATES.PLAYING) return;
      this.gravityIndex = (this.gravityIndex + 1) % this.cfg.GRAVITY_DIRECTIONS.length;
      this.sound.playClick();
      this._syncHud();
    }

    /**
     * Selects an unlocked level in the Level Selection screen or reports locked feedback.
     * @param {number} levelId
     */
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

    /**
     * Switches the visible menu screen inside the overlay.
     * @param {string} viewName
     */
    showMenuView(viewName) {
      if (!Object.values(this.cfg.MENU_VIEWS).includes(viewName)) return;
      this.sound.playClick();
      this.activeView = viewName;
      if (viewName === this.cfg.MENU_VIEWS.LEVELS) {
        this._renderLevelCards();
      }
      this._syncOverlay();
    }

    /**
     * Returns from gameplay or pause back to the Main Menu.
     */
    returnToMainMenu() {
      this.sound.playClick();
      this.state = this.cfg.GAME_STATES.TITLE;
      this.activeView = this.cfg.MENU_VIEWS.MAIN;
      this._applyLevelSetup(this.getCurrentLevel());
      this._syncOverlay();
      this._syncHud();
    }

    /**
     * Toggles between PLAYING and PAUSED states, or returns to Main Menu from subviews on Esc.
     */
    togglePause() {
      const { TITLE, PLAYING, PAUSED } = this.cfg.GAME_STATES;
      const { MAIN, PAUSED: PAUSED_VIEW } = this.cfg.MENU_VIEWS;

      if (this.state === PLAYING) {
        this.state = PAUSED;
        this.activeView = PAUSED_VIEW;
        this.sound.playClick();
      } else if (this.state === PAUSED) {
        this.state = PLAYING;
        this.sound.playClick();
      } else if (this.state === TITLE && this.activeView !== MAIN) {
        this.activeView = MAIN;
        this.sound.playClick();
      }
      this._syncOverlay();
      this._syncHud();
    }

    /**
     * Toggles global audio mute state and syncs all sound toggle controls.
     */
    toggleSound() {
      this.sound.toggle();
      this._syncSoundButtons();
    }

    /**
     * Computes sextant alignment classification and angular delta in degrees.
     * @returns {{ label: string, statusClass: string, deltaDeg: number }}
     */
    getSextantAlignment() {
      const deltaDeg = this.galleon.getBearingDeltaDegrees(this.waypoint);
      const { ALIGNED_DEG, CLOSE_DEG } = this.cfg.SEXTANT_THRESHOLDS;

      if (deltaDeg <= ALIGNED_DEG) {
        return { label: `ALIGNED (±${Math.round(deltaDeg)}°)`, statusClass: 'aligned', deltaDeg };
      }
      if (deltaDeg <= CLOSE_DEG) {
        return { label: `CLOSE (±${Math.round(deltaDeg)}°)`, statusClass: 'close', deltaDeg };
      }
      return { label: `OFF (${Math.round(deltaDeg)}°)`, statusClass: 'misaligned', deltaDeg };
    }

    /**
     * Computes Safe Sea-Lane progress percentage [0, 100] from level startPos to waypoint.
     * @returns {number}
     */
    getSafeLaneProgress() {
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
      const laneFactor = distFromLane <= halfWidth ? 1 : Math.max(0.25, 1 - (distFromLane - halfWidth) / 180);

      return Math.round(clampedT * laneFactor * 100);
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
      const shoalSpecs = (level.environment && level.environment.movingShoals) || [];
      this.movingShoals = shoalSpecs.map((spec) => new GS.MovingShoal(spec));
      this.actionCount = 0;
      this.remainingTimeSec = level.timeLimitSec;
      const idx = this.cfg.GRAVITY_DIRECTIONS.findIndex((g) => g.id === level.initialGravity);
      this.gravityIndex = idx >= 0 ? idx : 0;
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
      this.input.onSoundToggle(() => this.toggleSound());
      this.input.onGravityShift(() => this.shiftGravity());
      this.input.onAction(() => {
        if (this.state === this.cfg.GAME_STATES.PLAYING) {
          this.actionCount += 1;
          this._syncHud();
        }
      });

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

      if (this.state !== this.cfg.GAME_STATES.PLAYING) {
        return;
      }

      this.remainingTimeSec = Math.max(0, this.remainingTimeSec - dt);
      for (const shoal of this.movingShoals) {
        shoal.update(dt);
      }
      const controls = {
        steer: this.input.getSteerAxis(),
        sail: this.input.getSailAxis()
      };
      this.galleon.update(dt, controls, level.currentAngleRad, this.getGravityState().angleRad);
      this._syncHud();
    }

    _render() {
      const level = this.getCurrentLevel();
      this.renderer.render({
        galleon: this.galleon,
        waypoint: this.waypoint,
        startPos: level.startPos,
        environment: level.environment,
        movingShoals: this.movingShoals,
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

      const { TITLE, PLAYING, PAUSED } = this.cfg.GAME_STATES;
      el.hudPauseBtn.disabled = this.state === TITLE;
      el.hudPauseBtn.textContent = this.state === PAUSED ? 'Resume' : 'Pause';

      if (this.state === TITLE) {
        el.hudInstructions.textContent =
          'Press Play to enter the sunken galleon. W/S Trim · A/D Steer · G Shift Gravity.';
      } else if (this.state === PAUSED) {
        el.hudInstructions.textContent =
          'Voyage paused — click Resume, Restart, or press P / Esc to continue.';
      } else if (alignment.statusClass === 'aligned') {
        el.hudInstructions.textContent =
          `Sextant ALIGNED with ${level.waypoint.label} — hold steady inside the Safe Sea-Lane!`;
      } else {
        el.hudInstructions.textContent =
          `Steer toward ${level.waypoint.label} along the Safe Sea-Lane. Press G to shift gravity.`;
      }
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
