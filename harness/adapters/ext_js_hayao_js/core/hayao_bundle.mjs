// src/core/dmath.ts
var INV_PIO2 = 0.6366197723675814;
var PIO2_HI = 1.5707963267341256;
var PIO2_LO = 6077100506506192e-26;
var S1 = -0.16666666666666632;
var S2 = 0.00833333333332249;
var S3 = -1984126982985795e-19;
var S4 = 27557313707070068e-22;
var S5 = -25050760253406863e-24;
var S6 = 158969099521155e-24;
var C1 = 0.0416666666666666;
var C2 = -0.001388888888887411;
var C3 = 2480158728947673e-20;
var C4 = -27557314351390663e-23;
var C5 = 2087572321298175e-24;
var C6 = -11359647557788195e-27;
function kSin(r) {
  const z = r * r;
  return r + r * z * (S1 + z * (S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)))));
}
function kCos(r) {
  const z = r * r;
  return 1 - 0.5 * z + z * z * (C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6)))));
}
function reduce(x) {
  const n = Math.round(x * INV_PIO2);
  const r = x - n * PIO2_HI - n * PIO2_LO;
  return { n: (n % 4 + 4) % 4, r };
}
function dsin(x) {
  if (!Number.isFinite(x)) return NaN;
  const { n, r } = reduce(x);
  switch (n) {
    case 0:
      return kSin(r);
    case 1:
      return kCos(r);
    case 2:
      return -kSin(r);
    default:
      return -kCos(r);
  }
}
function dcos(x) {
  if (!Number.isFinite(x)) return NaN;
  const { n, r } = reduce(x);
  switch (n) {
    case 0:
      return kCos(r);
    case 1:
      return -kSin(r);
    case 2:
      return -kCos(r);
    default:
      return kSin(r);
  }
}
var LN2 = 0.6931471805599453;
function dexp2(x) {
  if (Number.isNaN(x)) return NaN;
  if (x >= 1024) return Infinity;
  if (x <= -1075) return 0;
  const k2 = Math.round(x);
  const y = (x - k2) * LN2;
  let term = 1;
  let sum = 1;
  for (let i = 1; i <= 13; i++) {
    term = term * y / i;
    sum += term;
  }
  return sum * 2 ** k2;
}
function dexp(x) {
  return dexp2(x * INV_LN2);
}
function dhypot(x, y) {
  return Math.sqrt(x * x + y * y);
}
var logView = new DataView(new ArrayBuffer(8));
var LN2_HI = 0.6931471803691238;
var LN2_LO = 19082149292705877e-26;
function dlog(x) {
  if (Number.isNaN(x) || x < 0) return NaN;
  if (x === 0) return -Infinity;
  if (!Number.isFinite(x)) return Infinity;
  logView.setFloat64(0, x);
  let e = (logView.getUint32(0) >>> 20 & 2047) - 1023;
  if (e === -1023) {
    logView.setFloat64(0, x * 18014398509481984);
    e = (logView.getUint32(0) >>> 20 & 2047) - 1023 - 54;
  }
  logView.setUint32(0, logView.getUint32(0) & 1048575 | 1023 << 20);
  let m = logView.getFloat64(0);
  if (m > 1.4142135623730951) {
    m *= 0.5;
    e += 1;
  }
  const s = (m - 1) / (m + 1);
  const z = s * s;
  const p = 1 + z * (0.3333333333333333 + z * (0.2 + z * (0.14285714285714285 + z * (0.1111111111111111 + z * (0.09090909090909091 + z * (0.07692307692307693 + z * (0.06666666666666667 + z * (0.058823529411764705 + z * 0.05263157894736842))))))));
  return e * LN2_HI + (2 * s * p + e * LN2_LO);
}
var INV_LN2 = 1.4426950408889634;
var dlog2 = (x) => dlog(x) * INV_LN2;
function dpow(base, exp) {
  if (Number.isNaN(base) || Number.isNaN(exp)) return NaN;
  if (exp === 0) return 1;
  if (exp === 1) return base;
  if (Number.isInteger(exp) && Math.abs(exp) <= 1024) {
    let n = Math.abs(exp);
    let b = base;
    let r = 1;
    while (n > 0) {
      if (n & 1) r *= b;
      n >>= 1;
      if (n > 0) b *= b;
    }
    return exp < 0 ? 1 / r : r;
  }
  if (base > 0) return dexp2(exp * dlog2(base));
  if (base === 0) return exp > 0 ? 0 : Infinity;
  return NaN;
}

// src/core/math.ts
var clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
var TAU = Math.PI * 2;
var IDENTITY = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
function composeTransform(m, n) {
  return {
    a: m.a * n.a + m.c * n.b,
    b: m.b * n.a + m.d * n.b,
    c: m.a * n.c + m.c * n.d,
    d: m.b * n.c + m.d * n.d,
    e: m.a * n.e + m.c * n.f + m.e,
    f: m.b * n.e + m.d * n.f + m.f
  };
}
function makeTransform(pos, rotation, scale) {
  const cos = dcos(rotation);
  const sin = dsin(rotation);
  return {
    a: cos * scale.x,
    b: sin * scale.x,
    c: -sin * scale.y,
    d: cos * scale.y,
    e: pos.x,
    f: pos.y
  };
}

// src/core/rng.ts
function splitmix32(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 2654435769 >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 16, 569420461);
    t = Math.imul(t ^ t >>> 15, 1935289751);
    return (t ^ t >>> 15) >>> 0;
  };
}
var Rng = class _Rng {
  s0;
  s1;
  s2;
  s3;
  constructor(seed = 0) {
    if (typeof seed === "number") {
      const sm = splitmix32(seed === 0 ? 305441741 : seed);
      this.s0 = sm();
      this.s1 = sm();
      this.s2 = sm();
      this.s3 = sm();
    } else {
      [this.s0, this.s1, this.s2, this.s3] = seed.s;
    }
  }
  /** Raw 32-bit unsigned integer. */
  next() {
    const result = Math.imul(this.rotl(Math.imul(this.s1, 5), 7), 9) >>> 0;
    const t = this.s1 << 9 >>> 0;
    this.s2 ^= this.s0;
    this.s3 ^= this.s1;
    this.s1 ^= this.s2;
    this.s0 ^= this.s3;
    this.s2 = (this.s2 ^ t) >>> 0;
    this.s3 = this.rotl(this.s3, 11);
    return result >>> 0;
  }
  rotl(x, k2) {
    return (x << k2 | x >>> 32 - k2) >>> 0;
  }
  /** Float in [0, 1). */
  float() {
    return this.next() / 4294967296;
  }
  /** Float in [lo, hi). */
  range(lo, hi) {
    return lo + this.float() * (hi - lo);
  }
  /** Integer in [0, n). */
  int(n) {
    return Math.floor(this.float() * n);
  }
  /** Integer in [lo, hi] inclusive. */
  intRange(lo, hi) {
    return lo + this.int(hi - lo + 1);
  }
  /** True with probability p. */
  chance(p) {
    return this.float() < p;
  }
  /** Uniform element of an array. */
  pick(arr) {
    return arr[this.int(arr.length)];
  }
  /** In-place Fisher–Yates shuffle (deterministic). */
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  /**
   * Derive an independent child stream. Same parent state + same key always
   * yields the same child — so subsystems (enemy AI, loot, terrain) get stable,
   * decorrelated randomness without threading one generator through everything.
   */
  split(key = 0) {
    const mix2 = (this.s0 ^ Math.imul(key + 1, 2654435769)) >>> 0;
    const child = new _Rng(mix2 ^ this.s3);
    this.next();
    return child;
  }
  /** Serialize / restore for saves and replay. */
  getState() {
    return { s: [this.s0, this.s1, this.s2, this.s3] };
  }
  setState(state) {
    [this.s0, this.s1, this.s2, this.s3] = state.s;
  }
};
var __noiseBits = new DataView(new ArrayBuffer(8));

// src/core/events.ts
var Signal = class {
  listeners = [];
  connect(fn) {
    this.listeners.push(fn);
    return () => this.disconnect(fn);
  }
  once(fn) {
    const off = this.connect((p) => {
      off();
      fn(p);
    });
    return off;
  }
  disconnect(fn) {
    const i = this.listeners.indexOf(fn);
    if (i >= 0) this.listeners.splice(i, 1);
  }
  emit(payload) {
    for (const fn of this.listeners.slice()) fn(payload);
  }
  get count() {
    return this.listeners.length;
  }
  clear() {
    this.listeners.length = 0;
  }
};

// src/core/errors.ts
var ERRORS_DOC = "https://github.com/hellojanpacan/hayao-js/blob/main/docs/ERRORS.md";
function describeValue(v) {
  if (v === void 0) return "undefined";
  if (v === null) return "null";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : Number.isNaN(v) ? "NaN" : String(v);
  if (typeof v === "string") return JSON.stringify(v);
  if (typeof v === "boolean" || typeof v === "function") return typeof v;
  if (Array.isArray(v)) return `an array (length ${v.length})`;
  if (typeof v === "object") {
    const keys = Object.keys(v);
    const shown = keys.slice(0, 6).join(", ");
    return `an object with keys { ${shown}${keys.length > 6 ? ", \u2026" : ""} }`;
  }
  return typeof v;
}
function guardError(info) {
  const lines = [`[hayao] ${info.problem}`];
  if (info.field !== void 0) lines.push(`  field:     ${info.field}`);
  if (info.expected !== void 0) lines.push(`  expected:  ${info.expected}`);
  if (info.hasReceived) lines.push(`  received:  ${describeValue(info.received)}`);
  if (info.hint) lines.push(`  fix:       ${info.hint}`);
  lines.push(`  docs:      ${ERRORS_DOC}${info.anchor ? "#" + info.anchor : ""}`);
  return new Error(lines.join("\n"));
}
function fail(info) {
  throw guardError(info);
}

// src/scene/node.ts
function finiteOrFail(kind, field, value) {
  if (value !== void 0 && !Number.isFinite(value))
    fail({
      problem: `${kind} was given a non-finite ${field}.`,
      field,
      expected: "a finite number",
      received: value,
      hasReceived: true,
      hint: "A NaN/Infinity coordinate usually comes from a divide-by-zero or reading an unset world.state field (undefined \u2192 NaN in arithmetic). Trace the math that produced it \u2014 the node would silently vanish from the view otherwise.",
      anchor: "coordinates"
    });
}
var __idCounter = 0;
var Node = class {
  id;
  name;
  /** Type tag for serialization; subclasses override. */
  type = "Node";
  pos;
  rotation;
  scale;
  z;
  visible;
  /**
   * Cosmetic nodes are pure *view* (derived from game state, rebuildable) and are
   * excluded from serialize()/snapshot()/hash(). Mark a container cosmetic when it
   * only renders state that lives elsewhere — so transient display (move counters,
   * particles, tweened positions) never pollutes the canonical, verifiable state.
   */
  cosmetic = false;
  /**
   * Pause behaviour for this subtree (see PauseMode). Serialized only when
   * non-default, so existing trees keep their pinned hashes.
   */
  pauseMode = "inherit";
  /**
   * Screen-space overlay: this subtree ignores the camera — its transforms
   * compose from IDENTITY (design-space coordinates) — and every command it
   * emits is tagged `layer: 1` so HUD/overlay content always paints above the
   * world, whatever the z values. Serialized only when true.
   */
  screenSpace = false;
  /**
   * Optional local anchor: when set, rotation/scale pivot around this point in
   * local space instead of the node origin (the local transform gains a
   * trailing translation of −pivot). Serialized only when set.
   */
  pivot;
  parent = null;
  children = [];
  world = null;
  /**
   * Optional inline update without subclassing. The third argument is the host
   * world context (input/rng/clock/time), so the callback is self-contained —
   * `node.onUpdate = (n, dt, ctx) => { if (ctx.input.isDown('jump')) … }`.
   */
  onUpdate;
  behaviors = [];
  signals = /* @__PURE__ */ new Map();
  _ready = false;
  _freed = false;
  constructor(config = {}) {
    const kind = this.constructor.name;
    if (config.pos) {
      finiteOrFail(kind, "pos.x", config.pos.x);
      finiteOrFail(kind, "pos.y", config.pos.y);
    }
    if (config.scale) {
      finiteOrFail(kind, "scale.x", config.scale.x);
      finiteOrFail(kind, "scale.y", config.scale.y);
    }
    finiteOrFail(kind, "rotation", config.rotation);
    finiteOrFail(kind, "z", config.z);
    this.id = `n${__idCounter++}`;
    this.name = config.name ?? this.constructor.name;
    this.pos = config.pos ? { ...config.pos } : { x: 0, y: 0 };
    this.rotation = config.rotation ?? 0;
    this.scale = config.scale ? { ...config.scale } : { x: 1, y: 1 };
    this.z = config.z ?? 0;
    this.visible = config.visible ?? true;
  }
  // ── Convenience accessors ─────────────────────────────────────
  /** Shorthand for `pos.x` — reads and writes the same vector. */
  get x() {
    return this.pos.x;
  }
  set x(v) {
    this.pos.x = v;
  }
  /** Shorthand for `pos.y` — reads and writes the same vector. */
  get y() {
    return this.pos.y;
  }
  set y(v) {
    this.pos.y = v;
  }
  // ── Tree structure ─────────────────────────────────────────────
  addChild(child) {
    child.parent = this;
    this.children.push(child);
    if (this.world && this._ready) child.enterTree(this.world);
    return child;
  }
  removeChild(child) {
    const i = this.children.indexOf(child);
    if (i >= 0) {
      this.children.splice(i, 1);
      child.parent = null;
    }
  }
  /** Deferred free: runs exit hooks and detaches at the end of the step. */
  free() {
    this.world?.requestFree(this);
  }
  /**
   * Immediately exit + detach ALL children. Unlike `free()` this is NOT
   * deferred — the children are gone when the call returns (safe here because
   * it iterates a snapshot of the array). Use it to rebuild a container's
   * contents wholesale; prefer `free()` for removals during an update.
   */
  clearChildren() {
    for (const c of this.children.slice()) {
      c.exitTree();
      this.removeChild(c);
    }
  }
  /** Depth-first find by name. */
  find(name) {
    if (this.name === name) return this;
    for (const c of this.children) {
      const r = c.find(name);
      if (r) return r;
    }
    return null;
  }
  /** Depth-first find of the first node (self included) that is an instance of `ctor` — typed. */
  findOfType(ctor) {
    if (this instanceof ctor) return this;
    for (const c of this.children) {
      const r = c.findOfType(ctor);
      if (r) return r;
    }
    return null;
  }
  /** All descendants (and self) of a given type tag. */
  query(type, out = []) {
    if (this.type === type) out.push(this);
    for (const c of this.children) c.query(type, out);
    return out;
  }
  // ── Behaviors ─────────────────────────────────────────────────
  addBehavior(b) {
    this.behaviors.push(b);
    if (this._ready) b.ready?.(this);
    return this;
  }
  // ── Signals ───────────────────────────────────────────────────
  signal(name) {
    let s = this.signals.get(name);
    if (!s) {
      s = new Signal();
      this.signals.set(name, s);
    }
    return s;
  }
  emit(name, payload) {
    this.signals.get(name)?.emit(payload);
  }
  // ── Lifecycle (engine-called) ─────────────────────────────────
  enterTree(world) {
    this.world = world;
    if (!this._ready) {
      this._ready = true;
      this.onReady();
      for (const b of this.behaviors) b.ready?.(this);
    }
    for (const c of this.children) c.enterTree(world);
  }
  /**
   * Advance this subtree. `dt` is the (time-scaled) step delta; `unscaledDt`
   * and `paused` come from the world, and `parentMode` is the effective pause
   * mode flowing down the tree. The walk always descends — a paused node just
   * skips its callbacks — so an `'always'` descendant (pause menu, transition)
   * keeps running inside a paused parent.
   */
  updateTree(dt, unscaledDt = dt, parentMode = "pausable", paused = false) {
    if (this._freed) return;
    const mode = this.pauseMode === "inherit" ? parentMode : this.pauseMode;
    const running = mode === "always" || mode === "pausable" && !paused;
    if (running) {
      const ctx = this.world;
      const useDt = mode === "always" ? unscaledDt : dt;
      for (const b of this.behaviors) b.update?.(this, useDt, ctx);
      this.onUpdate?.(this, useDt, ctx);
      this.onProcess(useDt);
    }
    for (const c of this.children.slice()) c.updateTree(dt, unscaledDt, mode, paused);
  }
  exitTree() {
    for (const b of this.behaviors) b.exit?.(this);
    this.onExit();
    for (const c of this.children.slice()) c.exitTree();
    this._freed = true;
  }
  get isFreed() {
    return this._freed;
  }
  // ── Transforms ────────────────────────────────────────────────
  localTransform() {
    const t = makeTransform(this.pos, this.rotation, this.scale);
    return this.pivot ? composeTransform(t, makeTransform({ x: -this.pivot.x, y: -this.pivot.y }, 0, { x: 1, y: 1 })) : t;
  }
  worldTransform() {
    const local = this.localTransform();
    return this.parent ? composeTransform(this.parent.worldTransform(), local) : local;
  }
  // ── Rendering (projection) ────────────────────────────────────
  /** Walk the subtree, appending draw commands with computed world transforms. */
  collectDraw(out, parentWorld = IDENTITY) {
    if (!this.visible) return;
    const world = composeTransform(this.screenSpace ? IDENTITY : parentWorld, this.localTransform());
    const start = out.length;
    this.draw(out, world);
    for (const c of this.children) c.collectDraw(out, world);
    if (this.screenSpace) {
      for (let i = start; i < out.length; i++) {
        const cmd = out[i];
        if ((cmd.layer ?? 0) < 1) cmd.layer = 1;
      }
    }
  }
  /** Subclasses emit their own commands here. Base draws nothing. */
  draw(_out, _world) {
  }
  // ── Overridable hooks ─────────────────────────────────────────
  onReady() {
  }
  onProcess(_dt) {
  }
  onExit() {
  }
  // ── Serialization (data only; behaviors/closures are re-attached by scene code) ──
  serialize() {
    return {
      type: this.type,
      name: this.name,
      pos: { ...this.pos },
      rotation: this.rotation,
      scale: { ...this.scale },
      z: this.z,
      visible: this.visible,
      // New base fields only when non-default, so pinned hashes survive.
      ...this.pivot ? { pivot: { ...this.pivot } } : {},
      props: {
        ...this.serializeProps(),
        ...this.pauseMode !== "inherit" ? { pauseMode: this.pauseMode } : {},
        ...this.screenSpace ? { screenSpace: true } : {}
      },
      children: this.children.filter((c) => !c.cosmetic).map((c) => c.serialize())
    };
  }
  /** Subclasses persist their own fields here. */
  serializeProps() {
    return {};
  }
  /** Subclasses restore their own fields here. */
  applyProps(_props) {
  }
};

