class HeadlessCanvasStub {
  constructor() { this.width = 0; this.height = 0; this.style = {}; }
  getContext() { return new Proxy({}, { get: () => () => {} }); }
  toDataURL() { return ""; }
  addEventListener() {}
  removeEventListener() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; }
}
globalThis.HTMLCanvasElement ??= HeadlessCanvasStub;
globalThis.document ??= { createElement: () => new HeadlessCanvasStub(), addEventListener() {}, removeEventListener() {} };
globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
globalThis.requestAnimationFrame ??= () => 0;
globalThis.cancelAnimationFrame ??= () => {};

globalThis.DOMParser ??= class DOMParser {
  parseFromString(xml) {
    const parseAttrs = (str) => {
      const attrs = {};
      for (const m of str.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) attrs[m[1]] = m[2];
      return attrs;
    };
    const makeEl = (tag, attrs, children = []) => ({
      tagName: tag,
      children,
      getAttribute: (k) => (k in attrs ? attrs[k] : null),
      querySelector: (sel) => {
        if (tag.toLowerCase() === sel.toLowerCase()) return makeEl(tag, attrs, children);
        for (const c of children) { const f = c.querySelector(sel); if (f) return f; }
        return null;
      },
      querySelectorAll: (sel) => {
        const res = [];
        for (const c of children) {
          if (c.tagName.toLowerCase() === sel.toLowerCase()) res.push(c);
          res.push(...c.querySelectorAll(sel));
        }
        return res;
      },
    });
    const subMatches = [...xml.matchAll(/<SubTexture\s+([^>]*?)\/?\s*>/gi)].map((m) => makeEl("SubTexture", parseAttrs(m[1])));
    const rootMatch = xml.match(/<TextureAtlas\s+([^>]*?)>/i);
    const root = makeEl("TextureAtlas", rootMatch ? parseAttrs(rootMatch[1]) : {}, subMatches);
    return {
      querySelector: (sel) => (sel === "parsererror" ? null : root.querySelector(sel)),
      querySelectorAll: (sel) => root.querySelectorAll(sel),
      documentElement: root,
    };
  }
};

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as artilleryCore from "./core/artillery.mjs";
import * as breakoutCore from "./core/breakout.mjs";
import * as shooterCore from "./core/space-shooter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.join(__dirname, "assets");

export const ADAPTER_ID = "ext_js_quintus2";
export const UPSTREAM_REPO = "https://github.com/cykod/quintus2";
export const COMMIT_SHA = "0334c785";
export const LICENSE = "MIT";
export const TICK_HZ = 60;

export function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

// Preload tiny XML atlases once into memory (no PNGs needed in headless mode)
const BREAKOUT_XML_NAMES = [
  "paddles",
  "balls",
  "tiles_blue",
  "tiles_red",
  "tiles_green",
  "tiles_yellow",
  "tiles_grey",
  "coins",
];
const breakoutXmlCache = new Map();
for (const name of BREAKOUT_XML_NAMES) {
  breakoutXmlCache.set(name, fs.readFileSync(path.join(ASSETS_DIR, "breakout", `${name}.xml`), "utf-8"));
}
const shooterTilesetXml = fs.readFileSync(path.join(ASSETS_DIR, "space-shooter", "tileset.xml"), "utf-8");

export function loadBreakoutAssets(game) {
  for (const [name, xml] of breakoutXmlCache.entries()) {
    game.assets._storeCustom(name, xml);
  }
  breakoutCore.loadAtlases(game);
}

export function loadShooterAssets(game) {
  game.assets._storeCustom("tileset", shooterTilesetXml);
  shooterCore.loadAtlas(game);
}

// Action bitmasks
export const ART_RAISE = 1;
export const ART_LOWER = 2;
export const ART_FIRE = 4;

export const BRK_LEFT = 1;
export const BRK_RIGHT = 2;
export const BRK_LAUNCH = 4;

export const SHP_LEFT = 1;
export const SHP_RIGHT = 2;
export const SHP_UP = 4;
export const SHP_DOWN = 8;
export const SHP_FIRE = 16;

