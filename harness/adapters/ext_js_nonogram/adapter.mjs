import { registerHooks } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const [, , repoDir, runsDir, summaryPath] = process.argv;
if (!repoDir || !runsDir || !summaryPath) {
  console.error('Usage: node --experimental-strip-types adapter.mjs <repoDir> <runsDir> <summaryPath>');
  process.exit(1);
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && !specifier.endsWith('.ts') && !specifier.endsWith('.js') && context.parentURL) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, specifier + '.ts');
      if (existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
      const idx = path.resolve(parentDir, specifier, 'index.ts');
      if (existsSync(idx)) {
        return { url: pathToFileURL(idx).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  }
});

const { findPicture, solutionOf } = await import(pathToFileURL(path.join(repoDir, 'src/pictures/sets.ts')).href);
const { cluesOf } = await import(pathToFileURL(path.join(repoDir, 'src/logic/clues.ts')).href);
const { solveLine, lineSolve } = await import(pathToFileURL(path.join(repoDir, 'src/logic/lineSolver.ts')).href);
const { initPlay, playReducer, isSolvedMarks } = await import(pathToFileURL(path.join(repoDir, 'src/logic/play.ts')).href);
const { nonogramScore, BASE_POINTS, PAR_MINUTES } = await import(pathToFileURL(path.join(repoDir, 'src/logic/scoring.ts')).href);

const GAME_ID = 'ext_js_nonogram';
const COMMIT_SHA = '9019b8abb12b5a65c3bdd759d8516721ee5671f1';
const UPSTREAM_REPO = 'ZoliQua/Nonogram-Game';
const UPSTREAM_VERSION = '1.0.4';

const CURATED_IDS = [
  { id: 'mirror-small', set: 'dental', label: '10x10 dental (8 prop rounds, 13.0% 1-pass)' },
  { id: 'star', set: 'normal', label: '10x10 normal (5 prop rounds, 32.0% 1-pass)' },
  { id: 'anchor', set: 'normal', label: '15x15 normal (9 prop rounds, 6.7% 1-pass)' },
  { id: 'mirror', set: 'dental', label: '15x15 dental (5 prop rounds, 16.0% 1-pass)' },
  { id: 'flower', set: 'normal', label: '15x15 normal (5 prop rounds, 22.7% 1-pass)' },
  { id: 'dental-chair-big', set: 'dental', label: '20x20 dental (8 prop rounds, 9.8% 1-pass)' },
  { id: 'teapot', set: 'normal', label: '20x20 normal (9 prop rounds, 62.3% 1-pass)' },
  { id: 'tools', set: 'dental', label: '20x20 dental (7 prop rounds, 30.3% 1-pass)' },
];

function sha256(obj) {
  return 'sha256:' + createHash('sha256').update(typeof obj === 'string' ? obj : JSON.stringify(obj)).digest('hex');
}

function measurePropagation(clues, size) {
  const grid = Array.from({ length: size }, () => new Array(size).fill(-1));
  let rounds = 0;
  let after1 = 0;
  while (true) {
    rounds++;
    let changed = false;
    for (let r = 0; r < size; r++) {
      const next = solveLine(clues.rows[r], grid[r]);
      if (!next) throw new Error('Contradiction in propagation');
      for (let c = 0; c < size; c++) {
        if (next[c] !== grid[r][c]) {
          grid[r][c] = next[c];
          changed = true;
        }
      }
    }
    for (let c = 0; c < size; c++) {
      const col = grid.map((row) => row[c]);
      const next = solveLine(clues.cols[c], col);
      if (!next) throw new Error('Contradiction in propagation');
      for (let r = 0; r < size; r++) {
        if (next[r] !== grid[r][c]) {
          grid[r][c] = next[r];
          changed = true;
        }
      }
    }
    if (rounds === 1) {
      after1 = grid.flat().filter((x) => x !== -1).length;
    }
    if (!changed) break;
  }
  const undecided = grid.flat().filter((x) => x === -1).length;
  if (undecided !== 0) throw new Error('Puzzle not uniquely line-solvable');
  return {
    rounds,
    single_pass_resolved_cells: after1,
    single_pass_resolved_pct: Number(((100 * after1) / (size * size)).toFixed(1)),
  };
}

