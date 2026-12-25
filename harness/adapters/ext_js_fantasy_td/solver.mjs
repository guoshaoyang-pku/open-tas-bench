import fs from "node:fs";
import path from "node:path";
import { Game } from "./core/game.mjs";
import { Bot, DEFAULT_PLAN } from "./core/bot.mjs";
import { COLS, ROWS, STARTING_LIVES, STEP, TOWER_DEFS } from "./core/config.mjs";
import { PATH_PX, gridToPixel, groundDist, isPath } from "./core/iso.mjs";
import { LEVELS, MAX_TICKS, GAME_ID } from "./levels.mjs";
import { buildReplayJson, computeScore, verifyDoubleRun } from "./adapter.mjs";

// Precompute road sample points with normalized progress in [0, 1]
const ROAD_SAMPLES = (() => {
  const out = [];
  const segs = [];
  let total = 0;
  for (let i = 1; i < PATH_PX.length; i++) {
    const [ax, ay] = PATH_PX[i - 1];
    const [bx, by] = PATH_PX[i];
    const len = Math.hypot(bx - ax, by - ay);
    segs.push({ ax, ay, bx, by, len, start: total });
    total += len;
  }
  for (const s of segs) {
    const n = Math.ceil(s.len / 8);
    for (let k = 0; k < n; k++) {
      const f = k / n;
      out.push({
        x: s.ax + (s.bx - s.ax) * f,
        y: s.ay + (s.by - s.ay) * f,
        prog: (s.start + s.len * f) / total,
      });
    }
  }
  return out.slice(4);
})();

// Precompute valid non-path tiles with entrance proximity features per tower kind
const TILE_FEATURES = (() => {
  const map = {};
  for (const kind of Object.keys(TOWER_DEFS)) {
    const r = TOWER_DEFS[kind].range;
    const list = [];
    for (let c = 0; c < COLS; c++) {
      for (let row = 0; row < ROWS; row++) {
        if (isPath(c, row)) continue;
        const [x, y] = gridToPixel(c, row);
        let cov = 0;
        let earlyCov = 0;
        let minProg = 2.0;
        let spawnHit = 0;
        for (const p of ROAD_SAMPLES) {
          if (groundDist(p.x - x, p.y - y) <= r) {
            cov++;
            earlyCov += Math.pow(1 - p.prog, 2.5);
            if (p.prog < minProg) minProg = p.prog;
            if (p.prog < 0.20) spawnHit++;
          }
        }
        if (cov > 0) {
          list.push({ col: c, row, cov, earlyCov, minProg: minProg <= 1 ? minProg : 1, spawnHit });
        }
      }
    }
    map[kind] = list;
  }
  return map;
})();

function recordBaseline(level) {
  const game = new Game(level.rng_seed);
  game.autoplay = false;
  const bot = new Bot(DEFAULT_PLAN, 1.0, Infinity);
  const actions = [];
  let ticks = 0;

  while (game.state !== "victory" && game.state !== "gameover" && ticks < MAX_TICKS) {
    if (game.state === "build" || game.state === "playing") {
      if (bot.plan.length) {
        for (let guard = 0; guard < 4 && bot.next < bot.maxBuys; guard++) {
          const kind = bot.plan[bot.next % bot.plan.length];
          if (game.gold < TOWER_DEFS[kind].cost) break;
          const spot = bot.bestSpot(game, kind);
          if (!spot) break;
          game.select(kind);
          if (game.tryPlace(spot[0], spot[1], kind)) {
            actions.push({ t: ticks, cmd: { type: "place", kind, col: spot[0], row: spot[1] } });
            bot.next++;
          } else {
            break;
          }
        }
      }
      if (game.state === "build") {
        bot.wait += STEP;
        if (bot.wait >= bot.pauseBeforeWave) {
          bot.wait = 0;
          game.startNextWave();
          actions.push({ t: ticks, cmd: { type: "startWave" } });
        }
      }
    }
    game.update(STEP);
    if (game.sounds.length) game.sounds.length = 0;
    ticks++;
  }
  return actions;
}

function chooseSpot(game, kind, cfg) {
  const feats = TILE_FEATURES[kind];
  let best = null;
  let bestScore = -1e9;
  for (let i = 0; i < feats.length; i++) {
    const f = feats[i];
    if (kind !== "airship" && game.groundTowerAt(f.col, f.row)) continue;
    let crowd = 0;
    for (let j = 0; j < game.towers.length; j++) {
      const t = game.towers[j];
      if (!t.flying && Math.abs(t.col - f.col) <= 1 && Math.abs(t.row - f.row) <= 1) crowd++;
    }
    // Airships fly away so prefer spawn-adjacent launch pad
    if (kind === "airship") {
      const s = f.spawnHit * 10 + f.earlyCov * 5 + f.cov;
      if (s > bestScore) {
        bestScore = s;
        best = f;
      }
      continue;
    }
    const s =
      cfg.wCov * f.cov +
      cfg.wEarly * f.earlyCov +
      cfg.wSpawn * f.spawnHit -
      cfg.wMinProg * f.minProg * 100 -
      cfg.wCrowd * crowd;
    if (s > bestScore) {
      bestScore = s;
      best = f;
    }
  }
  return best;
}

