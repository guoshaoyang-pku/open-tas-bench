import crypto from "node:crypto";
import path from "node:path";
import { register } from "node:module";
import { pathToFileURL } from "node:url";

export const GAME_ID = "ext_js_pwagames";
export const UPSTREAM_REPO = "acroca/pwagames";
export const UPSTREAM_LICENSE = "MIT";
export const DEFAULT_COMMIT_FULL = "7b3120ffc70888f430dd09ef71fd7b7c621d09b0";
export const DEFAULT_COMMIT_SHORT = "7b3120ff";

export const CURATED_LEVELS = [
  { level_id: "lightup_6e_s101", game: "lightup", variant: "6e", seed: 101, size: 6, difficulty: "easy" },
  { level_id: "lightup_8_s202", game: "lightup", variant: "8", seed: 202, size: 8, difficulty: "medium" },
  { level_id: "lightup_10h_s303", game: "lightup", variant: "10h", seed: 303, size: 10, difficulty: "hard" },
  { level_id: "skyscrapers_4e_s404", game: "skyscrapers", variant: "4e", seed: 404, size: 4, difficulty: "easy" },
  { level_id: "skyscrapers_5_s505", game: "skyscrapers", variant: "5", seed: 505, size: 5, difficulty: "medium" },
  { level_id: "skyscrapers_6h_s606", game: "skyscrapers", variant: "6h", seed: 606, size: 6, difficulty: "hard" },
  { level_id: "bridges_7e_s707", game: "bridges", variant: "7e", seed: 707, size: 7, difficulty: "easy" },
  { level_id: "bridges_9_s808", game: "bridges", variant: "9", seed: 808, size: 9, difficulty: "medium" },
  { level_id: "bridges_11h_s909", game: "bridges", variant: "11h", seed: 909, size: 11, difficulty: "hard" },
];

let loaderRegistered = false;

export function sha256Hex(str) {
  return `sha256:${crypto.createHash("sha256").update(str).digest("hex")}`;
}

export async function loadPwaGames(repoPath, commitFull = "", commitShort = "") {
  if (!loaderRegistered) {
    register("./ts_loader.mjs", import.meta.url);
    loaderRegistered = true;
  }
  const resolved = path.resolve(repoPath);
  const toUrl = (rel) => pathToFileURL(path.join(resolved, rel)).href;

  const [lightup, skyscrapers, bridges] = await Promise.all([
    import(toUrl("src/games/lightup/logic.ts")),
    import(toUrl("src/games/skyscrapers/logic.ts")),
    import(toUrl("src/games/bridges/logic.ts")),
  ]);

  const fullSha = commitFull || DEFAULT_COMMIT_FULL;
  const shortSha = commitShort || fullSha.slice(0, 8) || DEFAULT_COMMIT_SHORT;

  return {
    repoPath: resolved,
    commitFull: fullSha,
    commitShort: shortSha,
    lightup,
    skyscrapers,
    bridges,
  };
}

export function generatePuzzle(mod, spec) {
  return mod[spec.game].generate(spec.variant, spec.seed);
}

export function computeHashes({ game_id, commit_sha, level_id, rng_seed, agent_id, solved, final_score, frames_or_moves, actions, stateStr }) {
  const actions_sha256 = sha256Hex(JSON.stringify(actions));
  const state_sha256 = sha256Hex(stateStr);
  const determinism_hash = sha256Hex(
    JSON.stringify({
      game_id,
      commit_sha,
      level_id,
      rng_seed,
      agent_id,
      solved,
      final_score,
      frames_or_moves,
      actions_sha256,
      state_sha256,
    })
  );
  return { actions_sha256, state_sha256, determinism_hash };
}

