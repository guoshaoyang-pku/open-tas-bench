//#region src/core/car-spec.ts
/**
* Physical layout of the Roadster shared by physics and rendering.
*
* Car-local frame: origin at the center of mass, +x forward, +y up, +z right.
* At rest on flat ground the tire contact patches are at y = -CAR.comHeight.
*/
const CAR = {
	/** Bumper to bumper (m). */
	length: 4.45,
	/** Body width; the car has no mirrors (m). */
	width: 2,
	/** Ground to roof at rest (m). */
	height: 1.12,
	wheelbase: 2.72,
	/** Wheel center to wheel center across the car (m). */
	track: 1.72,
	wheelRadius: .36,
	wheelWidth: .3,
	/** Ground to the underside of the body at rest (m). */
	groundClearance: .12,
	/** Ground to the center of mass at rest (m). */
	comHeight: .5,
	/** Front axle to front bumper (m). */
	frontOverhang: .95,
	/** Rear axle to rear bumper (m). */
	rearOverhang: .78
};
const axle = CAR.wheelbase / 2;
const wheelY = CAR.wheelRadius - CAR.comHeight;
const half = CAR.track / 2;
/** Wheel centers in car-local coordinates, order FL, FR, RL, RR. */
const WHEEL_CENTERS = [
	[
		axle,
		wheelY,
		-half
	],
	[
		axle,
		wheelY,
		half
	],
	[
		-axle,
		wheelY,
		-half
	],
	[
		-axle,
		wheelY,
		half
	]
];
axle + .55, axle + .55, -axle - .42, -axle - .42;
/** Collision box in car-local coordinates. The bottom face is the tire contact plane. */
const BODY_BOX = {
	minX: -axle - CAR.rearOverhang,
	maxX: axle + CAR.frontOverhang,
	minY: -CAR.comHeight,
	maxY: CAR.height - CAR.comHeight,
	minZ: -CAR.width / 2,
	maxZ: CAR.width / 2
};
//#endregion
//#region src/core/math.ts
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const GRAVITY = 9.81;
function clamp(v, min, max) {
	return v < min ? min : v > max ? max : v;
}
/** Wrap an angle to (-PI, PI]. */
function wrapAngle(a) {
	const w = a - TAU * Math.floor((a + Math.PI) / TAU);
	return w === -Math.PI ? Math.PI : w;
}
/** Distance from `a` to the nearest multiple of a full turn (rad, >= 0). */
function offFullTurn(a) {
	return Math.abs(wrapAngle(a));
}
//#endregion
//#region src/core/snapshot.ts
/**
* A new snapshot of the car at rest on flat ground at the origin: upright,
* grounded, full tank, everything else zero. Pure data, so the audio self-check
* and the dev pages can fake a car without pulling in the physics.
*/
function createCarSnapshot() {
	return {
		mode: "grounded",
		position: {
			x: 0,
			y: CAR.comHeight,
			z: 0
		},
		velocity: {
			x: 0,
			y: 0,
			z: 0
		},
		quaternion: {
			x: 0,
			y: 0,
			z: 0,
			w: 1
		},
		pitch: 0,
		roll: 0,
		speed: 0,
		throttle: 0,
		brake: 0,
		gas: 1,
		thrusters: [
			0,
			0,
			0,
			0
		],
		wheelSpin: 0,
		suspension: 0,
		onRamp: false,
		heightAboveGround: 0,
		airTime: 0,
		trickPitch: 0,
		trickRoll: 0
	};
}
//#endregion
//#region src/physics/profile.ts
const STEP = .05;
/**
* Builds a riding-surface curve by integrating curvature along arc length,
* starting at (startX, 0) on the ground plane heading +x. Sampling interpolates a
* dense table.
*/
function createProfile(opts) {
	const total = opts.segments.reduce((sum, seg) => sum + seg.length, 0);
	const count = Math.ceil(total / STEP) + 1;
	const xs = new Float64Array(count);
	const ys = new Float64Array(count);
	const angles = new Float64Array(count);
	const curvatures = new Float64Array(count);
	const curvatureAt = (s) => {
		let acc = 0;
		for (const seg of opts.segments) {
			if (s <= acc + seg.length) {
				const t = seg.length > 0 ? (s - acc) / seg.length : 0;
				return seg.k0 + (seg.k1 - seg.k0) * t;
			}
			acc += seg.length;
		}
		const last = opts.segments[opts.segments.length - 1];
		return last ? last.k1 : 0;
	};
	let x = opts.startX;
	let y = 0;
	let angle = 0;
	xs[0] = x;
	ys[0] = y;
	angles[0] = 0;
	curvatures[0] = curvatureAt(0);
	for (let i = 1; i < count; i++) {
		const s0 = (i - 1) * STEP;
		const ds = Math.min(STEP, total - s0);
		const midAngle = angle + curvatureAt(s0 + ds / 4) * (ds / 2);
		x += Math.cos(midAngle) * ds;
		y += Math.sin(midAngle) * ds;
		angle += curvatureAt(s0 + ds / 2) * ds;
		xs[i] = x;
		ys[i] = y;
		angles[i] = angle;
		curvatures[i] = curvatureAt(s0 + ds);
	}
	const sample = (s) => {
		const c = Math.min(Math.max(s, 0), total);
		const f = c / STEP;
		const i = Math.min(Math.floor(f), count - 2);
		const t = f - i;
		return {
			s: c,
			x: xs[i] + (xs[i + 1] - xs[i]) * t,
			y: ys[i] + (ys[i + 1] - ys[i]) * t,
			angle: angles[i] + (angles[i + 1] - angles[i]) * t,
			curvature: curvatures[i] + (curvatures[i + 1] - curvatures[i]) * t
		};
	};
	return {
		length: total,
		rampStart: opts.rampStart ?? opts.segments[0]?.length ?? total,
		sample,
		samples(step, from = 0, to = total) {
			const a = Math.max(0, Math.min(from, to));
			const b = Math.min(total, Math.max(from, to));
			const n = Math.max(1, Math.ceil((b - a) / step));
			const out = [];
			for (let i = 0; i <= n; i++) out.push(sample(a + (b - a) * i / n));
			return out;
		}
	};
}
//#endregion
//#region src/levels/backflip.ts
/** Flat runway length before the ramp; the ramp base sits at world x = 0. */
const RUNWAY = 500;
const backflipLevel = {
	id: "backflip",
	title: "BACKFLIP",
	venue: "The Curl",
	tagline: "Ride a 24 m curl ramp, flip backwards and land it on cold-gas thrusters.",
	howTo: [
		"Build speed down the runway and hit the Curl.",
		"Keep the rotation going backwards until the car is upright.",
		"Fire the thrusters to soften the landing on the runway."
	],
	spinAxis: "pitch",
	profile: createProfile({
		startX: -500,
		segments: [{
			length: RUNWAY,
			k0: 0,
			k1: 0
		}, ...[
			{
				length: 5,
				k0: 0,
				k1: .16
			},
			{
				length: 5,
				k0: .16,
				k1: .1
			},
			{
				length: 11,
				k0: .1,
				k1: .03
			},
			{
				length: 10,
				k0: .03,
				k1: .13
			},
			{
				length: 3.5,
				k0: .13,
				k1: .08
			}
		]],
		rampStart: RUNWAY
	}),
	obstacles: [],
	spawnS: 330,
	gasCapacity: 2.6,
	speedHint: [85 / 3.6, 105 / 3.6],
	goal: {
		requireRampLaunch: true,
		minTouchdownX: null
	},
	camera: {
		airView: "side",
		focusX: -12
	}
};
//#endregion
//#region src/physics/collision.ts
/**
* Car-local collision points: the 8 corners of BODY_BOX, then the 4 tire contact
* points (wheel centers − wheel radius in local y). Stored flat as x, y, z triples.
*/
const COLLISION_POINTS = (() => {
	const pts = [];
	for (const x of [BODY_BOX.minX, BODY_BOX.maxX]) for (const y of [BODY_BOX.minY, BODY_BOX.maxY]) for (const z of [BODY_BOX.minZ, BODY_BOX.maxZ]) pts.push(x, y, z);
	for (const [x, y, z] of WHEEL_CENTERS) pts.push(x, y - CAR.wheelRadius, z);
	return new Float64Array(pts);
})();
const POINT_COUNT = COLLISION_POINTS.length / 3;
const BOX_CX = (BODY_BOX.minX + BODY_BOX.maxX) / 2;
const BOX_CY = (BODY_BOX.minY + BODY_BOX.maxY) / 2;
const BOX_CZ = (BODY_BOX.minZ + BODY_BOX.maxZ) / 2;
const BOX_HX = (BODY_BOX.maxX - BODY_BOX.minX) / 2;
const BOX_HY = (BODY_BOX.maxY - BODY_BOX.minY) / 2;
const BOX_HZ = (BODY_BOX.maxZ - BODY_BOX.minZ) / 2;
/**
* Row-major rotation matrix of the stunt-plane pose q = qZ(pitch) · qX(roll).
* Column 1 (m[1], m[4], m[7]) is the car's up axis.
*/
function poseMatrix(pitch, roll, m) {
	const cp = Math.cos(pitch);
	const sp = Math.sin(pitch);
	const cr = Math.cos(roll);
	const sr = Math.sin(roll);
	m[0] = cp;
	m[1] = -sp * cr;
	m[2] = sp * sr;
	m[3] = sp;
	m[4] = cp * cr;
	m[5] = -cp * sr;
	m[6] = 0;
	m[7] = sr;
	m[8] = cr;
}
/** The same stunt-plane pose qZ(pitch) · qX(roll) as a unit quaternion. */
function poseQuaternion(pitch, roll, out) {
	const cp = Math.cos(pitch / 2);
	const sp = Math.sin(pitch / 2);
	const cr = Math.cos(roll / 2);
	const sr = Math.sin(roll / 2);
	out.x = cp * sr;
	out.y = sp * sr;
	out.z = sp * cr;
	out.w = cp * cr;
}
/** Row-major rotation matrix of a unit quaternion. */
function quatMatrix(q, m) {
	const { x, y, z, w } = q;
	m[0] = 1 - 2 * (y * y + z * z);
	m[1] = 2 * (x * y - z * w);
	m[2] = 2 * (x * z + y * w);
	m[3] = 2 * (x * y + z * w);
	m[4] = 1 - 2 * (x * x + z * z);
	m[5] = 2 * (y * z - x * w);
	m[6] = 2 * (x * z - y * w);
	m[7] = 2 * (y * z + x * w);
	m[8] = 1 - 2 * (x * x + y * y);
}
/**
* The car's body box projected onto the x-y plane: a zonotope (center plus three
* generators, one per box axis). Exact for any 3D orientation.
*/
var CarHull = class {
	cx = 0;
	cy = 0;
	gx = /* @__PURE__ */ new Float64Array(3);
	gy = /* @__PURE__ */ new Float64Array(3);
	/** Half extents of the axis-aligned bounds. */
	ex = 0;
	ey = 0;
	/** From the COM position (x-y) and a row-major rotation matrix. */
	set(px, py, m) {
		this.cx = px + m[0] * BOX_CX + m[1] * BOX_CY + m[2] * BOX_CZ;
		this.cy = py + m[3] * BOX_CX + m[4] * BOX_CY + m[5] * BOX_CZ;
		this.gx[0] = m[0] * BOX_HX;
		this.gy[0] = m[3] * BOX_HX;
		this.gx[1] = m[1] * BOX_HY;
		this.gy[1] = m[4] * BOX_HY;
		this.gx[2] = m[2] * BOX_HZ;
		this.gy[2] = m[5] * BOX_HZ;
		this.ex = Math.abs(this.gx[0]) + Math.abs(this.gx[1]) + Math.abs(this.gx[2]);
		this.ey = Math.abs(this.gy[0]) + Math.abs(this.gy[1]) + Math.abs(this.gy[2]);
	}
	/** Half width of the hull's projection onto the unit axis (nx, ny). */
	radius(nx, ny) {
		const g = this.gx;
		const h = this.gy;
		return Math.abs(g[0] * nx + h[0] * ny) + Math.abs(g[1] * nx + h[1] * ny) + Math.abs(g[2] * nx + h[2] * ny);
	}
};
function prepareObstacles(list) {
	return list.map((o) => {
		const count = o.polygon.length;
		const vx = new Float64Array(count);
		const vy = new Float64Array(count);
		o.polygon.forEach(([x, y], i) => {
			vx[i] = x;
			vy[i] = y;
		});
		const nx = new Float64Array(count);
		const ny = new Float64Array(count);
		const lo = new Float64Array(count);
		const hi = new Float64Array(count);
		for (let k = 0; k < count; k++) {
			const j = (k + 1) % count;
			const ex = vx[j] - vx[k];
			const ey = vy[j] - vy[k];
			const len = Math.hypot(ex, ey) || 1;
			nx[k] = ey / len;
			ny[k] = -ex / len;
			let a = Infinity;
			let b = -Infinity;
			for (let i = 0; i < count; i++) {
				const p = vx[i] * nx[k] + vy[i] * ny[k];
				a = Math.min(a, p);
				b = Math.max(b, p);
			}
			lo[k] = a;
			hi[k] = b;
		}
		return {
			label: o.label,
			count,
			vx,
			vy,
			nx,
			ny,
			lo,
			hi,
			minX: Math.min(...vx),
			maxX: Math.max(...vx),
			minY: Math.min(...vy),
			maxY: Math.max(...vy),
			z: o.z,
			halfZ: o.sizeZ / 2
		};
	});
}
function createContact() {
	return {
		nx: 0,
		ny: 1,
		depth: 0,
		px: 0,
		py: 0
	};
}
/** Overlaps shallower than this (m) do not count, so touching faces are not a hit. */
const SAT_EPSILON = 1e-4;
/**
* Separating-axis test between the car hull and a convex obstacle polygon. When `out`
* is given and they overlap, it receives the minimum translation and a contact point.
*/
function hullOverlaps(h, o, out) {
	if (h.cx + h.ex <= o.minX || h.cx - h.ex >= o.maxX || h.cy + h.ey <= o.minY || h.cy - h.ey >= o.maxY) return false;
	let bestDepth = Infinity;
	let bestNx = 0;
	let bestNy = 0;
	for (let k = 0; k < o.count; k++) {
		const nx = o.nx[k];
		const ny = o.ny[k];
		const c = h.cx * nx + h.cy * ny;
		const r = h.radius(nx, ny);
		const up = o.hi[k] - (c - r);
		const down = c + r - o.lo[k];
		if (up <= SAT_EPSILON || down <= SAT_EPSILON) return false;
		if (out && Math.min(up, down) < bestDepth) {
			bestDepth = Math.min(up, down);
			const sign = up <= down ? 1 : -1;
			bestNx = nx * sign;
			bestNy = ny * sign;
		}
	}
	for (let g = 0; g < 3; g++) {
		const len = Math.hypot(h.gx[g], h.gy[g]);
		if (len < 1e-6) continue;
		const nx = -h.gy[g] / len;
		const ny = h.gx[g] / len;
		const c = h.cx * nx + h.cy * ny;
		const r = h.radius(nx, ny);
		let a = Infinity;
		let b = -Infinity;
		for (let i = 0; i < o.count; i++) {
			const p = o.vx[i] * nx + o.vy[i] * ny;
			if (p < a) a = p;
			if (p > b) b = p;
		}
		const up = b - (c - r);
		const down = c + r - a;
		if (up <= SAT_EPSILON || down <= SAT_EPSILON) return false;
		if (out && Math.min(up, down) < bestDepth) {
			bestDepth = Math.min(up, down);
			const sign = up <= down ? 1 : -1;
			bestNx = nx * sign;
			bestNy = ny * sign;
		}
	}
	if (!out) return true;
	out.nx = bestNx;
	out.ny = bestNy;
	out.depth = bestDepth;
	contactPoint(h, o, bestNx, bestNy, out);
	return true;
}
/**
* Contact point for push direction n: the middle of the overlap of the car's deepest
* feature (a corner, or a face square to n) and the obstacle's outermost feature,
* measured along the tangent. A car tripping on the low stage gets its contact at the
* stage edge height, not mid-bumper.
*/
function contactPoint(h, o, nx, ny, out) {
	const tx = -ny;
	const ty = nx;
	let px = h.cx;
	let py = h.cy;
	let half = 0;
	for (let g = 0; g < 3; g++) {
		const d = h.gx[g] * nx + h.gy[g] * ny;
		const len = Math.hypot(h.gx[g], h.gy[g]);
		if (Math.abs(d) > .02 * len) {
			const s = d > 0 ? -1 : 1;
			px += s * h.gx[g];
			py += s * h.gy[g];
		} else half += Math.abs(h.gx[g] * tx + h.gy[g] * ty);
	}
	const carT = px * tx + py * ty;
	const carN = px * nx + py * ny;
	let top = -Infinity;
	for (let i = 0; i < o.count; i++) top = Math.max(top, o.vx[i] * nx + o.vy[i] * ny);
	let oa = Infinity;
	let ob = -Infinity;
	for (let i = 0; i < o.count; i++) {
		if (o.vx[i] * nx + o.vy[i] * ny < top - .001) continue;
		const t = o.vx[i] * tx + o.vy[i] * ty;
		oa = Math.min(oa, t);
		ob = Math.max(ob, t);
	}
	const lo = Math.max(carT - half, oa);
	const hi = Math.min(carT + half, ob);
	const mid = lo <= hi ? (lo + hi) / 2 : (carT + (oa + ob) / 2) / 2;
	const depth = (carN + top) / 2;
	out.px = tx * mid + nx * depth;
	out.py = ty * mid + ny * depth;
}
//#endregion
//#region src/physics/tuning.ts
/**
* Every physics tunable in one place. SI units (m, s, rad); accelerations in m/s².
* Changing a value here changes how the stunts play: run `npx vitest run` afterwards,
* the physics tests prove that both stunts (single and double) are still landable.
*/
const TUNING = {
	/** Fixed simulation sub-step (s). Everything is integrated at this rate. */
	substep: 1 / 240,
	/** Longest frame a single step() call simulates (s); longer frames are clamped. */
	maxFrame: .1,
	/** Motor acceleration at full throttle from standstill. */
	motorAccel: 9,
	/** Motor push falls off as 1 − (v / motorTopSpeed)² (m/s). */
	motorTopSpeed: 70,
	/** Service brake deceleration toward standstill. */
	brakeDecel: 14,
	/** Below this speed (m/s) a held brake engages reverse. */
	reverseEngageSpeed: .5,
	/** Reverse acceleration while the brake is held at standstill. */
	reverseAccel: 4,
	/** Top reverse speed (m/s). */
	reverseMaxSpeed: 8,
	/** Rolling resistance (constant deceleration while moving). */
	rollingResistance: .15,
	/** Aerodynamic drag coefficient: deceleration = drag · v · |v|. Also used in the air. */
	drag: 4e-4,
	/** After a scored landing the car brakes itself at this rate. */
	autoBrakeDecel: 12,
	/** Thrust lift-off is only possible on ground flatter than this (rad). */
	liftOffMaxAngle: 30 * DEG,
	/**
	* No new lift-off for this long after a touchdown (s), so thrusting into the ramp
	* base does not bounce on and off it every sub-step.
	*/
	liftOffCooldown: .2,
	/** Cold-gas lift acceleration along the car's up axis. */
	thrustAccel: 2.6 * GRAVITY,
	/** Angular acceleration from the spin input (rad/s²). */
	spinAccel: 9,
	/**
	* Spin rate cap per player axis (rad/s). It sets how long a double takes: at 4.5 a
	* double backflip needs more than the recommended speed to finish before touchdown.
	* The kickflip rolls a full 360° on its own (no ramp rotation), so roll is faster.
	*/
	spinMaxRate: {
		pitch: 4.5,
		roll: 6
	},
	/**
	* Decay of the spin rate without input (1/s) when the stabilizer did not catch the
	* release: a full-rate spin coasts ~45° (roll) / ~35° (pitch) and stops there, so
	* letting go upside down still wrecks.
	*/
	spinDamping: 7.5,
	/**
	* Release stabilizer ("hold to spin, let go when it's nearly upright"): when the spin
	* key is let go in the air, the stabilizing thrusters level the car onto the nearest
	* upright orientation if the release was within catchWindow of it, early or late.
	*/
	catchWindow: 100 * DEG,
	/**
	* The release is judged by the angle this long (s) before the key went up: players
	* react ~0.2 s late, so a late release reaches further past upright than an early one.
	*/
	catchReaction: .1,
	/** Critically damped PD of the stabilizer: natural frequency (rad/s)... */
	stabilizerFreq: 10,
	/** ...limited to the angular acceleration the thrusters can give (rad/s²). */
	stabilizerAccel: 40,
	/** Strong PD that keeps the non-player axis level (kickflip pitch). */
	holdStiffness: 60,
	holdDamping: 16,
	/** Jet level added to the pair that creates the player's rotation torque. */
	spinJetLevel: .65,
	/** Most jet level the stabilizer (and the level hold) adds to a pair. */
	assistJetLevel: .3,
	/** Seconds back on flat ground before the trick rotation counter resets. */
	trickResetDelay: .25,
	/**
	* A flip event fires this close to a full turn (rad): the stabilizer settles onto
	* upright from either side, so a caught early release never quite crosses 360°.
	*/
	flipTolerance: 5 * DEG,
	/** Landing grades: max angle error (rad) and max impact speed (m/s) for each grade. */
	grades: {
		perfect: {
			angle: 10 * DEG,
			impact: 4
		},
		great: {
			angle: 20 * DEG,
			impact: 7
		},
		good: {
			angle: 35 * DEG,
			impact: 11
		}
	},
	/** Fraction of the along-track speed kept through a clean touchdown. */
	landingSpeedKeep: .92,
	/** Impact speed (m/s) that fully compresses the visual suspension. */
	landingKickSpeed: 8,
	/** Visual tilt left over from a touchdown decays at this rate (1/s). */
	landingTiltDecay: 14,
	/** settled fires when the speed drops below this (m/s) after a scored landing... */
	landSettleSpeed: .5,
	/** ...or after this many seconds. */
	landSettleTimeout: 2.5,
	/**
	* Hops that never get the car's underside this high (m) do not end the run, so a
	* stray tap of the thrust button is not scored as a "TOO SHORT" jump.
	*/
	minScoredJumpHeight: .5,
	/** Thickness of the Curl's riding shell (m); points further behind it are free space. */
	rampShellThickness: 1.5,
	/**
	* Points that are already inside the ramp shell or the ground when the car leaves
	* them are ignored until they come out, unless they get deeper than this (m). A rigid
	* car on a concave curve sinks a few cm in, and its rotation off the lip swings the
	* tail ~0.3–0.5 m further in for the ~0.1 s until the tail passes the lip.
	*/
	leaveTolerance: 1,
	/** Wheel spin-down rate in the air (1/s). */
	wheelAirDecay: .6,
	/** Suspension spring: natural frequency (rad/s) and damping ratio. */
	suspensionFreq: 11,
	suspensionDampingRatio: .35,
	/** Suspension compression per g of extra ramp load. */
	suspensionLoadScale: .07,
	wreck: {
		restitution: .25,
		/** Impacts slower than this (m/s) do not bounce (keeps resting contacts calm). */
		bounceThreshold: 1,
		friction: .6,
		linearDamping: .02,
		angularDamping: .2,
		/** Contact solver passes per sub-step. */
		iterations: 4,
		/** Fraction of the penetration removed per sub-step and the allowed slop (m). */
		correction: .6,
		slop: .004,
		/** impact events: minimum normal speed (m/s), speed for intensity 1, min interval (s). */
		impactMinSpeed: 2,
		impactFullSpeed: 15,
		impactInterval: .12,
		/** Extra deterministic tumble (rad/s per m/s of impact) so wrecks leave the stunt plane. */
		tumbleRoll: .1,
		tumbleYaw: .07,
		/** Sideways drift (m/s per m/s of impact). */
		drift: .03,
		/** At rest: |v| and |ω| below these for restTime seconds; or settled after timeout. */
		restSpeed: .3,
		restSpin: .3,
		restTime: .5,
		timeout: 5
	}
};
/** Autopilot scripts per level and style, proven by the physics tests. */
const AUTOPILOT = {
	backflip: {
		/** Middle of the HUD speed band. */
		clean: {
			turns: 1,
			speed: 95 / 3.6,
			liftX: 0,
			liftVy: 0
		},
		/** A double needs more speed than the band (it works from ~105 km/h). */
		double: {
			turns: 2,
			speed: 140 / 3.6,
			liftX: 0,
			liftVy: 0
		}
	},
	kickflip: {
		/** Upside down right above the Semi, like the unveil photos. */
		clean: {
			turns: -1,
			speed: 70 / 3.6,
			liftX: -28,
			liftVy: 9
		},
		/** A higher hop (~14 m) leaves time for two rolls. */
		double: {
			turns: -2,
			speed: 70 / 3.6,
			liftX: -32,
			liftVy: 13
		}
	},
	/** Speed controller gain (throttle per m/s of error). */
	speedGain: .6,
	/** Spin controller gain (input per rad/s of rate error). */
	spinGain: 4,
	/** Braking curve uses this share of the spin acceleration. */
	spinBrakeShare: .8,
	/** Let go (the release stabilizer takes over) this close to the target (rad)... */
	settleAngle: 17.5 * DEG,
	/** ...once the spin is slower than this (rad/s). */
	settleRate: 2.4,
	/** Thrust only within this angle of upright (rad). */
	thrustWindow: 25 * DEG,
	/** Aimed speed into the ground at touchdown (m/s). */
	touchdownSpeed: 2.2,
	/**
	* The landing burn starts / stops when the deceleration needed to touch down at
	* touchdownSpeed exceeds these shares of the thrust available.
	*/
	burnOn: .8,
	burnOff: .35
};
/** Score table. All values are points. */
const SCORING = {
	/** Per completed turn on the pitch axis (backflip / frontflip). */
	pitchTurn: 1e3,
	/** Per completed turn on the roll axis (kickflip / heelflip). */
	rollTurn: 800,
	/** Multiples are worth more: × (1 + multipleBonus · (|turns| − 1)). */
	multipleBonus: .5,
	/** A clean jump without a full rotation ("NO FLIP" / "OLLIE"). */
	noFlip: 150,
	perAirSecond: 150,
	perMeterHeight: 25,
	/** Points for a full tank left at touchdown (scaled by the fraction left). */
	fullGas: 500,
	/** Landing-grade multiplier applied to the sum. */
	multiplier: {
		perfect: 2,
		great: 1.5,
		good: 1
	}
};
//#endregion
//#region src/physics/scoring.ts
/** Completed turns in an accumulated rotation (rad), rounded to the nearest full turn. */
function turnsFrom(angle) {
	const turns = Math.round(angle / TAU);
	return turns === 0 ? 0 : turns;
}
const MULTIPLE_PREFIX = [
	"",
	"",
	"DOUBLE ",
	"TRIPLE "
];
function flipName(turns, positive, negative) {
	const n = Math.abs(turns);
	const base = turns > 0 ? positive : negative;
	return n < MULTIPLE_PREFIX.length ? MULTIPLE_PREFIX[n] + base : `${n}× ${base}`;
}
/**
* Display name of a trick from signed turn counts. Pitch + is a backflip, roll − (◀) a
* kickflip and roll + (▶) a heelflip. Zero turns is "NO FLIP" on the backflip level and
* "OLLIE" on the kickflip level.
*/
function trickName(pitchTurns, rollTurns, level) {
	const parts = [];
	if (pitchTurns !== 0) parts.push(flipName(pitchTurns, "BACKFLIP", "FRONTFLIP"));
	if (rollTurns !== 0) parts.push(flipName(rollTurns, "HEELFLIP", "KICKFLIP"));
	if (parts.length === 0) return level === "backflip" ? "NO FLIP" : "OLLIE";
	return parts.join(" + ");
}
/** Trick from the rotation accumulated since leaving flat ground (rad, signed). */
function evaluateTrick(trickPitch, trickRoll, level) {
	const pitchTurns = turnsFrom(trickPitch);
	const rollTurns = turnsFrom(trickRoll);
	return {
		name: trickName(pitchTurns, rollTurns, level),
		pitchTurns,
		rollTurns
	};
}
/**
* Grades a touchdown from the angle between the car's up axis and the surface normal
* (rad) and the speed into the surface (m/s). Over 35° is an "angle" wreck, otherwise
* too fast is an "impact" wreck.
*/
function gradeLanding(angleError, impactSpeed) {
	const { perfect, great, good } = TUNING.grades;
	if (angleError <= perfect.angle && impactSpeed <= perfect.impact) return {
		ok: true,
		grade: "perfect"
	};
	if (angleError <= great.angle && impactSpeed <= great.impact) return {
		ok: true,
		grade: "great"
	};
	if (angleError <= good.angle && impactSpeed <= good.impact) return {
		ok: true,
		grade: "good"
	};
	return {
		ok: false,
		reason: angleError > good.angle ? "angle" : "impact"
	};
}
function axisPoints(turns, perTurn) {
	const n = Math.abs(turns);
	return n === 0 ? 0 : perTurn * n * (1 + SCORING.multipleBonus * (n - 1));
}
/** Trick points before the landing multiplier. */
function trickPoints(trick) {
	const points = axisPoints(trick.pitchTurns, SCORING.pitchTurn) + axisPoints(trick.rollTurns, SCORING.rollTurn);
	return points === 0 ? SCORING.noFlip : points;
}
/**
* Score of a clean landing. Components are integers before the multiplier; the total
* is (trick + air + height + gas) × multiplier, rounded. Missing the goal ("TOO SHORT")
* voids the trick points and the multiplier.
*/
function scoreLanding(trick, grade, stats, goalMet) {
	const trickPts = goalMet ? Math.round(trickPoints(trick)) : 0;
	const air = Math.round(SCORING.perAirSecond * Math.max(0, stats.airTime));
	const height = Math.round(SCORING.perMeterHeight * Math.max(0, stats.maxHeight));
	const gas = Math.round(SCORING.fullGas * Math.min(1, Math.max(0, stats.gasLeft)));
	const multiplier = goalMet ? SCORING.multiplier[grade] : 1;
	return {
		trick: trickPts,
		air,
		height,
		gas,
		multiplier,
		total: Math.round((trickPts + air + height + gas) * multiplier)
	};
}
/** Assembles the full result of a run-ending clean touchdown. */
function buildLandingResult(opts) {
	const trick = evaluateTrick(opts.trickPitch, opts.trickRoll, opts.level);
	return {
		grade: opts.grade,
		angleError: opts.angleError,
		impactSpeed: opts.impactSpeed,
		trick,
		stats: opts.stats,
		goalMet: opts.goalMet,
		score: scoreLanding(trick, opts.grade, opts.stats, opts.goalMet)
	};
}
//#endregion
//#region src/physics/track.ts
function createFrame() {
	return {
		x: 0,
		y: 0,
		angle: 0,
		curvature: 0,
		tx: 1,
		ty: 0
	};
}
function createRampHit() {
	return {
		s: 0,
		dist: 0,
		along: 0,
		nx: 0,
		ny: 1
	};
}
/** Table resolution along the ramp (matches the profile's own table). */
const TABLE_STEP = .05;
/** Coarse search stride in table entries (0.5 m). */
const COARSE_EVERY = 10;
/** Projections closer than this to the ramp ends count as on the ramp (m). */
const END_TOLERANCE = .05;
/**
* Allocation-free view of a level profile for the physics: the flat runway is handled
* analytically, the ramp section through dense tables built once from the profile.
*/
var TrackGeometry = class {
	length;
	rampStart;
	hasRamp;
	/** World x of the runway start (s = 0) and of its end (the ramp base). */
	runwayStartX;
	runwayEndX;
	/** Height of the runway. */
	groundY;
	/** Ramp bounding box (empty when there is no ramp). */
	minX;
	maxX;
	minY;
	maxY;
	count;
	step;
	xs;
	ys;
	angles;
	curvatures;
	txs;
	tys;
	/** Last table index of the upward-facing (angle ≤ 90°) part of the ramp. */
	risingEnd;
	scratch = createFrame();
	constructor(profile) {
		this.length = profile.length;
		this.rampStart = profile.rampStart;
		const base = profile.sample(profile.rampStart);
		this.runwayEndX = base.x;
		this.groundY = base.y;
		this.runwayStartX = base.x - profile.rampStart;
		const rampLength = profile.length - profile.rampStart;
		this.hasRamp = rampLength > 1e-6;
		this.count = this.hasRamp ? Math.max(2, Math.round(rampLength / TABLE_STEP) + 1) : 0;
		this.step = this.hasRamp ? rampLength / (this.count - 1) : 1;
		this.xs = new Float64Array(this.count);
		this.ys = new Float64Array(this.count);
		this.angles = new Float64Array(this.count);
		this.curvatures = new Float64Array(this.count);
		this.txs = new Float64Array(this.count);
		this.tys = new Float64Array(this.count);
		let minX = Infinity;
		let maxX = -Infinity;
		let minY = Infinity;
		let maxY = -Infinity;
		let risingEnd = 0;
		for (let i = 0; i < this.count; i++) {
			const p = profile.sample(profile.rampStart + i * this.step);
			this.xs[i] = p.x;
			this.ys[i] = p.y;
			this.angles[i] = p.angle;
			this.curvatures[i] = p.curvature;
			this.txs[i] = Math.cos(p.angle);
			this.tys[i] = Math.sin(p.angle);
			minX = Math.min(minX, p.x);
			maxX = Math.max(maxX, p.x);
			minY = Math.min(minY, p.y);
			maxY = Math.max(maxY, p.y);
			if (p.angle <= Math.PI / 2) risingEnd = i;
		}
		this.minX = minX;
		this.maxX = maxX;
		this.minY = minY;
		this.maxY = maxY;
		this.risingEnd = risingEnd;
	}
	/** True when s lies on the ramp (curved) section. */
	isRamp(s) {
		return this.hasRamp && s > this.rampStart;
	}
	/** Writes the riding-surface frame at arc length s (clamped to the profile). */
	frameAt(s, out) {
		const c = s < 0 ? 0 : s > this.length ? this.length : s;
		if (!this.hasRamp || c <= this.rampStart) {
			out.x = this.runwayEndX - (this.rampStart - c);
			out.y = this.groundY;
			out.angle = 0;
			out.curvature = 0;
			out.tx = 1;
			out.ty = 0;
			return out;
		}
		return this.rampFrame(c - this.rampStart, out);
	}
	/** Frame at u meters along the ramp (u in [0, ramp length]). */
	rampFrame(u, out) {
		const f = u / this.step;
		let i = Math.floor(f);
		if (i < 0) i = 0;
		else if (i > this.count - 2) i = this.count - 2;
		const t = f - i;
		const j = i + 1;
		out.x = this.xs[i] + (this.xs[j] - this.xs[i]) * t;
		out.y = this.ys[i] + (this.ys[j] - this.ys[i]) * t;
		out.angle = this.angles[i] + (this.angles[j] - this.angles[i]) * t;
		out.curvature = this.curvatures[i] + (this.curvatures[j] - this.curvatures[i]) * t;
		out.tx = this.txs[i] + (this.txs[j] - this.txs[i]) * t;
		out.ty = this.tys[i] + (this.tys[j] - this.tys[i]) * t;
		return out;
	}
	/**
	* Closest point on the ramp curve to (px, py). Returns false without touching `hit`
	* when there is no ramp or the point is further than `margin` from its bounding box.
	*/
	closestOnRamp(px, py, hit, margin = 2.5) {
		if (!this.hasRamp || px < this.minX - margin || px > this.maxX + margin || py < this.minY - margin || py > this.maxY + margin) return false;
		const xs = this.xs;
		const ys = this.ys;
		const last = this.count - 1;
		let best = last;
		let bestD = (px - xs[last]) ** 2 + (py - ys[last]) ** 2;
		for (let i = 0; i < last; i += COARSE_EVERY) {
			const dx = px - xs[i];
			const dy = py - ys[i];
			const d = dx * dx + dy * dy;
			if (d < bestD) {
				bestD = d;
				best = i;
			}
		}
		const rampLength = last * this.step;
		const f = this.scratch;
		let u = best * this.step;
		for (let it = 0; it < 6; it++) {
			this.rampFrame(u, f);
			const dx = px - f.x;
			const dy = py - f.y;
			const along = dx * f.tx + dy * f.ty;
			const dist = dy * f.tx - dx * f.ty;
			const slope = Math.min(-.2, -1 + f.curvature * dist);
			let next = u - along / slope;
			if (next < 0) next = 0;
			else if (next > rampLength) next = rampLength;
			const done = Math.abs(next - u) < 1e-5;
			u = next;
			if (done) break;
		}
		this.rampFrame(u, f);
		const dx = px - f.x;
		const dy = py - f.y;
		hit.s = this.rampStart + u;
		hit.along = dx * f.tx + dy * f.ty;
		hit.dist = dy * f.tx - dx * f.ty;
		hit.nx = -f.ty;
		hit.ny = f.tx;
		return true;
	}
	/** True when the hit lies inside the ramp's solid shell of the given thickness. */
	static inShell(hit, thickness) {
		return hit.dist < 0 && hit.dist > -thickness && Math.abs(hit.along) < END_TOLERANCE;
	}
	/**
	* Height of the highest upward-facing surface at x that is not above y: the ground
	* plane (y = 0) or the rising face of the ramp.
	*/
	surfaceBelow(x, y) {
		if (!this.hasRamp) return 0;
		const xs = this.xs;
		const end = this.risingEnd;
		if (x <= xs[0] || x >= xs[end]) return 0;
		let lo = 0;
		let hi = end;
		while (hi - lo > 1) {
			const mid = lo + hi >> 1;
			if (xs[mid] <= x) lo = mid;
			else hi = mid;
		}
		const t = (x - xs[lo]) / (xs[hi] - xs[lo]);
		const rampY = this.ys[lo] + (this.ys[hi] - this.ys[lo]) * t;
		return rampY > 0 && rampY <= y + 1e-6 ? rampY : 0;
	}
};
//#endregion
//#region src/physics/wreck.ts
const W = TUNING.wreck;
const LX = BODY_BOX.maxX - BODY_BOX.minX;
const LY = BODY_BOX.maxY - BODY_BOX.minY;
const LZ = BODY_BOX.maxZ - BODY_BOX.minZ;
/** Inverse principal moments of inertia of a unit-mass box (body frame). */
const INV_IX = 12 / (LY * LY + LZ * LZ);
const INV_IY = 12 / (LX * LX + LZ * LZ);
const INV_IZ = 12 / (LX * LX + LY * LY);
const MAX_CONTACTS = 32;
/**
* Free 3D rigid body (unit mass, box inertia) for the crashed car. Its 8 box corners
* collide with the ground plane and the ramp shell; the projected box collides with
* obstacle prisms. Sequential impulses with restitution and Coulomb friction.
*/
var WreckBody = class {
	px = 0;
	py = 0;
	pz = 0;
	vx = 0;
	vy = 0;
	vz = 0;
	/** Orientation (unit quaternion). */
	q = {
		x: 0,
		y: 0,
		z: 0,
		w: 1
	};
	/** Angular velocity, world frame (rad/s). */
	wx = 0;
	wy = 0;
	wz = 0;
	/** Row-major rotation matrix of the current orientation. */
	m = /* @__PURE__ */ new Float64Array(9);
	/** Seconds at rest (below the rest thresholds). */
	restTime = 0;
	/** Lowest corner height above y = 0. */
	lowest = 0;
	track;
	shapes;
	rampHalfWidth;
	hit = createRampHit();
	hull = new CarHull();
	contact = createContact();
	asleep = false;
	sinceImpact = Infinity;
	count = 0;
	crx = new Float64Array(MAX_CONTACTS);
	cry = new Float64Array(MAX_CONTACTS);
	crz = new Float64Array(MAX_CONTACTS);
	cnx = new Float64Array(MAX_CONTACTS);
	cny = new Float64Array(MAX_CONTACTS);
	cnz = new Float64Array(MAX_CONTACTS);
	cdepth = new Float64Array(MAX_CONTACTS);
	ix = 0;
	iy = 0;
	iz = 0;
	constructor(track, shapes, rampHalfWidth) {
		this.track = track;
		this.shapes = shapes;
		this.rampHalfWidth = rampHalfWidth;
	}
	/**
	* Starts tumbling from a stunt-plane pose. `impact` (m/s) adds a deterministic
	* out-of-plane tumble and sideways drift so the wreck does not stay flat.
	*/
	start(px, py, vx, vy, pitch, roll, pitchRate, rollRate, impact) {
		this.px = px;
		this.py = py;
		this.pz = 0;
		this.vx = vx;
		this.vy = vy;
		const side = vx >= 0 ? 1 : -1;
		this.vz = W.drift * impact * side;
		poseQuaternion(pitch, roll, this.q);
		const m = this.m;
		quatMatrix(this.q, m);
		const roll2 = rollRate + W.tumbleRoll * impact * side;
		const yaw = W.tumbleYaw * impact * side;
		this.wx = roll2 * m[0] + yaw * m[1];
		this.wy = roll2 * m[3] + yaw * m[4];
		this.wz = pitchRate + roll2 * m[6] + yaw * m[7];
		this.restTime = 0;
		this.asleep = false;
		this.sinceImpact = Infinity;
		this.updateLowest();
	}
	get speed() {
		return Math.hypot(this.vx, this.vy, this.vz);
	}
	get spin() {
		return Math.hypot(this.wx, this.wy, this.wz);
	}
	step(dt, onImpact) {
		this.sinceImpact += dt;
		if (this.asleep) return;
		this.vy -= GRAVITY * dt;
		const lin = 1 - W.linearDamping * dt;
		const ang = 1 - W.angularDamping * dt;
		this.vx *= lin;
		this.vy *= lin;
		this.vz *= lin;
		this.wx *= ang;
		this.wy *= ang;
		this.wz *= ang;
		this.collectContacts();
		let hardest = 0;
		let hx = 0;
		let hy = 0;
		let hz = 0;
		for (let it = 0; it < W.iterations; it++) for (let c = 0; c < this.count; c++) {
			const into = this.solve(c);
			if (it === 0 && into > hardest) {
				hardest = into;
				hx = this.px + this.crx[c];
				hy = this.py + this.cry[c];
				hz = this.pz + this.crz[c];
			}
		}
		if (hardest > W.impactMinSpeed && this.sinceImpact >= W.impactInterval) {
			this.sinceImpact = 0;
			onImpact(hx, hy, hz, Math.min(1, hardest / W.impactFullSpeed));
		}
		let deepest = -1;
		let depth = W.slop;
		for (let c = 0; c < this.count; c++) if (this.cdepth[c] > depth) {
			depth = this.cdepth[c];
			deepest = c;
		}
		if (deepest >= 0) {
			const k = (depth - W.slop) * W.correction;
			this.px += this.cnx[deepest] * k;
			this.py += this.cny[deepest] * k;
			this.pz += this.cnz[deepest] * k;
		}
		this.px += this.vx * dt;
		this.py += this.vy * dt;
		this.pz += this.vz * dt;
		this.integrateRotation(dt);
		this.updateLowest();
		if (this.speed < W.restSpeed && this.spin < W.restSpin) {
			this.restTime += dt;
			if (this.restTime >= W.restTime) {
				this.asleep = true;
				this.vx = this.vy = this.vz = 0;
				this.wx = this.wy = this.wz = 0;
			}
		} else this.restTime = 0;
	}
	collectContacts() {
		const m = this.m;
		this.count = 0;
		const track = this.track;
		const hit = this.hit;
		const thickness = TUNING.rampShellThickness;
		for (let i = 0; i < 8; i++) {
			const lx = COLLISION_POINTS[i * 3];
			const ly = COLLISION_POINTS[i * 3 + 1];
			const lz = COLLISION_POINTS[i * 3 + 2];
			const rx = m[0] * lx + m[1] * ly + m[2] * lz;
			const ry = m[3] * lx + m[4] * ly + m[5] * lz;
			const rz = m[6] * lx + m[7] * ly + m[8] * lz;
			const wx = this.px + rx;
			const wy = this.py + ry;
			const wz = this.pz + rz;
			if (wy < 0) this.addContact(rx, ry, rz, 0, 1, 0, -wy);
			if (Math.abs(wz) <= this.rampHalfWidth && track.closestOnRamp(wx, wy, hit, .5) && TrackGeometry.inShell(hit, thickness)) {
				const front = hit.dist > -thickness / 2;
				const sign = front ? 1 : -1;
				const d = front ? -hit.dist : thickness + hit.dist;
				this.addContact(rx, ry, rz, hit.nx * sign, hit.ny * sign, 0, d);
			}
		}
		if (this.shapes.length === 0) return;
		this.hull.set(this.px, this.py, m);
		const c = this.contact;
		for (const o of this.shapes) {
			if (Math.abs(this.pz - o.z) > o.halfZ + 1) continue;
			if (!hullOverlaps(this.hull, o, c)) continue;
			this.addContact(c.px - this.px, c.py - this.py, 0, c.nx, c.ny, 0, c.depth);
		}
	}
	addContact(rx, ry, rz, nx, ny, nz, depth) {
		if (this.count >= MAX_CONTACTS) return;
		const c = this.count++;
		this.crx[c] = rx;
		this.cry[c] = ry;
		this.crz[c] = rz;
		this.cnx[c] = nx;
		this.cny[c] = ny;
		this.cnz[c] = nz;
		this.cdepth[c] = depth;
	}
	/** World-frame I⁻¹ · u into (ix, iy, iz). */
	applyInvInertia(ux, uy, uz) {
		const m = this.m;
		const lx = (m[0] * ux + m[3] * uy + m[6] * uz) * INV_IX;
		const ly = (m[1] * ux + m[4] * uy + m[7] * uz) * INV_IY;
		const lz = (m[2] * ux + m[5] * uy + m[8] * uz) * INV_IZ;
		this.ix = m[0] * lx + m[1] * ly + m[2] * lz;
		this.iy = m[3] * lx + m[4] * ly + m[5] * lz;
		this.iz = m[6] * lx + m[7] * ly + m[8] * lz;
	}
	/** Normal + friction impulse for contact c. Returns the approach speed it removed. */
	solve(c) {
		const rx = this.crx[c];
		const ry = this.cry[c];
		const rz = this.crz[c];
		const nx = this.cnx[c];
		const ny = this.cny[c];
		const nz = this.cnz[c];
		let ux = this.vx + this.wy * rz - this.wz * ry;
		let uy = this.vy + this.wz * rx - this.wx * rz;
		let uz = this.vz + this.wx * ry - this.wy * rx;
		const vn = ux * nx + uy * ny + uz * nz;
		if (vn >= 0) return 0;
		const e = -vn > W.bounceThreshold ? W.restitution : 0;
		this.applyInvInertia(ry * nz - rz * ny, rz * nx - rx * nz, rx * ny - ry * nx);
		let ax = this.ix;
		let ay = this.iy;
		let az = this.iz;
		const kn = 1 + nx * (ay * rz - az * ry) + ny * (az * rx - ax * rz) + nz * (ax * ry - ay * rx);
		const jn = -(1 + e) * vn / kn;
		this.vx += jn * nx;
		this.vy += jn * ny;
		this.vz += jn * nz;
		this.wx += ax * jn;
		this.wy += ay * jn;
		this.wz += az * jn;
		ux = this.vx + this.wy * rz - this.wz * ry;
		uy = this.vy + this.wz * rx - this.wx * rz;
		uz = this.vz + this.wx * ry - this.wy * rx;
		const un = ux * nx + uy * ny + uz * nz;
		ux -= un * nx;
		uy -= un * ny;
		uz -= un * nz;
		const slip = Math.hypot(ux, uy, uz);
		if (slip > 1e-6) {
			const tx = ux / slip;
			const ty = uy / slip;
			const tz = uz / slip;
			this.applyInvInertia(ry * tz - rz * ty, rz * tx - rx * tz, rx * ty - ry * tx);
			ax = this.ix;
			ay = this.iy;
			az = this.iz;
			const kt = 1 + tx * (ay * rz - az * ry) + ty * (az * rx - ax * rz) + tz * (ax * ry - ay * rx);
			const jt = Math.min(slip / kt, W.friction * jn);
			this.vx -= jt * tx;
			this.vy -= jt * ty;
			this.vz -= jt * tz;
			this.wx -= ax * jt;
			this.wy -= ay * jt;
			this.wz -= az * jt;
		}
		return -vn;
	}
	integrateRotation(dt) {
		const { wx, wy, wz, q } = this;
		const { x: qx, y: qy, z: qz, w: qw } = q;
		const h = dt / 2;
		const x = qx + h * (wx * qw + wy * qz - wz * qy);
		const y = qy + h * (wy * qw + wz * qx - wx * qz);
		const z = qz + h * (wz * qw + wx * qy - wy * qx);
		const w = qw - h * (wx * qx + wy * qy + wz * qz);
		const len = Math.hypot(x, y, z, w) || 1;
		q.x = x / len;
		q.y = y / len;
		q.z = z / len;
		q.w = w / len;
		quatMatrix(q, this.m);
	}
	updateLowest() {
		const m = this.m;
		let low = Infinity;
		for (let i = 0; i < 8; i++) {
			const lx = COLLISION_POINTS[i * 3];
			const ly = COLLISION_POINTS[i * 3 + 1];
			const lz = COLLISION_POINTS[i * 3 + 2];
			const y = this.py + m[3] * lx + m[4] * ly + m[5] * lz;
			if (y < low) low = y;
		}
		this.lowest = Math.max(0, low);
	}
};
//#endregion
//#region src/physics/car-physics.ts
const T = TUNING;
const SUB = T.substep;
const H = CAR.comHeight;
const SPIN_DECAY = Math.exp(-T.spinDamping * SUB);
const STAB_K = T.stabilizerFreq * T.stabilizerFreq;
const STAB_C = 2 * T.stabilizerFreq;
const WHEEL_DECAY = Math.exp(-T.wheelAirDecay * SUB);
const TILT_DECAY = Math.exp(-T.landingTiltDecay * SUB);
/** Label used in crash events when the car hits the ramp structure. */
const RAMP_LABEL = "Curl";
/** Shared result of drainEvents() when nothing happened (frozen: never push into it). */
const NO_EVENTS = Object.freeze([]);
/** Offset of `angle` from the nearest full turn, in [−π, π). */
function uprightError(angle) {
	return angle - TAU * Math.round(angle / TAU);
}
/**
* Arcade stunt physics for one level.
* Grounded: 1D motion along the level profile. Airborne: 2D ballistic flight in
* the x-y plane with pitch/roll. Crashed: free 3D rigid-body tumble.
*/
var CarPhysics = class {
	level;
	/** Updated in place every step; treat as read-only outside physics. */
	car;
	track;
	shapes;
	wreck;
	frame = createFrame();
	hit = createRampHit();
	hull = new CarHull();
	rot = /* @__PURE__ */ new Float64Array(9);
	pointX = new Float64Array(POINT_COUNT);
	pointY = new Float64Array(POINT_COUNT);
	events = [];
	acc = 0;
	mode = "grounded";
	s = 0;
	v = 0;
	onPlane = false;
	planeX = 0;
	reversing = false;
	/** Whole turns carried by pitch / roll while grounded (multiples of 2π). */
	pitchBase = 0;
	rollBase = 0;
	px = 0;
	py = 0;
	vx = 0;
	vy = 0;
	pitch = 0;
	roll = 0;
	pitchRate = 0;
	rollRate = 0;
	/** Upright angle the stabilizer levels the player's axis onto (NaN: none). */
	catchTarget = NaN;
	/** The spin input was held on the previous airborne sub-step. */
	spinHeld = false;
	gas = 1;
	thrusting = false;
	gasEmptySent = false;
	airTime = 0;
	fromRamp = false;
	launchX = 0;
	maxHeight = 0;
	height = 0;
	/** Collision points still inside the ground / ramp shell since leaving them (bitmasks). */
	groundMask = 0;
	rampMask = 0;
	topSpeed = 0;
	trickBasePitch = 0;
	trickBaseRoll = 0;
	flatTime = 0;
	/** Seconds since the last touchdown (lift-off cooldown). */
	groundTime = 0;
	/** Full turns already announced by `flip` events, per axis. */
	flips = {
		pitch: 0,
		roll: 0
	};
	runEnded = false;
	endTime = 0;
	settledSent = false;
	wheelSpin = 0;
	wheelRate = 0;
	susp = 0;
	suspRate = 0;
	tiltPitch = 0;
	tiltRoll = 0;
	wreckPitch = 0;
	wreckRoll = 0;
	constructor(level) {
		this.level = level;
		this.car = createCarSnapshot();
		this.track = new TrackGeometry(level.profile);
		this.shapes = prepareObstacles(level.obstacles);
		this.wreck = new WreckBody(this.track, this.shapes, 4);
		this.reset();
	}
	/** Back to the level spawn at rest with a full tank. Clears pending events. */
	reset() {
		this.events = [];
		this.acc = 0;
		this.mode = "grounded";
		this.s = clamp(this.level.spawnS, 0, this.track.length);
		this.v = 0;
		this.onPlane = false;
		this.planeX = 0;
		this.reversing = false;
		this.pitchBase = 0;
		this.rollBase = 0;
		this.pitchRate = 0;
		this.rollRate = 0;
		this.catchTarget = NaN;
		this.spinHeld = false;
		this.gas = 1;
		this.thrusting = false;
		this.gasEmptySent = false;
		this.airTime = 0;
		this.fromRamp = false;
		this.launchX = 0;
		this.maxHeight = 0;
		this.height = 0;
		this.groundMask = 0;
		this.rampMask = 0;
		this.topSpeed = 0;
		this.trickBasePitch = 0;
		this.trickBaseRoll = 0;
		this.flatTime = T.trickResetDelay;
		this.groundTime = T.liftOffCooldown;
		this.flips.pitch = 0;
		this.flips.roll = 0;
		this.runEnded = false;
		this.endTime = 0;
		this.settledSent = false;
		this.wheelSpin = 0;
		this.wheelRate = 0;
		this.susp = 0;
		this.suspRate = 0;
		this.tiltPitch = 0;
		this.tiltRoll = 0;
		this.car.thrusters.fill(0);
		this.syncGroundPose(this.groundFrame());
		this.writeSnapshot(0, 0);
	}
	/** Advance by dt seconds of game time (uses fixed sub-steps internally). */
	step(dt, controls) {
		const frameDt = dt > 0 ? Math.min(dt, T.maxFrame) : 0;
		this.acc += frameDt;
		const steps = Math.floor((this.acc + 1e-9) / SUB);
		this.acc = Math.max(0, this.acc - steps * SUB);
		const throttle = clamp(controls.throttle || 0, 0, 1);
		const brake = clamp(controls.brake || 0, 0, 1);
		const spin = clamp(controls.spin || 0, -1, 1);
		for (let i = 0; i < steps; i++) {
			const live = !this.runEnded;
			const thrust = live && controls.thrust;
			if (this.mode === "grounded") this.stepGrounded(live ? throttle : 0, live ? brake : 0, thrust);
			else if (this.mode === "airborne") this.stepAirborne(thrust, live ? spin : 0);
			else this.stepWreck();
		}
		this.writeSnapshot(this.runEnded ? 0 : throttle, this.runEnded ? 0 : brake);
	}
	/** Events emitted since the previous call, oldest first. */
	drainEvents() {
		if (this.events.length === 0) return NO_EVENTS;
		const out = this.events;
		this.events = [];
		return out;
	}
	groundFrame() {
		const f = this.frame;
		if (!this.onPlane) return this.track.frameAt(this.s, f);
		f.x = this.planeX;
		f.y = 0;
		f.angle = 0;
		f.curvature = 0;
		f.tx = 1;
		f.ty = 0;
		return f;
	}
	/** COM pose and plane velocity from the grounded state. */
	syncGroundPose(f) {
		const along = 1 - f.curvature * H;
		this.px = f.x - f.ty * H;
		this.py = f.y + f.tx * H;
		this.vx = this.v * f.tx;
		this.vy = this.v * f.ty;
		this.pitch = this.pitchBase + f.angle;
		this.roll = this.rollBase;
		this.pitchRate = this.v / along * f.curvature;
		this.rollRate = 0;
	}
	stepGrounded(throttle, brake, thrust) {
		let f = this.groundFrame();
		this.groundTime += SUB;
		if (thrust && this.gas > 0 && Math.abs(f.angle) < T.liftOffMaxAngle && this.groundTime >= T.liftOffCooldown) {
			this.launch(false);
			return;
		}
		let v = this.v;
		const cosA = f.tx;
		let drive = -9.81 * f.ty - T.drag * v * Math.abs(v);
		let resist = T.rollingResistance;
		if (this.runEnded) resist += T.autoBrakeDecel;
		else {
			const motorFalloff = Math.max(0, 1 - (v / T.motorTopSpeed) ** 2);
			drive += throttle * T.motorAccel * motorFalloff * Math.max(0, cosA);
			if (brake > 0 && throttle === 0) {
				if (!this.reversing && Math.abs(v) < T.reverseEngageSpeed) this.reversing = true;
			} else this.reversing = false;
			if (this.reversing) {
				const room = (v + T.reverseMaxSpeed) / SUB;
				if (room > 0) drive -= Math.min(T.reverseAccel * brake, room);
			} else if (brake > 0) resist += T.brakeDecel * brake;
		}
		v += drive * SUB;
		const r = resist * SUB;
		v = v > r ? v - r : v < -r ? v + r : 0;
		const prevS = this.s;
		const prevPlaneX = this.planeX;
		const wasOnRamp = this.isOnRamp();
		const along = 1 - f.curvature * H;
		if (this.onPlane) this.planeX += v * SUB;
		else this.s += v / along * SUB;
		this.v = v;
		if (!this.onPlane) {
			if (this.s >= this.track.length) {
				this.s = this.track.length;
				if (this.track.hasRamp && v > 0 && !this.runEnded) {
					f = this.groundFrame();
					this.syncGroundPose(f);
					this.launch(true);
					return;
				}
				this.v = Math.min(this.v, 0);
			} else if (this.s <= 0) {
				this.s = 0;
				this.v = Math.max(this.v, 0);
			}
		}
		f = this.groundFrame();
		this.syncGroundPose(f);
		if (!wasOnRamp && this.isOnRamp() && v > 0) this.events.push({ type: "rampEnter" });
		const obstacle = this.groundedHit();
		if (obstacle !== null) {
			if (this.runEnded) {
				this.s = prevS;
				this.planeX = prevPlaneX;
				this.v = 0;
				this.syncGroundPose(this.groundFrame());
			} else {
				this.crash("obstacle", Math.abs(v), obstacle);
				return;
			}
		}
		this.updateTrickGrounded(f);
		const speed = Math.abs(this.v);
		if (speed > this.topSpeed) this.topSpeed = speed;
		this.wheelRate = this.v / along / CAR.wheelRadius;
		const load = (GRAVITY * f.tx + this.v * this.v * f.curvature) / GRAVITY - 1;
		this.stepVisuals(clamp(load * T.suspensionLoadScale, -1, 1));
		if (this.runEnded) this.checkSettled(Math.abs(this.v) < T.landSettleSpeed, T.landSettleTimeout);
	}
	isOnRamp() {
		return !this.onPlane && this.track.isRamp(this.s);
	}
	/** Obstacle (or ramp-back) contact while driving: its label, or null. */
	groundedHit() {
		const rampBack = this.onPlane && this.track.hasRamp;
		if (this.shapes.length === 0 && !rampBack) return null;
		poseMatrix(this.pitch, this.roll, this.rot);
		const obstacle = this.obstacleHit();
		if (obstacle !== null) return obstacle;
		if (rampBack) {
			this.computePoints();
			for (let i = 0; i < POINT_COUNT; i++) if (this.pointInRamp(i)) return RAMP_LABEL;
		}
		return null;
	}
	/** Label of the first obstacle the car's body box overlaps (rot must hold the pose). */
	obstacleHit() {
		if (this.shapes.length === 0) return null;
		this.hull.set(this.px, this.py, this.rot);
		for (const o of this.shapes) if (hullOverlaps(this.hull, o, null)) return o.label;
		return null;
	}
	updateTrickGrounded(f) {
		if (f.angle === 0 && f.curvature === 0) {
			this.flatTime += SUB;
			if (this.flatTime >= T.trickResetDelay) {
				this.trickBasePitch = this.pitch;
				this.trickBaseRoll = this.roll;
				this.flips.pitch = 0;
				this.flips.roll = 0;
			}
		} else this.flatTime = 0;
	}
	/** Leaves the ground: off the ramp lip (fromRamp) or by thrust lift-off. */
	launch(fromRamp) {
		this.mode = "airborne";
		this.fromRamp = fromRamp;
		this.launchX = this.px;
		this.airTime = 0;
		this.maxHeight = 0;
		this.flatTime = 0;
		this.reversing = false;
		this.catchTarget = NaN;
		this.spinHeld = false;
		this.groundMask = 0;
		this.rampMask = 0;
		poseMatrix(this.pitch, this.roll, this.rot);
		this.computePoints();
		for (let i = 0; i < POINT_COUNT; i++) {
			if (this.pointY[i] < 0) this.groundMask |= 1 << i;
			if (this.track.hasRamp && this.pointInRamp(i)) this.rampMask |= 1 << i;
		}
		this.events.push({
			type: "launch",
			position: {
				x: this.px,
				y: this.py,
				z: 0
			},
			speed: Math.abs(this.v),
			fromRamp
		});
	}
	stepAirborne(thrust, spin) {
		const jets = this.car.thrusters;
		const active = thrust && this.gas > 0;
		this.setThrusting(active);
		const cp = Math.cos(this.pitch);
		const sp = Math.sin(this.pitch);
		const cr = Math.cos(this.roll);
		let ax = 0;
		let ay = -9.81;
		if (active) {
			ax += -sp * cr * T.thrustAccel;
			ay += cp * cr * T.thrustAccel;
			this.gas -= SUB / this.level.gasCapacity;
			if (this.gas <= 0) {
				this.gas = 0;
				if (!this.gasEmptySent) {
					this.gasEmptySent = true;
					this.events.push({ type: "gasEmpty" });
				}
			}
		}
		const speed = Math.hypot(this.vx, this.vy);
		ax -= T.drag * speed * this.vx;
		ay -= T.drag * speed * this.vy;
		this.vx += ax * SUB;
		this.vy += ay * SUB;
		this.px += this.vx * SUB;
		this.py += this.vy * SUB;
		jets[0] = jets[1] = jets[2] = jets[3] = active ? 1 : 0;
		if (this.level.spinAxis === "pitch") {
			const alpha = this.spinAxis(-spin, this.pitch, true);
			this.addJets(alpha, 0, 1, 2, 3);
		} else {
			const alpha = this.spinAxis(spin, this.roll, false);
			this.addJets(alpha, 0, 2, 1, 3);
			const err = uprightError(this.pitch);
			const hold = -T.holdStiffness * err - T.holdDamping * this.pitchRate;
			this.pitchRate += hold * SUB;
			this.addJets(clamp(hold / T.stabilizerAccel, -1, 1) * T.assistJetLevel, 0, 1, 2, 3);
		}
		this.pitch += this.pitchRate * SUB;
		this.roll += this.rollRate * SUB;
		for (let i = 0; i < 4; i++) if (jets[i] > 1) jets[i] = 1;
		this.airTime += SUB;
		const vel = Math.hypot(this.vx, this.vy);
		if (vel > this.topSpeed) this.topSpeed = vel;
		this.wheelRate *= WHEEL_DECAY;
		this.stepVisuals(0);
		this.updateTrickAirborne();
		this.collideAirborne();
	}
	/**
	* Player spin on one axis (input +1 increases the angle). Returns the applied angular
	* acceleration as a jet level: ±(spin level), or the stabilizer's share.
	*/
	spinAxis(input, angle, isPitch) {
		let rate = isPitch ? this.pitchRate : this.rollRate;
		let jet = 0;
		if (input !== 0) {
			const max = T.spinMaxRate[isPitch ? "pitch" : "roll"];
			rate = clamp(rate + input * T.spinAccel * SUB, -max, max);
			jet = input * T.spinJetLevel;
			this.catchTarget = NaN;
		} else {
			if (this.spinHeld) {
				const judged = angle - rate * T.catchReaction;
				const err = uprightError(judged);
				this.catchTarget = Math.abs(err) <= T.catchWindow ? judged - err : NaN;
			}
			if (Number.isNaN(this.catchTarget)) rate *= SPIN_DECAY;
			else {
				const alpha = clamp(-STAB_K * (angle - this.catchTarget) - STAB_C * rate, -T.stabilizerAccel, T.stabilizerAccel);
				rate += alpha * SUB;
				jet = alpha / T.stabilizerAccel * T.assistJetLevel;
			}
		}
		this.spinHeld = input !== 0;
		if (isPitch) this.pitchRate = rate;
		else this.rollRate = rate;
		return jet;
	}
	/**
	* Adds a rotation jet level: positive feeds nozzles a and b (front pair for pitch,
	* left pair for roll), negative feeds c and d.
	*/
	addJets(level, a, b, c, d) {
		const jets = this.car.thrusters;
		if (level > 0) {
			jets[a] += level;
			jets[b] += level;
		} else if (level < 0) {
			jets[c] -= level;
			jets[d] -= level;
		}
	}
	updateTrickAirborne() {
		this.countFlips("pitch", this.pitch - this.trickBasePitch);
		this.countFlips("roll", this.roll - this.trickBaseRoll);
	}
	/** Emits `flip` when the trick angle on `axis` completes another full turn. */
	countFlips(axis, angle) {
		const turns = Math.floor((Math.abs(angle) + T.flipTolerance) / TAU);
		if (turns > this.flips[axis]) {
			this.flips[axis] = turns;
			this.events.push({
				type: "flip",
				axis,
				turns: angle > 0 ? turns : -turns
			});
		}
	}
	/** World x-y of every collision point for the current pose (rot must be set). */
	computePoints() {
		const m = this.rot;
		for (let i = 0; i < POINT_COUNT; i++) {
			const lx = COLLISION_POINTS[i * 3];
			const ly = COLLISION_POINTS[i * 3 + 1];
			const lz = COLLISION_POINTS[i * 3 + 2];
			this.pointX[i] = this.px + m[0] * lx + m[1] * ly + m[2] * lz;
			this.pointY[i] = this.py + m[3] * lx + m[4] * ly + m[5] * lz;
		}
	}
	pointInRamp(i) {
		return this.track.closestOnRamp(this.pointX[i], this.pointY[i], this.hit) && TrackGeometry.inShell(this.hit, T.rampShellThickness);
	}
	collideAirborne() {
		poseMatrix(this.pitch, this.roll, this.rot);
		this.computePoints();
		let low = 0;
		for (let i = 1; i < 8; i++) if (this.pointY[i] < this.pointY[low]) low = i;
		const lowY = this.pointY[low];
		this.height = Math.max(0, lowY - this.track.surfaceBelow(this.pointX[low], lowY));
		if (this.height > this.maxHeight) this.maxHeight = this.height;
		const obstacle = this.obstacleHit();
		if (obstacle !== null) {
			this.crash("obstacle", Math.hypot(this.vx, this.vy), obstacle);
			return;
		}
		let depth = 0;
		let surface = null;
		let nx = 0;
		let ny = 1;
		let rampS = 0;
		for (let i = 0; i < POINT_COUNT; i++) {
			const bit = 1 << i;
			const d = -this.pointY[i];
			if (d <= 0) {
				this.groundMask &= ~bit;
				continue;
			}
			if (this.groundMask & bit) {
				if (d < T.leaveTolerance) continue;
				this.groundMask &= ~bit;
			}
			if (d > depth) {
				depth = d;
				surface = "ground";
			}
		}
		if (this.track.hasRamp) {
			const thickness = T.rampShellThickness;
			for (let i = 0; i < POINT_COUNT; i++) {
				const bit = 1 << i;
				if (!this.pointInRamp(i)) {
					this.rampMask &= ~bit;
					continue;
				}
				const hit = this.hit;
				const front = hit.dist > -thickness / 2;
				const d = front ? -hit.dist : thickness + hit.dist;
				if (this.rampMask & bit) {
					if (d < T.leaveTolerance) continue;
					this.rampMask &= ~bit;
				}
				if (d > depth) {
					depth = d;
					surface = front ? "ramp" : "rampBack";
					nx = front ? hit.nx : -hit.nx;
					ny = front ? hit.ny : -hit.ny;
					rampS = hit.s;
				}
			}
		}
		if (surface) this.touchdown(surface, nx, ny, rampS);
	}
	touchdown(surface, nx, ny, rampS) {
		const impact = Math.max(0, -(this.vx * nx + this.vy * ny));
		if (surface === "rampBack") {
			this.crash("obstacle", impact, RAMP_LABEL);
			return;
		}
		const cr = Math.cos(this.roll);
		const upX = -Math.sin(this.pitch) * cr;
		const upY = Math.cos(this.pitch) * cr;
		const angleError = Math.acos(clamp(upX * nx + upY * ny, -1, 1));
		const verdict = gradeLanding(angleError, impact);
		if (!verdict.ok) {
			this.crash(verdict.reason, impact);
			return;
		}
		const trickPitch = this.pitch - this.trickBasePitch;
		const trickRoll = this.roll - this.trickBaseRoll;
		const touchX = this.px;
		const touchY = this.py;
		const airTime = this.airTime;
		if (surface === "ramp") {
			this.onPlane = false;
			if (this.track.closestOnRamp(this.px, this.py, this.hit, 10)) this.s = this.hit.s;
			else this.s = rampS;
		} else {
			const t = this.track;
			const maxX = t.hasRamp ? t.runwayEndX + 1 : t.runwayEndX;
			this.onPlane = this.px < t.runwayStartX || this.px > maxX;
			this.planeX = this.px;
			if (!this.onPlane) this.s = clamp(this.px - t.runwayStartX, 0, t.length);
		}
		const f = this.groundFrame();
		this.v = (this.vx * f.tx + this.vy * f.ty) * T.landingSpeedKeep;
		const pitch = this.pitch;
		const roll = this.roll;
		this.pitchBase = TAU * Math.round((pitch - f.angle) / TAU);
		this.rollBase = TAU * Math.round(roll / TAU);
		this.mode = "grounded";
		this.reversing = false;
		this.setThrusting(false);
		this.car.thrusters.fill(0);
		this.syncGroundPose(f);
		this.tiltPitch = pitch - this.pitch;
		this.tiltRoll = roll - this.roll;
		this.susp = Math.max(this.susp, Math.min(1, impact / T.landingKickSpeed));
		this.wheelRate = this.v / CAR.wheelRadius;
		this.flatTime = 0;
		this.groundTime = 0;
		this.airTime = 0;
		this.height = 0;
		if (!(!this.runEnded && (!this.level.goal.requireRampLaunch || this.fromRamp) && this.maxHeight >= T.minScoredJumpHeight)) return;
		this.runEnded = true;
		this.endTime = 0;
		const minX = this.level.goal.minTouchdownX;
		const result = buildLandingResult({
			level: this.level.id,
			grade: verdict.grade,
			angleError,
			impactSpeed: impact,
			trickPitch,
			trickRoll,
			stats: {
				airTime,
				maxHeight: this.maxHeight,
				distance: Math.abs(touchX - this.launchX),
				gasLeft: this.gas,
				topSpeed: this.topSpeed
			},
			goalMet: minX === null || touchX >= minX
		});
		this.events.push({
			type: "land",
			position: {
				x: touchX,
				y: touchY,
				z: 0
			},
			result
		});
	}
	crash(reason, impact, obstacle) {
		this.mode = "crashed";
		this.runEnded = true;
		this.endTime = 0;
		this.settledSent = false;
		this.setThrusting(false);
		this.car.thrusters.fill(0);
		this.events.push({
			type: "crash",
			position: {
				x: this.px,
				y: this.py,
				z: 0
			},
			impact,
			reason,
			...obstacle !== void 0 ? { obstacle } : {}
		});
		this.wreckPitch = this.pitch;
		this.wreckRoll = this.roll;
		this.wreck.start(this.px, this.py, this.vx, this.vy, this.pitch, this.roll, this.pitchRate, this.rollRate, impact);
	}
	onImpact = (x, y, z, intensity) => {
		this.events.push({
			type: "impact",
			position: {
				x,
				y,
				z
			},
			intensity
		});
	};
	stepWreck() {
		const w = this.wreck;
		w.step(SUB, this.onImpact);
		this.wheelRate *= WHEEL_DECAY;
		this.stepVisuals(0);
		this.checkSettled(w.restTime >= T.wreck.restTime, T.wreck.timeout);
	}
	/** Emits `settled` once, when the car is at rest or `timeout` s after the run ended. */
	checkSettled(atRest, timeout) {
		if (this.settledSent) return;
		this.endTime += SUB;
		if (atRest || this.endTime >= timeout) {
			this.settledSent = true;
			this.events.push({ type: "settled" });
		}
	}
	setThrusting(on) {
		if (on === this.thrusting) return;
		this.thrusting = on;
		this.events.push({ type: on ? "thrustStart" : "thrustStop" });
	}
	/**
	* How far the lowest box corner of a grounded car posed at (pitch, roll) would sink
	* below its tire contact plane, whose normal is (nx, ny).
	*/
	cornerDepth(pitch, roll, nx, ny) {
		const m = this.rot;
		poseMatrix(pitch, roll, m);
		let depth = 0;
		for (let i = 0; i < 8; i++) {
			const lx = COLLISION_POINTS[i * 3];
			const ly = COLLISION_POINTS[i * 3 + 1];
			const lz = COLLISION_POINTS[i * 3 + 2];
			const along = (m[0] * lx + m[1] * ly + m[2] * lz) * nx + (m[3] * lx + m[4] * ly + m[5] * lz) * ny;
			depth = Math.max(depth, -(H + along));
		}
		return depth;
	}
	/** Wheel rotation, suspension spring toward `target` and decay of the touchdown tilt. */
	stepVisuals(target) {
		this.wheelSpin += this.wheelRate * SUB;
		const w = T.suspensionFreq;
		const accel = -w * w * (this.susp - target) - 2 * T.suspensionDampingRatio * w * this.suspRate;
		this.suspRate += accel * SUB;
		this.susp = clamp(this.susp + this.suspRate * SUB, -1, 1);
		this.tiltPitch *= TILT_DECAY;
		this.tiltRoll *= TILT_DECAY;
		if (Math.abs(this.tiltPitch) < 1e-4) this.tiltPitch = 0;
		if (Math.abs(this.tiltRoll) < 1e-4) this.tiltRoll = 0;
	}
	/** Publishes the state to `car`, with the effective throttle and brake inputs. */
	writeSnapshot(throttle, brake) {
		const c = this.car;
		c.mode = this.mode;
		c.gas = this.gas;
		c.wheelSpin = this.wheelSpin;
		c.suspension = this.susp;
		c.throttle = throttle;
		c.brake = brake;
		if (this.mode === "crashed") {
			const w = this.wreck;
			c.position.x = w.px;
			c.position.y = w.py;
			c.position.z = w.pz;
			c.velocity.x = w.vx;
			c.velocity.y = w.vy;
			c.velocity.z = w.vz;
			c.quaternion.x = w.q.x;
			c.quaternion.y = w.q.y;
			c.quaternion.z = w.q.z;
			c.quaternion.w = w.q.w;
			const m = w.m;
			const roll = Math.asin(clamp(m[7], -1, 1));
			const pitch = Math.atan2(-m[1], m[4]);
			this.wreckRoll += uprightError(roll - this.wreckRoll);
			this.wreckPitch += uprightError(pitch - this.wreckPitch);
			c.pitch = this.wreckPitch;
			c.roll = this.wreckRoll;
			c.speed = w.speed;
			c.onRamp = false;
			c.heightAboveGround = w.lowest;
			c.airTime = 0;
			return;
		}
		const grounded = this.mode === "grounded";
		const pitch = this.pitch + (grounded ? this.tiltPitch : 0);
		const roll = this.roll + (grounded ? this.tiltRoll : 0);
		c.position.x = this.px;
		c.position.y = this.py;
		c.position.z = 0;
		if (grounded && (this.tiltPitch !== 0 || this.tiltRoll !== 0)) {
			const f = this.groundFrame();
			const lift = this.cornerDepth(pitch, roll, -f.ty, f.tx);
			c.position.x -= f.ty * lift;
			c.position.y += f.tx * lift;
		}
		c.velocity.x = this.vx;
		c.velocity.y = this.vy;
		c.velocity.z = 0;
		poseQuaternion(pitch, roll, c.quaternion);
		c.pitch = pitch;
		c.roll = roll;
		c.speed = grounded ? this.v : Math.hypot(this.vx, this.vy);
		c.onRamp = grounded && this.isOnRamp();
		c.heightAboveGround = grounded ? 0 : this.height;
		c.airTime = grounded ? 0 : this.airTime;
		c.trickPitch = this.pitch - this.trickBasePitch;
		c.trickRoll = this.roll - this.trickBaseRoll;
	}
};
//#endregion
//#region src/physics/autopilot.ts
/**
* Deterministic scripted driver that performs the level's stunt.
* Used by physics tests (tuning proof), the menu attract demo and debug snapshots.
* Call the returned function once per physics frame. It keeps per-run state, so create
* a new one for every run, and it reuses the Controls object it returns.
*/
function createAutopilot(level, style = "clean") {
	const plan = AUTOPILOT[level.id][style];
	const pitchAxis = level.spinAxis === "pitch";
	const target = TAU * plan.turns;
	const out = {
		throttle: 0,
		brake: 0,
		thrust: false,
		spin: 0
	};
	let phase = "approach";
	let prevAngle = 0;
	let hasPrev = false;
	let burning = false;
	return (car, dt) => {
		out.throttle = 0;
		out.brake = 0;
		out.thrust = false;
		out.spin = 0;
		const angle = pitchAxis ? car.trickPitch : car.trickRoll;
		const rate = hasPrev && dt > 0 ? (angle - prevAngle) / dt : 0;
		prevAngle = angle;
		hasPrev = true;
		if (car.mode === "crashed" || phase === "done") return out;
		if (car.mode === "grounded") {
			if (phase === "air") {
				phase = "done";
				return out;
			}
			if (phase === "approach") holdSpeed(car, plan.speed, out);
			if (plan.liftVy > 0 && car.position.x >= plan.liftX) phase = "lift";
			if (phase === "lift") {
				out.throttle = 0;
				out.brake = 0;
				out.thrust = true;
			}
			return out;
		}
		if (phase === "lift" && car.velocity.y < plan.liftVy && car.gas > 0) {
			out.thrust = true;
			return out;
		}
		phase = "air";
		out.spin = spinCommand(target - angle, rate, pitchAxis);
		out.thrust = landingBurn(car, pitchAxis ? car.pitch : car.roll);
		return out;
	};
	/** Fires the lift jets late and hard (a "suicide burn") once upright and falling. */
	function landingBurn(car, axisAngle) {
		const err = offFullTurn(axisAngle);
		const fall = -car.velocity.y;
		if (err > AUTOPILOT.thrustWindow || fall <= 0 || car.gas <= 0) {
			burning = false;
			return false;
		}
		const available = TUNING.thrustAccel * Math.cos(err) - GRAVITY;
		const vt = AUTOPILOT.touchdownSpeed;
		burning = (fall * fall - vt * vt) / (2 * Math.max(car.heightAboveGround, .05)) > available * (burning ? AUTOPILOT.burnOff : AUTOPILOT.burnOn);
		return burning;
	}
}
/** Throttle / brake toward a target speed. */
function holdSpeed(car, speed, out) {
	const err = speed - car.speed;
	if (err < -1.5) {
		out.brake = clamp(-err * .3, 0, 1);
		return;
	}
	out.throttle = clamp(.1 + err * AUTOPILOT.speedGain, 0, 1);
}
/**
* Spin input that reaches `remaining` radians of extra rotation and stops there: follow a
* braking curve, then let go and let the release stabilizer settle the last few degrees.
*/
function spinCommand(remaining, rate, pitchAxis) {
	const brake = TUNING.spinAccel * AUTOPILOT.spinBrakeShare;
	const dist = Math.abs(remaining);
	if (dist < AUTOPILOT.settleAngle && Math.abs(rate) < AUTOPILOT.settleRate) return 0;
	const max = TUNING.spinMaxRate[pitchAxis ? "pitch" : "roll"];
	const curve = Math.sqrt(2 * brake * dist);
	const cmd = curve >= max ? Math.sign(remaining) : clamp((Math.sign(remaining) * curve - rate) * AUTOPILOT.spinGain, -1, 1);
	return pitchAxis ? -cmd : cmd;
}
//#endregion
//#region src/core/types.ts
/**
* Shared contracts between modules.
*
* Units: meters, seconds, radians. World is Y-up (Three.js convention).
* The stunt happens in the x-y plane at z = 0: the car drives along +x,
* +y is up and +z is the car's right-hand side.
*/
/** Every level, in menu and stunt-number order. */
const LEVEL_IDS = ["backflip", "kickflip"];
//#endregion
//#region src/levels/kickflip.ts
/** Height of the low stage the lineup stands on (m). */
const STAGE_HEIGHT = .22;
const GAP = .8;
/**
* Size of each lineup vehicle (parked across the path: width along x, length
* along z). The vehicle models (render/vehicles) are built at these sizes.
*/
const LINEUP_DIMS = {
	model3: {
		length: 4.72,
		width: 1.85,
		height: 1.44
	},
	modelY: {
		length: 4.79,
		width: 1.92,
		height: 1.62
	},
	semi: {
		length: 7.5,
		width: 2.6,
		height: 4
	},
	cybertruck: {
		length: 5.68,
		width: 2.03,
		height: 1.79
	},
	cybercab: {
		length: 4.3,
		width: 1.95,
		height: 1.35
	}
};
/** Left to right as seen from the audience side (+z), i.e. in order of increasing x. */
const LINEUP = [
	{
		kind: "model3",
		label: "Model 3",
		color: 1912698
	},
	{
		kind: "modelY",
		label: "Model Y",
		color: 9309974
	},
	{
		kind: "semi",
		label: "Semi",
		color: 15856371
	},
	{
		kind: "cybertruck",
		label: "Cybertruck",
		color: 12172737
	},
	{
		kind: "cybercab",
		label: "Cybercab",
		color: 13480570
	}
];
const lineupWidth = LINEUP.reduce((sum, v) => sum + LINEUP_DIMS[v.kind].width, 0) + GAP * (LINEUP.length - 1);
const STAGE_MARGIN = .5;
const LINEUP_START_X = -lineupWidth / 2;
const LINEUP_END_X = lineupWidth / 2;
/**
* Front-view collision outline rule of a lineup vehicle: vertical flanks (half
* width `half`) up to the `belt` line, then the greenhouse tapers to `roofHalf`
* at the roof (`top`). Heights are above the stand plane (m).
*/
function vehicleOutline(kind) {
	const { width, height } = LINEUP_DIMS[kind];
	const half = width / 2;
	const semi = kind === "semi";
	return {
		half,
		belt: height * (semi ? .9 : .58),
		roofHalf: half * (semi ? .86 : .68),
		top: height
	};
}
function vehiclePolygon(x, kind) {
	const { half, belt, roofHalf, top } = vehicleOutline(kind);
	const baseY = .33999999999999997;
	const beltY = STAGE_HEIGHT + belt;
	const topY = STAGE_HEIGHT + top;
	return [
		[x - half, baseY],
		[x + half, baseY],
		[x + half, beltY],
		[x + roofHalf, topY],
		[x - roofHalf, topY],
		[x - half, beltY]
	];
}
function buildObstacles() {
	const out = [];
	const stageX0 = LINEUP_START_X - STAGE_MARGIN;
	const stageX1 = LINEUP_END_X + STAGE_MARGIN;
	out.push({
		id: "stage",
		kind: "stage",
		label: "stage",
		x: (stageX0 + stageX1) / 2,
		z: 0,
		baseY: 0,
		sizeX: stageX1 - stageX0,
		sizeY: STAGE_HEIGHT,
		sizeZ: 8.4,
		yaw: 0,
		polygon: [
			[stageX0, 0],
			[stageX1, 0],
			[stageX1, STAGE_HEIGHT],
			[stageX0, STAGE_HEIGHT]
		],
		color: 1118484
	});
	let cursor = LINEUP_START_X;
	for (const v of LINEUP) {
		const d = LINEUP_DIMS[v.kind];
		const x = cursor + d.width / 2;
		out.push({
			id: v.kind,
			kind: v.kind,
			label: v.label,
			x,
			z: 0,
			baseY: STAGE_HEIGHT,
			sizeX: d.width,
			sizeY: d.height,
			sizeZ: d.length,
			yaw: -Math.PI / 2,
			polygon: vehiclePolygon(x, v.kind),
			color: v.color
		});
		cursor += d.width + GAP;
	}
	return out;
}
//#endregion
//#region src/levels/index.ts
const LEVELS = {
	backflip: backflipLevel,
	kickflip: {
		id: "kickflip",
		title: "KICKFLIP",
		venue: "The Lineup",
		tagline: "Thrust off the ground and barrel-roll over five parked cars.",
		howTo: [
			"Pick your speed, then fire the thrusters before the lineup to lift off.",
			"Spin a full roll in the air — that's the kickflip.",
			"Get upright and thrust again to land soft past the last car."
		],
		spinAxis: "roll",
		profile: createProfile({
			startX: -300,
			segments: [{
				length: 700,
				k0: 0,
				k1: 0
			}]
		}),
		obstacles: buildObstacles(),
		spawnS: 180,
		gasCapacity: 2.2,
		speedHint: [55 / 3.6, 85 / 3.6],
		goal: {
			requireRampLaunch: false,
			minTouchdownX: LINEUP_END_X + STAGE_MARGIN + 2.4
		},
		camera: {
			airView: "chase",
			focusX: 0
		}
	}
};
/** Menu and stunt-number order (see LEVEL_IDS). */
const LEVEL_ORDER = [...LEVEL_IDS];
function getLevel(id) {
	return LEVELS[id];
}
//#endregion
export { AUTOPILOT, CarPhysics, DEG, GRAVITY, LEVELS, LEVEL_ORDER, SCORING, TAU, TUNING, clamp, createAutopilot, evaluateTrick, getLevel, gradeLanding, offFullTurn, scoreLanding, trickName, trickPoints };
