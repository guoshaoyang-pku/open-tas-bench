// TAS v2 solver for okamyuji/space-invaders (ext_js_okamyuji_invaders)
// Fixes off-by-one cooldown scheduling (36t vs 37t), adds exact swarm-projected
// shot-cadence targeting, edge-column sniping, wider exact bullet-dodge lookahead,
// and wave-level beam search across diverse tactical biases.
// Double-run SHA-256 + replay verified. Writes *_tas_v2_seed{42,99}.json only.

import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  TICK_RATE_HZ,
  TARGET_WAVES,
  MAX_TICKS,
  PLAYER_SPEED,
  DT,
  advance,
  createSim,
  cloneSim,
  stepSim,
  replayActions,
  summarizeSim,
} from "./adapter.mjs";

const RUNS_DIR = process.env.RUNS_DIR || "/tmp/open-tas-bench/submissions/runs";

const BULLET_W = 2;
const BULLET_H = 6;
const PLAYER_H = 8;
const PLAYER_BULLET_SPEED = 360;
const SWARM_TICK_BASE = 0.6;
const FIELD_TOP = 0;
const STEP_PX = PLAYER_SPEED * DT;

function isCooldownReadyNextTick(player) {
  return player.alive && player.fireCooldown - DT <= 1e-12;
}

function ticksUntilReady(player) {
  if (!player.alive) return 9999;
  let cd = player.fireCooldown;
  let t = 0;
  while (t < 45) {
    cd = Math.max(0, cd - DT);
    t++;
    if (cd <= 1e-12) return t;
  }
  return 45;
}

function projectSwarmState(world, dtTicks) {
  const invs = world.swarm.invaders;
  const n = invs.length;
  let alive = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < n; i++) {
    const inv = invs[i];
    if (inv.alive) {
      alive++;
      if (inv.x < minX) minX = inv.x;
      if (inv.x + inv.w > maxX) maxX = inv.x + inv.w;
    }
  }
  let ox = 0;
  let oy = 0;
  let dir = world.swarm.dir;
  let stepAccum = world.stepAccum;
  if (alive === 0) return { alive: 0, minX, maxX, ox, oy, dir, stepAccum };

  const tickInterval = Math.max(0.05, SWARM_TICK_BASE * (alive / (n || 1)));
  const fieldLeft = world.swarm.field.left;
  const fieldRight = world.swarm.field.right;

  for (let t = 0; t < dtTicks; t++) {
    stepAccum += DT;
    while (stepAccum >= tickInterval) {
      const dx = dir * 4;
      const curMin = minX + ox;
      const curMax = maxX + ox;
      if ((dir === 1 && curMax + dx > fieldRight) || (dir === -1 && curMin + dx < fieldLeft)) {
        dir = dir === 1 ? -1 : 1;
        oy += 8;
      } else {
        ox += dx;
      }
      stepAccum -= tickInterval;
    }
  }
  return { alive, minX, maxX, ox, oy, dir, stepAccum };
}