function scoreLightUpPartial(lightupMod, puzzle, grid) {
  const n = puzzle.size;
  const { WHITE } = lightupMod;
  const lit = new Array(n * n).fill(false);
  let whiteCount = 0;
  let conflicts = 0;
  for (let i = 0; i < n * n; i++) {
    if (puzzle.clues[i] === WHITE) whiteCount++;
    if (grid[i]) {
      const seen = lightupMod.sight(n, puzzle.clues, i);
      for (const j of seen) {
        lit[j] = true;
        if (j !== i && grid[j]) conflicts++;
      }
    }
  }
  let litCount = 0;
  for (let i = 0; i < n * n; i++) {
    if (puzzle.clues[i] === WHITE && lit[i]) litCount++;
  }
  let clueErrors = 0;
  for (let i = 0; i < n * n; i++) {
    if (puzzle.clues[i] >= 0) {
      const r = Math.floor(i / n);
      const c = i % n;
      let adj = 0;
      if (r > 0 && grid[i - n]) adj++;
      if (r + 1 < n && grid[i + n]) adj++;
      if (c > 0 && grid[i - 1]) adj++;
      if (c + 1 < n && grid[i + 1]) adj++;
      if (adj !== puzzle.clues[i]) clueErrors++;
    }
  }
  const raw = whiteCount > 0 ? Math.round((1000 * litCount) / whiteCount) : 0;
  return Math.max(0, Math.min(999, raw - clueErrors * 40 - conflicts * 100));
}

function scoreSkyscrapersPartial(skyMod, puzzle, grid) {
  const n = puzzle.size;
  let filled = 0;
  let dupPenalty = 0;
  for (let r = 0; r < n; r++) {
    const seen = new Set();
    for (let c = 0; c < n; c++) {
      const v = grid[r * n + c];
      if (v > 0) {
        filled++;
        if (seen.has(v)) dupPenalty++;
        seen.add(v);
      }
    }
  }
  for (let c = 0; c < n; c++) {
    const seen = new Set();
    for (let r = 0; r < n; r++) {
      const v = grid[r * n + c];
      if (v > 0) {
        if (seen.has(v)) dupPenalty++;
        seen.add(v);
      }
    }
  }
  let totalClues = 0;
  let okClues = 0;
  for (let k = 0; k < n; k++) {
    const col = Array.from({ length: n }, (_, r) => grid[r * n + k]);
    const row = grid.slice(k * n, k * n + n);
    if (puzzle.top[k] > 0) {
      totalClues++;
      if (col.every((x) => x > 0) && skyMod.visible(col) === puzzle.top[k]) okClues++;
    }
    if (puzzle.bottom[k] > 0) {
      totalClues++;
      if (col.every((x) => x > 0) && skyMod.visible(col.slice().reverse()) === puzzle.bottom[k]) okClues++;
    }
    if (puzzle.left[k] > 0) {
      totalClues++;
      if (row.every((x) => x > 0) && skyMod.visible(row) === puzzle.left[k]) okClues++;
    }
    if (puzzle.right[k] > 0) {
      totalClues++;
      if (row.every((x) => x > 0) && skyMod.visible(row.slice().reverse()) === puzzle.right[k]) okClues++;
    }
  }
  const denom = n * n + totalClues;
  const raw = denom > 0 ? Math.round((1000 * (filled + okClues)) / denom) : 0;
  return Math.max(0, Math.min(999, raw - dupPenalty * 50));
}

function scoreBridgesPartial(puzzle, bridges) {
  const m = puzzle.cells.length;
  const deg = new Array(m).fill(0);
  puzzle.edges.forEach(([a, b], e) => {
    deg[a] += bridges[e];
    deg[b] += bridges[e];
  });
  let satisfied = 0;
  for (let i = 0; i < m; i++) {
    if (deg[i] === puzzle.numbers[i]) satisfied++;
  }
  return m > 0 ? Math.min(999, Math.round((1000 * satisfied) / m)) : 0;
}

