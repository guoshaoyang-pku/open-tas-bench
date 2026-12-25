// Honest baseline greedy walker and TAS spreadsheet-aware beam search for UBayouski/Grimsheet.
// Zero hardcoded level solutions; all edit candidates are synthesized generically from live sheet formulas.
import { applyAction, cellName, cellRawText, cellValue, isCellLocked } from "./core.mjs";
import { ALL_LEVELS, encodeAction, getGridInfo, getUnlockedCells, startLevelWithSeed } from "./adapter.mjs";

const COLS = "ABCDEFGHIJKL";
const DIRS = [
  { dir: "N", dc: 0, dr: -1 },
  { dir: "S", dc: 0, dr: 1 },
  { dir: "E", dc: 1, dr: 0 },
  { dir: "W", dc: -1, dr: 0 },
];

function parseAddr(addr) {
  const c = COLS.indexOf(addr[0]);
  const r = Number.parseInt(addr.slice(1), 10);
  return { c, r };
}

function manhattan(a, b) {
  const pa = parseAddr(a);
  const pb = parseAddr(b);
  return Math.abs(pa.c - pb.c) + Math.abs(pa.r - pb.r);
}

function bfsDistances(state, targets) {
  const { walkable } = getGridInfo(state);
  const dist = new Map();
  const queue = [];
  for (const t of targets) {
    if (walkable.has(t)) {
      dist.set(t, 0);
      queue.push(t);
    }
  }
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const d = dist.get(cur);
    const { c, r } = parseAddr(cur);
    for (const { dc, dr } of DIRS) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nc >= 12 || nr < 1 || nr > 12) continue;
      const next = `${COLS[nc]}${nr}`;
      if (!walkable.has(next) || dist.has(next)) continue;
      dist.set(next, d + 1);
      queue.push(next);
    }
  }
  return dist;
}

function findPotentialExits(state) {
  const exits = [];
  for (let r = 1; r <= 12; r++) {
    for (let c = 0; c < 12; c++) {
      const addr = `${COLS[c]}${r}`;
      const raw = cellRawText(state, addr) ?? "";
      const val = cellValue(state, addr);
      if ((val && val.kind === "string" && val.value === "X") || raw.includes("\"X\"")) {
        exits.push(addr);
      }
    }
  }
  return exits;
}

function factorPairs(n) {
  const target = Math.abs(Math.round(n));
  if (target < 2 || target > 100000) return [];
  const pairs = [];
  for (let d = 2; d * d <= target; d++) {
    if (target % d === 0) {
      pairs.push([d, target / d]);
      if (pairs.length >= 4) break;
    }
  }
  return pairs;
}

