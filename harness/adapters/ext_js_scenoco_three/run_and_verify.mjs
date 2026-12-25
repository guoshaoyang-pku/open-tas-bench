import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { BREAKOUT_CONST, BreakoutSim } from './core/breakout.mjs';
import { RACE_CONST, RaceSim } from './core/race.mjs';
import { TD_CONST, TdSim } from './core/td.mjs';
import { solveBreakoutBaseline, solveBreakoutTas } from './solvers/breakout.mjs';
import { solveRaceBaseline, solveRaceTas } from './solvers/race.mjs';
import { solveTdBaseline, solveTdTas } from './solvers/td.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const COMMIT_SHA = 'b3e893a7687a77308e328b6ab6162015699a46e05f37c';
const REPO_URL = 'https://github.com/RomaRogov/scenoco-three';

function sha256(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function replayBreakout(seed, actions) {
  const sim = new BreakoutSim(seed);
  for (const act of actions) {
    sim.step({ move: act.m, launch: !!act.l, fire: !!act.s });
    if (sim.phase === 'won' || sim.phase === 'lost') break;
  }
  return sim.snapshot();
}

function replayRace(seed, actions) {
  const sim = new RaceSim(seed);
  for (const act of actions) {
    sim.step({ throttle: act.t, steer: act.s });
    if (sim.finished) break;
  }
  return sim.snapshot();
}

function replayTd(seed, actions) {
  const sim = new TdSim(seed);
  const byFrame = new Map();
  for (const a of actions) byFrame.set(a.f, a.cmds);
  const lastFrame = actions.length ? Math.max(...actions.map((a) => a.f)) : 0;
  const maxFrames = Math.max(lastFrame + 3000, 9000);
  for (let f = 0; f < maxFrames && sim.phase !== 'won' && sim.phase !== 'lost'; f++) {
    sim.step(byFrame.get(f) ?? []);
  }
  return sim.snapshot();
}

function hashState(game, snap) {
  return sha256(JSON.stringify({ game, snap }));
}

function main() {
  const outDir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, 'runs');
  fs.mkdirSync(outDir, { recursive: true });
  const now = new Date().toISOString();
  const seeds = [42, 99];
  const summaryRuns = [];

  const specs = [
    {
      game: 'breakout',
      gameId: 'ext_js_scenoco_three_breakout',
      levelId: 'campaign_3levels',
      tickRateHz: BREAKOUT_CONST.tickRateHz,
      metricLabel: 'score',
      higherIsBetter: true,
      solvers: [
        { tier: 'baseline', agentId: 'baseline_reactive', fn: solveBreakoutBaseline },
        { tier: 'tas', agentId: 'tas_predictive_combo', fn: solveBreakoutTas },
      ],
      replay: replayBreakout,
      scoreOf: (s) => s.score,
      solvedOf: (s) => s.phase === 'won',
      endReasonOf: (s) => s.endReason ?? s.phase,
    },
    {
      game: 'race',
      gameId: 'ext_js_scenoco_three_race',
      levelId: 'circuit_3laps',
      tickRateHz: RACE_CONST.tickRateHz,
      metricLabel: 'frames_to_finish',
      higherIsBetter: false,
      solvers: [
        { tier: 'baseline', agentId: 'baseline_cardriver', fn: solveRaceBaseline },
        { tier: 'tas', agentId: 'tas_apex_grid_opt', fn: solveRaceTas },
      ],
      replay: replayRace,
      scoreOf: (s) => s.finished ? s.frame : 60000 - Math.round(s.progress),
      solvedOf: (s) => s.finished,
      endReasonOf: (s) => s.endReason ?? 'timeout',
    },
    {
      game: 'td',
      gameId: 'ext_js_scenoco_three_td',
      levelId: 'meadow_8waves',
      tickRateHz: TD_CONST.tickRateHz,
      metricLabel: 'score',
      higherIsBetter: true,
      solvers: [
        { tier: 'baseline', agentId: 'baseline_archer_pads', fn: solveTdBaseline },
        { tier: 'tas', agentId: 'tas_coverage_synergy', fn: solveTdTas },
      ],
      replay: replayTd,
      scoreOf: (s) => s.score,
      solvedOf: (s) => s.phase === 'won',
      endReasonOf: (s) => s.endReason ?? s.phase,
    },
  ];

  for (const sp of specs) {
    for (const seed of seeds) {
      for (const sv of sp.solvers) {
        const t0 = Date.now();
        const { actions } = sv.fn(seed);
        const solveTimeMs = Date.now() - t0;

        // Strict double-run replay verification
        const snap1 = sp.replay(seed, actions);
        const snap2 = sp.replay(seed, actions);
        const h1 = hashState(sp.game, snap1);
        const h2 = hashState(sp.game, snap2);
        const actionsJson = JSON.stringify(actions);
        const actionsHash = sha256(actionsJson);
        if (h1 !== h2) {
          throw new Error(`Determinism failure for ${sp.game} ${sv.tier} s${seed}: ${h1} !== ${h2}`);
        }

        const fileName = `ext_js_scenoco_three_${sp.game}_${sv.tier}_s${seed}.json`;
        const finalScore = sp.scoreOf(snap1);
        const solved = sp.solvedOf(snap1);
        const endReason = sp.endReasonOf(snap1);

        const payload = {
          schema_version: '1.0',
          game_id: sp.gameId,
          commit_sha: COMMIT_SHA.slice(0, 8),
          level_id: sp.levelId,
          rng_seed: seed,
          tick_rate_hz: sp.tickRateHz,
          actions,
          final_score: finalScore,
          frames_or_moves: snap1.frame,
          metric_label: sp.metricLabel,
          higher_is_better: sp.higherIsBetter,
          determinism_hash: h1,
          actions_sha256: actionsHash,
          agent_id: sv.agentId,
          verified_at: now,
          verified_double_run: true,
          notes: `Double-run verified headless simulation of RomaRogov/scenoco-three (${COMMIT_SHA.slice(0, 8)}) ${sp.game} (${sv.tier}, seed=${seed})`,
          extra: {
            tier: sv.tier,
            game: sp.game,
            solved,
            end_reason: endReason,
            solve_time_ms: solveTimeMs,
            actions_sha256: actionsHash,
            ...snap1,
          },
        };

        fs.writeFileSync(path.join(outDir, fileName), JSON.stringify(payload, null, 2));
        summaryRuns.push({
          file: `submissions/runs/${fileName}`,
          game: sp.game,
          seed,
          tier: sv.tier,
          agent_id: sv.agentId,
          score: finalScore,
          frames: snap1.frame,
          solved,
          end_reason: endReason,
          determinism_hash: h1,
          actions_sha256: actionsHash,
          verified_double_run: true,
          solve_time_ms: solveTimeMs,
          snapshot: snap1,
        });
        console.log(`${fileName}: score=${finalScore} frames=${snap1.frame} solved=${solved} end=${endReason} hash=${h1.slice(0, 18)}... (${solveTimeMs}ms)`);
      }
    }
  }

  const summary = {
    adapter_id: 'ext_js_scenoco_three',
    upstream_repo: REPO_URL,
    commit_sha: COMMIT_SHA.slice(0, 8),
    license: 'MIT',
    verified_at: now,
    runs: summaryRuns,
  };
  fs.writeFileSync(path.join(__dirname, 'summary.json'), JSON.stringify(summary, null, 2));
  console.log(`\nALL ${summaryRuns.length} RUNS DOUBLE-RUN VERIFIED OK`);
}

main();
