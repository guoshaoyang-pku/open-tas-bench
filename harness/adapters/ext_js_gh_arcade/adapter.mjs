import crypto from "node:crypto";
import {
  landerConfig,
  landerRules,
  glideConfig,
  glideCave,
  glideRules,
  astroConfig,
  astroRules,
} from "./dist/engine_bundle.mjs";

export const COMMIT_SHA = "gh_arcade_batch34";
export const TICK_RATE_HZ = 60;
export const DT = 1 / TICK_RATE_HZ;

// --- Deterministic PRNG (mulberry32, identical to shared/rng.ts) ---
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeDice(seed) {
  const next = mulberry32(seed);
  return {
    next,
    between: (min, max) => min + Math.floor(next() * (max - min + 1)),
    float: (min, max) => min + next() * (max - min),
    chance: (p) => next() < p,
    pick: (list) => list[Math.floor(next() * list.length)],
  };
}

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

// =====================================================================
// GAME 1: ext_js_gh_arcade_lander (Neon Lander, stage 3 with wind)
// =====================================================================
export const LANDER_GAME_ID = "ext_js_gh_arcade_lander";
export const LANDER_LEVEL_ID = "stage3_wind";
export const LANDER_STAGE = 3;
export const LANDER_MAX_TICKS = 3600;

export function encodeLanderAction(turn, thrust) {
  const t = turn < 0 ? "L" : turn > 0 ? "R" : "";
  const th = thrust ? "T" : "";
  return t + th || ".";
}

export function decodeLanderAction(code) {
  return {
    turn: code.includes("L") ? -1 : code.includes("R") ? 1 : 0,
    thrust: code.includes("T"),
  };
}

export function createLanderEnv(seed, stage = LANDER_STAGE) {
  const rng = mulberry32(seed);
  const stageData = landerRules.buildStage(stage, rng);
  return {
    stage: stageData,
    lander: { ...stageData.spawn },
    fuel: stageData.fuel,
    tick: 0,
    done: false,
    outcome: { kind: "flying" },
    score: 0,
    scoreBreakdown: null,
    fuelUsed: 0,
  };
}

export function stepLanderEnv(env, actionCode) {
  if (env.done) return env;
  const input = decodeLanderAction(actionCode);
  const prevFuel = env.fuel;
  const res = landerRules.stepLander(
    env.lander,
    input,
    { gravity: env.stage.gravity, wind: env.stage.wind },
    env.fuel,
    DT,
  );
  env.lander = res.lander;
  env.fuel = res.fuel;
  env.fuelUsed += prevFuel - res.fuel;
  env.tick += 1;

  const outcome = landerRules.touchdown(env.lander, env.stage.ground, env.stage.pad);
  if (outcome.kind === "landed") {
    env.done = true;
    env.outcome = outcome;
    const padWidth = env.stage.pad.x2 - env.stage.pad.x1;
    env.scoreBreakdown = landerRules.landingPoints(
      env.stage.stage,
      padWidth,
      env.fuel,
      env.lander.vy,
    );
    env.score = env.scoreBreakdown.total;
  } else if (outcome.kind === "crashed") {
    env.done = true;
    env.outcome = outcome;
    env.score = 0;
  } else if (env.tick >= LANDER_MAX_TICKS) {
    env.done = true;
    env.outcome = { kind: "timeout" };
    env.score = 0;
  }
  return env;
}

