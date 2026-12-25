/**
 * Deterministic headless Node.js VM adapter for omicronrex/aiwana.html
 * (unmodified upstream single-file HTML/JS IWBTG engine).
 *
 * Fixed timestep: 50 Hz (upstream interval = 20 ms).
 * Strict isolation: reads upstream aiwana.html from /tmp/open-tas-iwanna-ext/aiwana.html/aiwana.html
 * without modifying any upstream source bytes.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import vm from "node:vm";

export const DEFAULT_UPSTREAM_PATH = "/tmp/open-tas-iwanna-ext/aiwana.html/aiwana.html";
export const UPSTREAM_REPO = "omicronrex/aiwana.html";
export const UPSTREAM_COMMIT_SHA = "50de84f318a2b137cb4b4c75445b36d9fa49cb68";
export const TICK_RATE_HZ = 50;

// Deterministic Mulberry32 PRNG (used only for cosmetic Blood particles in upstream).
function makeSeededRandom(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return function mulberry32() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function extractInlineScript(htmlSource) {
  const match = htmlSource.match(/<script[^>]*>([\s\S]*?)<\/script>/i);
  if (!match) {
    throw new Error("Could not locate inline <script> block in aiwana.html");
  }
  return match[1];
}

let cachedScript = null;
let cachedPath = null;

function getCompiledScript(upstreamPath) {
  if (cachedScript && cachedPath === upstreamPath) {
    return cachedScript;
  }
  const html = fs.readFileSync(upstreamPath, "utf8");
  const code = extractInlineScript(html);
  cachedScript = new vm.Script(code, { filename: "aiwana.html" });
  cachedPath = upstreamPath;
  return cachedScript;
}

function makeNoopCtx2d() {
  return {
    fillStyle: "#000000",
    fillRect() {},
    drawImage() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
  };
}

export class AiwanaAdapter {
  constructor(options = {}) {
    this.upstreamPath = options.upstreamPath || DEFAULT_UPSTREAM_PATH;
    this.seed = options.seed ?? 42;
    this.reset(this.seed);
  }

  reset(seed = this.seed) {
    this.seed = seed;
    this.alerts = [];
    this.ticks = 0;

    const listeners = { keydown: [], keyup: [] };
    const noopCtx2d = makeNoopCtx2d();
    const timerEl = { innerHTML: "" };
    const footerEl = { innerHTML: "" };
    const canvasEl = {
      width: 800,
      height: 608,
      getContext() {
        return noopCtx2d;
      },
    };

    const storageData = new Map();
    const localStorageStub = {
      get saved() { return storageData.get("saved"); },
      set saved(v) { storageData.set("saved", String(v)); },
      get level() { return storageData.get("level"); },
      set level(v) { storageData.set("level", String(v)); },
      get x() { return storageData.get("x"); },
      set x(v) { storageData.set("x", String(v)); },
      get y() { return storageData.get("y"); },
      set y(v) { storageData.set("y", String(v)); },
      get xscale() { return storageData.get("xscale"); },
      set xscale(v) { storageData.set("xscale", String(v)); },
      get deaths() { return storageData.get("deaths"); },
      set deaths(v) { storageData.set("deaths", String(v)); },
      get time() { return storageData.get("time"); },
      set time(v) { storageData.set("time", String(v)); },
    };

    const documentStub = {
      getElementById(id) {
        if (id === "canvas") return canvasEl;
        if (id === "timer") return timerEl;
        if (id === "footer") return footerEl;
        return null;
      },
      body: { appendChild() {} },
    };

    class ImageStub {
      constructor() {
        this.src = "";
      }
    }
    class AudioStub {
      constructor(src) {
        this.src = src || "";
        this.currentTime = 0;
      }
      play() {}
    }

    const windowStub = {
      addEventListener(type, fn) {
        if (!listeners[type]) listeners[type] = [];
        listeners[type].push(fn);
      },
      setInterval() { return 1; },
      clearInterval() {},
    };

    const navigatorStub = {
      getGamepads() { return []; },
    };

    // Deterministic Math wrapper overriding Math.random only.
    const rng = makeSeededRandom(seed);
    const mathProxy = Object.create(Math);
    mathProxy.random = rng;

    // Deterministic Date wrapper anchored at epoch 0.
    const fakeNow = () => this.ticks * 20;
    const DateStub = function () { return new Date(fakeNow()); };
    DateStub.now = fakeNow;

    const sandbox = {
      document: documentStub,
      window: windowStub,
      navigator: navigatorStub,
      localStorage: localStorageStub,
      Image: ImageStub,
      Audio: AudioStub,
      Math: mathProxy,
      Date: DateStub,
      alert: (msg) => { this.alerts.push(String(msg)); },
      setTimeout: () => 0,
      clearTimeout: () => {},
      console,
      parseFloat,
      parseInt,
    };

    this._listeners = listeners;
    this._heldKeys = new Set();
    this._context = vm.createContext(sandbox);
    this._sandbox = sandbox;

    const script = getCompiledScript(this.upstreamPath);
    script.runInContext(this._context);

    // Bypass title screen (level 0) deterministically into level 1.
    this._sandbox.startGame();
    // Ensure key state starts completely released.
    this._applyKeys([]);
    return this.getState();
  }

  _dispatchKey(type, key) {
    const ev = { key, defaultPrevented: false, preventDefault() {} };
    for (const fn of this._listeners[type] || []) {
      fn(ev);
    }
  }

  _applyKeys(desiredKeys) {
    const next = new Set(desiredKeys);
    for (const k of this._heldKeys) {
      if (!next.has(k)) {
        this._dispatchKey("keyup", k);
      }
    }
    for (const k of next) {
      if (!this._heldKeys.has(k)) {
        this._dispatchKey("keydown", k);
      }
    }
    this._heldKeys = next;
  }

  /**
   * Action encoding: array/object/bitmask/string.
   * Compact canonical action strings: "" (noop), "L", "R", "J", "Z", "LJ", "RJ", "LZ", "RZ", "JZ", "LJZ", "RJZ", or "RESET".
   */
  step(action) {
    const keys = [];
    if (typeof action === "string") {
      if (action.includes("L")) keys.push("ArrowLeft");
      if (action.includes("R")) keys.push("ArrowRight");
      if (action.includes("J")) keys.push("Shift");
      if (action.includes("Z")) keys.push("z");
      if (action === "RESET") keys.push("r");
    } else if (Array.isArray(action)) {
      for (const k of action) keys.push(k);
    } else if (action && typeof action === "object") {
      if (action.left) keys.push("ArrowLeft");
      if (action.right) keys.push("ArrowRight");
      if (action.jump) keys.push("Shift");
      if (action.shoot) keys.push("z");
      if (action.reset) keys.push("r");
    }

    this._applyKeys(keys);
    this._sandbox.systemUpdate();
    this.ticks += 1;
    return this.getState();
  }

  getState() {
    const s = this._sandbox;
    const p = s.player;
    const w = s.warp;
    return {
      tick: this.ticks,
      time: s.time,
      level: s.level,
      started: Boolean(s.started),
      finished: Boolean(s.finished),
      deaths: s.deaths,
      player: p
        ? {
            x: p.x,
            y: p.y,
            hsp: p.hsp,
            vsp: p.vsp,
            jump: p.jump,
            djump: p.djump,
            uplk: p.uplk,
            zlk: p.zlk,
            xscale: p.xscale,
            dead: p.dead,
            onplatform: p.onplatform,
          }
        : null,
      warp: w ? { x: w.x, y: w.y } : null,
      platforms: (s.platforms || []).map((pl) => ({ x: pl.x, y: pl.y, hsp: pl.hsp })),
      saves: (s.saves || []).map((sv) => ({ x: sv.x, y: sv.y, saved: sv.saved })),
      bulletsCount: (s.bullets || []).length,
      bloodCount: (s.blood || []).length,
      alerts: [...this.alerts],
    };
  }

  getHash() {
    const payload = JSON.stringify(this.getState());
    return "sha256:" + crypto.createHash("sha256").update(payload).digest("hex");
  }
}
