// Pure TRUE-TAS headless adapter for qn5530/phoenix-infinity (exact upstream game.js, unmodified).
// Fixed 60 Hz simulation using Node vm with minimal DOM/Canvas/Audio/rAF stubs.
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const UPSTREAM_REPO = "https://github.com/qn5530/phoenix-infinity";
export const UPSTREAM_SHA = "6281cb7151554383d9937f828d4324df8c566297";
export const UPSTREAM_LICENSE = "MIT";
export const TICK_RATE_HZ = 60;
export const WORLD_W = 384;
export const WORLD_H = 256;

// Per-tick bitmask input encoding
export const BTN = Object.freeze({
  LEFT: 1 << 0,   // 1
  RIGHT: 1 << 1,  // 2
  UP: 1 << 2,     // 4
  DOWN: 1 << 3,   // 8
  FIRE: 1 << 4,   // 16
  FOCUS: 1 << 5,  // 32
  BOMB: 1 << 6,   // 64  (edge-triggered)
  HYPER: 1 << 7,  // 128 (edge-triggered)
  ENTER: 1 << 8,  // 256 (edge-triggered)
  CLEAR: 1 << 9,  // 512 (edge-triggered)
});

function resolveGameJsPath(customPath) {
  const candidates = [
    customPath,
    process.env.PHOENIX_GAME_JS,
    path.join(__dirname, "vendor", "game.js"),
    "/tmp/open-tas-ext-batch25/phoenix-infinity/phoenix-infinity-main/game.js",
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error("Could not locate upstream phoenix-infinity game.js");
}

function makeMulberry32(initialSeed) {
  let s = initialSeed | 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCtxStub() {
  const grad = { addColorStop() {} };
  const imgData = { data: new Uint8ClampedArray(96 * 64 * 4), width: 96, height: 64 };
  return {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    imageSmoothingEnabled: false,
    shadowColor: "#000",
    shadowBlur: 0,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    save() {},
    restore() {},
    setTransform() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    fill() {},
    stroke() {},
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    drawImage() {},
    fillText() {},
    setLineDash() {},
    createLinearGradient() { return grad; },
    createRadialGradient() { return grad; },
    getImageData(_x, _y, w, h) {
      if (imgData.width !== w || imgData.height !== h) {
        return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
      }
      return imgData;
    },
    putImageData() {},
  };
}

function makeElementStub(id = "") {
  const el = {
    id,
    width: 960,
    height: 640,
    offsetWidth: 560,
    offsetHeight: 760,
    offsetLeft: 0,
    offsetTop: 0,
    textContent: "",
    innerHTML: "",
    style: { setProperty() {}, transform: "", opacity: 0, display: "" },
    dataset: {},
    classList: { add() {}, remove() {}, contains() { return false; } },
    addEventListener() {},
    appendChild() {},
    className: "",
    title: "",
    onclick: null,
    onpointerdown: null,
    onpointerup: null,
    onpointercancel: null,
    setPointerCapture() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 960, height: 640 }; },
    querySelector() { return makeElementStub(); },
    querySelectorAll() { return []; },
    getContext() { return makeCtxStub(); },
  };
  return el;
}

export class PhoenixAdapter {
  constructor(opts = {}) {
    this.gameJsPath = resolveGameJsPath(opts.gameJsPath);
    this.gameJsSource = fs.readFileSync(this.gameJsPath, "utf8");
    this.seed = 0;
    this.prevMask = 0;
    this.ctx = null;
    this.totalHitsTaken = 0;
    this.totalDeaths = 0;
    this.levelsCleared = 0;
    this.wavesCleared = 0;
    this._lastHp = 0;
    this._lastLevel = 0;
    this._lastWave = 0;
    this._lastState = "title";
  }