// src/scene/nodes.ts
var SHAPE_KINDS = /* @__PURE__ */ new Set(["rect", "circle", "ellipse", "arc", "poly", "path", "glyph", "diamond", "regularPoly"]);
function diamondPoints(w, h) {
  return [0, -h / 2, w / 2, 0, 0, h / 2, -w / 2, 0];
}
function regularPolyPoints(sides, r, rotation = 0) {
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const a = rotation - TAU / 4 + TAU * i / sides;
    pts.push(dcos(a) * r, dsin(a) * r);
  }
  return pts;
}
var Sprite = class extends Node {
  type = "Sprite";
  shape;
  paint;
  constructor(config) {
    super(config);
    const shape = config.shape;
    if (shape == null || typeof shape.kind !== "string") {
      fail({
        problem: "Sprite was created without a valid `shape`.",
        field: "shape",
        expected: "a Shape, e.g. { kind: 'rect', w, h }, { kind: 'circle', radius }, or { kind: 'glyph', char, size }",
        received: shape === void 0 ? config : shape,
        hasReceived: true,
        hint: "Every Sprite needs a `shape`. If you passed size/width/color at the top level, wrap them: new Sprite({ shape: { kind: 'rect', w, h }, fill }).",
        anchor: "sprite-shape"
      });
    }
    if (!SHAPE_KINDS.has(shape.kind)) {
      fail({
        problem: `Sprite got an unknown shape kind '${shape.kind}'.`,
        field: "shape.kind",
        expected: `one of: ${[...SHAPE_KINDS].join(", ")}`,
        received: shape.kind,
        hasReceived: true,
        anchor: "sprite-shape"
      });
    }
    if (shape.kind === "rect" && shape.anchor !== void 0 && shape.anchor !== "center" && shape.anchor !== "topLeft") {
      fail({
        problem: `A rect shape got an invalid anchor '${shape.anchor}'.`,
        field: "shape.anchor",
        expected: "'center' (default) or 'topLeft'",
        received: shape.anchor,
        hasReceived: true,
        anchor: "sprite-shape"
      });
    }
    this.shape = config.shape;
    this.paint = {
      fill: config.fill,
      stroke: config.stroke,
      strokeWidth: config.strokeWidth,
      opacity: config.opacity,
      round: config.round,
      gradient: config.gradient,
      shadow: config.shadow,
      lineDash: config.lineDash
    };
  }
  draw(out, world) {
    const p = this.paint;
    const base = { transform: world, z: this.z, ...p };
    switch (this.shape.kind) {
      case "rect": {
        const tl = this.shape.anchor === "topLeft";
        out.push({ kind: "rect", x: tl ? 0 : -this.shape.w / 2, y: tl ? 0 : -this.shape.h / 2, w: this.shape.w, h: this.shape.h, r: this.shape.r, ...base });
        break;
      }
      case "circle":
        out.push({ kind: "circle", cx: 0, cy: 0, radius: this.shape.radius, ...base });
        break;
      case "ellipse":
        out.push({ kind: "ellipse", cx: 0, cy: 0, rx: this.shape.rx, ry: this.shape.ry, ...base });
        break;
      case "arc":
        out.push({ kind: "arc", cx: 0, cy: 0, radius: this.shape.radius, start: this.shape.start, end: this.shape.end, sector: this.shape.sector, ...base });
        break;
      case "poly":
        out.push({ kind: "poly", points: this.shape.points, closed: this.shape.closed ?? true, ...base });
        break;
      case "path":
        out.push({ kind: "path", d: this.shape.d, ...base });
        break;
      case "glyph":
        out.push({ kind: "text", text: this.shape.char, x: 0, y: 0, size: this.shape.size, align: "center", ...base });
        break;
      case "diamond":
        out.push({ kind: "poly", points: diamondPoints(this.shape.w, this.shape.h), closed: true, ...base });
        break;
      case "regularPoly":
        out.push({ kind: "poly", points: regularPolyPoints(this.shape.sides, this.shape.r, this.shape.rotation ?? 0), closed: true, ...base });
        break;
    }
  }
  serializeProps() {
    return { shape: this.shape, paint: this.paint };
  }
  applyProps(props) {
    if (props.shape) this.shape = props.shape;
    if (props.paint) this.paint = props.paint;
  }
};
var Text = class extends Node {
  type = "Text";
  text;
  size;
  font;
  align;
  weight;
  paint;
  constructor(config) {
    super(config);
    this.text = config.text;
    this.size = config.size ?? 24;
    this.font = config.font;
    this.align = config.align ?? "left";
    this.weight = config.weight;
    this.paint = { fill: config.fill ?? "#000", stroke: config.stroke, strokeWidth: config.strokeWidth, opacity: config.opacity };
  }
  draw(out, world) {
    out.push({
      kind: "text",
      text: this.text,
      x: 0,
      y: 0,
      size: this.size,
      font: this.font,
      align: this.align,
      weight: this.weight,
      transform: world,
      z: this.z,
      ...this.paint
    });
  }
  serializeProps() {
    return { text: this.text, size: this.size, align: this.align, paint: this.paint };
  }
  applyProps(props) {
    if (typeof props.text === "string") this.text = props.text;
    if (typeof props.size === "number") this.size = props.size;
    if (props.align) this.align = props.align;
    if (props.paint) this.paint = props.paint;
  }
};
var Camera2D = class extends Node {
  type = "Camera2D";
  zoom;
  current;
  constructor(config = {}) {
    super(config);
    this.zoom = config.zoom ?? 1;
    this.current = config.current ?? true;
  }
  onReady() {
    if (this.current) this.world.activeCamera = this;
  }
  serializeProps() {
    return { zoom: this.zoom, current: this.current };
  }
  applyProps(props) {
    if (typeof props.zoom === "number") this.zoom = props.zoom;
    if (typeof props.current === "boolean") this.current = props.current;
  }
};
var Timer = class extends Node {
  type = "Timer";
  duration;
  oneShot;
  remaining;
  running;
  constructor(config) {
    super(config);
    this.duration = config.duration;
    this.oneShot = config.oneShot ?? true;
    this.remaining = config.duration;
    this.running = config.autostart ?? true;
  }
  start(duration) {
    if (duration !== void 0) this.duration = duration;
    this.remaining = this.duration;
    this.running = true;
  }
  stop() {
    this.running = false;
  }
  get timeLeft() {
    return this.remaining;
  }
  onProcess(dt) {
    if (!this.running) return;
    this.remaining -= dt;
    if (this.remaining <= 0) {
      this.emit("timeout", void 0);
      if (this.oneShot) this.running = false;
      else this.remaining += this.duration;
    }
  }
  /** Signal emitted when the countdown reaches zero. */
  get timeout() {
    return this.signal("timeout");
  }
  serializeProps() {
    return { duration: this.duration, oneShot: this.oneShot, remaining: this.remaining, running: this.running };
  }
  applyProps(props) {
    if (typeof props.duration === "number") this.duration = props.duration;
    if (typeof props.oneShot === "boolean") this.oneShot = props.oneShot;
    if (typeof props.remaining === "number") this.remaining = props.remaining;
    if (typeof props.running === "boolean") this.running = props.running;
  }
};

// src/scene/tween.ts
var sq = (x) => x * x;
var cube = (x) => x * x * x;
var EASINGS = {
  linear: (t) => t,
  quadIn: (t) => t * t,
  quadOut: (t) => 1 - (1 - t) * (1 - t),
  quadInOut: (t) => t < 0.5 ? 2 * t * t : 1 - sq(-2 * t + 2) / 2,
  cubicIn: (t) => t * t * t,
  cubicOut: (t) => 1 - cube(1 - t),
  cubicInOut: (t) => t < 0.5 ? 4 * t * t * t : 1 - cube(-2 * t + 2) / 2,
  sineIn: (t) => 1 - dcos(t * Math.PI / 2),
  sineOut: (t) => dsin(t * Math.PI / 2),
  sineInOut: (t) => -(dcos(Math.PI * t) - 1) / 2,
  backOut: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * cube(t - 1) + c1 * sq(t - 1);
  },
  elasticOut: (t) => {
    const c4 = 2 * Math.PI / 3;
    return t === 0 ? 0 : t === 1 ? 1 : dexp2(-10 * t) * dsin((t * 10 - 0.75) * c4) + 1;
  },
  bounceOut: (t) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  }
};
var AnimationPlayer = class extends Node {
  type = "AnimationPlayer";
  tracks = [];
  /**
   * Animate a value from → to over `duration` seconds via `apply(value)`.
   * Returns this for chaining.
   */
  to(apply, from, to, duration, ease = "cubicOut", opts = {}) {
    this.tracks.push({
      apply,
      from,
      to,
      duration: Math.max(1e-6, duration),
      elapsed: 0,
      ease: typeof ease === "function" ? ease : EASINGS[ease] ?? EASINGS.linear,
      delay: opts.delay ?? 0,
      onDone: opts.onDone
    });
    return this;
  }
  get active() {
    return this.tracks.length > 0;
  }
  /** Signal emitted when all tracks complete. */
  get finished() {
    return this.signal("finished");
  }
  onProcess(dt) {
    if (this.tracks.length === 0) return;
    for (let i = this.tracks.length - 1; i >= 0; i--) {
      const tk = this.tracks[i];
      if (tk.delay > 0) {
        tk.delay -= dt;
        continue;
      }
      tk.elapsed += dt;
      const t = clamp(tk.elapsed / tk.duration, 0, 1);
      tk.apply(tk.from + (tk.to - tk.from) * tk.ease(t));
      if (t >= 1) {
        tk.onDone?.();
        this.tracks.splice(i, 1);
      }
    }
    if (this.tracks.length === 0) this.emit("finished", void 0);
  }
};

