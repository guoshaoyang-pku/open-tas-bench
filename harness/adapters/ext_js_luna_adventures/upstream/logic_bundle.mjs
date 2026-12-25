// src/game/logic/constants/display.ts
var display = {
  width: 960,
  height: 540
};

// src/game/logic/constants/level.ts
var level = {
  groundY: 470,
  tileSize: 32,
  chunkWidth: 12,
  minPlatformLength: 3,
  maxPlatformLength: 6,
  pitChance: 0.2,
  stairChance: 0.25,
  chunkBuffer: 6,
  levelChunks: 40,
  get levelLength() {
    return this.levelChunks * this.chunkWidth * this.tileSize;
  }
};

// src/game/logic/constants/player.ts
var player = {
  maxHp: 3,
  runSpeed: 260,
  dashSpeed: 340,
  jumpVelocity: 520
};

// src/game/logic/constants/enemies.ts
var enemies = {
  catSpeed: 80,
  roombaSpeed: 50
};

// src/game/logic/constants/items.ts
var items = {
  itemChance: 0.18,
  foeChance: 0.22,
  buffDurationMs: 5e3
};

// src/game/logic/constants/index.ts
var Display = display;
var Level = level;
var Player = player;
var Enemies = enemies;
var Items = items;
var Constants = {
  display,
  level,
  player,
  enemies,
  items
};
var GAME_CONFIG = {
  ...display,
  ...level,
  ...player,
  ...enemies,
  ...items,
  get levelLength() {
    return this.levelChunks * this.chunkWidth * this.tileSize;
  }
};

// src/game/logic/random.ts
var createRng = (seed = 1) => {
  let state = Math.max(1, seed | 0);
  return () => {
    state = state * 48271 % 2147483647;
    return state / 2147483647;
  };
};

// src/game/logic/health.ts
var starPowerRemainingMs = (state, now) => Math.max(0, state.starPowerUntil - now);
var isStarPowerActive = (state, now) => starPowerRemainingMs(state, now) > 0;
var isImmune = (state, now) => now < state.immuneUntil;
var createHealth = () => ({
  hp: GAME_CONFIG.maxHp,
  immuneUntil: 0,
  starPowerUntil: 0
});
var damage = (state, amount, now) => {
  if (isImmune(state, now)) {
    return state;
  }
  return {
    ...state,
    hp: Math.max(0, state.hp - amount),
    immuneUntil: now + 600
  };
};
var heal = (state, amount) => ({
  ...state,
  hp: Math.min(GAME_CONFIG.maxHp, state.hp + amount)
});
var applyImmunity = (state, now) => {
  const until = now + GAME_CONFIG.buffDurationMs;
  return {
    ...state,
    hp: GAME_CONFIG.maxHp,
    immuneUntil: until,
    starPowerUntil: until
  };
};
var isGameOver = (state) => state.hp <= 0;

// src/game/logic/levelPlan.ts
function generateLevelPlan(options) {
  const { seed, chunkCount = GAME_CONFIG.levelChunks } = options;
  const rng = createRng(seed);
  const chunks = [];
  let cursorX = 0;
  for (let c = 0; c < chunkCount; c += 1) {
    const chunk = generateChunk(rng, cursorX);
    chunks.push(chunk);
    cursorX = chunk.endX;
  }
  const ownerX = GAME_CONFIG.levelLength - 80;
  const ownerY = GAME_CONFIG.groundY - 48;
  return { seed, chunks, ownerX, ownerY };
}
function generateChunk(rng, startX) {
  const platforms = [];
  const foes = [];
  const items2 = [];
  const tiles = GAME_CONFIG.chunkWidth;
  for (let index = 0; index < tiles; index += 1) {
    const roll = rng();
    const x = startX + index * GAME_CONFIG.tileSize;
    const isSafeStart = startX === 0 && index < 8;
    if (!isSafeStart && roll < GAME_CONFIG.pitChance) {
      platforms.push({
        x,
        width: GAME_CONFIG.tileSize,
        height: 0,
        kind: "pit"
      });
      continue;
    }
    let height = GAME_CONFIG.groundY;
    let kind = "ground";
    if (rng() < GAME_CONFIG.stairChance) {
      const stepHeight = GAME_CONFIG.tileSize * (1 + Math.floor(rng() * 3));
      height = Math.max(GAME_CONFIG.groundY - stepHeight, 260);
      kind = "stairs";
    }
    const width = GAME_CONFIG.tileSize * (GAME_CONFIG.minPlatformLength + Math.floor(rng() * (GAME_CONFIG.maxPlatformLength - GAME_CONFIG.minPlatformLength + 1)));
    platforms.push({ x, width, height, kind });
    index += Math.floor(width / GAME_CONFIG.tileSize) - 1;
    if (rng() < GAME_CONFIG.foeChance) {
      const kind2 = rng() > 0.5 ? "cat" : "roomba";
      const foeX = x + width * 0.5;
      const foeY = height - 64;
      foes.push({
        x: foeX,
        y: foeY,
        kind: kind2,
        platformStartX: x + 10,
        platformEndX: x + width - 10
      });
    }
    if (rng() < GAME_CONFIG.itemChance) {
      const kind2 = rng() > 0.7 ? "drumstick" : "food";
      items2.push({ x: x + width * 0.35, y: height - 48, kind: kind2 });
    }
  }
  const endX = startX + tiles * GAME_CONFIG.tileSize;
  return { startX, endX, platforms, foes, items: items2 };
}

