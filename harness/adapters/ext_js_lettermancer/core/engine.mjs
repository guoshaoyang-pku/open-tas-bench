// packages/engine/src/content/enemies.ts
var ACT_BASE = [
  // Tuned with the balance bot (tests/sim.test.ts): ~45% wins at 40 wpm with no permanent upgrades.
  { name: "The Home Row", len: [3, 5], hp: 23, atk: 4, intentMs: 6850 },
  { name: "The Glyph Wastes", len: [4, 7], hp: 36, atk: 7, intentMs: 6350 },
  { name: "The Unicode Abyss", len: [5, 8], hp: 49, atk: 10, intentMs: 5850 }
];
var m = (name, glyph, traits, hp = 1, atk = 1, speed = 1, len = 0) => ({
  name,
  glyph,
  traits,
  hp,
  atk,
  speed,
  len
});
var ROSTER = [
  [
    m("Typo Imp", "\xBF", []),
    m("Serif Slime", "\xA7", ["splitter"], 1.1),
    m("Pilcrow", "\xB6", [], 1.4, 1, 1.15),
    m("Tilde Worm", "~", ["quick"], 0.8, 0.6, 0.55),
    m("Ampersand", "&", ["healer"], 1, 0.8)
  ],
  [
    m("Glyph Golem", "\u03A9", ["armored"], 1.4, 1, 1.2, 2),
    m("Ligature Leech", "\xE6", ["thief"], 0.9),
    m("Dagger", "\u2021", ["enrage"], 1),
    m("Psi Shade", "\u03A8", ["shifter"], 0.9),
    m("Theta Warden", "\u0398", ["warden"], 1.1, 0.8)
  ],
  [
    m("Sigma Beast", "\u03A3", ["armored", "enrage"], 1.3, 1, 1.1, 1),
    m("Lambda Lurker", "\u03BB", ["shifter", "quick"], 0.8, 0.6, 0.6),
    m("Null Knight", "\xD8", ["warden", "armored"], 1.2, 0.9, 1.1, 1),
    m("Phi Siren", "\u03A6", ["summoner"], 1),
    m("Xi Swarm", "\u039E", ["splitter", "quick"], 0.9, 0.7, 0.7)
  ]
];
var ELITES = [
  m("Octothorpe", "#", ["armored", "summoner"], 2.6, 1.4, 1, 2),
  m("The Asterisk", "*", ["thief", "enrage"], 2.4, 1.4, 0.9, 2),
  m("At-Lord", "@", ["shifter", "warden"], 2.5, 1.3, 1, 2)
];
var MINION = m("Comma", ",", ["quick"], 0.35, 0.5, 0.7);
var TRAIT_EVERY = {
  shifter: 5e3,
  healer: 6e3,
  warden: 7e3,
  summoner: 8e3
};
var SHIFT_WARN_MS = 1200;
var MAX_MINIONS = 2;
var BOSSES = {
  hydra: {
    rule: "hydra",
    name: "Hydra of Ands",
    glyph: "&",
    desc: "Every hit grows a new head.",
    phases: [0.5],
    phaseDesc: ["It grows a third head, and heads come faster."],
    len: [7, 10],
    hp: 1
  },
  mirror: {
    rule: "mirror",
    name: "Mirror Scribe",
    glyph: "\u018E",
    desc: "Its words are written backwards. Type exactly what you see.",
    phases: [0.5],
    phaseDesc: ["The mirror cracks: it strikes faster and its words grow longer."],
    len: [4, 6],
    hp: 0.9
  },
  blackout: {
    rule: "blackout",
    name: "Blackout",
    glyph: "\u25CF",
    desc: "Its words fade after a moment. Type from memory.",
    phases: [0.5],
    phaseDesc: ["The dark deepens: words vanish faster."],
    // Short enough to hold in memory: it's a memory test, not a reading-speed spike (issue #19).
    len: [4, 7],
    hp: 1
  },
  redactor: {
    rule: "redactor",
    name: "The Redactor",
    glyph: "\u01A6",
    desc: "It blots out a letter in every word. Work out the word and type all of it.",
    phases: [0.5],
    phaseDesc: ["Two letters are blotted out now."],
    len: [5, 7],
    hp: 1
  },
  grammarian: {
    rule: "grammarian",
    name: "The Grammarian",
    glyph: "\u0393",
    desc: "It speaks in long words, then punctuation, then whole phrases.",
    phases: [0.66, 0.33],
    phaseDesc: ["Its words now end in punctuation.", "It speaks in two-word phrases. Type the space."],
    len: [7, 10],
    hp: 1.1
  },
  wyrm: {
    rule: "wyrm",
    name: "Lexicon Wyrm",
    glyph: "W",
    desc: "A vast, slow beast of very long words.",
    phases: [0.5],
    phaseDesc: ["It sheds commas: small foes join the fight."],
    len: [9, 12],
    hp: 1.3
  }
};
var BOSS_POOLS = [
  ["hydra", "mirror"],
  ["blackout", "redactor"],
  ["grammarian", "wyrm"]
];
var BOSS_BASE = [
  { hp: 146, atk: 9, intentMs: 6350 },
  { hp: 243, atk: 13, intentMs: 5850 },
  { hp: 356, atk: 18, intentMs: 5510 }
];
var BLACKOUT_VISIBLE_MS = [2e3, 1300];
var PUNCTUATION = ",.;:!?";

// packages/engine/src/content/oaths.ts
var OATHS = {
  swift: { id: "swift", name: "Oath of Haste", desc: "Enemies attack 12% faster per level.", max: 3 },
  iron: { id: "iron", name: "Oath of Iron", desc: "Enemies have 20% more health per level.", max: 3 },
  fragile: { id: "fragile", name: "Oath of Care", desc: "Every typo costs 1 health.", max: 1 },
  brittle: {
    id: "brittle",
    name: "Oath of Flow",
    desc: "Your combo breaks if you stop typing for 2.5 seconds.",
    max: 1
  },
  caps: { id: "caps", name: "Oath of Capitals", desc: "Some words are capitalized, and case matters.", max: 1 },
  punct: { id: "punct", name: "Oath of Punctuation", desc: "Some words end in punctuation you must type.", max: 1 },
  scarce: { id: "scarce", name: "Oath of Scarcity", desc: "Shop prices rise 25% per level.", max: 2 },
  sand: {
    id: "sand",
    name: "Oath of the Sandglass",
    desc: "Every fight has a sand timer: 60s, then 45s (bosses get double). When it runs out, lose 1 health a second.",
    max: 2
  }
};
var SAND_SECONDS = [60, 45];
var OATH_IDS = Object.keys(OATHS);
var oath = (o, id) => Math.max(0, Math.min(OATHS[id].max, o[id] ?? 0));
var heat = (o) => OATH_IDS.reduce((s, id) => s + oath(o, id), 0);
var MAX_HEAT = OATH_IDS.reduce((s, id) => s + OATHS[id].max, 0);

// packages/engine/src/mods.ts
var RARITY_NAMES = ["Common", "Rare", "Epic", "Heroic"];
var POTENCY = [1, 1.5, 2, 3];
var STEP = [1, 2, 2, 3];
var GLASS_MULT = [3, 4, 5, 6];
var BURN_PER_EMBER = 2;
var FROST_PUSH_MS = 700;
var SPARK_DAMAGE = 3;
var burnOf = (r) => Math.round(BURN_PER_EMBER * POTENCY[r]);
var frostOf = (r) => Math.round(FROST_PUSH_MS * POTENCY[r]);
var sparkOf = (r) => Math.round(SPARK_DAMAGE * POTENCY[r]);
var MODS = {
  ember: {
    id: "ember",
    name: "Ember",
    glyph: "\u25B2",
    color: "#f2743a",
    muse: "ignis",
    cost: 7,
    describe: (r) => `Each letter adds ${burnOf(r)} Burn: damage every second that fades by 1.`
  },
  frost: {
    id: "frost",
    name: "Frost",
    glyph: "\u25C6",
    color: "#7ccbf5",
    muse: "glacia",
    cost: 6,
    describe: (r) => `Each letter pushes the target's attack back ${(frostOf(r) / 1e3).toFixed(1)}s.`
  },
  spark: {
    id: "spark",
    name: "Spark",
    glyph: "\u03DF",
    color: "#f4dc6b",
    muse: "volta",
    cost: 7,
    describe: (r) => `Each letter zaps another enemy for ${sparkOf(r)}, scaled by combo.`
  },
  gold: {
    id: "gold",
    name: "Gold",
    glyph: "\u25CF",
    color: "#e9c46a",
    muse: "aurum",
    cost: 5,
    describe: (r) => `Each letter earns ${STEP[r]} coin${STEP[r] > 1 ? "s" : ""}.`
  },
  echo: {
    id: "echo",
    name: "Echo",
    glyph: "\u25CE",
    color: "#b79cf2",
    muse: "resona",
    cost: 6,
    describe: (r) => `The letter deals +${POTENCY[r]} damage.`
  },
  glass: {
    id: "glass",
    name: "Glass",
    glyph: "\u25C7",
    color: "#eaf2ff",
    muse: null,
    cost: 8,
    describe: (r) => `The letter deals \xD7${GLASS_MULT[r]}, but mistyping it shatters the Glass.`
  },
  ward: {
    id: "ward",
    name: "Ward",
    glyph: "\u25A0",
    color: "#7fe0b0",
    muse: "aegis",
    cost: 6,
    describe: (r) => `Each letter grants ${STEP[r]} Shield for this fight.`
  }
};
var MOD_IDS = Object.keys(MODS);
var MAX_MODS_PER_KEY = 2;
function installMod(keyMods, key, mod, rarity = 0) {
  const current = keyMods[key] ?? [];
  const same = current.findIndex((b2) => b2.mod === mod);
  if (same >= 0) {
    const next2 = current.map(
      (b2, i) => i === same ? { mod, rarity: Math.min(3, Math.max(b2.rarity + 1, rarity)) } : b2
    );
    return { keyMods: { ...keyMods, [key]: next2 }, replaced: null, upgraded: true };
  }
  const next = [...current, { mod, rarity }];
  const replaced = next.length > MAX_MODS_PER_KEY ? next.shift().mod : null;
  return { keyMods: { ...keyMods, [key]: next }, replaced, upgraded: false };
}
function removeMod(keyMods, key, mod) {
  const next = (keyMods[key] ?? []).filter((b2) => b2.mod !== mod);
  const out = { ...keyMods, [key]: next };
  if (next.length === 0) delete out[key];
  return out;
}
var modsOn = (keyMods, key) => (keyMods[key] ?? []).map((b2) => b2.mod);
var MUSES = {
  ignis: { id: "ignis", name: "Ignis", title: "Muse of Flame", color: "#f2743a", mod: "ember" },
  glacia: { id: "glacia", name: "Glacia", title: "Muse of Winter", color: "#7ccbf5", mod: "frost" },
  volta: { id: "volta", name: "Volta", title: "Muse of Storms", color: "#f4dc6b", mod: "spark" },
  aurum: { id: "aurum", name: "Aurum", title: "Muse of Plenty", color: "#e9c46a", mod: "gold" },
  resona: { id: "resona", name: "Resona", title: "Muse of Song", color: "#b79cf2", mod: "echo" },
  aegis: { id: "aegis", name: "Aegis", title: "Muse of the Wall", color: "#7fe0b0", mod: "ward" }
};
var MUSE_IDS = Object.keys(MUSES);
var b = (id, name, muses, glyph, desc) => ({
  id,
  name,
  muses,
  glyph,
  desc
});
var BLESSINGS = {
  kindling: b("kindling", "Kindling", ["ignis"], "\u2660", "Burn ticks twice as often."),
  wildfire: b("wildfire", "Wildfire", ["ignis"], "\u2736", "When a burning enemy dies, its Burn leaps to another enemy."),
  flashpoint: b("flashpoint", "Flashpoint", ["ignis"], "\u2726", "Critical hits add 6 Burn."),
  "cold-snap": b("cold-snap", "Cold Snap", ["glacia"], "\u2744", "Every 20 combo pushes back every enemy attack by 1.5s."),
  brittle: b("brittle", "Brittle", ["glacia"], "\u2727", "Enemies less than 30% charged take 25% more damage."),
  permafrost: b(
    "permafrost",
    "Permafrost",
    ["glacia"],
    "\u2745",
    "Frost also pushes back every other enemy at half strength."
  ),
  arc: b("arc", "Arc", ["volta"], "\u21AF", "Every spark jumps to a second enemy."),
  static: b("static", "Static", ["volta"], "\u03DF", "The first letter of every word zaps a random enemy for 2."),
  overcharge: b("overcharge", "Overcharge", ["volta"], "\u26A1", "Sparks deal double damage to enemies above half health."),
  tithe: b("tithe", "Tithe", ["aurum"], "\u2696", "Shop prices are 20% lower."),
  midas: b("midas", "Midas", ["aurum"], "\u265B", "Words deal +1 damage for every 15 coins you hold (up to +5)."),
  windfall: b("windfall", "Windfall", ["aurum"], "\u272A", "Every kill drops 3 coins."),
  reverb: b("reverb", "Reverb", ["resona"], "\u224B", "Doubled letters (ee, ll, ss) each count double."),
  chorus: b("chorus", "Chorus", ["resona"], "\u266B", "Every combo tier above \xD71 is worth \xD70.5 more."),
  crescendo: b("crescendo", "Crescendo", ["resona"], "\u2669", "Each clean word in a row deals +1 more damage (up to +8)."),
  bulwark: b("bulwark", "Bulwark", ["aegis"], "\u25A3", "Keep up to 10 Shield between fights."),
  riposte: b("riposte", "Riposte", ["aegis"], "\u2694", "When Shield blocks a hit, the attacker takes that much damage."),
  mending: b("mending", "Mending", ["aegis"], "\u271A", "Heal 3 health after every fight."),
  steam: b("steam", "Steam", ["ignis", "glacia"], "\u2601", "Frost on a burning enemy deals its Burn at once."),
  plasma: b("plasma", "Plasma", ["ignis", "volta"], "\u2739", "Sparks add 2 Burn to what they hit."),
  rime: b("rime", "Rime Guard", ["glacia", "aegis"], "\u2746", "Frost letters also grant 1 Shield."),
  currency: b("currency", "Currency", ["volta", "aurum"], "\u2301", "Every spark earns a coin."),
  roaring: b("roaring", "Roaring Flame", ["resona", "ignis"], "\u2668", "Echo letters also add 1 Burn."),
  "golden-aegis": b(
    "golden-aegis",
    "Golden Aegis",
    ["aurum", "aegis"],
    "\u25C8",
    "Start each fight with Shield equal to a tenth of your coins."
  ),
  thunderclap: b("thunderclap", "Thunderclap", ["resona", "volta"], "\u2607", "Critical hits zap every enemy for 5.")
};
var BLESSING_IDS = Object.keys(BLESSINGS);
var isDuo = (id) => BLESSINGS[id].muses.length > 1;
function musesHeld(keyMods, blessings) {
  const out = /* @__PURE__ */ new Set();
  for (const list of Object.values(keyMods)) for (const kb of list) if (MODS[kb.mod].muse) out.add(MODS[kb.mod].muse);
  for (const id of blessings) if (!isDuo(id)) out.add(BLESSINGS[id].muses[0]);
  return out;
}
function eligibleDuos(keyMods, blessings) {
  const held = musesHeld(keyMods, blessings);
  return BLESSING_IDS.filter(
    (id) => isDuo(id) && !blessings.includes(id) && BLESSINGS[id].muses.every((m2) => held.has(m2))
  );
}
var RELICS = {
  "twin-fangs": {
    id: "twin-fangs",
    name: "Twin Fangs",
    glyph: "\u1D42",
    desc: "Words with a double letter (ll, ee, ss\u2026) deal \xD72.",
    cost: 16
  },
  "no-e": { id: "no-e", name: "Lipogram", glyph: "\u0246", desc: "Words without the letter E deal +50%.", cost: 14 },
  marathon: { id: "marathon", name: "Marathon", glyph: "\u221E", desc: "Words of 8+ letters heal 2 health.", cost: 15 },
  "steady-hands": {
    id: "steady-hands",
    name: "Steady Hands",
    glyph: "\u2248",
    desc: "A typo halves your combo instead of resetting it.",
    cost: 18
  },
  whetstone: { id: "whetstone", name: "Whetstone", glyph: "\u27CB", desc: "+2 base damage on every word.", cost: 14 },
  hourglass: { id: "hourglass", name: "Hourglass", glyph: "\u29D7", desc: "Enemies attack 15% slower.", cost: 18 },
  interest: {
    id: "interest",
    name: "Interest",
    glyph: "%",
    desc: "After each fight, +1 coin per 5 held (max 5).",
    cost: 12
  },
  vampire: { id: "vampire", name: "Fang Ink", glyph: "\u2020", desc: "Every 25 combo heals 3 health.", cost: 16 },
  "first-strike": {
    id: "first-strike",
    name: "First Strike",
    glyph: "\xBB",
    desc: "Your first word each fight deals \xD73.",
    cost: 13
  },
  thorns: { id: "thorns", name: "Thorns", glyph: "\u2731", desc: "When hit, deal 4 damage back to the attacker.", cost: 13 },
  "hydra-tooth": {
    id: "hydra-tooth",
    name: "Hydra's Tooth",
    glyph: "\u2646",
    desc: "Every kill heals 2 health.",
    cost: 0,
    boss: "hydra"
  },
  "mirror-shard": {
    id: "mirror-shard",
    name: "Mirror Shard",
    glyph: "\u25EB",
    desc: "Start every fight with 6 Shield.",
    cost: 0,
    boss: "mirror"
  },
  "night-lantern": {
    id: "night-lantern",
    name: "Night Lantern",
    glyph: "\u263E",
    desc: "Your whole combo carries into the next fight, not half.",
    cost: 0,
    boss: "blackout"
  },
  "red-pen": {
    id: "red-pen",
    name: "Red Pen",
    glyph: "\u270E",
    desc: "The first typo in each fight doesn't break your combo.",
    cost: 0,
    boss: "redactor"
  }
};
var RELIC_IDS = Object.keys(RELICS).filter((id) => !RELICS[id].boss);
var BOSS_RELIC = Object.fromEntries(
  Object.keys(RELICS).filter((id) => RELICS[id].boss).map((id) => [RELICS[id].boss, id])
);
var COMBO_TIERS = [
  { at: 0, mult: 1 },
  { at: 10, mult: 1.5 },
  { at: 25, mult: 2 },
  { at: 50, mult: 3 },
  { at: 100, mult: 4 }
];
function comboTier(combo, blessings = []) {
  let tier = 0;
  for (let i = 0; i < COMBO_TIERS.length; i++) if (combo >= COMBO_TIERS[i].at) tier = i;
  const chorus = blessings.includes("chorus") && tier > 0 ? 0.5 * tier : 0;
  return { tier, mult: COMBO_TIERS[tier].mult + chorus };
}
function resolveWord(word, x) {
  const has2 = (id) => x.relics.includes(id);
  const bless = (id) => x.blessings.includes(id);
  const { mult: comboMult } = comboTier(x.combo, x.blessings);
  const r = { dmg: 0, crit: false, burn: 0, frostMs: 0, sparks: [], coins: 0, shield: 0, heal: 0 };
  const lower2 = word.toLowerCase();
  let base = 0;
  for (let i = 0; i < lower2.length; i++) {
    const ch = lower2[i];
    const boons = x.keyMods[ch] ?? [];
    let v = 1;
    for (const kb of boons) if (kb.mod === "echo") v += POTENCY[kb.rarity];
    for (const kb of boons) if (kb.mod === "glass") v *= GLASS_MULT[kb.rarity];
    if (bless("reverb") && (lower2[i - 1] === ch || lower2[i + 1] === ch) && /[a-z]/.test(ch)) v *= 2;
    base += v;
    for (const kb of boons) {
      if (kb.mod === "ember") r.burn += burnOf(kb.rarity);
      else if (kb.mod === "frost") {
        r.frostMs += frostOf(kb.rarity);
        if (bless("rime")) r.shield += 1;
      } else if (kb.mod === "spark") r.sparks.push(Math.round(sparkOf(kb.rarity) * comboMult));
      else if (kb.mod === "gold") r.coins += STEP[kb.rarity];
      else if (kb.mod === "ward") r.shield += STEP[kb.rarity];
      else if (kb.mod === "echo" && bless("roaring")) r.burn += 1;
    }
  }
  if (has2("whetstone")) base += 2;
  if (bless("midas")) base += Math.min(5, Math.floor(x.coins / 15));
  if (bless("crescendo")) base += Math.min(8, x.streak);
  let mult = comboMult;
  if (has2("twin-fangs") && /(.)\1/.test(lower2)) {
    mult *= 2;
    r.crit = true;
  }
  if (has2("no-e") && !lower2.includes("e")) mult *= 1.5;
  if (has2("first-strike") && x.firstWord) {
    mult *= 3;
    r.crit = true;
  }
  r.dmg = Math.round(base * mult);
  if (r.crit && bless("flashpoint")) r.burn += 6;
  if (has2("marathon") && word.length >= 8) r.heal = 2;
  return r;
}