// src/anim/clip.ts
function clipTime(def, elapsed) {
  const d = def.duration;
  if (d <= 0) return 0;
  if (def.loop === "once") return elapsed < 0 ? 0 : elapsed > d ? d : elapsed;
  if (def.loop === "loop") {
    const m2 = elapsed % d;
    return m2 < 0 ? m2 + d : m2;
  }
  const p = 2 * d;
  let m = elapsed % p;
  if (m < 0) m += p;
  return m <= d ? m : p - m;
}
function clipFinished(def, elapsed) {
  return def.loop === "once" && def.duration > 0 && elapsed >= def.duration;
}
function sampleTrack(keys, t) {
  const n = keys.length;
  if (n === 0) return 0;
  if (n === 1 || t <= keys[0].t) return keys[0].v;
  if (t >= keys[n - 1].t) return keys[n - 1].v;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = lo + hi >> 1;
    if (keys[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  const b = keys[hi];
  const a = keys[hi - 1];
  const span = b.t - a.t;
  if (span <= 0) return b.v;
  const raw = (t - a.t) / span;
  const ease = EASINGS[b.ease ?? "linear"] ?? EASINGS.linear;
  return a.v + (b.v - a.v) * ease(raw);
}
function clipEvents(def, prev, next) {
  const evs = def.events;
  if (!evs || evs.length === 0 || next <= prev) return [];
  const d = def.duration;
  const out = [];
  const inWindow = (t, lo, hi) => t > lo && t <= hi;
  const emit = (lo, hi) => {
    for (const e of evs) if (inWindow(e.t, lo, hi)) out.push(e.name);
  };
  if (def.loop === "once" || d <= 0) {
    const lo = prev < 0 ? 0 : prev > d ? d : prev;
    const hi = next < 0 ? 0 : next > d ? d : next;
    emit(lo, hi);
    return out;
  }
  const prevLocal = clipTime(def, prev);
  const nextLocal = clipTime(def, next);
  const periodLen = def.loop === "pingpong" ? 2 * d : d;
  const wraps = Math.floor(next / periodLen) - Math.floor(prev / periodLen);
  if (def.loop === "pingpong") {
    if (wraps === 0 && nextLocal >= prevLocal) emit(prevLocal, nextLocal);
    else if (wraps === 0) emit(nextLocal, prevLocal);
    else {
      emit(Math.min(prevLocal, nextLocal), d);
      emit(0, Math.max(prevLocal, nextLocal));
    }
    return out;
  }
  if (wraps === 0 && nextLocal >= prevLocal) {
    emit(prevLocal, nextLocal);
  } else {
    emit(prevLocal, d);
    emit(0, nextLocal);
  }
  return out;
}

// src/anim/blend.ts
var poseKey = (target, channel) => `${target}/${channel}`;
function mixPose(a, b, t, out = {}) {
  for (const k2 in out) delete out[k2];
  for (const k2 in a) {
    out[k2] = k2 in b ? a[k2] + (b[k2] - a[k2]) * t : a[k2];
  }
  for (const k2 in b) {
    if (!(k2 in a)) out[k2] = b[k2];
  }
  return out;
}

// src/anim/skeleton.ts
var Bone2D = class extends Node {
  type = "Bone2D";
  /** Reach in local px along +x. Used by IK, skinning, and the debug overlay. */
  length;
  constructor(config = {}) {
    super(config);
    this.length = config.length ?? 0;
  }
  /** Tip position in LOCAL space (root is the node origin; tip is `length` along +x). */
  get tip() {
    return { x: this.length, y: 0 };
  }
  serializeProps() {
    return { length: this.length };
  }
  applyProps(props) {
    if (typeof props.length === "number") this.length = props.length;
  }
};
var Skeleton = class {
  constructor(root) {
    this.root = root;
    this.index(root, "");
  }
  root;
  byPath = /* @__PURE__ */ new Map();
  index(node, path) {
    if (path !== "") this.byPath.set(path, node);
    for (const c of node.children) {
      const childPath = path === "" ? c.name : `${path}/${c.name}`;
      this.index(c, childPath);
    }
  }
  /** Resolve a track/IK target path to a node (null if the rig lacks it). */
  resolve(path) {
    return this.byPath.get(path) ?? null;
  }
  /** All target paths in the rig — feed to `clipIssues(def, skeleton.targets())`. */
  targets() {
    return [...this.byPath.keys()];
  }
  /** Only the Bone2D joints, by path (for IK / skinning). */
  bones() {
    const out = [];
    for (const node of this.byPath.values()) if (node instanceof Bone2D) out.push(node);
    return out;
  }
};
function buildSkeleton(root) {
  return new Skeleton(root);
}
function resolveTracks(def, skeleton) {
  const out = [];
  for (const tr2 of def.tracks) {
    const node = skeleton.resolve(tr2.target);
    if (node) out.push({ node, channel: tr2.channel, keys: tr2.keys, target: tr2.target });
  }
  return out;
}
function applyChannel(node, channel, value) {
  switch (channel) {
    case "x":
      node.pos.x = value;
      break;
    case "y":
      node.pos.y = value;
      break;
    case "rotation":
      node.rotation = value;
      break;
    case "scaleX":
      node.scale.x = value;
      break;
    case "scaleY":
      node.scale.y = value;
      break;
    case "opacity":
      applyOpacity(node, value);
      break;
  }
}
function applyOpacity(node, value) {
  const withPaint = node;
  if (withPaint.paint) withPaint.paint.opacity = value;
}

// src/scene/clipPlayer.ts
var ClipPlayer = class extends Node {
  type = "ClipPlayer";
  rig;
  skeleton = null;
  clips = /* @__PURE__ */ new Map();
  currentName = null;
  elapsed = 0;
  // Crossfade state: the clip we are fading FROM, its frozen playhead, and progress.
  prevName = null;
  prevElapsed = 0;
  fadeDur = 0;
  fadeT = 0;
  // Reusable pose buffers for the crossfade path (allocation-free).
  poseA = {};
  poseB = {};
  poseMix = {};
  constructor(config = {}) {
    super(config);
    this.cosmetic = true;
    this.rig = config.rig ?? null;
  }
  onReady() {
    if (!this.rig) this.rig = this.parent;
    this.rebind();
  }
  /** Register a clip under `name`. Rebinds its tracks against the current rig. */
  add(name, def) {
    this.clips.set(name, { def, tracks: this.rig ? resolveTracks(def, this.ensureSkeleton()) : [] });
    return this;
  }
  /** Re-resolve the rig + every clip's tracks (call after the rig subtree changes). */
  rebind(rig) {
    if (rig) this.rig = rig;
    if (!this.rig) return;
    this.skeleton = buildSkeleton(this.rig);
    for (const [, entry] of this.clips) entry.tracks = resolveTracks(entry.def, this.skeleton);
  }
  ensureSkeleton() {
    if (!this.skeleton && this.rig) this.skeleton = buildSkeleton(this.rig);
    return this.skeleton;
  }
  /**
   * Play `name`, optionally crossfading over `fade` seconds from whatever is
   * playing. Restarting the same clip with no fade rewinds it. A fade freezes the
   * outgoing clip's playhead and blends it out with EASINGS.quadInOut.
   */
  play(name, opts = {}) {
    if (!this.clips.has(name)) return;
    const fade = opts.fade ?? 0;
    if (fade > 0 && this.currentName && this.currentName !== name) {
      this.prevName = this.currentName;
      this.prevElapsed = this.elapsed;
      this.fadeDur = fade;
      this.fadeT = 0;
    } else {
      this.prevName = null;
      this.fadeDur = 0;
      this.fadeT = 0;
    }
    this.currentName = name;
    this.elapsed = 0;
  }
  /** Stop playback (freezes the rig at its current pose). */
  stop() {
    this.currentName = null;
    this.prevName = null;
    this.fadeDur = 0;
  }
  /** Current playhead in seconds (raw elapsed, pre-loop-wrap). */
  get time() {
    return this.elapsed;
  }
  /** The clip currently playing, or null. */
  get current() {
    return this.currentName;
  }
  /** Fired with the event name each time the playhead crosses a clip event. */
  get event() {
    return this.signal("event");
  }
  /** Fired when a `once` clip reaches its end. */
  get finished() {
    return this.signal("finished");
  }
  onProcess(dt) {
    const name = this.currentName;
    if (!name) return;
    const entry = this.clips.get(name);
    if (!entry) return;
    const prevElapsed = this.elapsed;
    this.elapsed += dt;
    if (this.fadeDur > 0 && this.prevName) {
      this.fadeT += dt;
      const raw = this.fadeT >= this.fadeDur ? 1 : this.fadeT / this.fadeDur;
      const w = EASINGS.quadInOut(raw);
      const prevEntry = this.clips.get(this.prevName);
      if (prevEntry) this.samplePose(prevEntry, this.prevElapsed, this.poseA);
      this.samplePose(entry, this.elapsed, this.poseB);
      mixPose(this.poseA, this.poseB, w, this.poseMix);
      this.applyPose(entry, this.poseMix);
      if (raw >= 1) {
        this.prevName = null;
        this.fadeDur = 0;
      }
    } else {
      this.applyDirect(entry, this.elapsed);
    }
    if (entry.def.events && entry.def.events.length > 0) {
      const names = clipEvents(entry.def, prevElapsed, this.elapsed);
      for (const ev of names) this.emit("event", ev);
    }
    if (clipFinished(entry.def, this.elapsed) && !clipFinished(entry.def, prevElapsed)) {
      this.emit("finished", name);
    }
  }
  /** Direct steady-state apply: sample each bound track and write its channel. */
  applyDirect(entry, elapsed) {
    const t = clipTime(entry.def, elapsed);
    const tracks = entry.tracks;
    for (let i = 0; i < tracks.length; i++) {
      const tr2 = tracks[i];
      applyChannel(tr2.node, tr2.channel, sampleTrack(tr2.keys, t));
    }
  }
  /** Sample an entry's bound tracks into a reusable Pose (clears then fills). */
  samplePose(entry, elapsed, out) {
    for (const k2 in out) delete out[k2];
    const t = clipTime(entry.def, elapsed);
    const tracks = entry.tracks;
    for (let i = 0; i < tracks.length; i++) {
      const tr2 = tracks[i];
      out[poseKey(tr2.target, tr2.channel)] = sampleTrack(tr2.keys, t);
    }
  }
  /** Write a mixed pose back onto the incoming entry's bound nodes. */
  applyPose(entry, pose) {
    const tracks = entry.tracks;
    for (let i = 0; i < tracks.length; i++) {
      const tr2 = tracks[i];
      const v = pose[poseKey(tr2.target, tr2.channel)];
      if (v !== void 0) applyChannel(tr2.node, tr2.channel, v);
    }
  }
};

// src/art/palette.ts
var REGALIA = {
  // neutrals: the SAME seven roles on each ground, mirrored day ↔ night, so a
  // light/dark toggle swaps sides role-for-role with nothing missing:
  //   canvas · raised · sunken · hairline · muted label · secondary text · primary ink
  // day side: white ground → navy ink
  paper: "#ffffff",
  //     canvas / lightest ground, light games
  mist: "#f4f6fb",
  //      raised card
  cloud: "#eef1f6",
  //     sunken panel
  line: "#e7e8ee",
  //      hairline / grid
  muted: "#8b90a6",
  //     muted labels (not body text)
  soft: "#5a6072",
  //      secondary text (AA)
  ink: "#29335c",
  //  冠   primary ink / navy — text + structure
  // night side: navy ground → paper ink
  ground: "#141a30",
  //    canvas / deepest ground, dark games
  night: "#1d2542",
  //     raised panel
  shade: "#273053",
  //     sunken panel — mix(night, darkLine, 0.5)
  darkLine: "#303a63",
  //  hairline / grid
  mutedInk: "#727b9c",
  //  muted labels (not body text) — mix(darkLine, softInk, 0.5)
  softInk: "#b3bbd4",
  //   secondary text (AA)
  paperInk: "#eef1f9",
  //  primary ink on the night ground
  // the five brand hues — one true tone each, dressed as two-opacity duotones in use
  gold: "#e59500",
  //  the Regalia crown — primary / joy
  green: "#337357",
  // growth / success
  blue: "#669bbc",
  //  calm / sky / tech
  rose: "#c65b5b",
  //  VITALITY: health / damage
  bark: "#7a4f34"
  //  MATERIAL: wood / earth
};
var REGALIA_DAY = {
  name: "regalia",
  bg: REGALIA.paper,
  ink: REGALIA.ink,
  inkSoft: REGALIA.soft,
  line: REGALIA.line,
  accent: REGALIA.gold,
  accent2: REGALIA.blue,
  good: REGALIA.green,
  warn: REGALIA.rose,
  // rose owns vitality/danger — reads truer than gold as a warning
  ramp: [REGALIA.gold, REGALIA.blue, REGALIA.green, REGALIA.rose, REGALIA.bark, REGALIA.ink],
  swatches: REGALIA
};
var REGALIA_NIGHT = {
  name: "regalia-night",
  bg: REGALIA.ground,
  ink: REGALIA.paperInk,
  inkSoft: REGALIA.softInk,
  line: REGALIA.darkLine,
  accent: REGALIA.gold,
  accent2: REGALIA.blue,
  good: REGALIA.green,
  warn: REGALIA.rose,
  ramp: [REGALIA.gold, REGALIA.blue, REGALIA.green, REGALIA.rose, REGALIA.bark, REGALIA.paperInk],
  swatches: REGALIA
};
function mix(a, b, t) {
  const pa = hexToRgb(a);
  const pb = hexToRgb(b);
  const r = Math.round(pa[0] + (pb[0] - pa[0]) * t);
  const g = Math.round(pa[1] + (pb[1] - pa[1]) * t);
  const bl = Math.round(pa[2] + (pb[2] - pa[2]) * t);
  return rgbToHex(r, g, bl);
}
function withAlpha(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
function hexToRgb(hex) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
function rgbToHex(r, g, b) {
  return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}
var srgbToLinear = (c) => c <= 0.04045 ? c / 12.92 : dpow((c + 0.055) / 1.055, 2.4);
var linearToSrgb = (c) => c <= 31308e-7 ? c * 12.92 : 1.055 * dpow(c, 1 / 2.4) - 0.055;
function mixLinear(a, b, t) {
  const pa = hexToRgb(a);
  const pb = hexToRgb(b);
  const chan = (i) => {
    const la = srgbToLinear(pa[i] / 255);
    const lb = srgbToLinear(pb[i] / 255);
    return linearToSrgb(la + (lb - la) * t) * 255;
  };
  return rgbToHex(chan(0), chan(1), chan(2));
}

// src/render/commands.ts
var LAYER_LIGHT = 0.5;

// src/art/autotile.ts
var Edge = { N: 1, E: 2, S: 4, W: 8 };
var WangFrame = { Isolated: 0, Cap: 1, Straight: 2, Bend: 3, Tee: 4, Cross: 5 };
function rotateCW(m) {
  let r = 0;
  if (m & Edge.N) r |= Edge.E;
  if (m & Edge.E) r |= Edge.S;
  if (m & Edge.S) r |= Edge.W;
  if (m & Edge.W) r |= Edge.N;
  return r;
}
var WANG4 = (() => {
  const bases = [
    [WangFrame.Isolated, 0],
    [WangFrame.Cap, Edge.N],
    [WangFrame.Straight, Edge.N | Edge.S],
    [WangFrame.Bend, Edge.N | Edge.E],
    [WangFrame.Tee, Edge.N | Edge.E | Edge.S],
    [WangFrame.Cross, 15]
  ];
  const table = new Array(16);
  for (const [frame, mask0] of bases) {
    let m = mask0;
    for (let rotation = 0; rotation < 4; rotation++) {
      if (table[m] === void 0) table[m] = { mask: m, frame, rotation };
      m = rotateCW(m);
    }
  }
  return table;
})();

// src/physics/tilemap.ts
var TILE = {
  EMPTY: 0,
  SOLID: 1,
  /** Passable from below/sides; solid only when landing on its top edge. */
  ONEWAY: 2,
  HAZARD: 3
};
var DEFAULT_TILE_CHARS = {
  "#": TILE.SOLID,
  "-": TILE.ONEWAY,
  "^": TILE.HAZARD
};
function tilemapFromAscii(rowsAscii, tileSize = 32, chars = DEFAULT_TILE_CHARS) {
  const rows = rowsAscii.length;
  const cols = Math.max(...rowsAscii.map((r) => r.length));
  const tiles = new Array(cols * rows).fill(TILE.EMPTY);
  rowsAscii.forEach((row, ty) => {
    for (let tx = 0; tx < row.length; tx++) tiles[ty * cols + tx] = chars[row[tx]] ?? TILE.EMPTY;
  });
  return { cols, rows, tileSize, tiles };
}
function tileAt(map, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= map.cols || ty >= map.rows) return TILE.SOLID;
  return map.tiles[ty * map.cols + tx];
}

// src/scene/shadow2d.ts
function cullSegments(light, radius, segs) {
  const out = [];
  const r2 = radius * radius;
  for (const s of segs) {
    const dax = s.a.x - light.x;
    const day = s.a.y - light.y;
    const dbx = s.b.x - light.x;
    const dby = s.b.y - light.y;
    const da2 = dax * dax + day * day;
    const db2 = dbx * dbx + dby * dby;
    if (da2 <= r2 || db2 <= r2 || closestDist2(light, s) <= r2) out.push(s);
  }
  return out;
}
function closestDist2(p, s) {
  const ex = s.b.x - s.a.x;
  const ey = s.b.y - s.a.y;
  const len2 = ex * ex + ey * ey;
  if (len2 === 0) {
    const dx2 = p.x - s.a.x;
    const dy2 = p.y - s.a.y;
    return dx2 * dx2 + dy2 * dy2;
  }
  let t = ((p.x - s.a.x) * ex + (p.y - s.a.y) * ey) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = s.a.x + ex * t;
  const cy = s.a.y + ey * t;
  const dx = p.x - cx;
  const dy = p.y - cy;
  return dx * dx + dy * dy;
}
function shadowQuads(light, radius, segs) {
  const E = 2 * radius;
  const quads = [];
  for (const s of segs) {
    const ax = s.a.x;
    const ay = s.a.y;
    const bx = s.b.x;
    const by = s.b.y;
    const adx = ax - light.x;
    const ady = ay - light.y;
    const bdx = bx - light.x;
    const bdy = by - light.y;
    const al = dhypot(adx, ady);
    const bl = dhypot(bdx, bdy);
    if (al === 0 || bl === 0) continue;
    const aex = ax + adx / al * E;
    const aey = ay + ady / al * E;
    const bex = bx + bdx / bl * E;
    const bey = by + bdy / bl * E;
    quads.push([ax, ay, bx, by, bex, bey, aex, aey]);
  }
  return quads;
}

// src/scene/light.ts
var PointLight = class extends Node {
  type = "PointLight";
  radius;
  color;
  intensity;
  falloff;
  flicker;
  /** Current intensity after flicker — read by the LightLayer during draw. */
  litIntensity;
  rng;
  phase = 0;
  constructor(config = {}) {
    super(config);
    this.cosmetic = true;
    this.radius = config.radius ?? 160;
    this.color = config.color ?? "#ffe6b0";
    this.intensity = config.intensity ?? 1;
    this.falloff = config.falloff ?? 1;
    this.flicker = config.flicker ?? { amount: 0, speed: 0 };
    this.litIntensity = this.intensity;
    this.rng = new Rng(config.seed ?? 43);
  }
  onProcess(dt) {
    if (this.flicker.amount <= 0) {
      this.litIntensity = this.intensity;
      return;
    }
    this.phase += dt * this.flicker.speed;
    const wobble = dsin(this.phase) * 0.5 + (this.rng.float() - 0.5);
    const factor = 1 + wobble * this.flicker.amount;
    this.litIntensity = Math.max(0, this.intensity * factor);
  }
  serializeProps() {
    return {};
  }
};
var LightLayer = class extends Node {
  type = "LightLayer";
  ambient;
  softShadows;
  width;
  height;
  occluders = [];
  constructor(config = {}) {
    super(config);
    this.cosmetic = true;
    this.ambient = {
      color: config.ambient?.color ?? REGALIA_NIGHT.bg,
      level: config.ambient?.level ?? 0
    };
    this.softShadows = config.softShadows ?? false;
    this.width = config.width ?? 1280;
    this.height = config.height ?? 720;
  }
  /** Set the occluder edges (design-space segments) this layer casts shadows from. */
  setOccluders(segs) {
    this.occluders = segs;
  }
  draw(out, world) {
    const ambientFill = this.ambient.level >= 1 ? "#ffffff" : mixLinear(this.ambient.color, "#ffffff", clamp01(this.ambient.level));
    const ambient = {
      kind: "rect",
      x: 0,
      y: 0,
      w: this.width,
      h: this.height,
      fill: ambientFill,
      blend: "multiply",
      transform: IDENTITY,
      z: 0,
      layer: LAYER_LIGHT
    };
    out.push(ambient);
    for (const child of this.children) {
      if (!(child instanceof PointLight) || !child.visible) continue;
      const lt = child.localTransform();
      const lx = lt.e;
      const ly = lt.f;
      const radius = child.radius;
      const intensity = Math.max(0, Math.min(1, child.litIntensity));
      const tint = child.color;
      const core = mixLinear("#000000", tint, intensity);
      const mid = mixLinear("#000000", tint, intensity * 0.5);
      const edge = "#000000";
      const midStop = clamp01(0.6 / Math.max(0.01, child.falloff));
      const pool = {
        kind: "circle",
        cx: lx,
        cy: ly,
        radius,
        gradient: {
          type: "radial",
          cx: 0.5,
          cy: 0.5,
          r: 0.5,
          stops: [
            { offset: 0, color: core },
            { offset: midStop, color: mid },
            { offset: 1, color: edge }
          ]
        },
        blend: "screen",
        transform: world,
        z: 0,
        layer: LAYER_LIGHT
      };
      out.push(pool);
      if (this.occluders.length) {
        const culled = cullSegments({ x: lx, y: ly }, radius, this.occluders);
        const quads = shadowQuads({ x: lx, y: ly }, radius, culled);
        for (const q of quads) {
          out.push(shadowPoly(q, ambientFill, world, 1));
          if (this.softShadows) out.push(shadowPoly(expandQuad(q), ambientFill, world, 0.5));
        }
      }
    }
  }
};
var clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
function shadowPoly(points, fill, world, opacity) {
  const c = {
    kind: "poly",
    points,
    closed: true,
    fill,
    blend: "multiply",
    transform: world,
    z: 0,
    layer: LAYER_LIGHT
  };
  if (opacity !== 1) c.opacity = opacity;
  return c;
}
function expandQuad(q) {
  const midNearX = (q[0] + q[2]) / 2;
  const midNearY = (q[1] + q[3]) / 2;
  const spread = (fx, fy) => {
    const dx = fx - midNearX;
    const dy = fy - midNearY;
    const l = dhypot(dx, dy);
    if (l === 0) return [fx, fy];
    const px = -dy / l;
    const py = dx / l;
    const s = l * 0.08;
    return [fx + px * s, fy + py * s];
  };
  const [aex, aey] = spread(q[6], q[7]);
  const [bex, bey] = spread(q[4], q[5]);
  return [q[0], q[1], q[2], q[3], bex, bey, aex, aey];
}

// src/scene/registry.ts
var registry = /* @__PURE__ */ new Map();
function registerNode(type, factory) {
  registry.set(type, factory);
}
registerNode("Node", () => new Node());
registerNode("Sprite", () => new Sprite({ shape: { kind: "rect", w: 1, h: 1 } }));
registerNode("Text", () => new Text({ text: "" }));
registerNode("Camera2D", () => new Camera2D());
registerNode("Timer", () => new Timer({ duration: 1 }));
registerNode("AnimationPlayer", () => new AnimationPlayer());
registerNode("Bone2D", () => new Bone2D());
registerNode("ClipPlayer", () => new ClipPlayer());
registerNode("PointLight", () => new PointLight());
registerNode("LightLayer", () => new LightLayer());

// src/input/haptics.ts
var enabled = true;
function setHapticsEnabled(on) {
  enabled = on;
}

// src/physics/aabb.ts
var EPS = 1e-6;
var spanTiles = (lo, hi, ts) => [Math.floor(lo / ts), Math.floor((hi - EPS) / ts)];
function rectBlocked(map, x, y, w, h, solids = []) {
  const ts = map.tileSize;
  const [tx0, tx1] = spanTiles(x, x + w, ts);
  const [ty0, ty1] = spanTiles(y, y + h, ts);
  for (let ty = ty0; ty <= ty1; ty++)
    for (let tx = tx0; tx <= tx1; tx++) if (tileAt(map, tx, ty) === TILE.SOLID) return true;
  for (const s of solids) {
    if (s.oneway) continue;
    if (x < s.x + s.w - EPS && x + w > s.x + EPS && y < s.y + s.h - EPS && y + h > s.y + EPS) return true;
  }
  return false;
}
function moveRect(map, rect, dx, dy, opts = {}) {
  const ts = map.tileSize;
  const solids = opts.solids ?? [];
  let { x, y } = rect;
  const { w, h } = rect;
  let hitX = false;
  let hitY = false;
  let onWallLeft = false;
  let onWallRight = false;
  if (dx !== 0) {
    const [ty0, ty1] = spanTiles(y, y + h, ts);
    if (dx > 0) {
      let limit = x + dx;
      const [c0, c1] = [Math.floor((x + w) / ts), Math.floor((x + w + dx - EPS) / ts)];
      for (let tx = c0; tx <= c1; tx++)
        for (let ty = ty0; ty <= ty1; ty++)
          if (tileAt(map, tx, ty) === TILE.SOLID) limit = Math.min(limit, tx * ts - w);
      for (const s of solids)
        if (!s.oneway && s.y < y + h - EPS && s.y + s.h > y + EPS && s.x >= x + w - EPS) limit = Math.min(limit, s.x - w);
      if (limit < x + dx - EPS) {
        hitX = true;
        onWallRight = true;
      }
      x = Math.min(x + dx, limit);
    } else {
      let limit = x + dx;
      const [c0, c1] = [Math.floor((x - EPS) / ts), Math.floor((x + dx) / ts)];
      for (let tx = c0; tx >= c1; tx--)
        for (let ty = ty0; ty <= ty1; ty++)
          if (tileAt(map, tx, ty) === TILE.SOLID) limit = Math.max(limit, (tx + 1) * ts);
      for (const s of solids)
        if (!s.oneway && s.y < y + h - EPS && s.y + s.h > y + EPS && s.x + s.w <= x + EPS) limit = Math.max(limit, s.x + s.w);
      if (limit > x + dx + EPS) {
        hitX = true;
        onWallLeft = true;
      }
      x = Math.max(x + dx, limit);
    }
  }
  const prevBottom = y + h;
  let onFloor = false;
  let onCeiling = false;
  let floorSolid = -1;
  if (dy !== 0) {
    const [tx0, tx1] = spanTiles(x, x + w, ts);
    if (dy > 0) {
      let limit = y + dy;
      const [r0, r1] = [Math.floor(prevBottom / ts), Math.floor((prevBottom + dy - EPS) / ts)];
      for (let ty = r0; ty <= r1; ty++)
        for (let tx = tx0; tx <= tx1; tx++) {
          const t = tileAt(map, tx, ty);
          const blocks = t === TILE.SOLID || t === TILE.ONEWAY && !opts.dropThrough && prevBottom <= ty * ts + EPS;
          if (blocks) limit = Math.min(limit, ty * ts - h);
        }
      for (let i = 0; i < solids.length; i++) {
        const s = solids[i];
        const inX = s.x < x + w - EPS && s.x + s.w > x + EPS;
        if (!inX || s.y < prevBottom - EPS) continue;
        if (s.oneway && (opts.dropThrough || prevBottom > s.y + EPS)) continue;
        if (s.y - h < limit) {
          limit = s.y - h;
          floorSolid = i;
        }
      }
      if (limit < y + dy - EPS) {
        hitY = true;
        onFloor = true;
      } else floorSolid = -1;
      y = Math.min(y + dy, limit);
    } else {
      let limit = y + dy;
      const [r0, r1] = [Math.floor((y - EPS) / ts), Math.floor((y + dy) / ts)];
      for (let ty = r0; ty >= r1; ty--)
        for (let tx = tx0; tx <= tx1; tx++)
          if (tileAt(map, tx, ty) === TILE.SOLID) limit = Math.max(limit, (ty + 1) * ts);
      for (const s of solids)
        if (!s.oneway && s.x < x + w - EPS && s.x + s.w > x + EPS && s.y + s.h <= y + EPS) limit = Math.max(limit, s.y + s.h);
      if (limit > y + dy + EPS) {
        hitY = true;
        onCeiling = true;
      }
      y = Math.max(y + dy, limit);
    }
  }
  if (!onFloor) {
    const probe = groundAt(map, x, y, w, h, solids, opts.dropThrough ?? false);
    onFloor = probe.grounded;
    floorSolid = probe.solid;
  }
  const inset = 3;
  let hazard = false;
  {
    const [hx0, hx1] = spanTiles(x + inset, x + w - inset, ts);
    const [hy0, hy1] = spanTiles(y + inset, y + h - inset, ts);
    for (let ty = hy0; ty <= hy1 && !hazard; ty++)
      for (let tx = hx0; tx <= hx1 && !hazard; tx++) if (tileAt(map, tx, ty) === TILE.HAZARD) hazard = true;
  }
  return { x, y, hitX, hitY, onFloor, onCeiling, onWallLeft, onWallRight, hazard, floorSolid };
}
function groundAt(map, x, y, w, h, solids = [], dropThrough = false) {
  const ts = map.tileSize;
  const bottom = y + h;
  const [tx0, tx1] = spanTiles(x, x + w, ts);
  const ty = Math.floor((bottom + 1) / ts);
  for (let tx = tx0; tx <= tx1; tx++) {
    const t = tileAt(map, tx, ty);
    if (t === TILE.SOLID) return { grounded: true, solid: -1 };
    if (t === TILE.ONEWAY && !dropThrough && Math.abs(bottom - ty * ts) <= 1 + EPS) return { grounded: true, solid: -1 };
  }
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    const inX = s.x < x + w - EPS && s.x + s.w > x + EPS;
    if (inX && bottom <= s.y + 1 + EPS && bottom >= s.y - 1 - EPS) return { grounded: true, solid: i };
  }
  return { grounded: false, solid: -1 };
}

// src/render/webgl.ts
var PASSTHROUGH_FRAG = (
  /* glsl */
  `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_scene;
uniform sampler2D u_prev;
out vec4 fragColor;
void main() { fragColor = texture(u_prev, v_uv); }`
);
var WEBGL_EFFECTS = {
  /** Passthrough — no effect. */
  passthrough: PASSTHROUGH_FRAG,
  /** Pixelate: blockSize in pixels (default 4). setUniform('u_block', N) */
  pixelate: (
    /* glsl */
    `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_prev;
uniform vec2 u_resolution;
uniform float u_block;
out vec4 fragColor;
void main() {
  float block = max(1.0, u_block > 0.0 ? u_block : 4.0);
  vec2 px = floor(v_uv * u_resolution / block) * block / u_resolution;
  fragColor = texture(u_prev, px);
}`
  ),
  /** Vignette: darkens edges. setUniform('u_vignette', 0.0..1.0, default 0.4) */
  vignette: (
    /* glsl */
    `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_prev;
uniform float u_vignette;
out vec4 fragColor;
void main() {
  vec4 col = texture(u_prev, v_uv);
  vec2 uv = v_uv - 0.5;
  float d = dot(uv, uv);
  float strength = u_vignette > 0.0 ? u_vignette : 0.4;
  fragColor = col * (1.0 - d * strength * 4.0);
}`
  ),
  /** CRT scanlines + slight barrel distortion. u_time drives the scan roll. */
  crt: (
    /* glsl */
    `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_prev;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_crt_lines;    // scanline density, default 600
uniform float u_crt_warp;     // barrel strength, default 0.08
out vec4 fragColor;
void main() {
  float lines = u_crt_lines > 0.0 ? u_crt_lines : 600.0;
  float warp  = u_crt_warp  > 0.0 ? u_crt_warp  : 0.08;
  // barrel distortion
  vec2 uv = v_uv - 0.5;
  float r2 = dot(uv, uv);
  uv *= 1.0 + warp * r2;
  uv += 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec4 col = texture(u_prev, uv);
  // rolling scanlines
  float scan = sin((uv.y * lines + u_time * 40.0) * 3.14159) * 0.5 + 0.5;
  col.rgb *= 0.75 + 0.25 * scan;
  // slight green phosphor tint
  col.rgb = mix(col.rgb, col.rgb * vec3(0.9, 1.05, 0.85), 0.3);
  fragColor = col;
}`
  ),
  /** Chromatic aberration / RGB fringe. setUniform('u_aberration', 0..0.01, default 0.004) */
  chromaticAberration: (
    /* glsl */
    `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_prev;
uniform float u_aberration;
out vec4 fragColor;
void main() {
  float amt = u_aberration > 0.0 ? u_aberration : 0.004;
  vec2 dir = v_uv - 0.5;
  float r = texture(u_prev, v_uv + dir * amt * 2.0).r;
  float g = texture(u_prev, v_uv).g;
  float b = texture(u_prev, v_uv - dir * amt * 2.0).b;
  fragColor = vec4(r, g, b, 1.0);
}`
  ),
  /** Palette-shift / hue rotation. u_hue_shift in radians, driven by u_time for animation. */
  hueRotate: (
    /* glsl */
    `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_prev;
uniform float u_hue_shift; // radians; if 0 uses u_time
uniform float u_time;
out vec4 fragColor;
void main() {
  float angle = u_hue_shift != 0.0 ? u_hue_shift : u_time * 0.5;
  vec4 col = texture(u_prev, v_uv);
  // Hue rotate via Rodrigues in YIQ-ish space
  float c = cos(angle), s = sin(angle);
  mat3 m = mat3(
    0.299+0.701*c+0.168*s, 0.587-0.587*c+0.330*s, 0.114-0.114*c-0.497*s,
    0.299-0.299*c-0.328*s, 0.587+0.413*c+0.035*s, 0.114-0.114*c+0.292*s,
    0.299-0.300*c+1.250*s, 0.587-0.588*c-1.050*s, 0.114+0.886*c-0.203*s
  );
  fragColor = vec4(m * col.rgb, col.a);
}`
  ),
  /** Wave distortion (heat haze, underwater). setUniform('u_wave_amp', default 0.003) */
  wave: (
    /* glsl */
    `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_prev;
uniform float u_time;
uniform float u_wave_amp;
uniform float u_wave_freq;
out vec4 fragColor;
void main() {
  float amp  = u_wave_amp  > 0.0 ? u_wave_amp  : 0.003;
  float freq = u_wave_freq > 0.0 ? u_wave_freq : 8.0;
  vec2 uv = v_uv;
  uv.x += sin(uv.y * freq + u_time * 2.5) * amp;
  uv.y += cos(uv.x * freq + u_time * 2.5) * amp;
  fragColor = texture(u_prev, clamp(uv, 0.0, 1.0));
}`
  ),
  // ── Multi-pass bloom building blocks ───────────────────────────────────────
  // Use with setPipeline([brightpass, hblur, vblur, bloomComposite]).
  /** Bloom pass 1/4: extract bright pixels above threshold (default 0.6). */
  bloomBrightpass: (
    /* glsl */
    `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_prev;
uniform float u_bloom_threshold;
out vec4 fragColor;
void main() {
  vec4 col = texture(u_prev, v_uv);
  float lum = dot(col.rgb, vec3(0.2126, 0.7152, 0.0722));
  float thresh = u_bloom_threshold > 0.0 ? u_bloom_threshold : 0.55;
  float weight = smoothstep(thresh - 0.05, thresh + 0.05, lum);
  fragColor = col * weight;
}`
  ),
  /** Bloom pass 2/4: horizontal gaussian blur (13-tap). */
  bloomHBlur: (
    /* glsl */
    `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_prev;
uniform vec2 u_resolution;
uniform float u_bloom_spread;
out vec4 fragColor;
void main() {
  float spread = u_bloom_spread > 0.0 ? u_bloom_spread : 1.0;
  vec2 texel = vec2(spread / u_resolution.x, 0.0);
  const float W[7] = float[](0.0625, 0.125, 0.1875, 0.25, 0.1875, 0.125, 0.0625);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 7; i++)
    sum += texture(u_prev, clamp(v_uv + float(i-3) * texel, 0.0, 1.0)) * W[i];
  fragColor = sum;
}`
  ),
  /** Bloom pass 3/4: vertical gaussian blur (13-tap). */
  bloomVBlur: (
    /* glsl */
    `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_prev;
uniform vec2 u_resolution;
uniform float u_bloom_spread;
out vec4 fragColor;
void main() {
  float spread = u_bloom_spread > 0.0 ? u_bloom_spread : 1.0;
  vec2 texel = vec2(0.0, spread / u_resolution.y);
  const float W[7] = float[](0.0625, 0.125, 0.1875, 0.25, 0.1875, 0.125, 0.0625);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 7; i++)
    sum += texture(u_prev, clamp(v_uv + float(i-3) * texel, 0.0, 1.0)) * W[i];
  fragColor = sum;
}`
  ),
  /** Bloom pass 4/4: composite original + blurred bloom. u_bloom_intensity controls strength. */
  bloomComposite: (
    /* glsl */
    `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_scene;
uniform sampler2D u_prev;
uniform float u_bloom_intensity;
out vec4 fragColor;
void main() {
  vec4 scene = texture(u_scene, v_uv);
  vec4 bloom = texture(u_prev, v_uv);
  float intensity = u_bloom_intensity > 0.0 ? u_bloom_intensity : 0.8;
  fragColor = vec4(scene.rgb + bloom.rgb * intensity, scene.a);
}`
  )
};
var BLOOM_PIPELINE = [
  { shader: WEBGL_EFFECTS.bloomBrightpass },
  { shader: WEBGL_EFFECTS.bloomHBlur },
  { shader: WEBGL_EFFECTS.bloomVBlur },
  { shader: WEBGL_EFFECTS.bloomComposite }
];

// src/art/shapes.ts
function star(points, outer, inner, rotation = -Math.PI / 2) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rotation + i / (points * 2) * TAU;
    pts.push(dcos(a) * r, dsin(a) * r);
  }
  return pts;
}

