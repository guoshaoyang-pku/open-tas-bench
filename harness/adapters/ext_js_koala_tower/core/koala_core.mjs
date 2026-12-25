// src/lib/game/engine/gameTypes.ts
let EnemyType = /* @__PURE__ */ function(EnemyType) {
	EnemyType["Normal"] = "normal";
	EnemyType["Fast"] = "fast";
	EnemyType["Tank"] = "tank";
	EnemyType["Ranged"] = "ranged";
	EnemyType["Boss"] = "boss";
	return EnemyType;
}({});
let UpgradeId = /* @__PURE__ */ function(UpgradeId) {
	UpgradeId["Damage"] = "damage";
	UpgradeId["FireRate"] = "fireRate";
	UpgradeId["Range"] = "range";
	UpgradeId["Multishot"] = "multishot";
	UpgradeId["MultishotProjectiles"] = "multishotProjectiles";
	UpgradeId["CritChance"] = "critChance";
	UpgradeId["CritMultiplier"] = "critMultiplier";
	UpgradeId["Defense"] = "defense";
	UpgradeId["DefensePercent"] = "defensePercent";
	UpgradeId["MaxHp"] = "maxHp";
	UpgradeId["Regen"] = "regen";
	UpgradeId["Lifesteal"] = "lifesteal";
	UpgradeId["Thorns"] = "thorns";
	UpgradeId["EnergyAmp"] = "energyAmp";
	UpgradeId["AlloyPerWave"] = "alloyPerWave";
	UpgradeId["CashPerWave"] = "cashPerWave";
	return UpgradeId;
}({});
let ChallengeId = /* @__PURE__ */ function(ChallengeId) {
	ChallengeId["FastSwarm"] = "fastSwarm";
	ChallengeId["GlassTower"] = "glassTower";
	ChallengeId["BossRush"] = "bossRush";
	return ChallengeId;
}({});
let BlueprintId = /* @__PURE__ */ function(BlueprintId) {
	BlueprintId["CriticalTargeting"] = "criticalTargeting";
	BlueprintId["SplitBeamGeometry"] = "splitBeamGeometry";
	BlueprintId["ExtendedCoreOptics"] = "extendedCoreOptics";
	BlueprintId["PlatedCoreShell"] = "platedCoreShell";
	BlueprintId["PhaseDampener"] = "phaseDampener";
	BlueprintId["ReactiveSurface"] = "reactiveSurface";
	BlueprintId["EnergyReclaimer"] = "energyReclaimer";
	BlueprintId["AlloyExtraction"] = "alloyExtraction";
	BlueprintId["EnergyCondenser"] = "energyCondenser";
	BlueprintId["DeploymentReserves"] = "deploymentReserves";
	return BlueprintId;
}({});
const DEFAULT_SETTINGS = {
	reducedMotion: false,
	screenShake: true,
	particles: true,
	damageNumbers: true,
	lowEffectsMode: false,
	sfx: true,
	music: false,
	bloom: true,
	browserNotifications: false,
	pauseOnHide: true,
	showFps: false,
	haptics: true,
	graphicsQuality: "custom",
	colorblind: "off"
};
// src/lib/game/balance/balanceMath.ts
/**
* Deterministic piecewise power interpolation for enemy stat scaling.
* Given two anchors A and B:
*   value(wave) = valueA * (wave / waveA) ^ exponent
*   where exponent = ln(valueB / valueA) / ln(waveB / waveA)
*
* For waves between anchors, uses the surrounding pair.
* For waves before the first anchor, returns the first anchor's value.
* For waves past the last anchor, extrapolates using the last two anchors.
*/
function piecewisePowerStat(wave, anchors) {
	if (!Number.isFinite(wave) || wave <= 1) return anchors[0].value;
	for (let i = 0; i < anchors.length - 1; i++) {
		const a = anchors[i];
		const b = anchors[i + 1];
		if (wave <= b.wave) {
			if (a.wave <= 0 || b.wave <= a.wave) return a.value;
			const exponent = Math.log(b.value / a.value) / Math.log(b.wave / a.wave);
			return a.value * Math.pow(wave / a.wave, exponent);
		}
	}
	const a = anchors[anchors.length - 2];
	const b = anchors[anchors.length - 1];
	if (b.wave <= a.wave) return b.value;
	const exponent = Math.log(b.value / a.value) / Math.log(b.wave / a.wave);
	return b.value * Math.pow(wave / b.wave, exponent);
}
const REFERENCE_TIER_1_DAMAGE_ANCHORS = [
	{
		wave: 1,
		value: 1.18
	},
	{
		wave: 10,
		value: 4.81
	},
	{
		wave: 20,
		value: 13.65
	},
	{
		wave: 30,
		value: 28.76
	},
	{
		wave: 40,
		value: 50.41
	},
	{
		wave: 50,
		value: 81.33
	},
	{
		wave: 60,
		value: 120.19
	},
	{
		wave: 70,
		value: 167.99
	},
	{
		wave: 80,
		value: 229.96
	},
	{
		wave: 90,
		value: 304.54
	},
	{
		wave: 100,
		value: 402.95
	},
	{
		wave: 150,
		value: 1100
	},
	{
		wave: 200,
		value: 2420
	},
	{
		wave: 250,
		value: 4620
	},
	{
		wave: 300,
		value: 7740
	},
	{
		wave: 400,
		value: 19180
	},
	{
		wave: 500,
		value: 38940
	},
	{
		wave: 750,
		value: 155440
	},
	{
		wave: 1e3,
		value: 482950
	}
];
const REFERENCE_TIER_1_HP_ANCHORS = [
	{
		wave: 1,
		value: 2.35
	},
	{
		wave: 10,
		value: 18.36
	},
	{
		wave: 20,
		value: 59.25
	},
	{
		wave: 30,
		value: 143.36
	},
	{
		wave: 40,
		value: 266.11
	},
	{
		wave: 50,
		value: 477.47
	},
	{
		wave: 60,
		value: 809.09
	},
	{
		wave: 70,
		value: 1170
	},
	{
		wave: 80,
		value: 1820
	},
	{
		wave: 90,
		value: 2780
	},
	{
		wave: 100,
		value: 4360
	},
	{
		wave: 150,
		value: 17190
	},
	{
		wave: 200,
		value: 54840
	},
	{
		wave: 250,
		value: 142350
	},
	{
		wave: 300,
		value: 323610
	},
	{
		wave: 400,
		value: 135e4
	},
	{
		wave: 500,
		value: 453e4
	},
	{
		wave: 750,
		value: 655e5
	},
	{
		wave: 1e3,
		value: 7421e5
	}
];
const FLTD_ENEMY_HP_SCALE = 16.67;
const DAMAGE_CURVE_SCALE = 75 / 9.045;
function flatlandBaseDamageAtLevel(totalDamageLevel) {
	if (!Number.isFinite(totalDamageLevel)) return 50;
	const level = Math.max(0, Math.min(6e3, Math.floor(totalDamageLevel)));
	if (level === 0) return 50;
	const raw = 4.73 + 4.2 * level + .115 * level * level;
	return Math.max(50, Math.round(raw * DAMAGE_CURVE_SCALE));
}
/** Front 1 (Tier 1) enemy damage for any wave — piecewise power interpolated. */
function front1EnemyDamage(wave) {
	return piecewisePowerStat(wave, REFERENCE_TIER_1_DAMAGE_ANCHORS) * 10;
}
/** Front 1 (Tier 1) enemy HP for any wave — piecewise power interpolated. */
function front1EnemyHp(wave) {
	return piecewisePowerStat(wave, REFERENCE_TIER_1_HP_ANCHORS) * FLTD_ENEMY_HP_SCALE;
}
/**
* Shared helper to calculate damage after armor reduction.
*/
function calculateEffectiveDamage(rawDamage, armor, armorPierce = 0, masteryBonus = 0, distanceMultiplier = 1, minDamage = 1) {
	const armorAfterPierce = Math.max(0, armor - Math.max(0, armorPierce));
	const masteryMultiplier = 1 + masteryBonus;
	return Math.max(minDamage, Math.floor(rawDamage * (1 - armorAfterPierce) * masteryMultiplier * distanceMultiplier));
}
const FRONT_STAT_MULTIPLIERS = {
	1: 1,
	2: 20,
	3: 60,
	4: 120,
	5: 240,
	6: 480,
	7: 960,
	8: 1920,
	9: 5760,
	10: 40320,
	11: 262e4,
	12: 1575e6,
	13: 1575e7,
	14: 1575e8,
	15: 1575e9,
	16: 1575e10
};
const FRONT_ALLOY_REWARD_MULTIPLIERS = {
	1: 1,
	2: 2.5,
	3: 5,
	4: 8,
	5: 12,
	6: 18,
	7: 26,
	8: 36,
	9: 50,
	10: 75,
	11: 115,
	12: 175,
	13: 260,
	14: 380,
	15: 550,
	16: 800
};
const TIER_MULTIPLIERS = (() => {
	const base = {};
	for (let front = 1; front <= 16; front++) {
		const statMul = FRONT_STAT_MULTIPLIERS[front] ?? 1;
		const alloyMul = FRONT_ALLOY_REWARD_MULTIPLIERS[front] ?? 1;
		let speed = 1;
		if (front === 2) speed = 1.15;
		else if (front === 3) speed = 1.3;
		else if (front === 4) speed = 1.45;
		else if (front === 5) speed = 1.5;
		else if (front >= 6) speed = Math.min(1.6, 1.5 + (front - 5) * .01);
		base[front] = {
			hp: statMul,
			attack: statMul,
			speed,
			reward: statMul,
			alloy: alloyMul
		};
	}
	return base;
})();
function getTierMultiplier(tier) {
	return TIER_MULTIPLIERS[Math.max(1, Math.min(16, Math.floor(tier)))] ?? TIER_MULTIPLIERS[1];
}
/** Permanent Alloy multiplier for a front (1.0 on Front 1, rising on harder fronts). */
function getFrontAlloyMultiplier(tier) {
	return getTierMultiplier(tier).alloy;
}
function waveSpeedMultiplier(wave) {
	return 1 + Math.min(.5, wave * .001);
}
function waveCashRewardMultiplier(wave) {
	const safeWave = Math.max(1, Math.floor(wave));
	if (safeWave < 10) return 1;
	if (safeWave <= 200) return 1 + Math.floor(safeWave / 10);
	return 21 + Math.floor((safeWave - 200) / 20);
}
function waveCoinRewardMultiplier(wave) {
	return 1 + wave * .03 + Math.pow(wave, 1.1) * 1e-4;
}
function bossHpMultiplier(_wave) {
	return 20;
}
function bossAttackMultiplier(wave) {
	return Math.min(8, 1.5 + wave * .01);
}
function bossRewardMultiplier(wave) {
	return Math.min(30, 5 + wave * .05);
}
const SPAWN_TICK_SECONDS = .125;
const SPAWN_CHANCE_EXPONENT = .5812919376;
const SPAWN_RATE_TABLE = Object.freeze([
	{
		wave: 1,
		spawnRate: 10,
		fast: 5,
		tank: 0,
		ranged: 0
	},
	{
		wave: 3,
		spawnRate: 11,
		fast: 5,
		tank: 2,
		ranged: 0
	},
	{
		wave: 6,
		spawnRate: 13,
		fast: 6,
		tank: 4,
		ranged: 1
	},
	{
		wave: 20,
		spawnRate: 15,
		fast: 7,
		tank: 6,
		ranged: 2
	},
	{
		wave: 40,
		spawnRate: 17,
		fast: 8,
		tank: 7,
		ranged: 3
	},
	{
		wave: 60,
		spawnRate: 19,
		fast: 9,
		tank: 8,
		ranged: 4
	},
	{
		wave: 80,
		spawnRate: 20,
		fast: 10,
		tank: 8,
		ranged: 5
	},
	{
		wave: 100,
		spawnRate: 22,
		fast: 10,
		tank: 9,
		ranged: 6
	},
	{
		wave: 150,
		spawnRate: 24,
		fast: 11,
		tank: 10,
		ranged: 6
	},
	{
		wave: 200,
		spawnRate: 26,
		fast: 11,
		tank: 11,
		ranged: 7
	},
	{
		wave: 250,
		spawnRate: 28,
		fast: 12,
		tank: 12,
		ranged: 7
	},
	{
		wave: 300,
		spawnRate: 30,
		fast: 12,
		tank: 13,
		ranged: 8
	},
	{
		wave: 400,
		spawnRate: 32,
		fast: 13,
		tank: 13,
		ranged: 9
	},
	{
		wave: 600,
		spawnRate: 34,
		fast: 13,
		tank: 14,
		ranged: 10
	},
	{
		wave: 800,
		spawnRate: 36,
		fast: 13,
		tank: 14,
		ranged: 11
	},
	{
		wave: 1e3,
		spawnRate: 37,
		fast: 14,
		tank: 15,
		ranged: 11
	},
	{
		wave: 1250,
		spawnRate: 38,
		fast: 15,
		tank: 16,
		ranged: 11
	},
	{
		wave: 1500,
		spawnRate: 39,
		fast: 15,
		tank: 16,
		ranged: 14
	},
	{
		wave: 2e3,
		spawnRate: 40,
		fast: 17,
		tank: 17,
		ranged: 14
	},
	{
		wave: 2500,
		spawnRate: 42,
		fast: 18,
		tank: 18,
		ranged: 15
	},
	{
		wave: 3e3,
		spawnRate: 44,
		fast: 19,
		tank: 19,
		ranged: 16
	},
	{
		wave: 3500,
		spawnRate: 46,
		fast: 20,
		tank: 19,
		ranged: 17
	},
	{
		wave: 4e3,
		spawnRate: 48,
		fast: 21,
		tank: 20,
		ranged: 18
	},
	{
		wave: 4500,
		spawnRate: 49,
		fast: 21,
		tank: 20,
		ranged: 19
	},
	{
		wave: 5e3,
		spawnRate: 50,
		fast: 22,
		tank: 20,
		ranged: 19
	},
	{
		wave: 5500,
		spawnRate: 52,
		fast: 23,
		tank: 21,
		ranged: 19
	},
	{
		wave: 6e3,
		spawnRate: 54,
		fast: 24,
		tank: 21,
		ranged: 20
	},
	{
		wave: 6500,
		spawnRate: 56,
		fast: 24,
		tank: 22,
		ranged: 21
	}
]);
function smoothSpawnChancePercent(wave) {
	const progress = Math.min(1, Math.max(0, (Math.max(1, Math.floor(wave)) - 1) / 999));
	return Math.min(56, 10 + 46 * Math.pow(progress, SPAWN_CHANCE_EXPONENT));
}
function spawnRateRowForWave(wave) {
	const visibleSpawnRate = Math.floor(smoothSpawnChancePercent(wave));
	let row = SPAWN_RATE_TABLE[0];
	for (const candidate of SPAWN_RATE_TABLE) if (visibleSpawnRate >= candidate.spawnRate) row = candidate;
	else break;
	return row;
}
function baseSpawnChancePercent(wave) {
	return smoothSpawnChancePercent(wave);
}
function spawnDensityMultiplier(front) {
	return 1 + .33 * Math.max(0, front - 1);
}
/**
* Hybrid cost for low-cap high-power upgrades: cost = floor(base × growth^level × (level+1)^exponent)
* This grows exponentially, making high levels prohibitively expensive.
* Used for capped powerful stats (fire rate, defense%, lifesteal, etc.)
*/
function hybridCost(base, growth, exponent, level) {
	return Math.floor(base * Math.pow(growth, level) * Math.pow(level + 1, exponent));
}
/**
* Clean early-game cost: round(base × growth^level)
* Uses round() instead of floor() to avoid repeated flat costs at very early levels.
*/
function roundedCost(base, growth, level) {
	return Math.round(base * Math.pow(growth, level));
}
/**
* Tower-like Field Upgrade cost for the cost of buying a specific 1-based level.
*/
function towerLikeFieldUpgradeCost(levelToBuy, baseCost, costPower = 1.2, costGrowth = 1.05) {
	const level = Math.max(1, Math.floor(levelToBuy));
	return Math.max(1, Math.round(baseCost * Math.pow(level, costPower) * Math.pow(costGrowth, level - 1)));
}
function additiveEffect(perLevel, level, cap) {
	const raw = level * perLevel;
	return cap !== void 0 ? Math.min(raw, cap) : raw;
}
const ENEMY_BASE_STATS = {
	["normal"]: {
		hp: 45,
		speed: 65,
		attack: 22,
		attackRange: 30,
		attackCooldown: 1.5,
		size: 16
	},
	["fast"]: {
		hp: 22,
		speed: 65,
		attack: 11,
		attackRange: 25,
		attackCooldown: 1,
		size: 13
	},
	["tank"]: {
		hp: 140,
		speed: 65,
		attack: 33,
		attackRange: 30,
		attackCooldown: 2,
		size: 24
	},
	["ranged"]: {
		hp: 34,
		speed: 50,
		attack: 18,
		attackRange: 179,
		attackCooldown: 2.5,
		size: 15
	},
	["boss"]: {
		hp: 800,
		speed: 30,
		attack: 55,
		attackRange: 50,
		attackCooldown: 1.5,
		size: 40
	}
};
const ENEMY_TYPE_MODIFIERS = {
	["normal"]: {
		hp: 1,
		attack: 1,
		speed: 1,
		reward: 1
	},
	["fast"]: {
		hp: .8,
		attack: 1,
		speed: 1.8,
		reward: 1.3
	},
	["tank"]: {
		hp: 5,
		attack: 1.5,
		speed: .55,
		reward: 2.2
	},
	["ranged"]: {
		hp: .5,
		attack: 1.2,
		speed: .8,
		reward: 1.7
	},
	["boss"]: {
		hp: 20,
		attack: 1,
		speed: 1,
		reward: 1
	}
};
const ENEMY_BASE_ARMOR = {
	["normal"]: 0,
	["fast"]: 0,
	["tank"]: 0,
	["ranged"]: 0,
	["boss"]: 0
};
/** Front-aware enemy armor fraction for a given wave (capped later by type). */
function frontEnemyArmor(front, wave, isBoss) {
	if (front <= 4) return 0;
	if (front === 5) {
		if (wave < 100) return 0;
		const t = Math.min(1, (wave - 100) / 200);
		return (isBoss ? .15 : .08) + t * .15;
	}
	if (front <= 8) {
		if (wave < 30) return 0;
		const t = Math.min(1, (wave - 30) / 200);
		return (isBoss ? .2 : .12) + t * .2;
	}
	const t = Math.min(1, wave / 200);
	return (isBoss ? .28 : .18) + t * .22;
}
/**
* Front-aware damage-type resistances (0–1 per type). Empty before Front 9 —
* the only state Perimeter/Redline ever see. Scaffolded for Front 9+ so the
* damage pipeline and UI can display resistances without a later schema change.
* Values are PLACEHOLDER and intentionally mild; not a tuned elemental system.
*/
function frontEnemyResistances(front, wave) {
	if (front < 9) return {};
	const t = Math.min(.5, .1 + wave / 1e3);
	if (front <= 12) return { ["thermal"]: t * .6 };
	const immune = front >= 16 ? 1 : t;
	return {
		["thermal"]: t,
		["arc"]: t * .8,
		["void"]: immune
	};
}
const ENEMY_BASE_CASH_REWARD = {
	["normal"]: 1,
	["fast"]: 1,
	["tank"]: 1,
	["ranged"]: 1,
	["boss"]: 1
};
const ENEMY_BASE_COIN_REWARD = {
	["normal"]: 0,
	["fast"]: 0,
	["tank"]: 0,
	["ranged"]: 0,
	["boss"]: 5
};
const ENEMY_SHAPES = {
	["normal"]: "square",
	["fast"]: "diamond",
	["tank"]: "hexagon",
	["ranged"]: "triangle",
	["boss"]: "pentagon"
};
const ENEMY_COLORS = {
	["normal"]: 65535,
	["fast"]: 4521864,
	["tank"]: 8930559,
	["ranged"]: 0xff8844,
	["boss"]: 0xff44aa
};
function computeEnemyConfig(type, wave, tier = 1, isShiny = false) {
	const base = ENEMY_BASE_STATS[type];
	const mod = ENEMY_TYPE_MODIFIERS[type];
	const tierMul = getTierMultiplier(tier);
	const isBoss = type === "boss";
	const refHp = front1EnemyHp(wave);
	const refAtk = front1EnemyDamage(wave);
	const spdMul = waveSpeedMultiplier(wave);
	const cashMul = waveCashRewardMultiplier(wave);
	const coinMul = waveCoinRewardMultiplier(wave);
	let hp;
	let damage;
	let speed;
	let cashReward;
	let coinReward;
	if (isBoss) {
		hp = Math.floor(refHp * bossHpMultiplier(wave) * tierMul.hp);
		damage = Math.floor(refAtk * bossAttackMultiplier(wave) * mod.attack * tierMul.attack);
		speed = base.speed * spdMul * mod.speed * tierMul.speed;
		const normalCash = ENEMY_BASE_CASH_REWARD["normal"] * cashMul;
		cashReward = Math.floor(normalCash * bossRewardMultiplier(wave) * tierMul.reward);
		coinReward = Math.floor(ENEMY_BASE_COIN_REWARD["boss"] * coinMul * tierMul.reward);
	} else {
		hp = Math.floor(refHp * mod.hp * tierMul.hp);
		damage = Math.floor(refAtk * mod.attack * tierMul.attack);
		speed = base.speed * spdMul * mod.speed * tierMul.speed;
		cashReward = Math.floor(ENEMY_BASE_CASH_REWARD[type] * cashMul * mod.reward * tierMul.reward);
		coinReward = Math.floor(ENEMY_BASE_COIN_REWARD[type] * coinMul * tierMul.reward);
	}
	const armor = Math.min(ENEMY_BASE_ARMOR[type] + frontEnemyArmor(tier, wave, isBoss), isBoss ? .55 : .45);
	const effectiveCashReward = isShiny ? Math.max(1, Math.floor(cashReward * 2)) : Math.max(1, cashReward);
	const effectiveCoinReward = isShiny ? Math.max(1, getShinyAlloyReward(wave)) : Math.max(0, coinReward);
	const effectiveColor = isShiny ? SHINY_COLOR_OVERRIDE : ENEMY_COLORS[type];
	return {
		hp,
		maxHp: hp,
		speed: Math.max(10, speed),
		damage: Math.max(1, damage),
		armor,
		attackRange: base.attackRange,
		attackCooldown: base.attackCooldown,
		size: isBoss ? Math.min(60, base.size + Math.floor(wave * .1)) : base.size,
		color: effectiveColor,
		shape: ENEMY_SHAPES[type],
		cashReward: effectiveCashReward,
		coinReward: effectiveCoinReward,
		isShiny,
		resistances: frontEnemyResistances(tier, wave)
	};
}
function enemySpawnWeightsForWave(wave) {
	const row = spawnRateRowForWave(wave);
	const basic = Math.max(0, 100 - row.fast - row.tank - row.ranged);
	return {
		["normal"]: basic,
		["fast"]: row.fast,
		["tank"]: row.tank,
		["ranged"]: row.ranged
	};
}
/**
* Enemy types eligible for random spawn on a given wave.
*
* The returned array is intentionally weighted by duplicate entries. It mirrors
* The Tower's spawn-rate table: the total spawn pressure rises separately from
* the Basic/Fast/Tank/Ranged mix, and later waves naturally replace Basic spawns
* with more specialized enemies.
*/
function availableEnemyTypes(wave, _front = 1) {
	const weights = enemySpawnWeightsForWave(wave);
	const types = [];
	for (let i = 0; i < weights["normal"]; i++) types.push("normal");
	for (let i = 0; i < weights["fast"]; i++) types.push("fast");
	for (let i = 0; i < weights["tank"]; i++) types.push("tank");
	for (let i = 0; i < weights["ranged"]; i++) types.push("ranged");
	return types.length > 0 ? types : ["normal"];
}
/** Alloy reward for killing a shiny enemy — flat 2, independent of wave. */
function getShinyAlloyReward(_wave) {
	return 2;
}
/** Override color for shiny enemies — a golden/white tint. */
const SHINY_COLOR_OVERRIDE = 0xffd700;
/** Kill-count thresholds for mastery levels 1–5. */
const MASTERY_THRESHOLDS = [
	100,
	1e3,
	1e4,
	1e5,
	1e6
];
/** 0–5: how many mastery levels have been earned for this kill count. */
function getMasteryLevel(kills) {
	let level = 0;
	for (const t of MASTERY_THRESHOLDS) if (kills >= t) level++;
	else break;
	return level;
}
/** Damage bonus multiplier addend: +0.01 per mastery level (0.0–0.05). */
function getMasteryBonus(kills) {
	return getMasteryLevel(kills) * .01;
}
// src/lib/game/engine/gameConfig.ts
const GAME_CONFIG = {
	VIEW_WIDTH: 800,
	VIEW_HEIGHT: 800,
	TOWER_SIZE: 22,
	ENEMY_SPAWN_MARGIN: 0,
	PROJECTILE_SPEED: 900,
	DAMAGE_NUMBER_LIFETIME: 1.2,
	PARTICLE_LIFETIME: .8,
	MAX_PARTICLES: 100,
	MAX_DAMAGE_NUMBERS: 30,
	AUTOSAVE_INTERVAL: 1e4,
	UI_SNAPSHOT_INTERVAL: 150,
	CLAMP_DELTA: .1,
	/** Fixed simulation step for server-replayable ranked challenge runs. */
	VERIFIED_STEP_SECONDS: 1 / 60,
	BACKGROUND_STARS: 80,
	BACKGROUND_GRID_SIZE: 60,
	CANVAS_BG: 460818,
	NEON_CYAN: 65535,
	NEON_BLUE: 4491519,
	NEON_VIOLET: 8930559,
	NEON_PINK: 0xff44aa,
	NEON_GREEN: 4521864,
	NEON_ORANGE: 0xff8844,
	NEON_RED: 0xff4444,
	NEON_YELLOW: 0xffdd44,
	BEAM_COLOR: 65535,
	GLOW_ALPHA: .3,
	PROJECTILE_TRAIL_LENGTH: 6,
	MIN_SCREEN_SHAKE: .5,
	MAX_SCREEN_SHAKE: 8,
	SHAKE_DECAY: .85,
	SPEED_PRESETS: [
		1,
		2,
		3,
		5
	],
	/** Lifetime of a death-effect proxy in seconds (200ms feel). */
	DEATH_FX_LIFETIME: .2,
	/** Lifetime used when reduced motion / low-effects are on (snappier). */
	DEATH_FX_LIFETIME_REDUCED: .12,
	/** Hard cap so a wave of instant kills cannot flood the layer. */
	MAX_DEATH_FX: 60,
	/** Counts at which the chain text colour / pulse escalates. The high tiers
	*  (500+) drive the "cooler the longer" HUD effects, with fire from 1000. */
	KILLSTREAK_TIERS: [
		5,
		10,
		25,
		50,
		100,
		500,
		1e3,
		5e3,
		1e4
	],
	/** Hard cap so a long idle run cannot overflow best-count display. */
	KILLSTREAK_MAX: 99999
};
/**
* Default tower stats for a fresh run (before workshop/battle upgrades).
* Workshop upgrades increase these baseline values.
*/
function getDefaultTowerStats() {
	return {
		damage: 50,
		fireRate: 1,
		range: 180,
		multishotChance: 0,
		multishotCount: 1,
		critChance: .01,
		critMultiplier: 1.3,
		defensePercent: 0,
		defenseAbsolute: 0,
		regen: 0,
		lifesteal: 0,
		thorns: 0
	};
}
// src/lib/game/balance/battleUpgrades.ts
/**
* Field upgrade cost curve — "The Tower"-style.
*
* Every Field upgrade now uses the gentle `towerLike` curve with a near-linear
* shape (costExponent 1.0) and a very small per-level compounding (costGrowth
* ~1.01) so early levels stay cheap and big numbers arrive only deep in. The
* anchor is Damage: buying level 36 costs ~$179, matching the original (where it
* used to cost ~$12,000). `baseCost` is the only per-upgrade lever and scales
* with how powerful one level of the upgrade is.
*/
const BATTLE_UPGRADE_DEFS = [
	{
		id: "damage",
		name: "Damage",
		description: "Increases player base Damage following a smooth progression curve.",
		icon: "⚡",
		category: "offense",
		maxLevel: 999,
		baseCost: 3.5,
		costGrowth: 1.01,
		costExponent: 1,
		effectPerLevel: 25,
		costModel: "towerLike"
	},
	{
		id: "fireRate",
		name: "Attack Speed",
		description: "+0.05 attacks per second per level.",
		icon: "🔥",
		category: "offense",
		maxLevel: 399,
		baseCost: 4,
		costGrowth: 1.012,
		costExponent: 1,
		effectPerLevel: .05,
		costModel: "towerLike"
	},
	{
		id: "range",
		name: "Range",
		description: "+2 range per level. Unlocks via Extended Tower Optics.",
		icon: "🎯",
		category: "offense",
		maxLevel: 199,
		baseCost: 3,
		costGrowth: 1.012,
		costExponent: 1,
		effectPerLevel: 2,
		costModel: "towerLike",
		requiredBlueprint: "extendedCoreOptics"
	},
	{
		id: "multishot",
		name: "Multishot Chance",
		description: "+0.6% chance per level to fire extra projectiles. Caps at 50%.",
		icon: "🎲",
		category: "offense",
		maxLevel: 84,
		baseCost: 5,
		costGrowth: 1.012,
		costExponent: 1,
		effectPerLevel: .006,
		effectCap: .5,
		costModel: "towerLike",
		requiredBlueprint: "splitBeamGeometry"
	},
	{
		id: "multishotProjectiles",
		name: "Multishot Targets",
		description: "+1 extra projectile when Multishot triggers.",
		icon: "💥",
		category: "offense",
		maxLevel: 14,
		baseCost: 60,
		costGrowth: 1.05,
		costExponent: 1,
		effectPerLevel: 1,
		costModel: "towerLike",
		requiredBlueprint: "splitBeamGeometry"
	},
	{
		id: "critChance",
		name: "Crit Chance",
		description: "+1% crit chance per level. Combined crit chance caps at 75%.",
		icon: "⭐",
		category: "offense",
		maxLevel: 75,
		baseCost: 4,
		costGrowth: 1.012,
		costExponent: 1,
		effectPerLevel: .01,
		effectCap: .75,
		costModel: "towerLike"
	},
	{
		id: "critMultiplier",
		name: "Crit Multiplier",
		description: "+0.10x crit damage per level.",
		icon: "✨",
		category: "offense",
		maxLevel: 49,
		baseCost: 5,
		costGrowth: 1.012,
		costExponent: 1,
		effectPerLevel: .1,
		costModel: "towerLike"
	},
	{
		id: "maxHp",
		name: "Max HP",
		description: "Max HP on a rising curve — +100 early, scaling toward ~+500 per level deep in.",
		icon: "❤️",
		category: "defense",
		maxLevel: 399,
		baseCost: 4,
		costGrowth: 1.01,
		costExponent: 1,
		effectPerLevel: 100,
		costModel: "towerLike"
	},
	{
		id: "defense",
		name: "Defense Abs",
		description: "Flat -0.5 damage per hit after defense%. Minimum 1 damage.",
		icon: "🛡️",
		category: "defense",
		maxLevel: 199,
		baseCost: 4,
		costGrowth: 1.012,
		costExponent: 1,
		effectPerLevel: .5,
		costModel: "towerLike",
		requiredBlueprint: "platedCoreShell"
	},
	{
		id: "defensePercent",
		name: "Defense %",
		description: "-1% incoming damage per level. Caps at 50%.",
		icon: "🔰",
		category: "defense",
		maxLevel: 50,
		baseCost: 7,
		costGrowth: 1.012,
		costExponent: 1,
		effectPerLevel: .01,
		effectCap: .5,
		costModel: "towerLike",
		requiredBlueprint: "phaseDampener"
	},
	{
		id: "regen",
		name: "Regen",
		description: "HP/sec on a rising curve — +0.5 early, scaling toward ~+1.0 per level. First level enables regen.",
		icon: "💚",
		category: "defense",
		maxLevel: 20,
		baseCost: 5,
		costGrowth: 1.012,
		costExponent: 1,
		effectPerLevel: .5,
		effectCap: 15,
		costModel: "towerLike"
	},
	{
		id: "lifesteal",
		name: "Lifesteal",
		description: "+0.2% of damage healed per level. Caps at 5%. Deep progression sustain.",
		icon: "🩸",
		category: "defense",
		maxLevel: 24,
		baseCost: 12,
		costGrowth: 1.02,
		costExponent: 1,
		effectPerLevel: .002,
		effectCap: .05,
		costModel: "towerLike",
		requiredBlueprint: "energyReclaimer"
	},
	{
		id: "thorns",
		name: "Thorns",
		description: "+2 reflected damage per hit per level. Bosses take 50%.",
		icon: "🌵",
		category: "defense",
		maxLevel: 49,
		baseCost: 4,
		costGrowth: 1.012,
		costExponent: 1,
		effectPerLevel: 2,
		costModel: "towerLike",
		requiredBlueprint: "reactiveSurface"
	},
	{
		id: "energyAmp",
		name: "Energy Amp",
		description: "+2% energy per kill per level. Unlocks via Energy Condenser.",
		icon: "⚡",
		category: "utility",
		maxLevel: 199,
		baseCost: 4,
		costGrowth: 1.012,
		costExponent: 1,
		effectPerLevel: .02,
		costModel: "towerLike",
		requiredBlueprint: "energyCondenser"
	},
	{
		id: "alloyPerWave",
		name: "Alloy/Wave",
		description: "+1 bonus Alloy per wave cleared per level.",
		icon: "🔩",
		category: "utility",
		maxLevel: 299,
		baseCost: 6,
		costGrowth: 1.012,
		costExponent: 1,
		effectPerLevel: 1,
		costModel: "towerLike",
		requiredBlueprint: "alloyExtraction"
	},
	{
		id: "cashPerWave",
		name: "Energy/Wave",
		description: "+4 bonus energy per wave cleared per level.",
		icon: "💎",
		category: "utility",
		maxLevel: 299,
		baseCost: 4,
		costGrowth: 1.012,
		costExponent: 1,
		effectPerLevel: 4,
		costModel: "towerLike",
		requiredBlueprint: "energyCondenser"
	}
];
const defMap$3 = /* @__PURE__ */ new Map();
for (const def of BATTLE_UPGRADE_DEFS) defMap$3.set(def.id, def);
function getBattleUpgradeCost(id, level) {
	const def = defMap$3.get(id);
	if (!def) return 1e400;
	if (def.costModel === "towerLike") return towerLikeFieldUpgradeCost(level + 1, def.baseCost, def.costExponent, def.costGrowth);
	if (def.costExponent === 0) return roundedCost(def.baseCost, def.costGrowth, level);
	return hybridCost(def.baseCost, def.costGrowth, def.costExponent, level);
}
function getBattleUpgradeEffect(id, level) {
	if (id === "damage") return flatlandBaseDamageAtLevel(level);
	const def = defMap$3.get(id);
	if (!def) return 0;
	if (id === "maxHp" || id === "regen") {
		const L = Math.max(0, Math.floor(level));
		const quad = id === "maxHp" ? .5 : 5 / 380;
		const total = def.effectPerLevel * L + quad * L * (L - 1);
		return def.effectCap != null ? Math.min(def.effectCap, total) : total;
	}
	return additiveEffect(def.effectPerLevel, level, def.effectCap);
}
function buildBattleUpgradeList() {
	return BATTLE_UPGRADE_DEFS.map((def) => ({
		id: def.id,
		name: def.name,
		description: def.description,
		category: def.category,
		level: 0,
		maxLevel: def.maxLevel,
		cost: (level) => getBattleUpgradeCost(def.id, level),
		icon: def.icon,
		requiredBlueprint: def.requiredBlueprint
	}));
}
// src/lib/game/balance/labs.ts
const LAB_DEFS = [
	{
		id: "damageResearch",
		name: "Damage Research",
		description: "+5% damage per level. Multiplies all damage sources. Primary long-term scaling.",
		icon: "🔬",
		maxLevel: 199,
		baseCost: 200,
		costGrowth: 1.3,
		costExponent: .45,
		effectPerLevel: .05,
		unlockWave: 25,
		baseDurationMs: 3e4,
		durationGrowth: 1.6
	},
	{
		id: "attackSpeedResearch",
		name: "Attack Speed Research",
		description: "+3% fire rate per level. Multiplies attack speed.",
		icon: "⚡",
		maxLevel: 149,
		baseCost: 200,
		costGrowth: 1.32,
		costExponent: .48,
		effectPerLevel: .03,
		unlockWave: 50,
		baseDurationMs: 45e3,
		durationGrowth: 1.6
	},
	{
		id: "healthResearch",
		name: "Health Research",
		description: "+5% max HP per level. Multiplies all HP sources.",
		icon: "❤️",
		maxLevel: 199,
		baseCost: 200,
		costGrowth: 1.3,
		costExponent: .45,
		effectPerLevel: .05,
		unlockWave: 25,
		baseDurationMs: 3e4,
		durationGrowth: 1.6
	},
	{
		id: "alloyEfficiency",
		name: "Alloy Research",
		description: "+3% alloy gain per level. More alloy from all sources.",
		icon: "🔩",
		maxLevel: 199,
		baseCost: 200,
		costGrowth: 1.3,
		costExponent: .45,
		effectPerLevel: .03,
		unlockWave: 50,
		baseDurationMs: 45e3,
		durationGrowth: 1.6
	},
	{
		id: "energyEfficiency",
		name: "Energy Research",
		description: "+3% energy gain per level. More energy from kills and waves.",
		icon: "⚡",
		maxLevel: 199,
		baseCost: 200,
		costGrowth: 1.3,
		costExponent: .45,
		effectPerLevel: .03,
		unlockWave: 50,
		baseDurationMs: 45e3,
		durationGrowth: 1.6
	}
];
const defMap$2 = /* @__PURE__ */ new Map();
for (const def of LAB_DEFS) defMap$2.set(def.id, def);
function getLabCost(id, level) {
	const def = defMap$2.get(id);
	if (!def) return 1e400;
	return hybridCost(def.baseCost, def.costGrowth, def.costExponent, level);
}
/** Level is clamped to [0, maxLevel] so hand-edited saves cannot produce uncapped multipliers. */
function getLabEffect(id, level) {
	const def = defMap$2.get(id);
	if (!def) return 0;
	return (Number.isFinite(level) && level >= 0 ? Math.min(Math.floor(level), def.maxLevel) : 0) * def.effectPerLevel;
}
function getLabMultiplier(labLevels) {
	const lab = labLevels;
	return {
		dmg: 1 + getLabEffect("damageResearch", lab["damageResearch"] ?? 0),
		fireRate: 1 + getLabEffect("attackSpeedResearch", lab["attackSpeedResearch"] ?? 0),
		hp: 1 + getLabEffect("healthResearch", lab["healthResearch"] ?? 0),
		alloy: 1 + getLabEffect("alloyEfficiency", lab["alloyEfficiency"] ?? 0),
		energy: 1 + getLabEffect("energyEfficiency", lab["energyEfficiency"] ?? 0)
	};
}
LAB_DEFS.map((def) => ({
	id: def.id,
	name: def.name,
	description: def.description,
	level: 0,
	maxLevel: def.maxLevel,
	cost: (level) => getLabCost(def.id, level),
	icon: def.icon
}));
// src/lib/game/systems/towerSystem.ts
/**
* towerSystem.ts — Tower state, layered defense, sustain.
*
* Damage: raw → defense% → defenseAbs → minFloor
* Healing: regen (per sec) + lifesteal (% of dmg dealt) capped at maxHP
* Thorns: reflect on melee hit
*
* SHARED UPGRADE MODEL (v15):
* Combat stats come from ONE curve — the Field (battle) upgrade curve. The Forge
* seeds a run's battleUpgrades with its permanent starting levels, then in-run
* Field purchases increment from there. So a stat's value depends only on its
* total battle level: there is no separate Forge bonus layer. Lab/Research
* multipliers compound on top (Damage/FireRate/HP), exactly as before.
*/
/**
* Compute tower stats + maxHp from the run's total battle levels (Forge-seeded
* + bought this run) on the shared curve, with lab multipliers applied.
*/
function computeTowerStats(state, lab) {
	const bu = state.battleUpgrades;
	const b = (id) => bu[id] ?? 0;
	const fx = (id) => getBattleUpgradeEffect(id, b(id));
	return {
		stats: {
			damage: fx("damage") * lab.dmg,
			fireRate: (1 + fx("fireRate")) * lab.fireRate,
			range: 180 + fx("range"),
			multishotChance: fx("multishot"),
			multishotCount: 1 + fx("multishotProjectiles"),
			critChance: Math.min(.75, .01 + fx("critChance")),
			critMultiplier: 1.3 + fx("critMultiplier"),
			defensePercent: Math.min(.5, fx("defensePercent")),
			defenseAbsolute: fx("defense"),
			regen: fx("regen"),
			lifesteal: Math.min(.15, fx("lifesteal")),
			thorns: fx("thorns")
		},
		maxHp: Math.floor((100 + fx("maxHp")) * lab.hp)
	};
}
function createTowerState(state) {
	const { stats, maxHp } = computeTowerStats(state, getLabMultiplier(state.labLevels));
	return {
		position: {
			x: GAME_CONFIG.VIEW_WIDTH / 2,
			y: GAME_CONFIG.VIEW_HEIGHT / 2
		},
		hp: maxHp,
		maxHp,
		stats,
		fireTimer: 0,
		alive: true
	};
}
function applyBattleUpgrades(state) {
	const tower = state.tower;
	const { stats, maxHp } = computeTowerStats(state, getLabMultiplier(state.labLevels));
	Object.assign(tower.stats, stats);
	const oldMaxHp = tower.maxHp;
	tower.maxHp = maxHp;
	const hpGain = Math.max(0, tower.maxHp - oldMaxHp);
	tower.hp = Math.min(tower.hp + hpGain, tower.maxHp);
}
function applyRegen(state, dt) {
	const regen = state.tower.stats.regen;
	if (regen > 0 && state.tower.hp < state.tower.maxHp) state.tower.hp = Math.min(state.tower.maxHp, state.tower.hp + regen * dt);
}
function applyLifesteal(state, damageDealt) {
	const lifesteal = state.tower.stats.lifesteal;
	if (lifesteal > 0 && damageDealt > 0) {
		const heal = Math.floor(damageDealt * lifesteal);
		if (heal > 0) state.tower.hp = Math.min(state.tower.maxHp, state.tower.hp + heal);
	}
}
/** Returns true if the enemy was killed by Thorns so the caller can handle rewards. */
function applyThorns(state, enemy) {
	const thorns = state.tower.stats.thorns;
	if (thorns <= 0) return false;
	const thornDmg = enemy.isBoss ? Math.floor(thorns * .5) : thorns;
	if (thornDmg <= 0) return false;
	enemy.hp -= thornDmg;
	state.totalDamageDealt += thornDmg;
	if (enemy.hp <= 0) {
		enemy.alive = false;
		enemy.hp = 0;
		return true;
	}
	return false;
}
/** Layered damage formula: raw → def% → defAbs → minFloor */
function computeDamageToTower(rawDamage, state, isBoss) {
	const defPct = state.tower.stats.defensePercent;
	const defAbs = state.tower.stats.defenseAbsolute;
	const afterPct = Math.max(0, rawDamage * (1 - defPct));
	const wave = state.wave.currentWave;
	const dmgFloor = isBoss ? Math.max(5, Math.floor(wave * .5)) : 1;
	return Math.max(dmgFloor, Math.floor(afterPct - defAbs));
}
function damageTower(state, rawDamage, isBoss = false, sourceType) {
	if (!state.tower.alive) return;
	const dmg = computeDamageToTower(rawDamage, state, isBoss);
	const hpBefore = state.tower.hp;
	state.tower.hp = Math.max(0, state.tower.hp - dmg);
	state.towerDamageTaken = (state.towerDamageTaken ?? 0) + Math.min(hpBefore, dmg);
	if (sourceType) state.lastTowerDamageSource = sourceType;
	if (dmg > 0 && state.firstTowerDamageWave === 0) state.firstTowerDamageWave = Math.max(1, state.wave.currentWave);
	if (dmg > 0 && state.killstreak?.count > 0) {
		state.killstreak.count = 0;
		state.killstreak.lastMilestone = 0;
	}
	if (hpBefore > 0 && state.tower.hp <= 0) {
		state.tower.alive = false;
		state.gameOver = true;
		state.runActive = false;
	}
}
// src/lib/game/balance/workshopUpgrades.ts
const WORKSHOP_UPGRADE_DEFS = [
	{
		id: "baseDamage",
		name: "Damage",
		description: "+5 base damage per level. Front-loaded for early impact.",
		icon: "⚡",
		maxLevel: 999999,
		costType: "polynomial",
		baseCost: 30,
		costParam1: 1.6,
		effectPerLevel: 5,
		targetStat: "damage"
	},
	{
		id: "baseFireRate",
		name: "Attack Speed",
		description: "+0.1 base attacks/sec per level. Caps at 10/s before Research.",
		icon: "🔥",
		maxLevel: 90,
		costType: "hybrid",
		baseCost: 30,
		costParam1: 1.18,
		costParam2: .55,
		effectPerLevel: .1,
		effectCap: 9,
		targetStat: "fireRate"
	},
	{
		id: "baseRange",
		name: "Range",
		description: "+0.5 base range per level.",
		icon: "🎯",
		maxLevel: 79,
		costType: "hybrid",
		baseCost: 35,
		costParam1: 1.2,
		costParam2: .55,
		effectPerLevel: .5,
		targetStat: "range",
		requiredBlueprint: "extendedCoreOptics"
	},
	{
		id: "startingHp",
		name: "Health",
		description: "+10 max HP per level. Front-loaded for early survivability.",
		icon: "❤️",
		maxLevel: 6e3,
		costType: "polynomial",
		baseCost: 20,
		costParam1: 1.55,
		effectPerLevel: 10,
		targetStat: "hp"
	},
	{
		id: "defenseAbsolute",
		name: "Defense Abs",
		description: "+0.3 flat damage reduction per level after defense%.",
		icon: "🛡️",
		maxLevel: 5e3,
		costType: "polynomial",
		baseCost: 30,
		costParam1: 1.58,
		effectPerLevel: .3,
		targetStat: "defenseAbsolute",
		requiredBlueprint: "platedCoreShell"
	},
	{
		id: "regen",
		name: "Regen",
		description: "+0.3 HP/sec per level. Many levels for meaningful sustain.",
		icon: "💚",
		maxLevel: 5e3,
		costType: "polynomial",
		baseCost: 25,
		costParam1: 1.57,
		effectPerLevel: .3,
		targetStat: "regen"
	},
	{
		id: "defensePercent",
		name: "Defense %",
		description: "+1% damage reduction per level. Caps at 50%. Steep cost.",
		icon: "🔰",
		maxLevel: 49,
		costType: "hybrid",
		baseCost: 60,
		costParam1: 1.22,
		costParam2: .6,
		effectPerLevel: .01,
		effectCap: .5,
		targetStat: "defensePercent",
		requiredBlueprint: "phaseDampener"
	},
	{
		id: "lifesteal",
		name: "Lifesteal",
		description: "+0.5% lifesteal per level. Caps at 10%. Very expensive.",
		icon: "🩸",
		maxLevel: 19,
		costType: "hybrid",
		baseCost: 100,
		costParam1: 1.35,
		costParam2: .65,
		effectPerLevel: .005,
		effectCap: .1,
		targetStat: "lifesteal",
		requiredBlueprint: "energyReclaimer"
	},
	{
		id: "thorns",
		name: "Thorns",
		description: "+1 reflected damage per level. Bosses take 50%.",
		icon: "🌵",
		maxLevel: 99,
		costType: "hybrid",
		baseCost: 40,
		costParam1: 1.2,
		costParam2: .52,
		effectPerLevel: 1,
		targetStat: "thorns",
		requiredBlueprint: "reactiveSurface"
	},
	{
		id: "coinBonus",
		name: "Alloy Boost",
		description: "+1% global Alloy income per level.",
		icon: "🪙",
		maxLevel: 1e3,
		costType: "polynomial",
		baseCost: 50,
		costParam1: 1.7,
		effectPerLevel: .01,
		targetStat: "coinBonus",
		requiredBlueprint: "alloyExtraction"
	},
	{
		id: "energyBonus",
		name: "Energy Bonus",
		description: "+1% energy income per level. 1000 levels for 10× energy.",
		icon: "⚡",
		maxLevel: 1e3,
		costType: "polynomial",
		baseCost: 35,
		costParam1: 1.65,
		effectPerLevel: .01,
		targetStat: "cashBonus",
		requiredBlueprint: "energyCondenser"
	},
	{
		id: "critBonus",
		name: "Crit Bonus",
		description: "+0.5% base crit chance per level.",
		icon: "⭐",
		maxLevel: 49,
		costType: "hybrid",
		baseCost: 50,
		costParam1: 1.24,
		costParam2: .55,
		effectPerLevel: .005,
		targetStat: "critChance",
		requiredBlueprint: "criticalTargeting"
	},
	{
		id: "startingEnergy",
		name: "Starting Energy",
		description: "+4 starting energy per level.",
		icon: "⚡",
		maxLevel: 99,
		costType: "hybrid",
		baseCost: 25,
		costParam1: 1.22,
		costParam2: .5,
		effectPerLevel: 4,
		targetStat: "startingCash",
		requiredBlueprint: "deploymentReserves"
	}
];
const defMap$1 = /* @__PURE__ */ new Map();
for (const def of WORKSHOP_UPGRADE_DEFS) defMap$1.set(def.id, def);
function getWorkshopUpgradeEffect(id, level) {
	const def = defMap$1.get(id);
	if (!def) return 0;
	return additiveEffect(def.effectPerLevel, level, def.effectCap);
}
// src/lib/game/systems/economySystem.ts
/** Energy from a kill — scales with wave, workshop, lab, and Energy Amp. */
function calculateEnergyFromKill(state, baseReward) {
	const wsEnergyMult = 1 + getWorkshopUpgradeEffect("energyBonus", state.workshopUpgrades["energyBonus"] ?? 0);
	const lab = getLabMultiplier(state.labLevels);
	const battleBonus = (state.battleUpgrades["energyAmp"] ?? 0) * .02;
	return Math.floor(baseReward * wsEnergyMult * lab.energy * (1 + battleBonus));
}
/** Combined global Alloy income multiplier for this run/front. */
function getAlloyIncomeMultiplier(state) {
	const wsAlloyMult = 1 + getWorkshopUpgradeEffect("coinBonus", state.workshopUpgrades["coinBonus"] ?? 0);
	const lab = getLabMultiplier(state.labLevels);
	const front = getFrontAlloyMultiplier(state.tier ?? 1);
	return wsAlloyMult * lab.alloy * front;
}
/**
* Wave completion alloy — progressive curve:
*   Wave 1-10:   wave × 0.5
*   Wave 11-25:  wave × 0.8
*   Wave 26+:    wave × 1.2
* Alloy/Wave adds a flat base reward before global multipliers.
*/
function getWaveCoinReward(state, wave) {
	const alloyWaveBonus = getBattleUpgradeEffect("alloyPerWave", state.battleUpgrades["alloyPerWave"] ?? 0);
	let baseReward = 0;
	if (wave <= 10) baseReward = 3;
	else if (wave <= 25) baseReward = 4;
	else baseReward = Math.floor(wave * .2);
	return Math.floor((baseReward + alloyWaveBonus) * getAlloyIncomeMultiplier(state));
}
/** Boss kill bonus alloy. */
function getBossCoinReward(state) {
	return Math.floor(5 * getAlloyIncomeMultiplier(state));
}
/** Starting energy for a deployment. */
function getStartingEnergy(state) {
	return 100 + getWorkshopUpgradeEffect("startingEnergy", state.workshopUpgrades["startingEnergy"] ?? 0);
}
/** Energy bonus on wave completion (driven by the Energy/Wave field upgrade). */
function getWaveCompletionBonus(state, _wave) {
	const cashWaveLv = state.battleUpgrades["cashPerWave"] ?? 0;
	return Math.floor(getBattleUpgradeEffect("cashPerWave", cashWaveLv));
}
// src/lib/game/systems/damageSystem.ts
function createProjectileDamageContext(projectile, target, masteryBonus = 0, distance = 0) {
	return {
		kind: "projectile",
		baseDamage: projectile.damage,
		isCrit: projectile.isCrit,
		armorPierce: projectile.armorPierce ?? 0,
		masteryBonus,
		distance,
		maxDistance: projectile.maxDistance,
		distanceFalloff: projectile.distanceFalloff,
		multiplier: projectile.damageMultiplier ?? 1,
		minDamage: 1,
		tags: projectile.tags ?? [target.type]
	};
}
function calculateEnemyDamage(target, context) {
	const armorPierce = Math.max(0, context.armorPierce ?? 0);
	const armorAfterPierce = Math.max(0, target.armor - armorPierce);
	const masteryMultiplier = 1 + (context.masteryBonus ?? 0);
	const distanceMultiplier = getDistanceMultiplier(context);
	const rawDamage = context.baseDamage * (context.multiplier ?? 1);
	const finalDamage = calculateEffectiveDamage(rawDamage, target.armor, armorPierce, context.masteryBonus ?? 0, distanceMultiplier, context.minDamage ?? 1);
	return {
		rawDamage,
		armor: target.armor,
		armorAfterPierce,
		masteryMultiplier,
		distanceMultiplier,
		finalDamage,
		isCrit: !!context.isCrit,
		tags: context.tags ?? []
	};
}
function getDistanceMultiplier(context) {
	if (!context.maxDistance || !context.distanceFalloff || context.maxDistance <= 0) return 1;
	const pct = Math.min(1, Math.max(0, (context.distance ?? 0) / context.maxDistance));
	return Math.max(0, 1 - pct * context.distanceFalloff);
}
// src/lib/game/engine/runRng.ts
function normalizeSeed(seed) {
	return (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
}
function createRandomSeed() {
	if (typeof globalThis.crypto?.getRandomValues === "function") {
		const values = /* @__PURE__ */ new Uint32Array(1);
		globalThis.crypto.getRandomValues(values);
		return values[0] ?? 0;
	}
	return (Date.now() >>> 0 ^ (typeof performance === "undefined" ? 0 : Math.floor(performance.now() * 1e3) >>> 0) ^ Math.floor(Math.random() * 4294967296)) >>> 0;
}
function createRunRng(seed) {
	const normalizedSeed = normalizeSeed(seed ?? createRandomSeed());
	return {
		seed: normalizedSeed,
		state: normalizedSeed,
		calls: 0
	};
}
/** Return the next value in [0, 1) and advance the run stream. */
function nextRunRandom(rng) {
	if (!rng) return Math.random();
	let value = rng.state + 0x6d2b79f5 >>> 0;
	rng.state = value;
	value = Math.imul(value ^ value >>> 15, value | 1);
	value ^= value + Math.imul(value ^ value >>> 7, value | 61);
	rng.calls++;
	return ((value ^ value >>> 14) >>> 0) / 4294967296;
}
// src/lib/game/systems/enemySystem.ts
let _addDmg = null;
let _addParticles = null;
let _addShake = null;
let _triggerMuzzleFlash = null;
let _playSound = null;
let _hitStop = null;
let _addShockwave = null;
let _addDeathEffect = null;
let _onKillstreakMilestone = null;
const FLOATING_TEXT_COLORS = {
	damage: 0xf0f4ff,
	crit: GAME_CONFIG.NEON_YELLOW,
	energy: 4521928,
	alloy: 0xffd24a,
	strange: 0xcc66ff,
	schematic: 6743807,
	chain: 0xffaa44,
	error: 0xff5577
};
function formatFloatingText(kind, amount) {
	const value = formatFloatingAmount(amount);
	switch (kind) {
		case "crit": return `CRIT ${value}`;
		case "energy": return `${value}⚡`;
		case "alloy": return `${value} ✨`;
		case "strange": return `${value} ◆`;
		case "schematic": return `${value} ▣`;
		case "damage": return value;
		default: return value;
	}
}
function formatFloatingAmount(amount) {
	const safe = Math.max(0, Number.isFinite(amount) ? amount : 0);
	return Number.isInteger(safe) ? String(safe) : safe.toFixed(1).replace(/\.0$/, "");
}
function setFeedbackHooks(hooks) {
	_addDmg = hooks.addDmg;
	_addParticles = hooks.addParticles;
	_addShake = hooks.addShake ?? null;
	_triggerMuzzleFlash = hooks.triggerMuzzleFlash ?? null;
	_playSound = hooks.playSound ?? null;
	_hitStop = hooks.hitStop ?? null;
	_addShockwave = hooks.addShockwave ?? null;
	_addDeathEffect = hooks.addDeathEffect ?? null;
	_onKillstreakMilestone = hooks.onKillstreakMilestone ?? null;
}
let nextProjectileId = 1;
function resetProjectileIdCounter() {
	nextProjectileId = 1;
}
/**
* Central enemy-death handler. Must be called exactly once per enemy death,
* regardless of kill source (projectile, Thorns, future AOE, etc.).
* Increments all counters, grants rewards, and spawns death effects.
*
* @param isCrit - true only for projectile crits (Thorns kills pass false)
*/
function processEnemyDeath(state, target, isCrit = false) {
	state.killCount++;
	if (target.isBoss) state.bossesDefeated++;
	state.wave.enemiesKilled++;
	state.killsByType = state.killsByType ?? {};
	state.killsByType[target.type] = (state.killsByType[target.type] ?? 0) + 1;
	state.wave.killsByTypeThisWave = state.wave.killsByTypeThisWave ?? {};
	state.wave.killsByTypeThisWave[target.type] = (state.wave.killsByTypeThisWave[target.type] ?? 0) + 1;
	if (target.isShiny) {
		state.shinyKillsByType = state.shinyKillsByType ?? {};
		state.shinyKillsByType[target.type] = (state.shinyKillsByType[target.type] ?? 0) + 1;
	}
	_addDeathEffect?.(target);
	bumpKillstreak(state);
	const deathColor = target.isBoss ? GAME_CONFIG.NEON_PINK : target.color;
	let pCount = 6;
	if (target.type === "tank" || target.type === "boss") pCount = target.isBoss ? 25 : 12;
	else if (target.type === "fast") pCount = 8;
	else if (target.type === "ranged") pCount = 8;
	_addParticles?.(target.position.x, target.position.y, 0xffffff, target.isBoss ? 12 : 4, 60);
	_addParticles?.(target.position.x, target.position.y, deathColor, pCount, target.isBoss ? 150 : 80);
	if (target.isBoss) {
		_addShake?.(7);
		_addParticles?.(target.position.x, target.position.y, GAME_CONFIG.NEON_CYAN, 8, 200);
		_addParticles?.(target.position.x, target.position.y, GAME_CONFIG.NEON_YELLOW, 6, 180);
		_addShockwave?.(target.position.x, target.position.y, GAME_CONFIG.NEON_PINK, target.size * 6, .55, 4);
		_addShockwave?.(target.position.x, target.position.y, GAME_CONFIG.NEON_CYAN, target.size * 4, .4, 2.5);
		_hitStop?.(.09);
		_playSound?.("bossKill");
	} else if (target.isShiny) {
		_addShockwave?.(target.position.x, target.position.y, 0xffd700, target.size * 3.2, .4, 2.5);
		_playSound?.("shiny");
	} else {
		if (isCrit) _addShockwave?.(target.position.x, target.position.y, GAME_CONFIG.NEON_YELLOW, target.size * 2.4, .3, 2);
		_playSound?.("kill");
	}
	const energy = calculateEnergyFromKill(state, target.reward);
	state.cash += energy;
	state.totalEnergyEarned += energy;
	if (target.isBoss) {
		const bossCoins = getBossCoinReward(state);
		state.coins += bossCoins;
		_addDmg?.(target.position.x, target.position.y + target.size * 1.1, formatFloatingText("alloy", bossCoins), FLOATING_TEXT_COLORS.alloy, "alloy");
	}
	if (target.isShiny) {
		state.shiniesKilled++;
		const shinyAlloy = Math.floor(target.coinReward * getAlloyIncomeMultiplier(state));
		if (shinyAlloy > 0) {
			state.coins += shinyAlloy;
			_addDmg?.(target.position.x, target.position.y + target.size * 1.2, formatFloatingText("alloy", shinyAlloy), FLOATING_TEXT_COLORS.alloy, "alloy");
		}
	}
	const energyLabel = target.isShiny ? `${formatFloatingText("energy", energy)} ✨` : formatFloatingText("energy", energy);
	_addDmg?.(target.position.x, target.position.y + target.size * .6, energyLabel, FLOATING_TEXT_COLORS.energy, "energy");
}
/**
* Increment the cosmetic killstreak and fire the milestone callback whenever a
* new tier is crossed. Purely visual — grants no resources, no damage, no hidden
* multipliers. The chain never decays on its own; only a tower hit clears it.
*/
function bumpKillstreak(state) {
	if (!state.killstreak) return;
	state.killstreak.count = Math.min(state.killstreak.count + 1, GAME_CONFIG.KILLSTREAK_MAX);
	if (state.killstreak.count > state.killstreak.best) state.killstreak.best = state.killstreak.count;
	const tiers = GAME_CONFIG.KILLSTREAK_TIERS;
	for (let i = tiers.length - 1; i >= 0; i--) {
		const t = tiers[i];
		if (state.killstreak.count === t && state.killstreak.lastMilestone < t) {
			state.killstreak.lastMilestone = t;
			_onKillstreakMilestone?.(t);
			break;
		}
	}
}
function updateEnemySystem(state, dt) {
	if (!state.runActive || state.gameOver || state.paused) return;
	const towerPos = state.tower.position;
	for (const enemy of state.enemies) {
		if (!enemy.alive) continue;
		enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
		const dx = towerPos.x - enemy.position.x;
		const dy = towerPos.y - enemy.position.y;
		if (dx * dx + dy * dy <= enemy.attackRange * enemy.attackRange) {
			enemy.stopped = true;
			enemy.attackTimer -= dt;
			if (enemy.attackTimer <= 0) {
				enemy.attackTimer = enemy.attackCooldown;
				if (enemy.type === "ranged") {
					const proj = createProjectile(enemy.position.x, enemy.position.y, -1, 280, enemy.damage, enemy.color, false);
					proj.isEnemy = true;
					state.projectiles.push(proj);
				} else {
					if (applyThorns(state, enemy)) processEnemyDeath(state, enemy);
					damageTower(state, enemy.damage, enemy.isBoss, enemy.type);
				}
			}
		} else {
			enemy.stopped = false;
			enemy.attackTimer = 0;
			const angle = Math.atan2(dy, dx);
			enemy.position.x += Math.cos(angle) * enemy.speed * dt;
			enemy.position.y += Math.sin(angle) * enemy.speed * dt;
			enemy.angle = angle;
		}
	}
}
function createProjectile(fromX, fromY, targetId, speed, damage, color, isCrit) {
	return {
		id: nextProjectileId++,
		position: {
			x: fromX,
			y: fromY
		},
		targetId,
		speed,
		damage,
		color,
		alive: true,
		trail: [],
		isCrit
	};
}
function updateProjectileSystem(state, dt, enemyIndex) {
	if (!state.runActive || state.gameOver || state.paused) return;
	for (const proj of state.projectiles) {
		if (!proj.alive) continue;
		if (proj.isEnemy) {
			const dx = state.tower.position.x - proj.position.x;
			const dy = state.tower.position.y - proj.position.y;
			const distSq = dx * dx + dy * dy;
			const moveAmount = proj.speed * dt;
			if (distSq < 64 || moveAmount * moveAmount >= distSq) {
				damageTower(state, proj.damage, false, "ranged");
				proj.alive = false;
				_addParticles?.(state.tower.position.x, state.tower.position.y, proj.color, 3, 100);
				continue;
			}
			const angle = Math.atan2(dy, dx);
			proj.position.x += Math.cos(angle) * moveAmount;
			proj.position.y += Math.sin(angle) * moveAmount;
			let pt;
			if (proj.trail.length >= GAME_CONFIG.PROJECTILE_TRAIL_LENGTH) {
				pt = proj.trail.shift();
				pt.x = proj.position.x;
				pt.y = proj.position.y;
			} else pt = {
				x: proj.position.x,
				y: proj.position.y
			};
			proj.trail.push(pt);
			continue;
		}
		const byIdTarget = enemyIndex?.byId.get(proj.targetId);
		const target = (byIdTarget?.alive ? byIdTarget : null) ?? state.enemies.find((e) => e.id === proj.targetId && e.alive);
		if (!target) {
			proj.alive = false;
			continue;
		}
		const dx = target.position.x - proj.position.x;
		const dy = target.position.y - proj.position.y;
		const distSq = dx * dx + dy * dy;
		const moveAmount = proj.speed * dt;
		if (distSq < 64 || moveAmount * moveAmount >= distSq) {
			const hitDistance = Math.sqrt(distSq);
			const damage = calculateEnemyDamage(target, createProjectileDamageContext(proj, target, state.masteryDmgBonus?.[target.type] ?? 0, hitDistance));
			const effectiveDmg = damage.finalDamage;
			if (damage.isCrit) state.critsDealt = (state.critsDealt ?? 0) + 1;
			applyLifesteal(state, effectiveDmg);
			target.hp -= effectiveDmg;
			state.totalDamageDealt += effectiveDmg;
			target.hitFlashTimer = .12;
			const impactColor = proj.isCrit ? GAME_CONFIG.NEON_YELLOW : proj.color;
			_addParticles?.(target.position.x, target.position.y, impactColor, proj.isCrit ? 5 : 3, 120);
			const textKind = proj.isCrit ? "crit" : "damage";
			_addDmg?.(target.position.x, target.position.y - target.size * .5, formatFloatingText(textKind, effectiveDmg), FLOATING_TEXT_COLORS[textKind], textKind, proj.isCrit ? void 0 : target.id, proj.isCrit ? void 0 : effectiveDmg);
			if (target.hp <= 0) {
				target.alive = false;
				target.hp = 0;
				processEnemyDeath(state, target, proj.isCrit);
			}
			proj.alive = false;
			continue;
		}
		const angle = Math.atan2(dy, dx);
		proj.position.x += Math.cos(angle) * moveAmount;
		proj.position.y += Math.sin(angle) * moveAmount;
		let pt;
		if (proj.trail.length >= GAME_CONFIG.PROJECTILE_TRAIL_LENGTH) {
			pt = proj.trail.shift();
			pt.x = proj.position.x;
			pt.y = proj.position.y;
		} else pt = {
			x: proj.position.x,
			y: proj.position.y
		};
		proj.trail.push(pt);
	}
	let i = state.projectiles.length - 1;
	while (i >= 0) {
		if (!state.projectiles[i].alive) {
			state.projectiles[i] = state.projectiles[state.projectiles.length - 1];
			state.projectiles.pop();
		}
		i--;
	}
}
function findNearestEnemies(state, range, limit, enemyIndex) {
	const candidates = enemyIndex?.grid.queryCircle(state.tower.position.x, state.tower.position.y, range) ?? state.enemies;
	const towerX = state.tower.position.x;
	const towerY = state.tower.position.y;
	const rangeSq = range * range;
	const nearestEnemies = [];
	const nearestDists = [];
	for (let i = 0; i < candidates.length; i++) {
		const enemy = candidates[i];
		if (!enemy.alive) continue;
		const dx = enemy.position.x - towerX;
		const dy = enemy.position.y - towerY;
		const distSq = dx * dx + dy * dy;
		if (distSq <= rangeSq) {
			let insertIdx = nearestDists.length;
			for (let j = 0; j < nearestDists.length; j++) if (distSq < nearestDists[j]) {
				insertIdx = j;
				break;
			}
			if (insertIdx < limit) {
				nearestEnemies.splice(insertIdx, 0, enemy);
				nearestDists.splice(insertIdx, 0, distSq);
				if (nearestEnemies.length > limit) {
					nearestEnemies.pop();
					nearestDists.pop();
				}
			}
		}
	}
	return nearestEnemies;
}
function updateTowerTargeting(state, dt, enemyIndex) {
	if (!state.runActive || state.gameOver || state.paused) return;
	if (!state.tower.alive) return;
	state.tower.fireTimer -= dt;
	if (state.tower.fireTimer > 0) return;
	const range = state.tower.stats.range;
	const towerPos = state.tower.position;
	if (!findNearestEnemy(state, range, enemyIndex)) return;
	const extraCount = Math.floor(state.tower.stats.multishotCount);
	const random = () => nextRunRandom(state.rngState);
	const multishotTriggers = random() < state.tower.stats.multishotChance;
	const targets = findNearestEnemies(state, range, multishotTriggers ? 1 + extraCount : 1, enemyIndex);
	if (targets.length === 0) return;
	const mainTarget = targets[0];
	state.tower.fireTimer = 1 / state.tower.stats.fireRate;
	_triggerMuzzleFlash?.();
	_playSound?.("shoot");
	const angleToTarget = Math.atan2(mainTarget.position.y - towerPos.y, mainTarget.position.x - towerPos.x);
	const towerEdgeX = towerPos.x + Math.cos(angleToTarget) * GAME_CONFIG.TOWER_SIZE * .9;
	const towerEdgeY = towerPos.y + Math.sin(angleToTarget) * GAME_CONFIG.TOWER_SIZE * .9;
	_addParticles?.(towerEdgeX, towerEdgeY, GAME_CONFIG.NEON_CYAN, 4, 60);
	const mainIsCrit = random() < state.tower.stats.critChance;
	const mainDamage = mainIsCrit ? state.tower.stats.damage * state.tower.stats.critMultiplier : state.tower.stats.damage;
	const mainProj = createProjectile(towerPos.x, towerPos.y, mainTarget.id, GAME_CONFIG.PROJECTILE_SPEED, mainDamage, mainIsCrit ? GAME_CONFIG.NEON_YELLOW : GAME_CONFIG.BEAM_COLOR, mainIsCrit);
	state.projectiles.push(mainProj);
	if (multishotTriggers) for (let i = 0; i < extraCount; i++) {
		const isCrit = random() < state.tower.stats.critChance;
		const damage = isCrit ? state.tower.stats.damage * state.tower.stats.critMultiplier : state.tower.stats.damage;
		const offsetX = (random() - .5) * 14;
		const offsetY = (random() - .5) * 14;
		const targetForProj = targets[(i + 1) % targets.length] || mainTarget;
		const proj = createProjectile(towerPos.x + offsetX, towerPos.y + offsetY, targetForProj.id, GAME_CONFIG.PROJECTILE_SPEED, damage, isCrit ? GAME_CONFIG.NEON_YELLOW : GAME_CONFIG.BEAM_COLOR, isCrit);
		state.projectiles.push(proj);
	}
}
function findNearestEnemy(state, range, enemyIndex) {
	let nearest = null;
	let nearestDist = range * range;
	const candidates = enemyIndex?.grid.queryCircle(state.tower.position.x, state.tower.position.y, range) ?? state.enemies;
	for (const enemy of candidates) {
		if (!enemy.alive) continue;
		const dx = enemy.position.x - state.tower.position.x;
		const dy = enemy.position.y - state.tower.position.y;
		const dist = dx * dx + dy * dy;
		if (dist < nearestDist) {
			nearestDist = dist;
			nearest = enemy;
		}
	}
	return nearest;
}
// src/lib/game/balance/enemies.ts
let nextEnemyId = 1;
function resetEnemyIdCounter() {
	nextEnemyId = 1;
}
/**
* Create an Enemy object from type and wave.
* Uses computeEnemyConfig from balanceMath for all stats.
*/
function createEnemy(type, wave, spawnX, spawnY, tier = 1, isShiny = false) {
	const config = computeEnemyConfig(type, wave, tier, isShiny);
	return {
		id: nextEnemyId++,
		type,
		config: {
			type,
			hp: config.hp,
			maxHp: config.maxHp,
			speed: config.speed,
			reward: config.cashReward,
			damage: config.damage,
			armor: config.armor,
			attackRange: config.attackRange,
			attackCooldown: config.attackCooldown,
			size: config.size,
			color: config.color,
			shape: config.shape,
			isShiny
		},
		position: {
			x: spawnX,
			y: spawnY
		},
		hp: config.hp,
		maxHp: config.maxHp,
		speed: config.speed,
		reward: config.cashReward,
		coinReward: config.coinReward,
		damage: config.damage,
		armor: config.armor,
		attackRange: config.attackRange,
		attackCooldown: config.attackCooldown,
		attackTimer: 0,
		size: config.size,
		color: config.color,
		shape: config.shape,
		angle: 0,
		alive: true,
		hitFlashTimer: 0,
		spawnProgress: 1,
		stopped: false,
		isBoss: type === "boss",
		isShiny,
		wave,
		resistances: config.resistances
	};
}
/** Runtime spawn multiplier for challenges that change wave pressure. */
function getChallengeSpawnMultiplier(id) {
	return id === "fastSwarm" ? 3 : 1;
}
// src/lib/game/systems/waveSystem.ts
function startNewWave(state) {
	state.wave.lastWaveKillsByType = state.wave.killsByTypeThisWave ?? {};
	state.wave.killsByTypeThisWave = {};
	state.wave.currentWave++;
	resetEnemyIdCounter();
	state.wave.enemiesInWave = 0;
	state.wave.enemiesSpawned = 0;
	state.wave.enemiesKilled = 0;
	state.wave.spawnTimer = 0;
	state.wave.spawnInterval = SPAWN_TICK_SECONDS;
	state.wave.waveActive = true;
	state.wave.betweenWaveTimer = 0;
	state.wave.currentTickIndex = 0;
	state.wave.spawnBacklog = 0;
	state.wave.bossPending = false;
	state.wave.currentSubWave = 0;
	state.wave.enemiesInSubWave = 0;
	state.wave.enemiesSpawnedInSubWave = 0;
	state.wave.subWavePauseTimer = 0;
	state.wave.subWaveActive = true;
}
function updateWaveSystem(state, dt) {
	if (!state.runActive || state.gameOver || state.paused) return;
	const wave = state.wave;
	if (!wave.waveActive) {
		wave.betweenWaveTimer += dt;
		if (wave.betweenWaveTimer >= .75) startNewWave(state);
		return;
	}
	const isBossWave = wave.currentWave % 10 === 0 || state.activeChallenge === "bossRush";
	if (wave.currentTickIndex !== void 0 && wave.currentTickIndex < 240) {
		wave.spawnTimer += dt;
		while (wave.spawnTimer >= .125 && wave.currentTickIndex < 240) {
			wave.spawnTimer -= SPAWN_TICK_SECONDS;
			const random = () => nextRunRandom(state.rngState);
			const spawnCount = getSpawnCountForTick(wave.currentWave, state.tier ?? 1, state.activeChallenge, random);
			wave.spawnBacklog = (wave.spawnBacklog ?? 0) + spawnCount;
			wave.enemiesInWave += spawnCount;
			wave.enemiesInSubWave += spawnCount;
			wave.currentTickIndex++;
			if (wave.currentTickIndex === 240 && isBossWave) {
				wave.bossPending = true;
				if ((wave.spawnBacklog ?? 0) > 0) wave.spawnBacklog = (wave.spawnBacklog ?? 0) - 1;
				else {
					wave.enemiesInWave++;
					wave.enemiesInSubWave++;
				}
			}
		}
	}
	while ((wave.spawnBacklog ?? 0) > 0 && state.enemies.length < 150) {
		spawnEnemy(state, false);
		wave.spawnBacklog = (wave.spawnBacklog ?? 0) - 1;
	}
	if (wave.bossPending && state.enemies.length < 150) {
		spawnEnemy(state, true);
		wave.bossPending = false;
	}
	const completedSpawning = wave.currentTickIndex !== void 0 && wave.currentTickIndex >= 240;
	const backlogEmpty = (wave.spawnBacklog ?? 0) === 0;
	const bossDone = !wave.bossPending;
	const allKilled = wave.enemiesKilled >= wave.enemiesInWave && state.enemies.length === 0;
	if (completedSpawning && backlogEmpty && bossDone && allKilled) {
		wave.waveActive = false;
		wave.subWaveActive = false;
		wave.betweenWaveTimer = 0;
		const energyBonus = getWaveCompletionBonus(state, wave.currentWave);
		state.cash += energyBonus;
		state.totalEnergyEarned += energyBonus;
		const alloyMult = state.activeChallenge === "glassTower" || state.activeChallenge === "bossRush" ? 2 : 1;
		state.coins += Math.floor(getWaveCoinReward(state, wave.currentWave) * alloyMult);
		const healAfterWave = Math.max(30, Math.round(state.tower.maxHp * .25));
		state.tower.hp = Math.min(state.tower.hp + healAfterWave, state.tower.maxHp);
	}
}
/**
* Roll the number of enemies scheduled by one spawn tick. Fractional expected
* counts are Bernoulli-rounded; values above one schedule multiple enemies in
* the same tick so high Front density does not silently disappear at the
* eight-rolls-per-second ceiling.
*/
function getSpawnCountForTick(wave, front, challenge = null, random = Math.random) {
	const expected = baseSpawnChancePercent(wave) / 100 * spawnDensityMultiplier(front) * getChallengeSpawnMultiplier(challenge);
	const guaranteed = Math.floor(expected);
	const fractional = expected - guaranteed;
	return guaranteed + (fractional > 0 && random() < fractional ? 1 : 0);
}
function spawnEnemy(state, forceBoss) {
	const challenge = state.activeChallenge;
	const random = () => nextRunRandom(state.rngState);
	let type;
	const front = state.tier ?? 1;
	const waveNum = state.wave.currentWave;
	if (forceBoss) type = "boss";
	else {
		const types = availableEnemyTypes(waveNum, front);
		type = challenge === "fastSwarm" ? "fast" : types.length === 1 ? types[0] : types[Math.floor(random() * types.length)];
	}
	const isBoss = type === "boss";
	const isShiny = !isBoss && random() < .05;
	const { x, y } = getSpawnPosition(state, random);
	const enemy = createEnemy(type, waveNum, x, y, state.tier ?? 1, isShiny);
	if (challenge === "fastSwarm") enemy.speed *= 2;
	else if (challenge === "glassTower") {
		enemy.hp = Math.max(1, Math.floor(enemy.hp * .5));
		enemy.maxHp = Math.max(1, Math.floor(enemy.maxHp * .5));
		enemy.coinReward = Math.floor(enemy.coinReward * 2);
	} else if (challenge === "bossRush" && isBoss) {
		enemy.reward = Math.floor(enemy.reward * 3);
		enemy.coinReward = Math.floor(enemy.coinReward * 3);
	}
	state.enemies.push(enemy);
	state.wave.enemiesSpawned++;
	state.wave.enemiesSpawnedInSubWave++;
}
function getSpawnPosition(state, random) {
	const w = state.verifiedMode ? GAME_CONFIG.VIEW_WIDTH : state.viewWidth || 800;
	const h = state.verifiedMode ? GAME_CONFIG.VIEW_HEIGHT : state.viewHeight || 800;
	const margin = 10;
	switch (Math.floor(random() * 4)) {
		case 0: return {
			x: margin + random() * (w - 20),
			y: -10
		};
		case 1: return {
			x: w + margin,
			y: margin + random() * (h - 20)
		};
		case 2: return {
			x: margin + random() * (w - 20),
			y: h + margin
		};
		case 3: return {
			x: -10,
			y: margin + random() * (h - 20)
		};
		default: return {
			x: -10,
			y: -10
		};
	}
}
function removeDeadEnemies(state) {
	let i = state.enemies.length;
	while (i-- > 0) if (!state.enemies[i].alive) {
		const li = state.enemies.length - 1;
		if (i !== li) state.enemies[i] = state.enemies[li];
		state.enemies.pop();
	}
}
// src/lib/game/balance/forgeUpgrades.ts
/**
* The combat stats shared between Forge and Field. Each entry's level feeds the
* SAME getBattleUpgradeEffect(id, level) curve used in-run. Schematic path
* gating mirrors the Field upgrade gating so a path can't be pre-installed
* before it can be used. Forge caps are intentionally modest — each level is a
* full Field level of permanent power.
*/
const FORGE_UPGRADE_DEFS = [
	{
		id: "damage",
		name: "Damage",
		description: "Permanent starting Damage level. Seeds in-run Field upgrade starting level.",
		icon: "⚡",
		category: "offense",
		maxLevel: 60,
		baseCost: 40,
		costGrowth: 1.23
	},
	{
		id: "fireRate",
		name: "Attack Speed",
		description: "Permanent starting Attack Speed level. Each level = +0.05 attacks/sec.",
		icon: "🔥",
		category: "offense",
		maxLevel: 50,
		baseCost: 50,
		costGrowth: 1.24
	},
	{
		id: "range",
		name: "Range",
		description: "Permanent starting Range level. Each level = +2 range.",
		icon: "🎯",
		category: "offense",
		maxLevel: 40,
		baseCost: 45,
		costGrowth: 1.22,
		requiredBlueprint: "extendedCoreOptics"
	},
	{
		id: "critChance",
		name: "Crit Chance",
		description: "Permanent starting Crit Chance level. Each level = +1% crit chance.",
		icon: "⭐",
		category: "offense",
		maxLevel: 30,
		baseCost: 60,
		costGrowth: 1.26
	},
	{
		id: "critMultiplier",
		name: "Crit Multiplier",
		description: "Permanent starting Crit Multiplier level. Base ×1.30, +0.10× per level.",
		icon: "✨",
		category: "offense",
		maxLevel: 25,
		baseCost: 60,
		costGrowth: 1.27
	},
	{
		id: "maxHp",
		name: "Max HP",
		description: "Permanent starting Max HP level. Each level = +100 max HP.",
		icon: "❤️",
		category: "defense",
		maxLevel: 60,
		baseCost: 35,
		costGrowth: 1.22
	},
	{
		id: "defense",
		name: "Defense Abs",
		description: "Permanent starting flat damage reduction. Each level = -0.5 per hit.",
		icon: "🛡️",
		category: "defense",
		maxLevel: 50,
		baseCost: 50,
		costGrowth: 1.23,
		requiredBlueprint: "platedCoreShell"
	},
	{
		id: "defensePercent",
		name: "Defense %",
		description: "Permanent starting damage reduction. Each level = -1%. Caps at 50%.",
		icon: "🔰",
		category: "defense",
		maxLevel: 30,
		baseCost: 80,
		costGrowth: 1.28,
		requiredBlueprint: "phaseDampener"
	},
	{
		id: "regen",
		name: "Regen",
		description: "Permanent starting Regen. Each level = +0.5 HP/sec. Caps at 10/sec.",
		icon: "💚",
		category: "defense",
		maxLevel: 20,
		baseCost: 45,
		costGrowth: 1.24
	},
	{
		id: "lifesteal",
		name: "Lifesteal",
		description: "Permanent starting Lifesteal. Each level = +0.2% healed. Caps at 5%.",
		icon: "🩸",
		category: "defense",
		maxLevel: 24,
		baseCost: 100,
		costGrowth: 1.3,
		requiredBlueprint: "energyReclaimer"
	},
	{
		id: "thorns",
		name: "Thorns",
		description: "Permanent starting Thorns. Each level = +2 reflected damage.",
		icon: "🌵",
		category: "defense",
		maxLevel: 30,
		baseCost: 55,
		costGrowth: 1.25,
		requiredBlueprint: "reactiveSurface"
	},
	{
		id: "energyAmp",
		name: "Energy Amp",
		description: "Permanent starting Energy Amp level. Each level = +2% energy per kill.",
		icon: "⚡",
		category: "utility",
		maxLevel: 40,
		baseCost: 70,
		costGrowth: 1.25,
		requiredBlueprint: "energyCondenser"
	},
	{
		id: "alloyPerWave",
		name: "Alloy/Wave",
		description: "Permanent starting Alloy/Wave level. Each level = +1 Alloy per cleared wave.",
		icon: "🔩",
		category: "utility",
		maxLevel: 60,
		baseCost: 80,
		costGrowth: 1.24,
		requiredBlueprint: "alloyExtraction"
	},
	{
		id: "cashPerWave",
		name: "Energy/Wave",
		description: "Permanent starting Energy/Wave level. Each level = +4 Energy per cleared wave.",
		icon: "💎",
		category: "utility",
		maxLevel: 60,
		baseCost: 65,
		costGrowth: 1.24,
		requiredBlueprint: "energyCondenser"
	}
];
const defMap = /* @__PURE__ */ new Map();
for (const def of FORGE_UPGRADE_DEFS) defMap.set(def.id, def);
FORGE_UPGRADE_DEFS.map((d) => d.id);
/**
* Seed a run's battle upgrade levels from the permanent Forge levels. The
* returned record is the starting `battleUpgrades` for the deployment — in-run
* Field purchases increment from here.
*/
function seedBattleUpgradesFromForge(forge) {
	const seed = {};
	if (!forge) return seed;
	for (const def of FORGE_UPGRADE_DEFS) {
		const lv = forge[def.id] ?? 0;
		if (lv > 0) seed[def.id] = Math.min(Math.floor(lv), def.maxLevel);
	}
	return seed;
}
// src/lib/game/balance/tiers.ts
/** Stable Front ordering — index+1 is the numeric Front (1–16) used by balance math. */
const FRONT_ORDER = [
	"tier1",
	"tier2",
	"tier3",
	"tier4",
	"tier5",
	"tier6",
	"tier7",
	"tier8",
	"tier9",
	"tier10",
	"tier11",
	"tier12",
	"tier13",
	"tier14",
	"tier15",
	"tier16"
];
FRONT_ORDER.length;
const FRONT_BANDS = {
	["perimeter"]: {
		band: "perimeter",
		label: "Perimeter",
		color: "#00d8ff",
		accent: "#3b82f6",
		identity: "Entry combat zone. The shapes here are curious, not coordinated."
	},
	["redline"]: {
		band: "redline",
		label: "Redline",
		color: "#ff5a3c",
		accent: "#ff9e2c",
		identity: "Harsher war zone. Armor enters the field. Things start hitting back."
	},
	["blacksite"]: {
		band: "blacksite",
		label: "Blacksite",
		color: "#b15cff",
		accent: "#ff3ce0",
		identity: "Classified geometry. Resistance and Front modifiers become the rule."
	},
	["anomaly"]: {
		band: "anomaly",
		label: "Anomaly",
		color: "#f5f5ff",
		accent: "#ff2b5e",
		identity: "Unstable endgame. Immunities and anomaly rules. Survival is theoretical."
	}
};
const STAR = "★";
function bandForFront(front) {
	if (front <= 4) return "perimeter";
	if (front <= 8) return "redline";
	if (front <= 12) return "blacksite";
	return "anomaly";
}
function starsForFront(front) {
	return (front - 1) % 4;
}
/** Build the display name like "Redline ★★". */
function frontDisplayName(front) {
	const band = FRONT_BANDS[bandForFront(front)].label;
	const stars = starsForFront(front);
	return stars > 0 ? `${band} ${STAR.repeat(stars)}` : band;
}
/** Per-Front metadata (band, stars, display name) keyed by Front number 1–16. */
const FRONT_META = FRONT_ORDER.map((id, idx) => {
	const front = idx + 1;
	return {
		id,
		front,
		band: bandForFront(front),
		stars: starsForFront(front),
		displayName: frontDisplayName(front)
	};
});
const metaById = /* @__PURE__ */ new Map();
for (const m of FRONT_META) metaById.set(m.id, m);
/**
* Wave that must be reached on the PREVIOUS Front to unlock Front `front`.
* Front 1 is always open (returns 0). Band transitions are harder.
*/
function getFrontUnlockWave(front) {
	if (front <= 1) return 0;
	if (front === 5) return 200;
	if (front === 9) return 300;
	if (front === 13) return 400;
	return 100;
}
const FRONT_FLAVOR = {
	1: "The shapes here are curious, not coordinated. Orbital Command considers this the tutorial. The shapes consider it an appetizer.",
	2: "The shapes have started reading our deployment patterns. Orbital Command has started reading their resignation letters.",
	3: "The geometry here has a formal complaint department. You are its only case.",
	4: "The last clean stretch of the Perimeter. Past here the maps stop being polite.",
	5: "Redline. The air tastes like ablative plating. Armor is now a problem you own.",
	6: "Armored geometry, more of it, angrier. Command calls this \"expected attrition.\"",
	7: "The shapes have hired a strategist. The strategist has hired the shapes.",
	8: "End of the Redline. Whatever opens next was redacted from your briefing.",
	9: "Blacksite. Nothing here is supposed to exist, including the resistance values.",
	10: "Damage types start to matter. So does reading the fine print.",
	11: "The geometry resists. Specifically: you.",
	12: "Last Blacksite Front. The next door is labeled only with a warning.",
	13: "Anomaly. The rules are written in a hand that was already dead.",
	14: "Immunities. Modifiers. Things that should not have corners do.",
	15: "Orbital Command describes this as \"theoretically survivable.\"",
	16: "The end of the map. The shapes describe it as \"finally, a challenge.\""
};
FRONT_META.map((m) => {
	const band = FRONT_BANDS[m.band];
	const front = m.front;
	const reqWave = getFrontUnlockWave(front);
	const alloyMult = 1 + (front - 1) * .2;
	return {
		id: m.id,
		name: m.displayName,
		description: `${band.identity} ${FRONT_FLAVOR[front] ?? ""}`.trim(),
		waveRequirement: reqWave,
		unlocked: front === 1,
		rewards: [
			`×${alloyMult.toFixed(1)} Alloy`,
			`${m.displayName} Schematics`,
			front === 1 ? "Baseline difficulty" : `Front ${front} difficulty`
		]
	};
});
// src/lib/game/balance/blueprints.ts
const BLUEPRINT_DEFS = [
	{
		id: "extendedCoreOptics",
		name: "Extended Tower Optics",
		description: "Long-range targeting array. Procurement claims it was 'temporarily misplaced' for six fiscal quarters.",
		icon: "🎯",
		category: "attack",
		order: 5,
		requirement: { minWave: 25 }
	},
	{
		id: "criticalTargeting",
		name: "Critical Targeting",
		description: "Critical hit calibration system. R&D insists the 0.001% crit amplification is 'within acceptable margins.'",
		icon: "⭐",
		category: "attack",
		order: 10,
		requirement: { anyOf: [{ minWave: 25 }, { minBosses: 2 }] }
	},
	{
		id: "splitBeamGeometry",
		name: "Split Beam Geometry",
		description: "Multi-target splitting lens. The beam doesn't actually split — it just argues with several shapes at once.",
		icon: "💥",
		category: "attack",
		order: 20,
		requirement: { minWave: 50 }
	},
	{
		id: "platedCoreShell",
		name: "Plated Tower Shell",
		description: "Ablative plating. Absorbs damage after percentage reduction, or as Command puts it, 'after the important damage has already happened.'",
		icon: "🛡️",
		category: "defense",
		order: 10,
		requirement: { minWave: 20 }
	},
	{
		id: "phaseDampener",
		name: "Phase Dampener",
		description: "Phase-shift field. Reduces incoming damage by a percentage that Command insists is 'mathematically significant.'",
		icon: "🔰",
		category: "defense",
		order: 20,
		requirement: { minWave: 50 }
	},
	{
		id: "reactiveSurface",
		name: "Reactive Surface",
		description: "Spike-core reactive armor. Returns damage to melee attackers. The shapes call it 'unsportsmanlike geometry.'",
		icon: "🌵",
		category: "defense",
		order: 30,
		requirement: { anyOf: [{ minBosses: 5 }, { minWave: 75 }] }
	},
	{
		id: "energyReclaimer",
		name: "Energy Reclaimer",
		description: "Siphon-core system that leeches structural integrity from damaged targets. R&D calls it 'recycling.' The shapes call it 'theft.'",
		icon: "🩸",
		category: "defense",
		order: 40,
		requirement: { minWave: 100 }
	},
	{
		id: "alloyExtraction",
		name: "Alloy Extraction",
		description: "Scavenger schematics that improve alloy yield. Procurement insists the extra alloy was 'always there, you just weren't looking hard enough.'",
		icon: "🔩",
		category: "utility",
		order: 10,
		requirement: { minWave: 25 }
	},
	{
		id: "energyCondenser",
		name: "Energy Condenser",
		description: "Condenser that amplifies harvested energy. Command describes the efficiency gain as 'classified,' which means 'we don't know either.'",
		icon: "⚡",
		category: "utility",
		order: 20,
		requirement: { minWave: 50 }
	},
	{
		id: "deploymentReserves",
		name: "Deployment Reserves",
		description: "Pre-charges the Core with starting energy. The energy is 'borrowed' from future deployments. Future you will not be filing a complaint.",
		icon: "🔋",
		category: "utility",
		order: 30,
		requirement: { minWave: 75 }
	}
];
const bpMap = /* @__PURE__ */ new Map();
for (const bp of BLUEPRINT_DEFS) bpMap.set(bp.id, bp);
/** upgradeId → required legacy path id (or undefined = starter), derived from upgrade defs. */
const fieldRequirement = /* @__PURE__ */ new Map();
for (const u of BATTLE_UPGRADE_DEFS) fieldRequirement.set(u.id, u.requiredBlueprint);
const foundryRequirement = /* @__PURE__ */ new Map();
for (const u of WORKSHOP_UPGRADE_DEFS) foundryRequirement.set(u.id, u.requiredBlueprint);
BATTLE_UPGRADE_DEFS.filter((u) => !u.requiredBlueprint).map((u) => u.id);
WORKSHOP_UPGRADE_DEFS.filter((u) => !u.requiredBlueprint).map((u) => u.id);
// src/lib/game/systems/spatialIndex.ts
var QuadtreeNodePool = class {
	pool = [];
	index = 0;
	reset() {
		this.index = 0;
	}
	get(boundary, capacity) {
		if (this.index < this.pool.length) {
			const node = this.pool[this.index];
			node.init(boundary, capacity);
			this.index++;
			return node;
		} else {
			const node = new Quadtree(boundary, capacity);
			this.pool.push(node);
			this.index++;
			return node;
		}
	}
};
const qtPool = new QuadtreeNodePool();
var Quadtree = class {
	boundary;
	capacity;
	enemies = [];
	divided = false;
	nw;
	ne;
	sw;
	se;
	constructor(boundary, capacity = 8) {
		this.boundary = boundary;
		this.capacity = capacity;
	}
	init(boundary, capacity) {
		this.boundary = boundary;
		this.capacity = capacity;
		this.enemies.length = 0;
		this.divided = false;
	}
	insert(enemy) {
		if (!enemy.alive) return false;
		if (!this.contains(enemy.position.x, enemy.position.y)) return false;
		if (this.enemies.length < this.capacity && !this.divided) {
			this.enemies.push(enemy);
			return true;
		}
		if (!this.divided) this.subdivide();
		return this.nw.insert(enemy) || this.ne.insert(enemy) || this.sw.insert(enemy) || this.se.insert(enemy);
	}
	contains(x, y) {
		return x >= this.boundary.x && x <= this.boundary.x + this.boundary.width && y >= this.boundary.y && y <= this.boundary.y + this.boundary.height;
	}
	subdivide() {
		const { x, y, width, height } = this.boundary;
		const halfW = width / 2;
		const halfH = height / 2;
		this.nw = qtPool.get({
			x,
			y,
			width: halfW,
			height: halfH
		}, this.capacity);
		this.ne = qtPool.get({
			x: x + halfW,
			y,
			width: halfW,
			height: halfH
		}, this.capacity);
		this.sw = qtPool.get({
			x,
			y: y + halfH,
			width: halfW,
			height: halfH
		}, this.capacity);
		this.se = qtPool.get({
			x: x + halfW,
			y: y + halfH,
			width: halfW,
			height: halfH
		}, this.capacity);
		this.divided = true;
		for (let i = 0; i < this.enemies.length; i++) {
			const e = this.enemies[i];
			this.nw.insert(e) || this.ne.insert(e) || this.sw.insert(e) || this.se.insert(e);
		}
		this.enemies.length = 0;
	}
	queryCircle(x, y, radius) {
		const results = [];
		this.queryCircleRecursive(x, y, radius, radius * radius, results);
		return results;
	}
	queryCircleRecursive(x, y, radius, radiusSq, results) {
		if (!this.intersectsCircle(x, y, radius)) return;
		if (this.divided) {
			this.nw.queryCircleRecursive(x, y, radius, radiusSq, results);
			this.ne.queryCircleRecursive(x, y, radius, radiusSq, results);
			this.sw.queryCircleRecursive(x, y, radius, radiusSq, results);
			this.se.queryCircleRecursive(x, y, radius, radiusSq, results);
		} else for (let i = 0; i < this.enemies.length; i++) {
			const enemy = this.enemies[i];
			const dx = enemy.position.x - x;
			const dy = enemy.position.y - y;
			if (dx * dx + dy * dy <= radiusSq) results.push(enemy);
		}
	}
	intersectsCircle(x, y, radius) {
		const closestX = Math.max(this.boundary.x, Math.min(x, this.boundary.x + this.boundary.width));
		const closestY = Math.max(this.boundary.y, Math.min(y, this.boundary.y + this.boundary.height));
		const dx = x - closestX;
		const dy = y - closestY;
		return dx * dx + dy * dy <= radius * radius;
	}
};
/** Persistent Map reused across frames to avoid per-frame allocation. */
const _byId = /* @__PURE__ */ new Map();
function buildEnemyFrameIndex(enemies, capacity = 8) {
	qtPool.reset();
	_byId.clear();
	let minX = 0;
	let maxX = 800;
	let minY = 0;
	let maxY = 800;
	for (let i = 0; i < enemies.length; i++) {
		const enemy = enemies[i];
		if (!enemy.alive) continue;
		_byId.set(enemy.id, enemy);
		if (enemy.position.x < minX) minX = enemy.position.x;
		if (enemy.position.x > maxX) maxX = enemy.position.x;
		if (enemy.position.y < minY) minY = enemy.position.y;
		if (enemy.position.y > maxY) maxY = enemy.position.y;
	}
	minX -= 100;
	minY -= 100;
	const width = maxX - minX + 200;
	const height = maxY - minY + 200;
	const boundary = {
		x: minX,
		y: minY,
		width,
		height
	};
	const grid = qtPool.get(boundary, capacity);
	for (let i = 0; i < enemies.length; i++) {
		const enemy = enemies[i];
		if (enemy.alive) grid.insert(enemy);
	}
	return {
		byId: _byId,
		grid
	};
}
// src/lib/game/engine/GameEngine.ts
/**
* Per-kind ascent speed (px/s) for floating damage numbers. Mirrored from
* EffectsRenderer's KIND_STYLE so the engine owns the simulation while the
* renderer owns the visuals — no renderer→engine import.
*/
const DAMAGE_ASCENT = {
	damage: 30,
	crit: 42,
	energy: 34,
	alloy: 38,
	strange: 38,
	schematic: 36,
	chain: 0,
	error: 22
};
const MILESTONE_WAVES = /* @__PURE__ */ new Set([
	10,
	25,
	50,
	100,
	250,
	500,
	1e3,
	2500,
	4500
]);
var GameEngine = class {
	state;
	particles = [];
	damageNumbers = [];
	/** Enemy id → its currently-live aggregated damage number, for merging rapid
	* hits. Stale entries self-evict (a dead number reads life<=0 on next lookup). */
	dmgAggIndex = /* @__PURE__ */ new Map();
	shockwaves = [];
	deathEffects = [];
	shakeAmount = 0;
	speedMultiplier = 1;
	hitStopTimer = 0;
	soundHandler = null;
	onKillstreakMilestoneHandler = null;
	nextDeathEffectId = 1;
	snapshotTimer = 0;
	lastWave = 0;
	lastSnapshot = null;
	firedMilestones = /* @__PURE__ */ new Set();
	onSnapshot = null;
	onGameOver = null;
	onMilestone = null;
	onStateChange = null;
	muzzleFlashCallback = null;
	unlockedFieldBlueprints = [];
	statsDirty = true;
	constructor() {
		this.state = this.createInitialState();
	}
	/** Call after PixiGameView is created to wire the muzzle flash */
	wireMuzzleFlash(cb) {
		this.muzzleFlashCallback = cb;
		setFeedbackHooks({
			addDmg: (x, y, text, color, kind, aggKey, aggValue) => this.addDamageNumber(x, y, text, color, kind, aggKey, aggValue),
			addParticles: (x, y, color, count, speed) => this.addParticles(x, y, color, count, speed),
			addShake: (amount) => this.addShake(amount),
			triggerMuzzleFlash: () => this.muzzleFlashCallback?.(),
			playSound: (name) => this.soundHandler?.(name),
			hitStop: (seconds) => this.triggerHitStop(seconds),
			addShockwave: (x, y, color, maxRadius, duration, width) => this.addShockwave(x, y, color, maxRadius, duration, width),
			addDeathEffect: (enemy) => this.addDeathEffect(enemy),
			onKillstreakMilestone: (count) => this.onKillstreakMilestoneHandler?.(count)
		});
	}
	/** Wire a handler invoked when a cosmetic killstreak tier is crossed. */
	setKillstreakMilestoneHandler(cb) {
		this.onKillstreakMilestoneHandler = cb;
	}
	/** Wire a sound handler (e.g. the AudioManager). */
	setSoundHandler(cb) {
		this.soundHandler = cb;
	}
	createInitialState() {
		return {
			tower: {
				position: {
					x: GAME_CONFIG.VIEW_WIDTH / 2,
					y: GAME_CONFIG.VIEW_HEIGHT / 2
				},
				hp: 100,
				maxHp: 100,
				stats: getDefaultTowerStats(),
				fireTimer: 0,
				alive: true
			},
			wave: {
				currentWave: 0,
				enemiesInWave: 0,
				enemiesSpawned: 0,
				enemiesKilled: 0,
				spawnTimer: 0,
				spawnInterval: 1,
				waveActive: false,
				betweenWaveTimer: 0,
				currentSubWave: 0,
				enemiesInSubWave: 0,
				enemiesSpawnedInSubWave: 0,
				subWavePauseTimer: 0,
				subWaveActive: false,
				killsByTypeThisWave: {},
				lastWaveKillsByType: {},
				currentTickIndex: 0,
				spawnBacklog: 0,
				bossPending: false
			},
			enemies: [],
			projectiles: [],
			cash: 0,
			coins: 0,
			battleUpgrades: {},
			workshopUpgrades: {},
			labLevels: {},
			paused: false,
			gameOver: false,
			runActive: false,
			elapsedTime: 0,
			waveStartTime: 0,
			killCount: 0,
			bossesDefeated: 0,
			shiniesKilled: 0,
			totalDamageDealt: 0,
			towerDamageTaken: 0,
			totalEnergyEarned: 0,
			highestWave: 0,
			totalRuns: 0,
			settings: { ...DEFAULT_SETTINGS },
			tier: 1,
			activeChallenge: null,
			killsByType: {},
			shinyKillsByType: {},
			masteryDmgBonus: {},
			critsDealt: 0,
			energySpentThisRun: 0,
			firstTowerDamageWave: 0,
			lastTowerDamageSource: void 0,
			killstreak: {
				count: 0,
				best: 0,
				lastMilestone: 0
			}
		};
	}
	/**
	* Replace the full callback set. Passing an empty object detaches all
	* callbacks — used on component teardown so a destroyed view's closures
	* are not retained by the (navigation-persisted) engine.
	*/
	setCallbacks(opts) {
		this.onSnapshot = opts.onSnapshot ?? null;
		this.onGameOver = opts.onGameOver ?? null;
		this.onMilestone = opts.onMilestone ?? null;
		this.onStateChange = opts.onStateChange ?? null;
	}
	startRun(workshopUpgrades, forgeUpgrades, labLevels, startingCoins, unlockedBlueprints = [], tier = 1, challenge = null, killsByType = {}, selectedSkin = "classic", selectedBackground = "void", runSeed, verifiedMode = false) {
		resetEnemyIdCounter();
		resetProjectileIdCounter();
		this.particles = [];
		this.damageNumbers = [];
		this.shockwaves = [];
		this.deathEffects = [];
		this.nextDeathEffectId = 1;
		this.shakeAmount = 0;
		this.hitStopTimer = 0;
		this.speedMultiplier = 1;
		this.lastWave = 0;
		this.firedMilestones = /* @__PURE__ */ new Set();
		const prevViewWidth = this.state.viewWidth;
		const prevViewHeight = this.state.viewHeight;
		this.state = this.createInitialState();
		const runRng = createRunRng(runSeed);
		this.state.runSeed = runRng.seed;
		this.state.rngState = runRng;
		this.state.workshopUpgrades = { ...workshopUpgrades };
		this.state.battleUpgrades = seedBattleUpgradesFromForge(forgeUpgrades);
		this.state.labLevels = { ...labLevels };
		this.state.coins = startingCoins;
		this.state.tier = tier;
		this.state.activeChallenge = challenge;
		this.state.selectedSkin = selectedSkin;
		this.state.selectedBackground = selectedBackground;
		this.state.verifiedMode = verifiedMode;
		this.state.masteryDmgBonus = {};
		for (const type of Object.values(EnemyType)) {
			const bonus = getMasteryBonus(killsByType[type] ?? 0);
			if (bonus > 0) this.state.masteryDmgBonus[type] = bonus;
		}
		this.state.runActive = true;
		this.state.gameOver = false;
		this.state.paused = false;
		this.unlockedFieldBlueprints = [...unlockedBlueprints];
		this.statsDirty = true;
		if (!verifiedMode) {
			if (prevViewWidth != null) this.state.viewWidth = prevViewWidth;
			if (prevViewHeight != null) this.state.viewHeight = prevViewHeight;
		} else {
			this.state.viewWidth = GAME_CONFIG.VIEW_WIDTH;
			this.state.viewHeight = GAME_CONFIG.VIEW_HEIGHT;
		}
		this.state.tower = createTowerState(this.state);
		if (this.state.viewWidth != null) {
			this.state.tower.position.x = this.state.viewWidth / 2;
			this.state.tower.position.y = (this.state.viewHeight ?? this.state.viewWidth) / 2;
		}
		this.state.cash = getStartingEnergy(this.state);
		if (challenge === "glassTower") {
			this.state.tower.hp = 1;
			this.state.tower.maxHp = 1;
		}
		this.state.wave.betweenWaveTimer = 1;
		this.emitImmediateSnapshot();
		this.onStateChange?.();
	}
	/** Draw from the deterministic gameplay stream for run rewards or systems. */
	nextRandom() {
		return nextRunRandom(this.state.rngState);
	}
	update(dt) {
		this.checkGameOver();
		if (!this.state.runActive || this.state.gameOver || this.state.paused) return;
		if (this.hitStopTimer > 0) {
			this.hitStopTimer -= dt;
			this.updateShockwaves(dt);
			this.updateDeathEffects(dt);
			this.emitSnapshot(dt);
			return;
		}
		const effectiveDt = Math.min(dt * this.speedMultiplier, GAME_CONFIG.CLAMP_DELTA);
		this.state.elapsedTime += effectiveDt;
		if (this.statsDirty) {
			applyBattleUpgrades(this.state);
			this.statsDirty = false;
		}
		applyRegen(this.state, effectiveDt);
		updateWaveSystem(this.state, effectiveDt);
		if (this.state.wave.currentWave !== this.lastWave) {
			this.lastWave = this.state.wave.currentWave;
			this.emitImmediateSnapshot();
		}
		updateEnemySystem(this.state, effectiveDt);
		const enemyIndex = buildEnemyFrameIndex(this.state.enemies);
		updateTowerTargeting(this.state, effectiveDt, enemyIndex);
		updateProjectileSystem(this.state, effectiveDt, enemyIndex);
		removeDeadEnemies(this.state);
		this.updateParticles(effectiveDt);
		this.updateDamageNumbers(effectiveDt);
		this.updateShockwaves(effectiveDt);
		this.updateShake(effectiveDt);
		this.updateDeathEffects(effectiveDt);
		this.checkGameOver();
		this.checkMilestones();
		this.emitSnapshot(effectiveDt);
	}
	checkGameOver() {
		if (this.state.gameOver && this.onGameOver) {
			const coinsEarned = this.state.coins;
			this.state.totalRuns++;
			this.state.highestWave = Math.max(this.state.highestWave, this.state.wave.currentWave);
			const cb = this.onGameOver;
			this.onGameOver = null;
			cb(coinsEarned, this.state.wave.currentWave);
		}
	}
	checkMilestones() {
		const wave = this.state.wave.currentWave;
		if (this.firedMilestones.has(wave)) return;
		if (MILESTONE_WAVES.has(wave)) {
			this.firedMilestones.add(wave);
			if (this.onMilestone) this.onMilestone(`Wave ${wave} reached!`);
		}
	}
	emitSnapshot(dt) {
		this.snapshotTimer += dt;
		if (this.snapshotTimer < GAME_CONFIG.UI_SNAPSHOT_INTERVAL / 1e3) return;
		this.snapshotTimer = 0;
		this.buildAndEmitSnapshot();
	}
	emitImmediateSnapshot() {
		this.buildAndEmitSnapshot();
	}
	buildAndEmitSnapshot() {
		const t = this.state.tower;
		const w = this.state.wave;
		const boss = this.getActiveBoss();
		const snap = {
			wave: w.currentWave,
			towerHp: t.hp,
			towerMaxHp: t.maxHp,
			cash: this.state.cash,
			coins: this.state.coins,
			killCount: this.state.killCount,
			bossesDefeated: this.state.bossesDefeated,
			elapsedTime: this.state.elapsedTime,
			gameOver: this.state.gameOver,
			runActive: this.state.runActive,
			runSeed: this.state.runSeed,
			verifiedMode: this.state.verifiedMode,
			highestWave: this.state.highestWave,
			enemyCount: this.state.enemies.length,
			speed: this.speedMultiplier,
			towerDamage: t.stats.damage,
			towerFireRate: t.stats.fireRate,
			towerRange: t.stats.range,
			towerMultishotChance: t.stats.multishotChance,
			towerMultishotCount: t.stats.multishotCount,
			towerCritChance: t.stats.critChance,
			towerCritMultiplier: t.stats.critMultiplier,
			towerDefensePercent: t.stats.defensePercent,
			towerDefenseAbsolute: t.stats.defenseAbsolute,
			towerRegen: t.stats.regen,
			towerLifesteal: t.stats.lifesteal,
			towerThorns: t.stats.thorns,
			upgradeLevels: this.state.battleUpgrades,
			enemiesInWave: w.enemiesInWave,
			enemiesSpawned: w.enemiesSpawned,
			enemiesKilledThisWave: w.enemiesKilled,
			waveActive: w.waveActive,
			betweenWaveTimer: w.betweenWaveTimer,
			spawnInterval: w.spawnInterval,
			bossActive: !!boss,
			bossHp: boss ? boss.hp : 0,
			bossMaxHp: boss ? boss.maxHp : 0
		};
		this.lastSnapshot = snap;
		if (this.onSnapshot) this.onSnapshot(snap);
	}
	getLastSnapshot() {
		return this.lastSnapshot;
	}
	buyBattleUpgrade(id) {
		if (this.state.verifiedMode) return false;
		const currentLevel = this.state.battleUpgrades[id] ?? 0;
		const upgrade = buildBattleUpgradeList().find((u) => u.id === id);
		if (!upgrade) return false;
		if (upgrade.requiredBlueprint && !this.unlockedFieldBlueprints.includes(upgrade.requiredBlueprint)) return false;
		const maxLv = upgrade.maxLevel;
		const cost = getBattleUpgradeCost(id, currentLevel);
		if (this.state.cash >= cost && currentLevel < maxLv) {
			this.state.cash -= cost;
			this.state.energySpentThisRun += cost;
			this.state.battleUpgrades[id] = currentLevel + 1;
			this.statsDirty = true;
			applyBattleUpgrades(this.state);
			this.emitImmediateSnapshot();
			this.onStateChange?.();
			return true;
		}
		return false;
	}
	togglePause() {
		this.state.paused = !this.state.paused;
		this.onStateChange?.();
	}
	isPaused() {
		return this.state.paused;
	}
	setSpeed(multiplier) {
		this.speedMultiplier = multiplier === 0 ? 0 : Math.max(.1, Math.min(10, multiplier));
		this.state.paused = multiplier === 0;
		this.emitImmediateSnapshot();
		this.onStateChange?.();
	}
	/** Freeze the simulation for a few ms to punch up impactful kills. */
	triggerHitStop(seconds) {
		if (this.state.settings.reducedMotion) return;
		this.hitStopTimer = Math.max(this.hitStopTimer, seconds);
	}
	/** Spawn an expanding ring burst (tied to the particles setting). */
	addShockwave(x, y, color, maxRadius, duration, width = 2) {
		if (!this.state.settings.particles || this.state.settings.reducedMotion) return;
		this.shockwaves.push({
			x,
			y,
			color,
			radius: 0,
			maxRadius,
			life: duration,
			maxLife: duration,
			width
		});
	}
	updateShockwaves(dt) {
		for (let i = this.shockwaves.length - 1; i >= 0; i--) {
			const s = this.shockwaves[i];
			s.life -= dt;
			const t = Math.min(1, 1 - s.life / s.maxLife);
			s.radius = s.maxRadius * (1 - (1 - t) * (1 - t));
			if (s.life <= 0) {
				const li = this.shockwaves.length - 1;
				if (i !== li) this.shockwaves[i] = this.shockwaves[li];
				this.shockwaves.pop();
			}
		}
	}
	/** The currently-alive boss enemy, if any (for the boss health bar). */
	getActiveBoss() {
		for (const e of this.state.enemies) if (e.alive && e.isBoss) return e;
		return null;
	}
	addShake(amount) {
		if (this.state.settings.screenShake) this.shakeAmount = Math.min(GAME_CONFIG.MAX_SCREEN_SHAKE, this.shakeAmount + amount);
	}
	updateShake(dt) {
		if (this.shakeAmount > 0) {
			this.shakeAmount *= GAME_CONFIG.SHAKE_DECAY;
			if (this.shakeAmount < GAME_CONFIG.MIN_SCREEN_SHAKE) this.shakeAmount = 0;
		}
	}
	addParticles(x, y, color, count, speed = 80) {
		if (!this.state.settings.particles) return;
		const maxCount = this.state.settings.lowEffectsMode ? Math.min(count, 5) : Math.min(count, GAME_CONFIG.MAX_PARTICLES - this.particles.length);
		for (let i = 0; i < maxCount; i++) {
			const angle = Math.random() * Math.PI * 2;
			const spd = speed * (.5 + Math.random());
			this.particles.push({
				x,
				y,
				vx: Math.cos(angle) * spd,
				vy: Math.sin(angle) * spd,
				life: GAME_CONFIG.PARTICLE_LIFETIME * (.5 + Math.random() * .5),
				maxLife: GAME_CONFIG.PARTICLE_LIFETIME,
				color,
				size: 2 + Math.random() * 3,
				alpha: 1
			});
		}
	}
	addDamageNumber(x, y, text, color, kind, aggKey, aggValue) {
		if (!this.state.settings.damageNumbers) return;
		const resolvedKind = kind ?? "damage";
		if (aggKey !== void 0 && aggValue !== void 0 && resolvedKind === "damage") {
			const existing = this.dmgAggIndex.get(aggKey);
			if (existing && existing.life > 0 && existing.kind === "damage") {
				existing.aggValue = (existing.aggValue ?? 0) + aggValue;
				existing.text = formatFloatingText("damage", existing.aggValue);
				existing.life = existing.maxLife;
				existing.alpha = 1;
				existing.x = x;
				existing.y = y;
				existing.color = color;
				return;
			}
		}
		if (this.damageNumbers.length >= GAME_CONFIG.MAX_DAMAGE_NUMBERS) this.damageNumbers.shift();
		const ascent = DAMAGE_ASCENT[resolvedKind] ?? 30;
		const dn = {
			x,
			y,
			text,
			color,
			life: GAME_CONFIG.DAMAGE_NUMBER_LIFETIME,
			maxLife: GAME_CONFIG.DAMAGE_NUMBER_LIFETIME,
			alpha: 1,
			kind: resolvedKind,
			drift: ascent
		};
		this.damageNumbers.push(dn);
		if (aggKey !== void 0 && resolvedKind === "damage") {
			dn.aggValue = aggValue ?? 0;
			this.dmgAggIndex.set(aggKey, dn);
		}
	}
	/**
	* Spawn a render-only corpse proxy at the enemy's last position. The
	* proxy lives in `deathEffects` (separate from `state.enemies`) so it
	* never affects targeting, collision, or wave completion.
	*/
	addDeathEffect(enemy) {
		if (this.deathEffects.length >= GAME_CONFIG.MAX_DEATH_FX) this.deathEffects.shift();
		const reduced = this.state.settings.reducedMotion || this.state.settings.lowEffectsMode;
		const id = enemy.id;
		this.deathEffects.push({
			id: this.nextDeathEffectId++,
			x: enemy.position.x,
			y: enemy.position.y,
			color: enemy.isBoss ? GAME_CONFIG.NEON_PINK : enemy.color,
			size: enemy.size,
			shape: enemy.shape,
			isBoss: enemy.isBoss,
			isShiny: enemy.isShiny,
			rotation: id % 7 * .9,
			spin: (id % 2 === 0 ? 1 : -1) * (enemy.isBoss ? 1.2 : 3.5),
			age: 0,
			life: reduced ? GAME_CONFIG.DEATH_FX_LIFETIME_REDUCED : GAME_CONFIG.DEATH_FX_LIFETIME
		});
	}
	updateDeathEffects(dt) {
		for (let i = this.deathEffects.length - 1; i >= 0; i--) {
			const d = this.deathEffects[i];
			d.age += dt;
			d.rotation += d.spin * dt;
			if (d.age >= d.life) {
				const li = this.deathEffects.length - 1;
				if (i !== li) this.deathEffects[i] = this.deathEffects[li];
				this.deathEffects.pop();
			}
		}
	}
	updateParticles(dt) {
		for (let i = this.particles.length - 1; i >= 0; i--) {
			const p = this.particles[i];
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.life -= dt;
			p.alpha = Math.max(0, p.life / p.maxLife);
			if (p.life <= 0) {
				const li = this.particles.length - 1;
				if (i !== li) this.particles[i] = this.particles[li];
				this.particles.pop();
			}
		}
	}
	updateDamageNumbers(dt) {
		for (let i = this.damageNumbers.length - 1; i >= 0; i--) {
			const n = this.damageNumbers[i];
			n.y -= (n.drift ?? 30) * dt;
			n.life -= dt;
			n.alpha = Math.max(0, n.life / n.maxLife);
			if (n.life <= 0) {
				const li = this.damageNumbers.length - 1;
				if (i !== li) this.damageNumbers[i] = this.damageNumbers[li];
				this.damageNumbers.pop();
			}
		}
	}
	cleanup() {
		this.onSnapshot = null;
		this.onGameOver = null;
		this.onMilestone = null;
		this.onStateChange = null;
		this.onKillstreakMilestoneHandler = null;
		this.state.enemies = [];
		this.state.projectiles = [];
		this.particles = [];
		this.damageNumbers = [];
		this.dmgAggIndex.clear();
		this.shockwaves = [];
		this.deathEffects = [];
		this.hitStopTimer = 0;
		this.firedMilestones = /* @__PURE__ */ new Set();
		this.speedMultiplier = 1;
	}
};
export { BATTLE_UPGRADE_DEFS, BlueprintId, ChallengeId, EnemyType, GAME_CONFIG, GameEngine, UpgradeId, buildBattleUpgradeList, createRunRng, getBattleUpgradeCost, getBattleUpgradeEffect, nextRunRandom };