// packages/engine/src/rng.ts
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
var randInt = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));
var pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
function shuffle(rng, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
var sample = (rng, arr, n) => shuffle(rng, [...arr]).slice(0, n);
function deriveSeed(seed, stream) {
  let h = (seed ^ Math.imul(stream + 1, 2654435761)) >>> 0;
  h = Math.imul(h ^ h >>> 16, 2246822507) >>> 0;
  h = Math.imul(h ^ h >>> 13, 3266489909) >>> 0;
  return (h ^ h >>> 16) >>> 0;
}

// packages/engine/src/state.ts
var NO_BONUSES = {
  maxHp: 0,
  startCoins: 0,
  startCombo: 0,
  extraChoices: 0,
  rerolls: 0,
  secondWind: 0,
  inkBonus: 0,
  firstBoonRarity: 0,
  startShield: 0,
  graceMs: 0,
  coinMult: 1,
  healAfterFight: 0,
  startBoon: null
};

// packages/engine/src/stats.ts
var MAX_LATENCY_MS = 2e3;
var emptyStats = () => ({ keys: {}, bigrams: {} });
var keyStat = (s, k) => s.keys[k] ??= { n: 0, err: 0, lat: 0, latN: 0 };
function recordCorrect(s, key, prev, latencyMs) {
  const k = keyStat(s, key);
  k.n++;
  if (prev && latencyMs !== null && latencyMs > 0 && latencyMs <= MAX_LATENCY_MS) {
    k.lat += latencyMs;
    k.latN++;
    const b2 = s.bigrams[prev + key] ??= { lat: 0, n: 0 };
    b2.lat += latencyMs;
    b2.n++;
  }
}
function recordError(s, expected) {
  keyStat(s, expected).err++;
}
function mergeStats(into, from) {
  for (const [k, v] of Object.entries(from.keys)) {
    const t = keyStat(into, k);
    t.n += v.n;
    t.err += v.err;
    t.lat += v.lat;
    t.latN += v.latN;
  }
  for (const [k, v] of Object.entries(from.bigrams)) {
    const t = into.bigrams[k] ??= { lat: 0, n: 0 };
    t.lat += v.lat;
    t.n += v.n;
  }
  return into;
}
var MIN_SAMPLES = 5;
function keyWeakness(s) {
  const entries = Object.entries(s.keys).filter(([, v]) => v.n + v.err >= MIN_SAMPLES);
  let totLat = 0;
  let totN = 0;
  for (const [, v] of entries) {
    totLat += v.lat;
    totN += v.latN;
  }
  const avg = totN ? totLat / totN : 0;
  const raw = {};
  let max = 0;
  for (const [k, v] of entries) {
    const slow = avg && v.latN ? Math.max(0, v.lat / v.latN / avg - 1) : 0;
    const errRate = v.err / (v.n + v.err);
    const score = slow + errRate * 4;
    raw[k] = score;
    max = Math.max(max, score);
  }
  if (max > 0) for (const k in raw) raw[k] /= max;
  return raw;
}
function topWeakKeys(s, n) {
  return Object.entries(keyWeakness(s)).filter(([, v]) => v > 0).sort((a, b2) => b2[1] - a[1]).slice(0, n).map(([k]) => k);
}
function nemesisBigram(s, minSamples = 3) {
  let best = null;
  for (const [bg, v] of Object.entries(s.bigrams)) {
    if (v.n < minSamples) continue;
    const ms = v.lat / v.n;
    if (!best || ms > best.ms) best = { bigram: bg, ms };
  }
  return best;
}
function accuracy(s) {
  let n = 0;
  let err = 0;
  for (const v of Object.values(s.keys)) {
    n += v.n;
    err += v.err;
  }
  return n + err ? n / (n + err) : 1;
}
var MASTERY_NAMES = ["Unranked", "Bronze", "Silver", "Gold"];
var MASTERY_RULES = {
  samples: 30,
  tiers: [
    [380, 0.1],
    [270, 0.05],
    [190, 0.025]
  ]
};
function keyMastery(s) {
  const out = {};
  for (const k of "abcdefghijklmnopqrstuvwxyz") {
    const v = s.keys[k];
    let rank = 0;
    if (v && v.n + v.err >= MASTERY_RULES.samples && v.latN > 0) {
      const lat = v.lat / v.latN;
      const err = v.err / (v.n + v.err);
      MASTERY_RULES.tiers.forEach(([ms, e], i) => {
        if (lat <= ms && err <= e) rank = i + 1;
      });
    }
    out[k] = rank;
  }
  return out;
}
var totalCorrect = (s) => Object.values(s.keys).reduce((n, v) => n + v.n, 0);

// packages/engine/src/run.ts
var ACTS = 3;
var ROOMS_PER_ACT = 7;
var BASE_HP = 50;
var GENTLE_HP = 0.7;
var GENTLE_SPEED = 0.6;
var power = (mod, rarity = 0) => ({ mod, rarity });
var STARTERS = {
  apprentice: {
    id: "apprentice",
    name: "Apprentice",
    desc: "Ember on E, Gold on A. A warm, forgiving start.",
    keyMods: { e: [power("ember")], a: [power("gold")] },
    relics: [],
    coins: 5,
    unlock: null
  },
  glassblower: {
    id: "glassblower",
    name: "Glassblower",
    desc: "Glass on E, T and O. Huge hits \u2014 if your fingers are honest.",
    keyMods: { e: [power("glass")], t: [power("glass")], o: [power("glass")] },
    relics: [],
    coins: 0,
    unlock: "Reach Act 3"
  },
  cryomancer: {
    id: "cryomancer",
    name: "Cryomancer",
    desc: "Frost on S and R, Spark on N. Control the tempo.",
    keyMods: { s: [power("frost")], r: [power("frost")], n: [power("spark")] },
    relics: [],
    coins: 0,
    unlock: "Beat an elite or boss without a single typo"
  },
  tycoon: {
    id: "tycoon",
    name: "Tycoon",
    desc: "Gold on E and T, 15 coins and the Interest relic. Buy your power.",
    keyMods: { e: [power("gold")], t: [power("gold")] },
    relics: ["interest"],
    coins: 15,
    unlock: "Hold 60 coins at once"
  }
};
var STARTER_IDS = Object.keys(STARTERS);
function newRun(starter, seed, rng, oaths = {}, bonuses = NO_BONUSES, gentle = false) {
  const s = STARTERS[starter];
  const maxHp = BASE_HP + bonuses.maxHp;
  return {
    seed,
    starter,
    hp: maxHp,
    maxHp,
    coins: s.coins + bonuses.startCoins,
    keyMods: bonuses.startBoon ? installMod(structuredClone(s.keyMods), bonuses.startBoon.key, bonuses.startBoon.mod, bonuses.startBoon.rarity).keyMods : structuredClone(s.keyMods),
    relics: [...s.relics],
    blessings: [],
    oaths: { ...oaths },
    bonuses: { ...bonuses },
    act: 1,
    room: 0,
    bosses: BOSS_POOLS.map((pool) => pick(rng, pool)),
    carryCombo: bonuses.startCombo,
    carryShield: 0,
    secondWindLeft: bonuses.secondWind > 0,
    gentle,
    rerollsLeft: bonuses.rerolls,
    totals: {
      correct: 0,
      errors: 0,
      activeMs: 0,
      maxCombo: 0,
      words: 0,
      fights: 0,
      perfectFights: 0,
      peakWpm: 0,
      maxCoins: s.coins + bonuses.startCoins,
      coinsSpent: 0
    },
    stats: emptyStats(),
    result: null
  };
}
function weighted(rng, pool) {
  const total = pool.reduce((s, [w]) => s + w, 0);
  let x = rng() * total;
  for (const [w, v] of pool) {
    x -= w;
    if (x < 0) return v;
  }
  return pool[pool.length - 1][1];
}
function rollDoors(run, rng, history) {
  const r = run.room;
  const museDoor = (exclude = []) => ({
    node: "fight",
    reward: {
      kind: "muse",
      muse: pick(
        rng,
        MUSE_IDS.filter((m2) => !exclude.includes(m2))
      )
    }
  });
  if (r === 0) {
    const a = museDoor();
    return [a, museDoor([a.reward.muse])];
  }
  if (r === ROOMS_PER_ACT - 1) {
    return [
      { node: "shop", reward: null },
      { node: "fight", reward: { kind: "heal" } }
    ];
  }
  const shopRecently = history.slice(-2).includes("shop");
  const eliteThisAct = history.includes("elite");
  const pool = [
    [45, () => museDoor()],
    [14, () => ({ node: "fight", reward: { kind: "coins" } })],
    [run.hp < run.maxHp * 0.7 ? 10 : 3, () => ({ node: "fight", reward: { kind: "heal" } })],
    [r >= 2 && !eliteThisAct ? 16 : 0, () => ({ node: "elite", reward: { kind: "relic" } })],
    [r >= 2 && !shopRecently ? 13 : 0, () => ({ node: "shop", reward: null })],
    [18, () => ({ node: "event", reward: null })]
  ];
  const count = rng() < 0.5 ? 2 : 3;
  const doors = [];
  for (let tries = 0; doors.length < count && tries < 40; tries++) {
    const d = weighted(rng, pool)();
    const same = doors.some((o) => o.node === d.node && JSON.stringify(o.reward) === JSON.stringify(d.reward));
    const sameMuse = doors.some(
      (o) => o.reward?.kind === "muse" && d.reward?.kind === "muse" && o.reward.muse === d.reward.muse
    );
    if (!same && !sameMuse) doors.push(d);
  }
  if (!doors.some((d) => d.node === "fight" || d.node === "elite")) doors[0] = museDoor();
  return doors;
}
function monster(run, def, rng, kind) {
  const base = ACT_BASE[run.act - 1];
  const iron = (1 + 0.2 * oath(run.oaths, "iron")) * (run.gentle ? GENTLE_HP : 1);
  const hp = Math.round(base.hp * def.hp * iron * (0.9 + rng() * 0.2));
  return {
    kind,
    name: def.name,
    glyph: def.glyph,
    hp,
    maxHp: hp,
    atk: Math.max(1, Math.round(base.atk * def.atk)),
    intentMs: Math.round(base.intentMs * def.speed * (0.92 + rng() * 0.16)),
    minLen: base.len[0] + (def.len ?? 0),
    maxLen: base.len[1] + (def.len ?? 0),
    traits: [...def.traits]
  };
}
function makeEncounter(run, node, rng) {
  const roster = ROSTER[run.act - 1];
  const foe = () => monster(run, pick(rng, roster), rng, "normal");
  if (node === "fight") {
    if (run.act === 1 && run.room === 0) return [[foe()], [foe()]];
    if (run.act === 1) return [[foe(), foe()], [foe()]];
    if (run.act === 2)
      return [
        [foe(), foe()],
        [foe(), foe()]
      ];
    return rng() < 0.5 ? [
      [foe(), foe()],
      [foe(), foe()]
    ] : [[foe(), foe()], [foe()], [foe(), foe()]];
  }
  if (node === "elite") return [[monster(run, pick(rng, ELITES), rng, "elite"), foe()]];
  if (node === "boss") {
    const rule = run.bosses[run.act - 1];
    const def = BOSSES[rule];
    const base = BOSS_BASE[run.act - 1];
    const hp = Math.round(base.hp * def.hp * (1 + 0.2 * oath(run.oaths, "iron")) * (run.gentle ? GENTLE_HP : 1));
    return [
      [
        {
          kind: "boss",
          name: def.name,
          glyph: def.glyph,
          hp,
          maxHp: hp,
          atk: base.atk,
          intentMs: rule === "wyrm" ? Math.round(base.intentMs * 1.25) : base.intentMs,
          minLen: def.len[0],
          maxLen: def.len[1],
          traits: [],
          rule
        }
      ]
    ];
  }
  return [];
}
function rollRarity(run, rng, floor = 0) {
  const tilt = (run.act - 1) * 5;
  const weights = [
    [60 - tilt * 2, 0],
    [28 + tilt, 1],
    [10 + tilt, 2],
    [2, 3]
  ];
  return Math.max(floor, weighted(rng, weights));
}
function museOffers(run, muse, rng, count, floor = 0) {
  const out = [{ kind: "power", mod: MUSES[muse].mod, rarity: rollRarity(run, rng, floor) }];
  const blessings = sample(
    rng,
    BLESSING_IDS.filter((id) => !isDuo(id) && BLESSINGS[id].muses[0] === muse && !run.blessings.includes(id)),
    count - 1
  );
  for (const id of blessings) out.push({ kind: "blessing", id });
  const duos = eligibleDuos(run.keyMods, run.blessings).filter((id) => BLESSINGS[id].muses.includes(muse));
  if (duos.length && out.length > 1 && rng() < 0.45) out[out.length - 1] = { kind: "blessing", id: pick(rng, duos) };
  while (out.length < count) out.push({ kind: "power", mod: MUSES[muse].mod, rarity: rollRarity(run, rng, floor) });
  return out;
}
function relicOffers(run, rng, n) {
  return sample(
    rng,
    RELIC_IDS.filter((r) => !run.relics.includes(r)),
    n
  ).map((relic) => ({ kind: "relic", relic }));
}
function fightCoins(run, node, reward, rng) {
  const base = node === "boss" ? 15 : node === "elite" ? 10 : randInt(rng, 4, 6);
  return Math.round((base + (reward?.kind === "coins" ? 18 + run.act * 6 : 0)) * run.bonuses.coinMult);
}
function priceFactor(run) {
  return (1 + 0.25 * oath(run.oaths, "scarce")) * (run.blessings.includes("tithe") ? 0.8 : 1);
}
function rollShop(run, rng) {
  const f = priceFactor(run);
  const bump = run.act - 1;
  const items = sample(rng, MOD_IDS, 4).map((mod) => {
    const rarity = rollRarity(run, rng);
    return {
      kind: "mod",
      mod,
      rarity,
      cost: Math.round((MODS[mod].cost + bump + rarity * 4) * f),
      sold: false
    };
  });
  for (const o of relicOffers(run, rng, 2))
    if (o.kind === "relic")
      items.push({
        kind: "relic",
        relic: o.relic,
        cost: Math.round((RELICS[o.relic].cost + bump * 2) * f),
        sold: false
      });
  items.push({ kind: "heal", amount: 15, cost: Math.round((6 + bump * 2) * f), sold: false });
  return items;
}
var REROLL_BASE = 3;
function runScore(run) {
  const t = run.totals;
  const acc2 = t.correct + t.errors ? t.correct / (t.correct + t.errors) : 0;
  const progress = run.result === "won" ? ACTS * 1e3 + 1500 : (run.act - 1) * 1e3 + run.room * 100;
  const skill = t.words * 3 + t.maxCombo * 4 + Math.round(t.peakWpm * 5);
  return Math.round((progress + skill) * (0.5 + acc2 / 2) * (1 + heat(run.oaths) * 0.1));
}

// packages/engine/src/combat.ts
var THORNS_DMG = 4;
var VAMPIRE_EVERY = 25;
var VAMPIRE_HEAL = 3;
var COLD_SNAP_EVERY = 20;
var COLD_SNAP_MS = 1500;
var FLOW_BREAK_MS = 2500;
var STAGGER_MS = 1200;
var MIN_INTENT_MS = 2500;
var has = (run, id) => run.blessings.includes(id);
var lower = (s) => s.toLowerCase();
function keyMatches(run, key, expected) {
  if (expected === void 0) return false;
  return oath(run.oaths, "caps") ? key === expected : lower(key) === lower(expected);
}
function transformWord(run, e, word, ctx) {
  if (e.rule === "mirror") return [...word].reverse().join("");
  if (e.rule === "grammarian" && e.phase >= 2) {
    if (e.phase >= 3) word = `${word} ${ctx.nextWord({ ...e, minLen: 3, maxLen: 5 }, /* @__PURE__ */ new Set())}`;
    return word + PUNCTUATION[Math.floor(ctx.rng() * PUNCTUATION.length)];
  }
  if (!e.rule && oath(run.oaths, "caps") && ctx.rng() < 0.3) word = word[0].toUpperCase() + word.slice(1);
  if (!e.rule && oath(run.oaths, "punct") && ctx.rng() < 0.3)
    word += PUNCTUATION[Math.floor(ctx.rng() * PUNCTUATION.length)];
  return word;
}
function assignWord(c, run, e, ctx) {
  const used = new Set(c.enemies.filter((o) => o.id !== e.id && o.word).map((o) => lower(o.word[0])));
  let word = "";
  for (let i = 0; i < 12; i++) {
    word = transformWord(run, e, ctx.nextWord(e, used), ctx);
    if (!used.has(lower(word[0]))) break;
  }
  e.word = word;
  e.shownAt = c.time;
  e.masked = [];
  if (e.rule === "redactor") {
    const count = e.phase >= 2 ? 2 : 1;
    const spots = [...Array(word.length).keys()].slice(1);
    while (e.masked.length < Math.min(count, spots.length)) {
      const i = spots.splice(Math.floor(ctx.rng() * spots.length), 1)[0];
      e.masked.push(i);
    }
  }
}
var blackoutVisibleMs = (e) => BLACKOUT_VISIBLE_MS[Math.min(e.phase, 2) - 1];
function spawn(c, run, spec, ctx) {
  const e = {
    ...spec,
    traits: [...spec.traits],
    shield: spec.shield ?? 0,
    id: c.nextId++,
    word: "",
    masked: [],
    shownAt: c.time,
    intent: 0,
    burn: 0,
    phase: 1,
    traitClock: 0
  };
  c.enemies.push(e);
  assignWord(c, run, e, ctx);
  return e;
}
function minionSpec(like) {
  const hp = Math.max(4, Math.round(like.maxHp * MINION.hp * (like.kind === "boss" ? 0.3 : 1)));
  return {
    kind: "minion",
    name: MINION.name,
    glyph: MINION.glyph,
    hp,
    maxHp: hp,
    atk: Math.max(1, Math.round(like.atk * MINION.atk)),
    intentMs: Math.round(like.intentMs * MINION.speed),
    minLen: 3,
    maxLen: 4,
    traits: [...MINION.traits]
  };
}
function spawnWave(c, run, specs, ctx, ev) {
  specs.forEach((s, i) => {
    const e = spawn(c, run, s, ctx);
    e.intent = -i * STAGGER_MS;
    ev?.push({ t: "spawn", enemyId: e.id });
  });
}
function createCombat(waves, ctx, run) {
  const c = {
    time: 0,
    enemies: [],
    waves: waves.slice(1),
    wave: 1,
    targetId: null,
    typed: "",
    combo: run?.carryCombo ?? 0,
    maxCombo: 0,
    shield: run?.carryShield ?? 0,
    correct: 0,
    errors: 0,
    words: 0,
    streak: 0,
    coinsEarned: 0,
    firstWordDone: false,
    pardonUsed: false,
    sandClock: 0,
    bossFight: waves.some((w) => w.some((spec) => spec.kind === "boss")),
    burnClock: 0,
    nextId: 1,
    lastCorrectAt: null,
    lastKeyAt: 0,
    stats: emptyStats(),
    over: null
  };
  if (run && has(run, "golden-aegis")) c.shield += Math.floor(run.coins / 10);
  if (run) c.shield += run.bonuses.startShield;
  if (run?.relics.includes("mirror-shard")) c.shield += 6;
  c.maxCombo = c.combo;
  spawnWave(c, run ?? DUMMY_RUN, waves[0] ?? [], ctx, null);
  if (run?.bonuses.graceMs) for (const e of c.enemies) e.intent -= run.bonuses.graceMs;
  return c;
}
var DUMMY_RUN = { oaths: {}, blessings: [], relics: [] };
var target = (c) => c.enemies.find((e) => e.id === c.targetId);
function cancelTarget(c) {
  c.targetId = null;
  c.typed = "";
}
function backspace(c) {
  if (c.typed.length > 0) c.typed = c.typed.slice(0, -1);
  else cancelTarget(c);
  c.lastCorrectAt = null;
}
function dealDamage(c, run, e, amount, source, ctx, ev, wordLen = 0) {
  if (!c.enemies.includes(e) || amount <= 0) return 0;
  let dmg = amount;
  if (source === "word" && e.traits.includes("armored") && wordLen < 6) dmg = Math.ceil(dmg / 2);
  if (source !== "burn" && has(run, "brittle") && e.intent / e.intentMs < 0.3) dmg = Math.round(dmg * 1.25);
  if (source === "spark" && has(run, "overcharge") && e.hp > e.maxHp / 2) dmg *= 2;
  if (e.shield > 0) {
    const absorbed = Math.min(e.shield, dmg);
    e.shield -= absorbed;
    dmg -= absorbed;
    if (e.shield === 0) ev.push({ t: "enemy-shield-break", enemyId: e.id });
  }
  e.hp -= dmg;
  if (e.hp > 0) {
    checkPhase(c, run, e, ctx, ev, source !== "word");
    return dmg;
  }
  kill(c, run, e, ctx, ev);
  return dmg;
}
function kill(c, run, e, ctx, ev) {
  e.hp = 0;
  c.enemies = c.enemies.filter((o) => o !== e);
  if (c.targetId === e.id) cancelTarget(c);
  ev.push({ t: "kill", enemyId: e.id });
  if (run.relics.includes("hydra-tooth")) heal(run, 2, ev);
  if (has(run, "windfall")) addCoins(c, run, 3, ev);
  if (has(run, "wildfire") && e.burn > 0 && c.enemies.length) {
    const to = pick(ctx.rng, c.enemies);
    to.burn += e.burn;
  }
  if (e.traits.includes("splitter") && e.kind !== "minion") {
    for (let i = 0; i < 2; i++) {
      const m2 = spawn(c, run, minionSpec(e), ctx);
      m2.intent = -i * 600;
      ev.push({ t: "spawn", enemyId: m2.id });
    }
  }
}
function checkPhase(c, run, e, ctx, ev, refresh) {
  if (!e.rule) return;
  const thresholds = BOSSES[e.rule].phases;
  while (e.phase - 1 < thresholds.length && e.hp / e.maxHp <= thresholds[e.phase - 1]) {
    e.phase++;
    ev.push({ t: "phase", enemyId: e.id, phase: e.phase });
    if (e.rule === "mirror") e.intentMs = Math.round(e.intentMs * 0.8);
    if (e.rule === "mirror") {
      e.minLen += 2;
      e.maxLen += 2;
    }
    if (e.rule === "wyrm" && !e.traits.includes("summoner")) e.traits.push("summoner");
    if (refresh && c.targetId !== e.id) {
      assignWord(c, run, e, ctx);
      ev.push({ t: "new-word", enemyId: e.id });
    }
  }
}
function addCoins(c, run, amount, ev) {
  run.coins += amount;
  c.coinsEarned += amount;
  ev.push({ t: "coins", amount });
}
function heal(run, amount, ev) {
  const actual = Math.min(amount, run.maxHp - run.hp);
  if (actual <= 0) return;
  run.hp += actual;
  ev.push({ t: "heal", amount: actual });
}
function zapRandom(c, run, dmg, ctx, ev) {
  if (!c.enemies.length) return;
  const to = pick(ctx.rng, c.enemies);
  ev.push({ t: "zap", enemyId: to.id, dmg });
  dealDamage(c, run, to, dmg, "zap", ctx, ev);
}
function checkEnd(c, run, ctx, ev) {
  if (c.over) return;
  if (run.hp <= 0) {
    if (run.secondWindLeft && run.bonuses.secondWind > 0) {
      run.secondWindLeft = false;
      run.hp = Math.max(1, Math.round(run.maxHp * run.bonuses.secondWind));
      ev.push({ t: "second-wind", hp: run.hp });
      return;
    }
    run.hp = 0;
    c.over = "lose";
    ev.push({ t: "lose" });
  } else if (c.enemies.length === 0) {
    const next = c.waves.shift();
    if (next) {
      c.wave++;
      cancelTarget(c);
      spawnWave(c, run, next, ctx, ev);
      ev.push({ t: "wave", wave: c.wave });
    } else {
      c.over = "win";
      ev.push({ t: "win" });
    }
  }
}
function breakCombo(c, run, ev) {
  const before = c.combo;
  c.combo = run.relics.includes("steady-hands") ? Math.floor(c.combo / 2) : 0;
  if (before >= 5) ev.push({ t: "combo-break", lost: before - c.combo });
}
function miss(c, run, key, e, expected, ctx, ev) {
  c.errors++;
  c.streak = 0;
  if (expected) recordError(c.stats, lower(expected));
  if (run.relics.includes("red-pen") && !c.pardonUsed) c.pardonUsed = true;
  else breakCombo(c, run, ev);
  const k = expected ? lower(expected) : null;
  if (k && run.keyMods[k]?.some((b2) => b2.mod === "glass")) {
    run.keyMods = removeMod(run.keyMods, k, "glass");
    ev.push({ t: "glass-shatter", key: k });
  }
  if (e?.rule === "blackout") e.shownAt = c.time;
  ev.push({ t: "key-miss", key, expected });
  if (oath(run.oaths, "fragile")) {
    run.hp -= 1;
    ev.push({ t: "typo-hurt", dmg: 1 });
    checkEnd(c, run, ctx, ev);
  }
}
function completeWord(c, run, e, ctx, ev) {
  const res = resolveWord(e.word, {
    keyMods: run.keyMods,
    relics: run.relics,
    blessings: run.blessings,
    combo: c.combo,
    firstWord: !c.firstWordDone,
    coins: run.coins,
    streak: c.streak
  });
  c.firstWordDone = true;
  c.words++;
  c.streak++;
  cancelTarget(c);
  const armored = e.traits.includes("armored") && e.word.length < 6;
  ev.push({ t: "hit", enemyId: e.id, dmg: armored ? Math.ceil(res.dmg / 2) : res.dmg, crit: res.crit, armored });
  e.burn += res.burn;
  if (res.frostMs) {
    if (has(run, "steam") && e.burn > 0) dealDamage(c, run, e, e.burn, "steam", ctx, ev);
    e.intent = Math.max(0, e.intent - res.frostMs);
    ev.push({ t: "frost", enemyId: e.id, ms: res.frostMs });
    if (has(run, "permafrost")) {
      for (const o of c.enemies) if (o !== e) o.intent = Math.max(0, o.intent - res.frostMs / 2);
    }
  }
  dealDamage(c, run, e, res.dmg, "word", ctx, ev, e.word.length);
  for (const dmg of res.sparks) {
    const jumps = has(run, "arc") ? 2 : 1;
    for (let j = 0; j < jumps; j++) {
      const others = c.enemies.filter((o) => o !== e);
      if (!others.length) break;
      const to = pick(ctx.rng, others);
      ev.push({ t: "spark", fromId: e.id, toId: to.id, dmg });
      if (has(run, "plasma")) to.burn += 2;
      dealDamage(c, run, to, dmg, "spark", ctx, ev);
      if (has(run, "currency")) addCoins(c, run, 1, ev);
    }
  }
  if (res.crit && has(run, "thunderclap"))
    for (const o of [...c.enemies]) {
      ev.push({ t: "zap", enemyId: o.id, dmg: 5 });
      dealDamage(c, run, o, 5, "zap", ctx, ev);
    }
  if (res.coins) addCoins(c, run, res.coins, ev);
  if (res.shield) {
    c.shield += res.shield;
    ev.push({ t: "shield", amount: res.shield });
  }
  if (res.heal) heal(run, res.heal, ev);
  if (c.enemies.includes(e)) {
    if (e.rule === "hydra") {
      const heads = c.enemies.filter((o) => o.kind === "minion").length;
      if (heads < (e.phase >= 2 ? 3 : 2)) {
        const spec = minionSpec(e);
        const head = spawn(c, run, { ...spec, name: "Head", glyph: "&", intentMs: e.phase >= 2 ? 4200 : 5600 }, ctx);
        ev.push({ t: "spawn", enemyId: head.id });
      }
    }
    assignWord(c, run, e, ctx);
    ev.push({ t: "new-word", enemyId: e.id });
  }
  checkEnd(c, run, ctx, ev);
}
function pressKey(c, run, key, ctx, now) {
  const ev = [];
  if (c.over) return ev;
  c.lastKeyAt = now;
  let e = target(c);
  if (!e) {
    const candidates = c.enemies.filter((o) => keyMatches(run, key, o.word[0]));
    if (!candidates.length) {
      miss(c, run, key, void 0, null, ctx, ev);
      return ev;
    }
    e = candidates.reduce((a, b2) => b2.intent / b2.intentMs > a.intent / a.intentMs ? b2 : a);
    c.targetId = e.id;
    c.typed = "";
    ev.push({ t: "target", enemyId: e.id });
  }
  const expected = e.word[c.typed.length];
  if (!keyMatches(run, key, expected)) {
    miss(c, run, key, e, expected ?? null, ctx, ev);
    return ev;
  }
  const prev = c.typed.length > 0 ? lower(c.typed[c.typed.length - 1]) : null;
  const latency = prev && c.lastCorrectAt !== null ? now - c.lastCorrectAt : null;
  if (/[a-z]/i.test(expected)) recordCorrect(c.stats, lower(expected), prev, latency);
  c.lastCorrectAt = now;
  const tierBefore = comboTier(c.combo).tier;
  c.typed += expected;
  c.combo++;
  c.correct++;
  c.maxCombo = Math.max(c.maxCombo, c.combo);
  ev.push({ t: "key-ok", enemyId: e.id, key: lower(expected) });
  const tierAfter = comboTier(c.combo).tier;
  if (tierAfter > tierBefore) ev.push({ t: "combo-tier", tier: tierAfter });
  if (run.relics.includes("vampire") && c.combo % VAMPIRE_EVERY === 0) heal(run, VAMPIRE_HEAL, ev);
  if (has(run, "cold-snap") && c.combo % COLD_SNAP_EVERY === 0) {
    for (const o of c.enemies) o.intent = Math.max(0, o.intent - COLD_SNAP_MS);
    ev.push({ t: "cold-snap" });
  }
  if (has(run, "static") && c.typed.length === 1) zapRandom(c, run, 2, ctx, ev);
  const t = target(c);
  if (t && c.typed === t.word) completeWord(c, run, t, ctx, ev);
  checkEnd(c, run, ctx, ev);
  return ev;
}
function attack(c, run, e, ctx, ev) {
  const blocked = Math.min(c.shield, e.atk);
  c.shield -= blocked;
  run.hp -= e.atk - blocked;
  ev.push({ t: "player-hit", enemyId: e.id, dmg: e.atk - blocked, blocked });
  if (blocked && has(run, "riposte")) dealDamage(c, run, e, blocked, "riposte", ctx, ev);
  if (e.traits.includes("thief") && c.combo > 0) {
    const lost = Math.min(10, c.combo);
    c.combo -= lost;
    ev.push({ t: "combo-drain", enemyId: e.id, lost });
  }
  if (e.traits.includes("enrage")) e.intentMs = Math.max(MIN_INTENT_MS, Math.round(e.intentMs * 0.9));
  if (run.relics.includes("thorns")) {
    ev.push({ t: "thorns", enemyId: e.id, dmg: THORNS_DMG });
    dealDamage(c, run, e, THORNS_DMG, "thorns", ctx, ev);
  }
}
function traitActions(c, run, e, dt, ctx, ev) {
  const t = e.traits;
  if (t.includes("shifter") && c.time - e.shownAt >= TRAIT_EVERY.shifter) {
    if (c.targetId === e.id) cancelTarget(c);
    assignWord(c, run, e, ctx);
    ev.push({ t: "word-shift", enemyId: e.id });
  }
  const crossed = (every) => Math.floor(e.traitClock / every) > Math.floor((e.traitClock - dt) / every);
  if (t.includes("healer") && crossed(TRAIT_EVERY.healer)) {
    const hurt = c.enemies.filter((o) => o.hp < o.maxHp).sort((a, b2) => a.hp / a.maxHp - b2.hp / b2.maxHp)[0];
    if (hurt) {
      const amount = Math.min(hurt.maxHp - hurt.hp, Math.round(e.maxHp * 0.3));
      hurt.hp += amount;
      ev.push({ t: "enemy-heal", enemyId: hurt.id, amount });
    }
  }
  if (t.includes("warden") && crossed(TRAIT_EVERY.warden)) {
    const amount = Math.round(e.maxHp * 0.25);
    for (const o of c.enemies) {
      o.shield += amount;
      ev.push({ t: "enemy-shield", enemyId: o.id, amount });
    }
  }
  if (t.includes("summoner") && crossed(TRAIT_EVERY.summoner)) {
    if (c.enemies.filter((o) => o.kind === "minion").length < MAX_MINIONS) {
      const m2 = spawn(c, run, minionSpec(e), ctx);
      ev.push({ t: "spawn", enemyId: m2.id });
    }
  }
}
var intentRate = (run) => (run.relics.includes("hourglass") ? 0.85 : 1) * (1 + 0.12 * oath(run.oaths, "swift")) * (run.gentle ? GENTLE_SPEED : 1);
function sandLimitMs(c, run) {
  const level = oath(run.oaths, "sand");
  if (!level) return null;
  return SAND_SECONDS[level - 1] * 1e3 * (c.bossFight ? 2 : 1);
}
function tick(c, run, dt, ctx) {
  const ev = [];
  if (c.over) return ev;
  c.time += dt;
  const rate = intentRate(run);
  for (const e of [...c.enemies]) {
    if (!c.enemies.includes(e)) continue;
    e.intent += dt * rate;
    e.traitClock += dt;
    traitActions(c, run, e, dt, ctx, ev);
    if (e.intent >= e.intentMs) {
      e.intent = 0;
      attack(c, run, e, ctx, ev);
      if (run.hp <= 0) break;
    }
  }
  const sand = sandLimitMs(c, run);
  if (sand !== null && c.time > sand) {
    c.sandClock += dt;
    while (c.sandClock >= 1e3 && !c.over) {
      c.sandClock -= 1e3;
      run.hp -= 1;
      ev.push({ t: "sand", dmg: 1 });
      checkEnd(c, run, ctx, ev);
    }
    if (c.over) return ev;
  }
  if (oath(run.oaths, "brittle") && c.combo > 0 && c.time - c.lastKeyAt > FLOW_BREAK_MS) {
    breakCombo(c, run, ev);
    c.lastKeyAt = c.time;
  }
  const burnEvery = has(run, "kindling") ? 500 : 1e3;
  c.burnClock += dt;
  while (c.burnClock >= burnEvery) {
    c.burnClock -= burnEvery;
    for (const e of [...c.enemies]) {
      if (e.burn <= 0 || !c.enemies.includes(e)) continue;
      ev.push({ t: "burn", enemyId: e.id, dmg: e.burn });
      const b2 = e.burn;
      e.burn--;
      dealDamage(c, run, e, b2, "burn", ctx, ev);
    }
  }
  checkEnd(c, run, ctx, ev);
  return ev;
}
var wpm = (c) => c.time > 0 ? c.correct / 5 / (c.time / 6e4) : 0;

// packages/engine/src/content/events.ts
var EVENTS = {
  "cursed-folio": {
    id: "cursed-folio",
    title: "The Cursed Folio",
    text: "A folio bound in black thread lies open. Its curse can be copied out \u2014 and copying a curse is how you steal its power."
  },
  inkwell: {
    id: "inkwell",
    title: "The Wishing Inkwell",
    text: "An inkwell as deep as a well. Coins glint at the bottom. The ink smells faintly of medicine."
  },
  shrine: {
    id: "shrine",
    title: "A Forgotten Shrine",
    text: "A small shrine to {muse}, dusty but warm. A muse remembers those who remember her."
  },
  gambler: {
    id: "gambler",
    title: "The Gambler's Quill",
    text: "A quill that writes by itself offers a wager. It wins a little more often than it loses."
  },
  rest: {
    id: "rest",
    title: "A Scribe's Desk",
    text: "A quiet desk, a candle still burning. You could rest your hands, or practice."
  },
  trial: {
    id: "trial",
    title: "The Speed Trial",
    text: "A sand-glass and three words on a slate. Beat the sand, and the purse on the desk is yours."
  }
};
var EVENT_IDS = Object.keys(EVENTS);
var CURSES = [
  "the ink remembers every hand that held the quill",
  "no page stays blank for long in the dark",
  "speak the letters and the letters will answer",
  "what is written in haste is read in regret",
  "a steady hand outlasts a quick one",
  "every word you keep will keep you"
];
var TRIAL_MS = 6e3;
var FOLIO_TYPO_HP = 2;

// packages/engine/src/content/words.json
var words_default = ["aardvark", "abandon", "abandoned", "abandoning", "abandons", "abbreviate", "abbreviated", "abbreviates", "abbreviating", "abbreviation", "abide", "abilities", "ability", "able", "abnormal", "abnormally", "abolish", "abolished", "abolishes", "abolishing", "abolition", "abort", "aborted", "aborting", "aborts", "about", "above", "abroad", "absence", "absent", "absolute", "absolutely", "absorb", "absorbed", "absorbing", "absorbs", "abstract", "abstraction", "absurd", "abuse", "abused", "abuses", "abusing", "abusive", "abysmal", "academic", "academics", "accelerate", "accent", "accents", "accept", "acceptable", "acceptance", "accepted", "accepting", "accepts", "access", "accessed", "accesses", "accessible", "accessing", "accident", "accidental", "accidentally", "accidents", "accommodate", "accompanied", "accompanies", "accompany", "accompanying", "accomplish", "accomplished", "accomplishes", "accord", "accordance", "accorded", "according", "accordingly", "accords", "account", "accountant", "accountants", "accounted", "accounting", "accounts", "accumulate", "accumulated", "accumulates", "accumulating", "accuracy", "accurate", "accurately", "accusation", "accusations", "accuse", "accused", "accuses", "accusing", "accustom", "accustomed", "accustoming", "accustoms", "ace", "achieve", "achieved", "achievement", "achievements", "achieves", "achieving", "acid", "acknowledge", "acknowledged", "acknowledges", "acorn", "acoustic", "acquaintance", "acquire", "acquired", "acquires", "acquiring", "acquisition", "acronym", "acronyms", "across", "act", "acted", "acting", "action", "actions", "activate", "activated", "activates", "activating", "active", "actively", "activities", "activity", "actor", "actors", "acts", "actual", "actually", "acute", "adapt", "adaptation", "adapted", "adapting", "adapts", "add", "added", "addict", "addicted", "addicting", "addictive", "addicts", "adding", "addition", "additional", "additionally", "additions", "address", "addressed", "addresses", "addressing", "adds", "adequate", "adequately", "adhere", "adhered", "adheres", "adhering", "adjacent", "adjective", "adjust", "adjusted", "adjusting", "adjustment", "adjustments", "adjusts", "administer", "administered", "administers", "admirable", "admiration", "admire", "admission", "admit", "admits", "admitted", "admittedly", "admitting", "adopt", "adopted", "adopting", "adoption", "adopts", "adult", "adults", "advance", "advanced", "advances", "advancing", "advantage", "advantageous", "advantages", "advent", "adventure", "adventures", "adventurous", "adverse", "adversely", "advert", "advertise", "advertised", "advertises", "advertising", "adverts", "advice", "advisable", "advise", "advised", "adviser", "advisers", "advises", "advising", "advisory", "advocate", "advocated", "advocates", "advocating", "aerial", "aesthetic", "affair", "affairs", "affect", "affected", "affecting", "affection", "affects", "afford", "afraid", "after", "afternoon", "afternoons", "afterwards", "again", "against", "age", "aged", "agency", "agenda", "agent", "agents", "ages", "aggressive", "ago", "agony", "agree", "agreed", "agreeing", "agreement", "agreements", "agrees", "agricultural", "ahead", "aid", "aided", "aiding", "aids", "aim", "aimed", "aiming", "aims", "air", "aircraft", "airport", "akin", "alarm", "alarmed", "alarming", "alarms", "alas", "albeit", "album", "albums", "alcohol", "alcoholic", "alert", "algebra", "algebraic", "algorithm", "algorithms", "alias", "aliases", "alien", "aliens", "align", "aligned", "aligning", "alignment", "aligns", "alike", "alive", "all", "allegation", "allegations", "allege", "alleged", "allegedly", "alleges", "alleging", "allergic", "alleviate", "alliance", "allies", "allocate", "allocated", "allocates", "allocating", "allocation", "allocations", "allow", "allowable", "allowance", "allowances", "allowed", "allowing", "allows", "ally", "almost", "alone", "along", "alongside", "aloud", "alpha", "alphabet", "alphabetic", "alphabetical", "already", "also", "alter", "alteration", "alterations", "altered", "altering", "alternate", "alternative", "alternatives", "alters", "although", "altogether", "always", "amateur", "amaze", "amazed", "amazes", "amazing", "amazingly", "ambassador", "amber", "ambient", "ambiguities", "ambiguity", "ambiguous", "ambitious", "amend", "amended", "amending", "amendment", "amends", "amount", "amounts", "amp", "ample", "amplifier", "amuse", "amused", "amusement", "amuses", "amusing", "anagram", "analogous", "analogue", "analogy", "analyses", "analysis", "analyst", "anarchy", "anatomy", "ancestor", "ancestors", "ancient", "and", "anecdote", "anecdotes", "angel", "angels", "anger", "angle", "angles", "angry", "anguish", "animal", "animals", "anniversary", "announce", "announced", "announcement", "announces", "announcing", "annoy", "annoyance", "annoyed", "annoying", "annoys", "annual", "annually", "anomalies", "anomaly", "anonymous", "anorak", "anoraks", "another", "answer", "answered", "answering", "answers", "anthology", "anticipate", "anticipated", "anticipates", "anticipating", "anticipation", "antidote", "antique", "antisocial", "anxious", "any", "anybody", "anyhow", "anyone", "anyplace", "anything", "anyway", "anywhere", "apart", "apathetic", "apathy", "apologies", "apology", "apostrophe", "appalled", "appalling", "appallingly", "apparatus", "apparatuses", "apparent", "apparently", "appeal", "appealed", "appealing", "appeals", "appear", "appearance", "appearances", "appeared", "appearing", "appears", "append", "appended", "appending", "appendix", "appends", "applause", "apple", "applicable", "applicant", "applicants", "application", "applications", "applied", "applies", "apply", "applying", "appoint", "appointed", "appointing", "appointment", "appointments", "appoints", "appraisal", "appreciate", "appreciated", "appreciates", "appreciating", "appreciation", "approach", "approached", "approaches", "approaching", "appropriate", "approval", "approve", "approved", "approves", "approving", "approximate", "apt", "arbitrarily", "arbitrary", "arc", "arcade", "arcane", "arch", "archaic", "architecture", "archive", "archived", "archives", "archiving", "are", "area", "areas", "arena", "arguable", "arguably", "argue", "argued", "argues", "arguing", "argument", "arguments", "arise", "arisen", "arises", "arising", "arithmetic", "arm", "armed", "arming", "arms", "army", "arose", "around", "arrange", "arranged", "arrangement", "arrangements", "arranges", "arranging", "array", "arrays", "arrest", "arrested", "arresting", "arrests", "arrival", "arrive", "arrived", "arrives", "arriving", "arrogance", "arrogant", "arrow", "arrows", "art", "article", "articles", "artificial", "artificially", "artist", "artistic", "artists", "arts", "ascend", "ascended", "ascending", "ascends", "ash", "ashamed", "ashcan", "ashes", "aside", "ask", "asked", "asking", "asks", "asleep", "aspect", "aspects", "assault", "assemble", "assembled", "assembler", "assembles", "assembling", "assembly", "assert", "asserted", "asserting", "assertion", "asserts", "assess", "assessed", "assesses", "assessing", "assessment", "asset", "assets", "assign", "assigned", "assigning", "assignment", "assignments", "assigns", "assist", "assistance", "assistant", "assisted", "assisting", "assists", "associate", "associated", "associates", "associating", "association", "associations", "assort", "assorted", "assorting", "assorts", "assume", "assumed", "assumes", "assuming", "assumption", "assumptions", "assure", "assured", "assures", "assuring", "asterisk", "asterisks", "astronomer", "astronomers", "astronomy", "asynchronous", "ate", "atheism", "atheist", "atheists", "atlas", "atmosphere", "atmospheric", "atom", "atomic", "atoms", "atrocities", "atrocity", "attach", "attached", "attaching", "attachment", "attack", "attacked", "attacking", "attacks", "attain", "attempt", "attempted", "attempting", "attempts", "attend", "attendance", "attendant", "attended", "attending", "attends", "attention", "attentions", "attitude", "attitudes", "attorney", "attorneys", "attract", "attracted", "attracting", "attraction", "attractive", "attracts", "attribute", "attributed", "attributes", "attributing", "audible", "audience", "audiences", "audio", "aunt", "authentic", "author", "authorities", "authority", "authors", "automate", "automated", "automates", "automatic", "automating", "automobile", "automobiles", "autumn", "availability", "available", "average", "avoid", "avoided", "avoiding", "avoids", "await", "awaited", "awaiting", "awaits", "awake", "award", "awarded", "awarding", "awards", "aware", "awareness", "away", "awful", "awfully", "awkward", "axes", "axiom", "axioms", "axis", "babies", "baby", "back", "backbone", "backed", "background", "backgrounds", "backing", "backlog", "backs", "backspace", "backward", "backwards", "bacteria", "bacterium", "bad", "badge", "badly", "baffle", "baffled", "baffles", "baffling", "bag", "baggage", "bags", "bake", "baked", "bakes", "baking", "balance", "balanced", "balances", "balancing", "ball", "ballet", "ballot", "balls", "ban", "banal", "banana", "bananas", "band", "bands", "bandwagon", "bandwidth", "bang", "bank", "bankrupt", "banks", "banned", "banner", "banning", "bans", "bar", "bare", "barely", "bargain", "bark", "barked", "barking", "barks", "baroque", "barred", "barrel", "barrier", "barriers", "barring", "barrister", "barristers", "bars", "base", "based", "basement", "bases", "bash", "bashed", "bashes", "bashing", "basic", "basically", "basics", "basing", "basis", "basket", "bass", "basses", "bat", "batch", "bath", "bathroom", "baths", "batteries", "battery", "battle", "baud", "bay", "beach", "beam", "bean", "beans", "bear", "beard", "bearded", "bearding", "beards", "bearing", "bears", "beast", "beasts", "beat", "beaten", "beating", "beats", "beautiful", "beautifully", "beauty", "became", "because", "become", "becomes", "becoming", "bed", "bedroom", "beds", "beef", "been", "beer", "beers", "before", "beforehand", "beg", "began", "begin", "beginner", "beginners", "beginning", "begins", "begun", "behalf", "behave", "behaved", "behaves", "behaving", "behind", "being", "beings", "belief", "beliefs", "believable", "believe", "believed", "believer", "believers", "believes", "believing", "bell", "bells", "belong", "belonged", "belonging", "belongs", "beloved", "below", "belt", "bench", "bend", "bending", "bends", "beneath", "beneficial", "benefit", "benefits", "bent", "beside", "besides", "best", "bet", "beta", "bets", "better", "betting", "between", "beware", "beyond", "bias", "biased", "biases", "biasing", "bible", "biblical", "bicycle", "bicycles", "bid", "bidding", "bids", "big", "bigger", "biggest", "bigot", "bigoted", "bigotry", "bill", "billfold", "billion", "billions", "bills", "bin", "binary", "bind", "binding", "binds", "biochemistry", "biography", "biological", "biologist", "biologists", "biology", "bird", "birds", "birth", "birthday", "biscuit", "biscuits", "bishop", "bit", "bite", "bites", "biting", "bitmap", "bits", "bitten", "bitter", "bizarre", "black", "blackboard", "blackmail", "blacks", "blade", "blades", "blame", "blamed", "blames", "blaming", "blank", "blanket", "blanks", "blast", "blasted", "blasting", "blasts", "blatant", "blatantly", "bless", "blessed", "blesses", "blessing", "blew", "blind", "blindly", "blink", "bliss", "blob", "block", "blocked", "blocking", "blocks", "blood", "blow", "blowing", "blown", "blows", "blue", "blues", "blurb", "board", "boards", "boat", "boats", "bob", "bobs", "bodies", "body", "bog", "bogged", "bogging", "boggle", "boggles", "bogs", "bogus", "boil", "boiled", "boiling", "boils", "bold", "bolt", "bomb", "bombed", "bombing", "bombs", "bond", "bone", "bones", "bonus", "book", "booked", "booking", "booklet", "books", "bookshop", "bookshops", "bookstore", "boom", "boost", "boot", "boots", "border", "borderline", "bore", "bored", "boredom", "bores", "boring", "born", "borne", "borrow", "borrowed", "borrowing", "borrows", "boss", "both", "bother", "bothered", "bothering", "bothers", "bottle", "bottles", "bottom", "bought", "bounce", "bound", "boundaries", "boundary", "bounds", "bout", "bow", "bowl", "box", "boxes", "boy", "boys", "bracket", "bracketed", "bracketing", "brackets", "brain", "brains", "brake", "brakes", "branch", "branches", "brand", "branded", "branding", "brands", "brass", "brave", "breach", "bread", "break", "breakdown", "breakfast", "breaking", "breaks", "breath", "breathe", "breathed", "breathes", "breathing", "bred", "breed", "breeding", "breeds", "breeze", "brethren", "brick", "bricks", "bridge", "bridges", "brief", "briefly", "brigade", "bright", "brighter", "brightest", "brightly", "brightness", "brilliant", "brilliantly", "bring", "bringing", "brings", "broad", "broadcast", "broadcasting", "broadcasts", "broadly", "broke", "broken", "brother", "brothers", "brought", "brown", "browse", "browsed", "browses", "browsing", "brush", "brutal", "bubble", "buck", "bucket", "bucks", "budget", "buffer", "buffered", "buffering", "buffers", "bug", "bugger", "buggers", "bugs", "build", "building", "buildings", "builds", "built", "bulb", "bulbs", "bulk", "bull", "bullet", "bulletin", "bullets", "bump", "bunch", "bundle", "burden", "bureaucracy", "buried", "buries", "burn", "burned", "burning", "burns", "burnt", "burst", "bursting", "bursts", "bury", "burying", "bus", "buses", "bush", "business", "businesses", "buss", "bust", "busy", "but", "butter", "button", "buttons", "buy", "buyer", "buyers", "buying", "buys", "bye", "bypass", "byte", "bytes", "cabbage", "cabinet", "cable", "cabled", "cables", "cabling", "caffeine", "cage", "cake", "cakes", "calculate", "calculated", "calculates", "calculating", "calculation", "calculations", "calculator", "calculus", "calendar", "call", "called", "caller", "calling", "calls", "calm", "cam", "came", "camera", "cameras", "camp", "campaign", "campaigned", "campaigning", "campaigns", "camps", "campus", "can", "cancel", "cancels", "cancer", "candidate", "candidates", "cannot", "canonical", "cans", "cant", "cap", "capabilities", "capability", "capable", "capacity", "capital", "capitalism", "capitalist", "capitals", "caps", "captain", "capture", "captured", "captures", "capturing", "car", "carbon", "card", "cardboard", "cards", "care", "cared", "career", "careers", "careful", "carefully", "careless", "cares", "caring", "carpet", "carriage", "carried", "carrier", "carries", "carrot", "carrots", "carry", "carrying", "cars", "cartoon", "cartoons", "cartridge", "cartridges", "case", "cased", "cases", "cash", "casing", "cassette", "cassettes", "cast", "casting", "castle", "casts", "casual", "cat", "catastrophic", "catch", "catches", "catching", "categories", "category", "cater", "catered", "catering", "caters", "cathedral", "catholic", "cats", "cattle", "caught", "causal", "causality", "cause", "caused", "causes", "causing", "caution", "cave", "caveat", "cease", "ceased", "ceases", "ceasing", "ceiling", "celebrate", "celebrated", "celebrates", "celebrating", "celebration", "cell", "cells", "cellular", "censor", "censored", "censoring", "censors", "censorship", "cent", "central", "centrally", "centuries", "century", "ceremony", "certain", "certainly", "certainty", "certificate", "chain", "chains", "chair", "chairman", "chairs", "chalk", "challenge", "challenged", "challenges", "challenging", "chamber", "champagne", "champion", "chance", "chancellor", "chances", "change", "changed", "changeover", "changes", "changing", "channel", "channels", "chaos", "chaotic", "chap", "chapel", "chaps", "chapter", "chapters", "char", "character", "characters", "charge", "charged", "charges", "charging", "charitable", "charities", "charity", "charm", "charmed", "charming", "charms", "chars", "chart", "charter", "charts", "chase", "chased", "chases", "chasing", "chat", "chats", "chatted", "chatting", "cheap", "cheaper", "cheapest", "cheaply", "cheat", "cheated", "cheating", "cheats", "check", "checked", "checker", "checking", "checks", "cheek", "cheer", "cheerful", "cheers", "cheese", "chemical", "chemicals", "chemist", "chemistry", "chemists", "chess", "chest", "chestnut", "chew", "chewed", "chewing", "chews", "chicken", "chickens", "chief", "child", "childhood", "childish", "children", "chip", "chips", "chocolate", "choice", "choices", "choir", "choose", "chooses", "choosing", "chop", "chopped", "chopping", "chops", "choral", "chord", "chorus", "chose", "chosen", "chuck", "chucked", "chucking", "chucks", "chunk", "chunks", "church", "churches", "cider", "cigarette", "cinema", "circa", "circle", "circles", "circuit", "circuitry", "circuits", "circular", "circulate", "circulated", "circulates", "circulating", "circulation", "circumstance", "cite", "cited", "cites", "cities", "citing", "citizen", "citizens", "city", "civil", "civilian", "claim", "claimed", "claiming", "claims", "clarified", "clarifies", "clarify", "clarifying", "clarity", "clash", "clashes", "class", "classed", "classes", "classic", "classical", "classics", "classified", "classifies", "classify", "classifying", "classing", "clause", "clauses", "clean", "cleaned", "cleaner", "cleaners", "cleanest", "cleaning", "cleanly", "cleans", "clear", "clearance", "cleared", "clearer", "clearest", "clearing", "clearly", "clears", "clever", "cleverer", "cleverest", "click", "client", "clients", "cliff", "climate", "climb", "climbed", "climbing", "climbs", "clinic", "clinical", "clip", "clipped", "clipping", "clips", "clique", "clock", "clocks", "clog", "clone", "clones", "close", "closed", "closely", "closer", "closes", "closest", "closet", "closing", "closure", "cloth", "clothe", "clothed", "clothes", "clothing", "cloud", "clouds", "club", "clubs", "clue", "clues", "clumsy", "cluster", "clusters", "coach", "coal", "coarse", "coast", "coat", "coats", "cobbler", "cobblers", "code", "coded", "codes", "coding", "coffee", "coherent", "coin", "coincide", "coincidence", "coined", "coining", "coins", "coke", "cold", "collapse", "collapsed", "collapses", "collapsing", "collar", "collate", "collated", "collates", "collating", "colleague", "colleagues", "collect", "collected", "collecting", "collection", "collections", "collective", "collects", "college", "colleges", "colon", "colony", "column", "columns", "combat", "combination", "combinations", "combine", "combined", "combines", "combining", "come", "comedy", "comes", "comfort", "comfortable", "comfortably", "comic", "comics", "coming", "comma", "command", "commandment", "commandments", "commands", "commas", "commence", "comment", "commentary", "commentator", "commentators", "commented", "commenting", "comments", "commercial", "commercially", "commission", "commissioned", "commissions", "commit", "commitment", "commitments", "commits", "committed", "committee", "committees", "committing", "commodity", "common", "commonly", "commons", "communal", "communicate", "communicated", "communicates", "communism", "communist", "communists", "communities", "community", "compact", "companies", "companion", "company", "comparable", "comparative", "compare", "compared", "compares", "comparing", "comparison", "comparisons", "compassion", "compatible", "compel", "compelled", "compelling", "compels", "compensate", "compensation", "compete", "competed", "competence", "competent", "competes", "competing", "competition", "competitive", "competitor", "competitors", "compilation", "compile", "compiled", "compiler", "compilers", "compiles", "compiling", "complacent", "complain", "complained", "complaining", "complains", "complaint", "complaints", "complement", "complete", "completed", "completely", "completeness", "completes", "completing", "completion", "complex", "complexity", "complicate", "complicated", "complicates", "complicating", "complication", "compliment", "comply", "component", "components", "compose", "composed", "composer", "composers", "composes", "composing", "composite", "composition", "compound", "comprehend", "compress", "compressed", "compresses", "compressing", "compression", "comprise", "comprised", "comprises", "comprising", "compromise", "compulsion", "compulsory", "computation", "compute", "computed", "computer", "computers", "computes", "computing", "con", "concatenate", "concatenated", "concatenates", "conceal", "concealed", "concealing", "conceals", "concede", "conceivable", "conceivably", "conceive", "conceived", "conceives", "conceiving", "concentrate", "concentrated", "concentrates", "concept", "conception", "concepts", "conceptual", "concern", "concerned", "concerning", "concerns", "concert", "concerto", "concerts", "concise", "conclude", "concluded", "concludes", "concluding", "conclusion", "conclusions", "concrete", "concur", "concurrently", "condemn", "condemnation", "condemned", "condemning", "condemns", "condense", "condensed", "condenses", "condensing", "condition", "conditional", "conditioned", "conditioning", "conditions", "condom", "condone", "conduct", "conducted", "conducting", "conductor", "conducts", "conference", "conferences", "confess", "confidence", "confident", "confidential", "configure", "configured", "configures", "configuring", "confine", "confined", "confines", "confining", "confirm", "confirmation", "confirmed", "confirming", "confirms", "conflict", "conflicted", "conflicting", "conflicts", "conform", "confront", "confronted", "confronting", "confronts", "confuse", "confused", "confuses", "confusing", "confusion", "congest", "congested", "congesting", "congestion", "congests", "congratulate", "conjecture", "conjunction", "connect", "connected", "connecting", "connection", "connections", "connector", "connects", "connotation", "connotations", "conscience", "conscious", "consciously", "consecutive", "consensus", "consent", "consented", "consenting", "consents", "consequence", "consequences", "consequent", "consequently", "conservation", "conservative", "consider", "considerable", "considerably", "considerate", "considered", "considering", "considers", "consist", "consisted", "consistency", "consistent", "consistently", "consisting", "consists", "consolation", "console", "conspicuous", "conspiracy", "constant", "constantly", "constants", "constituency", "constituent", "constituents", "constitute", "constitutes", "constitution", "constrain", "constrained", "constraining", "constrains", "constraint", "constraints", "construct", "constructed", "constructing", "construction", "constructive", "constructs", "consult", "consultancy", "consultant", "consultants", "consultation", "consulted", "consulting", "consults", "consume", "consumed", "consumer", "consumes", "consuming", "consumption", "contact", "contacted", "contacting", "contacts", "contain", "contained", "container", "containing", "contains", "contemplate", "contemplated", "contemplates", "contemporary", "contempt", "contend", "content", "contention", "contentious", "contents", "contest", "context", "contexts", "continent", "continental", "continual", "continually", "continuation", "continue", "continued", "continues", "continuing", "continuity", "continuous", "continuously", "continuum", "contour", "contract", "contracted", "contracting", "contracts", "contradict", "contradicted", "contradicts", "contrary", "contrast", "contribute", "contributed", "contributes", "contributing", "contribution", "contributor", "contributors", "contrive", "contrived", "contrives", "contriving", "control", "controlled", "controller", "controllers", "controlling", "controls", "controversy", "convenience", "convenient", "conveniently", "convention", "conventional", "conventions", "conversation", "converse", "conversely", "conversion", "conversions", "convert", "converted", "converter", "converting", "converts", "convey", "convict", "convicted", "convicting", "conviction", "convictions", "convicts", "convince", "convinced", "convinces", "convincing", "convincingly", "cook", "cooked", "cookie", "cookies", "cooking", "cooks", "cool", "cooled", "cooling", "cools", "cooperate", "cooperation", "coordinate", "coordinates", "coordination", "cope", "coped", "copes", "copied", "copies", "coping", "copper", "copy", "copying", "copyright", "core", "corn", "corner", "corners", "corporate", "corporation", "corpse", "corpses", "correct", "corrected", "correcting", "correction", "corrections", "correctly", "corrects", "correlate", "correlation", "correspond", "corresponded", "corresponds", "corridor", "corrupt", "corrupted", "corrupting", "corruption", "corrupts", "cosmic", "cosmology", "cost", "costed", "costing", "costly", "costs", "cotton", "cough", "could", "council", "councils", "counsel", "counsels", "count", "counted", "counter", "counterpart", "counterparts", "counting", "countless", "countries", "country", "countryside", "counts", "county", "couple", "coupled", "couples", "coupling", "courage", "courier", "course", "courses", "court", "courtesy", "courts", "cousin", "cover", "coverage", "covered", "covering", "covers", "cow", "cows", "crack", "cracked", "cracking", "cracks", "craft", "cramp", "cramped", "cramping", "cramps", "crash", "crashed", "crashes", "crashing", "crass", "crawl", "crawled", "crawling", "crawls", "crazy", "cream", "create", "created", "creates", "creating", "creation", "creative", "creator", "creature", "creatures", "credibility", "credible", "credit", "credits", "creed", "creep", "crew", "cricket", "cried", "cries", "crime", "crimes", "criminal", "criminals", "crisis", "crisp", "crisps", "criteria", "criterion", "critic", "critical", "criticism", "criticisms", "critics", "crop", "crops", "cross", "crossed", "crosses", "crossing", "crossroad", "crossroads", "crossword", "crowd", "crowded", "crowding", "crowds", "crown", "crucial", "crude", "cruel", "cruelty", "cruise", "cruised", "cruises", "cruising", "crunch", "crunched", "crunches", "crunching", "crush", "crushed", "crushes", "crushing", "cry", "crying", "cryptic", "crystal", "crystals", "cube", "cubic", "cuckoo", "cuddly", "cue", "culprit", "cult", "cultural", "culture", "cultures", "cumbersome", "cumming", "cums", "cumulative", "cunning", "cup", "cupboard", "cups", "cure", "cured", "cures", "curing", "curiosity", "curious", "curiously", "curly", "currency", "current", "currently", "curriculum", "curry", "curse", "cursor", "curtain", "curtains", "curve", "curves", "custard", "custom", "customary", "customer", "customers", "customs", "cut", "cute", "cuts", "cutting", "cycle", "cycled", "cycles", "cycling", "cyclist", "cyclists", "cylinder", "cynic", "cynical", "daft", "daily", "damage", "damaged", "damages", "damaging", "damnation", "damning", "damns", "damp", "dance", "danced", "dances", "dancing", "danger", "dangerous", "dangerously", "dangers", "dare", "dared", "dares", "daring", "dark", "darkness", "darling", "dash", "dashed", "dashes", "dashing", "data", "database", "databases", "date", "dated", "dates", "dating", "datum", "daughter", "dawn", "day", "daylight", "days", "daytime", "dead", "deadline", "deadly", "deaf", "deal", "dealer", "dealers", "dealing", "deals", "dealt", "dear", "death", "deaths", "debatable", "debate", "debated", "debates", "debating", "debt", "debug", "debugged", "debugger", "debugging", "debugs", "decade", "decades", "decay", "decent", "decide", "decided", "decides", "deciding", "decimal", "decision", "decisions", "deck", "declaration", "declarations", "declare", "declared", "declares", "declaring", "decline", "declined", "declines", "declining", "decode", "decoded", "decodes", "decoding", "decrease", "decreased", "decreases", "decreasing", "dedicate", "dedicated", "dedicates", "dedicating", "deduce", "deduced", "deduces", "deducing", "deduction", "deductions", "deed", "deeds", "deem", "deemed", "deeming", "deems", "deep", "deeper", "deepest", "deeply", "default", "defaults", "defeat", "defeated", "defeating", "defeats", "defect", "defective", "defects", "defend", "defended", "defending", "defends", "defensive", "deficiencies", "deficiency", "define", "defined", "defines", "defining", "definite", "definitely", "definition", "definitions", "definitive", "defy", "degenerate", "degradation", "degrade", "degraded", "degrades", "degrading", "degree", "degrees", "deity", "delay", "delayed", "delaying", "delays", "delete", "deleted", "deletes", "deleting", "deletion", "deliberate", "deliberately", "delicate", "delicious", "delight", "delighted", "delightful", "delighting", "delights", "delimiters", "deliver", "delivered", "delivering", "delivers", "delivery", "delta", "delusion", "demand", "demanded", "demanding", "demands", "demented", "demise", "democracy", "democratic", "demolish", "demolished", "demolishes", "demolishing", "demonstrate", "demonstrated", "demonstrates", "denied", "denies", "denominator", "denote", "denotes", "dense", "density", "dentist", "deny", "denying", "department", "departmental", "departments", "departure", "depend", "depended", "dependence", "dependent", "depending", "depends", "deposit", "depress", "depressed", "depresses", "depressing", "depression", "deprive", "deprived", "deprives", "depriving", "depth", "depths", "deputy", "derange", "deranged", "deranges", "deranging", "derivative", "derive", "derived", "derives", "deriving", "derogatory", "descend", "descended", "descending", "descends", "describe", "described", "describes", "describing", "description", "descriptions", "descriptive", "desert", "deserted", "deserting", "deserts", "deserve", "deserved", "deserves", "deserving", "design", "designate", "designated", "designates", "designating", "designed", "designer", "designers", "designing", "designs", "desirable", "desire", "desired", "desires", "desiring", "desk", "desktop", "despair", "desperate", "desperately", "despise", "despite", "destination", "destine", "destined", "destines", "destining", "destroy", "destroyed", "destroying", "destroys", "destruction", "destructive", "detach", "detached", "detaches", "detaching", "detail", "detailed", "detailing", "details", "detect", "detectable", "detected", "detecting", "detection", "detective", "detector", "detects", "deter", "determine", "determined", "determines", "determining", "deterrent", "detract", "devastate", "devastated", "devastates", "devastating", "develop", "developed", "developer", "developers", "developing", "development", "developments", "develops", "deviation", "device", "devices", "devil", "devious", "devise", "devised", "devises", "devising", "devoid", "devote", "devoted", "devotes", "devoting", "diagnosis", "diagnostic", "diagnostics", "diagonal", "diagram", "diagrams", "dial", "dialect", "dialects", "dialogue", "dials", "diameter", "diary", "dice", "dictate", "dictator", "dictatorship", "dictionaries", "dictionary", "did", "die", "died", "dies", "diesel", "diet", "differ", "differed", "difference", "differences", "different", "differential", "differently", "differing", "differs", "difficult", "difficulties", "difficulty", "dig", "digest", "digging", "digit", "digital", "digits", "dignity", "digs", "dilemma", "dim", "dimension", "dimensional", "dimensions", "dine", "dined", "diner", "dines", "dining", "dinner", "dip", "diplomatic", "dire", "direct", "directed", "directing", "direction", "directions", "directive", "directives", "directly", "director", "directories", "directors", "directory", "directs", "dirt", "dirty", "disable", "disabled", "disables", "disabling", "disadvantage", "disagree", "disagreed", "disagreeing", "disagreement", "disagrees", "disappear", "disappeared", "disappearing", "disappears", "disappoint", "disappointed", "disappoints", "disaster", "disasters", "disastrous", "disc", "discard", "discarded", "discarding", "discards", "discharge", "disciplinary", "discipline", "disclaimer", "disco", "disconnect", "disconnected", "disconnects", "discontinue", "discontinued", "discontinues", "discount", "discounts", "discourage", "discouraged", "discourages", "discouraging", "discover", "discovered", "discoveries", "discovering", "discovers", "discovery", "discrepancy", "discrete", "discretion", "discriminate", "discs", "discuss", "discussed", "discusses", "discussing", "discussion", "discussions", "disease", "diseases", "disguise", "disguised", "disguises", "disguising", "disgust", "disgusted", "disgusting", "disgusts", "dish", "dishes", "dishonest", "disk", "dislike", "disliked", "dislikes", "disliking", "dismal", "dismiss", "dismissed", "dismisses", "dismissing", "disorder", "display", "displayed", "displaying", "displays", "disposable", "disposal", "dispose", "disposed", "disposes", "disposing", "disposition", "dispute", "disregard", "disrupt", "disruption", "dissertation", "dissimilar", "distance", "distances", "distant", "distasteful", "distinct", "distinction", "distinctions", "distinctive", "distinctly", "distinguish", "distort", "distorted", "distorting", "distortion", "distorts", "distract", "distracted", "distracting", "distracts", "distress", "distressed", "distresses", "distressing", "distribute", "distributed", "distributes", "distributing", "distribution", "district", "disturb", "disturbance", "disturbed", "disturbing", "disturbs", "ditch", "ditto", "dive", "dived", "diverse", "diversity", "divert", "diverted", "diverting", "diverts", "dives", "divide", "divided", "divides", "dividing", "divine", "diving", "division", "divisions", "divorce", "doctor", "doctors", "doctrine", "document", "documentary", "documented", "documenting", "documents", "dodge", "doe", "does", "dog", "dogma", "dogs", "doing", "dole", "dollar", "dollars", "domain", "domestic", "dominant", "dominate", "dominated", "dominates", "dominating", "don", "donate", "donated", "donates", "donating", "donation", "donations", "done", "dons", "doom", "doomed", "dooming", "dooms", "door", "doors", "dose", "doses", "dot", "dots", "dotted", "dotting", "double", "doubled", "doubles", "doubling", "doubt", "doubtful", "doubtless", "doubts", "down", "downhill", "downright", "downstairs", "downwards", "dozen", "dozens", "draft", "drafted", "drafting", "drafts", "drag", "dragged", "dragging", "dragon", "drags", "drain", "drained", "draining", "drains", "drama", "dramatic", "dramatically", "drank", "drastic", "drastically", "draw", "drawback", "drawbacks", "drawing", "drawings", "drawn", "draws", "dread", "dreaded", "dreadful", "dreading", "dreads", "dream", "dreaming", "dreams", "dreary", "dress", "dressed", "dresses", "dressing", "drew", "dried", "dries", "drift", "drill", "drink", "drinking", "drinks", "drip", "dripped", "dripping", "drips", "drive", "drivel", "driven", "driver", "drivers", "drives", "driving", "drop", "dropped", "dropping", "drops", "drove", "drown", "drowned", "drowning", "drowns", "drum", "drums", "drunk", "drunken", "dry", "drying", "dual", "dubious", "duck", "ducks", "due", "duff", "dug", "dull", "duly", "dumb", "dummy", "dump", "dumped", "dumping", "dumps", "dumpster", "duplicate", "duplicated", "duplicates", "duplicating", "duplication", "duration", "during", "dust", "dustbin", "dusty", "duties", "duty", "dying", "dynamic", "dynamically", "dynamics", "each", "eager", "eagerly", "eagle", "ear", "earlier", "earliest", "early", "earn", "earned", "earning", "earns", "ears", "earth", "ease", "easier", "easiest", "easily", "east", "eastern", "easy", "eat", "eaten", "eater", "eating", "eats", "eccentric", "echo", "echoed", "echoes", "echoing", "ecological", "ecology", "economic", "economical", "economically", "economics", "economies", "economy", "edge", "edges", "edit", "edited", "editing", "edition", "editions", "editor", "editorial", "editors", "edits", "educate", "educated", "educates", "educating", "education", "educational", "effect", "effective", "effectively", "effects", "efficiency", "efficient", "efficiently", "effort", "efforts", "egg", "eggs", "ego", "egos", "eight", "eighteen", "eighth", "either", "elaborate", "elderly", "elect", "elected", "electing", "election", "elections", "electoral", "electorate", "electric", "electrical", "electricity", "electron", "electronic", "electronics", "elects", "elegant", "element", "elementary", "elements", "elephant", "elephants", "elevator", "elevators", "eleven", "eligible", "eliminate", "eliminated", "eliminates", "eliminating", "elite", "elitist", "else", "elsewhere", "embarrass", "embarrassed", "embarrasses", "embarrassing", "embed", "embedded", "embedding", "embeds", "emerge", "emerged", "emergency", "emerges", "emerging", "eminent", "eminently", "emit", "emotion", "emotional", "emotionally", "emotions", "emphasis", "empire", "empirical", "employ", "employed", "employee", "employees", "employer", "employers", "employing", "employment", "employs", "emptied", "empties", "empty", "emptying", "emulate", "emulation", "emulator", "emulators", "enable", "enabled", "enables", "enabling", "enclose", "enclosed", "encloses", "enclosing", "encode", "encoded", "encodes", "encoding", "encounter", "encountered", "encountering", "encounters", "encourage", "encouraged", "encourages", "encouraging", "end", "ended", "ending", "endings", "endless", "endlessly", "ends", "enemies", "enemy", "energy", "enforce", "enforced", "enforces", "enforcing", "engage", "engaged", "engages", "engaging", "engine", "engineer", "engineered", "engineering", "engineers", "engines", "enhance", "enhanced", "enhancement", "enhances", "enhancing", "enjoy", "enjoyable", "enjoyed", "enjoying", "enjoyment", "enjoys", "enlarge", "enlarged", "enlarges", "enlarging", "enlighten", "enlightened", "enlightening", "enlightens", "enormous", "enormously", "enough", "ensure", "ensured", "ensures", "ensuring", "entail", "entails", "enter", "entered", "entering", "enterprise", "enters", "entertain", "entertained", "entertaining", "entertains", "enthusiasm", "enthusiastic", "entire", "entirely", "entirety", "entities", "entitle", "entitled", "entitles", "entitling", "entity", "entrance", "entries", "entry", "envelope", "envelopes", "environment", "environments", "envisage", "envisaged", "envisages", "envisaging", "envy", "epic", "episode", "episodes", "equal", "equality", "equally", "equals", "equate", "equation", "equations", "equilibrium", "equip", "equipment", "equipped", "equipping", "equips", "equivalent", "equivalents", "era", "erase", "erased", "eraser", "erases", "erasing", "ergo", "err", "erroneous", "error", "errors", "escape", "escaped", "escapes", "escaping", "esoteric", "especially", "essay", "essays", "essence", "essential", "essentially", "establish", "established", "establishes", "establishing", "estate", "estimate", "estimated", "estimates", "estimating", "estimation", "eternal", "eternity", "ethic", "ethical", "ethics", "ethnic", "etymology", "evaluate", "evaluated", "evaluates", "evaluating", "evaluation", "even", "evened", "evening", "evenings", "evenly", "evens", "event", "events", "eventual", "eventually", "ever", "every", "everybody", "everyday", "everyone", "everything", "everywhere", "evidence", "evident", "evidently", "evil", "evils", "evolution", "evolutionary", "evolve", "evolved", "evolves", "evolving", "exact", "exactly", "exaggerate", "exaggerated", "exaggerates", "exaggerating", "exam", "examination", "examine", "examined", "examiner", "examines", "examining", "example", "examples", "exams", "exceed", "exceeded", "exceeding", "exceedingly", "exceeds", "excellent", "except", "excepted", "excepting", "exception", "exceptional", "exceptions", "excepts", "excess", "excessive", "excessively", "exchange", "exchanged", "exchanges", "exchanging", "excite", "excited", "excitement", "excites", "exciting", "exclamation", "exclude", "excluded", "excludes", "excluding", "exclusion", "exclusive", "exclusively", "excuse", "excuses", "executable", "execute", "executed", "executes", "executing", "execution", "executive", "exempt", "exercise", "exercised", "exercises", "exercising", "exhaust", "exhausted", "exhausting", "exhaustive", "exhausts", "exhibit", "exhibition", "exist", "existed", "existence", "existing", "exists", "exit", "exited", "exiting", "exits", "exotic", "expand", "expanded", "expanding", "expands", "expansion", "expect", "expectation", "expectations", "expected", "expecting", "expects", "expedition", "expenditure", "expense", "expenses", "expensive", "experience", "experienced", "experiences", "experiencing", "experiment", "experimental", "experimented", "experiments", "expert", "expertise", "experts", "expire", "expired", "expires", "expiring", "expiry", "explain", "explained", "explaining", "explains", "explanation", "explanations", "explanatory", "explicit", "explicitly", "explode", "exploded", "explodes", "exploding", "exploit", "exploitation", "exploited", "exploiting", "exploits", "exploration", "explore", "explored", "explores", "exploring", "explosion", "explosions", "explosive", "exponential", "export", "expose", "exposed", "exposes", "exposing", "exposure", "express", "expressed", "expresses", "expressing", "expression", "expressions", "expressway", "expressways", "extant", "extend", "extended", "extending", "extends", "extension", "extensions", "extensive", "extensively", "extent", "extents", "external", "externally", "extinction", "extra", "extract", "extracted", "extracting", "extraction", "extracts", "extraneous", "extras", "extreme", "extremely", "extremes", "extremist", "eye", "eyes", "eyesight", "fabric", "face", "faced", "faces", "facilitate", "facilities", "facility", "facing", "fact", "factor", "factories", "factors", "factory", "facts", "factual", "factually", "faculties", "faculty", "fail", "failed", "failing", "fails", "failure", "failures", "faint", "fainter", "faintest", "fair", "fairer", "fairest", "fairly", "fairness", "fairy", "faith", "faithful", "fake", "fall", "fallacious", "fallacy", "fallen", "falling", "falls", "false", "fame", "familiar", "familiarity", "families", "family", "famine", "famous", "fan", "fancy", "fans", "fantasies", "fantastic", "fantasy", "far", "farce", "fare", "farewell", "farm", "farmer", "farmers", "farther", "farthest", "fascinate", "fascinated", "fascinates", "fascinating", "fascist", "fashion", "fashionable", "fashioned", "fashioning", "fashions", "fast", "faster", "fastest", "fat", "fatal", "fate", "father", "fathers", "fatuous", "faucet", "fault", "faults", "faulty", "fear", "feared", "fearing", "fears", "feasibility", "feasible", "feat", "feature", "featured", "features", "featuring", "fed", "federal", "fee", "feeble", "feed", "feedback", "feeding", "feeds", "feel", "feeling", "feelings", "feels", "fees", "feet", "fell", "fellow", "fellows", "felt", "female", "females", "feminist", "feminists", "fence", "fender", "fenders", "festival", "fetch", "fever", "few", "fewer", "fewest", "fiction", "fictional", "fiddle", "fiddled", "fiddles", "fiddling", "field", "fields", "fierce", "fifteen", "fifth", "fifty", "fight", "fighter", "fighting", "fights", "figure", "figured", "figures", "figuring", "file", "filed", "files", "filing", "fill", "filled", "filling", "fills", "film", "filmed", "filming", "films", "filter", "filtered", "filtering", "filters", "filthy", "final", "finally", "finals", "finance", "finances", "financial", "financially", "find", "finding", "findings", "finds", "fine", "fined", "finer", "fines", "finest", "finger", "fingers", "fining", "finish", "finished", "finishes", "finishing", "finite", "fire", "fired", "fires", "firework", "fireworks", "firing", "firm", "firmly", "firms", "first", "firstly", "fiscal", "fish", "fished", "fishes", "fishing", "fit", "fits", "fitted", "fitting", "five", "fiver", "fix", "fixed", "fixes", "fixing", "fizzy", "flag", "flagged", "flagging", "flags", "flame", "flames", "flash", "flashed", "flashes", "flashing", "flat", "flaw", "flawed", "flawing", "flaws", "fleet", "flesh", "flew", "flexibility", "flexible", "flied", "flies", "flight", "flip", "flipped", "flipping", "flips", "float", "floated", "floating", "floats", "flood", "flooded", "flooding", "floods", "floor", "floors", "floppy", "flour", "flow", "flowed", "flower", "flowers", "flowing", "flown", "flows", "fluctuation", "fluctuations", "fluent", "fluffy", "fluid", "flush", "flushed", "flushes", "flushing", "flute", "fly", "flying", "foam", "focus", "fog", "fold", "folded", "folder", "folders", "folding", "folds", "folk", "folks", "follow", "followed", "follower", "followers", "following", "follows", "fond", "font", "fonts", "food", "foods", "fool", "fooled", "fooling", "foolish", "fools", "foot", "football", "footnote", "footnotes", "for", "forbade", "forbid", "forbidden", "forbidding", "forbids", "force", "forced", "forces", "forcibly", "forcing", "forecast", "forecasting", "forecasts", "foreign", "foreigner", "foreigners", "foreseeable", "forest", "forests", "forever", "forgave", "forget", "forgets", "forgetting", "forgive", "forgiven", "forgives", "forgiving", "forgot", "forgotten", "fork", "form", "formal", "formally", "format", "formation", "formats", "formatted", "formatting", "formed", "former", "formerly", "forming", "forms", "formula", "formulation", "forth", "forthcoming", "fortnight", "fortunate", "fortunately", "fortune", "forty", "forum", "forward", "forwarded", "forwarding", "forwards", "fossil", "fought", "foul", "found", "foundation", "foundations", "founded", "founding", "founds", "fountain", "four", "fourteen", "fourth", "fraction", "fractions", "fragile", "fragment", "fragments", "frame", "frames", "framework", "frank", "frankly", "frantic", "fraud", "freak", "freaks", "free", "freed", "freedom", "freeing", "freely", "frees", "freeway", "freeways", "freeze", "freezes", "freezing", "french", "frequencies", "frequency", "frequent", "frequently", "fresh", "friction", "fried", "friend", "friendly", "friends", "friendship", "fries", "frighten", "frightened", "frightening", "frightens", "fringe", "frivolous", "frog", "frogs", "from", "front", "frown", "frowned", "frowning", "frowns", "froze", "frozen", "fruit", "fruits", "frustrate", "frustrated", "frustrates", "frustrating", "frustration", "fry", "frying", "fudge", "fuel", "fulfilled", "fulfilling", "full", "fuller", "fullest", "fully", "fume", "fumes", "fun", "function", "functional", "functioned", "functioning", "functions", "fund", "fundamental", "funded", "funding", "funds", "funeral", "funnier", "funniest", "funny", "fur", "furniture", "furry", "further", "furthermore", "furthest", "fuse", "fusion", "fuss", "fussy", "futile", "future", "fuzzy", "gain", "gained", "gaining", "gains", "galactic", "galaxy", "game", "games", "gang", "gap", "gaps", "garage", "garbage", "garble", "garbled", "garbles", "garbling", "garden", "gardens", "gas", "gasoline", "gasp", "gate", "gates", "gateway", "gather", "gathered", "gathering", "gathers", "gave", "gay", "gear", "geared", "gearing", "gears", "gender", "gene", "general", "generally", "generate", "generated", "generates", "generating", "generation", "generations", "generator", "generators", "generic", "generous", "genes", "genetic", "genetically", "genetics", "genius", "genocide", "genre", "gentle", "gentleman", "gentlemen", "gently", "genuine", "genuinely", "geographical", "geography", "geology", "geometry", "gesture", "get", "gets", "getting", "ghastly", "ghost", "giant", "gibberish", "gift", "gifts", "gig", "gin", "girl", "girlfriend", "girls", "give", "given", "gives", "giving", "glad", "gladly", "glance", "glass", "glasses", "glean", "gleaned", "gleaning", "gleans", "global", "globally", "glorious", "glory", "glossy", "glove", "gloves", "glow", "glowed", "glowing", "glows", "glue", "gnome", "goal", "goals", "goat", "god", "gods", "goes", "going", "gold", "golden", "goldfish", "goldfishes", "golf", "gone", "good", "goodbye", "goodies", "goodness", "goods", "goody", "gorgeous", "gospel", "gossip", "got", "gotten", "govern", "governed", "governing", "government", "governments", "governor", "governs", "gown", "grab", "grabbed", "grabbing", "grabs", "grace", "grade", "grades", "gradual", "gradually", "graduate", "graduated", "graduates", "graduating", "graduation", "graffiti", "graffito", "grain", "grammar", "grammatical", "grand", "grandfather", "grandmother", "grands", "grant", "granted", "granting", "grants", "graph", "graphic", "graphical", "graphics", "graphs", "grasp", "grass", "grateful", "gratefully", "gratuitous", "gratuitously", "grave", "gravity", "greasy", "great", "greater", "greatest", "greatly", "greed", "greedy", "green", "grew", "grid", "grief", "grim", "grind", "grinding", "grinds", "grip", "grips", "groan", "gross", "grosses", "grossly", "ground", "grounds", "group", "grouped", "grouping", "groups", "grow", "growing", "grown", "grows", "growth", "guarantee", "guaranteed", "guaranteeing", "guarantees", "guard", "guarded", "guarding", "guards", "guess", "guessed", "guesses", "guessing", "guest", "guests", "guidance", "guide", "guided", "guideline", "guidelines", "guides", "guiding", "guilt", "guilty", "guinea", "guitar", "gulf", "gullible", "gum", "gun", "guns", "gut", "guts", "gutter", "guy", "guys", "habit", "habits", "hack", "hacked", "hacker", "hackers", "hacking", "hacks", "had", "hail", "hair", "haircut", "hairs", "hairy", "half", "hall", "halls", "halt", "halted", "halting", "halts", "halve", "halves", "ham", "hammer", "hand", "handbook", "handed", "handful", "handicap", "handing", "handle", "handled", "handler", "handles", "handling", "hands", "handy", "hang", "hanged", "hanging", "hangover", "hangs", "happen", "happened", "happening", "happens", "happier", "happiest", "happily", "happiness", "happy", "hard", "hardback", "harden", "hardened", "hardening", "hardens", "harder", "hardest", "hardly", "hardship", "hardware", "hardy", "harm", "harmful", "harmless", "harmony", "harsh", "has", "hash", "hassle", "hasten", "hasty", "hat", "hate", "hated", "hates", "hating", "hatred", "hats", "have", "having", "havoc", "hay", "hazard", "hazards", "hazy", "head", "headache", "headed", "header", "headers", "heading", "headline", "headlines", "heads", "health", "healthy", "heap", "hear", "heard", "hearing", "hears", "heart", "heartily", "hearts", "heat", "heated", "heating", "heats", "heaven", "heavens", "heavier", "heaviest", "heavily", "heavy", "heel", "heels", "height", "heights", "held", "helicopter", "hello", "helmet", "help", "helped", "helpful", "helping", "helpless", "helps", "hence", "henceforth", "her", "herd", "here", "hereby", "heresy", "heritage", "hero", "heroes", "heroic", "herring", "herrings", "herself", "hes", "hesitate", "heterosexual", "hexadecimal", "hey", "hid", "hidden", "hide", "hided", "hideous", "hideously", "hides", "hiding", "hierarchical", "hierarchy", "high", "higher", "highest", "highlight", "highlighted", "highlighting", "highlights", "highly", "highway", "highways", "hilarious", "hill", "hills", "him", "himself", "hindsight", "hint", "hinted", "hinting", "hints", "hip", "hire", "hired", "hires", "hiring", "his", "historian", "historians", "historic", "historical", "historically", "history", "hit", "hitherto", "hits", "hitting", "hobby", "hog", "hold", "holder", "holders", "holding", "holds", "hole", "holes", "holiday", "holidays", "hollow", "holy", "home", "homes", "homosexual", "honest", "honestly", "honesty", "honey", "honorary", "hook", "hooked", "hooking", "hooks", "hope", "hoped", "hopeful", "hopefully", "hopeless", "hopelessly", "hopes", "hoping", "horde", "hordes", "horizon", "horizontal", "horizontally", "horn", "horrendous", "horrendously", "horrible", "horribly", "horrid", "horrific", "horrified", "horrifies", "horrify", "horrifying", "horror", "horse", "horses", "hospital", "hospitals", "host", "hostile", "hosts", "hot", "hotel", "hour", "hours", "house", "housed", "household", "houses", "housing", "how", "however", "huge", "hugely", "huh", "hum", "human", "humane", "humanity", "humans", "humble", "humbly", "humorous", "hundred", "hundreds", "hung", "hungry", "hunt", "hunted", "hunting", "hunts", "hurry", "hurt", "hurting", "hurts", "husband", "hut", "hydrogen", "hyphen", "hypocrisy", "hypocrite", "hypocritical", "hypothesis", "hypothetical", "hysterical", "ice", "icon", "icons", "idea", "ideal", "idealistic", "ideally", "ideals", "ideas", "identical", "identically", "identified", "identifier", "identifiers", "identifies", "identify", "identifying", "identity", "ideological", "ideology", "idiom", "idiot", "idiotic", "idiots", "idle", "ignorance", "ignorant", "ignore", "ignored", "ignores", "ignoring", "ill", "illegal", "illegally", "illiterate", "illness", "illogical", "illusion", "illustrate", "illustrated", "illustrates", "illustrating", "illustration", "image", "images", "imaginary", "imagination", "imaginative", "imagine", "imagined", "imagines", "imagining", "imbalance", "immature", "immediate", "immediately", "immense", "immensely", "imminent", "immoral", "immortal", "immune", "impact", "impair", "impaired", "impairing", "impairs", "impend", "impended", "impending", "impends", "imperative", "imperfect", "imperial", "impersonal", "implausible", "implement", "implemented", "implementing", "implements", "implication", "implications", "implicit", "implicitly", "implied", "implies", "imply", "implying", "import", "importance", "important", "importantly", "imported", "importing", "imports", "impose", "imposed", "imposes", "imposing", "impossible", "impractical", "impress", "impressed", "impresses", "impressing", "impression", "impressions", "impressive", "imprison", "imprisoned", "imprisoning", "imprisons", "improbable", "improve", "improved", "improvement", "improvements", "improves", "improving", "impulse", "inability", "inaccessible", "inaccuracies", "inaccuracy", "inaccurate", "inadequate", "inane", "incapable", "incarnation", "incentive", "inch", "inches", "incidence", "incident", "incidental", "incidentally", "incidents", "inclination", "incline", "inclined", "inclines", "inclining", "include", "included", "includes", "including", "inclusion", "inclusive", "incoherent", "income", "incoming", "incompatible", "incompetence", "incompetent", "incomplete", "inconsistent", "inconvenient", "incorporate", "incorporated", "incorporates", "incorrect", "incorrectly", "increase", "increased", "increases", "increasing", "increasingly", "incredible", "incredibly", "increment", "incur", "incurred", "incurring", "incurs", "indeed", "indefensible", "indefinite", "indefinitely", "indent", "independence", "independent", "index", "indexed", "indexes", "indexing", "indicate", "indicated", "indicates", "indicating", "indication", "indications", "indicative", "indicator", "indicators", "indictment", "indirect", "indirection", "indirectly", "individual", "individually", "individuals", "induce", "induced", "induces", "inducing", "induction", "indulge", "indulged", "indulges", "indulging", "industrial", "industries", "industry", "ineffective", "inefficiency", "inefficient", "inequality", "inertia", "inevitable", "inevitably", "infallible", "infamous", "infant", "infantile", "infect", "infected", "infecting", "infection", "infects", "infelicity", "infer", "inference", "inferior", "inferiority", "infinite", "infinitely", "infinity", "inflation", "inflexible", "inflict", "influence", "influenced", "influences", "influencing", "influential", "info", "inform", "informal", "informally", "information", "informative", "informed", "informing", "informs", "infrequent", "infringement", "ingenious", "ingredient", "ingredients", "inhabit", "inhabitant", "inhabitants", "inhabited", "inhabiting", "inhabits", "inherent", "inherently", "inherit", "inheritance", "inherited", "inheriting", "inherits", "inhibit", "inhibited", "inhibiting", "inhibition", "inhibits", "initial", "initially", "initials", "initiate", "initiated", "initiates", "initiating", "initiative", "inject", "injure", "injured", "injures", "injuries", "injuring", "injury", "injustice", "ink", "inner", "innocence", "innocent", "innovation", "innovative", "input", "inputs", "inputted", "inputting", "insane", "insect", "insects", "insecure", "insensitive", "insert", "inserted", "inserting", "insertion", "inserts", "inside", "insidious", "insight", "insist", "insisted", "insistence", "insisting", "insists", "insofar", "inspect", "inspected", "inspecting", "inspection", "inspects", "inspiration", "inspire", "inspired", "inspires", "inspiring", "install", "installation", "installed", "installing", "installs", "instance", "instances", "instant", "instantly", "instead", "instinct", "institute", "institution", "institutions", "instruct", "instructed", "instructing", "instruction", "instructions", "instructs", "instrument", "instrumental", "instruments", "insufficient", "insult", "insulted", "insulting", "insults", "insurance", "intact", "intake", "integer", "integers", "integral", "integrate", "integrated", "integrates", "integrating", "integration", "integrity", "intellect", "intellectual", "intelligence", "intelligent", "intend", "intended", "intending", "intends", "intense", "intensely", "intensity", "intensive", "intent", "intention", "intentional", "intentions", "inter", "interact", "interacted", "interacting", "interaction", "interactions", "interactive", "interacts", "intercourse", "interest", "interested", "interesting", "interests", "interface", "interfaced", "interfaces", "interfacing", "interfere", "interfered", "interference", "interferes", "interfering", "interim", "interior", "intermediate", "intermittent", "internal", "internally", "internals", "interpret", "interpreted", "interpreter", "interpreting", "interprets", "interrogate", "interrupt", "interrupted", "interrupting", "interruption", "interrupts", "intersection", "interval", "intervals", "intervene", "intervened", "intervenes", "intervening", "intervention", "interview", "interviewed", "interviewing", "interviews", "intimate", "into", "intolerance", "intrinsic", "introduce", "introduced", "introduces", "introducing", "introduction", "introductory", "intuitive", "invade", "invaded", "invades", "invading", "invalid", "invalidate", "invaluable", "invariably", "invasion", "invent", "invented", "inventing", "invention", "inventions", "inventor", "invents", "inverse", "invert", "inverted", "inverting", "inverts", "invest", "investigate", "investigated", "investigates", "investment", "invisible", "invitation", "invite", "invited", "invites", "inviting", "invoke", "invoked", "invokes", "invoking", "involve", "involved", "involvement", "involves", "involving", "ion", "irate", "iron", "ironic", "irony", "irrational", "irrelevant", "irrespective", "irritate", "irritated", "irritates", "irritating", "irritation", "island", "islands", "isolate", "isolated", "isolates", "isolating", "isolation", "issue", "issued", "issues", "issuing", "item", "items", "its", "itself", "jack", "jacket", "jackets", "jail", "jam", "jammed", "jamming", "jams", "jargon", "jazz", "jealous", "jeans", "jellies", "jelly", "jerk", "jest", "jet", "job", "jobs", "join", "joined", "joining", "joins", "joint", "jointly", "joints", "joke", "joked", "jokes", "joking", "jolly", "journal", "journalist", "journalists", "journals", "journey", "joy", "judge", "judged", "judges", "judging", "juice", "jump", "jumped", "jumping", "jumps", "junction", "jungle", "junior", "junk", "jury", "just", "justice", "justifiable", "justifiably", "justified", "justifies", "justify", "justifying", "juvenile", "keen", "keep", "keeper", "keeping", "keeps", "ken", "kept", "kernel", "kettle", "key", "keyboard", "keyboards", "keyed", "keying", "keys", "keystroke", "keystrokes", "keyword", "keywords", "kick", "kicked", "kicking", "kicks", "kid", "kidded", "kidding", "kidnap", "kidnapped", "kidnapping", "kidnaps", "kidney", "kids", "kills", "kind", "kindly", "kindness", "kinds", "king", "kingdom", "kings", "kiss", "kit", "kitchen", "kits", "knee", "knees", "knew", "knife", "knight", "knock", "knocked", "knocking", "knocks", "know", "knowing", "knowledge", "known", "knows", "lab", "label", "labels", "laboratory", "labs", "lack", "lacked", "lacking", "lacks", "lad", "ladder", "ladies", "lady", "lag", "lager", "laid", "lain", "lake", "lamp", "land", "landed", "landing", "landlord", "lands", "landscape", "lane", "language", "languages", "large", "largely", "larger", "largest", "lark", "laser", "lasers", "last", "lasted", "lasting", "lasts", "late", "lately", "later", "latest", "latter", "laugh", "laughed", "laughing", "laughs", "laughter", "launch", "launched", "launches", "launching", "lavatory", "law", "lawn", "laws", "lawyer", "lawyers", "lay", "layer", "layers", "laying", "layout", "lays", "laziness", "lazy", "leach", "lead", "leaded", "leader", "leaders", "leadership", "leading", "leads", "leaf", "leaflet", "leaflets", "league", "leak", "lean", "leaned", "leaning", "leans", "leap", "learn", "learning", "learns", "least", "leather", "leave", "leaved", "leaves", "leaving", "lecture", "lectured", "lecturer", "lecturers", "lectures", "lecturing", "led", "left", "leg", "legal", "legally", "legend", "legendary", "legible", "legislation", "legitimate", "legitimately", "legs", "leisure", "lemon", "lend", "lending", "lends", "length", "lengths", "lengthy", "lenient", "lens", "lenses", "lent", "lesbian", "less", "lesser", "lesson", "lessons", "lest", "let", "lethal", "lets", "letter", "letters", "letting", "level", "levels", "liability", "liable", "liaison", "libel", "liberal", "liberties", "liberty", "librarian", "libraries", "library", "license", "licensed", "licenses", "licensing", "lid", "lie", "lied", "lies", "life", "lifestyle", "lifetime", "lift", "lifted", "lifting", "lifts", "light", "lighted", "lighter", "lightest", "lighting", "lightly", "lightning", "lightninged", "lightnings", "lights", "like", "liked", "likelihood", "likely", "likes", "likewise", "liking", "limb", "limbs", "limit", "limitation", "limitations", "limited", "limiting", "limits", "line", "linear", "lined", "lines", "linguistic", "lining", "link", "linkage", "linked", "linking", "links", "lion", "lip", "lips", "liquid", "liquor", "lisp", "list", "listed", "listen", "listened", "listener", "listening", "listens", "listing", "listings", "lists", "lit", "literal", "literally", "literary", "literate", "literature", "litter", "little", "live", "lived", "lively", "liver", "lives", "livest", "living", "load", "loaded", "loader", "loading", "loads", "loan", "loans", "lobby", "local", "locally", "locals", "locate", "located", "locates", "locating", "location", "locations", "lock", "locked", "locking", "locks", "lodge", "log", "logged", "logging", "logic", "logical", "logically", "logo", "logs", "lonely", "long", "longer", "longest", "look", "looked", "looking", "looks", "loop", "loophole", "loops", "loose", "loosely", "lord", "lords", "lorries", "lorry", "lose", "loses", "losing", "loss", "losses", "lost", "lot", "lots", "loud", "louder", "loudest", "loudly", "lousy", "love", "loved", "lovely", "lover", "lovers", "loves", "loving", "low", "lower", "lowered", "lowering", "lowers", "lowest", "loyal", "luck", "luckily", "lucky", "ludicrous", "ludicrously", "luggage", "lump", "lumps", "lunatic", "lunch", "lunchtime", "lung", "lungs", "lurk", "lurked", "lurking", "lurks", "lust", "luxury", "lying", "lyric", "lyrics", "machine", "machinery", "machines", "mad", "made", "madness", "magazine", "magazines", "magic", "magical", "magnetic", "magnificent", "magnitude", "mail", "mailbox", "mailed", "mailing", "mails", "main", "mainframe", "mainframes", "mainly", "mains", "mainstream", "maintain", "maintained", "maintaining", "maintains", "maintenance", "maize", "major", "majority", "make", "maker", "makers", "makes", "making", "male", "males", "malfunction", "malicious", "man", "manage", "managed", "management", "manager", "managers", "manages", "managing", "mandate", "mandatory", "mangle", "mangled", "mangles", "mangling", "mania", "manifestly", "manifesto", "manipulate", "manipulated", "manipulates", "manipulating", "manipulation", "mankind", "manned", "manner", "manning", "manpower", "mans", "manual", "manually", "manuals", "manufacture", "manufactured", "manufacturer", "manufactures", "many", "map", "mapped", "mapping", "maps", "march", "margin", "marginal", "marginally", "margins", "marital", "mark", "marked", "marker", "markers", "market", "marketed", "marketing", "markets", "marking", "marks", "marriage", "married", "marries", "marry", "marrying", "mask", "mass", "masses", "massive", "massively", "master", "masters", "match", "matched", "matches", "matching", "mate", "material", "materials", "mathematical", "mathematics", "matrices", "matrix", "matter", "matters", "mature", "maximum", "may", "maybe", "mayor", "maze", "meal", "meals", "mean", "meaning", "meaningful", "meaningless", "meanings", "means", "meant", "meantime", "meanwhile", "measure", "measured", "measurement", "measurements", "measures", "measuring", "meat", "mechanic", "mechanical", "mechanics", "mechanism", "mechanisms", "media", "medical", "medicine", "medieval", "medium", "mediums", "meet", "meeting", "meetings", "meets", "megabyte", "megabytes", "melody", "melt", "member", "members", "membership", "memorable", "memories", "memory", "men", "mend", "mended", "mending", "mends", "mental", "mentality", "mentally", "mention", "mentioned", "mentioning", "mentions", "menu", "menus", "mercury", "mercy", "mere", "merely", "merge", "merged", "merges", "merging", "merit", "merits", "merry", "mess", "message", "messages", "messed", "messes", "messing", "messy", "met", "metal", "metaphor", "meter", "meters", "method", "methods", "metric", "metro", "metros", "mice", "microwave", "midday", "middle", "midnight", "might", "mighty", "migrate", "migrated", "migrates", "migrating", "migration", "mild", "mildly", "mile", "mileage", "miles", "military", "milk", "mill", "million", "millions", "mimic", "mind", "minded", "minding", "mindless", "minds", "mine", "mined", "mines", "minimal", "minimalist", "minimum", "mining", "minister", "ministers", "minor", "minorities", "minority", "mint", "minus", "minute", "minutes", "miracle", "miracles", "miraculous", "mirror", "mirrors", "misdirect", "misdirected", "misdirecting", "misdirects", "miserable", "miserably", "misery", "misfortune", "misguide", "misguided", "misguides", "misguiding", "misinterpret", "mislead", "misleading", "misleads", "misled", "misplace", "misplaced", "misplaces", "misplacing", "misprint", "misread", "misreading", "misreads", "misrepresent", "miss", "missed", "misses", "missile", "missiles", "missing", "mission", "mist", "mistake", "mistaken", "mistakenly", "mistakes", "mistaking", "mistook", "mists", "misuse", "mix", "mixed", "mixes", "mixing", "mixture", "mnemonic", "moan", "moaned", "moaning", "moans", "mob", "mobile", "mock", "mod", "mode", "model", "models", "moderate", "moderately", "moderation", "modern", "modes", "modest", "modification", "modified", "modifies", "modify", "modifying", "module", "modules", "mole", "molecular", "molecule", "molecules", "moment", "momentarily", "moments", "momentum", "monarch", "money", "monitor", "monitored", "monitoring", "monitors", "monkey", "monkeys", "monochrome", "monopoly", "monster", "monsters", "month", "monthly", "months", "mood", "moon", "moons", "moral", "morality", "morally", "morals", "more", "moreover", "morning", "mornings", "moron", "morons", "mortal", "mortality", "mortals", "most", "mostly", "mother", "mothers", "motion", "motions", "motivate", "motivated", "motivates", "motivating", "motivation", "motive", "motives", "motor", "motors", "motorway", "motorways", "motto", "mount", "mountain", "mountains", "mounted", "mounting", "mounts", "mouse", "mouth", "move", "moved", "movement", "movements", "moves", "movie", "movies", "moving", "much", "muck", "mucked", "mucking", "mucks", "mud", "muddle", "muddled", "muddles", "muddling", "mug", "mugs", "multiple", "multiples", "multiplied", "multiplies", "multiply", "multiplying", "mum", "mumble", "mummy", "mundane", "murdering", "murders", "muscle", "muscles", "museum", "museums", "music", "musical", "musician", "musicians", "must", "mutter", "muttered", "muttering", "mutters", "mutual", "mutually", "myself", "mysteries", "mysterious", "mysteriously", "mystery", "mystic", "myth", "mythical", "mythology", "myths", "nail", "nailed", "nailing", "nails", "naive", "name", "named", "nameless", "namely", "names", "naming", "narrative", "narrow", "narrower", "narrowest", "nastier", "nastiest", "nasty", "nation", "national", "nationally", "nations", "native", "natives", "natural", "naturally", "nature", "naughty", "nay", "near", "nearby", "nearer", "nearest", "nearly", "neat", "neatly", "necessarily", "necessary", "necessity", "neck", "need", "needed", "needing", "needle", "needles", "needless", "needlessly", "needs", "negate", "negative", "neglect", "neglected", "neglecting", "neglects", "negligible", "negotiable", "negotiate", "negotiated", "negotiates", "negotiating", "negotiation", "negotiations", "neither", "nerve", "nerves", "nervous", "nest", "nested", "nesting", "nests", "net", "nets", "network", "networked", "networking", "networks", "neural", "neutral", "never", "nevertheless", "new", "newcomer", "newcomers", "newer", "newest", "newly", "news", "newsletter", "newsletters", "newspaper", "newspapers", "next", "nice", "nicely", "nicer", "nicest", "nick", "nicked", "nicking", "nickname", "nicknames", "nicks", "night", "nightmare", "nights", "nil", "nine", "noble", "nobody", "node", "nodes", "noise", "noises", "noisy", "nominal", "nominally", "nominate", "nominated", "nominates", "nominating", "none", "nonetheless", "nonsense", "noon", "nor", "norm", "normal", "normality", "normally", "north", "northern", "nose", "noses", "nostalgia", "not", "notable", "notably", "notation", "note", "noted", "notes", "nothing", "notice", "noticeable", "noticeably", "noticed", "notices", "noticing", "notification", "notified", "notifies", "notify", "notifying", "noting", "notion", "notions", "notorious", "noun", "nouns", "novel", "novels", "novelty", "novice", "novices", "now", "nowadays", "nowhere", "nuclear", "nuisance", "null", "numb", "number", "numbered", "numbering", "numbers", "numbest", "numeral", "numerals", "numeric", "numerical", "numerous", "nun", "nuns", "nurse", "nurses", "nut", "nuts", "oar", "obey", "obeyed", "obeying", "obeys", "object", "objected", "objecting", "objection", "objections", "objective", "objects", "obligation", "obligatory", "oblige", "obliged", "obliges", "obliging", "obnoxious", "obscene", "obscure", "obscured", "obscures", "obscuring", "obscurity", "observation", "observations", "observe", "observed", "observer", "observers", "observes", "observing", "obsess", "obsessed", "obsesses", "obsessing", "obsession", "obsolete", "obstruct", "obstructed", "obstructing", "obstructs", "obtain", "obtainable", "obtained", "obtaining", "obtains", "obvious", "obviously", "occasion", "occasional", "occasionally", "occasions", "occupation", "occupied", "occupies", "occupy", "occupying", "occur", "occurred", "occurrence", "occurrences", "occurring", "occurs", "ocean", "odd", "oddly", "odds", "off", "offend", "offended", "offender", "offenders", "offending", "offends", "offensive", "offer", "offered", "offering", "offerings", "offers", "offhand", "office", "officer", "officers", "offices", "official", "officially", "officials", "offset", "offsets", "offsetting", "offspring", "often", "oil", "old", "older", "oldest", "omission", "omissions", "omit", "omits", "omitted", "omitting", "once", "one", "ones", "oneself", "ongoing", "onion", "only", "onto", "onus", "open", "opened", "opening", "openly", "opens", "opera", "operas", "operate", "operated", "operates", "operating", "operation", "operational", "operations", "operator", "operators", "opinion", "opinions", "opponent", "opponents", "opportunity", "oppose", "opposed", "opposes", "opposing", "opposite", "opposition", "oppress", "oppressed", "oppresses", "oppressing", "oppression", "opt", "opted", "optic", "optical", "optimal", "optimistic", "optimum", "opting", "option", "optional", "optionally", "options", "opts", "opus", "opuses", "oral", "orange", "orbit", "orbital", "orchestra", "orchestral", "order", "ordered", "ordering", "orders", "ordinary", "organ", "organic", "organs", "orient", "oriental", "orientate", "orientated", "orientates", "orientating", "orientation", "oriented", "orienting", "orients", "origin", "original", "originally", "originals", "originate", "originated", "originates", "originating", "originator", "origins", "orthodox", "other", "others", "otherwise", "ought", "our", "ours", "ourselves", "out", "outcome", "outcomes", "outcry", "outdated", "outer", "outgoing", "outline", "outlined", "outlines", "outlining", "outlook", "output", "outputs", "outrage", "outraged", "outrageous", "outrages", "outraging", "outright", "outset", "outside", "outstanding", "outweigh", "outweighs", "over", "overall", "overcame", "overcome", "overcomes", "overcoming", "overdraft", "overdue", "overflow", "overhead", "overheads", "overlap", "overload", "overloaded", "overloading", "overloads", "overlong", "overlook", "overlooked", "overlooking", "overlooks", "overly", "overnight", "overprice", "overpriced", "overprices", "overpricing", "overridden", "override", "overrides", "overriding", "overrode", "overseas", "overtime", "overtone", "overtones", "overview", "overwhelm", "overwhelmed", "overwhelming", "overwhelms", "overwriting", "overwritten", "owe", "owed", "owes", "owing", "own", "owned", "owner", "owners", "ownership", "owning", "owns", "oxygen", "ozone", "pace", "pacifier", "pack", "package", "packaged", "packages", "packaging", "packed", "packet", "packets", "packing", "packs", "pad", "padded", "padding", "pads", "page", "paged", "pages", "paging", "paid", "pain", "painful", "painfully", "painless", "pains", "paint", "painted", "painting", "paintings", "paints", "pair", "pairs", "palace", "pale", "pan", "panel", "panels", "panic", "pant", "pants", "paper", "paperback", "papers", "par", "parade", "paradise", "paradox", "paragraph", "paragraphs", "parallel", "parallels", "parameter", "parameters", "paranoia", "paranoid", "paraphrase", "pardon", "parent", "parentheses", "parenthesis", "parents", "parity", "park", "parked", "parking", "parks", "parliament", "parochial", "parody", "parrot", "parse", "parsed", "parses", "parsing", "part", "partial", "partially", "participant", "participants", "participate", "participated", "participates", "particle", "particles", "particular", "particularly", "parties", "partition", "partitioned", "partitioning", "partitions", "partly", "partner", "partners", "parts", "party", "pass", "passage", "passages", "passed", "passenger", "passengers", "passes", "passing", "passion", "passionate", "passive", "passport", "password", "passwords", "past", "paste", "pat", "patch", "patched", "patches", "patching", "patent", "path", "pathetic", "paths", "patience", "patient", "patients", "pattern", "patterns", "pause", "paused", "pauses", "pausing", "pavement", "pay", "payed", "paying", "payment", "payments", "pays", "peace", "peaceful", "peak", "peaks", "peanut", "peanuts", "peasant", "peasants", "peculiar", "pedal", "pedant", "pedantic", "pedantry", "pedants", "pedestrian", "pedestrians", "peer", "peers", "pen", "penalties", "penalty", "pence", "pencil", "pended", "pending", "pends", "penguin", "pennies", "penny", "pens", "people", "peoples", "per", "perceive", "perceived", "perceives", "perceiving", "percent", "percentage", "percents", "perception", "perfect", "perfection", "perfectly", "perform", "performance", "performances", "performed", "performing", "performs", "perhaps", "period", "periodic", "periodically", "periods", "peripheral", "peripherals", "permanent", "permanently", "permissible", "permission", "permit", "permits", "permitted", "permitting", "perpetual", "persecute", "persecuted", "persecutes", "persecuting", "persist", "persistent", "person", "personal", "personality", "personally", "personnel", "persons", "perspective", "persuade", "persuaded", "persuades", "persuading", "persuasion", "perverse", "pet", "petrol", "petty", "pharmacies", "pharmacy", "phase", "phased", "phases", "phasing", "phenomena", "phenomenon", "phenomenons", "philosopher", "philosophers", "philosophies", "philosophy", "phoenix", "phone", "phoned", "phones", "phoning", "photo", "photocopy", "photograph", "photographic", "photographs", "photos", "phrase", "phrased", "phrases", "phrasing", "physic", "physical", "physically", "physicist", "physicists", "physics", "physiology", "piano", "pick", "picked", "picking", "picks", "picture", "pictures", "pie", "piece", "pieces", "pig", "pigeon", "pigs", "pile", "piles", "pill", "pills", "pilot", "pin", "pinch", "pinched", "pinches", "pinching", "pink", "pins", "pint", "pints", "pipe", "pipeline", "pipes", "pit", "pitch", "pitfall", "pitfalls", "pity", "pizza", "pizzas", "place", "placed", "places", "placing", "plague", "plagued", "plagues", "plaguing", "plain", "plainly", "plan", "plane", "planes", "planet", "planetary", "planets", "planned", "planning", "plans", "plant", "planted", "planting", "plants", "plaster", "plastered", "plastering", "plasters", "plastic", "plate", "plates", "platform", "plausible", "play", "played", "player", "players", "playground", "playing", "plays", "plea", "pleasant", "pleasantly", "please", "pleased", "pleases", "pleasing", "pleasure", "plenty", "plot", "plots", "plotted", "plotter", "plotting", "ploy", "plug", "plugged", "plugging", "plugs", "plural", "plus", "pocket", "pockets", "poem", "poems", "poet", "poetic", "poetry", "poets", "point", "pointed", "pointer", "pointers", "pointing", "pointless", "points", "poison", "poisoned", "poisoning", "poisons", "poke", "polar", "pole", "police", "policeman", "policies", "policy", "polish", "polished", "polishes", "polishing", "polite", "politeness", "political", "politically", "politician", "politicians", "politics", "poll", "polls", "pollution", "polynomial", "pompous", "pool", "poor", "poorer", "poorest", "poorly", "pop", "pope", "popped", "popping", "pops", "populace", "popular", "popularity", "populate", "populated", "populates", "populating", "population", "populations", "pork", "pornography", "port", "portability", "portable", "ported", "porter", "porters", "porting", "portion", "portions", "portray", "portrayed", "portraying", "portrays", "ports", "pose", "posed", "poses", "posing", "position", "positioned", "positioning", "positions", "positive", "positively", "possess", "possessed", "possesses", "possessing", "possession", "possibility", "possible", "possibly", "post", "postage", "postal", "postcard", "posted", "poster", "posters", "posting", "postmaster", "postpone", "postponed", "postpones", "postponing", "posts", "postscript", "postulate", "pot", "potato", "potatoes", "potential", "potentially", "pound", "pounds", "pour", "poured", "pouring", "pours", "poverty", "powder", "power", "powered", "powerful", "powering", "powers", "practicable", "practical", "practically", "practicals", "practice", "practices", "pragmatic", "praise", "pray", "prayed", "prayer", "prayers", "praying", "prays", "preach", "preached", "preaches", "preaching", "precaution", "precautions", "precede", "preceded", "precedence", "precedent", "precedes", "preceding", "precious", "precise", "precisely", "precision", "predecessor", "predecessors", "predict", "predictable", "predicted", "predicting", "prediction", "predictions", "predicts", "preface", "prefer", "preferable", "preferably", "preference", "preferences", "preferred", "preferring", "prefers", "prefix", "prefixed", "prefixes", "prefixing", "pregnancy", "pregnant", "prejudice", "prejudiced", "prejudices", "prejudicing", "preliminary", "premature", "prematurely", "premise", "premises", "premium", "preparation", "prepare", "prepared", "prepares", "preparing", "prerequisite", "prescribe", "prescribed", "prescribes", "prescribing", "prescription", "presence", "present", "presentation", "presented", "presenting", "presently", "presents", "preserve", "preserved", "preserves", "preserving", "president", "press", "pressed", "presses", "pressing", "pressure", "pressures", "presumably", "presume", "presumed", "presumes", "presuming", "pretend", "pretended", "pretending", "pretends", "pretentious", "pretty", "prevail", "prevalent", "prevent", "prevented", "preventing", "prevention", "prevents", "preview", "previewer", "previous", "previously", "price", "priced", "prices", "pricing", "pride", "priest", "priests", "primarily", "primary", "prime", "primes", "primitive", "primitives", "prince", "principal", "principally", "principle", "principles", "print", "printed", "printer", "printers", "printing", "printout", "printouts", "prints", "prior", "priorities", "priority", "prison", "prisoner", "prisoners", "privacy", "private", "privately", "privilege", "privileged", "privileges", "privileging", "prize", "prizes", "pro", "probability", "probable", "probably", "problem", "problems", "procedure", "procedures", "proceed", "proceeded", "proceeding", "proceedings", "proceeds", "process", "processed", "processes", "processing", "processor", "processors", "proclaim", "produce", "produced", "producer", "producers", "produces", "producing", "product", "production", "productive", "productivity", "products", "profession", "professional", "professor", "profile", "profiles", "profit", "profitable", "profits", "profound", "program", "programmable", "programmed", "programmer", "programmers", "programming", "programs", "progress", "progressed", "progresses", "progressing", "prohibit", "prohibited", "prohibiting", "prohibits", "project", "projected", "projecting", "projection", "projects", "prolong", "prolonged", "prolonging", "prolongs", "prominent", "promise", "promised", "promises", "promising", "promote", "promoted", "promotes", "promoting", "promotion", "prompt", "prompted", "prompting", "promptly", "prompts", "prone", "pronoun", "pronounce", "pronounced", "pronounces", "pronouncing", "proof", "proofs", "propaganda", "proper", "properly", "properties", "property", "prophet", "proportion", "proportional", "proportions", "proposal", "proposals", "propose", "proposed", "proposes", "proposing", "proposition", "proprietary", "prose", "prosecute", "prosecuted", "prosecutes", "prosecuting", "prosecution", "prospect", "prospective", "prospects", "prostitute", "prostitutes", "protect", "protected", "protecting", "protection", "protects", "protein", "protest", "protocol", "protocols", "prototype", "proud", "prove", "proved", "proven", "proves", "provide", "provided", "provides", "providing", "proving", "provision", "provisional", "provisions", "provocative", "provoke", "provoked", "provokes", "provoking", "proximity", "pseudo", "psychologist", "psychology", "pub", "public", "publication", "publications", "publicity", "publicly", "publish", "published", "publisher", "publishers", "publishes", "publishing", "pudding", "pull", "pulled", "pulling", "pulls", "pulp", "pulse", "pulses", "pump", "pumped", "pumping", "pumps", "pun", "punch", "punched", "punches", "punching", "punctuation", "puncture", "punish", "punished", "punishes", "punishing", "punishment", "puns", "punt", "punts", "pupil", "pupils", "purchase", "purchased", "purchases", "purchasing", "pure", "purely", "purge", "purity", "purple", "purpose", "purposes", "pursue", "pursued", "pursues", "pursuing", "pursuit", "push", "pushed", "pushes", "pushing", "put", "puts", "putt", "putted", "putting", "putts", "puzzle", "puzzled", "puzzles", "puzzling", "python", "qualified", "qualifier", "qualifiers", "qualifies", "qualify", "qualifying", "qualities", "quality", "quantities", "quantity", "quantum", "quarter", "quarters", "queen", "queens", "queries", "query", "quest", "question", "questionable", "questioned", "questioning", "questions", "queue", "queued", "queues", "queuing", "quibble", "quick", "quicker", "quickest", "quickly", "quiet", "quieter", "quietest", "quietly", "quit", "quite", "quits", "quitting", "quiz", "quota", "quotas", "quotation", "quotations", "quote", "quoted", "quotes", "quoting", "rabbit", "rabbits", "rabid", "race", "raced", "races", "racial", "racing", "racism", "racist", "rack", "racket", "racks", "radar", "radiation", "radical", "radically", "radio", "radios", "radius", "rag", "rage", "raid", "raids", "rail", "railroad", "rails", "railway", "rain", "rainbow", "rained", "raining", "rains", "raise", "raised", "raises", "raising", "ram", "rampant", "ran", "random", "randomly", "rang", "range", "ranged", "ranges", "ranging", "rank", "ranks", "rant", "ranted", "ranting", "rants", "rapid", "rapidly", "rare", "rarely", "rarer", "rarest", "rash", "rat", "rate", "rated", "rates", "rather", "rating", "ratio", "rational", "rationale", "rationally", "ratios", "rats", "rattle", "rattled", "rattles", "rattling", "rave", "raved", "raves", "raving", "raw", "ray", "razor", "reach", "reached", "reaches", "reaching", "react", "reacted", "reacting", "reaction", "reactionary", "reactions", "reactor", "reacts", "read", "readable", "reader", "readers", "readership", "readily", "reading", "readings", "reads", "ready", "real", "realistic", "reality", "really", "realm", "realms", "rear", "rearrange", "rearranged", "rearranges", "rearranging", "reason", "reasonable", "reasonably", "reasoned", "reasoning", "reasons", "reassure", "reassured", "reassures", "reassuring", "rebuild", "rebuilding", "rebuilds", "rebuilt", "recall", "recalled", "recalling", "recalls", "receipt", "receive", "received", "receiver", "receives", "receiving", "recent", "recently", "reception", "recipe", "recipes", "recipient", "recipients", "reckless", "reckon", "reckoned", "reckoning", "reckons", "reclaim", "recognition", "recollection", "recommend", "recommended", "recommending", "recommends", "reconcile", "reconsider", "record", "recorded", "recorder", "recording", "recordings", "records", "recover", "recovered", "recovering", "recovers", "recovery", "recreational", "recruit", "recruited", "recruiting", "recruitment", "recruits", "rectangle", "rectangular", "rectified", "rectifies", "rectify", "rectifying", "recursion", "recursive", "recycle", "recycled", "recycles", "recycling", "red", "redefine", "redefined", "redefines", "redefining", "redirect", "reduce", "reduced", "reduces", "reducing", "reduction", "reductions", "redundancy", "redundant", "refer", "reference", "referenced", "references", "referencing", "referendum", "referred", "referring", "refers", "refine", "refined", "refines", "refining", "reflect", "reflected", "reflecting", "reflection", "reflects", "reflex", "reform", "reformat", "reformed", "reforming", "reforms", "refrain", "refresh", "refreshed", "refreshes", "refreshing", "refund", "refusal", "refuse", "refused", "refuses", "refusing", "refute", "regain", "regard", "regarded", "regarding", "regardless", "regards", "regime", "region", "regional", "regions", "register", "registered", "registering", "registers", "registration", "regret", "regrets", "regrettably", "regretted", "regretting", "regular", "regularly", "regulation", "regulations", "reign", "reinstate", "reinstated", "reinstates", "reinstating", "reiterate", "reject", "rejected", "rejecting", "rejection", "rejects", "relate", "related", "relates", "relating", "relation", "relations", "relationship", "relative", "relatively", "relatives", "relativity", "relax", "relaxed", "relaxes", "relaxing", "relay", "release", "released", "releases", "releasing", "relevance", "relevant", "reliability", "reliable", "reliably", "relied", "relief", "relies", "relieve", "relieved", "relieves", "relieving", "religion", "religions", "religious", "relocation", "reluctance", "reluctant", "reluctantly", "rely", "relying", "remain", "remainder", "remained", "remaining", "remains", "remark", "remarkable", "remarkably", "remarked", "remarking", "remarks", "remedy", "remember", "remembered", "remembering", "remembers", "remind", "reminded", "reminder", "reminding", "reminds", "reminiscent", "remote", "remotely", "removal", "remove", "removed", "removes", "removing", "rename", "renamed", "renames", "renaming", "rend", "render", "rendered", "rendering", "renders", "rending", "rendition", "rends", "renew", "renewed", "renewing", "renews", "rent", "repair", "repaired", "repairing", "repairs", "repeat", "repeatable", "repeated", "repeatedly", "repeating", "repeats", "repent", "repertoire", "repetition", "repetitive", "rephrase", "replace", "replaced", "replacement", "replacements", "replaces", "replacing", "replied", "replies", "reply", "replying", "report", "reported", "reporter", "reporting", "reports", "represent", "represented", "representing", "represents", "reproduce", "reproduced", "reproduces", "reproducing", "reproduction", "repulsive", "reputation", "request", "requested", "requesting", "requests", "require", "required", "requirement", "requirements", "requires", "requiring", "requisite", "reread", "rereading", "rereads", "rescue", "research", "researcher", "researchers", "resemblance", "resemble", "resembled", "resembles", "resembling", "resent", "reservation", "reservations", "reserve", "reserved", "reserves", "reserving", "reset", "resets", "resetting", "reside", "residence", "resident", "residents", "resides", "resign", "resignation", "resigned", "resigning", "resigns", "resist", "resistance", "resolution", "resolve", "resolved", "resolves", "resolving", "resort", "resorted", "resorting", "resorts", "resource", "resources", "respect", "respectable", "respected", "respecting", "respective", "respectively", "respects", "respond", "responded", "responding", "responds", "response", "responses", "responsible", "rest", "restart", "restarted", "restarting", "restarts", "restaurant", "restaurants", "rested", "resting", "restore", "restored", "restores", "restoring", "restrain", "restrained", "restraining", "restrains", "restrict", "restricted", "restricting", "restriction", "restrictions", "restrictive", "restricts", "rests", "result", "resulted", "resulting", "results", "resume", "resumed", "resumes", "resuming", "resurrection", "retail", "retain", "retained", "retaining", "retains", "retire", "retired", "retirement", "retires", "retiring", "retract", "retrieval", "retrieve", "retrieved", "retrieves", "retrieving", "return", "returned", "returning", "returns", "reuse", "reveal", "revealed", "revealing", "reveals", "revelation", "revenge", "revenue", "reverse", "reversed", "reverses", "reversing", "revert", "review", "reviewed", "reviewing", "reviews", "revise", "revised", "revises", "revising", "revision", "revolt", "revolted", "revolting", "revolts", "revolution", "reward", "rewards", "rewrite", "rewrites", "rewriting", "rewritten", "rewrote", "rhetorical", "rhyme", "rhythm", "ribbon", "rice", "rich", "richer", "richest", "rid", "ridden", "ridding", "ride", "rides", "ridiculous", "ridiculously", "riding", "rids", "right", "rightly", "rights", "rigid", "rigorous", "ring", "ringed", "ringing", "rings", "riot", "rip", "ripped", "ripping", "rips", "rise", "risen", "rises", "rising", "risk", "risked", "risking", "risks", "risky", "ritual", "rituals", "rival", "rivals", "river", "rivers", "road", "roads", "robot", "robots", "robust", "rock", "rocket", "rocks", "rod", "rode", "role", "roles", "roll", "rolled", "rolling", "rolls", "roman", "romance", "romantic", "roof", "room", "rooms", "root", "roots", "rope", "rose", "rot", "rotate", "rotated", "rotates", "rotating", "rotation", "rotten", "rough", "roughly", "round", "roundabout", "rounded", "rounding", "rounds", "rout", "route", "routed", "routes", "routine", "routinely", "routines", "routing", "routs", "row", "rows", "royal", "royalties", "rub", "rubber", "rubbish", "rude", "ruin", "ruined", "ruining", "ruins", "rule", "ruled", "ruler", "rulers", "rules", "ruling", "run", "rung", "running", "runs", "rural", "rush", "rushed", "rushes", "rushing", "rusty", "sabotage", "sack", "sacked", "sacking", "sacks", "sacred", "sacrifice", "sacrificed", "sacrifices", "sacrificing", "sad", "sadden", "saddened", "saddening", "saddens", "sadly", "safe", "safeguard", "safeguards", "safely", "safer", "safest", "safety", "saga", "said", "sail", "sailed", "sailing", "sails", "saint", "sake", "salaries", "salary", "sale", "sales", "salesman", "salt", "salvation", "same", "sample", "sampled", "samples", "sampling", "sand", "sandwich", "sandwiches", "sane", "sang", "sanity", "sank", "sarcasm", "sarcastic", "sat", "satellite", "satellites", "satire", "satisfaction", "satisfactory", "satisfied", "satisfies", "satisfy", "satisfying", "sauce", "save", "saved", "saves", "saving", "savings", "saw", "say", "saying", "says", "scale", "scaled", "scales", "scaling", "scan", "scandal", "scanned", "scanner", "scanning", "scans", "scarce", "scarcely", "scare", "scared", "scares", "scarf", "scaring", "scarlet", "scatter", "scattered", "scattering", "scatters", "scenario", "scenarios", "scene", "scenery", "scenes", "schedule", "scheduled", "scheduler", "schedules", "scheduling", "scheme", "schemes", "scholar", "scholars", "school", "schools", "science", "sciences", "scientific", "scientist", "scientists", "scope", "score", "scored", "scores", "scoring", "scotch", "scrap", "scrapped", "scrapping", "scraps", "scratch", "scratched", "scratches", "scratching", "scream", "screamed", "screaming", "screams", "screen", "screens", "screw", "screwed", "screwing", "screws", "script", "scripts", "scroll", "scrolled", "scrolling", "scrolls", "scum", "sea", "seal", "sealed", "sealing", "seals", "search", "searched", "searches", "searching", "season", "seat", "seats", "second", "secondary", "seconded", "seconding", "secondly", "seconds", "secret", "secretaries", "secretary", "secretly", "secrets", "sect", "section", "sections", "sector", "sects", "secular", "secure", "security", "see", "seed", "seeing", "seek", "seeking", "seeks", "seem", "seemed", "seeming", "seemingly", "seems", "seen", "sees", "segment", "segments", "seldom", "select", "selected", "selecting", "selection", "selective", "selectively", "selects", "self", "selfish", "sell", "selling", "sells", "semantic", "semantics", "seminar", "seminars", "send", "sender", "sending", "sends", "senior", "sensation", "sense", "senses", "sensible", "sensibly", "sensitive", "sensitivity", "sent", "sentence", "sentenced", "sentences", "sentencing", "sentient", "sentiment", "sentimental", "sentiments", "separate", "separated", "separately", "separates", "separating", "separation", "separator", "separators", "sequel", "sequence", "sequences", "sequential", "serial", "series", "serious", "seriously", "seriousness", "sermon", "servant", "servants", "serve", "served", "server", "servers", "serves", "service", "services", "serving", "session", "sessions", "set", "sets", "setting", "settings", "settle", "settled", "settles", "settling", "seven", "seventh", "several", "severe", "severely", "severity", "sexist", "sexuality", "shade", "shades", "shadow", "shake", "shaken", "shakes", "shaking", "shaky", "shall", "shallow", "shame", "shape", "shaped", "shapes", "shaping", "share", "shared", "shareholder", "shareholders", "shares", "sharing", "sharp", "sharply", "she", "shed", "shedding", "sheds", "sheep", "sheer", "sheet", "sheets", "shelf", "shell", "shells", "shelter", "shelve", "shelves", "shift", "shifted", "shifting", "shifts", "shine", "shined", "shines", "shining", "shiny", "ship", "shipped", "shipping", "ships", "shirt", "shock", "shocked", "shocking", "shocks", "shoe", "shoes", "shone", "shook", "shoot", "shooting", "shoots", "shop", "shopped", "shopping", "shops", "short", "shortage", "shorten", "shortened", "shortening", "shortens", "shorter", "shortest", "shorthand", "shortly", "shorts", "shot", "shots", "should", "shoulder", "shoulders", "shout", "shouted", "shouting", "shouts", "shove", "show", "showed", "shower", "showers", "showing", "shown", "shows", "shut", "shutdown", "shuts", "shutting", "shy", "sic", "sick", "sicken", "sickened", "sickening", "sickens", "side", "sided", "sides", "sideways", "siding", "sigh", "sight", "sighted", "sighting", "sights", "sigma", "sign", "signal", "signals", "signature", "signatures", "signed", "significance", "significant", "signing", "signs", "silence", "silent", "silicon", "sillier", "silliest", "silly", "silver", "similar", "similarities", "similarity", "similarly", "simple", "simpler", "simplest", "simplicity", "simplified", "simplifies", "simplify", "simplifying", "simplistic", "simply", "simulate", "simulated", "simulates", "simulating", "simulation", "simultaneous", "sin", "since", "sincere", "sincerely", "sine", "sinful", "sing", "singer", "singers", "singing", "single", "singles", "sings", "singular", "singularly", "sinister", "sink", "sinking", "sinks", "sins", "sir", "sister", "sit", "site", "sites", "sits", "sitting", "situate", "situated", "situates", "situating", "situation", "situations", "six", "sixteen", "sixth", "sixties", "sixty", "size", "sized", "sizes", "sizing", "skeleton", "sketch", "sketches", "skill", "skilled", "skills", "skin", "skip", "skipped", "skipping", "skips", "skirt", "skull", "sky", "slag", "slang", "slash", "slave", "slaves", "sleep", "sleeping", "sleeps", "slept", "slice", "sliced", "slices", "slicing", "slid", "slide", "slides", "sliding", "slight", "slighter", "slightest", "slightly", "slim", "slip", "slipped", "slippery", "slipping", "slips", "slogan", "slope", "sloppy", "slot", "slots", "slow", "slowed", "slower", "slowest", "slowing", "slowly", "slows", "small", "smaller", "smallest", "smallish", "smart", "smash", "smashed", "smashes", "smashing", "smell", "smells", "smelly", "smile", "smiled", "smiles", "smiling", "smith", "smoke", "smoked", "smoker", "smokers", "smokes", "smoking", "smooth", "smoothly", "smug", "snack", "snag", "snail", "sneak", "sneaked", "sneaking", "sneaks", "sneaky", "sniff", "snobbery", "snow", "soap", "sober", "social", "socialism", "socialist", "socially", "societies", "society", "sock", "socket", "sockets", "socks", "sod", "soft", "software", "soil", "solar", "sold", "soldier", "soldiers", "sole", "solely", "soles", "solicitor", "solicitors", "solid", "solo", "solution", "solutions", "solve", "solved", "solves", "solving", "some", "somebody", "somehow", "someone", "someplace", "something", "sometime", "sometimes", "somewhat", "somewhere", "son", "song", "songs", "sons", "soon", "sooner", "soonest", "sophisticate", "sordid", "sore", "sorry", "sort", "sorted", "sorting", "sorts", "sought", "soul", "souls", "sound", "sounded", "sounding", "sounds", "soundtrack", "soup", "source", "sources", "south", "southern", "space", "spaced", "spaces", "spacing", "span", "spare", "spares", "spatial", "speak", "speaker", "speakers", "speaking", "speaks", "special", "specialist", "specially", "species", "specific", "specifically", "specified", "specifies", "specify", "specifying", "specimen", "spectacular", "spectrum", "speculate", "speculation", "sped", "speech", "speeches", "speed", "speeding", "speeds", "spell", "spelling", "spellings", "spells", "spend", "spending", "spends", "spent", "sphere", "spies", "spigot", "spike", "spill", "spin", "spiral", "spirit", "spirits", "spiritual", "spit", "spite", "spits", "spitted", "spitting", "splendid", "split", "splits", "splitting", "spoil", "spoiling", "spoils", "spoke", "spoken", "spokesman", "sponsor", "sponsored", "sponsoring", "sponsors", "spontaneous", "spoof", "spool", "sport", "sports", "spot", "spots", "spotted", "spotting", "spout", "sprang", "spray", "spread", "spreading", "spreads", "spring", "springing", "springs", "sprung", "spur", "spurious", "spy", "squad", "square", "squared", "squares", "squaring", "squash", "squashed", "squashes", "squashing", "squeeze", "squeezed", "squeezes", "squeezing", "stability", "stable", "stack", "stacks", "staff", "stage", "stages", "stagger", "staggered", "staggering", "staggers", "stair", "staircase", "stairs", "stake", "stale", "stall", "stamp", "stamped", "stamping", "stamps", "stance", "stand", "standard", "standards", "standing", "standpoint", "stands", "star", "stare", "stared", "stares", "staring", "stark", "starred", "starring", "stars", "start", "started", "starter", "starters", "starting", "startle", "startled", "startles", "startling", "starts", "starve", "starved", "starves", "starving", "state", "stated", "statement", "statements", "states", "static", "stating", "station", "stationary", "stations", "statistic", "statistical", "statistics", "status", "stay", "stayed", "staying", "stays", "steadily", "steady", "steal", "stealing", "steals", "steam", "steel", "steep", "steer", "steered", "steering", "steers", "stem", "stems", "step", "stepped", "stepping", "steps", "stereo", "stereotype", "stereotypes", "sterile", "sterling", "stick", "sticking", "sticks", "sticky", "stiff", "still", "stimulate", "stimulated", "stimulates", "stimulating", "stimulation", "stir", "stirred", "stirring", "stirs", "stock", "stocks", "stole", "stolen", "stomach", "stone", "stones", "stood", "stop", "stopped", "stopping", "stops", "storage", "store", "stored", "stores", "stories", "storing", "storm", "storms", "story", "straight", "strain", "strains", "strange", "strangely", "stranger", "strangest", "strategic", "strategies", "strategy", "straw", "stray", "stream", "streams", "street", "streets", "strength", "strengthen", "stress", "stressed", "stresses", "stressing", "stretch", "stretched", "stretches", "stretching", "strict", "strictly", "strike", "strikes", "striking", "string", "stringent", "strings", "strip", "stripped", "stripping", "strips", "strive", "stroke", "strong", "stronger", "strongest", "strongly", "struck", "structural", "structure", "structured", "structures", "structuring", "struggle", "struggled", "struggles", "struggling", "stuck", "student", "students", "studied", "studies", "studio", "study", "studying", "stuff", "stuffed", "stuffing", "stuffs", "stumble", "stumbled", "stumbles", "stumbling", "stun", "stunned", "stunning", "stuns", "stunt", "stupid", "stupidity", "style", "styles", "subject", "subjected", "subjecting", "subjective", "subjects", "submission", "submit", "submits", "submitted", "submitting", "subroutine", "subroutines", "subscribe", "subscription", "subsequent", "subsequently", "subset", "subsidiary", "substance", "substances", "substantial", "substitute", "substituted", "substitutes", "substituting", "substitution", "subtle", "subtleties", "subtlety", "subtly", "subway", "subways", "succeed", "succeeded", "succeeding", "succeeds", "success", "successful", "successfully", "succession", "successive", "successor", "such", "sudden", "suddenly", "sue", "sued", "sues", "suffer", "suffered", "sufferer", "sufferers", "suffering", "suffers", "suffice", "sufficient", "sufficiently", "suffix", "sugar", "suggest", "suggested", "suggesting", "suggestion", "suggestions", "suggests", "suing", "suit", "suitability", "suitable", "suitably", "suite", "suited", "suiting", "suits", "sum", "summaries", "summary", "summed", "summer", "summing", "sums", "sun", "sundry", "sung", "sunk", "sunlight", "sunny", "sunrise", "sunshine", "super", "superb", "superficial", "superfluous", "superior", "superiority", "supermarket", "supernatural", "supervise", "supervised", "supervises", "supervising", "supervision", "supervisions", "supervisor", "supervisors", "supplement", "supplied", "supplier", "suppliers", "supplies", "supply", "supplying", "support", "supported", "supporter", "supporters", "supporting", "supports", "suppose", "supposed", "supposedly", "supposes", "supposing", "suppress", "suppressed", "suppresses", "suppressing", "suppression", "supreme", "sure", "surely", "surface", "surfaces", "surgery", "surname", "surplus", "surprise", "surprised", "surprises", "surprising", "surprisingly", "surround", "surrounded", "surrounding", "surroundings", "surrounds", "survey", "surveys", "survival", "survive", "survived", "survives", "surviving", "susceptible", "suspect", "suspected", "suspecting", "suspects", "suspend", "suspended", "suspending", "suspends", "suspension", "suspicion", "suspicious", "suspiciously", "sustain", "sustained", "sustaining", "sustains", "swallow", "swallowed", "swallowing", "swallows", "swam", "swamp", "swamped", "swamping", "swamps", "swap", "swapped", "swapping", "swaps", "swear", "swearing", "swears", "sweat", "sweating", "sweats", "sweep", "sweeping", "sweeps", "sweet", "swept", "swim", "swimming", "swims", "swing", "switch", "switched", "switches", "switching", "sword", "swore", "sworn", "swum", "symbol", "symbolic", "symbols", "symmetric", "symmetry", "sympathetic", "sympathies", "sympathy", "symphonies", "symphony", "symptom", "symptoms", "syndicate", "syndrome", "synonym", "synonymous", "synonyms", "syntactic", "syntax", "synthesis", "synthesizer", "system", "systematic", "systems", "tab", "table", "tables", "tabs", "tack", "tacked", "tacking", "tackle", "tackled", "tackles", "tackling", "tacks", "tactic", "tactical", "tactics", "tactless", "tag", "tail", "tailor", "tailored", "tailoring", "tailors", "tails", "take", "taken", "taker", "takers", "takes", "taking", "tale", "talent", "talented", "talents", "tales", "talk", "talked", "talking", "talks", "tall", "tame", "tangent", "tank", "tanks", "tap", "tape", "tapes", "target", "targets", "task", "tasks", "taste", "tasted", "tasteless", "tastes", "tasting", "taught", "tax", "taxation", "taxes", "taxi", "taxpayer", "taxpayers", "tea", "teach", "teacher", "teachers", "teaches", "teaching", "team", "teams", "teapot", "tear", "teared", "tearing", "tears", "technical", "technically", "technique", "techniques", "technology", "tedious", "teenage", "teenager", "teenagers", "teeth", "telephone", "telephones", "telescope", "television", "tell", "telling", "tells", "temper", "temperature", "temperatures", "temple", "temporarily", "temporary", "tempt", "temptation", "tempted", "tempting", "tempts", "ten", "tend", "tended", "tendencies", "tendency", "tender", "tending", "tends", "tennis", "tens", "tense", "tension", "tentative", "tentatively", "tenth", "term", "termed", "terminal", "terminally", "terminals", "terminate", "terminated", "terminates", "terminating", "termination", "terminator", "terming", "terminology", "terms", "terrible", "terribly", "terrified", "terrifies", "terrify", "terrifying", "territory", "terror", "terrorism", "terrorist", "terrorists", "terse", "test", "tested", "testing", "tests", "text", "textbook", "textbooks", "texts", "textual", "than", "thank", "thanked", "thankful", "thankfully", "thanking", "thanks", "that", "the", "thee", "theft", "their", "theirs", "them", "theme", "themes", "themselves", "then", "theological", "theology", "theorem", "theorems", "theoretical", "theories", "theory", "therapy", "there", "thereabouts", "thereafter", "thereby", "therefore", "therein", "thereof", "these", "theses", "thesis", "they", "thick", "thickness", "thief", "thieve", "thieves", "thin", "thing", "things", "think", "thinking", "thinks", "third", "thirst", "thirty", "this", "thorough", "thoroughfare", "thoroughly", "those", "thou", "though", "thought", "thoughts", "thous", "thousand", "thousands", "thread", "threat", "threaten", "threatened", "threatening", "threatens", "threats", "three", "threshold", "threw", "throat", "throats", "through", "throughout", "throughput", "throw", "throwing", "thrown", "throws", "thrust", "thrusting", "thrusts", "thumb", "thus", "thy", "tick", "ticket", "tickets", "tidied", "tidies", "tidy", "tidying", "tie", "tied", "ties", "tiger", "tight", "tightly", "tile", "tiles", "till", "time", "timed", "timer", "times", "timescale", "timetable", "timing", "tin", "tins", "tiny", "tip", "tips", "tire", "tired", "tires", "tiresome", "tiring", "title", "titles", "toad", "toast", "tobacco", "today", "toe", "toes", "together", "toggle", "toilet", "toilets", "token", "tokens", "told", "tolerance", "tolerant", "tolerate", "tolerated", "tolerates", "tolerating", "toll", "tomato", "tomatoes", "tome", "tomorrow", "ton", "tone", "tones", "tongue", "tonight", "tons", "too", "took", "tool", "tools", "tooth", "top", "topic", "topical", "topics", "tops", "tore", "torn", "torture", "toss", "total", "totally", "touch", "touched", "touches", "touching", "tough", "tour", "tourist", "tourists", "toward", "towards", "tower", "towers", "town", "towns", "toy", "toys", "trace", "traced", "traces", "tracing", "track", "tracked", "tracking", "tracks", "trade", "traded", "trades", "trading", "tradition", "traditional", "traditions", "traffic", "tragedy", "tragic", "trail", "trailed", "trailing", "trails", "train", "trained", "training", "trains", "transaction", "transactions", "transcript", "transfer", "transferred", "transferring", "transfers", "transform", "transformed", "transforming", "transforms", "transient", "transit", "transition", "translate", "translated", "translates", "translating", "translation", "translations", "translator", "transmission", "transmit", "transmits", "transmitted", "transmitter", "transmitters", "transmitting", "transparent", "transport", "transported", "transporting", "transports", "trap", "trapped", "trapping", "traps", "trash", "trashcan", "travel", "travels", "tray", "tread", "treasure", "treat", "treated", "treating", "treatment", "treats", "treaty", "tree", "trees", "trek", "tremendous", "tremendously", "trend", "trends", "trendy", "trial", "trials", "triangle", "triangles", "tribe", "tribes", "trick", "tricks", "tricky", "tried", "tries", "trifle", "trigger", "triggered", "triggering", "triggers", "trilogy", "trinity", "trip", "triple", "tripos", "trips", "triumph", "trivia", "trivial", "trivially", "trolley", "troop", "troops", "trouble", "troubles", "trouser", "trousers", "truck", "trucks", "true", "truly", "trumpet", "truncate", "truncated", "truncates", "truncating", "trunk", "trunks", "trust", "trusted", "trusting", "trusts", "trusty", "truth", "truths", "try", "trying", "tube", "tubes", "tune", "tuned", "tunes", "tuning", "tunnel", "tunnels", "turn", "turned", "turning", "turns", "turntable", "tutor", "tutorial", "twelve", "twentieth", "twenty", "twice", "twin", "twins", "twist", "twisted", "twisting", "twists", "two", "tying", "type", "typed", "types", "typeset", "typesets", "typesetting", "typewriter", "typical", "typically", "typing", "ugh", "ugly", "ultimate", "ultimately", "umbrella", "unable", "unacceptable", "unaffected", "unambiguous", "unattended", "unavailable", "unavoidable", "unaware", "unbalanced", "unbearable", "unbelievable", "unbelievably", "unbiased", "uncertain", "uncertainty", "unchanged", "uncle", "unclear", "uncommon", "unconnected", "unconscious", "unconvincing", "undefined", "under", "undergo", "undergoes", "undergoing", "undergone", "underground", "undergrounds", "underlain", "underlay", "underlie", "underlies", "underline", "underlined", "underlines", "underlining", "underlying", "underneath", "understand", "understands", "understood", "undertake", "undertaken", "undertakes", "undertaking", "undertook", "underwent", "undesirable", "undid", "undo", "undocumented", "undoes", "undoing", "undone", "undoubtedly", "unduly", "uneasy", "unemployed", "unemployment", "unexpected", "unexpectedly", "unexplained", "unfair", "unfamiliar", "unfinished", "unfortunate", "unfounded", "unfriendly", "unhappy", "unhealthy", "unhelpful", "unified", "unifies", "uniform", "uniformly", "unify", "unifying", "unimportant", "union", "unions", "unique", "uniquely", "unit", "unite", "united", "unites", "uniting", "units", "unity", "universal", "universally", "universe", "universities", "university", "unjustified", "unknown", "unless", "unlike", "unlikely", "unlimited", "unload", "unlock", "unlocked", "unlocking", "unlocks", "unlucky", "unnatural", "unnecessary", "unobtainable", "unofficial", "unpleasant", "unpopular", "unread", "unreadable", "unrealistic", "unreasonable", "unrelated", "unreliable", "unsafe", "unseen", "unset", "unsolicited", "unsound", "unspecified", "unstable", "unsuccessful", "unsuitable", "unsupported", "unsure", "unsuspecting", "untidy", "until", "unto", "untrue", "unusable", "unused", "unusual", "unusually", "unwanted", "unwelcome", "unwilling", "unwise", "unworkable", "upbringing", "update", "updated", "updates", "updating", "upgrade", "upgraded", "upgrades", "upgrading", "upon", "upper", "upright", "ups", "upset", "upsets", "upsetting", "upside", "upstairs", "upward", "upwards", "urban", "urge", "urged", "urgency", "urgent", "urgently", "urges", "urging", "usable", "usage", "use", "used", "useful", "usefully", "usefulness", "useless", "user", "users", "uses", "using", "usual", "usually", "utilities", "utility", "utter", "utterly", "vacancies", "vacancy", "vacation", "vacations", "vacuum", "vague", "vaguely", "vain", "valid", "validity", "valley", "valuable", "value", "valued", "values", "valuing", "valve", "valves", "van", "vandalism", "vanish", "vanished", "vanishes", "vanishing", "vans", "variable", "variables", "variance", "variant", "variants", "variation", "variations", "varied", "varies", "varieties", "variety", "various", "vary", "varying", "vast", "vastly", "vat", "vector", "vectors", "vegetable", "vegetables", "vegetarian", "vehicle", "vehicles", "vein", "velocity", "vend", "vended", "vending", "vendor", "vends", "venture", "venue", "venues", "verb", "verbal", "verbally", "verbatim", "verbose", "verbs", "verdict", "verification", "verified", "verifies", "verify", "verifying", "versatile", "verse", "verses", "version", "versions", "versus", "vertical", "vertically", "very", "vessel", "vet", "via", "viable", "vicar", "vice", "vicinity", "vicious", "victim", "victims", "victory", "video", "view", "viewed", "viewer", "viewing", "viewpoint", "viewpoints", "views", "vigorously", "vile", "village", "villages", "vintage", "vinyl", "violate", "violation", "violence", "violent", "violently", "violin", "virgin", "virtual", "virtually", "virtue", "virtues", "virus", "viruses", "visible", "vision", "visit", "visited", "visiting", "visitor", "visitors", "visits", "visual", "visually", "vital", "vocabulary", "vocal", "voice", "voices", "void", "voltage", "volume", "volumes", "voluntarily", "voluntary", "volunteer", "volunteered", "volunteering", "volunteers", "vomit", "vote", "voted", "voter", "voters", "votes", "voting", "vouch", "vowel", "vulnerable", "wade", "waded", "wades", "wading", "waffle", "wage", "wages", "wait", "waited", "waiting", "waits", "wake", "waked", "wakes", "waking", "walk", "walked", "walking", "walks", "wall", "wallet", "walls", "wander", "wandered", "wandering", "wanders", "want", "wanted", "wanting", "wants", "war", "ward", "warehouse", "warm", "warmed", "warming", "warms", "warn", "warned", "warning", "warnings", "warns", "warp", "warped", "warping", "warps", "warrant", "warranty", "wars", "wartime", "wary", "was", "wash", "washed", "washes", "washing", "waste", "wasted", "wasteful", "wastes", "wasting", "watch", "watched", "watches", "watching", "water", "waters", "wave", "waved", "waves", "waving", "way", "ways", "weak", "weakness", "weaknesses", "wealth", "wealthy", "weapon", "weapons", "wear", "wearing", "wears", "weary", "weasel", "weasels", "weather", "wed", "wedded", "wedding", "weds", "wee", "week", "weekday", "weekend", "weekends", "weekly", "weeks", "weigh", "weight", "weird", "welcome", "welcomed", "welcomes", "welcoming", "welfare", "well", "went", "were", "west", "western", "wet", "wets", "wetting", "whale", "whales", "what", "whatever", "whatsoever", "wheel", "wheels", "when", "whence", "whenever", "where", "whereas", "whereby", "whereupon", "wherever", "whether", "which", "whichever", "while", "whilst", "whim", "whistle", "whistles", "white", "whites", "who", "whoever", "whole", "wholly", "whom", "whoop", "whoops", "whose", "why", "wicked", "wide", "widely", "wider", "widespread", "widest", "width", "wife", "wild", "wildly", "will", "willed", "willing", "willingly", "wills", "win", "wind", "winded", "winding", "window", "windowing", "windows", "winds", "wine", "wines", "wing", "wings", "winner", "winners", "winning", "wins", "winter", "wipe", "wiped", "wipes", "wiping", "wire", "wired", "wires", "wiring", "wisdom", "wise", "wiser", "wisest", "wish", "wished", "wishes", "wishing", "wit", "witch", "with", "withdraw", "withdrawal", "withdrawing", "withdrawn", "withdraws", "withdrew", "within", "without", "witness", "witnessed", "witnesses", "witnessing", "witty", "wive", "wives", "wizard", "woke", "woken", "wolf", "woman", "wombat", "women", "won", "wonder", "wondered", "wonderful", "wonderfully", "wondering", "wonders", "wondrous", "wont", "wood", "wooden", "woods", "word", "worded", "wording", "words", "wore", "work", "workable", "worked", "worker", "workers", "working", "workings", "workload", "works", "workshop", "workstation", "workstations", "world", "worlds", "worldwide", "worm", "worms", "worn", "worried", "worries", "worry", "worrying", "worse", "worship", "worst", "worth", "worthless", "worthwhile", "worthy", "would", "wound", "wow", "wrap", "wrapped", "wrapper", "wrappers", "wrapping", "wraps", "wrath", "wreck", "wrecked", "wrecker", "wrecking", "wrecks", "wren", "wretched", "wrist", "write", "writer", "writers", "writes", "writing", "writings", "written", "wrong", "wrongly", "wrongs", "wrote", "yard", "yards", "yawn", "year", "yearly", "years", "yellow", "yes", "yesterday", "yet", "yeti", "yield", "yields", "you", "young", "younger", "youngest", "your", "yours", "yourself", "yourselves", "youth", "zero", "zeros", "zone", "zones", "zoom"];

// packages/engine/src/words.ts
var CANDIDATES = 8;
function pickWeighted(rng, weights) {
  let total = 0;
  for (const w of Object.values(weights)) total += w;
  if (total <= 0) return null;
  let r = rng() * total;
  for (const [k, w] of Object.entries(weights)) {
    r -= w;
    if (r <= 0) return k;
  }
  return null;
}
var WordBank = class {
  byLen = /* @__PURE__ */ new Map();
  byLetter = /* @__PURE__ */ new Map();
  constructor(words) {
    for (const w of words) {
      const list = this.byLen.get(w.length);
      if (list) list.push(w);
      else this.byLen.set(w.length, [w]);
      for (const ch of new Set(w)) {
        const l = this.byLetter.get(ch);
        if (l) l.push(w);
        else this.byLetter.set(ch, [w]);
      }
    }
  }
  randomWord(rng, min, max, excludeFirst) {
    for (let tries = 0; tries < 50; tries++) {
      const len = min + Math.floor(rng() * (max - min + 1));
      const list = this.byLen.get(len);
      if (!list?.length) continue;
      const w = list[Math.floor(rng() * list.length)];
      if (!excludeFirst?.has(w[0])) return w;
    }
    return null;
  }
  /** Random word containing `letter` within the length range. */
  wordWith(rng, letter, min, max, excludeFirst) {
    const list = this.byLetter.get(letter);
    if (!list?.length) return null;
    for (let tries = 0; tries < 200; tries++) {
      const w = list[Math.floor(rng() * list.length)];
      if (w.length >= min && w.length <= max && !excludeFirst?.has(w[0])) return w;
    }
    return null;
  }
  pick(opts, rng) {
    const { min, max, excludeFirst, weak, modded, weakBias = 0.3, modBias = 0.25 } = opts;
    const fallback = () => ({
      word: this.randomWord(rng, min, max, excludeFirst) ?? "type",
      reason: "random"
    });
    const roll = rng();
    let reason;
    let letterWeights;
    let score;
    if (weak && roll < weakBias) {
      reason = "weak";
      letterWeights = { ...weak };
      score = (w) => {
        let s = 0;
        for (const ch of w) s += weak[ch] ?? 0;
        return s / w.length;
      };
    } else if (modded?.size && roll < weakBias + modBias) {
      reason = "mod";
      letterWeights = Object.fromEntries([...modded].map((k) => [k, 1]));
      score = (w) => {
        let s = 0;
        for (const ch of w) if (modded.has(ch)) s++;
        return s;
      };
    } else {
      return fallback();
    }
    const letter = pickWeighted(rng, letterWeights);
    if (!letter) return fallback();
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < CANDIDATES; i++) {
      const w = this.wordWith(rng, letter, min, max, excludeFirst);
      if (!w) break;
      const s = score(w);
      if (s > bestScore) {
        best = w;
        bestScore = s;
      }
    }
    return best ? { word: best, reason } : fallback();
  }
};
function letterShare(words) {
  const counts = {};
  let total = 0;
  for (const w of words)
    for (const ch of w) {
      counts[ch] = (counts[ch] ?? 0) + 1;
      total++;
    }
  const out = {};
  for (const [k, n] of Object.entries(counts)) out[k] = n / total;
  return out;
}