// src/art/duotone.ts
function duotone(base, opts = {}) {
  const paper = opts.paper ?? REGALIA.paper;
  const ink = opts.ink ?? REGALIA.ink;
  return {
    base,
    light: mix(base, paper, opts.lift ?? 0.34),
    shade: mix(base, ink, opts.recess ?? 0.24),
    ink,
    shadow: withAlpha(ink, 0.18)
  };
}
var REGALIA_SCHEMES = {
  gold: duotone(REGALIA.gold, { paper: REGALIA.paper, ink: REGALIA.ink }),
  meadow: duotone(REGALIA.green, { paper: REGALIA.paper, ink: REGALIA.ink }),
  dusk: duotone(REGALIA.blue, { paper: REGALIA.paper, ink: REGALIA.ink }),
  rose: duotone(REGALIA.rose, { paper: REGALIA.paper, ink: REGALIA.ink }),
  bark: duotone(REGALIA.bark, { paper: REGALIA.paper, ink: REGALIA.ink })
};
var REGALIA_SCHEME_NAMES = Object.keys(REGALIA_SCHEMES);

// src/art/hero.ts
var TORSO_H = 56;
var HEAD_Y = -TORSO_H - 24;
var LEG_LEN = 46;
var FOOT_R = 11;
var HERO_FOOT_OFFSET = LEG_LEN + FOOT_R;
var ARM_FRONT_REST = -0.1;
var ARM_BACK_REST = 0.14;
var DEFAULT_SCHEME = duotone(REGALIA.blue);
var k = (t, v, ease) => ease ? { t, v, ease } : { t, v };
var tr = (target, channel, ...keys) => ({ target, channel, keys });
var REST = {
  "body/rotation": 0,
  "body/y": 0,
  "body/scaleX": 1,
  "body/scaleY": 1,
  "body/torso/rotation": 0,
  "body/torso/y": 0,
  "body/torso/scaleY": 1,
  "body/torso/head/rotation": 0,
  "body/torso/head/y": HEAD_Y,
  "body/torso/armBack/rotation": ARM_BACK_REST,
  "body/torso/armFront/rotation": ARM_FRONT_REST,
  "body/legBack/rotation": 0,
  "body/legFront/rotation": 0
};
function heroClip(duration, loop, moving, events) {
  const moved = new Set(moving.map((t) => `${t.target}/${t.channel}`));
  const held = Object.entries(REST).filter(([key]) => !moved.has(key)).map(([key, v]) => {
    const cut = key.lastIndexOf("/");
    return tr(key.slice(0, cut), key.slice(cut + 1), k(0, v));
  });
  return events ? { duration, loop, tracks: [...moving, ...held], events } : { duration, loop, tracks: [...moving, ...held] };
}
var idle = heroClip(2.6, "loop", [
  tr("body/torso", "scaleY", k(0, 1), k(1.3, 1.035, "sineInOut"), k(2.6, 1, "sineInOut")),
  tr("body/torso", "y", k(0, 0), k(1.3, -2, "sineInOut"), k(2.6, 0, "sineInOut")),
  tr("body/torso/head", "y", k(0, HEAD_Y), k(1.3, HEAD_Y - 3, "sineInOut"), k(2.6, HEAD_Y, "sineInOut")),
  tr("body/torso/armFront", "rotation", k(0, -0.1), k(1.3, -0.02, "sineInOut"), k(2.6, -0.1, "sineInOut")),
  tr("body/torso/armBack", "rotation", k(0, 0.14), k(1.3, 0.06, "sineInOut"), k(2.6, 0.14, "sineInOut"))
]);
var run = heroClip(0.52, "loop", [
  tr("body/torso", "rotation", k(0, 0.17), k(0.26, 0.2, "sineInOut"), k(0.52, 0.17, "sineInOut")),
  tr("body", "y", k(0, 0), k(0.13, -4, "sineInOut"), k(0.26, 0, "sineInOut"), k(0.39, -4, "sineInOut"), k(0.52, 0, "sineInOut")),
  tr("body/legFront", "rotation", k(0, -0.72), k(0.26, 0.72, "sineInOut"), k(0.52, -0.72, "sineInOut")),
  tr("body/legBack", "rotation", k(0, 0.72), k(0.26, -0.72, "sineInOut"), k(0.52, 0.72, "sineInOut")),
  tr("body/torso/armFront", "rotation", k(0, 0.55), k(0.26, -0.55, "sineInOut"), k(0.52, 0.55, "sineInOut")),
  tr("body/torso/armBack", "rotation", k(0, -0.55), k(0.26, 0.55, "sineInOut"), k(0.52, -0.55, "sineInOut")),
  tr("body/torso/head", "rotation", k(0, 0.05), k(0.26, 0, "sineInOut"), k(0.52, 0.05, "sineInOut"))
]);
var jump = heroClip(0.42, "once", [
  tr("body", "scaleY", k(0, 1), k(0.18, 1.14, "backOut"), k(0.42, 1.1)),
  tr("body", "scaleX", k(0, 1), k(0.18, 0.9, "sineOut"), k(0.42, 0.92)),
  tr("body", "y", k(0, 0), k(0.2, -6, "sineOut"), k(0.42, -4)),
  tr("body/torso", "rotation", k(0, 0.05), k(0.42, 0.07, "sineOut")),
  tr("body/torso/armFront", "rotation", k(0, -0.1), k(0.2, -2.6, "sineOut"), k(0.42, -2.55)),
  tr("body/torso/armBack", "rotation", k(0, 0.14), k(0.2, 2.55, "sineOut"), k(0.42, 2.5)),
  tr("body/legFront", "rotation", k(0, 0), k(0.22, -0.5, "sineOut"), k(0.42, -0.42)),
  tr("body/legBack", "rotation", k(0, 0), k(0.22, -0.72, "sineOut"), k(0.42, -0.66))
]);
var fall = heroClip(0.7, "loop", [
  tr("body", "scaleY", k(0, 1.06), k(0.35, 1, "sineInOut"), k(0.7, 1.06, "sineInOut")),
  tr("body", "scaleX", k(0, 0.96), k(0.35, 1, "sineInOut"), k(0.7, 0.96, "sineInOut")),
  tr("body/torso/armFront", "rotation", k(0, -2.3), k(0.35, -2.5, "sineInOut"), k(0.7, -2.3, "sineInOut")),
  tr("body/torso/armBack", "rotation", k(0, 2.35), k(0.35, 2.15, "sineInOut"), k(0.7, 2.35, "sineInOut")),
  tr("body/legFront", "rotation", k(0, 0.5), k(0.35, 0.62, "sineInOut"), k(0.7, 0.5, "sineInOut")),
  tr("body/legBack", "rotation", k(0, -0.4), k(0.35, -0.52, "sineInOut"), k(0.7, -0.4, "sineInOut")),
  tr("body/torso/head", "y", k(0, HEAD_Y - 2), k(0.35, HEAD_Y - 4, "sineInOut"), k(0.7, HEAD_Y - 2, "sineInOut"))
]);
var wallSlide = heroClip(0.6, "loop", [
  tr("body", "rotation", k(0, 0.08), k(0.3, 0.1, "sineInOut"), k(0.6, 0.08, "sineInOut")),
  tr("body", "y", k(0, 0), k(0.3, 2, "sineInOut"), k(0.6, 0, "sineInOut")),
  tr("body/torso", "rotation", k(0, 0.04), k(0.6, 0.04)),
  tr("body/torso/armFront", "rotation", k(0, -1.55), k(0.3, -1.62, "sineInOut"), k(0.6, -1.55, "sineInOut")),
  tr("body/torso/armBack", "rotation", k(0, 0.5), k(0.6, 0.5)),
  tr("body/legFront", "rotation", k(0, 0.4), k(0.3, 0.46, "sineInOut"), k(0.6, 0.4, "sineInOut")),
  tr("body/legBack", "rotation", k(0, 0.16), k(0.3, 0.22, "sineInOut"), k(0.6, 0.16, "sineInOut"))
]);
var death = heroClip(
  1,
  "once",
  [
    tr("body", "rotation", k(0, 0), k(0.7, -1.45, "backOut"), k(1, -1.4)),
    tr("body", "y", k(0, 0), k(0.7, 16, "sineOut"), k(1, 18)),
    tr("body", "scaleY", k(0, 1), k(0.7, 0.9, "sineOut"), k(1, 0.88)),
    tr("body/torso", "rotation", k(0, 0), k(1, -0.28, "sineOut")),
    tr("body/torso", "scaleY", k(0, 1), k(1, 0.82, "sineOut")),
    tr("body/torso/head", "rotation", k(0, 0), k(1, 0.5, "sineOut")),
    tr("body/torso/armFront", "rotation", k(0, -0.1), k(1, 0.9, "sineOut")),
    tr("body/torso/armBack", "rotation", k(0, 0.14), k(1, 1.15, "sineOut")),
    tr("body/legFront", "rotation", k(0, 0), k(1, -0.6, "sineOut")),
    tr("body/legBack", "rotation", k(0, 0), k(1, 0.55, "sineOut"))
  ],
  [{ t: 0.5, name: "dead" }]
);
var spawn = heroClip(
  0.72,
  "once",
  [
    tr("body", "scaleX", k(0, 0), k(0.4, 1.12, "backOut"), k(0.72, 1)),
    tr("body", "scaleY", k(0, 0), k(0.4, 1.16, "backOut"), k(0.56, 0.94, "sineInOut"), k(0.72, 1)),
    tr("body", "y", k(0, -18), k(0.4, 2, "sineOut"), k(0.56, -2, "sineInOut"), k(0.72, 0)),
    tr("body/torso", "scaleY", k(0, 1), k(0.46, 0.86, "sineOut"), k(0.72, 1, "sineInOut")),
    tr("body/torso/armFront", "rotation", k(0, 0.4), k(0.72, -0.1, "sineOut")),
    tr("body/torso/armBack", "rotation", k(0, -0.4), k(0.72, 0.14, "sineOut")),
    tr("body/legFront", "rotation", k(0, -0.3), k(0.72, 0, "sineOut")),
    tr("body/legBack", "rotation", k(0, 0.3), k(0.72, 0, "sineOut"))
  ],
  [{ t: 0.62, name: "spawned" }]
);
var HERO_CLIPS = { idle, run, jump, fall, wallSlide, death, spawn };
var HERO_STATES = Object.keys(HERO_CLIPS);

// src/art/overpassMetrics.ts
var OVERPASS_600 = {
  family: "Overpass",
  weight: 600,
  unitsPerEm: 2e3,
  capHeight: 1400,
  ascent: 1766,
  descent: -766,
  defaultAdvance: 1127,
  advance: {
    "0": 1305,
    "1": 782,
    "2": 1223,
    "3": 1201,
    "4": 1271,
    "5": 1228,
    "6": 1217,
    "7": 1063,
    "8": 1246,
    "9": 1217,
    " ": 490,
    "!": 582,
    '"': 859,
    "#": 1392,
    "$": 1197,
    "%": 1715,
    "&": 1399,
    "'": 470,
    "(": 725,
    ")": 725,
    "*": 1092,
    "+": 1278,
    ",": 482,
    "-": 819,
    ".": 474,
    "/": 1023,
    ":": 474,
    ";": 474,
    "<": 1278,
    "=": 1278,
    ">": 1278,
    "?": 1023,
    "@": 1652,
    "A": 1408,
    "B": 1358,
    "C": 1283,
    "D": 1402,
    "E": 1232,
    "F": 1141,
    "G": 1367,
    "H": 1428,
    "I": 583,
    "J": 1107,
    "K": 1384,
    "L": 1128,
    "M": 1615,
    "N": 1430,
    "O": 1450,
    "P": 1271,
    "Q": 1450,
    "R": 1363,
    "S": 1217,
    "T": 1192,
    "U": 1408,
    "V": 1344,
    "W": 1690,
    "X": 1306,
    "Y": 1339,
    "Z": 1286,
    "[": 774,
    "\\": 1023,
    "]": 774,
    "^": 1278,
    "_": 988,
    "`": 866,
    "a": 1094,
    "b": 1144,
    "c": 1055,
    "d": 1144,
    "e": 1102,
    "f": 704,
    "g": 1145,
    "h": 1164,
    "i": 546,
    "j": 546,
    "k": 1100,
    "l": 562,
    "m": 1732,
    "n": 1164,
    "o": 1127,
    "p": 1148,
    "q": 1145,
    "r": 815,
    "s": 969,
    "t": 775,
    "u": 1164,
    "v": 1085,
    "w": 1474,
    "x": 1114,
    "y": 1110,
    "z": 1061,
    "{": 759,
    "|": 582,
    "}": 759,
    "~": 1278,
    "\u2013": 1008,
    "\u2014": 1168,
    "\u2018": 482,
    "\u2019": 482,
    "\u201C": 934,
    "\u201D": 934,
    "\xB7": 474,
    "\u2022": 850,
    "\u2026": 2036,
    "\u20AC": 1260,
    "\xA3": 1203,
    "\xA5": 1186,
    "\u2122": 1655,
    "\xA9": 1706,
    "\xAE": 1706,
    "\xB0": 828,
    "\xD7": 1278
  }
};

