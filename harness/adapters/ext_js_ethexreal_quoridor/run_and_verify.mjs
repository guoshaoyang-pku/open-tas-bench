import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { SCENARIOS } from "./scenarios.mjs";

const require = createRequire(import.meta.url);
const R = require("./rules.js");
const AI = require("./ai.js");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GAME_ID = "ext_js_ethexreal_quoridor";
const UPSTREAM_REPO = "EtheXReal/quoridor";
const UPSTREAM_URL = "https://github.com/EtheXReal/quoridor";
const COMMIT_SHA = "98ace870a07a5aaf8be9aadc58e26f5e9075715e";
const DEFAULT_SEED = 20261226;
const OPPONENT_ID = "upstream_ai_l2";
const OUT_DIR = process.env.OUT_DIR || path.resolve(__dirname, "../../../submissions/runs");

function sha256Hex(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

// Deterministic Mulberry32 PRNG
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(str) {
  const h = crypto.createHash("sha256").update(str, "utf8").digest();
  return h.readUInt32LE(0);
}

function distAfterMove(state, pi, m) {
  const p = state.players[pi];
  const or = p.r;
  const oc = p.c;
  p.r = m.r;
  p.c = m.c;
  const d = R.shortestDist(state, pi);
  p.r = or;
  p.c = oc;
  return d;
}

// Clean baseline policy: pure shortest-path greedy rush (never places walls)
function chooseBaselineRush(state) {
  const pi = state.turn;
  const p = state.players[pi];
  const moves = R.legalMoves(state, pi);
  for (const m of moves) {
    if (R.isGoal(p, m.r, m.c)) return { type: "move", to: m };
  }
  if (moves.length === 0) {
    const w = R.findAnyLegalWall(state, pi);
    return w ? { type: "wall", wall: w } : { type: "pass" };
  }
  let best = moves[0];
  let bestDist = Infinity;
  for (const m of moves) {
    const d = distAfterMove(state, pi, m);
    if (d < bestDist || (d === bestDist && (m.r < best.r || (m.r === best.r && m.c < best.c)))) {
      bestDist = d;
      best = m;
    }
  }
  return { type: "move", to: best };
}

function encodeAction(act, pi) {
  if (act.type === "move") return `p${pi}:M(${act.to.r},${act.to.c})`;
  if (act.type === "wall") return `p${pi}:W(${act.wall.o},${act.wall.r},${act.wall.c})`;
  return `p${pi}:PASS`;
}

function buildState(scenario, southLevel, northLevel) {
  const state = R.createGame({
    wallsEach: 10,
    players: [
      { seat: "south", type: "ai", level: southLevel },
      { seat: "north", type: "ai", level: northLevel },
    ],
  });
  // Place initial scenario walls with full legality validation
  for (const w of scenario.walls) {
    const check = R.wallLegal(state, w, 0);
    if (!check.ok) {
      throw new Error(`Illegal initial wall in ${scenario.id}: ${JSON.stringify(w)} (${check.reason})`);
    }
    state.walls.push({ r: w.r, c: w.c, o: w.o });
    R.addTempWall(state, w);
  }
  state.players[0].r = scenario.south.r;
  state.players[0].c = scenario.south.c;
  state.players[0].wallsLeft = scenario.south.wallsLeft;
  state.players[1].r = scenario.north.r;
  state.players[1].c = scenario.north.c;
  state.players[1].wallsLeft = scenario.north.wallsLeft;
  state.turn = scenario.turn;

  // Ensure both players have a valid path to goal
  const d0 = R.shortestDist(state, 0);
  const d1 = R.shortestDist(state, 1);
  if (!Number.isFinite(d0) || !Number.isFinite(d1)) {
    throw new Error(`Blocked initial position in ${scenario.id}: d0=${d0}, d1=${d1}`);
  }
  return state;
}

const POLICIES = [
  {
    id: "baseline_rush",
    tier: "baseline",
    southLevel: 1,
    choose(state, _rng) {
      return chooseBaselineRush(state);
    },
  },
  {
    id: "tas_ai_l3",
    tier: "tas",
    southLevel: 3,
    choose(state, rng) {
      return AI.chooseAction(state, rng);
    },
  },
];

function scoreOutcome(outcome, plies) {
  if (outcome === "win") return 200 - plies;
  if (outcome === "loss") return -(200 - plies);
  return 0;
}

function playMatch(scenario, policy) {
  const state = buildState(scenario, policy.southLevel, 2);
  const rngSouth = mulberry32(hashSeed(`${DEFAULT_SEED}:${scenario.id}:${policy.id}:south`));
  const rngNorth = mulberry32(hashSeed(`${DEFAULT_SEED}:${scenario.id}:${policy.id}:north`));
  const actions = [];
  let southWallsUsed = 0;
  let northWallsUsed = 0;

  while (state.winner === null && state.moveCount < scenario.maxPlies) {
    const pi = state.turn;
    const act = pi === 0 ? policy.choose(state, rngSouth) : AI.chooseAction(state, rngNorth);
    const res = R.applyAction(state, act);
    if (!res.ok) {
      throw new Error(`Illegal move in ${scenario.id}/${policy.id} by p${pi}: ${JSON.stringify(act)} (${res.reason})`);
    }
    if (act.type === "wall") {
      if (pi === 0) southWallsUsed++;
      else northWallsUsed++;
    }
    actions.push(encodeAction(act, pi));
  }

  let outcome = "draw";
  let endReason = "max_plies";
  if (state.winner === 0) {
    outcome = "win";
    endReason = "goal_reached";
  } else if (state.winner === 1) {
    outcome = "loss";
    endReason = "opponent_goal_reached";
  }

  return {
    actions,
    plies: state.moveCount,
    outcome,
    endReason,
    southPos: { r: state.players[0].r, c: state.players[0].c },
    northPos: { r: state.players[1].r, c: state.players[1].c },
    southDist: R.shortestDist(state, 0),
    northDist: R.shortestDist(state, 1),
    southWallsLeft: state.players[0].wallsLeft,
    northWallsLeft: state.players[1].wallsLeft,
    southWallsUsed,
    northWallsUsed,
    wallsPlaced: state.walls.length,
    finalWalls: state.walls.map((w) => ({ r: w.r, c: w.c, o: w.o })),
  };
}

function runOne(scenario, policy) {
  const t0 = performance.now();
  const res = playMatch(scenario, policy);
  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  const actionsSha = sha256Hex(res.actions);
  const stateObj = {
    level_id: scenario.id,
    outcome: res.outcome,
    endReason: res.endReason,
    plies: res.plies,
    southPos: res.southPos,
    northPos: res.northPos,
    southDist: res.southDist,
    northDist: res.northDist,
    southWallsLeft: res.southWallsLeft,
    northWallsLeft: res.northWallsLeft,
    finalWalls: res.finalWalls,
  };
  const stateSha = sha256Hex(stateObj);
  const detHash = sha256Hex({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.id,
    agent_id: policy.id,
    opponent: OPPONENT_ID,
    rng_seed: DEFAULT_SEED,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
  });
  return { res, elapsedMs, actionsSha, stateSha, detHash };
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const rows = [];
let allVerified = true;

for (const scenario of SCENARIOS) {
  for (const policy of POLICIES) {
    const r1 = runOne(scenario, policy);
    const r2 = runOne(scenario, policy);
    const ok =
      r1.detHash === r2.detHash &&
      r1.actionsSha === r2.actionsSha &&
      r1.stateSha === r2.stateSha;
    if (!ok) allVerified = false;

    const solved = r1.res.outcome === "win";
    const finalScore = scoreOutcome(r1.res.outcome, r1.res.plies);
    const fname = `${GAME_ID}_${scenario.id}_${policy.id}.json`;

    const replay = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.id,
      rng_seed: DEFAULT_SEED,
      tick_rate_hz: 0,
      actions: r1.res.actions,
      final_score: finalScore,
      frames_or_moves: r1.res.plies,
      metric_label: "Outcome score (win=200-plies, draw=0, loss=-(200-plies))",
      higher_is_better: true,
      solved,
      determinism_hash: r1.detHash,
      agent_id: policy.id,
      verified_at: new Date().toISOString(),
      verified_double_run: ok,
      notes: `Upstream ${UPSTREAM_URL} (MIT, commit ${COMMIT_SHA.slice(0, 12)}). scenario=${scenario.id} (${scenario.category}), agent=${policy.id}, opp=${OPPONENT_ID}, outcome=${r1.res.outcome} (${r1.res.endReason}), plies=${r1.res.plies}, south_walls_used=${r1.res.southWallsUsed}, north_walls_used=${r1.res.northWallsUsed}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_url: UPSTREAM_URL,
        license: "MIT",
        category: scenario.category,
        scenario_name: scenario.name,
        agent_tier: policy.tier,
        opponent: OPPONENT_ID,
        outcome: r1.res.outcome,
        end_reason: r1.res.endReason,
        solved,
        plies: r1.res.plies,
        max_plies: scenario.maxPlies,
        south_walls_used: r1.res.southWallsUsed,
        north_walls_used: r1.res.northWallsUsed,
        south_walls_left: r1.res.southWallsLeft,
        north_walls_left: r1.res.northWallsLeft,
        final_south_dist: r1.res.southDist,
        final_north_dist: r1.res.northDist,
        elapsed_ms: r1.elapsedMs,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
        replay_verified: ok,
      },
    };

    fs.writeFileSync(path.join(OUT_DIR, fname), JSON.stringify(replay, null, 2) + "\n", "utf8");
    rows.push({
      file: fname,
      scenario: scenario.id,
      agent: policy.id,
      outcome: r1.res.outcome,
      solved,
      plies: r1.res.plies,
      score: finalScore,
      sWalls: r1.res.southWallsUsed,
      nWalls: r1.res.northWallsUsed,
      ms: r1.elapsedMs,
      det: r1.detHash,
      actionsSha: r1.actionsSha,
      stateSha: r1.stateSha,
      ok,
    });
    console.log(
      `[${ok ? "OK" : "MISMATCH"}] ${scenario.id} | ${policy.id} | ${r1.res.outcome} | plies=${r1.res.plies} | score=${finalScore} | walls(S/N)=${r1.res.southWallsUsed}/${r1.res.northWallsUsed} | ${r1.elapsedMs}ms`
    );
  }
}

console.log(`\nSUMMARY: ${rows.length} replays, allVerified=${allVerified}`);
console.log("JSON_ROWS:" + JSON.stringify(rows));
if (!allVerified) process.exit(1);
