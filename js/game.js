(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Coordinates the game loop, menu navigation, level selection, sound state, and HUD sync.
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
      this.renderer = new GS.Renderer(elements.canvas, this.cfg);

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
      const level = this.getCurrentLevel();
      this.galleon.reset();
      this.waypoint = new GS.CelestialWaypoint(
        level.waypoint.x,
        level.waypoint.y,
        level.waypoint.label
      );
      this.state = this.cfg.GAME_STATES.PLAYING;
      this.sound.playLaunch();
      this._renderLevelCards();
      this._syncOverlay();
      this._syncHud();
      return true;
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
      this.waypoint = new GS.CelestialWaypoint(
        level.waypoint.x,
        level.waypoint.y,
        level.waypoint.label
      );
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
      this.galleon.reset();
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
      el.mainMenuBtn.addEventListener('click', () => this.returnToMainMenu());

      el.soundToggleBtn.addEventListener('click', () => this.toggleSound());
      el.hudSoundBtn.addEventListener('click', () => this.toggleSound());
      el.pauseSoundBtn.addEventListener('click', () => this.toggleSound());

      this.input.onPauseToggle(() => this.togglePause());
      this.input.onSoundToggle(() => this.toggleSound());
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
        metaSpan.textContent = `Depth ${level.depthMeters} m · Current ${level.currentKnots} kn`;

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

      const controls = {
        steer: this.input.getSteerAxis(),
        sail: this.input.getSailAxis()
      };
      this.galleon.update(dt, controls, level.currentAngleRad);
      this._syncHud();
    }

    _render() {
      const level = this.getCurrentLevel();
      this.renderer.render({
        galleon: this.galleon,
        waypoint: this.waypoint,
        elapsedTime: this.elapsedTime,
        windAngle: level.currentAngleRad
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
      const level = this.getCurrentLevel();
      const headingDeg = Math.round(this.galleon.getCompassDegrees())
        .toString()
        .padStart(3, '0');
      const speedKnots = this.galleon.getSpeedKnots().toFixed(1);
      const currentDeg = Math.round(GS.radToCompassDegrees(level.currentAngleRad))
        .toString()
        .padStart(3, '0');

      this.elements.hudLevel.textContent = `${level.id} · ${level.name}`;
      this.elements.hudHeading.textContent = `${headingDeg}°`;
      this.elements.hudSpeed.textContent = `${speedKnots} kn`;
      this.elements.hudWind.textContent = `${currentDeg}° · ${level.currentKnots} kn`;
      this.elements.hudDepth.textContent = `${level.depthMeters} m`;
      this.elements.hudState.textContent = this.state;
    }
  }

  GS.Game = Game;
})(window);
