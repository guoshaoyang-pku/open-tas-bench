import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ADAPTER_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  LICENSE,
  UPSTREAM_WEIGHTS,
  SCENARIOS,
  loadEngine,
  runPolicy,
  replayActions,
} from './adapter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outArgIdx = process.argv.indexOf('--out');
const OUT_DIR =
  outArgIdx !== -1 && process.argv[outArgIdx + 1]
    ? path.resolve(process.argv[outArgIdx + 1])
    : path.resolve(__dirname, '../../../submissions/runs');

fs.mkdirSync(OUT_DIR, { recursive: true });

const AGENTS = [
  { id: 'baseline_greedy_flat', tier: 'baseline' },
  { id: 'tas_upstream_ai_2ply', tier: 'tas' },
];

const engine = loadEngine();
const summary = [];
let allMatched = true;

for (const scenario of SCENARIOS) {
  for (const agent of AGENTS) {
    const r1 = runPolicy(engine, scenario, agent.id);
    const r2 = runPolicy(engine, scenario, agent.id);
    const rep = replayActions(engine, scenario, r1.actions);

    const detMatch = r1.detHash === r2.detHash && r1.detHash === rep.detHash;
    const actMatch = r1.actionsSha === r2.actionsSha && r1.actionsSha === rep.actionsSha;
    const stateMatch = r1.stateSha === r2.stateSha && r1.stateSha === rep.stateSha;
    const verified = detMatch && actMatch && stateMatch && r1.linesCleared === rep.linesCleared;

    if (!verified) {
      allMatched = false;
      console.error(`MISMATCH for ${scenario.level_id} / ${agent.id}`, {
        r1: { det: r1.detHash, act: r1.actionsSha, state: r1.stateSha, lines: r1.linesCleared },
        r2: { det: r2.detHash, act: r2.actionsSha, state: r2.stateSha, lines: r2.linesCleared },
        rep: { det: rep.detHash, act: rep.actionsSha, state: rep.stateSha, lines: rep.linesCleared },
      });
    }

    const fileName = `${ADAPTER_ID}_${agent.id}_${scenario.level_id}.json`;
    const filePath = path.join(OUT_DIR, fileName);
    const metricLabel = `Lines cleared (${scenario.piece_cap} pieces, target >= ${scenario.target_lines})`;

    const record = {
      schema_version: '1.0',
      game_id: ADAPTER_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      tick_rate_hz: 60,
      actions: r1.actions,
      final_score: r1.linesCleared,
      frames_or_moves: r1.actions.length,
      metric_label: metricLabel,
      higher_is_better: true,
      determinism_hash: r1.detHash,
      agent_id: agent.id,
      solved: r1.solved,
      verified_at: new Date().toISOString(),
      verified_double_run: verified,
      notes: `Upstream ${UPSTREAM_REPO} (MIT, commit ${COMMIT_SHA.slice(0, 12)}, Grid 22x10). ${scenario.description}. end_reason=${r1.endReason}, pieces=${r1.piecesLocked}/${scenario.piece_cap}, lines=${r1.linesCleared}/${scenario.target_lines}, clears=${JSON.stringify(r1.lineBreakdown)}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: LICENSE,
        agent_tier: agent.tier,
        prng: 'mulberry32',
        generator: scenario.generator,
        target_lines: scenario.target_lines,
        piece_cap: scenario.piece_cap,
        pieces_locked: r1.piecesLocked,
        lines_cleared: r1.linesCleared,
        line_clear_breakdown: r1.lineBreakdown,
        end_reason: r1.endReason,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
        replay_verified: verified,
        solved: r1.solved,
        elapsed_sec: r1.elapsedSec,
        weights: agent.id === 'tas_upstream_ai_2ply' ? UPSTREAM_WEIGHTS : { heightWeight: 1.0, linesWeight: 0, holesWeight: 0, bumpinessWeight: 0.5 },
      },
    };

    fs.writeFileSync(filePath, JSON.stringify(record, null, 2) + '\n');

    summary.push({
      file: fileName,
      level_id: scenario.level_id,
      agent_id: agent.id,
      rng_seed: scenario.rng_seed,
      piece_cap: scenario.piece_cap,
      target_lines: scenario.target_lines,
      lines_cleared: r1.linesCleared,
      pieces_locked: r1.piecesLocked,
      moves: r1.actions.length,
      end_reason: r1.endReason,
      solved: r1.solved,
      verified,
      elapsed_sec: r1.elapsedSec,
      determinism_hash: r1.detHash,
      actions_sha256: r1.actionsSha,
      state_sha256: r1.stateSha,
      line_clear_breakdown: r1.lineBreakdown,
    });
  }
}

const summaryPath = path.join(__dirname, 'summary.json');
fs.writeFileSync(summaryPath, JSON.stringify({
  adapter_id: ADAPTER_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  license: LICENSE,
  all_verified: allMatched,
  total_runs: summary.length,
  runs: summary,
}, null, 2) + '\n');

console.log(`Done: ${summary.length} runs, all_verified=${allMatched}`);
if (!allMatched) process.exit(1);
for (const r of summary) {
  console.log(
    `${r.level_id.padEnd(28)} ${r.agent_id.padEnd(22)} lines=${String(r.lines_cleared).padStart(2)}/${String(r.target_lines).padStart(2)} pieces=${String(r.pieces_locked).padStart(3)}/${String(r.piece_cap).padStart(3)} moves=${String(r.moves).padStart(3)} end=${r.end_reason.padEnd(9)} solved=${String(r.solved).padEnd(5)} ver=${r.verified} t=${r.elapsed_sec}s`
  );
}
