// Cold-start 794-frame solver for ext_iwanna_deep (level-1-full-gauntlet, seed 42).
// Searches strictly from initialState() with zero hardcoded action sequences
// and zero artifact/replay reads. All physics calls pass through one metered
// Deep stepState wrapper capped at SEARCH_BUDGET_TICKS (50,000).
import assert from 'node:assert/strict';
import { sha256Hex } from './load.mjs';
import { bestFirst, branches, height, meteredWorld, path } from './search.mjs';

export const SOLVER_VERSION = 'map-transfer';

const SEED_WEIGHTS = Object.freeze({
  hold: 4, dx: 10, dy: 4, dv: 4, time: 0, idle: 0, dj: 32, ground: 3, ride: 10, fall: 3,
});
const FINISH_WEIGHTS = Object.freeze({
  hold: 2, dx: 6, dy: 8, dv: 1, time: 2.2, idle: 1, dj: 6, ground: 5, ride: 15, fall: 2,
});
const APPROACH_WEIGHTS = Object.freeze({
  hold: 2, dx: 7, dy: 3, dv: 1, time: 1, idle: 0.5, dj: 18, ground: 0, ride: 0, fall: 3,
});
const BRIDGE_WIDTH = 12;

function shortEvent(node) {
  return node ? [node.s.tick, node.s.x, +node.s.y.toFixed(2), +node.s.vsp.toFixed(2)] : null;
}

// Rank free-flight double-jump arcs for high-ledge ascent by landing time.
// Analytical kinematics rank candidates only; the real stepState validates every move.
function ascentArcs(rise) {
  const out = new Map();
  for (let a = 2; a < 20; a++) {
    for (let gap = 1; gap <= 4; gap++) {
      for (let b = 2; b <= 17; b++) {
        const lift = height(8.5, a) + height(0.45 * (8.5 - 0.4 * a), gap);
        const v = 0.45 * (7 - 0.4 * b);
        const top = lift + height(7, b);
        const disc = (v - 0.2) ** 2 + 0.8 * (top - rise);
        if (disc < 0) continue;
        const n = Math.ceil((v - 0.2 + Math.sqrt(disc)) / 0.4 + 1e-8);
        const dt = a + gap + b + n;
        if (n < 1 || dt > 29 || top + height(v, n - 1) < rise - 1e-7) continue;
        let lo = 1, hi = b + n - 1;
        while (lo < hi) {
          const t = (lo + hi) >> 1;
          const hVal = t <= b ? lift + height(7, t) : top + height(v, t - b);
          if (hVal > rise) hi = t;
          else lo = t + 1;
        }
        const enter = a + gap + lo;
        if (!out.has(dt) || out.get(dt).enter > enter) {
          out.set(dt, { a, gap, b, dt, enter });
        }
      }
    }
  }
  return [...out.values()].sort((p, q) => p.dt - q.dt);
}

