import { registerHooks } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const [, , repoDir, runsDir, summaryPath] = process.argv;
if (!repoDir || !runsDir || !summaryPath) {
  console.error('Usage: node --experimental-transform-types adapter.mjs <repoDir> <runsDir> <summaryPath>');
  process.exit(1);
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && !specifier.endsWith('.ts') && !specifier.endsWith('.js') && context.parentURL) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, specifier + '.ts');
      if (existsSync(candidate)) return { url: pathToFileURL(candidate).href, shortCircuit: true };
      const idx = path.resolve(parentDir, specifier, 'index.ts');
      if (existsSync(idx)) return { url: pathToFileURL(idx).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { cellCount, coords, mineCount } = await import(pathToFileURL(path.join(repoDir, 'src/core/board.ts')).href);
const { newGame, openCell, toggleFlag, flagsPlaced, HIDDEN, OPEN, FLAG } = await import(pathToFileURL(path.join(repoDir, 'src/core/game.ts')).href);
const { PRESETS, boardFromRows, randomBoard } = await import(pathToFileURL(path.join(repoDir, 'src/core/presets.ts')).href);
const { solve, TIER_NAMES } = await import(pathToFileURL(path.join(repoDir, 'src/core/solver.ts')).href);
const { bestStart } = await import(pathToFileURL(path.join(repoDir, 'src/core/suggest.ts')).href);

const GAME_ID = 'ext_js_reverse_minesweeper';
const UPSTREAM_REPO = 'pisan-labs/reverse-minesweeper-studio';
const UPSTREAM_VERSION = '1.0.0';
const COMMIT_SHA = 'fba71059199d4dd4d9877f164747ebe0724645cb';
const VERIFIED_AT = new Date().toISOString();

function sha256(val) {
  return 'sha256:' + createHash('sha256').update(typeof val === 'string' ? val : JSON.stringify(val)).digest('hex');
}

function buildPreset(id) {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`Missing preset: ${id}`);
  const board = boardFromRows(p.rows);
  board.start = bestStart(board);
  return { board, name: p.name, source: `preset:${p.id}`, rngSeed: 0 };
}

function buildRandom(w, h, density, seed) {
  const board = randomBoard(w, h, density, seed);
  board.start = bestStart(board, 20);
  if (board.start < 0) throw new Error(`No safe start for seed ${seed}`);
  return { board, name: `Random ${w}x${h} (d=${density}, s=${seed})`, source: `randomBoard(${w},${h},${density},${seed})`, rngSeed: seed };
}

const SCENARIOS = [
  { id: 'preset_arrow', label: 'Arrow 16x12 (T0 opening)', build: () => buildPreset('arrow') },
  { id: 'preset_hi', label: 'HI 16x12 (T1 single-cell)', build: () => buildPreset('hi') },
  { id: 'preset_heart', label: 'Heart 16x14 (T2 pairwise)', build: () => buildPreset('heart') },
  { id: 'preset_idil', label: 'Idil 20x13 (T2 pairwise)', build: () => buildPreset('idil') },
  { id: 'rand_12x12_s1073', label: 'Random 12x12 s1073 (T3 frontier)', build: () => buildRandom(12, 12, 0.19, 1073) },
  { id: 'preset_box', label: 'Walled Box 14x12 (T4 mine-count)', build: () => buildPreset('box') },
  { id: 'rand_12x12_s505', label: 'Random 12x12 s505 (T4 mine-count)', build: () => buildRandom(12, 12, 0.16, 505) },
  { id: 'preset_trap', label: 'Box w/ Secret 14x12 (sealed/ambiguous)', build: () => buildPreset('trap') },
];

/**
 * Policy 1: Baseline Tier-1-only player (no pairwise, no frontier search,
 * no global mine count, no chording, zero guesses).
 */