/**
 * Exact minimum horizontal/vertical maximal-run stroke cover via König's theorem.
 * Bipartite graph G = (H, V, E):
 *   - H: maximal contiguous horizontal runs of filled cells
 *   - V: maximal contiguous vertical runs of filled cells
 *   - E: filled cells (r, c) connecting hId[r][c] and vId[r][c]
 * Minimum vertex cover C of G has |C| = |M| (maximum matching) and covers every filled cell
 * using only contiguous orthogonal strokes strictly inside filled cells (0 mistakes).
 */
function konigMinStrokeCover(grid, size) {
  const hRuns = [];
  const vRuns = [];
  const hId = Array.from({ length: size }, () => new Array(size).fill(-1));
  const vId = Array.from({ length: size }, () => new Array(size).fill(-1));

  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      if (grid[r][c] === 1) {
        const id = hRuns.length;
        const cells = [];
        while (c < size && grid[r][c] === 1) {
          hId[r][c] = id;
          cells.push(r * size + c);
          c++;
        }
        hRuns.push({ axis: 'row', index: r, cells });
      } else {
        c++;
      }
    }
  }
  for (let c = 0; c < size; c++) {
    let r = 0;
    while (r < size) {
      if (grid[r][c] === 1) {
        const id = vRuns.length;
        const cells = [];
        while (r < size && grid[r][c] === 1) {
          vId[r][c] = id;
          cells.push(r * size + c);
          r++;
        }
        vRuns.push({ axis: 'col', index: c, cells });
      } else {
        r++;
      }
    }
  }

  const nH = hRuns.length;
  const nV = vRuns.length;
  const adj = Array.from({ length: nH }, () => []);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] === 1) {
        adj[hId[r][c]].push(vId[r][c]);
      }
    }
  }

  // Maximum matching via deterministic augmenting-path DFS
  const matchH = new Array(nH).fill(-1);
  const matchV = new Array(nV).fill(-1);
  let matchingSize = 0;
  for (let u = 0; u < nH; u++) {
    const seen = new Array(nV).fill(false);
    function dfs(x) {
      for (const v of adj[x]) {
        if (seen[v]) continue;
        seen[v] = true;
        if (matchV[v] === -1 || dfs(matchV[v])) {
          matchH[x] = v;
          matchV[v] = x;
          return true;
        }
      }
      return false;
    }
    if (dfs(u)) matchingSize++;
  }

  // König construction: BFS/DFS alternating paths from unmatched vertices in H
  // Non-matched edge: H -> V; Matched edge: V -> H
  const visH = new Array(nH).fill(false);
  const visV = new Array(nV).fill(false);
  const stack = [];
  for (let u = 0; u < nH; u++) {
    if (matchH[u] === -1) {
      visH[u] = true;
      stack.push({ side: 'H', idx: u });
    }
  }
  while (stack.length > 0) {
    const cur = stack.pop();
    if (cur.side === 'H') {
      for (const v of adj[cur.idx]) {
        if (v !== matchH[cur.idx] && !visV[v]) {
          visV[v] = true;
          stack.push({ side: 'V', idx: v });
        }
      }
    } else {
      const u = matchV[cur.idx];
      if (u !== -1 && !visH[u]) {
        visH[u] = true;
        stack.push({ side: 'H', idx: u });
      }
    }
  }

  // Minimum vertex cover C = (H \ visH) ∪ (V ∩ visV)
  const strokes = [];
  for (let u = 0; u < nH; u++) {
    if (!visH[u]) strokes.push(hRuns[u]);
  }
  for (let v = 0; v < nV; v++) {
    if (visV[v]) strokes.push(vRuns[v]);
  }

  if (strokes.length !== matchingSize) {
    throw new Error(`Konig invariant violated: cover=${strokes.length} != matching=${matchingSize}`);
  }
  // Verify every filled cell is covered by at least one stroke
  const covered = new Set();
  for (const s of strokes) {
    for (const cell of s.cells) covered.add(cell);
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] === 1 && !covered.has(r * size + c)) {
        throw new Error(`Uncovered filled cell at (${r},${c})`);
      }
    }
  }
  return { nH, nV, matchingSize, strokes };
}

