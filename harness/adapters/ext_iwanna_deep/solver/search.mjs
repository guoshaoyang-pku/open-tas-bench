// Every simulation, including full or partial retraces, uses the same meter.
// A null child is cached too. Keys identify a particular visited prefix,
// not merely a rounded position shared by unrelated histories.
import assert from 'node:assert/strict';

export function meteredWorld(raw, limit) {
  let used = 0, dead = 0;
  return Object.freeze({
    initialState: raw.initialState,
    platStates: raw.platStates,
    get used() { return used; },
    get dead() { return dead; },
    stepState(state, action) {
      if (used >= limit) throw new Error(`Deep search budget exhausted (${limit} calls)`);
      used++;
      const next = raw.stepState(state, action);
      if (!next || next.dead) dead++;
      return next;
    },
  });
}

export function branches(world) {
  const cache = new WeakMap();
  function move(node, action) {
    if (!node) return null;
    let children = cache.get(node);
    if (!children) cache.set(node, children = new Map());
    if (!children.has(action)) {
      const s = world.stepState(node.s, action);
      children.set(action, s && !s.dead ? { s, action, prev: node } : null);
    }
    return children.get(action);
  }
  function run(node, action, length) {
    for (let i = 0; node && i < length; i++) node = move(node, action);
    return node;
  }
  function trace(actions, known = [], prefix = 0) {
    const states = prefix ? known.slice(0, prefix + 1) : [world.initialState()];
    for (const action of actions.slice(prefix)) {
      const s = world.stepState(states.at(-1), action);
      assert(s && !s.dead, 'Invalid route splice');
      states.push(s);
    }
    assert(states.at(-1).finished, 'Spliced route missed the warp');
    return states;
  }
  return { move, run, trace };
}

export function path(node, prefix = []) {
  const tail = [];
  for (; node.prev; node = node.prev) tail.push(node.action);
  return prefix.slice(0, node.s.tick).concat(tail.reverse());
}

// Vertical displacement with constant gravity, for ranking jump timings only.
export const height = (speed, frames) => frames * (speed - 0.2 * (frames + 1));

// Strict comparisons preserve the original tie order for equal priorities.
class Heap {
  items = [];
  push(node) {
    const items = this.items;
    let i = items.length;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent].f <= node.f) break;
      items[i] = items[parent];
      i = parent;
    }
    items[i] = node;
  }
  pop() {
    const items = this.items, first = items[0], last = items.pop();
    if (!items.length) return first;
    let i = 0;
    while (2 * i + 1 < items.length) {
      let j = 2 * i + 1;
      if (j + 1 < items.length && items[j + 1].f < items[j].f) j++;
      if (items[j].f >= last.f) break;
      items[i] = items[j];
      i = j;
    }
    items[i] = last;
    return first;
  }
}

// Reverse Dijkstra on possible top-left positions of an 11 x 21 player.
// The cost field ignores moving platforms. A soft buffer around spikes
// steers exploration away from risky jumps without forbidding them.
function distanceField(map, spikeHitcheck) {
  const width = 800, size = width * 608;
  const index = (x, y) => Math.round(y) * width + Math.round(x);
  const dirs = [1, -1, width, -width, 1 + width, 1 - width, -1 + width, -1 - width];
  const costs = dirs.map(d =>
    Math.abs(d) === 1 ? 1 : Math.abs(d) === width ? 0.65 : Math.hypot(1, 0.65)
  );
  const solid = new Uint8Array(size);
  const distance = new Float64Array(size).fill(Infinity);
  const clearance = new Uint8Array(size).fill(50);
  const rect = { x: 0, y: 0, width: 11, height: 21 };

  function overlap(tile, visit) {
    for (let y = Math.max(tile.y - 20, 0); y < tile.y + 32; y++) {
      for (let x = Math.max(tile.x - 10, 0); x < tile.x + 32; x++) {
        rect.x = x;
        rect.y = y;
        visit(index(x, y));
      }
    }
  }
  for (const wall of map.walls) overlap(wall, i => { solid[i] = 1; });
  for (const spike of map.spikes) overlap(spike, i => {
    if (spikeHitcheck(spike, rect)) solid[i] = 2;
  });

  const buffer = [];
  for (let i = 0; i < size; i++) {
    if (solid[i] !== 2) continue;
    clearance[i] = 0;
    buffer.push(i);
  }
  for (const i of buffer) {
    if (clearance[i] >= 16) continue;
    for (const d of dirs) {
      const j = i + d;
      if (j >= 0 && j < size && clearance[j] > clearance[i] + 1) {
        clearance[j] = clearance[i] + 1;
        buffer.push(j);
      }
    }
  }

  const queue = new Heap();
  overlap(map.warp, i => {
    if (!solid[i]) {
      distance[i] = 0;
      queue.push({ i, f: 0 });
    }
  });
  while (queue.items.length) {
    const { i, f } = queue.pop();
    if (f !== distance[i]) continue;
    for (let k = 0; k < dirs.length; k++) {
      const j = i + dirs[k];
      if (j < 0 || j >= size || solid[j]) continue;
      const cost = f + costs[k] * (1 + Math.max(0, 1 - clearance[j] / 16) ** 2);
      if (cost < distance[j]) {
        distance[j] = cost;
        queue.push({ i: j, f: cost });
      }
    }
  }

  return state => {
    const i = index(state.x, state.y);
    // A rounded subpixel position can fall just inside an obstacle.
    if (distance[i] === Infinity) {
      for (const d of dirs) {
        const j = i + d;
        if (j >= 0 && j < size && Number.isFinite(distance[j])) return distance[j];
      }
    }
    return distance[i];
  };
}

// The first pass uses four-tick holds. The two local passes trade some
// distance for quicker movement, checking for earlier contact each tick.
export function bestFirst(map, spikeHitcheck, actions, move) {
  const distance = distanceField(map, spikeHitcheck);
  return function search(start, weights, deadline = Infinity, platform = null) {
    const { dx, dy, dv, hold, time, idle, dj, ground, ride, fall } = weights;
    const queue = new Heap(), seen = new Set();
    queue.push({ s: start, f: 0, g: 0 });
    while (queue.items.length) {
      const node = queue.pop(), p = node.s;
      const key = [
        Math.round(p.x / dx),
        Math.round(p.y / dy),
        Math.round(p.vsp / dv),
        p.jump,
        p.djump,
        p.onplatform,
        platform || p.vsp < 0 ? p.uplk : 0,
      ].join();
      if (seen.has(key)) continue;
      seen.add(key);
      for (const action of actions) {
        const spent = p.jump && !p.djump && !p.onplatform;
        if (action.includes('J') && ((spent && !(p.uplk && p.vsp < 0)) || (p.uplk && p.vsp >= 0))) continue;
        let child = node;
        for (let k = 1; k <= hold; k++) {
          child = move(child, action);
          if (!child || child.s.tick >= deadline) break;
          const s = child.s;
          if (platform ? s.onplatform && s.y === platform.y : s.finished) return child;
          if (k < hold) continue;
          child.g = node.g + hold * time + idle * (hold - Math.abs(s.x - p.x) / 3);
          child.f =
            distance(s) +
            child.g -
            dj * s.djump -
            ground * !s.jump -
            ride * s.onplatform +
            (s.djump ? 0 : fall * Math.max(0, s.vsp));
          queue.push(child);
        }
      }
    }
    throw new Error('No route before deadline');
  };
}