// src/art/cardGlyphs.ts
function group() {
  const n = new Node({ name: "glyph" });
  n.cosmetic = true;
  return n;
}
var coin = (s) => {
  const g = group();
  g.addChild(new Sprite({ shape: { kind: "circle", radius: 10 }, fill: s.base, stroke: s.ink, strokeWidth: 2 }));
  g.addChild(new Sprite({ shape: { kind: "circle", radius: 4.6 }, fill: s.light }));
  return g;
};
var cube2 = (s) => {
  const g = group();
  g.addChild(new Sprite({ shape: { kind: "poly", points: [0, -11, 11, -5, 0, 1, -11, -5] }, fill: s.light }));
  g.addChild(new Sprite({ shape: { kind: "poly", points: [-11, -5, 0, 1, 0, 11, -11, 5] }, fill: s.base }));
  g.addChild(new Sprite({ shape: { kind: "poly", points: [11, -5, 0, 1, 0, 11, 11, 5] }, fill: s.shade }));
  return g;
};
var flame = (s) => {
  const g = group();
  g.addChild(new Sprite({ shape: { kind: "path", d: "M0 -10 C-7 -5 -6 6 0 10 C6 6 7 -5 0 -10 Z" }, fill: s.base }));
  g.addChild(new Sprite({ shape: { kind: "path", d: "M0 -1 C-3 1 -3 5 0 7 C3 5 3 1 0 -1 Z" }, fill: s.light }));
  return g;
};
var spark = (s) => {
  const g = group();
  g.addChild(new Sprite({ shape: { kind: "poly", points: star(4, 11, 3.6) }, fill: s.base }));
  g.addChild(new Sprite({ shape: { kind: "circle", radius: 2.6 }, fill: s.light }));
  return g;
};
var users = (s) => {
  const g = group();
  g.addChild(new Sprite({ pos: { x: 4, y: -2 }, shape: { kind: "circle", radius: 4 }, fill: s.shade }));
  g.addChild(new Sprite({ pos: { x: 4, y: 8 }, shape: { kind: "path", d: "M-6 2 C-6 -5 6 -5 6 2 Z" }, fill: s.shade }));
  g.addChild(new Sprite({ pos: { x: -3, y: 0 }, shape: { kind: "circle", radius: 4.6 }, fill: s.base }));
  g.addChild(new Sprite({ pos: { x: -3, y: 10 }, shape: { kind: "path", d: "M-7 3 C-7 -5 7 -5 7 3 Z" }, fill: s.base }));
  return g;
};
var ring = (s) => {
  const g = group();
  g.addChild(new Sprite({ shape: { kind: "circle", radius: 10 }, fill: s.base }));
  g.addChild(new Sprite({ shape: { kind: "circle", radius: 5.2 }, fill: s.light }));
  g.addChild(new Sprite({ shape: { kind: "circle", radius: 1.8 }, fill: s.base }));
  return g;
};
var DEFAULT_GLYPHS = { coin, cube: cube2, flame, spark, users, ring };

// src/art/card.ts
var ROLES = {
  cash: REGALIA.gold,
  product: REGALIA.green,
  growth: REGALIA.green,
  burn: REGALIA.rose,
  danger: REGALIA.rose,
  tech: REGALIA.blue,
  material: REGALIA.bark
};
var CARD_DAY = {
  ground: REGALIA.mist,
  ink: REGALIA.ink,
  inkSoft: REGALIA.soft,
  line: REGALIA.line,
  panel: REGALIA.cloud,
  artFill: REGALIA.cloud,
  chipFill: REGALIA.ink,
  chipInk: REGALIA.paper,
  outline: REGALIA.ink,
  roles: ROLES
};
var CARD_NIGHT = {
  ground: REGALIA.night,
  ink: REGALIA.paperInk,
  inkSoft: REGALIA.softInk,
  line: REGALIA.darkLine,
  panel: REGALIA.shade,
  artFill: REGALIA.shade,
  chipFill: REGALIA.paperInk,
  chipInk: REGALIA.night,
  outline: REGALIA.darkLine,
  roles: ROLES
};
var CARD_TEMPLATE = {
  width: 300,
  gutter: 24,
  gap: 16,
  radius: 18,
  metric: OVERPASS_600,
  fontFamily: OVERPASS_600.family,
  titleSize: 26,
  bodySize: 15,
  chipSize: 14,
  flavorSize: 13,
  lineFactor: 1.32,
  chipHeight: 30,
  chipPadX: 14,
  chipGap: 8,
  glyphSize: 22,
  rowGap: 10,
  panelPad: 14,
  triggerW: 40,
  strokeW: 2.5,
  theme: CARD_DAY,
  glyphs: DEFAULT_GLYPHS
};

// src/audio/pcm.ts
var SAMPLE_RATE = 44100;
function createStereo(durationSec, sampleRate = SAMPLE_RATE) {
  const n = Math.max(0, Math.round(durationSec * sampleRate));
  return { sampleRate, left: new Float32Array(n), right: new Float32Array(n) };
}
function panGains(pan) {
  const p = (clamp(pan, -1, 1) + 1) * 0.5;
  const a = p * (Math.PI / 2);
  return { l: dcos(a), r: dsin(a) };
}
function mixMono(bus, sig, startSample, gain = 1, pan = 0) {
  const { l, r } = panGains(pan);
  const gl = gain * l;
  const gr = gain * r;
  const N = bus.left.length;
  const start = Math.round(startSample);
  for (let i = 0; i < sig.length; i++) {
    const j = start + i;
    if (j < 0) continue;
    if (j >= N) break;
    const s = sig[i];
    bus.left[j] += s * gl;
    bus.right[j] += s * gr;
  }
}
function peak(buf) {
  let p = 0;
  const { left, right } = buf;
  for (let i = 0; i < left.length; i++) {
    const a = left[i] < 0 ? -left[i] : left[i];
    if (a > p) p = a;
    const b = right[i] < 0 ? -right[i] : right[i];
    if (b > p) p = b;
  }
  return p;
}
function softClip(x) {
  return x / Math.sqrt(1 + x * x);
}
function softClipInPlace(buf) {
  const { left, right } = buf;
  for (let i = 0; i < left.length; i++) {
    left[i] = softClip(left[i]);
    right[i] = softClip(right[i]);
  }
}
function normalize(buf, target = 0.89) {
  const p = peak(buf);
  if (p < 1e-9) return;
  const g = target / p;
  const { left, right } = buf;
  for (let i = 0; i < left.length; i++) {
    left[i] *= g;
    right[i] *= g;
  }
}

// src/audio/synth.ts
function resolve(s) {
  return {
    freq: s.freq ?? 220,
    wave: s.wave ?? "sine",
    duty: s.duty ?? 0.5,
    attack: Math.max(0, s.attack ?? 5e-3),
    decay: Math.max(0, s.decay ?? 0),
    sustain: Math.max(0, s.sustain ?? 0.08),
    release: Math.max(0, s.release ?? 0.1),
    sustainLevel: s.sustainLevel ?? 1,
    envCurve: Math.max(0, s.envCurve ?? 0),
    punch: s.punch ?? 0,
    volume: s.volume ?? 0.5,
    slide: s.slide ?? 0,
    slideAccel: s.slideAccel ?? 0,
    pitchJump: s.pitchJump ?? 0,
    pitchJumpTime: s.pitchJumpTime ?? 0,
    vibrato: s.vibrato ?? 0,
    vibratoFreq: s.vibratoFreq ?? 6,
    repeat: Math.max(0, s.repeat ?? 0),
    detune: s.detune ?? 0,
    sub: Math.max(0, s.sub ?? 0),
    noise: s.noise ?? 0,
    shapeCurve: Math.max(0.01, s.shapeCurve ?? 1),
    fm: s.fm ?? 0,
    fmFreq: s.fmFreq ?? 0,
    tremolo: s.tremolo ?? 0,
    tremoloFreq: s.tremoloFreq ?? 8,
    bitCrush: Math.max(0, Math.floor(s.bitCrush ?? 0)),
    lowpass: s.lowpass ?? 0,
    highpass: s.highpass ?? 0,
    filterEnv: s.filterEnv ?? 0,
    filterEnvTime: Math.max(1e-4, s.filterEnvTime ?? 0.1),
    delay: Math.max(0, s.delay ?? 0),
    delayFeedback: Math.min(0.95, Math.max(0, s.delayFeedback ?? 0))
  };
}
function semis(n) {
  return dexp2(n / 12);
}
function waveAt(wave, p, duty, rng) {
  switch (wave) {
    case "sine":
      return dsin(TAU * p);
    case "saw":
      return 2 * p - 1;
    case "square":
      return p < duty ? 1 : -1;
    case "triangle": {
      const t = p < 0.5 ? p * 2 : 2 - p * 2;
      return t * 2 - 1;
    }
    case "noise":
      return rng.float() * 2 - 1;
  }
}
function renderSound(spec, opts = {}) {
  const r = resolve(spec);
  const sr = opts.sampleRate ?? SAMPLE_RATE;
  const rng = opts.rng ?? new Rng(24301);
  const body = r.attack + r.decay + r.sustain + r.release;
  const tail = r.delay > 0 ? r.delay * 6 : 0;
  const totalSec = body + tail + 0.01;
  const n = Math.max(1, Math.round(totalSec * sr));
  const out = new Float32Array(n);
  const dt = 1 / sr;
  let phase = 0;
  let phase2 = 0;
  let phaseSub = 0;
  const detuneMul = r.detune !== 0 ? semis(r.detune / 100) : 1;
  let held = 0;
  let lpY = 0;
  let hpY = 0;
  let hpXPrev = 0;
  const lpA = r.lowpass > 0 ? cutoffCoeff(r.lowpass, sr) : 1;
  const hpA = r.highpass > 0 ? 1 - cutoffCoeff(r.highpass, sr) : 0;
  const nyquist = sr * 0.5;
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    let env = adsr(t, r);
    if (r.punch > 0) env *= 1 + r.punch * Math.max(0, 1 - t / Math.max(1e-4, r.attack + r.decay));
    if (r.tremolo > 0) env *= 1 - r.tremolo * 0.5 * (1 - dsin(TAU * r.tremoloFreq * t));
    const pt = r.repeat > 0 ? t - Math.floor(t / r.repeat) * r.repeat : t;
    const prog = body > 0 ? pt / body : 0;
    let f = r.freq * semis(r.slide * prog + r.slideAccel * prog * prog);
    if (r.pitchJump !== 0 && pt >= r.pitchJumpTime) f *= semis(r.pitchJump);
    if (r.vibrato > 0) f *= semis(r.vibrato * dsin(TAU * r.vibratoFreq * t));
    if (r.fm > 0) f += r.fm * dsin(TAU * r.fmFreq * t);
    if (f < 0) f = 0;
    else if (f > nyquist) f = nyquist;
    phase += f * dt;
    phase -= Math.floor(phase);
    let s = waveAt(r.wave, phase, r.duty, rng);
    if (r.detune !== 0) {
      phase2 += f * detuneMul * dt;
      phase2 -= Math.floor(phase2);
      s = (s + waveAt(r.wave, phase2, r.duty, rng)) * 0.5;
    }
    if (r.sub > 0) {
      phaseSub += f * 0.5 * dt;
      phaseSub -= Math.floor(phaseSub);
      s = s * (1 - r.sub * 0.5) + dsin(TAU * phaseSub) * r.sub;
    }
    if (r.noise > 0) s = s * (1 - r.noise) + (rng.float() * 2 - 1) * r.noise;
    if (r.shapeCurve !== 1) s = (s < 0 ? -1 : 1) * dpow(s < 0 ? -s : s, r.shapeCurve);
    s *= env * r.volume;
    if (r.bitCrush > 0) {
      if (i % r.bitCrush === 0) held = s;
      s = held;
    }
    out[i] = s;
  }
  if (r.lowpass > 0) {
    if (r.filterEnv !== 0) {
      const tau = r.filterEnvTime;
      const maxFc = nyquist * 0.99;
      for (let i = 0; i < n; i++) {
        const fc = r.lowpass * dexp2(r.filterEnv * dexp(-i * dt / tau));
        const a = cutoffCoeff(fc < 1 ? 1 : fc > maxFc ? maxFc : fc, sr);
        lpY += a * (out[i] - lpY);
        out[i] = lpY;
      }
    } else {
      for (let i = 0; i < n; i++) {
        lpY += lpA * (out[i] - lpY);
        out[i] = lpY;
      }
    }
  }
  if (r.highpass > 0) {
    for (let i = 0; i < n; i++) {
      hpY = hpA * (hpY + out[i] - hpXPrev);
      hpXPrev = out[i];
      out[i] = hpY;
    }
  }
  if (r.delay > 0) {
    const d = Math.max(1, Math.round(r.delay * sr));
    for (let i = d; i < n; i++) out[i] += out[i - d] * r.delayFeedback;
  }
  return out;
}
function cutoffCoeff(fc, sr) {
  const x = TAU * fc * (1 / sr);
  return x / (x + 1);
}
function expShape(p, c) {
  if (c <= 0) return p;
  return (1 - dexp(-c * p)) / (1 - dexp(-c));
}
function adsr(t, r) {
  const a = r.attack;
  const d = r.decay;
  const s = r.sustain;
  const rel = r.release;
  if (t < a) return a > 0 ? t / a : 1;
  if (t < a + d) return d > 0 ? 1 + (r.sustainLevel - 1) * expShape((t - a) / d, r.envCurve) : r.sustainLevel;
  if (t < a + d + s) return r.sustainLevel;
  const rt = t - a - d - s;
  if (rt < rel) return rel > 0 ? r.sustainLevel * (1 - expShape(rt / rel, r.envCurve)) : 0;
  return 0;
}

// src/audio/theory.ts
var NAMES = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  "E#": 5,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
  Cb: 11,
  "B#": 0
};
function noteToMidi(name) {
  const m = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(name.trim());
  if (!m) throw new Error(`bad note name: ${JSON.stringify(name)}`);
  const letter = m[1].toUpperCase();
  const pc = NAMES[letter + (m[2] || "")];
  if (pc === void 0) throw new Error(`bad note name: ${JSON.stringify(name)}`);
  const octave = parseInt(m[3], 10);
  return pc + (octave + 1) * 12;
}
function midiToFreq(midi, a4 = 440) {
  return a4 * dexp2((midi - 69) / 12);
}
function pitchToFreq(pitch, a4 = 440) {
  return midiToFreq(typeof pitch === "number" ? pitch : noteToMidi(pitch), a4);
}

// src/audio/reverb.ts
var COMB_TUNING = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
var ALLPASS_TUNING = [556, 441, 341, 225];
var STEREO_SPREAD = 23;
var FIXED_GAIN = 0.015;
var Comb = class {
  constructor(size, feedback, damp) {
    this.feedback = feedback;
    this.damp = damp;
    this.buf = new Float32Array(Math.max(1, size));
  }
  feedback;
  damp;
  buf;
  idx = 0;
  store = 0;
  process(x) {
    const y = this.buf[this.idx];
    this.store = y * (1 - this.damp) + this.store * this.damp;
    this.buf[this.idx] = x + this.store * this.feedback;
    this.idx = (this.idx + 1) % this.buf.length;
    return y;
  }
};
var Allpass = class {
  constructor(size, feedback = 0.5) {
    this.feedback = feedback;
    this.buf = new Float32Array(Math.max(1, size));
  }
  feedback;
  buf;
  idx = 0;
  process(x) {
    const bufout = this.buf[this.idx];
    const y = -x + bufout;
    this.buf[this.idx] = x + bufout * this.feedback;
    this.idx = (this.idx + 1) % this.buf.length;
    return y;
  }
};
function bank(sr, feedback, damp, spread) {
  const scale = sr / 44100;
  const combs = COMB_TUNING.map((t) => new Comb(Math.round((t + spread) * scale), feedback, damp));
  const aps = ALLPASS_TUNING.map((t) => new Allpass(Math.round((t + spread) * scale), 0.5));
  return { combs, aps };
}
function* reverbSteps(buf, opts = {}, window2 = 8192) {
  const wet = clamp(opts.wet ?? 0.25, 0, 1);
  const room = clamp(opts.roomSize ?? 0.7, 0, 1);
  const damp = clamp(opts.damp ?? 0.5, 0, 1) * 0.4;
  const feedback = 0.7 + room * 0.28;
  const sr = buf.sampleRate;
  const L = bank(sr, feedback, damp, 0);
  const R = bank(sr, feedback, damp, STEREO_SPREAD);
  const n = buf.left.length;
  const win = Math.max(1, window2);
  for (let i = 0; i < n; i++) {
    const send = (buf.left[i] + buf.right[i]) * FIXED_GAIN;
    let wl = 0;
    for (const c of L.combs) wl += c.process(send);
    for (const a of L.aps) wl = a.process(wl);
    let wr = 0;
    for (const c of R.combs) wr += c.process(send);
    for (const a of R.aps) wr = a.process(wr);
    buf.left[i] = buf.left[i] * (1 - wet) + wl * wet;
    buf.right[i] = buf.right[i] * (1 - wet) + wr * wet;
    if ((i + 1) % win === 0) yield;
  }
}
function* reverbSendSteps(dry, send, opts = {}, window2 = 8192) {
  const ret = clamp(opts.wet ?? 0.25, 0, 1);
  const room = clamp(opts.roomSize ?? 0.7, 0, 1);
  const damp = clamp(opts.damp ?? 0.5, 0, 1) * 0.4;
  const feedback = 0.7 + room * 0.28;
  const sr = dry.sampleRate;
  const L = bank(sr, feedback, damp, 0);
  const R = bank(sr, feedback, damp, STEREO_SPREAD);
  const n = dry.left.length;
  const win = Math.max(1, window2);
  for (let i = 0; i < n; i++) {
    const s = (send.left[i] + send.right[i]) * FIXED_GAIN;
    let wl = 0;
    for (const c of L.combs) wl += c.process(s);
    for (const a of L.aps) wl = a.process(wl);
    let wr = 0;
    for (const c of R.combs) wr += c.process(s);
    for (const a of R.aps) wr = a.process(wr);
    dry.left[i] += wl * ret;
    dry.right[i] += wr * ret;
    if ((i + 1) % win === 0) yield;
  }
}

