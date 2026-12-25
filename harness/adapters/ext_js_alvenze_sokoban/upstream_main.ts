// sokoban-solver: a push-optimal Sokoban solver, an entry for make.fun's
// "Build the best Sokoban solver" bounty (sokoban-solver-01-run-20261121).
//
// The levels this bounty draws are a hallway with one to four independent rooms off it:
// a box pushed into the hallway can never be pushed back, so each room is a subproblem of
// its own and a level's push-optimal count is the sum of its rooms' optima. This solver
// decomposes each level into its rooms and solves every room with a breadth-first search
// over pushes, which is push-optimal by construction, so a fully solved set scores the
// maximum. A push-based A* over the whole level stands behind the decomposition as a
// fallback. All budgets are state counts, never the clock, so two runs of this program on
// the same set answer byte for byte alike.
//
// Local run: mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** The four directions: [dx, dy, the walk's letter, the push's letter]. */
const DIRS = [
  [0, -1, 'u', 'U'],
  [0, 1, 'd', 'D'],
  [-1, 0, 'l', 'L'],
  [1, 0, 'r', 'R'],
];
/** Work budgets, in states kept or expanded: work, never the clock. */
const ROOM_BFS_CAP = 1_200_000;
const ROOM_ASTAR_CAP = 600_000;
const LEVEL_ASTAR_CAP = 3_000_000;

/**
 * A level in XSB text (# wall, space floor, . goal, $ box, * box on a goal, @ player,
 * + player on a goal): its width and height, walls, goals, boxes and player. Short rows
 * and the outermost frame read as walls, as the checker treats them.
 */
function parseLevel(text) {
  const rows = text.split('\n').filter((r) => r.length > 0);
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const wall = new Uint8Array(w * h).fill(1);
  const goals = [];
  const boxes = [];
  let player = -1;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const i = y * w + x;
      if (ch === '#') continue;
      wall[i] = 0;
      if (ch === '.' || ch === '*' || ch === '+') goals.push(i);
      if (ch === '$' || ch === '*') boxes.push(i);
      if (ch === '@' || ch === '+') player = i;
    }
  });
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) wall[y * w + x] = 1;
    }
  }
  boxes.sort((a, b) => a - b);
  goals.sort((a, b) => a - b);
  return { w, h, wall, goals, boxes, player };
}

/** The squares from which a box alone can still be pushed onto some goal (pulled back from the goals over open floor). */
function liveSquares(w, wall, goals) {
  const live = new Uint8Array(wall.length);
  const queue = [...goals];
  for (const g of goals) live[g] = 1;
  for (let qi = 0; qi < queue.length; qi++) {
    const x = queue[qi];
    for (let k = 0; k < 4; k++) {
      const d = DIRS[k][1] * w + DIRS[k][0];
      const y = x - d;
      if (!wall[y] && !wall[y - d] && !live[y]) {
        live[y] = 1;
        queue.push(y);
      }
    }
  }
  return live;
}

/**
 * Each square's fewest pushes to a goal for a box alone on it (the same pull-back as
 * liveSquares, counting steps): the A* heuristic's table. -1 where no goal is reachable.
 */
function pullDistances(w, wall, goals) {
  const dist = new Int32Array(wall.length).fill(-1);
  const queue = [...goals];
  for (const g of goals) dist[g] = 0;
  for (let qi = 0; qi < queue.length; qi++) {
    const x = queue[qi];
    for (let k = 0; k < 4; k++) {
      const d = DIRS[k][1] * w + DIRS[k][0];
      const y = x - d;
      if (!wall[y] && !wall[y - d] && dist[y] < 0) {
        dist[y] = dist[x] + 1;
        queue.push(y);
      }
    }
  }
  return dist;
}

/**
 * Marks the squares the player reaches from `from` around walls and the boxes in
 * `occupied` into `seen` under `stamp`, and returns the region's lowest square, the
 * canonical name of the region a state is keyed by.
 */