export function replayLander(seed, actions) {
  const env = createLanderEnv(seed);
  const trace = [];
  for (let i = 0; i < actions.length; i++) {
    stepLanderEnv(env, actions[i]);
    if (i % 10 === 0 || env.done) {
      trace.push([
        env.tick,
        +env.lander.x.toFixed(3),
        +env.lander.y.toFixed(3),
        +env.lander.vx.toFixed(3),
        +env.lander.vy.toFixed(3),
        +env.lander.angle.toFixed(4),
        +env.fuel.toFixed(3),
        env.outcome.kind,
      ]);
    }
    if (env.done) break;
  }
  const stateHash = sha256Hex(
    JSON.stringify({
      game: LANDER_GAME_ID,
      seed,
      stage: LANDER_STAGE,
      tick: env.tick,
      outcome: env.outcome,
      score: env.score,
      lander: {
        x: +env.lander.x.toFixed(6),
        y: +env.lander.y.toFixed(6),
        vx: +env.lander.vx.toFixed(6),
        vy: +env.lander.vy.toFixed(6),
        angle: +env.lander.angle.toFixed(6),
      },
      fuel: +env.fuel.toFixed(6),
      trace,
    }),
  );
  return {
    game_id: LANDER_GAME_ID,
    level_id: LANDER_LEVEL_ID,
    rng_seed: seed,
    final_score: env.score,
    frames_or_moves: env.tick,
    solved: env.outcome.kind === "landed",
    determinism_hash: stateHash,
    actions_sha256: sha256Hex(JSON.stringify(actions)),
    extra: {
      stage: LANDER_STAGE,
      gravity: env.stage.gravity,
      wind: env.stage.wind,
      pad_width: env.stage.pad.x2 - env.stage.pad.x1,
      pad_x1: env.stage.pad.x1,
      pad_x2: env.stage.pad.x2,
      pad_y: env.stage.pad.y,
      outcome: env.outcome.kind,
      crash_reason: env.outcome.reason || null,
      fuel_start: env.stage.fuel,
      fuel_left: +env.fuel.toFixed(3),
      fuel_used: +env.fuelUsed.toFixed(3),
      touchdown_vx: +env.lander.vx.toFixed(3),
      touchdown_vy: +env.lander.vy.toFixed(3),
      touchdown_angle: +env.lander.angle.toFixed(4),
      score_breakdown: env.scoreBreakdown,
      solved: env.outcome.kind === "landed",
    },
  };
}

// =====================================================================
// GAME 2: ext_js_gh_arcade_glide (Neon Glide, 1500m w/ spikes/blocks/gates)
// =====================================================================
export const GLIDE_GAME_ID = "ext_js_gh_arcade_glide";
export const GLIDE_LEVEL_ID = "run_1500m_all_hazards";
export const GLIDE_TARGET_SCROLL = 15000;
export const GLIDE_MAX_TICKS = 6000;

export function createGlideEnv(seed) {
  const rng = mulberry32(seed);
  const cave = new glideCave.Cave(rng);
  const flight = {
    scroll: 0,
    glider: { y: glideCave.START_Y, vy: 0 },
    tally: glideRules.newTally(),
    hovering: true,
  };
  cave.extendTo(glideConfig.WIDTH + glideConfig.SEGMENT * 2);
  return {
    cave,
    flight,
    tick: 0,
    done: false,
    crashed: false,
    reachedTarget: false,
    score: 0,
  };
}

export function cloneGlideFlight(flight) {
  return {
    scroll: flight.scroll,
    glider: { y: flight.glider.y, vy: flight.glider.vy },
    tally: { ...flight.tally },
    hovering: flight.hovering,
  };
}

export function stepGlideEnv(env, actionCode) {
  if (env.done) return env;
  const thrust = actionCode === "T";
  const res = glideRules.flyStep(env.flight, env.cave, thrust, DT);
  env.tick += 1;
  env.score = glideRules.runScore(env.flight.scroll, env.flight.tally.bonus);
  if (res.crashed) {
    env.done = true;
    env.crashed = true;
  } else if (env.flight.scroll >= GLIDE_TARGET_SCROLL) {
    env.done = true;
    env.reachedTarget = true;
  } else if (env.tick >= GLIDE_MAX_TICKS) {
    env.done = true;
  }
  return env;
}

