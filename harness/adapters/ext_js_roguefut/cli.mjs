#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { SCENARIOS, UPSTREAM_META } from './levels.mjs';
import { doubleRunVerify } from './adapter.mjs';
import { solveScenario } from './solver.mjs';
import * as rf from './core_bundle.mjs';

function parseArgs(argv) {
  const args = { mode: 'bench', outDir: '.', verifyFiles: [], maxDecisions: 600 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--mode') args.mode = argv[++i];
    else if (a === '--out-dir') args.outDir = argv[++i];
    else if (a === '--max-decisions') args.maxDecisions = Number(argv[++i]);
    else if (a === '--verify-files') {
      while (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
        args.verifyFiles.push(argv[++i]);
      }
    }
  }
  return args;
}

function buildRecord({ scenario, agentId, agentTier, solverName, sol, verified, scoreDeltaVsBase }) {
  const r = verified.run1;
  const now = new Date().toISOString();
  return {
    schema_version: '1.0',
    game_id: 'ext_js_roguefut',
    commit_sha: UPSTREAM_META.commitShort,
    level_id: scenario.id,
    rng_seed: scenario.rngSeed,
    tick_rate_hz: 1,
    actions: sol.actions,
    final_score: r.finalScore,
    frames_or_moves: r.totalActions,
    metric_label:
      'Career score (matches_won*1000 + divisions_cleared*2500 + goals*10 + round(peligro); higher is better)',
    higher_is_better: true,
    determinism_hash: r.determinismHash,
    agent_id: agentId,
    verified_at: now,
    verified_double_run: verified.match,
    notes: `scenario=${scenario.id} (seed=${scenario.runSeed}, formation=${scenario.formation}), solved=${r.solved}, phase=${r.finalPhase}, matches_won=${r.matchesWon}, divs=${r.divisionsCleared}, goals=${r.totalGoals}, peligro=${r.totalPeligro}, decisions=${r.totalActions}, upstream_verify=${r.upstreamValid}, delta_vs_base=${scoreDeltaVsBase}`,
    extra: {
      upstream_repo: UPSTREAM_META.repo,
      upstream_commit: UPSTREAM_META.commitShort,
      upstream_commit_full: UPSTREAM_META.commitFull,
      upstream_license: UPSTREAM_META.license,
      upstream_rules_version: rf.RULES_VERSION,
      upstream_content_version: rf.CONTENT_VERSION,
      upstream_shim: UPSTREAM_META.shim,
      upstream_verify_valid: r.upstreamValid,
      upstream_verify_hash: r.upstreamHash,
      upstream_decisions_validated: r.decisionesValidadas,
      run_seed: scenario.runSeed,
      starter_formation: scenario.formation,
      solved: r.solved,
      final_phase: r.finalPhase,
      final_division: r.finalDivision,
      final_match_number: r.finalMatchNumber,
      matches_won: r.matchesWon,
      divisions_cleared: r.divisionsCleared,
      total_goals: r.totalGoals,
      total_peligro: r.totalPeligro,
      final_lives: r.finalLives,
      final_coins: r.finalCoins,
      final_perks: r.finalPerks,
      agent_tier: agentTier,
      solver: solverName,
      solve_elapsed_sec: Number(sol.elapsedSec.toFixed(4)),
      score_delta_vs_baseline: scoreDeltaVsBase,
      failure_reason: sol.failureReason,
      actions_sha256: r.actionsSha256,
      state_sha256: r.stateSha256,
      determinism_hash: r.determinismHash,
      double_run_match: verified.match,
    },
  };
}