function simulateShotFromProj(world, proj, originX, maxFlight = 50) {
  if (proj.alive === 0) {
    return { hitInvader: false, hitBunker: false, flight: maxFlight, row: -1, col: -1, y: 0, value: 0 };
  }
  const invs = world.swarm.invaders;
  const n = invs.length;
  const tickInterval = Math.max(0.05, SWARM_TICK_BASE * (proj.alive / (n || 1)));
  const fieldLeft = world.swarm.field.left;
  const fieldRight = world.swarm.field.right;
  const bunkers = world.bunkers;

  let ox = proj.ox;
  let oy = proj.oy;
  let dir = proj.dir;
  let stepAccum = proj.stepAccum;
  let by = world.player.y;
  const bl = originX - BULLET_W / 2;
  const br = originX + BULLET_W / 2;

  for (let t = 1; t <= maxFlight; t++) {
    by -= PLAYER_BULLET_SPEED * DT;
    if (by < FIELD_TOP) break;

    stepAccum += DT;
    while (stepAccum >= tickInterval) {
      const dx = dir * 4;
      const curMin = proj.minX + ox;
      const curMax = proj.maxX + ox;
      if ((dir === 1 && curMax + dx > fieldRight) || (dir === -1 && curMin + dx < fieldLeft)) {
        dir = dir === 1 ? -1 : 1;
        oy += 8;
      } else {
        ox += dx;
      }
      stepAccum -= tickInterval;
    }

    const bt = by;
    const bb = by + BULLET_H;

    // Quick vertical reject before checking bunkers (bunkers are y=210..234)
    if (bt >= 195 && bb <= 240) {
      for (let bi = 0; bi < bunkers.length; bi++) {
        const bk = bunkers[bi];
        const bw = bk.cols * bk.cellSize;
        if (bl >= bk.x + bw || br <= bk.x) continue;
        const bh = bk.rows * bk.cellSize;
        if (bt >= bk.y + bh || bb <= bk.y) continue;
        for (let r = 0; r < bk.rows; r++) {
          const cy = bk.y + r * bk.cellSize;
          if (!(bt < cy + bk.cellSize && bb > cy)) continue;
          for (let c = 0; c < bk.cols; c++) {
            if (!bk.cells[r * bk.cols + c]) continue;
            const cx = bk.x + c * bk.cellSize;
            if (bl < cx + bk.cellSize && br > cx) {
              // In upstream, invaders are checked before bunkers, so only return
              // hitBunker if no invader is already colliding this tick.
              for (let i = 0; i < n; i++) {
                const inv = invs[i];
                if (!inv.alive) continue;
                const ix = inv.x + ox;
                const iy = inv.y + oy;
                if (bl < ix + inv.w && br > ix && bt < iy + inv.h && bb > iy) {
                  return { hitInvader: true, hitBunker: false, flight: t, row: inv.row, col: inv.col, y: iy, value: inv.value };
                }
              }
              return { hitInvader: false, hitBunker: true, flight: t, row: -1, col: -1, y: cy, value: 0 };
            }
          }
        }
      }
    }

    for (let i = 0; i < n; i++) {
      const inv = invs[i];
      if (!inv.alive) continue;
      const ix = inv.x + ox;
      const iy = inv.y + oy;
      if (bl < ix + inv.w && br > ix && bt < iy + inv.h && bb > iy) {
        return { hitInvader: true, hitBunker: false, flight: t, row: inv.row, col: inv.col, y: iy, value: inv.value };
      }
    }
  }
  return { hitInvader: false, hitBunker: false, flight: maxFlight, row: -1, col: -1, y: 0, value: 0 };
}

function bulletThreatAt(world, playerX, horizonTicks = 48, margin = 3.5) {
  const bullets = world.invaderBullets;
  if (bullets.length === 0) return 0;
  const py = world.player.y;
  const pw = world.player.width;
  const pLeft = playerX - margin;
  const pRight = playerX + pw + margin;
  let danger = 0;

  for (let i = 0; i < bullets.length; i++) {
    const b = bullets[i];
    if (b.vy <= 0) continue;
    const bLeft = b.x - BULLET_W / 2;
    const bRight = b.x + BULLET_W / 2;
    if (!(bLeft < pRight && bRight > pLeft)) continue;

    const tEnter = (py - (b.y + BULLET_H)) / b.vy;
    const tExit = (py + PLAYER_H - b.y) / b.vy;
    if (tExit < 0) continue;
    const ticksEnter = tEnter * TICK_RATE_HZ;
    if (ticksEnter > horizonTicks) continue;

    let blocked = false;
    const bunkers = world.bunkers;
    for (let bi = 0; bi < bunkers.length && !blocked; bi++) {
      const bk = bunkers[bi];
      const bw = bk.cols * bk.cellSize;
      const bh = bk.rows * bk.cellSize;
      if (bRight <= bk.x || bLeft >= bk.x + bw) continue;
      if (bk.y + bh <= b.y || bk.y >= py) continue;
      const cMin = Math.max(0, Math.floor((bLeft - bk.x) / bk.cellSize));
      const cMax = Math.min(bk.cols - 1, Math.floor((bRight - bk.x) / bk.cellSize));
      for (let r = 0; r < bk.rows && !blocked; r++) {
        const cy = bk.y + r * bk.cellSize;
        if (cy + bk.cellSize <= b.y || cy >= py) continue;
        for (let c = cMin; c <= cMax; c++) {
          if (bk.cells[r * bk.cols + c]) {
            blocked = true;
            break;
          }
        }
      }
    }
    if (blocked) continue;

    const tti = Math.max(0.01, ticksEnter);
    if (ticksEnter <= 26) danger += 1000 / tti;
    else danger += 120 / tti;
  }
  return danger;
}