// packages/engine/src/machine.ts
var STEP_MS = 5;
var RULES_VERSION = 4;
var InvalidAction = class extends Error {
};
var SLOW_WORDS_KEPT = 10;
var PERFECT_MIN_WORDS = 5;
var BOSS_HEAL = 0.4;
var HEAL_DOOR = 0.35;
var COMBO_CARRY = 0.5;
var BULWARK_MAX = 10;
var sharedBank = null;
var bank = () => sharedBank ??= new WordBank(words_default);
var RunMachine = class _RunMachine {
  constructor(config) {
    this.config = config;
    const s = config.seed;
    const stream = (n) => makeRng(deriveSeed(s, n));
    this.rng = {
      words: stream(1),
      encounters: stream(2),
      rewards: stream(3),
      shop: stream(4),
      combat: stream(5),
      doors: stream(6),
      events: stream(7)
    };
    this.run = newRun(config.starter, s, stream(0), config.oaths, config.bonuses, config.gentle);
    this.report = {
      starter: config.starter,
      result: null,
      act: 1,
      room: 0,
      killedBy: null,
      fights: [],
      picks: [],
      slowWords: [],
      bossesBeaten: [],
      enemiesSeen: []
    };
    this.ctx = {
      rng: this.rng.combat,
      nextWord: (enemy, excludeFirst) => bank().pick(
        {
          min: enemy.minLen,
          max: enemy.maxLen,
          excludeFirst,
          weak: config.weak,
          modded: new Set(Object.keys(this.run.keyMods))
        },
        this.rng.words
      ).word
    };
    this.view = { kind: "doors", doors: rollDoors(this.run, this.rng.doors, this.history) };
  }
  config;
  run;
  actions = [];
  report;
  view;
  rng;
  ctx;
  history = [];
  fightStartHp = 0;
  lastHitBy = null;
  wordStart = null;
  shopView = null;
  firstBoonGiven = false;
  /** Rebuild a machine from a saved or submitted action log. Throws `InvalidAction` on a bad log. */
  static replay(config, actions) {
    if (config.rules !== RULES_VERSION) throw new InvalidAction(`rules version ${config.rules} != ${RULES_VERSION}`);
    const m2 = new _RunMachine(config);
    for (const a of actions) m2.dispatch(a);
    return m2;
  }
  get combat() {
    return this.view.kind === "combat" ? this.view.combat : null;
  }
  /** The clock of the current timed view (combat or challenge), or null. */
  get clock() {
    return this.view.kind === "combat" ? this.view.combat.time : this.view.kind === "challenge" ? this.view.time : null;
  }
  /** Everything needed to resume or verify this run. Pass the current clock when mid-fight or mid-challenge. */
  save(now) {
    const clock = this.clock;
    if (clock !== null && now !== void 0 && now > clock) {
      const before = this.actions.length;
      this.dispatch({ t: "time", at: now });
      if (this.actions.length === before) this.actions.push({ t: "time", at: now });
    }
    return { config: this.config, actions: [...this.actions] };
  }
  dispatch(a) {
    const ev = this.dispatchInner(a);
    const t = this.run.totals;
    t.maxCoins = Math.max(t.maxCoins, this.run.coins);
    return ev;
  }
  dispatchInner(a) {
    const ev = [];
    const v = this.view;
    switch (a.t) {
      case "key":
      case "bs":
      case "untarget":
      case "time":
        if (v.kind === "challenge") this.challengeInput(v, a, ev);
        else if (v.kind === "combat") this.combatInput(v, a, ev);
        else throw new InvalidAction(`${a.t} outside combat`);
        return ev;
      case "door": {
        if (v.kind !== "doors") throw new InvalidAction("door outside doors");
        const d = v.doors[a.i];
        if (!d) throw new InvalidAction("no such door");
        this.actions.push(a);
        this.report.picks.push({ kind: "door", id: `${d.node}:${d.reward?.kind ?? ""}` });
        this.enterRoom(d.node, d.reward, ev);
        return ev;
      }
      case "pick":
        if (v.kind !== "reward") throw new InvalidAction("pick outside reward");
        this.pick(v, a, ev);
        return ev;
      case "install": {
        if (v.kind !== "install") throw new InvalidAction("install outside install");
        if (a.k !== null && !/^[a-z]$/.test(a.k)) throw new InvalidAction("install needs a letter");
        this.actions.push(a);
        if (a.k) {
          const res = installMod(this.run.keyMods, a.k, v.mod.mod, v.mod.rarity);
          this.run.keyMods = res.keyMods;
          ev.push({ t: "installed", key: a.k, mod: v.mod.mod, upgraded: res.upgraded });
          this.report.picks.push({ kind: "install", id: `${v.mod.mod}:${a.k}` });
        }
        this.view = v.from === "shop" && this.shopView ? this.shopView : this.next(ev);
        return ev;
      }
      case "buy": {
        if (v.kind !== "shop") throw new InvalidAction("buy outside shop");
        const it = v.items[a.i];
        if (!it || it.sold) throw new InvalidAction("nothing to buy there");
        if (it.cost > this.run.coins) throw new InvalidAction("not enough coins");
        this.actions.push(a);
        this.run.coins -= it.cost;
        this.run.totals.coinsSpent += it.cost;
        it.sold = true;
        ev.push({ t: "bought", item: it });
        this.report.picks.push({
          kind: "buy",
          id: it.kind === "mod" ? it.mod : it.kind === "relic" ? it.relic : "heal"
        });
        if (it.kind === "relic") this.run.relics.push(it.relic);
        else if (it.kind === "heal") this.run.hp = Math.min(this.run.maxHp, this.run.hp + it.amount);
        else {
          this.shopView = v;
          this.view = { kind: "install", mod: { kind: "power", mod: it.mod, rarity: it.rarity }, from: "shop" };
        }
        return ev;
      }
      case "reroll":
        this.reroll(v, a);
        return ev;
      case "option": {
        if (v.kind !== "event" || v.outcome !== null) throw new InvalidAction("option outside event");
        const opt = v.options[a.i];
        if (!opt || !opt.enabled) throw new InvalidAction("option unavailable");
        this.actions.push(a);
        this.report.picks.push({ kind: "event", id: `${v.id}:${a.i}` });
        this.resolveEvent(v, a.i, ev);
        return ev;
      }
      case "leave":
        if (v.kind === "shop" || v.kind === "event" && v.outcome !== null) {
          this.actions.push(a);
          this.view = this.next(ev);
          return ev;
        }
        throw new InvalidAction("nothing to leave");
    }
  }
  // ---------- rewards ----------
  pick(v, a, ev) {
    const o = v.offers[a.i];
    if (a.i !== -1 && !o) throw new InvalidAction("no such offer");
    this.actions.push(a);
    if (!o) {
      this.report.picks.push({ kind: "skip", id: v.muse ?? "reward" });
      this.view = this.next(ev);
    } else if (o.kind === "power") {
      this.report.picks.push({ kind: "power", id: `${o.mod}:${o.rarity}` });
      this.view = { kind: "install", mod: o, from: "reward" };
    } else if (o.kind === "blessing") {
      this.run.blessings.push(o.id);
      this.report.picks.push({ kind: "blessing", id: o.id });
      ev.push({ t: "blessing", id: o.id });
      this.view = this.next(ev);
    } else {
      this.run.relics.push(o.relic);
      this.report.picks.push({ kind: "relic", id: o.relic });
      ev.push({ t: "relic", relic: o.relic });
      this.view = this.next(ev);
    }
  }
  reroll(v, a) {
    if (v.kind === "shop") {
      const cost = REROLL_BASE + v.rerolls;
      if (cost > this.run.coins) throw new InvalidAction("not enough coins");
      this.actions.push(a);
      this.run.coins -= cost;
      this.run.totals.coinsSpent += cost;
      this.shopView = { kind: "shop", items: rollShop(this.run, this.rng.shop), rerolls: v.rerolls + 1 };
      this.view = this.shopView;
    } else if (v.kind === "reward" && v.canReroll && this.run.rerollsLeft > 0) {
      this.actions.push(a);
      this.run.rerollsLeft--;
      const offers = v.muse ? museOffers(this.run, v.muse, this.rng.rewards, v.offers.length) : relicOffers(this.run, this.rng.rewards, v.offers.length);
      this.view = { ...v, offers, canReroll: this.run.rerollsLeft > 0 };
    } else throw new InvalidAction("nothing to reroll");
  }
  // ---------- combat ----------
  combatInput(v, a, ev) {
    const c = v.combat;
    if (!Number.isFinite(a.at) || a.at < c.time) throw new InvalidAction(`time went backwards (${a.at} < ${c.time})`);
    const endedByTime = this.advanceTo(c, a.at, ev);
    if (a.t === "time") {
      if (endedByTime) this.actions.push(a);
    } else {
      this.actions.push(a);
      if (!c.over) {
        if (a.t === "key") {
          if (a.k.length !== 1) throw new InvalidAction("key must be one character");
          const kev = pressKey(c, this.run, a.k, this.ctx, a.at);
          this.track(c, kev, a.at);
          ev.push(...kev);
        } else if (a.t === "bs") backspace(c);
        else cancelTarget(c);
      }
    }
    if (c.over) this.endFight(v, ev);
  }
  /** Step combat time forward to `at`. Returns true if the fight ended on the way. */
  advanceTo(c, at, ev) {
    while (!c.over && c.time + STEP_MS <= at) {
      const tev = tick(c, this.run, STEP_MS, this.ctx);
      this.track(c, tev, c.time);
      ev.push(...tev);
    }
    return c.over !== null;
  }
  track(c, events, at) {
    for (const e of events) {
      if (e.t === "player-hit") this.lastHitBy = c.enemies.find((x) => x.id === e.enemyId)?.name ?? this.lastHitBy;
      else if (e.t === "spawn") {
        const name = c.enemies.find((x) => x.id === e.enemyId)?.name;
        if (name && !this.report.enemiesSeen.includes(name)) this.report.enemiesSeen.push(name);
      } else if (e.t === "target") {
        const word = c.enemies.find((x) => x.id === e.enemyId)?.word;
        this.wordStart = word ? { word, at } : null;
      } else if (e.t === "hit" && this.wordStart) {
        const { word, at: start } = this.wordStart;
        const slow = this.report.slowWords;
        slow.push({ word, ms: at - start });
        slow.sort((x, y) => y.ms / y.word.length - x.ms / x.word.length);
        slow.length = Math.min(slow.length, SLOW_WORDS_KEPT);
        this.wordStart = null;
      }
    }
  }
  startFight(node, reward, ev) {
    const combat = createCombat(makeEncounter(this.run, node, this.rng.encounters), this.ctx, this.run);
    for (const e of combat.enemies) if (!this.report.enemiesSeen.includes(e.name)) this.report.enemiesSeen.push(e.name);
    this.run.carryShield = 0;
    this.fightStartHp = this.run.hp;
    this.wordStart = null;
    ev.push({ t: "fight-start", node });
    return { kind: "combat", node, reward, combat };
  }
  endFight(v, ev) {
    const { combat: c, node } = v;
    const run = this.run;
    const t = run.totals;
    t.correct += c.correct;
    t.errors += c.errors;
    t.activeMs += c.time;
    t.maxCombo = Math.max(t.maxCombo, c.maxCombo);
    t.words += c.words;
    if (c.words >= 3) t.peakWpm = Math.max(t.peakWpm, wpm(c));
    mergeStats(run.stats, c.stats);
    this.report.fights.push({
      node,
      act: run.act,
      ms: c.time,
      words: c.words,
      wpm: Math.round(wpm(c)),
      errors: c.errors,
      hpLost: Math.max(0, this.fightStartHp - run.hp)
    });
    const summary = {
      node,
      words: c.words,
      wpm: wpm(c),
      maxCombo: c.maxCombo,
      errors: c.errors,
      coins: c.coinsEarned,
      interest: 0,
      healed: 0,
      perfect: c.errors === 0 && c.words >= PERFECT_MIN_WORDS,
      stats: c.stats
    };
    if (c.over === "lose") {
      run.result = "lost";
      Object.assign(this.report, { result: "lost", act: run.act, room: run.room, killedBy: this.lastHitBy });
      ev.push({ t: "fight-end", result: "lose", summary }, { t: "run-end", result: "lost" });
      this.view = { kind: "over", result: "lost", summary };
      return;
    }
    t.fights++;
    if (summary.perfect) t.perfectFights++;
    run.carryCombo = run.relics.includes("night-lantern") ? c.combo : Math.floor(c.combo * COMBO_CARRY);
    run.carryShield = run.blessings.includes("bulwark") ? Math.min(BULWARK_MAX, c.shield) : 0;
    const coins = fightCoins(run, node, v.reward, this.rng.rewards);
    run.coins += coins;
    summary.coins += coins;
    if (run.relics.includes("interest")) {
      summary.interest = Math.min(5, Math.floor(run.coins / 5));
      run.coins += summary.interest;
    }
    const healFrac = node === "boss" ? BOSS_HEAL : v.reward?.kind === "heal" ? HEAL_DOOR : 0;
    const healAmount = Math.round(run.maxHp * healFrac) + (run.blessings.includes("mending") ? 3 : 0) + run.bonuses.healAfterFight;
    summary.healed = Math.min(run.maxHp - run.hp, healAmount);
    run.hp += summary.healed;
    if (node === "boss") this.report.bossesBeaten.push(run.bosses[run.act - 1]);
    ev.push({ t: "fight-end", result: "win", summary });
    if (node === "boss" && run.act >= ACTS) {
      this.view = this.next(ev);
      return;
    }
    const extra = run.bonuses.extraChoices;
    const title = node === "boss" ? "The boss falls" : node === "elite" ? "Elite slain" : "Victory";
    const canReroll = run.rerollsLeft > 0;
    const signature = node === "boss" ? BOSS_RELIC[run.bosses[run.act - 1]] : void 0;
    if (signature) {
      const offers = run.relics.includes(signature) ? [] : [{ kind: "relic", relic: signature }];
      this.view = { kind: "reward", title, muse: null, offers, summary, canReroll: false };
    } else if (node === "boss" || node === "elite" || v.reward?.kind === "relic") {
      const offers = relicOffers(run, this.rng.rewards, 3 + extra);
      this.view = { kind: "reward", title, muse: null, offers, summary, canReroll };
    } else if (v.reward?.kind === "muse") {
      const floor = this.firstBoonGiven ? 0 : run.bonuses.firstBoonRarity;
      this.firstBoonGiven = true;
      const offers = museOffers(run, v.reward.muse, this.rng.rewards, 3 + extra, floor);
      this.view = { kind: "reward", title, muse: v.reward.muse, offers, summary, canReroll };
    } else {
      this.view = { kind: "reward", title, muse: null, offers: [], summary, canReroll: false };
    }
  }
  // ---------- rooms ----------
  enterRoom(node, reward, ev) {
    this.history.push(node);
    ev.push({ t: "room", node, act: this.run.act, room: this.run.room });
    if (node === "shop") {
      this.shopView = { kind: "shop", items: rollShop(this.run, this.rng.shop), rerolls: 0 };
      this.view = this.shopView;
    } else if (node === "event") {
      this.view = this.rollEvent();
    } else {
      this.view = this.startFight(node, reward, ev);
    }
  }
  /** The current room is done: go to the next doors, the boss, the next act, or victory. */
  next(ev) {
    const run = this.run;
    if (run.room < ROOMS_PER_ACT) {
      run.room++;
      if (run.room === ROOMS_PER_ACT) {
        this.history.push("boss");
        ev.push({ t: "room", node: "boss", act: run.act, room: run.room });
        return this.startFight("boss", null, ev);
      }
      return { kind: "doors", doors: rollDoors(run, this.rng.doors, this.history) };
    }
    if (run.act >= ACTS) {
      run.result = "won";
      Object.assign(this.report, { result: "won", act: ACTS, room: ROOMS_PER_ACT });
      ev.push({ t: "run-end", result: "won" });
      return { kind: "over", result: "won", summary: null };
    }
    run.act++;
    run.room = 0;
    this.history = [];
    ev.push({ t: "new-act", act: run.act });
    return { kind: "doors", doors: rollDoors(run, this.rng.doors, this.history) };
  }
  // ---------- events ----------
  rollEvent() {
    const run = this.run;
    const rng = this.rng.events;
    const id = pick(rng, EVENT_IDS);
    const muse = id === "shrine" ? pick(rng, MUSE_IDS) : null;
    const canImprove = Object.values(run.keyMods).some((list) => list.some((kb) => kb.rarity < 3));
    const opts = {
      "cursed-folio": [
        {
          label: "Transcribe the curse",
          detail: `Each typo costs ${FOLIO_TYPO_HP} health. Finish it to choose an Epic key power.`,
          enabled: true
        },
        { label: "Close the folio", detail: "Leave it be.", enabled: true }
      ],
      inkwell: [
        { label: "Drop in 10 coins", detail: "Gain 8 maximum health.", enabled: run.coins >= 10 },
        { label: "Drink the ink", detail: "Heal 20 health.", enabled: true }
      ],
      shrine: [
        {
          label: "Pray",
          detail: `Lose 8 health. Choose a blessing from ${muse ? MUSES[muse].name : "the muse"}.`,
          enabled: run.hp > 8
        },
        { label: "Walk on", detail: "Leave the shrine.", enabled: true }
      ],
      gambler: [
        { label: "Wager 15 coins", detail: "Six times in ten, the quill pays out a relic.", enabled: run.coins >= 15 },
        { label: "Decline", detail: "Keep your coins.", enabled: true }
      ],
      rest: [
        { label: "Rest your hands", detail: "Heal 30% of your health.", enabled: true },
        { label: "Practice", detail: "Raise your least rare key power by one rarity.", enabled: canImprove }
      ],
      trial: [
        {
          label: "Take the trial",
          detail: `Type three words in ${TRIAL_MS / 1e3} seconds. Win 25 coins, or lose 5 health.`,
          enabled: true
        },
        { label: "Decline", detail: "Leave the purse where it is.", enabled: true }
      ]
    };
    return { kind: "event", id, muse, options: opts[id], outcome: null };
  }
  resolveEvent(v, i, ev) {
    const run = this.run;
    const rng = this.rng.events;
    const done = (outcome) => {
      this.view = { ...v, outcome };
    };
    const reward = (title, muse, offers) => {
      this.view = { kind: "reward", title, muse, offers, summary: null, canReroll: false };
    };
    switch (v.id) {
      case "cursed-folio":
        if (i === 0) return this.startChallenge("folio", pick(rng, CURSES), null);
        return done("The folio stays closed.");
      case "inkwell":
        if (i === 0) {
          run.coins -= 10;
          run.maxHp += 8;
          run.hp += 8;
          return done("Your coins sink out of sight. You feel sturdier: +8 maximum health.");
        }
        run.hp = Math.min(run.maxHp, run.hp + 20);
        return done("Bitter, but it works. You heal 20 health.");
      case "shrine":
        if (i === 0 && v.muse) {
          run.hp -= 8;
          const offers = museOffers(run, v.muse, this.rng.rewards, 3).filter((o) => o.kind === "blessing");
          if (offers.length) return reward(`${MUSES[v.muse].name} answers`, v.muse, offers);
          return done(`${MUSES[v.muse].name} has nothing left to give you.`);
        }
        return done("You leave the shrine to its dust.");
      case "gambler":
        if (i === 0) {
          run.coins -= 15;
          if (rng() < 0.6) return reward("The quill pays out", null, relicOffers(run, this.rng.rewards, 2));
          return done("The quill scratches out your name. Nothing.");
        }
        return done("You keep your coins.");
      case "rest":
        if (i === 0) {
          const amount = Math.min(run.maxHp - run.hp, Math.round(run.maxHp * 0.3));
          run.hp += amount;
          return done(`You rest your hands and heal ${amount} health.`);
        }
        return done(this.improveWeakest(ev));
      case "trial":
        if (i === 0) {
          const words = [0, 1, 2].map(() => bank().pick({ min: 3, max: 5 }, rng).word);
          return this.startChallenge("trial", words.join(" "), TRIAL_MS);
        }
        return done("You leave the purse where it lies.");
    }
  }
  /** Raise the least rare key power by one rarity. */
  improveWeakest(ev) {
    let best = null;
    for (const [key2, list2] of Object.entries(this.run.keyMods))
      list2.forEach((kb, idx2) => {
        if (kb.rarity < 3 && (best === null || kb.rarity < best.rarity)) best = { key: key2, idx: idx2, rarity: kb.rarity };
      });
    if (!best) return "There is nothing left to improve.";
    const { key, idx } = best;
    const list = this.run.keyMods[key];
    this.run.keyMods = {
      ...this.run.keyMods,
      [key]: list.map((x, j) => j === idx ? { ...x, rarity: x.rarity + 1 } : x)
    };
    ev.push({ t: "installed", key, mod: list[idx].mod, upgraded: true });
    return `You drill the ${key.toUpperCase()} key until its power deepens.`;
  }
  // ---------- typing challenges ----------
  startChallenge(purpose, text, limitMs) {
    this.view = { kind: "challenge", purpose, text, typed: "", errors: 0, time: 0, startedAt: null, limitMs };
  }
  challengeInput(v, a, ev) {
    if (!Number.isFinite(a.at) || a.at < v.time) throw new InvalidAction("time went backwards");
    const expired = (t) => v.limitMs !== null && v.startedAt !== null && t - v.startedAt > v.limitMs;
    if (a.t === "time") {
      if (expired(a.at)) {
        this.actions.push(a);
        v.time = a.at;
        this.finishChallenge(v, false, ev);
      }
      return;
    }
    this.actions.push(a);
    v.time = a.at;
    if (expired(a.at)) return this.finishChallenge(v, false, ev);
    if (a.t === "bs") {
      v.typed = v.typed.slice(0, -1);
      return;
    }
    if (a.t !== "key") return;
    v.startedAt ??= a.at;
    const expected = v.text[v.typed.length];
    const ok = keyMatches(this.run, a.k, expected);
    ev.push({ t: "challenge-key", ok });
    if (!ok) {
      v.errors++;
      if (v.purpose === "folio") {
        this.run.hp = Math.max(1, this.run.hp - FOLIO_TYPO_HP);
        if (this.run.hp === 1) return this.finishChallenge(v, false, ev);
      }
      return;
    }
    v.typed += expected;
    if (v.typed === v.text) this.finishChallenge(v, true, ev);
  }
  finishChallenge(v, won2, ev) {
    const run = this.run;
    ev.push({ t: "challenge-end", won: won2 });
    const id = v.purpose === "folio" ? "cursed-folio" : "trial";
    const outcome = (text) => {
      this.view = { kind: "event", id, muse: null, options: [], outcome: text };
    };
    if (v.purpose === "folio") {
      if (!won2) return outcome("The curse bites and slips away, half copied.");
      const offers = sample(this.rng.rewards, MUSE_IDS, 3).map((m2) => ({
        kind: "power",
        mod: MUSES[m2].mod,
        rarity: 2
      }));
      this.view = { kind: "reward", title: "The curse is yours", muse: null, offers, summary: null, canReroll: false };
    } else if (won2) {
      run.coins += 25;
      outcome("The sand still falls as you finish. You take the purse: 25 coins.");
    } else {
      run.hp = Math.max(1, run.hp - 5);
      outcome("The last grain falls first. You lose 5 health.");
    }
  }
};
function newRunConfig(starter, seed, weak = {}, opts = {}) {
  return {
    rules: RULES_VERSION,
    seed: seed >>> 0,
    starter,
    weak,
    oaths: opts.oaths ?? {},
    bonuses: opts.bonuses ?? NO_BONUSES,
    mode: opts.mode ?? "standard",
    gentle: opts.gentle ?? false
  };
}

