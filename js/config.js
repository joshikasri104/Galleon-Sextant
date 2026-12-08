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
      PAUSED: 'PAUSED',
      VICTORY: 'VICTORY',
      FAILURE: 'FAILURE'
    }),
    MENU_VIEWS: Object.freeze({
      MAIN: 'MAIN',
      LEVELS: 'LEVELS',
      HOW_TO_PLAY: 'HOW_TO_PLAY',
      CONTROLS: 'CONTROLS',
      PAUSED: 'PAUSED',
      VICTORY: 'VICTORY',
      FAILURE: 'FAILURE'
    }),
    LEVELS: Object.freeze([
      Object.freeze({
        id: 1,
        name: 'Tutorial Chamber',
        difficultyLabel: 'Tier 1 · Beginner',
        focusTag: 'Basic Mechanics',
        isTutorial: true,
        subtitle: 'Learn mirror rotation, horizon alignment, and safe sea-lane charting.',
        depthMeters: 42,
        timeLimitSec: 120,
        maxDamageHits: 4,
        cannonDifficulty: 0.45,
        mirrorHalfWidth: 26,
        targetHitRadius: 30,
        laneHalfWidth: 105,
        laneSampleSteps: 8,
        laneCheckRadius: 30,
        initialGravity: 'DOWN',
        currentAngleRad: Math.PI / 4,
        currentKnots: 10,
        startPos: Object.freeze({ x: 240, y: 500 }),
        waypoint: Object.freeze({ x: 940, y: 210, label: 'Polaris Sighting' }),
        environment: Object.freeze({
          brokenStructures: Object.freeze([
            { x: 430, y: 535, w: 96, h: 85, variant: 'rib' },
            { x: 760, y: 96, w: 120, h: 52, variant: 'beam' }
          ]),
          rigging: Object.freeze([
            { x: 145, y: 86, height: 155, width: 32, kind: 'ratline' },
            { x: 1065, y: 86, height: 130, width: 0, kind: 'tackle' }
          ]),
          horizonMirrors: Object.freeze([
            { x: 520, y: 245, w: 46, h: 36, angleRad: -0.45 },
            { x: 765, y: 365, w: 46, h: 36, angleRad: 0.42 }
          ]),
          cannonBallasts: Object.freeze([
            { x: 350, y: 572, w: 68, h: 48, variant: 'cannon' },
            { x: 860, y: 580, w: 54, h: 40, variant: 'balls' },
            { x: 950, y: 578, w: 62, h: 42, variant: 'ballast' }
          ]),
          movingShoals: Object.freeze([
            { x: 450, y: 315, w: 104, h: 48, speed: 48, minX: 350, maxX: 730, pattern: 'horizontal', variant: 'fish' }
          ])
        }),
        unlockedByDefault: true
      }),
      Object.freeze({
        id: 2,
        name: 'Shifting Shoals',
        difficultyLabel: 'Tier 2 · Intermediate',
        focusTag: 'Moving Obstacles',
        subtitle: 'Navigate multiple moving shoals with tighter horizon mirror precision.',
        depthMeters: 56,
        timeLimitSec: 105,
        maxDamageHits: 3,
        cannonDifficulty: 0.85,
        mirrorHalfWidth: 21,
        targetHitRadius: 20,
        laneHalfWidth: 92,
        laneSampleSteps: 8,
        laneCheckRadius: 34,
        initialGravity: 'DOWN',
        currentAngleRad: (Math.PI * 3) / 4,
        currentKnots: 16,
        startPos: Object.freeze({ x: 960, y: 500 }),
        waypoint: Object.freeze({ x: 260, y: 195, label: 'Vega Alignment' }),
        environment: Object.freeze({
          brokenStructures: Object.freeze([
            { x: 560, y: 520, w: 110, h: 100, variant: 'rib' },
            { x: 360, y: 96, w: 135, h: 58, variant: 'beam' }
          ]),
          rigging: Object.freeze([
            { x: 840, y: 86, height: 170, width: 34, kind: 'ratline' },
            { x: 195, y: 86, height: 145, width: 0, kind: 'tackle' }
          ]),
          horizonMirrors: Object.freeze([
            { x: 700, y: 265, w: 46, h: 36, angleRad: 0.48 },
            { x: 420, y: 375, w: 46, h: 36, angleRad: -0.38 }
          ]),
          cannonBallasts: Object.freeze([
            { x: 420, y: 572, w: 68, h: 48, variant: 'cannon' },
            { x: 755, y: 580, w: 54, h: 40, variant: 'balls' },
            { x: 830, y: 576, w: 66, h: 44, variant: 'ballast' }
          ]),
          movingShoals: Object.freeze([
            { x: 240, y: 245, w: 108, h: 50, speed: 84, minX: 160, maxX: 980, pattern: 'horizontal', variant: 'fish' },
            { x: 820, y: 415, w: 96, h: 46, speed: -96, minX: 200, maxX: 980, pattern: 'horizontal', variant: 'eel' },
            { x: 560, y: 130, w: 74, h: 62, speed: 74, minY: 120, maxY: 510, pattern: 'vertical', variant: 'silt' }
          ])
        }),
        unlockedByDefault: false
      }),
      Object.freeze({
        id: 3,
        name: 'Gravity Vault',
        difficultyLabel: 'Tier 3 · Advanced',
        focusTag: 'Gravity & Cannon Ballast',
        subtitle: 'Master 5th-action gravity shifts, rolling cannon ballast, and complex shoals.',
        depthMeters: 74,
        timeLimitSec: 105,
        maxDamageHits: 3,
        cannonDifficulty: 1.25,
        mirrorHalfWidth: 18,
        targetHitRadius: 17,
        laneHalfWidth: 82,
        laneSampleSteps: 10,
        laneCheckRadius: 36,
        initialGravity: 'RIGHT',
        currentAngleRad: -Math.PI / 6,
        currentKnots: 20,
        startPos: Object.freeze({ x: 220, y: 220 }),
        waypoint: Object.freeze({ x: 980, y: 500, label: 'Sirius Bearing' }),
        environment: Object.freeze({
          brokenStructures: Object.freeze([
            { x: 520, y: 515, w: 118, h: 105, variant: 'rib' },
            { x: 630, y: 96, w: 140, h: 64, variant: 'beam' }
          ]),
          rigging: Object.freeze([
            { x: 320, y: 86, height: 160, width: 32, kind: 'ratline' },
            { x: 960, y: 86, height: 150, width: 0, kind: 'tackle' }
          ]),
          horizonMirrors: Object.freeze([
            { x: 455, y: 315, w: 46, h: 36, angleRad: -0.52 },
            { x: 760, y: 255, w: 46, h: 36, angleRad: 0.36 }
          ]),
          cannonBallasts: Object.freeze([
            { x: 350, y: 572, w: 68, h: 48, variant: 'cannon' },
            { x: 690, y: 580, w: 54, h: 40, variant: 'balls' },
            { x: 780, y: 576, w: 64, h: 44, variant: 'ballast' }
          ]),
          movingShoals: Object.freeze([
            { x: 610, y: 360, w: 104, h: 50, speed: 108, ampX: 160, ampY: 85, pattern: 'orbit', variant: 'fish' },
            { x: 585, y: 220, w: 84, h: 68, speed: 118, minY: 165, maxY: 495, pattern: 'vertical', variant: 'eel' },
            { x: 720, y: 350, w: 96, h: 52, speed: 96, ampX: 110, ampY: 65, pattern: 'oscillate', variant: 'silt' }
          ])
        }),
        unlockedByDefault: false
      }),
      Object.freeze({
        id: 4,
        name: 'Galleon Master Challenge',
        difficultyLabel: 'Tier 4 · Master',
        focusTag: 'All Mechanics Combined',
        isMasterLevel: true,
        subtitle: 'Align three horizon mirrors amid shifting gravity, rolling cannon ballast, and four shoals.',
        depthMeters: 98,
        timeLimitSec: 95,
        maxDamageHits: 2,
        cannonDifficulty: 1.45,
        mirrorHalfWidth: 17,
        targetHitRadius: 15,
        laneHalfWidth: 72,
        laneSampleSteps: 12,
        laneCheckRadius: 40,
        initialGravity: 'UP',
        currentAngleRad: -Math.PI / 4,
        currentKnots: 24,
        startPos: Object.freeze({ x: 240, y: 515 }),
        waypoint: Object.freeze({ x: 1030, y: 485, label: 'Master Astrolabe' }),
        environment: Object.freeze({
          brokenStructures: Object.freeze([
            { x: 420, y: 525, w: 105, h: 95, variant: 'rib' },
            { x: 760, y: 96, w: 110, h: 56, variant: 'beam' }
          ]),
          rigging: Object.freeze([
            { x: 205, y: 86, height: 175, width: 34, kind: 'ratline' },
            { x: 1020, y: 86, height: 175, width: 34, kind: 'ratline' }
          ]),
          horizonMirrors: Object.freeze([
            { x: 350, y: 215, w: 46, h: 36, angleRad: -0.45 },
            { x: 615, y: 420, w: 46, h: 36, angleRad: 0.35 },
            { x: 855, y: 205, w: 46, h: 36, angleRad: 0.45 }
          ]),
          cannonBallasts: Object.freeze([
            { x: 604, y: 110, w: 68, h: 48, variant: 'cannon' },
            { x: 135, y: 572, w: 66, h: 44, variant: 'ballast' },
            { x: 1090, y: 572, w: 66, h: 44, variant: 'ballast' }
          ]),
          movingShoals: Object.freeze([
            { x: 340, y: 245, w: 112, h: 50, speed: 122, minX: 280, maxX: 960, pattern: 'horizontal', variant: 'fish' },
            { x: 740, y: 385, w: 108, h: 48, speed: -134, minX: 280, maxX: 960, pattern: 'horizontal', variant: 'eel' },
            { x: 485, y: 165, w: 78, h: 60, speed: 112, minY: 140, maxY: 500, pattern: 'vertical', variant: 'silt' },
            { x: 640, y: 315, w: 92, h: 46, speed: 140, ampX: 165, ampY: 60, pattern: 'orbit', variant: 'eel' }
          ])
        }),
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
      GRAVITY_DRIFT: 34,
      KNOTS_PER_PX: 0.065,
      WAKE_INTERVAL: 0.07,
      MAX_WAKE_POINTS: 28
    }),
    GRAVITY_ACTIONS_PER_SHIFT: 5,
    GRAVITY_TRANSITION_SEC: 0.45,
    BALLAST_PHYSICS: Object.freeze({
      GRAVITY_ACCEL: 260,
      MAX_SPEED: 230,
      WATER_DRAG: 2.2,
      RESTITUTION: 0.14,
      CANNON_SPEED_THRESHOLD: 22,
      WARNING_RADIUS: 115,
      SPAWN_GRACE_SEC: 1.2,
      HAZARD_COOLDOWN_SEC: 1.0,
      HAZARD_TIME_PENALTY_SEC: 4
    }),
    GRAVITY_DIRECTIONS: Object.freeze([
      Object.freeze({ id: 'DOWN', label: '↓ Down', angleRad: Math.PI / 2 }),
      Object.freeze({ id: 'LEFT', label: '← Left', angleRad: Math.PI }),
      Object.freeze({ id: 'UP', label: '↑ Up', angleRad: -Math.PI / 2 }),
      Object.freeze({ id: 'RIGHT', label: '→ Right', angleRad: 0 })
    ]),
    SEXTANT_THRESHOLDS: Object.freeze({
      ALIGNED_DEG: 12,
      CLOSE_DEG: 35,
      LANE_HALF_WIDTH: 95,
      WAYPOINT_ARRIVAL_RADIUS: 48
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