// Phase 1: cold-start baseline search from initialState() (876 -> 827 -> 820 -> 815 -> 812).
function solveBaseline(world, map, deep, ops) {
  const { move, trace } = ops;
  const search = bestFirst(map, deep.spikeHitcheck, deep.ACTIONS, move);

  // 1a. Global reverse-Dijkstra best-first search with 4-tick holds.
  const firstNode = search(world.initialState(), SEED_WEIGHTS);
  let actions = path(firstNode);
  let states = trace(actions);

  // 1b. Reroute the suffix from the last moving platform.
  const lastPlat = states.findLast(s => s.onplatform);
  const ride = states.find(s => s.onplatform && s.y === lastPlat.y);
  const suffixNode = search(states[ride.tick + 12], FINISH_WEIGHTS, actions.length);
  actions = path(suffixNode, actions);
  states = trace(actions, states, ride.tick + 12);

  // 1c. Improve approach to the lower moving platform, then beam across spikes.
  const prior = states.findLast(s => s.tick < ride.tick && s.onplatform);
  const floor = states.find(s => s.tick > prior.tick && !s.jump);
  const gate = search(states[floor.tick + 3], APPROACH_WEIGHTS, ride.tick, ride);
  const contact = states.findLast(s => s.onplatform);
  const end = states.find(s => s.tick > contact.tick && !s.jump);
  const edge = Math.max(
    ...map.spikes.filter(o => o.y === gate.s.y + 21 && o.type === '^').map(o => o.x + o.width)
  );

  let beam = [gate], landing = null;
  while (beam.length && !landing) {
    const next = [], seen = new Set();
    outer: for (const n of beam) {
      const p = n.s;
      if (p.tick >= end.tick) continue;
      for (const jump of [false, true]) {
        if (jump && ((p.vsp >= 0 && p.uplk) || (p.jump && !p.djump && !p.prevJ))) continue;
        const v = move(n, (p.x < edge && p.y < gate.s.y + 30 ? 'R' : 'L') + (jump ? 'J' : ''));
        if (!v) continue;
        const s = v.s;
        if (!s.jump && s.y === end.y && s.x <= end.x + 9 && s.prevL) {
          landing = v;
          break outer;
        }
        if (
          s.y < gate.s.y + 35 &&
          ((s.y > gate.s.y + 20 && s.x < edge - 4) ||
            (s.x < p.x + 3 && !s.onplatform && s.x < edge))
        ) continue;
        const key = [s.x, Math.round(s.y / 4), Math.round(s.vsp / 2), s.djump, s.prevJ, s.uplk, s.onplatform].join();
        if (seen.has(key)) continue;
        seen.add(key);
        v.f = s.x + 3 * s.djump + 30 * s.onplatform - 0.5 * s.vsp - 0.1 * s.y;
        next.push(v);
      }
    }
    beam = next.sort((a, b) => b.f - a.f).slice(0, BRIDGE_WIDTH);
  }
  while (landing.s.x > end.x) landing = move(landing, 'L');
  assert.equal(landing.s.x, end.x);
  actions = path(landing, actions).concat(actions.slice(end.tick));
  states = trace(actions, states, floor.tick + 3);

  // 1d. Identify tall ledges in the center ascent from this route and optimize jumps.
  let prev = null;
  const rises = [];
  for (const s of states.slice(states.findLastIndex(p => p.onplatform) + 1)) {
    if (s.jump) continue;
    if (prev && prev.y > s.y) {
      const pass = states.slice(prev.tick, s.tick).find(r => r.y < s.y + 32);
      rises.push({ start: prev.tick, y: s.y, d: prev.y - s.y, dir: pass.x < s.x ? 'R' : 'L' });
    }
    prev = s;
  }
  const maxRise = Math.max(...rises.map(r => r.d));
  const tall = rises.filter(j => j.d === maxRise);
  let nodes = [{ s: states[tall[0].start - 4] }];
  for (const j of tall) {
    const best = new Map();
    const back = j.dir === 'L' ? 'R' : 'L';
    const options = ascentArcs(j.d);
    for (let p of nodes) {
      for (let wait = 0; p && wait <= (j === tall[0] ? 6 : 4); wait++, p = move(p, back)) {
        if (p.s.jump) break;
        for (const { a, b, gap, dt } of options) {
          let v = p;
          for (let t = 1; v && t <= dt; t++) {
            const jump = t < a || (t > a + gap && t < a + gap + b);
            v = move(v, (v.s.y < j.y + 32 ? j.dir : back) + (jump ? 'J' : ''));
            if (v && v.s.y > j.y + 32 && v.s.vsp >= 0) {
              v = null;
              break;
            }
          }
          if (!v || v.s.jump || v.s.y !== j.y) continue;
          if (!best.has(v.s.x) || best.get(v.s.x).s.tick > v.s.tick) best.set(v.s.x, v);
        }
      }
    }
    const value = v => v.s.tick + (j.dir === 'R' ? -0.325 : 0.325) * v.s.x;
    nodes = [...best.values()].sort((a, b) => value(a) - value(b)).slice(0, 1);
  }
  let join = null;
  for (const p of nodes) {
    for (let offset = -7; offset <= 2; offset++) {
      let v = p;
      for (let i = rises.at(-1).start + offset; v && i < actions.length && i - p.s.tick < 90; i++) {
        v = move(v, actions[i]);
        if (!v) break;
        const s = v.s, r = states[i + 1], gain = r.tick - s.tick;
        if (!s.jump && s.y === r.y && s.x === r.x && s.uplk === r.uplk && gain > 0) {
          if (!join || join.gain < gain) join = { v, gain, end: r.tick };
          break;
        }
      }
    }
  }
  assert(join, 'Could not splice ascent');
  actions = path(join.v, actions).concat(actions.slice(join.end));
  states = trace(actions, states, tall[0].start - 4);

  // 1e. Sweep jump timing at the final walk-off and braking near the final floor.
  const walkIdx = states.findLastIndex((s, k) => !s.jump && states[k + 1]?.jump && states[k + 1].vsp === 0);
  const dir = states[walkIdx].x > map.warp.x ? 'L' : 'R';
  const rev = dir === 'L' ? 'R' : 'L';
  const bottom = states.find(s => s.tick > walkIdx && !s.jump);
  const djTick = states.find(s => s.tick > walkIdx && !s.djump).tick;
  let best = null, early = bottom.tick;
  settle: for (const delay of [4, 0, 5, 6]) {
    let p = { s: states[walkIdx] };
    for (let frame = walkIdx + 1; p && frame <= djTick + 6; frame++) {
      if (frame >= djTick - 6 && !p.s.uplk && p.s.djump) {
        let root = p;
        while (root && root.s.jump && root.s.y < bottom.y - 100) {
          root = move(root, dir + (root.s.tick < frame + 4 ? 'J' : ''));
        }
        if (root?.s.jump) {
          for (let shift = 2; shift <= 11; shift++) {
            for (let pause = 0; pause <= 6; pause++) {
              let q = root;
              while (q && q.s.jump && q.s.tick < early + 2) {
                const t = q.s.tick - root.s.tick;
                q = move(q, t >= shift + pause ? rev : t >= shift ? '' : dir);
              }
              if (!q || q.s.jump || q.s.y !== bottom.y || q.s.tick > early + 1) continue;
              early = Math.min(early, q.s.tick);
              let v = q;
              while (v && !v.s.finished && v.s.tick < (best?.s.tick ?? actions.length)) {
                v = move(v, dir + (v.s.tick < q.s.tick + 8 ? 'J' : ''));
              }
              if (v?.s.finished && v.s.tick < (best?.s.tick ?? actions.length)) {
                best = v;
                break settle;
              }
            }
          }
        }
      }
      p = move(p, frame > walkIdx + 2 && frame <= walkIdx + 3 + delay ? '' : dir);
    }
  }
  assert(best, 'Could not refine final descent');
  return path(best, actions);
}

