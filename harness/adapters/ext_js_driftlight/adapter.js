'use strict';
const crypto = require('crypto');
const path = require('path');

const DEFAULT_SIM_PATH = process.env.DRIFTLIGHT_SIM_PATH
  || '/tmp/open-tas-ext-batch22/driftlight/src/sim.js';
const COMMIT_SHA = '01b4e8ed3918797b2dc90cc67e5f35b9c6d12e4e';
const GAME_ID = 'ext_js_driftlight';
const TICK_RATE_HZ = 120;

// 6-bit hardware-legal keyboard mask:
// bit0=L(1), bit1=R(2), bit2=U(4), bit3=D(8), bit4=Jump(16), bit5=Dash(32)
// Rising edges (jumpPressed, dashPressed) are derived from previous tick mask.
const B_L = 1, B_R = 2, B_U = 4, B_D = 8, B_J = 16, B_K = 32;

function loadSim(simPath = DEFAULT_SIM_PATH) {
  return require(path.resolve(simPath));
}

function decodeMask(mask, prevMask) {
  const j = (mask & B_J) !== 0;
  const k = (mask & B_K) !== 0;
  const pj = (prevMask & B_J) !== 0;
  const pk = (prevMask & B_K) !== 0;
  return {
    left: (mask & B_L) !== 0,
    right: (mask & B_R) !== 0,
    up: (mask & B_U) !== 0,
    down: (mask & B_D) !== 0,
    jump: j,
    dash: k,
    jumpPressed: j && !pj,
    dashPressed: k && !pk,
  };
}

function formatMask(mask) {
  if (mask === 0) return '.';
  let s = '';
  if (mask & B_L) s += 'L';
  if (mask & B_R) s += 'R';
  if (mask & B_U) s += 'U';
  if (mask & B_D) s += 'D';
  if (mask & B_J) s += 'J';
  if (mask & B_K) s += 'K';
  return s;
}

function parseAction(a) {
  if (typeof a === 'number') return a & 63;
  if (typeof a === 'string') {
    if (a === '.' || a === '') return 0;
    let m = 0;
    if (a.includes('L')) m |= B_L;
    if (a.includes('R')) m |= B_R;
    if (a.includes('U')) m |= B_U;
    if (a.includes('D')) m |= B_D;
    if (a.includes('J')) m |= B_J;
    if (a.includes('K')) m |= B_K;
    return m;
  }
  throw new Error('Invalid action: ' + JSON.stringify(a));
}

function stateSummary(s) {
  const p = s.player;
  return {
    levelIndex: s.levelIndex,
    complete: s.complete,
    deaths: s.deaths,
    time: Number(s.time.toFixed(6)),
    simTimeTicks: Math.round(s.time / (1 / TICK_RATE_HZ)),
    gemsGot: s.gemsGot,
    gemsTotal: s.gems.length,
    x: Number(p.x.toFixed(6)),
    y: Number(p.y.toFixed(6)),
    vx: Number(p.vx.toFixed(6)),
    vy: Number(p.vy.toFixed(6)),
    onGround: p.onGround,
    canDash: p.canDash,
    dead: p.dead,
  };
}

function replay(levelIndex, actions, simPath = DEFAULT_SIM_PATH) {
  const Sim = loadSim(simPath);
  const s = Sim.createState(levelIndex);
  let prev = 0;
  let ticks = 0;
  let freezeTicks = 0;
  for (let i = 0; i < actions.length; i++) {
    const mask = parseAction(actions[i]);
    const wasFreeze = s.freeze > 0;
    Sim.step(s, decodeMask(mask, prev));
    s.events.length = 0;
    ticks++;
    if (wasFreeze) freezeTicks++;
    prev = mask;
    if (s.complete) break;
  }
  const summary = {
    ...stateSummary(s),
    wallTicks: ticks,
    freezeTicks,
  };
  const hashPayload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_index: levelIndex,
    wall_ticks: ticks,
    actions: actions.slice(0, ticks).map(parseAction),
    summary,
  });
  const hash = 'sha256:' + crypto.createHash('sha256').update(hashPayload).digest('hex');
  return { summary, hash, usedTicks: ticks, state: s };
}

function verifyDoubleRun(levelIndex, actions, simPath = DEFAULT_SIM_PATH) {
  const r1 = replay(levelIndex, actions, simPath);
  const r2 = replay(levelIndex, actions, simPath);
  if (r1.hash !== r2.hash) {
    throw new Error(`Determinism failure on level ${levelIndex}: ${r1.hash} !== ${r2.hash}`);
  }
  return r1;
}

function baselineActionsForLevel(sol, levelIndex) {
  const seq = sol.solutions[String(levelIndex)];
  const out = [];
  for (let mi = 0; mi < seq.length; mi++) {
    const a = sol.actions[seq[mi]] || { x: 0 };
    for (let t = 0; t < sol.macro; t++) {
      let m = 0;
      if (a.x < 0) m |= B_L;
      else if (a.x > 0) m |= B_R;
      if (a.y < 0) m |= B_U;
      if (a.y > 0 && a.dash) m |= B_D;
      if (a.jump === 1 || a.jump === 2) m |= B_J;
      if (a.dash) m |= B_K;
      out.push(m);
    }
  }
  return out;
}

module.exports = {
  GAME_ID,
  COMMIT_SHA,
  TICK_RATE_HZ,
  DEFAULT_SIM_PATH,
  B_L, B_R, B_U, B_D, B_J, B_K,
  loadSim,
  decodeMask,
  formatMask,
  parseAction,
  replay,
  verifyDoubleRun,
  baselineActionsForLevel,
  stateSummary,
};
