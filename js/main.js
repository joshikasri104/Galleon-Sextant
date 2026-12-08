(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Application entry point: locates required DOM elements and starts the Game.
   */
  function bootstrap() {
    const elements = {
      canvas: document.getElementById('game-canvas'),
      overlay: document.getElementById('overlay-screen'),
      viewMain: document.getElementById('view-main'),
      viewLevels: document.getElementById('view-levels'),
      viewHowTo: document.getElementById('view-how-to'),
      viewControls: document.getElementById('view-controls'),
      viewPaused: document.getElementById('view-paused'),
      viewVictory: document.getElementById('view-victory'),
      viewFailure: document.getElementById('view-failure'),
      playBtn: document.getElementById('play-btn'),
      levelsBtn: document.getElementById('levels-btn'),
      howToPlayBtn: document.getElementById('how-to-play-btn'),
      controlsBtn: document.getElementById('controls-btn'),
      soundToggleBtn: document.getElementById('sound-toggle-btn'),
      selectedLevelHint: document.getElementById('selected-level-hint'),
      levelsGrid: document.getElementById('levels-grid'),
      levelsStatus: document.getElementById('levels-status'),
      levelsBackBtn: document.getElementById('levels-back-btn'),
      playSelectedBtn: document.getElementById('play-selected-btn'),
      howToBackBtn: document.getElementById('how-to-back-btn'),
      gotoControlsBtn: document.getElementById('goto-controls-btn'),
      controlsBackBtn: document.getElementById('controls-back-btn'),
      resumeBtn: document.getElementById('resume-btn'),
      pauseRestartBtn: document.getElementById('pause-restart-btn'),
      pauseSoundBtn: document.getElementById('pause-sound-btn'),
      musicToggleBtn: document.getElementById('music-toggle-btn'),
      sfxToggleBtn: document.getElementById('sfx-toggle-btn'),
      mainMenuBtn: document.getElementById('main-menu-btn'),
      victorySummary: document.getElementById('victory-summary'),
      nextLevelBtn: document.getElementById('next-level-btn'),
      victoryRestartBtn: document.getElementById('victory-restart-btn'),
      victoryMenuBtn: document.getElementById('victory-menu-btn'),
      failureTitle: document.getElementById('failure-title'),
      failureReason: document.getElementById('failure-reason'),
      failureSummary: document.getElementById('failure-summary'),
      retryBtn: document.getElementById('retry-btn'),
      failureMenuBtn: document.getElementById('failure-menu-btn'),
      hudPauseBtn: document.getElementById('hud-pause-btn'),
      hudRestartBtn: document.getElementById('hud-restart-btn'),
      hudSoundBtn: document.getElementById('hud-sound-btn'),
      hudLevel: document.getElementById('hud-level'),
      hudActions: document.getElementById('hud-actions'),
      hudGravity: document.getElementById('hud-gravity'),
      hudSextant: document.getElementById('hud-sextant'),
      hudTimer: document.getElementById('hud-timer'),
      hudHull: document.getElementById('hud-hull'),
      hudObjectives: document.getElementById('hud-objectives'),
      hudLaneProgress: document.getElementById('hud-lane-progress'),
      hudLaneBar: document.getElementById('hud-lane-bar'),
      hudInstructions: document.getElementById('hud-instructions'),
      hudSelected: document.getElementById('hud-selected'),
      hudFeedback: document.getElementById('hud-feedback'),
      hudHeading: document.getElementById('hud-heading'),
      hudSpeed: document.getElementById('hud-speed')
    };

    const missingElement = Object.entries(elements).find(([, el]) => !el);
    if (missingElement) {
      console.error(`Galleon Sextant failed to initialize: missing DOM element "${missingElement[0]}".`);
      return;
    }

    const game = new GS.Game(elements);
    GS.instance = game;
    game.start();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(window);