function survivalHorizon(world, axis, lookTicks = 32) {
  let w = world;
  const startLives = w.game.lives;
  for (let t = 0; t < lookTicks; t++) {
    w = advance(w, { axis, fire: false }, DT);
    if (w.game.lives < startLives || w.game.status === "game-over") return t;
  }
  return lookTicks;
}

function evaluateSafety(world, lookTicks = 32) {
  if (world.invaderBullets.length === 0) {
    return { safety: { "-1": lookTicks, "0": lookTicks, "1": lookTicks }, bestSafety: lookTicks, safeAxes: [-1, 0, 1] };
  }
  const safety = {};
  let bestSafety = -1;
  for (const axis of [-1, 0, 1]) {
    const w1 = advance(world, { axis, fire: false }, DT);
    if (w1.game.lives < world.game.lives || w1.game.status === "game-over") {
      safety[axis] = -1;
      continue;
    }
    let surv = survivalHorizon(w1, axis, lookTicks);
    if (surv < lookTicks) {
      for (const a2 of [0, -axis]) {
        const s2 = survivalHorizon(w1, a2, lookTicks);
        if (s2 > surv) surv = s2;
        if (surv >= lookTicks) break;
      }
    }
    safety[axis] = surv;
    if (surv > bestSafety) bestSafety = surv;
  }
  let safeAxes = [-1, 0, 1].filter((a) => safety[a] === bestSafety);
  if (safeAxes.length === 0) safeAxes = [0];
  return { safety, bestSafety, safeAxes };
}