function simulatePolicy(level, cfg, record = false) {
  const game = new Game(level.rng_seed);
  game.autoplay = false;
  const actions = record ? [] : null;
  let ticks = 0;
  let planIdx = 0;
  let towersBuilt = 0;

  while (game.state !== "victory" && game.state !== "gameover" && ticks < MAX_TICKS) {
    if (game.state === "build" || game.state === "playing") {
      // Place up to 4 towers per tick according to plan
      for (let guard = 0; guard < 4 && towersBuilt < cfg.maxTowers; guard++) {
        const kind =
          planIdx < cfg.opener.length
            ? cfg.opener[planIdx]
            : cfg.loop[(planIdx - cfg.opener.length) % cfg.loop.length];
        if (game.gold < TOWER_DEFS[kind].cost) break;
        const spot = chooseSpot(game, kind, cfg);
        if (!spot) break;
        game.select(kind);
        if (game.tryPlace(spot.col, spot.row, kind)) {
          if (record) actions.push({ t: ticks, cmd: { type: "place", kind, col: spot.col, row: spot.row } });
          planIdx++;
          towersBuilt++;
        } else {
          break;
        }
      }
      // Instant wave start (0 build-phase delay) unless holding for first tower
      if (game.state === "build" && (game.wave > 0 || towersBuilt >= cfg.minStartTowers)) {
        game.startNextWave();
        if (record) actions.push({ t: ticks, cmd: { type: "startWave" } });
      }
    }
    game.update(STEP);
    if (game.sounds.length) game.sounds.length = 0;
    ticks++;
  }

  const cleared = game.state === "victory";
  const leaks = STARTING_LIVES - game.lives;
  const score = computeScore({
    cleared,
    leaks,
    lives: game.lives,
    kills: game.score,
    gold: game.gold,
    ticks,
    waveReached: game.wave,
  });

  return { score, cleared, leaks, lives: game.lives, kills: game.score, gold: game.gold, ticks, wave: game.wave, towersBuilt, actions };
}

// Deterministic tiny PRNG for search repeatability
function makePrng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KINDS = ["machine_gun", "elf_archer", "crossbow", "rifleman", "artillery", "airship"];