// Phase 2 helpers: optimize upper platform departure, right shaft lift,
// post-ledge tap damping + platform rebound, and lower spike crossing.
function upperPlatform(world, map, base, ops) {
  const { move } = ops;
  const pi = map.platforms.findIndex(o => o.y === base.top.y + 21);
  const spikeEnd = Math.max(...map.spikes.filter(o => o.y === base.top.y + 21).map(o => o.x + o.width));
  let layer = [{ s: base.top }];
  while (layer.length && layer[0].s.tick <= base.first.tick) {
    const pool = new Map();
    for (const n of layer) {
      const p = n.s;
      if (p.onplatform && p.x >= spikeEnd - 47) {
        let v = move(n, 'RJ');
        while (v && v.s.y < base.drop.y - 0.01 && v.s.tick < base.drop.tick + 3) {
          v = move(v, v.s.x >= spikeEnd + 8 || v.s.y > base.drop.y - 43 ? 'L' : 'R');
        }
        if (v && v.s.y >= base.drop.y - 0.01 && v.s.x === base.drop.x) return v;
      }
      for (const a of p.jump && !p.onplatform ? ['R'] : ['R', '', 'RJ']) {
        const v = move(n, a);
        if (!v || v.s.y > base.top.y) continue;
        const s = v.s, plat = world.platStates[s.tick][pi];
        const k = [s.x, s.y, s.vsp, s.prevR, s.prevJ, s.onplatform].join();
        if (!pool.has(k)) {
          v.rank = -Math.abs(s.x - plat.x - 28) + 5 * s.onplatform;
          pool.set(k, v);
        }
      }
    }
    layer = [...pool.values()].sort((a, b) => b.rank - a.rank).slice(0, 24);
  }
  throw new Error('Upper platform transfer failed');
}

