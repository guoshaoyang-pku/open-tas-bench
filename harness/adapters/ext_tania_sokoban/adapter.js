'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch4/sokoban';
const PINNED_SHA = '23ee71c46566506d85445130c78dfae2b6347792';
const GAME_ID = 'ext_tania_sokoban';
const LEVEL_ID = 'level-1';
const TICK_RATE_HZ = 0; // Turn-based / move-indexed

const ACTION_TO_DIR = {
  U: 'up',
  D: 'down',
  L: 'left',
  R: 'right',
};

const CELL_CHAR = {
  empty: '.',
  wall: '#',
  block: '$',
  success_block: '*',
  void: 'o',
  player: '@',
};

function stripEsmSyntax(source) {
  return source
    .replace(/^\s*import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^\s*export\s+default\s+Sokoban\s*;?\s*$/gm, '')
    .replace(/^\s*export\s+(?=(?:const|let|var|function|class)\b)/gm, '');
}

let cachedSources = null;
function loadUpstreamSources(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  if (cachedSources && cachedSources.dir === upstreamDir) {
    return cachedSources;
  }
  const constantsRaw = fs.readFileSync(path.join(upstreamDir, 'constants.js'), 'utf8');
  const utilsRaw = fs.readFileSync(path.join(upstreamDir, 'utils.js'), 'utf8');
  const sokobanRaw = fs.readFileSync(path.join(upstreamDir, 'Sokoban.js'), 'utf8');

  cachedSources = {
    dir: upstreamDir,
    constantsCode: stripEsmSyntax(constantsRaw),
    utilsCode: stripEsmSyntax(utilsRaw),
    sokobanCode: stripEsmSyntax(sokobanRaw),
  };
  return cachedSources;
}

function makeStubCanvas(onText) {
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    font: '',
    beginPath() {},
    rect() {},
    arc() {},
    fill() {},
    stroke() {},
    fillRect() {},
    fillText(text) {
      if (onText) onText(String(text));
    },
  };
  return {
    width: 0,
    height: 0,
    getContext() {
      return ctx;
    },
  };
}

function boardToLines(board) {
  return board.map((row) => row.map((c) => CELL_CHAR[c] || '?').join(''));
}

function boardKey(board) {
  return board.map((row) => row.map((c) => CELL_CHAR[c] || '?').join('')).join('|');
}

function createSokobanEnv({ upstreamDir = DEFAULT_UPSTREAM_DIR } = {}) {
  const { constantsCode, utilsCode, sokobanCode } = loadUpstreamSources(upstreamDir);

  let lastTexts = [];
  const canvas = makeStubCanvas((text) => lastTexts.push(text));
  const documentStub = {
    querySelector(selector) {
      if (selector === 'canvas') return canvas;
      return null;
    },
  };

  // Enforce zero RNG usage by throwing if Math.random is ever called
  const strictMath = Object.create(Math);
  strictMath.random = () => {
    throw new Error('Unexpected Math.random() call in deterministic Sokoban adapter');
  };

  const sandbox = {
    document: documentStub,
    Math: strictMath,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    console,
  };

  const context = vm.createContext(sandbox);
  vm.runInContext(constantsCode, context, { filename: 'constants.js' });
  vm.runInContext(utilsCode, context, { filename: 'utils.js' });
  vm.runInContext(sokobanCode, context, { filename: 'Sokoban.js' });
  vm.runInContext(
    `
    globalThis.__game = new Sokoban({ level: 1 });
    globalThis.__game.render({ restart: true });
    `,
    context
  );

  let moves = 0;
  let pushes = 0;
  let win = false;

  function checkWinRendered() {
    lastTexts = [];
    vm.runInContext('globalThis.__game.render();', context);
    win = lastTexts.some((t) => t.includes('A Winner is You!'));
    return win;
  }

  function getRawBoard() {
    return vm.runInContext('JSON.parse(JSON.stringify(globalThis.__game.board))', context);
  }

  function getPlayerCoords() {
    return vm.runInContext(
      '(() => { const p = globalThis.__game.findPlayerCoords(); return { x: p.x, y: p.y }; })()',
      context
    );
  }

  function countCells(cellType) {
    return vm.runInContext(
      `globalThis.__game.board.reduce((acc, r) => acc + r.filter((c) => c === '${cellType}').length, 0)`,
      context
    );
  }

  function step(actionToken) {
    const dir = ACTION_TO_DIR[actionToken];
    if (!dir) {
      throw new Error(`Invalid action token: ${actionToken}`);
    }
    const prevKey = boardKey(getRawBoard());
    const prevPlayer = getPlayerCoords();

    vm.runInContext(
      `globalThis.__game.move(globalThis.__game.findPlayerCoords(), '${dir}');`,
      context
    );

    const nextBoard = getRawBoard();
    const nextKey = boardKey(nextBoard);
    const nextPlayer = getPlayerCoords();
    moves += 1;

    // Detect if at least one block moved (push): player moved AND pushed cell changed
    if (nextPlayer.x !== prevPlayer.x || nextPlayer.y !== prevPlayer.y) {
      const dx = nextPlayer.x - prevPlayer.x;
      const dy = nextPlayer.y - prevPlayer.y;
      const aheadX = nextPlayer.x + dx;
      const aheadY = nextPlayer.y + dy;
      const prevBoardRows = prevKey.split('|');
      const prevAtNewPlayer = prevBoardRows[nextPlayer.y][nextPlayer.x];
      if (prevAtNewPlayer === '$' || prevAtNewPlayer === '*') {
        pushes += 1;
      }
      void aheadX;
      void aheadY;
    }

    checkWinRendered();
    return {
      changed: nextKey !== prevKey,
      win,
    };
  }

  function getMetrics() {
    const board = getRawBoard();
    const lines = boardToLines(board);
    const player = getPlayerCoords();
    const successBlocks = countCells('success_block');
    const looseBlocks = countCells('block');
    const voidCells = countCells('void');
    return {
      win,
      moves,
      pushes,
      success_blocks: successBlocks,
      loose_blocks: looseBlocks,
      void_cells: voidCells,
      player,
      board: lines,
    };
  }

  function computeHash(actionList) {
    const m = getMetrics();
    const payload = {
      game_id: GAME_ID,
      commit_sha: PINNED_SHA,
      level_id: LEVEL_ID,
      win: m.win,
      moves: m.moves,
      pushes: m.pushes,
      success_blocks: m.success_blocks,
      void_cells: m.void_cells,
      player: m.player,
      board: m.board,
      actions: actionList,
    };
    return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  function getLevelOneMap() {
    return vm.runInContext('JSON.parse(JSON.stringify(levelOneMap))', context);
  }

  return {
    step,
    getRawBoard,
    getLevelOneMap,
    getPlayerCoords,
    getMetrics,
    computeHash,
    isWin: () => win,
    getMoves: () => moves,
    getPushes: () => pushes,
  };
}

module.exports = {
  DEFAULT_UPSTREAM_DIR,
  PINNED_SHA,
  GAME_ID,
  LEVEL_ID,
  TICK_RATE_HZ,
  ACTION_TO_DIR,
  CELL_CHAR,
  boardKey,
  boardToLines,
  createSokobanEnv,
};