function synthesizeEditCandidates(state) {
  const unlocked = getUnlockedCells(state);
  if (unlocked.length === 0 || state.ink <= 0) return [];

  // Map cell name -> cell metadata for formula inspection
  const nameToCell = new Map();
  const allFormulas = [];
  for (let r = 1; r <= 20; r++) {
    for (let c = 0; c < 12; c++) {
      if (r === 13) continue;
      const addr = `${COLS[c]}${r}`;
      const raw = cellRawText(state, addr);
      if (!raw) continue;
      const name = cellName(state, addr) ?? null;
      const info = { address: addr, raw, name, locked: isCellLocked(state, addr) === true, value: cellValue(state, addr) };
      if (name) nameToCell.set(name, info);
      if (raw.startsWith("=")) allFormulas.push(info);
    }
  }

  const candidatesByAddr = new Map();
  const addCand = (addr, raw) => {
    if (!candidatesByAddr.has(addr)) candidatesByAddr.set(addr, new Set());
    candidatesByAddr.get(addr).add(String(raw));
  };

  for (const cell of unlocked) {
    // Generic numeric / rule-clearing primitives
    if (cell.value && cell.value.kind === "number") {
      addCand(cell.address, "0");
      addCand(cell.address, "1");
    } else if (cell.value && cell.value.kind === "string" && cell.value.value !== "-") {
      addCand(cell.address, "-");
    } else {
      // Formula or error (e.g. circular reference / #CYCLE! / #DIV/0! / rule text)
      addCand(cell.address, "0");
      if (cell.name && cell.name.startsWith("MOVE_")) {
        addCand(cell.address, "-");
      }
    }
    // Generic directional steering literals for movement rule cells
    if ((cell.name && cell.name.startsWith("MOVE_")) || (cell.raw && /\bTOWARD\s*\(/i.test(cell.raw))) {
      for (const { dir } of DIRS) {
        addCand(cell.address, dir);
      }
    }
  }

  // Inspect formulas for equality/inequality targets like IF(KEY=1337, ".", "#")
  const eqMatches = [];
  for (const f of allFormulas) {
    const re = /\b([A-Z][A-Z0-9_]*)\s*=\s*(-?\d+)/g;
    let m;
    while ((m = re.exec(f.raw)) !== null) {
      eqMatches.push({ name: m[1], target: Number.parseInt(m[2], 10) });
    }
    const divRe = /\b([A-Z][A-Z0-9_]*)\s*\/\s*([A-Z][A-Z0-9_]*)/g;
    while ((m = divRe.exec(f.raw)) !== null) {
      const denom = nameToCell.get(m[2]);
      if (denom && !denom.locked) {
        addCand(denom.address, "1");
      }
    }
    const cmpRe = /\b([A-Z][A-Z0-9_]*)\s*(<=|>=|<|>)\s*(-?\d+)/g;
    while ((m = cmpRe.exec(f.raw)) !== null) {
      const ref = nameToCell.get(m[1]);
      if (ref && !ref.locked) {
        const k = Number.parseInt(m[3], 10);
        addCand(ref.address, String(k));
      }
    }
  }

  // Inspect SUM(A1:B2) ranges: for unlocked cells in a SUM range, propose -sum(other locked numeric cells) to zero the sum.
  for (const f of allFormulas) {
    const sumRe = /SUM\(([A-L]\d+):([A-L]\d+)\)/gi;
    let m;
    while ((m = sumRe.exec(f.raw)) !== null) {
      const p1 = parseAddr(m[1].toUpperCase());
      const p2 = parseAddr(m[2].toUpperCase());
      const cMin = Math.min(p1.c, p2.c), cMax = Math.max(p1.c, p2.c);
      const rMin = Math.min(p1.r, p2.r), rMax = Math.max(p1.r, p2.r);
      const inRange = [];
      let lockedSum = 0;
      for (let r = rMin; r <= rMax; r++) {
        for (let c = cMin; c <= cMax; c++) {
          const addr = `${COLS[c]}${r}`;
          const locked = isCellLocked(state, addr) === true;
          const val = cellValue(state, addr);
          const num = val && val.kind === "number" ? val.value : 0;
          if (locked) lockedSum += num;
          else inRange.push(addr);
        }
      }
      if (inRange.length === 1 && lockedSum !== 0) {
        addCand(inRange[0], String(-lockedSum));
      }
    }
  }

  for (const { name, target } of eqMatches) {
    const targetCell = nameToCell.get(name);
    if (!targetCell) continue;
    if (!targetCell.locked) {
      addCand(targetCell.address, String(target));
    }
    // Check if targetCell is a binary formula of two named operands: =A op B
    const bin = /^=\s*([A-Z][A-Z0-9_]*)\s*([*+\-/])\s*([A-Z][A-Z0-9_]*)\s*$/.exec(targetCell.raw);
    if (bin) {
      const a = nameToCell.get(bin[1]);
      const op = bin[2];
      const b = nameToCell.get(bin[3]);
      // Generic single-edit symbolic formula inversion (saves 1 ink + 1 turn over dual-literal edits)
      if (op === "*") {
        if (a && b) {
          if (!a.locked && b.value?.kind === "number" && b.value.value !== 0) {
            addCand(a.address, `=${target}/${b.name}`);
          }
          if (!b.locked && a.value?.kind === "number" && a.value.value !== 0) {
            addCand(b.address, `=${target}/${a.name}`);
          }
          if (!a.locked && !b.locked) {
            for (const [p, q] of factorPairs(target)) {
              addCand(a.address, String(p));
              addCand(b.address, String(q));
              addCand(a.address, String(q));
              addCand(b.address, String(p));
            }
          }
        }
      } else if (op === "+") {
        if (a && b) {
          if (!a.locked) addCand(a.address, `=${target}-${b.name}`);
          if (!b.locked) addCand(b.address, `=${target}-${a.name}`);
        }
      } else if (op === "-") {
        if (a && b) {
          if (!a.locked) addCand(a.address, `=${target}+${b.name}`);
          if (!b.locked) addCand(b.address, `=${a.name}-${target}`);
        }
      } else if (op === "/") {
        if (a && b) {
          if (!a.locked) addCand(a.address, `=${target}*${b.name}`);
          if (!b.locked && target !== 0) addCand(b.address, `=${a.name}/${target}`);
        }
      }
    }
  }

  const out = [];
  for (const cell of unlocked) {
    const set = candidatesByAddr.get(cell.address);
    if (!set) continue;
    for (const raw of set) {
      if (raw === cell.raw) continue;
      out.push({ kind: "edit", address: cell.address, raw });
    }
  }
  return out;
}

function levelBaselineGreedy(levelId, rngSeed, maxTurns = 30) {
  let state = startLevelWithSeed(levelId, rngSeed);
  const actions = [];
  let waitStreak = 0;

  for (let t = 0; t < maxTurns && state.status === "playing"; t++) {
    const { exits } = getGridInfo(state);
    const dist = bfsDistances(state, exits);
    let bestDir = null;
    let bestScore = Infinity;

    if (dist.has(state.hero)) {
      const { c, r } = parseAddr(state.hero);
      for (const { dir, dc, dr } of DIRS) {
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nc >= 12 || nr < 1 || nr > 12) continue;
        const next = `${COLS[nc]}${nr}`;
        if (!dist.has(next)) continue;
        const occupied = state.monsters.some((m) => m.at === next);
        const s = dist.get(next) + (occupied ? 100 : 0);
        if (s < bestScore) {
          bestScore = s;
          bestDir = dir;
        }
      }
    }

    if (bestDir !== null) {
      const action = { kind: "move", dir: bestDir };
      const res = applyAction(state, action);
      if (res.ok) {
        state = res.state;
        actions.push(encodeAction(levelId, action));
        waitStreak = 0;
        continue;
      }
    }

    // No reachable exit or blocked: wait up to 5 turns before giving up honestly.
    const waitAction = { kind: "wait" };
    const res = applyAction(state, waitAction);
    if (!res.ok) break;
    state = res.state;
    actions.push(encodeAction(levelId, waitAction));
    waitStreak += 1;
    if (waitStreak >= 5 && !dist.has(state.hero)) break;
  }

  return actions;
}

