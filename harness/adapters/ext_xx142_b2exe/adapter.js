'use strict';

/**
 * Headless deterministic Node.js VM adapter for js13kGames/xx142-b2exe
 * Upstream: https://github.com/js13kGames/xx142-b2exe (MIT, Ben Clark & Salvatore Previti)
 * Pinned commit: e85923f5728742cd462c958a7b25f72ec385d7ca
 *
 * Loads the real upstream source files into a fresh Node.js vm context with
 * minimal DOM/Draw/Sounds/setTimeout stubs, executes the fixed-tick settings_tps
 * (20 Hz) simulation loop verbatim, and exposes the built-in Ghost replay history
 * and canonical SHA-256 state hashing.
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch5/xx142-b2exe';
const PINNED_COMMIT = 'e85923f5728742cd462c958a7b25f72ec385d7ca';
const PINNED_PREFIX = 'e85923f5';

const STATE_NAMES = {
  0: 'STATE_TITLE',
  1: 'STATE_FADEIN',
  2: 'STATE_PLAY',
  3: 'STATE_DEAD',
  4: 'STATE_FADEOUT',
  5: 'STATE_COMPLETE',
};

const ACTION_KEYS = {
  U: 'up',
  D: 'down',
  L: 'left',
  R: 'right',
  B: 'back',
};

const UPSTREAM_SCRIPTS = [
  'math.js',
  'settings.js',
  'levels.js',
  'vectors.js',
  'collision.js',
  'player.js',
  'ghost.js',
  'level.js',
  'game.js',
];

function verifyUpstreamCommit(upstreamDir) {
  const commit = execFileSync('git', ['-C', upstreamDir, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim();
  if (!commit.startsWith(PINNED_PREFIX)) {
    throw new Error(
      `Upstream commit mismatch in ${upstreamDir}: expected ${PINNED_COMMIT}, got ${commit}`
    );
  }
  return commit;
}

function roundNum(n) {
  const r = Number(Number(n).toFixed(6));
  return Object.is(r, -0) ? 0 : r;
}

function decodeActionToken(token) {
  if (!token || token === 'N') {
    return { buttons: [], anyKey: false };
  }
  if (token === 'S' || token === '*') {
    return { buttons: [], anyKey: true };
  }
  const buttons = [];
  for (const ch of token) {
    if (ACTION_KEYS[ch]) {
      buttons.push(ACTION_KEYS[ch]);
    } else if (ch !== 'N') {
      throw new Error(`Invalid action character '${ch}' in token '${token}'`);
    }
  }
  return { buttons, anyKey: false };
}

function createAdapter(options = {}) {
  const upstreamDir = options.upstreamDir || process.env.XX142_UPSTREAM_DIR || DEFAULT_UPSTREAM_DIR;
  const levelIndex = Number.isInteger(options.levelIndex) ? options.levelIndex : 0;
  const autoStart = options.autoStart !== false;
  const commitSha = verifyUpstreamCommit(upstreamDir);
  const srcDir = path.join(upstreamDir, 'src');

  let mathRandomCalls = 0;
  const soundEvents = { move: 0, switchDown: 0, switchUp: 0, death: 0, win: 0 };

  const instrumentedMath = Object.create(Math);
  instrumentedMath.random = () => {
    mathRandomCalls += 1;
    // xx142-b2exe simulation is completely RNG-free; fail loudly if unexpectedly called
    throw new Error('Unexpected Math.random() call in xx142-b2exe simulation');
  };

  const labelStub = { innerText: '', className: '' };
  const bodyStub = { className: '' };

  const sandbox = {
    console,
    Math: instrumentedMath,
    JSON,
    Object,
    Array,
    Number,
    String,
    Boolean,
    setTimeout: () => 0,
    clearTimeout: () => {},
    document: {
      body: bodyStub,
      getElementById: (id) => (id === 'L' ? labelStub : { innerText: '', className: '' }),
    },
    Sounds: {
      move: () => { soundEvents.move += 1; },
      switchDown: () => { soundEvents.switchDown += 1; },
      switchUp: () => { soundEvents.switchUp += 1; },
      death: () => { soundEvents.death += 1; },
      win: () => { soundEvents.win += 1; },
    },
    Draw: {
      scale: 1.5,
      accumulator: 0,
      resetCamera: () => {},
      setCamera: () => {},
      bg: () => {},
      level: () => {},
      player: () => {},
      ghost: () => {},
      timer: () => {},
      titleScreen: () => {},
      endScreen: () => {},
    },
  };

  const context = vm.createContext(sandbox);

  for (const filename of UPSTREAM_SCRIPTS) {
    const filePath = path.join(srcDir, filename);
    let code = fs.readFileSync(filePath, 'utf8');

    // In-memory read-only snapshot hook appended inside Game() closure
    if (filename === 'game.js') {
      const marker = '  this.loadLevel(currentLevel)';
      const hook = [
        '  this._tas_snapshot = () => ({',
        '    state,',
        '    currentLevel,',
        '    currentTick,',
        '    fadeTimer,',
        '    levelCompleted: !!level.completed,',
        '    levelLast: !!level.last,',
        '    player: {',
        '      x: player.position.x,',
        '      y: player.position.y,',
        '      vx: player.movementVector.x,',
        '      vy: player.movementVector.y,',
        '    },',
        '    ghosts: ghosts.map(g => ({',
        '      x: g.position.x,',
        '      y: g.position.y,',
        '      vx: g.movementVector.x,',
        '      vy: g.movementVector.y,',
        '      dead: !!g.dead,',
        '    })),',
        '    history: history.map(v => ({ x: v.x, y: v.y })),',
        '    doors: level.getLevel().doors.map(d => ({ name: d.name, open: !!d.open })),',
        '    switches: level.getLevel().switches.map(s => ({',
        '      uid: s.uid,',
        '      type: s.type,',
        '      pressed: s.pressed,',
        '      x: s.x,',
        '      y: s.y,',
        '      targets: s.targets,',
        '    })),',
        '    start: level.getLevel().start,',
        '    end: level.getLevel().end,',
        '  });',
        '  this._tas_get_ghost_histories = () => ghosts.length;',
        marker,
      ].join('\n');
      if (!code.includes(marker)) {
        throw new Error('Could not locate instrumentation anchor in src/game.js');
      }
      code = code.replace(marker, hook);
    }

    vm.runInContext(code, context, { filename: filePath });
  }

  vm.runInContext(
    `globalThis.__TAS__ = {
      game: new Game(levels),
      settings_tps,
      settings_timeToDie,
      settings_playerRadius,
      settings_switchRadius,
      settings_playerSpeed,
      settings_maxGhosts,
      numLevels: levels.length,
    };`,
    context
  );

  const tas = context.__TAS__;
  const game = tas.game;

  if (levelIndex !== 0) {
    game.loadLevel(levelIndex);
  }

  let totalTicks = 0;
  let levelsCompleted = 0;
  let maxGhostsActive = 0;
  let rewindsTriggered = 0;
  let prevState = game._tas_snapshot().state;
  const ghostHistoryLog = [];

  if (autoStart) {
    // Advance cleanly from STATE_TITLE -> STATE_FADEIN -> STATE_PLAY
    game.buttonDown('*');
    game.buttonUp('*');
    const fadeTicks = Math.round(tas.settings_tps * 1.0) + 1;
    for (let i = 0; i < fadeTicks; i++) {
      game.tick();
    }
    game.buttonDown('*');
    game.buttonUp('*');
    prevState = game._tas_snapshot().state;
    if (prevState !== 2) {
      throw new Error(`Expected STATE_PLAY (2) after autoStart, got ${prevState}`);
    }
  }

  function applyActionAndTick(token) {
    const before = game._tas_snapshot();
    const { buttons, anyKey } = decodeActionToken(token);
    game.buttonUp(); // clear all held keys cleanly for per-tick stateless encoding
    if (anyKey) {
      game.buttonDown('*');
      game.buttonUp('*');
    } else {
      for (const b of buttons) {
        game.buttonDown(b);
      }
    }

    game.tick();
    const after = game._tas_snapshot();
    totalTicks += 1;

    if (after.ghosts.length > maxGhostsActive) {
      maxGhostsActive = after.ghosts.length;
    }
    if (before.state !== 3 && after.state === 3) {
      rewindsTriggered += 1;
      ghostHistoryLog.push({
        level_id: before.currentLevel,
        loop_ticks: before.history.length,
        at_global_tick: totalTicks,
      });
    }
    if (!before.levelCompleted && after.levelCompleted) {
      levelsCompleted += 1;
    }

    prevState = after.state;
    return after;
  }

  function getSnapshot() {
    const s = game._tas_snapshot();
    return {
      state: s.state,
      state_name: STATE_NAMES[s.state] || `UNKNOWN_${s.state}`,
      current_level: s.currentLevel,
      current_tick: s.currentTick,
      total_ticks: totalTicks,
      fade_timer: roundNum(s.fadeTimer),
      level_completed: s.levelCompleted,
      level_last: s.levelLast,
      levels_completed: levelsCompleted,
      rewinds_triggered: rewindsTriggered,
      max_ghosts_active: maxGhostsActive,
      player: {
        x: roundNum(s.player.x),
        y: roundNum(s.player.y),
        vx: roundNum(s.player.vx),
        vy: roundNum(s.player.vy),
      },
      ghosts: s.ghosts.map((g) => ({
        x: roundNum(g.x),
        y: roundNum(g.y),
        vx: roundNum(g.vx),
        vy: roundNum(g.vy),
        dead: g.dead,
      })),
      history_len: s.history.length,
      doors: s.doors,
      switches: s.switches.map((sw) => ({
        uid: sw.uid,
        type: sw.type,
        pressed: sw.pressed,
      })),
      sound_events: { ...soundEvents },
      math_random_calls: mathRandomCalls,
    };
  }

  function computeCanonicalHash() {
    const s = game._tas_snapshot();
    const canonical = {
      commit_sha: commitSha,
      start_level: levelIndex,
      tick_rate_hz: tas.settings_tps,
      total_ticks: totalTicks,
      state: s.state,
      current_level: s.currentLevel,
      current_tick: s.currentTick,
      fade_timer: roundNum(s.fadeTimer),
      level_completed: s.levelCompleted,
      levels_completed: levelsCompleted,
      rewinds_triggered: rewindsTriggered,
      max_ghosts_active: maxGhostsActive,
      player: {
        x: roundNum(s.player.x),
        y: roundNum(s.player.y),
        vx: roundNum(s.player.vx),
        vy: roundNum(s.player.vy),
      },
      ghosts: s.ghosts.map((g) => ({
        x: roundNum(g.x),
        y: roundNum(g.y),
        vx: roundNum(g.vx),
        vy: roundNum(g.vy),
        dead: g.dead,
      })),
      history: s.history.map((v) => [roundNum(v.x), roundNum(v.y)]),
      doors: s.doors.map((d) => [d.name, d.open]),
      switches: s.switches.map((sw) => [sw.uid, sw.pressed]),
      math_random_calls: mathRandomCalls,
    };
    const digest = crypto
      .createHash('sha256')
      .update(JSON.stringify(canonical))
      .digest('hex');
    return `sha256:${digest}`;
  }

  return {
    commitSha,
    tickRateHz: tas.settings_tps,
    timeToDieSec: tas.settings_timeToDie,
    playerRadius: tas.settings_playerRadius,
    switchRadius: tas.settings_switchRadius,
    playerSpeed: tas.settings_playerSpeed,
    maxGhosts: tas.settings_maxGhosts,
    numLevels: tas.numLevels,
    step: applyActionAndTick,
    getSnapshot,
    getRawSnapshot: () => game._tas_snapshot(),
    getGhostHistoryLog: () => [...ghostHistoryLog],
    computeCanonicalHash,
  };
}

function replayActions(actions, options = {}) {
  const adapter = createAdapter(options);
  for (let i = 0; i < actions.length; i++) {
    adapter.step(actions[i]);
  }
  return {
    hash: adapter.computeCanonicalHash(),
    snapshot: adapter.getSnapshot(),
    ghostHistoryLog: adapter.getGhostHistoryLog(),
    commitSha: adapter.commitSha,
    tickRateHz: adapter.tickRateHz,
  };
}

module.exports = {
  DEFAULT_UPSTREAM_DIR,
  PINNED_COMMIT,
  STATE_NAMES,
  createAdapter,
  replayActions,
  verifyUpstreamCommit,
};