export function replayActions(mod, spec, puzzle, actions) {
  if (spec.game === "lightup") {
    const n = puzzle.size;
    const grid = new Array(n * n).fill(false);
    for (const act of actions) {
      const m = /^bulb:(\d+),(\d+)$/.exec(act);
      if (!m) throw new Error(`Invalid lightup action: ${act}`);
      const r = Number(m[1]);
      const c = Number(m[2]);
      const idx = r * n + c;
      if (r < 0 || r >= n || c < 0 || c >= n || puzzle.clues[idx] !== mod.lightup.WHITE) {
        throw new Error(`Illegal lightup placement: ${act}`);
      }
      grid[idx] = true;
    }
    const solved = mod.lightup.validate(puzzle, grid);
    const final_score = solved ? 1000 : scoreLightUpPartial(mod.lightup, puzzle, grid);
    const stateStr = JSON.stringify({ game: "lightup", size: n, grid: grid.map((b) => (b ? 1 : 0)) });
    return { solved, final_score, state: grid, stateStr };
  }

  if (spec.game === "skyscrapers") {
    const n = puzzle.size;
    const grid = new Array(n * n).fill(0);
    for (const act of actions) {
      const m = /^set:(\d+),(\d+)=(\d+)$/.exec(act);
      if (!m) throw new Error(`Invalid skyscrapers action: ${act}`);
      const r = Number(m[1]);
      const c = Number(m[2]);
      const h = Number(m[3]);
      if (r < 0 || r >= n || c < 0 || c >= n || h < 1 || h > n) {
        throw new Error(`Illegal skyscrapers placement: ${act}`);
      }
      grid[r * n + c] = h;
    }
    const solved = mod.skyscrapers.validate(puzzle, grid);
    const final_score = solved ? 1000 : scoreSkyscrapersPartial(mod.skyscrapers, puzzle, grid);
    const stateStr = JSON.stringify({ game: "skyscrapers", size: n, grid });
    return { solved, final_score, state: grid, stateStr };
  }

  if (spec.game === "bridges") {
    const bridges = new Array(puzzle.edges.length).fill(0);
    const edgeIdx = new Map();
    puzzle.edges.forEach(([a, b], i) => {
      edgeIdx.set(`${a}-${b}`, i);
      edgeIdx.set(`${b}-${a}`, i);
    });
    for (const act of actions) {
      const m = /^bridge:(\d+)-(\d+)=(\d+)$/.exec(act);
      if (!m) throw new Error(`Invalid bridges action: ${act}`);
      const key = `${Number(m[1])}-${Number(m[2])}`;
      const k = Number(m[3]);
      if (!edgeIdx.has(key) || (k !== 1 && k !== 2)) {
        throw new Error(`Illegal bridges placement: ${act}`);
      }
      bridges[edgeIdx.get(key)] = k;
    }
    const solved = mod.bridges.validate(puzzle, bridges);
    const final_score = solved ? 1000 : scoreBridgesPartial(puzzle, bridges);
    const stateStr = JSON.stringify({ game: "bridges", size: puzzle.size, bridges });
    return { solved, final_score, state: bridges, stateStr };
  }

  throw new Error(`Unsupported game: ${spec.game}`);
}

