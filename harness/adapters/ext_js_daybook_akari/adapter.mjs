import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const AKARI_WHITE = -2;

export const UPSTREAM_META = {
  game_id: 'ext_js_daybook_akari',
  repo_url: 'https://github.com/gandazgul/daybook',
  upstream_version: '1.0.0',
  commit_sha: '2ba394374bc6545720dfc0098eb59eff8121aaec',
  license: 'MIT',
  metric_label: 'Penalty-adjusted bulb placements (actions + 10000 if unsolved, lower is better)',
  higher_is_better: false,
  unsolved_penalty: 10000,
};

export function sha256Hex(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

export function adjacent(i, n) {
  const r = Math.floor(i / n);
  const c = i % n;
  const out = [];
  if (r > 0) out.push((r - 1) * n + c);
  if (r + 1 < n) out.push((r + 1) * n + c);
  if (c > 0) out.push(r * n + (c - 1));
  if (c + 1 < n) out.push(r * n + (c + 1));
  return out;
}

export function akariSight(clues, n) {
  return clues.map((clue, i) => {
    if (clue !== AKARI_WHITE) return [];
    const cells = [i];
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      let r = Math.floor(i / n) + dr;
      let c = (i % n) + dc;
      while (r >= 0 && r < n && c >= 0 && c < n && clues[r * n + c] === AKARI_WHITE) {
        cells.push(r * n + c);
        r += dr;
        c += dc;
      }
    }
    return cells;
  });
}

export function akariLights(clues, values, n, cachedSight = null) {
  const sight = cachedSight || akariSight(clues, n);
  const lit = sight.map((cells) => cells.some((i) => values[i] === 1));
  const conflicts = new Set();
  for (let i = 0; i < values.length; i++) {
    if (values[i] === 1 && sight[i].some((j) => j !== i && values[j] === 1)) {
      conflicts.add(i);
    }
  }
  for (let i = 0; i < clues.length; i++) {
    const clue = clues[i];
    if (clue < 0) continue;
    const neighbors = adjacent(i, n).filter((j) => clues[j] === AKARI_WHITE);
    const bulbs = neighbors.filter((j) => values[j] === 1).length;
    const possible = neighbors.filter((j) => values[j] === 0 && !lit[j]).length;
    if (bulbs > clue || bulbs + possible < clue) conflicts.add(i);
  }
  return { sight, lit, conflicts };
}

export function validAkari(clues, values, n, cachedSight = null) {
  if (clues.length !== n * n || values.length !== n * n || !clues.includes(AKARI_WHITE)) {
    return false;
  }
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (clues[i] === AKARI_WHITE) {
      if (v !== 0 && v !== 1 && v !== 2) return false;
    } else if (v !== -1) {
      return false;
    }
  }
  const { lit, conflicts } = akariLights(clues, values, n, cachedSight);
  if (conflicts.size > 0) return false;
  for (let i = 0; i < clues.length; i++) {
    const clue = clues[i];
    if (clue === AKARI_WHITE) {
      if (!lit[i]) return false;
    } else if (clue >= 0) {
      const bulbs = adjacent(i, n).filter((j) => values[j] === 1).length;
      if (bulbs !== clue) return false;
    }
  }
  return true;
}

export function loadPuzzlesFile(puzzlesPath = path.join(__dirname, 'puzzles.json')) {
  return JSON.parse(fs.readFileSync(puzzlesPath, 'utf8'));
}

export function verifyActions(spec, actions) {
  const n = spec.size;
  const clues = spec.clues;
  const sight = akariSight(clues, n);
  const values = clues.map((c) => (c === AKARI_WHITE ? 0 : -1));
  let invalidActions = 0;

  for (const act of actions) {
    if (typeof act !== 'string' || !act.startsWith('B:')) {
      invalidActions++;
      continue;
    }
    const parts = act.slice(2).split(',');
    if (parts.length !== 2) {
      invalidActions++;
      continue;
    }
    const r = Number(parts[0]);
    const c = Number(parts[1]);
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= n || c < 0 || c >= n) {
      invalidActions++;
      continue;
    }
    const idx = r * n + c;
    if (clues[idx] !== AKARI_WHITE || values[idx] === 1) {
      invalidActions++;
      continue;
    }
    values[idx] = 1;
  }

  const { lit, conflicts } = akariLights(clues, values, n, sight);
  const whiteTotal = clues.filter((c) => c === AKARI_WHITE).length;
  const litWhite = clues.reduce((acc, c, i) => acc + (c === AKARI_WHITE && lit[i] ? 1 : 0), 0);
  const unlitWhite = whiteTotal - litWhite;
  let clueMismatches = 0;
  for (let i = 0; i < clues.length; i++) {
    if (clues[i] >= 0) {
      const bulbs = adjacent(i, n).filter((j) => values[j] === 1).length;
      if (bulbs !== clues[i]) clueMismatches++;
    }
  }
  const bulbsPlaced = values.filter((v) => v === 1).length;
  const solved = invalidActions === 0 && validAkari(clues, values, n, sight);
  const actionsHash = sha256Hex(JSON.stringify(actions));
  const stateHash = sha256Hex(JSON.stringify({ n, clues, values }));

  return {
    solved,
    moves: actions.length,
    bulbsPlaced,
    whiteTotal,
    litWhite,
    unlitWhite,
    clueMismatches,
    conflictsCount: conflicts.size,
    invalidActions,
    actionsHash,
    stateHash,
  };
}