function markRegion(w, wall, occupied, from, seen, stamp, stack) {
  let low = from;
  let n = 0;
  stack[n++] = from;
  seen[from] = stamp;
  while (n > 0) {
    const p = stack[--n];
    if (p < low) low = p;
    const q0 = p - w;
    const q1 = p + w;
    const q2 = p - 1;
    const q3 = p + 1;
    if (!wall[q0] && !occupied[q0] && seen[q0] !== stamp) { seen[q0] = stamp; stack[n++] = q0; }
    if (!wall[q1] && !occupied[q1] && seen[q1] !== stamp) { seen[q1] = stamp; stack[n++] = q1; }
    if (!wall[q2] && !occupied[q2] && seen[q2] !== stamp) { seen[q2] = stamp; stack[n++] = q2; }
    if (!wall[q3] && !occupied[q3] && seen[q3] !== stamp) { seen[q3] = stamp; stack[n++] = q3; }
  }
  return low;
}

/** Whether the box just pushed to `t` sits in a frozen 2 x 2 block of walls and boxes with a box off its goal. */
function frozenBlock(w, wall, occupied, goal, t) {
  for (const a of [t, t - 1, t - w, t - w - 1]) {
    const b = a + 1;
    const c = a + w;
    const d = c + 1;
    if (!(wall[a] || occupied[a]) || !(wall[b] || occupied[b]) || !(wall[c] || occupied[c]) || !(wall[d] || occupied[d])) continue;
    if ((occupied[a] && !goal[a]) || (occupied[b] && !goal[b]) || (occupied[c] && !goal[c]) || (occupied[d] && !goal[d])) return true;
  }
  return false;
}

/** The shortest walk from `from` to `to` around walls and the boxes in `occupied`, in lower LURD letters. */
function walkPath(w, wall, occupied, from, to, prev, how, queue) {
  if (from === to) return '';
  prev.fill(-1);
  let qh = 0;
  let qt = 0;
  queue[qt++] = from;
  prev[from] = from;
  while (qh < qt) {
    const p = queue[qh++];
    if (p === to) break;
    for (let k = 0; k < 4; k++) {
      const q = p + DIRS[k][1] * w + DIRS[k][0];
      if (wall[q] || occupied[q] || prev[q] !== -1) continue;
      prev[q] = p;
      how[q] = k;
      queue[qt++] = q;
    }
  }
  if (prev[to] === -1) return null;
  let s = '';
  for (let p = to; p !== from; p = prev[p]) s = DIRS[how[p]][2] + s;
  return s;
}

/**
 * The moves of a push path: statesPath lists state indices from just after the root to
 * the solved state; boxesOf(i) gives a state's boxes, parentOf(i) its parent, pushOf(i)
 * the [to, dirIndex] of the push that made it. Walks are recomputed between pushes.
 */
function buildMoves(w, wall, startPlayer, path, boxesOf, parentOf, pushOf) {
  const occupied = new Uint8Array(wall.length);
  const prev = new Int32Array(wall.length);
  const how = new Uint8Array(wall.length);
  const queue = new Int32Array(wall.length);
  let moves = '';
  let player = startPlayer;
  for (const s of path) {
    const parentBoxes = boxesOf(parentOf(s));
    for (const b of parentBoxes) occupied[b] = 1;
    const [to, k] = pushOf(s);
    const d = DIRS[k][1] * w + DIRS[k][0];
    const from = to - d;
    const walk = walkPath(w, wall, occupied, player, from - d, prev, how, queue);
    for (const b of parentBoxes) occupied[b] = 0;
    if (walk === null) return null;
    moves += walk + DIRS[k][3];
    player = from;
  }
  return moves;
}

/**
 * The push-optimal solution of one room by breadth-first search over pushes: states are
 * the room's boxes and the player's reachable region, expanded in order of pushes made,
 * so the first solved state met is push-optimal. Dead squares and frozen 2 x 2 blocks are
 * pruned; neither prunes a solvable state. `wall` already holds every other room's boxes
 * as walls. Returns {moves, pushes, endPlayer, endBoxes} or null past the state cap.
 */