function searchTas(level) {
  const rng = makePrng(1337 + level.rng_seed);
  const candidates = [
    // Spawn-camp DPS opener
    {
      name: "mg_archer_spawn",
      opener: ["machine_gun", "machine_gun", "elf_archer", "machine_gun", "artillery", "airship"],
      loop: ["elf_archer", "machine_gun", "artillery", "crossbow", "airship", "rifleman"],
      wCov: 0.4, wEarly: 3.5, wSpawn: 8.0, wMinProg: 1.5, wCrowd: 1.0, maxTowers: 45, minStartTowers: 2,
    },
    {
      name: "artillery_spawn",
      opener: ["artillery", "artillery", "elf_archer", "machine_gun", "airship"],
      loop: ["artillery", "elf_archer", "machine_gun", "crossbow"],
      wCov: 0.3, wEarly: 4.0, wSpawn: 10.0, wMinProg: 2.0, wCrowd: 0.5, maxTowers: 45, minStartTowers: 2,
    },
    {
      name: "crossbow_spawn",
      opener: ["crossbow", "crossbow", "elf_archer", "machine_gun", "artillery", "airship"],
      loop: ["crossbow", "elf_archer", "artillery", "machine_gun"],
      wCov: 0.2, wEarly: 4.5, wSpawn: 10.0, wMinProg: 2.0, wCrowd: 0.5, maxTowers: 45, minStartTowers: 2,
    },
    {
      name: "rifleman_spawn",
      opener: ["rifleman", "rifleman", "rifleman", "elf_archer", "artillery", "airship"],
      loop: ["elf_archer", "rifleman", "artillery", "machine_gun"],
      wCov: 0.2, wEarly: 4.0, wSpawn: 9.0, wMinProg: 1.8, wCrowd: 0.5, maxTowers: 45, minStartTowers: 2,
    },
    {
      name: "archer_airship_rush",
      opener: ["elf_archer", "elf_archer", "machine_gun", "airship", "artillery", "airship"],
      loop: ["elf_archer", "artillery", "machine_gun", "crossbow"],
      wCov: 0.2, wEarly: 4.0, wSpawn: 12.0, wMinProg: 2.0, wCrowd: 0.5, maxTowers: 45, minStartTowers: 2,
    },
    {
      name: "airship_fast",
      opener: ["airship", "machine_gun", "elf_archer", "airship", "artillery"],
      loop: ["machine_gun", "elf_archer", "artillery", "crossbow"],
      wCov: 0.1, wEarly: 5.0, wSpawn: 12.0, wMinProg: 2.5, wCrowd: 0.0, maxTowers: 45, minStartTowers: 1,
    },
    {
      name: "pure_mg_swarm",
      opener: ["machine_gun", "machine_gun", "machine_gun", "machine_gun", "elf_archer", "elf_archer"],
      loop: ["machine_gun", "elf_archer", "crossbow", "artillery"],
      wCov: 0.1, wEarly: 5.0, wSpawn: 14.0, wMinProg: 3.0, wCrowd: 0.0, maxTowers: 50, minStartTowers: 2,
    },
    {
      name: "default_zero_pause",
      opener: [...DEFAULT_PLAN],
      loop: [...DEFAULT_PLAN],
      wCov: 1.0, wEarly: 0.0, wSpawn: 0.0, wMinProg: 0.0, wCrowd: 3.0, maxTowers: 50, minStartTowers: 2,
    },
  ];

  // Add 40 randomized coarse candidates
  for (let i = 0; i < 40; i++) {
    const opLen = 4 + Math.floor(rng() * 5);
    const loLen = 3 + Math.floor(rng() * 5);
    const opener = Array.from({ length: opLen }, () => KINDS[Math.floor(rng() * KINDS.length)]);
    const loop = Array.from({ length: loLen }, () => KINDS[Math.floor(rng() * KINDS.length)]);
    candidates.push({
      name: `rand_${i}`,
      opener,
      loop,
      wCov: rng() * 1.5,
      wEarly: rng() * 8.0,
      wSpawn: rng() * 18.0,
      wMinProg: rng() * 4.0,
      wCrowd: rng() * 3.0,
      maxTowers: 55,
      minStartTowers: 1 + Math.floor(rng() * 2),
    });
  }

  let bestCfg = null;
  let bestRes = null;
  let evals = 0;

  for (const cfg of candidates) {
    const r = simulatePolicy(level, cfg, false);
    evals++;
    if (!bestRes || r.score > bestRes.score) {
      bestRes = r;
      bestCfg = cfg;
    }
  }

  // Phase 2: 80 local mutations around the best candidate
  for (let m = 0; m < 80; m++) {
    const cand = {
      ...bestCfg,
      opener: [...bestCfg.opener],
      loop: [...bestCfg.loop],
    };
    const rType = rng();
    if (rType < 0.35) {
      // Mutate an opener slot
      const idx = Math.floor(rng() * cand.opener.length);
      cand.opener[idx] = KINDS[Math.floor(rng() * KINDS.length)];
    } else if (rType < 0.65) {
      // Mutate a loop slot
      const idx = Math.floor(rng() * cand.loop.length);
      cand.loop[idx] = KINDS[Math.floor(rng() * KINDS.length)];
    } else if (rType < 0.85) {
      // Tweak spawn-camp weights
      cand.wCov = Math.max(0, cand.wCov + (rng() - 0.5) * 0.6);
      cand.wEarly = Math.max(0, cand.wEarly + (rng() - 0.5) * 3.0);
      cand.wSpawn = Math.max(0, cand.wSpawn + (rng() - 0.5) * 6.0);
      cand.wMinProg = Math.max(0, cand.wMinProg + (rng() - 0.5) * 1.5);
      cand.wCrowd = Math.max(0, cand.wCrowd + (rng() - 0.5) * 1.2);
    } else {
      // Append or trim an opener slot
      if (cand.opener.length < 10 && rng() < 0.5) cand.opener.push(KINDS[Math.floor(rng() * KINDS.length)]);
      else if (cand.opener.length > 3) cand.opener.splice(Math.floor(rng() * cand.opener.length), 1);
    }
    const r = simulatePolicy(level, cand, false);
    evals++;
    if (r.score > bestRes.score) {
      bestRes = r;
      bestCfg = cand;
    }
  }

  const finalSim = simulatePolicy(level, bestCfg, true);
  return { bestCfg, actions: finalSim.actions, evals };
}

const OUT_DIR = process.argv[2] || "/dev/shm/fantasy_td_work/runs";
fs.mkdirSync(OUT_DIR, { recursive: true });

const summary = {
  game_id: GAME_ID,
  generated_at: new Date().toISOString(),
  levels: [],
};

