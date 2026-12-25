import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  GRADE_DT,
  getPuzzle,
  gradeProgram,
  validateProgram,
} from './core.mjs';

const UPSTREAM_REPO = 'CuplexUser/AutomationSolver';
const UPSTREAM_COMMIT = '52728372e742dda5df371c19c7e8d800228115a1';
const LICENSE = 'MIT';

const CURATED_SLUGS = [
  'direct-control',
  'seal-in',
  'estop',
  'delayed-start',
  'batch-counter',
  'run-on-timer',
  'flasher',
  'two-hand-press',
];

// Compact cell helpers matching upstream LadderElement schema
const no = (device) => ({ type: 'contact-no', device });
const nc = (device) => ({ type: 'contact-nc', device });
const out = (device) => ({ type: 'coil-out', device });
const set = (device) => ({ type: 'coil-set', device });
const rst = (device) => ({ type: 'coil-reset', device });
const ton = (device, preset) => ({ type: 'timer', device, preset });
const ctu = (device, preset) => ({ type: 'counter', device, preset });
const hw = () => ({ type: 'hwire', device: '' });

function makeRung(id, cells, vlinks = [], comment = '') {
  const rows = cells.length;
  const cols = cells[0].length;
  return { id, rows, cols, cells, vlinks, ...(comment ? { comment } : {}) };
}

