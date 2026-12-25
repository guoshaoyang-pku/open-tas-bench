// src/math/colorMath.ts
var e = {
	transparent: [
		0,
		0,
		0,
		0
	],
	black: [
		0,
		0,
		0,
		1
	],
	white: [
		255,
		255,
		255,
		1
	],
	red: [
		255,
		0,
		0,
		1
	],
	green: [
		0,
		128,
		0,
		1
	],
	lime: [
		0,
		255,
		0,
		1
	],
	blue: [
		0,
		0,
		255,
		1
	],
	yellow: [
		255,
		255,
		0,
		1
	],
	cyan: [
		0,
		255,
		255,
		1
	],
	magenta: [
		255,
		0,
		255,
		1
	],
	orange: [
		255,
		165,
		0,
		1
	],
	purple: [
		128,
		0,
		128,
		1
	],
	gray: [
		128,
		128,
		128,
		1
	],
	grey: [
		128,
		128,
		128,
		1
	]
}, t = class t {
	r;
	g;
	b;
	a;
	constructor(e = 0, t = 0, n = 0, r = 1) {
		this.r = e, this.g = t, this.b = n, this.a = r;
	}
	static parse(n) {
		if (n instanceof t) return n.clone();
		let r = n.trim().toLowerCase(), i = e[r];
		if (i) return new t(...i);
		if (r.startsWith("#")) {
			let e = r.slice(1);
			if ((e.length === 3 || e.length === 4) && (e = [...e].map((e) => e + e).join("")), /^[0-9a-f]{6}([0-9a-f]{2})?$/.test(e)) {
				let n = (t) => parseInt(e.slice(t, t + 2), 16);
				return new t(n(0), n(2), n(4), e.length === 8 ? n(6) / 255 : 1);
			}
		}
		let a = /^rgba?\(([^)]+)\)$/.exec(r);
		if (a?.[1]) {
			let e = a[1].split(/[\s,/]+/).filter(Boolean).map((e, t) => e.endsWith("%") ? Number(e.slice(0, -1)) / 100 * (t < 3 ? 255 : 1) : Number(e));
			if ((e.length === 3 || e.length === 4) && e.every((e) => Number.isFinite(e))) {
				let [n = 0, r = 0, i = 0, a = 1] = e;
				return new t(n, r, i, a);
			}
		}
		throw Error(`iio: cannot parse colour "${n}"`);
	}
	static random(e = 1) {
		let n = () => Math.floor(Math.random() * 256);
		return new t(n(), n(), n(), e);
	}
	clone() {
		return new t(this.r, this.g, this.b, this.a);
	}
	invert() {
		return this.r = 255 - this.r, this.g = 255 - this.g, this.b = 255 - this.b, this;
	}
	lerp(e, t) {
		return this.r += (e.r - this.r) * t, this.g += (e.g - this.g) * t, this.b += (e.b - this.b) * t, this.a += (e.a - this.a) * t, this;
	}
	toCss() {
		let e = (e) => Math.round(Math.min(255, Math.max(0, e)));
		return `rgba(${e(this.r)},${e(this.g)},${e(this.b)},${Math.min(1, Math.max(0, this.a))})`;
	}
};
function n(e) {
	return typeof e == "string" ? e : e.toCss();
}
// src/sprite.ts
function r(e) {
	return typeof e == "object" && !(e instanceof t);
}
var i = .1;
function a(e) {
	let t = {};
	return e.flipX !== void 0 && (t.flipX = e.flipX), e.flipY !== void 0 && (t.flipY = e.flipY), e.cornerRadius !== void 0 && (t.cornerRadius = e.cornerRadius), e.smooth !== void 0 && (t.smooth = e.smooth), e.shadow !== void 0 && (t.shadow = e.shadow), t;
}
function o(e, t = {}) {
	return {
		kind: "image",
		frame: {
			image: e,
			...t.frame ?? {
				x: 0,
				y: 0,
				w: e.width,
				h: e.height
			},
			duration: i
		},
		...t.size ? { size: t.size } : {},
		...a(t)
	};
}
function s(e, t = {}) {
	if (e.length === 0) throw Error("iio: an animation needs at least one frame");
	return {
		kind: "animation",
		frames: e,
		loop: t.loop ?? !0,
		...t.size ? { size: t.size } : {},
		...a(t)
	};
}
function c(e, t) {
	let n = Math.max(1, Math.floor(e.width / t.w)), r = t.count ?? n, a = 1 / (t.fps ?? 1 / i), o = t.row ?? 0, c = [];
	for (let i = 0; i < r; i++) c.push({
		image: e,
		x: i % n * t.w,
		y: (o + Math.floor(i / n)) * t.h,
		w: t.w,
		h: t.h,
		duration: a
	});
	return s(c, t);
}
function l(e) {
	return e.frames.reduce((e, t) => e + t.duration, 0);
}
function u(e, t) {
	return e.frames[d(e, t)];
}
function d(e, t) {
	let n = e.frames, r = l(e), i = n.length - 1;
	if (r <= 0 || !e.loop && t >= r) return i;
	if (!e.loop && t < 0) return 0;
	let a = t % r;
	a < 0 && (a += r);
	let o = 0;
	for (let [e, t] of n.entries()) {
		o += t.duration;
		let n = Math.min((e + 1) * o * 2 ** -52, t.duration / 2);
		if (a < o - n) return e;
	}
	return e.loop ? 0 : i;
}
function f(e, t) {
	let n = 0;
	for (let r = 0; r < t && r < e.frames.length; r++) n += e.frames[r].duration;
	return n;
}
function p(e) {
	return typeof e == "number" ? [e, e] : e;
}
function m(e, t, n = {}) {
	return {
		kind: "rect",
		size: p(e),
		...t === void 0 ? {} : { color: t },
		...n
	};
}
function h(e, t, n = {}) {
	return {
		kind: "circle",
		radius: e,
		...t === void 0 ? {} : { color: t },
		...n
	};
}
function g(e, t, n = {}) {
	return {
		kind: "ellipse",
		radius: p(e),
		...t === void 0 ? {} : { color: t },
		...n
	};
}
function _(e, t, n = {}) {
	return {
		kind: "poly",
		points: e,
		...t === void 0 ? {} : { color: t },
		...n
	};
}
function v(e, t, n = "white", r = {}) {
	return {
		kind: "line",
		from: e,
		to: t,
		outline: n,
		...r
	};
}
function y(e, t = {}) {
	return {
		kind: "text",
		text: e,
		size: t.size ?? 1,
		color: t.color ?? "white",
		font: t.font ?? "sans-serif",
		align: t.align ?? "center",
		...t.shadow ? { shadow: t.shadow } : {}
	};
}
function b(e) {
	if (e.length === 0) throw Error("iio: a gradient needs at least one stop");
	let t = Math.max(1, e.length - 1);
	return e.map((e, n) => Array.isArray(e) ? e : [n / t, e]);
}
function x(e, t, n) {
	return {
		kind: "linear",
		from: e,
		to: t,
		stops: b(n)
	};
}
function S(e, t, n, r = {}) {
	return {
		kind: "radial",
		center: e,
		radius: t,
		inner: r.inner ?? e,
		innerRadius: r.innerRadius ?? 0,
		stops: b(n)
	};
}
// src/math/vec.ts
function C(e) {
	return Array.isArray(e);
}
function w(e, t, n) {
	return e + (t - e) * n;
}
function T(e, t, n) {
	return e < t ? t : e > n ? n : e;
}
var ee = class e {
	x;
	y;
	constructor(e = 0, t = 0) {
		this.x = e, this.y = t;
	}
	static from(t) {
		return C(t) ? new e(t[0], t[1]) : new e(t.x, t.y);
	}
	set(e, t) {
		return this.x = e, this.y = t, this;
	}
	copy(e) {
		return C(e) ? this.set(e[0], e[1]) : this.set(e.x, e.y);
	}
	clone() {
		return new e(this.x, this.y);
	}
	add(e) {
		return C(e) ? this.set(this.x + e[0], this.y + e[1]) : this.set(this.x + e.x, this.y + e.y);
	}
	sub(e) {
		return C(e) ? this.set(this.x - e[0], this.y - e[1]) : this.set(this.x - e.x, this.y - e.y);
	}
	scale(e) {
		return this.set(this.x * e, this.y * e);
	}
	length() {
		return Math.hypot(this.x, this.y);
	}
	normalize() {
		let e = this.length();
		return e > 0 ? this.scale(1 / e) : this;
	}
	dot(e) {
		return this.x * e.x + this.y * e.y;
	}
	distance(e) {
		return Math.hypot(this.x - e.x, this.y - e.y);
	}
	rotate(e) {
		let t = Math.cos(e), n = Math.sin(e);
		return this.set(this.x * t - this.y * n, this.x * n + this.y * t);
	}
	lerp(e, t) {
		return this.set(w(this.x, e.x, t), w(this.y, e.y, t));
	}
	equals(e, t = 1e-9) {
		return Math.abs(this.x - e.x) <= t && Math.abs(this.y - e.y) <= t;
	}
}, te = class e {
	x;
	y;
	z;
	constructor(e = 0, t = 0, n = 0) {
		this.x = e, this.y = t, this.z = n;
	}
	static from(t) {
		return C(t) ? new e(t[0], t[1], t[2] ?? 0) : new e(t.x, t.y, t.z ?? 0);
	}
	set(e, t, n = 0) {
		return this.x = e, this.y = t, this.z = n, this;
	}
	copy(e) {
		return C(e) ? this.set(e[0], e[1], e[2] ?? 0) : this.set(e.x, e.y, e.z ?? 0);
	}
	clone() {
		return new e(this.x, this.y, this.z);
	}
	add(e) {
		return this.set(this.x + e.x, this.y + e.y, this.z + e.z);
	}
	sub(e) {
		return this.set(this.x - e.x, this.y - e.y, this.z - e.z);
	}
	scale(e) {
		return this.set(this.x * e, this.y * e, this.z * e);
	}
	lerp(e, t) {
		return this.set(w(this.x, e.x, t), w(this.y, e.y, t), w(this.z, e.z, t));
	}
	equals(e, t = 1e-9) {
		return Math.abs(this.x - e.x) <= t && Math.abs(this.y - e.y) <= t && Math.abs(this.z - e.z) <= t;
	}
}, E = 1e-9, D = /* @__PURE__ */ new WeakSet();
function O(e) {
	if (D.has(e)) return;
	let t = e.length;
	if (t < 3) throw RangeError(`iio: a poly collider needs at least 3 points, got ${t}`);
	let n = 0, r = 0, i = 0;
	for (let a = 0; a < t; a++) {
		let [o, s] = e[a], [c, l] = e[(a + 1) % t], [u, d] = e[(a + 2) % t];
		if (![o, s].every(Number.isFinite)) throw RangeError("iio: poly collider points must be finite numbers");
		n += o * l - c * s;
		let f = c - o, p = l - s, m = u - c, h = d - l, g = f * h - p * m;
		if (Math.abs(g) > E) {
			let e = Math.sign(g);
			if (i !== 0 && e !== i) throw RangeError("iio: a poly collider must be convex");
			i = e;
		}
		r += Math.atan2(g, f * m + p * h);
	}
	if (Math.abs(n) <= E || Math.abs(Math.abs(r) - Math.PI * 2) > 1e-6) throw RangeError("iio: a poly collider must be convex, with non-zero area");
	D.add(e);
}
function k(e, t, n = 0) {
	let r = e.offset?.[0] ?? 0, i = e.offset?.[1] ?? 0;
	if ("box" in e) return {
		kind: "box",
		x: t.x + r,
		y: t.y + i,
		hw: e.box[0] / 2,
		hh: e.box[1] / 2
	};
	if ("circle" in e) return {
		kind: "circle",
		x: t.x + r,
		y: t.y + i,
		r: e.circle
	};
	let a = Math.cos(n), o = Math.sin(n), s = (e, n) => ({
		x: t.x + (e + r) * a - (n + i) * o,
		y: t.y + (e + r) * o + (n + i) * a
	});
	if ("ellipse" in e) {
		let t = s(0, 0);
		return {
			kind: "ellipse",
			x: t.x,
			y: t.y,
			rx: e.ellipse[0],
			ry: e.ellipse[1],
			angle: n
		};
	}
	if ("poly" in e) return O(e.poly), {
		kind: "poly",
		x: t.x,
		y: t.y,
		points: e.poly.map(([e, t]) => s(e, t))
	};
	let [c, l] = e.line;
	return {
		kind: "line",
		x: t.x,
		y: t.y,
		points: [s(c[0], c[1]), s(l[0], l[1])]
	};
}
function A(e, t, n, r, i, a) {
	let o;
	switch (e.kind) {
		case "text": return null;
		case "image":
		case "animation": {
			let t = e.kind === "image" ? e.frame : u(e, i), n = e.size ?? (a ? [t.w, t.h] : null);
			if (!n) return null;
			o = j(n[0], n[1]);
			break;
		}
		case "rect":
			o = j(e.size[0], e.size[1]);
			break;
		case "circle": {
			let i = e.radius * r, [o, s] = a ? [(.5 - a[0]) * 2 * i, (.5 - a[1]) * 2 * i] : [0, 0], c = Math.cos(n), l = Math.sin(n);
			return {
				kind: "circle",
				x: t.x + o * c - s * l,
				y: t.y + o * l + s * c,
				r: i
			};
		}
		case "ellipse": {
			let i = Math.abs(e.radius[0] * r), o = Math.abs(e.radius[1] * r), [s, c] = a ? [(.5 - a[0]) * 2 * i, (.5 - a[1]) * 2 * o] : [0, 0], l = Math.cos(n), u = Math.sin(n);
			return {
				kind: "ellipse",
				x: t.x + s * l - c * u,
				y: t.y + s * u + c * l,
				rx: i,
				ry: o,
				angle: n
			};
		}
		case "poly":
			o = [...e.points];
			break;
		case "line":
			o = [e.from, e.to];
			break;
		default: return null;
	}
	let s = "flat" in e && e.flat === !0, c = a ?? (s ? null : [.5, .5]), [l, d] = c ? M(o, c) : [0, 0], f = Math.cos(n), p = Math.sin(n), m = o.map(([e, n]) => {
		let i = (e - l) * r, a = (n - d) * r;
		return {
			x: t.x + i * f - a * p,
			y: t.y + i * p + a * f
		};
	});
	return e.kind === "line" ? {
		kind: "line",
		x: t.x,
		y: t.y,
		points: [m[0], m[1]]
	} : {
		kind: "poly",
		x: t.x,
		y: t.y,
		points: m
	};
}
function j(e, t) {
	return [
		[-e / 2, -t / 2],
		[e / 2, -t / 2],
		[e / 2, t / 2],
		[-e / 2, t / 2]
	];
}
function M(e, t) {
	let n = 1e400, r = 1e400, i = -1e400, a = -1e400;
	for (let [t, o] of e) n = Math.min(n, t), i = Math.max(i, t), r = Math.min(r, o), a = Math.max(a, o);
	return n > i ? [0, 0] : [n + t[0] * (i - n), r + t[1] * (a - r)];
}
function N(e, t, n) {
	let r = Math.cos(n), i = Math.sin(n);
	return [
		e * r,
		-t * i,
		e * i,
		t * r
	];
}
function P(e) {
	switch (e.kind) {
		case "box": return {
			minX: e.x - e.hw,
			minY: e.y - e.hh,
			maxX: e.x + e.hw,
			maxY: e.y + e.hh
		};
		case "circle": return {
			minX: e.x - e.r,
			minY: e.y - e.r,
			maxX: e.x + e.r,
			maxY: e.y + e.r
		};
		case "ellipse": {
			let [t, n, r, i] = N(e.rx, e.ry, e.angle), a = Math.hypot(t, n), o = Math.hypot(r, i);
			return {
				minX: e.x - a,
				minY: e.y - o,
				maxX: e.x + a,
				maxY: e.y + o
			};
		}
		case "poly":
		case "line": {
			let t = {
				minX: 1e400,
				minY: 1e400,
				maxX: -1e400,
				maxY: -1e400
			};
			for (let n of e.points) t.minX = Math.min(t.minX, n.x), t.minY = Math.min(t.minY, n.y), t.maxX = Math.max(t.maxX, n.x), t.maxY = Math.max(t.maxY, n.y);
			return t;
		}
	}
}
function F(e, t) {
	return e.kind !== t.kind || e.x !== t.x || e.y !== t.y ? !1 : e.kind === "box" && t.kind === "box" ? e.hw === t.hw && e.hh === t.hh : e.kind === "circle" && t.kind === "circle" ? e.r === t.r : e.kind === "ellipse" && t.kind === "ellipse" ? e.angle === t.angle && e.rx === t.rx && e.ry === t.ry : (e.kind === "poly" || e.kind === "line") && (t.kind === "poly" || t.kind === "line") ? e.points.length === t.points.length && e.points.every((e, n) => e.x === t.points[n].x && e.y === t.points[n].y) : !0;
}
function I(e, t) {
	switch (e.kind) {
		case "box": return Math.abs(t.x - e.x) <= e.hw && Math.abs(t.y - e.y) <= e.hh;
		case "circle": return (t.x - e.x) ** 2 + (t.y - e.y) ** 2 <= e.r * e.r;
		case "ellipse": {
			let n = W(N(e.rx, e.ry, e.angle), t.x - e.x, t.y - e.y);
			return n.x * n.x + n.y * n.y <= 1;
		}
		case "poly": {
			let n = e.points, r = !1;
			for (let e = 0, i = n.length - 1; e < n.length; i = e++) {
				let a = n[e], o = n[i];
				if (L(t, a, o)) return !0;
				a.y > t.y != o.y > t.y && t.x < (o.x - a.x) * (t.y - a.y) / (o.y - a.y) + a.x && (r = !r);
			}
			return r;
		}
		case "line": return L(t, e.points[0], e.points[1]);
	}
}
function L(e, t, n) {
	let r = n.x - t.x, i = n.y - t.y, a = r * r + i * i, o = a > 0 ? Math.min(1, Math.max(0, ((e.x - t.x) * r + (e.y - t.y) * i) / a)) : 0;
	return Math.hypot(e.x - (t.x + o * r), e.y - (t.y + o * i)) <= E;
}
function R(e) {
	return e < 0 ? -1 : 1;
}
function z(e, t) {
	let n = e.x - t.x, r = e.hw + t.hw - Math.abs(n);
	if (r <= 0) return null;
	let i = e.y - t.y, a = e.hh + t.hh - Math.abs(i);
	return a <= 0 ? null : r < a ? {
		x: R(n) * r,
		y: 0
	} : {
		x: 0,
		y: R(i) * a
	};
}
function B(e, t) {
	let n = e.x - t.x, r = e.y - t.y, i = Math.hypot(n, r), a = e.r + t.r;
	return i >= a ? null : i === 0 ? {
		x: a,
		y: 0
	} : {
		x: n / i * (a - i),
		y: r / i * (a - i)
	};
}
function V(e, t) {
	let n = e.x - t.x, r = e.y - t.y;
	if (Math.abs(n) <= t.hw && Math.abs(r) <= t.hh) {
		let i = t.hw + e.r - Math.abs(n), a = t.hh + e.r - Math.abs(r);
		return i < a ? {
			x: R(n) * i,
			y: 0
		} : {
			x: 0,
			y: R(r) * a
		};
	}
	let i = Math.min(Math.max(e.x, t.x - t.hw), t.x + t.hw), a = Math.min(Math.max(e.y, t.y - t.hh), t.y + t.hh), o = e.x - i, s = e.y - a, c = Math.hypot(o, s);
	return c >= e.r ? null : {
		x: o / c * (e.r - c),
		y: s / c * (e.r - c)
	};
}
function H(e) {
	switch (e.kind) {
		case "box": return {
			kind: "hull",
			points: [
				{
					x: e.x - e.hw,
					y: e.y - e.hh
				},
				{
					x: e.x + e.hw,
					y: e.y - e.hh
				},
				{
					x: e.x + e.hw,
					y: e.y + e.hh
				},
				{
					x: e.x - e.hw,
					y: e.y + e.hh
				}
			],
			axes: [{
				x: 1,
				y: 0
			}, {
				x: 0,
				y: 1
			}]
		};
		case "circle": return {
			kind: "round",
			x: e.x,
			y: e.y,
			m: [
				e.r,
				0,
				0,
				e.r
			]
		};
		case "ellipse": return {
			kind: "round",
			x: e.x,
			y: e.y,
			m: N(e.rx, e.ry, e.angle)
		};
		case "poly": return {
			kind: "hull",
			points: e.points,
			axes: e.points.map((t, n) => U(t, e.points[(n + 1) % e.points.length]))
		};
		case "line": {
			let [t, n] = e.points;
			return {
				kind: "hull",
				points: e.points,
				axes: [U(t, n), {
					x: n.x - t.x,
					y: n.y - t.y
				}]
			};
		}
	}
}
function U(e, t) {
	return {
		x: t.y - e.y,
		y: e.x - t.x
	};
}
function W([e, t, n, r], i, a) {
	let o = e * r - t * n;
	return {
		x: (r * i - t * a) / o,
		y: (e * a - n * i) / o
	};
}
function G([e, t, n, r], i) {
	let a = e * r - t * n;
	return {
		x: (r * i.x - n * i.y) / a,
		y: (e * i.y - t * i.x) / a
	};
}
function K(e, t) {
	let n = {
		x: 0,
		y: 0
	}, r = 1e400;
	for (let i of e.points) {
		let e = W(t.m, i.x - t.x, i.y - t.y), a = e.x * e.x + e.y * e.y;
		a < r && (r = a, n = e);
	}
	return G(t.m, n);
}
var q = 32, J = (Math.sqrt(5) - 1) / 2;
function Y(e, t) {
	let n = W(e.m, t.x - e.x, t.y - e.y), r = W(e.m, t.m[0], t.m[2]), i = W(e.m, t.m[1], t.m[3]), a = (e) => {
		let t = Math.cos(e), a = Math.sin(e);
		return {
			x: n.x + r.x * t + i.x * a,
			y: n.y + r.y * t + i.y * a
		};
	}, o = (e) => {
		let t = a(e);
		return t.x * t.x + t.y * t.y;
	}, s = 0, c = 1e400;
	for (let e = 0; e < q; e++) {
		let t = e / q * Math.PI * 2, n = o(t);
		n < c && (c = n, s = t);
	}
	let l = Math.PI * 2 / q, u = s - l, d = s + l, f = d - J * (d - u), p = u + J * (d - u), m = o(f), h = o(p);
	for (let e = 0; e < 60; e++) m < h ? (d = p, p = f, h = m, f = d - J * (d - u), m = o(f)) : (u = f, f = p, m = h, p = u + J * (d - u), h = o(p));
	return G(e.m, a((u + d) / 2));
}
function X(e) {
	return [{
		x: e.m[0],
		y: e.m[2]
	}, {
		x: e.m[1],
		y: e.m[3]
	}];
}
function Z(e, t, n) {
	if (e.kind === "round") {
		let r = e.x * t + e.y * n, i = Math.hypot(e.m[0] * t + e.m[2] * n, e.m[1] * t + e.m[3] * n);
		return [r - i, r + i];
	}
	let r = 1e400, i = -1e400;
	for (let a of e.points) {
		let e = a.x * t + a.y * n;
		e < r && (r = e), e > i && (i = e);
	}
	return [r, i];
}
function ne(e, t) {
	if (e.kind === "hull" && t.kind === "hull") return [...e.axes, ...t.axes];
	if (e.kind === "hull" && t.kind === "round") return [...e.axes, K(e, t)];
	if (e.kind === "round" && t.kind === "hull") return [...t.axes, K(t, e)];
	let n = e, r = t;
	return [
		Y(n, r),
		Y(r, n),
		{
			x: r.x - n.x,
			y: r.y - n.y
		},
		...X(n),
		...X(r)
	];
}
function Q(e, t, n, r) {
	let [i, a] = Z(e, n, r), [o, s] = Z(t, n, r), c = a - o, l = s - i;
	return c <= E || l <= E ? null : c < l ? -c : l;
}
var $ = 16;
function re(e, t) {
	let n = ne(e, t), r = e.kind === "round" || t.kind === "round";
	if (r) for (let e = 0; e < $; e++) {
		let t = e / $ * Math.PI;
		n.push({
			x: Math.cos(t),
			y: Math.sin(t)
		});
	}
	let i = 1e400, a = 0, o = 0, s = 0;
	for (let r of n) {
		let n = Math.hypot(r.x, r.y);
		if (!(n > E) || !Number.isFinite(n)) continue;
		let c = Q(e, t, r.x / n, r.y / n);
		if (c === null) return null;
		Math.abs(c) < i && (i = Math.abs(c), a = r.x / n, o = r.y / n, s = c);
	}
	if (i === 1e400) return null;
	if (r) {
		let n = (n) => Math.abs(Q(e, t, Math.cos(n), Math.sin(n)) ?? 0), r = Math.atan2(o, a), c = r - Math.PI / $, l = r + Math.PI / $;
		for (let e = 0; e < 60; e++) {
			let e = l - J * (l - c), t = c + J * (l - c);
			n(e) < n(t) ? l = t : c = e;
		}
		let u = (c + l) / 2, d = Q(e, t, Math.cos(u), Math.sin(u));
		d !== null && Math.abs(d) < i && (a = Math.cos(u), o = Math.sin(u), s = d);
	}
	return {
		x: a * s + 0,
		y: o * s + 0
	};
}
function ie(e, t) {
	if (e.kind === "box" && t.kind === "box") return z(e, t);
	if (e.kind === "circle" && t.kind === "circle") return B(e, t);
	if (e.kind === "circle" && t.kind === "box") return V(e, t);
	if (e.kind === "box" && t.kind === "circle") {
		let n = V(t, e);
		return n && {
			x: -n.x,
			y: -n.y
		};
	}
	return re(H(e), H(t));
}
export { S as C, t as D, y as E, n as O, _ as S, c as T, f as _, F as a, v as b, te as c, s as d, l as f, d as g, u as h, k as i, T as l, g as m, I as n, A as o, h as p, ie as r, ee as s, P as t, w as u, o as v, m as w, x, r as y };

//# sourceMappingURL=collider-DEaPQz2L.js.map