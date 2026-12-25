// \0rolldown/runtime.js
var __defProp = Object.defineProperty;
var __exportAll = (all, flags) => {
	let target = Object.setPrototypeOf({}, null);
	for (var name in all) __defProp(target, name, {
		get: all[name],
		enumerable: true
	});
	if (!(flags & 1)) __defProp(target, Symbol.toStringTag, { value: "Module" });
	return flags & 2 ? target : Object.preventExtensions(target);
};
// games/lander/config.ts
var config_exports$2 = /* @__PURE__ */ __exportAll({
	CEILING: () => -60,
	EDGE: () => 16,
	FUEL_BURN: () => 8,
	GAME_ID: () => GAME_ID$2,
	GROUND_BOTTOM: () => 568,
	GROUND_TOP: () => 330,
	HEIGHT: () => 600,
	LANDED_PAUSE_MS: () => LANDED_PAUSE_MS,
	PAD_TOP: () => 400,
	POINTS_BASE: () => 50,
	POINTS_PAD: () => POINTS_PAD,
	POINTS_PER_FUEL: () => 2,
	POINTS_PER_STAGE: () => 50,
	POINTS_SOFT: () => 50,
	RESPAWN_MS: () => RESPAWN_MS,
	SAFE_TILT: () => SAFE_TILT,
	SAFE_VX: () => 25,
	SAFE_VY: () => 45,
	SEGMENT: () => 20,
	SOFT_VY: () => 15,
	SPAWN_Y: () => 80,
	START_LIVES: () => 3,
	THRUST: () => 85,
	TURN_SPEED: () => TURN_SPEED$1,
	WIDTH: () => 800
});
const GAME_ID$2 = "lander";
/** Turning speed in radians per second. */
const TURN_SPEED$1 = 2.4;
/** The most a lander may lean on touchdown, in radians (about 12 degrees). */
const SAFE_TILT = .22;
/** The pad bonus is this divided by the pad width, so a narrow pad pays more. */
const POINTS_PAD = 4800;
/** Pause after a landing before the next stage, and after a crash before the retry. */
const LANDED_PAUSE_MS = 1900;
const RESPAWN_MS = 1600;
// games/lander/rules.ts
var rules_exports$2 = /* @__PURE__ */ __exportAll({
	FEET: () => FEET,
	HULL: () => HULL,
	altitude: () => altitude,
	buildStage: () => buildStage,
	groundYAt: () => groundYAt,
	landingChecks: () => landingChecks,
	landingPoints: () => landingPoints,
	normalizeAngle: () => normalizeAngle,
	restOnPad: () => restOnPad,
	stageRules: () => stageRules,
	stepLander: () => stepLander,
	toWorld: () => toWorld,
	touchdown: () => touchdown
});
/** The two landing feet, relative to the lander's centre when upright. */
const FEET = [{
	x: -12,
	y: 12
}, {
	x: 12,
	y: 12
}];
/** Points around the hull that must never touch the ground. */
const HULL = [
	{
		x: 0,
		y: -14
	},
	{
		x: -10,
		y: -5
	},
	{
		x: 10,
		y: -5
	},
	{
		x: -8,
		y: 6
	},
	{
		x: 8,
		y: 6
	}
];
const clamp$1 = (v, min, max) => Math.min(max, Math.max(min, v));
/** An angle folded into -PI..PI, so a lander that spun a full turn counts as upright again. */
function normalizeAngle(a) {
	if (a >= -Math.PI && a <= Math.PI) return a;
	const turn = Math.PI * 2;
	return ((a + Math.PI) % turn + turn) % turn - Math.PI;
}
/** The difficulty of a stage (1 and up): stronger gravity, narrower pads, rougher ground, then wind. */
function stageRules(stage) {
	const s = Math.max(1, Math.floor(stage)) - 1;
	return {
		gravity: Math.min(28 + s * 4, 50),
		padWidth: Math.max(120 - s * 12, 44),
		fuel: Math.max(100 - s * 4, 70),
		windMax: s >= 2 ? Math.min((s - 1) * 4, 18) : 0,
		roughness: Math.min(18 + s * 4, 44),
		drift: Math.min(16 + s * 6, 45)
	};
}
/**
* Builds a stage: a rough ground line with one flat pad, the wind, and a spawn point high up on
* the side away from the pad. `rand` is a Math.random stand-in, so a seeded one gives the same stage.
*/
function buildStage(stage, rand = Math.random) {
	const rules = stageRules(stage);
	const padWidth = rules.padWidth;
	const padX = Math.round(48 + rand() * (800 - padWidth - 96));
	const count = Math.round(40);
	const heights = [];
	let y = 410 + rand() * 118;
	let slope = 0;
	for (let i = 0; i <= count; i++) {
		heights.push(y);
		slope = clamp$1(slope + (rand() * 2 - 1) * rules.roughness * .7, -rules.roughness, rules.roughness);
		y += slope;
		if (y < 330 || y > 568) {
			y = clamp$1(y, 330, 568);
			slope = -slope * .5;
		}
	}
	const padY = Math.round(clamp$1(heights[Math.round((padX + padWidth / 2) / 20)], 400, 556));
	const ground = [];
	for (let i = 0; i <= count; i++) {
		const x = i * 20;
		if (x >= padX && x <= padX + padWidth) continue;
		const ease = (x < padX ? padX - x : x - padX - padWidth) < 40 ? .5 : 0;
		ground.push({
			x,
			y: Math.round(heights[i] + (padY - heights[i]) * ease)
		});
	}
	ground.push({
		x: padX,
		y: padY
	}, {
		x: padX + padWidth,
		y: padY
	});
	ground.sort((a, b) => a.x - b.x);
	const fromLeft = padX + padWidth / 2 > 400;
	const windSign = rand() < .5 ? -1 : 1;
	const wind = rules.windMax ? windSign * Math.round(rules.windMax * (.5 + rand() * .5)) : 0;
	return {
		...rules,
		stage,
		wind,
		ground,
		pad: {
			x1: padX,
			x2: padX + padWidth,
			y: padY
		},
		spawn: {
			x: fromLeft ? 110 : 690,
			y: 80,
			vx: (fromLeft ? 1 : -1) * rules.drift,
			vy: 0,
			angle: 0
		}
	};
}
/** The height of the ground at x, interpolated along the line. Off either end it stays level. */
function groundYAt(ground, x) {
	if (x <= ground[0].x) return ground[0].y;
	for (let i = 1; i < ground.length; i++) {
		const b = ground[i];
		if (x <= b.x) {
			const a = ground[i - 1];
			return b.x === a.x ? b.y : a.y + (x - a.x) / (b.x - a.x) * (b.y - a.y);
		}
	}
	return ground[ground.length - 1].y;
}
/** A point on the lander (relative to its upright centre) in screen coordinates. */
function toWorld(l, p) {
	const c = Math.cos(l.angle);
	const s = Math.sin(l.angle);
	return {
		x: l.x + p.x * c - p.y * s,
		y: l.y + p.x * s + p.y * c
	};
}
/**
* Advances the lander by dt seconds: turning, gravity, wind and the main engine, which burns fuel
* and stops when the tank runs dry partway through the step. The lander stays between the side
* walls and below the ceiling.
*/
function stepLander(l, input, env, fuel, dt) {
	const angle = normalizeAngle(l.angle + clamp$1(input.turn, -1, 1) * TURN_SPEED$1 * dt);
	const burn = input.thrust && dt > 0 ? Math.min(Math.max(fuel, 0), 8 * dt) : 0;
	const power = burn > 0 ? burn / (8 * dt) : 0;
	let vx = l.vx + (env.wind + power * 85 * Math.sin(angle)) * dt;
	let vy = l.vy + (env.gravity - power * 85 * Math.cos(angle)) * dt;
	let x = l.x + vx * dt;
	let y = l.y + vy * dt;
	if (x < 16 || x > 784) {
		x = clamp$1(x, 16, 784);
		vx = 0;
	}
	if (y < -60) {
		y = -60;
		vy = Math.max(vy, 0);
	}
	return {
		lander: {
			x,
			y,
			vx,
			vy,
			angle
		},
		fuel: fuel - burn,
		thrusting: burn > 0
	};
}
/** Which of the touchdown limits the lander is inside right now, and whether all of them are. */
function landingChecks(l) {
	const vx = Math.abs(l.vx) <= 25;
	const vy = l.vy <= 45;
	const tilt = Math.abs(normalizeAngle(l.angle)) <= SAFE_TILT;
	return {
		vx,
		vy,
		tilt,
		safe: vx && vy && tilt
	};
}
/**
* Whether the lander has touched the ground, and how it went: a landing needs both feet on the
* pad, near upright and slow; any other contact is a crash, and the hull touching first always is.
*/
function touchdown(l, ground, pad) {
	const feet = FEET.map((p) => toWorld(l, p));
	if (!feet.some((f) => f.y >= groundYAt(ground, f.x))) return HULL.some((p) => {
		const w = toWorld(l, p);
		return w.y >= groundYAt(ground, w.x);
	}) ? {
		kind: "crashed",
		reason: "HULL BREACH"
	} : { kind: "flying" };
	if (!feet.every((f) => f.x >= pad.x1 && f.x <= pad.x2)) return {
		kind: "crashed",
		reason: "MISSED THE PAD"
	};
	const checks = landingChecks(l);
	if (!checks.vy) return {
		kind: "crashed",
		reason: "TOO FAST"
	};
	if (!checks.tilt) return {
		kind: "crashed",
		reason: "TOO STEEP"
	};
	if (!checks.vx) return {
		kind: "crashed",
		reason: "DRIFTING"
	};
	return { kind: "landed" };
}
/** The lander settled on the pad: upright, still, with its feet on the pad's surface. */
function restOnPad(l, pad) {
	const foot = FEET[0].y;
	return {
		x: l.x,
		y: pad.y - foot,
		vx: 0,
		vy: 0,
		angle: 0
	};
}
/** The height of the lander's feet above the ground under it, in pixels (never below 0). */
function altitude(l, ground) {
	const lowest = Math.max(...FEET.map((p) => toWorld(l, p).y));
	return Math.max(0, groundYAt(ground, l.x) - lowest);
}
/** Points for a landing: more on later stages, on narrower pads, with more fuel left and for a soft touch. */
function landingPoints(stage, padWidth, fuelLeft, vy) {
	const base = 50 + 50 * Math.max(1, stage);
	const pad = Math.round(POINTS_PAD / padWidth);
	const fuel = Math.round(Math.max(0, fuelLeft) * 2);
	const soft = vy <= 15 ? 50 : 0;
	return {
		base,
		pad,
		fuel,
		soft,
		total: base + pad + fuel + soft
	};
}
// games/glide/config.ts
var config_exports$1 = /* @__PURE__ */ __exportAll({
	ACCELERATION: () => 4,
	BLOCKS_FROM: () => BLOCKS_FROM,
	CAVE_BOTTOM: () => 578,
	CAVE_TOP: () => 64,
	CHUNK_NODES: () => 10,
	CLEAR_LANE: () => 112,
	END_DELAY_MS: () => END_DELAY_MS,
	ENGINE_TICK_MS: () => 85,
	GAME_ID: () => GAME_ID$1,
	GAP_WOBBLE: () => 46,
	GATES_FROM: () => GATES_FROM,
	GATE_CYCLE: () => 620,
	GLIDER_RADIUS: () => 8,
	GRAVITY: () => GRAVITY,
	HEIGHT: () => 600,
	HOVER_DISTANCE: () => 300,
	HUD_REFRESH_MS: () => 100,
	MAX_MULTIPLIER: () => 8,
	MAX_SLOPE: () => MAX_SLOPE,
	MAX_SPEED: () => 470,
	MAX_VY: () => 400,
	MIN_GAP: () => 176,
	MIN_OBSTACLE: () => 30,
	NARROW_DISTANCE: () => NARROW_DISTANCE,
	OBSTACLE_CHANCE_END: () => OBSTACLE_CHANCE_END,
	OBSTACLE_CHANCE_START: () => OBSTACLE_CHANCE_START,
	ORBS_PER_STEP: () => 5,
	ORB_MISS_BEHIND: () => 34,
	ORB_POINTS: () => 10,
	ORB_REACH: () => 24,
	ORB_SPACING: () => 40,
	PATH_FOLLOW: () => PATH_FOLLOW,
	PLAYER_X: () => 200,
	PX_PER_METRE: () => 10,
	RUNWAY_NODES: () => 8,
	SEGMENT: () => 80,
	SPIKES_FROM: () => SPIKES_FROM,
	START_GAP: () => 320,
	START_SPEED: () => 250,
	THRUST: () => THRUST$1,
	WALL_FOLLOW: () => WALL_FOLLOW,
	WIDTH: () => 800
});
const GAME_ID$1 = "glide";
/** Downward pull in pixels per second squared. */
const GRAVITY = 1050;
/** Upward push while the button is held, before gravity is taken off. */
const THRUST$1 = 2350;
/** Distance over which the tunnel narrows from START_GAP to MIN_GAP. */
const NARROW_DISTANCE = 36e3;
/** Steepest a wall may ever be (rise over run), however slow the scroll. */
const MAX_SLOPE = .5;
/** A wall may ask for at most this share of the glider's top vertical speed at the scroll speed there. */
const WALL_FOLLOW = .42;
/** The orb line (the suggested route, which weaves past obstacles) may ask for at most this share. */
const PATH_FOLLOW = .7;
/** Distance at which each kind of obstacle starts to appear. */
const SPIKES_FROM = 2400;
const BLOCKS_FROM = 7e3;
const GATES_FROM = 13e3;
/** Chance that an obstacle slot is used: OBSTACLE_CHANCE_START at SPIKES_FROM, rising to OBSTACLE_CHANCE_END by NARROW_DISTANCE. */
const OBSTACLE_CHANCE_START = .45;
const OBSTACLE_CHANCE_END = .9;
/** How long the crash plays before the game-over screen. */
const END_DELAY_MS = 1300;
// games/glide/cave.ts
var cave_exports = /* @__PURE__ */ __exportAll({
	Cave: () => Cave,
	LANE_REACH: () => 60,
	OBSTACLE_SLOTS: () => OBSTACLE_SLOTS,
	START_Y: () => START_Y,
	gapAt: () => gapAt,
	gateTop: () => gateTop,
	generateChunk: () => generateChunk,
	generateChunks: () => generateChunks,
	maxPathStep: () => maxPathStep,
	maxWallStep: () => maxWallStep,
	obstacleChance: () => obstacleChance,
	speedAtDistance: () => speedAtDistance,
	startState: () => startState
});
/** The height the glider starts at: the middle of the runway. */
const START_Y = 321;
/** Slots (node positions within a chunk) where an obstacle may stand. Each needs two nodes of ramp on both sides. */
const OBSTACLE_SLOTS = [2, 7];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/**
* The scroll speed after flying `distance` pixels: steady acceleration up to MAX_SPEED, worked out
* from the distance alone so that a Daily cavern plays the same at any frame rate.
*/
function speedAtDistance(distance) {
	return Math.min(470, Math.sqrt(250 ** 2 + 8 * Math.max(0, distance)));
}
/** The tunnel height aimed for at world x: START_GAP at the start, narrowing to MIN_GAP. */
function gapAt(x) {
	return 320 + -144 * clamp(x / NARROW_DISTANCE, 0, 1);
}
/** The most a wall may rise or fall over one segment at world x. */
function maxWallStep(x) {
	return Math.min(MAX_SLOPE, WALL_FOLLOW * 400 / speedAtDistance(x)) * 80;
}
/** The most the orb line may rise or fall over one segment at world x. */
function maxPathStep(x) {
	return PATH_FOLLOW * 400 / speedAtDistance(x) * 80;
}
/** How likely an obstacle slot at world x is to be used. */
function obstacleChance(x) {
	if (x < 2400) return 0;
	const t = clamp((x - SPIKES_FROM) / 33600, 0, 1);
	return OBSTACLE_CHANCE_START + .45 * t;
}
/** The top of a gate once the player has flown `distance` pixels. It moves with distance, not time, so it is the same for everyone. */
function gateTop(gate, distance) {
	const t = .5 - .5 * Math.cos(gate.phase + distance / 620 * Math.PI * 2);
	return gate.minTop + (gate.maxTop - gate.minTop) * t;
}
function startState() {
	return {
		c: START_Y,
		h: 160,
		target: START_Y,
		drift: 0
	};
}
/** The walk's next node, at node number `i`. Runway nodes stay level. */
function stepNode(i, s, random) {
	if (i < 8) return s;
	const x = i * 80;
	const maxStep = maxWallStep(x);
	const hTarget = gapAt(x) / 2 + random() * 46 / 2;
	const dh = clamp(hTarget - s.h, -maxStep * .3, maxStep * .3);
	const h = s.h + dh;
	const room = maxStep - Math.abs(dh);
	const want = clamp((s.target - s.c) * .3, -room, room);
	const drift = clamp(s.drift + clamp(want - s.drift, -maxStep * .4, maxStep * .4), -room, room);
	const lo = Math.max(64 + h, s.c - room);
	const hi = Math.min(578 - h, s.c + room);
	const c = clamp(s.c + drift, lo, hi);
	return {
		c,
		h,
		target: s.target,
		drift: c - s.c
	};
}
/** A wall's height at `x`, between the nodes `a` (at world x `ax`) and `b` one segment on. */
function between(a, b, ax, x) {
	return a + (b - a) * (x - ax) / 80;
}
/**
* Tries to stand an obstacle at local node `k` of `nodes`, with its clear lane below (dir 1) or
* above (dir -1). Returns null when no obstacle worth placing fits there. On success the orb line
* offsets of the nodes around it are set so that the line ramps into the lane and back.
*/
function placeObstacle(nodes, k, x, dir, random) {
	const n = nodes[k];
	const kinds = ["spike"];
	if (x >= 7e3) kinds.push("block");
	if (x >= 13e3) kinds.push("gate");
	let kind = kinds[Math.floor(random() * kinds.length)];
	const halfW = kind === "spike" ? 0 : kind === "block" ? 18 + Math.floor(random() * 13) : 13;
	const p = maxPathStep(x + 160);
	const a1 = nodes[k - 1].c - nodes[k - 2].c;
	const a2 = n.c - nodes[k - 1].c;
	const e1 = nodes[k + 1].c - n.c;
	const e2 = nodes[k + 2].c - nodes[k + 1].c;
	const byPath = 4 * Math.min(p - dir * a1, p - dir * a2, p + dir * e1, p + dir * e2);
	const reach = 60;
	const wall = (m) => m.c + dir * m.h;
	const farLeft = between(wall(nodes[k - 1]), wall(n), x - 80, x - reach);
	const farRight = between(wall(n), wall(nodes[k + 1]), x, x + reach);
	const far = dir === 1 ? Math.min(farLeft, wall(n), farRight) : Math.max(farLeft, wall(n), farRight);
	const near = n.c - dir * n.h;
	const byLane = Math.abs(far - near) - 112;
	const most = Math.min(byPath, byLane, n.h);
	if (most < 30) return null;
	const depth = 30 + (most - 30) * (.5 + .5 * random());
	const edge = near + dir * depth;
	const lane = dir === 1 ? {
		top: edge,
		bottom: far
	} : {
		top: far,
		bottom: edge
	};
	nodes[k - 1].off = dir * depth / 4;
	n.off = dir * depth / 2;
	nodes[k + 1].off = dir * depth / 4;
	if (kind === "gate" && depth < 64) kind = "block";
	if (kind === "spike") {
		const half = Math.min(38, 16 + depth * .22);
		const nearAt = (m) => m.c - dir * m.h;
		return {
			kind,
			x,
			halfW: half,
			lane,
			leftY: between(nearAt(nodes[k - 1]), near, x - 80, x - half),
			rightY: between(near, nearAt(nodes[k + 1]), x, x + half),
			tipY: edge
		};
	}
	const height = clamp(depth * .55, 24, 62);
	if (kind === "block") return dir === 1 ? {
		kind,
		x,
		halfW,
		lane,
		top: edge - height,
		bottom: edge
	} : {
		kind,
		x,
		halfW,
		lane,
		top: edge,
		bottom: edge + height
	};
	const a = dir === 1 ? near : edge;
	return {
		kind,
		x,
		halfW,
		lane,
		height,
		minTop: a,
		maxTop: a + depth - height,
		phase: random() * Math.PI * 2
	};
}
/** Builds chunk number `index` from the state the chunk before it ended in. */
function generateChunk(index, prev, random) {
	const base = index * 10;
	const nodes = [];
	let s = prev;
	for (let k = 0; k < 10; k++) {
		const i = base + k;
		if (i >= 8 && k % 5 === 0) {
			const span = 514 - 2 * s.h;
			s = {
				...s,
				target: 64 + s.h + random() * span
			};
		}
		s = stepNode(i, s, random);
		nodes.push({
			c: s.c,
			h: s.h,
			off: 0
		});
	}
	const obstacles = [];
	for (const k of OBSTACLE_SLOTS) {
		const x = (base + k) * 80;
		const chance = obstacleChance(x);
		if (chance <= 0 || random() >= chance) continue;
		const dir = random() < .5 ? 1 : -1;
		const made = placeObstacle(nodes, k, x, dir, random) ?? placeObstacle(nodes, k, x, dir === 1 ? -1 : 1, random);
		if (made) obstacles.push(made);
	}
	const orbs = [];
	if (random() < .9) {
		const from = Math.floor(random() * 4);
		const to = Math.min(9, from + 2 + Math.floor(random() * 5));
		for (let x = (base + from) * 80; x <= (base + to) * 80; x += 40) {
			if (x < 440) continue;
			const k = Math.min(8, Math.floor(x / 80) - base);
			const ax = (base + k) * 80;
			const y = between(nodes[k].c + nodes[k].off, nodes[k + 1].c + nodes[k + 1].off, ax, x);
			orbs.push({
				x,
				y,
				state: "live"
			});
		}
	}
	return {
		index,
		nodes,
		obstacles,
		orbs,
		end: s
	};
}
/** The first `count` chunks of the cavern `random` builds, for tests and previews. */
function generateChunks(count, random) {
	const chunks = [];
	let state = startState();
	for (let i = 0; i < count; i++) {
		const chunk = generateChunk(i, state, random);
		chunks.push(chunk);
		state = chunk.end;
	}
	return chunks;
}
/**
* The stretch of cavern around the player: built ahead with extendTo, dropped behind with
* trimBefore, and asked for wall heights in between. World x 0 is the first node.
*/
var Cave = class {
	constructor(random) {
		this.random = random;
		this.obstacles = [];
		this.orbs = [];
		this.nodes = [];
		this.first = 0;
		this.nextChunk = 0;
		this.state = startState();
		this.extendTo(0);
	}
	/** World x of the last node built. */
	get builtTo() {
		return (this.first + this.nodes.length - 1) * 80;
	}
	/** Builds chunks until the cavern reaches past world x. */
	extendTo(x) {
		while (this.nodes.length === 0 || this.builtTo <= x) {
			const chunk = generateChunk(this.nextChunk++, this.state, this.random);
			this.state = chunk.end;
			for (const n of chunk.nodes) this.nodes.push(n);
			for (const o of chunk.obstacles) this.obstacles.push(o);
			for (const o of chunk.orbs) this.orbs.push(o);
		}
	}
	/** Forgets whole chunks, obstacles and orbs that lie entirely before world x. */
	trimBefore(x) {
		while (this.nodes.length > 20 && (this.first + 10) * 80 < x) {
			this.nodes.splice(0, 10);
			this.first += 10;
		}
		while (this.obstacles.length > 0 && this.obstacles[0].x + 80 < x) this.obstacles.shift();
		while (this.orbs.length > 0 && this.orbs[0].x + 80 < x) this.orbs.shift();
	}
	/** The node with number `i`, or the nearest one still held. */
	nodeAt(i) {
		return this.nodes[clamp(i - this.first, 0, this.nodes.length - 1)];
	}
	ceilingAt(x) {
		const i = Math.floor(x / 80);
		const a = this.nodeAt(i);
		const b = this.nodeAt(i + 1);
		return between(a.c - a.h, b.c - b.h, i * 80, x);
	}
	floorAt(x) {
		const i = Math.floor(x / 80);
		const a = this.nodeAt(i);
		const b = this.nodeAt(i + 1);
		return between(a.c + a.h, b.c + b.h, i * 80, x);
	}
	/** The orb line: the tunnel's centre, bent through the clear lane beside each obstacle. */
	pathAt(x) {
		const i = Math.floor(x / 80);
		const a = this.nodeAt(i);
		const b = this.nodeAt(i + 1);
		return between(a.c + a.off, b.c + b.off, i * 80, x);
	}
};
// games/glide/rules.ts
var rules_exports$1 = /* @__PURE__ */ __exportAll({
	circleHitsRect: () => circleHitsRect,
	circleHitsTriangle: () => circleHitsTriangle,
	collectOrbs: () => collectOrbs,
	distanceSqToSegment: () => distanceSqToSegment,
	flyStep: () => flyStep,
	hitsAnyObstacle: () => hitsAnyObstacle,
	hitsObstacle: () => hitsObstacle,
	hitsTunnel: () => hitsTunnel,
	metresFlown: () => metresFlown,
	missOrb: () => missOrb,
	multiplierFor: () => multiplierFor,
	newTally: () => newTally,
	orbOutcome: () => orbOutcome,
	pointInTriangle: () => pointInTriangle,
	runDetail: () => runDetail,
	runScore: () => runScore,
	stepGlider: () => stepGlider,
	takeOrb: () => takeOrb
});
/** Moves the glider through `dt` seconds: holding thrust pushes it up, letting go lets it sink. */
function stepGlider(g, thrusting, dt) {
	const accel = GRAVITY - (thrusting ? THRUST$1 : 0);
	g.vy = Math.max(-400, Math.min(400, g.vy + accel * dt));
	g.y += g.vy * dt;
}
/** True when a circle touches the ceiling or the floor. Checked under its middle and both sides, so slopes count. */
function hitsTunnel(tunnel, x, y, r) {
	const top = y - r;
	const bottom = y + r;
	return top <= tunnel.ceilingAt(x - r) || top <= tunnel.ceilingAt(x) || top <= tunnel.ceilingAt(x + r) || bottom >= tunnel.floorAt(x - r) || bottom >= tunnel.floorAt(x) || bottom >= tunnel.floorAt(x + r);
}
/** True when a circle touches (or is inside) an upright rectangle. */
function circleHitsRect(cx, cy, r, left, top, right, bottom) {
	const dx = cx - Math.max(left, Math.min(right, cx));
	const dy = cy - Math.max(top, Math.min(bottom, cy));
	return dx * dx + dy * dy <= r * r;
}
/** Squared distance from a point to the line segment a-b. */
function distanceSqToSegment(px, py, ax, ay, bx, by) {
	const abx = bx - ax;
	const aby = by - ay;
	const len = abx * abx + aby * aby;
	const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / len));
	const dx = px - (ax + abx * t);
	const dy = py - (ay + aby * t);
	return dx * dx + dy * dy;
}
/** True when a point is inside the triangle a-b-c (either winding), edges included. */
function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
	const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
	const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
	const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
	return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}
