(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Core game constants, logical viewport dimensions, and palette definitions.
   */
  GS.CONFIG = Object.freeze({
    WORLD_WIDTH: 1280,
    WORLD_HEIGHT: 720,
    MAX_DT: 0.05,
    GAME_STATES: Object.freeze({
      TITLE: 'TITLE',
      PLAYING: 'PLAYING',
      PAUSED: 'PAUSED'
    }),
    SHIP: Object.freeze({
      START_X: 640,
      START_Y: 360,
      START_HEADING_RAD: -Math.PI / 2,
      TURN_RATE_RAD: 2.0,
      SAIL_ADJUST_RATE: 0.9,
      MAX_SPEED: 195,
      DRAG: 1.6,
      KNOTS_PER_PX: 0.065,
      WAKE_INTERVAL: 0.07,
      MAX_WAKE_POINTS: 28
    }),
    WIND: Object.freeze({
      ANGLE_RAD: Math.PI / 4,
      SPEED_KNOTS: 12,
      STREAM_COUNT: 24
    }),
    COLORS: Object.freeze({
      OCEAN_TOP: '#0a233d',
      OCEAN_BOTTOM: '#061526',
      GRID_LINE: 'rgba(158, 179, 200, 0.08)',
      WAVE_CREST: 'rgba(143, 198, 232, 0.14)',
      WIND_STREAM: 'rgba(230, 194, 110, 0.18)',
      WAKE: 'rgba(210, 235, 250, 0.32)',
      HULL_FILL: '#7b4b2a',
      HULL_STROKE: '#d9b56c',
      SAIL_FILL: '#f4ead2',
      BEACON_GOLD: '#e6c26e',
      COMPASS_RING: 'rgba(230, 194, 110, 0.35)'
    })
  });
  /**
   * Converts a canvas radian angle (0 = East, +PI/2 = South) to compass degrees [0, 360) where 0° is North.
   * @param {number} radians
   * @returns {number}
   */
  GS.radToCompassDegrees = function radToCompassDegrees(radians) {
    const deg = ((radians + Math.PI / 2) * 180) / Math.PI;
    return ((deg % 360) + 360) % 360;
  };
})(window);