function runBench(args) {
  fs.mkdirSync(args.outDir, { recursive: true });
  const rows = [];

  for (const scenario of SCENARIOS) {
    const baseSol = solveScenario(scenario, 'baseline', args.maxDecisions);
    const tasSol = solveScenario(scenario, 'tas', args.maxDecisions);

    const baseVer = doubleRunVerify(scenario, baseSol.actions);
    const tasVer = doubleRunVerify(scenario, tasSol.actions);
    if (!baseVer.match || !tasVer.match) {
      throw new Error(`Double-run mismatch on ${scenario.id}`);
    }

    const delta = tasVer.run1.finalScore - baseVer.run1.finalScore;

    const baseRec = buildRecord({
      scenario,
      agentId: 'baseline_greedy_first',
      agentTier: 'baseline',
      solverName: 'greedy_first_min_cards_skip_shop',
      sol: baseSol,
      verified: baseVer,
      scoreDeltaVsBase: 0,
    });
    const tasRec = buildRecord({
      scenario,
      agentId: 'tas_combo_optimizer',
      agentTier: 'tas',
      solverName: 'combinatorial_chain_order_revulsivo_shop_opt',
      sol: tasSol,
      verified: tasVer,
      scoreDeltaVsBase: delta,
    });

    const baseFile = `ext_js_roguefut_${scenario.id}_baseline_greedy_first.json`;
    const tasFile = `ext_js_roguefut_${scenario.id}_tas_combo_optimizer.json`;
    fs.writeFileSync(path.join(args.outDir, baseFile), JSON.stringify(baseRec) + '\n');
    fs.writeFileSync(path.join(args.outDir, tasFile), JSON.stringify(tasRec) + '\n');

    rows.push({
      scenario: scenario.id,
      seed: scenario.runSeed,
      formation: scenario.formation,
      base_file: baseFile,
      base_solved: baseVer.run1.solved,
      base_score: baseVer.run1.finalScore,
      base_matches: baseVer.run1.matchesWon,
      base_divs: baseVer.run1.divisionsCleared,
      base_goals: baseVer.run1.totalGoals,
      base_peligro: baseVer.run1.totalPeligro,
      base_actions: baseVer.run1.totalActions,
      base_det: baseVer.run1.determinismHash,
      base_act_sha: baseVer.run1.actionsSha256,
      base_state_sha: baseVer.run1.stateSha256,
      base_up_hash: baseVer.run1.upstreamHash,
      tas_file: tasFile,
      tas_solved: tasVer.run1.solved,
      tas_score: tasVer.run1.finalScore,
      tas_matches: tasVer.run1.matchesWon,
      tas_divs: tasVer.run1.divisionsCleared,
      tas_goals: tasVer.run1.totalGoals,
      tas_peligro: tasVer.run1.totalPeligro,
      tas_actions: tasVer.run1.totalActions,
      tas_det: tasVer.run1.determinismHash,
      tas_act_sha: tasVer.run1.actionsSha256,
      tas_state_sha: tasVer.run1.stateSha256,
      tas_up_hash: tasVer.run1.upstreamHash,
      delta,
      tas_reason: tasSol.failureReason,
      base_reason: baseSol.failureReason,
    });

    console.log(
      `[${scenario.id}] BASE: score=${baseVer.run1.finalScore} (M=${baseVer.run1.matchesWon} D=${baseVer.run1.divisionsCleared} G=${baseVer.run1.totalGoals} solved=${baseVer.run1.solved}) | TAS: score=${tasVer.run1.finalScore} (M=${tasVer.run1.matchesWon} D=${tasVer.run1.divisionsCleared} G=${tasVer.run1.totalGoals} solved=${tasVer.run1.solved}) | delta=+${delta} | double_run=PASS`
    );
  }

  console.log('\n=== SUMMARY JSON ===');
  console.log(JSON.stringify(rows, null, 2));
}

function runVerify(args) {
  let ok = 0;
  for (const fp of args.verifyFiles) {
    const rec = JSON.parse(fs.readFileSync(fp, 'utf8'));
    const scenario = SCENARIOS.find((s) => s.id === rec.level_id);
    if (!scenario) throw new Error(`Unknown level_id ${rec.level_id} in ${fp}`);
    const v = doubleRunVerify(scenario, rec.actions);
    const matchesRec =
      v.match &&
      v.run1.determinismHash === rec.determinism_hash &&
      v.run1.finalScore === rec.final_score &&
      v.run1.actionsSha256 === rec.extra.actions_sha256 &&
      v.run1.stateSha256 === rec.extra.state_sha256 &&
      v.run1.solved === rec.extra.solved;
    if (!matchesRec) {
      throw new Error(`VERIFY FAILED for ${fp}`);
    }
    ok++;
    console.log(`VERIFIED ${path.basename(fp)}: score=${v.run1.finalScore} solved=${v.run1.solved} det=${v.run1.determinismHash.slice(0, 12)}`);
  }
  console.log(`ALL ${ok}/${args.verifyFiles.length} VERIFIED`);
}

const args = parseArgs(process.argv);
if (args.mode === 'verify') runVerify(args);
else runBench(args);