// src/audio/music.ts
function patternBeats(pattern) {
  let b = 0;
  for (const n of pattern) b += n.beats;
  return b;
}
function trackBeats(track) {
  let b = 0;
  for (const idx of track.sequence) b += patternBeats(track.patterns[idx] ?? []);
  return b;
}
function songBeats(song) {
  let max = 0;
  for (const t of song.tracks) max = Math.max(max, trackBeats(t));
  return max;
}
function songDuration(song) {
  return songBeats(song) * 60 / song.bpm;
}
async function renderSongAsync(song, opts = {}) {
  const batch = Math.max(1, Math.floor(opts.yieldEvery ?? 1));
  const it = renderSongSteps(song, opts);
  let units = 0;
  let step = it.next();
  while (!step.done) {
    if (++units % batch === 0) await yieldToScheduler();
    step = it.next();
  }
  return step.value;
}
function* renderSongSteps(song, opts) {
  const sr = opts.sampleRate ?? SAMPLE_RATE;
  const a4 = song.a4 ?? 440;
  const secPerBeat = 60 / song.bpm;
  const tail = song.tailSec ?? 2;
  const durSec = songDuration(song) + tail;
  const bus = createStereo(durSec, sr);
  const swing = Math.max(0, Math.min(1, song.swing ?? 0));
  const humanize = Math.max(0, Math.min(1, song.humanize ?? 0));
  const velBright = Math.max(0, Math.min(1, song.velBrightness ?? 0.5));
  const useSends = song.tracks.some((t) => t.reverbSend !== void 0);
  const sendBus = useSends ? createStereo(durSec, sr) : null;
  for (let ti = 0; ti < song.tracks.length; ti++) {
    const track = song.tracks[ti];
    const gain = track.gain ?? 0.7;
    const pan = track.pan ?? 0;
    const send = Math.max(0, Math.min(1, track.reverbSend ?? 0));
    const rng = new Rng(5292449 ^ (ti + 1) * 2654435769);
    let beat = 0;
    for (const idx of track.sequence) {
      const pattern = track.patterns[idx];
      if (!pattern) continue;
      for (const note of pattern) {
        if (note.pitch !== null && note.pitch !== void 0) {
          const eighth = Math.round(beat * 2);
          const onOff8 = Math.abs(beat * 2 - eighth) < 1e-4 && eighth % 2 === 1;
          const swingBeat = onOff8 ? beat + swing * 0.2 : beat;
          const timeJitter = humanize > 0 ? rng.range(-1, 1) * humanize * 0.012 : 0;
          const startSample = Math.round((swingBeat * secPerBeat + timeJitter) * sr);
          const noteSec = note.beats * secPerBeat;
          const velJitter = humanize > 0 ? rng.range(-1, 1) * humanize * 0.12 : 0;
          const vel = Math.max(0.05, Math.min(1, (note.vel ?? 1) + velJitter));
          const pitches = Array.isArray(note.pitch) ? note.pitch : [note.pitch];
          const attack = track.instrument.attack ?? 5e-3;
          const decay = track.instrument.decay ?? 0;
          const sustain = Math.max(0.01, noteSec - attack - decay);
          const baseLp = track.instrument.lowpass;
          const lp = baseLp && velBright > 0 ? baseLp * (1 - velBright * (1 - vel)) : baseLp;
          for (const p of pitches) {
            const spec = {
              ...track.instrument,
              freq: pitchToFreq(p, a4),
              sustain,
              volume: (track.instrument.volume ?? 0.5) * vel,
              ...lp !== void 0 ? { lowpass: lp } : {}
            };
            const sig = renderSound(spec, { rng, sampleRate: sr });
            const at = Math.max(0, startSample);
            mixMono(bus, sig, at, gain, pan);
            if (sendBus && send > 0) mixMono(sendBus, sig, at, gain * send, pan);
          }
          yield;
        }
        beat += note.beats;
      }
    }
  }
  if (song.sidechain) {
    const depth = Math.max(0, Math.min(1, song.sidechain.depth ?? 0.5));
    const cycleSec = (song.sidechain.beatsPerCycle ?? 1) * secPerBeat;
    yield* pumpSteps(bus, cycleSec, depth);
  }
  if (song.reverb) {
    if (sendBus) yield* reverbSendSteps(bus, sendBus, song.reverb, RENDER_WINDOW);
    else yield* reverbSteps(bus, song.reverb, RENDER_WINDOW);
  }
  if (song.master) yield* masterEqSteps(bus, song.master);
  if (song.master?.compress) yield* compressorSteps(bus, song.master.compress);
  softClipInPlace(bus);
  normalize(bus, opts.normalizePeak ?? 0.89);
  return bus;
}
var RENDER_WINDOW = 8192;
function yieldToScheduler() {
  return new Promise((resolve2) => {
    if (typeof MessageChannel !== "undefined") {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => {
        ch.port1.close();
        resolve2();
      };
      ch.port2.postMessage(0);
    } else if (typeof setTimeout !== "undefined") {
      setTimeout(resolve2, 0);
    } else {
      queueMicrotask(resolve2);
    }
  });
}
function* compressorSteps(bus, amount) {
  const amt = Math.max(0, Math.min(1, amount));
  const sr = bus.sampleRate;
  const threshold = dbToLin(-20);
  const ratio = 2 + amt * 3;
  const aAtt = dexp(-1 / (sr * 5e-3));
  const aRel = dexp(-1 / (sr * 0.15));
  const makeup = dbToLin(amt * 6);
  let env = 0;
  const L = bus.left;
  const R = bus.right;
  for (let i = 0; i < L.length; i++) {
    const x = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    const coeff = x > env ? aAtt : aRel;
    env = coeff * env + (1 - coeff) * x;
    let gain = 1;
    if (env > threshold) {
      const over = env / threshold;
      const compressed = threshold * dpow(over, 1 / ratio);
      gain = compressed / env;
    }
    const g = gain * makeup;
    L[i] *= g;
    R[i] *= g;
    if ((i + 1) % RENDER_WINDOW === 0) yield;
  }
}
function dbToLin(db) {
  return dexp2(db / 6.020599913);
}
function* masterEqSteps(bus, m) {
  const sr = bus.sampleRate;
  const lowCut = Math.max(0, m.lowCut ?? 0);
  const presence = Math.max(0, m.presence ?? 0);
  const air = Math.max(0, m.air ?? 0);
  const coeff = (fc) => {
    const x = TAU * fc * (1 / sr);
    return x / (x + 1);
  };
  const aLow = coeff(240);
  const aPres = 1 - coeff(3200);
  const aAir = 1 - coeff(9e3);
  for (const ch of [bus.left, bus.right]) {
    let lp = 0;
    let hpP = 0;
    let hpPx = 0;
    let hpA = 0;
    let hpAx = 0;
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i];
      lp += aLow * (x - lp);
      hpP = aPres * (hpP + x - hpPx);
      hpPx = x;
      hpA = aAir * (hpA + x - hpAx);
      hpAx = x;
      ch[i] = x - lowCut * lp + presence * hpP + air * hpA;
      if ((i + 1) % RENDER_WINDOW === 0) yield;
    }
  }
}
function* pumpSteps(bus, cycleSec, depth) {
  const sr = bus.sampleRate;
  const period = Math.max(1, cycleSec * sr);
  for (let i = 0; i < bus.left.length; i++) {
    const frac = i % period / period;
    const recover = 1 - frac;
    const duck = 1 - depth * recover * recover;
    bus.left[i] *= duck;
    bus.right[i] *= duck;
    if ((i + 1) % RENDER_WINDOW === 0) yield;
  }
}
var INSTRUMENTS = {
  // ── melodic ──
  lead: { wave: "square", duty: 0.5, attack: 8e-3, release: 0.08, volume: 0.4, lowpass: 4e3, detune: 6 },
  pluck: { wave: "triangle", attack: 2e-3, decay: 0.06, sustainLevel: 0.3, release: 0.12, volume: 0.42 },
  pad: { wave: "saw", attack: 0.12, release: 0.5, volume: 0.26, lowpass: 2200, vibrato: 0.08, vibratoFreq: 4, detune: 14 },
  bell: { wave: "sine", attack: 2e-3, decay: 0.3, sustainLevel: 0.2, release: 0.5, volume: 0.4, fm: 3, fmFreq: 220 },
  // piano-ish: bright mallet attack, harmonic decay to a low sustain
  piano: { wave: "triangle", attack: 2e-3, decay: 0.5, sustainLevel: 0.12, release: 0.35, volume: 0.42, lowpass: 3600, detune: 4 },
  // electric piano / Rhodes: FM tine bark + long bloom
  rhodes: { wave: "sine", attack: 3e-3, decay: 0.45, sustainLevel: 0.35, release: 0.4, volume: 0.4, fm: 2.2, fmFreq: 440, detune: 5 },
  // string ensemble: detuned saws, slow bow, gentle vibrato
  strings: { wave: "saw", attack: 0.16, decay: 0.2, sustainLevel: 0.85, release: 0.6, volume: 0.24, lowpass: 2600, detune: 16, vibrato: 0.07, vibratoFreq: 5 },
  // brass: bright saw with a punchy front
  brass: { wave: "saw", attack: 0.04, decay: 0.1, sustainLevel: 0.8, release: 0.16, volume: 0.3, lowpass: 3200, detune: 8, punch: 0.3 },
  // organ: sine with sub weight and drawbar-ish steadiness
  organ: { wave: "sine", attack: 6e-3, release: 0.05, sustainLevel: 1, volume: 0.32, sub: 0.5, detune: 3 },
  // choir "aah": soft, wide, slow
  choir: { wave: "triangle", attack: 0.28, release: 0.9, sustainLevel: 0.9, volume: 0.22, lowpass: 2e3, detune: 20, vibrato: 0.1, vibratoFreq: 4.5 },
  glocken: { wave: "sine", attack: 1e-3, decay: 0.6, sustainLevel: 0, release: 0.4, volume: 0.34, fm: 4, fmFreq: 1600 },
  // ── jazz / funk voices ──
  // vibraphone: soft FM bell, slow bloom, gentle tremolo (motor)
  vibraphone: { wave: "sine", attack: 2e-3, decay: 0.5, sustainLevel: 0.25, release: 0.7, volume: 0.4, fm: 2, fmFreq: 880, tremolo: 0.25, tremoloFreq: 5 },
  // clavinet: bright, percussive, funky — square with a fast pluck
  clav: { wave: "square", duty: 0.35, attack: 1e-3, decay: 0.08, sustainLevel: 0.25, release: 0.08, volume: 0.32, lowpass: 3800, detune: 4 },
  // upright/electric bass: round, short, a little sub
  uprightBass: { wave: "triangle", attack: 4e-3, decay: 0.12, sustainLevel: 0.5, release: 0.1, volume: 0.5, lowpass: 1100, sub: 0.35 },
  // muted trumpet: reedy saw, filtered, a touch of vibrato
  mutedTrumpet: { wave: "saw", attack: 0.03, decay: 0.08, sustainLevel: 0.75, release: 0.14, volume: 0.3, lowpass: 2600, detune: 4, vibrato: 0.09, vibratoFreq: 6 },
  // jazz guitar: warm triangle pluck
  jazzGuitar: { wave: "triangle", attack: 4e-3, decay: 0.35, sustainLevel: 0.2, release: 0.25, volume: 0.34, lowpass: 2400, detune: 5 },
  // horn section stab: brighter, punchier brass
  horns: { wave: "saw", attack: 0.02, decay: 0.08, sustainLevel: 0.7, release: 0.12, volume: 0.3, lowpass: 3600, detune: 10, punch: 0.4 },
  // ── bass ──
  bass: { wave: "saw", attack: 6e-3, release: 0.06, volume: 0.5, lowpass: 900, detune: 6, sub: 0.3 },
  // smooth fingered electric bass (neo-soul / silky funk): a round TRIANGLE, not
  // a buzzy saw, kept dark (low lowpass) so it's all fundamental and no synth
  // fizz; a soft attack (no plucky click), a high sustain and long release so
  // notes flow legato into each other, and a little sub for warm weight.
  smoothBass: { wave: "triangle", attack: 0.014, decay: 0.2, sustainLevel: 0.72, release: 0.2, volume: 0.5, lowpass: 820, sub: 0.34, detune: 2 },
  subBass: { wave: "sine", attack: 4e-3, release: 0.08, volume: 0.6, lowpass: 400, sub: 0.5, punch: 0.2 },
  // ── drums ──
  kick: { wave: "sine", attack: 1e-3, decay: 0.06, sustainLevel: 0, release: 0.08, slide: -24, volume: 0.7, sub: 0.3 },
  snare: { wave: "noise", attack: 1e-3, decay: 0.05, sustainLevel: 0.2, release: 0.12, highpass: 1200, volume: 0.5 },
  // A REAL snare is two layers — play both tracks on the same steps and it stops
  // sounding like filtered noise and starts sounding like a struck drum:
  //   snareBody — the head/shell being hit: a pitched triangle with a hard
  //   transient and a fast downward "thwack". Tune it around G3–D4 (the drum's
  //   fundamental); the pitch drop is what your ear reads as a drumhead.
  snareBody: { wave: "triangle", attack: 1e-3, decay: 0.085, sustainLevel: 0, release: 0.05, slide: -4, punch: 0.45, noise: 0.12, highpass: 140, lowpass: 3400, volume: 0.5 },
  //   snareWires — the snare wires buzzing against the bottom head: a bright,
  //   short noise tail layered on top. Pitch is irrelevant (it's noise).
  snareWires: { wave: "noise", attack: 1e-3, decay: 0.06, sustainLevel: 0.16, release: 0.13, highpass: 2200, lowpass: 9e3, volume: 0.34 },
  hat: { wave: "noise", attack: 1e-3, release: 0.04, highpass: 6e3, volume: 0.28 },
  rimshot: { wave: "noise", attack: 1e-3, release: 0.03, highpass: 3e3, lowpass: 7e3, volume: 0.3 },
  // ride cymbal: a clear "ping" with a short decaying wash — body, not sizzle
  ride: { wave: "noise", attack: 1e-3, decay: 0.1, sustainLevel: 0.14, release: 0.32, volume: 0.2, highpass: 1600, lowpass: 7e3 }
};

// src/audio/loopdeck.ts
function barPhase(elapsedSec, secPerBar) {
  if (secPerBar <= 0) return 0;
  const p = elapsedSec / secPerBar % 1;
  return p < 0 ? p + 1 : p;
}
function nextBarBoundary(elapsedSec, secPerBar, epsilon = 1e-6) {
  if (secPerBar <= 0) return elapsedSec;
  const bars = elapsedSec / secPerBar;
  const down = Math.floor(bars + epsilon);
  return (Math.abs(bars - down) <= epsilon ? down : down + 1) * secPerBar;
}

