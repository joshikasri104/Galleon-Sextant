# G0879: Galleon Sextant

**An Educational 2D Nautical Puzzle Game**

## About the Game

Galleon Sextant is a 2D educational puzzle game set inside the decks of a sunken galleon.

Players must master rigging-ballast sextant mechanisms, align horizon mirrors, and chart safe sea lanes between moving shoals.

The challenge increases as gravity shifts 90 degrees clockwise after every fifth valid player action, causing cannon ballast and other movable objects to change their movement direction.

The game combines puzzle-solving, spatial reasoning, timing, and interactive physics across four progressively challenging levels.

## Game Objectives

- Master the rigging-ballast sextant.
- Align horizon mirrors correctly.
- Understand reflection and alignment mechanics.
- Identify safe sea lanes between moving shoals.
- Adapt to changing gravity directions.
- Avoid dangerous cannon ballast.
- Complete all four levels.

## Game Features

- Four fully playable levels.
- Interactive 2D HTML5 Canvas environment.
- Rigging-ballast sextant mechanism.
- Rotatable horizon mirrors.
- Specular reflection and sight-line alignment calculations.
- Moving shoal obstacles (`horizontal`, `vertical`, `oscillate`, and `orbit` patterns).
- Safe sea-lane charting with live progress and hazard segment indicators.
- Automatic 90-degree clockwise gravity shifts after every five valid player actions.
- Gravity-based object movement with smooth animated transitions and pre-shift warnings.
- Shifting cannon ballast hazards.
- Unified sprite, wall, cannon ballast, and shoal collision detection.
- Progressive difficulty across all four chambers.
- Keyboard and mouse controls.
- Dynamic HUD, sound/music/SFX controls, and gameplay feedback.
- Win and lose conditions (`HULL_BREACH` and `TIME_EXPIRED`).
- Level unlocking and progression persistence.
- Instant restart functionality.
- Responsive HiDPI game interface.

## Levels

### Level 1 – Tutorial Chamber

Learn the basic sextant controls, rotate horizon mirrors, and chart your first safe sea lane.

### Level 2 – Shifting Shoals

Handle multiple moving shoals and perform more accurate mirror alignment.

### Level 3 – Gravity Vault

Master changing gravity directions while managing shifting cannon ballast and moving obstacles.

### Level 4 – Galleon Master Challenge

Combine all game mechanics—three horizon mirrors, four moving shoals, fifth-action gravity shifts, and shifting cannon ballast—to complete the most challenging sea-lane charting mission.

## Core Gameplay Mechanics

### 1. Sextant Alignment

Rotate horizon mirrors to achieve the required optical lock and establish a safe navigation path.

### 2. Horizon Reflection

Use the specular mirror reflection system to guide the sight line across all chamber mirrors toward the celestial sextant target.

### 3. Moving Shoals

Navigate between moving underwater obstacles and identify safe sea lanes.

### 4. Gravity Rotation

Gravity rotates 90 degrees clockwise after every five valid player actions.

The gravity sequence is:

- Down (`↓ Down`)
- Left (`← Left`)
- Up (`↑ Up`)
- Right (`→ Right`)
- Down (`↓ Down`)

### 5. Cannon Ballast

Shifting cannon and ballast objects move according to the active gravity direction and act as dynamic gameplay hazards.

### 6. Collision Detection

The game resolves collisions between vessels, chamber walls, broken hull structures, cannon ballast objects, and moving shoals.

## Controls

| Action                    | Control                                                |
| ------------------------- | ------------------------------------------------------ |
| Select an object          | Mouse left-click                                       |
| Rotate a selected mirror  | Mouse click / drag, or `Q` / `E` (`Shift+Q/E` fine aim) |
| Steer & trim vessel sails | `W` / `S` (or `↑` / `↓`) trim · `A` / `D` (or `←` / `→`) steer |
| Pause / Resume            | `P` / `Esc` or Pause button                            |
| Restart                   | `R` or Restart / Retry button                          |
| Toggle sound              | `M` or Sound / Music / SFX buttons                     |
| Navigate menus            | Mouse click                                            |
| Continue to next level    | Next Level button                                      |

*Refer to the in-game Controls screen for the keyboard and mouse reference.*

## Technologies Used

- **HTML5** – Semantic game layout and `<canvas>` element (`1280×720` logical world).
- **CSS3** – Responsive viewport styling, HUD layout, and overlay menus.
- **JavaScript** – Modular vanilla JS (`window.GalleonSextant`) for game state, physics, optics, collisions, procedural audio, and rendering.
- **HTML5 Canvas API** – Procedural 2D underwater galleon environment, sprites, reflections, and visual effects.
- **Web Audio API** – Synthesized ambient underwater music and optional gameplay sound effects.

## Project Structure

All sprites, underwater visuals, and sound effects are generated procedurally via Canvas 2D and Web Audio API with zero external asset dependencies.

```text
Galleon Sextant/
│
├── html/
│   └── index.html
│
├── css/
│   └── styles.css
│
├── js/
│   ├── config.js
│   ├── audio.js
│   ├── input.js
│   ├── collisions.js
│   ├── entities.js
│   ├── sextant.js
│   ├── sprites.js
│   ├── renderer.js
│   ├── game.js
│   └── main.js
│
└── README.md
```

## Installation and Setup

### Requirements

- A computer with Windows, macOS, or Linux.
- A modern web browser.
- A code editor such as Visual Studio Code (optional).

### Steps

1. Clone or download the project repository.
2. Open the `Galleon Sextant` folder in Visual Studio Code.
3. Verify that `html/index.html`, `css/styles.css`, and all files inside `js/` are present.
4. Start a local static server from the project root (for example using VS Code Live Server or `python -m http.server`) and open `html/index.html`.
5. Alternatively, open `html/index.html` directly in your browser.

## How to Play

1. Launch Galleon Sextant (`html/index.html`).
2. Select **Play** from the main menu (or pick an unlocked chamber in **Level Select**).
3. Read the level instructions in the HUD footer.
4. Select and rotate the horizon mirrors (`Click/Drag` or `Q`/`E`).
5. Achieve an optical lock on the celestial sextant target.
6. Steer along the Safe Sea-Lane between moving shoals (`W`/`A`/`S`/`D` or Arrow keys).
7. Adapt to automatic 90-degree clockwise gravity shifts after every fifth valid action.
8. Avoid dangerous cannon ballast and moving shoal collisions.
9. Reach the sextant beacon while the safe sea-lane is clear to complete the level objective.
10. Unlock and progress through all four levels.

## Development Scope

The project implements a four-level, single-screen 2D educational puzzle game using HTML5 Canvas and modular JavaScript with full optical reflection tracing, collision physics, gravity shifts, progression unlocking, and procedural audio/visual feedback.

## Future Improvements

- Additional nautical puzzle levels.
- More interactive ship mechanisms.
- Advanced multi-mirror puzzles.
- Additional obstacle patterns.
- Expanded audio tracks and visual effects.

## Project Information

**Game Name:** Galleon Sextant

**Genre:** Educational Puzzle

**Difficulty:** Medium

**Platform:** Web Browser

**Rendering:** 2D HTML5 Canvas

**Languages:** HTML, CSS, JavaScript

---

*Galleon Sextant – Master the mirrors, adapt to gravity, and chart your safe passage.*