export function solveBaselineGreedy(rngSeed) {
  const allActions = [];
  for (const levelId of ALL_LEVELS) {
    allActions.push(...levelBaselineGreedy(levelId, rngSeed));
  }
  return allActions;
}

function levelScore(state, damage) {
  const cleared = state.status === "won" ? 1 : 0;
  return cleared * 1000 + Math.max(0, state.hp) * 50 + state.ink * 30 - state.turn * 5 - damage * 20;
}

function stateKey(state) {
  const m = state.monsters.map((x) => `${x.id}@${x.at}`).join(",");
  const e = state.edits.map((x) => `${x.address}=${x.raw}`).sort().join(";");
  return `${state.hero}|${m}|${state.hp}|${state.ink}|${state.status}|${e}`;
}

function heuristic(state, damage, potentialExits) {
  const { exits } = getGridInfo(state);
  const activeTargets = exits.length > 0 ? exits : potentialExits;
  const dist = exits.length > 0 ? bfsDistances(state, exits) : new Map();
  let hDist = 30;
  if (dist.has(state.hero)) {
    hDist = dist.get(state.hero);
  } else if (activeTargets.length > 0) {
    let minM = Infinity;
    for (const t of activeTargets) minM = Math.min(minM, manhattan(state.hero, t));
    hDist = minM + (exits.length > 0 ? 12 : 20);
  }
  const exitBonus = exits.length > 0 ? 120 : 0;
  const reachBonus = dist.has(state.hero) ? 150 : 0;
  return exitBonus + reachBonus + Math.max(0, state.hp) * 50 + state.ink * 30 - hDist * 14 - state.turn * 5 - damage * 20;
}

