// Headless deterministic adapter for okamyuji/space-invaders
// Commit: 5a6993232cca68323bde23b1e6f3d740393e0f1b (MIT)
// Zero edits to upstream src/core/ or src/entities/.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const GAME_ID = "ext_js_okamyuji_invaders";
export const UPSTREAM_REPO = "https://github.com/okamyuji/space-invaders";
export const COMMIT_SHA = "5a6993232cca68323bde23b1e6f3d740393e0f1b";
export const TICK_RATE_HZ = 60;
export const DT = 1 / TICK_RATE_HZ;
export const TARGET_WAVES = 3;
export const MAX_TICKS = 12000;
export const STARTING_LIVES = 3;
export const FIELD = Object.freeze({ left: 8, right: 490 });
export const PLAYER_WIDTH = 22;
export const PLAYER_Y = 244;
export const PLAYER_SPEED = 140;
export const PLAYER_BULLET_SPEED = 360;
export const PLAYER_FIRE_COOLDOWN = 0.6;
export const SWARM_CFG = Object.freeze({
  rows: 5,
  cols: 11,
  cellW: 14,
  cellH: 10,
  gapX: 4,
  gapY: 4,
  startY: 36,
  field: FIELD,
});
export const BUNKER_XS = Object.freeze([70, 170, 270, 370]);

function resolveUpstreamDir() {
  const candidates = [
    process.env.UPSTREAM_DIR,
    "/tmp/open-tas-ext-batch31/space-invaders",
    "/tmp/open-tas-build-okamyuji-invaders",
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, "src", "core", "loop.ts"))) return c;
  }
  throw new Error(
    `Cannot find okamyuji/space-invaders source. Tried: ${candidates.join(", ")}. Set UPSTREAM_DIR.`
  );
}

const UPSTREAM_DIR = resolveUpstreamDir();
const loadMod = (rel) => import(pathToFileURL(path.join(UPSTREAM_DIR, rel)).href);

const [gameMod, loopMod, bulletMod, bunkerMod, playerMod, swarmMod] = await Promise.all([
  loadMod("src/core/game.ts"),
  loadMod("src/core/loop.ts"),
  loadMod("src/entities/bullet.ts"),
  loadMod("src/entities/bunker.ts"),
  loadMod("src/entities/player.ts"),
  loadMod("src/entities/swarm.ts"),
]);

export const { createGame } = gameMod;
export const { advance, createWorld } = loopMod;
export const { createBullet } = bulletMod;
export const { createBunker } = bunkerMod;
export const { createPlayer } = playerMod;
export const { createSwarm, aliveCount } = swarmMod;

export const ACTIONS = Object.freeze(["N", "L", "R", "F", "LF", "RF"]);

export function decodeAction(code) {
  switch (code) {
    case "L":  return { axis: -1, fire: false };
    case "R":  return { axis: 1,  fire: false };
    case "F":  return { axis: 0,  fire: true  };
    case "LF": return { axis: -1, fire: true  };
    case "RF": return { axis: 1,  fire: true  };
    case "N":
    case "":
    default:   return { axis: 0,  fire: false };
  }
}

export function encodeAction(input) {
  const dir = input.axis < 0 ? "L" : input.axis > 0 ? "R" : "";
  const f = input.fire ? "F" : "";
  const s = dir + f;
  return s || "N";
}

// Deterministic LCG PRNG (Numerical Recipes) for seeded enemy-fire generation
export function createLCG(seed) {
  let state = (seed >>> 0) || 1;
  return {
    getState() { return state; },
    setState(s) { state = s >>> 0; },
    nextUint32() {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state;
    },
    nextFloat() {
      return this.nextUint32() / 0x100000000;
    },
  };
}

export function makeBunkers() {
  return BUNKER_XS.map((x) =>
    createBunker({ x, y: 210, cols: 22, rows: 12, cellSize: 2 })
  );
}

export function makeSwarm() {
  return createSwarm(SWARM_CFG);
}

export function countBunkerCells(bunkers) {
  let total = 0;
  for (const bk of bunkers) {
    for (let i = 0; i < bk.cells.length; i++) {
      if (bk.cells[i]) total++;
    }
  }
  return total;
}

