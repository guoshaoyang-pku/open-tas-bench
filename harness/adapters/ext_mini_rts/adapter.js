"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const DEFAULT_REPO_PATH = "/tmp/open-tas-ext-batch11/mini-rts";
const COMMIT_SHA = "321e970832c4ecce8cc477b2dd4115ebb2d04415";
const TICK_HZ = 60;
const DT_MS = 1000 / TICK_HZ;
const DEFAULT_MAX_TICKS = 36000; // 10-minute matchMs (600s) at 60 Hz
const INITIAL_ENEMY_HALL_HP = 1500 * 3; // 3 enemy Town Halls (seats 1, 2, 3)

function mulberry32(seed) {
  let a = (Number(seed) >>> 0);
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas2DStub() {
  const noop = () => {};
  return {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "butt",
    globalAlpha: 1,
    font: "12px sans-serif",
    textAlign: "left",
    setTransform: noop,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    fill: noop,
    stroke: noop,
    fillText: noop,
    strokeText: noop,
    drawImage: noop,
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    clip: noop,
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    createRadialGradient: () => ({ addColorStop: noop }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createPattern: () => ({}),
    measureText: (s) => ({ width: String(s || "").length * 7 }),
  };
}

function makeElementStub(id = "") {
  const el = {
    id,
    tagName: "DIV",
    width: 1280,
    height: 720,
    hidden: false,
    disabled: false,
    textContent: "",
    innerHTML: "",
    className: "",
    style: {},
    dataset: {},
    children: [],
    onclick: null,
    _ctx: null,
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    remove() {},
    addEventListener() {},
    removeEventListener() {},
    setPointerCapture() {},
    releasePointerCapture() {},
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 1280, height: 720, right: 1280, bottom: 720 };
    },
    getContext(kind) {
      if (kind === "2d") {
        if (!this._ctx) this._ctx = makeCanvas2DStub();
        return this._ctx;
      }
      return null;
    },
  };
  return el;
}

function extractMainScript(html) {
  const re = /<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi;
  let match;
  let best = "";
  while ((match = re.exec(html)) !== null) {
    const body = match[1] || "";
    if (body.length > best.length) best = body;
  }
  if (!best) {
    throw new Error("Could not find inline <script> block in mini-rts/index.html");
  }
  return best;
}

function canonicalHash(obj) {
  return "sha256:" + crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex");
}