export function replayGlide(seed, actions) {
  const env = createGlideEnv(seed);
  const trace = [];
  for (let i = 0; i < actions.length; i++) {
    stepGlideEnv(env, actions[i]);
    if (i % 30 === 0 || env.done) {
      trace.push([
        env.tick,
        +env.flight.scroll.toFixed(2),
        +env.flight.glider.y.toFixed(2),
        +env.flight.glider.vy.toFixed(2),
        env.flight.tally.orbs,
        env.flight.tally.streak,
        env.score,
      ]);
    }
    if (env.done) break;
  }
  const metres = glideRules.metresFlown(env.flight.scroll);
  const stateHash = sha256Hex(
    JSON.stringify({
      game: GLIDE_GAME_ID,
      seed,
      tick: env.tick,
      crashed: env.crashed,
      reachedTarget: env.reachedTarget,
      scroll: +env.flight.scroll.toFixed(6),
      y: +env.flight.glider.y.toFixed(6),
      vy: +env.flight.glider.vy.toFixed(6),
      tally: env.flight.tally,
      score: env.score,
      trace,
    }),
  );
  return {
    game_id: GLIDE_GAME_ID,
    level_id: GLIDE_LEVEL_ID,
    rng_seed: seed,
    final_score: env.score,
    frames_or_moves: env.tick,
    solved: env.reachedTarget && !env.crashed,
    determinism_hash: stateHash,
    actions_sha256: sha256Hex(JSON.stringify(actions)),
    extra: {
      metres,
      target_metres: Math.floor(GLIDE_TARGET_SCROLL / glideConfig.PX_PER_METRE),
      crashed: env.crashed,
      reached_target: env.reachedTarget,
      orbs_collected: env.flight.tally.orbs,
      orb_bonus: env.flight.tally.bonus,
      best_multiplier: env.flight.tally.bestMultiplier,
      final_streak: env.flight.tally.streak,
      solved: env.reachedTarget && !env.crashed,
    },
  };
}

// =====================================================================
// GAME 3: ext_js_gh_arcade_astro (Astro Blaster, waves 1..3, UFO wave 3)
// =====================================================================
export const ASTRO_GAME_ID = "ext_js_gh_arcade_astro";
export const ASTRO_LEVEL_ID = "waves_3_0death";
export const ASTRO_TARGET_WAVES = 3;
export const ASTRO_MAX_TICKS = 18000;

export function encodeAstroAction(turn, thrust, fire) {
  const s = (turn < 0 ? "L" : turn > 0 ? "R" : "") + (thrust ? "T" : "") + (fire ? "F" : "");
  return s || ".";
}

export function decodeAstroAction(code) {
  return {
    turn: code.includes("L") ? -1 : code.includes("R") ? 1 : 0,
    thrust: code.includes("T"),
    fire: code.includes("F"),
  };
}

function spawnAstroWave(env) {
  const count = astroRules.waveRockCount(env.wave);
  for (let i = 0; i < count; i++) {
    const spot = astroRules.waveRockSpot(env.dice, env.ship);
    env.rocks.push(astroRules.makeRock(spot.x, spot.y, 3, env.wave, env.dice));
  }
  env.waveRocksTotal = count;
  if (env.wave >= astroConfig.UFO_FIRST_WAVE) {
    env.ufoTimerMs = astroRules.ufoWait(env.dice);
  }
}

export function createAstroEnv(seed) {
  const env = {
    dice: makeDice(seed),
    ufoDice: makeDice(seed ^ 0x9e3779b9),
    ship: {
      x: astroConfig.WIDTH / 2,
      y: astroConfig.HEIGHT / 2,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
    },
    rocks: [],
    bullets: [],
    ufo: null,
    ufoTimerMs: 0,
    fireCooldownMs: 0,
    invulnMs: astroConfig.INVULNERABLE_MS,
    respawnMs: 0,
    lives: astroConfig.START_LIVES,
    deaths: 0,
    nextExtraLife: astroConfig.EXTRA_LIFE_EVERY,
    wave: 1,
    wavesCleared: 0,
    waveClearTicks: {},
    waveRocksTotal: 0,
    score: 0,
    rocksDestroyed: { 3: 0, 2: 0, 1: 0 },
    ufosKilled: 0,
    shotsFired: 0,
    hits: 0,
    tick: 0,
    done: false,
    endReason: null,
  };
  spawnAstroWave(env);
  return env;
}