function sha256(obj) {
  const str = typeof obj === 'string' ? obj : JSON.stringify(obj);
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function countProgramMetrics(program) {
  let rungs = 0;
  let instructions = 0;
  let contacts = 0;
  let coils = 0;
  let timers = 0;
  let counters = 0;
  let wires = 0;
  let vlinks = 0;
  const actions = [];

  for (let ri = 0; ri < program.rungs.length; ri++) {
    const r = program.rungs[ri];
    rungs++;
    vlinks += (r.vlinks || []).length;
    for (let row = 0; row < r.rows; row++) {
      for (let col = 0; col < r.cols; col++) {
        const el = r.cells[row][col];
        if (!el) continue;
        if (el.type === 'hwire') {
          wires++;
        } else {
          instructions++;
          if (el.type.startsWith('contact-')) contacts++;
          else if (el.type.startsWith('coil-')) coils++;
          else if (el.type === 'timer') timers++;
          else if (el.type === 'counter') counters++;
        }
        actions.push({
          rung: ri,
          row,
          col,
          type: el.type,
          device: el.device || '',
          ...(el.preset != null ? { preset: el.preset } : {}),
        });
      }
    }
  }
  return { rungs, instructions, contacts, coils, timers, counters, wires, vlinks, actions };
}

/**
 * Naive baseline: wire each input X_k directly (NO contact) to output Y_k (coil-out),
 * capped by puzzle maxRungs. No latches, NC interlocks, timers, counters, or anti-repeat.
 */
function buildBaselineProgram(spec) {
  const inputs = (spec.devices || []).filter((d) => d.io === 'input').map((d) => d.address);
  const outputs = (spec.devices || []).filter((d) => d.io === 'output').map((d) => d.address);
  const count = Math.min(inputs.length, outputs.length, spec.maxRungs ?? outputs.length);
  const rungs = [];
  for (let i = 0; i < count; i++) {
    rungs.push(makeRung(`b${i}`, [[no(inputs[i]), out(outputs[i])]], [], `naive ${inputs[i]}->${outputs[i]}`));
  }
  return { rungs };
}

/**
 * Candidate optimal TAS ladder-logic programs for the 8 curated levels.
 * Each is then passed through automated dead-element/rung minimization scored
 * by upstream gradeProgram().
 */
function buildTasCandidate(slug) {
  switch (slug) {
    case 'direct-control':
      // Y0 = X0 (1 rung, 2 instructions)
      return {
        rungs: [
          makeRung('r0', [[no('X0'), out('Y0')]], [], 'direct passthrough'),
        ],
      };

    case 'seal-in':
      // Y0 = (X0 | Y0) & !X1 (1 rung, 4 instructions)
      return {
        rungs: [
          makeRung(
            'r0',
            [
              [no('X0'), nc('X1'), out('Y0')],
              [no('Y0'), null, null],
            ],
            [{ row: 0, col: 0 }, { row: 0, col: 1 }],
            'seal-in latch with stop',
          ),
        ],
      };

    case 'estop':
      // Y0 = (X0 | Y0) & !X1 & X2 (1 rung, 5 instructions)
      // X2 is wired normally closed (true when healthy)
      return {
        rungs: [
          makeRung(
            'r0',
            [
              [no('X0'), nc('X1'), no('X2'), out('Y0')],
              [no('Y0'), null, null, null],
            ],
            [{ row: 0, col: 0 }, { row: 0, col: 1 }],
            'seal-in with stop & NC e-stop',
          ),
        ],
      };

    case 'delayed-start':
      // Minimal 3-rung solution (instead of 4 maxRungs):
      // r0: Y1 = (X0 | Y1) & !X1 (beacon doubles as run latch, saving M0!)
      // r1: T0(K=20) driven by Y1
      // r2: Y0 = T0
      return {
        rungs: [
          makeRung(
            'r0',
            [
              [no('X0'), nc('X1'), out('Y1')],
              [no('Y1'), null, null],
            ],
            [{ row: 0, col: 0 }, { row: 0, col: 1 }],
            'beacon doubles as sealed run latch',
          ),
          makeRung('r1', [[no('Y1'), ton('T0', 20)]], [], '2.0s start delay timer'),
          makeRung('r2', [[no('T0'), out('Y0')]], [], 'motor starts after delay'),
        ],
      };

    case 'batch-counter':
      // r0: C0(K=5) driven by X0
      // r1: Y0 = C0
      // r2: RST C0 driven by X1
      return {
        rungs: [
          makeRung('r0', [[no('X0'), ctu('C0', 5)]], [], 'count 5 parts'),
          makeRung('r1', [[no('C0'), out('Y0')]], [], 'batch full lamp'),
          makeRung('r2', [[no('X1'), rst('C0')]], [], 'reset counter'),
        ],
      };

    case 'run-on-timer':
      // r0: Y0 = (X0 | Y0) & !X1
      // r1: Y1 = Y0 | (Y1 & !T0)
      // r2: T0(K=30) = Y1 & !Y0
      return {
        rungs: [
          makeRung(
            'r0',
            [
              [no('X0'), nc('X1'), out('Y0')],
              [no('Y0'), null, null],
            ],
            [{ row: 0, col: 0 }, { row: 0, col: 1 }],
            'motor seal-in',
          ),
          makeRung(
            'r1',
            [
              [no('Y0'), hw(), out('Y1')],
              [no('Y1'), nc('T0'), null],
            ],
            [{ row: 0, col: 0 }, { row: 0, col: 2 }],
            'fan holds after motor stops',
          ),
          makeRung('r2', [[no('Y1'), nc('Y0'), ton('T0', 30)]], [], '3.0s run-on timer'),
        ],
      };

    case 'flasher':
      // r0: T0(K=10) = X0 & !T1
      // r1: T1(K=10) = T0
      // r2: Y0 = X0 & !T0
      return {
        rungs: [
          makeRung('r0', [[no('X0'), nc('T1'), ton('T0', 10)]], [], 'on-phase timer'),
          makeRung('r1', [[no('T0'), ton('T1', 10)]], [], 'off-phase timer'),
          makeRung('r2', [[no('X0'), nc('T0'), out('Y0')]], [], 'hazard beacon output'),
        ],
      };

    case 'two-hand-press':
      // Minimal 3-rung solution (instead of 4 hinted / 6 maxRungs):
      // r0: Y0 = X0 & X1 & X2 & !Y1 (Y1 doubles as done latch, saving M0!)
      // r1: SET Y1 = X3
      // r2: RST Y1 = !X0 & !X1
      return {
        rungs: [
          makeRung('r0', [[no('X0'), no('X1'), no('X2'), nc('Y1'), out('Y0')]], [], 'advance on both palms, healthy estop, not done'),
          makeRung('r1', [[no('X3'), set('Y1')]], [], 'latch done/lamp at bottom'),
          makeRung('r2', [[nc('X0'), nc('X1'), rst('Y1')]], [], 'reset done/lamp when both palms released'),
        ],
      };

    default:
      throw new Error(`No TAS candidate for slug: ${slug}`);
  }
}

/**
 * Greedy automated minimization pass: tries deleting each rung and replacing
 * each contact with hwire. Accepts any strictly smaller program that still
 * passes validateProgram() + gradeProgram() with solved===true, score>=bestScore,
 * and no increase in total elapsedMs.
 */
function minimizeProgram(spec, program) {
  let best = structuredClone(program);
  let bestGrade = gradeProgram(spec, best);
  if (!bestGrade.solved) return { program: best, grade: bestGrade, prunedCount: 0 };
  const baseElapsed = bestGrade.scenarios.reduce((s, x) => s + x.elapsedMs, 0);
  let prunedCount = 0;

  let improved = true;
  while (improved) {
    improved = false;
    if (best.rungs.length > 1) {
      for (let ri = 0; ri < best.rungs.length; ri++) {
        const cand = structuredClone(best);
        cand.rungs.splice(ri, 1);
        const val = validateProgram(spec, cand);
        if (!val.valid) continue;
        const g = gradeProgram(spec, cand);
        const el = g.scenarios.reduce((s, x) => s + x.elapsedMs, 0);
        if (g.solved && g.score >= bestGrade.score && el <= baseElapsed) {
          best = cand;
          bestGrade = g;
          prunedCount++;
          improved = true;
          break;
        }
      }
      if (improved) continue;
    }

    for (let ri = 0; ri < best.rungs.length && !improved; ri++) {
      const r = best.rungs[ri];
      for (let row = 0; row < r.rows && !improved; row++) {
        for (let col = 0; col < r.cols && !improved; col++) {
          const cell = r.cells[row][col];
          if (!cell || !cell.type.startsWith('contact-')) continue;
          const cand = structuredClone(best);
          cand.rungs[ri].cells[row][col] = hw();
          const val = validateProgram(spec, cand);
          if (!val.valid) continue;
          const g = gradeProgram(spec, cand);
          const el = g.scenarios.reduce((s, x) => s + x.elapsedMs, 0);
          if (g.solved && g.score >= bestGrade.score && el <= baseElapsed) {
            best = cand;
            bestGrade = g;
            prunedCount++;
            improved = true;
          }
        }
      }
    }
  }

  return { program: best, grade: bestGrade, prunedCount };
}

function evalDoubleRun(spec, program) {
  const t0 = performance.now();
  const val1 = validateProgram(spec, program);
  const g1 = gradeProgram(spec, program);
  const dt1 = performance.now() - t0;

  const t1 = performance.now();
  const val2 = validateProgram(spec, program);
  const g2 = gradeProgram(spec, program);
  const dt2 = performance.now() - t1;

  const canonical1 = JSON.stringify({ valid: val1.valid, errors: val1.errors, grade: g1 });
  const canonical2 = JSON.stringify({ valid: val2.valid, errors: val2.errors, grade: g2 });
  if (canonical1 !== canonical2) {
    throw new Error(`NON-DETERMINISM DETECTED on ${spec.slug}`);
  }

  const metrics = countProgramMetrics(program);
  const actionsSha = sha256(metrics.actions);
  const totalElapsedMs = g1.scenarios.reduce((s, x) => s + x.elapsedMs, 0);
  const totalTicks = Math.round(totalElapsedMs / GRADE_DT);
  const scenariosPassed = g1.scenarios.filter((s) => s.passed).length;

  const detPayload = {
    game_id: 'ext_js_automation_solver',
    commit_sha: UPSTREAM_COMMIT,
    level_id: spec.slug,
    grade_dt_ms: GRADE_DT,
    program_actions_sha256: actionsSha,
    valid: val1.valid,
    solved: g1.solved,
    score: g1.score,
    scenarios: g1.scenarios.map((s) => ({
      name: s.name,
      passed: s.passed,
      elapsedMs: s.elapsedMs,
      steps: s.steps.map((st) => ({ label: st.label, passed: st.passed, failures: st.failures })),
    })),
  };

  return {
    val: val1,
    grade: g1,
    metrics,
    actionsSha,
    determinismHash: sha256(detPayload),
    totalElapsedMs,
    totalTicks,
    scenariosPassed,
    scenariosTotal: g1.scenarios.length,
    run1Ms: Math.round(dt1 * 100) / 100,
    doubleRunMs: Math.round((dt1 + dt2) * 100) / 100,
  };
}

function makeReplay(spec, policy, agentId, program, evalRes, prunedCount = 0) {
  return {
    schema_version: '1.0',
    game_id: 'ext_js_automation_solver',
    commit_sha: UPSTREAM_COMMIT,
    level_id: spec.slug,
    rng_seed: 0,
    tick_rate_hz: Math.round(1000 / GRADE_DT),
    actions: evalRes.metrics.actions,
    frames_or_moves: evalRes.metrics.instructions,
    final_score: evalRes.grade.score,
    metric_label: 'grade_score',
    higher_is_better: true,
    determinism_hash: evalRes.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    solved: evalRes.grade.solved,
    is_cleared: evalRes.grade.solved,
    notes: `${spec.title} (${spec.difficulty}, ${spec.category}) ${policy}. Double-run verified via upstream gradeProgram() on pro5kvrdma2.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      license: LICENSE,
      puzzle_order: spec.order,
      puzzle_title: spec.title,
      puzzle_difficulty: spec.difficulty,
      puzzle_category: spec.category,
      process_id: spec.processId,
      policy,
      valid_program: evalRes.val.valid,
      validation_errors: evalRes.val.errors,
      validation_warnings: evalRes.val.warnings,
      max_rungs: spec.maxRungs ?? null,
      total_rungs: evalRes.metrics.rungs,
      total_instructions: evalRes.metrics.instructions,
      total_contacts: evalRes.metrics.contacts,
      total_coils: evalRes.metrics.coils,
      total_timers: evalRes.metrics.timers,
      total_counters: evalRes.metrics.counters,
      total_wires: evalRes.metrics.wires,
      total_vlinks: evalRes.metrics.vlinks,
      pruned_elements: prunedCount,
      grade_dt_ms: GRADE_DT,
      total_elapsed_ms: evalRes.totalElapsedMs,
      total_ticks: evalRes.totalTicks,
      scenarios_passed: evalRes.scenariosPassed,
      scenarios_total: evalRes.scenariosTotal,
      scenarios: evalRes.grade.scenarios.map((s) => ({
        name: s.name,
        passed: s.passed,
        elapsed_ms: s.elapsedMs,
        steps_passed: s.steps.filter((st) => st.passed).length,
        steps_total: s.steps.length,
      })),
      actions_sha256: evalRes.actionsSha,
      run1_elapsed_ms: evalRes.run1Ms,
      double_run_elapsed_ms: evalRes.doubleRunMs,
      program_rungs: program.rungs,
    },
  };
}

const outDir = process.argv[2] || '/dev/shm/automation_solver_work/runs';
fs.mkdirSync(outDir, { recursive: true });

const summary = [];
for (const slug of CURATED_SLUGS) {
  const spec = getPuzzle(slug);
  if (!spec || spec.kind !== 'ladder') {
    throw new Error(`Invalid or missing ladder puzzle: ${slug}`);
  }

  const baseProg = buildBaselineProgram(spec);
  const baseEval = evalDoubleRun(spec, baseProg);
  const baseReplay = makeReplay(spec, 'baseline', 'baseline_direct_io', baseProg, baseEval, 0);
  const baseFile = `ext_js_automation_solver_${slug.replace(/-/g, '_')}_baseline.json`;
  fs.writeFileSync(path.join(outDir, baseFile), JSON.stringify(baseReplay, null, 2) + '\n');

  const rawTas = buildTasCandidate(slug);
  const { program: tasProg, prunedCount } = minimizeProgram(spec, rawTas);
  const tasEval = evalDoubleRun(spec, tasProg);
  const tasReplay = makeReplay(spec, 'tas', 'tas_synthesized_optimal', tasProg, tasEval, prunedCount);
  const tasFile = `ext_js_automation_solver_${slug.replace(/-/g, '_')}_tas.json`;
  fs.writeFileSync(path.join(outDir, tasFile), JSON.stringify(tasReplay, null, 2) + '\n');

  summary.push({
    slug,
    order: spec.order,
    difficulty: spec.difficulty,
    category: spec.category,
    processId: spec.processId,
    maxRungs: spec.maxRungs,
    baseline: {
      file: baseFile,
      valid: baseEval.val.valid,
      solved: baseEval.grade.solved,
      score: baseEval.grade.score,
      rungs: baseEval.metrics.rungs,
      instructions: baseEval.metrics.instructions,
      ticks: baseEval.totalTicks,
      elapsedMs: baseEval.totalElapsedMs,
      scenarios: `${baseEval.scenariosPassed}/${baseEval.scenariosTotal}`,
      determinism_hash: baseEval.determinismHash,
      actions_sha256: baseEval.actionsSha,
    },
    tas: {
      file: tasFile,
      valid: tasEval.val.valid,
      solved: tasEval.grade.solved,
      score: tasEval.grade.score,
      rungs: tasEval.metrics.rungs,
      instructions: tasEval.metrics.instructions,
      ticks: tasEval.totalTicks,
      elapsedMs: tasEval.totalElapsedMs,
      pruned: prunedCount,
      scenarios: `${tasEval.scenariosPassed}/${tasEval.scenariosTotal}`,
      determinism_hash: tasEval.determinismHash,
      actions_sha256: tasEval.actionsSha,
    },
  });

  console.log(
    `[${String(spec.order).padStart(2, '0')}] ${slug.padEnd(16)} | ` +
    `BASE: solved=${String(baseEval.grade.solved).padEnd(5)} score=${String(baseEval.grade.score).padStart(3)} r=${baseEval.metrics.rungs} i=${baseEval.metrics.instructions} t=${baseEval.totalTicks} | ` +
    `TAS: solved=${String(tasEval.grade.solved).padEnd(5)} score=${String(tasEval.grade.score).padStart(3)} r=${tasEval.metrics.rungs} i=${tasEval.metrics.instructions} t=${tasEval.totalTicks} pruned=${prunedCount}`
  );
}

fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify({
  game_id: 'ext_js_automation_solver',
  upstream_repo: UPSTREAM_REPO,
  upstream_commit: UPSTREAM_COMMIT,
  license: LICENSE,
  generated_at: new Date().toISOString(),
  levels: summary,
}, null, 2) + '\n');
console.log('Done. Wrote', summary.length * 2, 'replays + summary.json');