// packages/engine/src/content/progression.ts
var UPGRADES = {
  vitality: {
    id: "vitality",
    name: "Vitality",
    glyph: "\u2665",
    desc: "+3 maximum health per rank.",
    currency: "ink",
    costs: [40, 90, 160]
  },
  purse: {
    id: "purse",
    name: "Deep Purse",
    glyph: "\u25CF",
    desc: "Start each run with 10 more coins per rank.",
    currency: "ink",
    costs: [30, 75]
  },
  momentum: {
    id: "momentum",
    name: "Momentum",
    glyph: "\xBB",
    desc: "Start each run with 5 combo per rank.",
    currency: "ink",
    costs: [50, 120]
  },
  scholar: {
    id: "scholar",
    name: "Scholar",
    glyph: "\u270E",
    desc: "Earn 20% more Ink per rank.",
    currency: "ink",
    costs: [60, 140]
  },
  reroll: {
    id: "reroll",
    name: "Second Thoughts",
    glyph: "\u21BB",
    desc: "Re-roll one reward screen per run, per rank.",
    currency: "ink",
    costs: [70, 150]
  },
  insight: {
    id: "insight",
    name: "Insight",
    glyph: "\u25C9",
    desc: "Every boon screen offers one more choice.",
    currency: "leaf",
    costs: [3]
  },
  favor: {
    id: "favor",
    name: "Muse's Favor",
    glyph: "\u2727",
    desc: "Your first boon each run is at least Rare, then Epic.",
    currency: "leaf",
    costs: [2, 5]
  },
  "second-wind": {
    id: "second-wind",
    name: "Second Wind",
    glyph: "\u2625",
    desc: "Once per run, survive a killing blow with 30% health.",
    currency: "leaf",
    costs: [4]
  }
};
var UPGRADE_IDS = Object.keys(UPGRADES);
var rankOf = (ranks, id) => Math.min(UPGRADES[id].costs.length, ranks[id] ?? 0);
function nextCost(ranks, id) {
  return UPGRADES[id].costs[rankOf(ranks, id)] ?? null;
}
var KEEPSAKES = {
  "ember-locket": {
    id: "ember-locket",
    name: "Ember Locket",
    glyph: "\u2666",
    levels: ["Start with a Common Ember on E.", "Start with a Rare Ember on E.", "Start with an Epic Ember on E."],
    unlock: "Given by the Archivist after your first run."
  },
  "quartz-pen": {
    id: "quartz-pen",
    name: "Quartz Pen",
    glyph: "\u25C7",
    levels: [
      "Start every fight with 2 Shield.",
      "Start every fight with 3 Shield.",
      "Start every fight with 4 Shield."
    ],
    unlock: "Clear Act I."
  },
  "sand-charm": {
    id: "sand-charm",
    name: "Sand Charm",
    glyph: "\u29D7",
    levels: [
      "Enemies wait 1 second longer before their first attack.",
      "Enemies wait 1.5 seconds longer before their first attack.",
      "Enemies wait 2 seconds longer before their first attack."
    ],
    unlock: "Win a fight without a single typo."
  },
  "lucky-coin": {
    id: "lucky-coin",
    name: "Lucky Coin",
    glyph: "\u272A",
    levels: ["Fights pay 15% more coins.", "Fights pay 25% more coins.", "Fights pay 35% more coins."],
    unlock: "Hold 100 coins at once."
  },
  "sage-leaf": {
    id: "sage-leaf",
    name: "Sage Leaf",
    glyph: "\u2766",
    levels: ["Heal 1 after every fight.", "Heal 2 after every fight.", "Heal 3 after every fight."],
    unlock: "Win a run."
  }
};
var KEEPSAKE_IDS = Object.keys(KEEPSAKES);
var KEEPSAKE_RUNS_PER_LEVEL = 3;
var keepsakeLevel = (uses) => uses >= KEEPSAKE_RUNS_PER_LEVEL * 2 ? 3 : uses >= KEEPSAKE_RUNS_PER_LEVEL ? 2 : 1;
function bonusesFrom(ranks, keepsake) {
  const r = (id) => rankOf(ranks, id);
  const b2 = {
    ...NO_BONUSES,
    maxHp: 3 * r("vitality"),
    startCoins: 10 * r("purse"),
    startCombo: 5 * r("momentum"),
    inkBonus: 0.2 * r("scholar"),
    rerolls: r("reroll"),
    extraChoices: r("insight"),
    firstBoonRarity: r("favor") >= 2 ? 2 : r("favor") >= 1 ? 1 : 0,
    secondWind: r("second-wind") ? 0.3 : 0
  };
  if (keepsake) {
    const lvl = keepsakeLevel(keepsake.uses);
    if (keepsake.id === "ember-locket") b2.startBoon = { key: "e", mod: "ember", rarity: lvl - 1 };
    if (keepsake.id === "quartz-pen") b2.startShield = lvl + 1;
    if (keepsake.id === "sand-charm") b2.graceMs = 500 + lvl * 500;
    if (keepsake.id === "lucky-coin") b2.coinMult = 1 + [0.15, 0.25, 0.35][lvl - 1];
    if (keepsake.id === "sage-leaf") b2.healAfterFight = lvl;
  }
  return b2;
}