for (const level of LEVELS) {
  console.log(`\n=== Level ${level.level_id} (seed ${level.rng_seed}) ===`);
  const baseActions = recordBaseline(level);
  const baseVerified = verifyDoubleRun(level, baseActions);
  const baseFile = `${GAME_ID}_${level.level_id}_baseline_default_bot_seed${level.rng_seed}.json`;
  const baseJson = buildReplayJson({
    level,
    agent_id: "baseline_default_bot",
    actions: baseActions,
    verified: baseVerified,
    notes: "Upstream Bot (DEFAULT_PLAN, pauseBeforeWave=1.0s, road coverage minus crowding penalty) recorded as explicit tick-level actions.",
    extra: { solver_type: "baseline" },
  });
  fs.writeFileSync(path.join(OUT_DIR, baseFile), JSON.stringify(baseJson, null, 2));

  const { bestCfg, actions: tasActions, evals } = searchTas(level);
  const tasVerified = verifyDoubleRun(level, tasActions);
  const tasFile = `${GAME_ID}_${level.level_id}_tas_spawn_speedrun_seed${level.rng_seed}.json`;
  const tasJson = buildReplayJson({
    level,
    agent_id: "tas_spawn_speedrun",
    actions: tasActions,
    verified: tasVerified,
    notes: `Zero-pause spawn-camp TAS search (${evals} evals: 48 coarse + 80 local mutations). Opener=[${bestCfg.opener.join(",")}], Loop=[${bestCfg.loop.join(",")}].`,
    extra: {
      solver_type: "tas",
      search_evals: evals,
      tas_config: {
        opener: bestCfg.opener,
        loop: bestCfg.loop,
        wCov: Number(bestCfg.wCov.toFixed(3)),
        wEarly: Number(bestCfg.wEarly.toFixed(3)),
        wSpawn: Number(bestCfg.wSpawn.toFixed(3)),
        wMinProg: Number(bestCfg.wMinProg.toFixed(3)),
        wCrowd: Number(bestCfg.wCrowd.toFixed(3)),
        minStartTowers: bestCfg.minStartTowers,
      },
    },
  });
  fs.writeFileSync(path.join(OUT_DIR, tasFile), JSON.stringify(tasJson, null, 2));

  const bs = baseVerified.canonicalState;
  const ts = tasVerified.canonicalState;
  console.log(
    `BASE: cleared=${bs.cleared ?? baseVerified.cleared} score=${baseVerified.score} ticks=${bs.ticks} lives=${bs.lives} leaks=${bs.leaks} kills=${bs.kills} gold=${bs.gold} towers=${bs.towers_built} hash=${baseVerified.determinism_hash.slice(0, 20)}...`
  );
  console.log(
    `TAS : cleared=${ts.cleared ?? tasVerified.cleared} score=${tasVerified.score} ticks=${ts.ticks} lives=${ts.lives} leaks=${ts.leaks} kills=${ts.kills} gold=${ts.gold} towers=${ts.towers_built} hash=${tasVerified.determinism_hash.slice(0, 20)}... (saved ${bs.ticks - ts.ticks} ticks)`
  );

  summary.levels.push({
    level_id: level.level_id,
    rng_seed: level.rng_seed,
    baseline: {
      file: baseFile,
      final_score: baseVerified.score,
      cleared: baseVerified.cleared,
      ticks: bs.ticks,
      time_s: bs.time_s,
      lives: bs.lives,
      leaks: bs.leaks,
      kills: bs.kills,
      gold: bs.gold,
      towers_built: bs.towers_built,
      towers_lost: bs.towers_lost,
      airships_bought: bs.airships_bought,
      determinism_hash: baseVerified.determinism_hash,
      actions_sha256: baseVerified.actions_sha256,
    },
    tas: {
      file: tasFile,
      final_score: tasVerified.score,
      cleared: tasVerified.cleared,
      ticks: ts.ticks,
      time_s: ts.time_s,
      lives: ts.lives,
      leaks: ts.leaks,
      kills: ts.kills,
      gold: ts.gold,
      towers_built: ts.towers_built,
      towers_lost: ts.towers_lost,
      airships_bought: ts.airships_bought,
      evals,
      determinism_hash: tasVerified.determinism_hash,
      actions_sha256: tasVerified.actions_sha256,
    },
    delta_score: tasVerified.score - baseVerified.score,
    ticks_saved: bs.ticks - ts.ticks,
  });
}

fs.writeFileSync("/dev/shm/fantasy_td_work/adapter/summary.json", JSON.stringify(summary, null, 2));
console.log("\nDone. Summary saved to /dev/shm/fantasy_td_work/adapter/summary.json");