function planBaseline(board) {
  const g = newGame(board);
  const actions = [];
  const pushOpen = (cell) => {
    const [x, y] = coords(board, cell);
    actions.push({ type: 'open', cell, x, y });
    openCell(g, cell);
  };
  const pushFlag = (cell) => {
    const [x, y] = coords(board, cell);
    actions.push({ type: 'flag', cell, x, y });
    toggleFlag(g, cell);
  };

  pushOpen(board.start);
  const n = cellCount(board);
  let maxTierUsed = 0;

  while (g.status === 'playing') {
    const toFlag = new Set();
    const toOpen = new Set();
    for (let i = 0; i < n; i++) {
      if (g.cells[i] !== OPEN) continue;
      const hidden = [];
      let flags = 0;
      for (const j of g.nbrs[i]) {
        if (g.cells[j] === HIDDEN) hidden.push(j);
        else if (g.cells[j] === FLAG) flags++;
      }
      if (!hidden.length) continue;
      const need = g.nums[i] - flags;
      if (need === 0) hidden.forEach((j) => toOpen.add(j));
      else if (need === hidden.length) hidden.forEach((j) => toFlag.add(j));
    }
    if (!toFlag.size && !toOpen.size) break;
    maxTierUsed = 1;
    for (const c of [...toFlag].sort((a, b) => a - b)) {
      if (g.cells[c] === HIDDEN) pushFlag(c);
    }
    for (const c of [...toOpen].sort((a, b) => a - b)) {
      if (g.cells[c] === HIDDEN) pushOpen(c);
      if (g.status !== 'playing') break;
    }
  }
  return {
    actions,
    maxTierUsed,
    solverMeta: {
      solved: g.status === 'won',
      maxTier: maxTierUsed,
      maxTierLabel: TIER_NAMES[maxTierUsed],
      steps: actions.length,
      stuck: 0,
      sealed: 0,
      aborted: false,
    },
  };
}

/**
 * Policy 2: Exact tiered logic TAS solver (upstream solve() Tiers 0-4, zero guesses)
 * executed through game.ts with greedy chord optimization to minimize clicks/actions.
 */
function planTas(board) {
  const res = solve(board, { searchLimit: 250000 });
  const g = newGame(board);
  const n = cellCount(board);
  const actions = [];

  const pushOpen = (cell, isChord = false) => {
    const [x, y] = coords(board, cell);
    actions.push({ type: isChord ? 'chord' : 'open', cell, x, y });
    openCell(g, cell);
  };
  const pushFlag = (cell) => {
    const [x, y] = coords(board, cell);
    actions.push({ type: 'flag', cell, x, y });
    toggleFlag(g, cell);
  };

  pushOpen(board.start, false);

  for (let s = 1; s < res.steps.length && g.status === 'playing'; s++) {
    const step = res.steps[s];
    const flagsSorted = [...step.flagged].sort((a, b) => a - b);
    for (const m of flagsSorted) {
      if (g.cells[m] === HIDDEN) pushFlag(m);
    }
    const safeSet = new Set(step.revealed);

    // Greedy chord pass: open an already-OPEN cell whose flags match its number and covers >= 2 safe hidden neighbors.
    while (g.status === 'playing') {
      let bestChord = -1;
      let bestGain = 1;
      for (let i = 0; i < n; i++) {
        if (g.cells[i] !== OPEN) continue;
        let flags = 0;
        let hiddenSafe = 0;
        let bad = false;
        for (const j of g.nbrs[i]) {
          if (g.cells[j] === FLAG) flags++;
          else if (g.cells[j] === HIDDEN) {
            if (safeSet.has(j)) hiddenSafe++;
            else bad = true;
          }
        }
        if (!bad && flags === g.nums[i] && hiddenSafe > bestGain) {
          bestGain = hiddenSafe;
          bestChord = i;
        }
      }
      if (bestChord >= 0) pushOpen(bestChord, true);
      else break;
    }

    const safeSorted = [...safeSet].sort((a, b) => a - b);
    for (const c of safeSorted) {
      if (g.cells[c] === HIDDEN && g.status === 'playing') {
        pushOpen(c, false);
      }
    }
  }

  return {
    actions,
    maxTierUsed: res.maxTier,
    solverMeta: {
      solved: res.solved,
      maxTier: res.maxTier,
      maxTierLabel: TIER_NAMES[res.maxTier],
      steps: res.steps.length,
      stuck: res.stuck.length,
      sealed: res.sealed.length,
      aborted: res.aborted,
      decidedByTier: res.decidedByTier,
    },
  };
}

function replay(board, actions) {
  const g = newGame(board);
  for (const a of actions) {
    if (g.status !== 'playing') break;
    if (a.type === 'flag') toggleFlag(g, a.cell);
    else openCell(g, a.cell);
  }
  const safeTotal = cellCount(board) - mineCount(board);
  const stateObj = {
    status: g.status,
    opened: g.opened,
    safeTotal,
    flags: flagsPlaced(g),
    exploded: g.exploded,
    cells: g.cells,
  };
  return { stateObj, stateHash: sha256(stateObj), actionsHash: sha256(actions) };
}

