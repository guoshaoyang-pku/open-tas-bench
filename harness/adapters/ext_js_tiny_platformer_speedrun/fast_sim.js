'use strict';
/**
 * Fast exact physics engine mirroring upstream/platformer.js bit-for-bit,
 * used exclusively for wide TAS beam search. All winning replays are verified
 * double-run through the unmodified read-only ext_js_tiny_platformer/adapter.js.
 */
const fs = require('fs');
const path = require('path');
const adapter = require('../ext_js_tiny_platformer/adapter');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const LEVEL_JSON_PATH = path.join(ROOT, 'harness', 'adapters', 'ext_js_tiny_platformer', 'upstream', 'level.json');

const TILE = 32;
const METER = TILE;
const MAP_TW = 64;
const MAP_TH = 48;
const STEP = 1 / 60;
const GRAVITY = 9.8 * 6;
const MAXDX = 15;
const MAXDY = 60;
const ACCEL = 1 / 2;
const FRICTION = 1 / 6;
const IMPULSE = 1500;

function bound(x, min, max) {
  return Math.max(min, Math.min(max, x));
}

function overlap(x1, y1, w1, h1, x2, y2, w2, h2) {
  return !(((x1 + w1 - 1) < x2) ||
           ((x2 + w2 - 1) < x1) ||
           ((y1 + h1 - 1) < y2) ||
           ((y2 + h2 - 1) < y1));
}

function setupEntity(obj) {
  const props = obj.properties || {};
  const maxdx = METER * (props.maxdx || MAXDX);
  return {
    x: obj.x,
    y: obj.y,
    dx: 0,
    dy: 0,
    ddx: 0,
    ddy: 0,
    gravity: METER * (props.gravity || GRAVITY),
    maxdx,
    maxdy: METER * (props.maxdy || MAXDY),
    impulse: METER * (props.impulse || IMPULSE),
    accel: maxdx / (props.accel || ACCEL),
    friction: maxdx / (props.friction || FRICTION),
    monster: obj.type === 'monster',
    player: obj.type === 'player',
    treasure: obj.type === 'treasure',
    left: Boolean(props.left),
    right: Boolean(props.right),
    jump: false,
    falling: false,
    jumping: false,
    dead: false,
    collected: false,
    killed: 0,
    startX: obj.x,
    startY: obj.y,
  };
}

function createFastEnv() {
  const map = JSON.parse(fs.readFileSync(LEVEL_JSON_PATH, 'utf8'));
  const cells = map.layers[0].data.slice();
  const objects = map.layers[1].objects;
  let player = null;
  const monsters = [];
  const treasure = [];
  for (const obj of objects) {
    const e = setupEntity(obj);
    if (obj.type === 'player') player = e;
    else if (obj.type === 'monster') monsters.push(e);
    else if (obj.type === 'treasure') treasure.push(e);
  }
  return { cells, player, monsters, treasure };
}

function updateEntity(e, cells, dt) {
  const wasleft = e.dx < 0;
  const wasright = e.dx > 0;
  const falling = e.falling;
  const friction = e.friction * (falling ? 0.5 : 1);
  const accel = e.accel * (falling ? 0.5 : 1);

  e.ddx = 0;
  e.ddy = e.gravity;

  if (e.left) e.ddx -= accel;
  else if (wasleft) e.ddx += friction;

  if (e.right) e.ddx += accel;
  else if (wasright) e.ddx -= friction;

  if (e.jump && !e.jumping && !falling) {
    e.ddy -= e.impulse;
    e.jumping = true;
  }

  e.x = e.x + (dt * e.dx);
  e.y = e.y + (dt * e.dy);
  e.dx = bound(e.dx + (dt * e.ddx), -e.maxdx, e.maxdx);
  e.dy = bound(e.dy + (dt * e.ddy), -e.maxdy, e.maxdy);

  if ((wasleft && (e.dx > 0)) || (wasright && (e.dx < 0))) {
    e.dx = 0;
  }

  const tx = Math.floor(e.x / TILE);
  const ty = Math.floor(e.y / TILE);
  const nx = e.x % TILE;
  const nyInit = e.y % TILE;
  let ny = nyInit;
  let cell = cells[tx + ty * MAP_TW];
  let cellright = cells[(tx + 1) + ty * MAP_TW];
  const celldown = cells[tx + (ty + 1) * MAP_TW];
  const celldiag = cells[(tx + 1) + (ty + 1) * MAP_TW];

  if (e.dy > 0) {
    if ((celldown && !cell) || (celldiag && !cellright && nx)) {
      e.y = ty * TILE;
      e.dy = 0;
      e.falling = false;
      e.jumping = false;
      ny = 0;
    }
  } else if (e.dy < 0) {
    if ((cell && !celldown) || (cellright && !celldiag && nx)) {
      e.y = (ty + 1) * TILE;
      e.dy = 0;
      cell = celldown;
      cellright = celldiag;
      ny = 0;
    }
  }

  if (e.dx > 0) {
    if ((cellright && !cell) || (celldiag && !celldown && ny)) {
      e.x = tx * TILE;
      e.dx = 0;
    }
  } else if (e.dx < 0) {
    if ((cell && !cellright) || (celldown && !celldiag && ny)) {
      e.x = (tx + 1) * TILE;
      e.dx = 0;
    }
  }

  if (e.monster) {
    if (e.left && (cell || !celldown)) {
      e.left = false;
      e.right = true;
    } else if (e.right && (cellright || !celldiag)) {
      e.right = false;
      e.left = true;
    }
  }

  e.falling = !(celldown || (nx && celldiag));
}