function makePolicy(opts) {
  const {
    edgeBonus = 22,
    lowBonus = 0.14,
    speedBonus = 1.6,
    centerPull = 0.08,
    futureGapWeight = 1.0,
    lookTicks = 34,
    dangerWeight = 2.5,
    fireThreatPenalty = 0.5,
    targetBias = "default",
    replanEvery = 1,
  } = opts;

  let cachedTargetX = null;
  let lastPlanTick = -999;

  return (sim) => {
    const world = sim.world;
    const p = world.player;
    const minX = p.field.left;
    const maxX = p.field.right - p.width;

    const { safety, bestSafety, safeAxes } = evaluateSafety(world, lookTicks);
    const inEmergency = world.invaderBullets.length > 0 && bestSafety < lookTicks;

    const aliveInvs = [];
    let minInvCol = 999;
    let maxInvCol = -1;
    for (let i = 0; i < world.swarm.invaders.length; i++) {
      const inv = world.swarm.invaders[i];
      if (!inv.alive) continue;
      aliveInvs.push(inv);
      if (inv.col < minInvCol) minInvCol = inv.col;
      if (inv.col > maxInvCol) maxInvCol = inv.col;
    }
    if (aliveInvs.length === 0) return "N";

    const readyNow = isCooldownReadyNextTick(p);

    if (readyNow && !inEmergency) {
      const proj0 = projectSwarmState(world, 0);
      let bestFireAction = null;
      let bestFireScore = -Infinity;
      for (const axis of safeAxes) {
        const nx = Math.max(minX, Math.min(maxX, p.x + axis * STEP_PX));
        const shot = simulateShotFromProj(world, proj0, nx + p.width / 2, 50);
        if (shot.hitInvader) {
          const isEdge = shot.col === minInvCol || shot.col === maxInvCol;
          let sc = 10000 + (50 - shot.flight) * speedBonus + shot.y * lowBonus;
          if (isEdge) sc += edgeBonus;
          sc -= Math.abs(nx + p.width / 2 - 249) * centerPull;
          if (targetBias === "left") sc -= nx * 0.15;
          else if (targetBias === "right") sc += nx * 0.15;
          else if (targetBias === "low") sc += shot.y * 0.5;
          else if (targetBias === "high") sc -= shot.y * 0.5;
          else if (targetBias === "fast") sc += (50 - shot.flight) * 3.0;
          else if (targetBias === "edge") sc += isEdge ? 120 : 0;
          if (aliveInvs.length === 1) sc += (50 - shot.flight) * 15;
          sc -= bulletThreatAt(world, nx, 44, 4.0) * fireThreatPenalty;
          if (sc > bestFireScore) {
            bestFireScore = sc;
            bestFireAction = axis < 0 ? "LF" : axis > 0 ? "RF" : "F";
          }
        }
      }
      if (bestFireAction !== null) {
        cachedTargetX = null;
        return bestFireAction;
      }
    }

    const needReplan =
      readyNow ||
      cachedTargetX === null ||
      sim.tick - lastPlanTick >= replanEvery ||
      inEmergency;

    let bestTargetX = cachedTargetX ?? p.x;

    if (needReplan) {
      const readyIn = ticksUntilReady(p);
      const delayBase = Math.max(0, readyIn - 1);
      const delaysToTry = readyNow
        ? [0, 2, 5, 9, 15, 24]
        : [delayBase, delayBase + 5, delayBase + 12];
      const centerGapX = 249 - p.width / 2;

      let bestTargetScore = -Infinity;
      let foundClean = false;

      for (const d of delaysToTry) {
        const travelTicks = d + 1;
        const maxReach = travelTicks * STEP_PX;
        const scanLeft = Math.max(minX, p.x - maxReach);
        const scanRight = Math.min(maxX, p.x + maxReach);

        const proj = projectSwarmState(world, d);
        const candidates = new Set();
        const step = readyNow ? 6 : 10;
        for (let x = scanLeft; x <= scanRight; x += step) candidates.add(Math.round(x));
        for (const inv of aliveInvs) {
          const cx = inv.x + proj.ox + inv.w / 2 - p.width / 2;
          if (cx >= scanLeft - 2 && cx <= scanRight + 2 && cx >= minX && cx <= maxX) {
            candidates.add(cx);
          }
        }

        for (const tx of candidates) {
          const dist = Math.abs(tx - p.x);
          if (dist > maxReach + 0.5) continue;

          const th = world.invaderBullets.length > 0 ? bulletThreatAt(world, tx, travelTicks + 16, 4.0) : 0;
          if (th > 300) continue;

          const shot = simulateShotFromProj(world, proj, tx + p.width / 2, 50);
          if (!shot.hitInvader) continue;

          foundClean = true;
          const isEdge = shot.col === minInvCol || shot.col === maxInvCol;
          let sc = 10000 - d * 20 - shot.flight * 0.9 + shot.y * lowBonus;
          if (isEdge) sc += edgeBonus;
          sc -= Math.abs(tx - centerGapX) * centerPull;
          sc -= th * 0.4;
          if (targetBias === "left") sc -= tx * 0.12;
          else if (targetBias === "right") sc += tx * 0.12;
          else if (targetBias === "edge") sc += isEdge ? 80 : 0;
          else if (targetBias === "fast") sc -= shot.flight * 2.5;
          if (futureGapWeight > 0 && d === delayBase) {
            const bx = tx + p.width / 2;
            const inGap =
              bx < 70 || (bx > 114 && bx < 170) || (bx > 214 && bx < 270) || (bx > 314 && bx < 370) || bx > 414;
            if (inGap) sc += 12 * futureGapWeight;
          }

          if (sc > bestTargetScore) {
            bestTargetScore = sc;
            bestTargetX = tx;
          }
        }
        if (foundClean && d === delayBase) break;
      }

      if (!foundClean) {
        const proj = projectSwarmState(world, Math.min(18, delayBase + 8));
        let bestInvScore = -Infinity;
        for (const inv of aliveInvs) {
          const cx = Math.max(minX, Math.min(maxX, inv.x + proj.ox + inv.w / 2 - p.width / 2));
          const dist = Math.abs(cx - p.x);
          const isEdge = inv.col === minInvCol || inv.col === maxInvCol;
          const sc = -dist * 1.1 + inv.y * 0.4 + (isEdge ? edgeBonus * 0.8 : 0);
          if (sc > bestInvScore) {
            bestInvScore = sc;
            bestTargetX = cx;
          }
        }
      }

      cachedTargetX = bestTargetX;
      lastPlanTick = sim.tick;
    }

    let chosenAxis = safeAxes[0];
    let bestAxisScore = -Infinity;
    for (const axis of safeAxes) {
      const nx = Math.max(minX, Math.min(maxX, p.x + axis * STEP_PX));
      const distAfter = Math.abs(nx - bestTargetX);
      const th = world.invaderBullets.length > 0 ? bulletThreatAt(world, nx, 46, 4.2) : 0;
      const sc = -distAfter * 1.3 - th * dangerWeight + safety[axis] * 12;
      if (sc > bestAxisScore) {
        bestAxisScore = sc;
        chosenAxis = axis;
      }
    }
    return chosenAxis < 0 ? "L" : chosenAxis > 0 ? "R" : "N";
  };
}