function solveRoomBfs(w, wall, goals, startBoxes, player, cap) {
  const size = wall.length;
  const nb = startBoxes.length;
  const goal = new Uint8Array(size);
  for (const g of goals) goal[g] = 1;
  const live = liveSquares(w, wall, goals);
  for (const b of startBoxes) if (!live[b]) return null;
  const solved = (boxes) => boxes.every((b) => goal[b] === 1);
  if (solved(startBoxes)) return { moves: '', pushes: 0, endPlayer: player, endBoxes: startBoxes.slice() };

  const occupied = new Uint8Array(size);
  const seenA = new Int32Array(size);
  const seenB = new Int32Array(size);
  const stack = new Int32Array(size);
  let stampA = 0;
  let stampB = 0;
  const sBoxes = new Uint16Array(cap * nb);
  const sParent = new Int32Array(cap);
  const sPlayer = new Uint16Array(cap);
  const sTo = new Uint16Array(cap);
  const sDir = new Uint8Array(cap);
  const index = new Map();
  const keyOf = (boxes, low) => {
    let k = low;
    for (let i = 0; i < nb; i++) k = k * 256 + boxes[i];
    return k;
  };
  const boxesAt = (s) => Array.from(sBoxes.subarray(s * nb, s * nb + nb));

  for (const b of startBoxes) occupied[b] = 1;
  const rootLow = markRegion(w, wall, occupied, player, seenB, ++stampB, stack);
  for (const b of startBoxes) occupied[b] = 0;
  sBoxes.set(startBoxes, 0);
  sParent[0] = -1;
  sPlayer[0] = player;
  index.set(keyOf(startBoxes, rootLow), 0);
  let count = 1;
  let found = -1;
  const cur = new Array(nb);
  for (let head = 0; head < count && found < 0; head++) {
    for (let i = 0; i < nb; i++) {
      cur[i] = sBoxes[head * nb + i];
      occupied[cur[i]] = 1;
    }
    stampA++;
    markRegion(w, wall, occupied, sPlayer[head], seenA, stampA, stack);
    for (let bi = 0; bi < nb && found < 0; bi++) {
      const b = cur[bi];
      for (let k = 0; k < 4; k++) {
        const d = DIRS[k][1] * w + DIRS[k][0];
        const t = b + d;
        if (seenA[b - d] !== stampA || wall[t] || occupied[t] || !live[t]) continue;
        occupied[b] = 0;
        occupied[t] = 1;
        const frozen = frozenBlock(w, wall, occupied, goal, t);
        let key = -1;
        let low = -1;
        const next = cur.slice();
        if (!frozen) {
          next[bi] = t;
          next.sort((x, y) => x - y);
          low = markRegion(w, wall, occupied, b, seenB, ++stampB, stack);
          key = keyOf(next, low);
        }
        occupied[t] = 0;
        occupied[b] = 1;
        if (frozen || index.has(key)) continue;
        if (count >= cap) {
          for (const x of cur) occupied[x] = 0;
          return null;
        }
        const s = count++;
        sBoxes.set(next, s * nb);
        sParent[s] = head;
        sPlayer[s] = b;
        sTo[s] = t;
        sDir[s] = k;
        index.set(key, s);
        if (solved(next)) found = s;
      }
    }
    for (const x of cur) occupied[x] = 0;
  }
  if (found < 0) return null;
  const path = [];
  for (let s = found; s > 0; s = sParent[s]) path.push(s);
  path.reverse();
  const moves = buildMoves(w, wall, player, path, boxesAt, (s) => sParent[s], (s) => [sTo[s], sDir[s]]);
  if (moves === null) return null;
  return { moves, pushes: path.length, endPlayer: sPlayer[found], endBoxes: boxesAt(found) };
}

/**
 * A push-based A* over one board (a room retried, or a whole level when the room
 * decomposition does not apply): the estimate is each box's pull distance to its nearest
 * goal, summed, which no push can beat by more than the push itself. Same prunings as the
 * breadth-first search. Returns {moves, pushes, endPlayer, endBoxes} or null past the cap.
 */