// packages/engine/src/content/prophecies.ts
var won = (x) => x.run?.report.result === "won";
var acc = (x) => {
  const t = x.run?.run.totals;
  return t && t.correct + t.errors ? t.correct / (t.correct + t.errors) : 0;
};
var picked = (x, kind) => x.run?.report.picks.filter((p2) => p2.kind === kind).map((p2) => p2.id) ?? [];
var ranked = (x, rank, keys = "abcdefghijklmnopqrstuvwxyz") => [...keys].filter((k) => x.mastery[k] >= rank).length;
var ALL_ENEMIES = [...ROSTER.flat(), ...ELITES].map((m2) => m2.name);
var ALL_BOSSES = ["hydra", "mirror", "blackout", "redactor", "grammarian", "wyrm"];
var p = (id, category, name, desc, seals, check) => ({ id, category, name, desc, seals, check });
var PROPHECIES = [
  // Speed
  ...[40, 60, 80, 100, 120].map(
    (w, i) => p(
      `speed-${w}`,
      "Speed",
      ["Quick Quill", "Swift Scribe", "Racing Nib", "Storm of Ink", "Lightning Hand"][i],
      `Win a fight at ${w} wpm or more.`,
      1 + i,
      (x) => (x.run?.run.totals.peakWpm ?? 0) >= w
    )
  ),
  // Accuracy
  p(
    "clean-fight",
    "Accuracy",
    "Clean Page",
    "Win a fight of 5+ words without a typo.",
    1,
    (x) => (x.run?.run.totals.perfectFights ?? 0) > 0
  ),
  p(
    "clean-run-97",
    "Accuracy",
    "Careful Hand",
    "Finish a run with 97% accuracy or better.",
    2,
    (x) => !!x.run && x.run.report.fights.length >= 5 && acc(x) >= 0.97
  ),
  p(
    "clean-run-99",
    "Accuracy",
    "Flawless Copy",
    "Finish a run with 99% accuracy or better.",
    4,
    (x) => !!x.run && x.run.report.fights.length >= 5 && acc(x) >= 0.99
  ),
  p(
    "clean-boss",
    "Accuracy",
    "Untouchable Ink",
    "Beat a boss without a single typo.",
    3,
    (x) => !!x.run?.report.fights.some((f) => f.node === "boss" && f.errors === 0)
  ),
  p(
    "clean-elite",
    "Accuracy",
    "Sure Stroke",
    "Beat an elite without a single typo.",
    2,
    (x) => !!x.run?.report.fights.some((f) => f.node === "elite" && f.errors === 0)
  ),
  // Combo
  ...[50, 100, 200].map(
    (c, i) => p(
      `combo-${c}`,
      "Combo",
      ["Unbroken Line", "Hundred Strokes", "Endless Thread"][i],
      `Reach a ${c} combo.`,
      1 + i * 2,
      (x) => (x.run?.run.totals.maxCombo ?? 0) >= c
    )
  ),
  // Progress
  p("act-1", "Progress", "Past the Home Row", "Clear Act I.", 1, (x) => (x.run?.report.bossesBeaten.length ?? 0) >= 1),
  p("act-2", "Progress", "Across the Wastes", "Clear Act II.", 2, (x) => (x.run?.report.bossesBeaten.length ?? 0) >= 2),
  p("win", "Progress", "The Last Word", "Win a run.", 3, won),
  p("win-5", "Progress", "Well Read", "Win 5 runs.", 3, (x) => x.meta.wins >= 5),
  p("win-20", "Progress", "Legend of the Scriptorium", "Win 20 runs.", 6, (x) => x.meta.wins >= 20),
  ...["apprentice", "glassblower", "cryomancer", "tycoon"].map(
    (s) => p(
      `win-${s}`,
      "Progress",
      `${s[0].toUpperCase()}${s.slice(1)}'s Triumph`,
      `Win a run with the ${s[0].toUpperCase()}${s.slice(1)} keyboard.`,
      2,
      (x) => (x.meta.winsByStarter[s] ?? 0) > 0
    )
  ),
  p("gentle-win", "Progress", "Slow and Sure", "Win a run at Gentle pace.", 1, (x) => won(x) && !!x.run?.config.gentle),
  // Bosses
  ...ALL_BOSSES.map(
    (b2) => p(
      `boss-${b2}`,
      "Bosses",
      `Fell the ${b2[0].toUpperCase()}${b2.slice(1)}`,
      `Defeat ${{ hydra: "the Hydra of Ands", mirror: "the Mirror Scribe", blackout: "Blackout", redactor: "The Redactor", grammarian: "The Grammarian", wyrm: "the Lexicon Wyrm" }[b2]}.`,
      2,
      (x) => (x.meta.codex.bosses[b2] ?? 0) > 0
    )
  ),
  p(
    "all-bosses",
    "Bosses",
    "Nothing Left Unwritten",
    "Defeat all six bosses.",
    5,
    (x) => ALL_BOSSES.every((b2) => (x.meta.codex.bosses[b2] ?? 0) > 0)
  ),
  // Heat
  ...[1, 3, 6, 10].map(
    (h, i) => p(
      `heat-${h}`,
      "Heat",
      ["Sworn", "Oathbound", "Pyre-Walker", "Burning Page"][i],
      `Win a run at Heat ${h} or higher.`,
      2 + i * 2,
      (x) => won(x) && heat(x.run.config.oaths) >= h
    )
  ),
  // Builds
  p(
    "duo",
    "Builds",
    "Two Voices",
    "Take a duo boon.",
    2,
    (x) => picked(x, "blessing").some((id) => isDuo(id))
  ),
  p(
    "all-duos",
    "Builds",
    "Choir of Muses",
    "Take every duo boon across your runs.",
    6,
    (x) => x.meta.codex.boons.filter((id) => id in BLESSINGS && isDuo(id)).length >= 7
  ),
  p(
    "heroic",
    "Builds",
    "Heroic Ink",
    "Bind a Heroic key power.",
    2,
    (x) => !!x.run && Object.values(x.run.run.keyMods).some((l) => l.some((b2) => b2.rarity === 3))
  ),
  p(
    "ten-keys",
    "Builds",
    "Full Keyboard",
    "Have powers on 10 different keys at once.",
    3,
    (x) => !!x.run && Object.values(x.run.run.keyMods).filter((l) => l.length).length >= 10
  ),
  p("devotee", "Builds", "Devotee", "Hold all three blessings of one muse.", 3, (x) => {
    const b2 = x.run?.run.blessings ?? [];
    return ["ignis", "glacia", "volta", "aurum", "resona", "aegis"].some(
      (m2) => b2.filter((id) => !isDuo(id) && BLESSINGS[id].muses[0] === m2).length >= 3
    );
  }),
  p("relics-5", "Builds", "Reliquary", "Hold 5 relics in one run.", 2, (x) => (x.run?.run.relics.length ?? 0) >= 5),
  p(
    "glass-intact",
    "Builds",
    "Steady Glass",
    "Win a run with every Glass key still whole.",
    4,
    (x) => won(x) && x.run.run.starter === "glassblower" && Object.values(x.run.run.keyMods).filter((l) => l.some((b2) => b2.mod === "glass")).length >= 3
  ),
  // Wealth
  p(
    "coins-100",
    "Wealth",
    "Heavy Purse",
    "Hold 100 coins at once.",
    1,
    (x) => (x.run?.run.totals.maxCoins ?? 0) >= 100
  ),
  p(
    "spend-150",
    "Wealth",
    "Patron of the Foundry",
    "Spend 150 coins in one run.",
    2,
    (x) => (x.run?.run.totals.coinsSpent ?? 0) >= 150
  ),
  p("leaf-10", "Wealth", "Gilded", "Hold 10 Gold Leaf.", 2, (x) => x.meta.leaf >= 10),
  // Explorer
  p(
    "all-enemies",
    "Explorer",
    "Bestiary",
    "Meet every kind of enemy.",
    3,
    (x) => ALL_ENEMIES.every((n) => (x.meta.codex.enemies[n] ?? 0) > 0)
  ),
  p(
    "all-events",
    "Explorer",
    "Curious",
    "Find every kind of event.",
    2,
    (x) => EVENT_IDS.every((e) => x.meta.codex.events.includes(e))
  ),
  p(
    "all-powers",
    "Explorer",
    "Every Ink",
    "Bind every kind of key power across your runs.",
    3,
    (x) => Object.keys(MODS).every((m2) => x.meta.codex.boons.includes(m2))
  ),
  // Mastery
  p("bronze-1", "Mastery", "First Bronze", "Raise any key to Bronze mastery.", 1, (x) => ranked(x, 1) >= 1),
  p("silver-5", "Mastery", "Silvered", "Raise 5 keys to Silver mastery.", 2, (x) => ranked(x, 2) >= 5),
  p("gold-e", "Mastery", "Golden E", "Raise E to Gold mastery.", 2, (x) => x.mastery.e >= 3),
  p(
    "home-gold",
    "Mastery",
    "Home Row of Gold",
    "Raise every home-row letter to Gold.",
    4,
    (x) => ranked(x, 3, "asdfghjkl") === 9
  ),
  p("all-bronze", "Mastery", "Bronze Alphabet", "Raise every letter to Bronze.", 3, (x) => ranked(x, 1) === 26),
  p("all-silver", "Mastery", "Silver Alphabet", "Raise every letter to Silver.", 5, (x) => ranked(x, 2) === 26),
  p("all-gold", "Mastery", "Golden Alphabet", "Raise every letter to Gold.", 8, (x) => ranked(x, 3) === 26),
  // Practice
  p(
    "practice-60s",
    "Practice",
    "Warm Hands",
    "Finish a 60-second practice test.",
    1,
    (x) => x.practice?.mode === "time" && x.practice.seconds >= 60
  ),
  p(
    "practice-60wpm",
    "Practice",
    "Sixty",
    "Reach 60 wpm in a practice test of 30 seconds or more.",
    2,
    (x) => !!x.practice && x.practice.seconds >= 30 && x.practice.wpm >= 60
  ),
  p(
    "practice-100wpm",
    "Practice",
    "Hundred",
    "Reach 100 wpm in a practice test of 30 seconds or more.",
    4,
    (x) => !!x.practice && x.practice.seconds >= 30 && x.practice.wpm >= 100
  ),
  p(
    "practice-perfect",
    "Practice",
    "Without Blemish",
    "Finish a practice test of 30 seconds or more at 100% accuracy.",
    2,
    (x) => !!x.practice && x.practice.seconds >= 30 && x.practice.accuracy >= 1
  ),
  p("streak-7", "Practice", "Seven Days", "Practice seven days in a row.", 3, (x) => x.meta.practice.streak >= 7),
  p(
    "lesson-all",
    "Practice",
    "All Letters Learned",
    "Unlock every letter in the adaptive lessons.",
    4,
    (x) => x.meta.practice.lessonLetters >= 26
  ),
  // Dedication
  p("tutorial", "Dedication", "First Lesson", "Finish the tutorial.", 1, (x) => x.meta.prologueDone),
  p("runs-10", "Dedication", "Regular", "Play 10 runs.", 2, (x) => x.meta.runs >= 10),
  p("runs-50", "Dedication", "Resident Scribe", "Play 50 runs.", 4, (x) => x.meta.runs >= 50),
  p("keys-10k", "Dedication", "Ten Thousand Strokes", "Type 10,000 correct keys.", 2, (x) => x.totalKeys >= 1e4),
  p("keys-100k", "Dedication", "A Hundred Thousand", "Type 100,000 correct keys.", 5, (x) => x.totalKeys >= 1e5),
  p("keys-1m", "Dedication", "A Million Letters", "Type 1,000,000 correct keys.", 10, (x) => x.totalKeys >= 1e6)
];
var PROPHECY_BY_ID = Object.fromEntries(PROPHECIES.map((q) => [q.id, q]));