const BIASES = [
  { name: "default", edgeBonus: 22, centerPull: 0.08, futureGapWeight: 1.0, lookTicks: 34, targetBias: "default" },
  { name: "edge", edgeBonus: 65, centerPull: 0.05, futureGapWeight: 1.0, lookTicks: 36, targetBias: "edge" },
  { name: "edge_high", edgeBonus: 90, centerPull: 0.02, futureGapWeight: 1.5, lookTicks: 36, targetBias: "edge" },
  { name: "left", edgeBonus: 20, centerPull: 0.04, futureGapWeight: 1.2, lookTicks: 34, targetBias: "left" },
  { name: "right", edgeBonus: 20, centerPull: 0.04, futureGapWeight: 1.2, lookTicks: 34, targetBias: "right" },
  { name: "fast", edgeBonus: 18, centerPull: 0.12, futureGapWeight: 1.0, lookTicks: 34, targetBias: "fast" },
  { name: "low", edgeBonus: 15, centerPull: 0.10, futureGapWeight: 1.5, lookTicks: 36, targetBias: "low" },
  { name: "high", edgeBonus: 25, centerPull: 0.08, futureGapWeight: 1.2, lookTicks: 34, targetBias: "high" },
  { name: "center_gap", edgeBonus: 10, centerPull: 0.35, futureGapWeight: 2.5, lookTicks: 34, targetBias: "default" },
  { name: "safe", edgeBonus: 30, centerPull: 0.10, futureGapWeight: 1.0, lookTicks: 40, dangerWeight: 5.0, targetBias: "default" },
  { name: "aggro", edgeBonus: 40, centerPull: 0.06, futureGapWeight: 0.8, lookTicks: 28, dangerWeight: 1.2, fireThreatPenalty: 0.15, targetBias: "fast" },
  { name: "bunker_free", edgeBonus: 28, centerPull: 0.05, futureGapWeight: 3.5, lookTicks: 36, targetBias: "default" },
];

function runBeamSearch(seed, beamWidth = 6) {
  let beam = [{ sim: createSim(seed, TARGET_WAVES), actions: [], idleReady: 0, waveSplits: [] }];

  for (let waveTarget = 1; waveTarget <= TARGET_WAVES; waveTarget++) {
    const wt0 = Date.now();
    const nextBeam = [];
    for (const node of beam) {
      for (const b of BIASES) {
        const sim = cloneSim(node.sim);
        const actions = node.actions.slice();
        const policy = makePolicy(b);
        let idleReady = node.idleReady;
        const startTick = sim.tick;
        const startIdle = idleReady;

        while (!sim.done && sim.wavesCleared < waveTarget && sim.tick < MAX_TICKS) {
          const readyBefore = isCooldownReadyNextTick(sim.world.player);
          const a = policy(sim);
          if (readyBefore && !a.includes("F")) idleReady++;
          actions.push(a);
          stepSim(sim, a);
          if (sim.deaths > 0 || sim.shotsFired > sim.kills + sim.world.playerBullets.length) break;
        }

        if (sim.deaths > 0) continue;
        if (sim.shotsFired !== sim.kills + sim.world.playerBullets.length) continue;
        if (sim.wavesCleared < waveTarget) continue;

        nextBeam.push({
          sim,
          actions,
          idleReady,
          waveSplits: [
            ...node.waveSplits,
            { wave: waveTarget, endTick: sim.tick, duration: sim.tick - startTick, idleReady: idleReady - startIdle, bias: b.name },
          ],
        });
      }
    }
    if (nextBeam.length === 0) break;
    nextBeam.sort((a, b) => a.sim.tick - b.sim.tick || a.idleReady - b.idleReady);
    const seen = new Set();
    const dedup = [];
    for (const item of nextBeam) {
      const key = `${item.sim.tick}:${Math.round(item.sim.world.player.x)}:${item.sim.invaderBulletsSpawned}`;
      if (seen.has(key)) continue;
      seen.add(key);
      dedup.push(item);
      if (dedup.length >= beamWidth) break;
    }
    beam = dedup;
    const best = beam[0];
    console.log(
      `  [seed=${seed} wave=${waveTarget} ${Date.now() - wt0}ms] candidates=${nextBeam.length} kept=${beam.length} ` +
        `bestTick=${best.sim.tick} idleReady=${best.idleReady} splits=${JSON.stringify(best.waveSplits)}`
    );
  }
  return beam;
}