function solvePushAStar(w, wall, goals, startBoxes, player, cap) {
  const size = wall.length;
  const goal = new Uint8Array(size);
  for (const g of goals) goal[g] = 1;
  const dist = pullDistances(w, wall, goals);
  for (const b of startBoxes) if (dist[b] < 0) return null;
  const solved = (boxes) => boxes.every((b) => goal[b] === 1);
  const estimate = (boxes) => boxes.reduce((a, b) => a + dist[b], 0);
  if (solved(startBoxes)) return { moves: '', pushes: 0, endPlayer: player, endBoxes: startBoxes.slice() };

  const occupied = new Uint8Array(size);
  const seenA = new Int32Array(size);
  const seenB = new Int32Array(size);
  const stack = new Int32Array(size);
  let stampA = 0;
  let stampB = 0;
  const keyOf = (boxes, low) => String.fromCharCode(low, ...boxes);
  const stBoxes = [startBoxes.slice()];
  const stPlayer = [player];
  const stParent = [-1];
  const stTo = [0];
  const stDir = [0];
  const stG = [0];
  const best = new Map();
  for (const b of startBoxes) occupied[b] = 1;
  const rootLow = markRegion(w, wall, occupied, player, seenB, ++stampB, stack);
  for (const b of startBoxes) occupied[b] = 0;
  best.set(keyOf(startBoxes, rootLow), 0);
  // The open list: a heap on (f, then deeper g, then insertion order).
  const heap = [[estimate(startBoxes), 0, 0, 0]];
  const less = (a, b) => a[0] < b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] < b[2])));
  const pushHeap = (e) => {
    let i = heap.length;
    heap.push(e);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!less(heap[i], heap[p])) break;
      [heap[i], heap[p]] = [heap[p], heap[i]];
      i = p;
    }
  };
  const popHeap = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0) {
      heap[0] = last;
      for (let i = 0; ; ) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && less(heap[c + 1], heap[c])) c++;
        if (!less(heap[c], heap[i])) break;
        [heap[i], heap[c]] = [heap[c], heap[i]];
        i = c;
      }
    }
    return top;
  };
  let order = 0;
  let expanded = 0;
  let found = -1;
  while (heap.length > 0 && found < 0) {
    const [, g, , s] = popHeap();
    if (best.get(keyOf(stBoxes[s], regionLowOf(s))) !== g) continue;
    if (solved(stBoxes[s])) {
      found = s;
      break;
    }
    if (++expanded > cap) return null;
    const boxes = stBoxes[s];
    for (const b of boxes) occupied[b] = 1;
    stampA++;
    markRegion(w, wall, occupied, stPlayer[s], seenA, stampA, stack);
    for (let bi = 0; bi < boxes.length; bi++) {
      const b = boxes[bi];
      for (let k = 0; k < 4; k++) {
        const d = DIRS[k][1] * w + DIRS[k][0];
        const t = b + d;
        if (seenA[b - d] !== stampA || wall[t] || occupied[t] || dist[t] < 0) continue;
        occupied[b] = 0;
        occupied[t] = 1;
        const frozen = frozenBlock(w, wall, occupied, goal, t);
        let low = -1;
        const next = boxes.slice();
        if (!frozen) {
          next[bi] = t;
          next.sort((x, y) => x - y);
          low = markRegion(w, wall, occupied, b, seenB, ++stampB, stack);
        }
        occupied[t] = 0;
        occupied[b] = 1;
        if (frozen) continue;
        const key = keyOf(next, low);
        if (best.has(key) && best.get(key) <= g + 1) continue;
        const t2 = stBoxes.length;
        stBoxes.push(next);
        stPlayer.push(b);
        stParent.push(s);
        stTo.push(t);
        stDir.push(k);
        stG.push(g + 1);
        best.set(key, g + 1);
        pushHeap([g + 1 + estimate(next), g + 1, ++order, t2]);
      }
    }
    for (const b of boxes) occupied[b] = 0;
  }
  function regionLowOf(s) {
    for (const b of stBoxes[s]) occupied[b] = 1;
    const low = markRegion(w, wall, occupied, stPlayer[s], seenB, ++stampB, stack);
    for (const b of stBoxes[s]) occupied[b] = 0;
    return low;
  }
  if (found < 0) return null;
  const path = [];
  for (let s = found; s > 0; s = stParent[s]) path.push(s);
  path.reverse();
  const moves = buildMoves(w, wall, player, path, (s) => stBoxes[s], (s) => stParent[s], (s) => [stTo[s], stDir[s]]);
  if (moves === null) return null;
  return { moves, pushes: path.length, endPlayer: stPlayer[found], endBoxes: stBoxes[found].slice() };
}

/**
 * The level's rooms: cut the dead squares of the player's row (the hallway: a box there
 * reaches no goal) out of the floor, and each part left that holds a box is a room, its
 * boxes and goals. Null when the level is no set of rooms: a box in the hallway, a part
 * holding more or fewer goals than boxes, a goal outside every part.
 */