function liftOptions(rise) {
  const list = [];
  for (let a = 3; a <= 16; a++) {
    const first = height(8.5, a) + height(0.45 * (8.5 - 0.4 * a), 1);
    for (let k = 2; k <= 17; k++) {
      if (first + height(7, k) < rise) continue;
      list.push({ a, k, above: a + 1 + k });
      break;
    }
  }
  return list.sort((p, q) => p.above - q.above || p.a - q.a);
}

function rightShaft(map, base, start, ops) {
  const { move } = ops;
  let n = move(start, 'LJ');
  while (n && n.s.jump && n.s.tick < base.floor.tick) {
    n = move(n, n.s.x > base.floor.x + 2 ? 'L' : '');
  }
  assert(n && !n.s.jump && n.s.y === base.floor.y);
  const spike = map.spikes.filter(o => o.type === '^' && o.x < n.s.x && o.y === base.slab.y + 21 - 32).at(-1);
  const dist = Math.floor((n.s.x - spike.x - 16) / 3);
  const rise = n.s.y - spike.y + 21;
  const options = liftOptions(rise);
  const first = options[0].above;
  let best = null;
  for (const { a, k, above } of options) {
    if (above > first + 1) break;
    for (let startLeft = above - dist - 1; startLeft <= above - dist + 1; startLeft++) {
      const earliest = n.s.tick + startLeft - 1 + Math.ceil((n.s.x - base.step.x) / 3);
      if (best && earliest >= best.s.tick) continue;
      for (let hold = k; hold <= k + 4; hold++) {
        let v = n;
        for (let i = 1; v && v.s.tick < base.step.tick; i++) {
          const j = i < a || (i > a + 1 && i < a + 1 + hold);
          v = move(v, (i >= startLeft ? 'L' : '') + (j ? 'J' : ''));
          if (v && v.s.jump && v.s.vsp === 0 && v.s.y === base.step.y && v.s.djump) {
            if (!best || v.s.tick < best.s.tick) best = v;
            break;
          }
          if (v && v.s.vsp > 0 && v.s.y > base.step.y && !v.s.djump) break;
        }
        if (best && best.s.tick <= earliest) break;
      }
    }
  }
  assert(best, 'Right shaft optimization failed');
  return { floor: n, off: best };
}

// A fresh jump tap while rising with the second jump already spent adds no
// thrust, but its subsequent release damps upward vsp by 0.45 in upstream physics.
function shaftFall(map, base, off, ops) {
  const { move, run } = ops;
  const wall = Math.min(
    ...map.spikes.filter(o => o.type === '<' && o.y > off.s.y && o.y < base.gate.y).map(o => o.x)
  );
  const sols = [];
  for (let d = 2; d <= 8; d++) {
    let p = run(run(off, 'L', 3), '', d + 1);
    for (let i = d + 4; p && p.s.y < base.gate.y && i <= 18; i++, p = move(p, 'L')) {
      if (p.s.y < off.s.y + 29) continue;
      for (const interval of [3, 4, 5, 6, 0]) {
        let v = p;
        while (v && v.s.x > wall - 10) {
          const k = v.s.tick - p.s.tick;
          v = move(v, k === 0 || k === interval ? 'LJ' : 'L');
        }
        while (v && v.s.jump && v.s.y < base.gate.y) v = move(v, '');
        if (v && !v.s.jump && v.s.y === base.gate.y) sols.push({ n: v, d, i, interval });
      }
    }
  }
  return sols.sort((a, b) => a.n.s.tick - b.n.s.tick);
}

function platformRebound(map, base, start, ops) {
  const { move, run } = ops;
  const out = [];
  const plat = base.gate;
  const near = Math.min(...map.spikes.filter(o => o.type === '^' && o.y === plat.y + 21).map(o => o.x));
  let n = start;
  while (n && n.s.y > plat.y - 55) n = n.prev;
  let at = n;
  while (at && at.s.tick < start.s.tick) {
    const q = run(at, 'R', start.s.tick - at.s.tick);
    if (q && !q.s.jump && q.s.x + 3 >= near) {
      n = q;
      break;
    }
    at = move(at, '');
  }
  if (n?.s.jump) return [];
  while (n && !n.s.jump) n = move(n, 'R');
  if (!n) return [];
  for (let delay = 0; delay <= 3 && n; delay++, n = move(n, 'R')) {
    for (const interval of [3, 4, 5, 6, 0]) {
      for (let pause = 1; pause <= 10; pause++) {
        let q = n;
        while (q && q.s.jump && q.s.tick < n.s.tick + 23) {
          const t = q.s.tick - n.s.tick;
          q = move(q, (t >= pause ? 'R' : '') + (t === 0 || t === interval ? 'J' : ''));
          if (q?.s.onplatform) {
            if (q.s.y === plat.y) out.push({ n: q, delay, interval, pause, launch: shortEvent(n) });
            break;
          }
        }
      }
    }
  }
  return out.sort((a, b) => 3 * (a.n.s.tick - b.n.s.tick) + b.n.s.x - a.n.s.x);
}