/** True when a circle touches (or is inside) the triangle a-b-c. */
function circleHitsTriangle(px, py, r, ax, ay, bx, by, cx, cy) {
	if (pointInTriangle(px, py, ax, ay, bx, by, cx, cy)) return true;
	const rr = r * r;
	return distanceSqToSegment(px, py, ax, ay, bx, by) <= rr || distanceSqToSegment(px, py, bx, by, cx, cy) <= rr || distanceSqToSegment(px, py, cx, cy, ax, ay) <= rr;
}
/**
* True when a circle at world (x, y) touches the obstacle. `distance` is how far the player has
* flown, which is what moves a gate.
*/
function hitsObstacle(o, x, y, r, distance) {
	if (Math.abs(x - o.x) > o.halfW + r) return false;
	switch (o.kind) {
		case "spike": return circleHitsTriangle(x, y, r, o.x - o.halfW, o.leftY, o.x + o.halfW, o.rightY, o.x, o.tipY);
		case "block": return circleHitsRect(x, y, r, o.x - o.halfW, o.top, o.x + o.halfW, o.bottom);
		case "gate": {
			const top = gateTop(o, distance);
			return circleHitsRect(x, y, r, o.x - o.halfW, top, o.x + o.halfW, top + o.height);
		}
	}
}
function hitsAnyObstacle(obstacles, x, y, r, distance) {
	for (const o of obstacles) if (hitsObstacle(o, x, y, r, distance)) return true;
	return false;
}
/**
* What becomes of a live orb with the glider's centre at world (x, y): 'taken' when it is within
* reach, 'missed' once it is behind the glider, otherwise still 'live'.
*/
function orbOutcome(orb, x, y) {
	if (orb.state !== "live") return orb.state;
	const dx = orb.x - x;
	const dy = orb.y - y;
	if (dx * dx + dy * dy <= 576) return "taken";
	return dx < -34 ? "missed" : "live";
}
function newTally() {
	return {
		streak: 0,
		orbs: 0,
		bonus: 0,
		bestMultiplier: 1
	};
}
/** The multiplier for a streak: x1, and one more for every ORBS_PER_STEP orbs in a row, up to MAX_MULTIPLIER. */
function multiplierFor(streak) {
	return Math.min(8, 1 + Math.floor(Math.max(0, streak) / 5));
}
/** Takes an orb: the streak grows first, so the orb that completes a step already pays the higher rate. Returns its points. */
function takeOrb(t) {
	t.streak++;
	t.orbs++;
	const multiplier = multiplierFor(t.streak);
	t.bestMultiplier = Math.max(t.bestMultiplier, multiplier);
	const points = 10 * multiplier;
	t.bonus += points;
	return points;
}
/** Misses an orb: the streak, and the multiplier with it, starts over. Returns true if a multiplier above x1 was lost. */
function missOrb(t) {
	const lost = multiplierFor(t.streak) > 1;
	t.streak = 0;
	return lost;
}
function metresFlown(distance) {
	return Math.floor(Math.max(0, distance) / 10);
}
/** The score: one point per metre flown, plus the orb points. */
function runScore(distance, bonus) {
	return metresFlown(distance) + bonus;
}
/** The end screen's line for a finished run. */
function runDetail(distance, t) {
	return `${metresFlown(distance)}m   ${t.orbs} ORBS   BEST x${t.bestMultiplier}`;
}
/** Settles every orb the glider at world (x, y) has reached or passed, and returns what happened. */
function collectOrbs(orbs, tally, x, y) {
	const events = [];
	for (const orb of orbs) {
		if (orb.x > x + 24) break;
		if (orb.state !== "live") continue;
		const outcome = orbOutcome(orb, x, y);
		if (outcome === "live") continue;
		orb.state = outcome;
		if (outcome === "taken") {
			takeOrb(tally);
			events.push({
				kind: "taken",
				x: orb.x,
				y: orb.y,
				streak: tally.streak,
				multiplier: multiplierFor(tally.streak)
			});
		} else if (missOrb(tally)) events.push({ kind: "lost" });
	}
	return events;
}
/**
* Flies one frame of `dt` seconds. In order: the hover ends on the first thrust or once
* HOVER_DISTANCE is behind; the cavern scrolls at the speed for the distance flown (so a Daily
* cavern plays the same at any frame rate) and is built ahead and dropped behind; the glider moves
* unless it is hovering; orbs are settled; and only then is the crash checked, so an orb touched on
* the frame of a crash still counts.
*/
function flyStep(f, cave, thrust, dt) {
	if (f.hovering && (thrust || f.scroll > 300)) f.hovering = false;
	f.scroll += speedAtDistance(f.scroll) * dt;
	cave.extendTo(f.scroll + 800 + 160);
	cave.trimBefore(f.scroll - 160);
	if (!f.hovering) stepGlider(f.glider, thrust, dt);
	const x = f.scroll + 200;
	const y = f.glider.y;
	const orbs = collectOrbs(cave.orbs, f.tally, x, y);
	return {
		crashed: hitsTunnel(cave, x, y, 8) || hitsAnyObstacle(cave.obstacles, x, y, 8, f.scroll),
		orbs
	};
}
// games/astro/config.ts
var config_exports = /* @__PURE__ */ __exportAll({
	BULLET_LIFE_S: () => BULLET_LIFE_S,
	BULLET_SPEED: () => 580,
	DRAG_PER_SECOND: () => DRAG_PER_SECOND,
	EXTRA_LIFE_EVERY: () => EXTRA_LIFE_EVERY,
	FIRE_COOLDOWN_MS: () => 170,
	FIRST_WAVE_ROCKS: () => 4,
	GAME_ID: () => GAME_ID,
	HEIGHT: () => 600,
	INVULNERABLE_MS: () => INVULNERABLE_MS,
	MAX_BULLETS: () => 6,
	MAX_SPEED: () => 430,
	MAX_WAVE_ROCKS: () => 11,
	RESPAWN_DELAY_MS: () => RESPAWN_DELAY_MS,
	ROCKS: () => ROCKS,
	SHIP_RADIUS: () => 12,
	START_LIVES: () => 3,
	THRUST: () => 340,
	TURN_SPEED: () => TURN_SPEED,
	UFO_FIRE_MS: () => UFO_FIRE_MS,
	UFO_FIRST_WAVE: () => 3,
	UFO_POINTS: () => 500,
	UFO_RADIUS: () => 16,
	UFO_SPAWN_MS: () => UFO_SPAWN_MS,
	UFO_SPEED: () => 120,
	WARP_COOLDOWN_MS: () => WARP_COOLDOWN_MS,
	WIDTH: () => 800
});
const GAME_ID = "astro";
/** Radians per second at full turn input. */
const TURN_SPEED = 4.4;
/** Fraction of velocity kept per second when coasting (space friction, for playability). */
const DRAG_PER_SECOND = .55;
const BULLET_LIFE_S = .85;
const WARP_COOLDOWN_MS = 3e3;
const RESPAWN_DELAY_MS = 1400;
const INVULNERABLE_MS = 2600;
const EXTRA_LIFE_EVERY = 1e4;
/** Rock sizes: radius, score and speed range for large (3), medium (2) and small (1). */
const ROCKS = {
	3: {
		radius: 44,
		points: 20,
		speed: [40, 80]
	},
	2: {
		radius: 24,
		points: 50,
		speed: [70, 130]
	},
	1: {
		radius: 12,
		points: 100,
		speed: [110, 190]
	}
};
const UFO_FIRE_MS = 1300;
const UFO_SPAWN_MS = [12e3, 22e3];
// games/astro/rules.ts
var rules_exports = /* @__PURE__ */ __exportAll({
	BULLET_RADIUS: () => 2,
	SAFE_SPAWN_DISTANCE: () => 220,
	UFO_BULLET_LIFE_S: () => UFO_BULLET_LIFE_S,
	UFO_BULLET_SPEED: () => 320,
	UFO_FIRST_SHOT_MS: () => 800,
	beatInterval: () => beatInterval,
	bulletHitsRock: () => bulletHitsRock,
	bulletHitsShip: () => bulletHitsShip,
	bulletHitsUfo: () => bulletHitsUfo,
	earnsExtraLife: () => earnsExtraLife,
	flyShip: () => flyShip,
	hit: () => hit,
	makeRock: () => makeRock,
	moveBullet: () => moveBullet,
	moveRock: () => moveRock,
	moveUfo: () => moveUfo,
	rockPoints: () => rockPoints,
	rockSpeedScale: () => rockSpeedScale,
	shipBullet: () => shipBullet,
	shipHitsRock: () => shipHitsRock,
	shipHitsUfo: () => shipHitsUfo,
	spawnUfo: () => spawnUfo,
	splitSize: () => splitSize,
	ufoBullet: () => ufoBullet,
	ufoMayCome: () => ufoMayCome,
	ufoSpread: () => ufoSpread,
	ufoWait: () => ufoWait,
	warpSpot: () => warpSpot,
	waveRockCount: () => waveRockCount,
	waveRockSpot: () => waveRockSpot,
	wrap: () => wrap
});
const TAU = Math.PI * 2;
const UFO_BULLET_LIFE_S = 1.6;
/** Carries a body that left the field (by `margin`) around to the opposite edge. */
function wrap(b, margin) {
	if (b.x < -margin) b.x += 800 + margin * 2;
	else if (b.x > 800 + margin) b.x -= 800 + margin * 2;
	if (b.y < -margin) b.y += 600 + margin * 2;
	else if (b.y > 600 + margin) b.y -= 600 + margin * 2;
}
/** True when two circles overlap. */
function hit(a, ar, b, br) {
	const dx = a.x - b.x;
	const dy = a.y - b.y;
	return dx * dx + dy * dy < (ar + br) * (ar + br);
}
/** How many large rocks a wave opens with. */
function waveRockCount(wave) {
	return Math.min(4 + wave - 1, 11);
}
/**
* Where one of a wave's opening rocks starts: away from the ship. A spot too close moves half the
* field over instead of being drawn again, so every rock takes the same number of draws and a Daily
* wave stays in step for everyone.
*/
function waveRockSpot(dice, ship) {
	let x = dice.between(0, 800);
	let y = dice.between(0, 600);
	const dx = x - ship.x;
	const dy = y - ship.y;
	if (Math.sqrt(dx * dx + dy * dy) < 220) {
		x = (x + 400) % 800;
		y = (y + 300) % 600;
	}
	return {
		x,
		y
	};
}
/** How much faster rocks fly in a wave: 4% per wave past the first, up to 32%. */
function rockSpeedScale(wave) {
	return 1 + Math.min(wave - 1, 8) * .04;
}
/** Rolls a rock of the given size at a spot: its heading, speed, facing, spin and outline, in that order. */
function makeRock(x, y, size, wave, dice) {
	const { speed } = ROCKS[size];
	const dir = dice.float(0, TAU);
	const v = dice.float(speed[0], speed[1]) * rockSpeedScale(wave);
	const points = 9 + size * 2;
	return {
		x,
		y,
		vx: Math.cos(dir) * v,
		vy: Math.sin(dir) * v,
		size,
		angle: dice.float(0, TAU),
		spin: dice.float(-1.2, 1.2),
		shape: Array.from({ length: points }, () => dice.float(.72, 1.08))
	};
}
/** The size of the two pieces a broken rock leaves, or null for the smallest, which leaves none. */
function splitSize(size) {
	return size > 1 ? size - 1 : null;
}
/** Moves a rock for one frame. */
function moveRock(r, dt) {
	r.x += r.vx * dt;
	r.y += r.vy * dt;
	r.angle += r.spin * dt;
	wrap(r, ROCKS[r.size].radius);
}
/**
* Flies the ship for one frame (changing `s` in place). `turn` is -1 to 1; thrust pushes along the
* nose, drag bleeds speed off, and the speed is capped.
*/
function flyShip(s, turn, thrusting, dt) {
	s.angle += turn * TURN_SPEED * dt;
	if (thrusting) {
		s.vx += Math.cos(s.angle) * 340 * dt;
		s.vy += Math.sin(s.angle) * 340 * dt;
	}
	const drag = Math.pow(DRAG_PER_SECOND, dt);
	s.vx *= drag;
	s.vy *= drag;
	const speed = Math.hypot(s.vx, s.vy);
	if (speed > 430) {
		s.vx *= 430 / speed;
		s.vy *= 430 / speed;
	}
	s.x += s.vx * dt;
	s.y += s.vy * dt;
	wrap(s, 12);
}
/** The shot the ship fires: from its nose, along its heading, carrying the ship's own speed. */
function shipBullet(s) {
	return {
		x: s.x + Math.cos(s.angle) * 12,
		y: s.y + Math.sin(s.angle) * 12,
		vx: s.vx + Math.cos(s.angle) * 580,
		vy: s.vy + Math.sin(s.angle) * 580,
		life: BULLET_LIFE_S,
		hostile: false
	};
}
/** Moves a bullet for one frame and ages it; it is spent once `life` reaches zero. */
function moveBullet(b, dt) {
	b.x += b.vx * dt;
	b.y += b.vy * dt;
	b.life -= dt;
	wrap(b, 2);
}
/** Where a hyperspace jump lands: across first, then down. */
function warpSpot(dice) {
	return {
		x: dice.between(60, 740),
		y: dice.between(60, 540)
	};
}
/** How long until the next saucer, in milliseconds. */
function ufoWait(dice) {
	return dice.between(...UFO_SPAWN_MS);
}
/** True while the saucer's arrival clock runs: from its first wave on, with rocks still on the field. */
function ufoMayCome(wave, rocks, over, waveClearing) {
	return wave >= 3 && !over && !waveClearing && rocks > 0;
}
/** A new saucer: the side it enters from is rolled first, then its height. Later waves make it faster. */
function spawnUfo(wave, dice) {
	const fromLeft = dice.chance(.5);
	return {
		x: fromLeft ? -16 : 816,
		y: dice.between(80, 520),
		vx: (fromLeft ? 1 : -1) * 120 * (1 + Math.min(wave, 10) * .03),
		vy: 0,
		fireIn: 800,
		wobble: 0
	};
}
/** Moves the saucer for one frame. Returns true once it has crossed the screen and left. */
function moveUfo(u, dt) {
	u.wobble += dt;
	u.vy = Math.sin(u.wobble * 1.8) * 70;
	u.x += u.vx * dt;
	u.y += u.vy * dt;
	if (u.y < 16) u.y += 568;
	if (u.y > 584) u.y -= 568;
	return u.x < -32 || u.x > 832;
}
/** How far off the saucer's aim can be, in radians either way: it tightens in later waves. */
function ufoSpread(wave) {
	return Math.max(.5 - wave * .04, .12);
}
/** The saucer's shot: aimed at the ship, off by a rolled amount within the wave's spread. */
function ufoBullet(u, ship, wave, dice) {
	const spread = ufoSpread(wave);
	const a = Math.atan2(ship.y - u.y, ship.x - u.x) + dice.float(-spread, spread);
	return {
		x: u.x,
		y: u.y,
		vx: Math.cos(a) * 320,
		vy: Math.sin(a) * 320,
		life: UFO_BULLET_LIFE_S,
		hostile: true
	};
}
/** A bullet (the ship's or the saucer's) touching a rock. */
function bulletHitsRock(b, r) {
	return hit(b, 2, r, ROCKS[r.size].radius * .92);
}
/** One of the ship's bullets touching the saucer. */
function bulletHitsUfo(b, u) {
	return !b.hostile && hit(b, 2, u, 16);
}
/** One of the saucer's bullets touching the ship. The ship's hit circle is a little smaller than it looks. */
function bulletHitsShip(b, ship) {
	return b.hostile && hit(b, 2, ship, 12 * .8);
}
/** The ship touching a rock; both circles are a little forgiving. */
function shipHitsRock(ship, r) {
	return hit(ship, 12 * .8, r, ROCKS[r.size].radius * .85);
}
/** The ship touching the saucer. */
function shipHitsUfo(ship, u) {
	return hit(ship, 12, u, 16);
}
/** Points for breaking a rock: the smaller it is, the more it is worth. */
function rockPoints(size) {
	return ROCKS[size].points;
}
/** True when the score has reached the mark for the next extra life. */
function earnsExtraLife(score, nextExtraLife) {
	return score >= nextExtraLife;
}
/** Milliseconds between heartbeat notes: from 900 with a full field down to 250 as the wave thins out. */
function beatInterval(rocksLeft, waveRocks) {
	return 250 + Math.min(rocksLeft / (waveRocks * 3), 1) * 650;
}
export { config_exports as astroConfig, rules_exports as astroRules, cave_exports as glideCave, config_exports$1 as glideConfig, rules_exports$1 as glideRules, config_exports$2 as landerConfig, rules_exports$2 as landerRules };