// Helpers to create clean HeadlessGame instances
export function createArtilleryGame(seed) {
  artilleryCore.gameState.reset();
  artilleryCore._resetNodeIdCounter();
  const game = new artilleryCore.HeadlessGame({
    width: artilleryCore.config.GAME_WIDTH,
    height: artilleryCore.config.GAME_HEIGHT,
    seed,
  });
  game.use(artilleryCore.PhysicsPlugin({
    gravity: new artilleryCore.Vec2(0, 0),
    collisionGroups: artilleryCore.config.COLLISION_GROUPS,
  }));
  game.use(artilleryCore.InputPlugin({ actions: artilleryCore.config.INPUT_BINDINGS }));
  game.use(artilleryCore.AudioPlugin());
  game.registerScenes({
    game: artilleryCore.GameScene,
    results: artilleryCore.ResultsScene,
  });
  game.start("game");
  return game;
}

export function createBreakoutGame(seed) {
  breakoutCore.gameState.reset();
  breakoutCore._resetNodeIdCounter();
  const game = new breakoutCore.HeadlessGame({
    width: breakoutCore.config.GAME_WIDTH,
    height: breakoutCore.config.GAME_HEIGHT,
    seed,
  });
  game.use(breakoutCore.PhysicsPlugin({
    gravity: new breakoutCore.Vec2(0, 0),
    collisionGroups: breakoutCore.config.COLLISION_GROUPS,
  }));
  game.use(breakoutCore.InputPlugin({ actions: breakoutCore.config.INPUT_BINDINGS }));
  game.use(breakoutCore.TweenPlugin());
  game.use(breakoutCore.AudioPlugin());
  loadBreakoutAssets(game);
  game.registerScenes({
    level1: breakoutCore.Level1,
    level2: breakoutCore.Level2,
    level3: breakoutCore.Level3,
    "game-over": breakoutCore.GameOverScene,
    victory: breakoutCore.VictoryScene,
  });
  game.start("level1");
  return game;
}

export function createShooterGame(seed) {
  shooterCore.gameState.reset();
  shooterCore._resetNodeIdCounter();
  const game = new shooterCore.HeadlessGame({
    width: shooterCore.config.GAME_WIDTH,
    height: shooterCore.config.GAME_HEIGHT,
    seed,
  });
  game.use(shooterCore.PhysicsPlugin({
    gravity: new shooterCore.Vec2(0, 0),
    collisionGroups: shooterCore.config.COLLISION_GROUPS,
  }));
  game.use(shooterCore.InputPlugin({ actions: shooterCore.config.INPUT_BINDINGS }));
  game.use(shooterCore.TweenPlugin());
  game.use(shooterCore.AudioPlugin());
  loadShooterAssets(game);
  game.registerScenes({
    level1: shooterCore.ShooterLevel,
    "game-over": shooterCore.GameOverScene,
  });
  game.start("level1");
  return game;
}

function applyMask(input, mask, bindings) {
  for (const [bit, action] of bindings) {
    input.inject(action, Boolean(mask & bit));
  }
}

const ART_BINDINGS = [
  [ART_RAISE, "aim_raise"],
  [ART_LOWER, "aim_lower"],
  [ART_FIRE, "fire"],
];

const BRK_BINDINGS = [
  [BRK_LEFT, "left"],
  [BRK_RIGHT, "right"],
  [BRK_LAUNCH, "launch"],
];

const SHP_BINDINGS = [
  [SHP_LEFT, "left"],
  [SHP_RIGHT, "right"],
  [SHP_UP, "up"],
  [SHP_DOWN, "down"],
  [SHP_FIRE, "fire"],
];

export const ARTILLERY_MAX_TICKS = 60 * 120;
export const BREAKOUT_MAX_TICKS = 60 * 240;
export const SHOOTER_MAX_TICKS = 60 * 60; // 60s fixed-horizon score attack

