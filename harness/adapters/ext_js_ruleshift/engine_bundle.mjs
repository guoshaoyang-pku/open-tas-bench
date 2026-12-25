// ../ext_js_ruleshift/build/engine/events.js
/** Deterministic, append-only event log. Powers replay, timeline UI, and the death-clue screen. */
var EventLog = class {
	events = [];
	seq = 0;
	startedAt = 0;
	start(now = Date.now()) {
		this.startedAt = now;
		this.events = [];
		this.seq = 0;
	}
	push(type, data, now = Date.now()) {
		const event = {
			seq: this.seq++,
			t: now - this.startedAt,
			type,
			data
		};
		this.events.push(event);
		return event;
	}
	all() {
		return this.events;
	}
	since(seq) {
		return this.events.filter((e) => e.seq >= seq);
	}
	clear() {
		this.events = [];
		this.seq = 0;
	}
};
// ../ext_js_ruleshift/build/engine/ruleEngine.js
const DELTA = {
	UP: {
		x: 0,
		y: -1
	},
	DOWN: {
		x: 0,
		y: 1
	},
	LEFT: {
		x: -1,
		y: 0
	},
	RIGHT: {
		x: 1,
		y: 0
	}
};
const OPPOSITE = {
	UP: "DOWN",
	DOWN: "UP",
	LEFT: "RIGHT",
	RIGHT: "LEFT"
};
/**
* Runs a single level. Owns world state, applies rules, and logs every event.
* Pure and deterministic given (level, sequence of moves) — no wall-clock
* dependence in the simulation itself, which is what makes replay exact.
*/
var RuleEngine = class {
	level;
	objects = [];
	playerPos = {
		x: 0,
		y: 0
	};
	exitPos = {
		x: 0,
		y: 0
	};
	deaths = 0;
	moveHistory = [];
	gravityReversed = false;
	exitHidden = false;
	firedThisAttempt = /* @__PURE__ */ new Set();
	log = new EventLog();
	outcome = "ALIVE";
	secondsRemaining;
	constructor(level) {
		this.level = level;
		this.secondsRemaining = level.timerSeconds ?? 1e400;
		this.hardReset();
	}
	/** Full reset: new level attempt, deaths counter preserved (it's cumulative by design). */
	resetWorld() {
		this.objects = this.level.objects.map((o) => ({
			...o,
			pos: { ...o.pos },
			alive: true,
			flags: /* @__PURE__ */ new Set()
		}));
		const player = this.objects.find((o) => o.kind === "PLAYER");
		const exit = this.objects.find((o) => o.kind === "EXIT");
		if (!player || !exit) throw new Error("Level must contain PLAYER and EXIT");
		this.playerPos = { ...player.pos };
		this.exitPos = { ...exit.pos };
		this.gravityReversed = false;
		this.exitHidden = false;
		this.firedThisAttempt = /* @__PURE__ */ new Set();
		this.moveHistory = [];
		this.outcome = "ALIVE";
		this.secondsRemaining = this.level.timerSeconds ?? 1e400;
	}
	hardReset() {
		this.deaths = 0;
		this.log.start();
		this.resetWorld();
	}
	respawn() {
		this.resetWorld();
		this.log.push("RESPAWN", { deaths: this.deaths });
	}
	tick(dtSeconds) {
		if (this.outcome !== "ALIVE") return;
		if (this.secondsRemaining === 1e400) return;
		this.secondsRemaining = Math.max(0, this.secondsRemaining - dtSeconds);
		this.checkTimerRules();
	}
	objectAt(pos) {
		return this.objects.find((o) => o.alive && o.pos.x === pos.x && o.pos.y === pos.y);
	}
	isWall(pos) {
		if (pos.x < 0 || pos.y < 0 || pos.x >= this.level.width || pos.y >= this.level.height) return true;
		const o = this.objectAt(pos);
		return !!o && o.kind === "WALL";
	}
	rulesFor(trigger) {
		return this.level.rules.filter((r) => r.trigger === trigger);
	}
	applyEffect(rule, contextObject) {
		const targets = rule.target === "PLAYER" || rule.target === "EXIT" ? [] : this.objects.filter((o) => o.kind === rule.target && o.alive);
		switch (rule.effect) {
			case "BECOME_DANGEROUS":
				targets.forEach((t) => t.flags.add("DANGEROUS"));
				break;
			case "BECOME_SAFE":
				targets.forEach((t) => {
					t.flags.delete("DANGEROUS");
					t.flags.add("SAFE");
				});
				break;
			case "DISAPPEAR":
				targets.forEach((t) => t.alive = false);
				break;
			case "TELEPORT_PLAYER": {
				const dx = rule.params?.dx ?? 0;
				const dy = rule.params?.dy ?? 0;
				const dest = contextObject?.linkTo ?? {
					x: this.playerPos.x + dx,
					y: this.playerPos.y + dy
				};
				this.playerPos = { ...dest };
				this.log.push("TELEPORT", {
					to: dest,
					ruleId: rule.id
				});
				break;
			}
			case "REVERSE_GRAVITY":
				this.gravityReversed = !this.gravityReversed;
				this.log.push("GRAVITY_FLIP", { reversed: this.gravityReversed });
				break;
			case "MOVE_EXIT": {
				const dx = rule.params?.dx ?? 1;
				const dy = rule.params?.dy ?? 0;
				const exitObj = this.objects.find((o) => o.kind === "EXIT");
				if (exitObj) {
					exitObj.pos.x = Math.max(0, Math.min(this.level.width - 1, exitObj.pos.x + dx));
					exitObj.pos.y = Math.max(0, Math.min(this.level.height - 1, exitObj.pos.y + dy));
					this.exitPos = { ...exitObj.pos };
				}
				break;
			}
			case "REVEAL_EXIT":
				this.exitHidden = false;
				break;
			case "HIDE_EXIT":
				this.exitHidden = true;
				break;
			case "UNLOCK": targets.forEach((t) => t.flags.delete("LOCKED"));
		}
		this.log.push("RULE_TRIGGER", {
			ruleId: rule.id,
			effect: rule.effect,
			target: rule.target
		});
		this.firedThisAttempt.add(rule.id);
	}
	checkTimerRules() {
		this.rulesFor("TIMER_BELOW").forEach((r) => {
			const threshold = r.condition.count ?? 0;
			const key = `${r.id}`;
			if (this.secondsRemaining < threshold && !this.firedThisAttempt.has(key)) this.applyEffect(r);
		});
	}
	checkDeathCountRules() {
		this.rulesFor("DEATH_COUNT").forEach((r) => {
			if (this.deaths >= (r.condition.count ?? 0) && !this.firedThisAttempt.has(r.id)) this.applyEffect(r);
		});
	}
	checkDirectionRules(dir) {
		this.rulesFor("MOVE_DIRECTION").forEach((r) => {
			if (r.condition.direction === dir) this.applyEffect(r);
		});
	}
	handleTouch(obj, depth = 0) {
		if (depth > 8) return;
		this.log.push("TOUCH", {
			objectId: obj.id,
			kind: obj.kind
		});
		this.rulesFor("PLAYER_TOUCH").filter((r) => r.condition.objectKind === obj.kind).forEach((r) => this.applyEffect(r, obj));
		if (obj.flags.has("TELEPORTER")) {
			const landing = this.objectAt(this.playerPos);
			if (landing && landing.id !== obj.id) this.handleTouch(landing, depth + 1);
			return;
		}
		if (obj.flags.has("DANGEROUS")) this.die();
	}
	die() {
		this.outcome = "DEAD";
		this.deaths += 1;
		this.log.push("DEATH", {
			pos: { ...this.playerPos },
			deaths: this.deaths
		});
	}
	/** Attempt to move the player one tile. Returns the outcome after resolving all triggered rules. */
	move(dir) {
		if (this.outcome !== "ALIVE") return this.outcome;
		const effectiveDir = this.gravityReversed && (dir === "UP" || dir === "DOWN") ? OPPOSITE[dir] : dir;
		const delta = DELTA[effectiveDir];
		const next = {
			x: this.playerPos.x + delta.x,
			y: this.playerPos.y + delta.y
		};
		this.moveHistory.push(dir);
		this.log.push("MOVE", {
			dir,
			from: { ...this.playerPos },
			to: next
		});
		const prev = this.moveHistory[this.moveHistory.length - 2];
		if (prev && OPPOSITE[prev] === dir) this.rulesFor("MOVE_DIRECTION").filter((r) => r.condition.direction === "BACKWARDS").forEach((r) => this.applyEffect(r));
		this.checkDirectionRules(dir);
		if (this.isWall(next)) return this.outcome;
		this.playerPos = next;
		if (!this.exitHidden && next.x === this.exitPos.x && next.y === this.exitPos.y) {
			if (!this.objects.find((o) => o.kind === "EXIT")?.flags.has("LOCKED")) {
				this.outcome = "GOAL";
				this.log.push("GOAL", { pos: { ...next } });
				return this.outcome;
			}
		}
		const obj = this.objectAt(next);
		if (obj && obj.kind !== "EXIT") this.handleTouch(obj);
		if (this.outcome === "DEAD") this.checkDeathCountRules();
		return this.outcome;
	}
	snapshot() {
		return {
			objects: this.objects.map((o) => ({
				...o,
				flags: new Set(o.flags)
			})),
			playerPos: { ...this.playerPos },
			exitPos: { ...this.exitPos },
			exitHidden: this.exitHidden,
			gravityReversed: this.gravityReversed,
			deaths: this.deaths,
			outcome: this.outcome,
			secondsRemaining: this.secondsRemaining
		};
	}
};
// ../ext_js_ruleshift/build/engine/seededRandom.js
var SeededRandom = class {
	state;
	constructor(seed) {
		this.state = seed >>> 0;
	}
	next() {
		this.state |= 0;
		this.state = this.state + 0x6d2b79f5 | 0;
		let t = this.state;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	}
	int(min, max) {
		return Math.floor(this.next() * (max - min + 1)) + min;
	}
	pick(arr) {
		return arr[this.int(0, arr.length - 1)];
	}
	shuffle(arr) {
		const copy = [...arr];
		for (let i = copy.length - 1; i > 0; i--) {
			const j = this.int(0, i);
			[copy[i], copy[j]] = [copy[j], copy[i]];
		}
		return copy;
	}
	bool(probability = .5) {
		return this.next() < probability;
	}
};
/** Derives a numeric seed from any string, e.g. a date string "2026-09-19". */
function seedFromString(input) {
	let hash = 0x811c9dc5;
	for (let i = 0; i < input.length; i++) {
		hash ^= input.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	return hash >>> 0;
}
/** Deterministic daily seed derived from a calendar date (UTC, YYYY-MM-DD). */
function dailySeed(date = /* @__PURE__ */ new Date()) {
	const label = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
	return {
		seed: seedFromString(label),
		label
	};
}
// ../ext_js_ruleshift/build/engine/validator.js
const DIRS = [
	"UP",
	"DOWN",
	"LEFT",
	"RIGHT"
];
function validateLevel(level, maxStates = 6e4, maxDeaths = 6) {
	const start = new RuleEngine(level);
	const seen = /* @__PURE__ */ new Set();
	const queue = [{
		engine: start,
		path: []
	}];
	let statesExplored = 0;
	const signature = (e) => {
		const objSig = e.objects.map((o) => `${o.id}:${o.alive ? 1 : 0}:${[...o.flags].sort().join(",")}:${o.pos.x},${o.pos.y}`).join("|");
		return `${e.playerPos.x},${e.playerPos.y}|${e.deaths}|${e.gravityReversed}|${e.exitHidden}|${objSig}`;
	};
	while (queue.length > 0) {
		const { engine, path } = queue.shift();
		statesExplored++;
		if (statesExplored > maxStates) return {
			solvable: false,
			solutionLength: null,
			solutionPath: null,
			statesExplored
		};
		if (path.length > 200) continue;
		for (const dir of DIRS) {
			const clone = cloneEngine(engine);
			const outcome = clone.move(dir);
			const nextPath = [...path, dir];
			if (outcome === "GOAL") return {
				solvable: true,
				solutionLength: nextPath.length,
				solutionPath: nextPath,
				statesExplored
			};
			if (outcome === "DEAD") {
				if (clone.deaths > maxDeaths) continue;
				clone.respawn();
			}
			const sig = signature(clone);
			if (seen.has(sig)) continue;
			seen.add(sig);
			queue.push({
				engine: clone,
				path: nextPath
			});
		}
	}
	return {
		solvable: false,
		solutionLength: null,
		solutionPath: null,
		statesExplored
	};
}
function cloneEngine(e) {
	const clone = new RuleEngine(e.level);
	clone.objects = e.objects.map((o) => ({
		...o,
		pos: { ...o.pos },
		flags: new Set(o.flags)
	}));
	clone.playerPos = { ...e.playerPos };
	clone.exitPos = { ...e.exitPos };
	clone.deaths = e.deaths;
	clone.moveHistory = [...e.moveHistory];
	clone.gravityReversed = e.gravityReversed;
	clone.exitHidden = e.exitHidden;
	clone.firedThisAttempt = new Set(e.firedThisAttempt);
	clone.outcome = e.outcome;
	clone.secondsRemaining = e.secondsRemaining;
	return clone;
}
// ../ext_js_ruleshift/build/engine/levelGenerator.js
const RULE_KINDS = [
	"BLUE",
	"RED",
	"GREEN",
	"YELLOW"
];
/** Rule templates. The generator instantiates a subset of these per seed. */
function buildRuleCandidates(rng, kinds) {
	const [a, b, c, d] = kinds;
	const pool = [
		{
			id: "r-danger",
			trigger: "PLAYER_TOUCH",
			condition: { objectKind: a },
			target: b,
			effect: "BECOME_DANGEROUS",
			description: `Touching ${a} makes ${b} dangerous.`
		},
		{
			id: "r-teleport",
			trigger: "PLAYER_TOUCH",
			condition: { objectKind: c },
			target: "PLAYER",
			effect: "TELEPORT_PLAYER",
			description: `${c} teleports the player.`
		},
		{
			id: "r-gravity",
			trigger: "DEATH_COUNT",
			condition: { count: 2 },
			target: "PLAYER",
			effect: "REVERSE_GRAVITY",
			description: "Dying twice reverses gravity."
		},
		{
			id: "r-exit-move",
			trigger: "TIMER_BELOW",
			condition: { count: 10 },
			target: "EXIT",
			effect: "MOVE_EXIT",
			params: {
				dx: 1,
				dy: 0
			},
			description: "When time runs low, the exit moves."
		},
		{
			id: "r-safe-after-touch",
			trigger: "PLAYER_TOUCH",
			condition: { objectKind: d },
			target: a,
			effect: "BECOME_SAFE",
			description: `Touching ${d} makes ${a} safe.`
		},
		{
			id: "r-backwards-reveal",
			trigger: "MOVE_DIRECTION",
			condition: { direction: "BACKWARDS" },
			target: "EXIT",
			effect: "REVEAL_EXIT",
			description: "Moving backwards reveals the exit."
		}
	];
	return rng.shuffle(pool);
}
/** Deterministically builds a level from a seed. Rejects & retries on unsolvable output. */
function generateLevel(params) {
	const width = 6 + Math.min(2, Math.floor(params.difficulty / 2));
	const height = 5 + Math.min(2, Math.floor(params.difficulty / 3));
	for (let attempt = 0; attempt < 25; attempt++) {
		const rng = new SeededRandom(params.seed + attempt * 7919);
		const kinds = rng.shuffle(RULE_KINDS);
		const candidates = buildRuleCandidates(rng, kinds);
		const rules = candidates.slice(0, Math.max(1, Math.min(params.ruleCount, candidates.length)));
		const occupied = /* @__PURE__ */ new Set();
		const key = (x, y) => `${x},${y}`;
		const placeRandom = () => {
			let x = 0;
			let y = 0;
			do {
				x = rng.int(0, width - 1);
				y = rng.int(0, height - 1);
			} while (occupied.has(key(x, y)));
			occupied.add(key(x, y));
			return {
				x,
				y
			};
		};
		const playerPos = {
			x: 0,
			y: Math.floor(height / 2)
		};
		occupied.add(key(playerPos.x, playerPos.y));
		const exitPos = {
			x: width - 1,
			y: Math.floor(height / 2)
		};
		occupied.add(key(exitPos.x, exitPos.y));
		const objects = [{
			id: "player",
			kind: "PLAYER",
			pos: playerPos
		}, {
			id: "exit",
			kind: "EXIT",
			pos: exitPos
		}];
		const usedKinds = new Set(rules.flatMap((r) => [r.condition.objectKind, r.target]).filter(Boolean));
		let teleportSourceId;
		let teleportDestPos;
		kinds.forEach((kind, i) => {
			if (!usedKinds.has(kind)) return;
			const pos = placeRandom();
			const id = `${kind.toLowerCase()}-${i}`;
			objects.push({
				id,
				kind,
				pos
			});
			if (rules.some((r) => r.effect === "TELEPORT_PLAYER" && r.condition.objectKind === kind)) teleportSourceId = id;
		});
		if (teleportSourceId) {
			teleportDestPos = placeRandom();
			const obj = objects.find((o) => o.id === teleportSourceId);
			obj.linkTo = teleportDestPos;
		}
		const wallCount = Math.min(3, params.difficulty);
		for (let i = 0; i < wallCount; i++) {
			const pos = placeRandom();
			objects.push({
				id: `wall-${i}`,
				kind: "WALL",
				pos
			});
		}
		const level = {
			id: `gen-${params.seed}`,
			seed: params.seed,
			world: params.world,
			name: `Sector ${params.seed % 1e3}`,
			width,
			height,
			objects,
			rules,
			timerSeconds: rules.some((r) => r.trigger === "TIMER_BELOW") ? 45 : void 0
		};
		if (validateLevel(level).solvable) return level;
	}
	return fallbackLevel(params.seed, params.world);
}
function fallbackLevel(seed, world) {
	return {
		id: `gen-${seed}-fallback`,
		seed,
		world,
		name: `Sector ${seed % 1e3}`,
		width: 6,
		height: 5,
		objects: [
			{
				id: "player",
				kind: "PLAYER",
				pos: {
					x: 0,
					y: 2
				}
			},
			{
				id: "blue-0",
				kind: "BLUE",
				pos: {
					x: 2,
					y: 2
				}
			},
			{
				id: "red-0",
				kind: "RED",
				pos: {
					x: 3,
					y: 2
				}
			},
			{
				id: "exit",
				kind: "EXIT",
				pos: {
					x: 5,
					y: 2
				}
			}
		],
		rules: [{
			id: "r-danger",
			trigger: "PLAYER_TOUCH",
			condition: { objectKind: "BLUE" },
			target: "RED",
			effect: "BECOME_DANGEROUS",
			description: "Touching blue makes red dangerous."
		}]
	};
}
// ../ext_js_ruleshift/build/engine/replay.js
/** Re-simulates a recorded run from scratch and returns the resulting engine + events. */
function replayRun(data) {
	const engine = new RuleEngine(data.level);
	for (const move of data.moves) {
		const outcome = engine.move(move);
		if (outcome === "GOAL" || outcome === "DEAD") break;
	}
	return {
		engine,
		events: engine.log.all()
	};
}
/** Verifies that replaying `moves` against a fresh engine reproduces the exact same event log. */
function verifyReplayDeterminism(level, moves, originalEvents) {
	const { events } = replayRun({
		level,
		moves,
		events: []
	});
	if (events.length !== originalEvents.length) return false;
	return events.every((e, i) => e.type === originalEvents[i].type && e.seq === originalEvents[i].seq);
}
// ../ext_js_ruleshift/build/levels/handAuthored.js
/**
* Three hand-tuned levels for the core campaign (World 01 & 02). Procedural
* generation covers Daily Challenge and later worlds; these are curated so
* the very first few minutes of the game are guaranteed to feel great.
*/
const LEVEL_1 = {
	id: "w1-l1",
	seed: 100001,
	world: 1,
	name: "First Contact",
	width: 6,
	height: 5,
	objects: [
		{
			id: "player",
			kind: "PLAYER",
			pos: {
				x: 0,
				y: 2
			}
		},
		{
			id: "blue-0",
			kind: "BLUE",
			pos: {
				x: 2,
				y: 2
			}
		},
		{
			id: "red-0",
			kind: "RED",
			pos: {
				x: 3,
				y: 2
			}
		},
		{
			id: "exit",
			kind: "EXIT",
			pos: {
				x: 5,
				y: 2
			}
		}
	],
	rules: [{
		id: "r1-danger",
		trigger: "PLAYER_TOUCH",
		condition: { objectKind: "BLUE" },
		target: "RED",
		effect: "BECOME_DANGEROUS",
		description: "Touching blue makes red dangerous."
	}]
};
const LEVEL_2 = {
	id: "w1-l2",
	seed: 100002,
	world: 1,
	name: "The Green Door",
	width: 7,
	height: 5,
	objects: [
		{
			id: "player",
			kind: "PLAYER",
			pos: {
				x: 0,
				y: 2
			}
		},
		{
			id: "blue-0",
			kind: "BLUE",
			pos: {
				x: 2,
				y: 1
			}
		},
		{
			id: "red-0",
			kind: "RED",
			pos: {
				x: 2,
				y: 3
			}
		},
		{
			id: "green-0",
			kind: "GREEN",
			pos: {
				x: 3,
				y: 2
			},
			linkTo: {
				x: 5,
				y: 0
			}
		},
		{
			id: "exit",
			kind: "EXIT",
			pos: {
				x: 6,
				y: 2
			}
		}
	],
	rules: [{
		id: "r2-danger",
		trigger: "PLAYER_TOUCH",
		condition: { objectKind: "BLUE" },
		target: "RED",
		effect: "BECOME_DANGEROUS",
		description: "Touching blue makes red dangerous."
	}, {
		id: "r2-teleport",
		trigger: "PLAYER_TOUCH",
		condition: { objectKind: "GREEN" },
		target: "PLAYER",
		effect: "TELEPORT_PLAYER",
		description: "Green teleports you to a fixed location."
	}]
};
const LEVEL_3 = {
	id: "w2-l1",
	seed: 100003,
	world: 2,
	name: "Second Chances",
	width: 7,
	height: 6,
	objects: [
		{
			id: "player",
			kind: "PLAYER",
			pos: {
				x: 0,
				y: 3
			}
		},
		{
			id: "red-0",
			kind: "RED",
			pos: {
				x: 3,
				y: 3
			}
		},
		{
			id: "yellow-0",
			kind: "YELLOW",
			pos: {
				x: 5,
				y: 1
			}
		},
		{
			id: "exit",
			kind: "EXIT",
			pos: {
				x: 6,
				y: 3
			}
		}
	],
	rules: [
		{
			id: "r3-always-dangerous",
			trigger: "PLAYER_TOUCH",
			condition: { objectKind: "RED" },
			target: "RED",
			effect: "BECOME_DANGEROUS",
			description: "Red is dangerous from the start."
		},
		{
			id: "r3-gravity",
			trigger: "DEATH_COUNT",
			condition: { count: 1 },
			target: "PLAYER",
			effect: "REVERSE_GRAVITY",
			description: "Dying once reverses your vertical controls."
		},
		{
			id: "r3-safe-after-yellow",
			trigger: "PLAYER_TOUCH",
			condition: { objectKind: "YELLOW" },
			target: "RED",
			effect: "BECOME_SAFE",
			description: "Touching yellow makes red safe again."
		}
	]
};
const CAMPAIGN_LEVELS = [
	LEVEL_1,
	LEVEL_2,
	LEVEL_3
];
export { CAMPAIGN_LEVELS, EventLog, LEVEL_1, LEVEL_2, LEVEL_3, RuleEngine, SeededRandom, dailySeed, generateLevel, replayRun, seedFromString, validateLevel, verifyReplayDeterminism };
