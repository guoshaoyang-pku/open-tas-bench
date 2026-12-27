#!/usr/bin/env node
/**
 * Shared offline headless PuzzleScript replay driver for TASBench Harbor v1.0.
 *
 * Loads the vendored MIT PuzzleScript engine and demo scripts exclusively from
 * `harbor/runtime/vendor/puzzlescript/` (pinned to increpare/PuzzleScript commit
 * 8abf7da0ba8a5d183751933387fb23f2be890999) with zero external temp-dir or
 * network dependencies.
 *
 * Protocol: reads one JSON object on stdin:
 *   { "demo_file": "src/demo/...", "level_index": 0, "rng_seed": 42, "actions": [0, 1, ...] }
 * and emits one JSON line on stdout with deterministic SHA-256 hashes.
 */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VENDOR_ROOT = path.resolve(__dirname, 'vendor', 'puzzlescript');
const VENDOR_SRC = path.join(VENDOR_ROOT, 'src');

const MAX_ACTIONS = 50000;
const MAX_AGAIN_STEPS = 10000;

const ENGINE_FILES = [
  'js/storagewrapper.js',
  'js/bitvec.js',
  'js/level.js',
  'js/languageConstants.js',
  'js/globalVariables.js',
  'js/debug.js',
  'js/rng.js',
  'js/codemirror/stringstream.js',
  'js/colorhelpers.js',
  'js/colors.js',
  'js/engine.js',
  'js/parser.js',
  'js/compiler.js',
];

function installBrowserShims() {
  const storage = Object.create(null);
  globalThis.localStorage = {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null;
    },
    setItem(key, value) {
      storage[key] = String(value);
    },
    removeItem(key) {
      delete storage[key];
    },
  };
  globalThis.document = {
    URL: 'headless://puzzlescript',
    body: {
      classList: { contains() { return false; } },
      addEventListener() {},
      removeEventListener() {},
    },
    createElement() {
      return {
        style: {},
        innerHTML: '',
        textContent: '',
        getContext() { return null; },
      };
    },
    getElementById() { return null; },
  };
  globalThis.window = globalThis;
  globalThis.lastDownTarget = null;
  globalThis.canvas = null;
  globalThis.input = globalThis.document.createElement('TEXTAREA');
  // Headless font stub: engine.js only checks font.hasOwnProperty(char) when wrapping messages.
  globalThis.font = { hasOwnProperty() { return true; } };

  globalThis.canvasResize = () => {};
  globalThis.redraw = () => {};
  globalThis.forceRegenImages = () => {};
  globalThis.consolePrintFromRule = () => {};
  globalThis.consolePrint = () => {};
  globalThis.console_print_raw = () => {};
  globalThis.consoleError = () => {};
  globalThis.consoleCacheDump = () => {};
  globalThis.addToDebugTimeline = () => {};
  globalThis.killAudioButton = () => {};
  globalThis.showAudioButton = () => {};
  globalThis.regenSpriteImages = () => {};
  globalThis.jumpToLine = () => {};
  globalThis.printLevel = () => {};
  globalThis.playSound = () => {};
  globalThis.levelString = '';
  globalThis.inputString = '';
  globalThis.outputString = '';
  globalThis.editor = { getValue() { return globalThis.levelString; } };
  globalThis.UnitTestingThrow = (error) => { throw error; };
}