// src/audio/audio.ts
var DEFAULT_VOLUMES = { master: 0.7, music: 0.6, sfx: 0.8, muted: false };
var AudioBus = class {
  _ctx = null;
  master = null;
  musicGain = null;
  sfxGain = null;
  vol = { ...DEFAULT_VOLUMES };
  padOn = false;
  /**
   * The live AudioContext (null until `start()` unlocks audio). External
   * synths being ported in (bundled ZzFX/ZzFXM, hand-rolled Web Audio) should
   * create their sources ON this context — never their own — so they inherit
   * the autoplay unlock the user gesture already paid for.
   */
  get ctx() {
    return this._ctx;
  }
  /**
   * The SFX mix bus (null until `start()`). Connect external one-shot sources
   * here instead of `ctx.destination` so master/sfx volume and mute apply.
   */
  get sfxBus() {
    return this.sfxGain;
  }
  /**
   * The music mix bus (null until `start()`). Connect external music sources
   * (e.g. a ZzFXM-rendered buffer) here so master/music volume and mute apply.
   */
  get musicBus() {
    return this.musicGain;
  }
  get available() {
    return typeof globalThis.AudioContext !== "undefined" || "webkitAudioContext" in globalThis;
  }
  get started() {
    return !!this._ctx;
  }
  /** Must be called from a user gesture (browser autoplay policy). */
  start() {
    if (this._ctx) {
      void this._ctx.resume();
      return;
    }
    if (!this.available) return;
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    this._ctx = new Ctx();
    this.master = this._ctx.createGain();
    this.musicGain = this._ctx.createGain();
    this.sfxGain = this._ctx.createGain();
    this.musicGain.connect(this.master);
    this.sfxGain.connect(this.master);
    this.master.connect(this._ctx.destination);
    this.applyVolumes();
  }
  setVolumes(v) {
    this.vol = { ...this.vol, ...v };
    this.applyVolumes();
  }
  getVolumes() {
    return { ...this.vol };
  }
  applyVolumes() {
    if (!this._ctx || !this.master || !this.musicGain || !this.sfxGain) return;
    const t = this._ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.muted ? 0 : this.vol.master, t, 0.04);
    this.musicGain.gain.setTargetAtTime(this.vol.music * 0.5, t, 0.04);
    this.sfxGain.gain.setTargetAtTime(this.vol.sfx, t, 0.04);
  }
  /** Play a single tone (no-op if audio unstarted). */
  tone(spec) {
    if (!this._ctx || !this.sfxGain) return;
    const { freq, duration, type = "sine", gain = 0.2, delay = 0, pan } = spec;
    const t = this._ctx.currentTime + delay;
    const osc = this._ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = this._ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 8e-3);
    g.gain.exponentialRampToValueAtTime(1e-4, t + duration);
    osc.connect(g);
    if (pan !== void 0 && typeof this._ctx.createStereoPanner === "function") {
      const p = this._ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      p.connect(this.sfxGain);
    } else {
      g.connect(this.sfxGain);
    }
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }
  /**
   * A positional cue: gain falls with distance, pan follows the horizontal
   * offset. dx/dist in design-space px; hearing range sets the falloff.
   */
  spatial(freq, dx, dist, hearing = 600, duration = 0.18, type = "sawtooth") {
    if (dist > hearing) return;
    const near = 1 - dist / hearing;
    this.tone({ freq, duration, type, gain: 0.04 + near * near * 0.3, pan: Math.max(-1, Math.min(1, dx / (hearing * 0.6))) });
  }
  /** Play a sequence of tones as an arpeggio/chord. */
  play(tones) {
    for (const t of tones) this.tone(t);
  }
  /**
   * Play a data-defined SoundSpec through the SFX bus. The spec is rendered to
   * samples (deterministically, at the context rate) and played as an
   * AudioBuffer — the same SoundSpec that a verify suite proves headlessly.
   * No-op without an AudioContext.
   */
  playSpec(spec, opts = {}) {
    if (!this._ctx || !this.sfxGain) return;
    const sig = renderSound(spec, { sampleRate: this._ctx.sampleRate });
    const buf = this._ctx.createBuffer(1, sig.length, this._ctx.sampleRate);
    buf.copyToChannel(new Float32Array(sig), 0);
    const src = this._ctx.createBufferSource();
    src.buffer = buf;
    const g = this._ctx.createGain();
    g.gain.value = opts.gain ?? 1;
    src.connect(g);
    if (opts.pan !== void 0 && typeof this._ctx.createStereoPanner === "function") {
      const p = this._ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, opts.pan));
      g.connect(p);
      p.connect(this.sfxGain);
    } else {
      g.connect(this.sfxGain);
    }
    src.start(this._ctx.currentTime + (opts.when ?? 0));
  }
  /**
   * Render a Song to raw stereo samples OFF the hot path (cooperative,
   * event-loop-yielding) and return a reusable {@link PreparedSong}. This is
   * where the multi-second synthesis cost is paid — once — so `playPrepared` is
   * cheap and re-loopable. Works headlessly: no AudioContext is required to
   * render, so a game can `await audio.prepareSong(cue)` at load and hold the
   * result. Rendered at the live context's rate when started (else 44.1 kHz; a
   * rate mismatch is resampled transparently at playback).
   */
  async prepareSong(song, opts = {}) {
    const sampleRate = opts.sampleRate ?? this._ctx?.sampleRate ?? SAMPLE_RATE;
    const mix2 = await renderSongAsync(song, { sampleRate, yieldEvery: opts.yieldEvery });
    return { left: mix2.left, right: mix2.right, sampleRate, loopEndSec: songDuration(song) };
  }
  /**
   * Play an already-rendered {@link PreparedSong} on the music bus. Cheap (just
   * wires a buffer source — no synthesis) and re-callable, so looping swaps and
   * restarts never re-render. `loop` repeats the musical body (excluding the
   * ring-out tail). No-op without an AudioContext.
   */
  playPrepared(prepared, opts = {}) {
    if (!this._ctx || !this.musicGain) return deadSong();
    const ctx = this._ctx;
    const buf = ctx.createBuffer(2, prepared.left.length, prepared.sampleRate);
    buf.copyToChannel(new Float32Array(prepared.left), 0);
    buf.copyToChannel(new Float32Array(prepared.right), 1);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    if (opts.loop) {
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = prepared.loopEndSec;
    }
    const g = ctx.createGain();
    g.gain.value = opts.gain ?? 1;
    src.connect(g);
    g.connect(this.musicGain);
    src.start();
    const handle = {
      playing: true,
      ready: Promise.resolve(),
      stop(fadeSec = 0) {
        if (!handle.playing) return;
        handle.playing = false;
        try {
          if (fadeSec > 0) {
            g.gain.setTargetAtTime(0, ctx.currentTime, fadeSec / 3);
            src.stop(ctx.currentTime + fadeSec + 0.1);
          } else src.stop();
        } catch {
        }
      }
    };
    src.onended = () => handle.playing = false;
    return handle;
  }
  /**
   * Play a Song on the music bus WITHOUT blocking. Returns a handle immediately;
   * the render runs off the hot path (see {@link prepareSong}) and playback
   * begins when it's ready. `stop()` works before or after that — if you stop
   * early, playback never starts. `handle.ready` resolves once it's playing.
   *
   * For music that starts on a state swap (menu → play) or restarts often,
   * prefer `prepareSong` at load + `playPrepared` on the swap: same non-blocking
   * guarantee, and zero re-render. No-op without an AudioContext.
   */
  playSong(song, opts = {}) {
    let stopped = false;
    let inner = null;
    let pendingFade = null;
    const ready = this.prepareSong(song, { yieldEvery: opts.yieldEvery }).then((prepared) => {
      if (stopped) return;
      inner = this.playPrepared(prepared, { loop: opts.loop, gain: opts.gain });
      if (pendingFade !== null) inner.stop(pendingFade);
    });
    return {
      get playing() {
        return inner ? inner.playing : !stopped;
      },
      ready,
      stop(fadeSec = 0) {
        stopped = true;
        if (inner) inner.stop(fadeSec);
        else pendingFade = fadeSec;
      }
    };
  }
  /**
   * Start a LoopDeck: every prepared stem becomes a looping source on the
   * music bus, all started at the SAME context instant (phase-locked), each
   * behind its own gain — silent until woken. `setStem(id, true)` schedules
   * the gain rise on the next bar boundary; sleeping schedules the fall the
   * same way, so the mix only ever changes on downbeats. Stems must come from
   * a deck that passed `lintDeck` (equal-tempo, bar-multiple, divisor-length
   * loops) — this method trusts, it does not re-check.
   *
   * No-op without an AudioContext (returns a dead handle) — playback is a
   * cosmetic observer, never sim state.
   */
  startLoopDeck(stems, opts) {
    const deadDeck = {
      setStem: () => null,
      stemOn: () => false,
      phase: () => 0,
      elapsed: () => 0,
      secPerBar: opts.secPerBar,
      stop() {
      },
      playing: false
    };
    if (!this._ctx || !this.musicGain) return deadDeck;
    const ctx = this._ctx;
    const stemGain = opts.gain ?? 1;
    const ramp = Math.max(5e-3, opts.rampSec ?? 0.03);
    const master = ctx.createGain();
    master.gain.value = 1;
    master.connect(this.musicGain);
    const voices = /* @__PURE__ */ new Map();
    const t0 = ctx.currentTime + 0.06;
    for (const stem of stems) {
      const buf = ctx.createBuffer(2, stem.prepared.left.length, stem.prepared.sampleRate);
      buf.copyToChannel(stem.prepared.left, 0);
      buf.copyToChannel(stem.prepared.right, 1);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = stem.prepared.loopEndSec;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(g);
      g.connect(master);
      src.start(t0);
      voices.set(stem.id, { src, g, on: false, level: (stem.gain ?? 1) * stemGain });
    }
    const handle = {
      playing: true,
      secPerBar: opts.secPerBar,
      elapsed: () => Math.max(0, ctx.currentTime - t0),
      phase: () => barPhase(Math.max(0, ctx.currentTime - t0), opts.secPerBar),
      setStem(id, on) {
        const v = voices.get(id);
        if (!v || !handle.playing) return null;
        v.on = on;
        const at = nextBarBoundary(Math.max(0, ctx.currentTime - t0), opts.secPerBar);
        const when = Math.max(ctx.currentTime, t0 + at);
        v.g.gain.cancelScheduledValues(when);
        v.g.gain.setValueAtTime(v.g.gain.value, when);
        v.g.gain.linearRampToValueAtTime(on ? v.level : 0, when + ramp);
        return at;
      },
      stemOn: (id) => voices.get(id)?.on ?? false,
      stop(fadeSec = 0) {
        if (!handle.playing) return;
        handle.playing = false;
        const t = ctx.currentTime;
        try {
          if (fadeSec > 0) master.gain.setTargetAtTime(0, t, fadeSec / 3);
          for (const v of voices.values()) v.src.stop(t + fadeSec + 0.1);
        } catch {
        }
      }
    };
    return handle;
  }
  // ── Sample playback (recorded audio files) ─────────────────────
  // Synthesis-first stays the doctrine — specs verify headlessly, files don't —
  // but "play this one recorded sting" shouldn't require resynthesis. Samples
  // route through the same sfx/music buses, so volumes and mute still apply.
  sampleCache = /* @__PURE__ */ new Map();
  /**
   * Fetch + decode an audio file (mp3/ogg/wav) into an AudioBuffer, cached by
   * URL. Requires a started bus (user gesture); resolves null on any failure —
   * a missing asset must never crash a game. Headless: always null.
   */
  loadSample(url) {
    if (!this._ctx) return Promise.resolve(null);
    let p = this.sampleCache.get(url);
    if (!p) {
      p = fetch(url).then((r) => r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`))).then((ab) => this._ctx.decodeAudioData(ab)).catch(() => null);
      this.sampleCache.set(url, p);
    }
    return p;
  }
  /**
   * Play a decoded sample. Returns a live handle: `stop(fadeSec)` fades out and
   * ends it, `setGain(v, rampSec)` adjusts it mid-flight — the per-instance
   * controls one-shot tones don't need but loops and stingers do.
   */
  playSample(buf, opts = {}) {
    const dead = { stop() {
    }, setGain() {
    }, playing: false };
    const bus = opts.music ? this.musicGain : this.sfxGain;
    if (!this._ctx || !bus) return dead;
    const ctx = this._ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = opts.loop ?? false;
    const g = ctx.createGain();
    g.gain.value = opts.gain ?? 1;
    src.connect(g);
    if (opts.pan !== void 0 && typeof ctx.createStereoPanner === "function") {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, opts.pan));
      g.connect(p);
      p.connect(bus);
    } else {
      g.connect(bus);
    }
    src.start(ctx.currentTime + (opts.when ?? 0));
    const handle = {
      playing: true,
      stop(fadeSec = 0) {
        if (!handle.playing) return;
        handle.playing = false;
        try {
          if (fadeSec > 0) {
            g.gain.setTargetAtTime(0, ctx.currentTime, fadeSec / 3);
            src.stop(ctx.currentTime + fadeSec + 0.1);
          } else src.stop();
        } catch {
        }
      },
      setGain(v, rampSec = 0.02) {
        g.gain.setTargetAtTime(v, ctx.currentTime, Math.max(1e-3, rampSec / 3));
      }
    };
    src.onended = () => handle.playing = false;
    return handle;
  }
  /** Convenience SFX. */
  blip(freq = 520) {
    this.tone({ freq, duration: 0.06, type: "sine", gain: 0.18 });
  }
  chime() {
    [523.25, 659.25, 783.99].forEach((f, i) => this.tone({ freq: f, duration: 0.9 - i * 0.15, type: "sine", gain: 0.15, delay: i * 0.04 }));
  }
  /** The signature cold-open cue — the pane announcing "you are somewhere now" (see BOOT_CHIME). */
  bootChime() {
    for (const t of bootChimeScore()) this.tone(t);
  }
  success() {
    [392, 493.88, 587.33, 783.99].forEach((f, i) => this.tone({ freq: f, duration: 0.4, type: "triangle", gain: 0.15, delay: i * 0.08 }));
  }
  thud() {
    this.tone({ freq: 130, duration: 0.14, type: "sine", gain: 0.22 });
  }
  /** Start a soft evolving ambient pad on the music bus. */
  startAmbient(root = 110, voices = [1, 1.5, 2, 2.5]) {
    if (!this._ctx || !this.musicGain || this.padOn) return;
    this.padOn = true;
    const filter = this._ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 900;
    filter.connect(this.musicGain);
    const bus = this._ctx.createGain();
    bus.gain.value = 0;
    bus.connect(filter);
    for (const mult of voices) {
      const osc = this._ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = root * mult;
      const g = this._ctx.createGain();
      g.gain.value = 0.1 / voices.length;
      osc.connect(g);
      g.connect(bus);
      osc.start();
    }
    bus.gain.setTargetAtTime(0.9, this._ctx.currentTime, 3);
  }
};
var BOOT_CHIME = [
  { midi: 52, type: "sine", delay: 0, duration: 0.6, gain: 0.12, pan: -0.28 },
  //  E3
  { midi: 55, type: "sine", delay: 0.09, duration: 0.6, gain: 0.12, pan: -0.1 },
  //  G3
  { midi: 57, type: "sine", delay: 0.18, duration: 0.65, gain: 0.12, pan: 0.1 },
  //  A3
  { midi: 60, type: "sine", delay: 0.27, duration: 1.05, gain: 0.12, pan: 0.28 }
  // C4 — soft landing
];
function deadSong() {
  return { stop() {
  }, playing: false, ready: Promise.resolve() };
}
function bootChimeScore(a4 = 440) {
  return BOOT_CHIME.map((v) => ({ freq: midiToFreq(v.midi, a4), duration: v.duration, type: v.type, gain: v.gain, delay: v.delay, pan: v.pan }));
}
var audio = new AudioBus();

// src/audio/hayabox.ts
var HAYABOX_BEATS_PER_BAR = 4;
var HAYABOX_BARS = 8;
var LOOP_BEATS = HAYABOX_BEATS_PER_BAR * HAYABOX_BARS;
var VOICE = {
  /** The Herald — bright pentatonic lead; pluck that closes down. */
  herald: { wave: "triangle", attack: 4e-3, decay: 0.3, sustainLevel: 0.35, release: 0.3, volume: 0.42, lowpass: 3400, detune: 5, envCurve: 2.2, filterEnv: 1.2, filterEnvTime: 0.12 },
  /** The Chancellor — round sub bass, bone dry. */
  chancellor: { ...INSTRUMENTS.uprightBass, lowpass: 900, sub: 0.45, release: 0.14 },
  /** The Gardener — glassy arpeggio droplets. */
  gardener: { wave: "triangle", attack: 2e-3, decay: 0.16, sustainLevel: 0.15, release: 0.22, volume: 0.36, lowpass: 4200, detune: 4, envCurve: 2.6 },
  /** The Consoler — a pad that blooms open from dark. */
  consoler: { wave: "triangle", attack: 0.35, release: 0.9, sustainLevel: 0.9, volume: 0.2, lowpass: 1900, detune: 14, vibrato: 0.06, vibratoFreq: 4.2, filterEnv: -1.4, filterEnvTime: 0.9 },
  /** The Forester — warm mid counter-voice, guitar-ish. */
  forester: { ...INSTRUMENTS.jazzGuitar, volume: 0.34, lowpass: 2200 }
};
var FOOL_KICK = { ...INSTRUMENTS.kick, volume: 0.6, punch: 0.35, sub: 0.24 };

// src/audio/genres.ts
var PROLOGUE_CHANGES = [
  { pool: ["E4", "F#4", "G#4", "B4", "E5", "F#5"].map(noteToMidi), pad: ["G#4", "B4", "E5"].map(noteToMidi), bass: noteToMidi("E2") },
  { pool: ["E4", "G#4", "B4", "C#5", "E5", "G#5"].map(noteToMidi), pad: ["E4", "G#4", "C#5"].map(noteToMidi), bass: noteToMidi("C#2") },
  { pool: ["C#4", "E4", "A4", "B4", "C#5", "E5"].map(noteToMidi), pad: ["C#4", "E4", "A4"].map(noteToMidi), bass: noteToMidi("A1") },
  { pool: ["D4", "F#4", "A4", "B4", "D5", "F#5"].map(noteToMidi), pad: ["D4", "F#4", "B4"].map(noteToMidi), bass: noteToMidi("B1") }
];

// src/ui/settings.ts
var KEY = "hayao.settings.v1";
var DEFAULTS = { master: 0.7, music: 0.6, sfx: 0.8, muted: false, haptics: true, colorblind: false, reducedMotion: false };
var SettingsStore = class {
  state;
  subs = /* @__PURE__ */ new Set();
  constructor() {
    this.state = this.load();
    this.pushToAudio();
  }
  get() {
    return { ...this.state };
  }
  set(patch) {
    this.state = { ...this.state, ...patch };
    this.save();
    this.pushToAudio();
    for (const fn of this.subs) fn(this.get());
  }
  subscribe(fn) {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }
  pushToAudio() {
    audio.setVolumes({ master: this.state.master, music: this.state.music, sfx: this.state.sfx, muted: this.state.muted });
    setHapticsEnabled(this.state.haptics);
  }
  load() {
    try {
      const raw = typeof localStorage !== "undefined" && localStorage.getItem(KEY);
      if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
    } catch {
    }
    return { ...DEFAULTS };
  }
  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.state));
    } catch {
    }
  }
};
var settings = new SettingsStore();

// src/verify/solver.ts
function solve(puzzle, options = {}) {
  const maxDepth = options.maxDepth ?? 60;
  const nodeCap = options.nodeCap ?? 1e6;
  const start = puzzle.initial(options.level);
  if (puzzle.isWin(start)) return { solvable: true, path: [], depth: 0, nodes: 0, exhausted: false };
  let frontier = [{ state: start, path: [] }];
  const seen = /* @__PURE__ */ new Set([puzzle.key(start)]);
  let nodes = 0;
  for (let depth = 0; depth < maxDepth && frontier.length > 0; depth++) {
    const next = [];
    for (const { state, path } of frontier) {
      for (const move of puzzle.moves(state)) {
        if (nodes >= nodeCap) return { solvable: false, nodes, exhausted: true };
        nodes++;
        const after = puzzle.apply(state, move);
        if (puzzle.isDead?.(after)) continue;
        if (puzzle.isWin(after)) {
          return { solvable: true, path: [...path, move], depth: depth + 1, nodes, exhausted: false };
        }
        const k2 = puzzle.key(after);
        if (!seen.has(k2)) {
          seen.add(k2);
          next.push({ state: after, path: [...path, move] });
        }
      }
    }
    frontier = next;
  }
  return { solvable: false, nodes, exhausted: frontier.length > 0 };
}

// src/logic/graph.ts
var NEIGHBORS_4 = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 }
];
var NEIGHBORS_8 = [
  ...NEIGHBORS_4,
  { x: 1, y: -1 },
  { x: 1, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: -1 }
];

// src/persist/codec.ts
var ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
var INDEX = {};
for (let i = 0; i < ALPHABET.length; i++) INDEX[ALPHABET[i]] = i;

// src/content/level.ts
var tileCenter = (tx, ty, tileSize) => ({
  x: (tx + 0.5) * tileSize,
  y: (ty + 0.5) * tileSize
});
function defineLevel(spec) {
  const tileSize = spec.tileSize ?? 32;
  const legend = spec.legend ?? {};
  const rows = spec.rows;
  const cols = Math.max(0, ...rows.map((r) => r.length));
  let spawn2 = null;
  let goal = null;
  const entities = [];
  rows.forEach((row, ty) => {
    for (let tx = 0; tx < row.length; tx++) {
      const ch = row[tx];
      if (ch === "S") spawn2 = { x: tx, y: ty };
      else if (ch === "G") goal = { x: tx, y: ty };
      else if (ch in legend) {
        const c = tileCenter(tx, ty, tileSize);
        entities.push({ kind: legend[ch], tx, ty, x: c.x, y: c.y });
      }
    }
  });
  if (!spawn2) throw new Error(`level "${spec.name}": no spawn marker 'S'`);
  if (!goal) throw new Error(`level "${spec.name}": no goal marker 'G'`);
  return { name: spec.name, tileSize, rows, legend, cols, rowCount: rows.length, spawn: spawn2, goal, entities };
}
function levelToTilemap(data) {
  return tilemapFromAscii(data.rows, data.tileSize);
}

// examples/small-flame/logic.ts
var DEFAULT_FLAME = {
  width: 24,
  height: 30,
  runSpeed: 230,
  groundAccel: 2600,
  groundFriction: 3e3,
  airAccel: 1500,
  airFriction: 170,
  gravity: 900,
  maxFall: 430,
  thrustAccel: 2250,
  thrustMaxUp: 300,
  thrustRamp: 0.07,
  popVelocity: 250,
  popCost: 0.05,
  fuelMax: 1,
  drainPerSec: 0.6,
  refillPerSec: 1.5,
  emberRefill: 0.55,
  warnBand: 0.22,
  coyoteTime: 0.1,
  // 6 frames @60Hz
  thrustBuffer: 0.12,
  // ~7 frames
  cornerNudge: 10
};
var approach = (v, target, delta) => v < target ? Math.min(v + delta, target) : Math.max(v - delta, target);
var overlaps = (s, cfg, p, r) => {
  const cx = s.x + cfg.width / 2;
  const cy = s.y + cfg.height / 2;
  return Math.abs(cx - p.x) <= r + cfg.width / 2 && Math.abs(cy - p.y) <= r + cfg.height / 2;
};
function stepFlame(s, input, dt, map, cfg, embers, goal) {
  const ev = { popped: false, thrusting: false, landed: false, refueled: false, emberIndex: -1, emptied: false, reachedGoal: false, died: false };
  if (s.dead || s.won) return ev;
  s.ticks++;
  const wasGround = s.onGround;
  s.coyote = Math.max(0, s.coyote - dt);
  s.buffer = Math.max(0, s.buffer - dt);
  if (input.thrustPressed) s.buffer = cfg.thrustBuffer;
  const target = input.moveX * cfg.runSpeed;
  const accel = s.onGround ? input.moveX !== 0 ? cfg.groundAccel : cfg.groundFriction : input.moveX !== 0 ? cfg.airAccel : cfg.airFriction;
  s.vx = approach(s.vx, target, accel * dt);
  if (input.moveX !== 0) s.facing = input.moveX > 0 ? 1 : -1;
  if (!s.onGround) s.vy = Math.min(s.vy + cfg.gravity * dt, cfg.maxFall);
  if (s.buffer > 0 && (s.onGround || s.coyote > 0) && s.fuel > 0) {
    s.vy = -cfg.popVelocity;
    s.fuel = Math.max(0, s.fuel - cfg.popCost);
    s.onGround = false;
    s.coyote = 0;
    s.buffer = 0;
    ev.popped = true;
  }
  if (input.thrustHeld && s.fuel > 0) {
    s.ramp = Math.min(cfg.thrustRamp, s.ramp + dt);
    const factor = s.ramp / cfg.thrustRamp;
    s.vy -= cfg.thrustAccel * factor * dt;
    if (s.vy < -cfg.thrustMaxUp) s.vy = -cfg.thrustMaxUp;
    s.fuel = Math.max(0, s.fuel - cfg.drainPerSec * dt);
    s.onGround = false;
    ev.thrusting = true;
    if (s.fuel === 0) ev.emptied = true;
  } else {
    s.ramp = 0;
  }
  const dx = s.vx * dt;
  const dy = s.vy * dt;
  let res = moveRect(map, { x: s.x, y: s.y, w: cfg.width, h: cfg.height }, dx, dy);
  if (res.onCeiling && s.vy < 0) {
    const slip = cornerSlipX(map, res.x, res.y, cfg.width, cfg.height, dy, cfg.cornerNudge);
    if (slip !== null) {
      res = moveRect(map, { x: slip, y: res.y, w: cfg.width, h: cfg.height }, 0, dy);
      res.x = slip;
    }
  }
  s.x = res.x;
  s.y = res.y;
  if (res.hitY && s.vy > 0) s.vy = 0;
  if (res.onCeiling) s.vy = Math.max(s.vy, 0);
  if (res.hitX) s.vx = 0;
  s.onGround = res.onFloor;
  if (s.onGround) {
    s.coyote = cfg.coyoteTime;
    s.fuel = Math.min(cfg.fuelMax, s.fuel + cfg.refillPerSec * dt);
    if (s.vy > 0) s.vy = 0;
    if (!wasGround) ev.landed = true;
  }
  for (let i = 0; i < embers.length; i++) {
    if (s.emberTaken[i]) continue;
    if (overlaps(s, cfg, embers[i], 14)) {
      s.emberTaken[i] = true;
      s.fuel = Math.min(cfg.fuelMax, s.fuel + cfg.emberRefill);
      ev.refueled = true;
      ev.emberIndex = i;
    }
  }
  if (res.hazard) {
    s.dead = true;
    ev.died = true;
  } else if (overlaps(s, cfg, goal, 18)) {
    s.won = true;
    ev.reachedGoal = true;
  }
  return ev;
}
function cornerSlipX(map, x, y, w, h, dy, nudge) {
  for (let n = 1; n <= nudge; n++) {
    for (const dir of [1, -1]) {
      const nx = x + dir * n;
      if (!rectBlocked(map, nx, y + dy, w, h) && !rectBlocked(map, nx, y, w, h)) return nx;
    }
  }
  return null;
}
var TILE2 = 40;
var COLS = 32;
var ROWS = 18;
var LEDGES = [
  { row: 13, c0: 4, c1: 9 },
  { row: 10, c0: 9, c1: 14 },
  { row: 7, c0: 15, c1: 20 },
  { row: 4, c0: 11, c1: 16 }
];
var THORNS = [
  { row: 15, c0: 11, c1: 13 },
  { row: 11, c0: 16, c1: 18 },
  { row: 5, c0: 8, c1: 10 }
];
var EMBERS = [
  { col: 9, row: 11 },
  { col: 14, row: 8 },
  { col: 15, row: 5 },
  { col: 12, row: 3 }
];
var SPAWN = { col: 5, row: 16 };
var GOAL = { col: 12, row: 2 };
function buildRows() {
  const grid = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => "."));
  for (let x = 0; x < COLS; x++) {
    grid[0][x] = "#";
    grid[ROWS - 1][x] = "#";
  }
  for (let y = 0; y < ROWS; y++) {
    grid[y][0] = "#";
    grid[y][COLS - 1] = "#";
  }
  const paint = (spans, ch) => {
    for (const s of spans) for (let x = s.c0; x <= s.c1; x++) grid[s.row][x] = ch;
  };
  paint(LEDGES, "-");
  paint(THORNS, "^");
  for (const e of EMBERS) grid[e.row][e.col] = "o";
  grid[SPAWN.row][SPAWN.col] = "S";
  grid[GOAL.row][GOAL.col] = "G";
  return grid.map((r) => r.join(""));
}
var LEVEL = defineLevel({
  name: "nightshaft",
  tileSize: TILE2,
  rows: buildRows(),
  legend: { o: "ember" }
});
var MAP = levelToTilemap(LEVEL);
var EMBER_POINTS = LEVEL.entities.filter((e) => e.kind === "ember").map((e) => ({ x: e.x, y: e.y }));
var GOAL_POINT = { x: (LEVEL.goal.x + 0.5) * TILE2, y: (LEVEL.goal.y + 0.5) * TILE2 };
var REST_POINTS = [...LEDGES].sort((a, b) => b.row - a.row).map((s) => ({ x: ((s.c0 + s.c1) / 2 + 0.5) * TILE2, y: s.row * TILE2 }));
function spawnState(cfg = DEFAULT_FLAME) {
  const cx = (SPAWN.col + 0.5) * TILE2;
  const feetY = (SPAWN.row + 1) * TILE2;
  return {
    x: cx - cfg.width / 2,
    y: feetY - cfg.height,
    vx: 0,
    vy: 0,
    facing: 1,
    onGround: true,
    coyote: cfg.coyoteTime,
    buffer: 0,
    ramp: 0,
    fuel: cfg.fuelMax,
    emberTaken: EMBER_POINTS.map(() => false),
    dead: false,
    won: false,
    ticks: 0
  };
}
function medalFor(fuelRemaining) {
  if (fuelRemaining >= 0.45) return "gold";
  if (fuelRemaining >= 0.2) return "silver";
  return "bronze";
}

// examples/small-flame/bot.ts
var DT = 1 / 60;
function driveBot(cfg = DEFAULT_FLAME, maxFrames = 3e3) {
  const s = spawnState(cfg);
  const waypoints = [...REST_POINTS, GOAL_POINT];
  const frames = [];
  let wi = 0;
  let waiting = false;
  let prevThrust = false;
  let deaths = 0;
  const centre = (st) => ({ x: st.x + cfg.width / 2, y: st.y + cfg.height / 2 });
  for (let f = 0; f < maxFrames && !s.won; f++) {
    const target = waypoints[Math.min(wi, waypoints.length - 1)];
    const isGoal = wi >= REST_POINTS.length;
    const c = centre(s);
    const targetY = isGoal ? target.y : target.y - cfg.height / 2;
    const actions = [];
    const atLedge = !isGoal && s.onGround && Math.abs(c.x - target.x) < 28 && Math.abs(c.y - targetY) < 24;
    if (waiting) {
      if (s.fuel >= 0.92) {
        waiting = false;
        wi++;
      }
    } else if (atLedge) {
      waiting = true;
    } else {
      const dxT = target.x - c.x;
      if (Math.abs(dxT) > 6) actions.push(dxT > 0 ? "right" : "left");
      const aligned = Math.abs(dxT) < 20;
      if (aligned) {
        if (c.y > targetY + 8 && s.vy > -120) actions.push("thrust");
      } else if (s.vy > 0) {
        actions.push("thrust");
      }
    }
    const thrustHeld = actions.includes("thrust");
    const ev = stepFlame(
      s,
      { moveX: (actions.includes("right") ? 1 : 0) - (actions.includes("left") ? 1 : 0), thrustHeld, thrustPressed: thrustHeld && !prevThrust },
      DT,
      MAP,
      cfg,
      EMBER_POINTS,
      GOAL_POINT
    );
    prevThrust = thrustHeld;
    frames.push(actions);
    if (ev.died) {
      deaths++;
      break;
    }
  }
  frames.push([]);
  return { frames, won: s.won, fuelAtWin: s.fuel, deaths, ticks: s.ticks };
}

// examples/lumen/logic.ts
var DELTAS = [
  [0, -1],
  // N
  [1, 0],
  //  E
  [0, 1],
  //  S
  [-1, 0]
  // W
];
var cellX = (level, cell) => cell % level.width;
var cellY = (level, cell) => Math.floor(cell / level.width);
var toCell = (level, x, y) => y * level.width + x;
function allLitMask(level) {
  return level.prisms.length === 0 ? 0 : (1 << level.prisms.length) - 1;
}
function prismByCell(level) {
  const m = /* @__PURE__ */ new Map();
  level.prisms.forEach((p, i) => m.set(p.cell, i));
  return m;
}
function castBeam(level, byCell, litMask, fromX, fromY, dir) {
  const [dx, dy] = DELTAS[dir];
  let x = fromX + dx;
  let y = fromY + dy;
  while (x >= 0 && x < level.width && y >= 0 && y < level.height) {
    const pIdx = byCell.get(toCell(level, x, y));
    if (pIdx !== void 0 && (litMask & 1 << pIdx) === 0) return pIdx;
    x += dx;
    y += dy;
  }
  return -1;
}
function resolveMask(level, litMask, sparkCell) {
  const byCell = prismByCell(level);
  let mask = litMask;
  const sx = cellX(level, sparkCell);
  const sy = cellY(level, sparkCell);
  let emitters = [0, 1, 2, 3].map((d) => ({ x: sx, y: sy, dir: d }));
  while (emitters.length > 0) {
    const hits = [];
    for (const e of emitters) {
      const pIdx = castBeam(level, byCell, mask, e.x, e.y, e.dir);
      if (pIdx >= 0 && (mask & 1 << pIdx) === 0 && !hits.includes(pIdx)) hits.push(pIdx);
    }
    if (hits.length === 0) break;
    for (const pIdx of hits) mask |= 1 << pIdx;
    emitters = hits.map((pIdx) => {
      const p = level.prisms[pIdx];
      return { x: cellX(level, p.cell), y: cellY(level, p.cell), dir: p.dir };
    });
  }
  return mask;
}
function chainFrom(level, litMask, sparkCell) {
  const byCell = prismByCell(level);
  let mask = litMask;
  const waves = [];
  const beams = [];
  const sx = cellX(level, sparkCell);
  const sy = cellY(level, sparkCell);
  let emitters = [0, 1, 2, 3].map((d) => ({
    cell: sparkCell,
    x: sx,
    y: sy,
    dir: d
  }));
  while (emitters.length > 0) {
    const wave = waves.length;
    const hits = [];
    for (const e of emitters) {
      const pIdx = castBeam(level, byCell, mask, e.x, e.y, e.dir);
      if (pIdx < 0 || (mask & 1 << pIdx) !== 0) continue;
      if (!hits.includes(pIdx)) hits.push(pIdx);
      beams.push({ from: e.cell, to: level.prisms[pIdx].cell, wave });
    }
    if (hits.length === 0) break;
    hits.sort((a, b) => a - b);
    waves.push(hits);
    for (const pIdx of hits) mask |= 1 << pIdx;
    emitters = hits.map((pIdx) => {
      const p = level.prisms[pIdx];
      return { cell: p.cell, x: cellX(level, p.cell), y: cellY(level, p.cell), dir: p.dir };
    });
  }
  return { mask, waves, beams };
}
function emptyCells(level) {
  const occupied = new Set(level.prisms.map((p) => p.cell));
  const out = [];
  for (let c = 0; c < level.width * level.height; c++) if (!occupied.has(c)) out.push(c);
  return out;
}
function usefulCells(level) {
  const rows = new Set(level.prisms.map((p) => cellY(level, p.cell)));
  const cols = new Set(level.prisms.map((p) => cellX(level, p.cell)));
  return emptyCells(level).filter((c) => rows.has(cellY(level, c)) || cols.has(cellX(level, c)));
}
function makePuzzle(level, start) {
  const target = allLitMask(level);
  const useful = usefulCells(level);
  return {
    initial: () => start ?? { lit: 0, sparksLeft: level.sparks },
    moves: (s) => s.sparksLeft > 0 && s.lit !== target ? useful : [],
    apply: (s, cell) => ({ lit: resolveMask(level, s.lit, cell), sparksLeft: s.sparksLeft - 1 }),
    isWin: (s) => s.lit === target,
    isDead: (s) => s.sparksLeft === 0 && s.lit !== target,
    key: (s) => `${s.lit}|${s.sparksLeft}`
  };
}

// examples/lumen/generate.ts
function paramsForRating(rating) {
  if (rating < 900) return { width: 4, height: 4, prismMin: 3, prismMax: 4, maxSparks: 1, requireExactSparks: false };
  if (rating < 1150) return { width: 5, height: 5, prismMin: 4, prismMax: 6, maxSparks: 2, requireExactSparks: false };
  if (rating < 1450) return { width: 5, height: 5, prismMin: 6, prismMax: 8, maxSparks: 2, requireExactSparks: true };
  if (rating < 1750) return { width: 6, height: 6, prismMin: 8, prismMax: 11, maxSparks: 3, requireExactSparks: false };
  return { width: 6, height: 6, prismMin: 10, prismMax: 14, maxSparks: 3, requireExactSparks: true };
}
var NODE_CAP = 3e5;
function rateLevel(level, solutionPath) {
  const target = allLitMask(level);
  const minSparks = level.sparks;
  let chainDepth = 0;
  let mask = 0;
  for (const cell of solutionPath) {
    const { mask: next, waves } = chainFrom(level, mask, cell);
    chainDepth = Math.max(chainDepth, waves.length);
    mask = next;
  }
  const starts = usefulCells(level);
  let winningStarts = 0;
  for (const c of starts) {
    const mask1 = chainFrom(level, 0, c).mask;
    if (mask1 === target) {
      winningStarts++;
      continue;
    }
    if (minSparks - 1 <= 0) continue;
    const r = solve(makePuzzle(level, { lit: mask1, sparksLeft: minSparks - 1 }), {
      maxDepth: minSparks - 1,
      nodeCap: NODE_CAP
    });
    if (r.solvable) winningStarts++;
  }
  const hardness = Math.max(0, starts.length - winningStarts);
  const raw = 600 + level.prisms.length * 26 + (minSparks - 1) * 230 + chainDepth * 22 + hardness * 14 + level.width * level.height * 2;
  return Math.max(500, Math.min(2600, Math.round(raw)));
}
function fallbackLevel(seed, params) {
  const prisms = [1, 2, 3].map((x) => ({ cell: toCell({ width: params.width }, x, 0), dir: 1 }));
  const level = { width: params.width, height: params.height, prisms, sparks: 1, seed, rating: 0 };
  const r = solve(makePuzzle(level), { maxDepth: 1, nodeCap: NODE_CAP });
  return { ...level, rating: rateLevel(level, r.path ?? [toCell(level, 0, 0)]) };
}
function generateLevel(seed, params) {
  const rng = new Rng(seed);
  const cellCount = params.width * params.height;
  for (let attempt = 0; attempt < 240; attempt++) {
    const prismCount = Math.min(cellCount - 2, rng.intRange(params.prismMin, params.prismMax));
    const cells = rng.shuffle(Array.from({ length: cellCount }, (_, i) => i)).slice(0, prismCount);
    const prisms = cells.map((cell) => ({ cell, dir: rng.int(4) })).sort((a, b) => a.cell - b.cell);
    const probe = {
      width: params.width,
      height: params.height,
      prisms,
      sparks: params.maxSparks,
      seed,
      rating: 0
    };
    const r = solve(makePuzzle(probe), { maxDepth: params.maxSparks, nodeCap: NODE_CAP });
    if (!r.solvable || r.depth === void 0 || r.depth < 1) continue;
    const minSparks = r.depth;
    if (params.requireExactSparks && minSparks !== params.maxSparks) continue;
    const level = { ...probe, sparks: minSparks };
    return { ...level, rating: rateLevel(level, r.path ?? []) };
  }
  return fallbackLevel(seed, params);
}

// examples/sokoban/logic.ts
var DIRS = ["up", "down", "left", "right"];
var DELTA = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 }
};
var cellKey = (c) => `${c.x},${c.y}`;
var sortBoxes = (b) => b.slice().sort((p, q) => p.y - q.y || p.x - q.x);
var LEVEL_MAPS = [
  // 0 — a gentle first push
  [
    "#####",
    "#.@ #",
    "#.$ #",
    "#  $#",
    "#. .#",
    "#####"
  ].join("\n"),
  // 1 — a corner turn
  [
    "######",
    "#.   #",
    "#.$$@#",
    "#.   #",
    "#. . #",
    "######"
  ].join("\n"),
  // 2 — thread the needle
  [
    "#######",
    "#  .  #",
    "# $#$ #",
    "#.@ . #",
    "# $#  #",
    "#  .  #",
    "#######"
  ].join("\n")
];
function parseLevel(map) {
  const rows = map.split("\n");
  const walls = /* @__PURE__ */ new Set();
  const goals = [];
  const boxes = [];
  let start = { x: 0, y: 0 };
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const c = { x, y };
      switch (ch) {
        case "#":
          walls.add(cellKey(c));
          break;
        case ".":
          goals.push(c);
          break;
        case "$":
          boxes.push(c);
          break;
        case "*":
          boxes.push(c);
          goals.push(c);
          break;
        case "@":
          start = c;
          break;
        case "+":
          start = c;
          goals.push(c);
          break;
      }
    });
  });
  return { width: Math.max(...rows.map((r) => r.length)), height: rows.length, walls, goals, boxes, start };
}
var LEVELS = LEVEL_MAPS.map(parseLevel);
function initialState(levelIndex = 0) {
  const lvl = LEVELS[levelIndex];
  return { player: { ...lvl.start }, boxes: sortBoxes(lvl.boxes), levelIndex };
}
var isWall = (lvl, c) => lvl.walls.has(cellKey(c));
var boxAt = (boxes, c) => boxes.findIndex((b) => b.x === c.x && b.y === c.y);
function applyMove(state, move) {
  const lvl = LEVELS[state.levelIndex];
  const d = DELTA[move];
  const target = { x: state.player.x + d.x, y: state.player.y + d.y };
  if (isWall(lvl, target)) return state;
  const bi = boxAt(state.boxes, target);
  if (bi >= 0) {
    const beyond = { x: target.x + d.x, y: target.y + d.y };
    if (isWall(lvl, beyond) || boxAt(state.boxes, beyond) >= 0) return state;
    const boxes = state.boxes.map((b, i) => i === bi ? beyond : b);
    return { player: target, boxes: sortBoxes(boxes), levelIndex: state.levelIndex };
  }
  return { player: target, boxes: state.boxes, levelIndex: state.levelIndex };
}
function isSolved(state) {
  const lvl = LEVELS[state.levelIndex];
  return state.boxes.every((b) => lvl.goals.some((g) => g.x === b.x && g.y === b.y));
}
function isDead(state) {
  const lvl = LEVELS[state.levelIndex];
  const isGoal = (c) => lvl.goals.some((g) => g.x === c.x && g.y === c.y);
  for (const b of state.boxes) {
    if (isGoal(b)) continue;
    const up = isWall(lvl, { x: b.x, y: b.y - 1 });
    const down = isWall(lvl, { x: b.x, y: b.y + 1 });
    const left = isWall(lvl, { x: b.x - 1, y: b.y });
    const right = isWall(lvl, { x: b.x + 1, y: b.y });
    if ((up || down) && (left || right)) return true;
  }
  return false;
}
var sokobanPuzzle = {
  initial: (level = 0) => initialState(level),
  moves: () => [...DIRS],
  apply: (s, m) => applyMove(s, m),
  isWin: isSolved,
  isDead,
  key: (s) => `${s.player.x},${s.player.y}|${s.boxes.map(cellKey).join(";")}`
};
export {
  DEFAULT_FLAME,
  EMBER_POINTS,
  GOAL_POINT,
  REST_POINTS,
  Rng,
  MAP as SMALL_FLAME_MAP,
  DIRS as SOKOBAN_DIRS,
  LEVELS as SOKOBAN_LEVELS,
  LEVEL_MAPS as SOKOBAN_LEVEL_MAPS,
  allLitMask as lumenAllLitMask,
  cellX as lumenCellX,
  cellY as lumenCellY,
  chainFrom as lumenChainFrom,
  generateLevel as lumenGenerateLevel,
  makePuzzle as lumenMakePuzzle,
  paramsForRating as lumenParamsForRating,
  rateLevel as lumenRateLevel,
  resolveMask as lumenResolveMask,
  toCell as lumenToCell,
  usefulCells as lumenUsefulCells,
  driveBot as smallFlameDriveBot,
  medalFor as smallFlameMedalFor,
  spawnState as smallFlameSpawn,
  applyMove as sokobanApplyMove,
  initialState as sokobanInitialState,
  isDead as sokobanIsDead,
  isSolved as sokobanIsSolved,
  sokobanPuzzle,
  solve,
  stepFlame
};