// packages/engine/src/content/trials.ts
var TRIALS = [
  {
    id: "steady",
    name: "Trial of the Steady Hand",
    mode: "time",
    amount: 30,
    punctuation: false,
    minWpm: 30,
    minAccuracy: 0.97,
    leaf: 2,
    raisesHeat: true
  },
  {
    id: "swift",
    name: "Trial of the Swift Quill",
    mode: "time",
    amount: 30,
    punctuation: false,
    minWpm: 50,
    minAccuracy: 0.95,
    leaf: 3,
    raisesHeat: true
  },
  {
    id: "stamina",
    name: "Trial of Stamina",
    mode: "time",
    amount: 120,
    punctuation: false,
    minWpm: 45,
    minAccuracy: 0.95,
    leaf: 3,
    raisesHeat: true
  },
  {
    id: "flawless",
    name: "Trial of the Flawless Page",
    mode: "words",
    amount: 50,
    punctuation: false,
    minWpm: 40,
    minAccuracy: 1,
    leaf: 4,
    raisesHeat: false
  },
  {
    id: "grammar",
    name: "Trial of Punctuation",
    mode: "time",
    amount: 60,
    punctuation: true,
    minWpm: 45,
    minAccuracy: 0.95,
    leaf: 3,
    raisesHeat: true
  },
  {
    id: "storm",
    name: "Trial of the Storm",
    mode: "time",
    amount: 30,
    punctuation: false,
    minWpm: 80,
    minAccuracy: 0.96,
    leaf: 5,
    raisesHeat: true
  }
];
var TRIAL_BY_ID = Object.fromEntries(TRIALS.map((t) => [t.id, t]));

