(function (global) {
  'use strict';

  const GS = (global.GalleonSextant = global.GalleonSextant || {});

  /**
   * Core game constants, logical viewport dimensions, playfield bounds, and underwater palette.
   */
  GS.CONFIG = Object.freeze({
    WORLD_WIDTH: 1280,
    WORLD_HEIGHT: 720,
    MAX_DT: 0.05,
    PLAY_AREA: Object.freeze({
      LEFT: 96,
      TOP: 96,
      RIGHT: 1184,
      BOTTOM: 620,
      SHIP_RADIUS: 24
    }),
    GAME_STATES: Object.freeze({
      TITLE: 'TITLE',
      PLAYING: 'PLAYING',
      PAUSED: 'PAUSED'
    }),
    MENU_VIEWS: Object.freeze({
      MAIN: 'MAIN',
      LEVELS: 'LEVELS',
      HOW_TO_PLAY: 'HOW_TO_PLAY',
      CONTROLS: 'CONTROLS',
      PAUSED: 'PAUSED'
    }),
    LEVELS: Object.freeze([
      Object.freeze({
        id: 1,
        name: 'Stern Gallery',
        subtitle: 'Calibrate your brass sextant beneath the sunlit stern windows.',
        depthMeters: 42,
        timeLimitSec: 90,
        initialGravity: 'DOWN',
        currentAngleRad: Math.PI / 4,
        currentKnots: 12,
        startPos: Object.freeze({ x: 240, y: 500 }),
        waypoint: Object.freeze({ x: 940, y: 210, label: 'Polaris Sighting' }),
        unlockedByDefault: true
      }),
      Object.freeze({
        id: 2,
        name: 'Chartroom Reef',
        subtitle: 'Navigate stronger cross-currents around the sunken chart table.',
        depthMeters: 56,
        timeLimitSec: 105,
        initialGravity: 'DOWN',
        currentAngleRad: (Math.PI * 3) / 4,
        currentKnots: 16,
        startPos: Object.freeze({ x: 960, y: 500 }),
        waypoint: Object.freeze({ x: 260, y: 195, label: 'Vega Alignment' }),
        unlockedByDefault: true
      }),
      Object.freeze({
        id: 3,
        name: 'Powder Magazine',
        subtitle: 'Thread narrow timber bulkheads through deep abyssal surge.',
        depthMeters: 74,
        timeLimitSec: 120,
        initialGravity: 'RIGHT',
        currentAngleRad: -Math.PI / 6,
        currentKnots: 20,
        startPos: Object.freeze({ x: 220, y: 220 }),
        waypoint: Object.freeze({ x: 980, y: 500, label: 'Sirius Bearing' }),
        unlockedByDefault: false
      }),
      Object.freeze({
        id: 4,
        name: 'Abyssal Hold',
        subtitle: 'Recover the lost astrolabe in the deepest hull chamber.',
        depthMeters: 98,
        timeLimitSec: 135,
        initialGravity: 'UP',
        currentAngleRad: -Math.PI / 2,
        currentKnots: 24,
        startPos: Object.freeze({ x: 640, y: 520 }),
        waypoint: Object.freeze({ x: 640, y: 155, label: 'Zenith Lock' }),
        unlockedByDefault: false
      })
    ]),
    SHIP: Object.freeze({
      START_X: 240,
      START_Y: 500,
      START_HEADING_RAD: -Math.PI / 4,
      TURN_RATE_RAD: 2.0,
      SAIL_ADJUST_RATE: 0.9,
      MAX_SPEED: 195,
      DRAG: 1.6,
      GRAVITY_DRIFT: 24,
      KNOTS_PER_PX: 0.065,
      WAKE_INTERVAL: 0.07,
      MAX_WAKE_POINTS: 28
    }),
    GRAVITY_DIRECTIONS: Object.freeze([
      Object.freeze({ id: 'DOWN', label: '↓ Down', angleRad: Math.PI / 2 }),
      Object.freeze({ id: 'RIGHT', label: '→ Right', angleRad: 0 }),
      Object.freeze({ id: 'UP', label: '↑ Up', angleRad: -Math.PI / 2 }),
      Object.freeze({ id: 'LEFT', label: '← Left', angleRad: Math.PI })
    ]),
    SEXTANT_THRESHOLDS: Object.freeze({
      ALIGNED_DEG: 12,
      CLOSE_DEG: 35,
      LANE_HALF_WIDTH: 95
    }),
    WIND: Object.freeze({
      ANGLE_RAD: Math.PI / 4,
      SPEED_KNOTS: 12,
      DEPTH_METERS: 42,
      STREAM_COUNT: 24
    }),
    UNDERWATER: Object.freeze({
      BUBBLE_COUNT: 34,
      MOTE_COUNT: 52,
      KELP_COUNT: 12,
      FISH_COUNT: 6,
      LIGHT_SHAFT_COUNT: 5
    }),
    COLORS: Object.freeze({
      OCEAN_SURFACE: '#0d4a6b',
      OCEAN_TOP: '#072a40',
      OCEAN_BOTTOM: '#03131f',
      LIGHT_RAY: 'rgba(128, 224, 245, 0.09)',
      CAUSTIC_GLOW: 'rgba(130, 226, 242, 0.14)',
      WOOD_DARK: '#24160e',
      WOOD_MID: '#3c2415',
      WOOD_PLANK: '#4d2f1c',
      WOOD_HIGHLIGHT: '#694328',
      MOSS_GREEN: 'rgba(42, 92, 74, 0.55)',
      SAND_FLOOR: '#1b2a2d',
      GRID_LINE: 'rgba(158, 200, 214, 0.06)',
      WAVE_CREST: 'rgba(143, 210, 238, 0.14)',
      WIND_STREAM: 'rgba(156, 226, 242, 0.22)',
      WAKE: 'rgba(210, 240, 255, 0.35)',
      HULL_FILL: '#7b4b2a',
      HULL_STROKE: '#d9b56c',
      SAIL_FILL: '#efe3c6',
      BEACON_GOLD: '#e6c26e',
      LANTERN_GLOW: 'rgba(255, 196, 98, 0.32)',
      COMPASS_RING: 'rgba(230, 194, 110, 0.38)'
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