function verifyAndSave(seed, bestNode, outFile, notes) {
  const actions = bestNode.actions;
  const r1 = replayActions(actions, seed, TARGET_WAVES);
  const r2 = replayActions(actions, seed, TARGET_WAVES);
  if (r1.determinism_hash !== r2.determinism_hash || r1.actions_sha256 !== r2.actions_sha256) {
    throw new Error(`Double-run hash mismatch on seed=${seed}!`);
  }
  if (!r1.won || r1.deaths !== 0 || r1.accuracy !== 1) {
    throw new Error(`Constraint failed on seed=${seed}: won=${r1.won} deaths=${r1.deaths} acc=${r1.accuracy_pct}%`);
  }

  const submission = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: "campaign_3waves_seeded",
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: r1.score,
    frames_or_moves: r1.ticks,
    metric_label: "score",
    higher_is_better: true,
    determinism_hash: r1.determinism_hash,
    agent_id: "tas_v2_beam_macro",
    verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    verified_double_run: true,
    notes,
    extra: {
      solved: r1.won,
      target_waves: TARGET_WAVES,
      waves_cleared: r1.waves_cleared,
      shots_fired: r1.shots_fired,
      kills: r1.kills,
      misses: r1.misses,
      accuracy: r1.accuracy,
      accuracy_pct: r1.accuracy_pct,
      deaths: r1.deaths,
      lives_remaining: r1.lives_remaining,
      first_death_tick: r1.first_death_tick,
      ticks: r1.ticks,
      score: r1.score,
      status: r1.status,
      bunker_cells_remaining: r1.bunker_cells_remaining,
      invader_bullets_spawned: r1.invader_bullets_spawned,
      max_invader_bullets_seen: r1.max_invader_bullets_seen,
      actions_sha256: r1.actions_sha256,
      idle_ready_ticks: bestNode.idleReady,
      wave_splits: bestNode.waveSplits,
      rng_type: "LCG_1664525_1013904223",
      upstream_repo: UPSTREAM_REPO,
      adapter_path: "harness/adapters/ext_js_okamyuji_invaders/adapter.mjs",
      assets_redistributed: false,
      harness_notes:
        "Upstream src/core/loop.ts implements invaderBullets collision, bunker erosion, and wave increment on clear with no built-in enemy-fire RNG; the headless adapter spawns seeded invader bullets via LCG(1664525, 1013904223) outside advance() and runs 3 consecutive waves without altering any upstream physics.",
    },
  };

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const outPath = path.join(RUNS_DIR, outFile);
  fs.writeFileSync(outPath, JSON.stringify(submission) + "\n", "utf8");
  return { outFile, ...r1, idle_ready_ticks: bestNode.idleReady, wave_splits: bestNode.waveSplits };
}

const args = process.argv.slice(2);
const seedArgIdx = args.indexOf("--seed");
const beamArgIdx = args.indexOf("--beam");
const seeds = seedArgIdx >= 0 ? [Number(args[seedArgIdx + 1])] : [42, 99];
const beamWidth = beamArgIdx >= 0 ? Number(args[beamArgIdx + 1]) : 6;

for (const seed of seeds) {
  const t0 = Date.now();
  const beam = runBeamSearch(seed, beamWidth);
  const ms = Date.now() - t0;
  if (beam.length === 0) {
    console.error(`[FAIL ${ms}ms] seed=${seed}: no 0-death 100%-acc solution found!`);
    process.exit(1);
  }
  const best = beam[0];
  const outFile = `ext_js_okamyuji_invaders_tas_v2_seed${seed}.json`;
  const res = verifyAndSave(
    seed,
    best,
    outFile,
    `TAS v2 macro-window beam solver (exact 36t cooldown scheduling, swarm-projected intercept, edge-column sniping, 34-40t advance() dodge lookahead, beam=${beamWidth}) on seed=${seed}, 60 Hz.`
  );
  console.log(
    `[OK ${ms}ms] ${outFile} | ticks=${res.ticks} idleReady=${res.idle_ready_ticks} ` +
      `waves=${res.waves_cleared}/3 score=${res.score} kills=${res.kills}/${res.shots_fired} ` +
      `acc=${res.accuracy_pct}% deaths=${res.deaths} splits=${JSON.stringify(res.wave_splits)} ` +
      `hash=${res.determinism_hash.slice(0, 19)}...`
  );
}