// packages/engine/src/meta.ts
var KEYBOARD_MODES = ["full", "compact", "hidden"];
var defaultMeta = () => ({
  runs: 0,
  wins: 0,
  bestAct: 0,
  unlocked: ["apprentice"],
  lastStarter: "apprentice",
  prologueDone: false,
  oaths: {},
  gentle: false,
  ink: 0,
  leaf: 0,
  seals: 0,
  upgrades: {},
  keepsakes: [],
  equipped: null,
  keepsakeUses: {},
  prophecies: {},
  codex: { enemies: {}, bosses: {}, events: [], boons: [] },
  winsByStarter: {},
  maxHeatWon: 0,
  bestScore: 0,
  fastestWinMs: 0,
  lastRun: null,
  practice: { streak: 0, lastDay: null, best: {}, inkToday: 0, inkDay: null, lessonLetters: 6 },
  heard: [],
  trialsPassed: []
});
function migrateMeta(raw) {
  const d = defaultMeta();
  return {
    ...d,
    ...raw,
    codex: { ...d.codex, ...raw.codex },
    practice: { ...d.practice, ...raw.practice }
  };
}
var UNLOCK_ACT = 3;
var UNLOCK_COINS = 60;
function applyUnlocks(meta, check) {
  const earned = [];
  const unlock = (id, cond) => {
    if (cond && !meta.unlocked.includes(id)) {
      meta.unlocked.push(id);
      earned.push(id);
    }
  };
  unlock("glassblower", (check.act ?? 0) >= UNLOCK_ACT);
  unlock("cryomancer", check.flawlessElite);
  unlock("tycoon", (check.coins ?? 0) >= UNLOCK_COINS);
  return earned;
}
var heatCap = (meta) => meta.maxHeatWon + 2 + TRIALS.filter((t) => t.raisesHeat && meta.trialsPassed.includes(t.id)).length;
function clampOaths(meta) {
  const out = {};
  let left = heatCap(meta);
  for (const id of OATH_IDS) {
    const lvl = Math.min(meta.oaths[id] ?? 0, OATHS[id].max, left);
    if (lvl > 0) out[id] = lvl;
    left -= lvl;
  }
  return out;
}
function runBonusesFor(meta) {
  const k = meta.equipped;
  return bonusesFrom(meta.upgrades, k ? { id: k, uses: meta.keepsakeUses[k] ?? 0 } : null);
}
function buyUpgrade(meta, id) {
  const cost = nextCost(meta.upgrades, id);
  if (cost === null) return false;
  const cur = UPGRADES[id].currency;
  if (meta[cur] < cost) return false;
  meta[cur] -= cost;
  meta.upgrades = { ...meta.upgrades, [id]: (meta.upgrades[id] ?? 0) + 1 };
  return true;
}
var SEALS_PER_LEAF = 3;
function tradeSeals(meta) {
  if (meta.seals < SEALS_PER_LEAF) return false;
  meta.seals -= SEALS_PER_LEAF;
  meta.leaf += 1;
  return true;
}
function inkFor(input) {
  const { report, run, config } = input;
  const base = run.totals.words / 4 + run.totals.fights * 3 + report.bossesBeaten.length * 20 + (report.result === "won" ? 50 : 0);
  const mult = (1 + heat(config.oaths) * 0.1) * (1 + run.bonuses.inkBonus) * (config.gentle ? 0.5 : 1);
  return Math.round(base * mult);
}
function leafFor(input) {
  const h = heat(input.config.oaths);
  return input.report.bossesBeaten.length + (input.report.result === "won" && h >= 2 ? Math.floor(h / 2) : 0);
}
function awardRun(meta, input, snap) {
  const { report, run, config } = input;
  const won2 = report.result === "won";
  const h = heat(config.oaths);
  meta.runs++;
  if (won2) {
    meta.wins++;
    meta.winsByStarter[config.starter] = (meta.winsByStarter[config.starter] ?? 0) + 1;
    if (!config.gentle) meta.maxHeatWon = Math.max(meta.maxHeatWon, h);
  }
  meta.bestAct = Math.max(meta.bestAct, won2 ? 4 : run.act);
  if (!config.gentle) meta.bestScore = Math.max(meta.bestScore, input.score);
  meta.lastRun = {
    result: won2 ? "won" : "lost",
    act: run.act,
    killedBy: report.killedBy,
    bossesBeaten: report.bossesBeaten,
    heat: h,
    gentle: config.gentle
  };
  const cx = meta.codex;
  for (const name of report.enemiesSeen) cx.enemies[name] = (cx.enemies[name] ?? 0) + 1;
  for (const b2 of report.bossesBeaten) cx.bosses[b2] = (cx.bosses[b2] ?? 0) + 1;
  for (const p2 of report.picks) {
    if (p2.kind === "event") {
      const id = p2.id.split(":")[0];
      if (!cx.events.includes(id)) cx.events.push(id);
    }
    if (p2.kind === "blessing" && !cx.boons.includes(p2.id)) cx.boons.push(p2.id);
    if (p2.kind === "power" || p2.kind === "buy") {
      const id = p2.id.split(":")[0];
      if (id in MODS && !cx.boons.includes(id)) cx.boons.push(id);
    }
  }
  for (const list of Object.values(run.keyMods))
    for (const b2 of list) if (!cx.boons.includes(b2.mod)) cx.boons.push(b2.mod);
  const ink = inkFor(input);
  const leaf = leafFor(input);
  meta.ink += ink;
  meta.leaf += leaf;
  const newKeepsakes = [];
  const give = (id, cond) => {
    if (cond && !meta.keepsakes.includes(id)) {
      meta.keepsakes.push(id);
      newKeepsakes.push(id);
    }
  };
  give("ember-locket", true);
  give("quartz-pen", report.bossesBeaten.length >= 1);
  give("sand-charm", run.totals.perfectFights > 0);
  give("lucky-coin", run.totals.maxCoins >= 100);
  give("sage-leaf", won2);
  let levelUp = null;
  if (meta.equipped) {
    const before = keepsakeLevel(meta.keepsakeUses[meta.equipped] ?? 0);
    meta.keepsakeUses[meta.equipped] = (meta.keepsakeUses[meta.equipped] ?? 0) + 1;
    const after = keepsakeLevel(meta.keepsakeUses[meta.equipped]);
    if (after > before) levelUp = after;
  }
  const prophecies = checkProphecies(meta, { run: input, ...snap });
  return {
    ink,
    leaf,
    seals: prophecies.reduce((s, p2) => s + p2.seals, 0),
    prophecies,
    keepsakes: newKeepsakes,
    keepsakeLevel: levelUp,
    score: input.score
  };
}
function checkProphecies(meta, x) {
  const earned = [];
  const now = (/* @__PURE__ */ new Date()).toISOString();
  for (const p2 of PROPHECIES) {
    if (meta.prophecies[p2.id]) continue;
    if (p2.check({ meta, mastery: x.mastery, totalKeys: x.totalKeys, run: x.run, practice: x.practice })) {
      meta.prophecies[p2.id] = now;
      meta.seals += p2.seals;
      earned.push(p2);
    }
  }
  return earned;
}
function archivistLine(meta) {
  const r = meta.lastRun;
  const lines = [
    {
      id: "welcome",
      when: meta.runs === 0,
      text: "Another hand for the Scriptorium. Sit, scribe. The ink has been waiting for you."
    },
    {
      id: "first-run",
      when: meta.runs === 1,
      text: "You came back. They always do. Here \u2014 take this locket. It remembers fire."
    },
    {
      id: "first-win",
      when: meta.wins === 1 && r?.result === "won",
      text: "You wrote the last word. I have not said that to anyone in a very long time."
    },
    {
      id: "hydra",
      when: r?.killedBy === "Hydra of Ands",
      text: "The Hydra. Cut one head and two answer. Finish its words before the heads multiply."
    },
    {
      id: "mirror",
      when: r?.killedBy === "Mirror Scribe",
      text: "The Mirror Scribe. Do not read its words. Read its letters, one by one, as they sit."
    },
    {
      id: "blackout",
      when: r?.killedBy === "Blackout",
      text: "Blackout takes the words, never the memory. Look once. Then trust your hands."
    },
    {
      id: "redactor",
      when: r?.killedBy === "The Redactor",
      text: "The Redactor blots out letters. But words are stubborn. They want to be whole."
    },
    {
      id: "grammarian",
      when: r?.killedBy === "The Grammarian",
      text: "The Grammarian demands commas and full stops. Your right little finger knows the way."
    },
    {
      id: "wyrm",
      when: r?.killedBy === "Lexicon Wyrm",
      text: "The Wyrm is slow and its words are long. Do not rush. It cannot outpace a steady hand."
    },
    {
      id: "thief",
      when: !!r?.killedBy && ["Ligature Leech", "The Asterisk"].includes(r.killedBy),
      text: "Thieves steal combo, not courage. Kill them first; they are fragile."
    },
    {
      id: "act1-death",
      when: r?.result === "lost" && r.act === 1 && meta.runs > 2,
      text: "The Home Row still holds you. Try the gentle pace, or choose Aegis early for shield."
    },
    {
      id: "heat",
      when: (r?.heat ?? 0) >= 3 && r?.result === "won",
      text: "You swore Oaths and kept them. The muses noticed. So did I."
    },
    {
      id: "gentle",
      when: !!r?.gentle && r.result === "won",
      text: "Gentle or not, the words fell. When your hands are ready, the Oaths will be waiting."
    },
    {
      id: "upgrade",
      when: meta.ink >= 40 && Object.keys(meta.upgrades).length === 0,
      text: "You carry Ink. The Codex of Hands can make you sturdier. Spend it \u2014 hands forget less than hearts."
    },
    {
      id: "practice",
      when: meta.runs >= 3 && Object.keys(meta.practice.best).length === 0,
      text: "Even the best scribes practice between battles. The practice desk never bites back."
    }
  ];
  const fresh = lines.find((l) => l.when && !meta.heard.includes(l.id));
  if (fresh) return fresh;
  const general = [
    "Every word you finish is a word that cannot hurt you again.",
    "Slow keys are not weak keys. They are keys that have not been asked enough.",
    "The muses favor those who return.",
    "Accuracy first. Speed follows like a loyal dog.",
    "I have read every run you have written. The later pages are better."
  ];
  return { id: "general", text: general[meta.runs % general.length] };
}
var PRACTICE_INK_PER_DAY = 60;
var dayBefore = (day) => {
  const d = /* @__PURE__ */ new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};
