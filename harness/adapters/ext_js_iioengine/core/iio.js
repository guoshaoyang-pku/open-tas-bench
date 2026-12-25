import { C as e, D as t, E as n, O as r, S as i, T as a, _ as o, a as s, b as c, c as l, d as u, f as d, g as f, h as p, i as m, l as h, m as g, n as _, o as v, p as y, r as b, s as x, t as S, u as C, v as w, w as T, x as E, y as D } from "./collider-DEaPQz2L.js";
// src/assets/assets.ts
var O = /\.(ogg|mp3|wav|m4a|aac|flac)(\?.*)?$/i, k = 100, A = class {
	buffer;
	ctx;
	constructor(e, t) {
		this.buffer = e, this.ctx = t;
	}
	play(e = {}) {
		this.ctx.state === "suspended" && this.ctx.resume();
		let t = this.ctx.createBufferSource();
		t.buffer = this.buffer, t.loop = e.loop ?? !1, t.playbackRate.value = e.rate ?? 1;
		let n = this.ctx.createGain();
		return n.gain.value = e.volume ?? 1, t.connect(n).connect(this.ctx.destination), t.start(), { stop: () => t.stop() };
	}
}, j = class {
	basePath = "";
	ctx = null;
	unlocked = !1;
	destroyed = !1;
	async load(e, t = {}) {
		let n = Object.entries(e), r = 0, i = await Promise.all(n.map(async ([e, i]) => {
			let a = await this.loadOne(i);
			return r++, t.onProgress?.(r, n.length, e), [e, a];
		}));
		return Object.fromEntries(i);
	}
	audioContext() {
		if (this.destroyed) throw Error("iio: these assets were destroyed");
		return this.ctx || (this.ctx = new AudioContext(), this.unlocked && this.unlockAudio()), this.ctx;
	}
	unlockAudio() {
		this.unlocked = !0, this.ctx?.state === "suspended" && this.ctx.resume();
	}
	destroy() {
		this.destroyed = !0, this.ctx?.close(), this.ctx = null;
	}
	async loadOne(e) {
		if (typeof e == "string") return O.test(e) ? this.loadSound(e) : w(await this.loadImage(e));
		let t = await this.loadImage(e.sheet), n = e.loop ?? !0;
		if ("grid" in e) return a(t, {
			...e.grid,
			loop: n
		});
		let r = await (await this.fetch(e.frames)).json(), i = (Array.isArray(r.frames) ? r.frames : Object.values(r.frames)).map((e) => ({
			image: t,
			...e.frame,
			duration: (e.duration ?? k) / 1e3
		}));
		return u(i, { loop: n });
	}
	loadImage(e) {
		return new Promise((t, n) => {
			let r = new Image();
			r.onload = () => t(r), r.onerror = () => n(/* @__PURE__ */ Error(`iio: could not load image ${this.url(e)}`)), r.src = this.url(e);
		});
	}
	async loadSound(e) {
		let t = await (await this.fetch(e)).arrayBuffer(), n = this.audioContext();
		return new A(await n.decodeAudioData(t), n);
	}
	async fetch(e) {
		let t = await fetch(this.url(e));
		if (!t.ok) throw Error(`iio: could not load ${this.url(e)} (${t.status})`);
		return t;
	}
	url(e) {
		return this.basePath + e;
	}
}, M = [
	"pad:a",
	"pad:b",
	"pad:x",
	"pad:y",
	"pad:lb",
	"pad:rb",
	"pad:lt",
	"pad:rt",
	"pad:select",
	"pad:start",
	"pad:ls",
	"pad:rs",
	"pad:up",
	"pad:down",
	"pad:left",
	"pad:right"
], N = .5;
function P(e) {
	return e.key === " " ? "space" : e.key.toLowerCase();
}
function ee(e) {
	return !!(e.buttons & 1);
}
function te(e) {
	return e.button === 0 && ee(e) && (e.type === "pointerdown" || e.type === "pointermove");
}
var F = [{
	name: "pointer:right",
	button: 2,
	bit: 2
}, {
	name: "pointer:middle",
	button: 1,
	bit: 4
}], I = class {
	element;
	toWorld;
	pointer = {
		x: 0,
		y: 0,
		world: new l(),
		down: !1
	};
	onFirstGesture = null;
	down = /* @__PURE__ */ new Set();
	pressedBy = null;
	extraBy = null;
	padDown = /* @__PURE__ */ new Set();
	pressed = /* @__PURE__ */ new Set();
	released = /* @__PURE__ */ new Set();
	changes = [];
	held = /* @__PURE__ */ new Set();
	bindings = /* @__PURE__ */ new Map();
	keyCodes = /* @__PURE__ */ new Map();
	handlers = {
		press: /* @__PURE__ */ new Map(),
		release: /* @__PURE__ */ new Map()
	};
	cleanup = [];
	gestured = !1;
	constructor(e, t) {
		this.element = e, this.toWorld = t, this.listen(e, "keydown", (e) => {
			let t = P(e);
			this.isBound(t) && e.preventDefault(), e.repeat || (this.keyCodes.set(e.code, t), this.press(t)), this.gesture();
		}), this.listen(e, "keyup", (e) => {
			let t = this.keyCodes.get(e.code) ?? P(e);
			this.keyCodes.delete(e.code);
			for (let e of this.keyCodes.values()) if (e === t) return;
			this.release(t);
		});
		let n = () => {
			this.keyCodes.clear(), this.pointer.down = !1, this.pressedBy = null, this.extraBy = null;
			for (let e of [...this.down]) this.release(e);
		};
		this.listen(e, "blur", n), this.listen(window, "blur", n), this.listen(e, "pointerdown", (e) => {
			this.gesture(), this.pointerEvent(e);
		}), this.listen(e, "pointermove", (e) => this.pointerEvent(e)), this.listen(e, "pointerup", (e) => this.pointerEvent(e)), this.listen(e, "contextmenu", (e) => {
			this.wantsRightClick() && e.preventDefault();
		}), this.listen(e, "pointercancel", (e) => {
			e.pointerId === this.pressedBy && this.pointerUp(), e.pointerId === this.extraBy && this.releaseExtraButtons();
		}), e.style.touchAction = "none";
	}
	map(e) {
		for (let [t, n] of Object.entries(e)) this.bindings.set(t, n);
		return this;
	}
	isDown(e) {
		return this.matches(e, (e) => this.down.has(e) || this.padDown.has(e));
	}
	wasPressed(e) {
		return this.matches(e, (e) => this.pressed.has(e));
	}
	wasReleased(e) {
		return this.matches(e, (e) => this.released.has(e));
	}
	on(e, t, n) {
		let r = this.handlers[e], i = r.get(t);
		return i || r.set(t, i = /* @__PURE__ */ new Set()), i.add(n), () => i.delete(n);
	}
	update() {
		this.pollGamepads(), this.toWorld(this.pointer, this.pointer.world), this.replayChanges();
	}
	replayChanges() {
		let e = this.changes.splice(0), t = new Set(this.held), n = /* @__PURE__ */ new Set([...this.handlers.press.keys(), ...this.handlers.release.keys()]);
		for (let { key: r, down: i } of e) {
			let e = [...n].filter((e) => this.keysOf(e).includes(r)), a = e.map((e) => this.keysOf(e).some((e) => t.has(e)));
			i ? t.add(r) : t.delete(r), e.forEach((e, n) => {
				let r = this.keysOf(e).some((e) => t.has(e));
				if (r === a[n]) return;
				let i = this.handlers[r ? "press" : "release"].get(e);
				if (i) for (let e of [...i]) e();
			});
		}
		this.held = t;
	}
	keysOf(e) {
		return this.bindings.get(e) ?? [e];
	}
	endStep() {
		this.pressed.clear(), this.released.clear();
	}
	destroy() {
		for (let e of this.cleanup) e();
		this.cleanup.length = 0;
	}
	matches(e, t) {
		let n = this.bindings.get(e);
		return n ? n.some(t) : t(e);
	}
	isBound(e) {
		for (let t of this.bindings.values()) if (t.includes(e)) return !0;
		return !1;
	}
	press(e) {
		this.down.has(e) || (this.down.add(e), this.changed(e, !0));
	}
	release(e) {
		this.down.delete(e) && this.changed(e, !1);
	}
	changed(e, t) {
		(t ? this.pressed : this.released).add(e), this.changes.push({
			key: e,
			down: t
		});
	}
	pointerEvent(e) {
		(this.pressedBy === null || e.pointerId === this.pressedBy) && (this.movePointer(e), e.isPrimary && (this.extraButtons(e), !this.pointer.down && te(e) ? (this.pointer.down = !0, this.pressedBy = e.pointerId, this.press("pointer"), this.element.setPointerCapture?.(e.pointerId)) : this.pointer.down && !ee(e) && this.pointerUp()));
	}
	extraButtons(e) {
		for (let { name: t, button: n, bit: r } of F) {
			let i = (e.buttons & r) !== 0;
			i && e.button === n && (e.type === "pointerdown" || e.type === "pointermove") && !this.down.has(t) ? (this.press(t), this.extraBy = e.pointerId, this.element.setPointerCapture?.(e.pointerId)) : !i && this.down.has(t) && this.release(t);
		}
		F.some(({ name: e }) => this.down.has(e)) || (this.extraBy = null);
	}
	releaseExtraButtons() {
		for (let { name: e } of F) this.release(e);
		this.extraBy = null;
	}
	wantsRightClick() {
		return this.handlers.press.has("pointer:right") || this.handlers.release.has("pointer:right") ? !0 : this.isBound("pointer:right");
	}
	pointerUp() {
		this.pointer.down = !1, this.pressedBy = null, this.release("pointer");
	}
	gesture() {
		this.gestured || (this.gestured = !0, this.onFirstGesture?.());
	}
	movePointer(e) {
		let t = this.element.getBoundingClientRect();
		this.pointer.x = e.clientX - t.left, this.pointer.y = e.clientY - t.top;
	}
	pollGamepads() {
		if (typeof navigator > "u" || !navigator.getGamepads) return;
		let e = /* @__PURE__ */ new Set();
		for (let t of navigator.getGamepads()) {
			if (!t) continue;
			t.buttons.forEach((t, n) => {
				let r = M[n];
				r && t.pressed && e.add(r);
			});
			let [n = 0, r = 0] = t.axes;
			n < -.5 && e.add("pad:left"), n > N && e.add("pad:right"), r < -.5 && e.add("pad:up"), r > N && e.add("pad:down");
		}
		for (let t of e) this.padDown.has(t) || this.changed(t, !0);
		for (let t of this.padDown) e.has(t) || this.changed(t, !1);
		this.padDown = e;
	}
	listen(e, t, n) {
		let r = n;
		e.addEventListener(t, r), this.cleanup.push(() => e.removeEventListener(t, r));
	}
}, L = [
	1,
	0,
	0,
	1,
	0,
	0
], ne = 1e5, re = class {
	canvas;
	options;
	ctx;
	width = 0;
	height = 0;
	pixelRatio = 1;
	constructor(e, t = {}) {
		this.canvas = e, this.options = t;
		let n = e.getContext("2d");
		if (!n) throw Error("iio: this browser cannot create a 2D canvas context");
		this.ctx = n;
	}
	resize(e, t, n) {
		this.width = e, this.height = t, this.pixelRatio = n, this.canvas.width = Math.max(1, Math.round(e * n)), this.canvas.height = Math.max(1, Math.round(t * n));
	}
	begin(e) {
		let t = this.ctx;
		t.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0), t.imageSmoothingEnabled = !this.options.pixelArt, t.globalAlpha = 1, t.clearRect(0, 0, this.width, this.height), e !== void 0 && (t.fillStyle = r(e), t.fillRect(0, 0, this.width, this.height));
	}
	drawFrame(e, t, n, r, i = {}) {
		let a = this.ctx;
		a.save(), a.globalAlpha = r.alpha, a.translate(r.x, r.y), r.rotation && a.rotate(r.rotation), i.smooth !== void 0 && (a.imageSmoothingEnabled = i.smooth), a.translate((.5 - r.anchor[0]) * t, (.5 - r.anchor[1]) * n);
		let o = -t / 2, s = -n / 2, c = Math.min(i.cornerRadius ?? 0, Math.abs(t) / 2, Math.abs(n) / 2);
		c > 0 ? (i.shadow && this.castShadow(i.shadow, r.rotation, () => oe(a, o, s, t, n, c)), a.beginPath(), oe(a, o, s, t, n, c), a.clip()) : i.shadow && this.applyShadow(i.shadow), (i.flipX || i.flipY) && a.scale(i.flipX ? -1 : 1, i.flipY ? -1 : 1), a.drawImage(e.image, e.x, e.y, e.w, e.h, o, s, t, n), a.restore();
	}
	drawShape(e, t) {
		let n = this.ctx;
		if (n.save(), n.globalAlpha = t.alpha, n.translate(t.x, t.y), t.rotation && n.rotate(t.rotation), e.shadow && this.applyShadow(e.shadow), e.kind === "text") {
			n.font = `${e.size * t.scale}px ${e.font}`, n.textAlign = e.align, n.textBaseline = "middle", n.fillStyle = this.paintStyle(e.color, [
				t.scale,
				0,
				0,
				t.scale,
				0,
				0
			]), n.fillText(e.text, 0, 0), n.restore();
			return;
		}
		n.beginPath();
		let r = this.trace(e, t);
		this.paint(e, e.kind !== "line", r), n.restore();
	}
	drawPath(e, t, n, r, i) {
		if (e.length === 0) return;
		let a = this.ctx;
		a.save(), a.globalAlpha = r, n.shadow && this.applyShadow(n.shadow), a.beginPath(), e.forEach((e, t) => t === 0 ? a.moveTo(e.x, e.y) : a.lineTo(e.x, e.y)), t && a.closePath(), this.paint(n, t, i ?? L), a.restore();
	}
	pushClip(e) {
		let t = this.ctx;
		if (t.save(), t.beginPath(), "points" in e) e.points.forEach((e, n) => n === 0 ? t.moveTo(e.x, e.y) : t.lineTo(e.x, e.y)), t.closePath();
		else {
			if (e.shape.kind === "text") return;
			t.translate(e.p.x, e.p.y), e.p.rotation && t.rotate(e.p.rotation), this.trace(e.shape, e.p);
		}
		t.clip(), t.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
	}
	popClip() {
		this.ctx.restore();
	}
	end() {}
	destroy() {}
	trace(e, t) {
		let n = this.ctx, r = t.scale;
		switch (e.kind) {
			case "rect": {
				let i = e.size[0] * r, a = e.size[1] * r;
				return n.rect(-t.anchor[0] * i, -t.anchor[1] * a, i, a), [
					r,
					0,
					0,
					r,
					(.5 - t.anchor[0]) * i,
					(.5 - t.anchor[1]) * a
				];
			}
			case "circle": {
				let i = e.radius * r, a = (.5 - t.anchor[0]) * 2 * i, o = (.5 - t.anchor[1]) * 2 * i;
				return n.arc(a, o, i, 0, Math.PI * 2), [
					r,
					0,
					0,
					r,
					a,
					o
				];
			}
			case "ellipse": {
				let i = Math.abs(e.radius[0] * r), a = Math.abs(e.radius[1] * r), o = (.5 - t.anchor[0]) * 2 * i, s = (.5 - t.anchor[1]) * 2 * a;
				return n.ellipse(o, s, i, a, 0, 0, Math.PI * 2), [
					r,
					0,
					0,
					r,
					o,
					s
				];
			}
			case "poly": {
				let [i, a] = z(e.points, t.anchor);
				return e.points.forEach(([e, t], o) => o === 0 ? n.moveTo((e - i) * r, (t - a) * r) : n.lineTo((e - i) * r, (t - a) * r)), n.closePath(), [
					r,
					0,
					0,
					r,
					-i * r,
					-a * r
				];
			}
			case "line": {
				let [i, a] = z([e.from, e.to], t.anchor);
				return n.moveTo((e.from[0] - i) * r, (e.from[1] - a) * r), n.lineTo((e.to[0] - i) * r, (e.to[1] - a) * r), [
					r,
					0,
					0,
					r,
					-i * r,
					-a * r
				];
			}
		}
	}
	paint(e, t, n) {
		let r = this.ctx;
		t && e.color !== void 0 && this.fill(e.color, n), e.outline !== void 0 && (r.strokeStyle = this.paintStyle(e.outline, n), r.lineWidth = e.lineWidth ?? 1, e.dash && r.setLineDash(e.dash), e.dashOffset && (r.lineDashOffset = e.dashOffset), e.lineCap && (r.lineCap = e.lineCap), e.lineJoin && (r.lineJoin = e.lineJoin), r.stroke());
	}
	fill(e, t) {
		let n = this.ctx, r = D(e) ? ie(e, t) : L;
		if (D(e) && e.kind === "radial" && !ae(r)) {
			if (Math.abs(r[0] * r[3] - r[1] * r[2]) < 1e-12) return;
			n.save(), n.transform(...r), n.fillStyle = this.gradient(e, L), n.fill(), n.restore();
		} else n.fillStyle = this.paintStyle(e, r), n.fill();
	}
	paintStyle(e, t) {
		return D(e) ? this.gradient(e, ie(e, t)) : r(e);
	}
	gradient(e, t) {
		let n = this.ctx, [i, a, o, s] = t, c;
		if (e.kind === "linear" && ae(t)) c = n.createLinearGradient(...R(t, e.from), ...R(t, e.to));
		else if (e.kind === "linear") {
			let [r, l] = R(t, e.from), u = e.to[0] - e.from[0], d = e.to[1] - e.from[1], f = i * s - a * o, p = u * u + d * d, m = (s * u - a * d) / f / p, h = (-o * u + i * d) / f / p, g = m * m + h * h;
			c = p > 0 && f !== 0 && g > 0 ? n.createLinearGradient(r, l, r + m / g, l + h / g) : n.createLinearGradient(r, l, r, l);
		} else {
			let r = Math.sqrt(Math.abs(i * s - a * o)), [l, u] = R(t, e.inner), [d, f] = R(t, e.center);
			c = n.createRadialGradient(l, u, Math.max(0, e.innerRadius * r), d, f, Math.max(0, e.radius * r));
		}
		for (let [t, n] of e.stops) c.addColorStop(Math.min(1, Math.max(0, t)), r(n));
		return c;
	}
	applyShadow(e, t = 0, n = 0) {
		let i = this.ctx, a = this.pixelRatio;
		i.shadowColor = r(e.color), i.shadowBlur = (e.blur ?? 0) * a, i.shadowOffsetX = (e.offset?.[0] ?? 0) * a + t, i.shadowOffsetY = (e.offset?.[1] ?? 0) * a + n;
	}
	castShadow(e, t, n) {
		let r = this.ctx, i = this.pixelRatio;
		r.save();
		let a = ne / i;
		r.translate(a * Math.cos(t), -a * Math.sin(t)), this.applyShadow(e, -1e5, 0), r.fillStyle = "black", r.beginPath(), n(), r.fill(), r.restore();
	}
};
function ie(e, t) {
	if (typeof t != "function") return t;
	let n, r;
	e.kind === "linear" ? (n = e.from, r = [e.to[0] - e.from[0], e.to[1] - e.from[1]], r[0] === 0 && r[1] === 0 && (r = [1, 0])) : (n = e.center, r = [e.radius || 1, 0]);
	let i = [-r[1], r[0]], a = t(n[0], n[1]), o = t(n[0] + r[0], n[1] + r[1]), s = t(n[0] + i[0], n[1] + i[1]), c = [o.x - a.x, o.y - a.y], l = [s.x - a.x, s.y - a.y], u = r[0] * r[0] + r[1] * r[1], d = (c[0] * r[0] + l[0] * i[0]) / u, f = (c[0] * r[1] + l[0] * i[1]) / u, p = (c[1] * r[0] + l[1] * i[0]) / u, m = (c[1] * r[1] + l[1] * i[1]) / u;
	return [
		d,
		p,
		f,
		m,
		a.x - d * n[0] - f * n[1],
		a.y - p * n[0] - m * n[1]
	];
}
function R(e, [t, n]) {
	return [e[0] * t + e[2] * n + e[4], e[1] * t + e[3] * n + e[5]];
}
function ae(e) {
	let [t, n, r, i] = e, a = 1e-9 * Math.max(1, Math.abs(t), Math.abs(n), Math.abs(r), Math.abs(i));
	return Math.abs(t - i) < a && Math.abs(n + r) < a || Math.abs(t + i) < a && Math.abs(n - r) < a;
}
function oe(e, t, n, r, i, a) {
	e.moveTo(t + a, n), e.arcTo(t + r, n, t + r, n + i, a), e.arcTo(t + r, n + i, t, n + i, a), e.arcTo(t, n + i, t, n, a), e.arcTo(t, n, t + r, n, a), e.closePath();
}
function z(e, t) {
	let n = 1e400, r = 1e400, i = -1e400, a = -1e400;
	for (let [t, o] of e) t < n && (n = t), t > i && (i = t), o < r && (r = o), o > a && (a = o);
	return n > i ? [0, 0] : [n + t[0] * (i - n), r + t[1] * (a - r)];
}
// src/math/scaleRange.ts
var B = 1e-6, V = 1e6;
function H(e, t) {
	if (!(t >= 1e-6 && t <= 1e6)) throw RangeError(`iio: ${e} must be a number from ${B} to ${V}, got ${t}`);
	return t;
}
// src/core/camera.ts
var U = class {
	pos = new x();
	bounds = null;
	width = 0;
	height = 0;
	prev = new x();
	prevZoom = 1;
	target = null;
	followLerp = 1;
	deadzone = [0, 0];
	scratch = new l();
	zoomValue = 1;
	get zoom() {
		return this.zoomValue;
	}
	set zoom(e) {
		this.zoomValue = H("camera zoom", e);
	}
	follow(e, t = {}) {
		return this.target = e, this.followLerp = t.lerp ?? 1, this.deadzone = t.deadzone ?? [0, 0], this;
	}
	unfollow() {
		return this.target = null, this;
	}
	moveTo(e) {
		return this.pos.copy(e), this.clampToBounds(), this.prev.copy(this.pos), this;
	}
	savePrev() {
		this.prev.copy(this.pos), this.prevZoom = this.zoom;
	}
	update() {
		let e = this.target;
		if (e) {
			if (e.removed) this.target = null;
			else {
				let t = e.worldPos(this.scratch);
				this.pos.x = C(this.pos.x, this.towards(this.pos.x, t.x, this.deadzone[0]), this.followLerp), this.pos.y = C(this.pos.y, this.towards(this.pos.y, t.y, this.deadzone[1]), this.followLerp);
			}
		}
		this.clampToBounds();
	}
	view(e = 1) {
		return {
			x: C(this.prev.x, this.pos.x, e),
			y: C(this.prev.y, this.pos.y, e),
			zoom: C(this.prevZoom, this.zoom, e),
			width: this.width,
			height: this.height
		};
	}
	towards(e, t, n) {
		let r = t - e;
		return Math.abs(r) <= n ? e : t - Math.sign(r) * n;
	}
	clampToBounds() {
		if (!this.bounds) return;
		let e = x.from(this.bounds.min), t = x.from(this.bounds.max);
		this.pos.set(h(this.pos.x, e.x, t.x), h(this.pos.y, e.y, t.y));
	}
}, W = class {
	update;
	render;
	options;
	accumulator = 0;
	last = null;
	id = null;
	active = !1;
	maxSteps;
	now;
	request;
	cancel;
	constructor(e, t, n) {
		if (this.update = e, this.render = t, this.options = n, n.step <= 0) throw Error("iio: step must be positive");
		this.maxSteps = n.maxSteps ?? 8, this.now = n.now ?? (() => performance.now()), this.request = n.request ?? ((e) => requestAnimationFrame(e)), this.cancel = n.cancel ?? ((e) => cancelAnimationFrame(e));
	}
	get running() {
		return this.active;
	}
	start() {
		this.active || (this.active = !0, this.last = null, this.accumulator = 0, this.id = this.request(this.frame));
	}
	stop() {
		this.active = !1, this.id !== null && this.cancel(this.id), this.id = null;
	}
	tick(e) {
		let t = this.options.step, n = this.active;
		if (this.last === null) {
			this.last = e, this.render(1);
			return;
		}
		this.accumulator += Math.min((e - this.last) / 1e3, .25), this.last = e;
		let r = 0;
		for (; this.accumulator >= t && r < this.maxSteps && (!n || this.active);) this.update(t), this.accumulator -= t, r++;
		r === this.maxSteps && (this.accumulator = Math.min(this.accumulator, t)), this.render(Math.min(this.accumulator / t, 1));
	}
	frame = () => {
		this.id = null, this.tick(this.now()), this.active && (this.id = this.request(this.frame));
	};
}, se = 256, G = class {
	cellSize;
	cells = /* @__PURE__ */ new Map();
	items = /* @__PURE__ */ new Set();
	large = /* @__PURE__ */ new Set();
	constructor(e = 4) {
		if (this.cellSize = e, !(e > 0) || !Number.isFinite(e)) throw RangeError(`iio: cellSize must be a positive number, got ${e}`);
	}
	clear() {
		this.cells.clear(), this.items.clear(), this.large.clear();
	}
	insert(e, t) {
		this.items.add(e);
		let n = this.rangeOf(t);
		if (!n) this.large.add(e);
		else for (let t = n.x0; t <= n.x1; t++) for (let r = n.y0; r <= n.y1; r++) {
			let n = `${t},${r}`, i = this.cells.get(n);
			i ? i.push(e) : this.cells.set(n, [e]);
		}
	}
	query(e) {
		let t = this.rangeOf(e);
		if (!t) return new Set(this.items);
		let n = new Set(this.large);
		for (let e = t.x0; e <= t.x1; e++) for (let r = t.y0; r <= t.y1; r++) {
			let t = this.cells.get(`${e},${r}`);
			if (t) for (let e of t) n.add(e);
		}
		return n;
	}
	rangeOf(e) {
		let t = this.cellSize, n = Math.floor(e.minX / t), r = Math.floor(e.maxX / t), i = Math.floor(e.minY / t), a = Math.floor(e.maxY / t);
		return [
			n,
			r,
			i,
			a
		].every(Number.isSafeInteger) && (r - n + 1) * (a - i + 1) <= se ? {
			x0: n,
			x1: r,
			y0: i,
			y1: a
		} : null;
	}
}, K = class {
	rules = /* @__PURE__ */ new Set();
	ignored = /* @__PURE__ */ new Map();
	hash;
	scratch = new l();
	constructor(e = 4) {
		this.hash = new G(e);
	}
	add(e, t, n, r = {}) {
		let i = {
			a: e,
			b: t,
			fn: n,
			response: r.response ?? "none",
			ground: le(r.ground)
		};
		return this.rules.add(i), () => this.rules.delete(i);
	}
	ignore(e) {
		this.ignored.set(e, (this.ignored.get(e) ?? 0) + 1);
		let t = !1;
		return () => {
			if (t) return;
			t = !0;
			let n = this.ignored.get(e) - 1;
			n > 0 ? this.ignored.set(e, n) : this.ignored.delete(e);
		};
	}
	isIgnored(e) {
		return this.ignored.has(e);
	}
	matches(e) {
		for (let t of this.rules) if (e.has(t.a) || e.has(t.b)) return !0;
		return !1;
	}
	run(e) {
		for (let t of e) t.contacts.length = 0;
		if (this.rules.size === 0) return;
		this.hash.clear();
		let t = [];
		for (let n of e) this.active(n) && (t.push(n), this.hash.insert(n, S(this.shapeOf(n))));
		for (let e of this.rules) {
			let n = t.filter((t) => t.has(e.a)), r = {
				rule: e,
				queue: n,
				pending: new Set(n),
				handled: /* @__PURE__ */ new Set()
			};
			for (let t = 0; t < n.length; t++) {
				let i = n[t];
				r.pending.delete(i), this.active(i) && i.has(e.a) && this.check(r, i);
			}
		}
	}
	check(e, t) {
		let { rule: n } = e, r = this.shapeOf(t);
		for (let i of this.hash.query(S(r))) {
			if (i === t || !this.active(i) || !i.has(n.b)) continue;
			let a = n.a === n.b && i.id < t.id ? `${i.id}:${t.id}` : `${t.id}:${i.id}`;
			if (e.handled.has(a)) continue;
			let o = this.shapeOf(i), s = b(this.shapeOf(t), o);
			if (s && (e.handled.add(a), n.response === "block" && this.block(t, s.x, s.y, n.ground), n.fn?.(t, i), this.active(i) && this.refileIfMoved(e, i, o), !this.active(t) || this.refileIfMoved(e, t, r) || !t.has(n.a))) return;
		}
	}
	refileIfMoved(e, t, n) {
		let r = this.shapeOf(t);
		if (s(r, n)) return !1;
		let i = S(r);
		if (this.hash.insert(t, i), t.has(e.rule.a) && this.enqueue(e, t), t.has(e.rule.b)) for (let n of this.hash.query(i)) n !== t && n.has(e.rule.a) && this.enqueue(e, n);
		return !0;
	}
	enqueue(e, t) {
		e.pending.has(t) || (e.pending.add(t), e.queue.push(t));
	}
	active(e) {
		return !e.removed && e.collider !== null && !this.ignored.has(e);
	}
	block(e, t, n, r) {
		let i = Math.hypot(t, n);
		if (i === 0) return;
		let a = t / i, o = n / i;
		if (e.contacts.push(new x(a, o)), r) {
			let e = a * r.x + o * r.y, s = a - e * r.x, c = o - e * r.y, l = Math.hypot(s, c);
			if (e > 0 && e < r.minCos && l >= ce) {
				let e = i / l;
				t = s / l * e, n = c / l * e, a = s / l, o = c / l;
			}
		}
		e.pos.x += t, e.pos.y += n;
		let s = e.vel.x * a + e.vel.y * o;
		s < 0 && (e.vel.x -= s * a, e.vel.y -= s * o);
	}
	shapeOf(e) {
		return m(e.collider, e.worldPos(this.scratch), e.rotation);
	}
}, ce = .5;
function le(e) {
	if (!e) return null;
	let t = x.from(e.up), n = t.length();
	if (!(n > 0) || !Number.isFinite(n)) throw RangeError("iio: ground.up must be a non-zero direction");
	let r = e.maxSlope ?? Math.PI / 4;
	if (!(r >= 0 && r < Math.PI / 2)) throw RangeError(`iio: ground.maxSlope must be from 0 to below π/2, got ${r}`);
	return {
		x: t.x / n,
		y: t.y / n,
		minCos: Math.cos(r)
	};
}
// src/core/entity.ts
var ue = 1, q = class e {
	id = ue++;
	pos;
	vel = new x();
	contacts = [];
	spin = 0;
	integrate;
	rotation;
	pivot;
	scale;
	alpha;
	visible;
	sprite;
	collider;
	layer;
	anchor;
	fixed;
	clip;
	onUpdate;
	data;
	animTime = 0;
	animSpeed;
	removed = !1;
	parent = null;
	scene = null;
	tags;
	behaviors = [];
	children = [];
	prev = {
		x: 0,
		y: 0,
		z: 0,
		rotation: 0
	};
	constructor(e = {}) {
		this.pos = e.pos ? l.from(e.pos) : new l(), this.rotation = e.rotation ?? 0, this.pivot = e.pivot ?? [0, 0], this.visible = e.visible ?? !0, this.animSpeed = e.animSpeed ?? 1, this.scale = e.scale ?? 1, this.alpha = e.alpha ?? 1, this.sprite = e.sprite ?? null, this.collider = e.collider ?? null, this.layer = e.layer ?? 0, this.anchor = e.anchor ?? null, this.fixed = e.fixed ?? !1, this.clip = e.clip ?? !1, this.onUpdate = e.onUpdate ?? null, this.integrate = e.integrate ?? !0, this.data = { ...e.data }, this.tags = new Set(e.tags);
		for (let t of e.children ?? []) this.add(t);
		for (let t of e.behaviors ?? []) this.addBehavior(t);
		this.savePrev();
	}
	has(e) {
		return this.tags.has(e);
	}
	tag(...e) {
		for (let t of e) this.tags.add(t);
		return this;
	}
	untag(...e) {
		for (let t of e) this.tags.delete(t);
		return this;
	}
	addBehavior(e) {
		return this.behaviors.push(e), e.init?.(this), this;
	}
	removeBehavior(e) {
		let t = this.behaviors.indexOf(e);
		return t >= 0 && this.behaviors.splice(t, 1), this;
	}
	add(t) {
		let n = t instanceof e ? t : new e(t);
		for (let e = this; e; e = e.parent) if (e === n) throw Error("iio: cannot add an entity to itself or to one of its descendants");
		if (n.unlink(), n.parent = this, this.children.push(n), this.scene) this.scene.attach(n);
		else if (n.scene) {
			let e = n.scene, t = e.reportLeft(e.takeOut(n));
			if (t) throw t.error;
		}
		return n;
	}
	unlink() {
		let e = this.parent ? this.parent.children : this.scene?.entities, t = e ? e.indexOf(this) : -1;
		t >= 0 && e.splice(t, 1), this.parent = null;
	}
	remove() {
		if (!this.removed) {
			if (this.removed = !0, this.scene) this.scene.queueRemoval(this);
			else for (let e of this.children) e.remove();
		}
	}
	worldPos(e = new l()) {
		e.set(this.pos.x, this.pos.y, this.pos.z);
		for (let t = this.parent; t; t = t.parent) e.add(t.pos);
		return e;
	}
	contains(e) {
		let t = this.footprint();
		return t !== null && _(t, e);
	}
	footprint() {
		let e = this.worldPos();
		if (this.collider) return m(this.collider, e, this.rotation);
		if (!this.sprite) return null;
		let [t, n] = this.pivot, r = Math.cos(this.rotation), i = Math.sin(this.rotation);
		e.x += (t - (t * r - n * i)) * this.scale, e.y += (n - (t * i + n * r)) * this.scale;
		let a = this.fixed ? this.anchor ?? [0, 0] : void 0;
		return v(this.sprite, e, this.rotation, this.scale, this.animTime, a);
	}
	drawPos(e, t = new l()) {
		t.set(0, 0, 0);
		for (let n = this; n; n = n.parent) t.x += C(n.prev.x, n.pos.x, e), t.y += C(n.prev.y, n.pos.y, e), t.z += C(n.prev.z, n.pos.z, e);
		return t;
	}
	drawRotation(e) {
		return C(this.prev.rotation, this.rotation, e);
	}
	savePrev() {
		this.prev.x = this.pos.x, this.prev.y = this.pos.y, this.prev.z = this.pos.z, this.prev.rotation = this.rotation;
	}
	update(e) {
		for (let t of [...this.behaviors]) {
			let n = t.update?.(this, e);
			if (n === "remove") {
				this.remove();
				return;
			}
			n === "done" && this.removeBehavior(t);
		}
		this.onUpdate?.(this, e), this.removed || (this.integrate && (this.pos.x += this.vel.x * e, this.pos.y += this.vel.y * e, this.rotation += this.spin * e), this.animTime += e * this.animSpeed);
	}
}, de = 1e-9;
function J(e) {
	if (!(e > 0 && Number.isFinite(e))) throw RangeError(`iio: seconds must be more than 0, got ${e}`);
	return e;
}
var fe = class {
	entities = [];
	collisions;
	time = 0;
	removals = [];
	listeners = /* @__PURE__ */ new Set();
	timers = [];
	afterUpdate = /* @__PURE__ */ new Set();
	removeListeners = /* @__PURE__ */ new Set();
	firing = null;
	constructor(e = {}) {
		this.collisions = new K(e.cellSize);
	}
	add(e) {
		let t = e instanceof q ? e : new q(e);
		return t.unlink(), this.entities.push(t), this.attach(t), t;
	}
	remove(e) {
		e.remove();
	}
	find(e) {
		let t = [];
		return this.forEach((n) => {
			!n.removed && n.has(e) && t.push(n);
		}), t;
	}
	all() {
		let e = [];
		return this.forEach((t) => e.push(t)), e;
	}
	forEach(e) {
		let t = (n) => {
			for (let r of n) e(r), r.children.length && t(r.children);
		};
		t(this.entities);
	}
	collide(e, t, n, r) {
		return this.collisions.add(e, t, n, r);
	}
	onUpdate(e) {
		return this.listeners.add(e), () => this.listeners.delete(e);
	}
	onAfterUpdate(e) {
		return this.afterUpdate.add(e), () => this.afterUpdate.delete(e);
	}
	onRemove(e) {
		return this.removeListeners.add(e), () => this.removeListeners.delete(e);
	}
	every(e, t) {
		return this.addTimer(e, t, !0);
	}
	after(e, t) {
		return this.addTimer(e, t, !1);
	}
	step(e) {
		let t = this.all();
		for (let e of t) e.savePrev();
		for (let t of [...this.listeners]) t(e);
		this.runTimers(this.time + e);
		for (let n of t) n.removed || n.update(e);
		for (let t of [...this.afterUpdate]) t(e);
		this.collisions.run(this.all());
		let n = this.flush();
		if (this.time += e, n) throw n.error;
	}
	clear() {
		for (let e of this.entities) e.remove();
		let e = this.flush();
		if (e) throw e.error;
	}
	addTimer(e, t, n) {
		let r = J(e), i = this, a = {
			due: (this.firing ?? this.time) + r,
			repeat: n,
			fn: t,
			cancelled: !1,
			get seconds() {
				return r;
			},
			set seconds(e) {
				a.due += J(e) - r, r = e;
			},
			cancel() {
				a.cancelled = !0, i.timers = i.timers.filter((e) => e !== a);
			}
		};
		return this.timers.push(a), a;
	}
	runTimers(e) {
		for (;;) {
			let t = null;
			for (let n of this.timers) n.due <= e + de && (!t || n.due < t.due) && (t = n);
			if (!t) return;
			t.repeat ? t.due += t.seconds : t.cancel(), this.firing = t.due - (t.repeat ? t.seconds : 0);
			try {
				t.fn();
			} finally {
				this.firing = null;
			}
		}
	}
	attach(e) {
		let t = e.scene && e.scene !== this ? e.scene : null, n = t ? t.takeOut(e) : [];
		this.join(e);
		let r = t ? t.reportLeft(n) : null;
		if (r) throw r.error;
	}
	join(e) {
		e.scene = this, e.removed && this.removals.push(e);
		for (let t of e.children) this.join(t);
	}
	queueRemoval(e) {
		this.removals.push(e);
	}
	flush() {
		let e = null;
		for (; this.removals.length;) {
			let t = this.removals;
			this.removals = [];
			let n = [];
			for (let e of t) {
				let t = e.parent ? e.parent.children : this.entities, r = t.indexOf(e);
				r >= 0 && t.splice(r, 1), this.detach(e, n);
			}
			let r = this.report(n);
			e ??= r;
		}
		return e;
	}
	takeOut(e) {
		let t = [], n = (e) => {
			if (e.scene === this) {
				e.scene = null, t.push(e);
				for (let t of e.children) n(t);
			}
		};
		return n(e), t;
	}
	reportLeft(e) {
		return this.report(e);
	}
	detach(e, t) {
		if (e.scene === this) {
			e.removed = !0, e.scene = null, t.push(e);
			for (let n of e.children) this.detach(n, t);
		}
	}
	report(e) {
		let t = null;
		for (let n of e) for (let e of [...this.removeListeners]) try {
			e(n);
		} catch (e) {
			t ??= { error: e };
		}
		return t;
	}
};
// src/core/game.ts
function pe(e, t) {
	return Number(e.entity.fixed) - Number(t.entity.fixed) || e.entity.layer - t.entity.layer || e.depth - t.depth || e.world.z - t.world.z || e.entity.id - t.entity.id;
}
var me = 24, he = 20, ge = 1e-4;
function _e(e, t) {
	return Array.from({ length: me }, (n, r) => {
		let i = r / me * Math.PI * 2;
		return [Math.cos(i) * e, Math.sin(i) * t];
	});
}
var ve = /* @__PURE__ */ new WeakMap();
function ye(e) {
	return e.kind === "linear" ? {
		...e,
		from: [e.from[0], -e.from[1]],
		to: [e.to[0], -e.to[1]]
	} : {
		...e,
		center: [e.center[0], -e.center[1]],
		inner: [e.inner[0], -e.inner[1]]
	};
}
function be(e) {
	return D(e) ? ye(e) : e;
}
var Y = (e) => e !== void 0 && D(e);
function xe(e) {
	let t = e.kind === "text" ? void 0 : e.outline;
	if (e.kind !== "poly" && e.kind !== "line" && !Y(e.color) && !Y(t)) return e;
	let n = ve.get(e);
	return n || (n = e.kind === "poly" ? {
		...e,
		points: e.points.map(([e, t]) => [e, -t])
	} : e.kind === "line" ? {
		...e,
		from: [e.from[0], -e.from[1]],
		to: [e.to[0], -e.to[1]]
	} : { ...e }, Y(e.color) && (n = {
		...n,
		color: be(e.color)
	}), t !== void 0 && Y(t) && (n = {
		...n,
		outline: be(t)
	}), ve.set(e, n)), n;
}
function Se(e) {
	for (let t = e; t; t = t.parent) if (!t.visible) return !1;
	return !0;
}
var Ce = [
	"width",
	"height",
	"style",
	"tabindex",
	"role",
	"aria-label"
], we = class {
	canvas;
	scene;
	camera = new U();
	input;
	assets = new j();
	projection;
	background;
	renderer;
	loop;
	resizeObserver;
	destroyListeners = /* @__PURE__ */ new Set();
	resizeListeners = /* @__PURE__ */ new Set();
	drawListeners = /* @__PURE__ */ new Set();
	ownsCanvas;
	savedAttributes = /* @__PURE__ */ new Map();
	pixelRatio;
	clicks = /* @__PURE__ */ new Map();
	isDestroyed = !1;
	constructor(e, t) {
		let n = typeof e == "string" ? document.querySelector(e) : e;
		if (!n) throw Error(`iio: no element matches ${String(e)}`);
		if (n instanceof HTMLCanvasElement) {
			this.canvas = n, this.ownsCanvas = !1;
			for (let e of Ce) this.savedAttributes.set(e, n.getAttribute(e));
			let e = n.getBoundingClientRect();
			n.style.width || (n.style.width = `${e.width || n.width}px`), n.style.height || (n.style.height = `${e.height || n.height}px`);
		} else this.canvas = document.createElement("canvas"), this.canvas.style.display = "block", this.canvas.style.width = "100%", this.canvas.style.height = "100%", n.appendChild(this.canvas), this.ownsCanvas = !0;
		this.canvas.hasAttribute("tabindex") || (this.canvas.tabIndex = 0), this.canvas.hasAttribute("role") || this.canvas.setAttribute("role", "application"), t.label === void 0 && this.canvas.hasAttribute("aria-label") || this.canvas.setAttribute("aria-label", t.label ?? "Game"), this.projection = t.projection, this.background = t.background, this.pixelRatio = t.pixelRatio, this.scene = new fe(t.cellSize === void 0 ? {} : { cellSize: t.cellSize }), this.renderer = new re(this.canvas, t.pixelArt === void 0 ? {} : { pixelArt: t.pixelArt }), this.input = new I(this.canvas, (e, t) => {
			this.projection.toWorld(e, this.camera.view(1), t);
		}), this.input.onFirstGesture = () => this.assets.unlockAudio(), this.loop = new W((e) => this.step(e), (e) => this.render(e), { step: t.fixedStep ?? 1 / 60 }), this.resizeObserver = typeof ResizeObserver > "u" ? null : new ResizeObserver(() => this.resize()), this.resizeObserver?.observe(this.canvas), this.resize(), t.paused || this.loop.start();
	}
	get width() {
		return this.camera.width;
	}
	get height() {
		return this.camera.height;
	}
	get paused() {
		return !this.loop.running;
	}
	get destroyed() {
		return this.isDestroyed;
	}
	add(e) {
		return this.scene.add(e);
	}
	remove(e) {
		e.remove();
	}
	find(e) {
		return this.scene.find(e);
	}
	collide(e, t, n, r) {
		return this.scene.collide(e, t, n, r);
	}
	onUpdate(e) {
		return this.scene.onUpdate(e);
	}
	onAfterUpdate(e) {
		return this.scene.onAfterUpdate(e);
	}
	onRemove(e) {
		return this.scene.onRemove(e);
	}
	onDestroy(e) {
		return this.destroyListeners.add(e), () => this.destroyListeners.delete(e);
	}
	every(e, t) {
		return this.scene.every(e, t);
	}
	after(e, t) {
		return this.scene.after(e, t);
	}
	onClick(e, t, n = {}) {
		let r = n.button ?? "pointer", i = this.clicks.get(r);
		i || (i = {
			entries: /* @__PURE__ */ new Set(),
			stop: this.input.on("press", r, () => this.dispatchClick(r))
		}, this.clicks.set(r, i));
		let a = {
			target: e,
			fn: t
		};
		i.entries.add(a);
		let { entries: o } = i;
		return () => {
			o.delete(a);
			let e = this.clicks.get(r);
			e && e.entries.size === 0 && (e.stop(), this.clicks.delete(r));
		};
	}
	entitiesAt(e = this.input.pointer) {
		let t = this.camera.view(1), n = this.projection.toWorld(e, t), r = new l(), i = [];
		return this.scene.forEach((a) => {
			if (a.removed || !Se(a)) return;
			let o = a.worldPos();
			if (a.fixed) {
				if (!a.contains(e)) return;
			} else if (this.projection.visible && !this.projection.visible(o, t) || !a.contains(this.groundUnder(e, n, o.z, t, r))) return;
			i.push({
				entity: a,
				world: o,
				depth: a.fixed ? 0 : this.projection.depth(o, t)
			});
		}), i.sort(pe).reverse().map((e) => e.entity);
	}
	groundUnder(e, t, n, r, i) {
		if (i.set(t.x, t.y, 0), n === 0) return i;
		let a = {
			x: e.x,
			y: e.y
		}, o = new l(), s = new x(), c = (e, t, i) => (this.projection.toWorld({
			x: e,
			y: t
		}, r, o), o.z = n, this.projection.toScreen(o, r, i)), u = new x(), d = new x();
		for (let t = 0; t < he; t++) {
			c(a.x, a.y, s);
			let t = e.x - s.x, n = e.y - s.y;
			if (!Number.isFinite(t) || !Number.isFinite(n) || Math.hypot(t, n) < ge) break;
			c(a.x + 1, a.y, u), c(a.x, a.y + 1, d);
			let r = u.x - s.x, i = d.x - s.x, o = u.y - s.y, l = d.y - s.y, f = r * l - i * o;
			Math.abs(f) > 1e-12 && Number.isFinite(f) ? (a.x += (l * t - i * n) / f, a.y += (r * n - o * t) / f) : (a.x += t, a.y += n);
		}
		return this.projection.toWorld(a, r, i);
	}
	dispatchClick(e) {
		let t = this.clicks.get(e)?.entries;
		if (t) for (let e of this.entitiesAt()) {
			let n = [...t].filter(({ target: t }) => typeof t == "string" ? e.has(t) : t === e);
			if (n.length !== 0) {
				for (let { fn: t } of n) t(e);
				return;
			}
		}
	}
	onDraw(e) {
		return this.drawListeners.add(e), () => this.drawListeners.delete(e);
	}
	onResize(e) {
		return this.resizeListeners.add(e), () => this.resizeListeners.delete(e);
	}
	pause() {
		this.loop.stop();
	}
	resume() {
		this.isDestroyed || this.loop.start();
	}
	destroy() {
		if (this.isDestroyed) return;
		this.isDestroyed = !0;
		let e = null;
		for (let t of [...this.destroyListeners]) try {
			t();
		} catch (t) {
			e ??= { error: t };
		}
		this.loop.stop(), this.input.destroy(), this.resizeObserver?.disconnect(), this.renderer.destroy(), this.assets.destroy(), this.ownsCanvas && this.canvas.remove();
		for (let [e, t] of this.savedAttributes) t === null ? this.canvas.removeAttribute(e) : this.canvas.setAttribute(e, t);
		if (e) throw e.error;
	}
	step(e) {
		this.input.update(), this.camera.savePrev(), this.scene.step(e), this.camera.update(), this.input.endStep();
	}
	render(e = 1) {
		let t = this.camera.view(e), n = [];
		this.scene.forEach((r) => {
			if (!r.sprite || r.removed || !Se(r)) return;
			let i = r.drawPos(e);
			(r.fixed || !this.projection.visible || this.projection.visible(i, t)) && n.push({
				entity: r,
				world: i,
				depth: r.fixed ? 0 : this.projection.depth(i, t)
			});
		}), n.sort(pe), this.renderer.begin(this.background);
		let r = /* @__PURE__ */ new Map(), i = [];
		for (let a of n) {
			i.length = 0;
			for (let n = a.entity.parent; n; n = n.parent) {
				if (!n.clip) continue;
				let a = r.get(n);
				a === void 0 && (a = this.clipRegion(n, e, t), r.set(n, a)), a && i.push(a);
			}
			for (let e = i.length - 1; e >= 0; e--) this.renderer.pushClip(i[e]);
			this.draw(a, t, e);
			for (let e = 0; e < i.length; e++) this.renderer.popClip();
		}
		if (this.drawListeners.size) {
			let e = new l(), n = { path: (n, r) => {
				let i = n.map((n) => this.projection.toScreen(e.set(n.x, n.y, 0), t));
				this.renderer.drawPath(i, r.closed ?? !1, r, 1);
			} };
			for (let e of [...this.drawListeners]) e(n);
		}
		this.renderer.end();
	}
	place(e, t, n, r) {
		let i = e.drawRotation(r), a = e.fixed ? new x(t.x, t.y) : this.projection.toScreen(t, n), o = (e.fixed ? 1 : this.projection.pixelsPerUnit(n, t)) * e.scale, s = (e.fixed ? 1 : n.zoom) * e.scale, c = e.anchor ?? (e.fixed ? [0, 0] : this.projection.anchor), l = !e.fixed && this.projection.yUp === !0, u = l ? -i : i, d = e.pivot[0] * o, f = (l ? -e.pivot[1] : e.pivot[1]) * o;
		if (u && (d || f)) {
			let e = Math.cos(u), t = Math.sin(u);
			a.x += d - (d * e - f * t), a.y += f - (d * t + f * e);
		}
		return {
			p: {
				x: a.x,
				y: a.y,
				scale: o,
				rotation: u,
				alpha: e.alpha,
				anchor: c
			},
			rotation: i,
			zoom: s,
			yUp: l
		};
	}
	clipRegion(e, t, n) {
		let r = e.sprite;
		if (!r || r.kind === "text") return null;
		let i = e.drawPos(t), { p: a, rotation: o, zoom: s, yUp: c } = this.place(e, i, n, t);
		if (r.kind === "image" || r.kind === "animation") {
			let t = r.kind === "image" ? r.frame : p(r, e.animTime);
			return {
				shape: {
					kind: "rect",
					size: [r.size ? r.size[0] : a.scale === 0 ? 0 : t.w * s / a.scale, r.size ? r.size[1] : a.scale === 0 ? 0 : t.h * s / a.scale]
				},
				p: a
			};
		}
		return r.flat && !e.fixed ? r.kind === "line" ? null : { points: this.flatPoints(r, e, i, o, n).points } : {
			shape: c ? xe(r) : r,
			p: a
		};
	}
	draw({ entity: e, world: t }, n, r) {
		let i = e.sprite;
		if (!i || e.alpha <= 0) return;
		let { p: a, rotation: o, zoom: s, yUp: c } = this.place(e, t, n, r);
		if (i.kind === "image" || i.kind === "animation") {
			let t = i.kind === "image" ? i.frame : p(i, e.animTime), n = i.size ? i.size[0] * a.scale : t.w * s, r = i.size ? i.size[1] * a.scale : t.h * s, o = i.cornerRadius === void 0 ? i : {
				...i,
				cornerRadius: i.cornerRadius * (i.size ? a.scale : s)
			};
			this.renderer.drawFrame(t, n, r, a, o);
		} else if (i.kind !== "text" && i.flat && !e.fixed) {
			let { points: r, closed: a, project: s } = this.flatPoints(i, e, t, o, n);
			this.renderer.drawPath(r, a, i, e.alpha, s);
		} else this.renderer.drawShape(c ? xe(i) : i, a);
	}
	flatPoints(e, t, n, r, i) {
		let a, o = !0;
		switch (e.kind) {
			case "rect": {
				let [t, n] = e.size;
				a = [
					[-t / 2, -n / 2],
					[t / 2, -n / 2],
					[t / 2, n / 2],
					[-t / 2, n / 2]
				];
				break;
			}
			case "circle":
				a = _e(e.radius, e.radius);
				break;
			case "ellipse":
				a = _e(e.radius[0], e.radius[1]);
				break;
			case "poly":
				a = [...e.points];
				break;
			case "line": a = [e.from, e.to], o = !1;
		}
		let s = Math.cos(r), c = Math.sin(r), u = t.scale, [d, f] = t.pivot, p = new l(), m = (e, t) => {
			let r = e - d, a = t - f;
			return p.set(n.x + (d + r * s - a * c) * u, n.y + (f + r * c + a * s) * u, n.z), this.projection.toScreen(p, i);
		};
		return {
			points: a.map(([e, t]) => m(e, t)),
			closed: o,
			project: m
		};
	}
	resize() {
		let e = this.canvas.getBoundingClientRect(), t = e.width || this.canvas.width, n = e.height || this.canvas.height, r = this.pixelRatio ?? (typeof devicePixelRatio == "number" ? devicePixelRatio : 1);
		this.renderer.resize(t, n, r);
		let i = t !== this.camera.width || n !== this.camera.height;
		if (this.camera.width = t, this.camera.height = n, !this.isDestroyed) {
			if (i) for (let e of [...this.resizeListeners]) e(t, n);
			this.render(1);
		}
	}
};
function Te(e, t) {
	return new we(e, t);
}
// src/projection/projection.ts
function X(e) {
	return H("view zoom", e.zoom);
}
function Ee(e = {}) {
	let t = H("unit", e.unit ?? 32);
	return {
		name: "topDown",
		anchor: [.5, .5],
		toScreen(e, n, r = new x()) {
			let i = t * X(n);
			return r.set((e.x - n.x) * i + n.width / 2, (e.y - n.y) * i + n.height / 2);
		},
		toWorld(e, n, r = new l()) {
			let i = t * X(n);
			return r.set((e.x - n.width / 2) / i + n.x, (e.y - n.height / 2) / i + n.y, 0);
		},
		depth: (e) => e.y,
		pixelsPerUnit: (e) => t * X(e)
	};
}
function De(e = {}) {
	let t = H("unit", e.unit ?? 32);
	return {
		name: "sideScroller",
		anchor: [.5, .5],
		yUp: !0,
		gravity: e.gravity ?? 30,
		toScreen(e, n, r = new x()) {
			let i = t * X(n);
			return r.set((e.x - n.x) * i + n.width / 2, -(e.y - n.y) * i + n.height / 2);
		},
		toWorld(e, n, r = new l()) {
			let i = t * X(n);
			return r.set((e.x - n.width / 2) / i + n.x, -(e.y - n.height / 2) / i + n.y, 0);
		},
		depth: () => 0,
		pixelsPerUnit: (e) => t * X(e)
	};
}
function Oe(e = {}) {
	let t = H("unit", e.unit ?? 32), n = e.tilt ?? .75;
	if (!(n >= .05 && n <= 1)) throw RangeError(`iio: tilt must be from 0.05 to 1, got ${n}`);
	return {
		name: "threeQuarter",
		anchor: [.5, 1],
		tilt: n,
		toScreen(e, r, i = new x()) {
			let a = t * X(r);
			return i.set((e.x - r.x) * a + r.width / 2, ((e.y - r.y) * n - e.z) * a + r.height / 2);
		},
		toWorld(e, r, i = new l()) {
			let a = t * X(r);
			return i.set((e.x - r.width / 2) / a + r.x, (e.y - r.height / 2) / (a * n) + r.y, 0);
		},
		depth: (e) => e.y,
		pixelsPerUnit: (e) => t * X(e)
	};
}
function ke(e = {}) {
	let [t, n] = e.tile ?? [64, 32];
	H("tile width", t), H("tile height", n);
	let r = t / 2, i = n / 2;
	return {
		name: "isometric",
		anchor: [.5, 1],
		toScreen(e, t, a = new x()) {
			let o = (e.x - e.y - (t.x - t.y)) * r, s = (e.x + e.y - (t.x + t.y)) * i - e.z * n, c = X(t);
			return a.set(o * c + t.width / 2, s * c + t.height / 2);
		},
		toWorld(e, t, n = new l()) {
			let a = X(t), o = r * a, s = i * a, c = (e.x - t.width / 2) / o + (t.x - t.y), u = (e.y - t.height / 2) / s + (t.x + t.y);
			return n.set((c + u) / 2, (u - c) / 2, 0);
		},
		depth: (e) => e.x + e.y,
		pixelsPerUnit: (e) => n * X(e)
	};
}
// src/projection/road.ts
var Z = .5;
function Ae(e) {
	let t = e.track;
	if (t.length === 0) throw RangeError("iio: a road needs at least one section");
	let n = H("halfWidth", e.halfWidth ?? 5), r = H("height", e.height ?? 3), i = e.behind ?? 6;
	if (!(i >= 0 && Number.isFinite(i))) throw RangeError(`iio: behind must be 0 or more, got ${i}`);
	let a = H("drawDistance", e.drawDistance ?? 300), o = e.fov ?? 100;
	if (!(o >= 10 && o <= 170)) throw RangeError(`iio: fov must be from 10 to 170 degrees, got ${o}`);
	let s = 1 / Math.tan(o * Math.PI / 360), c = e.horizon ?? .5, u = e.loop ?? !0, d = [], f = [], p = [], m = [], h = 0, g = 0, _ = 0, v = 0;
	for (let e of t) {
		H("section length", e.length);
		let t = e.curve ?? 0;
		d.push(h), f.push(g), p.push(_), m.push(v), _ += g * e.length + t * e.length * e.length / 2, g += t * e.length, v += e.hill ?? 0, h += e.length;
	}
	let y = h, b = g, S = _, C = v;
	function w(e) {
		let n = 0, r = t.length - 1;
		for (; n < r;) {
			let t = n + r + 1 >> 1;
			d[t] <= e ? n = t : r = t - 1;
		}
		return n;
	}
	function T(e) {
		if (!u) return [0, e];
		let t = Math.floor(e / y);
		return [t, e - t * y];
	}
	function E(e) {
		let [, n] = T(e);
		return n < 0 || n >= y ? 0 : t[w(n)].curve ?? 0;
	}
	function D(e) {
		let [n, r] = T(e);
		if (r < 0) return 0;
		if (r >= y) return b;
		let i = w(r);
		return n * b + f[i] + (t[i].curve ?? 0) * (r - d[i]);
	}
	function O(e) {
		let [n, r] = T(e);
		if (r < 0) return 0;
		if (r >= y) return S + b * (r - y);
		let i = w(r), a = r - d[i], o = p[i] + f[i] * a + (t[i].curve ?? 0) * a * a / 2;
		return n * S + b * (y * n * (n - 1) / 2 + n * r) + o;
	}
	function k(e) {
		let [, n] = T(e);
		if (n < 0) return 0;
		if (n >= y) return C;
		let r = w(n), i = t[r], a = (n - d[r]) / i.length;
		return m[r] + (i.hill ?? 0) * (1 - Math.cos(Math.PI * a)) / 2;
	}
	function A(e, t) {
		let n = e - t;
		return u ? n - Math.floor((n + y / 2) / y) * y : n;
	}
	function j(e, t) {
		return t.width / 2 * s * H("view zoom", t.zoom) / Math.max(e, Z);
	}
	function M(e) {
		let t = e.y - i;
		return {
			y: t,
			height: k(e.y) + r,
			drift: O(t),
			heading: D(t)
		};
	}
	function N(e, t, n, r, i, a) {
		let o = i.y + t, s = O(o) - i.drift - i.heading * t, l = j(t, r);
		return a.set(r.width / 2 + (e + s - r.x) * l, r.height * c + (i.height - k(o) - n) * l);
	}
	return {
		name: "road",
		anchor: [.5, 1],
		length: y,
		halfWidth: n,
		loop: u,
		drawDistance: a,
		curveAt: E,
		heightAt: k,
		headingAt: D,
		wrap: (e) => u ? T(e)[1] : e,
		toScreen(e, t, n = new x()) {
			let r = M(t);
			return N(e.x, A(e.y, r.y), e.z, t, r, n);
		},
		toWorld(e, t, n = new l()) {
			let r = M(t), i = new x(), o = (e) => N(0, e, 0, t, r, i).y, s = Z, c = Z;
			for (; c < a && (c = Math.min(a, c * 1.05 + .25), !(o(c) <= e.y));) s = c;
			if (o(c) <= e.y) for (let t = 0; t < 60; t++) {
				let t = (s + c) / 2;
				o(t) <= e.y ? c = t : s = t;
			}
			let d = c, f = r.y + d, p = O(f) - r.drift - r.heading * d, m = (e.x - t.width / 2) / j(d, t) + t.x - p;
			return n.set(m, u ? T(f)[1] : f, 0);
		},
		depth: (e, t) => t ? -A(e.y, t.y - i) : -e.y,
		visible(e, t) {
			let n = A(e.y, t.y - i);
			return n > Z && n < a;
		},
		pixelsPerUnit: (e, t) => j(t ? A(t.y, e.y - i) : i, e)
	};
}
function je(e, t = {}) {
	let n = H("segment", t.segment ?? 3), r = Math.max(1, Math.round(t.stripe ?? 3)), a = Math.max(1, Math.round(t.lanes ?? 3)), o = t.colors ?? {}, s = o.road ?? ["#5a5f6b", "#555a66"], c = o.grass ?? ["#4f7a42", "#47703b"], l = o.rumble ?? ["#d8dee9", "#bf616a"], u = o.lane ?? "#e5e9f0", d = e.halfWidth, f = Math.max(1, Math.round(e.length / n)), p = e.length / f, m = (e, t, n = 0) => i([
		[n - e, -p],
		[n + e, -p],
		[n + e, 0],
		[n - e, 0]
	], t, { flat: !0 }), h = [];
	for (let e = 0; e < f; e++) {
		let t = Math.floor(e / r) % 2, n = [
			m(d * 20, c[t]),
			m(d * 1.15, l[t]),
			m(d, s[t])
		];
		if (t === 0) for (let e = 1; e < a; e++) n.push(m(d * .02, u, -d + 2 * d * e / a));
		for (let t of n) h.push({
			pos: [0, (e + 1) * p],
			sprite: t
		});
	}
	return {
		tags: ["road"],
		children: h
	};
}
// src/math/ease.ts
var Me = (e) => e, Ne = (e) => e * e, Pe = (e) => e * (2 - e), Fe = (e) => e < .5 ? 2 * e * e : -1 + (4 - 2 * e) * e;
// src/behaviors.ts
function Ie(e) {
	return { init(t) {
		t.vel.copy(e);
	} };
}
function Le(e) {
	let t = x.from(e);
	return { update(e, n) {
		e.vel.x += t.x * n, e.vel.y += t.y * n;
	} };
}
function Re(e) {
	return { init(t) {
		t.spin = e;
	} };
}
function ze(e) {
	return { update(t, n) {
		t.spin += e * n;
	} };
}
function Be(e, t = [0, 0]) {
	let n = x.from(e), r = x.from(t);
	return {
		vel: n,
		acc: r,
		update(e, t) {
			n.x += r.x * t, n.y += r.y * t, e.pos.x += n.x * t, e.pos.y += n.y * t;
		}
	};
}
function Ve(e, t) {
	return t ? (t(e), "done") : "remove";
}
function He(e, t) {
	let n = 1, r = 0;
	return {
		init(e) {
			n = e.alpha;
		},
		update(i, a) {
			return r += a, i.alpha = Math.max(0, n * (1 - r / e)), r >= e ? Ve(i, t) : void 0;
		}
	};
}
function Ue(e, t) {
	let n = 1, r = 0;
	return {
		init(e) {
			n = e.scale;
		},
		update(i, a) {
			return r += a, i.scale = Math.max(0, n * (1 - r / e)), r >= e ? Ve(i, t) : void 0;
		}
	};
}
function We(e, t) {
	let n = x.from(e.min), r = x.from(e.max), i = new l();
	return { update(e) {
		let a = e.worldPos(i);
		if (!(a.x >= n.x && a.x <= r.x && a.y >= n.y && a.y <= r.y)) {
			if (!t) return "remove";
			t(e);
		}
	} };
}
function Ge(e, t) {
	return t === "x" || t === "y" || t === "z" ? e.pos[t] : e[t];
}
function Ke(e, t, n) {
	t === "x" || t === "y" || t === "z" ? e.pos[t] = n : e[t] = n;
}
function qe(e, t, n = Fe, r) {
	let i = Object.keys(e), a = {}, o = 0;
	return {
		init(e) {
			for (let t of i) a[t] = Ge(e, t);
		},
		update(s, c) {
			o += c;
			let l = t > 0 ? Math.min(1, o / t) : 1, u = n(l);
			for (let t of i) {
				let n = a[t];
				Ke(s, t, n + (e[t] - n) * u);
			}
			if (!(l < 1)) return r?.(s), "done";
		}
	};
}
var Q = 64, Je = .001;
function $(e, t, n, r) {
	for (let [t, n] of e.entries()) r[t].copy(n);
	for (let n = e.length - 1; n > 0; n--) for (let e = 0; e < n; e++) {
		let n = r[e], i = r[e + 1];
		n.set(n.x + (i.x - n.x) * t, n.y + (i.y - n.y) * t);
	}
	return n.copy(r[0]);
}
function Ye(e, t) {
	if (e.length < 1 || e.length > 3) throw RangeError(`iio: bezier takes 1 to 3 points after the start, got ${e.length}`);
	let { speed: n, seconds: r } = t;
	if (n === void 0 == (r === void 0)) throw Error("iio: bezier needs either speed or seconds");
	if (n !== void 0 && !(n > 0 && Number.isFinite(n))) throw RangeError(`iio: bezier speed must be more than 0, got ${n}`);
	if (r !== void 0 && !(r >= 0 && Number.isFinite(r))) throw RangeError(`iio: bezier seconds must be 0 or more, got ${r}`);
	let i = t.ease ?? Me, a = [], o = [], s = [], c = 0, l = 0, u = 0, d = new x(), f = new x(), p = new x(), m = (e) => {
		if (c <= 0) return +(e > 0);
		let t = 0, n = Q;
		for (; t < n;) {
			let r = t + n >> 1;
			s[r] < e ? t = r + 1 : n = r;
		}
		if (t === 0) return 0;
		let r = s[t - 1], i = s[t] - r;
		return (t - 1 + (i > 0 ? (e - r) / i : 0)) / Q;
	};
	return {
		init(i) {
			let u = new x(i.pos.x, i.pos.y);
			a.push(u);
			for (let n of e) {
				let e = x.from(n);
				a.push(t.relative ? e.add(u) : e);
			}
			for (let e = 0; e < a.length; e++) o.push(new x());
			let f = u.clone();
			for (let e = 0; e <= Q; e++) $(a, e / Q, d, o), c += Math.hypot(d.x - f.x, d.y - f.y), s.push(c), f.copy(d);
			l = r ?? c / n;
		},
		update(e, n) {
			u += n;
			let r = l > 0 ? Math.min(1, u / l) : 1, s = m(i(r) * c);
			if ($(a, s, d, o), e.pos.x = d.x, e.pos.y = d.y, t.face) {
				let t = Math.min(1, s + Je);
				$(a, t, f, o), $(a, t - Je, p, o), (f.x !== p.x || f.y !== p.y) && (e.rotation = Math.atan2(f.y - p.y, f.x - p.x));
			}
			if (!(r < 1)) return t.onDone?.(e), "done";
		}
	};
}
var Xe = 1 - 1e-6;
function Ze(e, t, n) {
	let r = null, i = null, a = !1, s = 1, c = 0, l = 1e400, u, p = 0, m = t === void 0 ? null : [t, n], h = () => i === null ? null : e[i], g = () => {
		let e = h();
		r && e && (r.sprite = e, r.animSpeed = 0, r.animTime = c);
	}, _ = (e) => {
		let t = h();
		if (!t) return;
		let n = t.frames.length, r = (Math.trunc(e) % n + n) % n;
		c = o(t, r) + (s < 0 ? t.frames[r].duration * Xe : 0), g();
	}, v = () => {
		let e = h();
		a = !1, _(s >= 0 ? e.frames.length - 1 : 0), r && u?.(r);
	}, y = {
		get current() {
			return i;
		},
		get playing() {
			return a;
		},
		get frame() {
			let e = h();
			return e ? f(e, c) : 0;
		},
		set frame(e) {
			_(e);
		},
		get speed() {
			return s;
		},
		set speed(e) {
			s = e;
		},
		play(t, n = {}) {
			if (!r) return m = [t, n], y;
			let o = e[t];
			if (!o) throw Error(`iio: no animation named "${t}"`);
			let c = n.speed ?? 1;
			return !n.restart && t === i && a && Math.sign(c) === Math.sign(s) ? (s = c, y) : (p++, i = t, s = c, l = n.repeat ?? (o.loop ? 1e400 : 1), u = n.onComplete, a = l > 0, _(n.frame ?? (s < 0 ? o.frames.length - 1 : 0)), a || v(), y);
		},
		stop() {
			return a = !1, y;
		},
		resume() {
			return i !== null && l > 0 && (a = !0), y;
		},
		next() {
			return _(y.frame + 1), y;
		},
		prev() {
			return _(y.frame - 1), y;
		},
		init(e) {
			if (r = e, m) {
				let [e, t] = m;
				m = null, y.play(e, t);
			}
		},
		update(e, t) {
			let n = h();
			if (!a || !n || r !== e) return;
			let i = d(n);
			if (i <= 0) return;
			c += t * s;
			let o = p;
			for (; a && o === p && (c >= i || c < 0);) l--, l <= 0 ? v() : c += c >= i ? -i : i;
			a && o === p && g();
		}
	};
	return y;
}
function Qe(e) {
	if (!(e > 0 && Number.isFinite(e))) throw RangeError(`iio: grip must be more than 0, got ${e}`);
	return e;
}
function $e(e) {
	let t = e.maxSpeed ?? 60, n = e.accel ?? 20, r = e.braking ?? 45, i = e.drag ?? 6, a = e.steering ?? 12, o = Qe(e.grip ?? 6), s = e.offRoad ?? .4, c = 0, l = 0, u = !1;
	return {
		get speed() {
			return c;
		},
		get offRoad() {
			return u;
		},
		stop() {
			c = 0, l = 0;
		},
		update(d, f) {
			d.vel.y < l - 1e-9 && (c = Math.max(0, d.vel.y));
			let p = e.controls(), m = h(p.throttle, 0, 1), g = h(p.brake, 0, 1);
			c += (m * n - g * r - (m > 0 ? 0 : i)) * f, u = e.road ? Math.abs(d.pos.x) > e.road.halfWidth : !1;
			let _ = u ? t * s : t;
			c = c > _ ? Math.max(_, c - r * f) : Math.max(0, c);
			let v = c / t, y = e.road ? e.road.curveAt(d.pos.y) * c * c / o : 0;
			d.vel.x = h(p.steer, -1, 1) * a * Math.min(1, v * 1.5) - y, d.vel.y = c, l = c;
		}
	};
}
function et(e) {
	let t = e.speed ?? 6, n = e.gravity ?? 30, r = e.maxFall ?? 20, i = e.coyoteTime ?? .1, a = e.jumpBuffer ?? .1, o = Math.sqrt(2 * n * (e.jump ?? 3)), s = Math.cos(e.maxSlope ?? Math.PI / 4), c = !1, l = 1e400, u = 0, d = !1, f = !1;
	return {
		get grounded() {
			return c;
		},
		update(p, m) {
			let g = e.controls();
			c = p.contacts.some((e) => e.y >= s), l = c ? 0 : l + m;
			let _ = g.jump && !d;
			u = _ ? a : Math.max(0, u - m), d = g.jump, (_ || u > 0) && l <= i && (p.vel.y = o, u = 0, l = 1e400, c = !1, f = !0), f && p.vel.y <= 0 && (f = !1), f && !g.jump && (p.vel.y *= .5, f = !1), p.vel.x = h(g.move, -1, 1) * t, p.vel.y = Math.max(p.vel.y - n * m, -r);
		}
	};
}
// src/tilemap.ts
function tt(e) {
	let t = [], n = e.rows.length - 1;
	return e.rows.forEach((r, i) => {
		let a = e.yUp ? n - i : i;
		(typeof r == "string" ? [...r] : r).forEach((n, r) => {
			if (n === null) return;
			let i = e.tiles[String(n)];
			if (!i) return;
			let o = [...i.tags ?? [], ...i.solid ? ["solid"] : []];
			t.push({
				pos: [r + .5, a + .5],
				layer: i.layer ?? e.layer ?? -1,
				tags: o,
				...i.sprite ? { sprite: i.sprite } : {},
				...i.solid ? { collider: { box: [1, 1] } } : {}
			});
		});
	}), {
		pos: e.origin ?? [0, 0],
		tags: ["tilemap"],
		children: t
	};
}
function nt(e, t = {
	x: 0,
	y: 0
}, n = 1) {
	return [Math.floor((e.x - t.x) / n), Math.floor((e.y - t.y) / n)];
}
// src/index.ts
var rt = "2.0.0";
export { j as Assets, U as Camera, re as CanvasRenderer, K as CollisionSystem, t as Color, q as Entity, we as Game, I as Input, W as Loop, V as MAX_SCALE, B as MIN_SCALE, fe as Scene, A as Sound, G as SpatialHash, x as Vec2, l as Vec3, Le as acceleration, u as animation, d as animationDuration, Ze as animator, Ye as bezier, We as bounds, S as boundsOf, $e as carHandling, nt as cellAt, y as circle, h as clamp, _ as containsPoint, r as css, Be as drift, Ne as easeIn, Fe as easeInOut, Pe as easeOut, g as ellipse, He as fade, p as frameAt, f as frameIndexAt, o as frameStart, w as image, D as isGradient, ke as isometric, P as keyName, C as lerp, c as line, Me as linear, E as linearGradient, b as overlap, et as platformer, i as poly, e as radialGradient, T as rect, m as resolveCollider, Ae as road, je as roadSurface, a as sheet, Ue as shrink, De as sideScroller, Re as spin, ze as spinAcceleration, Te as start, n as text, Oe as threeQuarter, tt as tilemap, Ee as topDown, qe as tween, Ie as velocity, rt as version };

//# sourceMappingURL=iio.js.map