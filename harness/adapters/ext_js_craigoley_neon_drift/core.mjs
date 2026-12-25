// ../../tmp/open-tas-ext-batch31/neon-drift/src/utils/rng.ts
/**
* Seeded pseudo-random number generation. PURE and deterministic: a given seed
* always produces the same sequence, so road/traffic behaviour is reproducible
* and unit-testable. No three, no DOM, no global Math.random.
*/
/** A small, fast, stateful PRNG (mulberry32). */
var Rng = class {
	state;
	constructor(seed) {
		this.state = seed >>> 0;
	}
	/** Next float in [0, 1). */
	next() {
		this.state = this.state + 0x6d2b79f5 | 0;
		let t = this.state;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	}
	/** Next float in [min, max). */
	range(min, max) {
		return min + (max - min) * this.next();
	}
	/** Snapshot the internal state (for save/replay/debugging). */
	getState() {
		return this.state;
	}
};
/**
* Deterministic value noise in [-1, 1] from two integers, independent of any
* traversal order. Used for road curvature so segment `index` always maps to
* the same curve for a given seed (reproducible regardless of how the player
* drives). This is a pure hash, NOT a sequential RNG.
*/
function hashNoise(seed, index) {
	let h = (seed ^ Math.imul(index, 668265263)) >>> 0;
	h = Math.imul(h ^ h >>> 15, 0x85ebca6b);
	h = Math.imul(h ^ h >>> 13, 0xc2b2ae35);
	h = (h ^ h >>> 16) >>> 0;
	return h / 4294967296 * 2 - 1;
}
// ../../tmp/open-tas-ext-batch31/neon-drift/src/utils/constants.ts
/**
* ALL tuning values live here. No magic numbers anywhere else in the codebase.
*
* The pure game layer is axis-agnostic: it works in a forward `distance` scalar
* (world units travelled) and a `lateral` scalar (left/right, 0 = centre). The
* rendering layer maps those onto three.js axes (lateral -> x, and objects
* ahead of the player onto -z). Speeds are world-units per second.
*/
/** Synthwave palette as 0xRRGGBB numbers for the three.js / rendering layer. */
const PALETTE = {
	magenta: 0xff00ff,
	cyan: 65535,
	deepPurple: 1703987,
	accent: 0xff6600
};
/** Fixed simulation timestep, in seconds (the game updates at 60 Hz). */
const TIMESTEP = 1 / 60;
/**
* SIM-MATH version (MP fix PR-B). Bumped whenever a change alters what a given seed +
* input stream produces — so a SEED is only reproducible within the same version.
* v1 = the de-floated transcendentals (detSin/detExp/detPow): the first build whose
* sim is bit-identical across JS engines (V8/JSC). Stamped onto ghost recordings
* (refused for replay if mismatched — an old-math ghost would desync from the live
* sim), daily records, and leaderboard entries, so old-math artifacts are detectable
* and never replayed/compared as if same-course.
*/
const SIM_MATH_VERSION = 1;
/** Road geometry + recycled-segment-pool tuning. */
const ROAD = {
	/** Drivable half-width; lateral position is clamped to +/- this. */
	halfWidth: 9,
	/** Length of a single road segment in world units. */
	segmentLength: 40,
	/** Segments kept alive ahead of the player. */
	segmentsAhead: 12,
	/** Segments kept alive behind the player before recycling. */
	segmentsBehind: 2,
	/** Amplitude of the gentle deterministic curve, in world units. Raised (was 4)
	*  so the bend is actually visible: halfWidth(9) - amplitude(7) = ±2
	*  always-safe lane — the curve reads as flavor but is not a steering threat. */
	curveAmplitude: 7,
	/** Spatial frequency of the curve noise (lower = longer sweeps). */
	curveFrequency: .08
};
/** Player vehicle physics. */
const VEHICLE = {
	/** Forward speed at the very start of a run. */
	startSpeed: 45,
	/** Speed cap floor (cap at distance 0). */
	baseSpeedCap: 70,
	/** Speed cap ceiling reached asymptotically with distance. REBALANCED (was 280,
	*  240 before that): 280 + the fast ramp made the run impossible by ~30s
	*  (diagnosis: ~230 u/s at the density floor left <0.3s per dodge). 235 is still
	*  genuinely fast but leaves a survivable dodge window. The whole curve is
	*  `baseSpeedCap + (maxSpeedCap-baseSpeedCap)*(1-e^(-distance/speedCapRampDistance))`. */
	maxSpeedCap: 235,
	/** Distance scale over which the cap ramps from base toward max. RAISED (was
	*  3200, 6000 before that): 3200 made top speed arrive by ~45s; 5200 spreads it
	*  over minutes. Tune this single number for how fast the run gets fast. */
	speedCapRampDistance: 5200,
	/** Forward acceleration toward the current cap. Eased (was 24) so the early ramp
	*  is gentle through the first ~20s learning phase before speed builds. */
	acceleration: 19,
	/** Lateral acceleration applied by full steer input. */
	lateralAccel: 90,
	/** Per-second retained fraction of lateral velocity under normal grip. */
	lateralFriction: .02,
	/**
	* Hard ceiling on the per-car-scaled retained fraction. decay() needs a value
	* in [0, 1); a retained fraction of 1+ would mean lateral velocity never bleeds
	* (or grows), so an extreme drift multiplier can't make the car uncontrollable
	* or produce NaN/Infinity. Below 1 with margin.
	*/
	maxRetainedFriction: .95,
	/** Vehicle collision box half-extents (lateral, forward). */
	halfWidth: 1.1,
	halfLength: 2,
	/** Extra speed (world units/s) a RAMP boost adds on top of the distance cap
	*  while the boost timer is live, so a boosted car can briefly out-run its
	*  normal top speed before settling back. */
	boostBonus: 55
};
/** Traffic spawning + recycled-obstacle-pool tuning. */
const TRAFFIC = {
	/** Maximum simultaneous obstacles (fixed pool size — never grows). */
	poolSize: 24,
	/** Distance ahead of the player at which obstacles spawn. */
	spawnAhead: 420,
	/** Distance behind the player at which obstacles are culled. */
	cullBehind: 30,
	/** Seconds between spawns at the start of a run. */
	baseSpawnInterval: 1.5,
	/**
	* Lowest spawn interval (the density FLOOR) as difficulty ramps. The
	* pacedSpawnInterval clamps to this, so it sets the DENSEST the game ever gets
	* (reached in the late game). History: 0.3 (~3.3/s, undodgeable) → 0.62 (~1.6/s).
	*
	* LEVER 2 (fix/near-miss-frequency-tuning): 0.62 → 0.8 (~1.25/s, ~22% fewer
	* obstacles/sec at peak) — late-game traffic felt constant/oppressive. This is
	* the single biggest lever on peak difficulty and ONLY affects late game (early
	* pacing + the OPP-01 opening seed are governed by base/rampStart, untouched).
	* Independently revertable from Lever 1.
	*/
	minSpawnInterval: .8,
	/**
	* Difficulty ramp (spawn density). For the first `rampStartDistance` world
	* units the interval stays at `baseSpawnInterval` — a grace period (the first
	* ~20s) to let the player learn. Past that, the interval shrinks by
	* `spawnRampPerUnit` per unit toward `minSpawnInterval`. This is the spawn
	* DENSITY ramp; the spawn MIX (kinds) and PACING (waves, below) ramp separately.
	*/
	rampStartDistance: 1100,
	/** How much the interval shrinks per world-unit travelled past the grace.
	*  REBALANCED (was 0.0003, 0.0001 before that): 0.0003 hit the floor by ~4.5k m
	*  (~30s) → impossible. 0.00008 reaches the floor at ~12k m (~90s), so density
	*  escalates steadily over minutes rather than collapsing in half a minute. */
	spawnRampPerUnit: 8e-5,
	/**
	* PACING WAVE — texture so a run isn't a uniform stream. A seeded sine over
	* distance multiplies the ramped interval, giving alternating dense GAUNTLETS
	* (factor < 1) and BREATHERS (factor > 1). The phase is derived from the run
	* seed so different runs place their gauntlets differently; the wave is clamped
	* by [minSpawnInterval, baseSpawnInterval] so it never beats the density cap and
	* never dumps a brutal gauntlet at second 5 (early ramped interval is high, so
	* even a dense wave there is mild). amplitude = peak ± fraction; wavelength is in
	* world units (≈ one gauntlet+breather cycle). */
	pacingAmplitude: .32,
	pacingWavelength: 2e3,
	/** Obstacle forward-speed range (slower than the player, so they're overtaken). */
	minSpeed: 25,
	maxSpeed: 60,
	/** Obstacle collision box half-extents (lateral, forward). */
	halfWidth: 1.1,
	halfLength: 2.2,
	/** Fraction of the road half-width obstacles may occupy. */
	lateralSpread: .85,
	/**
	* Lane-changing "movers": a subset of obstacles sway laterally (sine) about
	* their spawn lane instead of holding a fixed line, so dodging requires
	* reading movement. Amplitude (world units) is randomised per mover; swayRate
	* is the phase advance (radians/second). Kept subtle so it reads as drifting
	* traffic, not teleporting. The spawn MIX (which kinds appear) is driven by
	* per-kind weights in OBSTACLE_DEFS, not a flat fraction.
	*/
	swayAmplitudeMin: 1.5,
	swayAmplitudeMax: 3,
	swayRate: 1.1
};
/**
* OPENING SEED — one easy obstacle placed at run start so the very first PLAY has
* an immediate, low-stakes decision (steer around it), instead of ~6-11s of empty
* road (the first timer-spawned obstacle spawns 420m ahead — TRAFFIC.spawnAhead —
* and takes that long to close). This is a ONE-SHOT at run init only: it does NOT
* touch spawnInterval / spawnAhead / rampStartDistance or the steady-state timer,
* so encounter geometry past the opening is unchanged. A dead-centre STATIC
* obstacle ~200m ahead is reached in ~3s and forces a trivial dodge (the road is
* ~9 units half-width vs the obstacle's ~1.1, so there's huge clearance each side).
*/
const OPENING_SEED = {
	/** Distance ahead of the player's start (distance 0) — ~3s of travel away. */
	distance: 200,
	/** Lane offset from the road centre (0 = dead centre → guarantees a steer). */
	laneOffset: 0,
	/** Stationary so it's reached promptly (and reads as a parked car to dodge). */
	speed: 0
};
/** Scoring, combo, and near-miss / collision thresholds. */
const SCORING = {
	/** Score per (world-unit * combo-multiplier). */
	distanceFactor: 1,
	/** Combo multiplier increment per near-miss. */
	comboStep: .5,
	/** Starting / minimum combo multiplier. */
	baseCombo: 1,
	/** Maximum combo multiplier. */
	maxCombo: 10,
	/** Seconds a combo survives without a fresh near-miss before resetting. */
	comboTimeout: 5,
	/**
	* Lateral gap (centre-to-centre) below which a pass counts as a near-miss.
	* Must exceed the summed collision half-widths (2.2) or nothing would ever be a
	* near-miss without also colliding.
	*
	* LEVER 1 (fix/near-miss-frequency-tuning): was 6.5 — a ±6.5 (13-unit) band over
	* the player's ~15.8-unit reachable space, so ~82% of passes triggered one and
	* near-misses felt constant/meaningless. 4.0 (±4.0 = 8-unit band ≈ HALF the
	* prior qualifying width) means a near-miss is now a GENUINELY close pass.
	* Shared with the graze gradient (grazeMultiplier) — grazeInner is co-adjusted
	* below — and with the OPP-07b perk economy (fewer near-misses → see PR note).
	*/
	nearMissLateral: 4,
	/** Combo weight for threading a MOVER (a lane-changing obstacle) — threading a
	*  moving target is harder, so it pays more than a static near-miss. */
	moverNearMissWeight: 2,
	/**
	* GRAZE GRADIENT (OPP-14, Psyvariar model): within the binary near-miss window
	* (nearMissLateral, now 4.0, is the OUTER bound), the reward scales with how
	* close the pass was. grazeMultiplier(gap) = 1.0 at the outer edge, ramping
	* linearly up to grazeMax as the gap shrinks to grazeInner (capped at grazeMax
	* below it — no runaway). It MULTIPLIES the existing combo weight (mover/drift
	* bonuses still apply).
	*
	* LEVER 1 co-adjust: grazeInner was 2.0. With the outer bound now 4.0 the ramp
	* band would be only 4.0-2.0 = 2.0 wide; but more importantly grazeInner MUST be
	* >= the 2.2 collision boundary (VEHICLE.halfWidth 1.1 + TRAFFIC.halfWidth 1.1),
	* or grazeMax is UNREACHABLE — at 2.0 the player would have to pass within 2.0
	* units to hit the cap, which is inside the 2.2 crash band (= crash). So
	* grazeInner is raised to 2.3, JUST above the collision boundary: grazeMax is
	* now earned in the thin paint-shave sliver gap ∈ [2.2, 2.3) (a non-crash pass),
	* over a 4.0-2.3 = 1.7-wide ramp. (NOTE: an earlier suggestion of 1.4 would have
	* been WRONG — 1.4 < 2.2 leaves grazeMax permanently unreachable.) */
	grazeInner: 2.3,
	grazeMax: 2.5
};
/**
* Obstacle BEHAVIOR types. Erasable const-object (same style as Phase /
* PowerupKind). The traffic pool is a single recycled pool whose slots each
* carry a `kind`; per-type logic lives in Traffic/Scoring, never a forked pool.
*/
const ObstacleKind = {
	/** Holds its lane — the classic obstacle. */
	Static: "static",
	/** Drifts laterally (sine sway) — you must read its path. */
	Mover: "mover",
	/** Full-width barrier with one passable opening — steer to the gap. */
	Gate: "gate",
	/** Beneficial boost-strip — hit it on purpose for a speed + score burst. */
	Ramp: "ramp"
};
/**
* Obstacle colours, COLOUR-CODED BY INTENT (consistent with powerups): warm
* hues = THREAT, green = BENEFICIAL. Static is the classic orange; movers run a
* hotter red so a moving threat reads as more urgent; gate bars are orange (the
* gap is the safe cue); the ramp is spring-green like a "go" signal.
*/
const OBSTACLE_COLORS = {
	static: PALETTE.accent,
	mover: 0xff2d55,
	gate: PALETTE.accent,
	ramp: 65439
};
/** Per-kind obstacle configuration (single source of truth for spawn mix). */
const OBSTACLE_DEFS = {
	static: {
		id: ObstacleKind.Static,
		displayName: "Static",
		color: OBSTACLE_COLORS.static,
		threat: true,
		startDistance: 0,
		weightBase: 6,
		weightPerUnit: 0,
		weightMax: 6
	},
	mover: {
		id: ObstacleKind.Mover,
		displayName: "Mover",
		color: OBSTACLE_COLORS.mover,
		threat: true,
		startDistance: 0,
		weightBase: 2,
		weightPerUnit: 8e-4,
		weightMax: 6
	},
	gate: {
		id: ObstacleKind.Gate,
		displayName: "Gate",
		color: OBSTACLE_COLORS.gate,
		threat: true,
		startDistance: 1500,
		weightBase: 1.5,
		weightPerUnit: 6e-4,
		weightMax: 4
	},
	ramp: {
		id: ObstacleKind.Ramp,
		displayName: "Ramp",
		color: OBSTACLE_COLORS.ramp,
		threat: false,
		startDistance: 1e3,
		weightBase: 1,
		weightPerUnit: 25e-5,
		weightMax: 2
	}
};
/** Stable kind ordering (weighted-pick iteration + renderer dispatch). */
const OBSTACLE_ORDER = [
	ObstacleKind.Static,
	ObstacleKind.Mover,
	ObstacleKind.Gate,
	ObstacleKind.Ramp
];
/** GATE (barrier-with-opening) tuning. */
const GATE = {
	/** Half-width (world units) of the passable opening — must clear the car
	*  (VEHICLE.halfWidth 1.1) with margin. Randomised per gate in this range. */
	openingHalfWidthMin: 2.6,
	openingHalfWidthMax: 3.6,
	/** Forward half-thickness of the barrier band (collision + render depth). */
	halfLength: 1.4
};
/**
* MP SHARED-COURSE spawning (2P race only). In a live race both cars must meet the
* IDENTICAL obstacle/powerup field, so MP replaces the path-dependent spawner
* (timer + spawn-ahead-of-this-car) with a POSITION-DETERMINISTIC one: the field is a
* pure function of (seed, distance band) via hashNoise, so any car at distance D sees
* the same thing regardless of speed/path. Single-player (classic/slalom) is UNTOUCHED
* — this is a separate code path gated on state.mpRace. Obstacles are STATIONARY in MP
* (movers-with-drift would need a shared frame clock — a follow-up); the kind mix still
* uses the per-distance weights so the course still ramps. Density here is MP's own
* (it intentionally does NOT reproduce classic's tuned time-based curve).
*/
const MP_SPAWN = {
	/** Distance band width (world units). One obstacle slot per band, spawned-or-not. */
	bandWidth: 90,
	/** Powerups are rarer → a wider band. */
	powerupBandWidth: 220,
	/** Per-band spawn probability for traffic: ramps with distance for difficulty. */
	spawnProbBase: .62,
	spawnProbRamp: 6e-5,
	spawnProbMax: .9,
	/** Per-band spawn probability for powerups (flat — they're an occasional reward). */
	powerupSpawnProb: .5,
	/** Clear opening (world units) at the very start so the race doesn't begin on top
	*  of an obstacle (mirrors classic's spawn-ahead grace). */
	startGrace: 420
};
/**
* DAILY SLALOM mode tuning (Daily Slalom PR 1 — mode skeleton). The slalom is an
* endless gates-only course at a CONSTANT speed (no distance ramp), so its feel
* is set by two numbers: the fixed speed and the gate spacing. Reuses the GATE
* opening width/position randomisation for the course itself.
*/
const SLALOM = {
	/** Fixed forward speed (world units/s). A touch under the classic baseSpeedCap
	*  (70) so the course is brisk but readable; it never ramps. Tunable by feel. */
	constantSpeed: 64,
	/** Distance between consecutive gates (world units). The spawn cadence is
	*  DERIVED as gateSpacing / constantSpeed (≈ 1 gate/second at the values above),
	*  so the spatial spacing stays fixed regardless of the timestep. Tunable. */
	gateSpacing: 64,
	/** Lives (Daily Slalom PR 3): a gate-WALL miss costs one; the run ends only on
	*  the last. The "nursing a terrified streak" tension. */
	lives: 3
};
/**
* DAILY SLALOM scoring (Daily Slalom PR 2). Per gate threaded:
*   gatePoints = base × accuracyBonus × cleanMultiplier
* where accuracyBonus = 1 + accuracyMaxBonus × centeredness (1.0 at the opening
* edge → 1+accuracyMaxBonus dead-centre), and cleanMultiplier climbs by cleanStep
* per consecutive clean gate (capped at cleanMax) and RESETS to cleanStart on a
* miss. Clean-survival is the dominant (multiplicative) term — the reason to keep
* a streak alive. The final daily score is the sum of gatePoints. No magic numbers.
*/
const DAILY_SCORING = {
	/** Flat per-gate floor — the endurance points you bank for simply surviving. */
	base: 100,
	/** Max accuracy bonus: a dead-centre thread scores (1 + this)× a scrape. */
	accuracyMaxBonus: 1,
	/** cleanMultiplier starts here (first clean gate scores at this). */
	cleanStart: 1,
	/** Increment to cleanMultiplier per consecutive clean gate. */
	cleanStep: 1,
	/** Cap on cleanMultiplier — a long clean streak tops out here. */
	cleanMax: 8,
	/** A streak MILESTONE is crossed each time cleanMultiplier passes a multiple of
	*  this (e.g. ×4 and ×8 at step 1 / cap 8) — the rare, earned escalation point.
	*  A scoring-state fact (the pure layer flags the crossing); the feedback layer
	*  reacts with SLALOM_FX intensities. */
	milestoneStep: 4
};
/** RAMP (beneficial boost-strip) tuning. */
const RAMP = {
	/** Contact box half-extents (lateral, forward) — generous so it's easy to hit
	*  on purpose. */
	halfWidth: 2.4,
	halfLength: 3.2,
	/** Flat score burst granted on contact (added once per ramp). */
	scoreBurst: 250,
	/** Seconds the over-cap speed boost stays live after a ramp (see
	*  VEHICLE.boostBonus). */
	boostDuration: 2
};
/**
* Collectible powerups. The four pickup kinds (erasable const-object, not a TS
* enum — same style as Phase). Each has a config entry in `POWERUP_DEFS` below.
*/
const PowerupKind = {
	Shield: "shield",
	SlowMo: "slowmo",
	ScoreBoost: "scoreBoost",
	Magnet: "magnet"
};
/**
* Signature pickup colours. CLAUDE.md's named palette carries only two neons
* (magenta + cyan); we add neon green to fill out the set. Three distinct hues
* cover four pickups — slow-mo and magnet share green (distinguished by SHAPE:
* octahedron vs horseshoe). All read as GOOD — the orange accent (#ff6600)
* stays reserved for THREATS, never used on a pickup.
*/
const POWERUP_COLORS = {
	shield: PALETTE.cyan,
	slowmo: 3800852,
	scoreBoost: PALETTE.magenta,
	magnet: 3800852
};
/** Per-kind powerup configuration (the single source of truth for behaviour). */
const POWERUP_DEFS = {
	shield: {
		id: PowerupKind.Shield,
		displayName: "Shield",
		color: POWERUP_COLORS.shield,
		shape: "ring",
		glyph: "⛨",
		duration: 0,
		spawnWeight: 1,
		scoreMultiplier: 1,
		timeScale: 1
	},
	slowmo: {
		id: PowerupKind.SlowMo,
		displayName: "Slow-Mo",
		color: POWERUP_COLORS.slowmo,
		shape: "diamond",
		glyph: "◇",
		duration: 3.5,
		spawnWeight: 2,
		scoreMultiplier: 1,
		timeScale: .5
	},
	scoreBoost: {
		id: PowerupKind.ScoreBoost,
		displayName: "Score x2",
		color: POWERUP_COLORS.scoreBoost,
		shape: "chevron",
		glyph: "×2",
		duration: 8,
		spawnWeight: 3,
		scoreMultiplier: 2,
		timeScale: 1
	},
	magnet: {
		id: PowerupKind.Magnet,
		displayName: "Magnet",
		color: POWERUP_COLORS.magnet,
		shape: "horseshoe",
		glyph: "∪",
		duration: 6,
		spawnWeight: 3,
		scoreMultiplier: 1,
		timeScale: 1
	}
};
/** Stable kind ordering (HUD chip order + weighted-pick iteration). */
const POWERUP_ORDER = [
	PowerupKind.Shield,
	PowerupKind.SlowMo,
	PowerupKind.ScoreBoost,
	PowerupKind.Magnet
];
/** Powerup spawning + recycled-pickup-pool tuning (mirrors TRAFFIC's pattern). */
const POWERUPS = {
	/** Maximum simultaneous pickups (fixed pool size — never grows). */
	poolSize: 8,
	/** Distance ahead of the player at which pickups spawn. */
	spawnAhead: 420,
	/** Distance behind the player at which uncollected pickups are culled. */
	cullBehind: 30,
	/** Seconds between spawns at the start of a run (much rarer than traffic).
	*  Slightly more available than before (was 5.5) — powerups are the pressure
	*  valve for the steeper difficulty curve, so the harder game stays fair. */
	baseSpawnInterval: 5,
	/** Lowest spawn interval as difficulty ramps (was 3.0) — the dense, fast late
	*  game is where the player most needs a shield / slow-mo. */
	minSpawnInterval: 2.5,
	/** Grace distance before the cadence tightens (shared feel with traffic). */
	rampStartDistance: 850,
	/** How much the interval shrinks per world-unit travelled past the grace.
	*  Steepened (was 0.0002) to track the steeper traffic ramp. */
	spawnRampPerUnit: 35e-5,
	/** Fraction of the road half-width a pickup may sit from centre. */
	lateralSpread: .8,
	/** Pickup collection box half-extents — generous so pickups are inviting. */
	halfWidth: 1.6,
	halfLength: 1.8,
	/** SHIELD: invulnerability window (s) after a shield absorbs a crash, so the
	*  car can clear the very obstacle it just survived instead of re-colliding. */
	shieldInvuln: 1.2,
	/** SLOW-MO: most charges the player can BANK at once. Collecting a slow-mo
	*  pickup adds one (capped here); the DEPLOY control spends one on demand. */
	slowMoMaxCharges: 3,
	/** MAGNET: forward range (world units) within which pickups are pulled in. */
	magnetRange: 80,
	/** MAGNET: per-second easing factor pulling a pickup toward the player. */
	magnetPull: 4,
	/** Salt XORed into the run seed for the pickups' OWN rng stream, so adding
	*  powerups never perturbs the (shared-seed) traffic sequence. */
	rngSalt: 0x5bf03635
};
PALETTE.cyan;
PALETTE.magenta;
VEHICLE.halfWidth * 2, VEHICLE.halfLength * 2;
/**
* The signature synthwave "retrosun": a vertical colour gradient (warm hot top
* → deep-purple base) overlaid with horizontal scanline bands that thin and
* tighten toward the bottom — a sunset, not a flat striped disc. Rendered as a
* CanvasTexture on a single background plane (no extra post-processing pass);
* see rendering/Environment.ts. Every value here is tunable.
*/
const SUN = {
	/**
	* Plane half-extent / disc radius (world units). Reduced (was 220) as part of
	* the readability pass: a smaller disc, raised well above the horizon (see
	* `y`), keeps the sun's bright banded body out of the road's vanishing point /
	* obstacle spawn zone so the playfield wins the contrast war. Tune with `y`.
	*/
	radius: 150,
	/**
	* Vertical position of the sun centre (world units). Raised (was 120) so the
	* whole disc — including its bright lower bands — sits ABOVE the horizon line
	* (~y 9.5 at the backdrop). At radius 150 / y 250 the disc's bottom edge lands
	* roughly a sixth of the screen above the horizon, leaving dark sky at the
	* vanishing point where obstacles first appear. Raise/lower to frame on device.
	*/
	y: 250,
	/** Square CanvasTexture resolution in pixels. */
	textureSize: 384,
	/**
	* Vertical gradient stops, top (at: 0) → bottom (at: 1), as CSS colour
	* strings drawn into a 2D linear gradient. A hot warm core blends down
	* through orange and hot pink to magenta, ending in the deep purple that
	* meets the night sky at the base.
	*/
	gradient: [
		{
			at: 0,
			color: "#ffd24a"
		},
		{
			at: .3,
			color: "#ff7a18"
		},
		{
			at: .58,
			color: "#ff2d95"
		},
		{
			at: .82,
			color: "#ff00ff"
		},
		{
			at: 1,
			color: "#1a0033"
		}
	],
	/** Number of horizontal scanline bands carved from the disc. */
	bandCount: 12,
	/**
	* Fraction of the disc height (from the top) where banding begins — bands
	* only cut the lower portion so the warm upper core stays a solid glow.
	*/
	bandStartFraction: .4,
	/**
	* Thinning-curve exponent (> 1). Higher bunches the bands harder toward the
	* bottom: wide gaps near the top, tight scanlines down at the horizon.
	*/
	bandThinningCurve: 2.6,
	/** Each band's carved thickness as a fraction of its local gap to the next. */
	bandThicknessRatio: .5,
	/** Minimum visible band thickness (canvas px) — thinner bands are skipped. */
	bandMinThickness: .25,
	/** Background render order (drawn before all gameplay geometry). */
	renderOrder: -1,
	/**
	* Phase 3 — slow downward drift of the scanlines, in band-spacings per
	* second. Set to 0 to disable motion entirely (and all per-frame texture
	* work). Subtle by design; tune during playtest.
	*/
	scrollSpeed: .03,
	/**
	* Repaint rate (Hz) for the drifting scanlines. The phase advances on real
	* time every frame, but the canvas is only re-rasterised + re-uploaded this
	* often — the drift is slow enough that ~20 Hz is visually identical to 60
	* Hz while cutting the per-frame GPU texture upload to a third (mobile is a
	* hard requirement). Ignored when scrollSpeed is 0.
	*/
	scrollRepaintHz: 20
};
const BIOMES = [
	{
		id: "sunset",
		displayName: "Sunset",
		gradient: SUN.gradient,
		gridLine: PALETTE.cyan,
		fog: PALETTE.deepPurple,
		mountain: PALETTE.cyan,
		starIntensity: 0,
		accent: 0xff66ff,
		audioTone: .7
	},
	{
		id: "midnight",
		displayName: "Midnight",
		gradient: [
			{
				at: 0,
				color: "#9fb6ff"
			},
			{
				at: .3,
				color: "#5566cc"
			},
			{
				at: .58,
				color: "#3a3a8a"
			},
			{
				at: .82,
				color: "#241a5a"
			},
			{
				at: 1,
				color: "#03001a"
			}
		],
		gridLine: 2846719,
		fog: 327706,
		mountain: 3827404,
		starIntensity: 1,
		accent: 6719743,
		audioTone: .15
	},
	{
		id: "toxic",
		displayName: "Toxic",
		gradient: [
			{
				at: 0,
				color: "#eaff8a"
			},
			{
				at: .3,
				color: "#9bff3a"
			},
			{
				at: .58,
				color: "#22e07a"
			},
			{
				at: .82,
				color: "#0a9f55"
			},
			{
				at: 1,
				color: "#02180a"
			}
		],
		gridLine: 65416,
		fog: 268812,
		mountain: 3407769,
		starIntensity: .35,
		accent: 8978278,
		audioTone: .5
	},
	{
		id: "dawn",
		displayName: "Dawn",
		gradient: [
			{
				at: 0,
				color: "#fff0c0"
			},
			{
				at: .3,
				color: "#ffb86b"
			},
			{
				at: .58,
				color: "#ff8aa6"
			},
			{
				at: .82,
				color: "#ff5e9c"
			},
			{
				at: 1,
				color: "#2a0a2a"
			}
		],
		gridLine: 0xffac66,
		fog: 2755108,
		mountain: 0xff99cc,
		starIntensity: .1,
		accent: 0xffaa88,
		audioTone: .85
	}
];
/** Biome cycling cadence + transition tuning. */
const BIOME_CYCLE = {
	/** World-units each biome holds before the set advances (then it cycles). */
	span: 2600,
	/** Fraction of a span (at its end) spent smoothly blending into the next
	*  biome — the make-or-break feel detail. 0.27 ≈ a ~700-unit blend zone. */
	transitionFraction: .27,
	/** Rendering throttle: re-apply the blended palette only once `blend` advances
	*  by at least this much, so the sun-texture repaint during a transition fires
	*  ~1/this times instead of every frame (mobile GPU headroom). The grid/fog
	*  recolour is cheap; idle frames (no transition) do nothing at all. */
	repaintBlendStep: .02,
	/** How strongly the traffic picks up the biome accent: 0 = none (pure intent
	*  colours), 1 = full accent. Kept LOW so threats stay clearly orange/red and
	*  ramps clearly green — a faint biome cast, not a recolour. */
	accentTintStrength: .18
};
SUN.gradient, PALETTE.cyan, PALETTE.deepPurple, PALETTE.cyan;
const MILESTONES = [
	{
		id: "m1000",
		distance: 1e3,
		label: "1000m — +1000!",
		reward: {
			kind: "score",
			amount: 1e3
		}
	},
	{
		id: "m2000",
		distance: 2e3,
		label: "2000m — +2000!",
		reward: {
			kind: "score",
			amount: 2e3
		}
	},
	{
		id: "m3000",
		distance: 3e3,
		label: "3000m — +3000!",
		reward: {
			kind: "score",
			amount: 3e3
		}
	},
	{
		id: "m4000",
		distance: 4e3,
		label: "4000m — +4000!",
		reward: {
			kind: "score",
			amount: 4e3
		}
	},
	{
		id: "m5000",
		distance: 5e3,
		label: "5000m — LEGEND",
		reward: {
			kind: "score",
			amount: 5e3
		}
	},
	{
		id: "m7500",
		distance: 7500,
		label: "7500m — +7500!",
		reward: {
			kind: "score",
			amount: 7500
		}
	},
	{
		id: "m10000",
		distance: 1e4,
		label: "10,000m — +10,000!",
		reward: {
			kind: "score",
			amount: 1e4
		}
	}
];
const OBJECTIVES = [
	{
		id: "nearMiss",
		label: "Thread 5 near-misses",
		target: 5,
		inDaily: false
	},
	{
		id: "collect",
		label: "Collect 3 powerups",
		target: 3,
		inDaily: true
	},
	{
		id: "ramp",
		label: "Ride 2 ramps",
		target: 2,
		inDaily: false
	}
];
/**
* MP-RACE crash rule (MP-1 PR3). In a live 2P race a crash SLOWS you down instead of
* ending the run — so a crashed player keeps driving + producing intents (the
* lockstep never starves) and both cars stay live. DETERMINISTIC + sim-level (gated
* to mpRace), so both peers compute the identical slowed trajectory from the same
* inputs. MP-only — single-player crash behaviour (classic single-death, slalom
* 3-lives) is unchanged. Playtest-tunable.
*/
const MP_CRASH = {
	/** Forward speed (world units/s) the car drops to on a crash; normal acceleration
	*  then recovers it. Low = a real penalty, but the car keeps moving. */
	crashSpeed: 18,
	/** Invulnerability window (s) granted on a crash so the car clears the obstacle it
	*  hit without instantly re-crashing (mirrors the shield/slalom i-frames). */
	invuln: .9
};
/** Bot behaviour constants shared across difficulties. */
const BOT = {
	/** Salt XORed into the run seed for the bot's OWN mistake-rng stream, so the bot's
	*  randomness never touches (or is touched by) the sim's seeded draws. */
	rngSalt: 0x70c0ffee,
	/** Lateral clearance the bot aims for past an obstacle centre: the collision
	*  half-widths (VEHICLE 1.1 + TRAFFIC 1.1) plus a small safety margin. */
	clearance: VEHICLE.halfWidth + TRAFFIC.halfWidth + .6,
	/** Candidate lateral offsets (from road centre, world units) the bot considers
	*  when picking a clear lane. Within ±ROAD.halfWidth(9). */
	laneCandidates: [
		-6,
		-3,
		0,
		3,
		6
	],
	/** A mistake holds a wrong/zero steer for this long (s) before re-deciding, so an
	*  error reads as a beat of hesitation, not a 1-frame flicker. */
	mistakeHoldSeconds: .35
};
/** Default RNG seed when none is supplied (keeps runs reproducible in tests). */
const DEFAULT_SEED = 0x9e3779b9;
/** Fallback handling: identical to base on every axis (the pre-stats behaviour).
*  Used for any car with no `handling` block or an unknown id — never crashes. */
const BASE_HANDLING = {
	speedCap: 1,
	lateralAccel: 1,
	lateralFriction: 1
};
/** Neutral scoring: identical to base behaviour on both axes. Used for any car
*  with no `scoring` block or an unknown id — Pulse and the fallback are 1 / 1. */
const BASE_SCORING = {
	buildMul: 1,
	windowMul: 1
};
/** Neutral slow-mo: the uniform PR1 baseline (cap 3, half-speed). Used for Pulse,
*  any car with no `slowMo` block, and the unknown-id fallback — so the pure sim
*  always gets a complete, finite profile and behaves exactly as PR1 did. */
const BASE_SLOWMO = {
	cap: POWERUPS.slowMoMaxCharges,
	timeScale: POWERUP_DEFS.slowmo.timeScale
};
const CARS = [
	{
		id: "pulse",
		displayName: "Pulse",
		tagline: "Balanced — no weakness, no edge.",
		scoringTagline: "Combo scores by the book.",
		scoring: {
			buildMul: 1,
			windowMul: 1
		},
		slowMoTagline: "Slow-mo by the book.",
		slowMo: {
			cap: 3,
			timeScale: .5
		},
		cosmetic: {
			body: 677216,
			glow: 65535,
			accent: 0xff00ff
		},
		handling: {
			speedCap: 1,
			lateralAccel: 1,
			lateralFriction: 1
		},
		shape: {
			lengthMul: 1,
			widthMul: 1,
			heightMul: 1,
			noseFraction: .66,
			cabinLengthFraction: .42,
			cabinHeightFraction: .5,
			cabinRearOffset: .18,
			wheelRadiusMul: 1
		}
	},
	{
		id: "vapor",
		displayName: "Vapor",
		tagline: "Razor grip, low top speed.",
		scoringTagline: "Patient combo, forgiving window.",
		scoring: {
			buildMul: .85,
			windowMul: 1.25
		},
		slowMoTagline: "Planted — banks deep, strong slow.",
		slowMo: {
			cap: 4,
			timeScale: .4
		},
		cosmetic: {
			body: 7215712,
			glow: 0xff00ff,
			accent: 65535
		},
		handling: {
			speedCap: .84,
			lateralAccel: 1.4,
			lateralFriction: .43
		},
		shape: {
			lengthMul: .95,
			widthMul: 1.15,
			heightMul: .82,
			noseFraction: .82,
			cabinLengthFraction: .46,
			cabinHeightFraction: .44,
			cabinRearOffset: .1,
			wheelRadiusMul: 1.15
		}
	},
	{
		id: "ember",
		displayName: "Ember",
		tagline: "Fast and loose — hard to place.",
		scoringTagline: "Aggressive combo, short fuse.",
		scoring: {
			buildMul: 1.2,
			windowMul: .8
		},
		slowMoTagline: "Loose & fast — light on slow-mo.",
		slowMo: {
			cap: 2,
			timeScale: .6
		},
		cosmetic: {
			body: 7221768,
			glow: 0xff6600,
			accent: 0xff00ff
		},
		handling: {
			speedCap: 1.28,
			lateralAccel: .78,
			lateralFriction: 1.35
		},
		shape: {
			lengthMul: 1.18,
			widthMul: .92,
			heightMul: .82,
			noseFraction: .5,
			cabinLengthFraction: .36,
			cabinHeightFraction: .46,
			cabinRearOffset: .3,
			wheelRadiusMul: .95
		}
	},
	{
		id: "ghost",
		displayName: "Ghost",
		tagline: "Loosest tail — slides through gaps.",
		scoringTagline: "Combo builds fast, fades fast.",
		scoring: {
			buildMul: 1.25,
			windowMul: .75
		},
		slowMoTagline: "Agile tail — shallow, mild slow-mo.",
		slowMo: {
			cap: 2,
			timeScale: .65
		},
		cosmetic: {
			body: 4612206,
			glow: 0xffffff,
			accent: 65535
		},
		handling: {
			speedCap: .92,
			lateralAccel: .92,
			lateralFriction: 1.98
		},
		shape: {
			lengthMul: .82,
			widthMul: .95,
			heightMul: 1.08,
			noseFraction: .7,
			cabinLengthFraction: .48,
			cabinHeightFraction: .62,
			cabinRearOffset: .05,
			wheelRadiusMul: 1.18
		}
	},
	{
		id: "nova",
		displayName: "Nova",
		tagline: "All top speed, no grip.",
		scoringTagline: "Boom or bust — feed it or lose it.",
		scoring: {
			buildMul: 1.3,
			windowMul: .7
		},
		slowMoTagline: "Straight-line speed — modest slow-mo.",
		slowMo: {
			cap: 2,
			timeScale: .55
		},
		cosmetic: {
			body: 2109054,
			glow: 5073919,
			accent: 65535
		},
		handling: {
			speedCap: 1.38,
			lateralAccel: .6,
			lateralFriction: 1.23
		},
		shape: {
			lengthMul: 1.3,
			widthMul: .86,
			heightMul: .72,
			noseFraction: .4,
			cabinLengthFraction: .3,
			cabinHeightFraction: .42,
			cabinRearOffset: .34,
			wheelRadiusMul: .92
		}
	},
	{
		id: "onyx",
		displayName: "Onyx",
		tagline: "Surgical grip. Pins any gap.",
		scoringTagline: "Slow to build, hard to lose.",
		scoring: {
			buildMul: .8,
			windowMul: 1.35
		},
		slowMoTagline: "Stiff tail — banks the deepest, strongest slow.",
		slowMo: {
			cap: 4,
			timeScale: .35
		},
		cosmetic: {
			body: 4857712,
			glow: 0xb84dff,
			accent: 65450
		},
		handling: {
			speedCap: .82,
			lateralAccel: 1.62,
			lateralFriction: .33
		},
		shape: {
			lengthMul: .9,
			widthMul: 1.22,
			heightMul: .76,
			noseFraction: .9,
			cabinLengthFraction: .5,
			cabinHeightFraction: .42,
			cabinRearOffset: .08,
			wheelRadiusMul: 1.2
		}
	},
	{
		id: "slipstream",
		displayName: "Slipstream",
		tagline: "Fast and slidey — rally power-slides.",
		scoringTagline: "Rally rhythm — keep it flowing.",
		scoring: {
			buildMul: 1.15,
			windowMul: .85
		},
		slowMoTagline: "Most agile — barely banks slow-mo.",
		slowMo: {
			cap: 1,
			timeScale: .7
		},
		cosmetic: {
			body: 3956234,
			glow: 0xaaff00,
			accent: 0xff0066
		},
		handling: {
			speedCap: 1.16,
			lateralAccel: .86,
			lateralFriction: 2.02
		},
		shape: {
			lengthMul: 1.08,
			widthMul: 1.06,
			heightMul: 1.08,
			noseFraction: .64,
			cabinLengthFraction: .44,
			cabinHeightFraction: .58,
			cabinRearOffset: .16,
			wheelRadiusMul: 1.12
		}
	}
];
CARS[0].id;
CARS[0].id;
// ../../tmp/open-tas-ext-batch31/neon-drift/src/utils/detmath.ts
/**
* DETERMINISTIC math (MP fix PR-B) — bit-identical across JS engines.
*
* The cross-engine 2P desync came from `Math.sin/exp/pow`: ECMAScript leaves those
* implementation-approximated, so V8 (Chrome) and JavaScriptCore (Safari) return
* sub-ULP-different results → a float-gated spawn/collision flips one frame apart →
* the lockstep sims diverge. These replacements use ONLY IEEE-754-mandated ops
* (+ − × ÷, `Math.abs/round/floor`, comparisons), which are correctly-rounded and
* IDENTICAL across conforming engines — so the sim becomes bit-identical cross-engine.
*
* THE TRAP these avoid: the tables/coefficients are baked LITERALS (or derived from
* basic ops). Nothing here calls `Math.sin/exp/pow` at load time — doing so would bake
* an engine-specific value and reintroduce the divergence.
*
* Accuracy is "good enough + CONSISTENT" (both peers run the same approximation, so
* consistency matters, not matching the old Math.* exactly). The values intentionally
* differ slightly from Math.* — the sim math is versioned (see SIM_MATH_VERSION).
*/
const TWO_PI = 6.283185307179586;
const SIN_B = 1.2732395447351628;
const SIN_C = -.4052847345693511;
const LOG2E = 1.4426950408889634;
const E = 2.718281828459045;
/**
* Deterministic sine, ~0.18% max error. Range-reduce to [−π, π] with `Math.round`
* (exactly specified → deterministic), then the "Nick/Bhaskara" parabola + one
* refinement pass — all basic ops.
*/
function detSin(x) {
	const r = x - Math.round(x / TWO_PI) * TWO_PI;
	let y = SIN_B * r + SIN_C * r * Math.abs(r);
	y = .225 * (y * Math.abs(y) - y) + y;
	return y;
}
/** Deterministic log2(x) for x>0: normalize the exponent (×0.5/×2 are EXACT — no
*  rounding), then an atanh series on the [1,2) mantissa. */
function detLog2(x) {
	let e = 0;
	while (x >= 2) {
		x *= .5;
		e++;
	}
	while (x < 1) {
		x *= 2;
		e--;
	}
	const t = (x - 1) / (x + 1);
	const t2 = t * t;
	const series = t * (1 + t2 * (1 / 3 + t2 * (.2 + t2 * (1 / 7))));
	return e + 2 * LOG2E * series;
}
/** Deterministic 2^y: split into integer (exact ×2/×0.5 scaling) + a minimax poly
*  for the [0,1) fraction. */
function detExp2(y) {
	if (y <= -1075) return 0;
	if (y >= 1024) return 1e400;
	const i = Math.floor(y);
	const f = y - i;
	const p = 1 + f * (.6931471805599453 + f * (.2402265069591007 + f * (.0555041086648216 + f * (.0096181291076286 + f * .0013333558146429))));
	let scale = 1;
	if (i >= 0) for (let k = 0; k < i; k++) scale *= 2;
	else for (let k = 0; k < -i; k++) scale *= .5;
	return p * scale;
}
/** Deterministic base^exp (base>0) via 2^(exp·log2(base)). */
function detPow(base, exp) {
	if (base <= 0) return 0;
	return detExp2(exp * detLog2(base));
}
/** Deterministic e^x. */
function detExp(x) {
	return detPow(E, x);
}
// ../../tmp/open-tas-ext-batch31/neon-drift/src/utils/math.ts
/**
* Pure math helpers. No dependencies, fully Node-testable.
*/
/** Clamp `value` into the inclusive range [min, max]. */
function clamp(value, min, max) {
	if (value < min) return min;
	if (value > max) return max;
	return value;
}
/** Linear interpolation between `a` and `b` by factor `t` (unclamped). */
function lerp(a, b, t) {
	return a + (b - a) * t;
}
/**
* Frame-rate-independent exponential decay toward 0. Returns the fraction of a
* quantity that REMAINS after `dt` seconds, given that `retainedPerSecond` of
* it would remain after one full second. Used for weighty steering friction.
*/
function decay(retainedPerSecond, dt) {
	return detPow(retainedPerSecond, dt);
}
/**
* 1-D axis-aligned overlap test between two centred intervals. Returns true if
* the intervals [a - aHalf, a + aHalf] and [b - bHalf, b + bHalf] overlap.
*/
function intervalsOverlap(a, aHalf, b, bHalf) {
	return Math.abs(a - b) < aHalf + bHalf;
}
/**
* 2-D axis-aligned bounding-box overlap in (lateral, forward) space. Each box
* is a centre plus half-extents. Pure — used for collision detection.
*/
function aabbOverlap(lateralA, forwardA, halfWidthA, halfLengthA, lateralB, forwardB, halfWidthB, halfLengthB) {
	return intervalsOverlap(lateralA, halfWidthA, lateralB, halfWidthB) && intervalsOverlap(forwardA, halfLengthA, forwardB, halfLengthB);
}
// ../../tmp/open-tas-ext-batch31/neon-drift/src/game/Vehicle.ts
/**
* Player vehicle physics. PURE — no three, no DOM. Mutates its state in place
* (the game update owns the only mutation path; renderers only read). Free
* lateral movement with acceleration + friction so steering feels weighty.
* Forward speed auto-accelerates toward a cap that rises with distance.
*/
function createVehicleState() {
	return {
		lateral: 0,
		lateralVel: 0,
		speed: VEHICLE.startSpeed,
		boostTimer: 0
	};
}
/**
* The forward speed cap for a given distance travelled. Rises from baseSpeedCap
* toward maxSpeedCap on an exponential-approach curve (never quite reaching it).
*/
function speedCap(distance) {
	const t = 1 - detExp(-distance / VEHICLE.speedCapRampDistance);
	return VEHICLE.baseSpeedCap + (VEHICLE.maxSpeedCap - VEHICLE.baseSpeedCap) * t;
}
/**
* Advance the vehicle by `dt` seconds under the given intent and distance.
* Per-car `handling` multipliers scale the base tuning (see CarHandling); pass
* BASE_HANDLING for stock behaviour. Mutates and returns `state`.
*/
function updateVehicle(state, intent, distance, roadCenter, handling, dt, slalom = false) {
	const baseCap = speedCap(distance) * handling.speedCap;
	const cap = state.boostTimer > 0 ? baseCap + VEHICLE.boostBonus : baseCap;
	state.speed = slalom ? SLALOM.constantSpeed : clamp(state.speed + VEHICLE.acceleration * dt, 0, cap);
	if (state.boostTimer > 0) state.boostTimer = Math.max(0, state.boostTimer - dt);
	state.lateralVel += intent.steer * VEHICLE.lateralAccel * handling.lateralAccel * dt;
	const retained = clamp(VEHICLE.lateralFriction * handling.lateralFriction, 0, VEHICLE.maxRetainedFriction);
	state.lateralVel *= decay(retained, dt);
	state.lateral += state.lateralVel * dt;
	const maxLat = roadCenter + ROAD.halfWidth;
	const minLat = roadCenter - ROAD.halfWidth;
	if (state.lateral > maxLat) {
		state.lateral = maxLat;
		if (state.lateralVel > 0) state.lateralVel = 0;
	} else if (state.lateral < minLat) {
		state.lateral = minLat;
		if (state.lateralVel < 0) state.lateralVel = 0;
	}
	return state;
}
// ../../tmp/open-tas-ext-batch31/neon-drift/src/game/Road.ts
/**
* Endless road as a RECYCLED POOL of fixed-length segments. PURE — no three.
*
* A fixed window of segments is kept around the player: `segmentsAhead` in front
* plus `segmentsBehind` behind. As the player advances, any segment that falls
* behind the window is recycled in place (its object is reused) to become the
* next segment ahead — the pool never grows and nothing is allocated per frame.
*
* Each segment's lateral curve offset is a deterministic function of (seed,
* index), so a given seed always reproduces exactly the same road regardless of
* how the player drives it.
*/
/** Pool capacity: the full window plus the player's current segment. */
function poolSize() {
	return ROAD.segmentsAhead + ROAD.segmentsBehind + 1;
}
/**
* Deterministic, smooth curve offset for a segment index under a given seed.
* A low-frequency sine gives sweeping bends; the seed sets the phase so different
* seeds produce different — but per-seed reproducible — roads.
*/
function curveFor(seed, index) {
	const phase = hashNoise(seed, 0) * Math.PI;
	return detSin(index * ROAD.curveFrequency + phase) * ROAD.curveAmplitude;
}
/**
* The lateral centre of the road at an arbitrary forward `distance`. Same curve
* as `curveFor` but evaluated at the FRACTIONAL segment index, so the centre is
* smooth and continuous (no per-segment steps). Pure — the gameplay layer uses
* this to make the drivable corridor (and traffic spawns) follow the bend, so
* the curve shifts the lateral challenge instead of being purely cosmetic.
*/
function roadCenterAt(seed, distance) {
	const phase = hashNoise(seed, 0) * Math.PI;
	return detSin(distance / ROAD.segmentLength * ROAD.curveFrequency + phase) * ROAD.curveAmplitude;
}
function createRoadState(seed) {
	const count = poolSize();
	const segments = [];
	for (let index = 0; index < count; index++) segments.push({
		index,
		start: index * ROAD.segmentLength,
		curve: curveFor(seed, index)
	});
	return {
		segments,
		seed,
		spawned: count,
		recycled: 0
	};
}
/**
* Recycle any segment that has fallen behind the player's window into a fresh
* segment at the front. Mutates `state` in place; allocates nothing.
*
* Window indices are exactly {lowIndex .. highIndex}, a contiguous run of
* `poolSize()` values. A lagging segment is lifted by `poolSize()` — which lands
* it precisely in the gap at the top of the window — preserving the contiguous,
* unique set.
*/
function updateRoad(state, distance) {
	const lowIndex = Math.floor(distance / ROAD.segmentLength) - ROAD.segmentsBehind;
	const size = poolSize();
	for (const seg of state.segments) while (seg.index < lowIndex) {
		seg.index += size;
		seg.start = seg.index * ROAD.segmentLength;
		seg.curve = curveFor(state.seed, seg.index);
		state.spawned++;
		state.recycled++;
	}
	return state;
}
// ../../tmp/open-tas-ext-batch31/neon-drift/src/game/Traffic.ts
/**
* Traffic / obstacle spawning as a RECYCLED POOL. PURE — no three.
*
* A fixed-size pool of obstacle objects is allocated once. Spawning activates an
* inactive slot; culling (once an obstacle falls behind the player) deactivates
* it back into the pool. The pool never grows and nothing is allocated per
* frame. Spawn density rises with distance travelled.
*
* Each slot carries a `kind` (see ObstacleKind) so a SINGLE pool supports four
* behaviours — static, lane-changing mover, gate (barrier + opening) and ramp
* (beneficial boost-strip) — via per-type spawn config + update logic, never a
* forked parallel pool. The spawn MIX ramps with distance (per-kind weights);
* the spawn DENSITY (interval) ramps separately.
*
* Randomness comes from an injected seeded Rng so runs are reproducible.
*/
/** Fixed hash index used to derive the per-run pacing-wave phase from the seed
*  (an arbitrary key, not a tuning value). */
const PACING_PHASE_KEY = 0x70616369;
function createTrafficState() {
	const pool = [];
	for (let i = 0; i < TRAFFIC.poolSize; i++) pool.push({
		active: false,
		id: -1,
		kind: ObstacleKind.Static,
		lateral: 0,
		laneOffset: 0,
		sway: 0,
		swayPhase: 0,
		openingHalfWidth: 0,
		consumed: false,
		distance: 0,
		speed: 0,
		passed: false
	});
	return {
		pool,
		sinceSpawn: 0,
		nextId: 0,
		spawned: 0,
		culled: 0,
		nextBand: 0
	};
}
/**
* Place ONE easy obstacle near the start of a fresh run (see OPENING_SEED) so the
* opening has an immediate, low-stakes steer-around decision instead of empty
* road. Claims pool slot 0 (always free in a freshly-created state) and activates
* it as a dead-centre STATIC obstacle a short distance ahead. Sets fields
* DIRECTLY (no rng draws) so the deterministic traffic sequence is unperturbed.
* Call once from startRun, after createTrafficState. Pure.
*/
function seedOpeningObstacle(state, seed) {
	const slot = state.pool[0];
	slot.active = true;
	slot.id = state.nextId++;
	slot.kind = ObstacleKind.Static;
	slot.sway = 0;
	slot.swayPhase = 0;
	slot.openingHalfWidth = 0;
	slot.consumed = false;
	slot.laneOffset = OPENING_SEED.laneOffset;
	slot.speed = OPENING_SEED.speed;
	slot.distance = OPENING_SEED.distance;
	slot.lateral = resolveLateral$1(slot, seed);
	slot.passed = false;
	state.spawned++;
}
/** Spawn interval (seconds) for a given distance — flat through the grace
*  period, then shrinks toward a floor as difficulty ramps. This is the spawn
*  DENSITY; the spawn MIX is a separate per-kind weighting (see kindWeightAt). */
function spawnInterval(distance) {
	const ramped = Math.max(0, distance - TRAFFIC.rampStartDistance);
	return clamp(TRAFFIC.baseSpawnInterval - ramped * TRAFFIC.spawnRampPerUnit, TRAFFIC.minSpawnInterval, TRAFFIC.baseSpawnInterval);
}
/**
* Pacing-wave multiplier on the spawn interval: a seeded sine over distance that
* makes a run alternate dense GAUNTLETS (factor < 1) with BREATHERS (factor > 1)
* instead of a uniform stream. The phase is derived from the run seed so runs
* place their gauntlets differently. Pure, bounded to [1 - amplitude, 1 + amplitude].
*/
function pacingFactor(seed, distance) {
	const phase = hashNoise(seed, PACING_PHASE_KEY) * Math.PI * 2;
	return 1 + TRAFFIC.pacingAmplitude * detSin(distance / TRAFFIC.pacingWavelength * Math.PI * 2 + phase);
}
/** Effective spawn interval: the density ramp modulated by the pacing wave, then
*  clamped by the same [floor, base] bounds so the wave never beats the density
*  cap (a gauntlet can't go below minSpawnInterval) nor stalls below base. Pure. */
function pacedSpawnInterval(seed, distance) {
	return clamp(spawnInterval(distance) * pacingFactor(seed, distance), TRAFFIC.minSpawnInterval, TRAFFIC.baseSpawnInterval);
}
/**
* Spawn MIX weight for a kind at a given distance. The kind is unavailable
* before its `startDistance`; past it the weight ramps linearly from `weightBase`
* toward `weightMax`. Drives which behaviours appear as the run escalates.
*/
function kindWeightAt(kind, distance) {
	const def = OBSTACLE_DEFS[kind];
	if (distance < def.startDistance) return 0;
	return clamp(def.weightBase + def.weightPerUnit * (distance - def.startDistance), 0, def.weightMax);
}
/** Weighted random pick of an obstacle kind for the given distance. */
function pickKind$1(rng, distance) {
	let total = 0;
	for (const k of OBSTACLE_ORDER) total += kindWeightAt(k, distance);
	if (total <= 0) return ObstacleKind.Static;
	let roll = rng.next() * total;
	for (const k of OBSTACLE_ORDER) {
		roll -= kindWeightAt(k, distance);
		if (roll < 0) return k;
	}
	return ObstacleKind.Static;
}
function firstInactive$1(state) {
	for (const o of state.pool) if (!o.active) return o;
	return null;
}
/**
* Absolute lateral for an obstacle: the road centre at its current distance,
* plus its lane offset, plus any sway — clamped to the drivable corridor so it
* always sits on the road through bends. Pure.
*/
function resolveLateral$1(o, seed) {
	const center = roadCenterAt(seed, o.distance);
	const sway = o.sway > 0 ? detSin(o.swayPhase) * o.sway : 0;
	return clamp(center + o.laneOffset + sway, center - ROAD.halfWidth, center + ROAD.halfWidth);
}
/** Configure a freshly-activated slot for its kind. Pure given the slot's
*  distance + rng. */
function configureForKind(slot, kind, rng) {
	slot.kind = kind;
	slot.sway = 0;
	slot.swayPhase = 0;
	slot.openingHalfWidth = 0;
	slot.consumed = false;
	const spread = ROAD.halfWidth * TRAFFIC.lateralSpread;
	switch (kind) {
		case ObstacleKind.Static:
			slot.laneOffset = rng.range(-spread, spread);
			slot.speed = rng.range(TRAFFIC.minSpeed, TRAFFIC.maxSpeed);
			break;
		case ObstacleKind.Mover:
			slot.laneOffset = rng.range(-spread, spread);
			slot.speed = rng.range(TRAFFIC.minSpeed, TRAFFIC.maxSpeed);
			slot.sway = rng.range(TRAFFIC.swayAmplitudeMin, TRAFFIC.swayAmplitudeMax);
			slot.swayPhase = rng.range(0, Math.PI * 2);
			break;
		case ObstacleKind.Gate: {
			const ohw = rng.range(GATE.openingHalfWidthMin, GATE.openingHalfWidthMax);
			slot.openingHalfWidth = ohw;
			const room = Math.max(0, ROAD.halfWidth - ohw);
			slot.laneOffset = rng.range(-room, room);
			slot.speed = 0;
			break;
		}
		case ObstacleKind.Ramp:
			slot.laneOffset = rng.range(-spread, spread);
			slot.speed = 0;
	}
}
/**
* Advance traffic by `dt` seconds. Moves active obstacles forward, culls those
* behind the player, and spawns new ones on the difficulty cadence. Mutates and
* returns `state`; allocates nothing.
*/
/** A field hash in [0, 1) for a band + field slot (8 independent slots per band). */
function bandHash01(seed, band, field) {
	return (hashNoise(seed, band * 8 + field) + 1) * .5;
}
/** Linear map of t∈[0,1) onto [min, max] — basic ops, cross-engine safe. */
function lerpRange(t, min, max) {
	return min + (max - min) * t;
}
/** Per-band traffic spawn probability — ramps with distance for difficulty. */
function bandSpawnProb(distance) {
	const ramped = Math.max(0, distance - TRAFFIC.rampStartDistance);
	return clamp(MP_SPAWN.spawnProbBase + ramped * MP_SPAWN.spawnProbRamp, MP_SPAWN.spawnProbBase, MP_SPAWN.spawnProbMax);
}
/** Deterministic kind pick: same per-distance weight mix as classic, rolled by hash. */
function pickKindDet$1(seed, band, distance) {
	let total = 0;
	for (const k of OBSTACLE_ORDER) total += kindWeightAt(k, distance);
	if (total <= 0) return ObstacleKind.Static;
	let roll = bandHash01(seed, band, 1) * total;
	for (const k of OBSTACLE_ORDER) {
		roll -= kindWeightAt(k, distance);
		if (roll < 0) return k;
	}
	return ObstacleKind.Static;
}
/** Materialize band `b`'s obstacle into a pool slot — STATIONARY (speed 0); kind/lane/
*  gate-opening all derived from (seed, b) so both peers produce the identical entry. */
function materializeBand(slot, seed, b) {
	const distance = bandStart(b) + bandHash01(seed, b, 2) * MP_SPAWN.bandWidth;
	const kind = pickKindDet$1(seed, b, distance);
	slot.active = true;
	slot.kind = kind;
	slot.distance = distance;
	slot.speed = 0;
	slot.sway = 0;
	slot.swayPhase = 0;
	slot.openingHalfWidth = 0;
	slot.consumed = false;
	slot.passed = false;
	if (kind === ObstacleKind.Gate) {
		const ohw = lerpRange(bandHash01(seed, b, 3), GATE.openingHalfWidthMin, GATE.openingHalfWidthMax);
		slot.openingHalfWidth = ohw;
		const room = Math.max(0, ROAD.halfWidth - ohw);
		slot.laneOffset = lerpRange(bandHash01(seed, b, 4), -room, room);
	} else {
		const spread = ROAD.halfWidth * TRAFFIC.lateralSpread;
		slot.laneOffset = lerpRange(bandHash01(seed, b, 4), -spread, spread);
	}
	slot.lateral = resolveLateral$1(slot, seed);
}
function bandStart(b) {
	return b * MP_SPAWN.bandWidth;
}
function updateTrafficShared(state, seed, playerDistance) {
	const cullLine = playerDistance - TRAFFIC.cullBehind;
	for (const o of state.pool) {
		if (!o.active) continue;
		o.lateral = resolveLateral$1(o, seed);
		if (o.distance < cullLine) {
			o.active = false;
			state.culled++;
		}
	}
	const aheadLimit = playerDistance + TRAFFIC.spawnAhead;
	while (bandStart(state.nextBand) <= aheadLimit) {
		const b = state.nextBand++;
		const d = bandStart(b);
		if (d >= MP_SPAWN.startGrace && d >= cullLine && bandHash01(seed, b, 0) < bandSpawnProb(d)) {
			const slot = firstInactive$1(state);
			if (slot) {
				slot.id = state.nextId++;
				materializeBand(slot, seed, b);
				state.spawned++;
			}
		}
	}
	return state;
}
function updateTraffic(state, rng, seed, playerDistance, dt, slalom = false, mpRace = false) {
	if (mpRace) return updateTrafficShared(state, seed, playerDistance);
	const cullLine = playerDistance - TRAFFIC.cullBehind;
	for (const o of state.pool) {
		if (!o.active) continue;
		o.distance += o.speed * dt;
		if (o.sway > 0) o.swayPhase += TRAFFIC.swayRate * dt;
		o.lateral = resolveLateral$1(o, seed);
		if (o.distance < cullLine) {
			o.active = false;
			state.culled++;
		}
	}
	state.sinceSpawn += dt;
	const interval = slalom ? SLALOM.gateSpacing / SLALOM.constantSpeed : pacedSpawnInterval(seed, playerDistance);
	if (state.sinceSpawn >= interval) {
		const slot = firstInactive$1(state);
		if (slot) {
			slot.active = true;
			slot.id = state.nextId++;
			configureForKind(slot, slalom ? ObstacleKind.Gate : pickKind$1(rng, playerDistance), rng);
			slot.distance = playerDistance + TRAFFIC.spawnAhead;
			slot.lateral = resolveLateral$1(slot, seed);
			slot.passed = false;
			state.spawned++;
		}
		state.sinceSpawn = 0;
	}
	return state;
}
// ../../tmp/open-tas-ext-batch31/neon-drift/src/game/Scoring.ts
/**
* Scoring, combo multiplier, near-miss and collision detection. PURE — no three.
*
* score = integral(speed dt) * comboMultiplier.
* A near-miss (passing within a lateral threshold of an obstacle WITHOUT
* colliding) bumps the combo; the combo decays back to base after a timeout
* with no fresh near-miss, and resets on crash. Collision (AABB overlap) ends
* the run.
*/
function createScoreState() {
	return {
		score: 0,
		combo: SCORING.baseCombo,
		peakCombo: SCORING.baseCombo,
		comboTimer: 0,
		nearMisses: 0
	};
}
/**
* Integrate score for one step and decay the combo timer. Score rises while the
* vehicle moves (speed > 0). `multiplier` is an EXTERNAL gain multiplier (the
* SCORE-BOOST powerup passes 2 — stacking multiplicatively on top of the
* combo); it defaults to 1 so existing callers are unchanged. Mutates and
* returns `state`.
*/
function integrateScore(state, speed, dt, multiplier = 1) {
	state.score += speed * dt * SCORING.distanceFactor * state.combo * multiplier;
	if (state.comboTimer > 0) {
		state.comboTimer -= dt;
		if (state.comboTimer <= 0) {
			state.comboTimer = 0;
			state.combo = SCORING.baseCombo;
		}
	}
	return state;
}
/**
* Register a near-miss: bump the combo (capped) and refresh its timer. `weight`
* scales the combo step — threading a MOVER or a GATE pays more than a static
* pass (defaults to 1 so existing callers are unchanged). `windowMul` scales the
* combo SURVIVAL WINDOW per car (OPP-07b L2) — <1 means the combo decays back to
* base sooner after a dry spell; defaults to 1 (the base comboTimeout).
*/
function registerNearMiss(state, weight = 1, windowMul = 1) {
	state.combo = Math.min(state.combo + SCORING.comboStep * weight, SCORING.maxCombo);
	if (state.combo > state.peakCombo) state.peakCombo = state.combo;
	state.comboTimer = SCORING.comboTimeout * windowMul;
	state.nearMisses++;
	return state;
}
/**
* GRAZE reward gradient (OPP-14). For a near-miss `gap` (lateral centre-to-centre
* distance, always < nearMissLateral when called), returns a reward multiplier
* that scales the combo weight by how CLOSE the pass was:
*
*   gap >= nearMissLateral (4.0)  → 1.0   (outer edge: ordinary near-miss)
*   gap == grazeInner      (2.3)  → grazeMax (2.5)  (paint-shave)
*   gap <  grazeInner             → grazeMax  (capped — no runaway)
*
* i.e. mult = 1 + (grazeMax-1) · clamp((outer-gap)/(outer-inner), 0, 1). Linear
* in the gap. Pure; multiplies the EXISTING weight (mover/gate/drift untouched).
*/
function grazeMultiplier(gap) {
	const t = clamp((SCORING.nearMissLateral - gap) / (SCORING.nearMissLateral - SCORING.grazeInner), 0, 1);
	return 1 + (SCORING.grazeMax - 1) * t;
}
/** Reset the combo to base (e.g. on crash). */
function resetCombo(state) {
	state.combo = SCORING.baseCombo;
	state.comboTimer = 0;
	return state;
}
/** True if the player box overlaps a STATIC/MOVER obstacle box (AABB). Pure. */
function isCollision(playerLateral, playerDistance, obstacle) {
	return aabbOverlap(playerLateral, playerDistance, VEHICLE.halfWidth, VEHICLE.halfLength, obstacle.lateral, obstacle.distance, TRAFFIC.halfWidth, TRAFFIC.halfLength);
}
/** True if the car is fully inside a GATE's opening (so it would pass safely).
*  The opening is centred on `gate.lateral` with half-width `openingHalfWidth`. */
function withinGateOpening(playerLateral, gate) {
	return Math.abs(playerLateral - gate.lateral) + VEHICLE.halfWidth <= gate.openingHalfWidth;
}
/**
* True if the car hits a GATE's barrier: it overlaps the gate's forward band AND
* is NOT fully within the opening. Pure predicate.
*/
function gateBlocks(playerLateral, playerDistance, gate) {
	return intervalsOverlap(playerDistance, VEHICLE.halfLength, gate.distance, GATE.halfLength) && !withinGateOpening(playerLateral, gate);
}
/** True if the car is touching a RAMP's contact box (beneficial — never a crash). */
function isRampContact(playerLateral, playerDistance, ramp) {
	return aabbOverlap(playerLateral, playerDistance, VEHICLE.halfWidth, VEHICLE.halfLength, ramp.lateral, ramp.distance, RAMP.halfWidth, RAMP.halfLength);
}
/**
* Resolve collisions and near-misses against the active traffic for this step.
* Mutates `score` (near-miss combo), each obstacle's `passed` flag, and writes
* the outcome into the caller-supplied `events` object (mutate-in-place — no
* per-frame allocation). A collision takes precedence over a near-miss.
*
* Also records per-frame proximity diagnostics on `events` (evaluated count +
* the nearest obstacle's gaps) for the ?debug=1 funnel panel — pure telemetry,
* no effect on the scoring logic.
*/
function resolveTraffic(events, score, playerLateral, playerDistance, traffic, scoring = BASE_SCORING) {
	const { buildMul, windowMul } = scoring;
	events.crashed = false;
	events.nearMisses = 0;
	events.nearMissClosest = 1e400;
	events.rampBoosts = 0;
	events.gateThreaded = false;
	events.gateMilestone = false;
	events.gateMissed = false;
	events.evaluated = 0;
	events.closestLateral = 1e400;
	events.closestLongitudinal = 1e400;
	let nearestAbsLong = 1e400;
	for (const o of traffic.pool) {
		if (!o.active) continue;
		events.evaluated++;
		const longitudinal = o.distance - playerDistance;
		if (Math.abs(longitudinal) < nearestAbsLong) {
			nearestAbsLong = Math.abs(longitudinal);
			events.closestLateral = Math.abs(playerLateral - o.lateral);
			events.closestLongitudinal = longitudinal;
		}
		switch (o.kind) {
			case ObstacleKind.Static:
			case ObstacleKind.Mover:
				if (isCollision(playerLateral, playerDistance, o)) {
					events.crashed = true;
					break;
				}
				if (!o.passed && o.distance <= playerDistance) {
					o.passed = true;
					const gap = Math.abs(playerLateral - o.lateral);
					if (gap < SCORING.nearMissLateral) {
						registerNearMiss(score, (o.kind === ObstacleKind.Mover ? SCORING.moverNearMissWeight : 1) * grazeMultiplier(gap) * buildMul, windowMul);
						events.nearMisses++;
						events.nearMissClosest = Math.min(events.nearMissClosest ?? 1e400, gap);
					}
				}
				break;
			case ObstacleKind.Gate:
				if (gateBlocks(playerLateral, playerDistance, o)) {
					events.crashed = true;
					break;
				}
				if (!o.passed && o.distance <= playerDistance) {
					o.passed = true;
					if (withinGateOpening(playerLateral, o)) {
						events.gateThreaded = true;
						events.gateCenteredness = clamp(1 - Math.abs(playerLateral - o.lateral) / o.openingHalfWidth, 0, 1);
					}
				}
				break;
			case ObstacleKind.Ramp: if (!o.consumed && isRampContact(playerLateral, playerDistance, o)) {
				o.consumed = true;
				events.rampBoosts = (events.rampBoosts ?? 0) + 1;
			}
		}
	}
}
// ../../tmp/open-tas-ext-batch31/neon-drift/src/game/SlalomScore.ts
/**
* Daily Slalom scoring (Daily Slalom PR 2). PURE — no three, no DOM. Event-driven
* (per gate threaded), NOT the classic continuous distance×combo integral:
*
*   gatePoints = base × accuracyBonus × cleanMultiplier
*
* - accuracyBonus rewards a centred thread (1.0 at the opening edge → 1+max
*   dead-centre).
* - cleanMultiplier is the DOMINANT term: it climbs per consecutive clean gate
*   (capped) and RESETS on a miss, so a long clean streak is what really scores.
*
* Kept entirely separate from the classic ScoreState (which is untouched). The
* composition root submits this score to the daily store at run-end.
*/
function createSlalomScoreState() {
	return {
		score: 0,
		cleanMultiplier: DAILY_SCORING.cleanStart,
		gatesThreaded: 0
	};
}
/** Accuracy bonus for a thread's centeredness (0 edge → 1 dead-centre): 1.0 at the
*  edge, 1+accuracyMaxBonus dead-centre. Pure; clamps its input. */
function accuracyBonus(centeredness) {
	return 1 + DAILY_SCORING.accuracyMaxBonus * clamp(centeredness, 0, 1);
}
/**
* Score one cleanly-threaded gate: award base × accuracyBonus × cleanMultiplier at
* the CURRENT multiplier, then climb the multiplier (capped) for the next gate.
* Mutates + returns the outcome. Pure.
*/
function threadGate(state, centeredness) {
	const bonus = accuracyBonus(centeredness);
	const points = DAILY_SCORING.base * bonus * state.cleanMultiplier;
	state.score += points;
	state.gatesThreaded += 1;
	const prev = state.cleanMultiplier;
	const next = Math.min(prev + DAILY_SCORING.cleanStep, DAILY_SCORING.cleanMax);
	state.cleanMultiplier = next;
	return {
		points,
		accuracyBonus: bonus,
		milestone: Math.floor(next / DAILY_SCORING.milestoneStep) > Math.floor(prev / DAILY_SCORING.milestoneStep)
	};
}
/** A miss breaks the clean streak — cleanMultiplier resets to its floor. (Score
*  already banked is kept.) Pure. */
function missGate(state) {
	state.cleanMultiplier = DAILY_SCORING.cleanStart;
}
// ../../tmp/open-tas-ext-batch31/neon-drift/src/game/Powerups.ts
/**
* Collectible powerups: a RECYCLED POOL of pickups plus the player's active
* effect state. PURE — no three, no DOM. Mirrors Traffic's bounded-pool design
* (allocate once, activate a slot to spawn, deactivate to recycle — the pool
* never grows and nothing is allocated per frame).
*
* The four effects hook the existing systems through small, explicit seams
* (see GameState.update): SLOW-MO yields a sim time-scale, SCORE-BOOST a score
* multiplier, SHIELD an intercept on the crash path, MAGNET an attraction pass
* over the pickups. Randomness comes from the pickups' OWN seeded Rng (seeded
* off the run seed but a separate stream), so adding powerups never perturbs
* the traffic sequence for a given seed.
*/
/** Fresh effects. The slow-mo cap/strength default to BASE_SLOWMO (the uniform PR1
*  baseline); a run overrides them per-car via createPowerupState's `slowMo` arg. */
function createPowerupEffects() {
	return {
		shield: false,
		invulnTimer: 0,
		slowMoCharges: 0,
		slowMoCap: BASE_SLOWMO.cap,
		slowMoTimeScale: BASE_SLOWMO.timeScale,
		slowMoTimer: 0,
		scoreBoostTimer: 0,
		magnetTimer: 0
	};
}
/** Build the pickup pool + effects for a run. `slowMo` is the selected car's
*  slow-mo identity (PR2) — its cap/strength are stamped onto the effects so the
*  whole slow-mo loop is per-car without threading the profile through every call.
*  Defaults to BASE_SLOWMO so existing callers/tests get the uniform baseline. */
function createPowerupState(seed, slowMo = BASE_SLOWMO) {
	const pool = [];
	for (let i = 0; i < POWERUPS.poolSize; i++) pool.push({
		active: false,
		id: -1,
		kind: PowerupKind.Shield,
		lateral: 0,
		laneOffset: 0,
		distance: 0
	});
	const effects = createPowerupEffects();
	effects.slowMoCap = slowMo.cap;
	effects.slowMoTimeScale = slowMo.timeScale;
	return {
		pool,
		rng: new Rng((seed ^ POWERUPS.rngSalt) >>> 0),
		effects,
		sinceSpawn: 0,
		nextId: 0,
		spawned: 0,
		culled: 0,
		collected: 0,
		nextBand: 0
	};
}
/** Spawn interval (s) for a given distance — flat through the grace period, then
*  shrinks toward a floor. Always rarer than traffic. */
function powerupSpawnInterval(distance) {
	const ramped = Math.max(0, distance - POWERUPS.rampStartDistance);
	return clamp(POWERUPS.baseSpawnInterval - ramped * POWERUPS.spawnRampPerUnit, POWERUPS.minSpawnInterval, POWERUPS.baseSpawnInterval);
}
/** Total weight of all powerup kinds (constant; derived from the defs). */
const TOTAL_SPAWN_WEIGHT = POWERUP_ORDER.reduce((sum, k) => sum + POWERUP_DEFS[k].spawnWeight, 0);
/** Weighted random pick of a powerup kind from the pickups' rng stream. */
function pickKind(rng) {
	let roll = rng.next() * TOTAL_SPAWN_WEIGHT;
	for (const k of POWERUP_ORDER) {
		roll -= POWERUP_DEFS[k].spawnWeight;
		if (roll < 0) return k;
	}
	return POWERUP_ORDER[POWERUP_ORDER.length - 1];
}
function firstInactive(state) {
	for (const p of state.pool) if (!p.active) return p;
	return null;
}
/** Absolute lateral for a pickup: road centre at its distance + lane offset,
*  clamped to the drivable corridor so it always sits on the road. Pure. */
function resolveLateral(p, seed) {
	const center = roadCenterAt(seed, p.distance);
	return clamp(center + p.laneOffset, center - ROAD.halfWidth, center + ROAD.halfWidth);
}
/**
* Advance the pickup pool by `dt` seconds: apply MAGNET attraction, cull pickups
* left behind, and spawn new ones on the (rare) cadence. Mutates and returns
* `state`; allocates nothing. `dt` here is the SIM dt (scaled by slow-mo) so
* pickups slow with everything else.
*/
/** A field hash in [0, 1) for a powerup band + slot. */
function pBandHash01(seed, band, field) {
	return (hashNoise((seed ^ POWERUPS.rngSalt) >>> 0, band * 8 + field) + 1) * .5;
}
/** Deterministic powerup-kind pick (same weight table, rolled by hash). */
function pickKindDet(seed, band) {
	let roll = pBandHash01(seed, band, 1) * TOTAL_SPAWN_WEIGHT;
	for (const k of POWERUP_ORDER) {
		roll -= POWERUP_DEFS[k].spawnWeight;
		if (roll < 0) return k;
	}
	return POWERUP_ORDER[POWERUP_ORDER.length - 1];
}
/**
* MP SHARED-COURSE powerups (2P race only) — position-deterministic, like traffic.
* The magnet PULL is skipped in MP (it mutates a pickup toward THIS car → would
* diverge the shared field); the magnet effect still applies on pickup. SP untouched.
*/
function updatePickupsShared(state, seed, playerDistance) {
	const cullLine = playerDistance - POWERUPS.cullBehind;
	for (const p of state.pool) {
		if (!p.active) continue;
		p.lateral = resolveLateral(p, seed);
		if (p.distance < cullLine) {
			p.active = false;
			state.culled++;
		}
	}
	const aheadLimit = playerDistance + POWERUPS.spawnAhead;
	while (state.nextBand * MP_SPAWN.powerupBandWidth <= aheadLimit) {
		const b = state.nextBand++;
		const d = b * MP_SPAWN.powerupBandWidth;
		if (d >= MP_SPAWN.startGrace && d >= cullLine && pBandHash01(seed, b, 0) < MP_SPAWN.powerupSpawnProb) {
			const slot = firstInactive(state);
			if (slot) {
				const spread = ROAD.halfWidth * POWERUPS.lateralSpread;
				slot.active = true;
				slot.id = state.nextId++;
				slot.kind = pickKindDet(seed, b);
				slot.distance = d + pBandHash01(seed, b, 2) * MP_SPAWN.powerupBandWidth;
				slot.laneOffset = (pBandHash01(seed, b, 4) * 2 - 1) * spread;
				slot.lateral = resolveLateral(slot, seed);
				state.spawned++;
			}
		}
	}
	return state;
}
function updatePickups(state, seed, playerDistance, playerLateral, dt, mpRace = false) {
	if (mpRace) return updatePickupsShared(state, seed, playerDistance);
	const magnetOn = state.effects.magnetTimer > 0;
	const cullLine = playerDistance - POWERUPS.cullBehind;
	for (const p of state.pool) {
		if (!p.active) continue;
		if (magnetOn) {
			const ahead = p.distance - playerDistance;
			if (ahead >= 0 && ahead <= POWERUPS.magnetRange) {
				const k = clamp(POWERUPS.magnetPull * dt, 0, 1);
				p.distance = lerp(p.distance, playerDistance, k);
				const center = roadCenterAt(seed, p.distance);
				p.laneOffset = lerp(p.laneOffset, playerLateral - center, k);
			}
		}
		p.lateral = resolveLateral(p, seed);
		if (p.distance < cullLine) {
			p.active = false;
			state.culled++;
		}
	}
	state.sinceSpawn += dt;
	if (state.sinceSpawn >= powerupSpawnInterval(playerDistance)) {
		const slot = firstInactive(state);
		if (slot) {
			const spread = ROAD.halfWidth * POWERUPS.lateralSpread;
			slot.active = true;
			slot.id = state.nextId++;
			slot.kind = pickKind(state.rng);
			slot.laneOffset = state.rng.range(-spread, spread);
			slot.distance = playerDistance + POWERUPS.spawnAhead;
			slot.lateral = resolveLateral(slot, seed);
			state.spawned++;
		}
		state.sinceSpawn = 0;
	}
	return state;
}
/**
* Grant a powerup's effect directly, with no pickup involved — e.g. a distance
* milestone awarding a free shield. Routes through the SAME applyEffect path as
* collecting one, so a granted effect behaves identically. Pure.
*/
function grantPowerup(effects, kind) {
	applyEffect(effects, POWERUP_DEFS[kind]);
}
function applyEffect(effects, def) {
	switch (def.id) {
		case PowerupKind.Shield:
			effects.shield = true;
			break;
		case PowerupKind.SlowMo:
			effects.slowMoCharges = Math.min(effects.slowMoCharges + 1, effects.slowMoCap);
			break;
		case PowerupKind.ScoreBoost:
			effects.scoreBoostTimer = def.duration;
			break;
		case PowerupKind.Magnet: effects.magnetTimer = def.duration;
	}
}
/**
* Collect any pickup whose box overlaps the player box: deactivate it (recycle)
* and apply its effect. Records the LAST kind collected this step on
* `events.collected` (mutate-in-place, for juice/audio). A pickup overlapping
* the player is collected even during shield i-frames — pickups are never a
* threat.
*/
function collectPickups(state, playerLateral, playerDistance, events) {
	for (const p of state.pool) {
		if (!p.active) continue;
		if (aabbOverlap(playerLateral, playerDistance, VEHICLE.halfWidth, VEHICLE.halfLength, p.lateral, p.distance, POWERUPS.halfWidth, POWERUPS.halfLength)) {
			p.active = false;
			state.collected++;
			applyEffect(state.effects, POWERUP_DEFS[p.kind]);
			events.collected = p.kind;
		}
	}
}
/** Decay all active-effect timers by `dt` REAL seconds (wall-clock durations,
*  independent of slow-mo). Mutates and returns `effects`. */
function tickEffects(effects, dt) {
	if (effects.invulnTimer > 0) effects.invulnTimer = Math.max(0, effects.invulnTimer - dt);
	if (effects.slowMoTimer > 0) effects.slowMoTimer = Math.max(0, effects.slowMoTimer - dt);
	if (effects.scoreBoostTimer > 0) effects.scoreBoostTimer = Math.max(0, effects.scoreBoostTimer - dt);
	if (effects.magnetTimer > 0) effects.magnetTimer = Math.max(0, effects.magnetTimer - dt);
	return effects;
}
/** Sim time scale from the active effects (SLOW-MO). 1 = normal. While a deployed
*  charge runs, returns the PER-CAR strength (slowMoTimeScale) — lower = a stronger
*  slow. (Reuses the existing simDt time-scale seam; no new mechanism.) */
function powerupTimeScale(effects) {
	return effects.slowMoTimer > 0 ? effects.slowMoTimeScale : 1;
}
/** Score-gain multiplier from the active effects (SCORE-BOOST). 1 = normal. */
function powerupScoreMultiplier(effects) {
	return effects.scoreBoostTimer > 0 ? POWERUP_DEFS.scoreBoost.scoreMultiplier : 1;
}
/**
* Consume a held SHIELD charge if one is available. Returns true if a charge was
* spent (the caller should swallow the crash and grant i-frames). Pure.
*/
function consumeShield(effects) {
	if (!effects.shield) return false;
	effects.shield = false;
	return true;
}
/**
* DEPLOY one banked SLOW-MO charge: spend a charge and start a slow-mo window
* (the same window collecting one used to start automatically — reuses the
* powerupTimeScale / simDt seam). No-op (returns false) when the bank is empty
* OR a slow-mo is already running, so a charge can't be wasted stacking on an
* active one. Mirrors consumeShield's held-charge pattern. Pure.
*/
function deploySlowMo(effects) {
	if (effects.slowMoCharges <= 0 || effects.slowMoTimer > 0) return false;
	effects.slowMoCharges -= 1;
	effects.slowMoTimer = POWERUP_DEFS.slowmo.duration;
	return true;
}
// ../../tmp/open-tas-ext-batch31/neon-drift/src/game/Biome.ts
/**
* Biome selection by distance. PURE — no three, no DOM. The pure layer decides
* WHICH biome is active (and how far a transition has progressed); it knows only
* indices + a blend scalar, never colours — the rendering layer owns the palette
* (see rendering/BiomeView.ts).
*
* Biomes hold for a fixed `span` of distance, then the set CYCLES (0→1→2→3→0…).
* The last `transitionFraction` of each span blends smoothly into the next biome
* so long runs feel like continuous environmental progress, with no hard pop.
*/
function createBiomeState() {
	return {
		from: 0,
		to: 0,
		blend: 0
	};
}
/**
* Resolve the biome state for a given forward distance. Deterministic + pure;
* mutates and returns `state` (no allocation). Within a span's leading portion
* the biome holds (blend 0); within its trailing `transitionFraction` it blends
* into the next biome, reaching it exactly at the span boundary, then cycles.
*/
function updateBiome(state, distance) {
	const n = BIOMES.length;
	const span = BIOME_CYCLE.span;
	if (span <= 0 || n <= 1) {
		state.from = 0;
		state.to = 0;
		state.blend = 0;
		return state;
	}
	const slot = Math.floor(distance / span);
	const frac = distance / span - slot;
	const from = (slot % n + n) % n;
	const tStart = 1 - BIOME_CYCLE.transitionFraction;
	state.from = from;
	if (frac < tStart) {
		state.to = from;
		state.blend = 0;
	} else {
		state.to = (from + 1) % n;
		state.blend = clamp((frac - tStart) / BIOME_CYCLE.transitionFraction, 0, 1);
	}
	return state;
}
// ../../tmp/open-tas-ext-batch31/neon-drift/src/game/Milestones.ts
/**
* Distance milestones + per-run objectives. PURE — no three, no DOM.
*
* A small progress layer over the run: fixed distance thresholds fire one-shot
* celebratory rewards (a free shield, a score bump…) through the EXISTING
* powerup/score hooks — `updateMilestones` just calls `grantPowerup` or adds to
* the score, the same seams a collected pickup or a ramp uses, so there is no
* new reward special-casing. Biome changes get their own celebration, detected
* from the biome system advancing rather than a hardcoded distance. Objectives
* count existing per-step events (near-miss / pickup / ramp) and latch once.
*
* Everything here is deterministic and mutated in place (no per-frame
* allocation), matching the rest of the pure layer.
*/
function createMilestoneState() {
	return {
		nextIndex: 0,
		lastBiomeFrom: 0,
		progress: {
			nearMiss: 0,
			collect: 0,
			ramp: 0
		},
		done: {
			nearMiss: false,
			collect: false,
			ramp: false
		}
	};
}
/** Target for an objective id (from config; constant-size lookup). */
function targetOf(id) {
	for (const o of OBJECTIVES) if (o.id === id) return o.target;
	return 1e400;
}
/** Accumulate progress for one objective and latch + announce on completion. */
function bumpObjective(ms, id, inc, events) {
	if (inc <= 0 || ms.done[id]) return;
	ms.progress[id] += inc;
	if (ms.progress[id] >= targetOf(id)) {
		ms.done[id] = true;
		const o = OBJECTIVES.find((x) => x.id === id);
		if (o) events.objectiveDone = o.label;
	}
}
/**
* Advance milestones + objectives for this step. Call from GameState.update
* AFTER distance, biome and the traffic/pickup events for the step are resolved.
* Applies any rewards in place and writes the celebratory signals onto `events`
* (milestone / biomeChanged / objectiveDone) for the presentation layer.
*
* Distance milestones fire IN ORDER, each exactly once — a single large step
* that crosses several thresholds fires them all (the while-loop), and once
* `nextIndex` passes a threshold it can never re-fire.
*/
function updateMilestones(ms, distance, biomeFrom, effects, score, events) {
	while (ms.nextIndex < MILESTONES.length && distance >= MILESTONES[ms.nextIndex].distance) {
		const m = MILESTONES[ms.nextIndex];
		if (m.reward.kind === "powerup") grantPowerup(effects, m.reward.powerup);
		else score.score += m.reward.amount;
		events.milestone = m.label;
		ms.nextIndex++;
	}
	if (biomeFrom !== ms.lastBiomeFrom) {
		ms.lastBiomeFrom = biomeFrom;
		events.biomeChanged = true;
	}
	bumpObjective(ms, "nearMiss", events.nearMisses, events);
	bumpObjective(ms, "collect", events.collected ? 1 : 0, events);
	bumpObjective(ms, "ramp", events.rampBoosts ?? 0, events);
}
// ../../tmp/open-tas-ext-batch31/neon-drift/src/game/GameState.ts
/**
* The pure game-state container and its single `update` entry point.
*
* Heart of the pure layer: owns the vehicle, road pool, traffic pool, scoring
* and RNG, and advances them by a fixed timestep. Imports NOTHING from three and
* never touches the DOM, so the whole simulation runs and is unit-tested in
* Node. The rendering layer READS a GameState; it must never mutate one.
*
* State is mutated in place by `update` (the only mutation path) so the segment
* and traffic pools can be reused with zero per-frame allocation.
*/
/** Top-level run phase (erasable const-object, not a TS enum). */
const Phase = {
	Menu: "menu",
	Playing: "playing",
	Paused: "paused",
	Crashed: "crashed"
};
/**
* Per-run game MODE. 'classic' is the normal endless racer (every system's
* single path, unchanged). 'dailySlalom' is the Daily Challenge re-imagined as an
* endless gates-only slalom at constant speed (Daily Slalom PRs). The mode is set
* once at startRun and read by the sim via the `isSlalom` predicate; it replaces
* the old sim-inert `isDaily` flag (the daily challenge IS the slalom now).
*/
const GameMode = {
	Classic: "classic",
	DailySlalom: "dailySlalom"
};
/** True when the run is the Daily Slalom — the single predicate the sim branches
*  on, so behaviour code never scatters raw string compares. */
function isSlalom(state) {
	return state.mode === GameMode.DailySlalom;
}
function createGameState(seed = DEFAULT_SEED) {
	return {
		phase: Phase.Menu,
		seed,
		rng: new Rng(seed),
		time: 0,
		distance: 0,
		vehicle: createVehicleState(),
		road: createRoadState(seed),
		traffic: createTrafficState(),
		powerups: createPowerupState(seed),
		biome: createBiomeState(),
		milestones: createMilestoneState(),
		score: createScoreState(),
		slalomScore: createSlalomScoreState(),
		lives: SLALOM.lives,
		mpRace: false,
		handling: BASE_HANDLING,
		scoring: BASE_SCORING,
		slowMo: BASE_SLOWMO,
		mode: GameMode.Classic,
		startBiome: 0,
		runStats: {
			shields: 0,
			slowMosDeployed: 0
		},
		lastEvents: {
			crashed: false,
			nearMisses: 0,
			collected: null,
			shieldBlocked: false,
			rampBoosts: 0
		}
	};
}
/**
* Reset everything for a fresh run and enter the playing phase. `handling` is
* the selected car's profile, supplied by the caller (composition root); it
* persists on the state until the next run.
*/
function startRun(state, handling = state.handling, startBiome = state.startBiome, seed = state.seed, scoring = state.scoring, mode = GameMode.Classic, slowMo = state.slowMo, mpRace = false) {
	state.phase = Phase.Playing;
	state.seed = seed;
	state.rng = new Rng(seed);
	state.time = 0;
	state.distance = 0;
	state.vehicle = createVehicleState();
	state.road = createRoadState(seed);
	state.traffic = createTrafficState();
	if (mode !== GameMode.DailySlalom) seedOpeningObstacle(state.traffic, seed);
	state.powerups = createPowerupState(seed, slowMo);
	state.biome = createBiomeState();
	state.milestones = createMilestoneState();
	state.score = createScoreState();
	state.slalomScore = createSlalomScoreState();
	state.lives = SLALOM.lives;
	state.handling = handling;
	state.scoring = scoring;
	state.slowMo = slowMo;
	state.mode = mode;
	state.mpRace = mpRace;
	state.startBiome = startBiome;
	state.runStats.shields = 0;
	state.runStats.slowMosDeployed = 0;
	state.lastEvents = {
		crashed: false,
		nearMisses: 0,
		collected: null,
		shieldBlocked: false,
		rampBoosts: 0
	};
	return state;
}
/**
* Advance the whole simulation by `dt` seconds under the given intent. Mutates
* and returns `state`. No-ops unless Playing (Menu/Paused/Crashed are frozen).
*/
function update(state, intent, dt) {
	if ((state.phase === Phase.Menu || state.phase === Phase.Crashed) && intent.restart) return startRun(state);
	if (state.phase !== Phase.Playing) {
		state.lastEvents.crashed = false;
		state.lastEvents.nearMisses = 0;
		state.lastEvents.collected = null;
		state.lastEvents.shieldBlocked = false;
		state.lastEvents.rampBoosts = 0;
		state.lastEvents.milestone = null;
		state.lastEvents.biomeChanged = false;
		state.lastEvents.objectiveDone = null;
		return state;
	}
	const effects = state.powerups.effects;
	if (intent.deploySlowMo) {
		if (deploySlowMo(effects)) state.runStats.slowMosDeployed += 1;
		intent.deploySlowMo = false;
	}
	const simDt = dt * powerupTimeScale(effects);
	const roadCenter = roadCenterAt(state.seed, state.distance);
	const slalom = isSlalom(state);
	updateVehicle(state.vehicle, intent, state.distance, roadCenter, state.handling, simDt, slalom);
	state.distance += state.vehicle.speed * simDt;
	state.time += simDt;
	updateRoad(state.road, state.distance);
	updateBiome(state.biome, state.distance + state.startBiome * BIOME_CYCLE.span);
	updateTraffic(state.traffic, state.rng, state.seed, state.distance, simDt, slalom, state.mpRace);
	updatePickups(state.powerups, state.seed, state.distance, state.vehicle.lateral, simDt, state.mpRace);
	resolveTraffic(state.lastEvents, state.score, state.vehicle.lateral, state.distance, state.traffic, state.scoring);
	state.lastEvents.collected = null;
	state.lastEvents.shieldBlocked = false;
	state.lastEvents.mpCrashed = false;
	collectPickups(state.powerups, state.vehicle.lateral, state.distance, state.lastEvents);
	if (state.lastEvents.collected === PowerupKind.Shield) state.runStats.shields += 1;
	if (state.lastEvents.rampBoosts && state.lastEvents.rampBoosts > 0) {
		state.score.score += RAMP.scoreBurst * state.lastEvents.rampBoosts;
		state.vehicle.boostTimer = RAMP.boostDuration;
		state.vehicle.speed += VEHICLE.boostBonus;
	}
	state.lastEvents.milestone = null;
	state.lastEvents.biomeChanged = false;
	state.lastEvents.objectiveDone = null;
	updateMilestones(state.milestones, state.distance, state.biome.from, effects, state.score, state.lastEvents);
	if (slalom) {
		if (state.lastEvents.gateThreaded) {
			const result = threadGate(state.slalomScore, state.lastEvents.gateCenteredness ?? 0);
			state.lastEvents.gateMilestone = result.milestone;
		}
	} else integrateScore(state.score, state.vehicle.speed, simDt, powerupScoreMultiplier(effects));
	if (effects.invulnTimer > 0) state.lastEvents.crashed = false;
	if (state.lastEvents.crashed && consumeShield(effects)) {
		state.lastEvents.crashed = false;
		state.lastEvents.shieldBlocked = true;
		effects.invulnTimer = POWERUPS.shieldInvuln;
	}
	if (slalom && state.lastEvents.crashed && state.lives > 0) {
		state.lives -= 1;
		if (state.lives > 0) {
			state.lastEvents.crashed = false;
			state.lastEvents.gateMissed = true;
			missGate(state.slalomScore);
			effects.invulnTimer = POWERUPS.shieldInvuln;
		}
	}
	if (state.mpRace && state.lastEvents.crashed) {
		state.lastEvents.crashed = false;
		state.vehicle.speed = MP_CRASH.crashSpeed;
		effects.invulnTimer = MP_CRASH.invuln;
		resetCombo(state.score);
		state.lastEvents.mpCrashed = true;
	}
	if (state.lastEvents.crashed) {
		state.phase = Phase.Crashed;
		resetCombo(state.score);
		if (slalom) missGate(state.slalomScore);
	}
	tickEffects(effects, dt);
	return state;
}
// ../../tmp/open-tas-ext-batch31/neon-drift/src/game/Input.ts
function createIntent() {
	return {
		steer: 0,
		deploySlowMo: false,
		restart: false
	};
}
// ../../tmp/open-tas-ext-batch31/neon-drift/src/game/Bot.ts
/**
* vs-COMPUTER opponent — pure, deterministic intent generator. NO three, no DOM,
* no Math.random/Date.now (all randomness comes from a seeded Rng), so a bot race
* is reproducible/replayable exactly like a ghost or an MP run.
*
* ANTI-RUBBER-BAND (structural): `botIntent` is handed ONLY the bot's OWN GameState,
* its skill, and its rng — its signature literally cannot see the player's car,
* distance, or the gap. The bot drives at its skill level regardless of who's
* winning; it can crash-slow itself (the same MP_CRASH penalty the player gets),
* but it never gets magic catch-up speed. Beating HARD is earned; EASY is fair.
*
* Each sub-step the bot SENSES the upcoming (deterministic, shared) obstacle field
* ahead of its own car, CHOOSES a clear target lane (gate opening / a gap past an
* obstacle / drift to centre), STEERS toward it, and optionally DEPLOYS a banked
* slow-mo in a tight spot — all scaled by the skill knobs (see BotSkill / BOT).
*/
const _intent = {
	steer: 0,
	deploySlowMo: false,
	restart: false
};
/** Fresh bot state, seeded off the run seed but on its OWN stream (BOT.rngSalt) so
*  the bot's randomness never perturbs — or is perturbed by — the sim's draws. */
function createBotState(seed) {
	return {
		rng: new Rng((seed ^ BOT.rngSalt) >>> 0),
		mistakeTimer: 0,
		mistakeSteer: 0
	};
}
/** Pick the lane (absolute lateral) that clears `obsLateral` by BOT.clearance and is
*  nearest to the bot's current lateral (least movement). Falls back to steering to
*  the side with more room if no candidate clears (a very wide obstacle). */
function pickClearLane(center, botLateral, obsLateral) {
	let best = NaN;
	let bestCost = 1e400;
	for (const offset of BOT.laneCandidates) {
		const laneLat = center + offset;
		if (Math.abs(laneLat - obsLateral) >= BOT.clearance) {
			const cost = Math.abs(laneLat - botLateral);
			if (cost < bestCost) {
				bestCost = cost;
				best = laneLat;
			}
		}
	}
	if (!Number.isNaN(best)) return best;
	const room = Math.max(0, ROAD.halfWidth - BOT.clearance);
	return obsLateral >= center ? center - room : center + room;
}
/**
* Produce the bot's intent for ONE sub-step. Mutates `bot` (advances its rng +
* mistake timer). `dt` is the fixed sub-step (TIMESTEP). Reads ONLY `game` (the
* bot's own state) — never the player's. (Any EASY catch-up is baked into `skill`
* by the caller via catchUpSkill BEFORE this point — botIntent stays position-blind.)
*/
function botIntent(bot, game, skill, dt) {
	_intent.steer = 0;
	_intent.deploySlowMo = false;
	_intent.restart = false;
	if (bot.mistakeTimer > 0) {
		bot.mistakeTimer = Math.max(0, bot.mistakeTimer - dt);
		_intent.steer = bot.mistakeSteer;
		return _intent;
	}
	if (bot.rng.next() < skill.mistakeRate * dt) {
		bot.mistakeTimer = BOT.mistakeHoldSeconds;
		bot.mistakeSteer = clamp(bot.rng.range(-1, 1) * .5, -1, 1);
		_intent.steer = bot.mistakeSteer;
		return _intent;
	}
	const center = roadCenterAt(game.seed, game.distance);
	const botLateral = game.vehicle.lateral;
	let nearestLateral = 0;
	let nearestKind = ObstacleKind.Static;
	let nearestGap = 1e400;
	let hasNearest = false;
	for (const o of game.traffic.pool) {
		if (!o.active || o.kind === ObstacleKind.Ramp) continue;
		const ahead = o.distance - game.distance;
		if (ahead <= 0 || ahead > skill.reactionDistance) continue;
		if (ahead < nearestGap) {
			nearestGap = ahead;
			nearestLateral = o.lateral;
			nearestKind = o.kind;
			hasNearest = true;
		}
	}
	let targetLateral = center;
	if (hasNearest) targetLateral = nearestKind === ObstacleKind.Gate ? nearestLateral : pickClearLane(center, botLateral, nearestLateral);
	targetLateral += bot.rng.range(-skill.dodgeJitter, skill.dodgeJitter);
	targetLateral = clamp(targetLateral, center - ROAD.halfWidth, center + ROAD.halfWidth);
	_intent.steer = clamp((targetLateral - botLateral) * skill.steerGain, -1, 1);
	const fx = game.powerups.effects;
	if (skill.slowMoTriggerDistance > 0 && hasNearest && nearestGap <= skill.slowMoTriggerDistance && fx.slowMoCharges > 0 && fx.slowMoTimer <= 0) _intent.deploySlowMo = true;
	return _intent;
}
export { BASE_HANDLING, BASE_SCORING, BASE_SLOWMO, BOT, GameMode, ObstacleKind, POWERUPS, Phase, PowerupKind, RAMP, ROAD, SCORING, SIM_MATH_VERSION, TIMESTEP, VEHICLE, botIntent, createBotState, createGameState, createIntent, isSlalom, roadCenterAt, startRun, update };