async function createEnv({ seed = 42, maxTicks = DEFAULT_MAX_TICKS, repoPath = DEFAULT_REPO_PATH } = {}) {
  const indexPath = path.join(repoPath, "index.html");
  const html = fs.readFileSync(indexPath, "utf8");
  const scriptSource = extractMainScript(html);

  const rng = mulberry32(seed);
  const seededMath = Object.create(Math);
  seededMath.random = rng;

  // Fixed deterministic virtual clock starting at a clean epoch
  let nowMs = 1700000000000;
  let perfMs = 0;
  let tick = 0;

  const microtaskQueue = [];
  const flushMicrotasks = () => {
    let guard = 0;
    while (microtaskQueue.length > 0) {
      if (++guard > 10000) throw new Error("Microtask queue overflow");
      const fn = microtaskQueue.shift();
      fn();
    }
  };

  let nextRafId = 1;
  const rafQueue = new Map();
  const requestAnimationFrame = (cb) => {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    return id;
  };
  const cancelAnimationFrame = (id) => {
    rafQueue.delete(id);
  };

  const elements = new Map();
  const getElement = (id) => {
    if (!elements.has(id)) elements.set(id, makeElementStub(id));
    return elements.get(id);
  };

  const canvasEl = getElement("game");
  canvasEl.tagName = "CANVAS";

  const doc = {
    getElementById: (id) => getElement(id),
    createElement: (tag) => {
      const el = makeElementStub("");
      el.tagName = String(tag || "DIV").toUpperCase();
      return el;
    },
    addEventListener() {},
    removeEventListener() {},
  };

  const localStorageStub = {
    getItem: () => null,
    setItem() {},
    removeItem() {},
  };

  const win = {
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    location: { search: "" },
    localStorage: localStorageStub,
    document: doc,
    Math: seededMath,
    performance: { now: () => perfMs },
    Date: class MockDate extends Date {
      constructor(...args) {
        if (args.length === 0) super(Math.floor(nowMs));
        else super(...args);
      }
      static now() {
        return Math.floor(nowMs);
      }
    },
    requestAnimationFrame,
    cancelAnimationFrame,
    queueMicrotask: (fn) => microtaskQueue.push(fn),
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    URLSearchParams,
    console: { log() {}, warn() {}, error() {}, info() {} },
  };
  win.window = win;
  win.globalThis = win;
  win.self = win;

  const context = vm.createContext(win);
  // Expose top-level lexical bindings via helper accessor injected after upstream code
  const instrumented =
    scriptSource +
    `\n;globalThis.__RTS_HOOK__ = {
      get host() { return host; },
      get match() { return match(); },
      get CONFIG() { return CONFIG; },
      get UNITS() { return UNITS; },
      get BUILDS() { return BUILDS; },
      get RES() { return RES; },
      get BASES() { return BASES; },
      get MID() { return MID; },
      get MS() { return MS; },
      get S() { return S; },
      get net() { return net; },
      mySeat() { return mySeat(); },
      unitsOf(k) { return unitsOf(k); },
      baseOf(k) { return baseOf(k); },
      canPay(f, o) { return canPay(f, o); },
      canPlace(k, t, x, y) { return canPlace(k, t, x, y, host.f, host.amt); },
      nearestNode(kind, u) { return nearestNode(kind, u); },
      supply(f) { return supply(f); },
      isDone(b) { return isDone(b); },
      strength(f) { return strength(f); },
      enqueueCmd(cmd) { host.cmds.push([net.sessionId, cmd]); },
    };`;

  vm.runInContext(instrumented, context, { filename: "mini-rts/index.html" });
  // Drain native Promise microtasks so async start() finishes `net = await connect()`
  for (let i = 0; i < 5; i++) await Promise.resolve();
  flushMicrotasks();
  for (let i = 0; i < 5; i++) await Promise.resolve();
  flushMicrotasks();

  const hook = context.__RTS_HOOK__;

  function runRafFrame() {
    const callbacks = Array.from(rafQueue.values());
    rafQueue.clear();
    for (const cb of callbacks) cb(perfMs);
    flushMicrotasks();
  }

  // Bootstrap frame 0 so match() and host.f are initialized immediately
  runRafFrame();
  // One more tick ensures fixSeats seats "local" into seat 0
  perfMs += DT_MS;
  nowMs += DT_MS;
  runRafFrame();

  function getSnapshot() {
    const m = hook.match;
    const f0 = hook.host.f[0] || { g: 0, w: 0, kills: 0, u: [], b: [] };
    const seats = (m && m.seats) || [];
    const aliveSeats = seats
      .map((s, k) => (s.out ? -1 : k))
      .filter((k) => k >= 0);
    const enemySeatsAlive = aliveSeats.filter((k) => k !== 0);

    const playerHall = f0.b.find((b) => b.t === 0);
    const playerHallHp = playerHall ? Math.max(0, Math.round(playerHall.hp)) : 0;

    let enemyHallsHp = 0;
    let enemyUnitsCount = 0;
    let enemyBuildingsCount = 0;
    const enemyHalls = [];
    for (let k = 1; k < 4; k++) {
      const fk = hook.host.f[k];
      if (!fk) continue;
      enemyUnitsCount += fk.u.length;
      enemyBuildingsCount += fk.b.length;
      const eh = fk.b.find((b) => b.t === 0);
      const hp = eh ? Math.max(0, Math.round(eh.hp)) : 0;
      enemyHallsHp += hp;
      enemyHalls.push({ seat: k, hp, x: eh ? eh.x : hook.BASES[k][0], y: eh ? eh.y : hook.BASES[k][1], out: !!seats[k]?.out });
    }

    const totalEnemyHallDamage = Math.max(0, INITIAL_ENEMY_HALL_HP - enemyHallsHp);
    const playerAlive = playerHallHp > 0 && !(seats[0]?.out);
    const fullVictory =
      !!m &&
      m.ph === "over" &&
      m.win === 0 &&
      playerAlive &&
      enemySeatsAlive.length === 0;
    const timeLimitOver = !!m && m.ph === "over" && enemySeatsAlive.length > 0 && playerAlive;

    let endReason = "running";
    if (fullVictory) endReason = "full_victory";
    else if (!playerAlive) endReason = "player_base_destroyed";
    else if (timeLimitOver) endReason = m.win === 0 ? "time_limit_win" : "time_limit_loss";
    else if (tick >= maxTicks) endReason = "max_ticks";

    const workers = f0.u.filter((u) => u.t === 0).length;
    const spearmen = f0.u.filter((u) => u.t === 1).length;
    const archers = f0.u.filter((u) => u.t === 2).length;
    const riders = f0.u.filter((u) => u.t === 3).length;
    const army = f0.u.length - workers;
    const barracks = f0.b.filter((b) => b.t === 1).length;
    const towers = f0.b.filter((b) => b.t === 2).length;

    const score = f0.kills * 100 + totalEnemyHallDamage;

    return {
      tick,
      time_s: Number((tick / TICK_HZ).toFixed(2)),
      match_phase: m ? m.ph : "init",
      winner: m ? m.win : -1,
      player_seat: hook.mySeat(),
      alive_seats: aliveSeats,
      enemy_bases_left: enemySeatsAlive.length,
      player_hall_hp: playerHallHp,
      enemy_halls_hp: enemyHallsHp,
      enemy_hall_damage: totalEnemyHallDamage,
      enemy_halls: enemyHalls,
      gold: Math.floor(f0.g),
      wood: Math.floor(f0.w),
      kills: f0.kills,
      units_total: f0.u.length,
      workers,
      army,
      spearmen,
      archers,
      riders,
      buildings_total: f0.b.length,
      barracks,
      towers,
      enemy_units: enemyUnitsCount,
      enemy_buildings: enemyBuildingsCount,
      solved: fullVictory,
      end_reason: endReason,
      score,
    };
  }

  function getDeterministicHashPayload() {
    const fStates = hook.host.f.map((f, k) => ({
      k,
      g: Math.round(f.g * 100),
      w: Math.round(f.w * 100),
      kills: f.kills,
      u: f.u.map((u) => [u.id, u.t, Math.round(u.x * 10), Math.round(u.y * 10), Math.round(u.hp * 10), u.ord, u.cr]),
      b: f.b.map((b) => [b.id, b.t, b.x, b.y, Math.round(b.hp * 10), Math.round(b.bp * 10), b.q]),
    }));
    const m = hook.match;
    return {
      commit: COMMIT_SHA,
      seed,
      tick,
      ph: m ? m.ph : null,
      win: m ? m.win : -1,
      seats_out: m ? m.seats.map((s) => s.out) : [],
      res: hook.host.amt,
      f: fStates,
    };
  }

  function step(action = null) {
    if (action) {
      const cmds = Array.isArray(action) ? action : [action];
      for (const c of cmds) {
        if (c && c.k && c.k !== "noop") {
          hook.enqueueCmd(c);
        }
      }
    }
    tick += 1;
    perfMs += DT_MS;
    nowMs += DT_MS;
    runRafFrame();
    return getSnapshot();
  }

  return {
    hook,
    step,
    getSnapshot,
    getDeterminismHash: () => canonicalHash(getDeterministicHashPayload()),
    isDone: () => {
      const s = getSnapshot();
      return s.end_reason !== "running";
    },
    tickHz: TICK_HZ,
    commitSha: COMMIT_SHA,
    maxTicks,
  };
}

module.exports = {
  DEFAULT_REPO_PATH,
  COMMIT_SHA,
  TICK_HZ,
  DEFAULT_MAX_TICKS,
  INITIAL_ENEMY_HALL_HP,
  createEnv,
  canonicalHash,
};