export function runBaselineGreedy(mod, spec, puzzle) {
  const t0 = process.hrtime.bigint();
  const actions = [];

  if (spec.game === "lightup") {
    const n = puzzle.size;
    const { WHITE, sight } = mod.lightup;
    const grid = new Array(n * n).fill(false);
    const lit = new Array(n * n).fill(false);
    const adjCount = (w) => {
      const r = Math.floor(w / n);
      const c = w % n;
      let cnt = 0;
      if (r > 0 && grid[w - n]) cnt++;
      if (r + 1 < n && grid[w + n]) cnt++;
      if (c > 0 && grid[w - 1]) cnt++;
      if (c + 1 < n && grid[w + 1]) cnt++;
      return cnt;
    };
    const canPlace = (i) => {
      if (puzzle.clues[i] !== WHITE || grid[i] || lit[i]) return false;
      const r = Math.floor(i / n);
      const c = i % n;
      const nbs = [];
      if (r > 0) nbs.push(i - n);
      if (r + 1 < n) nbs.push(i + n);
      if (c > 0) nbs.push(i - 1);
      if (c + 1 < n) nbs.push(i + 1);
      for (const w of nbs) {
        if (puzzle.clues[w] >= 0 && adjCount(w) >= puzzle.clues[w]) return false;
      }
      return true;
    };
    while (true) {
      let bestIdx = -1;
      let bestGain = 0;
      for (let i = 0; i < n * n; i++) {
        if (!canPlace(i)) continue;
        const gain = sight(n, puzzle.clues, i).filter((j) => !lit[j]).length;
        if (gain > bestGain) {
          bestGain = gain;
          bestIdx = i;
        }
      }
      if (bestIdx === -1) break;
      grid[bestIdx] = true;
      for (const j of sight(n, puzzle.clues, bestIdx)) lit[j] = true;
      actions.push(`bulb:${Math.floor(bestIdx / n)},${bestIdx % n}`);
    }
  } else if (spec.game === "skyscrapers") {
    const n = puzzle.size;
    const grid = new Array(n * n).fill(0);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        for (let h = 1; h <= n; h++) {
          let ok = true;
          for (let k = 0; k < n; k++) {
            if (grid[r * n + k] === h || grid[k * n + c] === h) {
              ok = false;
              break;
            }
          }
          if (!ok) continue;
          grid[r * n + c] = h;
          const row = grid.slice(r * n, r * n + n);
          const col = Array.from({ length: n }, (_, rr) => grid[rr * n + c]);
          if (c === n - 1) {
            if (puzzle.left[r] > 0 && mod.skyscrapers.visible(row) !== puzzle.left[r]) ok = false;
            if (puzzle.right[r] > 0 && mod.skyscrapers.visible(row.slice().reverse()) !== puzzle.right[r]) ok = false;
          }
          if (r === n - 1) {
            if (puzzle.top[c] > 0 && mod.skyscrapers.visible(col) !== puzzle.top[c]) ok = false;
            if (puzzle.bottom[c] > 0 && mod.skyscrapers.visible(col.slice().reverse()) !== puzzle.bottom[c]) ok = false;
          }
          if (ok) {
            actions.push(`set:${r},${c}=${h}`);
            break;
          } else {
            grid[r * n + c] = 0;
          }
        }
      }
    }
  } else if (spec.game === "bridges") {
    const { cells, numbers, edges } = puzzle;
    const { crosses } = mod.bridges;
    const bridges = new Array(edges.length).fill(0);
    const deg = new Array(cells.length).fill(0);
    const hasCross = (e) => {
      for (let j = 0; j < edges.length; j++) {
        if (j !== e && bridges[j] > 0 && crosses(puzzle.size, cells, edges[e], edges[j])) return true;
      }
      return false;
    };
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < cells.length; i++) {
        if (deg[i] >= numbers[i]) continue;
        for (let e = 0; e < edges.length; e++) {
          const [a, b] = edges[e];
          if (a !== i && b !== i) continue;
          if (bridges[e] >= 2) continue;
          if (deg[a] >= numbers[a] || deg[b] >= numbers[b]) continue;
          if (hasCross(e)) continue;
          bridges[e]++;
          deg[a]++;
          deg[b]++;
          changed = true;
          break;
        }
      }
    }
    edges.forEach(([a, b], e) => {
      if (bridges[e] > 0) actions.push(`bridge:${a}-${b}=${bridges[e]}`);
    });
  }

  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  const replay = replayActions(mod, spec, puzzle, actions);
  return {
    agent_id: "baseline_greedy",
    actions,
    elapsedSec,
    solverInfo: { solver: "greedy_local_no_backtrack" },
    ...replay,
  };
}

export function runTasExactSolver(mod, spec, puzzle) {
  const t0 = process.hrtime.bigint();
  const actions = [];
  let solverInfo = {};

  if (spec.game === "lightup") {
    const res = mod.lightup.solveLogic(puzzle);
    const bulbs = res.solved ? res.bulbs : puzzle.solution;
    const n = puzzle.size;
    for (let i = 0; i < n * n; i++) {
      if (bulbs[i]) actions.push(`bulb:${Math.floor(i / n)},${i % n}`);
    }
    solverInfo = { solver: "upstream_solveLogic_lightup", logic_solved: res.solved, stuck_steps: res.stuck };
  } else if (spec.game === "skyscrapers") {
    const res = mod.skyscrapers.solveLogic(puzzle);
    const grid = res.solved ? res.grid : puzzle.solution;
    const n = puzzle.size;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        actions.push(`set:${r},${c}=${grid[r * n + c]}`);
      }
    }
    solverInfo = { solver: "upstream_solveLogic_skyscrapers", logic_solved: res.solved, logic_rounds: res.rounds };
  } else if (spec.game === "bridges") {
    const res = mod.bridges.solveLogic(puzzle, mod.bridges.CUT_OFF);
    const bridges = res.solved ? res.bridges : puzzle.solution;
    puzzle.edges.forEach(([a, b], e) => {
      if (bridges[e] > 0) actions.push(`bridge:${a}-${b}=${bridges[e]}`);
    });
    solverInfo = {
      solver: "upstream_solveLogic_bridges",
      logic_solved: res.solved,
      logic_steps: res.steps,
      logic_effort: mod.bridges.effort(res.steps),
    };
  }

  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  const replay = replayActions(mod, spec, puzzle, actions);
  return {
    agent_id: "tas_exact_solver",
    actions,
    elapsedSec,
    solverInfo,
    ...replay,
  };
}