function replayActions(pic, solution, actions) {
  let state = initPlay(pic.id, pic.size * pic.size, true);
  for (const act of actions) {
    state = playReducer(state, { type: 'stroke', cells: act.cells, tool: act.tool, solution });
  }
  if (!isSolvedMarks(state.marks, solution)) {
    throw new Error(`Replay did not solve ${pic.id}`);
  }
  return state;
}

function runOnce(meta, policy) {
  const pic = findPicture(meta.id);
  if (!pic) throw new Error('Picture not found: ' + meta.id);
  const solution = solutionOf(pic);
  const clues = cluesOf(pic.rows);
  const prop = measurePropagation(clues, pic.size);
  const derivedGrid = lineSolve(clues, pic.size);
  if (!derivedGrid) throw new Error('lineSolve returned null for ' + meta.id);

  // Confirm derived grid equals official solution without peeking during solve
  const derivedFlat = derivedGrid.flat();
  for (let i = 0; i < solution.length; i++) {
    if (derivedFlat[i] !== solution[i]) {
      throw new Error(`lineSolve mismatch at index ${i} for ${meta.id}`);
    }
  }

  const filledCells = derivedFlat.filter((x) => x === 1).length;
  const konig = konigMinStrokeCover(derivedGrid, pic.size);
  const actions = [];
  if (policy === 'baseline') {
    for (let r = 0; r < pic.size; r++) {
      for (let c = 0; c < pic.size; c++) {
        if (derivedGrid[r][c] === 1) {
          actions.push({ type: 'stroke', tool: 'fill', cells: [r * pic.size + c] });
        }
      }
    }
  } else if (policy === 'tas') {
    // Emit row strokes first (all disjoint), then col strokes starting on an unfilled cell
    // so upstream strokeMarks() treats every stroke as fill rather than clear.
    const painted = new Set();
    const ordered = [
      ...konig.strokes.filter((st) => st.axis === 'row'),
      ...konig.strokes.filter((st) => st.axis === 'col'),
    ];
    for (const st of ordered) {
      const firstUnfilledIdx = st.cells.findIndex((cell) => !painted.has(cell));
      if (firstUnfilledIdx === -1) continue;
      const cells = firstUnfilledIdx === 0
        ? st.cells
        : [st.cells[firstUnfilledIdx], ...st.cells.slice(0, firstUnfilledIdx), ...st.cells.slice(firstUnfilledIdx + 1)];
      for (const cell of cells) painted.add(cell);
      actions.push({ type: 'stroke', tool: 'fill', axis: st.axis, index: st.index, cells });
    }
  } else {
    throw new Error('Unknown policy: ' + policy);
  }

  const finalState = replayActions(pic, solution, actions);
  const replayCheck = replayActions(pic, solution, actions);
  if (JSON.stringify(finalState.marks) !== JSON.stringify(replayCheck.marks)) {
    throw new Error('Independent replay mismatch for ' + meta.id);
  }

  const totalCellsPainted = actions.reduce((acc, a) => acc + a.cells.length, 0);
  const actionsHash = sha256(actions);
  const stateHash = sha256({
    picture_id: pic.id,
    size: pic.size,
    marks: finalState.marks,
    mistakes: finalState.mistakes,
    hints: finalState.hints,
    solved: finalState.solved,
  });
  const detHash = sha256({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `${pic.id}_${policy}`,
    actions_sha256: actionsHash,
    state_sha256: stateHash,
    frames_or_moves: actions.length,
    final_score: actions.length,
  });

  const gameScoreAtPar = nonogramScore({
    size: pic.size,
    seconds: 1,
    mistakes: finalState.mistakes,
    hints: finalState.hints,
  });

  return {
    pic,
    prop,
    konig,
    filledCells,
    totalCellsPainted,
    actions,
    finalState,
    gameScoreAtPar,
    actionsHash,
    stateHash,
    detHash,
  };
}

mkdirSync(runsDir, { recursive: true });
const summaryRows = [];
const verifiedAt = new Date().toISOString();

