// Benchmark runner & double-run determinism verifier for ext_js_pachinko.
// Upstream: https://github.com/cschweda/metaincognita-pachinko (MIT, 6591807ff4d067f4a8bde82ad74629222f8ed08a)

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runEpisode } from './pachinko_core.mjs';
import { SCENARIOS } from './scenarios.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPSTREAM_REPO = 'cschweda/metaincognita-pachinko';
const UPSTREAM_URL = 'https://github.com/cschweda/metaincognita-pachinko';
const COMMIT_SHA = '6591807ff4d067f4a8bde82ad74629222f8ed08a';
const GAME_ID = 'ext_js_pachinko';
const METRIC_LABEL = 'Balls won (chakker +3, tulip +1, minor +3, payout gate +15)';

function sha256(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function fmtPower(p) {
  return Number(Math.max(0.21, Math.min(1.0, p))).toFixed(3);
}

function statePayload(res) {
  return JSON.stringify({
    finalScore: res.finalScore,
    solved: res.solved,
    ticks: res.ticks,
    ballsLaunched: res.ballsLaunched,
    chakkerHits: res.chakkerHits,
    payoutGateHits: res.payoutGateHits,
    tulipTogglesOpen: res.tulipTogglesOpen,
    minorPocketHits: res.minorPocketHits,
    deadPocketHits: res.deadPocketHits,
    drained: res.drained,
    captured: res.captured,
    rescued: res.rescued,
    eventTrace: res.eventTrace,
  });
}

function compareScore(a, b) {
  if (a.finalScore !== b.finalScore) return a.finalScore - b.finalScore;
  if (a.payoutGateHits !== b.payoutGateHits) return a.payoutGateHits - b.payoutGateHits;
  if (a.chakkerHits !== b.chakkerHits) return a.chakkerHits - b.chakkerHits;
  return b.ticks - a.ticks; // slightly faster finish as tiebreaker
}

function baselineFixedDial(scenario) {
  const fixed = fmtPower(0.55);
  const actions = Array.from({ length: scenario.ballCount }, () => fixed);
  const t0 = performance.now();
  const res = runEpisode(scenario, actions);
  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  return { actions, evalCount: 1, elapsedMs, res };
}

function tasDialSearch(scenario) {
  const t0 = performance.now();
  let evalCount = 0;
  const n = scenario.ballCount;

  // Stage 1: Coarse sweep of constant dial powers
  const coarsePowers = [];
  for (let p = 0.24; p <= 0.961; p += 0.06) {
    coarsePowers.push(Number(p.toFixed(3)));
  }

  const scored = [];
  for (const p of coarsePowers) {
    const actions = Array.from({ length: n }, () => fmtPower(p));
    const res = runEpisode(scenario, actions);
    evalCount++;
    scored.push({ p, res, actions });
  }
  scored.sort((a, b) => compareScore(b.res, a.res));

  // Stage 2: Fine sweep around top-2 coarse powers
  const tested = new Set(coarsePowers.map(p => fmtPower(p)));
  const fineCandidates = [];
  for (let k = 0; k < Math.min(2, scored.length); k++) {
    const center = scored[k].p;
    for (let d = -0.05; d <= 0.051; d += 0.01) {
      const p = Math.max(0.21, Math.min(1.0, Number((center + d).toFixed(3))));
      const key = fmtPower(p);
      if (!tested.has(key)) {
        tested.add(key);
        fineCandidates.push(p);
      }
    }
  }
  for (const p of fineCandidates) {
    const actions = Array.from({ length: n }, () => fmtPower(p));
    const res = runEpisode(scenario, actions);
    evalCount++;
    scored.push({ p, res, actions });
  }
  scored.sort((a, b) => compareScore(b.res, a.res));

  let best = scored[0];
  let bestActions = [...best.actions];
  let bestRes = best.res;

  // Build focused per-ball candidate palette from top constant powers + spread
  const paletteSet = new Set();
  for (let k = 0; k < Math.min(4, scored.length); k++) {
    paletteSet.add(fmtPower(scored[k].p));
  }
  for (const p of [0.30, 0.45, 0.60, 0.75, 0.90]) {
    paletteSet.add(fmtPower(p));
  }
  const palette = [...paletteSet].sort();

  // Stage 3: Per-ball deterministic coordinate ascent (exploits tulip state & multiball)
  for (let i = 0; i < n; i++) {
    const orig = bestActions[i];
    let localBestP = orig;
    let localBestRes = bestRes;
    for (const pStr of palette) {
      if (pStr === orig) continue;
      bestActions[i] = pStr;
      const res = runEpisode(scenario, bestActions);
      evalCount++;
      if (compareScore(res, localBestRes) > 0) {
        localBestRes = res;
        localBestP = pStr;
      }
    }
    bestActions[i] = localBestP;
    bestRes = localBestRes;
  }

  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  return { actions: bestActions, evalCount, elapsedMs, res: bestRes };
}

function parseOutDir() {
  const idx = process.argv.indexOf('--out');
  if (idx >= 0 && process.argv[idx + 1]) return path.resolve(process.argv[idx + 1]);
  return path.resolve(__dirname, '../../../submissions/runs');
}

function verifyAndBuildRecord(scenario, agentId, agentTier, searchInfo) {
  const actions = searchInfo.actions;
  const run1 = runEpisode(scenario, actions);
  const run2 = runEpisode(scenario, actions);

  const actionsStr = JSON.stringify(actions);
  const stateStr1 = statePayload(run1);
  const stateStr2 = statePayload(run2);

  const actionsHash = sha256(actionsStr);
  const stateHash1 = sha256(stateStr1);
  const stateHash2 = sha256(stateStr2);

  if (stateHash1 !== stateHash2 || run1.finalScore !== run2.finalScore || run1.ticks !== run2.ticks) {
    throw new Error(`Determinism mismatch for ${scenario.id}/${agentId}: ${stateHash1} vs ${stateHash2}`);
  }

  const detHash = sha256(`${GAME_ID}|${COMMIT_SHA}|${scenario.id}|${scenario.seed}|${actionsHash}|${stateHash1}`);

  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.id,
    rng_seed: scenario.seed,
    tick_rate_hz: 60,
    actions,
    final_score: run1.finalScore,
    frames_or_moves: run1.ticks,
    metric_label: METRIC_LABEL,
    higher_is_better: true,
    solved: run1.solved,
    determinism_hash: detHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `Upstream https://github.com/${UPSTREAM_REPO} (MIT, commit ${COMMIT_SHA.slice(0, 12)}). scenario=${scenario.id} (${scenario.category}), agent=${agentId}, balls=${run1.ballsLaunched}, won=${run1.finalScore}, target=${scenario.targetScore}, solved=${run1.solved}, chakker=${run1.chakkerHits}, payout_gate=${run1.payoutGateHits}, tulip_open=${run1.tulipTogglesOpen}, minor=${run1.minorPocketHits}, dead=${run1.deadPocketHits}, evals=${searchInfo.evalCount}.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_url: UPSTREAM_URL,
      license: 'MIT',
      category: scenario.category,
      scenario_name: scenario.name,
      agent_tier: agentTier,
      gate_open: scenario.gateOpen,
      spacing_x: scenario.spacingX,
      spacing_y: scenario.spacingY,
      pin_count: run1.pinCount,
      gravity_y: scenario.tuning.gravityY,
      pin_restitution: scenario.tuning.pinRestitution,
      ball_restitution: scenario.tuning.ballRestitution,
      ball_to_ball_collisions: scenario.tuning.ballToBallCollisions,
      launch_interval_ms: scenario.tuning.launchInterval,
      target_score: scenario.targetScore,
      solved: run1.solved,
      balls_launched: run1.ballsLaunched,
      return_per_ball: run1.returnPerBall,
      chakker_hits: run1.chakkerHits,
      payout_gate_hits: run1.payoutGateHits,
      tulip_toggles_open: run1.tulipTogglesOpen,
      minor_pocket_hits: run1.minorPocketHits,
      dead_pocket_hits: run1.deadPocketHits,
      drained: run1.drained,
      captured: run1.captured,
      rescued: run1.rescued,
      search_evals: searchInfo.evalCount,
      elapsed_ms: searchInfo.elapsedMs,
      actions_sha256: actionsHash,
      state_sha256: stateHash1,
      replay_verified: true,
    },
  };
}

function main() {
  const outDir = parseOutDir();
  fs.mkdirSync(outDir, { recursive: true });

  const summary = [];
  for (const scenario of SCENARIOS) {
    const baseInfo = baselineFixedDial(scenario);
    const baseRec = verifyAndBuildRecord(scenario, 'baseline_fixed_dial', 'baseline', baseInfo);
    const baseFile = `${GAME_ID}_${scenario.id}_baseline_fixed_dial.json`;
    fs.writeFileSync(path.join(outDir, baseFile), JSON.stringify(baseRec, null, 2) + '\n');

    const tasInfo = tasDialSearch(scenario);
    const tasRec = verifyAndBuildRecord(scenario, 'tas_dial_search', 'tas_search', tasInfo);
    const tasFile = `${GAME_ID}_${scenario.id}_tas_dial_search.json`;
    fs.writeFileSync(path.join(outDir, tasFile), JSON.stringify(tasRec, null, 2) + '\n');

    summary.push({
      scenario: scenario.id,
      target: scenario.targetScore,
      balls: scenario.ballCount,
      gate_open: scenario.gateOpen,
      baseline: {
        file: baseFile,
        score: baseRec.final_score,
        solved: baseRec.solved,
        ticks: baseRec.frames_or_moves,
        det_hash: baseRec.determinism_hash,
        actions_sha256: baseRec.extra.actions_sha256,
        state_sha256: baseRec.extra.state_sha256,
        chakker: baseRec.extra.chakker_hits,
        payout_gate: baseRec.extra.payout_gate_hits,
        tulip: baseRec.extra.tulip_toggles_open,
        minor: baseRec.extra.minor_pocket_hits,
        rescued: baseRec.extra.rescued,
      },
      tas: {
        file: tasFile,
        score: tasRec.final_score,
        solved: tasRec.solved,
        ticks: tasRec.frames_or_moves,
        evals: tasRec.extra.search_evals,
        elapsed_ms: tasRec.extra.elapsed_ms,
        det_hash: tasRec.determinism_hash,
        actions_sha256: tasRec.extra.actions_sha256,
        state_sha256: tasRec.extra.state_sha256,
        chakker: tasRec.extra.chakker_hits,
        payout_gate: tasRec.extra.payout_gate_hits,
        tulip: tasRec.extra.tulip_toggles_open,
        minor: tasRec.extra.minor_pocket_hits,
        rescued: tasRec.extra.rescued,
      },
    });
  }

  console.log(JSON.stringify({ outDir, count: summary.length * 2, summary }, null, 2));
}

main();
