import fs from 'node:fs';
import path from 'node:path';
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  LEVEL_ID,
  PIECE_CAP,
  START_LEVEL,
  TICK_RATE_HZ,
  loadUpstreamLogic,
  computeHashes,
  replayActions,
} from './adapter.mjs';
import { runAgent } from './solver.mjs';

const SEEDS = [42, 99, 1337];
const AGENTS = [
  { id: 'baseline_autopilot_1ply', tier: 'baseline' },
  { id: 'tas_beam_hold_well_v1', tier: 'tas' },
];

function parseArgs(argv) {
  const out = {
    logicDir: '/dev/shm/zoliqua_tetris_work/logic_esm',
    runsDir: '/dev/shm/zoliqua_tetris_work/runs',
    summaryPath: '/dev/shm/zoliqua_tetris_work/summary.json',
  };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--logic-dir') out.logicDir = argv[++i];
    else if (argv[i] === '--runs-dir') out.runsDir = argv[++i];
    else if (argv[i] === '--summary') out.summaryPath = argv[++i];
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv);
  fs.mkdirSync(args.runsDir, { recursive: true });
  const logic = await loadUpstreamLogic(args.logicDir);
  const verifiedAt = new Date().toISOString();

  const summaryRuns = [];
  let allDoubleVerified = true;
  let allReplayVerified = true;

  for (const seed of SEEDS) {
    for (const agent of AGENTS) {
      const t0 = performance.now();
      const r1 = runAgent(logic, agent.id, seed, PIECE_CAP, START_LEVEL);
      const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));
      const h1 = computeHashes({
        seed,
        agentId: agent.id,
        actions: r1.actions,
        state: r1.state,
        piecesLocked: r1.piecesLocked,
      });

      const r2 = runAgent(logic, agent.id, seed, PIECE_CAP, START_LEVEL);
      const h2 = computeHashes({
        seed,
        agentId: agent.id,
        actions: r2.actions,
        state: r2.state,
        piecesLocked: r2.piecesLocked,
      });
      const doubleOk =
        h1.determinism_hash === h2.determinism_hash &&
        h1.actions_sha256 === h2.actions_sha256 &&
        h1.state_sha256 === h2.state_sha256 &&
        r1.state.score === r2.state.score &&
        r1.state.lines === r2.state.lines;

      const rp = replayActions(logic, seed, r1.actions, START_LEVEL);
      const hr = computeHashes({
        seed,
        agentId: agent.id,
        actions: r1.actions,
        state: rp.state,
        piecesLocked: rp.piecesLocked,
      });
      const replayOk =
        hr.state_sha256 === h1.state_sha256 &&
        rp.state.score === r1.state.score &&
        rp.state.lines === r1.state.lines &&
        rp.piecesLocked === r1.piecesLocked;

      if (!doubleOk) allDoubleVerified = false;
      if (!replayOk) allReplayVerified = false;

      const fileName = `${GAME_ID}_${agent.id}_seed${seed}.json`;
      const replayPath = path.join(args.runsDir, fileName);
      const relReplayPath = `submissions/runs/${fileName}`;

      const replayDoc = {
        schema_version: '1.0',
        game_id: GAME_ID,
        commit_sha: COMMIT_SHA,
        level_id: LEVEL_ID,
        rng_seed: seed,
        tick_rate_hz: TICK_RATE_HZ,
        actions: r1.actions,
        final_score: r1.state.score,
        frames_or_moves: r1.actions.length,
        metric_label: `Score (${PIECE_CAP} pieces, start L${START_LEVEL})`,
        higher_is_better: true,
        determinism_hash: h1.determinism_hash,
        agent_id: agent.id,
        verified_at: verifiedAt,
        verified_double_run: doubleOk,
        notes: `Upstream ${UPSTREAM_REPO} (MIT, v1.3.3, SRS 7-bag, hold + 5-next). end_reason=${r1.endReason}, pieces=${r1.piecesLocked}/${PIECE_CAP}, lines=${r1.state.lines}, level=${r1.state.level}, clears=${JSON.stringify(r1.lineClears)}.`,
        extra: {
          upstream_repo: UPSTREAM_REPO,
          license: 'MIT',
          agent_tier: agent.tier,
          prng: 'mulberry32',
          actions_sha256: h1.actions_sha256,
          state_sha256: h1.state_sha256,
          replay_verified: replayOk,
          solved: r1.solved,
          end_reason: r1.endReason,
          piece_cap: PIECE_CAP,
          pieces_locked: r1.piecesLocked,
          start_level: START_LEVEL,
          final_level: r1.state.level,
          lines_cleared: r1.state.lines,
          line_clear_breakdown: r1.lineClears,
          elapsed_sec: elapsedSec,
        },
      };

      fs.writeFileSync(replayPath, JSON.stringify(replayDoc, null, 2) + '\n', 'utf8');

      summaryRuns.push({
        agent_id: agent.id,
        agent_tier: agent.tier,
        seed,
        replay_file: relReplayPath,
        solved: r1.solved,
        end_reason: r1.endReason,
        final_score: r1.state.score,
        lines_cleared: r1.state.lines,
        final_level: r1.state.level,
        pieces_locked: r1.piecesLocked,
        piece_cap: PIECE_CAP,
        action_count: r1.actions.length,
        line_clear_breakdown: r1.lineClears,
        determinism_hash: h1.determinism_hash,
        actions_sha256: h1.actions_sha256,
        state_sha256: h1.state_sha256,
        verified_double_run: doubleOk,
        replay_verified: replayOk,
        elapsed_sec: elapsedSec,
      });

      console.log(
        `[${agent.id} | s${seed}] score=${r1.state.score} lines=${r1.state.lines} lvl=${r1.state.level} pieces=${r1.piecesLocked}/${PIECE_CAP} end=${r1.endReason} clears=${JSON.stringify(r1.lineClears)} actions=${r1.actions.length} time=${elapsedSec}s double=${doubleOk} replay=${replayOk}`,
      );
    }
  }

  const summary = {
    game_id: GAME_ID,
    level_id: LEVEL_ID,
    upstream_repo: UPSTREAM_REPO,
    commit_sha: COMMIT_SHA,
    license: 'MIT',
    piece_cap: PIECE_CAP,
    start_level: START_LEVEL,
    seeds: SEEDS,
    total_runs: summaryRuns.length,
    solved_runs: summaryRuns.filter((r) => r.solved).length,
    all_double_run_verified: allDoubleVerified,
    all_replay_verified: allReplayVerified,
    verified_at: verifiedAt,
    runs: summaryRuns,
  };
  fs.writeFileSync(args.summaryPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`\nDONE: ${summary.total_runs} runs, solved=${summary.solved_runs}/${summary.total_runs}, double_verified=${allDoubleVerified}, replay_verified=${allReplayVerified}`);
  if (!allDoubleVerified || !allReplayVerified) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