function levelTasBeam(levelId, rngSeed, { beamWidth = 200, maxTurns = 30 } = {}) {
  const start = startLevelWithSeed(levelId, rngSeed);
  const editCandidates = synthesizeEditCandidates(start);
  const potentialExits = findPotentialExits(start);

  let beam = [{ state: start, actions: [], damage: 0, h: heuristic(start, 0, potentialExits) }];
  let bestWin = null;
  const visited = new Map();
  visited.set(stateKey(start), { turn: 0, score: levelScore(start, 0) });

  for (let depth = 0; depth < maxTurns && beam.length > 0; depth++) {
    const nextMap = new Map();

    for (const node of beam) {
      if (node.state.status !== "playing") continue;

      const moves = [
        ...DIRS.map((d) => ({ kind: "move", dir: d.dir })),
        { kind: "wait" },
      ];
      if (node.state.ink > 0) {
        for (const edit of editCandidates) moves.push(edit);
      }

      for (const action of moves) {
        const res = applyAction(node.state, action);
        if (!res.ok) continue;
        const dmgDelta = res.damage.reduce((acc, d) => acc + d.amount, 0);
        const totalDmg = node.damage + dmgDelta;
        const st = res.state;
        const sc = levelScore(st, totalDmg);

        if (st.status === "won") {
          const cand = { state: st, actions: [...node.actions, encodeAction(levelId, action)], damage: totalDmg, score: sc };
          if (
            !bestWin ||
            cand.score > bestWin.score ||
            (cand.score === bestWin.score && cand.state.turn < bestWin.state.turn) ||
            (cand.score === bestWin.score && cand.state.turn === bestWin.state.turn && cand.state.ink > bestWin.state.ink) ||
            (cand.score === bestWin.score && cand.state.turn === bestWin.state.turn && cand.state.ink === bestWin.state.ink && cand.damage < bestWin.damage)
          ) {
            bestWin = cand;
          }
          continue;
        }
        if (st.status === "lost") continue;

        // Upper-bound prune if a win is already found and no future win can beat it
        if (bestWin) {
          const optimisticScore = 1000 + st.hp * 50 + st.ink * 30 - (st.turn + 1) * 5 - totalDmg * 20;
          if (optimisticScore < bestWin.score) continue;
          if (optimisticScore === bestWin.score && st.turn + 1 >= bestWin.state.turn) continue;
        }

        const key = stateKey(st);
        const prev = visited.get(key);
        if (prev && prev.score >= sc && prev.turn <= st.turn) continue;
        visited.set(key, { turn: st.turn, score: sc });

        const h = heuristic(st, totalDmg, potentialExits);
        const existing = nextMap.get(key);
        if (!existing || h > existing.h) {
          nextMap.set(key, {
            state: st,
            actions: [...node.actions, encodeAction(levelId, action)],
            damage: totalDmg,
            h,
          });
        }
      }
    }

    beam = [...nextMap.values()].sort((a, b) => b.h - a.h).slice(0, beamWidth);
  }

  if (bestWin) return { actions: bestWin.actions, editCandidatesCount: editCandidates.length, cleared: true };
  // Fallback if unsolvable within budget
  return { actions: levelBaselineGreedy(levelId, rngSeed, maxTurns), editCandidatesCount: editCandidates.length, cleared: false };
}

export function solveTasBeam(rngSeed, opts = {}) {
  const allActions = [];
  const meta = {};
  for (const levelId of ALL_LEVELS) {
    const res = levelTasBeam(levelId, rngSeed, opts);
    allActions.push(...res.actions);
    meta[levelId] = { edit_candidates: res.editCandidatesCount, cleared: res.cleared, steps: res.actions.length };
  }
  return { actions: allActions, meta };
}