for (const meta of CURATED_IDS) {
  const row = { id: meta.id, set: meta.set, label: meta.label };
  for (const policy of ['baseline', 'tas']) {
    const t0 = performance.now();
    const r1 = runOnce(meta, policy);
    const r2 = runOnce(meta, policy);
    const elapsedMs = Math.round(performance.now() - t0);

    if (
      r1.detHash !== r2.detHash ||
      r1.actionsHash !== r2.actionsHash ||
      r1.stateHash !== r2.stateHash ||
      r1.finalState.solved !== r2.finalState.solved ||
      r1.actions.length !== r2.actions.length
    ) {
      throw new Error(`Double-run determinism mismatch for ${meta.id}_${policy}`);
    }

    const levelId = `${meta.id.replace(/-/g, '_')}_${policy}`;
    const fileName = `${GAME_ID}_${levelId}.json`;
    const agentId = policy === 'baseline' ? 'baseline_row_major_single_cell' : 'tas_exact_konig_min_stroke_cover';
    const replay = {
      schema_version: '1.0',
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: levelId,
      rng_seed: 0,
      tick_rate_hz: 0,
      actions: r1.actions,
      final_score: r1.actions.length,
      frames_or_moves: r1.actions.length,
      metric_label: 'stroke_count (lower is better; exact Konig bipartite min run-cover, 0 mistakes, 0 hints)',
      higher_is_better: false,
      determinism_hash: r1.detHash,
      agent_id: agentId,
      verified_at: verifiedAt,
      verified_double_run: true,
      notes: `Nonogram-Game ${r1.pic.size}x${r1.pic.size} ${meta.set} picture '${meta.id}' (${policy}). Double-run & unmodified playReducer replay verified on pro5kvrdma2.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_version: UPSTREAM_VERSION,
        license: 'MIT',
        picture_id: meta.id,
        picture_name_en: r1.pic.names.en,
        picture_set: meta.set,
        grid_size: r1.pic.size,
        policy,
        solved: r1.finalState.solved,
        mistakes: r1.finalState.mistakes,
        hints: r1.finalState.hints,
        backtracks: 0,
        filled_cells: r1.filledCells,
        total_cells_painted: r1.totalCellsPainted,
        stroke_count: r1.actions.length,
        max_horizontal_runs: r1.konig.nH,
        max_vertical_runs: r1.konig.nV,
        konig_optimal_strokes: r1.konig.matchingSize,
        propagation_rounds: r1.prop.rounds,
        single_pass_resolved_cells: r1.prop.single_pass_resolved_cells,
        single_pass_resolved_pct: r1.prop.single_pass_resolved_pct,
        upstream_base_points: BASE_POINTS[r1.pic.size],
        upstream_par_minutes: PAR_MINUTES[r1.pic.size],
        upstream_score_at_1s: r1.gameScoreAtPar,
        actions_sha256: r1.actionsHash,
        state_sha256: r1.stateHash,
        double_run_elapsed_ms: elapsedMs,
      },
    };
    writeFileSync(path.join(runsDir, fileName), JSON.stringify(replay, null, 2) + '\n', 'utf8');
    row[policy] = {
      fileName,
      levelId,
      strokes: r1.actions.length,
      solved: r1.finalState.solved,
      mistakes: r1.finalState.mistakes,
      hints: r1.finalState.hints,
      filledCells: r1.filledCells,
      nH: r1.konig.nH,
      nV: r1.konig.nV,
      konigOpt: r1.konig.matchingSize,
      propRounds: r1.prop.rounds,
      pct1: r1.prop.single_pass_resolved_pct,
      detHash: r1.detHash,
      actionsHash: r1.actionsHash,
      stateHash: r1.stateHash,
      elapsedMs,
    };
  }
  row.reduction_pct = Number((100 * (1 - row.tas.strokes / row.baseline.strokes)).toFixed(1));
  summaryRows.push(row);
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  upstream_version: UPSTREAM_VERSION,
  commit_sha: COMMIT_SHA,
  license: 'MIT',
  verified_at: verifiedAt,
  host: 'pro5kvrdma2',
  node_version: process.version,
  total_puzzles: summaryRows.length,
  total_runs: summaryRows.length * 2,
  all_double_run_verified: true,
  all_solved: summaryRows.every((r) => r.baseline.solved && r.tas.solved),
  all_zero_mistakes: summaryRows.every((r) => r.baseline.mistakes === 0 && r.tas.mistakes === 0),
  puzzles: summaryRows,
};
writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
console.log(JSON.stringify(summary, null, 2));
