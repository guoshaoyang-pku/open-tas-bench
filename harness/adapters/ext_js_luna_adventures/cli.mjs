#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  GAME_ID,
  LICENSE,
  REPO_URL,
  TICK_RATE_HZ,
  replayActions,
  verifyDoubleRun,
} from "./adapter.mjs";
import { solveBaseline, solveBaselineNoJump, solveTas } from "./solver.mjs";

function parseArgs(argv) {
  const args = {};
  for (const raw of argv.slice(2)) {
    if (raw.startsWith("--")) {
      const eq = raw.indexOf("=");
      if (eq === -1) args[raw.slice(2)] = true;
      else args[raw.slice(2, eq)] = raw.slice(eq + 1);
    }
  }
  return args;
}

const args = parseArgs(process.argv);

if (args["verify-replay"]) {
  const fp = path.resolve(args["verify-replay"]);
  const doc = JSON.parse(fs.readFileSync(fp, "utf8"));
  const v = verifyDoubleRun(Number(doc.rng_seed), doc.actions);
  const hashMatch = v.run1.determinism_hash === doc.determinism_hash;
  const actionsMatch = v.run1.actions_sha256 === (doc.extra?.actions_sha256 ?? v.run1.actions_sha256);
  console.log(JSON.stringify({
    file: fp,
    verified_double_run: v.verified,
    stored_hash_match: hashMatch,
    stored_actions_sha_match: actionsMatch,
    determinism_hash: v.run1.determinism_hash,
    actions_sha256: v.run1.actions_sha256,
    summary: v.run1.summary,
  }, null, 2));
  process.exit(v.verified && hashMatch && actionsMatch ? 0 : 1);
}

const mode = String(args.mode || "tas");
const seed = Number(args.seed ?? 42);
const outPath = args.out ? path.resolve(args.out) : null;
const beamWidth = Number(args.beam ?? 32);
const segLen = Number(args.seg ?? 6);
const maxTicks = Number(args["max-ticks"] ?? 3600);

const t0 = Date.now();
let solved;
let agentId;
let levelId;
let metricLabel;
let higherIsBetter;

if (mode === "baseline_nojump") {
  solved = solveBaselineNoJump(seed, maxTicks);
  agentId = "luna_baseline_hold_right_dash";
  levelId = `seed${seed}_procedural_40chunks`;
  metricLabel = "ticks_to_clear";
  higherIsBetter = false;
} else if (mode === "baseline") {
  solved = solveBaseline(seed, maxTicks);
  agentId = "luna_baseline_periodic_jump";
  levelId = `seed${seed}_procedural_40chunks`;
  metricLabel = "ticks_to_clear";
  higherIsBetter = false;
} else if (mode === "tas_score") {
  solved = solveTas(seed, { beamWidth, segLen, maxTicks, objMode: "score" });
  agentId = `luna_tas_beam_score_w${beamWidth}_s${segLen}`;
  levelId = `seed${seed}_procedural_40chunks`;
  metricLabel = "score";
  higherIsBetter = true;
} else {
  solved = solveTas(seed, { beamWidth, segLen, maxTicks, objMode: "speedrun" });
  agentId = `luna_tas_beam_w${beamWidth}_s${segLen}`;
  levelId = `seed${seed}_procedural_40chunks`;
  metricLabel = "ticks_to_clear";
  higherIsBetter = false;
}

const solveMs = Date.now() - t0;
const v = verifyDoubleRun(seed, solved.actions);
if (!v.verified) {
  console.error("ERROR: Double-run determinism check FAILED!");
  process.exit(2);
}

const sum = v.run1.summary;
const finalScore = (mode === "tas_score") ? sum.score : sum.ticks;
const verifiedAt = new Date().toISOString();

const payload = {
  schema_version: "1.0",
  game_id: GAME_ID,
  commit_sha: COMMIT_SHA,
  level_id: levelId,
  rng_seed: seed,
  tick_rate_hz: TICK_RATE_HZ,
  actions: solved.actions,
  final_score: finalScore,
  frames_or_moves: sum.ticks,
  metric_label: metricLabel,
  higher_is_better: higherIsBetter,
  determinism_hash: v.run1.determinism_hash,
  agent_id: agentId,
  verified_at: verifiedAt,
  verified_double_run: v.verified,
  notes: `Headless 60Hz deterministic adapter driving upstream xnt/luna-adventures src/game/logic/ (generateLevelPlan, RunController, health, constants). Mode=${mode}, seed=${seed}, won=${sum.won}, deaths=${sum.deaths}, progress=${sum.progress}, score=${sum.score}, items=${sum.items_collected}/${sum.total_items}, foes_defeated=${sum.foes_defeated}/${sum.total_foes}, solve_ms=${solveMs}.`,
  extra: {
    repo_url: REPO_URL,
    license: LICENSE,
    mode,
    actions_sha256: v.run1.actions_sha256,
    solve_ms: solveMs,
    metrics: sum,
    beam_width: mode.startsWith("tas") ? beamWidth : null,
    seg_len: mode.startsWith("tas") ? segLen : null,
    physics_notes: "Fixed 60Hz dt=1/60s, gravity=1200 (foe=1600), Phaser Arcade AABB separation; landing bounce damped to rest for clean blocked.down semantics.",
  },
};

if (outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
}

console.log(JSON.stringify({
  out: outPath,
  mode,
  seed,
  won: sum.won,
  ticks: sum.ticks,
  seconds: sum.seconds,
  progress: sum.progress,
  deaths: sum.deaths,
  damage_taken: sum.damage_taken,
  hp_remaining: sum.hp_remaining,
  jumps: sum.jumps,
  items_collected: `${sum.items_collected}/${sum.total_items}`,
  drumsticks_collected: sum.drumsticks_collected,
  foes_defeated: `${sum.foes_defeated}/${sum.total_foes}`,
  score: sum.score,
  solve_ms: solveMs,
  verified_double_run: v.verified,
  determinism_hash: v.run1.determinism_hash,
  actions_sha256: v.run1.actions_sha256,
}, null, 2));
