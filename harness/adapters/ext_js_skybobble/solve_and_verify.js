"use strict";

const fs = require("fs");
const path = require("path");
const { SkybobbleEnv, replay } = require("./adapter");

const GAME_ID = "ext_js_skybobble";
const COMMIT_SHA = "676f1d81173ccfbed1400baf5d56f851323a9f89";
const DIFFICULTY = "medium";
const LEVEL_ID = "brisk-3600t";
const MAX_TICKS = 3600;
const TICK_RATE_HZ = 60;
const SEEDS = [42, 99];
const OUT_DIR = "/tmp/otb_skybobble/runs";
fs.mkdirSync(OUT_DIR, { recursive: true });

function nextUpcomingPipe(st) {
  for (let i = 0; i < st.pipes.length; i++) {
    const p = st.pipes[i];
    if (p.x + p.width >= st.birdX - st.birdSize) return p;
  }
  return null;
}

function nextUpcomingOrb(st) {
  let best = null;
  for (let i = 0; i < st.bonusOrbs.length; i++) {
    const o = st.bonusOrbs[i];
    if (o.collected) continue;
    if (o.x + o.radius < st.birdX - 4) continue;
    if (!best || o.x < best.x) best = o;
  }
  return best;
}

function runBaseline(seed) {
  const env = new SkybobbleEnv({ seed, difficulty: DIFFICULTY });
  const actions = [];
  for (let t = 0; t < MAX_TICKS; t++) {
    const st = env.getState();
    const pipe = nextUpcomingPipe(st);
    const targetY = pipe ? (pipe.topHeight + pipe.bottomY) * 0.5 : 300;
    const action = st.birdY > targetY + 12 && st.birdVy >= 0 ? 1 : 0;
    actions.push(action);
    env.step(action);
    if (env.dead) break;
  }
  const st = env.getState();
  return {
    agentId: "baseline_gap_center",
    seed,
    tick: st.tick,
    dead: st.dead,
    score: st.score,
    comboMultiplier: st.comboMultiplier,
    actions,
    hash: env.computeHash(actions),
  };
}

function evalState(st) {
  let val = st.score * 10000 + st.comboMultiplier * 4500;
  if (st.hasShield) val += 2500;
  if (st.isGrown) val -= 1200;

  const pipe = nextUpcomingPipe(st);
  const orb = st.comboMultiplier < 3 ? nextUpcomingOrb(st) : null;

  let targetY = 300;
  if (pipe) {
    targetY = (pipe.topHeight + pipe.bottomY) * 0.5;
    // Stay safely inside pipe gap edges
    const margin = Math.max(24, st.birdSize + 10);
    const safeMin = pipe.topHeight + margin;
    const safeMax = pipe.bottomY - margin;

    if (orb && orb.x <= pipe.x + pipe.width + 80) {
      targetY = Math.max(safeMin, Math.min(safeMax, orb.y));
    }

    // Penalize getting too close to pipe lips
    if (st.birdY < safeMin) val -= (safeMin - st.birdY) * 18;
    if (st.birdY > safeMax) val -= (st.birdY - safeMax) * 18;
  } else if (orb) {
    targetY = orb.y;
  }

  // Reward horizontal proximity to uncollected orb when chasing x3 combo
  if (orb) {
    const dy = Math.abs(st.birdY - orb.y);
    val -= dy * 4.5;
  } else {
    val -= Math.abs(st.birdY - targetY) * 1.8;
  }

  // Mild penalty for extreme vertical speeds & ceiling/floor proximity
  val -= Math.abs(st.birdVy) * 6;
  if (st.birdY < 45) val -= (45 - st.birdY) * 25;
  if (st.birdY > 555) val -= (st.birdY - 555) * 25;

  return val;
}