export function stepAstroEnv(env, actionCode) {
  if (env.done) return env;
  const dtMs = DT * 1000;
  const input = decodeAstroAction(actionCode);
  env.tick += 1;

  if (env.fireCooldownMs > 0) env.fireCooldownMs = Math.max(0, env.fireCooldownMs - dtMs);
  if (env.invulnMs > 0) env.invulnMs = Math.max(0, env.invulnMs - dtMs);

  // Move ship or handle respawn
  if (env.respawnMs > 0) {
    env.respawnMs = Math.max(0, env.respawnMs - dtMs);
    if (env.respawnMs === 0) {
      env.ship = {
        x: astroConfig.WIDTH / 2,
        y: astroConfig.HEIGHT / 2,
        vx: 0,
        vy: 0,
        angle: -Math.PI / 2,
      };
      env.invulnMs = astroConfig.INVULNERABLE_MS;
    }
  } else {
    astroRules.flyShip(env.ship, input.turn, input.thrust, DT);
    const playerBullets = env.bullets.filter((b) => !b.hostile).length;
    if (input.fire && env.fireCooldownMs <= 0 && playerBullets < astroConfig.MAX_BULLETS) {
      env.bullets.push(astroRules.shipBullet(env.ship));
      env.fireCooldownMs = astroConfig.FIRE_COOLDOWN_MS;
      env.shotsFired += 1;
    }
  }

  // Move rocks
  for (const r of env.rocks) astroRules.moveRock(r, DT);

  // Move bullets & drop expired
  for (let i = env.bullets.length - 1; i >= 0; i--) {
    astroRules.moveBullet(env.bullets[i], DT);
    if (env.bullets[i].life <= 0) env.bullets.splice(i, 1);
  }

  // Saucer spawn & update
  if (!env.ufo && astroRules.ufoMayCome(env.wave, env.rocks.length, env.done, false)) {
    env.ufoTimerMs -= dtMs;
    if (env.ufoTimerMs <= 0) {
      env.ufo = astroRules.spawnUfo(env.wave, env.ufoDice);
    }
  }
  if (env.ufo) {
    const left = astroRules.moveUfo(env.ufo, DT);
    if (left) {
      env.ufo = null;
      env.ufoTimerMs = astroRules.ufoWait(env.ufoDice);
    } else {
      env.ufo.fireIn -= dtMs;
      if (env.ufo.fireIn <= 0 && env.respawnMs <= 0) {
        env.bullets.push(astroRules.ufoBullet(env.ufo, env.ship, env.wave, env.ufoDice));
        env.ufo.fireIn = astroConfig.UFO_FIRE_MS;
      }
    }
  }

  // Bullet vs rock
  const newRocks = [];
  for (let bi = env.bullets.length - 1; bi >= 0; bi--) {
    const b = env.bullets[bi];
    let hitSomething = false;
    if (env.ufo && astroRules.bulletHitsUfo(b, env.ufo)) {
      env.score += astroConfig.UFO_POINTS;
      env.ufosKilled += 1;
      env.hits += 1;
      env.ufo = null;
      env.ufoTimerMs = astroRules.ufoWait(env.ufoDice);
      env.bullets.splice(bi, 1);
      hitSomething = true;
    }
    if (hitSomething) continue;
    for (let ri = env.rocks.length - 1; ri >= 0; ri--) {
      const r = env.rocks[ri];
      if (astroRules.bulletHitsRock(b, r)) {
        if (!b.hostile) {
          env.score += astroRules.rockPoints(r.size);
          env.hits += 1;
          env.rocksDestroyed[r.size] += 1;
        }
        const nextSize = astroRules.splitSize(r.size);
        if (nextSize) {
          newRocks.push(astroRules.makeRock(r.x, r.y, nextSize, env.wave, env.dice));
          newRocks.push(astroRules.makeRock(r.x, r.y, nextSize, env.wave, env.dice));
        }
        env.rocks.splice(ri, 1);
        env.bullets.splice(bi, 1);
        break;
      }
    }
  }
  if (newRocks.length) env.rocks.push(...newRocks);

  // Extra life check
  while (astroRules.earnsExtraLife(env.score, env.nextExtraLife)) {
    env.lives += 1;
    env.nextExtraLife += astroConfig.EXTRA_LIFE_EVERY;
  }

  // Ship collision
  if (env.respawnMs <= 0 && env.invulnMs <= 0) {
    let died = false;
    for (const r of env.rocks) {
      if (astroRules.shipHitsRock(env.ship, r)) {
        died = true;
        break;
      }
    }
    if (!died && env.ufo && astroRules.shipHitsUfo(env.ship, env.ufo)) died = true;
    if (!died) {
      for (const b of env.bullets) {
        if (astroRules.bulletHitsShip(b, env.ship)) {
          died = true;
          break;
        }
      }
    }
    if (died) {
      env.deaths += 1;
      env.lives -= 1;
      if (env.lives <= 0) {
        env.done = true;
        env.endReason = "game_over";
        return env;
      }
      env.respawnMs = astroConfig.RESPAWN_DELAY_MS;
    }
  }

  // Wave clear check
  if (env.rocks.length === 0) {
    env.wavesCleared += 1;
    env.waveClearTicks[env.wave] = env.tick;
    if (env.wavesCleared >= ASTRO_TARGET_WAVES) {
      env.done = true;
      env.endReason = "target_waves_cleared";
    } else {
      env.wave += 1;
      spawnAstroWave(env);
    }
  } else if (env.tick >= ASTRO_MAX_TICKS) {
    env.done = true;
    env.endReason = "timeout";
  }

  return env;
}