// Advance simulation by one tick with action code: 0=N,1=L,2=R,3=J,4=LJ,5=RJ
function stepState(state, cells, actionCode) {
  const p = state.p;
  p.left = (actionCode === 1 || actionCode === 4);
  p.right = (actionCode === 2 || actionCode === 5);
  p.jump = (actionCode === 3 || actionCode === 4 || actionCode === 5);

  updateEntity(p, cells, STEP);

  let died = false;
  const ms = state.m;
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i];
    if (!m.dead) {
      updateEntity(m, cells, STEP);
      if (overlap(p.x, p.y, TILE, TILE, m.x, m.y, TILE, TILE)) {
        if ((p.dy > 0) && (m.y - p.y > TILE / 2)) {
          m.dead = true;
          state.killed++;
        } else {
          died = true;
          return true;
        }
      }
    }
  }

  const ts = state.tCoords;
  for (let i = 0; i < ts.length; i++) {
    if (!((state.tMask >>> i) & 1)) {
      const tx = ts[i][0], ty = ts[i][1];
      if (overlap(p.x, p.y, TILE, TILE, tx, ty, TILE, TILE)) {
        state.tMask |= (1 << i);
        state.collected++;
      }
    }
  }
  state.tick++;
  return died;
}

function cloneState(s) {
  const ms = new Array(s.m.length);
  for (let i = 0; i < s.m.length; i++) {
    const m = s.m[i];
    ms[i] = {
      x: m.x, y: m.y, dx: m.dx, dy: m.dy, ddx: m.ddx, ddy: m.ddy,
      gravity: m.gravity, maxdx: m.maxdx, maxdy: m.maxdy, impulse: m.impulse,
      accel: m.accel, friction: m.friction, monster: true,
      left: m.left, right: m.right, jump: false,
      falling: m.falling, jumping: m.jumping, dead: m.dead,
    };
  }
  const p = s.p;
  return {
    tick: s.tick,
    collected: s.collected,
    killed: s.killed,
    tMask: s.tMask,
    tCoords: s.tCoords,
    p: {
      x: p.x, y: p.y, dx: p.dx, dy: p.dy, ddx: p.ddx, ddy: p.ddy,
      gravity: p.gravity, maxdx: p.maxdx, maxdy: p.maxdy, impulse: p.impulse,
      accel: p.accel, friction: p.friction, monster: false,
      left: p.left, right: p.right, jump: p.jump,
      falling: p.falling, jumping: p.jumping, dead: false,
    },
    m: ms,
  };
}

function makeInitialState(env) {
  return {
    tick: 0,
    collected: 0,
    killed: 0,
    tMask: 0,
    tCoords: env.treasure.map(t => [t.x, t.y]),
    p: {
      x: env.player.x, y: env.player.y, dx: 0, dy: 0, ddx: 0, ddy: 0,
      gravity: env.player.gravity, maxdx: env.player.maxdx, maxdy: env.player.maxdy,
      impulse: env.player.impulse, accel: env.player.accel, friction: env.player.friction,
      monster: false, left: false, right: false, jump: false,
      falling: false, jumping: false, dead: false,
    },
    m: env.monsters.map(m => ({
      x: m.x, y: m.y, dx: 0, dy: 0, ddx: 0, ddy: 0,
      gravity: m.gravity, maxdx: m.maxdx, maxdy: m.maxdy,
      impulse: m.impulse, accel: m.accel, friction: m.friction,
      monster: true, left: m.left, right: m.right, jump: false,
      falling: false, jumping: false, dead: false,
    })),
  };
}

const ACTION_STR = ['N', 'L', 'R', 'J', 'LJ', 'RJ'];
const STR_TO_CODE = { N: 0, L: 1, R: 2, J: 3, LJ: 4, RJ: 5 };

module.exports = {
  TILE, MAP_TW, MAP_TH, ACTION_STR, STR_TO_CODE,
  createFastEnv, makeInitialState, cloneState, stepState,
};