function roomsOf(level) {
  const { w, wall, goals, boxes, player } = level;
  const live = liveSquares(w, wall, goals);
  const row = Math.floor(player / w);
  const cut = new Uint8Array(wall.length);
  for (let x = 0; x < w; x++) {
    const i = row * w + x;
    if (!wall[i] && !live[i]) cut[i] = 1;
  }
  if (boxes.some((b) => cut[b])) return null;
  const part = new Int32Array(wall.length).fill(-1);
  const rooms = [];
  for (let s = 0; s < wall.length; s++) {
    if (wall[s] || cut[s] || part[s] >= 0) continue;
    const squares = [s];
    part[s] = rooms.length;
    for (let i = 0; i < squares.length; i++) {
      const p = squares[i];
      for (const q of [p - w, p + w, p - 1, p + 1]) {
        if (!wall[q] && !cut[q] && part[q] < 0) {
          part[q] = rooms.length;
          squares.push(q);
        }
      }
    }
    rooms.push({ squares, boxes: [], goals: [] });
  }
  for (const b of boxes) {
    if (part[b] < 0) return null;
    rooms[part[b]].boxes.push(b);
  }
  for (const g of goals) {
    if (part[g] < 0) return null;
    rooms[part[g]].goals.push(g);
  }
  const out = rooms.filter((r) => r.boxes.length > 0);
  for (const r of out) {
    if (r.boxes.length !== r.goals.length) return null;
    r.boxes.sort((a, b) => a - b);
    r.goals.sort((a, b) => a - b);
  }
  return out;
}

/** A replay of `moves` on the level under the checker's rules: its legality, whether it solves, and its pushes. */
function replay(level, moves) {
  const { w, wall } = level;
  const box = new Uint8Array(wall.length);
  for (const b of level.boxes) box[b] = 1;
  let player = level.player;
  let pushes = 0;
  for (const ch of moves) {
    const k = 'udlr'.indexOf(ch.toLowerCase());
    if (k < 0) return { legal: false, solved: false, pushes };
    const d = DIRS[k][1] * w + DIRS[k][0];
    const next = player + d;
    if (wall[next]) return { legal: false, solved: false, pushes };
    if (box[next]) {
      const beyond = next + d;
      if (wall[beyond] || box[beyond]) return { legal: false, solved: false, pushes };
      box[next] = 0;
      box[beyond] = 1;
      pushes++;
    }
    player = next;
  }
  const goal = new Uint8Array(wall.length);
  for (const g of level.goals) goal[g] = 1;
  for (let i = 0; i < box.length; i++) if (box[i] && !goal[i]) return { legal: true, solved: false, pushes };
  return { legal: true, solved: true, pushes };
}

/** One level's moves: each room solved push-optimally in turn, or the whole-level A* when the level is no set of rooms. */
function solveLevel(text) {
  const level = parseLevel(text);
  const { w, wall } = level;
  const goalAll = new Uint8Array(wall.length);
  for (const g of level.goals) goalAll[g] = 1;
  if (level.boxes.every((b) => goalAll[b] === 1)) return '';
  const rooms = roomsOf(level);
  if (rooms !== null && rooms.every((r) => r.boxes.length <= 5)) {
    let boxes = level.boxes.slice();
    let player = level.player;
    let moves = '';
    let ok = true;
    for (const room of rooms) {
      const inRoom = new Set(room.boxes);
      const wall2 = wall.slice();
      for (const b of boxes) if (!inRoom.has(b)) wall2[b] = 1;
      let res = solveRoomBfs(w, wall2, room.goals, room.boxes, player, ROOM_BFS_CAP);
      if (res === null) res = solvePushAStar(w, wall2, room.goals, room.boxes, player, ROOM_ASTAR_CAP);
      if (res === null) {
        ok = false;
        break;
      }
      moves += res.moves;
      boxes = boxes.filter((b) => !inRoom.has(b)).concat(res.endBoxes).sort((a, b) => a - b);
      player = res.endPlayer;
    }
    if (ok) {
      const rep = replay(level, moves);
      if (rep.legal && rep.solved) return moves;
    }
  }
  const res = solvePushAStar(w, wall, level.goals, level.boxes, level.player, LEVEL_ASTAR_CAP);
  if (res !== null) {
    const rep = replay(level, res.moves);
    if (rep.legal && rep.solved) return res.moves;
  }
  return '';
}

for (const entry of readdirSync(I, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const id = entry.name;
  let text;
  try {
    text = readFileSync(join(I, id, 'level.txt'), 'utf8');
  } catch {
    continue;
  }
  const moves = solveLevel(text);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), `${moves}\n`);
}