  _buildContext(rngSeed) {
    const seededMath = Object.create(Math);
    const prng = makeMulberry32((rngSeed ^ 0x9e3779b9) | 0);
    seededMath.random = prng;

    const elements = new Map();
    const getEl = (id) => {
      if (!elements.has(id)) elements.set(id, makeElementStub(id));
      return elements.get(id);
    };

    const documentStub = {
      body: { dataset: {} },
      documentElement: { style: { setProperty() {} } },
      getElementById: getEl,
      createElement: () => makeElementStub(),
      addEventListener() {},
    };

    const storage = new Map();
    const localStorageStub = {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    };

    const sandbox = {
      Math: seededMath,
      console,
      Object,
      Array,
      String,
      Number,
      Boolean,
      Set,
      Map,
      Error,
      RegExp,
      JSON,
      isFinite,
      parseInt,
      parseFloat,
      Uint8Array,
      Uint8ClampedArray,
      ArrayBuffer,
      DataView,
      URLSearchParams,
      btoa: (s) => Buffer.from(s, "binary").toString("base64"),
      document: documentStub,
      localStorage: localStorageStub,
      innerWidth: 1280,
      innerHeight: 800,
      location: { search: "", pathname: "/" },
      addEventListener() {},
      requestAnimationFrame() { return 0; }, // manual fixed-dt stepping only
      performance: { now: () => 0 },
      AudioContext: undefined,
      OfflineAudioContext: undefined,
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;

    vm.createContext(sandbox);
    vm.runInContext(this.gameJsSource, sandbox, { filename: "game.js" });

    // Expose a small accessor bridge inside the same vm context so we can read/write let-bindings (seed, EID)
    vm.runInContext(`
      globalThis.__TAS__ = {
        getSeed: () => seed,
        setSeed: (s) => { seed = s | 0; },
        getEID: () => EID,
        setEID: (v) => { EID = v | 0; },
        getG: () => G,
        getI: () => I,
        getT: () => T,
        getERAS: () => ERAS,
        getLEVELS: () => LEVELS,
        getWEAPONS: () => WEAPONS,
        getSTARS: () => STARS,
        setSTARS: (arr) => { STARS.length = 0; for (const x of arr) STARS.push(x); },
        tick,
        press,
        newGame,
        startLevel,
        shopItems,
        autopilot,
      };
    `, sandbox);
    return sandbox;
  }

  reset(rngSeed = 42, startLevelIdx = 0) {
    this.seed = rngSeed | 0;
    this.prevMask = 0;
    this.ctx = this._buildContext(this.seed);
    const api = this.ctx.__TAS__;
    api.setSeed(this.seed === 0 ? 1 : this.seed);
    api.newGame(startLevelIdx);

    const G = api.getG();
    this.totalHitsTaken = 0;
    this.totalDeaths = 0;
    this.levelsCleared = 0;
    this.wavesCleared = 0;
    this._lastHp = G.p.hp;
    this._lastLevel = G.level;
    this._lastWave = G.wave;
    this._lastState = G.state;
  }

  get api() { return this.ctx.__TAS__; }
  get G() { return this.ctx.__TAS__.getG(); }
  get I() { return this.ctx.__TAS__.getI(); }

  step(mask = 0) {
    const api = this.ctx.__TAS__;
    const G = api.getG();
    const I = api.getI();
    const prev = this.prevMask;
    const rising = (bit) => (mask & bit) !== 0 && (prev & bit) === 0;

    if (G.state === "shop") {
      if (rising(BTN.UP)) api.press("up", false);
      if (rising(BTN.DOWN)) api.press("down", false);
      if (rising(BTN.ENTER)) api.press("enter", false);
      if (rising(BTN.CLEAR)) api.press("clear", false);
      I.left = 0; I.right = 0; I.up = 0; I.down = 0; I.fire = 0; I.focus = 0;
    } else if (G.state === "play") {
      if (rising(BTN.BOMB)) api.press("bomb", false);
      if (rising(BTN.HYPER)) api.press("hyper", false);
      I.left = (mask & BTN.LEFT) ? 1 : 0;
      I.right = (mask & BTN.RIGHT) ? 1 : 0;
      I.up = (mask & BTN.UP) ? 1 : 0;
      I.down = (mask & BTN.DOWN) ? 1 : 0;
      I.fire = (mask & BTN.FIRE) ? 1 : 0;
      I.focus = (mask & BTN.FOCUS) ? 1 : 0;
    } else {
      I.left = 0; I.right = 0; I.up = 0; I.down = 0; I.fire = 0; I.focus = 0;
    }

    this.prevMask = mask;
    api.tick();

    // Track honest hits, deaths, waves & levels cleared
    if (G.level > this._lastLevel) {
      // Count remaining waves from previous level when advancing
      this.levelsCleared += (G.level - this._lastLevel);
      this._lastWave = 0;
      this._lastLevel = G.level;
    }
    if (G.wave > this._lastWave) {
      this.wavesCleared += (G.wave - this._lastWave);
      this._lastWave = G.wave;
    }
    if (G.p.hp < this._lastHp) {
      this.totalHitsTaken += (this._lastHp - G.p.hp);
    }
    if (G.state === "dying" && this._lastState !== "dying") {
      this.totalDeaths++;
    }
    this._lastHp = G.p.hp;
    this._lastState = G.state;
  }

  getStateSummary() {
    const G = this.G;
    return {
      frame: G.frame,
      lt: G.lt,
      state: G.state,
      era: G.era,
      level: G.level,
      phase: G.phase,
      wave: G.wave,
      wavesCleared: this.wavesCleared,
      levelsCleared: this.levelsCleared,
      score: G.score,
      money: G.money,
      graze: G.graze,
      combo: G.combo,
      hp: G.p.hp,
      maxhp: G.p.maxhp,
      bombs: G.bombs,
      weapon: G.weapon,
      power: G.power,
      rapid: G.rapid,
      hitsTaken: this.totalHitsTaken,
      deaths: this.totalDeaths,
      enemyCount: G.en.length,
      enemyBulletCount: G.eb.length,
      playerBulletCount: G.pb.length,
      laserCount: G.lz.length,
      px: +G.p.x.toFixed(3),
      py: +G.p.y.toFixed(3),
    };
  }

  canonicalStateString() {
    const api = this.ctx.__TAS__;
    const G = api.getG();
    const r = (n) => Math.round(n * 1000) / 1000;
    return JSON.stringify({
      s: api.getSeed(),
      eid: api.getEID(),
      f: G.frame,
      lt: G.lt,
      st: G.state,
      era: G.era,
      lv: G.level,
      ph: G.phase,
      w: G.wave,
      wt: G.waveT,
      ws: G.waveSize,
      sc: G.score,
      m: G.money,
      gz: G.graze,
      cb: G.combo,
      bm: G.bombs,
      wp: G.weapon,
      pw: G.power,
      rp: G.rapid,
      p: [r(G.p.x), r(G.p.y), G.p.hp, G.p.maxhp, G.p.inv, G.p.cd, G.p.dead, G.p.beam, G.p.hold, G.p.burst, G.p.laser ? 1 : 0],
      en: G.en.map((e) => [e.id, e.type, r(e.x), r(e.y), r(e.hp), e.t, e.delay, e.mode]),
      eb: G.eb.map((b) => [r(b.x), r(b.y), r(b.a), r(b.spd), b.k, b.t, b.gz]),
      pb: G.pb.map((b) => [r(b.x), r(b.y), r(b.vx), r(b.vy), b.k, b.t]),
      lz: G.lz.map((l) => [r(l.x), r(l.y), r(l.a), l.t, l.warn, l.life]),
      it: G.items.map((i) => [r(i.x), r(i.y), r(i.v), i.t, i.mag ? 1 : 0]),
    });
  }

  stateHash() {
    return "sha256:" + crypto.createHash("sha256").update(this.canonicalStateString()).digest("hex");
  }

  replay(actions, rngSeed = 42, startLevelIdx = 0) {
    this.reset(rngSeed, startLevelIdx);
    for (let i = 0; i < actions.length; i++) {
      this.step(actions[i]);
    }
    return {
      hash: this.stateHash(),
      summary: this.getStateSummary(),
    };
  }
}