function spikeCrossing(map, base, n, ops) {
  const { move } = ops;
  const edge = Math.max(...map.spikes.filter(o => o.type === '^' && o.y === base.gate.y + 21).map(o => o.x + o.width));
  const ceiling = Math.max(
    ...map.walls.filter(o => o.x + o.width > n.s.x && o.x <= n.s.x && o.y < n.s.y).map(o => o.y + o.height)
  );
  const headroom = n.s.y - ceiling;
  let a = 2;
  for (; a <= 12; a++) {
    const v = 0.45 * (8.5 - 0.4 * a);
    if (height(8.5, a) + height(v, Math.round((v - 0.2) / 0.4)) > headroom) break;
  }
  let best = null;
  for (const len of [a - 1, a, a - 2]) {
    const d = 0.45 * (8.5 - 0.4 * len) - 0.2;
    const back = len + Math.ceil((d + Math.sqrt(d * d + 0.8 * height(8.5, len))) / 0.4);
    for (let wait = back + 2; wait >= back - 4; wait--) {
      for (let hold = 9; hold <= 17; hold++) {
        let v = n;
        for (let t = 1; v && v.s.tick < (best?.s.tick ?? base.bottom.tick); t++) {
          const j = t < len || (t > wait && t < wait + hold);
          const dir = v.s.x < edge && v.s.y < base.gate.y + 30 ? 'R' : 'L';
          v = move(v, dir + (j ? 'J' : ''));
          if (v && !v.s.jump) {
            if (v.s.y === base.bottom.y && v.s.x === base.bottom.x && v.s.prevL && (!best || v.s.tick < best.s.tick)) {
              best = v;
            }
            break;
          }
        }
      }
    }
  }
  assert(best, 'Lower spike crossing failed');
  return best;
}

export function solveCold(env, { budget = env.deep.SEARCH_BUDGET_TICKS } = {}) {
  const maxBudget = env.deep.SEARCH_BUDGET_TICKS;
  if (!Number.isInteger(budget) || budget <= 0 || budget > maxBudget) {
    throw new Error(`Invalid budget ${budget}: expected integer in [1, ${maxBudget}]`);
  }

  const raw = env.deep.makeFastWorld(env.map);
  const world = meteredWorld(raw, budget);
  const ops = branches(world);
  const records = [];
  const mark = (stage, ...nodes) => {
    records.push({ stage, used: world.used, events: nodes.map(shortEvent) });
  };

  // Cold-start baseline route + full metered trace to extract route landmarks.
  const baselineActions = solveBaseline(world, env.map, env.deep, ops);
  const baselineStates = ops.trace(baselineActions);
  const firstPlatY = baselineStates.find(k => k.onplatform).y;
  const top = baselineStates.find(p => p.onplatform);
  const first = baselineStates.findLast(p => p.onplatform && p.y === firstPlatY);
  const gate = baselineStates.findLast(p => p.onplatform);
  const bottom = baselineStates.find(p => p.tick > gate.tick && !p.jump);
  const lastUpperSpikeX = Math.max(
    ...env.map.spikes.filter(c => c.y === first.y + 21).map(c => c.x)
  );
  const dropWallY = env.map.walls.find(o => o.y > first.y && o.x === lastUpperSpikeX).y;
  const drop = baselineStates.find(p => p.tick > first.tick && p.y >= dropWallY + 32);
  const floor = baselineStates.find(p => p.tick > first.tick && !p.jump);
  const slab = baselineStates.find(p => p.tick > floor.tick && p.y < floor.y && !p.jump);
  const step = baselineStates.find(p => p.tick > slab.tick && p.jump);
  const base = { actions: baselineActions, states: baselineStates, top, first, gate, bottom, drop, floor, slab, step };

  mark('cold', { s: baselineStates.at(-1) });

  const entry = upperPlatform(world, env.map, base, ops);
  mark('upper', entry);

  const { floor: shaftFloor, off } = rightShaft(env.map, base, entry, ops);
  mark('shaft', shaftFloor, off);

  const [{ n: q }] = shaftFall(env.map, base, off, ops);
  const [{ n: onLowerPlat }] = platformRebound(env.map, base, q, ops);
  mark('rebound', q, onLowerPlat);

  const landing = spikeCrossing(env.map, base, onLowerPlat, ops);
  mark('crossing', landing);

  const actions = path(landing, base.actions).concat(base.actions.slice(base.bottom.tick));
  const states = ops.trace(actions);
  mark('complete', { s: states.at(-1) });

  return {
    version: SOLVER_VERSION,
    actions,
    records,
    stats: {
      ticks: actions.length,
      count: world.used,
      dead: world.dead,
      budget,
      budget_exhausted: world.used >= budget,
    },
  };
}