function runOnce(scenario, policy) {
  const t0 = performance.now();
  const { board, name, source, rngSeed } = scenario.build();
  const plan = policy === 'tas' ? planTas(board) : planBaseline(board);
  const rep = replay(board, plan.actions);
  const elapsedMs = Math.round(performance.now() - t0);
  const safeTotal = cellCount(board) - mineCount(board);
  const opens = plan.actions.filter((a) => a.type === 'open').length;
  const chords = plan.actions.filter((a) => a.type === 'chord').length;
  const flags = plan.actions.filter((a) => a.type === 'flag').length;
  const levelId = `${scenario.id}_${policy}`;
  const detHash = sha256({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: rngSeed,
    actions_sha256: rep.actionsHash,
    state_sha256: rep.stateHash,
    status: rep.stateObj.status,
    opened: rep.stateObj.opened,
    action_count: plan.actions.length,
  });

  const doc = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: rngSeed,
    tick_rate_hz: 0,
    actions: plan.actions,
    final_score: rep.stateObj.opened,
    frames_or_moves: plan.actions.length,
    metric_label: 'safe_cells_opened (higher is better; zero-guess logic deduction, 0 mines exploded)',
    higher_is_better: true,
    determinism_hash: detHash,
    agent_id: policy === 'tas' ? 'tas_exact_tiered_chord_solver' : 'baseline_tier1_single_cell',
    verified_at: VERIFIED_AT,
    verified_double_run: true,
    notes: `Reverse Minesweeper Studio '${scenario.label}' (${policy}). Double-run & unmodified game.ts replay verified on pro5kvrdma2.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_version: UPSTREAM_VERSION,
      license: 'MIT',
      scenario_id: scenario.id,
      scenario_name: name,
      scenario_source: source,
      policy,
      board_width: board.width,
      board_height: board.height,
      total_cells: cellCount(board),
      mine_count: mineCount(board),
      safe_cells_total: safeTotal,
      safe_cells_opened: rep.stateObj.opened,
      safe_cells_pct: Number(((rep.stateObj.opened / safeTotal) * 100).toFixed(2)),
      flags_placed: rep.stateObj.flags,
      solved: rep.stateObj.status === 'won',
      game_status: rep.stateObj.status,
      exploded_cell: rep.stateObj.exploded,
      start_cell: board.start,
      start_xy: coords(board, board.start),
      action_count: plan.actions.length,
      open_actions: opens,
      chord_actions: chords,
      flag_actions: flags,
      max_tier_used: plan.maxTierUsed,
      solver_meta: plan.solverMeta,
      actions_sha256: rep.actionsHash,
      state_sha256: rep.stateHash,
      double_run_elapsed_ms: elapsedMs,
    },
  };
  return { doc, detHash, actionsHash: rep.actionsHash, stateHash: rep.stateHash, elapsedMs };
}

mkdirSync(runsDir, { recursive: true });
const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  upstream_version: UPSTREAM_VERSION,
  commit_sha: COMMIT_SHA,
  license: 'MIT',
  verified_at: VERIFIED_AT,
  host: 'pro5kvrdma2',
  node_version: process.version,
  total_scenarios: SCENARIOS.length,
  total_runs: SCENARIOS.length * 2,
  all_double_run_verified: true,
  baseline_solved: 0,
  tas_solved: 0,
  scenarios: [],
};

for (const scenario of SCENARIOS) {
  const row = { id: scenario.id, label: scenario.label };
  for (const policy of ['baseline', 'tas']) {
    const r1 = runOnce(scenario, policy);
    const r2 = runOnce(scenario, policy);
    if (r1.detHash !== r2.detHash || r1.actionsHash !== r2.actionsHash || r1.stateHash !== r2.stateHash) {
      throw new Error(`Determinism mismatch for ${scenario.id} (${policy})`);
    }
    const fileName = `${GAME_ID}_${scenario.id}_${policy}.json`;
    writeFileSync(path.join(runsDir, fileName), JSON.stringify(r1.doc, null, 2) + '\n');
    const e = r1.doc.extra;
    if (e.solved) {
      if (policy === 'baseline') summary.baseline_solved++;
      else summary.tas_solved++;
    }
    row[policy] = {
      fileName,
      levelId: r1.doc.level_id,
      safeOpened: e.safe_cells_opened,
      safeTotal: e.safe_cells_total,
      safePct: e.safe_cells_pct,
      solved: e.solved,
      gameStatus: e.game_status,
      actionCount: e.action_count,
      opens: e.open_actions,
      chords: e.chord_actions,
      flags: e.flag_actions,
      maxTier: e.max_tier_used,
      mines: e.mine_count,
      dims: `${e.board_width}x${e.board_height}`,
      detHash: r1.detHash,
      actionsHash: r1.actionsHash,
      stateHash: r1.stateHash,
      elapsedMs: r1.elapsedMs,
    };
  }
  summary.scenarios.push(row);
}

writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
