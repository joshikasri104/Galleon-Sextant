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
      overlayTitle: document.getElementById('overlay-title'),
      overlaySubtitle: document.getElementById('overlay-subtitle'),
      startBtn: document.getElementById('start-btn'),
      hudHeading: document.getElementById('hud-heading'),
      hudSpeed: document.getElementById('hud-speed'),
      hudWind: document.getElementById('hud-wind'),
      hudDepth: document.getElementById('hud-depth'),
      hudState: document.getElementById('hud-state')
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