export function replayAstro(seed, actions) {
  const env = createAstroEnv(seed);
  const trace = [];
  for (let i = 0; i < actions.length; i++) {
    stepAstroEnv(env, actions[i]);
    if (i % 60 === 0 || env.done) {
      trace.push([
        env.tick,
        env.wave,
        env.rocks.length,
        env.score,
        env.deaths,
        +env.ship.x.toFixed(2),
        +env.ship.y.toFixed(2),
      ]);
    }
    if (env.done) break;
  }
  const stateHash = sha256Hex(
    JSON.stringify({
      game: ASTRO_GAME_ID,
      seed,
      tick: env.tick,
      endReason: env.endReason,
      score: env.score,
      wavesCleared: env.wavesCleared,
      deaths: env.deaths,
      shotsFired: env.shotsFired,
      hits: env.hits,
      trace,
    }),
  );
  return {
    game_id: ASTRO_GAME_ID,
    level_id: ASTRO_LEVEL_ID,
    rng_seed: seed,
    final_score: env.score,
    frames_or_moves: env.tick,
    solved: env.wavesCleared >= ASTRO_TARGET_WAVES,
    determinism_hash: stateHash,
    actions_sha256: sha256Hex(JSON.stringify(actions)),
    extra: {
      waves_cleared: env.wavesCleared,
      wave_reached: env.wave,
      wave_clear_ticks: env.waveClearTicks,
      deaths: env.deaths,
      lives_remaining: env.lives,
      shots_fired: env.shotsFired,
      hits: env.hits,
      accuracy: env.shotsFired > 0 ? +(env.hits / env.shotsFired).toFixed(4) : 0,
      rocks_destroyed: env.rocksDestroyed,
      ufos_killed: env.ufosKilled,
      end_reason: env.endReason,
      solved: env.wavesCleared >= ASTRO_TARGET_WAVES,
    },
  };
}
