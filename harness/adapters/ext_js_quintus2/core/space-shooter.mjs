// Bundled verbatim from cykod/quintus2 (MIT, commit 0334c785) with zero rule modifications.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// packages/math/dist/chunk-JCS6X7V5.js
var DEG2RAD = Math.PI / 180;
var RAD2DEG = 180 / Math.PI;
var EPSILON = 1e-6;
function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}
var Vec2 = class _Vec2 {
  _x;
  _y;
  /** @internal Callback for dirty-flagging (used by Node2D). */
  _onChange;
  constructor(x, y) {
    this._x = x;
    this._y = y;
  }
  get x() {
    return this._x;
  }
  set x(v) {
    if (this._x !== v) {
      this._x = v;
      this._onChange?.();
    }
  }
  get y() {
    return this._y;
  }
  set y(v) {
    if (this._y !== v) {
      this._y = v;
      this._onChange?.();
    }
  }
  /** @internal Bulk-set both components, firing _onChange at most once. */
  _set(x, y) {
    const changed = this._x !== x || this._y !== y;
    this._x = x;
    this._y = y;
    if (changed) this._onChange?.();
  }
  // === Static Constants ===
  // Cast back to Vec2 — freeze still prevents mutation at runtime,
  // but Readonly<Vec2> is incompatible due to private fields.
  static ZERO = Object.freeze(new _Vec2(0, 0));
  static ONE = Object.freeze(new _Vec2(1, 1));
  static UP = Object.freeze(new _Vec2(0, -1));
  static DOWN = Object.freeze(new _Vec2(0, 1));
  static LEFT = Object.freeze(new _Vec2(-1, 0));
  static RIGHT = Object.freeze(new _Vec2(1, 0));
  // === Arithmetic ===
  add(v) {
    return new _Vec2(this._x + v._x, this._y + v._y);
  }
  sub(v) {
    return new _Vec2(this._x - v._x, this._y - v._y);
  }
  mul(v) {
    return new _Vec2(this._x * v._x, this._y * v._y);
  }
  div(v) {
    return new _Vec2(this._x / v._x, this._y / v._y);
  }
  scale(scalar) {
    return new _Vec2(this._x * scalar, this._y * scalar);
  }
  negate() {
    return new _Vec2(-this._x, -this._y);
  }
  // === Geometry ===
  dot(v) {
    return this._x * v._x + this._y * v._y;
  }
  cross(v) {
    return this._x * v._y - this._y * v._x;
  }
  length() {
    return Math.sqrt(this._x * this._x + this._y * this._y);
  }
  lengthSquared() {
    return this._x * this._x + this._y * this._y;
  }
  normalize() {
    const len = this.length();
    if (len === 0) return _Vec2.ZERO;
    return new _Vec2(this._x / len, this._y / len);
  }
  withLength(len) {
    const currentLen = this.length();
    if (currentLen === 0) return _Vec2.ZERO;
    const scale = len / currentLen;
    return new _Vec2(this._x * scale, this._y * scale);
  }
  // === Distance ===
  distanceTo(v) {
    return this.sub(v).length();
  }
  distanceSquaredTo(v) {
    return this.sub(v).lengthSquared();
  }
  // === Rotation ===
  angle() {
    return Math.atan2(this._y, this._x);
  }
  angleTo(v) {
    return Math.atan2(this.cross(v), this.dot(v));
  }
  rotate(angle) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return new _Vec2(this._x * cos - this._y * sin, this._x * sin + this._y * cos);
  }
  // === Interpolation ===
  lerp(v, t) {
    return new _Vec2(this._x + (v._x - this._x) * t, this._y + (v._y - this._y) * t);
  }
  moveToward(target, maxDelta) {
    const diff = target.sub(this);
    const dist = diff.length();
    if (dist <= maxDelta || dist === 0) return target;
    return this.add(diff.scale(maxDelta / dist));
  }
  // === Comparison ===
  equals(v) {
    return this._x === v._x && this._y === v._y;
  }
  approxEquals(v, epsilon = EPSILON) {
    return Math.abs(this._x - v._x) <= epsilon && Math.abs(this._y - v._y) <= epsilon;
  }
  // === Utility ===
  abs() {
    return new _Vec2(Math.abs(this._x), Math.abs(this._y));
  }
  floor() {
    return new _Vec2(Math.floor(this._x), Math.floor(this._y));
  }
  ceil() {
    return new _Vec2(Math.ceil(this._x), Math.ceil(this._y));
  }
  round() {
    return new _Vec2(Math.round(this._x), Math.round(this._y));
  }
  clamp(min, max) {
    return new _Vec2(
      Math.max(min._x, Math.min(max._x, this._x)),
      Math.max(min._y, Math.min(max._y, this._y))
    );
  }
  clone() {
    return new _Vec2(this._x, this._y);
  }
  toString() {
    return `Vec2(${this._x}, ${this._y})`;
  }
  toArray() {
    return [this._x, this._y];
  }
  // === Static Factories ===
  static from(obj) {
    return new _Vec2(obj.x, obj.y);
  }
  static fromAngle(angle) {
    return new _Vec2(Math.cos(angle), Math.sin(angle));
  }
};

// packages/math/dist/index.js
var Rect = class _Rect {
  x;
  y;
  width;
  height;
  constructor(x, y, width, height) {
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
  }
  // === Computed Properties ===
  get left() {
    return this.x;
  }
  get right() {
    return this.x + this.width;
  }
  get top() {
    return this.y;
  }
  get bottom() {
    return this.y + this.height;
  }
  get center() {
    return new Vec2(this.x + this.width / 2, this.y + this.height / 2);
  }
  get size() {
    return new Vec2(this.width, this.height);
  }
  get topLeft() {
    return new Vec2(this.x, this.y);
  }
  get topRight() {
    return new Vec2(this.x + this.width, this.y);
  }
  get bottomLeft() {
    return new Vec2(this.x, this.y + this.height);
  }
  get bottomRight() {
    return new Vec2(this.x + this.width, this.y + this.height);
  }
  // === Queries ===
  contains(point) {
    return point.x >= this.x && point.x <= this.right && point.y >= this.y && point.y <= this.bottom;
  }
  containsRect(other) {
    return other.x >= this.x && other.right <= this.right && other.y >= this.y && other.bottom <= this.bottom;
  }
  intersects(other) {
    return this.x < other.right && this.right > other.x && this.y < other.bottom && this.bottom > other.y;
  }
  // === Operations ===
  intersection(other) {
    const x = Math.max(this.x, other.x);
    const y = Math.max(this.y, other.y);
    const right = Math.min(this.right, other.right);
    const bottom = Math.min(this.bottom, other.bottom);
    if (right <= x || bottom <= y) return null;
    return new _Rect(x, y, right - x, bottom - y);
  }
  union(other) {
    const x = Math.min(this.x, other.x);
    const y = Math.min(this.y, other.y);
    const right = Math.max(this.right, other.right);
    const bottom = Math.max(this.bottom, other.bottom);
    return new _Rect(x, y, right - x, bottom - y);
  }
  expand(amount) {
    return new _Rect(
      this.x - amount,
      this.y - amount,
      this.width + amount * 2,
      this.height + amount * 2
    );
  }
  expandToInclude(point) {
    const x = Math.min(this.x, point.x);
    const y = Math.min(this.y, point.y);
    const right = Math.max(this.right, point.x);
    const bottom = Math.max(this.bottom, point.y);
    return new _Rect(x, y, right - x, bottom - y);
  }
  // === Utility ===
  equals(other) {
    return this.x === other.x && this.y === other.y && this.width === other.width && this.height === other.height;
  }
  clone() {
    return new _Rect(this.x, this.y, this.width, this.height);
  }
  toString() {
    return `Rect(${this.x}, ${this.y}, ${this.width}, ${this.height})`;
  }
  // === Static Factories ===
  static fromCenter(center, size) {
    return new _Rect(center.x - size.x / 2, center.y - size.y / 2, size.x, size.y);
  }
  static fromPoints(p1, p2) {
    const x = Math.min(p1.x, p2.x);
    const y = Math.min(p1.y, p2.y);
    return new _Rect(x, y, Math.max(p1.x, p2.x) - x, Math.max(p1.y, p2.y) - y);
  }
  static fromMinMax(min, max) {
    return new _Rect(min.x, min.y, max.x - min.x, max.y - min.y);
  }
};
var AABB = class _AABB {
  min;
  max;
  constructor(min, max) {
    this.min = min;
    this.max = max;
  }
  // === Computed ===
  get center() {
    return new Vec2((this.min.x + this.max.x) / 2, (this.min.y + this.max.y) / 2);
  }
  get size() {
    return new Vec2(this.max.x - this.min.x, this.max.y - this.min.y);
  }
  get width() {
    return this.max.x - this.min.x;
  }
  get height() {
    return this.max.y - this.min.y;
  }
  // === Queries ===
  contains(point) {
    return point.x >= this.min.x && point.x <= this.max.x && point.y >= this.min.y && point.y <= this.max.y;
  }
  overlaps(other) {
    return this.min.x < other.max.x && this.max.x > other.min.x && this.min.y < other.max.y && this.max.y > other.min.y;
  }
  containsAABB(other) {
    return other.min.x >= this.min.x && other.max.x <= this.max.x && other.min.y >= this.min.y && other.max.y <= this.max.y;
  }
  // === Operations ===
  merge(other) {
    return new _AABB(
      new Vec2(Math.min(this.min.x, other.min.x), Math.min(this.min.y, other.min.y)),
      new Vec2(Math.max(this.max.x, other.max.x), Math.max(this.max.y, other.max.y))
    );
  }
  expand(amount) {
    return new _AABB(
      new Vec2(this.min.x - amount, this.min.y - amount),
      new Vec2(this.max.x + amount, this.max.y + amount)
    );
  }
  // === Conversion ===
  toRect() {
    return new Rect(this.min.x, this.min.y, this.max.x - this.min.x, this.max.y - this.min.y);
  }
  // === Static Factories ===
  static fromRect(rect) {
    return new _AABB(new Vec2(rect.x, rect.y), new Vec2(rect.x + rect.width, rect.y + rect.height));
  }
  static fromPoints(points) {
    if (points.length === 0) {
      return new _AABB(Vec2.ZERO, Vec2.ZERO);
    }
    const first = points[0];
    let minX = first.x;
    let minY = first.y;
    let maxX = first.x;
    let maxY = first.y;
    for (let i = 1; i < points.length; i++) {
      const p = points[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return new _AABB(new Vec2(minX, minY), new Vec2(maxX, maxY));
  }
  static fromCenterSize(center, size) {
    const half = size.scale(0.5);
    return new _AABB(center.sub(half), center.add(half));
  }
};
var Color = class _Color {
  r;
  g;
  b;
  a;
  constructor(r, g, b, a = 1) {
    this.r = r;
    this.g = g;
    this.b = b;
    this.a = a;
  }
  // === Named Constants ===
  static WHITE = new _Color(1, 1, 1, 1);
  static BLACK = new _Color(0, 0, 0, 1);
  static RED = new _Color(1, 0, 0, 1);
  static GREEN = new _Color(0, 1, 0, 1);
  static BLUE = new _Color(0, 0, 1, 1);
  static YELLOW = new _Color(1, 1, 0, 1);
  static CYAN = new _Color(0, 1, 1, 1);
  static MAGENTA = new _Color(1, 0, 1, 1);
  static TRANSPARENT = new _Color(0, 0, 0, 0);
  // === Operations ===
  lerp(other, t) {
    return new _Color(
      this.r + (other.r - this.r) * t,
      this.g + (other.g - this.g) * t,
      this.b + (other.b - this.b) * t,
      this.a + (other.a - this.a) * t
    );
  }
  multiply(other) {
    return new _Color(this.r * other.r, this.g * other.g, this.b * other.b, this.a * other.a);
  }
  withAlpha(a) {
    return new _Color(this.r, this.g, this.b, a);
  }
  // === Conversion ===
  toHex() {
    const r = Math.round(clamp(this.r, 0, 1) * 255);
    const g = Math.round(clamp(this.g, 0, 1) * 255);
    const b = Math.round(clamp(this.b, 0, 1) * 255);
    const hex = `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
    if (this.a < 1) {
      const a = Math.round(clamp(this.a, 0, 1) * 255);
      return `${hex}${a.toString(16).padStart(2, "0")}`;
    }
    return hex;
  }
  toCSS() {
    const r = Math.round(clamp(this.r, 0, 1) * 255);
    const g = Math.round(clamp(this.g, 0, 1) * 255);
    const b = Math.round(clamp(this.b, 0, 1) * 255);
    return `rgba(${r}, ${g}, ${b}, ${this.a})`;
  }
  toArray() {
    return [this.r, this.g, this.b, this.a];
  }
  // === Comparison ===
  equals(other) {
    return this.r === other.r && this.g === other.g && this.b === other.b && this.a === other.a;
  }
  // === Static Factories ===
  static fromHex(hex) {
    let h = hex.startsWith("#") ? hex.slice(1) : hex;
    if (h.length === 3) {
      const c0 = h.charAt(0);
      const c1 = h.charAt(1);
      const c2 = h.charAt(2);
      h = c0 + c0 + c1 + c1 + c2 + c2;
    }
    if (h.length === 4) {
      const c0 = h.charAt(0);
      const c1 = h.charAt(1);
      const c2 = h.charAt(2);
      const c3 = h.charAt(3);
      h = c0 + c0 + c1 + c1 + c2 + c2 + c3 + c3;
    }
    const r = Number.parseInt(h.slice(0, 2), 16) / 255;
    const g = Number.parseInt(h.slice(2, 4), 16) / 255;
    const b = Number.parseInt(h.slice(4, 6), 16) / 255;
    const a = h.length >= 8 ? Number.parseInt(h.slice(6, 8), 16) / 255 : 1;
    return new _Color(r, g, b, a);
  }
  static fromHSL(h, s, l, a = 1) {
    if (s === 0) {
      return new _Color(l, l, l, a);
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hueToRgb = (p2, q2, t) => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p2 + (q2 - p2) * 6 * tt;
      if (tt < 1 / 2) return q2;
      if (tt < 2 / 3) return p2 + (q2 - p2) * (2 / 3 - tt) * 6;
      return p2;
    };
    return new _Color(hueToRgb(p, q, h + 1 / 3), hueToRgb(p, q, h), hueToRgb(p, q, h - 1 / 3), a);
  }
  static fromBytes(r, g, b, a = 255) {
    return new _Color(r / 255, g / 255, b / 255, a / 255);
  }
};
var Matrix2D = class _Matrix2D {
  a;
  b;
  c;
  d;
  e;
  // translateX
  f;
  // translateY
  constructor(a, b, c, d, e, f) {
    this.a = a;
    this.b = b;
    this.c = c;
    this.d = d;
    this.e = e;
    this.f = f;
  }
  // === Static Constants ===
  static IDENTITY = new _Matrix2D(1, 0, 0, 1, 0, 0);
  // === Static Factories ===
  static translate(x, y) {
    return new _Matrix2D(1, 0, 0, 1, x, y);
  }
  static rotate(angle) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return new _Matrix2D(cos, sin, -sin, cos, 0, 0);
  }
  static scale(sx, sy) {
    return new _Matrix2D(sx, 0, 0, sy, 0, 0);
  }
  /**
   * Compose a full TRS transform. This is the primary factory for Node2D.
   * Order: translate x rotate x scale (applied right-to-left: scale first, then rotate, then translate)
   */
  static compose(position, rotation, scale) {
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    return new _Matrix2D(
      cos * scale.x,
      // a
      sin * scale.x,
      // b
      -sin * scale.y,
      // c
      cos * scale.y,
      // d
      position.x,
      // e
      position.y
      // f
    );
  }
  // === Operations ===
  multiply(other) {
    return new _Matrix2D(
      this.a * other.a + this.c * other.b,
      this.b * other.a + this.d * other.b,
      this.a * other.c + this.c * other.d,
      this.b * other.c + this.d * other.d,
      this.a * other.e + this.c * other.f + this.e,
      this.b * other.e + this.d * other.f + this.f
    );
  }
  premultiply(other) {
    return other.multiply(this);
  }
  // === Transform Points ===
  transformPoint(p) {
    return new Vec2(this.a * p.x + this.c * p.y + this.e, this.b * p.x + this.d * p.y + this.f);
  }
  transformVector(v) {
    return new Vec2(this.a * v.x + this.c * v.y, this.b * v.x + this.d * v.y);
  }
  inverseTransformPoint(p) {
    const inv = this.inverse();
    return inv.transformPoint(p);
  }
  // === Decomposition ===
  decompose() {
    const position = new Vec2(this.e, this.f);
    const sx = Math.sqrt(this.a * this.a + this.b * this.b);
    const sy = Math.sqrt(this.c * this.c + this.d * this.d);
    const det = this.determinant();
    const rotation = Math.atan2(this.b, this.a);
    return {
      position,
      rotation,
      scale: new Vec2(sx, det < 0 ? -sy : sy)
    };
  }
  getTranslation() {
    return new Vec2(this.e, this.f);
  }
  getRotation() {
    return Math.atan2(this.b, this.a);
  }
  getScale() {
    const sx = Math.sqrt(this.a * this.a + this.b * this.b);
    const sy = Math.sqrt(this.c * this.c + this.d * this.d);
    const det = this.determinant();
    return new Vec2(sx, det < 0 ? -sy : sy);
  }
  // === Inverse ===
  inverse() {
    const det = this.determinant();
    if (det === 0) return _Matrix2D.IDENTITY;
    const invDet = 1 / det;
    return new _Matrix2D(
      this.d * invDet,
      -this.b * invDet,
      -this.c * invDet,
      this.a * invDet,
      (this.c * this.f - this.d * this.e) * invDet,
      (this.b * this.e - this.a * this.f) * invDet
    );
  }
  determinant() {
    return this.a * this.d - this.b * this.c;
  }
  // === Comparison ===
  equals(m) {
    return this.a === m.a && this.b === m.b && this.c === m.c && this.d === m.d && this.e === m.e && this.f === m.f;
  }
  approxEquals(m, epsilon = EPSILON) {
    return Math.abs(this.a - m.a) <= epsilon && Math.abs(this.b - m.b) <= epsilon && Math.abs(this.c - m.c) <= epsilon && Math.abs(this.d - m.d) <= epsilon && Math.abs(this.e - m.e) <= epsilon && Math.abs(this.f - m.f) <= epsilon;
  }
  // === Basis Vectors ===
  /** Get the X basis vector (first column: a, b). Used by SAT for separation axes. */
  basisX() {
    return new Vec2(this.a, this.b);
  }
  /** Get the Y basis vector (second column: c, d). Used by SAT for separation axes. */
  basisY() {
    return new Vec2(this.c, this.d);
  }
  /**
   * True if this transform has no rotation or scale (just translation).
   * Enables fast-path collision for axis-aligned shapes.
   */
  isTranslationOnly() {
    return Math.abs(this.a - 1) <= EPSILON && Math.abs(this.b) <= EPSILON && Math.abs(this.c) <= EPSILON && Math.abs(this.d - 1) <= EPSILON;
  }
  // === Utility ===
  toArray() {
    return [this.a, this.b, this.c, this.d, this.e, this.f];
  }
  toString() {
    return `Matrix2D(${this.a}, ${this.b}, ${this.c}, ${this.d}, ${this.e}, ${this.f})`;
  }
};
var SeededRandom = class _SeededRandom {
  /** The original seed value passed to the constructor (immutable). */
  seed;
  _state;
  constructor(seed) {
    this.seed = seed;
    this._state = seed;
  }
  // === Core ===
  /** Returns a float in [0, 1). Advances the state. */
  next() {
    return this.advance();
  }
  // === Convenience ===
  /** Random integer in [min, max] (inclusive). */
  int(min, max) {
    return min + Math.floor(this.advance() * (max - min + 1));
  }
  /** Random float in [min, max). */
  float(min, max) {
    return min + this.advance() * (max - min);
  }
  /** Returns true with the given probability (default 0.5). */
  bool(probability = 0.5) {
    return this.advance() < probability;
  }
  /** Pick a random element from an array. */
  pick(array) {
    return array[Math.floor(this.advance() * array.length)];
  }
  /** Return a shuffled copy (Fisher-Yates). Does NOT mutate the input. */
  shuffle(array) {
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(this.advance() * (i + 1));
      const tmp = result[i];
      result[i] = result[j];
      result[j] = tmp;
    }
    return result;
  }
  /** Random angle in [0, 2*PI). */
  angle() {
    return this.advance() * Math.PI * 2;
  }
  /** Random unit vector (direction). */
  direction() {
    const a = this.angle();
    return new Vec2(Math.cos(a), Math.sin(a));
  }
  /** Random point inside a circle of given radius, centered at origin. */
  inCircle(radius) {
    const a = this.angle();
    const r = radius * Math.sqrt(this.advance());
    return new Vec2(Math.cos(a) * r, Math.sin(a) * r);
  }
  /** Random point inside a rectangle of given size, starting at origin. */
  inRect(width, height) {
    return new Vec2(this.advance() * width, this.advance() * height);
  }
  /** Random color (full alpha). */
  color() {
    return new Color(this.advance(), this.advance(), this.advance(), 1);
  }
  /** Weighted random selection. */
  weighted(items) {
    let total = 0;
    for (const item of items) {
      total += item.weight;
    }
    let roll = this.advance() * total;
    for (const item of items) {
      roll -= item.weight;
      if (roll <= 0) return item.value;
    }
    return items[items.length - 1].value;
  }
  /**
   * Fork: create a child RNG with its own independent sequence.
   * The child's seed is derived deterministically from the parent's state + label hash.
   */
  fork(label) {
    let childSeed = this._state;
    if (label) {
      let hash = 5381;
      for (let i = 0; i < label.length; i++) {
        hash = (hash << 5) + hash + label.charCodeAt(i) | 0;
      }
      childSeed = childSeed + hash | 0;
    }
    this.advance();
    return new _SeededRandom(childSeed);
  }
  /** Get the current internal state (for serialization/restore). */
  get state() {
    return this._state;
  }
  /** Restore an RNG from a previously serialized state. */
  static fromState(state) {
    const rng = new _SeededRandom(0);
    rng._state = state;
    return rng;
  }
  // === Private: mulberry32 ===
  advance() {
    this._state += 1831565813;
    let t = this._state;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
};

// packages/core/dist/index.js
var Signal = class {
  handlers = [];
  /** Emit this signal with the given payload. All connected handlers fire synchronously. */
  emit(...args) {
    const payload = args[0];
    const snapshot = [...this.handlers];
    for (const handler of snapshot) {
      handler(payload);
    }
  }
  /** Connect a handler. Returns a SignalConnection for disconnection. */
  connect(handler) {
    this.handlers.push(handler);
    const connection = {
      get connected() {
        return self.handlers.includes(handler);
      },
      disconnect: () => {
        this.disconnect(handler);
      }
    };
    const self = this;
    return connection;
  }
  /** Connect a handler that fires once, then auto-disconnects. */
  once(handler) {
    const wrapper = (payload) => {
      this.disconnect(wrapper);
      handler(payload);
    };
    return this.connect(wrapper);
  }
  /** Disconnect a specific handler. */
  disconnect(handler) {
    const idx = this.handlers.indexOf(handler);
    if (idx === -1) return;
    this.handlers.splice(idx, 1);
  }
  /** Remove all handlers. Called automatically when the owning node is destroyed. */
  disconnectAll() {
    this.handlers.length = 0;
  }
  /** Number of connected handlers. */
  get listenerCount() {
    return this.handlers.length;
  }
  /** Whether any handlers are connected. */
  get hasListeners() {
    return this.handlers.length > 0;
  }
};
function signal() {
  return new Signal();
}
var AssetLoader = class {
  images = /* @__PURE__ */ new Map();
  jsonData = /* @__PURE__ */ new Map();
  _customAssets = /* @__PURE__ */ new Map();
  _customLoaders = /* @__PURE__ */ new Map();
  failed = /* @__PURE__ */ new Set();
  /** Fires during loading with progress info. */
  progress = signal();
  /** Fires when all assets are loaded (including any that failed). */
  complete = signal();
  /** Fires when an individual asset fails to load. */
  error = signal();
  /** Register a custom loader for a new asset type (e.g. "audio"). */
  registerLoader(type, loader) {
    this._customLoaders.set(type, loader);
  }
  /** Load all assets in a manifest. */
  async load(manifest) {
    const entries = [];
    for (const path of manifest.images ?? []) {
      entries.push({ type: "image", path });
    }
    for (const path of manifest.json ?? []) {
      entries.push({ type: "json", path });
    }
    for (const path of manifest.xml ?? []) {
      entries.push({ type: "xml", path });
    }
    for (const path of manifest.tmx ?? []) {
      entries.push({ type: "tmx", path });
    }
    for (const [key, paths] of Object.entries(manifest)) {
      if (key === "images" || key === "json" || key === "xml" || key === "tmx") continue;
      if (!Array.isArray(paths)) continue;
      if (!this._customLoaders.has(key)) {
        console.warn(`No loader registered for asset type "${key}". Skipping.`);
        continue;
      }
      for (const path of paths) {
        entries.push({ type: key, path });
      }
    }
    const total = entries.length;
    let loaded = 0;
    await Promise.allSettled(
      entries.map(async (entry) => {
        try {
          if (entry.type === "image") {
            const response = await fetch(entry.path);
            if (!response.ok) {
              throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            const blob = await response.blob();
            const bitmap = await createImageBitmap(blob);
            this.images.set(this.nameFromPath(entry.path), bitmap);
          } else if (entry.type === "json") {
            const response = await fetch(entry.path);
            if (!response.ok) {
              throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            const data = await response.json();
            this.jsonData.set(this.nameFromPath(entry.path), data);
          } else if (entry.type === "xml" || entry.type === "tmx") {
            const response = await fetch(entry.path);
            if (!response.ok) {
              throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            const text = await response.text();
            this._customAssets.set(this.nameFromPath(entry.path), text);
          } else {
            const loader = this._customLoaders.get(entry.type);
            if (loader) {
              const name = this.nameFromPath(entry.path);
              const result = await loader(name, entry.path);
              this._customAssets.set(name, result);
            }
          }
          loaded++;
          this.progress.emit({ loaded, total, asset: entry.path });
        } catch (err) {
          const error = err instanceof Error ? err : new Error(String(err));
          this.failed.add(entry.path);
          this.error.emit({ asset: entry.path, error });
        }
      })
    );
    this.complete.emit();
  }
  /** Retry loading a specific failed asset. */
  async retry(name) {
    const path = name;
    this.failed.delete(path);
    const isImage = /\.(png|jpg|jpeg|gif|svg|webp|bmp)$/i.test(path);
    const manifest = isImage ? { images: [path] } : { json: [path] };
    await this.load(manifest);
  }
  /** Get a loaded image by its path/name. */
  getImage(name) {
    return this.images.get(name) ?? null;
  }
  /** Get a loaded JSON object by its path/name. */
  getJSON(name) {
    return this.jsonData.get(name) ?? null;
  }
  /** Get a custom-loaded asset by name. */
  get(name) {
    return this._customAssets.get(name) ?? null;
  }
  /** Get a custom-loaded asset by name, throwing if not found. */
  require(name) {
    const asset = this.get(name);
    if (asset == null) {
      throw new Error(`Required asset "${name}" not loaded. Call game.assets.load() first.`);
    }
    return asset;
  }
  /** Check if a specific asset is loaded. */
  isLoaded(name) {
    return this.images.has(name) || this.jsonData.has(name) || this._customAssets.has(name);
  }
  /** Check if all assets are loaded. */
  get allLoaded() {
    return this.failed.size === 0;
  }
  /** Get list of assets that failed to load. */
  get failedAssets() {
    return [...this.failed];
  }
  /** @internal Store an image directly (for testing). */
  _storeImage(name, image) {
    this.images.set(name, image);
  }
  /** @internal Store JSON data directly (for testing). */
  _storeJSON(name, data) {
    this.jsonData.set(name, data);
  }
  /** @internal Store a custom asset directly (for testing). */
  _storeCustom(name, data) {
    this._customAssets.set(name, data);
  }
  nameFromPath(path) {
    const parts = path.split("/");
    const filename = parts[parts.length - 1] ?? path;
    const dotIdx = filename.lastIndexOf(".");
    return dotIdx > 0 ? filename.slice(0, dotIdx) : filename;
  }
};
var IS_NODE_CLASS = /* @__PURE__ */ Symbol.for("quintus:NodeClass");
var CURRENT_BUILD_OWNER = /* @__PURE__ */ Symbol.for("quintus:currentBuildOwner");
var RESOLVE_BUILD_REFS = /* @__PURE__ */ Symbol.for("quintus:resolveBuildRefs");
var nextNodeId = 0;
function _resetNodeIdCounter() {
  nextNodeId = 0;
}
var Node = class _Node {
  static [IS_NODE_CLASS] = true;
  // === Identity ===
  name;
  id;
  // === Tree ===
  _parent = null;
  _children = [];
  // === Lifecycle State ===
  _isReady = false;
  _isInsideTree = false;
  _isDestroyed = false;
  _pendingDestroy = false;
  // === Pause Mode ===
  pauseMode = "inherit";
  // === Tags ===
  _tags = /* @__PURE__ */ new Set();
  // === Built-in Signals ===
  treeEntered = signal();
  treeExited = signal();
  readySignal = signal();
  destroying = signal();
  constructor() {
    this.id = nextNodeId++;
    this.name = this.constructor.name;
  }
  // === Tree Accessors ===
  get parent() {
    return this._parent;
  }
  get children() {
    return this._children;
  }
  get isReady() {
    return this._isReady;
  }
  get isInsideTree() {
    return this._isInsideTree;
  }
  get isDestroyed() {
    return this._isDestroyed;
  }
  // === Tags ===
  tag(...tags) {
    for (const t of tags) this._tags.add(t);
    return this;
  }
  untag(...tags) {
    for (const t of tags) this._tags.delete(t);
    return this;
  }
  hasTag(tag) {
    return this._tags.has(tag);
  }
  get tags() {
    return this._tags;
  }
  // === Bulk Property Setter ===
  /** Set multiple properties at once. Returns this for chaining. */
  set(props) {
    Object.assign(this, props);
    return this;
  }
  add(nodeOrClass, props) {
    if (typeof nodeOrClass === "function") {
      const node = new nodeOrClass();
      if (props) Object.assign(node, props);
      this._addChildNode(node);
      return node;
    }
    this._addChildNode(nodeOrClass);
    return this;
  }
  _addChildNode(node) {
    if (node === this) {
      throw new Error("Cannot add a node to itself.");
    }
    if (node._parent) {
      throw new Error(
        `Cannot add "${node.name}" to "${this.name}": node already has a parent "${node._parent.name}". Call removeSelf() first.`
      );
    }
    if (this._isAncestorOf(node)) {
      throw new Error(`Cannot add an ancestor as a child (would create cycle).`);
    }
    this._children.push(node);
    node._parent = this;
    this._onChildAdded(node);
    if (this._isInsideTree || this._isSceneRoot()) {
      this._enterTreeRecursive(node);
    }
    this.gameOrNull?._markRenderDirty();
  }
  _isAncestorOf(node) {
    let current = this._parent;
    while (current) {
      if (current === node) return true;
      current = current._parent;
    }
    return false;
  }
  _isSceneRoot() {
    return false;
  }
  /** @internal Called by the scene/game to mark this node as inside the tree */
  _setInsideTree(value) {
    this._isInsideTree = value;
  }
  /** @internal Called by Game to mark the scene root as ready (bypasses _enterTreeRecursive). */
  _markReady() {
    this._isReady = true;
  }
  _enterTreeRecursive(node) {
    node._isInsideTree = true;
    node.onEnterTree();
    node.treeEntered.emit();
    if (!node._isReady) {
      const g = globalThis;
      const prevOwner = g[CURRENT_BUILD_OWNER];
      g[CURRENT_BUILD_OWNER] = node;
      const built = node.build();
      const resolve = g[RESOLVE_BUILD_REFS];
      if (typeof resolve === "function") resolve();
      g[CURRENT_BUILD_OWNER] = prevOwner;
      if (built !== null) {
        const nodes = Array.isArray(built) ? built.flat(Infinity) : [built];
        for (const child of nodes) {
          if (child instanceof _Node && !child._parent) {
            node._children.push(child);
            child._parent = node;
            node._onChildAdded(child);
          }
        }
      }
    }
    for (const child of node._children) {
      if (!child._isInsideTree) {
        this._enterTreeRecursive(child);
      }
    }
    if (!node._isReady) {
      node._isReady = true;
      node.onReady();
      node.readySignal.emit();
      const game = node.gameOrNull;
      if (game?.debug) {
        const tags = node._tags.size > 0 ? ` tags=[${[...node._tags].join(",")}]` : "";
        game.debugLog.write(
          {
            category: "lifecycle",
            message: `${node.constructor.name}#${node.id}.onReady${tags}`
          },
          game.fixedFrame,
          game.elapsed
        );
      }
    }
  }
  /**
   * Detach a child **immediately and synchronously**. The child is *not* destroyed:
   * `onExitTree`/`treeExited` fire for it and its whole subtree (it is leaving the
   * tree), but `destroying`, `onDestroy` and the signal `disconnectAll` teardown do
   * **not** run, and `isDestroyed` stays `false`. Use this to move a node between
   * parents or to park it for later re-`add()`ing — not to get rid of it.
   *
   * Because the splice happens immediately, calling this from inside `onFixedUpdate`
   * mutates the array the update walk is iterating, so a sibling can be skipped for
   * that frame. {@link Node.destroy} has no such hazard — it never mutates the tree.
   *
   * **Footgun — never pair the two:**
   * ```ts
   * parent.removeChild(child);
   * child.destroy();  // ← silently does nothing
   * ```
   * `removeChild()` nulls the parent link, so `destroy()` can no longer walk up to the
   * scene's destroy queue: the node is flagged `isDestroyed` but is never processed,
   * and `onDestroy` never runs. To remove a node *with* its lifecycle, call
   * `destroy()` on its own — since a destroyed node is invisible to every tree query
   * in the same tick, there is no reason to detach it first.
   *
   * @see {@link Node.destroy} for removal *with* teardown.
   * @see [Embedding quintus2](../../quintus2/docs/embedding.md) — resolves in-site in the
   * generated docs, and on disk at `node_modules/quintus2/docs/embedding.md` once installed.
   * @see [Embedding quintus2 on GitHub](https://github.com/cykod/quintus2/blob/main/packages/quintus2/docs/embedding.md)
   */
  removeChild(node) {
    const idx = this._children.indexOf(node);
    if (idx === -1) return;
    if (node._isInsideTree) {
      this._exitTreeRecursive(node);
    }
    this._children.splice(idx, 1);
    node._parent = null;
    this.gameOrNull?._markRenderDirty();
  }
  _exitTreeRecursive(node) {
    node.onExitTree();
    node.treeExited.emit();
    for (const child of node._children) {
      this._exitTreeRecursive(child);
    }
    node._isInsideTree = false;
  }
  /**
   * Detach this node from its parent immediately. No-op at the root.
   * Identical contract to {@link Node.removeChild} (which it delegates to):
   * synchronous, **not** a destroy, and never to be followed by `destroy()`.
   */
  removeSelf() {
    if (this._parent) {
      this._parent.removeChild(this);
    }
  }
  // === Type Guard ===
  /**
   * Runtime `instanceof` check that narrows the static type:
   * `if (node.is(Actor)) { node.move(dt); }`
   *
   * Unlike the tree queries below this is a **pure type guard** and deliberately
   * ignores `isDestroyed` — narrowing must not depend on lifecycle state, so
   * `node.is(Actor)` stays `true` for a node awaiting end-of-frame teardown.
   * Check {@link Node.isDestroyed} yourself if you are holding a reference across
   * frames.
   *
   * Accepts any node class (`NodeType`), including abstract ones and ones
   * with required constructor arguments.
   */
  is(type) {
    return this instanceof type;
  }
  // === Tree Queries ===
  // Invariant: a destroyed node and its whole subtree are invisible to every
  // tree query in the same tick — including when the destroyed node is the
  // receiver. `destroy()` flags only the receiver (descendants are flagged
  // later, in `_processDestroy`), so each recursive walk needs both an
  // `this.isDestroyed` receiver guard and a per-child skip.
  /**
   * Depth-first search for the first **descendant** named `name`. Excludes `this`.
   * Returns `null` when nothing matches.
   *
   * Names are not unique or indexed — this is an O(n) walk of the subtree, fine for
   * setup and occasional lookups, not for per-frame use. Cache the result instead.
   *
   * Skips destroyed nodes and their whole subtrees, so a node `destroy()`ed earlier
   * in the same tick is never returned even though it is still spliced into
   * `parent.children` until end-of-frame cleanup.
   *
   * @see {@link Node.destroy} for the deferral this compensates for.
   */
  find(name) {
    if (this.isDestroyed) return null;
    for (const child of this._children) {
      if (child.isDestroyed) continue;
      if (child.name === name) return child;
      const found = child.find(name);
      if (found) return found;
    }
    return null;
  }
  findAll(tag, type) {
    const result = [];
    this._collectByTag(tag, result);
    if (type) return result.filter((n) => n instanceof type);
    return result;
  }
  findFirst(tag, type) {
    return this._findFirstByTag(tag, type ?? null);
  }
  _findFirstByTag(tag, type) {
    if (this.isDestroyed) return null;
    if (this.hasTag(tag) && (!type || this instanceof type)) return this;
    for (const child of this._children) {
      const found = child._findFirstByTag(tag, type);
      if (found) return found;
    }
    return null;
  }
  _collectByTag(tag, result) {
    if (this.isDestroyed) return;
    if (this.hasTag(tag)) result.push(this);
    for (const child of this._children) {
      child._collectByTag(tag, result);
    }
  }
  /**
   * First **direct child** matching `type`. Does not recurse and does not consider
   * `this`. Returns `null` when there is none.
   *
   * This is the standard way to reach a node's own composed parts — e.g. an
   * {@link Node.build}-declared `CollisionShape` or sprite:
   * ```ts
   * const shape = actor.getChild(CollisionShape);
   * ```
   *
   * Destroyed children are skipped in the same tick they are destroyed. The physics
   * solver deliberately does not go through this — see {@link Node.destroy}.
   */
  getChild(type) {
    if (this.isDestroyed) return null;
    return this._children.find((c) => !c.isDestroyed && c instanceof type) ?? null;
  }
  /**
   * All **direct children** matching `type`, in child order. Does not recurse and
   * does not consider `this`. Returns `[]` (never `null`) when there is no match, and
   * `[]` when the receiver itself is destroyed.
   *
   * Destroyed children are skipped in the same tick they are destroyed.
   */
  getChildren(type) {
    if (this.isDestroyed) return [];
    return this._children.filter((c) => !c.isDestroyed && c instanceof type);
  }
  /**
   * Depth-first search for the first **descendant** matching `type`.
   * **Excludes `this`** — contrast {@link Node.findAllByType}, which includes it.
   * Returns `null` when nothing matches.
   *
   * Accepts any node class (`NodeType`) — abstract classes and classes with
   * required constructor arguments both work, since the check is a runtime
   * `instanceof`:
   * ```ts
   * class Target extends Node2D {
   *   constructor(public spot: Vec2) { super(); }
   * }
   * const target = scene.findByType(Target); // Target | null, no cast needed
   * ```
   *
   * Skips destroyed nodes and their subtrees.
   */
  findByType(type) {
    if (this.isDestroyed) return null;
    for (const child of this._children) {
      if (child.isDestroyed) continue;
      if (child instanceof type) return child;
      const found = child.findByType(type);
      if (found) return found;
    }
    return null;
  }
  /**
   * Every node in this subtree matching `type`, depth-first. **Includes `this`** —
   * `enemy.findAllByType(Enemy)` contains `enemy` itself, unlike
   * {@link Node.findByType}, which starts at the children.
   *
   * Accepts any node class (`NodeType`) — a base class returns every subclass
   * instance too, and abstract base classes are allowed.
   *
   * Skips destroyed nodes and their subtrees, so this is safe to call in the same
   * tick as a bulk `destroy()` — the standard "clear and rebuild" reset:
   * ```ts
   * for (const t of scene.findAllByType(Target)) t.destroy();
   * scene.findAllByType(Target).length; // → 0, same tick
   * ```
   */
  findAllByType(type) {
    const result = [];
    this._collectByType(type, result);
    return result;
  }
  _collectByType(type, result) {
    if (this.isDestroyed) return;
    if (this instanceof type) result.push(this);
    for (const child of this._children) {
      child._collectByType(type, result);
    }
  }
  // === Scene/Game Access ===
  /** Returns the Scene this node belongs to. Throws if not in a tree. */
  get scene() {
    const s = this.sceneOrNull;
    if (!s) {
      throw new Error(
        `${this.constructor.name}#${this.id} "${this.name}" is not inside a scene tree. Use sceneOrNull if you need to check outside lifecycle hooks.`
      );
    }
    return s;
  }
  /** Returns the Scene this node belongs to, or null if not in a tree. */
  get sceneOrNull() {
    let current = this;
    while (current) {
      if (current._isScene) {
        return current;
      }
      current = current._parent;
    }
    return null;
  }
  /** Returns the Game instance. Throws if not in a tree. */
  get game() {
    const g = this.gameOrNull;
    if (!g) {
      throw new Error(
        `${this.constructor.name}#${this.id} "${this.name}" is not inside a scene tree. Use gameOrNull if you need to check outside lifecycle hooks.`
      );
    }
    return g;
  }
  /** Returns the Game instance, or null if not in a tree. */
  get gameOrNull() {
    const s = this.sceneOrNull;
    return s ? s.game : null;
  }
  // === Timer Convenience ===
  /** Run a callback once after `seconds` of fixed-time. Returns the Timer for manual stop. */
  after(seconds, callback) {
    const timer = _createTimer();
    timer.duration = seconds;
    timer.repeat = false;
    timer.autostart = true;
    timer.timeout.connect(() => {
      callback();
      timer.destroy();
    });
    this.add(timer);
    return timer;
  }
  /** Run a callback every `seconds` of fixed-time. Returns the Timer for manual stop. */
  every(seconds, callback) {
    const timer = _createTimer();
    timer.duration = seconds;
    timer.repeat = true;
    timer.autostart = true;
    timer.timeout.connect(callback);
    this.add(timer);
    return timer;
  }
  // === Serialization ===
  serialize() {
    return {
      id: this.id,
      type: this.constructor.name,
      name: this.name,
      tags: [...this._tags],
      children: this._children.map((c) => c.serialize())
    };
  }
  // === Pool Reset ===
  /**
   * @internal Reset engine-level state for object pool reuse.
   * Called by NodePool.acquire() before user reset().
   * Subclasses must call super._poolReset().
   */
  _poolReset() {
    this.id = nextNodeId++;
    this._isReady = false;
    this._isInsideTree = false;
    this._isDestroyed = false;
    this._pendingDestroy = false;
    this._tags.clear();
    this.pauseMode = "inherit";
    this.name = this.constructor.name;
    for (const child of [...this._children]) {
      child._parent = null;
    }
    this._children.length = 0;
    this._parent = null;
    this.treeEntered.disconnectAll();
    this.treeExited.disconnectAll();
    this.readySignal.disconnectAll();
    this.destroying.disconnectAll();
  }
  // === Lifecycle Methods (override in subclasses) ===
  onReady() {
  }
  onEnterTree() {
  }
  onExitTree() {
  }
  onUpdate(_dt) {
  }
  onFixedUpdate(_dt) {
  }
  onDestroy() {
  }
  /** Called after a child is added to this node. Override in subclasses (e.g., Layer). */
  _onChildAdded(_child) {
  }
  // === Declarative Build (override with @quintus/jsx) ===
  /** Override to declaratively define child nodes (used with @quintus/jsx). */
  build() {
    return null;
  }
  // === Destruction ===
  /**
   * Marks this node for destruction. **Deferred, but immediately invisible:**
   * `isDestroyed` is set synchronously, so this node *and its whole subtree*
   * stop being returned by every tree query (`find`, `findAll`, `findFirst`,
   * `findByType`, `findAllByType`, `getChild`, `getChildren`, `Scene.count`)
   * in the same tick. The splice out of the parent's child list and the full
   * teardown (`destroying`, `onDestroy`, `onExitTree`, `treeExited`, child
   * recursion, signal disconnect) run at end-of-frame cleanup — so the node is
   * still present in `parent.children` until then, and it is safe to call this
   * from `onFixedUpdate` without perturbing the current walk.
   *
   * The physics **solver** deliberately does not follow the query rule: a body
   * destroyed mid-tick keeps colliding for the remainder of that step, so an actor
   * never falls through a platform destroyed underneath it. Physics *scene* queries
   * (`raycast`, `queryCircle`, `findNearest`, …) do follow it and agree with the tree
   * queries. In short — queries answer "is it still in the game?" immediately; the
   * solver answers "what did this step collide with?" unchanged.
   *
   * A node with no scene ancestor has nowhere to queue: it is flagged `isDestroyed`,
   * but no teardown ever runs. That is why the `removeChild()`-then-`destroy()`
   * pairing below is a silent no-op.
   *
   * @example Destroying from a lifecycle hook, then re-querying in the same tick
   * ```ts
   * class Wave extends Node {
   *   override onFixedUpdate(): void {
   *     for (const e of this.findAll("enemy")) {
   *       if (e.hasTag("dead")) e.destroy();   // safe: no tree mutation
   *     }
   *     // Same tick, already consistent — the destroyed enemies are not counted.
   *     if (this.findAll("enemy").length === 0) this.tag("wave-cleared");
   *   }
   * }
   * ```
   *
   * @see {@link Node.removeChild} for immediate detach *without* any destroy hooks.
   * Do not call `removeChild()` and then `destroy()`: `removeChild()` nulls the
   * parent, so `destroy()` can no longer reach the scene's destroy queue and
   * the whole lifecycle is silently skipped.
   * @see [Embedding quintus2](../../quintus2/docs/embedding.md) — resolves in-site in the
   * generated docs, and on disk at `node_modules/quintus2/docs/embedding.md` once installed.
   * @see [Embedding quintus2 on GitHub](https://github.com/cykod/quintus2/blob/main/packages/quintus2/docs/embedding.md)
   */
  destroy() {
    if (this._isDestroyed) return;
    this._isDestroyed = true;
    this._pendingDestroy = true;
    this.sceneOrNull?._queueDestroy(this);
  }
  /** @internal Process pending destruction. Called by game loop cleanup. */
  _processDestroy() {
    if (!this._pendingDestroy) return;
    this._pendingDestroy = false;
    const game = this.gameOrNull;
    if (game?.debug) {
      game.debugLog.write(
        {
          category: "lifecycle",
          message: `${this.constructor.name}#${this.id}.onDestroy`
        },
        game.fixedFrame,
        game.elapsed
      );
    }
    this.destroying.emit();
    for (const child of [...this._children]) {
      child._isDestroyed = true;
      child._pendingDestroy = true;
      child._processDestroy();
    }
    this.onDestroy();
    if (this._isInsideTree) {
      this.onExitTree();
      this.treeExited.emit();
    }
    if (this._parent) {
      const idx = this._parent._children.indexOf(this);
      if (idx !== -1) this._parent._children.splice(idx, 1);
      this._parent = null;
    }
    this._isInsideTree = false;
    this.treeEntered.disconnectAll();
    this.treeExited.disconnectAll();
    this.readySignal.disconnectAll();
    this.destroying.disconnectAll();
  }
  // === Pause Mode Resolution ===
  /** @internal */
  _shouldProcess(scenePaused) {
    const mode = this._resolvePauseMode();
    if (mode === "independent") return true;
    return !scenePaused;
  }
  _resolvePauseMode() {
    if (this.pauseMode !== "inherit") return this.pauseMode;
    if (this._parent) return this._parent._resolvePauseMode();
    return "inherit";
  }
};
var _TimerFactory = null;
function _registerTimerFactory(factory) {
  _TimerFactory = factory;
}
function _createTimer() {
  if (!_TimerFactory) {
    throw new Error("Timer not available. Ensure @quintus/core Timer is imported.");
  }
  return _TimerFactory();
}
var Node2D = class _Node2D extends Node {
  // === Transform state ===
  _position;
  _rotation = 0;
  _scale;
  _localTransformDirty = true;
  _globalTransformDirty = true;
  _cachedLocalTransform = Matrix2D.IDENTITY;
  _cachedGlobalTransform = Matrix2D.IDENTITY;
  // === Rendering ===
  zIndex = 0;
  visible = true;
  alpha = 1;
  renderFixed = false;
  ySortChildren = false;
  constructor() {
    super();
    this._position = new Vec2(0, 0);
    this._position._onChange = () => this._markTransformDirty();
    this._scale = new Vec2(1, 1);
    this._scale._onChange = () => this._markTransformDirty();
  }
  // === Local Transform ===
  get position() {
    return this._position;
  }
  set position(v) {
    this._position._set(v.x, v.y);
  }
  get rotation() {
    return this._rotation;
  }
  set rotation(r) {
    if (this._rotation === r) return;
    this._rotation = r;
    this._markTransformDirty();
  }
  get scale() {
    return this._scale;
  }
  set scale(v) {
    this._scale._set(v.x, v.y);
  }
  // === Global Transform ===
  get globalPosition() {
    return this.globalTransform.getTranslation();
  }
  set globalPosition(v) {
    const parent = this.parent;
    if (parent instanceof _Node2D) {
      const local = parent.globalTransform.inverseTransformPoint(v);
      this._position._set(local.x, local.y);
    } else {
      this._position._set(v.x, v.y);
    }
  }
  get globalRotation() {
    return this.globalTransform.getRotation();
  }
  get globalScale() {
    return this.globalTransform.getScale();
  }
  get globalTransform() {
    if (this._globalTransformDirty) {
      const parent = this.parent;
      const parentTransform = parent instanceof _Node2D ? parent.globalTransform : Matrix2D.IDENTITY;
      this._cachedGlobalTransform = parentTransform.multiply(this.localTransform);
      this._globalTransformDirty = false;
    }
    return this._cachedGlobalTransform;
  }
  get localTransform() {
    if (this._localTransformDirty) {
      this._cachedLocalTransform = Matrix2D.compose(this._position, this._rotation, this._scale);
      this._localTransformDirty = false;
    }
    return this._cachedLocalTransform;
  }
  // === Serialization ===
  serialize() {
    const gp = this.globalPosition;
    return {
      ...super.serialize(),
      position: { x: this.position.x, y: this.position.y },
      rotation: this._rotation,
      scale: { x: this.scale.x, y: this.scale.y },
      globalPosition: { x: gp.x, y: gp.y },
      visible: this.visible,
      zIndex: this.zIndex,
      alpha: this.alpha,
      renderFixed: this.renderFixed
    };
  }
  // === Custom Drawing ===
  onDraw(_ctx) {
  }
  // === Convenience ===
  lookAt(target) {
    const dir = target.sub(this.globalPosition);
    this.rotation = dir.angle();
  }
  moveToward(target, speed, dt) {
    this.position = this.position.moveToward(target, speed * dt);
  }
  toLocal(worldPoint) {
    return this.globalTransform.inverseTransformPoint(worldPoint);
  }
  toGlobal(localPoint) {
    return this.globalTransform.transformPoint(localPoint);
  }
  // === Pool Reset ===
  /** @internal */
  _poolReset() {
    super._poolReset();
    this._position._set(0, 0);
    this._rotation = 0;
    this._scale._set(1, 1);
    this.zIndex = 0;
    this.visible = true;
    this.alpha = 1;
    this.renderFixed = false;
    this.ySortChildren = false;
    this._localTransformDirty = true;
    this._globalTransformDirty = true;
    this._cachedLocalTransform = Matrix2D.IDENTITY;
    this._cachedGlobalTransform = Matrix2D.IDENTITY;
  }
  // === Internal ===
  /** @internal Hook called after transform is marked dirty. Override in subclasses (e.g. CollisionObject) to react to transform changes. */
  _onTransformDirty() {
  }
  _markTransformDirty() {
    this._localTransformDirty = true;
    this._globalTransformDirty = true;
    for (const child of this.children) {
      if (child instanceof _Node2D) {
        child._markGlobalTransformDirty();
      }
    }
    this._onTransformDirty();
  }
  /** @internal */
  _markGlobalTransformDirty() {
    if (this._globalTransformDirty) return;
    this._globalTransformDirty = true;
    for (const child of this.children) {
      if (child instanceof _Node2D) {
        child._markGlobalTransformDirty();
      }
    }
  }
};
var Canvas2DDrawContext = class {
  constructor(ctx, assets) {
    this.ctx = ctx;
    this.assets = assets;
  }
  line(from, to, style) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.strokeStyle = (style?.color ?? Color.WHITE).toCSS();
    ctx.lineWidth = style?.width ?? 1;
    ctx.stroke();
  }
  rect(pos, size, style) {
    const ctx = this.ctx;
    if (style?.fill) {
      ctx.fillStyle = style.fill.toCSS();
      ctx.fillRect(pos.x, pos.y, size.x, size.y);
    }
    if (style?.stroke) {
      ctx.strokeStyle = style.stroke.toCSS();
      ctx.lineWidth = style?.strokeWidth ?? 1;
      ctx.strokeRect(pos.x, pos.y, size.x, size.y);
    }
  }
  circle(center, radius, style) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
    if (style?.fill) {
      ctx.fillStyle = style.fill.toCSS();
      ctx.fill();
    }
    if (style?.stroke) {
      ctx.strokeStyle = style.stroke.toCSS();
      ctx.lineWidth = style?.strokeWidth ?? 1;
      ctx.stroke();
    }
  }
  polygon(points, style) {
    if (points.length < 2) return;
    const ctx = this.ctx;
    ctx.beginPath();
    const first = points[0];
    ctx.moveTo(first.x, first.y);
    for (let i = 1; i < points.length; i++) {
      const pt = points[i];
      ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();
    if (style?.fill) {
      ctx.fillStyle = style.fill.toCSS();
      ctx.fill();
    }
    if (style?.stroke) {
      ctx.strokeStyle = style.stroke.toCSS();
      ctx.lineWidth = style?.strokeWidth ?? 1;
      ctx.stroke();
    }
  }
  text(text, pos, style) {
    const ctx = this.ctx;
    const size = style?.size ?? 16;
    const font = style?.font ?? "sans-serif";
    ctx.font = `${size}px ${font}`;
    ctx.fillStyle = (style?.color ?? Color.WHITE).toCSS();
    ctx.textAlign = style?.align ?? "left";
    ctx.textBaseline = style?.baseline ?? "top";
    ctx.fillText(text, pos.x, pos.y);
  }
  measureText(text, style) {
    const ctx = this.ctx;
    const size = style?.size ?? 16;
    const font = style?.font ?? "sans-serif";
    ctx.font = `${size}px ${font}`;
    const metrics = ctx.measureText(text);
    return new Vec2(metrics.width, size);
  }
  image(name, pos, options) {
    const img = this.assets.getImage(name);
    if (!img) return;
    const ctx = this.ctx;
    const src = options?.sourceRect;
    const flipH = options?.flipH ?? false;
    const flipV = options?.flipV ?? false;
    const dw = options?.width ?? (src ? src.width : img.width);
    const dh = options?.height ?? (src ? src.height : img.height);
    ctx.save();
    let drawX = pos.x;
    let drawY = pos.y;
    if (flipH || flipV) {
      ctx.translate(flipH ? pos.x + dw : pos.x, flipV ? pos.y + dh : pos.y);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      drawX = 0;
      drawY = 0;
    }
    if (src) {
      ctx.drawImage(
        img,
        Math.round(src.x),
        Math.round(src.y),
        Math.round(src.width),
        Math.round(src.height),
        drawX,
        drawY,
        dw,
        dh
      );
    } else {
      ctx.drawImage(img, drawX, drawY, dw, dh);
    }
    ctx.restore();
  }
  save() {
    this.ctx.save();
  }
  restore() {
    this.ctx.restore();
  }
  setAlpha(alpha) {
    this.ctx.globalAlpha = alpha;
  }
  setImageSmoothing(enabled) {
    this.ctx.imageSmoothingEnabled = enabled;
  }
  drawCanvas(canvas, x, y, width, height) {
    if (width != null && height != null) {
      this.ctx.drawImage(canvas, x, y, width, height);
    } else {
      this.ctx.drawImage(canvas, x, y);
    }
  }
};
var baseOnDraw = Node2D.prototype.onDraw;
var Canvas2DRenderer = class {
  ctx;
  drawContext;
  gameWidth;
  gameHeight;
  backgroundColor;
  pixelArt;
  /**
   * When true, snap transform translation to integer pixels before rendering.
   * Prevents sub-pixel seams between tiles and sprites.
   * Defaults to `true` — disable only if you need sub-pixel smoothness.
   */
  pixelSnap;
  // Pre-allocated render list — reused between frames
  renderList = [];
  _renderListDirty = true;
  /** True when any node in the tree uses ySortChildren. Disables caching. */
  _hasYSort = false;
  constructor(canvas, width, height, backgroundColor, assets, pixelArt = false) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Failed to get 2D rendering context");
    this.ctx = ctx;
    this.drawContext = new Canvas2DDrawContext(ctx, assets);
    this.gameWidth = width;
    this.gameHeight = height;
    this.backgroundColor = backgroundColor;
    this.pixelArt = pixelArt;
    this.pixelSnap = true;
    if (pixelArt) {
      ctx.imageSmoothingEnabled = false;
    }
  }
  /** Mark render list as needing rebuild. */
  markRenderDirty() {
    this._renderListDirty = true;
  }
  get renderListDirty() {
    return this._renderListDirty;
  }
  /** Update cached dimensions after canvas resize. */
  resize(width, height) {
    this.gameWidth = width;
    this.gameHeight = height;
    if (this.pixelArt) {
      this.ctx.imageSmoothingEnabled = false;
    }
    this._renderListDirty = true;
  }
  /** Clear the canvas and render the entire scene tree. */
  render(scene) {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.pixelArt) ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, this.gameWidth, this.gameHeight);
    if (this.backgroundColor) {
      ctx.fillStyle = this.backgroundColor;
      ctx.fillRect(0, 0, this.gameWidth, this.gameHeight);
    }
    if (this._renderListDirty || this._hasYSort) {
      this.renderList.length = 0;
      this._hasYSort = false;
      this.collectVisible(scene, this.renderList);
      this.renderList.sort((a, b) => a.zIndex - b.zIndex);
      this._renderListDirty = false;
    }
    const vt = scene.viewTransform;
    const hasView = !(vt.a === 1 && vt.b === 0 && vt.c === 0 && vt.d === 1 && vt.e === 0 && vt.f === 0);
    const snap2 = this.pixelSnap;
    for (const node of this.renderList) {
      ctx.save();
      if (node.alpha < 1) {
        ctx.globalAlpha = node.alpha;
      }
      if (node.renderFixed || !hasView) {
        const t = node.globalTransform;
        ctx.setTransform(
          t.a,
          t.b,
          t.c,
          t.d,
          snap2 ? Math.round(t.e) : t.e,
          snap2 ? Math.round(t.f) : t.f
        );
      } else {
        const t = vt.multiply(node.globalTransform);
        ctx.setTransform(
          t.a,
          t.b,
          t.c,
          t.d,
          snap2 ? Math.round(t.e) : t.e,
          snap2 ? Math.round(t.f) : t.f
        );
      }
      try {
        node.onDraw(this.drawContext);
      } catch (_err) {
      }
      ctx.restore();
    }
  }
  collectVisible(node, list) {
    if (node instanceof Node2D) {
      if (!node.visible) return;
      if (node.onDraw !== baseOnDraw) {
        list.push(node);
      }
    }
    let children = node.children;
    if (node instanceof Node2D && node.ySortChildren) {
      this._hasYSort = true;
      children = [...children].sort((a, b) => {
        if (a instanceof Node2D && b instanceof Node2D) {
          const yDiff = a.globalPosition.y - b.globalPosition.y;
          if (yDiff !== 0) return yDiff;
          return a.zIndex - b.zIndex;
        }
        return 0;
      });
    }
    for (const child of children) {
      this.collectVisible(child, list);
    }
  }
};
var ConstantsRegistry = class {
  _values = /* @__PURE__ */ new Map();
  _defs = /* @__PURE__ */ new Map();
  /** Fires when any constant changes. */
  changed = signal();
  /**
   * Register a constant. Returns the current value (default on first call,
   * existing value if already registered).
   */
  define(name, defaultValue, options) {
    if (!this._values.has(name)) {
      this._values.set(name, defaultValue);
      this._defs.set(name, { name, value: defaultValue, ...options });
    }
    return this._values.get(name);
  }
  /** Get a constant's current value. Throws if not registered. */
  get(name) {
    if (!this._values.has(name)) {
      throw new Error(`Unknown constant: "${name}"`);
    }
    return this._values.get(name);
  }
  /** Set a constant's value. Emits `changed`. */
  set(name, value) {
    const previous = this._values.get(name);
    this._values.set(name, value);
    this.changed.emit({ name, value, previous });
  }
  /** Load constants from a JSON object. Only updates already-registered keys. */
  load(data) {
    for (const [name, value] of Object.entries(data)) {
      if (this._values.has(name)) {
        this.set(name, value);
      }
    }
  }
  /** Export all constants as a plain object. */
  export() {
    const result = {};
    for (const [name, value] of this._values) {
      result[name] = value;
    }
    return result;
  }
  /** Get all constant definitions with metadata. */
  get definitions() {
    return this._defs;
  }
};
function formatTree(snapshot, indent = "") {
  const lines = [];
  lines.push(formatNodeLine(snapshot));
  const children = snapshot.children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (!child) continue;
    const isLast = i === children.length - 1;
    const connector = isLast ? "\u2514\u2500\u2500 " : "\u251C\u2500\u2500 ";
    const childIndent = indent + (isLast ? "    " : "\u2502   ");
    lines.push(indent + connector + formatNodeLine(child));
    const grandchildren = child.children;
    for (let j = 0; j < grandchildren.length; j++) {
      const gc = grandchildren[j];
      if (!gc) continue;
      const gcIsLast = j === grandchildren.length - 1;
      lines.push(
        formatTree(gc, childIndent).split("\n").map((line, idx) => {
          if (idx === 0) {
            return childIndent + (gcIsLast ? "\u2514\u2500\u2500 " : "\u251C\u2500\u2500 ") + line;
          }
          return line;
        }).join("\n")
      );
    }
  }
  return lines.join("\n");
}
function formatNodeLine(snap2) {
  const parts = [`[${snap2.id}]`, snap2.type];
  if (snap2.name !== snap2.type) {
    parts.push(`"${snap2.name}"`);
  }
  const s = snap2;
  if (s.position && typeof s.position === "object") {
    const pos = s.position;
    if (typeof pos.z === "number") {
      parts.push(`(${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)})`);
    } else {
      parts.push(`(${pos.x.toFixed(0)}, ${pos.y.toFixed(0)})`);
    }
  }
  if (typeof s.shapeDesc === "string" && s.shapeDesc !== "none") {
    parts.push(`<${s.shapeDesc}>`);
  }
  if (typeof s.disabled === "boolean" && s.disabled) {
    parts.push("DISABLED");
  }
  if (s.velocity && typeof s.velocity === "object") {
    const vel = s.velocity;
    parts.push(`vel=(${vel.x.toFixed(0)},${vel.y.toFixed(0)})`);
  }
  if (typeof s.isOnFloor === "boolean" && s.isOnFloor) {
    parts.push("onFloor");
  }
  if (typeof s.zoom === "number" && typeof s.followTarget === "string") {
    parts.push(`zoom=${s.zoom}`);
  }
  if (typeof s.followTarget === "string") {
    parts.push(`follow=${s.followTarget}`);
  }
  if (typeof s.smoothing === "number" && s.smoothing > 0) {
    parts.push(`smooth=${s.smoothing}`);
  }
  if (typeof s.isShaking === "boolean" && s.isShaking) {
    parts.push("SHAKING");
  }
  if (s.bounds && typeof s.bounds === "object") {
    const b = s.bounds;
    parts.push(`bounds=${b.width}x${b.height}`);
  }
  if (snap2.tags.length > 0) {
    parts.push(`[${snap2.tags.join(",")}]`);
  }
  return parts.join(" ");
}
function formatEvents(events) {
  if (events.length === 0) return "(no events)";
  const lines = [];
  const maxFrame = Math.max(...events.map((e) => String(e.frame).length));
  const maxCat = Math.max(...events.map((e) => e.category.length));
  for (const event of events) {
    const frame = String(event.frame).padStart(maxFrame);
    const time = event.time.toFixed(3);
    const cat = event.category.padEnd(maxCat);
    let line = `[f:${frame} t:${time}s] ${cat}  ${event.message}`;
    if (event.data) {
      const pairs = Object.entries(event.data).map(([k, v]) => `${k}=${formatValue(v)}`).join(" ");
      if (pairs) line += `  ${pairs}`;
    }
    lines.push(line);
  }
  return lines.join("\n");
}
function formatValue(v) {
  if (v === null || v === void 0) return String(v);
  if (typeof v === "object") {
    if ("x" in v && "y" in v) {
      const obj = v;
      if ("z" in v && typeof obj.z === "number") {
        return `(${obj.x},${obj.y},${obj.z})`;
      }
      return `(${obj.x},${obj.y})`;
    }
    return JSON.stringify(v);
  }
  return String(v);
}
function getGameInput(game) {
  if (!game.hasPlugin("input")) return null;
  return game.input ?? null;
}
function installDebugBridge(game) {
  const heldActions = /* @__PURE__ */ new Set();
  const bridge = {
    get paused() {
      return !game.running;
    },
    get frame() {
      return game.fixedFrame;
    },
    get elapsed() {
      return game.elapsed;
    },
    get inputEnabled() {
      return getGameInput(game)?.enabled ?? true;
    },
    pause() {
      game.pause();
    },
    resume() {
      game.resume();
    },
    step(frames = 1) {
      for (let i = 0; i < frames; i++) game.step();
      return game.currentScene?.serialize() ?? null;
    },
    tree() {
      return game.currentScene?.serialize() ?? null;
    },
    query(q) {
      const scene = game.currentScene;
      if (!scene) return [];
      return collectMatchingNodes(scene, q);
    },
    inspect(nameOrId) {
      const scene = game.currentScene;
      if (!scene) return null;
      const node = typeof nameOrId === "number" ? findNodeById(scene, nameOrId) : findNodeByName(scene, nameOrId);
      return node?.serialize() ?? null;
    },
    screenshot() {
      return game.screenshot();
    },
    listActions() {
      const input = getGameInput(game);
      return input?.actionNames ?? [];
    },
    press(action) {
      heldActions.add(action);
      getGameInput(game)?.inject(action, true);
    },
    release(action) {
      heldActions.delete(action);
      getGameInput(game)?.inject(action, false);
    },
    releaseAll() {
      const input = getGameInput(game);
      if (!input) return;
      for (const action of heldActions) {
        input.inject(action, false);
      }
      heldActions.clear();
    },
    pressAndStep(action, frames) {
      bridge.press(action);
      const result = bridge.step(frames);
      bridge.release(action);
      return result;
    },
    run(script) {
      const snapshots = [];
      for (const action of script) {
        if ("press" in action) {
          bridge.press(action.press);
          bridge.step(action.frames);
          bridge.release(action.press);
        } else if ("wait" in action) {
          bridge.step(action.wait);
        } else if ("release" in action) {
          bridge.release(action.release);
          bridge.step(1);
        }
        const snap2 = bridge.tree();
        if (snap2) snapshots.push(snap2);
      }
      return snapshots;
    },
    events(filter) {
      return game.debugLog.drain(filter);
    },
    peekEvents(filter) {
      return game.debugLog.peek(filter);
    },
    clearEvents() {
      game.debugLog.clear();
    },
    log(category, message, data) {
      game.debugLog.write({ category, message, data }, game.fixedFrame, game.elapsed);
    },
    click(x, y) {
      const scene = game.currentScene;
      if (!scene) return false;
      const nodes = collectClickableNodes(scene);
      let target = null;
      let bestZ = -Infinity;
      for (const node of nodes) {
        if (node.containsPoint(x, y) && node.zIndex >= bestZ) {
          target = node;
          bestZ = node.zIndex;
        }
      }
      if (target) {
        target._onPointerDown(x, y);
        target._onPointerUp(x, y);
        return true;
      }
      return false;
    },
    clickButton(nameOrText) {
      const scene = game.currentScene;
      if (!scene) return false;
      const nodes = collectClickableNodes(scene);
      for (const node of nodes) {
        const textProp = node.text;
        if (node.name === nameOrText || textProp === nameOrText) {
          const gp = node.globalPosition;
          const cx = gp.x + node.width / 2;
          const cy = gp.y + node.height / 2;
          node._onPointerDown(cx, cy);
          node._onPointerUp(cx, cy);
          return true;
        }
      }
      return false;
    },
    switchScene(name) {
      game._switchScene(name);
      game.step();
    },
    listScenes() {
      return Array.from(
        game._sceneRegistry.keys()
      );
    },
    destroy(nameOrId) {
      const scene = game.currentScene;
      if (!scene) return 0;
      const nodes = typeof nameOrId === "number" ? collectById(scene, nameOrId) : collectByNameOrTag(scene, nameOrId);
      for (const node of nodes) {
        node.destroy();
      }
      return nodes.length;
    },
    setMousePosition(x, y) {
      getGameInput(game)?._setMousePosition(x, y);
    },
    getMousePosition() {
      const input = getGameInput(game);
      if (!input) return { x: 0, y: 0 };
      return { x: input.mousePosition.x, y: input.mousePosition.y };
    },
    track(target, frames = 30) {
      const trackFrames = [];
      for (let i = 0; i < frames; i++) {
        bridge.step(1);
        const s = bridge.inspect(target);
        if (!s) {
          trackFrames.push({
            step: i + 1,
            frame: bridge.frame,
            x: 0,
            y: 0,
            vx: 0,
            vy: 0,
            onFloor: false,
            onWall: false,
            onCeiling: false,
            lost: true
          });
          break;
        }
        const p = s.position ?? { x: 0, y: 0 };
        const v = s.velocity ?? { x: 0, y: 0 };
        trackFrames.push({
          step: i + 1,
          frame: bridge.frame,
          x: p.x,
          y: p.y,
          vx: v.x,
          vy: v.y,
          onFloor: !!s.isOnFloor,
          onWall: !!s.isOnWall,
          onCeiling: !!s.isOnCeiling,
          lost: false
        });
      }
      return { target, frames: trackFrames };
    },
    jumpAnalysis(target) {
      const before = bridge.inspect(target);
      if (!before) return `Node not found: ${target}`;
      if (!before.isOnFloor) return `${target} is not on the floor. Land first, then retry.`;
      const startY = before.position.y;
      const startFrame = bridge.frame;
      const gravity = before.gravity ?? 0;
      bridge.press("jump");
      bridge.step(1);
      bridge.release("jump");
      const afterJump = bridge.inspect(target);
      const jumpVy = afterJump ? afterJump.velocity.y : 0;
      let minY = startY;
      let apexFrame = bridge.frame;
      let landFrame = 0;
      const maxFrames = 300;
      for (let i = 0; i < maxFrames; i++) {
        bridge.step(1);
        const s = bridge.inspect(target);
        if (!s) break;
        const py = s.position.y;
        if (py < minY) {
          minY = py;
          apexFrame = bridge.frame;
        }
        if (s.isOnFloor && bridge.frame > startFrame + 2) {
          landFrame = bridge.frame;
          break;
        }
      }
      const jumpHeight = startY - minY;
      const totalFrames = landFrame > 0 ? landFrame - startFrame : bridge.frame - startFrame;
      const apexFrameRel = apexFrame - startFrame;
      const airTimeSec = totalFrames / 60;
      const absJumpForce = Math.abs(jumpVy);
      const theoreticalHeight = gravity > 0 ? absJumpForce * absJumpForce / (2 * gravity) : 0;
      const theoreticalAirFrames = gravity > 0 ? 2 * absJumpForce / gravity * 60 : 0;
      return {
        startY,
        jumpVy,
        gravity,
        jumpHeight,
        apexFrame: apexFrameRel,
        totalFrames,
        airTimeSec,
        landed: landFrame > 0,
        landFrame,
        theoreticalHeight,
        theoreticalAirFrames
      };
    },
    moveTo(options) {
      const { target, actions, targetX, targetY, maxFrames = 600 } = options;
      const snap2 = bridge.inspect(target);
      if (!snap2) return `Node not found: ${target}`;
      if (!snap2.position) return `Node has no position: ${target}`;
      if (targetX === null && targetY === null) {
        return 'Error: both x and y are "-". Specify at least one threshold.';
      }
      const startX = snap2.position.x;
      const startY = snap2.position.y;
      for (const action of actions) bridge.press(action.trim());
      let reached = false;
      let frames = 0;
      for (frames = 0; frames < maxFrames; frames++) {
        bridge.step(1);
        const s = bridge.inspect(target);
        if (!s) break;
        const px = s.position.x;
        const py = s.position.y;
        const xOk = targetX === null || (targetX >= startX ? px >= targetX : px <= targetX);
        const yOk = targetY === null || (targetY >= startY ? py >= targetY : py <= targetY);
        if (xOk && yOk) {
          reached = true;
          break;
        }
      }
      for (const action of actions) bridge.release(action.trim());
      const endSnap = bridge.inspect(target);
      const endPos = endSnap?.position;
      const endVel = endSnap?.velocity;
      return {
        reached,
        frames: reached ? frames + 1 : frames,
        endX: endPos?.x ?? 0,
        endY: endPos?.y ?? 0,
        endVx: endVel?.x ?? 0,
        endVy: endVel?.y ?? 0,
        onFloor: !!endSnap?.isOnFloor,
        bridgeFrame: bridge.frame
      };
    },
    transform(nameOrId) {
      const scene = game.currentScene;
      if (!scene) return "No scene";
      const node = typeof nameOrId === "number" ? findNodeById(scene, nameOrId) : findNodeByName(scene, nameOrId);
      if (!node) return `Node not found: ${nameOrId}`;
      const snap2 = node.serialize();
      const p = _snapPos(snap2);
      if (!p) return `Node has no position: ${nameOrId}`;
      const result = {
        name: snap2.name,
        type: snap2.type,
        position: snap2.position
      };
      if (snap2.rotation) result.rotation = snap2.rotation;
      if (snap2.scale) result.scale = snap2.scale;
      if (snap2.quaternion) result.quaternion = snap2.quaternion;
      if (snap2.visible !== void 0) result.visible = snap2.visible;
      const n3d = node;
      if (n3d.object3d?.getWorldPosition) {
        const wp = { x: 0, y: 0, z: 0 };
        n3d.object3d.getWorldPosition(wp);
        result.worldPosition = wp;
      }
      return result;
    },
    camera3d() {
      const gameAny = game;
      const threeCtx = gameAny.three;
      if (!threeCtx) return "ThreePlugin not installed";
      const cam = threeCtx.activeCamera;
      if (!cam) return "No active 3D camera";
      const result = { type: "Camera3D" };
      if (cam.fov !== void 0) result.fov = cam.fov;
      if (cam.aspect !== void 0) result.aspect = cam.aspect;
      if (cam.near !== void 0) result.near = cam.near;
      if (cam.far !== void 0) result.far = cam.far;
      const pos = cam.position;
      if (pos) result.position = { x: pos.x, y: pos.y, z: pos.z };
      const rot = cam.rotation;
      if (rot) result.rotation = { x: rot.x, y: rot.y, z: rot.z };
      return result;
    },
    lights() {
      const scene = game.currentScene;
      if (!scene) return [];
      const results = [];
      function walkLights(n) {
        const snap2 = n.serialize();
        const type = snap2.type;
        if (type.includes("Light") || type === "AmbientLight" || type === "DirectionalLight" || type === "PointLight") {
          const entry = { name: snap2.name, type };
          const p = _snapPos(snap2);
          if (p) entry.position = p;
          const n3d = n;
          if (n3d.object3d?.intensity !== void 0) entry.intensity = n3d.object3d.intensity;
          if (n3d.object3d?.color) {
            const c = n3d.object3d.color;
            entry.color = `rgb(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)})`;
          }
          results.push(entry);
        }
        for (const child of n.children) walkLights(child);
      }
      walkLights(scene);
      return results;
    },
    material(nameOrId) {
      const scene = game.currentScene;
      if (!scene) return "No scene";
      const node = typeof nameOrId === "number" ? findNodeById(scene, nameOrId) : findNodeByName(scene, nameOrId);
      if (!node) return `Node not found: ${nameOrId}`;
      const n3d = node;
      if (!n3d.object3d?.traverse) return `Node has no object3d: ${nameOrId}`;
      const mats = [];
      n3d.object3d.traverse((obj) => {
        const mesh = obj;
        if (mesh.material) {
          const m = mesh.material;
          const entry = {};
          if (m.type) entry.type = m.type;
          if (m.color)
            entry.color = `rgb(${Math.round(m.color.r * 255)},${Math.round(m.color.g * 255)},${Math.round(m.color.b * 255)})`;
          if (m.opacity !== void 0) entry.opacity = m.opacity;
          if (m.transparent !== void 0) entry.transparent = m.transparent;
          if (m.emissive)
            entry.emissive = `rgb(${Math.round(m.emissive.r * 255)},${Math.round(m.emissive.g * 255)},${Math.round(m.emissive.b * 255)})`;
          mats.push(entry);
        }
      });
      return mats;
    },
    stats3d() {
      const gameAny = game;
      const threeCtx = gameAny.three;
      if (!threeCtx?.webglRenderer?.info) return "ThreePlugin not installed or no renderer info";
      const info = threeCtx.webglRenderer.info;
      return {
        render: info.render ?? {},
        memory: info.memory ?? {},
        programs: info.programs?.length ?? 0
      };
    },
    nearby(target, radius = 100) {
      const snap2 = bridge.inspect(target);
      if (!snap2) return `Node not found: ${target}`;
      if (!snap2.position) return `Node has no position: ${target}`;
      const p = snap2.position;
      const px = p.x;
      const py = p.y;
      const pz = typeof p.z === "number" ? p.z : null;
      const is3d = pz !== null;
      const tree = bridge.tree();
      if (!tree) return "(no scene)";
      const results = [];
      function fmtPos(pos) {
        if (typeof pos.z === "number")
          return `pos=(${pos.x.toFixed(1)},${pos.y.toFixed(1)},${pos.z.toFixed(1)})`;
        return `pos=(${pos.x.toFixed(1)},${pos.y.toFixed(1)})`;
      }
      function walk(n) {
        const np = n.position;
        if (!np) {
          for (const c of n.children) walk(c);
          return;
        }
        if (n.id === snap2?.id) {
          for (const c of n.children) walk(c);
          return;
        }
        const dx = np.x - px;
        const dy = np.y - py;
        const dz = is3d && typeof np.z === "number" && pz !== null ? np.z - pz : 0;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist <= radius) {
          let line = n.type;
          if (n.name !== n.type) line += ` "${n.name}"`;
          line += `  ${fmtPos(np)}`;
          line += `  dist=${dist.toFixed(1)}`;
          if (is3d) line += `  delta=(${dx.toFixed(1)},${dy.toFixed(1)},${dz.toFixed(1)})`;
          else line += `  delta=(${dx.toFixed(1)},${dy.toFixed(1)})`;
          if (n.collisionGroup) line += `  group=${n.collisionGroup}`;
          const shapes = (n.children || []).filter(
            (c) => c.shapeDesc
          );
          if (shapes.length > 0)
            line += `  shape=${shapes[0].shapeDesc}`;
          if (n.bodyType) line += `  [${n.bodyType}]`;
          if (n.tags && Array.isArray(n.tags) && n.tags.length > 0) {
            line += `  tags=${n.tags.join(",")}`;
          }
          results.push({ dist, line });
        }
        for (const c of n.children) walk(c);
      }
      walk(tree);
      results.sort((a, b) => a.dist - b.dist);
      const posStr = is3d ? `(${px.toFixed(1)},${py.toFixed(1)},${pz?.toFixed(1)})` : `(${px.toFixed(1)},${py.toFixed(1)})`;
      return {
        targetName: target,
        targetPos: posStr,
        radius,
        nodes: results
      };
    }
  };
  if (typeof window !== "undefined") {
    window.__quintusDebug = bridge;
    window.__quintusFormatters = {
      formatTree,
      formatEvents,
      formatLayout: _formatLayout,
      formatPhysics: _formatPhysics,
      formatQueryResults: _formatQueryResults,
      formatTrack: _formatTrack,
      formatJumpAnalysis: _formatJumpAnalysis,
      formatNearby: _formatNearby,
      formatTransform: _formatTransform,
      formatCamera3D: _formatCamera3D,
      formatLights: _formatLights,
      formatMaterial: _formatMaterial,
      formatStats3D: _formatStats3D
    };
    window.__quintusGame = game;
  }
  return bridge;
}
function isClickable(node) {
  const n = node;
  return typeof n.interactive === "boolean" && n.interactive === true && typeof n.visible === "boolean" && n.visible === true && typeof n.containsPoint === "function" && typeof n._onPointerDown === "function" && typeof n._onPointerUp === "function";
}
function collectClickableNodes(root) {
  const nodes = [];
  walkClickable(root, nodes);
  return nodes;
}
function walkClickable(node, out) {
  if (isClickable(node)) out.push(node);
  for (const child of node.children) walkClickable(child, out);
}
function findNodeById(node, id) {
  if (node.id === id) return node;
  for (const child of node.children) {
    const found = findNodeById(child, id);
    if (found) return found;
  }
  return null;
}
function findNodeByName(node, name) {
  if (node.name === name) return node;
  for (const child of node.children) {
    const found = findNodeByName(child, name);
    if (found) return found;
  }
  return null;
}
function collectMatchingNodes(root, q) {
  const results = [];
  walkAndMatch(root, q, results);
  return results;
}
function walkAndMatch(node, q, results) {
  if (node.constructor.name === q || node.name === q || node.hasTag(q)) {
    results.push(node.serialize());
  }
  for (const child of node.children) {
    walkAndMatch(child, q, results);
  }
}
function collectById(root, id) {
  const node = findNodeById(root, id);
  return node ? [node] : [];
}
function collectByNameOrTag(root, q) {
  const results = [];
  walkAndCollect(root, q, results);
  return results;
}
function walkAndCollect(node, q, results) {
  if (node.constructor.name === q || node.name === q || node.hasTag(q)) {
    results.push(node);
  }
  for (const child of node.children) {
    walkAndCollect(child, q, results);
  }
}
function _snapPos(s) {
  const p = s.position;
  if (p && typeof p === "object") return p;
  return null;
}
function _fmtPos(p) {
  if (typeof p.z === "number") return `pos=(${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)})`;
  return `pos=(${p.x.toFixed(1)},${p.y.toFixed(1)})`;
}
function _fmtPosParens(p) {
  if (typeof p.z === "number") return `(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`;
  return `(${p.x.toFixed(2)}, ${p.y.toFixed(2)})`;
}
function _formatLayout(snapshot) {
  const lines = [];
  function walk(n, depth) {
    const p = _snapPos(n);
    if (p) {
      let line = "  ".repeat(depth) + n.type;
      if (n.name !== n.type) line += ` "${n.name}"`;
      line += `  ${_fmtPos(p)}`;
      if (n.velocity && typeof n.velocity === "object") {
        const v = n.velocity;
        line += `  vel=(${v.x.toFixed(1)},${v.y.toFixed(1)})`;
      }
      if (n.isOnFloor) line += "  [floor]";
      if (n.isOnWall) line += "  [wall]";
      if (n.isOnCeiling) line += "  [ceiling]";
      if (n.collisionGroup) line += `  group=${n.collisionGroup}`;
      if (n.shape) line += `  shape=${JSON.stringify(n.shape)}`;
      if (n.rotation && typeof n.rotation === "object" && typeof n.rotation.order === "string") {
        const r = n.rotation;
        line += `  rot=(${(r.x * 180 / Math.PI).toFixed(0)},${(r.y * 180 / Math.PI).toFixed(0)},${(r.z * 180 / Math.PI).toFixed(0)})deg`;
      }
      lines.push(line);
    }
    for (const c of n.children) walk(c, depth + 1);
  }
  walk(snapshot, 0);
  return lines.length > 0 ? lines.join("\n") : "(no spatial nodes)";
}
function _formatPhysics(snapshot) {
  const s = snapshot;
  const lines = [];
  lines.push(`Node: ${s.type} "${s.name}"`);
  const p = _snapPos(s);
  if (p) lines.push(`Position: ${_fmtPosParens(p)}`);
  if (s.globalPosition && typeof s.globalPosition === "object") {
    const gp = s.globalPosition;
    lines.push(`Global:   (${gp.x.toFixed(2)}, ${gp.y.toFixed(2)})`);
  }
  if (s.rotation && typeof s.rotation === "object" && typeof s.rotation.order === "string") {
    const r = s.rotation;
    lines.push(
      `Rotation: (${(r.x * 180 / Math.PI).toFixed(1)}, ${(r.y * 180 / Math.PI).toFixed(1)}, ${(r.z * 180 / Math.PI).toFixed(1)}) deg ${r.order}`
    );
  } else if (typeof s.rotation === "number") {
    lines.push(`Rotation: ${(s.rotation * 180 / Math.PI).toFixed(1)} deg`);
  }
  if (s.scale && typeof s.scale === "object") {
    const sc = s.scale;
    if (typeof sc.z === "number") {
      lines.push(`Scale:    (${sc.x.toFixed(2)}, ${sc.y.toFixed(2)}, ${sc.z.toFixed(2)})`);
    }
  }
  if (s.velocity && typeof s.velocity === "object") {
    const v = s.velocity;
    lines.push(`Velocity: (${v.x.toFixed(2)}, ${v.y.toFixed(2)})`);
  }
  if (s.gravity !== void 0) lines.push(`Gravity:  ${s.gravity}`);
  if (s.isOnFloor !== void 0) lines.push(`OnFloor:  ${s.isOnFloor}`);
  if (s.isOnWall !== void 0) lines.push(`OnWall:   ${s.isOnWall}`);
  if (s.isOnCeiling !== void 0) lines.push(`OnCeil:   ${s.isOnCeiling}`);
  if (s.collisionGroup) lines.push(`Group:    ${s.collisionGroup}`);
  if (s.shape) lines.push(`Shape:    ${JSON.stringify(s.shape)}`);
  if (s.visible === false) lines.push("Visible:  false");
  if (s.tags && Array.isArray(s.tags) && s.tags.length > 0) {
    lines.push(`Tags:     ${s.tags.join(", ")}`);
  }
  return lines.join("\n");
}
function _formatQueryResults(results, query) {
  if (results.length === 0) return `No matches for: ${query}`;
  return results.map((n) => {
    const s = n;
    let line = s.type;
    if (s.name !== s.type) line += ` "${s.name}"`;
    const p = _snapPos(s);
    if (p) {
      if (typeof p.z === "number")
        line += ` (${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)})`;
      else line += ` (${p.x.toFixed(1)},${p.y.toFixed(1)})`;
    }
    if (s.tags && Array.isArray(s.tags) && s.tags.length > 0) {
      line += ` [${s.tags.join(",")}]`;
    }
    return line;
  }).join("\n");
}
function _formatTrack(result) {
  const rows = [];
  rows.push("Frame  X         Y         Vx        Vy        Floor  Wall   Ceil");
  rows.push("---");
  for (const f of result.frames) {
    if (f.lost) {
      rows.push(`(node lost at step ${f.step})`);
      break;
    }
    rows.push(
      String(f.frame).padStart(5) + "  " + f.x.toFixed(2).padStart(8) + "  " + f.y.toFixed(2).padStart(8) + "  " + f.vx.toFixed(2).padStart(8) + "  " + f.vy.toFixed(2).padStart(8) + "  " + String(f.onFloor).padEnd(6) + " " + String(f.onWall).padEnd(6) + " " + String(f.onCeiling)
    );
  }
  return rows.join("\n");
}
function _formatJumpAnalysis(result, nodeName) {
  const lines = [];
  lines.push(`=== Jump Analysis: ${nodeName} ===`);
  lines.push(`Start Y:       ${result.startY.toFixed(2)}`);
  lines.push(`Jump Vy:       ${result.jumpVy.toFixed(2)}`);
  lines.push(`Gravity:       ${result.gravity}`);
  lines.push("");
  lines.push("--- Measured ---");
  lines.push(`Jump Height:   ${result.jumpHeight.toFixed(2)} px`);
  lines.push(`Apex Frame:    +${result.apexFrame} frames`);
  lines.push(`Air Time:      ${result.totalFrames} frames (${result.airTimeSec.toFixed(3)}s)`);
  lines.push(
    `Landed:        ${result.landed ? `yes (frame ${result.landFrame})` : "no (still airborne)"}`
  );
  lines.push("");
  lines.push("--- Theoretical ---");
  lines.push(`Height:        ${result.theoreticalHeight.toFixed(2)} px`);
  lines.push(`Air Frames:    ${result.theoreticalAirFrames.toFixed(1)}`);
  if (result.theoreticalHeight > 0) {
    const pct = (result.jumpHeight / result.theoreticalHeight * 100).toFixed(1);
    lines.push(`Efficiency:    ${pct}%`);
  }
  return lines.join("\n");
}
function _formatNearby(result) {
  if (result.nodes.length === 0) {
    return `No nodes within ${result.radius} of ${result.targetName} at ${result.targetPos}`;
  }
  const header = `Nearby ${result.targetName} ${result.targetPos} within ${result.radius}:`;
  const lines = result.nodes.map((n) => `  ${n.line}`);
  return `${header}
${lines.join("\n")}`;
}
function _formatTransform(data) {
  const lines = [];
  lines.push(`Node: ${data.type} "${data.name}"`);
  const p = data.position;
  if (p) lines.push(`Position:  (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`);
  const wp = data.worldPosition;
  if (wp) lines.push(`World:     (${wp.x.toFixed(2)}, ${wp.y.toFixed(2)}, ${wp.z.toFixed(2)})`);
  const r = data.rotation;
  if (r) {
    lines.push(
      `Rotation:  (${(r.x * 180 / Math.PI).toFixed(1)}, ${(r.y * 180 / Math.PI).toFixed(1)}, ${(r.z * 180 / Math.PI).toFixed(1)}) deg${r.order ? ` ${r.order}` : ""}`
    );
  }
  const s = data.scale;
  if (s) lines.push(`Scale:     (${s.x.toFixed(2)}, ${s.y.toFixed(2)}, ${s.z.toFixed(2)})`);
  if (data.visible === false) lines.push("Visible:   false");
  return lines.join("\n");
}
function _formatCamera3D(data) {
  if (typeof data === "string") return data;
  const lines = [];
  lines.push("=== 3D Camera ===");
  if (data.fov !== void 0) lines.push(`FOV:       ${data.fov}`);
  if (data.aspect !== void 0) lines.push(`Aspect:    ${data.aspect.toFixed(3)}`);
  if (data.near !== void 0) lines.push(`Near:      ${data.near}`);
  if (data.far !== void 0) lines.push(`Far:       ${data.far}`);
  const p = data.position;
  if (p) lines.push(`Position:  (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`);
  const r = data.rotation;
  if (r) {
    lines.push(
      `Rotation:  (${(r.x * 180 / Math.PI).toFixed(1)}, ${(r.y * 180 / Math.PI).toFixed(1)}, ${(r.z * 180 / Math.PI).toFixed(1)}) deg`
    );
  }
  return lines.join("\n");
}
function _formatLights(data) {
  if (data.length === 0) return "(no lights found)";
  const lines = [];
  lines.push(`=== ${data.length} Light(s) ===`);
  for (const light of data) {
    let line = `${light.type}`;
    if (light.name && light.name !== light.type) line += ` "${light.name}"`;
    if (light.intensity !== void 0) line += `  intensity=${light.intensity}`;
    if (light.color) line += `  color=${light.color}`;
    const p = light.position;
    if (p) line += `  pos=(${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)})`;
    lines.push(`  ${line}`);
  }
  return lines.join("\n");
}
function _formatMaterial(data) {
  if (data.length === 0) return "(no materials found)";
  const lines = [];
  lines.push(`=== ${data.length} Material(s) ===`);
  for (const mat of data) {
    let line = mat.type ? String(mat.type) : "Material";
    if (mat.color) line += `  color=${mat.color}`;
    if (mat.emissive) line += `  emissive=${mat.emissive}`;
    if (mat.opacity !== void 0 && mat.opacity !== 1) line += `  opacity=${mat.opacity}`;
    if (mat.transparent) line += "  [transparent]";
    lines.push(`  ${line}`);
  }
  return lines.join("\n");
}
function _formatStats3D(data) {
  if (typeof data === "string") return data;
  const lines = [];
  lines.push("=== Three.js Stats ===");
  const render = data.render;
  if (render) {
    if (render.calls !== void 0) lines.push(`Draw calls:  ${render.calls}`);
    if (render.triangles !== void 0) lines.push(`Triangles:   ${render.triangles}`);
    if (render.points !== void 0) lines.push(`Points:      ${render.points}`);
    if (render.lines !== void 0) lines.push(`Lines:       ${render.lines}`);
  }
  const memory = data.memory;
  if (memory) {
    if (memory.geometries !== void 0) lines.push(`Geometries:  ${memory.geometries}`);
    if (memory.textures !== void 0) lines.push(`Textures:    ${memory.textures}`);
  }
  if (data.programs !== void 0) lines.push(`Programs:    ${data.programs}`);
  return lines.join("\n");
}
var DebugLog = class {
  buffer = [];
  drainIndex = 0;
  maxSize;
  constructor(maxSize = 1e4) {
    this.maxSize = maxSize;
  }
  /** Number of events currently in the buffer. */
  get size() {
    return this.buffer.length;
  }
  /** Write an event to the log. */
  write(event, frame, time) {
    if (this.buffer.length >= this.maxSize) {
      this.buffer.shift();
      if (this.drainIndex > 0) this.drainIndex--;
    }
    this.buffer.push({ ...event, frame, time });
  }
  /**
   * Get events since last drain and advance the drain cursor.
   * "What happened since I last checked?"
   */
  drain(filter) {
    const events = this.buffer.slice(this.drainIndex);
    this.drainIndex = this.buffer.length;
    return filter ? this._filter(events, filter) : events;
  }
  /** Get events without advancing the cursor. For reviewing full history. */
  peek(filter) {
    return filter ? this._filter(this.buffer, filter) : [...this.buffer];
  }
  /** Clear all events and reset the drain cursor. */
  clear() {
    this.buffer = [];
    this.drainIndex = 0;
  }
  _filter(events, filter) {
    let result = events;
    if (filter.category) {
      const cats = new Set(filter.category.split(",").map((c) => c.trim()));
      result = result.filter((e) => cats.has(e.category));
    }
    if (filter.fromFrame !== void 0) {
      const min = filter.fromFrame;
      result = result.filter((e) => e.frame >= min);
    }
    if (filter.toFrame !== void 0) {
      const max = filter.toFrame;
      result = result.filter((e) => e.frame <= max);
    }
    if (filter.fromTime !== void 0) {
      const min = filter.fromTime;
      result = result.filter((e) => e.time >= min);
    }
    if (filter.toTime !== void 0) {
      const max = filter.toTime;
      result = result.filter((e) => e.time <= max);
    }
    if (filter.search) {
      const s = filter.search.toLowerCase();
      result = result.filter((e) => e.message.toLowerCase().includes(s));
    }
    if (filter.limit) {
      result = result.slice(-filter.limit);
    }
    return result;
  }
};
var GameLoop = class {
  constructor(config, callbacks) {
    this.config = config;
    this.callbacks = callbacks;
  }
  accumulator = 0;
  lastTimestamp = 0;
  rafId = 0;
  _running = false;
  /** Total elapsed time in seconds. */
  elapsed = 0;
  /** Total fixed frames processed. */
  fixedFrame = 0;
  get running() {
    return this._running;
  }
  start() {
    if (this._running) return;
    this._running = true;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame((t) => this.tick(t));
  }
  stop() {
    this._running = false;
    cancelAnimationFrame(this.rafId);
  }
  /**
   * Manual step (for headless / testing). Advances exactly one fixed timestep.
   * @param variableDt - Optional delta time for update(). Defaults to fixedDeltaTime.
   */
  step(variableDt) {
    const fixedDt = this.config.fixedDeltaTime;
    this.callbacks.beginFrame?.();
    this.callbacks.fixedUpdate(fixedDt);
    this.fixedFrame++;
    this.elapsed += fixedDt;
    this.callbacks.update(variableDt ?? fixedDt);
    this.callbacks.render();
    this.callbacks.cleanup();
  }
  tick(timestamp) {
    if (!this._running) return;
    const rawDt = (timestamp - this.lastTimestamp) / 1e3;
    this.lastTimestamp = timestamp;
    const frameDt = Math.min(rawDt, this.config.maxAccumulator);
    this.accumulator += frameDt;
    this.elapsed += frameDt;
    this.callbacks.beginFrame?.();
    const fixedDt = this.config.fixedDeltaTime;
    while (this.accumulator >= fixedDt) {
      this.callbacks.fixedUpdate(fixedDt);
      this.fixedFrame++;
      this.accumulator -= fixedDt;
    }
    this.callbacks.update(frameDt);
    this.callbacks.render();
    this.callbacks.cleanup();
    this.rafId = requestAnimationFrame((t) => this.tick(t));
  }
};
var CURRENT_BUILD_OWNER2 = /* @__PURE__ */ Symbol.for("quintus:currentBuildOwner");
var RESOLVE_BUILD_REFS2 = /* @__PURE__ */ Symbol.for("quintus:resolveBuildRefs");
var Game = class {
  // === Config ===
  _width;
  _height;
  get width() {
    return this._width;
  }
  get height() {
    return this._height;
  }
  canvas;
  pixelArt;
  backgroundColor;
  // === Debug ===
  debug;
  debugLog;
  // === State ===
  _currentScene = null;
  _plugins = /* @__PURE__ */ new Map();
  _sceneRegistry = /* @__PURE__ */ new Map();
  /** Deterministic random number generator. */
  random;
  /** Asset loader. */
  assets;
  /** Named constants registry for tweakable game values. */
  consts = new ConstantsRegistry();
  /** Fixed delta time (1/60 by default). */
  fixedDeltaTime;
  // === Internal ===
  loop;
  renderer = null;
  /** Whether a renderer is currently installed. Used by ThreePlugin for mode auto-detection. */
  get hasRenderer() {
    return this.renderer !== null;
  }
  // === Signals ===
  started = signal();
  stopped = signal();
  sceneSwitched = signal();
  onError = signal();
  preFrame = signal();
  postFixedUpdate = signal();
  postUpdate = signal();
  /**
   * Fires after the canvas has been re-fitted to its container.
   *
   * The payload is always the **internal** resolution (`game.width`/`game.height`), i.e. the
   * backing-store size the scene renders into:
   *   - `"fill"` changes it on every viewport resize, so the payload changes with it.
   *   - `"fit-parent"` never changes it — the signal is a "the CSS box was re-fitted"
   *     notification and the payload is constant. Read `canvas.clientWidth / game.width` for
   *     the design→CSS-px factor.
   *
   * Handlers that only care about the internal resolution should compare against the previous
   * payload and bail when it is unchanged.
   *
   * @see [Embedding quintus2](../../quintus2/docs/embedding.md) — resolves in-site in the
   * generated docs, and on disk at `node_modules/quintus2/docs/embedding.md` once installed.
   * @see [Embedding quintus2 on GitHub](https://github.com/cykod/quintus2/blob/main/packages/quintus2/docs/embedding.md)
   */
  resized = signal();
  /** Recommended camera zoom for fill mode. 1 if not in fill mode. */
  get fillZoom() {
    return this._fillZoom;
  }
  _fillZoom = 1;
  _designHeight;
  _designWidth;
  _fillAxis;
  constructor(options) {
    this._width = options.width;
    this._height = options.height;
    this._designHeight = options.height;
    this._designWidth = options.width;
    this._fillAxis = options.fillAxis ?? "height";
    this.pixelArt = options.pixelArt ?? false;
    this.backgroundColor = options.backgroundColor ?? "#000000";
    this.fixedDeltaTime = options.fixedDeltaTime ?? 1 / 60;
    this.debug = options.debug ?? _detectDebugMode();
    this.debugLog = new DebugLog();
    let seed = options.seed ?? Date.now();
    if (this.debug) {
      const urlSeed = _getURLParam("seed");
      if (urlSeed !== null) {
        seed = Number(urlSeed);
      }
    }
    if (typeof options.canvas === "string") {
      const el = document.getElementById(options.canvas);
      if (!el || !(el instanceof HTMLCanvasElement)) {
        this.canvas = document.createElement("canvas");
        document.body.appendChild(this.canvas);
      } else {
        this.canvas = el;
      }
    } else if (options.canvas instanceof HTMLCanvasElement) {
      this.canvas = options.canvas;
    } else {
      this.canvas = document.createElement("canvas");
      document.body.appendChild(this.canvas);
    }
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    if (this.pixelArt) {
      this.canvas.style.imageRendering = "pixelated";
    }
    if (typeof window !== "undefined") {
      this._setupScaling(options.scale ?? "fixed");
    }
    this.random = new SeededRandom(seed);
    this.assets = new AssetLoader();
    if (options.renderer === null) {
      this.renderer = null;
    } else if (options.renderer) {
      this.renderer = options.renderer;
    } else {
      this.renderer = new Canvas2DRenderer(
        this.canvas,
        this.width,
        this.height,
        this.backgroundColor,
        this.assets,
        this.pixelArt
      );
    }
    this.loop = new GameLoop(
      {
        fixedDeltaTime: this.fixedDeltaTime,
        maxAccumulator: 0.25
      },
      {
        beginFrame: () => this.preFrame.emit(),
        fixedUpdate: (dt) => this._fixedUpdate(dt),
        update: (dt) => this._update(dt),
        render: () => this._render(),
        cleanup: () => this._cleanup()
      }
    );
  }
  // === Scene Registry ===
  /** Register a scene class under a string name for string-based transitions. */
  registerScene(name, SceneClass) {
    if (this._sceneRegistry.has(name)) {
      console.warn(`Scene "${name}" is already registered. Overwriting.`);
    }
    this._sceneRegistry.set(name, SceneClass);
    return this;
  }
  /** Register multiple scenes at once. */
  registerScenes(scenes) {
    for (const [name, SceneClass] of Object.entries(scenes)) {
      this.registerScene(name, SceneClass);
    }
    return this;
  }
  /** @internal Resolve a SceneTarget to a SceneConstructor. */
  _resolveScene(target) {
    if (typeof target === "string") {
      const SceneClass = this._sceneRegistry.get(target);
      if (!SceneClass) {
        throw new Error(`Scene "${target}" is not registered. Use game.registerScene() first.`);
      }
      return SceneClass;
    }
    return target;
  }
  // === Scene Management ===
  get currentScene() {
    return this._currentScene;
  }
  get running() {
    return this.loop.running;
  }
  get elapsed() {
    return this.loop.elapsed;
  }
  get fixedFrame() {
    return this.loop.fixedFrame;
  }
  /** Start the game loop with the given scene class or registered scene name. */
  start(target) {
    this._loadScene(this._resolveScene(target));
    if (this.debug) {
      this._render();
      installDebugBridge(this);
      const stepParam = _getURLParam("step");
      if (stepParam !== null) {
        const n = Number(stepParam);
        if (n > 0) {
          for (let i = 0; i < n; i++) this.step();
        }
      }
      this._renderDebugOverlay();
    } else {
      this.loop.start();
    }
    this.started.emit();
  }
  // === Game Loop Control ===
  pause() {
    this.loop.stop();
  }
  resume() {
    this.loop.start();
  }
  /**
   * Advance the game by exactly one fixed timestep, synchronously. For headless and
   * deterministic tests; unrelated to {@link Game.pause}/{@link Game.resume}, which
   * start and stop the real-time `requestAnimationFrame` loop.
   *
   * One `step()` runs the whole frame in order: `preFrame` (which is where the input
   * plugin drains buffered and injected input) → `onFixedUpdate` → `onUpdate` → render
   * → end-of-frame cleanup (deferred `destroy()` teardown). So an action injected
   * *before* a `step()` is already readable inside that same step's `onFixedUpdate` —
   * inject, then step once.
   *
   * @param variableDt - Optional delta time for update(). Defaults to fixedDeltaTime.
   *
   * @example
   * ```ts
   * input.inject("jump", true);
   * game.step();                      // jump is pressed during this step
   * input.inject("jump", false);
   * game.step();
   * ```
   */
  step(variableDt) {
    this.loop.step(variableDt);
  }
  /**
   * Stop the game loop and release everything the `Game` attached to the page.
   *
   * Emits {@link Game.stopped}, which is the teardown hook the engine's own plugins use:
   * the input plugin removes its `keydown`/`keyup`/pointer/blur listeners, `scale: "fit"`
   * and `"fill"` remove their `window` resize listeners, and `"fit-parent"` disconnects
   * its `ResizeObserver`. The renderer is disposed. **Always call this when unmounting an
   * embedded game** (React `useEffect` cleanup, route change, component teardown) —
   * otherwise those listeners outlive the component and a second mount installs a second
   * set.
   *
   * What `stop()` does *not* do: it leaves the scene tree standing (no `onDestroy` is run),
   * leaves the canvas element in the DOM, and does not touch module-level state such as a
   * `reactiveState` store. Remove the canvas and call `yourState.reset()` yourself.
   *
   * @example React
   * ```ts
   * useEffect(() => {
   *   const game = new Game({ width: 800, height: 500, canvas, scale: "fit-parent" });
   *   gameState.reset();
   *   game.start("title");
   *   return () => {
   *     game.stop();
   *     gameState.reset();
   *   };
   * }, []);
   * ```
   *
   * @see [Embedding quintus2](../../quintus2/docs/embedding.md) — resolves in-site in the
   * generated docs, and on disk at `node_modules/quintus2/docs/embedding.md` once installed.
   * @see [Embedding quintus2 on GitHub](https://github.com/cykod/quintus2/blob/main/packages/quintus2/docs/embedding.md)
   */
  stop() {
    this.loop.stop();
    this.renderer?.dispose?.();
    this.stopped.emit();
  }
  // === Debug ===
  /** Capture the current canvas as a PNG data URL. */
  screenshot() {
    return this.canvas.toDataURL("image/png");
  }
  /** Log a custom debug event. No-op when debug mode is off. */
  log(message, data) {
    if (!this.debug) return;
    this.debugLog.write({ category: "game", message, data }, this.fixedFrame, this.elapsed);
  }
  /**
   * Watch a signal and log emissions to the debug log.
   * No-op when debug mode is off.
   * @returns Disconnect function, or no-op function if debug is off.
   */
  watchSignal(sig, label) {
    if (!this.debug) return () => {
    };
    const handler = (data) => {
      this.debugLog.write(
        {
          category: "signal",
          message: `${label} emitted`,
          data: data != null ? { payload: data } : void 0
        },
        this.fixedFrame,
        this.elapsed
      );
    };
    sig.connect(handler);
    return () => sig.disconnect(handler);
  }
  // === Plugins ===
  use(plugin) {
    if (this._plugins.has(plugin.name)) {
      console.warn(`Plugin "${plugin.name}" is already installed.`);
      return this;
    }
    this._plugins.set(plugin.name, plugin);
    plugin.install(this);
    return this;
  }
  hasPlugin(name) {
    return this._plugins.has(name);
  }
  /** @internal Mark the render list as dirty (called by Node on tree changes). */
  _markRenderDirty() {
    this.renderer?.markRenderDirty();
  }
  /** @internal Used by renderer plugins (e.g. ThreePlugin) to replace the active renderer. */
  _setRenderer(renderer) {
    this.renderer?.dispose?.();
    this.renderer = renderer;
  }
  // === Internal: Scene Loading ===
  /** @internal */
  _switchScene(target) {
    const SceneClass = this._resolveScene(target);
    const fromName = this._currentScene?.name ?? null;
    if (this._currentScene) {
      this._currentScene._destroyAll();
    }
    this._loadScene(SceneClass);
    if (this.debug) {
      this.debugLog.write(
        {
          category: "scene",
          message: `scene switch ${fromName ?? "null"} \u2192 ${this._currentScene?.name ?? ""}`
        },
        this.fixedFrame,
        this.elapsed
      );
    }
    this.sceneSwitched.emit({ from: fromName, to: this._currentScene?.name ?? "" });
    this.renderer?.markRenderDirty();
  }
  _loadScene(SceneClass) {
    const scene = new SceneClass(this);
    this._currentScene = scene;
    const g = globalThis;
    const prevOwner = g[CURRENT_BUILD_OWNER2];
    g[CURRENT_BUILD_OWNER2] = scene;
    const built = scene.build();
    const resolve = g[RESOLVE_BUILD_REFS2];
    if (typeof resolve === "function") resolve();
    g[CURRENT_BUILD_OWNER2] = prevOwner;
    if (built !== null) {
      const nodes = Array.isArray(built) ? built.flat(Infinity) : [built];
      for (const child of nodes) {
        if (child instanceof Node) {
          scene.add(child);
        }
      }
    }
    scene.onReady();
    scene._markReady();
    scene.sceneReady.emit();
    this.renderer?.markRenderDirty();
  }
  // === Internal: Frame Callbacks ===
  _fixedUpdate(dt) {
    this._currentScene?._walkFixedUpdate(dt);
    this.postFixedUpdate.emit(dt);
  }
  _update(dt) {
    this._currentScene?._walkUpdate(dt);
    this.postUpdate.emit(dt);
  }
  _render() {
    if (this._currentScene && this.renderer) {
      this.renderer.render(this._currentScene);
    }
    if (this.debug && !this.running) {
      this._renderDebugOverlay();
    }
  }
  _cleanup() {
    if (this._currentScene?._processDestroyQueue()) {
      this.renderer?.markRenderDirty();
    }
  }
  /** Set up CSS-based canvas scaling. */
  _setupScaling(mode) {
    if (mode === "fixed") return;
    const canvas = this.canvas;
    canvas.style.touchAction = "none";
    if (mode === "fit-parent") {
      this._setupFitParentScaling();
      return;
    }
    if (mode === "fill") {
      const isMobile = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
      if (!isMobile) {
        this._setupFitScaling();
        return;
      }
      const fillAxis = this._fillAxis;
      const designHeight = this._designHeight;
      const designWidth = this._designWidth;
      const resize = () => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let newWidth;
        let newHeight;
        if (fillAxis === "width") {
          newWidth = designWidth;
          newHeight = Math.round(designWidth * (vh / vw));
          this._fillZoom = vw / designWidth;
        } else {
          newWidth = Math.round(designHeight * (vw / vh));
          newHeight = designHeight;
          this._fillZoom = vh / designHeight;
        }
        this._width = newWidth;
        this._height = newHeight;
        canvas.width = newWidth;
        canvas.height = newHeight;
        canvas.style.width = `${vw}px`;
        canvas.style.height = `${vh}px`;
        canvas.style.position = "fixed";
        canvas.style.left = "0";
        canvas.style.top = "0";
        if (this.pixelArt) {
          const ctx = canvas.getContext("2d");
          if (ctx) ctx.imageSmoothingEnabled = false;
        }
        this.renderer?.resize?.(newWidth, newHeight);
        this.resized.emit({ width: newWidth, height: newHeight });
      };
      const onOrientationChange = () => setTimeout(resize, 100);
      resize();
      window.addEventListener("resize", resize);
      window.addEventListener("orientationchange", onOrientationChange);
      this.stopped.connect(() => {
        window.removeEventListener("resize", resize);
        window.removeEventListener("orientationchange", onOrientationChange);
      });
      return;
    }
    this._setupFitScaling();
  }
  /** CSS letterbox scaling — preserves internal resolution, centers on screen. */
  _setupFitScaling() {
    const canvas = this.canvas;
    const aspect = this._width / this._height;
    const resize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const { width: cssWidth, height: cssHeight } = _letterbox(vw, vh, aspect);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
      canvas.style.position = "absolute";
      canvas.style.left = `${(vw - cssWidth) / 2}px`;
      canvas.style.top = `${(vh - cssHeight) / 2}px`;
    };
    const onOrientationChange = () => setTimeout(resize, 100);
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", onOrientationChange);
    this.stopped.connect(() => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", onOrientationChange);
    });
  }
  /**
   * CSS letterbox scaling into the canvas's parent element — preserves internal
   * resolution, stays in normal flow, re-fits via ResizeObserver on parent resize.
   */
  _setupFitParentScaling() {
    const canvas = this.canvas;
    const parent = canvas.parentElement;
    if (!parent) {
      console.warn(
        'Game: scale: "fit-parent" requires the canvas to have a parent element. Falling back to "fit".'
      );
      this._setupFitScaling();
      return;
    }
    if (typeof ResizeObserver === "undefined") {
      console.warn(
        'Game: scale: "fit-parent" requires ResizeObserver, which is unavailable here. Falling back to "fit".'
      );
      this._setupFitScaling();
      return;
    }
    if (typeof document !== "undefined" && parent === document.body) {
      console.warn(
        'Game: scale: "fit-parent" is fitting the canvas into <body>, which is usually sized by its content \u2014 the fit degenerates to width-fill and never letterboxes vertically. Put the canvas in an explicitly-sized container, or use scale: "fit".'
      );
    }
    const aspect = this._width / this._height;
    let lastPw = -1;
    let lastPh = -1;
    const fit = (entries) => {
      const box = entries?.[0]?.contentRect;
      const pw = box?.width ?? parent.clientWidth;
      const ph = box?.height ?? parent.clientHeight;
      if (pw === 0 || ph === 0) return;
      if (pw === lastPw && ph === lastPh) return;
      lastPw = pw;
      lastPh = ph;
      const { width: cssWidth, height: cssHeight } = _letterbox(pw, ph, aspect);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
      canvas.style.display = "block";
      canvas.style.position = "relative";
      canvas.style.left = `${(pw - cssWidth) / 2}px`;
      canvas.style.top = `${(ph - cssHeight) / 2}px`;
      this.resized.emit({ width: this._width, height: this._height });
    };
    const observer = new ResizeObserver((entries) => fit(entries));
    observer.observe(parent);
    this.stopped.connect(() => observer.disconnect());
  }
  /** Draw "PAUSED [frame N]" overlay on canvas when paused in debug mode. */
  _renderDebugOverlay() {
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const text = `PAUSED [frame ${this.fixedFrame}]`;
    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
    ctx.fillRect(0, 0, this.width, 24);
    ctx.fillStyle = "#0f0";
    ctx.font = "12px monospace";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 8, 12);
    ctx.restore();
  }
};
function _letterbox(boxW, boxH, aspect) {
  return boxW / boxH > aspect ? { width: boxH * aspect, height: boxH } : { width: boxW, height: boxW / aspect };
}
function _detectDebugMode() {
  try {
    return new URL(window.location.href).searchParams.has("debug");
  } catch {
    return false;
  }
}
function _getURLParam(name) {
  try {
    return new URL(window.location.href).searchParams.get(name);
  } catch {
    return null;
  }
}
function definePlugin(plugin) {
  return plugin;
}
function _captureClassDefaults(node) {
  if (!("collisionGroup" in node)) return null;
  const snap2 = {};
  snap2.collisionGroup = node.collisionGroup;
  snap2.monitoring = node.monitoring;
  if ("solid" in node) {
    snap2.solid = node.solid;
  }
  if ("applyGravity" in node) {
    snap2.applyGravity = node.applyGravity;
    snap2.gravity = node.gravity;
    snap2.floorMaxAngle = node.floorMaxAngle;
    snap2.maxSlides = node.maxSlides;
    const up = node.upDirection;
    snap2.upDirection_x = up.x;
    snap2.upDirection_y = up.y;
  }
  if ("oneWay" in node) {
    snap2.oneWay = node.oneWay;
    const dir = node.oneWayDirection;
    snap2.oneWayDirection_x = dir.x;
    snap2.oneWayDirection_y = dir.y;
  }
  return snap2;
}
function _applyClassDefaults(node, snap2) {
  if (snap2.collisionGroup !== void 0) {
    node.collisionGroup = snap2.collisionGroup;
  }
  if (snap2.monitoring !== void 0) {
    node.monitoring = snap2.monitoring;
  }
  if (snap2.solid !== void 0) {
    node.solid = snap2.solid;
  }
  if (snap2.applyGravity !== void 0) {
    node.applyGravity = snap2.applyGravity;
  }
  if (snap2.gravity !== void 0) {
    node.gravity = snap2.gravity;
  }
  if (snap2.floorMaxAngle !== void 0) {
    node.floorMaxAngle = snap2.floorMaxAngle;
  }
  if (snap2.maxSlides !== void 0) {
    node.maxSlides = snap2.maxSlides;
  }
  if (snap2.upDirection_x !== void 0 && snap2.upDirection_y !== void 0) {
    node.upDirection._set(
      snap2.upDirection_x,
      snap2.upDirection_y
    );
  }
  if (snap2.oneWay !== void 0) {
    node.oneWay = snap2.oneWay;
  }
  if (snap2.oneWayDirection_x !== void 0 && snap2.oneWayDirection_y !== void 0) {
    node.oneWayDirection._set(
      snap2.oneWayDirection_x,
      snap2.oneWayDirection_y
    );
  }
}
var NodePool = class {
  _pool = [];
  _factory;
  _maxSize;
  _classDefaults;
  /**
   * @param NodeClass The node class to pool. Must implement Poolable.
   * @param maxSize Maximum pool capacity. Excess releases are dropped. Default: 64.
   */
  constructor(NodeClass, maxSize = 64) {
    this._factory = () => new NodeClass();
    this._maxSize = maxSize;
    const exemplar = this._factory();
    this._classDefaults = _captureClassDefaults(exemplar);
    this._pool.push(exemplar);
  }
  /**
   * Get a node from the pool (or create one if empty).
   * The node is reset via _poolReset(), class defaults are restored,
   * then user reset() is called.
   * It is NOT added to the scene tree — caller must do scene.add(node).
   */
  acquire() {
    const node = this._pool.pop();
    if (node) {
      node._poolReset();
      if (this._classDefaults) {
        _applyClassDefaults(node, this._classDefaults);
      }
      node.reset();
      return node;
    }
    return this._factory();
  }
  /**
   * Return a node to the pool.
   * Removes it from the scene tree if attached.
   * Drops silently if pool is at maxSize.
   */
  release(node) {
    node.removeSelf();
    if (this._pool.length < this._maxSize) {
      this._pool.push(node);
    }
  }
  /** Number of available (idle) nodes in the pool. */
  get available() {
    return this._pool.length;
  }
  /** Maximum pool capacity. */
  get maxSize() {
    return this._maxSize;
  }
  /** Pre-create instances to avoid allocation during gameplay. */
  prefill(count) {
    const toCreate = Math.min(count, this._maxSize) - this._pool.length;
    for (let i = 0; i < toCreate; i++) {
      this._pool.push(this._factory());
    }
  }
  /** Drop all pooled instances. */
  clear() {
    this._pool.length = 0;
  }
};
function reactiveState(initial) {
  const data = { ...initial };
  const initialSnapshot = { ...initial };
  const changedSignal = signal();
  const keySignals = /* @__PURE__ */ new Map();
  function getKeySignal(key) {
    let s = keySignals.get(key);
    if (!s) {
      s = signal();
      keySignals.set(key, s);
    }
    return s;
  }
  function reset() {
    for (const key of Object.keys(initialSnapshot)) {
      const v = initialSnapshot[key];
      const prev = data[key];
      if (prev !== v) {
        data[key] = v;
        changedSignal.emit({
          key,
          value: v,
          previous: prev
        });
        keySignals.get(key)?.emit({ value: v, previous: prev });
      }
    }
  }
  function snapshot() {
    return { ...data };
  }
  const handler = {
    get(_, prop) {
      if (prop === "changed") return changedSignal;
      if (prop === "on") return getKeySignal;
      if (prop === "reset") return reset;
      if (prop === "snapshot") return snapshot;
      return data[prop];
    },
    set(_, prop, value) {
      const key = prop;
      const prev = data[key];
      if (prev === value) return true;
      data[key] = value;
      changedSignal.emit({
        key,
        value,
        previous: prev
      });
      keySignals.get(key)?.emit({ value, previous: prev });
      return true;
    }
  };
  return new Proxy(data, handler);
}
var Scene = class extends Node {
  /** @internal Marker for scene identification */
  _isScene = true;
  /** The Game instance that owns this scene. */
  _game;
  /** Whether this scene is paused. */
  paused = false;
  /**
   * View transform applied during rendering.
   * Converts world coordinates to screen coordinates.
   * Set by Camera node or custom code. Default: identity (no transform).
   */
  viewTransform = Matrix2D.IDENTITY;
  // === Signals ===
  sceneReady = signal();
  sceneDestroyed = signal();
  constructor(game) {
    super();
    this._game = game;
    this._setInsideTree(true);
  }
  /** The Game instance that owns this scene. */
  get game() {
    return this._game;
  }
  /** Scene is always its own scene. */
  get scene() {
    return this;
  }
  /** Scene is always its own scene. */
  get sceneOrNull() {
    return this;
  }
  /** Scene always has a game. */
  get gameOrNull() {
    return this._game;
  }
  /** @internal Destruction queue for deferred destruction. */
  _destructionQueue = [];
  count(tag) {
    return this.findAll(tag).length;
  }
  // === Scene Transitions ===
  switchTo(target) {
    this._game._switchScene(target);
  }
  // === Internal: Update Traversal ===
  /** @internal */
  _walkFixedUpdate(dt) {
    this._walkFixedUpdateNode(this, dt);
  }
  _walkFixedUpdateNode(node, dt) {
    if (node.isDestroyed) return;
    if (!node._shouldProcess(this.paused)) return;
    try {
      node.onFixedUpdate(dt);
    } catch (err) {
      this._handleLifecycleError(node, "onFixedUpdate", err);
    }
    for (const child of node.children) {
      this._walkFixedUpdateNode(child, dt);
    }
  }
  /** @internal */
  _walkUpdate(dt) {
    this._walkUpdateNode(this, dt);
  }
  _walkUpdateNode(node, dt) {
    if (node.isDestroyed) return;
    if (!node._shouldProcess(this.paused)) return;
    try {
      node.onUpdate(dt);
    } catch (err) {
      this._handleLifecycleError(node, "onUpdate", err);
    }
    for (const child of node.children) {
      this._walkUpdateNode(child, dt);
    }
  }
  _handleLifecycleError(node, lifecycle, err) {
    if (this._game.debug) {
      const msg = err instanceof Error ? err.message : String(err);
      this._game.debugLog.write(
        {
          category: "error",
          message: `Error in ${node.constructor.name}#${node.id} ${lifecycle}: ${msg}`
        },
        this._game.fixedFrame,
        this._game.elapsed
      );
    }
    if (this._game.onError.hasListeners) {
      this._game.onError.emit({ node, lifecycle, error: err });
    } else {
      console.error(
        `Error in ${node.constructor.name}#${node.id} "${node.name}" during ${lifecycle}():`,
        err
      );
    }
  }
  /** @internal Queue a node for destruction at end of frame. */
  _queueDestroy(node) {
    this._destructionQueue.push(node);
  }
  /** @internal Process all pending destructions. Returns true if any nodes were destroyed. */
  _processDestroyQueue() {
    const queue = this._destructionQueue;
    if (queue.length === 0) return false;
    this._destructionQueue = [];
    for (const node of queue) {
      node._processDestroy();
    }
    return true;
  }
  /** @internal Destroy the entire scene tree. */
  _destroyAll() {
    for (const child of [...this.children]) {
      child.destroy();
      child._processDestroy();
    }
    this.sceneDestroyed.emit();
    this.sceneDestroyed.disconnectAll();
    this.sceneReady.disconnectAll();
  }
};
var Timer = class extends Node {
  duration = 1;
  repeat = false;
  autostart = false;
  timeout = signal();
  _elapsed = 0;
  _running = false;
  get running() {
    return this._running;
  }
  get timeLeft() {
    return Math.max(0, this.duration - this._elapsed);
  }
  start(duration) {
    if (duration !== void 0) {
      this.duration = duration;
    }
    this._elapsed = 0;
    this._running = true;
  }
  stop() {
    this._running = false;
    this._elapsed = 0;
  }
  onReady() {
    if (this.autostart) this.start();
  }
  onFixedUpdate(dt) {
    if (!this._running) return;
    this._elapsed += dt;
    if (this._elapsed >= this.duration) {
      if (this.repeat) {
        this._elapsed -= this.duration;
        this.timeout.emit();
      } else {
        this._running = false;
        this.timeout.emit();
      }
    }
  }
};
_registerTimerFactory(() => new Timer());

// packages/headless/dist/index.js
var HeadlessGame = class extends Game {
  constructor(options) {
    const canvas = _createCanvasStub(options.width, options.height);
    super({
      ...options,
      canvas,
      renderer: null
    });
  }
  /**
   * Run the game for a given number of seconds of game time.
   * @param seconds - Duration in game-time seconds
   * @returns The number of fixed frames stepped
   */
  runFor(seconds) {
    const frames = Math.round(seconds / this.fixedDeltaTime);
    for (let i = 0; i < frames; i++) {
      this.step();
    }
    return frames;
  }
  /**
   * Run the game until a condition is met or a timeout is reached.
   * @param condition - Checked after each frame. Return true to stop.
   * @param maxSeconds - Maximum game-time before giving up. Default: 60.
   * @returns true if condition was met, false if timed out.
   */
  runUntil(condition, maxSeconds = 60) {
    const maxFrames = Math.round(maxSeconds / this.fixedDeltaTime);
    for (let i = 0; i < maxFrames; i++) {
      this.step();
      if (condition()) return true;
    }
    return false;
  }
};
function _createCanvasStub(width, height) {
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return {
    width,
    height,
    style: {},
    getContext: () => null,
    toDataURL: () => ""
  };
}

// packages/input/dist/index.js
var GAMEPAD_BUTTONS = [
  "a",
  "b",
  "x",
  "y",
  "lb",
  "rb",
  "lt",
  "rt",
  "select",
  "start",
  "left-stick",
  "right-stick",
  "dpad-up",
  "dpad-down",
  "dpad-left",
  "dpad-right"
];
function gamepadButtonName(index) {
  return GAMEPAD_BUTTONS[index] ?? `button${index}`;
}
var MOUSE_BUTTONS = ["left", "middle", "right"];
function buttonName(button) {
  return MOUSE_BUTTONS[button] ?? `button${button}`;
}
var Input = class {
  _actions;
  _bindingToActions;
  _activeBindings;
  _deadZone;
  // Keyboard buffer — accumulates between frames
  _keyPressBuffer;
  _keyReleaseBuffer;
  // Mouse button buffer — accumulates between frames
  _mousePressBuffer;
  _mouseReleaseBuffer;
  // Injection buffer — accumulates between frames, flushed during _beginFrame
  _injectionBuffer;
  _injectionAnalogBuffer;
  // Tracks actions that had new transitions this browser frame (for InputEvent propagation)
  _newlyTransitioned;
  // Mouse state
  _mousePosition = new Vec2(0, 0);
  // Capture scope (see InputConfig)
  _preventDefaultPolicy;
  _enabled = true;
  /** @internal Game reference for debug logging. Set by InputPlugin. */
  _game = null;
  /**
   * @internal Element the InputPlugin binds keyboard listeners to.
   * `null` only outside a DOM environment (headless).
   */
  _keyTarget;
  constructor(config) {
    this._deadZone = config.deadZone ?? 0.15;
    this._preventDefaultPolicy = config.preventDefaultPolicy ?? "always";
    this._keyTarget = config.keyTarget ?? (typeof document !== "undefined" ? document : null);
    this._actions = /* @__PURE__ */ new Map();
    this._bindingToActions = /* @__PURE__ */ new Map();
    this._activeBindings = /* @__PURE__ */ new Set();
    this._keyPressBuffer = /* @__PURE__ */ new Set();
    this._keyReleaseBuffer = /* @__PURE__ */ new Set();
    this._mousePressBuffer = /* @__PURE__ */ new Set();
    this._mouseReleaseBuffer = /* @__PURE__ */ new Set();
    this._injectionBuffer = /* @__PURE__ */ new Map();
    this._injectionAnalogBuffer = /* @__PURE__ */ new Map();
    this._newlyTransitioned = /* @__PURE__ */ new Set();
    for (const [name, bindings] of Object.entries(config.actions)) {
      this._actions.set(name, {
        pressed: false,
        justPressed: false,
        justReleased: false,
        analogValue: 0
      });
      for (const binding of bindings) {
        const existing = this._bindingToActions.get(binding) ?? [];
        existing.push(name);
        this._bindingToActions.set(binding, existing);
      }
    }
  }
  // === Query Methods ===
  /** Whether the action is currently held down. */
  isPressed(action) {
    return this._actions.get(action)?.pressed ?? false;
  }
  /** Whether the action was pressed this frame (transition: up → down). */
  isJustPressed(action) {
    return this._actions.get(action)?.justPressed ?? false;
  }
  /** Whether the action was released this frame (transition: down → up). */
  isJustReleased(action) {
    return this._actions.get(action)?.justReleased ?? false;
  }
  /**
   * Compute axis value from two opposing actions.
   * Returns -1 to 1. Keyboard returns -1/0/1. Gamepad returns analog value.
   */
  getAxis(negative, positive) {
    const neg = this._actions.get(negative)?.analogValue ?? 0;
    const pos = this._actions.get(positive)?.analogValue ?? 0;
    return pos - neg;
  }
  /**
   * Compute 2D vector from four actions (convenience for top-down movement).
   * Returns a Vec2 with components in [-1, 1]. Not normalized.
   */
  getVector(left, right, up, down) {
    return new Vec2(this.getAxis(left, right), this.getAxis(up, down));
  }
  /** Current mouse position in screen coordinates. */
  get mousePosition() {
    return this._mousePosition;
  }
  // === Injection (for testing/AI) ===
  /**
   * Programmatically press or release an action — the deterministic input path used by
   * tests, AI drivers and `qdbg`. Unknown action names are ignored.
   *
   * **Timing: buffered, applied at the start of the next frame, before any
   * `onFixedUpdate`.** In headless tests that frame is the next `game.step()`, and one
   * `step()` does *both*: it drains the buffer and runs the `onFixedUpdate` that reads
   * the action. So **inject, then step once** to observe the effect — there is no extra
   * frame of latency to compensate for.
   *
   * The injected value is a level, not a pulse: it stays held until you inject `false`.
   * `isJustPressed` is true for exactly one fixed step after the press lands, so a
   * one-frame tap is `inject(a, true); step(); inject(a, false); step();`.
   *
   * Injections are dropped, not queued, while {@link Input.enabled} is `false`.
   *
   * @example Headless
   * ```ts
   * const game = new HeadlessGame({ width: 320, height: 240, seed: 1 });
   * game.use(InputPlugin({ actions: { jump: ["Space"] } }));
   * game.start(Level);
   *
   * game.input.inject("jump", true);
   * game.step();                     // player.onFixedUpdate() sees isJustPressed("jump")
   * game.input.inject("jump", false);
   * game.step();
   * ```
   *
   * @see {@link Game.step}
   * @see [Embedding quintus2](../../quintus2/docs/embedding.md) — resolves in-site in the
   * generated docs, and on disk at `node_modules/quintus2/docs/embedding.md` once installed.
   * @see [Embedding quintus2 on GitHub](https://github.com/cykod/quintus2/blob/main/packages/quintus2/docs/embedding.md)
   */
  inject(action, pressed) {
    if (!this._actions.has(action)) return;
    this._injectionBuffer.set(action, pressed);
  }
  /**
   * Inject an analog value for an action, simulating a gamepad stick or trigger.
   * Conventionally in `[0, 1]`, but **not clamped** — a larger value propagates
   * through {@link Input.getAxis}/{@link Input.getVector} as given. Any value `> 0`
   * also makes the action read as pressed. Unknown action names are ignored.
   *
   * Same timing as {@link Input.inject}: buffered, applied at the start of the next
   * frame (`game.step()` in headless) before any `onFixedUpdate`, so inject then step
   * once. Also dropped while {@link Input.enabled} is `false`.
   */
  injectAnalog(action, value) {
    if (!this._actions.has(action)) return;
    this._injectionAnalogBuffer.set(action, value);
  }
  /** Get all registered action names. */
  get actionNames() {
    return [...this._actions.keys()];
  }
  /** @internal Check if a key code is mapped to any action (for preventDefault). */
  _isBoundKey(code) {
    return this._bindingToActions.has(code);
  }
  // === Enable / capture scope ===
  /**
   * Whether input is applied. Default: `true`.
   *
   * **Invariant:** while `false`, no external event source may change action
   * state or the mouse position. Concretely: keyboard is not captured (no
   * `preventDefault`), pointer presses are not buffered, gamepads are not
   * polled, {@link Input.setMousePosition} is ignored, and pending or injected
   * input is dropped. (The `@internal` `_setMousePosition` is the one
   * deliberate exception — it is the debug/test override path.)
   *
   * @see {@link Input.setEnabled}
   */
  get enabled() {
    return this._enabled;
  }
  /**
   * Enable or disable all input at runtime — e.g. an embedded game in an
   * attract/idle state that exists but should not capture anything.
   *
   * Disabling releases every held action immediately and clears the pending
   * input and injection buffers, so nothing buffered before the switch is
   * applied after it. Re-enabling starts from a clean slate: a key physically
   * held across the switch is not re-applied until it is pressed again.
   *
   * This does not remove the DOM listeners (only {@link Game.stop} does) and does not
   * pause the game — the loop keeps running and `onFixedUpdate` keeps being called;
   * actions simply never become pressed. With the default `preventDefaultPolicy`
   * `"always"`, disabling is also what stops the game from swallowing the host page's
   * key defaults while idle.
   *
   * @example Only capture input while actually playing
   * ```ts
   * game.input.setEnabled(false);                  // attract screen: hands off the page
   * startButton.addEventListener("click", () => game.input.setEnabled(true));
   * ```
   *
   * @see [Embedding quintus2](../../quintus2/docs/embedding.md) — resolves in-site in the
   * generated docs, and on disk at `node_modules/quintus2/docs/embedding.md` once installed.
   * @see [Embedding quintus2 on GitHub](https://github.com/cykod/quintus2/blob/main/packages/quintus2/docs/embedding.md)
   */
  setEnabled(enabled) {
    if (this._enabled === enabled) return;
    this._enabled = enabled;
    if (!enabled) this._releaseAll();
  }
  /**
   * @internal Whether `preventDefault` should run for a bound key right now,
   * per the configured `preventDefaultPolicy`.
   */
  _shouldPreventDefault() {
    if (this._preventDefaultPolicy !== "focused") return true;
    if (typeof document === "undefined") return false;
    const target = this._keyTarget;
    if (!target) return false;
    let active = document.activeElement;
    while (active) {
      if (target.contains(active)) return true;
      active = active.shadowRoot?.activeElement ?? null;
    }
    return false;
  }
  // === Internal (called by InputPlugin) ===
  /**
   * @internal Called once per browser frame before any fixedUpdate/update.
   * Flushes all input buffers. Edge flags are NOT cleared here — they persist
   * until consumed by _consumeEdgeFlags() after a fixedUpdate runs.
   * This prevents lost presses on high-refresh-rate displays where a browser
   * frame may run without a corresponding fixedUpdate.
   */
  _beginFrame() {
    this._newlyTransitioned.clear();
    if (!this._enabled) {
      this._clearBuffers();
      return;
    }
    this._flushInputBuffers();
    this._flushInjectionBuffer();
  }
  /**
   * @internal Called after each fixedUpdate to consume edge flags.
   * This ensures isJustPressed/isJustReleased are true for exactly one
   * physics step, and that presses are never lost between frames.
   */
  _consumeEdgeFlags() {
    for (const state of this._actions.values()) {
      state.justPressed = false;
      state.justReleased = false;
    }
  }
  /**
   * @internal Actions that had new transitions this browser frame.
   * Used by InputPlugin for propagating InputEvents (separate from polling).
   */
  get newlyTransitioned() {
    return this._newlyTransitioned;
  }
  /**
   * @internal Process buffered keyboard AND mouse events.
   */
  _flushInputBuffers() {
    for (const code of this._keyReleaseBuffer) {
      this._activeBindings.delete(code);
      this._updateActionsForBinding(code);
    }
    for (const binding of this._mouseReleaseBuffer) {
      this._activeBindings.delete(binding);
      this._updateActionsForBinding(binding);
    }
    for (const code of this._keyPressBuffer) {
      this._activeBindings.add(code);
      this._updateActionsForBinding(code);
    }
    for (const binding of this._mousePressBuffer) {
      this._activeBindings.add(binding);
      this._updateActionsForBinding(binding);
    }
    this._keyPressBuffer.clear();
    this._keyReleaseBuffer.clear();
    this._mousePressBuffer.clear();
    this._mouseReleaseBuffer.clear();
  }
  /**
   * @internal Process buffered injection commands.
   */
  _flushInjectionBuffer() {
    for (const [action, pressed] of this._injectionBuffer) {
      const binding = `inject:${action}`;
      if (pressed) {
        this._activeBindings.add(binding);
        if (!this._bindingToActions.has(binding)) {
          this._bindingToActions.set(binding, [action]);
        }
      } else {
        this._activeBindings.delete(binding);
      }
      this._updateActionsForBinding(binding);
    }
    this._injectionBuffer.clear();
    for (const [action, value] of this._injectionAnalogBuffer) {
      const binding = `inject-analog:${action}`;
      if (!this._bindingToActions.has(binding)) {
        this._bindingToActions.set(binding, [action]);
      }
      this._updateAnalogBinding(binding, value);
    }
    this._injectionAnalogBuffer.clear();
  }
  /** @internal Buffer a key press (from DOM event). */
  _bufferKeyPress(code) {
    this._keyPressBuffer.add(code);
    this._keyReleaseBuffer.delete(code);
  }
  /** @internal Buffer a key release (from DOM event). */
  _bufferKeyRelease(code) {
    this._keyReleaseBuffer.add(code);
    this._keyPressBuffer.delete(code);
  }
  /** @internal Buffer a mouse button press (from DOM event). */
  _bufferMousePress(button) {
    const binding = `mouse:${buttonName(button)}`;
    this._mousePressBuffer.add(binding);
    this._mouseReleaseBuffer.delete(binding);
  }
  /** @internal Buffer a mouse button release (from DOM event). */
  _bufferMouseRelease(button) {
    const binding = `mouse:${buttonName(button)}`;
    this._mouseReleaseBuffer.add(binding);
    this._mousePressBuffer.delete(binding);
  }
  /**
   * Set the mouse position in game coordinates. Used by virtual controls
   * (`@quintus/touch`), which do not go through {@link InputPlugin}'s pointer
   * handlers. Ignored while {@link Input.enabled} is `false`.
   */
  setMousePosition(x, y) {
    if (!this._enabled) return;
    this._mousePosition._set(x, y);
  }
  /**
   * @internal Ungated mouse-position write. Used by InputPlugin's pointer
   * handlers (which apply their own `enabled` guard) and by the debug bridge,
   * where `qdbg mouse` must work regardless of the game's input state.
   */
  _setMousePosition(x, y) {
    this._mousePosition._set(x, y);
  }
  /**
   * @internal Release all active bindings. Called on window blur to
   * prevent stuck keys when alt-tabbing.
   */
  _releaseAll() {
    for (const binding of [...this._activeBindings]) {
      this._activeBindings.delete(binding);
      this._updateActionsForBinding(binding);
    }
    this._clearBuffers();
  }
  /** @internal Poll gamepad state. */
  _pollGamepad() {
    if (!this._enabled) return;
    if (typeof navigator === "undefined" || !navigator.getGamepads) return;
    const gamepads = navigator.getGamepads();
    const gp = gamepads[0];
    if (!gp) return;
    for (let i = 0; i < gp.buttons.length; i++) {
      const btn = gp.buttons[i];
      if (!btn) continue;
      const binding = `gamepad:${gamepadButtonName(i)}`;
      const wasActive = this._activeBindings.has(binding);
      if (btn.pressed && !wasActive) {
        this._activeBindings.add(binding);
        this._updateActionsForBinding(binding);
      } else if (!btn.pressed && wasActive) {
        this._activeBindings.delete(binding);
        this._updateActionsForBinding(binding);
      }
    }
    this._pollAxis(gp, 0, "gamepad:left-stick-left", "gamepad:left-stick-right");
    this._pollAxis(gp, 1, "gamepad:left-stick-up", "gamepad:left-stick-down");
    this._pollAxis(gp, 2, "gamepad:right-stick-left", "gamepad:right-stick-right");
    this._pollAxis(gp, 3, "gamepad:right-stick-up", "gamepad:right-stick-down");
  }
  // === Private ===
  /** Drop every pending key, mouse, and injection buffer entry. */
  _clearBuffers() {
    this._keyPressBuffer.clear();
    this._keyReleaseBuffer.clear();
    this._mousePressBuffer.clear();
    this._mouseReleaseBuffer.clear();
    this._injectionBuffer.clear();
    this._injectionAnalogBuffer.clear();
  }
  _pollAxis(gp, axisIndex, negBinding, posBinding) {
    const value = gp.axes[axisIndex] ?? 0;
    const negValue = value < -this._deadZone ? -value : 0;
    const posValue = value > this._deadZone ? value : 0;
    this._updateAnalogBinding(negBinding, negValue);
    this._updateAnalogBinding(posBinding, posValue);
  }
  _updateAnalogBinding(binding, value) {
    if (value > 0) {
      this._activeBindings.add(binding);
    } else {
      this._activeBindings.delete(binding);
    }
    const actions = this._bindingToActions.get(binding);
    if (!actions) return;
    for (const actionName of actions) {
      const state = this._actions.get(actionName);
      if (!state) continue;
      state.analogValue = Math.max(value, this._maxAnalogForAction(actionName, binding));
      const nowPressed = state.analogValue > 0;
      if (nowPressed && !state.pressed) {
        state.pressed = true;
        state.justPressed = true;
        this._newlyTransitioned.add(actionName);
      } else if (!nowPressed && state.pressed) {
        state.pressed = false;
        state.justReleased = true;
        this._newlyTransitioned.add(actionName);
      }
    }
  }
  _updateActionsForBinding(binding) {
    const actions = this._bindingToActions.get(binding);
    if (!actions) return;
    for (const actionName of actions) {
      const state = this._actions.get(actionName);
      if (!state) continue;
      const anyActive = this._isAnyBindingActive(actionName);
      if (anyActive && !state.pressed) {
        state.pressed = true;
        state.justPressed = true;
        state.analogValue = 1;
        this._newlyTransitioned.add(actionName);
        if (this._game?.debug) {
          const isInjected = binding.startsWith("inject:");
          const msg = isInjected ? `${actionName} injected` : `${actionName} pressed`;
          this._game.debugLog.write(
            { category: "input", message: msg },
            this._game.fixedFrame,
            this._game.elapsed
          );
        }
      } else if (!anyActive && state.pressed) {
        state.pressed = false;
        state.justReleased = true;
        state.analogValue = 0;
        this._newlyTransitioned.add(actionName);
        if (this._game?.debug) {
          const isInjected = binding.startsWith("inject:");
          const msg = isInjected ? `${actionName} injection released` : `${actionName} released`;
          this._game.debugLog.write(
            { category: "input", message: msg },
            this._game.fixedFrame,
            this._game.elapsed
          );
        }
      }
    }
  }
  _isAnyBindingActive(actionName) {
    for (const [binding, actions] of this._bindingToActions) {
      if (actions.includes(actionName) && this._activeBindings.has(binding)) {
        return true;
      }
    }
    return false;
  }
  _maxAnalogForAction(actionName, excludeBinding) {
    let max = 0;
    for (const [binding, actions] of this._bindingToActions) {
      if (binding === excludeBinding) continue;
      if (actions.includes(actionName) && this._activeBindings.has(binding)) {
        max = 1;
      }
    }
    return max;
  }
};
var InputEvent = class {
  /** The action name. */
  action;
  /** Whether the action was pressed (true) or released (false). */
  pressed;
  /** Analog value (0–1). 1 for keyboard, variable for gamepad sticks. */
  value;
  _consumed = false;
  constructor(action, pressed, value) {
    this.action = action;
    this.pressed = pressed;
    this.value = value;
  }
  /** Mark this event as consumed. Stops propagation to parent nodes. */
  consume() {
    this._consumed = true;
  }
  /** Whether this event has been consumed by a handler. */
  get consumed() {
    return this._consumed;
  }
};
function isInputReceiver(node) {
  return typeof node === "object" && node !== null && "onInput" in node && typeof node.onInput === "function";
}
var inputMap = /* @__PURE__ */ new WeakMap();
function getInput(game) {
  return inputMap.get(game) ?? null;
}
function ensureFocusable(keyTarget) {
  if (!("tabIndex" in keyTarget)) return;
  if (!keyTarget.isConnected) {
    console.warn(
      "InputPlugin: keyTarget is not attached to the document, so it will receive no keyboard events. Attach it before starting the game, or use the default document keyTarget."
    );
  }
  if (keyTarget.hasAttribute("tabindex") || keyTarget.tabIndex >= 0) return;
  keyTarget.tabIndex = -1;
}
function isEditableTarget(target) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}
function InputPlugin(config) {
  return definePlugin({
    name: "input",
    install(game) {
      const input = new Input(config);
      input._game = game;
      inputMap.set(game, input);
      game.preFrame.connect(() => {
        input._beginFrame();
        input._pollGamepad();
        propagateTransitions(game, input);
      });
      game.postFixedUpdate.connect(() => {
        input._consumeEdgeFlags();
      });
      if (typeof document !== "undefined") {
        const keyTarget = input._keyTarget ?? document;
        ensureFocusable(keyTarget);
        if (config.preventDefaultPolicy === "focused" && keyTarget === document) {
          console.warn(
            'InputPlugin: preventDefaultPolicy "focused" has no effect with the default document keyTarget, which always contains the active element. Pass a keyTarget (e.g. the game canvas) to scope key capture.'
          );
        }
        const onKeyDown = (e) => {
          if (!input.enabled) return;
          if (e.repeat) return;
          if (isEditableTarget(e.target)) return;
          if (input._isBoundKey(e.code) && input._shouldPreventDefault()) e.preventDefault();
          input._bufferKeyPress(e.code);
        };
        const onKeyUp = (e) => {
          if (!input.enabled) return;
          input._bufferKeyRelease(e.code);
        };
        const onPointerDown = (e) => {
          if (!input.enabled) return;
          if (game.canvas) {
            const rect = game.canvas.getBoundingClientRect();
            const scaleX = game.width / rect.width;
            const scaleY = game.height / rect.height;
            input._setMousePosition(
              (e.clientX - rect.left) * scaleX,
              (e.clientY - rect.top) * scaleY
            );
          }
          input._bufferMousePress(e.button);
        };
        const onPointerUp = (e) => {
          if (!input.enabled) return;
          input._bufferMouseRelease(e.button);
        };
        const onPointerMove = (e) => {
          if (!input.enabled) return;
          if (!game.canvas) return;
          const rect = game.canvas.getBoundingClientRect();
          const scaleX = game.width / rect.width;
          const scaleY = game.height / rect.height;
          input._setMousePosition(
            (e.clientX - rect.left) * scaleX,
            (e.clientY - rect.top) * scaleY
          );
        };
        const onBlur = () => {
          input._releaseAll();
        };
        keyTarget.addEventListener("keydown", onKeyDown);
        keyTarget.addEventListener("keyup", onKeyUp);
        if (game.canvas) {
          game.canvas.addEventListener("pointerdown", onPointerDown);
          game.canvas.addEventListener("pointermove", onPointerMove);
        }
        document.addEventListener("pointerup", onPointerUp);
        window.addEventListener("blur", onBlur);
        game.stopped.connect(() => {
          keyTarget.removeEventListener("keydown", onKeyDown);
          keyTarget.removeEventListener("keyup", onKeyUp);
          if (game.canvas) {
            game.canvas.removeEventListener("pointerdown", onPointerDown);
            game.canvas.removeEventListener("pointermove", onPointerMove);
          }
          document.removeEventListener("pointerup", onPointerUp);
          window.removeEventListener("blur", onBlur);
          inputMap.delete(game);
        });
      }
    }
  });
}
function collectDepthFirst(scene) {
  const nodes = [];
  function walk(node) {
    nodes.push(node);
    for (const child of node.children) {
      walk(child);
    }
  }
  for (const child of scene.children) {
    walk(child);
  }
  return nodes;
}
function propagateInputEvent(scene, event) {
  const nodes = collectDepthFirst(scene);
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i];
    if (!node) continue;
    if (!isInputReceiver(node)) continue;
    node.onInput(event);
    if (event.consumed) break;
  }
}
function propagateTransitions(game, input) {
  const scene = game.currentScene;
  if (!scene) return;
  for (const actionName of input.newlyTransitioned) {
    const jp = input.isJustPressed(actionName);
    const jr = input.isJustReleased(actionName);
    if (!jp && !jr) continue;
    const event = new InputEvent(actionName, jp, jp ? 1 : 0);
    propagateInputEvent(scene, event);
  }
}
Object.defineProperty(Game.prototype, "input", {
  get() {
    const input = getInput(this);
    if (!input) {
      throw new Error(
        "InputPlugin not installed. Call game.use(InputPlugin({...})) before accessing game.input."
      );
    }
    return input;
  },
  configurable: true
});

// packages/audio/dist/index.js
function clamp2(v, min, max) {
  return Math.max(min, Math.min(v, max));
}
var AudioBus = class {
  _master;
  _buses;
  constructor(context) {
    this._master = context.createGain();
    this._master.connect(context.destination);
    this._buses = /* @__PURE__ */ new Map();
    for (const name of ["music", "sfx", "ui"]) {
      const gain = context.createGain();
      gain.connect(this._master);
      this._buses.set(name, gain);
    }
  }
  getOutput(bus) {
    return this._buses.get(bus) ?? this._buses.get("sfx");
  }
  setVolume(bus, volume) {
    const node = this._buses.get(bus);
    if (node) node.gain.value = clamp2(volume, 0, 1);
  }
  getVolume(bus) {
    const node = this._buses.get(bus);
    return node ? node.gain.value : 1;
  }
  set masterVolume(v) {
    this._master.gain.value = clamp2(v, 0, 1);
  }
  get masterVolume() {
    return this._master.gain.value;
  }
};
var noopHandle = {
  stop() {
  },
  get playing() {
    return false;
  }
};
var AudioSystem = class {
  context;
  _bus = null;
  _gate = null;
  _assets;
  _activeHandles = /* @__PURE__ */ new Set();
  /** @internal Game reference for debug logging. Set by AudioPlugin. */
  _game = null;
  onReady = signal();
  constructor(context, assets) {
    this.context = context;
    this._assets = assets;
    if (context) {
      this._bus = new AudioBus(context);
    }
  }
  /** @internal Set the autoplay gate after construction. */
  _setGate(gate) {
    this._gate = gate;
    gate.onReady.connect(() => this.onReady.emit());
  }
  get ready() {
    if (this._gate) return this._gate.ready;
    return this.context?.state === "running" || false;
  }
  play(name, options) {
    if (!this.context || !this._bus) return noopHandle;
    const buffer = this._assets.get(name);
    if (!buffer) {
      console.warn(
        `Audio asset '${name}' not found. Load it via game.assets.load({ audio: ['${name}.ogg'] }).`
      );
      return noopHandle;
    }
    if (this._game?.debug) {
      this._game.debugLog.write(
        {
          category: "audio",
          message: `play "${name}"`,
          data: {
            name,
            volume: options?.volume ?? 1,
            loop: options?.loop ?? false
          }
        },
        this._game.fixedFrame,
        this._game.elapsed
      );
    }
    const doPlay = () => {
      const ctx = this.context;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = options?.loop ?? false;
      source.playbackRate.value = options?.rate ?? 1;
      const vol = options?.volume ?? 1;
      const gainNode = ctx.createGain();
      gainNode.gain.value = vol;
      const busName = options?.bus ?? "sfx";
      source.connect(gainNode);
      gainNode.connect(this._bus.getOutput(busName));
      const entry = { source, playing: true };
      this._activeHandles.add(entry);
      source.onended = () => {
        entry.playing = false;
        this._activeHandles.delete(entry);
      };
      source.start(0);
      return {
        stop() {
          if (entry.playing) {
            entry.playing = false;
            try {
              source.stop();
            } catch {
            }
          }
        },
        get playing() {
          return entry.playing;
        }
      };
    };
    if (this._gate && !this._gate.ready) {
      let handle = noopHandle;
      this._gate.whenReady(() => {
        handle = doPlay();
      });
      return {
        stop() {
          handle.stop();
        },
        get playing() {
          return handle.playing;
        }
      };
    }
    return doPlay();
  }
  stopAll() {
    for (const entry of this._activeHandles) {
      if (entry.playing) {
        entry.playing = false;
        try {
          entry.source.stop();
        } catch {
        }
      }
    }
    this._activeHandles.clear();
  }
  get masterVolume() {
    return this._bus?.masterVolume ?? 1;
  }
  set masterVolume(v) {
    if (this._bus) this._bus.masterVolume = v;
  }
  setBusVolume(bus, volume) {
    this._bus?.setVolume(bus, volume);
  }
  getBusVolume(bus) {
    return this._bus?.getVolume(bus) ?? 1;
  }
};
var AutoplayGate = class {
  _ready = false;
  _queue = [];
  onReady = signal();
  constructor(context) {
    if (context.state === "running") {
      this._ready = true;
    } else {
      const events = ["click", "keydown"];
      const resume = () => {
        if (this._ready) return;
        context.resume().then(() => {
          if (context.state !== "running" || this._ready) return;
          this._ready = true;
          this.onReady.emit();
          for (const fn of this._queue) fn();
          this._queue.length = 0;
          for (const event of events) {
            document.removeEventListener(event, resume, true);
          }
        });
      };
      for (const event of events) {
        document.addEventListener(event, resume, true);
      }
    }
  }
  get ready() {
    return this._ready;
  }
  whenReady(fn) {
    if (this._ready) fn();
    else this._queue.push(fn);
  }
};
var audioMap = /* @__PURE__ */ new WeakMap();
function getAudio(game) {
  return audioMap.get(game) ?? null;
}
function AudioPlugin() {
  return definePlugin({
    name: "audio",
    install(game) {
      let context = null;
      try {
        context = new AudioContext();
      } catch {
      }
      const system = new AudioSystem(context, game.assets);
      system._game = game;
      audioMap.set(game, system);
      if (context && typeof document !== "undefined") {
        const gate = new AutoplayGate(context);
        system._setGate(gate);
      }
      if (context) {
        game.assets.registerLoader("audio", async (_name, path) => {
          const response = await fetch(path);
          const buffer = await response.arrayBuffer();
          return await context.decodeAudioData(buffer);
        });
      } else {
        game.assets.registerLoader("audio", async () => null);
      }
      game.stopped.connect(() => {
        system.stopAll();
        context?.close();
        audioMap.delete(game);
      });
    }
  });
}
Object.defineProperty(Game.prototype, "audio", {
  get() {
    const audio = getAudio(this);
    if (!audio) {
      throw new Error(
        "AudioPlugin not installed. Call game.use(AudioPlugin()) before accessing game.audio."
      );
    }
    return audio;
  },
  configurable: true
});

// packages/physics/dist/index.js
var CollisionGroups = class {
  layerMap;
  maskMap;
  /** The default group name for bodies without an explicit group. */
  static DEFAULT = "default";
  constructor(config) {
    let bit = 0;
    this.layerMap = /* @__PURE__ */ new Map();
    for (const name of Object.keys(config)) {
      this.layerMap.set(name, 1 << bit);
      bit++;
    }
    if (!this.layerMap.has("default")) {
      this.layerMap.set("default", 1 << bit);
      bit++;
    }
    if (bit > 32) {
      throw new Error(`Too many collision groups (${bit}). Maximum is 32.`);
    }
    this.maskMap = /* @__PURE__ */ new Map();
    for (const [name, cfg] of Object.entries(config)) {
      let mask = 0;
      for (const target of cfg.collidesWith) {
        const targetBit = this.layerMap.get(target);
        if (targetBit === void 0) {
          throw new Error(`Collision group "${name}" references unknown group "${target}".`);
        }
        mask |= targetBit;
      }
      this.maskMap.set(name, mask);
    }
    if (!this.maskMap.has("default")) {
      this.maskMap.set("default", 0);
    }
  }
  /** Get the layer bitmask for a group (what it IS). */
  getLayer(group) {
    const layer = this.layerMap.get(group);
    if (layer === void 0) {
      throw new Error(`Unknown collision group "${group}".`);
    }
    return layer;
  }
  /** Get the collision mask for a group (what it SEES). */
  getMask(group) {
    const mask = this.maskMap.get(group);
    if (mask === void 0) {
      throw new Error(`Unknown collision group "${group}".`);
    }
    return mask;
  }
  /** Check if group A should collide with group B. */
  shouldCollide(groupA, groupB) {
    const layerB = this.layerMap.get(groupB) ?? 0;
    const maskA = this.maskMap.get(groupA) ?? 0;
    return (maskA & layerB) !== 0;
  }
  /** Validate that a group name exists. Throws if not. */
  validate(group) {
    if (!this.layerMap.has(group)) {
      throw new Error(`Unknown collision group "${group}".`);
    }
  }
};
var Shape = {
  rect(width, height) {
    return { type: "rect", width, height };
  },
  circle(radius) {
    return { type: "circle", radius };
  },
  capsule(radius, height) {
    return { type: "capsule", radius, height };
  },
  polygon(points) {
    if (points.length < 3) {
      throw new Error("Polygon must have at least 3 vertices.");
    }
    let sign = 0;
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const c = points[(i + 2) % points.length];
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (cross !== 0) {
        if (sign === 0) sign = Math.sign(cross);
        else if (Math.sign(cross) !== sign) {
          throw new Error(
            "Polygon must be convex. Concave shapes should be decomposed into multiple convex CollisionShape children."
          );
        }
      }
    }
    return { type: "polygon", points: Object.freeze([...points]) };
  }
};
function shapeAABB(shape, transform) {
  const { a, b, c, d, e: tx, f: ty } = transform;
  if (transform.isTranslationOnly()) {
    switch (shape.type) {
      case "rect":
        return new AABB(
          new Vec2(tx - shape.width / 2, ty - shape.height / 2),
          new Vec2(tx + shape.width / 2, ty + shape.height / 2)
        );
      case "circle":
        return new AABB(
          new Vec2(tx - shape.radius, ty - shape.radius),
          new Vec2(tx + shape.radius, ty + shape.radius)
        );
      case "capsule": {
        const hw = shape.radius;
        const hh = shape.height / 2;
        return new AABB(new Vec2(tx - hw, ty - hh), new Vec2(tx + hw, ty + hh));
      }
      case "polygon": {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const p of shape.points) {
          const wx = p.x + tx;
          const wy = p.y + ty;
          if (wx < minX) minX = wx;
          if (wy < minY) minY = wy;
          if (wx > maxX) maxX = wx;
          if (wy > maxY) maxY = wy;
        }
        return new AABB(new Vec2(minX, minY), new Vec2(maxX, maxY));
      }
    }
  }
  switch (shape.type) {
    case "rect": {
      const hw = shape.width / 2;
      const hh = shape.height / 2;
      const extentX = Math.abs(a) * hw + Math.abs(c) * hh;
      const extentY = Math.abs(b) * hw + Math.abs(d) * hh;
      return new AABB(new Vec2(tx - extentX, ty - extentY), new Vec2(tx + extentX, ty + extentY));
    }
    case "circle": {
      const sx = Math.sqrt(a * a + b * b);
      const sy = Math.sqrt(c * c + d * d);
      const effectiveRadius = Math.max(sx, sy) * shape.radius;
      return new AABB(
        new Vec2(tx - effectiveRadius, ty - effectiveRadius),
        new Vec2(tx + effectiveRadius, ty + effectiveRadius)
      );
    }
    case "capsule": {
      const halfSeg = shape.height / 2 - shape.radius;
      const topX = c * -halfSeg + tx;
      const topY = d * -halfSeg + ty;
      const botX = c * halfSeg + tx;
      const botY = d * halfSeg + ty;
      const sx = Math.sqrt(a * a + b * b);
      const sy = Math.sqrt(c * c + d * d);
      const effectiveRadius = Math.max(sx, sy) * shape.radius;
      return new AABB(
        new Vec2(Math.min(topX, botX) - effectiveRadius, Math.min(topY, botY) - effectiveRadius),
        new Vec2(Math.max(topX, botX) + effectiveRadius, Math.max(topY, botY) + effectiveRadius)
      );
    }
    case "polygon": {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of shape.points) {
        const wx = a * p.x + c * p.y + tx;
        const wy = b * p.x + d * p.y + ty;
        if (wx < minX) minX = wx;
        if (wy < minY) minY = wy;
        if (wx > maxX) maxX = wx;
        if (wy > maxY) maxY = wy;
      }
      return new AABB(new Vec2(minX, minY), new Vec2(maxX, maxY));
    }
  }
}
var CollisionShape = class extends Node2D {
  /** The collision shape geometry. */
  _shape = null;
  /** When true, this shape is ignored during collision detection. */
  disabled = false;
  get shape() {
    return this._shape;
  }
  set shape(value) {
    this._shape = value;
    this._notifyParent();
  }
  /**
   * @internal Notify parent CollisionObject when this shape enters the tree
   * with a pre-set shape (e.g. shape was set before add).
   */
  onReady() {
    super.onReady();
    if (this._shape) this._notifyParent();
  }
  /**
   * Get the world-space transform for this shape.
   * Uses Node2D's cached globalTransform — no new allocation.
   */
  getWorldTransform() {
    return this.globalTransform;
  }
  serialize() {
    return {
      ...super.serialize(),
      shapeType: this._shape ? this._shape.type : null,
      shapeDesc: this._shape ? describeShape(this._shape) : "none",
      disabled: this.disabled
    };
  }
  /** Compute the world-space AABB for this shape. */
  getWorldAABB() {
    if (!this._shape || this.disabled) return null;
    return shapeAABB(this._shape, this.globalTransform);
  }
  /**
   * Notify parent CollisionObject to update its spatial hash entry.
   * Uses duck-typing to avoid circular import with collision-object.
   */
  _notifyParent() {
    if (!this.isInsideTree) return;
    const parent = this.parent;
    if (parent && typeof parent._onShapeChanged === "function") {
      parent._onShapeChanged();
    }
  }
};
function describeShape(shape) {
  switch (shape.type) {
    case "rect":
      return `rect ${shape.width}x${shape.height}`;
    case "circle":
      return `circle r=${shape.radius}`;
    case "capsule":
      return `capsule r=${shape.radius} h=${shape.height}`;
    case "polygon":
      return `polygon ${shape.points.length}pts`;
  }
}
var _getPhysicsWorldFn = null;
var _physicsPluginFn = null;
function _registerPhysicsAccessors(getWorld, pluginFactory) {
  _getPhysicsWorldFn = getWorld;
  _physicsPluginFn = pluginFactory;
}
var CollisionObject = class extends Node2D {
  /**
   * Collision group name. Must match a group in PhysicsPlugin config.
   * Default: null — must be set before the body enters the scene tree.
   */
  collisionGroup = null;
  /**
   * Whether this body detects overlaps with other bodies.
   * When true, bodyEntered/bodyExited signals fire via the overlap detection system.
   * Default: false for Actor/StaticCollider, true for Sensor.
   */
  monitoring = false;
  /** Emitted when another body enters this body's area (requires monitoring = true). */
  bodyEntered = signal();
  /** Emitted when another body exits this body's area (requires monitoring = true). */
  bodyExited = signal();
  /** Whether this body is currently registered in the PhysicsWorld. */
  _registered = false;
  /** When true, _onTransformDirty() skips auto-rehash. Used by Actor.move()/moveAndCollide(). */
  _suppressAutoRehash = false;
  // === Shape Queries ===
  /**
   * Get all enabled CollisionShape children.
   *
   * Deliberately walks `children` rather than calling `getChildren(CollisionShape)`:
   * tree queries hide a destroyed node's whole subtree from the receiver as well,
   * but the solver must keep resolving collisions against a body for the remainder
   * of the frame in which it was destroyed — `destroy()` is deferred to end-of-frame
   * cleanup precisely so mid-frame destruction doesn't perturb the current step.
   * Without this, an actor falls through a platform destroyed mid-tick.
   * Individually destroyed *shapes* are still skipped, matching `getChildren`.
   */
  getShapes() {
    const shapes = [];
    for (const child of this.children) {
      if (child instanceof CollisionShape && !child.isDestroyed && !child.disabled && child.shape != null) {
        shapes.push(child);
      }
    }
    return shapes;
  }
  /** Get shape + transform pairs for collision testing. */
  getShapeTransforms() {
    return this.getShapes().map((s) => ({
      // getShapes() already filters for non-null shape
      shape: s.shape,
      transform: s.getWorldTransform()
    }));
  }
  /** Compute world-space AABB encompassing all enabled shapes. Null if no shapes. */
  getWorldAABB() {
    const shapes = this.getShapes();
    if (shapes.length === 0) return null;
    const first = shapes[0];
    if (!first) return null;
    let aabb = first.getWorldAABB();
    if (!aabb) return null;
    for (let i = 1; i < shapes.length; i++) {
      const other = shapes[i]?.getWorldAABB();
      if (other) aabb = aabb.merge(other);
    }
    return aabb;
  }
  // === Auto-rehash on transform change ===
  /** @internal Auto-update spatial hash when position/rotation/scale changes. */
  _onTransformDirty() {
    if (this._registered && !this._suppressAutoRehash) {
      const world = this._getWorld();
      if (world) world.updatePosition(this);
    }
  }
  // === PhysicsWorld Registration ===
  /** @internal — uses onReady (not onEnterTree) so CollisionShape children are available. */
  onReady() {
    super.onReady();
    this._registerInWorld();
  }
  /**
   * @internal Called by CollisionShape when its shape property changes.
   * Re-inserts this body into the spatial hash with the updated AABB.
   * This handles the common case where shapes are set after super.onReady()
   * already registered the body (with no shapes at that point).
   */
  _onShapeChanged() {
    if (this._registered) {
      const world = this._getWorld();
      if (world) world.updatePosition(this);
    }
  }
  /** @internal */
  onExitTree() {
    if (this._registered) {
      const world = this._getWorld();
      if (world) world.unregister(this);
      this._registered = false;
    }
    super.onExitTree();
  }
  /** Get the PhysicsWorld from the game's plugin. */
  _getWorld() {
    const game = this.gameOrNull;
    if (!game || !_getPhysicsWorldFn) return null;
    return _getPhysicsWorldFn(game);
  }
  /** Called by PhysicsWorld.stepMonitoring() for overlap enter events. Override for self-handling. Default emits bodyEntered signal. */
  onBodyEntered(body) {
    this.bodyEntered.emit(body);
  }
  /** Called by PhysicsWorld.stepMonitoring() for overlap exit events. Override for self-handling. Default emits bodyExited signal. */
  onBodyExited(body) {
    this.bodyExited.emit(body);
  }
  /** Get all bodies currently overlapping this body (requires monitoring = true). */
  getOverlappingBodies() {
    const world = this._getWorld();
    return world ? world.getOverlappingBodies(this) : [];
  }
  onDestroy() {
    this.bodyEntered.disconnectAll();
    this.bodyExited.disconnectAll();
    super.onDestroy();
  }
  /** @internal */
  _poolReset() {
    super._poolReset();
    this.collisionGroup = null;
    this.monitoring = false;
    this._registered = false;
    this._suppressAutoRehash = false;
    this.bodyEntered.disconnectAll();
    this.bodyExited.disconnectAll();
  }
  /** @internal Filter collision by normal direction. Override in StaticCollider for one-way. */
  _shouldSkipCollision(_normal) {
    return false;
  }
  /** @internal Register this body in the PhysicsWorld. Handles auto-install. */
  _registerInWorld() {
    const game = this.game;
    if (!game) return;
    if (!game.hasPlugin("physics") && _physicsPluginFn) {
      console.warn(
        "PhysicsPlugin auto-installed with defaults. For custom gravity/groups, call game.use(PhysicsPlugin({...})) explicitly."
      );
      game.use(_physicsPluginFn());
    }
    const world = this._getWorld();
    if (world) {
      world.register(this);
      this._registered = true;
    }
  }
};
function shapeSupport(shape, transform, direction) {
  const { a, b, c, d, e: tx, f: ty } = transform;
  switch (shape.type) {
    case "circle": {
      const sx = Math.sqrt(a * a + b * b);
      const sy = Math.sqrt(c * c + d * d);
      const effectiveRadius = Math.max(sx, sy) * shape.radius;
      const len = Math.sqrt(direction.x * direction.x + direction.y * direction.y);
      if (len < 1e-10) return new Vec2(tx, ty);
      return new Vec2(
        tx + direction.x / len * effectiveRadius,
        ty + direction.y / len * effectiveRadius
      );
    }
    case "rect": {
      const hw = shape.width / 2;
      const hh = shape.height / 2;
      let bestDot = -Infinity;
      let bestX = 0;
      let bestY = 0;
      for (let sx = -1; sx <= 1; sx += 2) {
        for (let sy = -1; sy <= 1; sy += 2) {
          const lx = sx * hw;
          const ly = sy * hh;
          const wx = a * lx + c * ly + tx;
          const wy = b * lx + d * ly + ty;
          const dot = wx * direction.x + wy * direction.y;
          if (dot > bestDot) {
            bestDot = dot;
            bestX = wx;
            bestY = wy;
          }
        }
      }
      return new Vec2(bestX, bestY);
    }
    case "capsule": {
      const halfSeg = shape.height / 2 - shape.radius;
      const topX = c * -halfSeg + tx;
      const topY = d * -halfSeg + ty;
      const botX = c * halfSeg + tx;
      const botY = d * halfSeg + ty;
      const dotTop = topX * direction.x + topY * direction.y;
      const dotBot = botX * direction.x + botY * direction.y;
      const epX = dotTop >= dotBot ? topX : botX;
      const epY = dotTop >= dotBot ? topY : botY;
      const sx = Math.sqrt(a * a + b * b);
      const sy = Math.sqrt(c * c + d * d);
      const effectiveRadius = Math.max(sx, sy) * shape.radius;
      const len = Math.sqrt(direction.x * direction.x + direction.y * direction.y);
      if (len < 1e-10) return new Vec2(epX, epY);
      return new Vec2(
        epX + direction.x / len * effectiveRadius,
        epY + direction.y / len * effectiveRadius
      );
    }
    case "polygon": {
      let bestDot = -Infinity;
      let bestX = 0;
      let bestY = 0;
      for (const p of shape.points) {
        const wx = a * p.x + c * p.y + tx;
        const wy = b * p.x + d * p.y + ty;
        const dot = wx * direction.x + wy * direction.y;
        if (dot > bestDot) {
          bestDot = dot;
          bestX = wx;
          bestY = wy;
        }
      }
      return new Vec2(bestX, bestY);
    }
  }
}
function computeContactPoint(shapeA, transformA, shapeB, transformB, normal) {
  const supportA = shapeSupport(shapeA, transformA, normal);
  const negNormal = new Vec2(-normal.x, -normal.y);
  const supportB = shapeSupport(shapeB, transformB, negNormal);
  return new Vec2((supportA.x + supportB.x) / 2, (supportA.y + supportB.y) / 2);
}
function matchesQuery(body, options) {
  if (body.isDestroyed) return false;
  if (body.bodyType === "sensor" && !options?.includeSensors) return false;
  if (!options) return true;
  const group = body.collisionGroup;
  if (options.groups && !options.groups.includes(group)) return false;
  if (options.excludeGroups?.includes(group)) return false;
  if (options.tags) {
    for (const tag of options.tags) {
      if (!body.hasTag(tag)) return false;
    }
  }
  if (options.exclude?.includes(body)) return false;
  if (options.filter && !options.filter(body)) return false;
  return true;
}
function rayIntersectShape(origin, direction, maxT, shape, transform) {
  switch (shape.type) {
    case "rect":
      return rayVsRect(origin, direction, maxT, shape.width, shape.height, transform);
    case "circle":
      return rayVsCircle(origin, direction, maxT, shape.radius, transform);
    case "capsule":
      return rayVsCapsule(origin, direction, maxT, shape.radius, shape.height, transform);
    case "polygon":
      return rayVsPolygon(origin, direction, maxT, shape.points, transform);
  }
}
function pointInShape(point, shape, transform) {
  switch (shape.type) {
    case "rect":
      return pointInRect(point, shape.width, shape.height, transform);
    case "circle":
      return pointInCircle(point, shape.radius, transform);
    case "capsule":
      return pointInCapsule(point, shape.radius, shape.height, transform);
    case "polygon":
      return pointInPolygon(point, shape.points, transform);
  }
}
function rayVsRect(origin, direction, maxT, width, height, transform) {
  const inv = transform.inverse();
  const localOriginX = inv.a * origin.x + inv.c * origin.y + inv.e;
  const localOriginY = inv.b * origin.x + inv.d * origin.y + inv.f;
  const localDirX = inv.a * direction.x + inv.c * direction.y;
  const localDirY = inv.b * direction.x + inv.d * direction.y;
  const hw = width / 2;
  const hh = height / 2;
  let tMin = -Infinity;
  let tMax = Infinity;
  let entryAxis = 0;
  let entrySign = 1;
  if (Math.abs(localDirX) < EPSILON) {
    if (localOriginX < -hw || localOriginX > hw) return null;
  } else {
    const invDx = 1 / localDirX;
    let t1 = (-hw - localOriginX) * invDx;
    let t2 = (hw - localOriginX) * invDx;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      entryAxis = 0;
      entrySign = sign;
    }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }
  if (Math.abs(localDirY) < EPSILON) {
    if (localOriginY < -hh || localOriginY > hh) return null;
  } else {
    const invDy = 1 / localDirY;
    let t1 = (-hh - localOriginY) * invDy;
    let t2 = (hh - localOriginY) * invDy;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      entryAxis = 1;
      entrySign = sign;
    }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }
  if (tMin < EPSILON) return null;
  if (tMin > maxT) return null;
  const localNormalX = entryAxis === 0 ? entrySign : 0;
  const localNormalY = entryAxis === 1 ? entrySign : 0;
  const wnx = inv.a * localNormalX + inv.b * localNormalY;
  const wny = inv.c * localNormalX + inv.d * localNormalY;
  const len = Math.sqrt(wnx * wnx + wny * wny);
  if (len < EPSILON) return null;
  return {
    t: tMin,
    normal: new Vec2(wnx / len, wny / len)
  };
}
function rayVsCircle(origin, direction, maxT, radius, transform) {
  const sx = Math.sqrt(transform.a * transform.a + transform.b * transform.b);
  const sy = Math.sqrt(transform.c * transform.c + transform.d * transform.d);
  const effectiveRadius = Math.max(sx, sy) * radius;
  const cx = transform.e;
  const cy = transform.f;
  const ocx = origin.x - cx;
  const ocy = origin.y - cy;
  const a = direction.x * direction.x + direction.y * direction.y;
  const b = 2 * (direction.x * ocx + direction.y * ocy);
  const c = ocx * ocx + ocy * ocy - effectiveRadius * effectiveRadius;
  if (c < -EPSILON) return null;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  const sqrtDisc = Math.sqrt(discriminant);
  const t = (-b - sqrtDisc) / (2 * a);
  if (t < EPSILON || t > maxT) return null;
  const hitX = origin.x + direction.x * t;
  const hitY = origin.y + direction.y * t;
  const nx = hitX - cx;
  const ny = hitY - cy;
  const nLen = Math.sqrt(nx * nx + ny * ny);
  return {
    t,
    normal: nLen > EPSILON ? new Vec2(nx / nLen, ny / nLen) : new Vec2(0, -1)
  };
}
function rayVsCapsule(origin, direction, maxT, radius, height, transform) {
  const inv = transform.inverse();
  const localOx = inv.a * origin.x + inv.c * origin.y + inv.e;
  const localOy = inv.b * origin.x + inv.d * origin.y + inv.f;
  const localDx = inv.a * direction.x + inv.c * direction.y;
  const localDy = inv.b * direction.x + inv.d * direction.y;
  const halfSeg = height / 2 - radius;
  const r = radius;
  let bestT = Infinity;
  let bestLocalNx = 0;
  let bestLocalNy = 0;
  if (Math.abs(localDx) > EPSILON) {
    for (const sign of [-1, 1]) {
      const t = (sign * r - localOx) / localDx;
      if (t >= EPSILON && t <= maxT && t < bestT) {
        const hitY = localOy + localDy * t;
        if (hitY >= -halfSeg && hitY <= halfSeg) {
          bestT = t;
          bestLocalNx = sign;
          bestLocalNy = 0;
        }
      }
    }
  }
  for (const capY of [-halfSeg, halfSeg]) {
    const ocx = localOx;
    const ocy = localOy - capY;
    const a = localDx * localDx + localDy * localDy;
    const b = 2 * (localDx * ocx + localDy * ocy);
    const c = ocx * ocx + ocy * ocy - r * r;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtDisc = Math.sqrt(disc);
      const t = (-b - sqrtDisc) / (2 * a);
      if (t >= EPSILON && t <= maxT && t < bestT) {
        bestT = t;
        const hx = localOx + localDx * t;
        const hy = localOy + localDy * t - capY;
        const hn = Math.sqrt(hx * hx + hy * hy);
        if (hn > EPSILON) {
          bestLocalNx = hx / hn;
          bestLocalNy = hy / hn;
        } else {
          bestLocalNx = 0;
          bestLocalNy = capY < 0 ? -1 : 1;
        }
      }
    }
  }
  if (bestT > maxT) return null;
  const clampedY = Math.max(-halfSeg, Math.min(halfSeg, localOy));
  const distToSpine = Math.sqrt(localOx * localOx + (localOy - clampedY) * (localOy - clampedY));
  if (distToSpine < r - EPSILON) return null;
  const wnx = transform.a * bestLocalNx + transform.c * bestLocalNy;
  const wny = transform.b * bestLocalNx + transform.d * bestLocalNy;
  const len = Math.sqrt(wnx * wnx + wny * wny);
  if (len < EPSILON) return null;
  return {
    t: bestT,
    normal: new Vec2(wnx / len, wny / len)
  };
}
function rayVsPolygon(origin, direction, maxT, points, transform) {
  const { a, b, c, d, e, f } = transform;
  let bestT = Infinity;
  let bestNx = 0;
  let bestNy = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const v1x = a * p1.x + c * p1.y + e;
    const v1y = b * p1.x + d * p1.y + f;
    const v2x = a * p2.x + c * p2.y + e;
    const v2y = b * p2.x + d * p2.y + f;
    const edgeX = v2x - v1x;
    const edgeY = v2y - v1y;
    const denom = direction.x * edgeY - direction.y * edgeX;
    if (Math.abs(denom) < EPSILON) continue;
    const diffX = v1x - origin.x;
    const diffY = v1y - origin.y;
    const t = (diffX * edgeY - diffY * edgeX) / denom;
    const u = (diffX * direction.y - diffY * direction.x) / denom;
    if (t >= EPSILON && t <= maxT && u >= 0 && u <= 1 && t < bestT) {
      bestT = t;
      const edgeLen = Math.sqrt(edgeX * edgeX + edgeY * edgeY);
      if (edgeLen > EPSILON) {
        bestNx = edgeY / edgeLen;
        bestNy = -edgeX / edgeLen;
      }
    }
  }
  if (bestT > maxT) return null;
  if (isPointInConvexPolygon(origin.x, origin.y, points, transform)) return null;
  return {
    t: bestT,
    normal: new Vec2(bestNx, bestNy)
  };
}
function pointInRect(point, width, height, transform) {
  const inv = transform.inverse();
  const lx = inv.a * point.x + inv.c * point.y + inv.e;
  const ly = inv.b * point.x + inv.d * point.y + inv.f;
  return Math.abs(lx) <= width / 2 && Math.abs(ly) <= height / 2;
}
function pointInCircle(point, radius, transform) {
  const sx = Math.sqrt(transform.a * transform.a + transform.b * transform.b);
  const sy = Math.sqrt(transform.c * transform.c + transform.d * transform.d);
  const effectiveRadius = Math.max(sx, sy) * radius;
  const dx = point.x - transform.e;
  const dy = point.y - transform.f;
  return dx * dx + dy * dy <= effectiveRadius * effectiveRadius;
}
function pointInCapsule(point, radius, height, transform) {
  const inv = transform.inverse();
  const lx = inv.a * point.x + inv.c * point.y + inv.e;
  const ly = inv.b * point.x + inv.d * point.y + inv.f;
  const halfSeg = height / 2 - radius;
  const clampedY = Math.max(-halfSeg, Math.min(halfSeg, ly));
  const dx = lx;
  const dy = ly - clampedY;
  return dx * dx + dy * dy <= radius * radius;
}
function pointInPolygon(point, points, transform) {
  return isPointInConvexPolygon(point.x, point.y, points, transform);
}
function isPointInConvexPolygon(px, py, points, transform) {
  const { a, b, c, d, e, f } = transform;
  const n = points.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const v1x = a * p1.x + c * p1.y + e;
    const v1y = b * p1.x + d * p1.y + f;
    const v2x = a * p2.x + c * p2.y + e;
    const v2y = b * p2.x + d * p2.y + f;
    const edgeX = v2x - v1x;
    const edgeY = v2y - v1y;
    const toPointX = px - v1x;
    const toPointY = py - v1y;
    const cross = edgeX * toPointY - edgeY * toPointX;
    if (cross > EPSILON) return false;
  }
  return true;
}
function isTranslationOnly(m) {
  return Math.abs(m.a - 1) <= EPSILON && Math.abs(m.b) <= EPSILON && Math.abs(m.c) <= EPSILON && Math.abs(m.d - 1) <= EPSILON;
}
function flip(result) {
  if (!result) return null;
  return { overlapping: true, normal: result.normal.negate(), depth: result.depth };
}
function testOverlap(shapeA, transformA, shapeB, transformB) {
  const a = shapeA.type;
  const b = shapeB.type;
  const bothAxisAligned = isTranslationOnly(transformA) && isTranslationOnly(transformB);
  if (a === "rect" && b === "rect" && bothAxisAligned) {
    return rectVsRect(
      shapeA,
      transformA.e,
      transformA.f,
      shapeB,
      transformB.e,
      transformB.f
    );
  }
  if (a === "circle" && b === "circle") {
    return circleVsCircle(shapeA, transformA, shapeB, transformB);
  }
  if (a === "rect" && b === "circle" && isTranslationOnly(transformA)) {
    const sxB = Math.sqrt(transformB.a * transformB.a + transformB.b * transformB.b);
    const syB = Math.sqrt(transformB.c * transformB.c + transformB.d * transformB.d);
    const radiusB = Math.max(sxB, syB) * shapeB.radius;
    return rectVsCircle(
      shapeA,
      transformA.e,
      transformA.f,
      radiusB,
      transformB.e,
      transformB.f
    );
  }
  if (a === "circle" && b === "rect" && isTranslationOnly(transformB)) {
    const sxA = Math.sqrt(transformA.a * transformA.a + transformA.b * transformA.b);
    const syA = Math.sqrt(transformA.c * transformA.c + transformA.d * transformA.d);
    const radiusA = Math.max(sxA, syA) * shapeA.radius;
    return flip(
      rectVsCircle(
        shapeB,
        transformB.e,
        transformB.f,
        radiusA,
        transformA.e,
        transformA.f
      )
    );
  }
  return generalSAT(shapeA, transformA, shapeB, transformB);
}
function rectVsRect(a, ax, ay, b, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const overlapX = (a.width + b.width) / 2 - Math.abs(dx);
  const overlapY = (a.height + b.height) / 2 - Math.abs(dy);
  if (overlapX <= 0 || overlapY <= 0) return null;
  if (overlapX < overlapY) {
    return {
      overlapping: true,
      normal: new Vec2(dx >= 0 ? 1 : -1, 0),
      depth: overlapX
    };
  }
  return {
    overlapping: true,
    normal: new Vec2(0, dy >= 0 ? 1 : -1),
    depth: overlapY
  };
}
function circleVsCircle(a, transformA, b, transformB) {
  const ax = transformA.e;
  const ay = transformA.f;
  const bx = transformB.e;
  const by = transformB.f;
  const sxA = Math.sqrt(transformA.a * transformA.a + transformA.b * transformA.b);
  const syA = Math.sqrt(transformA.c * transformA.c + transformA.d * transformA.d);
  const sxB = Math.sqrt(transformB.a * transformB.a + transformB.b * transformB.b);
  const syB = Math.sqrt(transformB.c * transformB.c + transformB.d * transformB.d);
  const radiusA = Math.max(sxA, syA) * a.radius;
  const radiusB = Math.max(sxB, syB) * b.radius;
  const dx = bx - ax;
  const dy = by - ay;
  const distSq = dx * dx + dy * dy;
  const radiiSum = radiusA + radiusB;
  if (distSq >= radiiSum * radiiSum) return null;
  const dist = Math.sqrt(distSq);
  if (dist < EPSILON) {
    return { overlapping: true, normal: new Vec2(0, -1), depth: radiiSum };
  }
  return {
    overlapping: true,
    normal: new Vec2(dx / dist, dy / dist),
    depth: radiiSum - dist
  };
}
function rectVsCircle(rect, rx, ry, radius, cx, cy) {
  const halfW = rect.width / 2;
  const halfH = rect.height / 2;
  const relX = cx - rx;
  const relY = cy - ry;
  const closestX = clamp(relX, -halfW, halfW);
  const closestY = clamp(relY, -halfH, halfH);
  const dx = relX - closestX;
  const dy = relY - closestY;
  const distSq = dx * dx + dy * dy;
  if (distSq >= radius * radius) return null;
  if (distSq < EPSILON) {
    const overlapX = halfW - Math.abs(relX) + radius;
    const overlapY = halfH - Math.abs(relY) + radius;
    if (overlapX < overlapY) {
      return {
        overlapping: true,
        normal: new Vec2(relX >= 0 ? 1 : -1, 0),
        depth: overlapX
      };
    }
    return {
      overlapping: true,
      normal: new Vec2(0, relY >= 0 ? 1 : -1),
      depth: overlapY
    };
  }
  const dist = Math.sqrt(distSq);
  return {
    overlapping: true,
    normal: new Vec2(dx / dist, dy / dist),
    depth: radius - dist
  };
}
function getEffectiveRadius(shape, transform) {
  const sx = Math.sqrt(transform.a * transform.a + transform.b * transform.b);
  const sy = Math.sqrt(transform.c * transform.c + transform.d * transform.d);
  return Math.max(sx, sy) * shape.radius;
}
function getWorldVertices(shape, transform) {
  const { a, b, c, d, e, f } = transform;
  switch (shape.type) {
    case "rect": {
      const hw = shape.width / 2;
      const hh = shape.height / 2;
      return [
        { x: a * -hw + c * -hh + e, y: b * -hw + d * -hh + f },
        { x: a * hw + c * -hh + e, y: b * hw + d * -hh + f },
        { x: a * hw + c * hh + e, y: b * hw + d * hh + f },
        { x: a * -hw + c * hh + e, y: b * -hw + d * hh + f }
      ];
    }
    case "circle":
      return [];
    case "capsule": {
      const halfSeg = shape.height / 2 - shape.radius;
      return [
        { x: c * -halfSeg + e, y: d * -halfSeg + f },
        { x: c * halfSeg + e, y: d * halfSeg + f }
      ];
    }
    case "polygon":
      return shape.points.map((p) => ({
        x: a * p.x + c * p.y + e,
        y: b * p.x + d * p.y + f
      }));
  }
}
function addEdgeNormals(verts, axes) {
  for (let i = 0; i < verts.length; i++) {
    const va = verts[i];
    const vb = verts[(i + 1) % verts.length];
    const edgeX = vb.x - va.x;
    const edgeY = vb.y - va.y;
    const len = Math.sqrt(edgeX * edgeX + edgeY * edgeY);
    if (len > EPSILON) {
      axes.push({ x: -edgeY / len, y: edgeX / len });
    }
  }
}
function addCircleAxes(transform, otherVerts, axes) {
  const cx = transform.e;
  const cy = transform.f;
  for (const v of otherVerts) {
    const dx = v.x - cx;
    const dy = v.y - cy;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len > EPSILON) {
      axes.push({ x: dx / len, y: dy / len });
    }
  }
}
function addCapsuleAxes(transform, endpoints, otherVerts, axes) {
  const bxLen = Math.sqrt(transform.a * transform.a + transform.b * transform.b);
  if (bxLen > EPSILON) {
    axes.push({ x: transform.a / bxLen, y: transform.b / bxLen });
  }
  const byLen = Math.sqrt(transform.c * transform.c + transform.d * transform.d);
  if (byLen > EPSILON) {
    axes.push({ x: transform.c / byLen, y: transform.d / byLen });
  }
  for (const ep of endpoints) {
    for (const v of otherVerts) {
      const dx = v.x - ep.x;
      const dy = v.y - ep.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > EPSILON) {
        axes.push({ x: dx / len, y: dy / len });
      }
    }
  }
}
function closestPointsSegments(p0, p1, q0, q1) {
  const d1x = p1.x - p0.x;
  const d1y = p1.y - p0.y;
  const d2x = q1.x - q0.x;
  const d2y = q1.y - q0.y;
  const rx = p0.x - q0.x;
  const ry = p0.y - q0.y;
  const aa = d1x * d1x + d1y * d1y;
  const ee = d2x * d2x + d2y * d2y;
  const ff = d2x * rx + d2y * ry;
  let s;
  let t;
  if (aa <= EPSILON && ee <= EPSILON) {
    return { a: { x: p0.x, y: p0.y }, b: { x: q0.x, y: q0.y } };
  }
  if (aa <= EPSILON) {
    s = 0;
    t = clamp(ff / ee, 0, 1);
  } else {
    const cc = d1x * rx + d1y * ry;
    if (ee <= EPSILON) {
      t = 0;
      s = clamp(-cc / aa, 0, 1);
    } else {
      const bb = d1x * d2x + d1y * d2y;
      const denom = aa * ee - bb * bb;
      s = denom > EPSILON ? clamp((bb * ff - cc * ee) / denom, 0, 1) : 0;
      t = (bb * s + ff) / ee;
      if (t < 0) {
        t = 0;
        s = clamp(-cc / aa, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((bb - cc) / aa, 0, 1);
      }
    }
  }
  return {
    a: { x: p0.x + s * d1x, y: p0.y + s * d1y },
    b: { x: q0.x + t * d2x, y: q0.y + t * d2y }
  };
}
function projectOntoAxis(shape, transform, verts, axis) {
  switch (shape.type) {
    case "circle": {
      const center = transform.e * axis.x + transform.f * axis.y;
      const r = getEffectiveRadius(shape, transform);
      return { min: center - r, max: center + r };
    }
    case "capsule": {
      let min = Infinity;
      let max = -Infinity;
      for (const v of verts) {
        const d = v.x * axis.x + v.y * axis.y;
        if (d < min) min = d;
        if (d > max) max = d;
      }
      const r = getEffectiveRadius(shape, transform);
      return { min: min - r, max: max + r };
    }
    default: {
      let min = Infinity;
      let max = -Infinity;
      for (const v of verts) {
        const d = v.x * axis.x + v.y * axis.y;
        if (d < min) min = d;
        if (d > max) max = d;
      }
      return { min, max };
    }
  }
}
function getSeparationAxes(shapeA, transformA, vertsA, shapeB, transformB, vertsB) {
  const axes = [];
  switch (shapeA.type) {
    case "rect":
    case "polygon":
      addEdgeNormals(vertsA, axes);
      break;
    case "circle":
      addCircleAxes(transformA, vertsB, axes);
      break;
    case "capsule":
      addCapsuleAxes(transformA, vertsA, vertsB, axes);
      break;
  }
  switch (shapeB.type) {
    case "rect":
    case "polygon":
      addEdgeNormals(vertsB, axes);
      break;
    case "circle":
      addCircleAxes(transformB, vertsA, axes);
      break;
    case "capsule":
      addCapsuleAxes(transformB, vertsB, vertsA, axes);
      break;
  }
  if (shapeA.type === "capsule" && shapeB.type === "capsule") {
    const closest = closestPointsSegments(
      vertsA[0],
      vertsA[1],
      vertsB[0],
      vertsB[1]
    );
    const dx = closest.b.x - closest.a.x;
    const dy = closest.b.y - closest.a.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len > EPSILON) {
      axes.push({ x: dx / len, y: dy / len });
    }
  }
  return axes;
}
function generalSAT(shapeA, transformA, shapeB, transformB) {
  const vertsA = getWorldVertices(shapeA, transformA);
  const vertsB = getWorldVertices(shapeB, transformB);
  const axes = getSeparationAxes(shapeA, transformA, vertsA, shapeB, transformB, vertsB);
  let minDepth = Infinity;
  let minNormalX = 0;
  let minNormalY = 0;
  for (const axis of axes) {
    const projA = projectOntoAxis(shapeA, transformA, vertsA, axis);
    const projB = projectOntoAxis(shapeB, transformB, vertsB, axis);
    const overlap = Math.min(projA.max - projB.min, projB.max - projA.min);
    if (overlap <= 0) return null;
    if (overlap < minDepth) {
      minDepth = overlap;
      minNormalX = axis.x;
      minNormalY = axis.y;
    }
  }
  if (minDepth === Infinity) return null;
  const dx = transformB.e - transformA.e;
  const dy = transformB.f - transformA.f;
  if (dx * minNormalX + dy * minNormalY < 0) {
    minNormalX = -minNormalX;
    minNormalY = -minNormalY;
  }
  return {
    overlapping: true,
    normal: new Vec2(minNormalX, minNormalY),
    depth: minDepth
  };
}
function findTOI(bodyShape, bodyTransform, motion, otherShape, otherTransform, maxIterations = 8) {
  const motionLenSq = motion.x * motion.x + motion.y * motion.y;
  if (motionLenSq < EPSILON * EPSILON) return null;
  const scratch = {
    a: bodyTransform.a,
    b: bodyTransform.b,
    c: bodyTransform.c,
    d: bodyTransform.d,
    e: 0,
    f: 0
  };
  scratch.e = bodyTransform.e + motion.x;
  scratch.f = bodyTransform.f + motion.y;
  const endResult = testOverlap(bodyShape, scratch, otherShape, otherTransform);
  if (!endResult) return null;
  const startResult = testOverlap(bodyShape, bodyTransform, otherShape, otherTransform);
  if (startResult) {
    return { toi: 0, result: startResult };
  }
  let lo = 0;
  let hi = 1;
  let lastOverlap = null;
  for (let i = 0; i < maxIterations; i++) {
    const mid = (lo + hi) / 2;
    scratch.e = bodyTransform.e + motion.x * mid;
    scratch.f = bodyTransform.f + motion.y * mid;
    const midResult = testOverlap(bodyShape, scratch, otherShape, otherTransform);
    if (midResult) {
      hi = mid;
      lastOverlap = midResult;
    } else {
      lo = mid;
    }
  }
  return lastOverlap ? { toi: lo, result: lastOverlap } : null;
}
function sweptAABB(a, aTransform, motion, b, bTransform) {
  const motionLenSq = motion.x * motion.x + motion.y * motion.y;
  if (motionLenSq < EPSILON * EPSILON) return null;
  const ax = aTransform.e;
  const ay = aTransform.f;
  const bx = bTransform.e;
  const by = bTransform.f;
  const dx = bx - ax;
  const dy = by - ay;
  const combinedHalfW = (a.width + b.width) / 2;
  const combinedHalfH = (a.height + b.height) / 2;
  let txEntry;
  let txExit;
  let tyEntry;
  let tyExit;
  if (Math.abs(motion.x) > EPSILON) {
    const xEntry = motion.x > 0 ? dx - combinedHalfW : dx + combinedHalfW;
    const xExit = motion.x > 0 ? dx + combinedHalfW : dx - combinedHalfW;
    txEntry = xEntry / motion.x;
    txExit = xExit / motion.x;
  } else {
    txEntry = Math.abs(dx) < combinedHalfW ? -Infinity : Infinity;
    txExit = Math.abs(dx) < combinedHalfW ? Infinity : -Infinity;
  }
  if (Math.abs(motion.y) > EPSILON) {
    const yEntry = motion.y > 0 ? dy - combinedHalfH : dy + combinedHalfH;
    const yExit = motion.y > 0 ? dy + combinedHalfH : dy - combinedHalfH;
    tyEntry = yEntry / motion.y;
    tyExit = yExit / motion.y;
  } else {
    tyEntry = Math.abs(dy) < combinedHalfH ? -Infinity : Infinity;
    tyExit = Math.abs(dy) < combinedHalfH ? Infinity : -Infinity;
  }
  const tEntry = Math.max(txEntry, tyEntry);
  const tExit = Math.min(txExit, tyExit);
  if (tEntry > tExit || tEntry > 1 || tExit < 0) return null;
  if (tEntry < 0) {
    const overlapX = combinedHalfW - Math.abs(dx);
    const overlapY = combinedHalfH - Math.abs(dy);
    const normal2 = overlapX < overlapY ? new Vec2(dx >= 0 ? 1 : -1, 0) : new Vec2(0, dy >= 0 ? 1 : -1);
    return { toi: 0, normal: normal2 };
  }
  let normal;
  if (txEntry > tyEntry) {
    normal = motion.x > 0 ? new Vec2(1, 0) : new Vec2(-1, 0);
  } else {
    normal = motion.y > 0 ? new Vec2(0, 1) : new Vec2(0, -1);
  }
  return { toi: tEntry, normal };
}
var SpatialHash = class {
  /** Cell size in pixels. */
  cellSize;
  /** Map from cell key to set of items in that cell. */
  cells = /* @__PURE__ */ new Map();
  /** Reverse lookup: item → set of cell keys it occupies. */
  itemToCells = /* @__PURE__ */ new Map();
  /** Internal numeric IDs for pair deduplication. */
  itemIds = /* @__PURE__ */ new Map();
  nextId = 0;
  constructor(cellSize = 64) {
    this.cellSize = cellSize;
  }
  /** Insert an item into the grid at the given world AABB. */
  insert(item, aabb) {
    const cellKeys = /* @__PURE__ */ new Set();
    const minCX = Math.floor(aabb.min.x / this.cellSize);
    const minCY = Math.floor(aabb.min.y / this.cellSize);
    const maxCX = Math.floor(aabb.max.x / this.cellSize);
    const maxCY = Math.floor(aabb.max.y / this.cellSize);
    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cy = minCY; cy <= maxCY; cy++) {
        const key = this.cellKey(cx, cy);
        cellKeys.add(key);
        let cell = this.cells.get(key);
        if (!cell) {
          cell = /* @__PURE__ */ new Set();
          this.cells.set(key, cell);
        }
        cell.add(item);
      }
    }
    this.itemToCells.set(item, cellKeys);
    if (!this.itemIds.has(item)) {
      this.itemIds.set(item, this.nextId++);
    }
  }
  /** Remove an item from all cells. */
  remove(item) {
    const cellKeys = this.itemToCells.get(item);
    if (!cellKeys) return;
    for (const key of cellKeys) {
      const cell = this.cells.get(key);
      if (cell) {
        cell.delete(item);
        if (cell.size === 0) {
          this.cells.delete(key);
        }
      }
    }
    this.itemToCells.delete(item);
    this.itemIds.delete(item);
  }
  /**
   * Update an item's position in the grid.
   * Only re-hashes if the AABB actually changed cells.
   */
  update(item, aabb) {
    const oldCellKeys = this.itemToCells.get(item);
    if (!oldCellKeys) {
      this.insert(item, aabb);
      return;
    }
    const newCellKeys = /* @__PURE__ */ new Set();
    const minCX = Math.floor(aabb.min.x / this.cellSize);
    const minCY = Math.floor(aabb.min.y / this.cellSize);
    const maxCX = Math.floor(aabb.max.x / this.cellSize);
    const maxCY = Math.floor(aabb.max.y / this.cellSize);
    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cy = minCY; cy <= maxCY; cy++) {
        newCellKeys.add(this.cellKey(cx, cy));
      }
    }
    if (this.setsEqual(oldCellKeys, newCellKeys)) return;
    for (const key of oldCellKeys) {
      if (!newCellKeys.has(key)) {
        const cell = this.cells.get(key);
        if (cell) {
          cell.delete(item);
          if (cell.size === 0) {
            this.cells.delete(key);
          }
        }
      }
    }
    for (const key of newCellKeys) {
      if (!oldCellKeys.has(key)) {
        let cell = this.cells.get(key);
        if (!cell) {
          cell = /* @__PURE__ */ new Set();
          this.cells.set(key, cell);
        }
        cell.add(item);
      }
    }
    this.itemToCells.set(item, newCellKeys);
  }
  /** Query all items that might overlap the given AABB. */
  query(aabb) {
    return this.queryRect(aabb.min.x, aabb.min.y, aabb.max.x, aabb.max.y);
  }
  /** Query all items that might overlap the given rect (scalar coords, avoids AABB allocation). */
  queryRect(minX, minY, maxX, maxY) {
    const result = /* @__PURE__ */ new Set();
    const minCX = Math.floor(minX / this.cellSize);
    const minCY = Math.floor(minY / this.cellSize);
    const maxCX = Math.floor(maxX / this.cellSize);
    const maxCY = Math.floor(maxY / this.cellSize);
    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cy = minCY; cy <= maxCY; cy++) {
        const key = this.cellKey(cx, cy);
        const cell = this.cells.get(key);
        if (cell) {
          for (const item of cell) {
            result.add(item);
          }
        }
      }
    }
    return result;
  }
  /**
   * Query all unique pairs of items that share a cell.
   * Deduplicates using numeric pair keys.
   */
  queryPairs() {
    const seen = /* @__PURE__ */ new Set();
    const pairs = [];
    const maxId = this.nextId;
    for (const cell of this.cells.values()) {
      if (cell.size < 2) continue;
      const items = Array.from(cell);
      for (let i = 0; i < items.length; i++) {
        const a = items[i];
        const idA = this.itemIds.get(a);
        for (let j = i + 1; j < items.length; j++) {
          const b = items[j];
          const idB = this.itemIds.get(b);
          const lo = idA < idB ? idA : idB;
          const hi = idA < idB ? idB : idA;
          const pairKey = lo * maxId + hi;
          if (!seen.has(pairKey)) {
            seen.add(pairKey);
            pairs.push([a, b]);
          }
        }
      }
    }
    return pairs;
  }
  /** Remove all items from the grid. */
  clear() {
    this.cells.clear();
    this.itemToCells.clear();
    this.itemIds.clear();
    this.nextId = 0;
  }
  /** Number of items in the grid. */
  get count() {
    return this.itemToCells.size;
  }
  /** Hash a cell coordinate pair to a single number (Cantor pairing). */
  cellKey(cx, cy) {
    const a = cx >= 0 ? 2 * cx : -2 * cx - 1;
    const b = cy >= 0 ? 2 * cy : -2 * cy - 1;
    return (a + b) * (a + b + 1) / 2 + b;
  }
  /** Check if two sets contain the same elements. */
  setsEqual(a, b) {
    if (a.size !== b.size) return false;
    for (const key of a) {
      if (!b.has(key)) return false;
    }
    return true;
  }
};
function findShapePairTOI(bodyShape, bodyTransform, motion, otherShape, otherTransform) {
  if (bodyShape.type === "rect" && otherShape.type === "rect" && bodyTransform.isTranslationOnly() && otherTransform.isTranslationOnly()) {
    const result2 = sweptAABB(
      bodyShape,
      bodyTransform,
      motion,
      otherShape,
      otherTransform
    );
    if (!result2) return null;
    const normal2 = result2.normal.negate();
    const hitTransform = {
      a: bodyTransform.a,
      b: bodyTransform.b,
      c: bodyTransform.c,
      d: bodyTransform.d,
      e: bodyTransform.e + motion.x * result2.toi,
      f: bodyTransform.f + motion.y * result2.toi
    };
    const satResult = testOverlap(bodyShape, hitTransform, otherShape, otherTransform);
    return { toi: result2.toi, normal: normal2, depth: satResult?.depth ?? 0 };
  }
  const result = findTOI(bodyShape, bodyTransform, motion, otherShape, otherTransform);
  if (!result) return null;
  const normal = result.result.normal.negate();
  return { toi: result.toi, normal, depth: result.result.depth };
}
var PhysicsWorld = class {
  /** World gravity vector. Default: (0, 800). */
  gravity;
  /** Compiled collision groups. */
  groups;
  /** Spatial hash for broad-phase queries. */
  hash;
  /** Current overlaps for bodies with monitoring = true (enter/exit tracking). */
  monitoredOverlaps = /* @__PURE__ */ new Map();
  /** Group-to-bodies index for efficient queries. */
  groupIndex = /* @__PURE__ */ new Map();
  /** Registered onOverlap() callbacks. */
  overlapRegistrations = [];
  /** Registered onContact() callbacks. */
  contactRegistrations = [];
  /** @internal Scratch set reused per monitored body per frame. */
  _scratchOverlapSet = /* @__PURE__ */ new Set();
  /** @internal Scratch map reused per overlap registration per frame. */
  _scratchOverlapMap = /* @__PURE__ */ new Map();
  /** Signal connections for actor collided signals (for onContact dispatching). */
  contactConnections = /* @__PURE__ */ new Map();
  constructor(config) {
    this.gravity = config?.gravity ?? new Vec2(0, 800);
    this.groups = config?.groups ?? new CollisionGroups({
      default: { collidesWith: ["default"] }
    });
    this.hash = new SpatialHash(config?.cellSize ?? 64);
  }
  // === Body Registration ===
  /** Register a body in the spatial hash. Validates collision group and solid. */
  register(body) {
    if (body.collisionGroup === null) {
      throw new Error(
        `${body.name || body.constructor.name} must set collisionGroup before entering the scene tree. Add 'override collisionGroup = "myGroup"' to your class.`
      );
    }
    if (body.bodyType === "actor" && body.solid === null) {
      throw new Error(
        `${body.name || body.constructor.name} (Actor) must set solid = true or false. Set true if other actors should collide with it, or false to pass through.`
      );
    }
    this.groups.validate(body.collisionGroup);
    const aabb = body.getWorldAABB();
    if (aabb) {
      this.hash.insert(body, aabb);
    }
    for (const reg of this.overlapRegistrations) {
      if (body.collisionGroup === reg.groupA || body.collisionGroup === reg.groupB) {
        body.monitoring = true;
        break;
      }
    }
    if (body.monitoring) {
      this.monitoredOverlaps.set(body, /* @__PURE__ */ new Set());
    }
    let group = this.groupIndex.get(body.collisionGroup);
    if (!group) {
      group = /* @__PURE__ */ new Set();
      this.groupIndex.set(body.collisionGroup, group);
    }
    group.add(body);
    if (body.bodyType === "actor") {
      const collided = body.collided;
      if (collided) {
        const conn = collided.connect((info) => {
          for (const reg of this.contactRegistrations) {
            if (body.collisionGroup === reg.groupA && info.collider.collisionGroup === reg.groupB) {
              reg.callback(body, info.collider, info);
            } else if (body.collisionGroup === reg.groupB && info.collider.collisionGroup === reg.groupA) {
              const flipped = {
                ...info,
                normal: new Vec2(-info.normal.x, -info.normal.y),
                collider: body
              };
              reg.callback(info.collider, body, flipped);
            }
          }
        });
        this.contactConnections.set(body, conn);
      }
    }
  }
  /** Remove a body from the spatial hash. Cleans up overlaps and group index. */
  unregister(body) {
    this.hash.remove(body);
    this.monitoredOverlaps.delete(body);
    for (const [monitor, overlaps] of this.monitoredOverlaps) {
      if (overlaps.delete(body)) {
        monitor.onBodyExited(body);
      }
    }
    if (body.collisionGroup !== null) {
      const group = this.groupIndex.get(body.collisionGroup);
      if (group) {
        group.delete(body);
        if (group.size === 0) {
          this.groupIndex.delete(body.collisionGroup);
        }
      }
    }
    for (const reg of this.overlapRegistrations) {
      const toDelete = [];
      for (const [key, [a, b]] of reg.overlaps) {
        if (a === body || b === body) {
          toDelete.push(key);
        }
      }
      for (const key of toDelete) {
        const pair = reg.overlaps.get(key);
        reg.overlaps.delete(key);
        if (reg.onExit && pair) {
          reg.onExit(pair[0], pair[1]);
        }
      }
    }
    const conn = this.contactConnections.get(body);
    if (conn) {
      conn.disconnect();
      this.contactConnections.delete(body);
    }
  }
  /** Update a body's position in the spatial hash. Called after move(). */
  updatePosition(body) {
    const aabb = body.getWorldAABB();
    if (aabb) {
      this.hash.update(body, aabb);
    }
  }
  // === Collision Queries ===
  /**
   * Cast a body along a motion vector. Returns the first collision, or null.
   * This is the core query used by Actor.moveAndCollide().
   *
   * Algorithm:
   * 1. Compute swept AABB (body AABB expanded along motion)
   * 2. Broad phase: query spatial hash with swept AABB
   * 3. Filter by collision groups
   * 4. For each candidate, iterate all shape pairs to find earliest TOI
   * 5. Build CollisionInfo with travel, remainder, contact point
   */
  castMotion(body, motion, bodyOffset) {
    return this._castMotionScalar(body, motion.x, motion.y, bodyOffset?.x ?? 0, bodyOffset?.y ?? 0);
  }
  /**
   * Test if a body overlaps anything at its current position.
   * Used for sensor detection and post-separation validation.
   */
  testOverlap(body) {
    const bodyAABB = body.getWorldAABB();
    if (!bodyAABB) return [];
    const candidates = this.hash.query(bodyAABB);
    candidates.delete(body);
    const overlapping = [];
    const bodyShapes = body.getShapeTransforms();
    if (bodyShapes.length === 0) return [];
    for (const candidate of candidates) {
      if (!this.groups.shouldCollide(
        body.collisionGroup,
        candidate.collisionGroup
      )) {
        continue;
      }
      const candidateShapes = candidate.getShapeTransforms();
      let found = false;
      for (const bs of bodyShapes) {
        if (found) break;
        for (const cs of candidateShapes) {
          if (testOverlap(bs.shape, bs.transform, cs.shape, cs.transform)) {
            overlapping.push(candidate);
            found = true;
            break;
          }
        }
      }
    }
    return overlapping;
  }
  // === Overlap Detection (Monitoring) ===
  /**
   * Run the global overlap detection pass for all monitored bodies.
   * Called by PhysicsPlugin after each fixedUpdate via the postFixedUpdate hook.
   */
  stepMonitoring() {
    this._stepBodyMonitoring();
    this._stepOverlapCallbacks();
  }
  /** @deprecated Use stepMonitoring() instead. Kept for backward compatibility. */
  stepSensors() {
    this.stepMonitoring();
  }
  /**
   * Per-body monitoring: fire bodyEntered/bodyExited for bodies with monitoring = true.
   */
  _stepBodyMonitoring() {
    const toClean = [];
    for (const [monitor] of this.monitoredOverlaps) {
      if (!monitor.monitoring) {
        toClean.push(monitor);
      }
    }
    for (const monitor of toClean) {
      const overlaps = this.monitoredOverlaps.get(monitor);
      if (overlaps) {
        for (const body of overlaps) {
          monitor.onBodyExited(body);
        }
      }
      this.monitoredOverlaps.delete(monitor);
    }
    for (const bodies of this.groupIndex.values()) {
      for (const body of bodies) {
        if (body.monitoring && !this.monitoredOverlaps.has(body)) {
          this.monitoredOverlaps.set(body, /* @__PURE__ */ new Set());
        }
      }
    }
    for (const [monitor, prevOverlaps] of this.monitoredOverlaps) {
      if (!monitor.monitoring) continue;
      const bodyAABB = monitor.getWorldAABB();
      if (!bodyAABB) continue;
      const candidates = this.hash.query(bodyAABB);
      candidates.delete(monitor);
      const scratch = this._scratchOverlapSet;
      scratch.clear();
      const monitorShapes = monitor.getShapeTransforms();
      for (const candidate of candidates) {
        if (!this.groups.shouldCollide(
          monitor.collisionGroup,
          candidate.collisionGroup
        )) {
          continue;
        }
        const candidateShapes = candidate.getShapeTransforms();
        let overlaps = false;
        for (const ss of monitorShapes) {
          if (overlaps) break;
          for (const cs of candidateShapes) {
            if (testOverlap(ss.shape, ss.transform, cs.shape, cs.transform)) {
              overlaps = true;
              break;
            }
          }
        }
        if (overlaps) {
          scratch.add(candidate);
        }
      }
      for (const body of scratch) {
        if (!prevOverlaps.has(body)) {
          monitor.onBodyEntered(body);
          const game = monitor.gameOrNull;
          if (game?.debug) {
            game.debugLog.write(
              {
                category: "physics",
                message: `${monitor.constructor.name}#${monitor.id} bodyEntered ${body.constructor.name}#${body.id}`
              },
              game.fixedFrame,
              game.elapsed
            );
          }
        }
      }
      for (const body of prevOverlaps) {
        if (!scratch.has(body)) {
          monitor.onBodyExited(body);
          const game = monitor.gameOrNull;
          if (game?.debug) {
            game.debugLog.write(
              {
                category: "physics",
                message: `${monitor.constructor.name}#${monitor.id} bodyExited ${body.constructor.name}#${body.id}`
              },
              game.fixedFrame,
              game.elapsed
            );
          }
        }
      }
      prevOverlaps.clear();
      for (const body of scratch) {
        prevOverlaps.add(body);
      }
    }
  }
  /**
   * Process onOverlap() callbacks.
   */
  _stepOverlapCallbacks() {
    for (const reg of this.overlapRegistrations) {
      const bodiesA = this.groupIndex.get(reg.groupA);
      const bodiesB = this.groupIndex.get(reg.groupB);
      if (!bodiesA || !bodiesB) continue;
      const scratch = this._scratchOverlapMap;
      scratch.clear();
      for (const a of bodiesA) {
        const aAABB = a.getWorldAABB();
        if (!aAABB) continue;
        const aShapes = a.getShapeTransforms();
        if (aShapes.length === 0) continue;
        for (const b of bodiesB) {
          if (a === b) continue;
          const bAABB = b.getWorldAABB();
          if (!bAABB) continue;
          if (!aAABB.overlaps(bAABB)) continue;
          const bShapes = b.getShapeTransforms();
          if (bShapes.length === 0) continue;
          let overlaps = false;
          for (const as of aShapes) {
            if (overlaps) break;
            for (const bs of bShapes) {
              if (testOverlap(as.shape, as.transform, bs.shape, bs.transform)) {
                overlaps = true;
                break;
              }
            }
          }
          if (overlaps) {
            const key = `${a.id}:${b.id}`;
            scratch.set(key, [a, b]);
            if (!reg.overlaps.has(key)) {
              reg.onEnter(a, b);
            }
          }
        }
      }
      if (reg.onExit) {
        for (const [key, [a, b]] of reg.overlaps) {
          if (!scratch.has(key)) {
            reg.onExit(a, b);
          }
        }
      }
      reg.overlaps.clear();
      for (const [key, pair] of scratch) {
        reg.overlaps.set(key, pair);
      }
    }
  }
  // === onOverlap API ===
  /**
   * Register a callback that fires when bodies in groupA first overlap bodies in groupB.
   * Built on top of the monitoring system — automatically enables monitoring on target bodies.
   * Returns a dispose function.
   */
  onOverlap(groupA, groupB, onEnter, onExit) {
    const entry = {
      groupA,
      groupB,
      onEnter,
      onExit,
      overlaps: /* @__PURE__ */ new Map()
    };
    this.overlapRegistrations.push(entry);
    for (const groupName of [groupA, groupB]) {
      const bodies = this.groupIndex.get(groupName);
      if (bodies) {
        for (const body of bodies) {
          if (!body.monitoring) {
            body.monitoring = true;
          }
          if (!this.monitoredOverlaps.has(body)) {
            this.monitoredOverlaps.set(body, /* @__PURE__ */ new Set());
          }
        }
      }
    }
    return () => {
      const idx = this.overlapRegistrations.indexOf(entry);
      if (idx !== -1) {
        this.overlapRegistrations.splice(idx, 1);
      }
    };
  }
  // === onContact API ===
  /**
   * Register a callback that fires when bodies in groupA physically collide
   * with bodies in groupB during move(). Provides collision info (normal, etc).
   * Returns a dispose function.
   */
  onContact(groupA, groupB, callback) {
    const entry = { groupA, groupB, callback };
    this.contactRegistrations.push(entry);
    return () => {
      const idx = this.contactRegistrations.indexOf(entry);
      if (idx !== -1) {
        this.contactRegistrations.splice(idx, 1);
      }
    };
  }
  // === Overlap Queries ===
  /** Get bodies currently overlapping a monitored body (excludes sensors). */
  getOverlappingBodies(body) {
    const overlaps = this.monitoredOverlaps.get(body);
    if (!overlaps) return [];
    return Array.from(overlaps).filter((b) => b.bodyType !== "sensor");
  }
  /** Get sensors currently overlapping a monitored body. */
  getOverlappingSensors(body) {
    const overlaps = this.monitoredOverlaps.get(body);
    if (!overlaps) return [];
    return Array.from(overlaps).filter((b) => b.bodyType === "sensor");
  }
  // === Scene Query API ===
  /**
   * Cast a ray and return the first hit, or null.
   * Direction is automatically normalized.
   */
  raycast(origin, direction, maxDistance = 1e4, options) {
    const hits = this._raycastInternal(origin, direction, maxDistance, options, true);
    return hits[0] ?? null;
  }
  /**
   * Cast a ray and return ALL hits, sorted by distance (nearest first).
   * Direction is automatically normalized.
   */
  raycastAll(origin, direction, maxDistance = 1e4, options) {
    return this._raycastInternal(origin, direction, maxDistance, options, false);
  }
  /**
   * Find all bodies containing a world-space point.
   */
  queryPoint(point, options) {
    const tiny = new AABB(
      new Vec2(point.x - 0.5, point.y - 0.5),
      new Vec2(point.x + 0.5, point.y + 0.5)
    );
    const candidates = this.hash.query(tiny);
    const results = [];
    for (const body of candidates) {
      if (!matchesQuery(body, options)) continue;
      if (options?.maxResults && results.length >= options.maxResults) break;
      const shapes = body.getShapeTransforms();
      for (const { shape, transform } of shapes) {
        if (pointInShape(point, shape, transform)) {
          results.push(body);
          break;
        }
      }
    }
    return results;
  }
  /**
   * Find all bodies overlapping an axis-aligned rectangle.
   */
  queryRect(aabb, options) {
    const candidates = this.hash.query(aabb);
    const results = [];
    const queryShape = {
      type: "rect",
      width: aabb.max.x - aabb.min.x,
      height: aabb.max.y - aabb.min.y
    };
    const queryTransform = Matrix2D.translate(
      (aabb.min.x + aabb.max.x) / 2,
      (aabb.min.y + aabb.max.y) / 2
    );
    for (const body of candidates) {
      if (!matchesQuery(body, options)) continue;
      if (options?.maxResults && results.length >= options.maxResults) break;
      const shapes = body.getShapeTransforms();
      for (const { shape, transform } of shapes) {
        if (testOverlap(queryShape, queryTransform, shape, transform)) {
          results.push(body);
          break;
        }
      }
    }
    return results;
  }
  /**
   * Find all bodies overlapping a circle.
   */
  queryCircle(center, radius, options) {
    const queryAABB = new AABB(
      new Vec2(center.x - radius, center.y - radius),
      new Vec2(center.x + radius, center.y + radius)
    );
    const candidates = this.hash.query(queryAABB);
    const results = [];
    const queryShape = { type: "circle", radius };
    const queryTransform = Matrix2D.translate(center.x, center.y);
    for (const body of candidates) {
      if (!matchesQuery(body, options)) continue;
      if (options?.maxResults && results.length >= options.maxResults) break;
      const shapes = body.getShapeTransforms();
      for (const { shape, transform } of shapes) {
        if (testOverlap(queryShape, queryTransform, shape, transform)) {
          results.push(body);
          break;
        }
      }
    }
    return results;
  }
  /**
   * Find all bodies overlapping an arbitrary shape at a given transform.
   */
  queryShape(shape, transform, options) {
    const queryAABB = shapeAABB(shape, transform);
    const candidates = this.hash.query(queryAABB);
    const results = [];
    for (const body of candidates) {
      if (!matchesQuery(body, options)) continue;
      if (options?.maxResults && results.length >= options.maxResults) break;
      const shapes = body.getShapeTransforms();
      for (const { shape: bodyShape, transform: bodyTransform } of shapes) {
        if (testOverlap(shape, transform, bodyShape, bodyTransform)) {
          results.push(body);
          break;
        }
      }
    }
    return results;
  }
  /**
   * Sweep a shape along a motion vector. Returns the first hit, or null.
   * Like castMotion() but doesn't require a registered body.
   */
  shapeCast(shape, transform, motion, options) {
    const queryAABB = shapeAABB(shape, transform);
    const sweptMin = new Vec2(
      Math.min(queryAABB.min.x, queryAABB.min.x + motion.x),
      Math.min(queryAABB.min.y, queryAABB.min.y + motion.y)
    );
    const sweptMax = new Vec2(
      Math.max(queryAABB.max.x, queryAABB.max.x + motion.x),
      Math.max(queryAABB.max.y, queryAABB.max.y + motion.y)
    );
    const sweptRegion = new AABB(sweptMin, sweptMax);
    const candidates = this.hash.query(sweptRegion);
    let bestTOI = Infinity;
    let bestNormal = null;
    let bestDepth = 0;
    let bestCollider = null;
    let bestColliderShapeData = null;
    for (const candidate of candidates) {
      if (!matchesQuery(candidate, options)) continue;
      const candidateShapes = candidate.getShapeTransforms();
      for (const candidateShapeInfo of candidateShapes) {
        const hit = findShapePairTOI(
          shape,
          transform,
          motion,
          candidateShapeInfo.shape,
          candidateShapeInfo.transform
        );
        if (hit && hit.toi < bestTOI) {
          bestTOI = hit.toi;
          bestNormal = hit.normal;
          bestDepth = hit.depth;
          bestCollider = candidate;
          bestColliderShapeData = candidateShapeInfo;
        }
      }
    }
    if (!bestCollider || !bestNormal || !bestColliderShapeData) return null;
    const travel = new Vec2(motion.x * bestTOI, motion.y * bestTOI);
    const remainder = new Vec2(motion.x - travel.x, motion.y - travel.y);
    const colliderShapes = bestCollider.getShapes();
    const matchedShape = bestColliderShapeData.shape;
    const colliderShapeNode = colliderShapes.find((s) => s.shape === matchedShape);
    if (!colliderShapeNode) return null;
    const bodyTransformAtHit = this._translateTransform(transform, travel);
    const point = computeContactPoint(
      shape,
      bodyTransformAtHit,
      bestColliderShapeData.shape,
      bestColliderShapeData.transform,
      bestNormal
    );
    return {
      collider: bestCollider,
      colliderShape: colliderShapeNode,
      normal: bestNormal,
      depth: bestDepth,
      point,
      travel,
      remainder
    };
  }
  /** Internal raycast implementation shared by raycast() and raycastAll(). */
  _raycastInternal(origin, direction, maxDistance, options, firstOnly) {
    const len = Math.sqrt(direction.x * direction.x + direction.y * direction.y);
    if (len < 1e-10) return [];
    const dirX = direction.x / len;
    const dirY = direction.y / len;
    const normalizedDir = new Vec2(dirX, dirY);
    const endX = origin.x + dirX * maxDistance;
    const endY = origin.y + dirY * maxDistance;
    const rayAABB = new AABB(
      new Vec2(Math.min(origin.x, endX) - 1, Math.min(origin.y, endY) - 1),
      new Vec2(Math.max(origin.x, endX) + 1, Math.max(origin.y, endY) + 1)
    );
    const candidates = this.hash.query(rayAABB);
    const hits = [];
    for (const body of candidates) {
      if (!matchesQuery(body, options)) continue;
      const bodyAABB = body.getWorldAABB();
      if (!bodyAABB) continue;
      if (!rayAABB.overlaps(bodyAABB)) continue;
      const shapes = body.getShapeTransforms();
      const shapeNodes = body.getShapes();
      for (let i = 0; i < shapes.length; i++) {
        const shapeEntry = shapes[i];
        const result = rayIntersectShape(
          origin,
          normalizedDir,
          maxDistance,
          shapeEntry.shape,
          shapeEntry.transform
        );
        if (result) {
          const hitPoint = new Vec2(origin.x + dirX * result.t, origin.y + dirY * result.t);
          hits.push({
            collider: body,
            colliderShape: shapeNodes[i],
            point: hitPoint,
            normal: result.normal,
            distance: result.t
          });
        }
      }
    }
    hits.sort((a, b) => a.distance - b.distance);
    if (firstOnly && hits.length > 1) {
      return [hits[0]];
    }
    return hits;
  }
  // === Internal: Dynamic Monitoring Toggle ===
  /**
   * @internal Called when a body's monitoring state might have changed.
   * Ensures the body is tracked/untracked in monitoredOverlaps accordingly.
   */
  ensureMonitoringState(body) {
    if (body.monitoring && !this.monitoredOverlaps.has(body)) {
      this.monitoredOverlaps.set(body, /* @__PURE__ */ new Set());
    }
  }
  // === Private Helpers ===
  /** Delegate to the standalone findShapePairTOI function. */
  _findShapePairTOI(bodyShape, bodyTransform, motion, otherShape, otherTransform) {
    return findShapePairTOI(bodyShape, bodyTransform, motion, otherShape, otherTransform);
  }
  /** Create a new transform translated by a delta vector. */
  _translateTransform(transform, delta) {
    return new Matrix2D(
      transform.a,
      transform.b,
      transform.c,
      transform.d,
      transform.e + delta.x,
      transform.f + delta.y
    );
  }
  /** Create a new transform translated by scalar dx, dy. */
  _translateTransformScalar(transform, dx, dy) {
    return new Matrix2D(
      transform.a,
      transform.b,
      transform.c,
      transform.d,
      transform.e + dx,
      transform.f + dy
    );
  }
  /**
   * @internal Scalar version of castMotion — avoids Vec2/AABB allocations in hot path.
   * Used by Actor.move() for slide loop iterations.
   */
  _castMotionScalar(body, motionX, motionY, offsetX = 0, offsetY = 0) {
    const bodyAABB = body.getWorldAABB();
    if (!bodyAABB) return null;
    let bodyShapes = body.getShapeTransforms();
    if (bodyShapes.length === 0) return null;
    const hasOffset = offsetX !== 0 || offsetY !== 0;
    let bodyMinX = bodyAABB.min.x;
    let bodyMinY = bodyAABB.min.y;
    let bodyMaxX = bodyAABB.max.x;
    let bodyMaxY = bodyAABB.max.y;
    if (hasOffset) {
      bodyMinX += offsetX;
      bodyMinY += offsetY;
      bodyMaxX += offsetX;
      bodyMaxY += offsetY;
      bodyShapes = bodyShapes.map((s) => ({
        shape: s.shape,
        transform: this._translateTransformScalar(s.transform, offsetX, offsetY)
      }));
    }
    const sweptMinX = Math.min(bodyMinX, bodyMinX + motionX);
    const sweptMinY = Math.min(bodyMinY, bodyMinY + motionY);
    const sweptMaxX = Math.max(bodyMaxX, bodyMaxX + motionX);
    const sweptMaxY = Math.max(bodyMaxY, bodyMaxY + motionY);
    const candidates = this.hash.queryRect(sweptMinX, sweptMinY, sweptMaxX, sweptMaxY);
    candidates.delete(body);
    const motion = new Vec2(motionX, motionY);
    let bestTOI = Infinity;
    let bestNormal = null;
    let bestDepth = 0;
    let bestCollider = null;
    let bestBodyShapeData = null;
    let bestColliderShapeData = null;
    for (const candidate of candidates) {
      if (!this.groups.shouldCollide(
        body.collisionGroup,
        candidate.collisionGroup
      )) {
        continue;
      }
      if (candidate.bodyType === "sensor") continue;
      if (candidate.bodyType === "actor" && !candidate.solid) continue;
      const candidateShapes = candidate.getShapeTransforms();
      for (const bodyShapeInfo of bodyShapes) {
        for (const candidateShapeInfo of candidateShapes) {
          const hit = this._findShapePairTOI(
            bodyShapeInfo.shape,
            bodyShapeInfo.transform,
            motion,
            candidateShapeInfo.shape,
            candidateShapeInfo.transform
          );
          if (hit && hit.toi < bestTOI) {
            if (candidate._shouldSkipCollision(hit.normal)) continue;
            bestTOI = hit.toi;
            bestNormal = hit.normal;
            bestDepth = hit.depth;
            bestCollider = candidate;
            bestBodyShapeData = bodyShapeInfo;
            bestColliderShapeData = candidateShapeInfo;
          }
        }
      }
    }
    if (!bestCollider || !bestNormal || !bestBodyShapeData || !bestColliderShapeData) {
      return null;
    }
    const travel = new Vec2(motionX * bestTOI, motionY * bestTOI);
    const remainder = new Vec2(motionX - travel.x, motionY - travel.y);
    const colliderShapes = bestCollider.getShapes();
    const matchedShape = bestColliderShapeData.shape;
    const colliderShapeNode = colliderShapes.find((s) => s.shape === matchedShape);
    if (!colliderShapeNode) return null;
    const bodyTransformAtHit = this._translateTransformScalar(
      bestBodyShapeData.transform,
      travel.x,
      travel.y
    );
    const point = computeContactPoint(
      bestBodyShapeData.shape,
      bodyTransformAtHit,
      bestColliderShapeData.shape,
      bestColliderShapeData.transform,
      bestNormal
    );
    return {
      collider: bestCollider,
      colliderShape: colliderShapeNode,
      normal: bestNormal,
      depth: bestDepth,
      point,
      travel,
      remainder
    };
  }
};
var worldMap = /* @__PURE__ */ new WeakMap();
function getPhysicsWorld(game) {
  return worldMap.get(game) ?? null;
}
function PhysicsPlugin(config = {}) {
  return definePlugin({
    name: "physics",
    install(game) {
      const gravity = config.gravity ?? new Vec2(0, 800);
      const groups = new CollisionGroups(
        config.collisionGroups ?? {
          default: { collidesWith: ["default"] }
        }
      );
      const world = new PhysicsWorld({ gravity, groups, cellSize: config.cellSize });
      worldMap.set(game, world);
      game.postFixedUpdate.connect(() => {
        world.stepMonitoring();
      });
    }
  });
}
_registerPhysicsAccessors(
  getPhysicsWorld,
  (config) => PhysicsPlugin(config)
);
Object.defineProperty(Game.prototype, "physics", {
  get() {
    const world = getPhysicsWorld(this);
    if (!world) {
      throw new Error(
        "PhysicsPlugin not installed. Call game.use(PhysicsPlugin({...})) before accessing game.physics."
      );
    }
    return world;
  },
  configurable: true
});
var StaticCollider = class extends CollisionObject {
  bodyType = "static";
  /**
   * Velocity for moving platforms.
   * Actors standing on this collider inherit this velocity via platform carry.
   * StaticColliders don't move via physics — position them manually or via code.
   * Default: Vec2.ZERO (truly static).
   */
  constantVelocity = new Vec2(0, 0);
  /**
   * Whether this collider acts as one-way (e.g., jump-through platforms).
   * When true, only collisions from above (in the direction of oneWayDirection)
   * are resolved. The actor can pass through from below.
   */
  oneWay = false;
  /**
   * The "up" direction for one-way detection.
   * Only relevant when oneWay is true.
   * Default: Vec2.UP (0, -1) — collisions from above only.
   */
  oneWayDirection = new Vec2(0, -1);
  // === Serialization ===
  serialize() {
    return {
      ...super.serialize(),
      oneWay: this.oneWay,
      constantVelocity: { x: this.constantVelocity.x, y: this.constantVelocity.y },
      collisionGroup: this.collisionGroup,
      bodyType: "static"
    };
  }
  /** @internal */
  _poolReset() {
    super._poolReset();
    this.constantVelocity._set(0, 0);
    this.oneWay = false;
    this.oneWayDirection._set(0, -1);
  }
  /** @internal One-way collision filtering for castMotion. */
  _shouldSkipCollision(normal) {
    if (!this.oneWay) return false;
    return normal.dot(this.oneWayDirection) < Math.SQRT1_2;
  }
};
var SAFE_MARGIN = 0.01;
var FLOOR_SNAP_GRAVITY = 1;
var EPSILON_SQ = 1e-4;
var Actor = class extends CollisionObject {
  bodyType = "actor";
  /**
   * When true, other actors' move() treats this actor as a physical obstacle.
   * Their castMotion() will detect this actor, slide against it, and fire onCollided.
   * Default: null — must be set before the body enters the scene tree.
   */
  solid = null;
  /** Current velocity in pixels/second. Modified by move(). */
  velocity = new Vec2(0, 0);
  /**
   * Gravity in pixels/second^2 applied during move().
   * Initialized to PhysicsWorld.gravity.y in onReady().
   * Set to 0 for zero-gravity actors (top-down games, flying enemies).
   */
  gravity = 0;
  /**
   * Whether move() should apply gravity automatically.
   * When true (default), velocity.y += gravity * dt before collision detection.
   * Set to false for fully manual velocity control.
   */
  applyGravity = true;
  /**
   * The "up" direction for floor/ceiling detection.
   * Default: Vec2.UP (0, -1) for standard side-view platformer.
   * Set to Vec2.ZERO for a top-down game (no floor concept).
   */
  upDirection = new Vec2(0, -1);
  /**
   * Maximum angle (radians) between a surface normal and upDirection
   * for the surface to count as "floor". Default: PI/4 (45 deg).
   */
  floorMaxAngle = Math.PI / 4;
  /**
   * Maximum distance (pixels) to snap downward when the actor walks off
   * a floor edge. If the actor was on floor, isn't after move(), and isn't
   * jumping (velocity.y >= 0), a short downward cast re-establishes floor
   * contact. Prevents floating when walking from flat surfaces onto slopes
   * or over small terrain gaps.
   *
   * Set to 0 to disable. Typical values: 16–48 depending on speed/slope angle.
   * Default: 0 (disabled).
   */
  floorSnapLength = 0;
  /**
   * Maximum number of slide iterations per move() call.
   * Higher = more accurate corner handling. Default: 4.
   */
  maxSlides = 4;
  // === Contact State (updated by move()) ===
  _onFloor = false;
  _onWall = false;
  _onCeiling = false;
  _floorNormal = new Vec2(0, 0);
  _wallNormal = new Vec2(0, 0);
  _floorCollider = null;
  _slideCollisions = [];
  /** Emitted when this actor collides with another CollisionObject during move(). */
  collided = signal();
  // === Contact Queries ===
  /** True if the last move() detected floor contact. */
  isOnFloor() {
    return this._onFloor;
  }
  /** True if the last move() detected wall contact. */
  isOnWall() {
    return this._onWall;
  }
  /** True if the last move() detected ceiling contact. */
  isOnCeiling() {
    return this._onCeiling;
  }
  /** Normal of the floor surface. Zero if not on floor. */
  getFloorNormal() {
    return this._floorNormal;
  }
  /** Normal of the wall surface. Zero if not on wall. */
  getWallNormal() {
    return this._wallNormal;
  }
  /** The CollisionObject the actor is standing on, or null. */
  getFloorCollider() {
    return this._floorCollider;
  }
  /** All collisions from the last move() call. Only valid until the next move(). */
  getSlideCollisions() {
    return this._slideCollisions;
  }
  // === Serialization ===
  serialize() {
    return {
      ...super.serialize(),
      velocity: { x: this.velocity.x, y: this.velocity.y },
      gravity: this.gravity,
      isOnFloor: this._onFloor,
      isOnWall: this._onWall,
      isOnCeiling: this._onCeiling,
      collisionGroup: this.collisionGroup,
      bodyType: "actor"
    };
  }
  // === Lifecycle ===
  onReady() {
    super.onReady();
    const world = this._getWorld();
    if (world) {
      this.gravity = world.gravity.y;
    }
  }
  onDestroy() {
    this.collided.disconnectAll();
    super.onDestroy();
  }
  /** @internal */
  _poolReset() {
    super._poolReset();
    this.solid = null;
    this.velocity._set(0, 0);
    this.gravity = 0;
    this.applyGravity = true;
    this.upDirection._set(0, -1);
    this.floorMaxAngle = Math.PI / 4;
    this.floorSnapLength = 0;
    this.maxSlides = 4;
    this._onFloor = false;
    this._onWall = false;
    this._onCeiling = false;
    this._floorNormal._set(0, 0);
    this._wallNormal._set(0, 0);
    this._floorCollider = null;
    this._slideCollisions.length = 0;
    this.collided.disconnectAll();
  }
  /** Override for self-handling of physics contacts. Default emits collided signal. */
  onCollided(info) {
    this.collided.emit(info);
  }
  // === Query Convenience Methods ===
  /**
   * Cast a ray from this actor's global position.
   * Automatically excludes self from results.
   */
  raycast(direction, maxDistance = 1e4, options) {
    const world = this._getWorld();
    if (!world) return null;
    const merged = {
      ...options,
      exclude: [this, ...options?.exclude ?? []]
    };
    return world.raycast(this.globalPosition, direction, maxDistance, merged);
  }
  /**
   * Check if there is a floor edge ahead in the given direction.
   * Used for patrol AI: walk until isEdgeAhead() returns true, then reverse.
   */
  isEdgeAhead(direction, probeDistance, dropThreshold) {
    const world = this._getWorld();
    if (!world) return false;
    const aabb = this.getWorldAABB();
    if (!aabb) return false;
    const actorWidth = aabb.max.x - aabb.min.x;
    const actorHeight = aabb.max.y - aabb.min.y;
    const probeDist = probeDistance ?? 2;
    const dropThresh = dropThreshold ?? actorHeight;
    const dirX = direction.x > 0 ? 1 : direction.x < 0 ? -1 : 0;
    if (dirX === 0) return false;
    const probeX = (aabb.min.x + aabb.max.x) / 2 + (actorWidth / 2 + probeDist) * dirX;
    const probeY = aabb.max.y;
    const probeOrigin = new Vec2(probeX, probeY);
    const hit = world.raycast(probeOrigin, new Vec2(0, 1), dropThresh, {
      exclude: [this]
    });
    return hit === null;
  }
  /**
   * Check if this actor has an unobstructed line of sight to a target.
   * Returns true if nothing blocks the ray from self to target.
   */
  hasLineOfSight(target, options, originOffset) {
    const world = this._getWorld();
    if (!world) return false;
    const rayOrigin = originOffset ? new Vec2(this.globalPosition.x + originOffset.x, this.globalPosition.y + originOffset.y) : this.globalPosition;
    const isNode = "globalPosition" in target && typeof target.globalPosition !== "undefined";
    const targetPos = isNode ? target.globalPosition : target;
    const dx = targetPos.x - rayOrigin.x;
    const dy = targetPos.y - rayOrigin.y;
    const maxDistance = Math.sqrt(dx * dx + dy * dy);
    if (maxDistance < 1e-6) return true;
    const dir = new Vec2(dx / maxDistance, dy / maxDistance);
    const excludeList = [this, ...options?.exclude ?? []];
    if (isNode && target instanceof CollisionObject) {
      excludeList.push(target);
    }
    const merged = {
      ...options,
      exclude: excludeList
    };
    const hit = world.raycast(rayOrigin, dir, maxDistance, merged);
    return hit === null;
  }
  /**
   * Find the nearest body within maxDistance.
   * Uses queryCircle + linear scan.
   */
  findNearest(maxDistance = 1e4, options) {
    const world = this._getWorld();
    if (!world) return null;
    const merged = {
      ...options,
      exclude: [this, ...options?.exclude ?? []]
    };
    const candidates = world.queryCircle(this.globalPosition, maxDistance, merged);
    if (candidates.length === 0) return null;
    let bestDist = Infinity;
    let best = null;
    const pos = this.globalPosition;
    for (const body of candidates) {
      const dx = body.globalPosition.x - pos.x;
      const dy = body.globalPosition.y - pos.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < bestDist) {
        bestDist = distSq;
        best = body;
      }
    }
    return best;
  }
  // === Movement API ===
  /**
   * The primary movement method. Moves this actor by velocity * dt,
   * sliding along surfaces on collision.
   *
   * 1. Applies gravity (if applyGravity is true)
   * 2. Casts collision shape along motion vector
   * 3. On collision: separates, slides along surface, repeats
   * 4. Updates floor/wall/ceiling flags
   * 5. Zeroes velocity component into collision surfaces
   *
   * Call this in onFixedUpdate().
   */
  move(dt) {
    const world = this._getWorld();
    if (!world) return;
    this._suppressAutoRehash = true;
    if (this.applyGravity) {
      if (this._onFloor) {
        if (this.velocity.y >= 0) {
          const fnx = this._floorNormal.x;
          const fny = this._floorNormal.y;
          if (Math.abs(fnx) > 1e-3 && Math.abs(fny) > 1e-3 && this.velocity.x * fnx > 0) {
            this.velocity.y = Math.max(FLOOR_SNAP_GRAVITY, Math.abs(this.velocity.x * fnx / fny));
          } else {
            this.velocity.y = FLOOR_SNAP_GRAVITY;
          }
        }
      } else {
        this.velocity.y += this.gravity * dt;
      }
    }
    let motionX = this.velocity.x * dt;
    let motionY = this.velocity.y * dt;
    this._slideCollisions.length = 0;
    let totalDx = 0;
    let totalDy = 0;
    for (let i = 0; i < this.maxSlides; i++) {
      if (motionX * motionX + motionY * motionY < EPSILON_SQ) break;
      const collision = world._castMotionScalar(this, motionX, motionY, totalDx, totalDy);
      if (!collision) {
        totalDx += motionX;
        totalDy += motionY;
        break;
      }
      if (collision.travel.lengthSquared() < EPSILON_SQ && collision.depth > 0) {
        const dnx = collision.normal.x;
        const dny = collision.normal.y;
        totalDx += dnx * collision.depth;
        totalDy += dny * collision.depth;
        this._slideCollisions.push(collision);
        this.onCollided(collision);
        if (!this.isInsideTree) break;
        const dGame = this.gameOrNull;
        if (dGame?.debug) {
          dGame.debugLog.write(
            {
              category: "physics",
              message: `${this.constructor.name}#${this.id} collision normal=(${dnx.toFixed(2)},${dny.toFixed(2)}) with=${collision.collider.constructor.name}#${collision.collider.id}`,
              data: { normal: { x: dnx, y: dny }, depth: collision.depth }
            },
            dGame.fixedFrame,
            dGame.elapsed
          );
        }
        continue;
      }
      const nx = collision.normal.x;
      const ny = collision.normal.y;
      const safeTravelX = collision.travel.x + nx * SAFE_MARGIN;
      const safeTravelY = collision.travel.y + ny * SAFE_MARGIN;
      totalDx += safeTravelX;
      totalDy += safeTravelY;
      this._slideCollisions.push(collision);
      this.onCollided(collision);
      if (!this.isInsideTree) break;
      const game = this.gameOrNull;
      if (game?.debug) {
        game.debugLog.write(
          {
            category: "physics",
            message: `${this.constructor.name}#${this.id} collision normal=(${nx.toFixed(2)},${ny.toFixed(2)}) with=${collision.collider.constructor.name}#${collision.collider.id}`,
            data: { normal: { x: nx, y: ny }, depth: collision.depth }
          },
          game.fixedFrame,
          game.elapsed
        );
      }
      const remX = collision.remainder.x - nx * SAFE_MARGIN;
      const remY = collision.remainder.y - ny * SAFE_MARGIN;
      const remDotN = remX * nx + remY * ny;
      motionX = remX - nx * remDotN;
      motionY = remY - ny * remDotN;
      const velDotN = this.velocity.x * nx + this.velocity.y * ny;
      if (velDotN < 0) {
        this.velocity.x -= nx * velDotN;
        this.velocity.y -= ny * velDotN;
      }
    }
    if (!this.isInsideTree) {
      this._suppressAutoRehash = false;
      return;
    }
    this.position._set(this.position.x + totalDx, this.position.y + totalDy);
    const wasOnFloor = this._onFloor;
    const wasOnWall = this._onWall;
    const wasOnCeiling = this._onCeiling;
    this._onFloor = false;
    this._onWall = false;
    this._onCeiling = false;
    this._floorCollider = null;
    this._floorNormal._set(0, 0);
    this._wallNormal._set(0, 0);
    const upLen = this.upDirection.length();
    if (upLen > 0) {
      for (const col of this._slideCollisions) {
        const cosAngle = col.normal.dot(this.upDirection) / upLen;
        const angle = Math.acos(Math.min(1, Math.max(-1, cosAngle)));
        if (angle <= this.floorMaxAngle) {
          this._onFloor = true;
          this._floorNormal._set(col.normal.x, col.normal.y);
          this._floorCollider = col.collider;
        } else if (angle >= Math.PI - this.floorMaxAngle) {
          this._onCeiling = true;
        } else {
          this._onWall = true;
          this._wallNormal._set(col.normal.x, col.normal.y);
        }
      }
    }
    if (wasOnFloor && !this._onFloor && this.velocity.y >= 0 && this.floorSnapLength > 0 && upLen > 0) {
      const snapCollision = world._castMotionScalar(this, 0, this.floorSnapLength, 0, 0);
      if (snapCollision) {
        const cosA = snapCollision.normal.dot(this.upDirection) / upLen;
        const snapAngle = Math.acos(Math.min(1, Math.max(-1, cosA)));
        if (snapAngle <= this.floorMaxAngle) {
          const snapX = snapCollision.travel.x + snapCollision.normal.x * SAFE_MARGIN;
          const snapY = snapCollision.travel.y + snapCollision.normal.y * SAFE_MARGIN;
          this.position._set(this.position.x + snapX, this.position.y + snapY);
          this._onFloor = true;
          this._floorNormal._set(snapCollision.normal.x, snapCollision.normal.y);
          this._floorCollider = snapCollision.collider;
          this._slideCollisions.push(snapCollision);
          if (this.velocity.y > 0) {
            this.velocity.y = 0;
          }
        }
      }
    }
    {
      const game = this.gameOrNull;
      if (game?.debug) {
        if (wasOnFloor !== this._onFloor) {
          game.debugLog.write(
            {
              category: "physics",
              message: `${this.constructor.name}#${this.id} floor_contact ${this._onFloor ? "entered" : "exited"}`
            },
            game.fixedFrame,
            game.elapsed
          );
        }
        if (wasOnWall !== this._onWall) {
          game.debugLog.write(
            {
              category: "physics",
              message: `${this.constructor.name}#${this.id} wall_contact ${this._onWall ? "entered" : "exited"}`
            },
            game.fixedFrame,
            game.elapsed
          );
        }
        if (wasOnCeiling !== this._onCeiling) {
          game.debugLog.write(
            {
              category: "physics",
              message: `${this.constructor.name}#${this.id} ceiling_contact ${this._onCeiling ? "entered" : "exited"}`
            },
            game.fixedFrame,
            game.elapsed
          );
        }
      }
    }
    if (this._floorCollider instanceof StaticCollider) {
      const platform = this._floorCollider;
      if (platform.constantVelocity.lengthSquared() > 0) {
        const carryX = platform.constantVelocity.x * dt;
        const carryY = platform.constantVelocity.y * dt;
        const carryCollision = world._castMotionScalar(this, carryX, carryY);
        if (carryCollision) {
          this.position._set(
            this.position.x + carryCollision.travel.x,
            this.position.y + carryCollision.travel.y
          );
        } else {
          this.position._set(this.position.x + carryX, this.position.y + carryY);
        }
      }
    }
    world.updatePosition(this);
    this._suppressAutoRehash = false;
  }
  /**
   * Lower-level movement. Moves by an explicit motion vector (not velocity * dt).
   * Returns the first collision, or null if no collision.
   * Does NOT slide — stops at the first collision.
   * Does NOT apply gravity or update contact flags.
   */
  moveAndCollide(motion) {
    const world = this._getWorld();
    if (!world) return null;
    this._suppressAutoRehash = true;
    const collision = world.castMotion(this, motion);
    if (collision) {
      this.position._set(
        this.position.x + collision.travel.x,
        this.position.y + collision.travel.y
      );
    } else {
      this.position._set(this.position.x + motion.x, this.position.y + motion.y);
    }
    world.updatePosition(this);
    this._suppressAutoRehash = false;
    return collision;
  }
};
var Sensor = class extends CollisionObject {
  bodyType = "sensor";
  /**
   * Sensors default to monitoring = true (override base class default of false).
   * When false, entered/exited signals don't fire.
   */
  monitoring = true;
  /** Emitted when another Sensor enters this sensor's area. */
  sensorEntered = signal();
  /** Emitted when another Sensor exits this sensor's area. */
  sensorExited = signal();
  // === Serialization ===
  serialize() {
    return {
      ...super.serialize(),
      monitoring: this.monitoring,
      overlappingBodyCount: this.getOverlappingBodies().length,
      overlappingSensorCount: this.getOverlappingSensors().length,
      collisionGroup: this.collisionGroup,
      bodyType: "sensor"
    };
  }
  onBodyEntered(body) {
    super.onBodyEntered(body);
    if (body.bodyType === "sensor") {
      this.onSensorEntered(body);
    }
  }
  onBodyExited(body) {
    super.onBodyExited(body);
    if (body.bodyType === "sensor") {
      this.onSensorExited(body);
    }
  }
  /** Override for sensor-specific self-handling. Default emits sensorEntered signal. */
  onSensorEntered(sensor) {
    this.sensorEntered.emit(sensor);
  }
  /** Override for sensor-specific self-handling. Default emits sensorExited signal. */
  onSensorExited(sensor) {
    this.sensorExited.emit(sensor);
  }
  /** Get all other Sensors currently overlapping this sensor. */
  getOverlappingSensors() {
    const world = this._getWorld();
    return world ? world.getOverlappingSensors(this) : [];
  }
  onDestroy() {
    this.sensorEntered.disconnectAll();
    this.sensorExited.disconnectAll();
    super.onDestroy();
  }
  /** @internal */
  _poolReset() {
    super._poolReset();
    this.monitoring = true;
    this.sensorEntered.disconnectAll();
    this.sensorExited.disconnectAll();
  }
};

// packages/tween/dist/index.js
var Ease = {
  // Linear
  linear: (t) => t,
  // Quadratic
  quadIn: (t) => t * t,
  quadOut: (t) => t * (2 - t),
  quadInOut: (t) => t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t,
  // Cubic
  cubicIn: (t) => t * t * t,
  cubicOut: (t) => {
    const u = t - 1;
    return u * u * u + 1;
  },
  cubicInOut: (t) => t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1,
  // Sine
  sineIn: (t) => 1 - Math.cos(t * Math.PI / 2),
  sineOut: (t) => Math.sin(t * Math.PI / 2),
  sineInOut: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  // Exponential
  expoIn: (t) => t === 0 ? 0 : 2 ** (10 * t - 10),
  expoOut: (t) => t === 1 ? 1 : 1 - 2 ** (-10 * t),
  // Elastic
  elasticOut: (t) => {
    const c4 = 2 * Math.PI / 3;
    return t === 0 ? 0 : t === 1 ? 1 : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
  // Bounce
  bounceOut: (t) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) {
      const b2 = t - 1.5 / d1;
      return n1 * b2 * b2 + 0.75;
    }
    if (t < 2.5 / d1) {
      const b2 = t - 2.25 / d1;
      return n1 * b2 * b2 + 0.9375;
    }
    const b = t - 2.625 / d1;
    return n1 * b * b + 0.984375;
  },
  // Back (overshoots)
  backOut: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  }
};
function isLerpable(v) {
  return v != null && typeof v === "object" && "lerp" in v && typeof v.lerp === "function";
}
function lerpNum(a, b, t) {
  return a + (b - a) * t;
}
var Tween = class {
  target;
  _groups = [];
  _currentGroup = 0;
  _repeatCount = 0;
  _repeatIteration = 0;
  _nextParallel = false;
  _running = true;
  _paused = false;
  _killed = false;
  _complete = false;
  _elapsed = 0;
  completed = signal();
  looped = signal();
  constructor(target, _system) {
    this.target = target;
  }
  // === Builder Methods ===
  to(properties, duration, easing) {
    const entries = [];
    for (const [key, endVal] of Object.entries(properties)) {
      if (typeof endVal === "number") {
        entries.push({ key, subKey: null, endVal, startVal: 0, mode: "numeric" });
      } else if (isLerpable(endVal)) {
        entries.push({ key, subKey: null, endVal, startVal: endVal, mode: "lerp" });
      } else if (typeof endVal === "object" && endVal !== null) {
        for (const [subKey, subVal] of Object.entries(endVal)) {
          entries.push({
            key,
            subKey,
            endVal: subVal,
            startVal: 0,
            mode: "sub-property"
          });
        }
      }
    }
    const step = {
      type: "property",
      entries,
      duration: Math.max(0, duration),
      easing: easing ?? Ease.linear,
      elapsed: 0,
      started: false
    };
    if (this._nextParallel && this._groups.length > 0) {
      this._groups[this._groups.length - 1].push(step);
      this._nextParallel = false;
    } else {
      this._groups.push([step]);
    }
    return this;
  }
  parallel() {
    this._nextParallel = true;
    return this;
  }
  delay(duration) {
    const step = { type: "delay", duration: Math.max(0, duration), elapsed: 0 };
    this._groups.push([step]);
    return this;
  }
  callback(fn) {
    const step = { type: "callback", fn, called: false };
    this._groups.push([step]);
    return this;
  }
  repeat(count) {
    this._repeatCount = count === void 0 ? Number.POSITIVE_INFINITY : count;
    return this;
  }
  onComplete(fn) {
    this.completed.connect(fn);
    return this;
  }
  // === Control ===
  kill() {
    this._killed = true;
    this._running = false;
  }
  pause() {
    this._paused = true;
  }
  resume() {
    this._paused = false;
  }
  // === State ===
  get running() {
    return this._running;
  }
  get paused() {
    return this._paused;
  }
  get elapsed() {
    return this._elapsed;
  }
  get isKilled() {
    return this._killed;
  }
  get isComplete() {
    return this._complete;
  }
  // === Internal ===
  /** @internal Advance the tween by dt seconds. Called by TweenSystem. */
  _tick(dt) {
    if (!this._running || this._paused || this._killed) return;
    if (this._groups.length === 0) {
      this._finish();
      return;
    }
    this._elapsed += dt;
    if (this._currentGroup < this._groups.length) {
      const group = this._groups[this._currentGroup];
      let allDone = true;
      for (const step of group) {
        if (!this._tickStep(step, dt)) {
          allDone = false;
        }
      }
      if (allDone) {
        this._currentGroup++;
        if (this._currentGroup >= this._groups.length) {
          if (this._repeatIteration < this._repeatCount) {
            this._repeatIteration++;
            this.looped.emit(this._repeatIteration);
            this._resetSteps();
            this._currentGroup = 0;
          } else {
            this._finish();
          }
        }
      }
    }
  }
  _tickStep(step, dt) {
    switch (step.type) {
      case "property":
        return this._tickPropertyStep(step, dt);
      case "delay":
        return this._tickDelayStep(step, dt);
      case "callback":
        return this._tickCallbackStep(step);
    }
  }
  _tickPropertyStep(step, dt) {
    if (!step.started) {
      this._captureStartValues(step);
      step.started = true;
    }
    step.elapsed += dt;
    if (step.duration <= 0) {
      this._applyStep(step, 1);
      return true;
    }
    const progress = Math.min(step.elapsed / step.duration, 1);
    const easedT = step.easing(progress);
    this._applyStep(step, easedT);
    return progress >= 1;
  }
  _tickDelayStep(step, dt) {
    step.elapsed += dt;
    return step.elapsed >= step.duration;
  }
  _tickCallbackStep(step) {
    if (!step.called) {
      step.called = true;
      step.fn();
    }
    return true;
  }
  _captureStartValues(step) {
    const target = this.target;
    for (const entry of step.entries) {
      if (entry.mode === "numeric") {
        entry.startVal = target[entry.key] ?? 0;
      } else if (entry.mode === "sub-property" && entry.subKey) {
        const obj = target[entry.key];
        entry.startVal = obj?.[entry.subKey] ?? 0;
      } else if (entry.mode === "lerp") {
        const val = target[entry.key];
        if (isLerpable(val)) {
          entry.startVal = val;
        }
      }
    }
  }
  _applyStep(step, t) {
    const target = this.target;
    for (const entry of step.entries) {
      if (entry.mode === "numeric") {
        target[entry.key] = lerpNum(entry.startVal, entry.endVal, t);
      } else if (entry.mode === "sub-property" && entry.subKey) {
        const obj = target[entry.key];
        if (obj) {
          obj[entry.subKey] = lerpNum(entry.startVal, entry.endVal, t);
        }
      } else if (entry.mode === "lerp") {
        const start = entry.startVal;
        const end = entry.endVal;
        target[entry.key] = start.lerp(end, t);
      }
    }
  }
  _resetSteps() {
    for (const group of this._groups) {
      for (const step of group) {
        if (step.type === "property") {
          step.elapsed = 0;
        } else if (step.type === "delay") {
          step.elapsed = 0;
        } else if (step.type === "callback") {
          step.called = false;
        }
      }
    }
  }
  _finish() {
    this._running = false;
    this._complete = true;
    this.completed.emit();
  }
};
var TweenSystem = class {
  tweens = [];
  create(target) {
    const tween = new Tween(target, this);
    this.tweens.push(tween);
    return tween;
  }
  update(dt) {
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tween = this.tweens[i];
      if (tween.isKilled || tween.target.isDestroyed) {
        this.tweens.splice(i, 1);
        continue;
      }
      if (tween.paused) continue;
      tween._tick(dt);
      if (tween.isComplete) {
        this.tweens.splice(i, 1);
      }
    }
  }
  killTweensOf(node) {
    for (const t of this.tweens) {
      if (t.target === node) t.kill();
    }
  }
  killAll() {
    for (const t of this.tweens) t.kill();
    this.tweens.length = 0;
  }
};
var systemMap = /* @__PURE__ */ new WeakMap();
function getTweenSystem(game) {
  return systemMap.get(game) ?? null;
}
function TweenPlugin() {
  return definePlugin({
    name: "tween",
    install(game) {
      const system = new TweenSystem();
      systemMap.set(game, system);
      game.postUpdate.connect((dt) => system.update(dt));
      game.stopped.connect(() => {
        system.killAll();
        systemMap.delete(game);
      });
    }
  });
}
Object.defineProperty(Node.prototype, "tween", {
  value: function() {
    const game = this.game;
    if (!game) {
      throw new Error("Cannot create tween: node is not in a scene tree.");
    }
    const system = getTweenSystem(game);
    if (!system) {
      throw new Error(
        "TweenPlugin not installed. Call game.use(TweenPlugin()) before using node.tween()."
      );
    }
    return system.create(this);
  },
  configurable: true,
  writable: true
});
Object.defineProperty(Node.prototype, "killTweens", {
  value: function() {
    const game = this.game;
    if (!game) return;
    const system = getTweenSystem(game);
    system?.killTweensOf(this);
  },
  configurable: true,
  writable: true
});

// packages/camera/dist/index.js
var Camera = class extends Node {
  // === Position ===
  /**
   * Camera position in world space (what the camera is centered on).
   * Auto-updated when following a target. Can be set manually.
   */
  position = new Vec2(0, 0);
  // === Follow ===
  /** Node to follow. Set to null for manual camera control. */
  follow = null;
  /** Offset from the follow target in world space. */
  offset = new Vec2(0, 0);
  /**
   * Smoothing factor. 0 = instant snap, 0.9 = very slow cinematic follow.
   * Framerate-independent: `1 - smoothing^(dt * 60)`.
   */
  smoothing = 0;
  // === Zoom ===
  /** Zoom level. 1 = 100%, 2 = 200% magnification. */
  zoom = 1;
  /** When true, zoom snaps to nearest integer. */
  pixelPerfectZoom = false;
  /** When true, auto-set zoom from game.fillZoom on resize. */
  autoZoom = false;
  _resizeCleanup = null;
  // === Bounds ===
  /** World-space bounds the camera view cannot exceed. null = no bounds. */
  bounds = null;
  // === Dead Zone ===
  /**
   * Dead zone rect in screen-space pixels, centered on screen.
   * Target within dead zone: camera doesn't move. null = no dead zone.
   */
  deadZone = null;
  // === Shake ===
  _shakeIntensity = 0;
  _shakeDuration = 0;
  _shakeElapsed = 0;
  _shakeOffsetX = 0;
  _shakeOffsetY = 0;
  /** Emitted when camera shake finishes. */
  shakeFinished = signal();
  /** Trigger a camera shake effect. */
  shake(intensity, duration) {
    this._shakeIntensity = intensity;
    this._shakeDuration = duration;
    this._shakeElapsed = 0;
    this._shakeOffsetX = 0;
    this._shakeOffsetY = 0;
  }
  /** Whether the camera is currently shaking. */
  get isShaking() {
    return this._shakeElapsed < this._shakeDuration && this._shakeDuration > 0;
  }
  // === View Transform (cached) ===
  _viewTransformDirty = true;
  _cachedViewTransform = Matrix2D.IDENTITY;
  _cachedInverseViewTransform = Matrix2D.IDENTITY;
  _lastPosX = 0;
  _lastPosY = 0;
  _lastZoom = 1;
  _lastShakeX = 0;
  _lastShakeY = 0;
  /**
   * The view transform matrix that converts world -> screen coordinates.
   * Composed as: translate(viewport/2) x scale(zoom) x translate(-cameraPos)
   */
  get viewTransform() {
    this._checkDirty();
    if (this._viewTransformDirty) {
      this._recomputeViewTransform();
    }
    return this._cachedViewTransform;
  }
  /** Cached inverse view transform (screen -> world). */
  get inverseViewTransform() {
    this._checkDirty();
    if (this._viewTransformDirty) {
      this._recomputeViewTransform();
    }
    return this._cachedInverseViewTransform;
  }
  /** The visible world-space rectangle. */
  get visibleRect() {
    const game = this.game;
    if (!game) return new Rect(0, 0, 0, 0);
    const z = this._effectiveZoom();
    const halfW = game.width / (2 * z);
    const halfH = game.height / (2 * z);
    return new Rect(this.position.x - halfW, this.position.y - halfH, halfW * 2, halfH * 2);
  }
  // === Coordinate Conversion ===
  /** Convert screen-space position to world-space. */
  screenToWorld(screenPos) {
    return this.inverseViewTransform.transformPoint(screenPos);
  }
  /** Convert world-space position to screen-space. */
  worldToScreen(worldPos) {
    return this.viewTransform.transformPoint(worldPos);
  }
  // === Serialization ===
  serialize() {
    const b = this.bounds;
    const dz = this.deadZone;
    return {
      ...super.serialize(),
      position: { x: this.position.x, y: this.position.y },
      zoom: this.zoom,
      smoothing: this.smoothing,
      followTarget: this.follow ? this.follow.name || this.follow.constructor.name : null,
      bounds: b ? { x: b.x, y: b.y, width: b.width, height: b.height } : null,
      isShaking: this.isShaking,
      deadZone: dz ? { x: dz.x, y: dz.y, width: dz.width, height: dz.height } : null,
      pixelPerfectZoom: this.pixelPerfectZoom
    };
  }
  // === Lifecycle ===
  onEnterTree() {
    if (this.autoZoom) {
      this.zoom = this.game.fillZoom;
      this._resizeCleanup = this.game.resized.connect(() => {
        this.zoom = this.game.fillZoom;
      });
    }
  }
  onExitTree() {
    this._resizeCleanup?.disconnect();
    this._resizeCleanup = null;
  }
  onUpdate(dt) {
    if (this.follow?.isDestroyed) {
      this.follow = null;
    }
    if (this.follow) {
      const targetX = this.follow.globalPosition.x + this.offset.x;
      const targetY = this.follow.globalPosition.y + this.offset.y;
      if (this.deadZone) {
        this._applyDeadZone(targetX, targetY);
      } else if (this.smoothing > 0) {
        const t = 1 - this.smoothing ** (dt * 60);
        this.position.x += (targetX - this.position.x) * t;
        this.position.y += (targetY - this.position.y) * t;
      } else {
        this.position.x = targetX;
        this.position.y = targetY;
      }
    }
    this._clampToBounds();
    this._updateShake(dt);
    this.scene.viewTransform = this.viewTransform;
  }
  // === Internal ===
  _effectiveZoom() {
    return this.pixelPerfectZoom ? Math.round(this.zoom) : this.zoom;
  }
  _checkDirty() {
    if (this.position.x !== this._lastPosX || this.position.y !== this._lastPosY || this.zoom !== this._lastZoom || this._shakeOffsetX !== this._lastShakeX || this._shakeOffsetY !== this._lastShakeY) {
      this._viewTransformDirty = true;
    }
  }
  _recomputeViewTransform() {
    const game = this.game;
    if (!game) {
      this._cachedViewTransform = Matrix2D.IDENTITY;
      this._cachedInverseViewTransform = Matrix2D.IDENTITY;
      this._viewTransformDirty = false;
      return;
    }
    const px = this.position.x + this._shakeOffsetX;
    const py = this.position.y + this._shakeOffsetY;
    const hw = game.width / 2;
    const hh = game.height / 2;
    const z = this._effectiveZoom();
    this._cachedViewTransform = new Matrix2D(
      z,
      // a: scaleX
      0,
      // b
      0,
      // c
      z,
      // d: scaleY
      -px * z + hw,
      // e: translateX
      -py * z + hh
      // f: translateY
    );
    this._cachedInverseViewTransform = this._cachedViewTransform.inverse();
    this._lastPosX = this.position.x;
    this._lastPosY = this.position.y;
    this._lastZoom = this.zoom;
    this._lastShakeX = this._shakeOffsetX;
    this._lastShakeY = this._shakeOffsetY;
    this._viewTransformDirty = false;
  }
  _clampToBounds() {
    if (!this.bounds) return;
    const z = this._effectiveZoom();
    const halfViewW = this.game.width / (2 * z);
    const halfViewH = this.game.height / (2 * z);
    const minX = this.bounds.x + halfViewW;
    const maxX = this.bounds.x + this.bounds.width - halfViewW;
    const minY = this.bounds.y + halfViewH;
    const maxY = this.bounds.y + this.bounds.height - halfViewH;
    if (minX > maxX) {
      this.position.x = this.bounds.x + this.bounds.width / 2;
    } else {
      this.position.x = clamp(this.position.x, minX, maxX);
    }
    if (minY > maxY) {
      this.position.y = this.bounds.y + this.bounds.height / 2;
    } else {
      this.position.y = clamp(this.position.y, minY, maxY);
    }
  }
  _applyDeadZone(targetX, targetY) {
    if (!this.deadZone) return;
    const z = this._effectiveZoom();
    const dzLeft = this.deadZone.x / z;
    const dzTop = this.deadZone.y / z;
    const dzRight = (this.deadZone.x + this.deadZone.width) / z;
    const dzBottom = (this.deadZone.y + this.deadZone.height) / z;
    const dx = targetX - this.position.x;
    const dy = targetY - this.position.y;
    if (dx < dzLeft) {
      this.position.x += dx - dzLeft;
    } else if (dx > dzRight) {
      this.position.x += dx - dzRight;
    }
    if (dy < dzTop) {
      this.position.y += dy - dzTop;
    } else if (dy > dzBottom) {
      this.position.y += dy - dzBottom;
    }
  }
  _updateShake(dt) {
    if (this._shakeDuration <= 0) return;
    this._shakeElapsed += dt;
    if (this._shakeElapsed >= this._shakeDuration) {
      this._shakeOffsetX = 0;
      this._shakeOffsetY = 0;
      this._shakeDuration = 0;
      this._shakeElapsed = 0;
      this._shakeIntensity = 0;
      this.shakeFinished.emit();
      return;
    }
    const progress = this._shakeElapsed / this._shakeDuration;
    const currentIntensity = this._shakeIntensity * (1 - progress);
    const random = this.game?.random;
    if (random) {
      this._shakeOffsetX = (random.next() * 2 - 1) * currentIntensity;
      this._shakeOffsetY = (random.next() * 2 - 1) * currentIntensity;
    }
  }
};

// packages/prefabs/dist/index.js
var OFF_SCREEN_MARGIN = 32;
var Bullet = class extends Actor {
  collisionGroup = "bullets";
  solid = false;
  gravity = 0;
  applyGravity = false;
  upDirection = new Vec2(0, 0);
  speed = 400;
  damage = 25;
  lifetime = 3;
  hit = signal();
  /** Movement direction in radians. Updated by fire(); can be changed per-frame for homing. */
  angle = 0;
  _elapsed = 0;
  _fired = false;
  _releaser = null;
  fire(pos, angle, overrides) {
    this.position.x = pos.x;
    this.position.y = pos.y;
    this.angle = angle;
    if (overrides) {
      if (overrides.speed !== void 0) this.speed = overrides.speed;
      if (overrides.damage !== void 0) this.damage = overrides.damage;
      if (overrides.lifetime !== void 0) this.lifetime = overrides.lifetime;
    }
    this._fired = true;
    this._elapsed = 0;
  }
  setReleaser(fn) {
    this._releaser = fn;
  }
  onReady() {
    super.onReady();
    this.collided.connect((info) => {
      this.hit.emit(info.collider);
      this._recycle();
    });
  }
  onFixedUpdate(dt) {
    if (!this._fired) return;
    super.onFixedUpdate(dt);
    this._elapsed += dt;
    if (this.lifetime > 0 && this._elapsed >= this.lifetime) {
      this._recycle();
      return;
    }
    this.velocity.x = Math.cos(this.angle) * this.speed;
    this.velocity.y = Math.sin(this.angle) * this.speed;
    this.move(dt);
    if (!this.isInsideTree) return;
    this._checkOffScreen();
  }
  reset() {
    this.speed = 400;
    this.damage = 25;
    this.lifetime = 3;
    this._elapsed = 0;
    this._fired = false;
    this.angle = 0;
    this._releaser = null;
  }
  _checkOffScreen() {
    const g = this.game;
    if (!g) return;
    const { x, y } = this.position;
    if (x < -OFF_SCREEN_MARGIN || x > g.width + OFF_SCREEN_MARGIN || y < -OFF_SCREEN_MARGIN || y > g.height + OFF_SCREEN_MARGIN) {
      this._recycle();
    }
  }
  _recycle() {
    if (!this.isInsideTree) return;
    if (this._releaser) {
      this._releaser(this);
    } else {
      this.destroy();
    }
  }
};
var DEFAULTS = {
  maxHealth: 3,
  invincibilityDuration: 1.5,
  deathTween: true
};
function Damageable(Base, config) {
  const cfg = { ...DEFAULTS, ...config };
  class DamageableMixin extends Base {
    health = cfg.maxHealth;
    maxHealth = cfg.maxHealth;
    damaged = signal();
    died = signal();
    _invincibilityTimer = 0;
    _dead = false;
    onReady() {
      super.onReady();
      this.health = this.maxHealth;
    }
    onFixedUpdate(dt) {
      super.onFixedUpdate(dt);
      if (this._invincibilityTimer > 0) {
        this._invincibilityTimer -= dt;
        if (this._invincibilityTimer < 0) this._invincibilityTimer = 0;
      }
    }
    takeDamage(amount) {
      if (this._dead) return;
      if (this._invincibilityTimer > 0) return;
      this.health -= amount;
      if (this.health < 0) this.health = 0;
      this.damaged.emit(this.health);
      if (this.health <= 0) {
        this._dead = true;
        this.died.emit();
        this._playDeathEffect();
      } else if (cfg.invincibilityDuration > 0) {
        this._invincibilityTimer = cfg.invincibilityDuration;
      }
    }
    heal(amount) {
      if (this._dead) return;
      this.health = Math.min(this.health + amount, this.maxHealth);
    }
    isDead() {
      return this._dead;
    }
    isInvincible() {
      return this._invincibilityTimer > 0;
    }
    _playDeathEffect() {
      if (!cfg.deathTween) {
        this.destroy();
        return;
      }
      try {
        const tweenFn = this.tween;
        if (typeof tweenFn !== "function") {
          this.destroy();
          return;
        }
        tweenFn.call(this).to({ scale: { x: 0, y: 0 } }, 0.3).onComplete(() => this.destroy());
      } catch {
        this.destroy();
      }
    }
    _poolReset() {
      super._poolReset();
      this.health = this.maxHealth;
      this._invincibilityTimer = 0;
      this._dead = false;
      this.damaged.disconnectAll();
      this.died.disconnectAll();
    }
  }
  return DamageableMixin;
}
var Pickup = class extends Sensor {
  collisionGroup = "pickups";
  collectTag = "player";
  bobAmount = 4;
  bobSpeed = 0.8;
  popScale = 1.8;
  popDuration = 0.2;
  collected = signal();
  _collected = false;
  _bobElapsed = 0;
  _baseY = 0;
  onCollect(_collector) {
  }
  onReady() {
    super.onReady();
    this._baseY = this.position.y;
    this.bodyEntered.connect((body) => {
      if (this._collected) return;
      if (!(body instanceof Actor)) return;
      if (!body.hasTag(this.collectTag)) return;
      this._collected = true;
      this.collected.emit(body);
      this.onCollect(body);
      this._playPopEffect();
    });
  }
  onFixedUpdate(dt) {
    if (this._collected) return;
    if (this.bobAmount <= 0) return;
    this._bobElapsed += dt;
    this.position.y = this._baseY + Math.sin(2 * Math.PI * this._bobElapsed / this.bobSpeed) * this.bobAmount;
  }
  _playPopEffect() {
    try {
      const tweenFn = this.tween;
      if (typeof tweenFn !== "function") {
        this.destroy();
        return;
      }
      tweenFn.call(this).to({ scale: { x: this.popScale, y: this.popScale } }, this.popDuration).onComplete(() => this.destroy());
    } catch {
      this.destroy();
    }
  }
  _poolReset() {
    super._poolReset();
    this._collected = false;
    this._bobElapsed = 0;
    this._baseY = 0;
    this.collected.disconnectAll();
  }
};
var WaveSpawner = class extends Node {
  spawnInterval = 0.6;
  wavePause = 2;
  autoStart = false;
  spawnRequested = signal();
  waveStarted = signal();
  waveCleared = signal();
  allCleared = signal();
  _waves = [];
  _currentWave = -1;
  _spawnQueue = [];
  _currentEntry = null;
  _spawnedInEntry = 0;
  _spawnTimer = 0;
  _activeCount = 0;
  _spawning = false;
  _betweenWaves = false;
  _betweenWaveTimer = 0;
  _complete = false;
  _totalSpawnedInWave = 0;
  defineWaves(waves) {
    this._waves = waves;
    this._complete = false;
    this._currentWave = -1;
  }
  start() {
    if (this._waves.length === 0) return;
    this._complete = false;
    this._startNextWave();
  }
  notifyDeath() {
    this._activeCount--;
    if (this._activeCount < 0) this._activeCount = 0;
    this._checkWaveCleared();
  }
  isComplete() {
    return this._complete;
  }
  get currentWave() {
    return this._currentWave;
  }
  get totalWaves() {
    return this._waves.length;
  }
  get activeCount() {
    return this._activeCount;
  }
  onReady() {
    super.onReady();
    if (this.autoStart) this.start();
  }
  onFixedUpdate(dt) {
    if (this._complete) return;
    if (this._betweenWaves) {
      this._betweenWaveTimer -= dt;
      if (this._betweenWaveTimer <= 0) {
        this._betweenWaves = false;
        this._startNextWave();
      }
      return;
    }
    if (!this._spawning) return;
    this._processSpawnQueue(dt);
  }
  _startNextWave() {
    this._currentWave++;
    if (this._currentWave >= this._waves.length) {
      this._complete = true;
      this.allCleared.emit();
      return;
    }
    const wave = this._waves[this._currentWave];
    this._spawnQueue = wave ? [...wave] : [];
    this._currentEntry = null;
    this._spawnedInEntry = 0;
    this._spawnTimer = 0;
    this._spawning = true;
    this._totalSpawnedInWave = 0;
    this.waveStarted.emit(this._currentWave);
    this._advanceEntry();
  }
  _advanceEntry() {
    if (this._spawnQueue.length === 0) {
      this._currentEntry = null;
      this._spawning = false;
      this._checkWaveCleared();
      return;
    }
    this._currentEntry = this._spawnQueue.shift() ?? null;
    this._spawnedInEntry = 0;
    this._spawnTimer = 0;
  }
  _processSpawnQueue(dt) {
    if (!this._currentEntry) return;
    this._spawnTimer += dt;
    const interval = this._currentEntry.delay ?? this.spawnInterval;
    while (this._spawnTimer >= interval && this._currentEntry) {
      this._spawnTimer -= interval;
      this._activeCount++;
      this.spawnRequested.emit({
        type: this._currentEntry.type,
        wave: this._currentWave,
        index: this._totalSpawnedInWave
      });
      this._totalSpawnedInWave++;
      this._spawnedInEntry++;
      if (this._spawnedInEntry >= this._currentEntry.count) {
        this._advanceEntry();
      }
    }
  }
  _checkWaveCleared() {
    if (this._activeCount > 0) return;
    if (this._spawning) return;
    if (this._currentEntry !== null) return;
    this.waveCleared.emit(this._currentWave);
    if (this._currentWave >= this._waves.length - 1) {
      this._complete = true;
      this.allCleared.emit();
    } else {
      this._betweenWaves = true;
      this._betweenWaveTimer = this.wavePause;
    }
  }
};

// examples/space-shooter/config.ts
var config_exports = {};
__export(config_exports, {
  BASIC_ENEMY_HP: () => BASIC_ENEMY_HP,
  BASIC_ENEMY_POINTS: () => BASIC_ENEMY_POINTS,
  BASIC_ENEMY_SPEED: () => BASIC_ENEMY_SPEED,
  BOMBER_ENEMY_HP: () => BOMBER_ENEMY_HP,
  BOMBER_ENEMY_POINTS: () => BOMBER_ENEMY_POINTS,
  BOMBER_ENEMY_SPEED: () => BOMBER_ENEMY_SPEED,
  BOMBER_FIRE_INTERVAL: () => BOMBER_FIRE_INTERVAL,
  BOSS_FIRE_INTERVAL: () => BOSS_FIRE_INTERVAL,
  BOSS_HP: () => BOSS_HP,
  BOSS_POINTS: () => BOSS_POINTS,
  BOSS_SPEED: () => BOSS_SPEED,
  BOSS_WAVE_INTERVAL: () => BOSS_WAVE_INTERVAL,
  COLLISION_GROUPS: () => COLLISION_GROUPS,
  ENEMY_BULLET_SPEED: () => ENEMY_BULLET_SPEED,
  GAME_HEIGHT: () => GAME_HEIGHT,
  GAME_WIDTH: () => GAME_WIDTH,
  INPUT_BINDINGS: () => INPUT_BINDINGS,
  PLAYER_BULLET_SPEED: () => PLAYER_BULLET_SPEED,
  PLAYER_FIRE_RATE: () => PLAYER_FIRE_RATE,
  PLAYER_INVINCIBILITY_DURATION: () => PLAYER_INVINCIBILITY_DURATION,
  PLAYER_MAX_HEALTH: () => PLAYER_MAX_HEALTH,
  PLAYER_RAPID_FIRE_RATE: () => PLAYER_RAPID_FIRE_RATE,
  PLAYER_SPEED: () => PLAYER_SPEED,
  POWERUP_DROP_CHANCE: () => POWERUP_DROP_CHANCE,
  POWERUP_FALL_SPEED: () => POWERUP_FALL_SPEED,
  RAPID_FIRE_DURATION: () => RAPID_FIRE_DURATION,
  SHIELD_DURATION: () => SHIELD_DURATION,
  SPREAD_SHOT_DURATION: () => SPREAD_SHOT_DURATION,
  WEAVER_AMPLITUDE: () => WEAVER_AMPLITUDE,
  WEAVER_ENEMY_HP: () => WEAVER_ENEMY_HP,
  WEAVER_ENEMY_POINTS: () => WEAVER_ENEMY_POINTS,
  WEAVER_ENEMY_SPEED: () => WEAVER_ENEMY_SPEED,
  WEAVER_FREQUENCY: () => WEAVER_FREQUENCY
});
var GAME_WIDTH = 480;
var GAME_HEIGHT = 640;
var PLAYER_SPEED = 250;
var PLAYER_MAX_HEALTH = 3;
var PLAYER_FIRE_RATE = 0.2;
var PLAYER_RAPID_FIRE_RATE = 0.1;
var PLAYER_INVINCIBILITY_DURATION = 2;
var PLAYER_BULLET_SPEED = 500;
var ENEMY_BULLET_SPEED = 250;
var BASIC_ENEMY_SPEED = 120;
var BASIC_ENEMY_HP = 1;
var BASIC_ENEMY_POINTS = 10;
var WEAVER_ENEMY_SPEED = 80;
var WEAVER_ENEMY_HP = 1;
var WEAVER_ENEMY_POINTS = 20;
var WEAVER_AMPLITUDE = 60;
var WEAVER_FREQUENCY = 3;
var BOMBER_ENEMY_SPEED = 70;
var BOMBER_ENEMY_HP = 2;
var BOMBER_ENEMY_POINTS = 30;
var BOMBER_FIRE_INTERVAL = 1.5;
var BOSS_SPEED = 60;
var BOSS_HP = 20;
var BOSS_POINTS = 500;
var BOSS_FIRE_INTERVAL = 0.8;
var BOSS_WAVE_INTERVAL = 3;
var POWERUP_FALL_SPEED = 80;
var POWERUP_DROP_CHANCE = 0.2;
var SHIELD_DURATION = 8;
var RAPID_FIRE_DURATION = 10;
var SPREAD_SHOT_DURATION = 10;
var COLLISION_GROUPS = {
  player: { collidesWith: ["enemies", "eBullets", "powerups"] },
  pBullets: { collidesWith: ["enemies"] },
  enemies: { collidesWith: ["player", "pBullets"] },
  eBullets: { collidesWith: ["player"] },
  powerups: { collidesWith: ["player"] }
};
var INPUT_BINDINGS = {
  left: ["ArrowLeft", "KeyA", "gamepad:left-stick-left", "gamepad:dpad-left"],
  right: ["ArrowRight", "KeyD", "gamepad:left-stick-right", "gamepad:dpad-right"],
  up: ["ArrowUp", "KeyW", "gamepad:left-stick-up", "gamepad:dpad-up"],
  down: ["ArrowDown", "KeyS", "gamepad:left-stick-down", "gamepad:dpad-down"],
  fire: ["Space", "gamepad:a", "gamepad:rt"],
  ui_confirm: ["Enter", "gamepad:a", "gamepad:start"]
};

// packages/sprites/dist/index.js
var AnimatedSprite = class extends Node2D {
  /** The sprite sheet containing frame and animation data. */
  spriteSheet = null;
  /** Animation to auto-play on ready. Set via props pattern: add(AnimatedSprite, { animation: "idle" }). */
  animation = null;
  /** Whether the sprite is drawn centered at its origin. Default: true. */
  centered = true;
  /** Flip the sprite horizontally. */
  flipH = false;
  /** Flip the sprite vertically. */
  flipV = false;
  /** Opacity (0 = invisible, 1 = fully opaque). Default: 1. */
  alpha = 1;
  /** Playback speed multiplier (1 = normal, 2 = double speed). */
  speed = 1;
  // === Signals ===
  /** Fires when a non-looping animation reaches its last frame. Payload: animation name. */
  animationFinished = signal();
  /** Fires when the animation changes. */
  animationChanged = signal();
  /** Fires each time the frame advances. Payload: frame index within animation. */
  frameChanged = signal();
  // === Read-only State ===
  /** Currently playing animation name. Empty string if none. */
  get currentAnimation() {
    return this._currentAnim;
  }
  /** Current frame index within the animation's frames array. */
  get frame() {
    return this._frame;
  }
  /** Set the current frame manually (clamps to valid range). */
  set frame(value) {
    const anim = this._getAnim();
    if (!anim) return;
    this._frame = Math.max(0, Math.min(value, anim.frames.length - 1));
    this.frameChanged.emit(this._frame);
  }
  /** Whether an animation is currently playing. */
  get playing() {
    return this._playing;
  }
  // === Playback Control ===
  /**
   * Play a named animation.
   * @param name - Animation name (must exist in spriteSheet).
   * @param restart - If true, restart even if already playing this animation.
   */
  play(name, restart = false) {
    if (!this.spriteSheet) return;
    if (this._currentAnim === name && this._playing && !restart) return;
    const anim = this.spriteSheet.getAnimation(name);
    if (!anim) {
      throw new Error(
        `Animation "${name}" not found. Available: ${this.spriteSheet.animationNames.join(", ")}`
      );
    }
    const prev = this._currentAnim;
    this._currentAnim = name;
    this._frame = 0;
    this._elapsed = 0;
    this._playing = true;
    if (prev !== name) {
      this.animationChanged.emit({ from: prev, to: name });
    }
  }
  /** Stop playback. Keeps current frame. */
  stop() {
    this._playing = false;
  }
  /** Pause playback. Alias for stop(). */
  pause() {
    this._playing = false;
  }
  // === Lifecycle ===
  onReady() {
    if (this.animation) {
      this.play(this.animation);
    }
  }
  onUpdate(dt) {
    if (!this._playing || !this.spriteSheet) return;
    const anim = this._getAnim();
    if (!anim || anim.frames.length === 0) return;
    this._elapsed += dt * this.speed;
    const frameDuration = 1 / anim.fps;
    while (this._elapsed >= frameDuration) {
      this._elapsed -= frameDuration;
      this._frame++;
      if (this._frame >= anim.frames.length) {
        if (anim.loop) {
          this._frame = 0;
        } else {
          this._frame = anim.frames.length - 1;
          this._playing = false;
          this.animationFinished.emit(this._currentAnim);
          this._elapsed = 0;
          break;
        }
      }
      this.frameChanged.emit(this._frame);
    }
  }
  onDraw(ctx) {
    if (!this.spriteSheet || !this._currentAnim) return;
    const anim = this._getAnim();
    if (!anim || anim.frames.length === 0) return;
    const sheetFrame = anim.frames[this._frame];
    if (sheetFrame === void 0) return;
    const rect = this.spriteSheet.getFrameRect(sheetFrame);
    const w = this.spriteSheet.frameWidth;
    const h = this.spriteSheet.frameHeight;
    if (this.alpha < 1) ctx.setAlpha(this.alpha);
    this._drawOffset._set(this.centered ? -w / 2 : 0, this.centered ? -h / 2 : 0);
    ctx.image(this.spriteSheet.texture, this._drawOffset, {
      sourceRect: rect,
      flipH: this.flipH,
      flipV: this.flipV
    });
  }
  // === Internal ===
  _currentAnim = "";
  _frame = 0;
  _playing = false;
  _elapsed = 0;
  _drawOffset = new Vec2(0, 0);
  _getAnim() {
    return this.spriteSheet?.getAnimation(this._currentAnim);
  }
};
var Sprite = class extends Node2D {
  /** Texture asset name (loaded via game.assets). */
  texture = "";
  /** Source rectangle within the texture (for manual frame selection). */
  sourceRect = null;
  /** Whether the sprite is drawn centered at its origin. Default: true. */
  centered = true;
  /** Flip the sprite horizontally. */
  flipH = false;
  /** Flip the sprite vertically. */
  flipV = false;
  /** Opacity (0 = invisible, 1 = fully opaque). Default: 1. */
  alpha = 1;
  /** Pre-allocated draw offset vector. Updated each draw. */
  _drawOffset = new Vec2(0, 0);
  onDraw(ctx) {
    if (!this.texture) return;
    const w = this._displayWidth();
    const h = this._displayHeight();
    if (w === 0 || h === 0) return;
    if (this.alpha < 1) ctx.setAlpha(this.alpha);
    this._drawOffset._set(this.centered ? -w / 2 : 0, this.centered ? -h / 2 : 0);
    ctx.image(this.texture, this._drawOffset, {
      sourceRect: this.sourceRect ?? void 0,
      flipH: this.flipH,
      flipV: this.flipV
    });
  }
  /** Compute display width from sourceRect or loaded texture. */
  _displayWidth() {
    if (this.sourceRect) return this.sourceRect.width;
    const img = this.game?.assets.getImage(this.texture);
    return img?.width ?? 0;
  }
  /** Compute display height from sourceRect or loaded texture. */
  _displayHeight() {
    if (this.sourceRect) return this.sourceRect.height;
    const img = this.game?.assets.getImage(this.texture);
    return img?.height ?? 0;
  }
};
var SpriteSheet = class _SpriteSheet {
  texture;
  frameWidth;
  frameHeight;
  columns;
  rows;
  margin;
  spacing;
  _frameRects;
  _animations;
  constructor(config) {
    this.texture = config.texture;
    this.frameWidth = config.frameWidth;
    this.frameHeight = config.frameHeight;
    this.columns = config.columns;
    this.margin = config.margin ?? 0;
    this.spacing = config.spacing ?? 0;
    const maxFrame = this._findMaxFrame(config.animations);
    this.rows = config.rows ?? Math.ceil((maxFrame + 1) / this.columns);
    this._frameRects = [];
    const totalFrames = this.columns * this.rows;
    for (let i = 0; i < totalFrames; i++) {
      const col = i % this.columns;
      const row = Math.floor(i / this.columns);
      this._frameRects.push(
        new Rect(
          this.margin + col * (this.frameWidth + this.spacing),
          this.margin + row * (this.frameHeight + this.spacing),
          this.frameWidth,
          this.frameHeight
        )
      );
    }
    this._animations = /* @__PURE__ */ new Map();
    for (const [name, anim] of Object.entries(config.animations ?? {})) {
      this._animations.set(name, {
        name,
        frames: Object.freeze([...anim.frames]),
        fps: anim.fps ?? 10,
        loop: anim.loop ?? true
      });
    }
  }
  /** Get the source rectangle for a frame index. Cached — zero allocation. */
  getFrameRect(index) {
    return this._frameRects[index] ?? this._frameRects[0];
  }
  /** Get a named animation. Returns undefined if not found. */
  getAnimation(name) {
    return this._animations.get(name);
  }
  /** Check if an animation exists. */
  hasAnimation(name) {
    return this._animations.has(name);
  }
  /** Get all animation names. */
  get animationNames() {
    return [...this._animations.keys()];
  }
  /** Total number of frames in the grid. */
  get frameCount() {
    return this._frameRects.length;
  }
  /**
   * Create a SpriteSheet from a TextureAtlas with string-named animation frames.
   *
   * Instead of specifying grid layout (columns, spacing) and mapping frame names
   * to grid indices manually, this factory takes frame names directly and looks
   * up their source rectangles from the atlas.
   *
   * All referenced frames must have the same dimensions (width and height).
   *
   * @example
   * ```ts
   * const atlas = TextureAtlas.fromXml(xml, "characters");
   * const sheet = SpriteSheet.fromAtlas(atlas, {
   *   idle: { frames: ["character_green_idle"], fps: 1 },
   *   walk: { frames: ["character_green_walk_a", "character_green_walk_b"], fps: 6 },
   *   jump: { frames: ["character_green_jump"], fps: 1, loop: false },
   * });
   * ```
   */
  static fromAtlas(atlas, animations) {
    const uniqueFrames = [];
    const nameToIndex = /* @__PURE__ */ new Map();
    for (const anim of Object.values(animations)) {
      for (const name of anim.frames) {
        if (!nameToIndex.has(name)) {
          nameToIndex.set(name, uniqueFrames.length);
          uniqueFrames.push(name);
        }
      }
    }
    if (uniqueFrames.length === 0) {
      throw new Error("SpriteSheet.fromAtlas: no frames specified in animations.");
    }
    const atlasRects = [];
    const firstName = uniqueFrames[0];
    const firstRect = atlas.getFrameOrThrow(firstName);
    atlasRects.push(firstRect);
    for (let i = 1; i < uniqueFrames.length; i++) {
      const frameName = uniqueFrames[i];
      const rect = atlas.getFrameOrThrow(frameName);
      if (rect.width !== firstRect.width || rect.height !== firstRect.height) {
        throw new Error(
          `SpriteSheet.fromAtlas: frame "${frameName}" is ${rect.width}x${rect.height}, but expected ${firstRect.width}x${firstRect.height} (all frames must be the same size).`
        );
      }
      atlasRects.push(rect);
    }
    const indexedAnimations = {};
    for (const [animName, anim] of Object.entries(animations)) {
      indexedAnimations[animName] = {
        frames: anim.frames.map((name) => nameToIndex.get(name)),
        fps: anim.fps,
        loop: anim.loop
      };
    }
    const sheet = new _SpriteSheet({
      texture: atlas.texture,
      frameWidth: firstRect.width,
      frameHeight: firstRect.height,
      columns: uniqueFrames.length,
      rows: 1,
      animations: indexedAnimations
    });
    sheet._frameRects = atlasRects;
    return sheet;
  }
  /**
   * Create a SpriteSheet from JSON config + image dimensions.
   * Convenience for when columns isn't known ahead of time.
   */
  static fromJSON(json, imageWidth) {
    const columns = json.columns ?? (imageWidth ? Math.floor(imageWidth / json.frameWidth) : 1);
    return new _SpriteSheet({ ...json, columns });
  }
  _findMaxFrame(animations) {
    if (!animations) return 0;
    let max = 0;
    for (const anim of Object.values(animations)) {
      for (const f of anim.frames) {
        if (f > max) max = f;
      }
    }
    return max;
  }
};
var TextureAtlas = class _TextureAtlas {
  /** The texture asset name (image file). */
  texture;
  _frames;
  constructor(texture, frames) {
    this.texture = texture;
    this._frames = frames;
  }
  /** Get the source rectangle for a named frame. Returns undefined if not found. */
  getFrame(name) {
    return this._frames.get(name);
  }
  /** Get the source rectangle for a named frame. Throws if not found. */
  getFrameOrThrow(name) {
    const rect = this._frames.get(name);
    if (!rect) {
      throw new Error(`Frame "${name}" not found in texture atlas.`);
    }
    return rect;
  }
  /** Check if a frame exists. */
  hasFrame(name) {
    return this._frames.has(name);
  }
  /** Get all frames whose names start with the given prefix. */
  getFramesByPrefix(prefix) {
    const results = [];
    for (const [name, rect] of this._frames) {
      if (name.startsWith(prefix)) {
        results.push({ name, rect });
      }
    }
    return results;
  }
  /** All frame names in insertion order. */
  get frameNames() {
    return [...this._frames.keys()];
  }
  /** Total number of frames. */
  get frameCount() {
    return this._frames.size;
  }
  /**
   * Parse a Kenney-style XML texture atlas.
   *
   * ```xml
   * <TextureAtlas imagePath="sprites.png">
   *   <SubTexture name="paddle_01.png" x="0" y="794" width="520" height="140"/>
   * </TextureAtlas>
   * ```
   *
   * @param xml - The XML string to parse.
   * @param texture - Optional texture name override. If omitted, uses the `imagePath` attribute.
   */
  static fromXml(xml, texture) {
    const doc = parseXml(xml);
    const root = doc.documentElement;
    if (root.tagName !== "TextureAtlas") {
      throw new Error(`Expected root <TextureAtlas> element, got <${root.tagName}>.`);
    }
    const textureName = texture ?? root.getAttribute("imagePath") ?? "unknown";
    const frames = /* @__PURE__ */ new Map();
    for (let i = 0; i < root.children.length; i++) {
      const child = root.children[i];
      if (child.tagName !== "SubTexture") continue;
      const name = child.getAttribute("name");
      if (!name) continue;
      const x = Number.parseInt(child.getAttribute("x") ?? "0", 10);
      const y = Number.parseInt(child.getAttribute("y") ?? "0", 10);
      const w = Number.parseInt(child.getAttribute("width") ?? "0", 10);
      const h = Number.parseInt(child.getAttribute("height") ?? "0", 10);
      frames.set(name, new Rect(x, y, w, h));
    }
    return new _TextureAtlas(textureName, frames);
  }
};
function parseXml(xml) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, "text/xml");
  const err = doc.querySelector("parsererror");
  if (err) {
    throw new Error(`XML parse error: ${err.textContent}`);
  }
  return doc;
}

// examples/space-shooter/sprites.ts
var tilesetAtlas;
var PLAYER_SCALE_X = 40 / 99;
var PLAYER_SCALE_Y = 30 / 75;
var BASIC_ENEMY_SCALE_X = 36 / 93;
var BASIC_ENEMY_SCALE_Y = 32 / 84;
var WEAVER_ENEMY_SCALE_X = 36 / 104;
var WEAVER_ENEMY_SCALE_Y = 28 / 84;
var BOMBER_ENEMY_SCALE_X = 36 / 103;
var BOMBER_ENEMY_SCALE_Y = 28 / 84;
var BOSS_SCALE = 60 / 91;
var PLAYER_BULLET_SCALE_X = 6 / 9;
var PLAYER_BULLET_SCALE_Y = 20 / 54;
var ENEMY_BULLET_SCALE_X = 6 / 9;
var ENEMY_BULLET_SCALE_Y = 20 / 54;
var SPREAD_BULLET_SCALE_X = 8 / 13;
var SPREAD_BULLET_SCALE_Y = 20 / 57;
var POWERUP_SCALE = 24 / 34;
var SHIELD_SCALE_X = 50 / 133;
var SHIELD_SCALE_Y = 40 / 108;
var STAR_SCALE = 8 / 25;
var FRAME = {
  PLAYER: "playerShip1_blue.png",
  BASIC_ENEMY: "enemyBlack1.png",
  WEAVER_ENEMY: "enemyBlue2.png",
  BOMBER_ENEMY: "enemyRed3.png",
  BOSS: "ufoRed.png",
  PLAYER_BULLET: "laserBlue01.png",
  ENEMY_BULLET: "laserRed01.png",
  SPREAD_BULLET: "laserGreen02.png",
  POWERUP_SHIELD: "powerupBlue_shield.png",
  POWERUP_RAPID: "powerupBlue_bolt.png",
  POWERUP_SPREAD: "powerupGreen_star.png",
  SHIELD_EFFECT: "shield1.png",
  STAR1: "star1.png",
  STAR2: "star2.png",
  STAR3: "star3.png"
};
var particleSheet = new SpriteSheet({
  texture: "particles",
  frameWidth: 64,
  frameHeight: 64,
  columns: 9,
  rows: 2,
  animations: {
    flash: { frames: [0, 1, 2, 3, 4, 5, 6, 7, 8], fps: 30, loop: false },
    explosion: { frames: [9, 10, 11, 12, 13, 14, 15, 16, 17], fps: 24, loop: false }
  }
});
function loadAtlas(game) {
  tilesetAtlas = TextureAtlas.fromXml(game.assets.require("tileset"), "tileset");
}

// packages/jsx/dist/chunk-SWBEXHIT.js
var REF_BRAND = /* @__PURE__ */ Symbol("Ref");
function isRef(value) {
  return value != null && typeof value === "object" && REF_BRAND in value;
}
var RESOLVE_BUILD_REFS3 = /* @__PURE__ */ Symbol.for("quintus:resolveBuildRefs");
var _stringRefs = /* @__PURE__ */ new Map();
var _pendingDollarRefs = [];
function registerStringRef(name, node) {
  _stringRefs.set(name, node);
}
function queueDollarRef(node, key, refName) {
  _pendingDollarRefs.push({ node, key, refName });
}
function resolveDollarRefs() {
  let error = null;
  for (const pending of _pendingDollarRefs) {
    const target = _stringRefs.get(pending.refName);
    if (!target) {
      const available = [..._stringRefs.keys()];
      error = new Error(
        `Unresolved dollar ref "$${pending.refName}" on "${pending.key}". Available refs in this build(): [${available.map((r) => `"${r}"`).join(", ")}]`
      );
      break;
    }
    pending.node[pending.key] = target;
  }
  _pendingDollarRefs.length = 0;
  _stringRefs.clear();
  if (error) throw error;
}
globalThis[RESOLVE_BUILD_REFS3] = resolveDollarRefs;
var COLOR_PROPS = /* @__PURE__ */ new Set([
  "color",
  "fillColor",
  "backgroundColor",
  "hoverColor",
  "pressedColor",
  "borderColor",
  "textColor"
]);
function applyProp(node, key, value) {
  const existing = node[key];
  if (typeof value === "function" && existing instanceof Signal) {
    existing.connect(value);
    return;
  }
  if (typeof value === "string" && value.startsWith("$")) {
    queueDollarRef(node, key, value.slice(1));
    return;
  }
  if (isRef(value)) {
    node[key] = value.current;
    return;
  }
  if (Array.isArray(value) && value.length === 2 && typeof value[0] === "number" && typeof value[1] === "number") {
    node[key] = new Vec2(value[0], value[1]);
    return;
  }
  if (typeof value === "string" && COLOR_PROPS.has(key)) {
    node[key] = Color.fromHex(value);
    return;
  }
  if (key === "scale" && typeof value === "number") {
    node[key] = new Vec2(value, value);
    return;
  }
  node[key] = value;
}
var CURRENT_BUILD_OWNER3 = /* @__PURE__ */ Symbol.for("quintus:currentBuildOwner");
var Fragment = /* @__PURE__ */ Symbol("Fragment");
function flattenChildren(children) {
  const result = [];
  for (const child of children) {
    if (child == null || child === false) continue;
    if (Array.isArray(child)) {
      result.push(...flattenChildren(child));
    } else if (child instanceof Node) {
      result.push(child);
    }
  }
  return result;
}
function _createElement(type, props, children, key) {
  if (type === Fragment) {
    return children;
  }
  if (typeof type === "function" && !(IS_NODE_CLASS in type)) {
    const fn = type;
    const mergedProps = { ...props, children };
    return fn(mergedProps);
  }
  if (typeof type === "function" && type.prototype instanceof Scene) {
    throw new Error(
      `Cannot use Scene class "${type.name}" in JSX. Scenes are created via game.start().`
    );
  }
  const node = new type();
  if (key != null) node.name = String(key);
  if (props) {
    for (const [k, value] of Object.entries(props)) {
      if (k === "ref") {
        if (typeof value === "string") {
          registerStringRef(value, node);
          const g = globalThis;
          const owner = g[CURRENT_BUILD_OWNER3];
          if (!owner) throw new Error(`ref="${value}" can only be used inside build()`);
          if (!(value in owner))
            throw new Error(
              `ref="${value}": no property "${value}" on ${owner.constructor.name}`
            );
          owner[value] = node;
        } else if (typeof value === "function") {
          value(node);
        } else if (isRef(value)) {
          value.current = node;
        }
        continue;
      }
      if (k === "children" || k === "key") continue;
      applyProp(node, k, value);
    }
  }
  for (const child of children) {
    node.add(child);
  }
  return node;
}
function jsx(type, props, key) {
  const rawChildren = props?.children;
  const children = rawChildren ? flattenChildren(Array.isArray(rawChildren) ? rawChildren : [rawChildren]) : [];
  return _createElement(type, props, children, key);
}

// examples/space-shooter/entities/explosion.tsx
var FLASH_DURATION = 9 / 30;
var EXPLOSION_DURATION = 9 / 24;
var ParticleEffect = class extends Node2D {
  _returnPool = null;
  _elapsed = 0;
  _duration = 0;
  sprite;
  build() {
    return /* @__PURE__ */ jsx(AnimatedSprite, { ref: "sprite", spriteSheet: particleSheet });
  }
  onFixedUpdate(dt) {
    this._elapsed += dt;
    if (this._elapsed >= this._duration && this._duration > 0) {
      this._recycle();
    }
  }
  reset() {
    this.scale._set(1, 1);
    this._elapsed = 0;
    this._duration = 0;
  }
  _recycle() {
    if (!this.isInsideTree || !this._returnPool) return;
    this._returnPool.release(this);
  }
};
var flashPool = new NodePool(ParticleEffect, 20);
var explosionPool = new NodePool(ParticleEffect, 15);
function spawnFlash(parent, worldPoint) {
  const fx = flashPool.acquire();
  fx._returnPool = flashPool;
  fx.position._set(worldPoint.x - parent.position.x, worldPoint.y - parent.position.y);
  fx.scale._set(0.5, 0.5);
  parent.add(fx);
  fx.sprite.play("flash", true);
  fx._elapsed = 0;
  fx._duration = FLASH_DURATION;
}
function spawnExplosion(scene, pos, sizeScale = 1) {
  const fx = explosionPool.acquire();
  fx._returnPool = explosionPool;
  fx.position._set(pos.x, pos.y);
  fx.scale._set(sizeScale, sizeScale);
  scene.add(fx);
  fx.sprite.play("explosion", true);
  fx._elapsed = 0;
  fx._duration = EXPLOSION_DURATION;
}

// examples/space-shooter/entities/basic-enemy.tsx
var DamageableActor = Damageable(Actor, { invincibilityDuration: 0, deathTween: false });
var BASIC_ENEMY_SHAPE = Shape.polygon([
  new Vec2(-8, -15),
  new Vec2(8, -15),
  new Vec2(17, 0),
  new Vec2(8, 15),
  new Vec2(-8, 15),
  new Vec2(-17, 0)
]);
var BasicEnemy = class extends DamageableActor {
  collisionGroup = "enemies";
  solid = true;
  gravity = 0;
  applyGravity = false;
  maxHealth = BASIC_ENEMY_HP;
  points = BASIC_ENEMY_POINTS;
  build() {
    return /* @__PURE__ */ jsx(Fragment, { children: [
      /* @__PURE__ */ jsx(CollisionShape, { shape: BASIC_ENEMY_SHAPE }),
      /* @__PURE__ */ jsx(
        Sprite,
        {
          texture: "tileset",
          sourceRect: tilesetAtlas.getFrameOrThrow(FRAME.BASIC_ENEMY),
          scale: [BASIC_ENEMY_SCALE_X, BASIC_ENEMY_SCALE_Y]
        }
      )
    ] });
  }
  onReady() {
    super.onReady();
    this.tag("enemy");
  }
  onFixedUpdate(dt) {
    this.velocity._set(0, BASIC_ENEMY_SPEED);
    this.move(dt);
    if (this.position.y > this.game.height + 40) {
      this.position._set(this.position.x, -30);
      const world = this._getWorld();
      if (world) world.updatePosition(this);
    }
  }
  takeDamage(amount, hitPoint) {
    if (this.isDead() || this.isInvincible()) return;
    const willDie = this.health <= amount;
    if (willDie) {
      this.game.audio.play("enemy_die", { bus: "sfx" });
    } else {
      this.game.audio.play("enemy_hit", { bus: "sfx", volume: 0.5 });
      spawnFlash(this, hitPoint ?? this.position);
    }
    super.takeDamage(amount);
  }
};

// examples/space-shooter/entities/enemy-bullet.tsx
var EnemyBullet = class extends Bullet {
  collisionGroup = "eBullets";
  build() {
    return /* @__PURE__ */ jsx(Fragment, { children: [
      /* @__PURE__ */ jsx(CollisionShape, { shape: Shape.rect(5, 16) }),
      /* @__PURE__ */ jsx(
        Sprite,
        {
          texture: "tileset",
          sourceRect: tilesetAtlas.getFrameOrThrow(FRAME.ENEMY_BULLET),
          scale: [ENEMY_BULLET_SCALE_X, ENEMY_BULLET_SCALE_Y]
        }
      )
    ] });
  }
  onReady() {
    this.setReleaser((b) => enemyBulletPool.release(b));
    this.collided.connect((info) => {
      if (info.collider.hasTag("player")) {
        info.collider.takeDamage(1);
      }
    });
    super.onReady();
  }
};
var enemyBulletPool = new NodePool(EnemyBullet, 50);

// examples/space-shooter/entities/bomber-enemy.tsx
var DamageableActor2 = Damageable(Actor, { invincibilityDuration: 0, deathTween: false });
var BOMBER_ENEMY_SHAPE = Shape.polygon([
  new Vec2(-8, -13),
  new Vec2(8, -13),
  new Vec2(17, 0),
  new Vec2(8, 13),
  new Vec2(-8, 13),
  new Vec2(-17, 0)
]);
var BomberEnemy = class extends DamageableActor2 {
  collisionGroup = "enemies";
  solid = true;
  gravity = 0;
  applyGravity = false;
  maxHealth = BOMBER_ENEMY_HP;
  points = BOMBER_ENEMY_POINTS;
  _fireTimer = 0;
  build() {
    return /* @__PURE__ */ jsx(Fragment, { children: [
      /* @__PURE__ */ jsx(CollisionShape, { shape: BOMBER_ENEMY_SHAPE }),
      /* @__PURE__ */ jsx(
        Sprite,
        {
          texture: "tileset",
          sourceRect: tilesetAtlas.getFrameOrThrow(FRAME.BOMBER_ENEMY),
          scale: [BOMBER_ENEMY_SCALE_X, BOMBER_ENEMY_SCALE_Y]
        }
      )
    ] });
  }
  onReady() {
    super.onReady();
    this.tag("enemy");
  }
  onFixedUpdate(dt) {
    this.velocity = new Vec2(0, BOMBER_ENEMY_SPEED);
    this.move(dt);
    this._fireTimer += dt;
    if (this._fireTimer >= BOMBER_FIRE_INTERVAL) {
      this._fireTimer -= BOMBER_FIRE_INTERVAL;
      this._dropBomb();
    }
    if (this.position.y > this.game.height + 40) {
      this.position._set(this.position.x, -30);
      const world = this._getWorld();
      if (world) world.updatePosition(this);
    }
  }
  takeDamage(amount, hitPoint) {
    if (this.isDead() || this.isInvincible()) return;
    const willDie = this.health <= amount;
    if (willDie) {
      this.game.audio.play("enemy_die", { bus: "sfx" });
    } else {
      this.game.audio.play("enemy_hit", { bus: "sfx", volume: 0.5 });
      spawnFlash(this, hitPoint ?? this.position);
    }
    super.takeDamage(amount);
  }
  _dropBomb() {
    if (!this.isInsideTree) return;
    this.game.audio.play("enemy_shoot", { bus: "sfx" });
    const bullet = enemyBulletPool.acquire();
    bullet.fire(new Vec2(this.position.x, this.position.y + 16), Math.PI / 2, {
      speed: ENEMY_BULLET_SPEED,
      damage: 1,
      lifetime: 0
    });
    this.scene.add(bullet);
  }
};

// examples/space-shooter/entities/boss.tsx
var DamageableActor3 = Damageable(Actor, { invincibilityDuration: 0, deathTween: false });
var BOSS_HALF_WIDTH = 30;
var BOSS_RADIUS = 28;
var Boss = class extends DamageableActor3 {
  collisionGroup = "enemies";
  solid = true;
  gravity = 0;
  applyGravity = false;
  maxHealth = BOSS_HP;
  points = BOSS_POINTS;
  _fireTimer = 0;
  _movingRight = true;
  build() {
    return /* @__PURE__ */ jsx(Fragment, { children: [
      /* @__PURE__ */ jsx(CollisionShape, { shape: Shape.circle(BOSS_RADIUS) }),
      /* @__PURE__ */ jsx(
        Sprite,
        {
          texture: "tileset",
          sourceRect: tilesetAtlas.getFrameOrThrow(FRAME.BOSS),
          scale: [BOSS_SCALE, BOSS_SCALE]
        }
      )
    ] });
  }
  onReady() {
    super.onReady();
    this.tag("enemy");
    this.tag("boss");
  }
  onFixedUpdate(dt) {
    if (this._movingRight) {
      this.velocity = new Vec2(BOSS_SPEED, 0);
      if (this.position.x >= this.game.width - BOSS_HALF_WIDTH) {
        this._movingRight = false;
      }
    } else {
      this.velocity = new Vec2(-BOSS_SPEED, 0);
      if (this.position.x <= BOSS_HALF_WIDTH) {
        this._movingRight = true;
      }
    }
    this.move(dt);
    this._fireTimer += dt;
    if (this._fireTimer >= BOSS_FIRE_INTERVAL) {
      this._fireTimer -= BOSS_FIRE_INTERVAL;
      this._fireSpread();
    }
  }
  takeDamage(amount, hitPoint) {
    if (this.isDead() || this.isInvincible()) return;
    const willDie = this.health <= amount;
    if (willDie) {
      this.game.audio.play("boss_die", { bus: "sfx" });
    } else {
      this.game.audio.play("enemy_hit", { bus: "sfx", volume: 0.5 });
      spawnFlash(this, hitPoint ?? this.position);
    }
    super.takeDamage(amount);
  }
  _fireSpread() {
    if (!this.isInsideTree) return;
    this.game.audio.play("enemy_shoot", { bus: "sfx" });
    const spawnPos = new Vec2(this.position.x, this.position.y + 30);
    const bulletCfg = { speed: ENEMY_BULLET_SPEED, damage: 1, lifetime: 0 };
    for (const spreadAngle of [-0.3, 0, 0.3]) {
      const bullet = enemyBulletPool.acquire();
      bullet.fire(spawnPos, Math.PI / 2 - spreadAngle, bulletCfg);
      this.scene.add(bullet);
    }
  }
};

// examples/space-shooter/state.ts
var gameState = reactiveState({
  score: 0,
  lives: 3,
  wave: 1,
  shieldActive: false,
  spreadShot: false,
  rapidFire: false
});

// examples/space-shooter/entities/player-bullet.tsx
var PlayerBullet = class extends Bullet {
  collisionGroup = "pBullets";
  /** Angle offset for spread bullets (radians). Informational only -- angle is set via fire(). */
  angleOffset = 0;
  /** Whether this is a spread bullet. */
  isSpread = false;
  sprite;
  build() {
    return /* @__PURE__ */ jsx(Fragment, { children: [
      /* @__PURE__ */ jsx(CollisionShape, { shape: Shape.rect(5, 16) }),
      /* @__PURE__ */ jsx(
        Sprite,
        {
          ref: "sprite",
          texture: "tileset",
          sourceRect: tilesetAtlas.getFrameOrThrow(FRAME.PLAYER_BULLET),
          scale: [PLAYER_BULLET_SCALE_X, PLAYER_BULLET_SCALE_Y]
        }
      )
    ] });
  }
  onReady() {
    this.setReleaser((b) => playerBulletPool.release(b));
    this.collided.connect((info) => {
      if (info.collider.hasTag("enemy")) {
        const enemy = info.collider;
        const ex = info.collider.position.x;
        const ey = info.collider.position.y;
        const t = 0.15;
        enemy.takeDamage(
          1,
          new Vec2(
            this.position.x + (ex - this.position.x) * t,
            this.position.y + (ey - this.position.y) * t
          )
        );
      }
    });
    super.onReady();
  }
  reset() {
    super.reset();
    this.angleOffset = 0;
    this.isSpread = false;
  }
};
var playerBulletPool = new NodePool(PlayerBullet, 100);

// examples/space-shooter/entities/player.tsx
var DamageableActor4 = Damageable(Actor, {
  maxHealth: PLAYER_MAX_HEALTH,
  invincibilityDuration: PLAYER_INVINCIBILITY_DURATION,
  deathTween: false
});
var HALF_WIDTH = 20;
var HALF_HEIGHT = 15;
var SPREAD_ANGLE = Math.PI / 12;
var PLAYER_SHAPE = Shape.polygon([
  new Vec2(0, -14),
  // nose
  new Vec2(18, 4),
  // right wing
  new Vec2(10, 14),
  // right engine
  new Vec2(-10, 14),
  // left engine
  new Vec2(-18, 4)
  // left wing
]);
var Player = class extends DamageableActor4 {
  collisionGroup = "player";
  solid = true;
  gravity = 0;
  applyGravity = false;
  shieldActive = false;
  spreadShot = false;
  rapidFire = false;
  _fireTimer = 0;
  sprite;
  build() {
    return /* @__PURE__ */ jsx(Fragment, { children: [
      /* @__PURE__ */ jsx(CollisionShape, { shape: PLAYER_SHAPE }),
      /* @__PURE__ */ jsx(
        Sprite,
        {
          ref: "sprite",
          texture: "tileset",
          sourceRect: tilesetAtlas.getFrameOrThrow(FRAME.PLAYER),
          scale: [PLAYER_SCALE_X, PLAYER_SCALE_Y]
        }
      )
    ] });
  }
  onReady() {
    super.onReady();
    this.tag("player");
  }
  onFixedUpdate(dt) {
    super.onFixedUpdate(dt);
    const hAxis = this.game.input.getAxis("left", "right");
    const vAxis = this.game.input.getAxis("up", "down");
    this.velocity = new Vec2(hAxis * PLAYER_SPEED, vAxis * PLAYER_SPEED);
    this.move(dt);
    const px = Math.max(HALF_WIDTH, Math.min(this.game.width - HALF_WIDTH, this.position.x));
    const py = Math.max(HALF_HEIGHT, Math.min(this.game.height - HALF_HEIGHT, this.position.y));
    if (px !== this.position.x || py !== this.position.y) {
      this.position._set(px, py);
      const world = this._getWorld();
      if (world) world.updatePosition(this);
    }
    this._fireTimer -= dt;
    if (this.game.input.isPressed("fire") && this._fireTimer <= 0) {
      this._fire();
      const rate = this.rapidFire ? PLAYER_RAPID_FIRE_RATE : PLAYER_FIRE_RATE;
      this._fireTimer = rate;
    }
  }
  takeDamage(amount) {
    if (this.shieldActive) return;
    if (this.isDead() || this.isInvincible()) return;
    this.game.audio.play("player_hit", { bus: "sfx" });
    super.takeDamage(amount);
    gameState.lives = this.health;
  }
  /**
   * Design decision -- Spread shot angle mapping:
   * -PI/2 = straight up in the Bullet rotation frame. The offset rotates
   * from vertical: -SPREAD_ANGLE goes left, +SPREAD_ANGLE goes right.
   */
  _fire() {
    this.game.audio.play("player_shoot", { bus: "sfx" });
    const spawnPos = new Vec2(this.position.x, this.position.y - HALF_HEIGHT);
    const bulletCfg = { speed: PLAYER_BULLET_SPEED, damage: 1, lifetime: 0 };
    if (this.spreadShot) {
      for (const offset of [-SPREAD_ANGLE, 0, SPREAD_ANGLE]) {
        const bullet = playerBulletPool.acquire();
        bullet.isSpread = true;
        bullet.angleOffset = offset;
        bullet.fire(spawnPos, -Math.PI / 2 + offset, bulletCfg);
        this.scene.add(bullet);
      }
    } else {
      const bullet = playerBulletPool.acquire();
      bullet.fire(spawnPos, -Math.PI / 2, bulletCfg);
      this.scene.add(bullet);
    }
  }
};

// examples/space-shooter/entities/power-up.tsx
var POWERUP_FRAMES = {
  shield: FRAME.POWERUP_SHIELD,
  rapid: FRAME.POWERUP_RAPID,
  spread: FRAME.POWERUP_SPREAD
};
var PowerUp = class extends Pickup {
  collisionGroup = "powerups";
  collectTag = "player";
  bobAmount = 0;
  popScale = 1.5;
  popDuration = 0.15;
  powerUpType = "shield";
  build() {
    const frame = POWERUP_FRAMES[this.powerUpType];
    return /* @__PURE__ */ jsx(Fragment, { children: [
      /* @__PURE__ */ jsx(CollisionShape, { shape: Shape.rect(12, 12) }),
      /* @__PURE__ */ jsx(
        Sprite,
        {
          texture: "tileset",
          sourceRect: tilesetAtlas.getFrameOrThrow(frame),
          scale: [POWERUP_SCALE, POWERUP_SCALE]
        }
      )
    ] });
  }
  onFixedUpdate(dt) {
    super.onFixedUpdate(dt);
    this.position._set(this.position.x, this.position.y + POWERUP_FALL_SPEED * dt);
    const world = this._getWorld();
    if (world) world.updatePosition(this);
    if (this.position.y > this.game.height + 20) {
      this.destroy();
    }
  }
};

// examples/space-shooter/entities/starfield.tsx
var STAR_FRAMES = [FRAME.STAR1, FRAME.STAR2, FRAME.STAR3];
var LAYER_COUNT = 2;
var STARS_PER_LAYER = 15;
var LAYER_SPEEDS = [40, 80];
var LAYER_SCALES = [STAR_SCALE * 0.6, STAR_SCALE];
var Star = class extends Node2D {
  speed = 0;
  onFixedUpdate(dt) {
    this.position._set(this.position.x, this.position.y + this.speed * dt);
    if (this.position.y > this.game.height + 10) {
      this.position._set(this.position.x, -10);
    }
  }
};
var Starfield = class extends Node {
  onReady() {
    for (let layer = 0; layer < LAYER_COUNT; layer++) {
      const speed = LAYER_SPEEDS[layer] ?? 0;
      const sc = LAYER_SCALES[layer] ?? STAR_SCALE;
      for (let i = 0; i < STARS_PER_LAYER; i++) {
        const star = new Star();
        star.speed = speed;
        const frameIdx = (layer * STARS_PER_LAYER + i) % STAR_FRAMES.length;
        const frame = STAR_FRAMES[frameIdx] ?? FRAME.STAR1;
        const x = this.game.random.next() * this.game.width;
        const y = this.game.random.next() * this.game.height;
        star.position = new Vec2(x, y);
        const sprite = new Sprite();
        sprite.texture = "tileset";
        sprite.sourceRect = tilesetAtlas.getFrameOrThrow(frame);
        sprite.scale = new Vec2(sc, sc);
        star.add(sprite);
        this.add(star);
      }
    }
  }
};

// examples/space-shooter/entities/weaver-enemy.tsx
var DamageableActor5 = Damageable(Actor, { invincibilityDuration: 0, deathTween: false });
var WEAVER_ENEMY_SHAPE = Shape.polygon([
  new Vec2(-8, -13),
  new Vec2(8, -13),
  new Vec2(17, 0),
  new Vec2(8, 13),
  new Vec2(-8, 13),
  new Vec2(-17, 0)
]);
var WeaverEnemy = class extends DamageableActor5 {
  collisionGroup = "enemies";
  solid = true;
  gravity = 0;
  applyGravity = false;
  maxHealth = WEAVER_ENEMY_HP;
  points = WEAVER_ENEMY_POINTS;
  /** Starting X position (sine oscillation center). */
  startX = 0;
  _elapsed = 0;
  build() {
    return /* @__PURE__ */ jsx(Fragment, { children: [
      /* @__PURE__ */ jsx(CollisionShape, { shape: WEAVER_ENEMY_SHAPE }),
      /* @__PURE__ */ jsx(
        Sprite,
        {
          texture: "tileset",
          sourceRect: tilesetAtlas.getFrameOrThrow(FRAME.WEAVER_ENEMY),
          scale: [WEAVER_ENEMY_SCALE_X, WEAVER_ENEMY_SCALE_Y]
        }
      )
    ] });
  }
  onReady() {
    super.onReady();
    this.tag("enemy");
    this.startX = this.position.x;
  }
  onFixedUpdate(dt) {
    this._elapsed += dt;
    const targetX = this.startX + Math.sin(this._elapsed * WEAVER_FREQUENCY) * WEAVER_AMPLITUDE;
    this.velocity._set((targetX - this.position.x) / dt, WEAVER_ENEMY_SPEED);
    this.move(dt);
    if (this.position.y > this.game.height + 40) {
      this.position._set(this.startX, -30);
      this._elapsed = 0;
      const world = this._getWorld();
      if (world) world.updatePosition(this);
    }
  }
  takeDamage(amount, hitPoint) {
    if (this.isDead() || this.isInvincible()) return;
    const willDie = this.health <= amount;
    if (willDie) {
      this.game.audio.play("enemy_die", { bus: "sfx" });
    } else {
      this.game.audio.play("enemy_hit", { bus: "sfx", volume: 0.5 });
      spawnFlash(this, hitPoint ?? this.position);
    }
    super.takeDamage(amount);
  }
};

// packages/ui/dist/index.js
var pointerState = /* @__PURE__ */ new WeakMap();
function getPointerDispatcher(game) {
  let dispatcher = pointerState.get(game);
  if (!dispatcher) {
    dispatcher = new PointerDispatcher();
    pointerState.set(game, dispatcher);
  }
  return dispatcher;
}
var PointerDispatcher = class {
  nodes = /* @__PURE__ */ new Set();
  hovered = null;
  cleanup = null;
  register(node, game) {
    this.nodes.add(node);
    if (!this.cleanup) {
      this._setupListeners(game);
    }
  }
  unregister(node) {
    this.nodes.delete(node);
    if (this.hovered === node) this.hovered = null;
    if (this.nodes.size === 0) {
      this.cleanup?.();
      this.cleanup = null;
    }
  }
  _setupListeners(game) {
    const canvas = game.canvas;
    const toLocal = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) * (game.width / rect.width),
        y: (e.clientY - rect.top) * (game.height / rect.height)
      };
    };
    const findTarget = (x, y) => {
      let best = null;
      let bestZ = -Infinity;
      for (const node of this.nodes) {
        if (!node.interactive || !node.visible) continue;
        if (node.containsPoint(x, y) && node.zIndex >= bestZ) {
          best = node;
          bestZ = node.zIndex;
        }
      }
      return best;
    };
    const onDown = (e) => {
      const { x, y } = toLocal(e);
      findTarget(x, y)?._onPointerDown(x, y);
    };
    const onUp = (e) => {
      const { x, y } = toLocal(e);
      for (const node of this.nodes) {
        if (!node.interactive || !node.visible) continue;
        node._onPointerUp(x, y);
      }
    };
    const onMove = (e) => {
      const { x, y } = toLocal(e);
      const target = findTarget(x, y);
      if (target !== this.hovered) {
        this.hovered?._onPointerExit();
        target?._onPointerEnter();
        this.hovered = target;
      }
      target?._onPointerMove(x, y);
    };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointermove", onMove);
    this.cleanup = () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointermove", onMove);
    };
  }
};
var UINode = class extends Node2D {
  width = 0;
  height = 0;
  interactive = true;
  constructor() {
    super();
    this.renderFixed = true;
  }
  get size() {
    return new Vec2(this.width, this.height);
  }
  set size(v) {
    this.width = v.x;
    this.height = v.y;
  }
  containsPoint(screenX, screenY) {
    const gp = this.globalPosition;
    return screenX >= gp.x && screenX <= gp.x + this.width && screenY >= gp.y && screenY <= gp.y + this.height;
  }
  onEnterTree() {
    const game = this.game;
    if (game) {
      getPointerDispatcher(game).register(this, game);
    }
  }
  onExitTree() {
    const game = this.game;
    if (game) {
      getPointerDispatcher(game).unregister(this);
    }
  }
  /** @internal */
  _onPointerDown(_x, _y) {
  }
  /** @internal */
  _onPointerUp(_x, _y) {
  }
  /** @internal */
  _onPointerMove(_x, _y) {
  }
  /** @internal */
  _onPointerEnter() {
  }
  /** @internal */
  _onPointerExit() {
  }
};
var Button = class extends UINode {
  text = "";
  font = "sans-serif";
  fontSize = 16;
  textColor = Color.WHITE;
  backgroundColor = Color.fromHex("#333333");
  hoverColor = Color.fromHex("#555555");
  pressedColor = Color.fromHex("#222222");
  borderColor = null;
  borderWidth = 0;
  padding = 8;
  _hovered = false;
  _pressed = false;
  get hovered() {
    return this._hovered;
  }
  get pressed() {
    return this._pressed;
  }
  onPressed = signal();
  onHoverChanged = signal();
  _onPointerDown() {
    this._pressed = true;
  }
  _onPointerUp(x, y) {
    if (this._pressed && this.containsPoint(x, y)) {
      this.onPressed.emit();
    }
    this._pressed = false;
  }
  _onPointerEnter() {
    this._hovered = true;
    this.onHoverChanged.emit(true);
  }
  _onPointerExit() {
    this._hovered = false;
    this._pressed = false;
    this.onHoverChanged.emit(false);
  }
  onDraw(ctx) {
    const bgColor = this._pressed ? this.pressedColor : this._hovered ? this.hoverColor : this.backgroundColor;
    ctx.rect(Vec2.ZERO, this.size, { fill: bgColor });
    if (this.borderColor && this.borderWidth > 0) {
      ctx.rect(Vec2.ZERO, this.size, {
        stroke: this.borderColor,
        strokeWidth: this.borderWidth
      });
    }
    if (this.text) {
      const textPos = new Vec2(this.width / 2, this.height / 2);
      ctx.text(this.text, textPos, {
        font: this.font,
        size: this.fontSize,
        color: this.textColor,
        align: "center",
        baseline: "middle"
      });
    }
  }
};
var Label = class extends UINode {
  text = "";
  font = "sans-serif";
  fontSize = 16;
  color = Color.WHITE;
  align = "left";
  baseline = "top";
  shadow = null;
  interactive = false;
  onDraw(ctx) {
    if (!this.text) return;
    if (this.shadow) {
      ctx.text(this.text, this.shadow.offset, {
        font: this.font,
        size: this.fontSize,
        color: this.shadow.color,
        align: this.align,
        baseline: this.baseline
      });
    }
    ctx.text(this.text, Vec2.ZERO, {
      font: this.font,
      size: this.fontSize,
      color: this.color,
      align: this.align,
      baseline: this.baseline
    });
  }
};
var Layer = class _Layer extends Node2D {
  get fixed() {
    return this.renderFixed;
  }
  set fixed(v) {
    this.renderFixed = v;
    this._propagateRenderFixed(v);
  }
  _onChildAdded(child) {
    if (child instanceof Node2D) {
      child.renderFixed = this.renderFixed;
      if (!(child instanceof _Layer)) {
        this._propagateRenderFixedRecursive(child, this.renderFixed);
      }
    }
  }
  _propagateRenderFixed(value) {
    for (const child of this.children) {
      if (child instanceof Node2D) {
        child.renderFixed = value;
        if (child instanceof _Layer) continue;
        this._propagateRenderFixedRecursive(child, value);
      }
    }
  }
  _propagateRenderFixedRecursive(node, value) {
    for (const child of node.children) {
      if (child instanceof Node2D) {
        child.renderFixed = value;
        if (!(child instanceof _Layer)) {
          this._propagateRenderFixedRecursive(child, value);
        }
      }
    }
  }
};
var Panel = class extends UINode {
  backgroundColor = Color.fromHex("#000000").withAlpha(0.7);
  borderColor = null;
  borderWidth = 0;
  interactive = false;
  onDraw(ctx) {
    ctx.rect(Vec2.ZERO, this.size, { fill: this.backgroundColor });
    if (this.borderColor && this.borderWidth > 0) {
      ctx.rect(Vec2.ZERO, this.size, {
        stroke: this.borderColor,
        strokeWidth: this.borderWidth
      });
    }
  }
};

// examples/space-shooter/hud/hud.tsx
var HUD = class extends Layer {
  zIndex = 100;
  scoreLabel;
  waveLabel;
  livesLabel;
  constructor() {
    super();
    this.fixed = true;
  }
  build() {
    return /* @__PURE__ */ jsx(Fragment, { children: [
      /* @__PURE__ */ jsx(
        Label,
        {
          ref: "scoreLabel",
          position: [10, 6],
          text: `Score: ${gameState.score}`,
          fontSize: 14,
          color: "#ffffff",
          align: "left"
        }
      ),
      /* @__PURE__ */ jsx(
        Label,
        {
          ref: "waveLabel",
          position: [this.game.width / 2, 6],
          text: `Wave ${gameState.wave}`,
          fontSize: 14,
          color: "#4fc3f7",
          align: "center"
        }
      ),
      /* @__PURE__ */ jsx(
        Label,
        {
          ref: "livesLabel",
          position: [this.game.width - 10, 6],
          text: `Lives: ${gameState.lives}`,
          fontSize: 14,
          color: "#ffffff",
          align: "right"
        }
      )
    ] });
  }
  onReady() {
    gameState.on("score").connect(({ value }) => {
      if (this.scoreLabel) this.scoreLabel.text = `Score: ${value}`;
    });
    gameState.on("wave").connect(({ value }) => {
      if (this.waveLabel) this.waveLabel.text = `Wave ${value}`;
    });
    gameState.on("lives").connect(({ value }) => {
      if (this.livesLabel) this.livesLabel.text = `Lives: ${value}`;
    });
  }
};

// examples/space-shooter/scenes/shooter-level.tsx
var ShooterLevel = class extends Scene {
  _player;
  _spawner;
  build() {
    return /* @__PURE__ */ jsx(Fragment, { children: [
      /* @__PURE__ */ jsx(Starfield, {}),
      /* @__PURE__ */ jsx(Player, { ref: "_player", position: [this.game.width / 2, this.game.height - 60] }),
      /* @__PURE__ */ jsx(WaveSpawner, { ref: "_spawner" }),
      /* @__PURE__ */ jsx(HUD, {}),
      /* @__PURE__ */ jsx(Camera, { position: [this.game.width / 2, this.game.height / 2] })
    ] });
  }
  onReady() {
    this._player.damaged.connect(() => this._onPlayerHit());
    this._player.died.connect(() => this._onPlayerDied());
    this._player.collided.connect((info) => {
      if (info.collider.collisionGroup === "enemies") {
        this._onEnemyContactPlayer(info.collider);
      }
    });
    this._spawner.spawnInterval = 0.6;
    this._spawner.spawnRequested.connect(({ type }) => this._spawnEnemy(type));
    this._spawner.waveCleared.connect(() => this._nextWave());
    this._launchWave(gameState.wave);
  }
  _launchWave(wave) {
    const entries = this._buildWave(wave);
    this._spawner.defineWaves([entries]);
    this._spawner.start();
  }
  _buildWave(wave) {
    const entries = [];
    if (wave > 1 && wave % BOSS_WAVE_INTERVAL === 0) {
      entries.push({ type: "boss", count: 1 });
    }
    if (wave === 1) {
      entries.push({ type: "basic", count: 5 });
    } else if (wave === 2) {
      entries.push({ type: "basic", count: 3 });
      entries.push({ type: "weaver", count: 3 });
    } else {
      const basicCount = 2 + wave;
      const weaverCount = Math.floor(wave / 2) + 1;
      const bomberCount = Math.max(0, wave - 2);
      entries.push({ type: "basic", count: basicCount });
      entries.push({ type: "weaver", count: weaverCount });
      if (bomberCount > 0) {
        entries.push({ type: "bomber", count: bomberCount });
      }
    }
    return entries;
  }
  _spawnEnemy(type) {
    const x = 40 + this.game.random.next() * (this.game.width - 80);
    switch (type) {
      case "basic": {
        const e = this.add(BasicEnemy, { position: new Vec2(x, -30) });
        this._connectEnemy(e);
        break;
      }
      case "weaver": {
        const e = this.add(WeaverEnemy, { position: new Vec2(x, -30) });
        this._connectEnemy(e);
        break;
      }
      case "bomber": {
        const e = this.add(BomberEnemy, { position: new Vec2(x, -30) });
        this._connectEnemy(e);
        break;
      }
      case "boss": {
        const e = this.add(Boss, {
          position: new Vec2(this.game.width / 2, 60)
        });
        this._connectEnemy(e);
        break;
      }
    }
  }
  _connectEnemy(enemy) {
    enemy.died.connect(() => {
      this._spawner.notifyDeath();
      gameState.score += enemy.points;
      this._spawnExplosion(enemy.position, enemy.hasTag("boss"));
      if (this.game.random.next() < POWERUP_DROP_CHANCE) {
        this._spawnPowerUp(enemy.position);
      }
    });
    enemy.collided.connect((info) => {
      if (info.collider.hasTag("player")) {
        this._onEnemyContactPlayer(enemy);
      }
    });
  }
  _spawnExplosion(pos, boss = false) {
    const scale = boss ? 1.5 : 0.6;
    spawnExplosion(this, pos, scale);
  }
  _spawnPowerUp(pos) {
    const types = ["shield", "rapid", "spread"];
    const type = types[this.game.random.int(0, types.length - 1)] ?? "shield";
    const powerUp = this.add(PowerUp, {
      powerUpType: type,
      position: new Vec2(pos.x, pos.y)
    });
    powerUp.collected.connect(() => this._activatePowerUp(powerUp.powerUpType));
  }
  /**
   * Design decision -- Timed buff implementation:
   * Power-up buffs are flags on Player + gameState, deactivated by an `after()`
   * timer on the scene. A second same-type buff does NOT extend the timer --
   * it sets the flag again but the original timer still fires to deactivate.
   */
  _activatePowerUp(type) {
    this.game.audio.play("powerup", { bus: "sfx" });
    switch (type) {
      case "shield":
        this._player.shieldActive = true;
        gameState.shieldActive = true;
        this.after(SHIELD_DURATION, () => {
          this._player.shieldActive = false;
          gameState.shieldActive = false;
        });
        break;
      case "rapid":
        this._player.rapidFire = true;
        gameState.rapidFire = true;
        this.after(RAPID_FIRE_DURATION, () => {
          this._player.rapidFire = false;
          gameState.rapidFire = false;
        });
        break;
      case "spread":
        this._player.spreadShot = true;
        gameState.spreadShot = true;
        this.after(SPREAD_SHOT_DURATION, () => {
          this._player.spreadShot = false;
          gameState.spreadShot = false;
        });
        break;
    }
  }
  _onEnemyContactPlayer(enemy) {
    enemy.takeDamage(enemy.health);
    this._player.takeDamage(1);
  }
  _onPlayerHit() {
    this._spawnExplosion(this._player.position);
  }
  _onPlayerDied() {
    this.after(0.5, () => this.switchTo("game-over"));
  }
  _nextWave() {
    gameState.wave++;
    this.after(1, () => this._launchWave(gameState.wave));
  }
};

// examples/space-shooter/scenes/game-over-scene.tsx
var GameOverScene = class extends Scene {
  build() {
    const cx = this.game.width / 2;
    return /* @__PURE__ */ jsx(Layer, { fixed: true, children: [
      /* @__PURE__ */ jsx(Panel, { width: this.game.width, height: this.game.height, backgroundColor: "#0a0a1e" }),
      /* @__PURE__ */ jsx(Label, { position: [cx, 200], text: "Game Over", fontSize: 32, color: "#ef5350", align: "center" }),
      /* @__PURE__ */ jsx(
        Label,
        {
          position: [cx, 250],
          text: `Final Score: ${gameState.score}`,
          fontSize: 16,
          color: "#ffffff",
          align: "center"
        }
      ),
      /* @__PURE__ */ jsx(
        Label,
        {
          position: [cx, 280],
          text: `Waves Survived: ${gameState.wave}`,
          fontSize: 14,
          color: "#aaaaaa",
          align: "center"
        }
      ),
      /* @__PURE__ */ jsx(
        Button,
        {
          position: [cx - 60, 340],
          width: 120,
          height: 36,
          text: "Play Again",
          fontSize: 16,
          backgroundColor: "#333333",
          hoverColor: "#555555",
          pressedColor: "#222222",
          textColor: "#ffffff",
          onPressed: () => {
            gameState.reset();
            this.switchTo("title");
          }
        }
      )
    ] });
  }
  onFixedUpdate(_dt) {
    if (this.game.input.isJustPressed("ui_confirm")) {
      gameState.reset();
      this.switchTo("title");
    }
  }
};
export {
  AudioPlugin,
  EnemyBullet,
  GameOverScene,
  HeadlessGame,
  InputPlugin,
  PhysicsPlugin,
  Player,
  PowerUp,
  ShooterLevel,
  TweenPlugin,
  Vec2,
  _resetNodeIdCounter,
  config_exports as config,
  gameState,
  loadAtlas
};