function loadEngine() {
  if (!fs.existsSync(VENDOR_SRC)) {
    throw new Error(`Vendored PuzzleScript source directory missing: ${VENDOR_SRC}`);
  }
  installBrowserShims();

  let allCode = '';
  for (const rel of ENGINE_FILES) {
    const fpath = path.join(VENDOR_SRC, rel);
    if (!fs.existsSync(fpath)) {
      throw new Error(`Missing vendored PuzzleScript engine file: ${rel}`);
    }
    allCode += `\n// ---- ${rel} ----\n${fs.readFileSync(fpath, 'utf8')}\n`;
  }
  allCode += `
if (typeof playSound === "function") playSound = () => {};
if (typeof tryPlayEndLevelSound === "function") tryPlayEndLevelSound = () => {};
if (typeof tryPlayStartLevelSound === "function") tryPlayStartLevelSound = () => {};
if (typeof playSounds === "function") playSounds = () => {};
globalThis.__psBridge = {
  getLevel: () => level,
  getWinning: () => winning,
  setWinning: (v) => { winning = v; },
  getAgaining: () => againing,
  setAgaining: (v) => { againing = v; },
  setUnitTesting: (v) => { unitTesting = v; },
  setLazyFunctionGeneration: (v) => { lazyFunctionGeneration = v; },
  getErrorCount: () => errorCount,
  getErrorStrings: () => errorStrings,
  resetErrors: () => {
    if (typeof resetParserErrorState === 'function') {
      resetParserErrorState();
    } else {
      errorStrings = [];
      errorCount = 0;
    }
  },
  compile: (cmd, src, seed) => compile(cmd, src, seed),
  processInput: (dir, dontDoWin, dontModify) => processInput(dir, dontDoWin, dontModify),
  checkWin: (dontDoWin) => checkWin(dontDoWin),
};
`;
  vm.runInThisContext(allCode, { filename: 'puzzlescript_vendored_headless.js' });

  globalThis.stripHTMLTags = (htmlStr) =>
    htmlStr
      .replace(/<\/?[a-zA-Z][^>]*>/g, '')
      .replace(/&(amp|lt|gt|quot|#39);/g, (_, entity) => (
        { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[entity]
      ))
      .trim();

  return globalThis.__psBridge;
}

function resolveDemoPath(demoFile) {
  if (typeof demoFile !== 'string' || !demoFile.trim()) {
    throw new Error('demo_file must be a non-empty relative path string');
  }
  const normalized = path.posix.normalize(demoFile.replace(/\\/g, '/'));
  if (normalized.startsWith('/') || normalized.startsWith('..') || normalized.includes('/../')) {
    throw new Error(`Illegal demo_file path traversal: ${demoFile}`);
  }
  const fullPath = path.resolve(VENDOR_ROOT, normalized);
  if (!fullPath.startsWith(VENDOR_ROOT + path.sep)) {
    throw new Error(`demo_file escapes vendor root: ${demoFile}`);
  }
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Vendored PuzzleScript script not found: ${normalized}`);
  }
  return fullPath;
}

function drainAgain(ps) {
  let steps = 0;
  while (ps.getAgaining()) {
    if (++steps > MAX_AGAIN_STEPS) {
      throw new Error(`Exceeded MAX_AGAIN_STEPS (${MAX_AGAIN_STEPS}) during PuzzleScript again-loop`);
    }
    ps.setAgaining(false);
    ps.processInput(-1, true, false);
  }
}

function isLevelWon(ps) {
  const prevWinning = ps.getWinning();
  ps.setWinning(false);
  const res = ps.checkWin(false);
  const won = Boolean(ps.getWinning() || res === true);
  ps.setWinning(prevWinning);
  return won;
}

function getStateKey(ps) {
  const objs = ps.getLevel().objects;
  return Buffer.from(objs.buffer, objs.byteOffset, objs.byteLength).toString('base64');
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function runReplay(req) {
  const demoPath = resolveDemoPath(req.demo_file);
  const levelIndex = req.level_index;
  if (!Number.isInteger(levelIndex) || levelIndex < 0) {
    throw new Error(`level_index must be a non-negative integer, got: ${levelIndex}`);
  }
  const seed = req.rng_seed;
  if (!Number.isInteger(seed)) {
    throw new Error(`rng_seed must be an integer, got: ${seed}`);
  }
  const actions = req.actions;
  if (!Array.isArray(actions)) {
    throw new Error('actions must be a JSON array');
  }
  if (actions.length > MAX_ACTIONS) {
    throw new Error(`actions length ${actions.length} exceeds limit ${MAX_ACTIONS}`);
  }
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (typeof a !== 'number' || !Number.isInteger(a) || a < 0 || a > 4) {
      throw new Error(`Invalid PuzzleScript action code at index ${i}: ${JSON.stringify(a)}`);
    }
  }

  const gameSource = fs.readFileSync(demoPath, 'utf8');
  const ps = loadEngine();
  ps.setUnitTesting(false);
  ps.setLazyFunctionGeneration(false);
  globalThis.levelString = gameSource;
  ps.resetErrors();
  ps.setWinning(false);
  ps.setAgaining(false);
  ps.compile(['loadLevel', levelIndex], gameSource, seed);
  if (ps.getErrorCount() > 0) {
    const msgs = ps.getErrorStrings().map(globalThis.stripHTMLTags).join(' | ');
    throw new Error(`PuzzleScript compile failed (${ps.getErrorCount()} errors): ${msgs}`);
  }
  drainAgain(ps);
  ps.setWinning(false);

  const hash = crypto.createHash('sha256');
  let won = isLevelWon(ps);
  let movesTaken = 0;

  hash.update(`init:${getStateKey(ps)}\n`);

  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    ps.setWinning(false);
    ps.processInput(a, true, false);
    drainAgain(ps);
    movesTaken++;
    const key = getStateKey(ps);
    hash.update(`${i}:${a}:${key}\n`);
    if (isLevelWon(ps)) {
      won = true;
      break;
    }
  }

  const finalStateKey = getStateKey(ps);
  const finalStateHash = `sha256:${sha256Hex(finalStateKey)}`;
  const determinismHash = `sha256:${hash.digest('hex')}`;
  const lev = ps.getLevel();

  return {
    ok: true,
    won,
    solved: won,
    final_score: won ? 1 : 0,
    frames_or_moves: movesTaken,
    determinism_hash: determinismHash,
    final_state_hash: finalStateHash,
    info: {
      width: lev.width,
      height: lev.height,
      level_index: levelIndex,
      demo_file: req.demo_file,
    },
  };
}

function main() {
  let raw = '';
  try {
    raw = fs.readFileSync(0, 'utf8');
    const req = JSON.parse(raw);
    const out = runReplay(req);
    process.stdout.write(`${JSON.stringify(out)}\n`);
  } catch (err) {
    process.stdout.write(`${JSON.stringify({ ok: false, error: String(err?.message || err) })}\n`);
    process.exitCode = 1;
  }
}

main();
