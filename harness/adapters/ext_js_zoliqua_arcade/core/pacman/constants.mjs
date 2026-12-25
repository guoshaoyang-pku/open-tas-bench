// apps/pacman/src/logic/constants.ts
var TICK_MS = 150;
var START_LIVES = 3;
var POINTS = {
  pellet: 10,
  power: 50,
  ghostChain: [200, 400, 800, 1600]
};
var THEMES = {
  normal: {
    key: "normal",
    wall: "#2121de",
    wallGlow: "transparent",
    pellet: "#ffd9a8",
    powerPellet: "#ffb8ff",
    powerGlow: "#ffb8ff",
    background: "#000000",
    door: "#ffb8ff",
    pacman: "#ffff00",
    ghosts: {
      blinky: "#ff0000",
      pinky: "#ffb8ff",
      inky: "#00ffff",
      clyde: "#ffb852"
    },
    frightened: "#2121de",
    frightenedFlash: "#ffffff",
    eye: "#ffffff",
    pupil: "#2121de",
    entityOpacity: 1
  },
  fog: {
    key: "fog",
    wall: "#27323f",
    wallGlow: "#5a7a9a",
    pellet: "#8fb0c8",
    powerPellet: "#bfe0ff",
    powerGlow: "#7fb8e6",
    background: "#070b10",
    door: "#9fc0d8",
    pacman: "#dfe6d2",
    ghosts: {
      blinky: "#a98a8a",
      pinky: "#b8a0c0",
      inky: "#8aa8c0",
      clyde: "#bca888"
    },
    frightened: "#3a5066",
    frightenedFlash: "#cfe3ff",
    eye: "#e8f0f8",
    pupil: "#1a2530",
    entityOpacity: 0.82
  },
  // Dental: a clinic-teal maze, toothpaste dots, toothbrush power pellets and
  // germ ghosts (shapes drawn by the components; these are the colour tokens).
  dental: {
    key: "dental",
    wall: "#0f5f55",
    wallGlow: "#5fe0c3",
    pellet: "#e9f6ff",
    powerPellet: "#6b8cff",
    powerGlow: "#9fe8d6",
    background: "#03161a",
    door: "#bfeee2",
    pacman: "#f7f8fb",
    ghosts: {
      blinky: "#ef4c55",
      pinky: "#e57bd8",
      inky: "#3fb6e0",
      clyde: "#f0a43a"
    },
    frightened: "#8fa6ff",
    frightenedFlash: "#ffffff",
    eye: "#ffffff",
    pupil: "#1b1d27",
    entityOpacity: 1
  }
};
var DEFAULT_THEME = "normal";
var secs = (s) => Math.round(s * 1e3 / TICK_MS);
var SCATTER_CHASE = [
  { mode: "scatter", ticks: secs(7) },
  { mode: "chase", ticks: secs(20) },
  { mode: "scatter", ticks: secs(7) },
  { mode: "chase", ticks: secs(20) },
  { mode: "scatter", ticks: secs(5) },
  { mode: "chase", ticks: secs(20) },
  { mode: "scatter", ticks: secs(5) },
  { mode: "chase", ticks: 1e9 }
];
var SCATTER_CORNERS = {
  blinky: { x: 25, y: -2 },
  // top-right
  pinky: { x: 2, y: -2 },
  // top-left
  inky: { x: 27, y: 31 },
  // bottom-right
  clyde: { x: 0, y: 31 }
  // bottom-left
};
var HOUSE_DOT_LIMITS = {
  blinky: 0,
  pinky: 0,
  inky: 30,
  clyde: 60
};
var HOUSE_DOOR_ROW = 12;
var HOUSE_EXIT = { x: 13, y: 11 };
function frightenedTicks(level) {
  const base = Math.round(6e3 / TICK_MS);
  const perLevel = Math.round(500 / TICK_MS);
  const floor = Math.round(1e3 / TICK_MS);
  const ticks = base - perLevel * Math.max(0, level - 1);
  return Math.max(floor, ticks);
}
var FRIGHTENED_FLASH_TICKS = Math.round(2e3 / TICK_MS);
var DYING_PAUSE_TICKS = Math.round(1e3 / TICK_MS);
var LEVELCLEAR_PAUSE_TICKS = Math.round(1e3 / TICK_MS);
export {
  DEFAULT_THEME,
  DYING_PAUSE_TICKS,
  FRIGHTENED_FLASH_TICKS,
  HOUSE_DOOR_ROW,
  HOUSE_DOT_LIMITS,
  HOUSE_EXIT,
  LEVELCLEAR_PAUSE_TICKS,
  POINTS,
  SCATTER_CHASE,
  SCATTER_CORNERS,
  START_LIVES,
  THEMES,
  TICK_MS,
  frightenedTicks
};