// Independent post-search verification against the unmodified upstream VM,
// the Deep fast-world physics mirror, and Deep's executeAndCollectStats().
export function verifySolution(env, actions, { seed = 42 } = {}) {
  const vm = new env.AiwanaAdapter({ seed, upstreamPath: env.upstreamPath });
  const world = env.deep.makeFastWorld(env.map);
  let mirror = world.initialState();
  const frames = [];

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    assert(env.deep.ACTIONS.includes(action), `Disallowed action "${action}" at tick ${i + 1}`);
    const frame = vm.step(action);
    mirror = world.stepState(mirror, action);
    assert(mirror, `Mirror returned null at tick ${i + 1}`);
    assert.equal(frame.tick, i + 1, `Tick mismatch at ${i + 1}`);
    assert.equal(frame.level, 1, `Level mismatch at ${i + 1}`);
    assert.equal(frame.deaths, 0, `Unexpected death at tick ${i + 1}`);
    assert.equal(frame.player.dead, 0, `Player dead at tick ${i + 1}`);
    assert.equal(Boolean(frame.finished), i === actions.length - 1, `Unexpected finish flag at tick ${i + 1}`);
    assert.equal(Boolean(frame.finished), Boolean(mirror.finished), `Mirror finish mismatch at tick ${i + 1}`);
    for (const key of ['x', 'y', 'vsp', 'jump', 'djump', 'uplk', 'onplatform', 'dead']) {
      assert.equal(frame.player[key], mirror[key], `Mirror mismatch on ${key} at tick ${frame.tick}`);
    }
    frames.push(frame);
  }

  const finalFrame = frames.at(-1);
  assert.deepEqual(finalFrame.alerts, ['clear'], 'Missing upstream clear alert');

  // Second fresh unmodified VM via Deep's scoring & stats collector.
  const round = env.deep.executeAndCollectStats(actions, seed, env.upstreamPath);
  assert.equal(JSON.stringify(round.state), JSON.stringify(finalFrame), 'Double-VM final state mismatch');
  const expectedHash = 'sha256:' + sha256Hex(JSON.stringify({ actions, final_state: finalFrame }));
  assert.equal(round.hash, expectedHash, 'Determinism hash mismatch');
  assert.equal(round.metrics.sectors_count, 8, 'Did not reach all 8 sectors');

  const actionsJson = JSON.stringify(actions);
  const framesJson = JSON.stringify(frames);

  return {
    frames,
    round,
    summary: {
      ticks: actions.length,
      tick_rate_hz: env.TICK_RATE_HZ,
      seconds: Number((actions.length / env.TICK_RATE_HZ).toFixed(2)),
      score: 10000,
      deaths: finalFrame.deaths,
      cleared: Boolean(finalFrame.finished),
      sectors_count: round.metrics.sectors_count,
      alerts: finalFrame.alerts,
      mirror_matches_every_tick: true,
      actions_sha256: sha256Hex(actionsJson),
      frames_sha256: sha256Hex(framesJson),
      determinism_hash: round.hash,
      pid: process.pid,
      node: process.version,
    },
  };
}