// src/game/themes/themeUi.ts
function colorToCss(color) {
  return `#${color.toString(16).padStart(6, "0")}`;
}
function mixToward(color, target, amount) {
  const ar = color >> 16 & 255;
  const ag = color >> 8 & 255;
  const ab = color & 255;
  const br = target >> 16 & 255;
  const bg = target >> 8 & 255;
  const bb = target & 255;
  const r = Math.round(ar + (br - ar) * amount);
  const g = Math.round(ag + (bg - ag) * amount);
  const b = Math.round(ab + (bb - ab) * amount);
  return r << 16 | g << 8 | b;
}
function luminance(color) {
  const r = (color >> 16 & 255) / 255;
  const g = (color >> 8 & 255) / 255;
  const b = (color & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function withAlpha(color, alpha) {
  const r = color >> 16 & 255;
  const g = color >> 8 & 255;
  const b = color & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
function deriveThemeUiPalette(colors) {
  const dark = luminance(colors.background) < 0.28;
  const accent = colors.platformAccent;
  const highlight = colors.foodAccent || colors.drumstickAccent || accent;
  const textBase = dark ? 15269864 : mixToward(colors.background, 2758704, 0.72);
  const mutedBase = dark ? mixToward(accent, 16777215, 0.35) : mixToward(textBase, 16777215, 0.25);
  const cardFrom = dark ? mixToward(colors.background, 0, 0.15) : mixToward(colors.sky || colors.background, 16777215, 0.55);
  const cardTo = dark ? mixToward(colors.background, accent, 0.12) : mixToward(colors.background, 16777215, 0.35);
  return {
    scrim: withAlpha(dark ? 0 : mixToward(colors.background, 2758704, 0.5), dark ? 0.72 : 0.58),
    cardFrom: colorToCss(cardFrom),
    cardTo: colorToCss(cardTo),
    border: colorToCss(accent),
    text: colorToCss(textBase),
    muted: colorToCss(mutedBase),
    accent: colorToCss(accent),
    buttonBorder: colorToCss(highlight),
    buttonFrom: colorToCss(mixToward(highlight, 16777215, dark ? 0.08 : 0.45)),
    buttonTo: colorToCss(mixToward(accent, highlight, 0.35)),
    buttonShadow: withAlpha(accent, 0.32),
    titleShadow: dark ? withAlpha(accent, 0.45) : "rgba(255, 255, 255, 0.9)",
    dark
  };
}
function resolveThemeUiPalette(theme) {
  return theme.ui ?? deriveThemeUiPalette(theme.colors);
}
function applyThemeUiVars(element, theme) {
  const palette = resolveThemeUiPalette(theme);
  const style = element.style;
  style.setProperty("--theme-scrim", palette.scrim);
  style.setProperty("--theme-card-from", palette.cardFrom);
  style.setProperty("--theme-card-to", palette.cardTo);
  style.setProperty("--theme-border", palette.border);
  style.setProperty("--theme-text", palette.text);
  style.setProperty("--theme-muted", palette.muted);
  style.setProperty("--theme-accent", palette.accent);
  style.setProperty("--theme-button-border", palette.buttonBorder);
  style.setProperty("--theme-button-from", palette.buttonFrom);
  style.setProperty("--theme-button-to", palette.buttonTo);
  style.setProperty("--theme-button-shadow", palette.buttonShadow);
  style.setProperty("--theme-title-shadow", palette.titleShadow);
  element.dataset.themeId = theme.id;
  element.dataset.themeName = theme.name;
  element.classList.toggle("end-screen--dark", Boolean(palette.dark));
}

// src/game/logic/runController.ts
var RunController = class {
  healthState = createHealth();
  isEnded = false;
  hasWon = false;
  statusText = "";
  ui;
  theme = null;
  constructor(options) {
    this.ui = options.ui;
  }
  /** Bind the run's theme so the end-screen modal matches the selected scene. */
  setTheme(theme) {
    this.theme = theme;
    applyThemeUiVars(this.ui.endScreen, theme);
  }
  /** Reset all run state for a fresh start */
  start() {
    this.healthState = createHealth();
    this.isEnded = false;
    this.hasWon = false;
    this.statusText = "";
    this.hideEndScreen();
    this.updateHud();
  }
  /** Can the player move? False after win/lose */
  canMove() {
    return !this.isEnded;
  }
  /** Current health state (for immunity tint checks) */
  getHealth() {
    return this.healthState;
  }
  /** Get current run state snapshot */
  getState() {
    return {
      health: this.healthState,
      isEnded: this.isEnded,
      hasWon: this.hasWon,
      statusText: this.statusText
    };
  }
  /** Handle foe collision. Returns whether damage occurred, foe defeated, and if game ended */
  onFoeHit(isStomp, kind, now) {
    if (isStarPowerActive(this.healthState, now)) {
      const foeLabel = kind === "roomba" ? "roomba" : "cat";
      return {
        damaged: false,
        defeated: true,
        gameOver: false,
        message: `Star power! Luna blasted a ${foeLabel}!`
      };
    }
    if (isStomp && kind === "cat") {
      return {
        damaged: false,
        defeated: true,
        gameOver: false,
        message: "Luna booped a cat away!"
      };
    }
    const nextHealth = damage(this.healthState, 1, now);
    if (nextHealth !== this.healthState) {
      this.healthState = nextHealth;
      if (isGameOver(this.healthState)) {
        return this.endGame("Oh no! Luna needs a rest.");
      }
      return {
        damaged: true,
        defeated: false,
        gameOver: false,
        message: "Ouch! Luna lost a heart."
      };
    }
    if (isStomp && kind === "roomba") {
      return {
        damaged: false,
        defeated: false,
        gameOver: false,
        message: "Roombas are sturdy!"
      };
    }
    return { damaged: false, defeated: false, gameOver: false, message: "" };
  }
  /** Handle item pickup. Returns status message */
  onItemPickup(kind, now) {
    if (kind === "food") {
      this.healthState = heal(this.healthState, 1);
      return { message: "Yum! Puppy food +1 HP." };
    } else {
      this.healthState = applyImmunity(this.healthState, now);
      return { message: "Drumstick power! Luna is glowing." };
    }
  }
  /** Handle falling into a pit */
  onPitFall() {
    this.healthState = { ...this.healthState, hp: 0 };
    return this.endGame("Luna fell into a pit!");
  }
  /** Check if Luna reached her human */
  checkWin(lunaX, lunaY, ownerX, ownerY) {
    if (this.hasWon || this.isEnded) {
      return { won: false };
    }
    const distance = Math.hypot(lunaX - ownerX, lunaY - ownerY);
    if (distance < 50) {
      this.hasWon = true;
      this.isEnded = true;
      const message = "Luna found her human! \u{1F496} You win!";
      this.setStatus(message, true);
      this.showEndScreen("win", message);
      return { won: true, message };
    }
    return { won: false };
  }
  /** Compute progress bar data from Luna and owner positions */
  getProgress(lunaX) {
    const startX = 120;
    const endX = GAME_CONFIG.levelLength - 80;
    const progress = Math.min(1, Math.max(0, (lunaX - startX) / (endX - startX)));
    return { progress, startX, endX };
  }
  /** Set a transient or sticky status message */
  setStatus(message, sticky = false) {
    this.statusText = message;
    this.updateHud();
  }
  /** Clear status text (called after timer) */
  clearStatus() {
    this.statusText = "";
    this.updateHud();
  }
  /** Update HUD elements from current state */
  updateHud() {
    const hearts = "\u2764".repeat(this.healthState.hp).padEnd(GAME_CONFIG.maxHp, "\u2661");
    this.ui.hpElement.textContent = `HP: ${hearts}`;
    this.ui.statusElement.textContent = this.statusText || "Run to your human!";
  }
  /** Force end game with message */
  endGame(message) {
    this.isEnded = true;
    this.hasWon = false;
    this.setStatus(message, true);
    this.showEndScreen("lose", message);
    return { damaged: true, defeated: false, gameOver: true, message };
  }
  showEndScreen(outcome, message) {
    const isWin = outcome === "win";
    if (this.theme) {
      applyThemeUiVars(this.ui.endScreen, this.theme);
    }
    this.ui.endScreen.classList.toggle("end-screen--win", isWin);
    this.ui.endScreen.classList.toggle("end-screen--lose", !isWin);
    const themeLabel = this.theme?.name ?? "Luna Adventures";
    this.ui.endScreenKicker.textContent = isWin ? `${themeLabel} \xB7 Success` : `${themeLabel} \xB7 Game over`;
    this.ui.endScreenTitle.textContent = isWin ? "You win!" : "Game over";
    this.ui.endScreenMessage.textContent = message;
    this.ui.endScreen.hidden = false;
    this.ui.endScreen.setAttribute("aria-hidden", "false");
  }
  hideEndScreen() {
    this.ui.endScreen.hidden = true;
    this.ui.endScreen.setAttribute("aria-hidden", "true");
    this.ui.endScreen.classList.remove("end-screen--win", "end-screen--lose");
  }
};
export {
  Constants,
  Display,
  Enemies,
  GAME_CONFIG,
  Items,
  Level,
  Player,
  RunController,
  applyImmunity,
  createHealth,
  createRng,
  damage,
  generateLevelPlan,
  heal,
  isGameOver,
  isImmune,
  isStarPowerActive,
  starPowerRemainingMs
};