export function createSim(seed = 42, targetWaves = TARGET_WAVES) {
  const rng = createLCG(seed);
  const world = createWorld({
    game: createGame({ startingLives: STARTING_LIVES, hiScore: 0 }),
    player: createPlayer({ field: FIELD, width: PLAYER_WIDTH, y: PLAYER_Y }),
    swarm: makeSwarm(),
    bunkers: makeBunkers(),
    playerBullets: [],
    invaderBullets: [],
  });
  return {
    seed,
    targetWaves,
    rng,
    world,
    tick: 0,
    shotsFired: 0,
    kills: 0,
    wavesCleared: 0,
    deaths: 0,
    firstDeathTick: null,
    invaderBulletsSpawned: 0,
    bunkerCellsRemovedByPlayer: 0,
    maxInvaderBulletsSeen: 0,
    done: false,
    won: false,
    lost: false,
  };
}

export function cloneSim(sim) {
  const rng = createLCG(sim.seed);
  rng.setState(sim.rng.getState());
  return {
    ...sim,
    rng,
    // world in upstream is immutable/pure functional, safe to share reference
    world: sim.world,
  };
}

// Harness-level seeded invader firing (upstream advance() supports invaderBullets
// collision against bunkers & player but has no built-in enemy-fire RNG).
function maybeSpawnInvaderBullet(sim) {
  const wave = sim.world.game.wave;
  const maxBullets = 2 + wave; // 3 in wave 1, 4 in wave 2, 5 in wave 3
  if (sim.world.invaderBullets.length >= maxBullets) return sim.world;
  const fireProb = 0.018 + 0.008 * (wave - 1);
  if (sim.rng.nextFloat() >= fireProb) return sim.world;

  // Pick a random column among columns that have at least one alive invader
  const bottomByCol = new Map();
  for (const inv of sim.world.swarm.invaders) {
    if (!inv.alive) continue;
    const prev = bottomByCol.get(inv.col);
    if (!prev || inv.y > prev.y) bottomByCol.set(inv.col, inv);
  }
  if (bottomByCol.size === 0) return sim.world;
  const shooters = Array.from(bottomByCol.values());
  const pick = shooters[sim.rng.nextUint32() % shooters.length];
  const vy = 120 + 20 * (wave - 1);
  const bullet = createBullet({
    x: pick.x + pick.w / 2,
    y: pick.y + pick.h,
    vy,
    owner: "invader",
  });
  sim.invaderBulletsSpawned++;
  return {
    ...sim.world,
    invaderBullets: [...sim.world.invaderBullets, bullet],
  };
}

export function stepSim(sim, actionCode) {
  if (sim.done) return sim;
  const input = typeof actionCode === "string" ? decodeAction(actionCode) : actionCode;

  const prevLives = sim.world.game.lives;
  const prevAlive = aliveCount(sim.world.swarm);
  const prevPB = sim.world.playerBullets.length;

  // 1) Optional deterministic enemy bullet spawn outside upstream advance()
  const worldWithEnemyShot = maybeSpawnInvaderBullet(sim);

  // 2) Upstream pure step function (untouched physics)
  let nextWorld = advance(worldWithEnemyShot, input, DT);

  // Track metrics honestly
  if (nextWorld.playerBullets.length > prevPB) {
    sim.shotsFired += 1;
  } else if (
    input.fire &&
    worldWithEnemyShot.player.alive &&
    worldWithEnemyShot.player.fireCooldown <= 0
  ) {
    // Shot fired AND hit an invader or bunker on the exact same tick it spawned
    sim.shotsFired += 1;
  }

  const nextAlive = aliveCount(nextWorld.swarm);
  if (nextAlive < prevAlive) {
    sim.kills += prevAlive - nextAlive;
  }

  if (nextWorld.game.lives < prevLives) {
    const lost = prevLives - nextWorld.game.lives;
    sim.deaths += lost;
    if (sim.firstDeathTick === null) sim.firstDeathTick = sim.tick + 1;
  }

  if (nextWorld.invaderBullets.length > sim.maxInvaderBulletsSeen) {
    sim.maxInvaderBulletsSeen = nextWorld.invaderBullets.length;
  }

  sim.tick += 1;

  // Handle wave transitions across TARGET_WAVES campaign
  if (nextWorld.game.status === "won") {
    sim.wavesCleared += 1;
    if (sim.wavesCleared >= sim.targetWaves) {
      sim.done = true;
      sim.won = true;
    } else {
      // Advance to next wave preserving score, hiScore, lives, player, bunkers, and cooldown
      nextWorld = createWorld({
        game: { ...nextWorld.game, status: "running" },
        player: nextWorld.player,
        swarm: makeSwarm(),
        bunkers: nextWorld.bunkers,
        playerBullets: [],
        invaderBullets: [],
        stepAccum: 0,
      });
    }
  } else if (nextWorld.game.status === "game-over") {
    sim.done = true;
    sim.lost = true;
  } else if (sim.tick >= MAX_TICKS) {
    sim.done = true;
  }

  sim.world = nextWorld;
  return sim;
}