export function replayArtillery(seed, actions) {
  const game = createArtilleryGame(seed);
  let ticks = 0;
  for (let i = 0; i < actions.length && ticks < ARTILLERY_MAX_TICKS; i++) {
    if (game.currentScene instanceof artilleryCore.ResultsScene) break;
    applyMask(game.input, actions[i], ART_BINDINGS);
    game.step();
    ticks++;
  }
  const st = artilleryCore.gameState;
  const solved = Boolean(st.won) && !st.selfDestruct;
  const targetsDestroyed = artilleryCore.config.TARGET_COUNT - st.targetsRemaining;
  const canonical = {
    game: "artillery",
    seed,
    ticks,
    score: st.score,
    won: st.won,
    self_destruct: st.selfDestruct,
    targets_destroyed: targetsDestroyed,
    targets_remaining: st.targetsRemaining,
    ammo_remaining: st.ammo,
    end_reason: game.currentScene instanceof artilleryCore.ResultsScene ? (st.won ? "victory" : (st.selfDestruct ? "self_destruct" : "out_of_ammo")) : "max_ticks",
  };
  return {
    ...canonical,
    solved,
    actions_sha256: sha256(JSON.stringify(actions)),
    determinism_hash: sha256(JSON.stringify(canonical)),
  };
}

export function replayBreakout(seed, actions) {
  const game = createBreakoutGame(seed);
  let ticks = 0;
  let bricksBroken = 0;
  let maxBricksSeen = 0;
  const levelClearTicks = {};
  let prevLevel = breakoutCore.gameState.level;
  for (let i = 0; i < actions.length && ticks < BREAKOUT_MAX_TICKS; i++) {
    const sc = game.currentScene;
    if (sc instanceof breakoutCore.VictoryScene || sc instanceof breakoutCore.GameOverScene) break;
    applyMask(game.input, actions[i], BRK_BINDINGS);
    const prevRem = breakoutCore.gameState.bricksRemaining;
    game.step();
    ticks++;
    const curLevel = breakoutCore.gameState.level;
    const curRem = breakoutCore.gameState.bricksRemaining;
    if (curLevel === prevLevel && curRem < prevRem) {
      bricksBroken += prevRem - curRem;
    }
    if (curLevel > prevLevel) {
      levelClearTicks[String(prevLevel)] = ticks;
      prevLevel = curLevel;
    }
    if (curRem > maxBricksSeen) maxBricksSeen = curRem;
  }
  const st = breakoutCore.gameState;
  const won = game.currentScene instanceof breakoutCore.VictoryScene;
  const levelsCleared = won ? 3 : Math.max(0, st.level - 1);
  const deaths = Math.max(0, 3 - st.lives);
  const canonical = {
    game: "breakout",
    seed,
    ticks,
    score: st.score,
    won,
    levels_cleared: levelsCleared,
    deaths,
    lives_remaining: st.lives,
    bricks_remaining: st.bricksRemaining,
    bricks_broken: bricksBroken,
    level_clear_ticks: levelClearTicks,
    end_reason: won ? "victory" : (game.currentScene instanceof breakoutCore.GameOverScene ? "game_over" : "max_ticks"),
  };
  return {
    ...canonical,
    solved: won && deaths === 0,
    actions_sha256: sha256(JSON.stringify(actions)),
    determinism_hash: sha256(JSON.stringify(canonical)),
  };
}

export function replaySpaceShooter(seed, actions, maxTicks = SHOOTER_MAX_TICKS) {
  const game = createShooterGame(seed);
  let ticks = 0;
  for (let i = 0; i < actions.length && ticks < maxTicks; i++) {
    if (game.currentScene instanceof shooterCore.GameOverScene) break;
    applyMask(game.input, actions[i], SHP_BINDINGS);
    game.step();
    ticks++;
  }
  const st = shooterCore.gameState;
  const dead = game.currentScene instanceof shooterCore.GameOverScene;
  const deaths = Math.max(0, 3 - st.lives);
  const canonical = {
    game: "space-shooter",
    seed,
    ticks,
    score: st.score,
    wave_reached: st.wave,
    waves_cleared: Math.max(0, st.wave - 1),
    deaths,
    lives_remaining: st.lives,
    dead,
    end_reason: dead ? "game_over" : "horizon_reached",
  };
  return {
    ...canonical,
    solved: !dead && st.wave >= 3,
    actions_sha256: sha256(JSON.stringify(actions)),
    determinism_hash: sha256(JSON.stringify(canonical)),
  };
}

export { artilleryCore, breakoutCore, shooterCore };