function recordPractice(meta, r, day, trialId = null) {
  const p2 = meta.practice;
  if (p2.lastDay !== day) p2.streak = p2.lastDay === dayBefore(day) ? p2.streak + 1 : 1;
  p2.lastDay = day;
  const newBest = r.seconds >= 10 && r.wpm > (p2.best[r.testId] ?? 0);
  if (newBest) p2.best[r.testId] = r.wpm;
  if (p2.inkDay !== day) {
    p2.inkDay = day;
    p2.inkToday = 0;
  }
  const earned = Math.round(r.seconds / 10 * Math.max(0.5, Math.min(2, r.wpm / 40)) * r.accuracy ** 2);
  const ink = Math.max(0, Math.min(earned, PRACTICE_INK_PER_DAY - p2.inkToday));
  p2.inkToday += ink;
  meta.ink += ink;
  const trials = [];
  const t = trialId ? TRIALS.find((x) => x.id === trialId) : null;
  if (t && !meta.trialsPassed.includes(t.id) && r.testId === `${t.mode}-${t.amount}${t.punctuation ? "-punct" : ""}` && r.wpm >= t.minWpm && r.accuracy >= t.minAccuracy) {
    meta.trialsPassed.push(t.id);
    meta.leaf += t.leaf;
    trials.push(t);
  }
  return { ink, streak: p2.streak, newBest, trials };
}

// packages/engine/src/sim.ts
var BY_FREQUENCY = "eisntraolcdgupmhybfvwkxqjz";
function installKey(run, mod) {
  for (const k of BY_FREQUENCY) if (run.keyMods[k]?.some((b2) => b2.mod === mod)) return k;
  for (const k of BY_FREQUENCY) if ((run.keyMods[k]?.length ?? 0) < 2) return k;
  return "e";
}
function wrongKey(rng, expected) {
  let k = expected;
  while (k === expected) k = String.fromCharCode(97 + Math.floor(rng() * 26));
  return k;
}
function chooseDoor(run, doors, rng) {
  const held = musesHeld(run.keyMods, run.blessings);
  const low = run.hp < run.maxHp * 0.45;
  const score = (d) => {
    let s = rng() * 0.5;
    if (d.node === "fight" && d.reward?.kind === "muse") s += held.has(d.reward.muse) ? 3 : 2;
    if (d.node === "fight" && d.reward?.kind === "heal") s += low ? 4 : 0.5;
    if (d.node === "fight" && d.reward?.kind === "coins") s += 1;
    if (d.node === "shop") s += low && run.coins >= 6 ? 3.5 : run.coins >= 20 ? 2 : 0;
    if (d.node === "elite") s += low ? -3 : 1.5;
    if (d.node === "event") s += 1.2;
    return s;
  };
  let best = 0;
  doors.forEach((d, i) => {
    if (score(d) > score(doors[best])) best = i;
  });
  return best;
}
function chooseOffer(run, v) {
  if (!v.offers.length) return -1;
  const held = musesHeld(run.keyMods, run.blessings);
  let best = 0;
  let bestScore = -1;
  v.offers.forEach((o, i) => {
    let s = 1;
    if (o.kind === "power") s = 2 + o.rarity;
    if (o.kind === "blessing") s = 2.5 + (held.size > 0 ? 0.5 : 0);
    if (s > bestScore) {
      best = i;
      bestScore = s;
    }
  });
  return best;
}
function playRun(config, o) {
  const m2 = new RunMachine(config);
  const msPerKey = 6e4 / (o.wpm * 5);
  const gap = () => msPerKey * (0.6 + o.rng() * 0.8);
  let guard = 0;
  while (m2.view.kind !== "over" && guard++ < 2e5) {
    const v = m2.view;
    const run = m2.run;
    if (v.kind === "combat") {
      const c = v.combat;
      const t = c.enemies.find((e2) => e2.id === c.targetId);
      const react = t ? 0 : o.reactMs ?? 350;
      const at = Math.round(c.time + react + gap());
      const e = t ?? c.enemies.reduce((a, b2) => b2.intent / b2.intentMs > a.intent / a.intentMs ? b2 : a);
      const expected = e.word[t ? c.typed.length : 0];
      m2.dispatch({ t: "key", k: o.rng() < o.accuracy ? expected : wrongKey(o.rng, expected.toLowerCase()), at });
    } else if (v.kind === "challenge") {
      const expected = v.text[v.typed.length];
      const at = Math.round(v.time + (v.typed.length ? gap() : o.reactMs ?? 350));
      m2.dispatch({ t: "key", k: o.rng() < o.accuracy ? expected : wrongKey(o.rng, expected), at });
    } else if (v.kind === "doors") {
      m2.dispatch({ t: "door", i: chooseDoor(run, v.doors, o.rng) });
    } else if (v.kind === "reward") {
      m2.dispatch({ t: "pick", i: chooseOffer(run, v) });
    } else if (v.kind === "install") {
      m2.dispatch({ t: "install", k: installKey(run, v.mod.mod) });
    } else if (v.kind === "shop") {
      const i = v.items.findIndex(
        (it) => !it.sold && it.cost <= run.coins && (it.kind !== "heal" || run.hp < run.maxHp * 0.6)
      );
      if (i >= 0) m2.dispatch({ t: "buy", i });
      else m2.dispatch({ t: "leave" });
    } else if (v.kind === "event") {
      if (v.outcome !== null) m2.dispatch({ t: "leave" });
      else {
        const risky = v.id === "shrine" && run.hp < 25;
        const i = !risky && v.options[0].enabled ? 0 : v.options.length - 1;
        m2.dispatch({ t: "option", i });
      }
    }
  }
  return m2;
}
var museName = (id) => MUSES[id].name;

// packages/engine/src/content/quotes.ts
var QUOTES = [
  {
    text: "All the world is a stage, and all the men and women merely players.",
    source: "William Shakespeare, As You Like It"
  },
  {
    text: "The fault, dear Brutus, is not in our stars, but in ourselves.",
    source: "William Shakespeare, Julius Caesar"
  },
  { text: "Brevity is the soul of wit.", source: "William Shakespeare, Hamlet" },
  {
    text: "We are such stuff as dreams are made on, and our little life is rounded with a sleep.",
    source: "William Shakespeare, The Tempest"
  },
  { text: "It was the best of times, it was the worst of times.", source: "Charles Dickens, A Tale of Two Cities" },
  {
    text: "It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.",
    source: "Jane Austen, Pride and Prejudice"
  },
  { text: "I went to the woods because I wished to live deliberately.", source: "Henry David Thoreau, Walden" },
  { text: "The only way to have a friend is to be one.", source: "Ralph Waldo Emerson, Friendship" },
  {
    text: "Nothing is at last sacred but the integrity of your own mind.",
    source: "Ralph Waldo Emerson, Self-Reliance"
  },
  { text: "Well begun is half done.", source: "Aristotle" },
  { text: "Slow and steady wins the race.", source: "Aesop, The Tortoise and the Hare" },
  { text: "Hope is the thing with feathers that perches in the soul.", source: "Emily Dickinson" },
  { text: "Tell all the truth but tell it slant.", source: "Emily Dickinson" },
  { text: "Call me Ishmael.", source: "Herman Melville, Moby-Dick" },
  { text: "There is nothing either good or bad, but thinking makes it so.", source: "William Shakespeare, Hamlet" },
  { text: "Lost time is never found again.", source: "Benjamin Franklin, Poor Richard's Almanack" },
  { text: "Well done is better than well said.", source: "Benjamin Franklin, Poor Richard's Almanack" },
  { text: "I can resist everything except temptation.", source: "Oscar Wilde, Lady Windermere\u2019s Fan" },
  {
    text: "To live is the rarest thing in the world. Most people exist, that is all.",
    source: "Oscar Wilde, The Soul of Man Under Socialism"
  },
  {
    text: "Two roads diverged in a wood, and I took the one less traveled by.",
    source: "Robert Frost, The Road Not Taken"
  },
  { text: "Knowledge is power.", source: "Francis Bacon" },
  { text: "The pen is mightier than the sword.", source: "Edward Bulwer-Lytton, Richelieu" },
  { text: "A journey of a thousand miles begins with a single step.", source: "Proverb, after the Tao Te Ching" },
  { text: "Beware; for I am fearless, and therefore powerful.", source: "Mary Shelley, Frankenstein" }
];

// packages/engine/src/practice.ts
var LESSON_ORDER = "enitrlsauodychgmpbkvwfzxqj";
var LESSON_START = 6;
var COMMON = words_default.filter((w) => w.length >= 2 && w.length <= 8);
var PUNCT_END = [".", ",", ",", ".", "?", "!", ";", ":"];
function pickWord(rng) {
  const short = rng() < 0.55;
  for (let i = 0; i < 20; i++) {
    const w = pick(rng, COMMON);
    if (!short || w.length <= 5) return w;
  }
  return pick(rng, COMMON);
}
function decorate(words, rng, punctuation, numbers) {
  const out = [];
  let capitalize = punctuation;
  for (let w of words) {
    if (numbers && rng() < 0.12) w = String(Math.floor(rng() * (rng() < 0.5 ? 100 : 1e4)));
    if (punctuation) {
      if (capitalize) w = w[0].toUpperCase() + w.slice(1);
      capitalize = false;
      if (rng() < 0.18) {
        const p2 = pick(rng, PUNCT_END);
        w += p2;
        capitalize = p2 === "." || p2 === "?" || p2 === "!";
      } else if (rng() < 0.04) w = `"${w}"`;
    }
    out.push(w);
  }
  return out;
}
function lessonWords(letters, focus, count, rng) {
  const allowed = new Set(letters);
  const pool = COMMON.filter((w) => w.length >= 3 && w.length <= 7 && [...w].every((c) => allowed.has(c)));
  const withFocus = pool.filter((w) => w.includes(focus));
  const vowels = [...letters].filter((c) => "aeiouy".includes(c));
  const consonants = [...letters].filter((c) => !"aeiouy".includes(c));
  const pseudo = () => {
    let w = "";
    const len = 3 + Math.floor(rng() * 4);
    for (let i = 0; i < len; i++) w += pick(rng, i % 2 === 0 ? consonants : vowels.length ? vowels : consonants);
    if (!w.includes(focus)) w = focus + w.slice(1);
    return w;
  };
  const out = [];
  for (let i = 0; i < count; i++) {
    const useFocus = rng() < 0.5;
    const source = useFocus ? withFocus : pool;
    out.push(source.length >= 8 ? pick(rng, source) : pseudo());
  }
  return out;
}
var TIME_WORDS = 150;
function createPractice(config) {
  const rng = makeRng(config.seed);
  let text;
  let source = null;
  if (config.mode === "quote") {
    const q = pick(rng, QUOTES);
    text = q.text;
    source = q.source;
  } else if (config.mode === "lesson") {
    const letters = config.letters ?? LESSON_ORDER.slice(0, LESSON_START);
    text = lessonWords(letters, config.focus ?? letters[letters.length - 1], config.amount, rng).join(" ");
  } else {
    const n = config.mode === "time" ? TIME_WORDS : config.amount;
    const words = Array.from({ length: n }, () => pickWord(rng));
    text = decorate(words, rng, config.punctuation, config.numbers).join(" ");
  }
  return {
    config,
    text,
    pos: 0,
    errors: 0,
    missedAt: [],
    startAt: null,
    now: 0,
    done: false,
    keys: [],
    stats: emptyStats(),
    lastCorrectAt: null,
    source
  };
}
function pressPractice(s, key, at) {
  if (s.done) return false;
  s.startAt ??= at;
  advancePractice(s, at);
  if (s.done) return false;
  const expected = s.text[s.pos];
  const t = at - s.startAt;
  if (key !== expected) {
    s.errors++;
    if (!s.missedAt.includes(s.pos)) s.missedAt.push(s.pos);
    if (/[a-z]/i.test(expected)) recordError(s.stats, expected.toLowerCase());
    s.keys.push({ at: t, ok: false });
    return false;
  }
  const prev = s.pos > 0 ? s.text[s.pos - 1].toLowerCase() : null;
  const latency = prev && /[a-z]/.test(prev) && s.lastCorrectAt !== null ? at - s.lastCorrectAt : null;
  if (/[a-z]/i.test(expected)) recordCorrect(s.stats, expected.toLowerCase(), prev, latency);
  s.lastCorrectAt = at;
  s.pos++;
  s.keys.push({ at: t, ok: true });
  if (s.config.mode === "time" && s.text.length - s.pos < 60) {
    const rng = makeRng(s.config.seed + s.text.length);
    s.text += " " + decorate(
      Array.from({ length: 50 }, () => pickWord(rng)),
      rng,
      s.config.punctuation,
      s.config.numbers
    ).join(" ");
  }
  if (s.config.mode !== "time" && s.pos >= s.text.length) {
    s.done = true;
    s.now = at;
  }
  return true;
}
function advancePractice(s, at) {
  if (s.done || s.startAt === null) return;
  s.now = Math.max(s.now, at);
  if (s.config.mode === "time" && s.now - s.startAt >= s.config.amount * 1e3) {
    s.done = true;
    s.now = s.startAt + s.config.amount * 1e3;
  }
}
function testId(c) {
  if (c.mode === "quote") return "quote";
  if (c.mode === "lesson") return "lesson";
  return `${c.mode}-${c.amount}${c.punctuation ? "-punct" : ""}${c.numbers ? "-num" : ""}`;
}
function summarizePractice(s) {
  const ms = s.startAt === null ? 0 : Math.max(1, s.now - s.startAt);
  const minutes = ms / 6e4;
  const correct = s.keys.filter((k) => k.ok).length;
  const errors = s.keys.length - correct;
  const secs = Math.max(1, Math.ceil(ms / 1e3));
  const series = [];
  let cumulative = 0;
  for (let i = 0; i < secs; i++) {
    const inSec = s.keys.filter((k) => k.at >= i * 1e3 && k.at < (i + 1) * 1e3);
    const ok = inSec.filter((k) => k.ok).length;
    cumulative += ok;
    series.push({
      second: i + 1,
      wpm: Math.round(cumulative / 5 / ((i + 1) / 60)),
      raw: Math.round(inSec.length / 5 * 60),
      errors: inSec.length - ok
    });
  }
  const raws = series.map((x) => x.raw);
  const mean = raws.reduce((a, b2) => a + b2, 0) / raws.length;
  const sd = Math.sqrt(raws.reduce((a, b2) => a + (b2 - mean) ** 2, 0) / raws.length);
  const slowLetters = Object.entries(s.stats.keys).filter(([, v]) => v.latN >= 2).map(([key, v]) => ({ key, ms: Math.round(v.lat / v.latN) })).sort((a, b2) => b2.ms - a.ms).slice(0, 5);
  return {
    mode: s.config.mode,
    testId: testId(s.config),
    seconds: Math.round(ms / 1e3),
    wpm: minutes ? Math.round(correct / 5 / minutes) : 0,
    raw: minutes ? Math.round(s.keys.length / 5 / minutes) : 0,
    accuracy: s.keys.length ? correct / s.keys.length : 1,
    consistency: mean ? Math.max(0, Math.min(100, Math.round(100 * (1 - sd / mean)))) : 0,
    correct,
    errors,
    series,
    slowLetters,
    source: s.source
  };
}
var LESSON_TARGET = { samples: 20, ms: 330, errorRate: 0.06 };
function lessonFocus(letters, stats) {
  const newest = letters[letters.length - 1];
  if (!letterLearned(newest, stats)) return newest;
  let worst = newest;
  let worstMs = -1;
  for (const k of letters) {
    const v = stats.keys[k];
    const ms = v && v.latN ? v.lat / v.latN : 999;
    if (ms > worstMs) {
      worst = k;
      worstMs = ms;
    }
  }
  return worst;
}
function letterLearned(k, stats) {
  const v = stats.keys[k];
  if (!v || v.n + v.err < LESSON_TARGET.samples || !v.latN) return false;
  return v.lat / v.latN <= LESSON_TARGET.ms && v.err / (v.n + v.err) <= LESSON_TARGET.errorRate;
}
function letterProgress(k, stats) {
  const v = stats.keys[k];
  if (!v) return 0;
  const samples = Math.min(1, (v.n + v.err) / LESSON_TARGET.samples);
  const speed = v.latN ? Math.min(1, LESSON_TARGET.ms / (v.lat / v.latN)) : 0;
  const acc2 = v.n + v.err ? Math.min(1, LESSON_TARGET.errorRate / Math.max(1e-3, v.err / (v.n + v.err))) : 0;
  return Math.min(samples, speed, acc2);
}
function ghostTrack(config, inputs) {
  const s = createPractice(config);
  const track = [];
  const t0 = inputs[0]?.at ?? 0;
  for (const { k, at } of inputs) {
    if (s.done) break;
    pressPractice(s, k, at);
    track.push({ at: at - t0, pos: s.pos });
  }
  return track;
}
function ghostPos(track, t) {
  let lo = 0;
  let hi = track.length - 1;
  if (hi < 0 || t < track[0].at) return 0;
  while (lo < hi) {
    const mid = lo + hi + 1 >> 1;
    if (track[mid].at <= t) lo = mid;
    else hi = mid - 1;
  }
  return track[lo].pos;
}

// packages/engine/src/online.ts
function seedFor(label) {
  let h = 2166136261;
  for (let i = 0; i < label.length; i++) {
    h ^= label.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
var dailyLabel = (d = /* @__PURE__ */ new Date()) => `daily:${d.toISOString().slice(0, 10)}`;
function weeklyLabel(d = /* @__PURE__ */ new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 864e5 + 1) / 7);
  return `weekly:${t.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
function weeklyOaths(label) {
  const rng = makeRng(seedFor(label));
  const out = {};
  for (const id of sample(rng, OATH_IDS, 3)) out[id] = Math.max(1, Math.ceil(rng() * OATHS[id].max));
  return out;
}
function dailyStarter(label) {
  const rng = makeRng(seedFor(`${label}:starter`));
  return STARTER_IDS[Math.floor(rng() * STARTER_IDS.length)];
}
function sharedRunConfig(mode, starter, now = /* @__PURE__ */ new Date()) {
  if (mode === "daily") {
    const label2 = dailyLabel(now);
    return newRunConfig(dailyStarter(label2), seedFor(label2), {}, { mode });
  }
  const label = weeklyLabel(now);
  return newRunConfig(starter, seedFor(label), {}, { mode, oaths: weeklyOaths(label) });
}
var MIN_HUMAN_GAP_MS = 25;
var MAX_FAST_FRACTION = 0.03;
var MAX_FIGHT_WPM = 250;
function sameBonuses(a, b2) {
  return JSON.stringify(a) === JSON.stringify(b2);
}
function bonusesPossible(b2) {
  if (!b2 || typeof b2 !== "object") return false;
  const ranks = {
    vitality: b2.maxHp / 3,
    purse: b2.startCoins / 10,
    momentum: b2.startCombo / 5,
    scholar: Math.round(b2.inkBonus / 0.2),
    reroll: b2.rerolls,
    insight: b2.extraChoices,
    favor: b2.firstBoonRarity,
    "second-wind": b2.secondWind ? 1 : 0
  };
  for (const id of UPGRADE_IDS) {
    const r = ranks[id];
    if (!Number.isInteger(r) || r < 0 || r > UPGRADES[id].costs.length) return false;
  }
  const keepsakes = [
    null,
    ...KEEPSAKE_IDS.flatMap((id) => [0, 1, 2].map((l) => ({ id, uses: l * KEEPSAKE_RUNS_PER_LEVEL })))
  ];
  return keepsakes.some((k) => sameBonuses(bonusesFrom(ranks, k), b2));
}
function configProblem(config) {
  if (!config || typeof config !== "object") return "no config";
  if (!STARTER_IDS.includes(config.starter)) return "unknown keyboard";
  const oaths = config.oaths ?? {};
  for (const [id, lvl] of Object.entries(oaths)) {
    const def = OATHS[id];
    if (!def || !Number.isInteger(lvl) || lvl < 0 || lvl > def.max) return "impossible Oaths";
  }
  const shared = config.mode === "daily" || config.mode === "weekly";
  if (shared) {
    if (!sameBonuses(config.bonuses, NO_BONUSES)) return "shared runs start without bonuses";
    if (Object.keys(config.weak ?? {}).length) return "shared runs use the plain word pool";
  } else if (!bonusesPossible(config.bonuses)) return "impossible bonuses";
  for (const v of Object.values(config.weak ?? {}))
    if (typeof v !== "number" || !Number.isFinite(v)) return "bad config";
  return null;
}
function inhumanTiming(times) {
  if (times.length < 20) return null;
  let fast = 0;
  for (let i = 1; i < times.length; i++)
    if (times[i] - times[i - 1] < MIN_HUMAN_GAP_MS && times[i] >= times[i - 1]) fast++;
  return fast / times.length > MAX_FAST_FRACTION ? `too many keystrokes under ${MIN_HUMAN_GAP_MS} ms apart` : null;
}
function verifyRun(config, actions, now = /* @__PURE__ */ new Date()) {
  if (config.rules !== RULES_VERSION) return { ok: false, reason: "made with an older version of the rules" };
  if (config.gentle) return { ok: false, reason: "gentle pace runs are not ranked" };
  const problem = configProblem(config);
  if (problem) return { ok: false, reason: problem };
  if (config.mode === "daily") {
    const label = dailyLabel(now);
    if (config.seed !== seedFor(label)) return { ok: false, reason: "not today's daily seed" };
    if (config.starter !== dailyStarter(label)) return { ok: false, reason: "not today's keyboard" };
  }
  if (config.mode === "weekly") {
    const label = weeklyLabel(now);
    if (config.seed !== seedFor(label)) return { ok: false, reason: "not this week's seed" };
    if (JSON.stringify(config.oaths) !== JSON.stringify(weeklyOaths(label)))
      return { ok: false, reason: "not this week's Oaths" };
  }
  let machine;
  try {
    machine = RunMachine.replay(config, actions);
  } catch (e) {
    return { ok: false, reason: e instanceof InvalidAction ? `invalid log: ${e.message}` : "replay failed" };
  }
  if (machine.view.kind !== "over") return { ok: false, reason: "the run is not finished" };
  let fight = [];
  for (const a of actions) {
    if (a.t === "key") fight.push(a.at);
    else if (a.t !== "bs" && a.t !== "untarget" && a.t !== "time") {
      const bad2 = inhumanTiming(fight);
      if (bad2) return { ok: false, reason: bad2 };
      fight = [];
    }
  }
  const bad = inhumanTiming(fight);
  if (bad) return { ok: false, reason: bad };
  if (machine.report.fights.some((f) => f.wpm > MAX_FIGHT_WPM)) return { ok: false, reason: "impossible speed" };
  return { ok: true, machine, score: runScore(machine.run) };
}
function replayPractice(config, inputs) {
  const s = createPractice(config);
  let last = -Infinity;
  for (const { k, at } of inputs) {
    if (typeof k !== "string" || k.length !== 1 || !(at >= last)) return null;
    last = at;
    pressPractice(s, k, at);
  }
  if (config.mode === "time" && s.startAt !== null) advancePractice(s, s.startAt + config.amount * 1e3);
  if (!s.done) return null;
  if (inhumanTiming(inputs.map((i) => i.at))) return null;
  return summarizePractice(s);
}
var union = (a = [], b2 = []) => [.../* @__PURE__ */ new Set([...a, ...b2])];
var fastest = (a = 0, b2 = 0) => a && b2 ? Math.min(a, b2) : a || b2;
function maxRecord(a = {}, b2 = {}) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b2)) out[k] = Math.max(out[k] ?? 0, v);
  return out;
}
function mergeMeta(older, newer, firstSignIn = false) {
  const a = migrateMeta(older);
  const b2 = migrateMeta(newer);
  const prophecies = { ...b2.prophecies };
  for (const [id, date] of Object.entries(a.prophecies))
    if (!prophecies[id] || date < prophecies[id]) prophecies[id] = date;
  return {
    ...b2,
    runs: firstSignIn ? a.runs + b2.runs : Math.max(a.runs, b2.runs),
    wins: firstSignIn ? a.wins + b2.wins : Math.max(a.wins, b2.wins),
    bestAct: Math.max(a.bestAct, b2.bestAct),
    bestScore: Math.max(a.bestScore, b2.bestScore),
    fastestWinMs: fastest(a.fastestWinMs, b2.fastestWinMs),
    maxHeatWon: Math.max(a.maxHeatWon, b2.maxHeatWon),
    unlocked: union(a.unlocked, b2.unlocked),
    prologueDone: a.prologueDone || b2.prologueDone,
    ink: firstSignIn ? a.ink + b2.ink : b2.ink,
    leaf: firstSignIn ? a.leaf + b2.leaf : b2.leaf,
    seals: firstSignIn ? a.seals + b2.seals : b2.seals,
    upgrades: maxRecord(a.upgrades, b2.upgrades),
    keepsakes: union(a.keepsakes, b2.keepsakes),
    keepsakeUses: maxRecord(a.keepsakeUses, b2.keepsakeUses),
    prophecies,
    codex: {
      enemies: maxRecord(a.codex.enemies, b2.codex.enemies),
      bosses: maxRecord(a.codex.bosses, b2.codex.bosses),
      events: union(a.codex.events, b2.codex.events),
      boons: union(a.codex.boons, b2.codex.boons)
    },
    winsByStarter: maxRecord(a.winsByStarter, b2.winsByStarter),
    practice: {
      ...b2.practice,
      best: maxRecord(a.practice.best, b2.practice.best),
      lessonLetters: Math.max(a.practice.lessonLetters, b2.practice.lessonLetters),
      streak: Math.max(a.practice.streak, b2.practice.streak)
    },
    heard: union(a.heard, b2.heard),
    trialsPassed: union(a.trialsPassed, b2.trialsPassed)
  };
}
function mergeStatsFor(older, newer, firstSignIn = false) {
  return firstSignIn ? mergeStats(structuredClone(newer), older) : structuredClone(newer);
}
export {
  ACTS,
  ACT_BASE,
  BASE_HP,
  BLACKOUT_VISIBLE_MS,
  BLESSINGS,
  BLESSING_IDS,
  BOSSES,
  BOSS_BASE,
  BOSS_POOLS,
  BOSS_RELIC,
  BURN_PER_EMBER,
  COMBO_TIERS,
  CURSES,
  ELITES,
  EVENTS,
  EVENT_IDS,
  FOLIO_TYPO_HP,
  FROST_PUSH_MS,
  GENTLE_HP,
  GENTLE_SPEED,
  InvalidAction,
  KEEPSAKES,
  KEEPSAKE_IDS,
  KEEPSAKE_RUNS_PER_LEVEL,
  KEYBOARD_MODES,
  LESSON_ORDER,
  LESSON_START,
  LESSON_TARGET,
  MASTERY_NAMES,
  MASTERY_RULES,
  MAX_HEAT,
  MAX_LATENCY_MS,
  MAX_MINIONS,
  MAX_MODS_PER_KEY,
  MINION,
  MIN_HUMAN_GAP_MS,
  MODS,
  MOD_IDS,
  MUSES,
  MUSE_IDS,
  NO_BONUSES,
  OATHS,
  OATH_IDS,
  POTENCY,
  PRACTICE_INK_PER_DAY,
  PROPHECIES,
  PROPHECY_BY_ID,
  PUNCTUATION,
  QUOTES,
  RARITY_NAMES,
  RELICS,
  RELIC_IDS,
  REROLL_BASE,
  ROOMS_PER_ACT,
  ROSTER,
  RULES_VERSION,
  RunMachine,
  SAND_SECONDS,
  SEALS_PER_LEAF,
  SHIFT_WARN_MS,
  SPARK_DAMAGE,
  STARTERS,
  STARTER_IDS,
  STEP_MS,
  TRAIT_EVERY,
  TRIALS,
  TRIAL_BY_ID,
  TRIAL_MS,
  UNLOCK_ACT,
  UNLOCK_COINS,
  UPGRADES,
  UPGRADE_IDS,
  words_default as WORDS,
  WordBank,
  accuracy,
  advancePractice,
  applyUnlocks,
  archivistLine,
  awardRun,
  backspace,
  blackoutVisibleMs,
  bonusesFrom,
  bonusesPossible,
  buyUpgrade,
  cancelTarget,
  checkProphecies,
  clampOaths,
  comboTier,
  createCombat,
  createPractice,
  dailyLabel,
  dailyStarter,
  defaultMeta,
  deriveSeed,
  eligibleDuos,
  emptyStats,
  fightCoins,
  ghostPos,
  ghostTrack,
  heat,
  heatCap,
  inkFor,
  installMod,
  intentRate,
  isDuo,
  keepsakeLevel,
  keyMastery,
  keyMatches,
  keyWeakness,
  leafFor,
  lessonFocus,
  lessonWords,
  letterLearned,
  letterProgress,
  letterShare,
  makeEncounter,
  makeRng,
  mergeMeta,
  mergeStats,
  mergeStatsFor,
  migrateMeta,
  modsOn,
  museName,
  museOffers,
  musesHeld,
  nemesisBigram,
  newRun,
  newRunConfig,
  nextCost,
  oath,
  pick,
  playRun,
  pressKey,
  pressPractice,
  priceFactor,
  randInt,
  rankOf,
  recordCorrect,
  recordError,
  recordPractice,
  relicOffers,
  removeMod,
  replayPractice,
  resolveWord,
  rollDoors,
  rollRarity,
  rollShop,
  runBonusesFor,
  runScore,
  sample,
  sandLimitMs,
  seedFor,
  sharedRunConfig,
  shuffle,
  summarizePractice,
  target,
  testId,
  tick,
  topWeakKeys,
  totalCorrect,
  tradeSeals,
  verifyRun,
  weeklyLabel,
  weeklyOaths,
  wpm
};
