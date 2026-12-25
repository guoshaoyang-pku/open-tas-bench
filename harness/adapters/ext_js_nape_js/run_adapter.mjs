import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  Recorder,
  encodeReplay,
  decodeReplay,
  validateDeterministicConfig,
} from "/tmp/open-tas-ext-batch36/nape-js/packages/nape-js/dist/replay/index.js";
import {
  createScenario,
  SCENARIO_IDS,
  ENGINE_VERSION,
  NAPE_COMMIT_SHA,
} from "./scenarios.mjs";
import { solveScenario } from "./solvers.mjs";

function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function replayAndHash(levelId, seed, actions, withNapeRecorder = false) {
  const s = createScenario(levelId, seed);
  let recorder = null;
  if (withNapeRecorder) {
    recorder = new Recorder(s.space, { keyframeEvery: 60 });
  }
  const trace = [];
  let i = 0;
  while (!s.isDone()) {
    const a = i < actions.length ? actions[i] : "IDLE";
    if (recorder) recorder.recordFrame(a === "IDLE" ? null : a);
    s.step(a);
    trace.push(s.getStateSnapshot());
    i++;
  }
  const metrics = s.getMetrics();
  const detPayload = JSON.stringify({
    game_id: "ext_js_nape_js",
    level_id: levelId,
    rng_seed: seed,
    actions: actions.slice(0, i),
    trace,
    metrics,
  });
  const detHash = sha256Hex(detPayload);
  const actHash = sha256Hex(JSON.stringify(actions.slice(0, i)));

  let napeReplayInfo = null;
  if (recorder) {
    const detCheck = validateDeterministicConfig(s.space);
    const replay = recorder.finish();
    const encoded = encodeReplay(replay);
    const decoded = decodeReplay(encoded);
    napeReplayInfo = {
      deterministic_check_ok: detCheck.ok,
      deterministic_warnings: detCheck.warnings,
      replay_version: decoded.version,
      replay_bytes: encoded.length,
      replay_frames: decoded.frameCount,
      replay_sha256: sha256Hex(Buffer.from(encoded).toString("base64")),
      sparse_inputs: decoded.inputs.length,
      keyframes: decoded.keyframes.length,
    };
  }
  return {
    levelId,
    scenarioLabel: s.scenarioLabel,
    metricLabel: s.metricLabel,
    higherIsBetter: s.higherIsBetter,
    actionsUsed: actions.slice(0, i),
    metrics,
    determinismHash: detHash,
    actionsSha256: actHash,
    napeReplayInfo,
  };
}

function parseArgs(argv) {
  const args = {
    scenario: "all",
    seeds: [42, 99],
    solver: "both",
    outDir: "/tmp/open-tas-ext-batch36/runs_nape_js",
  };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--scenario") args.scenario = argv[++i];
    else if (k === "--seeds") args.seeds = argv[++i].split(",").map((v) => parseInt(v, 10));
    else if (k === "--solver") args.solver = argv[++i];
    else if (k === "--out-dir") args.outDir = argv[++i];
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv);
  fs.mkdirSync(args.outDir, { recursive: true });
  const scenarios = args.scenario === "all" ? SCENARIO_IDS : [args.scenario];
  const solvers = args.solver === "both" ? ["baseline", "tas"] : [args.solver];

  const summary = [];
  for (const levelId of scenarios) {
    for (const seed of args.seeds) {
      for (const tier of solvers) {
        const t0 = Date.now();
        const solved = solveScenario(levelId, seed, tier);
        const solveElapsedSec = Number(((Date.now() - t0) / 1000).toFixed(3));

        // Double-run verification + nape-js Recorder/encodeReplay round-trip check
        const run1 = replayAndHash(levelId, seed, solved.actions, true);
        const run2 = replayAndHash(levelId, seed, solved.actions, false);
        const doubleOk =
          run1.determinismHash === run2.determinismHash &&
          run1.actionsSha256 === run2.actionsSha256 &&
          run1.metrics.score === run2.metrics.score;

        if (!doubleOk) {
          throw new Error(
            `Double-run determinism mismatch for ${levelId} seed=${seed} tier=${tier}: ${run1.determinismHash} vs ${run2.determinismHash}`
          );
        }

        const m = run1.metrics;
        const notesParts = [
          `solved=${m.solved}`,
          `score=${m.score}`,
          `ticks=${m.ticks}`,
          `end_reason=${m.end_reason}`,
          `nape_ver=${ENGINE_VERSION}`,
          `nape_det_ok=${run1.napeReplayInfo.deterministic_check_ok}`,
          `replay_bytes=${run1.napeReplayInfo.replay_bytes}`,
        ];

        const record = {
          schema_version: "1.0",
          game_id: "ext_js_nape_js",
          commit_sha: NAPE_COMMIT_SHA,
          level_id: levelId,
          rng_seed: seed,
          tick_rate_hz: 60,
          actions: run1.actionsUsed,
          final_score: m.score,
          frames_or_moves: m.ticks,
          metric_label: run1.metricLabel,
          higher_is_better: run1.higherIsBetter,
          determinism_hash: run1.determinismHash,
          agent_id: solved.agentId,
          verified_at: new Date().toISOString(),
          verified_double_run: true,
          notes: notesParts.join(", "),
          extra: {
            agent_tier: tier,
            scenario_label: run1.scenarioLabel,
            engine: "NewKrok/nape-js",
            engine_version: ENGINE_VERSION,
            space_deterministic: true,
            metrics: m,
            solver_params: solved.solverParams,
            actions_sha256: run1.actionsSha256,
            nape_replay: run1.napeReplayInfo,
            solve_elapsed_sec: solveElapsedSec,
          },
        };

        const outFile = path.join(
          args.outDir,
          `ext_js_nape_js_${levelId}_${tier}_seed${seed}.json`
        );
        fs.writeFileSync(outFile, JSON.stringify(record) + "\n", "utf8");
        summary.push({
          file: path.basename(outFile),
          levelId,
          seed,
          tier,
          solved: m.solved,
          score: m.score,
          ticks: m.ticks,
          endReason: m.end_reason,
          solveSec: solveElapsedSec,
          detHash: run1.determinismHash.slice(0, 19),
          actHash: run1.actionsSha256.slice(0, 19),
          replayBytes: run1.napeReplayInfo.replay_bytes,
          detOk: run1.napeReplayInfo.deterministic_check_ok,
        });
        console.log(
          `[OK] ${levelId} seed=${seed} ${tier.padEnd(8)} solved=${String(m.solved).padEnd(5)} score=${String(m.score).padStart(6)} ticks=${String(m.ticks).padStart(3)} reason=${m.end_reason} (${solveElapsedSec}s) det=${run1.determinismHash.slice(0, 15)}.. replay=${run1.napeReplayInfo.replay_bytes}B`
        );
      }
    }
  }
  console.log("SUMMARY_JSON:" + JSON.stringify(summary));
}

main();