function runTasBeam(seed, beamWidth = 18) {
  const t0 = Date.now();
  const env = new SkybobbleEnv({ seed, difficulty: DIFFICULTY });
  let beam = [
    {
      snap: env.snapshot(),
      actions: [],
      score: 0,
      heuristic: 0,
    },
  ];
  let bestDead = null;

  for (let t = 0; t < MAX_TICKS; t++) {
    const candidates = [];
    for (let i = 0; i < beam.length; i++) {
      const node = beam[i];
      for (let a = 0; a <= 1; a++) {
        env.restore(node.snap);
        const st = env.step(a);
        if (st.dead) {
          if (!bestDead || st.score > bestDead.score || (st.score === bestDead.score && st.tick > bestDead.tick)) {
            bestDead = {
              snap: env.snapshot(),
              actions: node.actions.concat(a),
              score: st.score,
              tick: st.tick,
              comboMultiplier: st.comboMultiplier,
            };
          }
          continue;
        }
        const h = evalState(st);
        const key = `${st.score}|${st.comboMultiplier}|${st.hasShield ? 1 : 0}|${st.isGrown ? 1 : 0}|${Math.round(
          st.birdY / 8
        )}|${Math.round(st.birdVy / 1.5)}`;
        candidates.push({
          snap: env.snapshot(),
          actions: node.actions.concat(a),
          score: st.score,
          heuristic: h,
          key,
        });
      }
    }

    if (candidates.length === 0) break;

    // Sort best first, deduplicate by key
    candidates.sort((x, y) => y.heuristic - x.heuristic);
    const nextBeam = [];
    const seen = new Set();
    for (let i = 0; i < candidates.length && nextBeam.length < beamWidth; i++) {
      const c = candidates[i];
      if (seen.has(c.key)) continue;
      seen.add(c.key);
      nextBeam.push(c);
    }
    beam = nextBeam;
  }

  let winner;
  if (beam.length > 0) {
    beam.sort((x, y) => y.score - x.score || y.heuristic - x.heuristic);
    winner = beam[0];
    env.restore(winner.snap);
  } else {
    winner = bestDead;
    env.restore(winner.snap);
  }

  const st = env.getState();
  const elapsedMs = Date.now() - t0;
  return {
    agentId: "tas_beam_dp",
    seed,
    tick: st.tick,
    dead: st.dead,
    score: st.score,
    comboMultiplier: st.comboMultiplier,
    actions: winner.actions,
    hash: env.computeHash(winner.actions),
    elapsedMs,
  };
}

function buildReplayRecord(res) {
  // Double-run determinism verification in fresh VM instances
  const r1 = replay({ seed: res.seed, difficulty: DIFFICULTY, actions: res.actions });
  const r2 = replay({ seed: res.seed, difficulty: DIFFICULTY, actions: res.actions });

  if (r1.hash !== r2.hash || r1.hash !== res.hash) {
    throw new Error(
      `Determinism failure for ${res.agentId} seed=${res.seed}: res=${res.hash} r1=${r1.hash} r2=${r2.hash}`
    );
  }
  if (r1.score !== res.score || r1.tick !== res.tick) {
    throw new Error(
      `State mismatch for ${res.agentId} seed=${res.seed}: res=(${res.score},${res.tick}) r1=(${r1.score},${r1.tick})`
    );
  }

  const actionsStr = res.actions.map((a) => (a ? "J" : "."));
  const record = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: res.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: actionsStr,
    final_score: res.score,
    frames_or_moves: res.tick,
    metric_label: "Score",
    higher_is_better: true,
    determinism_hash: r1.hash,
    agent_id: res.agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `Pure TRUE-TAS on jplenio/skybobble@${COMMIT_SHA.slice(0, 12)} (MIT), difficulty=${DIFFICULTY} (Brisk), 60Hz fixed dt=1, horizon=${MAX_TICKS} ticks, survived=${!res.dead}, combo=${res.comboMultiplier}x, jumps=${res.actions.reduce((a, b) => a + b, 0)}.`,
    extra: {
      difficulty: DIFFICULTY,
      max_ticks: MAX_TICKS,
      survived: !res.dead,
      combo_multiplier: res.comboMultiplier,
      jump_count: res.actions.reduce((a, b) => a + b, 0),
      solver_elapsed_ms: res.elapsedMs || 0,
      prng: "mulberry32",
    },
  };

  const filename = `${GAME_ID}_${res.agentId}_seed${res.seed}.json`;
  fs.writeFileSync(path.join(OUT_DIR, filename), JSON.stringify(record, null, 2) + "\n");
  return { filename, ...record, actions: undefined };
}

const summary = [];
for (const seed of SEEDS) {
  const b = runBaseline(seed);
  const bOut = buildReplayRecord(b);
  console.log(
    `[BASELINE] seed=${seed} score=${bOut.final_score} ticks=${bOut.frames_or_moves} survived=${bOut.extra.survived} combo=${bOut.extra.combo_multiplier}x hash=${bOut.determinism_hash}`
  );
  summary.push(bOut);

  const tas = runTasBeam(seed, 18);
  const tOut = buildReplayRecord(tas);
  console.log(
    `[TAS]      seed=${seed} score=${tOut.final_score} ticks=${tOut.frames_or_moves} survived=${tOut.extra.survived} combo=${tOut.extra.combo_multiplier}x jumps=${tOut.extra.jump_count} elapsed=${tOut.extra.solver_elapsed_ms}ms hash=${tOut.determinism_hash}`
  );
  summary.push(tOut);
}

fs.writeFileSync("/tmp/otb_skybobble/adapter/summary.json", JSON.stringify(summary, null, 2) + "\n");
console.log("DONE_ALL");