export function sha256Hex(str) {
  return crypto.createHash("sha256").update(str).digest("hex");
}

export function replayActions(actions, seed = 42, targetWaves = TARGET_WAVES) {
  const sim = createSim(seed, targetWaves);
  for (let i = 0; i < actions.length && !sim.done; i++) {
    stepSim(sim, actions[i]);
  }
  return summarizeSim(sim, actions);
}

export function summarizeSim(sim, actions) {
  const actionsSha = "sha256:" + sha256Hex(JSON.stringify(actions));
  const accuracy = sim.shotsFired > 0 ? sim.kills / sim.shotsFired : 0;
  const bunkerCellsRemaining = countBunkerCells(sim.world.bunkers);
  const digestPayload = {
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    seed: sim.seed,
    target_waves: sim.targetWaves,
    ticks: sim.tick,
    score: sim.world.game.score,
    waves_cleared: sim.wavesCleared,
    lives: sim.world.game.lives,
    deaths: sim.deaths,
    shots_fired: sim.shotsFired,
    kills: sim.kills,
    accuracy_bp: Math.round(accuracy * 10000),
    bunker_cells_remaining: bunkerCellsRemaining,
    final_player_x: Number(sim.world.player.x.toFixed(6)),
    won: sim.won,
    lost: sim.lost,
    invader_bullets_spawned: sim.invaderBulletsSpawned,
    actions_sha256: actionsSha,
  };
  const determinismHash = "sha256:" + sha256Hex(JSON.stringify(digestPayload));
  return {
    ticks: sim.tick,
    score: sim.world.game.score,
    hi_score: sim.world.game.hiScore,
    waves_cleared: sim.wavesCleared,
    lives_remaining: sim.world.game.lives,
    deaths: sim.deaths,
    first_death_tick: sim.firstDeathTick,
    shots_fired: sim.shotsFired,
    kills: sim.kills,
    misses: Math.max(0, sim.shotsFired - sim.kills),
    accuracy: Number(accuracy.toFixed(6)),
    accuracy_pct: Number((accuracy * 100).toFixed(2)),
    bunker_cells_remaining: bunkerCellsRemaining,
    invader_bullets_spawned: sim.invaderBulletsSpawned,
    max_invader_bullets_seen: sim.maxInvaderBulletsSeen,
    won: sim.won,
    lost: sim.lost,
    status: sim.won ? "won" : sim.lost ? "game-over" : "timeout",
    final_player_x: Number(sim.world.player.x.toFixed(4)),
    actions_sha256: actionsSha,
    determinism_hash: determinismHash,
  };
}

// CLI mode: node adapter.mjs --replay <file.json>
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const args = process.argv.slice(2);
  const idx = args.indexOf("--replay");
  if (idx >= 0 && args[idx + 1]) {
    const raw = JSON.parse(fs.readFileSync(args[idx + 1], "utf8"));
    const res = replayActions(raw.actions, raw.rng_seed ?? 42, raw.extra?.target_waves ?? TARGET_WAVES);
    console.log(JSON.stringify(res, null, 2));
    if (res.determinism_hash !== raw.determinism_hash) {
      console.error("HASH MISMATCH!", res.determinism_hash, "!=", raw.determinism_hash);
      process.exit(1);
    }
  } else {
    console.log(JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      upstream_dir: UPSTREAM_DIR,
      tick_rate_hz: TICK_RATE_HZ,
      target_waves: TARGET_WAVES,
    }, null, 2));
  }
}
