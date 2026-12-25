// ../../dev/shm/roguefut_work/RogueFut/src/core/types.ts
var RNG_STREAMS = [
  "partido",
  "duelo",
  "tienda",
  "sobres",
  "cosmetico"
];

// ../../dev/shm/roguefut_work/RogueFut/src/core/rng.ts
function hashSeed(input) {
  const str = String(input);
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return h >>> 0;
}
function deriveStreamSeed(masterSeed, stream) {
  const baseHash = hashSeed(masterSeed);
  const streamSalt = hashSeed(`roguefut::stream::${stream}`);
  let mixed = (baseHash ^ Math.imul(streamSalt, 2654435761)) >>> 0;
  mixed ^= mixed >>> 16;
  mixed = Math.imul(mixed, 2246822507) >>> 0;
  mixed ^= mixed >>> 13;
  return mixed >>> 0;
}
var Mulberry32Stream = class _Mulberry32Stream {
  constructor(seed, initialCalls = 0) {
    this.state = seed >>> 0;
    this.calls = initialCalls;
  }
  /**
   * Returns a deterministic float in [0, 1).
   */
  next() {
    this.state = this.state + 1831565813 | 0;
    this.calls += 1;
    let t = Math.imul(this.state ^ this.state >>> 15, this.state | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  /**
   * Returns a deterministic integer in [min, max] (inclusive).
   */
  nextInt(min, max) {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    if (hi < lo) {
      throw new Error(`Invalid nextInt bounds: [${min}, ${max}]`);
    }
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }
  /**
   * Returns a deterministic float in [min, max].
   */
  nextFloat(min, max) {
    return min + this.next() * (max - min);
  }
  /**
   * Deterministically picks one element from a non-empty array.
   */
  pick(items) {
    if (items.length === 0) {
      throw new Error("Cannot pick from an empty array");
    }
    return items[this.nextInt(0, items.length - 1)];
  }
  snapshot() {
    return { state: this.state >>> 0, calls: this.calls };
  }
  static fromSnapshot(snapshot) {
    return new _Mulberry32Stream(snapshot.state, snapshot.calls);
  }
};
var RogueFutRng = class _RogueFutRng {
  constructor(masterSeed = "ROGUEFUT-V1", snapshots) {
    this.masterSeed = String(masterSeed);
    this.streams = {
      partido: snapshots ? Mulberry32Stream.fromSnapshot(snapshots.partido) : new Mulberry32Stream(deriveStreamSeed(this.masterSeed, "partido")),
      duelo: snapshots ? Mulberry32Stream.fromSnapshot(snapshots.duelo) : new Mulberry32Stream(deriveStreamSeed(this.masterSeed, "duelo")),
      tienda: snapshots ? Mulberry32Stream.fromSnapshot(snapshots.tienda) : new Mulberry32Stream(deriveStreamSeed(this.masterSeed, "tienda")),
      sobres: snapshots ? Mulberry32Stream.fromSnapshot(snapshots.sobres) : new Mulberry32Stream(deriveStreamSeed(this.masterSeed, "sobres")),
      cosmetico: snapshots ? Mulberry32Stream.fromSnapshot(snapshots.cosmetico) : new Mulberry32Stream(deriveStreamSeed(this.masterSeed, "cosmetico"))
    };
  }
  stream(name) {
    return this.streams[name];
  }
  snapshot() {
    const out = {};
    for (const name of RNG_STREAMS) {
      out[name] = this.streams[name].snapshot();
    }
    return out;
  }
  clone() {
    return new _RogueFutRng(this.masterSeed, this.snapshot());
  }
};

// ../../dev/shm/roguefut_work/RogueFut/src/core/daily.ts
function clampAttributeLocal(value) {
  return Math.max(1, Math.min(99, Math.round(value)));
}
function round2Local(value) {
  return Math.round(value * 100) / 100;
}
function createMutatorRngStream(seed, division, matchNumber, chanceNumber = 0, scope = "mutator") {
  return new Mulberry32Stream(
    deriveStreamSeed(
      `${seed}::MUTATOR::${scope}::D${division}::M${matchNumber}::C${chanceNumber}`,
      "partido"
    )
  );
}
var DAILY_MUTATORS = [
  {
    id: "DIA_DEL_BARRO",
    titulo: {
      es: "D\xEDa del Barro",
      en: "Muddy Pitch"
    },
    titularPrensa: {
      es: "EL BARRO IGUALA EL F\xDATBOL",
      en: "MUD LEVELS THE PITCH"
    },
    descripcion: {
      es: "Tus cromos ganan +15 F\xEDsico y pierden 10 Calidad.",
      en: "Your cards gain +15 Physical and lose 10 Quality."
    },
    transformCard: (card) => ({
      ...card,
      attributes: {
        ...card.attributes,
        calidad: clampAttributeLocal(card.attributes.calidad - 10),
        fisico: clampAttributeLocal(card.attributes.fisico + 15)
      }
    })
  },
  {
    id: "FIEBRE_DE_GOLES",
    titulo: {
      es: "Fiebre de Goles",
      en: "Goal Fever"
    },
    titularPrensa: {
      es: "LLUVIA DE GOLES EN AMBAS \xC1REAS",
      en: "GOAL FEST AT BOTH ENDS"
    },
    descripcion: {
      es: "El rival marca 1 gol m\xE1s en cada partido, pero todas tus jugadas tienen \xD71,3 de Mult base.",
      en: "The rival scores 1 more goal each match, but all your plays get \xD71.3 base Mult."
    },
    onMatchOutcome: (ctx) => {
      if (ctx.phase !== "KICKOFF") return;
      return {
        golesRival: Math.min(4, ctx.golesRival + 1)
      };
    },
    modificarPeligro: (ctx) => {
      if (ctx.phase !== "PRE_PERKS") return;
      return {
        mult: round2Local(ctx.mult * 1.3)
      };
    }
  },
  {
    id: "BOLSILLOS_LLENOS",
    titulo: {
      es: "Bolsillos Llenos",
      en: "Deep Pockets"
    },
    titularPrensa: {
      es: "PRIMA EXTRA ANTES DEL PITIDO",
      en: "CASH INJECTION AT KICKOFF"
    },
    descripcion: {
      es: "Empiezas con 10 monedas (4 m\xE1s de lo normal), pero la Barra Rival sube un 15 %.",
      en: "You start with 10 coins (4 more than usual), but the Rival Bar rises 15%."
    },
    startingCoins: 10,
    onMatchOutcome: (ctx) => {
      if (ctx.phase !== "KICKOFF") return;
      return {
        barraRivalMultiplier: 1.15
      };
    }
  },
  {
    id: "CESPED_RAPIDO",
    titulo: {
      es: "C\xE9sped R\xE1pido",
      en: "Fast Turf"
    },
    titularPrensa: {
      es: "EL BAL\xD3N CORRE COMO UN COHETE",
      en: "LIGHTNING-FAST SURFACE"
    },
    descripcion: {
      es: "Todas tus jugadas ganan +25 de Pegada base, pero la Barra Rival sube un 15 %.",
      en: "All your plays gain +25 base Power, but the Rival Bar rises 15%."
    },
    modificarPeligro: (ctx) => {
      if (ctx.phase !== "PRE_PERKS") return;
      return {
        fichas: round2Local(ctx.fichas + 25)
      };
    },
    onMatchOutcome: (ctx) => {
      if (ctx.phase !== "KICKOFF") return;
      return {
        barraRivalMultiplier: 1.15
      };
    }
  },
  {
    id: "ESTADIO_CALDERA",
    titulo: {
      es: "Estadio Caldera",
      en: "Cauldron Stadium"
    },
    titularPrensa: {
      es: "AMBIENTE EL\xC9CTRICO EN LA GRADA",
      en: "BOILING CROWD ATMOSPHERE"
    },
    descripcion: {
      es: "Todas tus jugadas suman +0,35 de Mult y tus cromos ganan +10 Mentalidad, pero pierden 10 F\xEDsico.",
      en: "All your plays add +0.35 Mult and your cards gain +10 Mentality, but lose 10 Physical."
    },
    transformCard: (card) => ({
      ...card,
      attributes: {
        ...card.attributes,
        fisico: clampAttributeLocal(card.attributes.fisico - 10),
        mentalidad: clampAttributeLocal(card.attributes.mentalidad + 10)
      }
    }),
    modificarPeligro: (ctx) => {
      if (ctx.phase !== "PRE_PERKS") return;
      return {
        mult: round2Local(ctx.mult + 0.35)
      };
    }
  },
  {
    id: "CATENACCIO_EXTREMO",
    titulo: {
      es: "Catenaccio Extremo",
      en: "Extreme Catenaccio"
    },
    titularPrensa: {
      es: "\xA1El m\xEDster aparca el autob\xFAs! Hoy todo el equipo baja a defender",
      en: "The gaffer parks the bus! Everyone drops back to defend today"
    },
    descripcion: {
      es: "Todos tus MED y DEL pasan a jugar como DEF (solo juegan DEF y POR); cada DEF en la cadena suma +0,20 Mult.",
      en: "All your MIDs and FWDs switch to play as DEF (only DEF and GK can play); each DEF in the chain adds +0.20 Mult."
    },
    transformCard: (card) => card.position === "MED" || card.position === "DEL" ? { ...card, position: "DEF" } : card,
    filtrarCartas: (ctx) => {
      const disabledCardIds = ctx.squad.filter((c) => c.position !== "DEF" && c.position !== "POR").map((c) => c.id);
      const chainValid = ctx.chain.every(
        (c) => c.position === "DEF" || c.position === "POR"
      );
      return {
        disabledCardIds,
        chainValid,
        ...!chainValid ? {
          reason: {
            es: "Solo cartas DEF y POR pueden formar parte de la cadena.",
            en: "Only DEF and GK cards can be part of the chain."
          }
        } : {}
      };
    },
    modificarPeligro: (ctx) => {
      if (ctx.phase !== "PRE_PERKS") return;
      const defCount = ctx.chain.filter((c) => c.position === "DEF").length;
      if (defCount === 0) return;
      return {
        mult: round2Local(ctx.mult + 0.2 * defCount)
      };
    }
  },
  {
    id: "BANCARROTA_TOTAL",
    titulo: {
      es: "Bancarrota Total",
      en: "Total Bankruptcy"
    },
    titularPrensa: {
      es: "\xA1Hacienda interviene el club! Cero fichajes: ganas con lo que tienes",
      en: "Tax inspectors seize the club! Zero signings: win with what you have"
    },
    descripcion: {
      es: "La tienda est\xE1 cerrada y se salta autom\xE1ticamente sin recompensa: juegas toda la run con el 11 inicial.",
      en: "The shop is closed and skipped automatically with no reward: play the entire run with your starting XI."
    },
    reglasTienda: () => ({
      closed: true,
      disableSkipRewards: true
    })
  },
  {
    id: "MUERTE_SUBITA_EXTREMA",
    titulo: {
      es: "Muerte S\xFAbita Extrema",
      en: "Extreme Sudden Death"
    },
    titularPrensa: {
      es: "\xA1La liga recorta el tiempo! Solo 2 ocasiones por partido",
      en: "The league cuts match time! Only 2 chances per match"
    },
    descripcion: {
      es: "Solo 2 ocasiones por partido en vez de 4 y el rival nunca supera los 2 goles iniciales. Si hay empate tras las 2, se juega la pr\xF3rroga normal (gol de oro).",
      en: "Only 2 chances per match instead of 4 and the opponent never starts with more than 2 goals. If tied after 2, normal extra time (golden goal) is played."
    },
    modificarOcasiones: () => 2,
    onMatchOutcome: (ctx) => {
      if (ctx.phase !== "KICKOFF") return;
      return {
        golesRival: Math.min(2, ctx.golesRival)
      };
    }
  },
  {
    id: "BALON_DE_PLOMO",
    titulo: {
      es: "Bal\xF3n de Plomo",
      en: "Lead Ball"
    },
    titularPrensa: {
      es: "\xA1Balones empapados de plomo! Chutar cuesta el doble",
      en: "Lead-soaked match balls! Shooting takes twice the punch"
    },
    descripcion: {
      es: "La Calidad base de cada cromo se reduce a la mitad y solo es GOL si el multiplicador total es \u2265 \xD72,0 (si no, como m\xE1ximo PALO).",
      en: "Every card's base Quality is halved, and a shot can only score a GOAL if total multiplier is \u2265 \xD72.0 (otherwise post at best)."
    },
    transformCard: (card) => ({
      ...card,
      attributes: {
        ...card.attributes,
        calidad: clampAttributeLocal(card.attributes.calidad * 0.5)
      }
    }),
    onChanceResolved: (ctx) => {
      if (ctx.record.duel.outcome === "GOL" && ctx.record.calculation.finalMult < 2) {
        return { overrideOutcome: "PALO" };
      }
    }
  }
];
var DAILY_MUTATOR_BY_ID = new Map(
  DAILY_MUTATORS.map((m) => [m.id, m])
);
function getMutatorById(modifierId, override) {
  if (override) return override;
  if (!modifierId) return null;
  return DAILY_MUTATOR_BY_ID.get(modifierId) ?? null;
}
var DAILY_EPOCH_UTC = "2026-01-01";
var CATALOG_VERSION = 2;
var DAILY_MODIFIER_ORDER = [
  "DIA_DEL_BARRO",
  "FIEBRE_DE_GOLES",
  "BOLSILLOS_LLENOS",
  "CESPED_RAPIDO",
  "ESTADIO_CALDERA"
];
var DAILY_MODIFIER_ORDER_V2 = [
  "DIA_DEL_BARRO",
  "CATENACCIO_EXTREMO",
  "FIEBRE_DE_GOLES",
  "BANCARROTA_TOTAL",
  "BOLSILLOS_LLENOS",
  "MUERTE_SUBITA_EXTREMA",
  "CESPED_RAPIDO",
  "BALON_DE_PLOMO",
  "ESTADIO_CALDERA"
];
var DAILY_CATALOG_ERAS = [
  {
    version: 1,
    effectiveFromUtc: DAILY_EPOCH_UTC,
    mutatorIds: DAILY_MODIFIER_ORDER
  },
  {
    version: CATALOG_VERSION,
    effectiveFromUtc: "2026-11-30",
    mutatorIds: DAILY_MODIFIER_ORDER_V2
  }
];
function buildLocalizedEntry(mutator, lang) {
  return {
    title: mutator.titulo[lang] ?? mutator.titulo.es,
    headline: mutator.titularPrensa[lang] ?? mutator.titularPrensa.es,
    description: mutator.descripcion[lang] ?? mutator.descripcion.es
  };
}
var ALL_DAILY_MODIFIER_IDS = DAILY_MUTATORS.map(
  (m) => m.id
);
var DAILY_MODIFIER_TEXTS = ALL_DAILY_MODIFIER_IDS.reduce((acc, id) => {
  const mutator = DAILY_MUTATOR_BY_ID.get(id);
  acc[id] = {
    es: buildLocalizedEntry(mutator, "es"),
    en: buildLocalizedEntry(mutator, "en")
  };
  return acc;
}, {});
var DAILY_MODIFIERS = ALL_DAILY_MODIFIER_IDS.map((id) => ({
  id,
  title: DAILY_MODIFIER_TEXTS[id].es.title,
  headline: DAILY_MODIFIER_TEXTS[id].es.headline ?? DAILY_MODIFIER_TEXTS[id].es.title,
  description: DAILY_MODIFIER_TEXTS[id].es.description
}));
function getDailyModifierTexts(modifierId, lang = "es") {
  const entry = DAILY_MODIFIER_TEXTS[modifierId];
  return entry[lang] ?? entry.es;
}
function getDailyDateKeyUtc(date = /* @__PURE__ */ new Date()) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
function getDailySeedForDate(dateKey = getDailyDateKeyUtc()) {
  const trimmed = dateKey.trim().toUpperCase();
  if (trimmed.startsWith("DAILY-")) {
    return trimmed;
  }
  return `DAILY-${trimmed}`;
}
function parseDateKeyFromDailySeed(seedOrDateKey) {
  const trimmed = seedOrDateKey.trim().toUpperCase();
  if (trimmed.startsWith("DAILY-")) {
    return trimmed.slice("DAILY-".length);
  }
  return trimmed;
}
var MS_PER_DAY = 864e5;
function parseUtcDateKeyToMs(dateKeyUtc) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKeyUtc.trim());
  if (!match) {
    return parseUtcDateKeyToMs(getDailyDateKeyUtc());
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Date.UTC(year, month - 1, day, 0, 0, 0, 0);
}
function daysSinceFixedDateUtc(dateKeyUtc, epochUtc = DAILY_EPOCH_UTC) {
  return Math.floor((parseUtcDateKeyToMs(dateKeyUtc) - parseUtcDateKeyToMs(epochUtc)) / MS_PER_DAY);
}
function resolveDailyCatalogEra(dateKeyUtc, eras = DAILY_CATALOG_ERAS) {
  const sorted = [...eras].sort(
    (a, b) => a.effectiveFromUtc.localeCompare(b.effectiveFromUtc)
  );
  let active = sorted[0];
  for (const era of sorted) {
    if (era.effectiveFromUtc <= dateKeyUtc) {
      active = era;
    }
  }
  return active;
}
function selectDailyMutatorForDate(dateKeyUtc, eras = DAILY_CATALOG_ERAS) {
  const era = resolveDailyCatalogEra(dateKeyUtc, eras);
  const dayIndex = daysSinceFixedDateUtc(dateKeyUtc, DAILY_EPOCH_UTC);
  const n = era.mutatorIds.length;
  const idx = (dayIndex % n + n) % n;
  const mutatorId = era.mutatorIds[idx];
  const mutator = DAILY_MUTATOR_BY_ID.get(mutatorId) ?? DAILY_MUTATORS[0];
  return {
    mutator,
    catalogVersion: era.version,
    dayIndex
  };
}
function resolveDailyContextForServerDate(serverNow) {
  const dateKey = getDailyDateKeyUtc(serverNow);
  const { mutator, catalogVersion } = selectDailyMutatorForDate(dateKey);
  return {
    dateKey,
    dailySeed: getDailySeedForDate(dateKey),
    catalogVersion,
    modifierId: mutator.id
  };
}
function getDailyChallengeMeta(seedOrDateKey = getDailyDateKeyUtc(), forcedModifierId) {
  const dailySeed = getDailySeedForDate(seedOrDateKey);
  const dateKey = parseDateKeyFromDailySeed(dailySeed);
  const { mutator: calendarMutator, catalogVersion } = selectDailyMutatorForDate(dateKey);
  const resolvedMutator = (forcedModifierId ? DAILY_MUTATOR_BY_ID.get(forcedModifierId) : null) ?? calendarMutator;
  const modId = resolvedMutator.id;
  const esText = getDailyModifierTexts(modId, "es");
  return {
    dateKey,
    dailySeed,
    catalogVersion,
    modifierId: modId,
    modifierTitle: esText.title,
    modifierHeadline: esText.headline ?? esText.title,
    modifierDescription: esText.description
  };
}
function applyDailyModifierToCard(card, modifierId, mutatorOverride) {
  const mutator = getMutatorById(modifierId, mutatorOverride);
  if (!mutator?.transformCard) return card;
  return mutator.transformCard(card);
}

// ../../dev/shm/roguefut_work/RogueFut/src/core/data/perksData.ts
var PERK_RARITY_PRICE = {
  COMUN: 6,
  RARA: 9,
  LEGENDARIA: 14
};
var PERK_BALANCE = {
  RONDO_ETERNO: {
    rarity: "COMUN",
    archetype: "TIKI_TAKA",
    initialChips: 10,
    stepChips: 12,
    maxChips: 120
  },
  CAZAGOLES_CONTRA: {
    rarity: "RARA",
    archetype: "CONTRAGOLPE",
    initialMult: 0,
    multPerGoal: 0.07,
    maxMult: 2
  },
  FORTIN_INEXPUGNABLE: {
    rarity: "RARA",
    archetype: "MURO",
    initialChips: 15,
    stepChips: 12,
    minDefInPlay: 2,
    maxChips: 120
  },
  CLAUSULA_RESCISION: {
    rarity: "RARA",
    archetype: "ESTRELLAS",
    initialMult: 0,
    stepMult: 0.1,
    maxMult: 2,
    maxStacks: 20
  },
  METRONOMO_CENTRO: {
    rarity: "RARA",
    archetype: "TIKI_TAKA",
    minCards: 4,
    minMed: 2,
    multBonus: 1
  },
  CAJA_B_MASIA: {
    rarity: "RARA",
    archetype: "TIKI_TAKA",
    bonusCoins: 4
  },
  CEREBRO_TOTAL: {
    rarity: "LEGENDARIA",
    archetype: "TIKI_TAKA",
    exactCards: 5,
    minMed: 3,
    multFactor: 2
  },
  BALON_EN_LARGO: {
    rarity: "COMUN",
    archetype: "CONTRAGOLPE",
    minCards: 2,
    maxCards: 3,
    chipsBonus: 35
  },
  ZANCADA_SUPERSONICA: {
    rarity: "RARA",
    archetype: "CONTRAGOLPE",
    maxCards: 3,
    minFisico: 75,
    multBonus: 0.8
  },
  CONTRAGOLPE_QUIRURGICO: {
    rarity: "LEGENDARIA",
    archetype: "CONTRAGOLPE",
    minCards: 2,
    maxCards: 3,
    multFactor: 1.7
  },
  DOBLE_CERROJO: {
    rarity: "COMUN",
    archetype: "MURO",
    chipsPerDefPor: 16
  },
  HORMIGON_ARMADO: {
    rarity: "RARA",
    archetype: "MURO",
    rivalBarraPct: -0.22,
    minDefPor: 2
  },
  BUS_DOS_PISOS: {
    rarity: "LEGENDARIA",
    archetype: "MURO",
    minDefPor: 3,
    multFactor: 1.75
  },
  OJEADOR_ELITE: {
    rarity: "COMUN",
    archetype: "ESTRELLAS",
    discountCoins: 2,
    minPrice: 1
  },
  EGO_GALACTICO: {
    rarity: "RARA",
    archetype: "ESTRELLAS",
    maxCards: 2,
    multBonus: 1.15
  },
  TRIDENTE_GALACTICO: {
    rarity: "LEGENDARIA",
    archetype: "ESTRELLAS",
    exactCards: 3,
    multFactor: 1.8
  }
};
function getLocalizedPerkText(perk, lang = "es") {
  const localized = perk.i18n?.[lang];
  if (localized) return localized;
  return { name: perk.name, description: perk.description };
}
function getScaledPerkValue(perk, totalRunGoals = 0) {
  const stacks = Math.max(0, perk.scalingStacks ?? 0);
  switch (perk.specialEffect) {
    case "RONDO_ETERNO_PARED_CONTROL":
      return Math.min(
        PERK_BALANCE.RONDO_ETERNO.maxChips,
        PERK_BALANCE.RONDO_ETERNO.initialChips + stacks * PERK_BALANCE.RONDO_ETERNO.stepChips
      );
    case "CAZAGOLES_CONTRA_GOALS_MULT":
      return Math.min(
        PERK_BALANCE.CAZAGOLES_CONTRA.maxMult,
        Math.round(
          (PERK_BALANCE.CAZAGOLES_CONTRA.initialMult + Math.max(0, totalRunGoals) * PERK_BALANCE.CAZAGOLES_CONTRA.multPerGoal + Number.EPSILON) * 100
        ) / 100
      );
    case "FORTIN_INEXPUGNABLE_2DEF_WIN":
      return Math.min(
        PERK_BALANCE.FORTIN_INEXPUGNABLE.maxChips,
        PERK_BALANCE.FORTIN_INEXPUGNABLE.initialChips + stacks * PERK_BALANCE.FORTIN_INEXPUGNABLE.stepChips
      );
    case "CLAUSULA_RESCISION_SHOP_MULT":
      return Math.min(
        PERK_BALANCE.CLAUSULA_RESCISION.maxMult,
        Math.round(
          (PERK_BALANCE.CLAUSULA_RESCISION.initialMult + stacks * PERK_BALANCE.CLAUSULA_RESCISION.stepMult + Number.EPSILON) * 100
        ) / 100
      );
    default:
      return perk.value;
  }
}
function getPerkArchetype(perk) {
  return perk.archetype ?? "FLEX";
}
function getPerkPurchasePrice(perk) {
  const rarity = perk.rarity ?? "COMUN";
  return PERK_RARITY_PRICE[rarity];
}
function getPerkSellPrice(perk) {
  return Math.floor(getPerkPurchasePrice(perk) / 2);
}
var PERK_CATALOG = [
  // [0] C1
  {
    id: "perk-botas-hierro",
    name: "Botas de Hierro",
    description: "+25 PEGADA base a cada cadena ofensiva.",
    operation: "+fichas",
    value: 25,
    rarity: "COMUN",
    archetype: "MURO",
    i18n: {
      es: {
        name: "Botas de Hierro",
        description: "+25 PEGADA base a cada cadena ofensiva."
      },
      en: {
        name: "Iron Boots",
        description: "+25 base POWER to every attacking chain."
      }
    }
  },
  // [1] C2
  {
    id: "perk-pizarra-tactica",
    name: "Pizarra T\xE1ctica",
    description: "+0.40 Mult sumado secuencialmente.",
    operation: "+mult",
    value: 0.4,
    rarity: "COMUN",
    archetype: "TIKI_TAKA",
    i18n: {
      es: {
        name: "Pizarra T\xE1ctica",
        description: "+0.40 Mult sumado secuencialmente."
      },
      en: {
        name: "Tactical Whiteboard",
        description: "+0.40 Mult added sequentially."
      }
    }
  },
  // [2] R1
  {
    id: "perk-doble-punta",
    name: "Doble Punta",
    description: "x1.50 Mult aplicado en su hueco.",
    operation: "x_mult",
    value: 1.5,
    rarity: "RARA",
    archetype: "CONTRAGOLPE",
    i18n: {
      es: {
        name: "Doble Punta",
        description: "x1.50 Mult aplicado en su hueco."
      },
      en: {
        name: "Twin Strikers",
        description: "x1.50 Mult applied in its slot."
      }
    }
  },
  // [3] R2
  {
    id: "perk-presion-alta",
    name: "Presi\xF3n Alta",
    description: "Reduce la Barra Rival un 18%.",
    operation: "rival_barra_pct",
    value: -0.18,
    rarity: "RARA",
    archetype: "CONTRAGOLPE",
    i18n: {
      es: {
        name: "Presi\xF3n Alta",
        description: "Reduce la Barra Rival un 18%."
      },
      en: {
        name: "High Press",
        description: "Reduces the Rival Bar by 18%."
      }
    }
  },
  // [4] C3
  {
    id: "perk-bombonera",
    name: "Factor Estadio",
    description: "+20 PEGADA en partidos jugados en casa.",
    operation: "+fichas",
    value: 20,
    rarity: "COMUN",
    archetype: "FLEX",
    specialEffect: "FACTOR_ESTADIO_HOME_20",
    i18n: {
      es: {
        name: "Factor Estadio",
        description: "+20 PEGADA en partidos jugados en casa."
      },
      en: {
        name: "Home Fortress",
        description: "+20 POWER in home matches."
      }
    }
  },
  // [5] L1
  {
    id: "perk-contraataque",
    name: "Contra Letal",
    description: "x2.00 Mult (amplifica los +Mult previos).",
    operation: "x_mult",
    value: 2,
    rarity: "LEGENDARIA",
    archetype: "CONTRAGOLPE",
    i18n: {
      es: {
        name: "Contra Letal",
        description: "x2.00 Mult (amplifica los +Mult previos)."
      },
      en: {
        name: "Lethal Counter",
        description: "x2.00 Mult (amplifies prior +Mult bonuses)."
      }
    }
  },
  // [6] R3
  {
    id: "perk-charla-vestuario",
    name: "Charla de Vestuario",
    description: "+0.65 Mult sumado en su hueco de talentos.",
    operation: "+mult",
    value: 0.65,
    rarity: "RARA",
    archetype: "FLEX",
    i18n: {
      es: {
        name: "Charla de Vestuario",
        description: "+0.65 Mult sumado en su hueco de talentos."
      },
      en: {
        name: "Locker Room Talk",
        description: "+0.65 Mult added in its talent slot."
      }
    }
  },
  // [7] L2
  {
    id: "perk-balon-oro",
    name: "Bal\xF3n de Oro",
    description: "x2.25 Mult legendario en el remate.",
    operation: "x_mult",
    value: 2.25,
    rarity: "LEGENDARIA",
    archetype: "ESTRELLAS",
    i18n: {
      es: {
        name: "Bal\xF3n de Oro",
        description: "x2.25 Mult legendario en el remate."
      },
      en: {
        name: "Golden Ball",
        description: "Legendary x2.25 Mult in its slot."
      }
    }
  },
  // [8] R23
  {
    id: "perk-el-maletin",
    name: "El Malet\xEDn",
    description: "Reduce un 15% la Barra de Defensa rival desde el pitido inicial.",
    operation: "rival_barra_pct",
    value: -0.15,
    rarity: "RARA",
    archetype: "FLEX",
    specialEffect: "MALETIN_KICKOFF_15",
    i18n: {
      es: {
        name: "El Malet\xEDn",
        description: "Reduce un 15% la Barra de Defensa rival desde el pitido inicial."
      },
      en: {
        name: "The Briefcase",
        description: "Reduces the Rival Defense Bar by 15% from kickoff."
      }
    }
  },
  // [9] L3
  {
    id: "perk-ruleta-mister",
    name: "Ruleta Rusa del M\xEDster",
    description: "50% de probabilidad de multiplicar el Peligro x3.0; 50% de disparo al palo.",
    operation: "x_mult",
    value: 3,
    rarity: "LEGENDARIA",
    archetype: "FLEX",
    specialEffect: "RULETA_X3_OR_PALO",
    i18n: {
      es: {
        name: "Ruleta Rusa del M\xEDster",
        description: "50% de probabilidad de multiplicar el Peligro x3.0; 50% de disparo al palo."
      },
      en: {
        name: "Gaffer's Russian Roulette",
        description: "50% chance to multiply Danger by x3.0; 50% forced hit off the post."
      }
    }
  },
  // [10] R4
  {
    id: "perk-falso-9",
    name: "Falso 9",
    description: "Tu MED con mayor Calidad en la jugada cuenta tambi\xE9n como DEL (+50% Calidad si remata al final, +25% en otra posici\xF3n).",
    operation: "+fichas",
    value: 0,
    rarity: "RARA",
    archetype: "TIKI_TAKA",
    specialEffect: "FALSO_9",
    i18n: {
      es: {
        name: "Falso 9",
        description: "Tu MED con mayor Calidad en la jugada cuenta tambi\xE9n como DEL (+50% Calidad si remata al final, +25% en otra posici\xF3n)."
      },
      en: {
        name: "False 9",
        description: "Your highest-Quality MID in play also counts as FWD (+50% QUA if finishing last, +25% otherwise)."
      }
    }
  },
  // [11] R5
  {
    id: "perk-inyeccion-milagrosa",
    name: "Inyecci\xF3n Milagrosa",
    description: "Revive hasta 2 jugadores agotados una vez por partido para volver a alinearlos.",
    operation: "+fichas",
    value: 0,
    rarity: "RARA",
    archetype: "FLEX",
    specialEffect: "INYECCION_REVIVE_2",
    i18n: {
      es: {
        name: "Inyecci\xF3n Milagrosa",
        description: "Revive hasta 2 jugadores agotados una vez por partido para volver a alinearlos."
      },
      en: {
        name: "Miracle Injection",
        description: "Revives up to 2 exhausted players once per match so they can play again."
      }
    }
  },
  // [12] R6
  {
    id: "perk-prima-por-gol",
    name: "Prima por Gol",
    description: "Otorga +2 MON instant\xE1neas a tu hucha cada vez que marcas un gol.",
    operation: "+fichas",
    value: 0,
    rarity: "RARA",
    archetype: "ESTRELLAS",
    specialEffect: "PRIMA_POR_GOL_2",
    i18n: {
      es: {
        name: "Prima por Gol",
        description: "Otorga +2 MON instant\xE1neas a tu hucha cada vez que marcas un gol."
      },
      en: {
        name: "Goal Bonus",
        description: "Grants +2 instant COINS every time you score a goal."
      }
    }
  },
  // [13] R7
  {
    id: "perk-hooligans-valla",
    name: "Hooligans en la Valla",
    description: "En partidos de local, la Barra Rival pierde un 25% de defensa.",
    operation: "rival_barra_pct",
    value: -0.25,
    rarity: "RARA",
    archetype: "FLEX",
    specialEffect: "HOOLIGANS_HOME_25",
    i18n: {
      es: {
        name: "Hooligans en la Valla",
        description: "En partidos de local, la Barra Rival pierde un 25% de defensa."
      },
      en: {
        name: "Fence Hooligans",
        description: "In home matches, the Rival Bar loses 25% defense."
      }
    }
  },
  // [14] C5
  {
    id: "perk-charla-motivacional",
    name: "Charla Motivacional",
    description: "+0.40 Mult constante en cada ocasi\xF3n de ataque.",
    operation: "+mult",
    value: 0.4,
    rarity: "COMUN",
    archetype: "FLEX",
    i18n: {
      es: {
        name: "Charla Motivacional",
        description: "+0.40 Mult constante en cada ocasi\xF3n de ataque."
      },
      en: {
        name: "Pep Talk",
        description: "Steady +0.40 Mult on every attacking chance."
      }
    }
  },
  // --- COMUNES ADICIONALES (C6..C20) ---
  // [15] C6
  {
    id: "perk-pase-hueco",
    name: "Pase al Hueco",
    description: "+25 PEGADA si participan al menos 2 MED en la jugada.",
    operation: "+fichas",
    value: 25,
    rarity: "COMUN",
    archetype: "TIKI_TAKA",
    specialEffect: "PASE_HUECO_2_MED_25",
    i18n: {
      es: {
        name: "Pase al Hueco",
        description: "+25 PEGADA si participan al menos 2 MED en la jugada."
      },
      en: {
        name: "Through Ball",
        description: "+25 POWER if at least 2 MIDs participate in the play."
      }
    }
  },
  // [16] C7
  {
    id: "perk-autobus-barrio",
    name: "Autob\xFAs de Barrio",
    description: "+35 PEGADA si juegas con al menos 1 DEF en la cadena.",
    operation: "+fichas",
    value: 35,
    rarity: "COMUN",
    archetype: "MURO",
    specialEffect: "AUTOBUS_DEF_35",
    i18n: {
      es: {
        name: "Autob\xFAs de Barrio",
        description: "+35 PEGADA si juegas con al menos 1 DEF en la cadena."
      },
      en: {
        name: "Neighborhood Bus",
        description: "+35 POWER if at least 1 DEF is in the chain."
      }
    }
  },
  // [17] C8
  {
    id: "perk-suero-fisiologico",
    name: "Suero Fisiol\xF3gico",
    description: "Recupera a 1 jugador agotado una vez por partido.",
    operation: "+fichas",
    value: 0,
    rarity: "COMUN",
    archetype: "FLEX",
    specialEffect: "SUERO_REVIVE_1",
    i18n: {
      es: {
        name: "Suero Fisiol\xF3gico",
        description: "Recupera a 1 jugador agotado una vez por partido."
      },
      en: {
        name: "Saline Drip",
        description: "Recovers 1 exhausted player once per match."
      }
    }
  },
  // [18] C9
  {
    id: "perk-canillera-carbono",
    name: "Canillera de Carbono",
    description: "+20 PEGADA directa en cada disparo a puerta.",
    operation: "+fichas",
    value: 20,
    rarity: "COMUN",
    archetype: "MURO",
    i18n: {
      es: {
        name: "Canillera de Carbono",
        description: "+20 PEGADA directa en cada disparo a puerta."
      },
      en: {
        name: "Carbon Shin Guards",
        description: "+20 direct POWER on every shot on goal."
      }
    }
  },
  // [19] C10
  {
    id: "perk-cafe-vestuario",
    name: "Caf\xE9 de Vestuario",
    description: "+0.35 Mult r\xE1pido en su hueco de medalla.",
    operation: "+mult",
    value: 0.35,
    rarity: "COMUN",
    archetype: "FLEX",
    i18n: {
      es: {
        name: "Caf\xE9 de Vestuario",
        description: "+0.35 Mult r\xE1pido en su hueco de medalla."
      },
      en: {
        name: "Halftime Espresso",
        description: "Quick +0.35 Mult in its medal slot."
      }
    }
  },
  // [20] C11
  {
    id: "perk-balon-parado",
    name: "Pizarra de C\xF3rner",
    description: "+30 PEGADA en jugadas de 3 o m\xE1s cromos.",
    operation: "+fichas",
    value: 30,
    rarity: "COMUN",
    archetype: "TIKI_TAKA",
    specialEffect: "CORNER_3PLUS_30",
    i18n: {
      es: {
        name: "Pizarra de C\xF3rner",
        description: "+30 PEGADA en jugadas de 3 o m\xE1s cromos."
      },
      en: {
        name: "Corner Playbook",
        description: "+30 POWER on plays of 3 or more cards."
      }
    }
  },
  // [21] C12
  {
    id: "perk-silbato-casero",
    name: "Silbato Casero",
    description: "Reduce la Barra Rival un 8% (-0.08).",
    operation: "rival_barra_pct",
    value: -0.08,
    rarity: "COMUN",
    archetype: "FLEX",
    i18n: {
      es: {
        name: "Silbato Casero",
        description: "Reduce la Barra Rival un 8% (-0.08)."
      },
      en: {
        name: "Hometown Whistle",
        description: "Reduces the Rival Bar by 8% (-0.08)."
      }
    }
  },
  // [22] C13
  {
    id: "perk-espiritu-cantera",
    name: "Esp\xEDritu de Cantera",
    description: "+18 PEGADA por cada cromo Canterano en la jugada.",
    operation: "+fichas",
    value: 18,
    rarity: "COMUN",
    archetype: "ESTRELLAS",
    specialEffect: "CANTERA_CHIPS_18",
    i18n: {
      es: {
        name: "Esp\xEDritu de Cantera",
        description: "+18 PEGADA por cada cromo Canterano en la jugada."
      },
      en: {
        name: "Academy Spirit",
        description: "+18 POWER for each Academy card in the play."
      }
    }
  },
  // [23] C14
  {
    id: "perk-portero-libero",
    name: "Portero L\xEDbero",
    description: "+0.60 Mult si un POR inicia o participa en la jugada.",
    operation: "+mult",
    value: 0.6,
    rarity: "COMUN",
    archetype: "MURO",
    specialEffect: "POR_MULT_60",
    i18n: {
      es: {
        name: "Portero L\xEDbero",
        description: "+0.60 Mult si un POR inicia o participa en la jugada."
      },
      en: {
        name: "Sweeper Keeper",
        description: "+0.60 Mult if a GK starts or joins the play."
      }
    }
  },
  // [24] C15
  {
    id: "perk-venda-guerrera",
    name: "Vendaje de Guerra",
    description: "+28 PEGADA si alg\xFAn cromo de la jugada tiene F\xEDsico >= 70.",
    operation: "+fichas",
    value: 28,
    rarity: "COMUN",
    archetype: "MURO",
    specialEffect: "FISICO70_CHIPS_28",
    i18n: {
      es: {
        name: "Vendaje de Guerra",
        description: "+28 PEGADA si alg\xFAn cromo de la jugada tiene F\xEDsico >= 70."
      },
      en: {
        name: "Battle Tape",
        description: "+28 POWER if any card in play has Physical >= 70."
      }
    }
  },
  // [25] C16
  {
    id: "perk-calentamiento-expres",
    name: "Calentamiento Expr\xE9s",
    description: "+35 PEGADA en el primer ataque de cada partido.",
    operation: "+fichas",
    value: 35,
    rarity: "COMUN",
    archetype: "CONTRAGOLPE",
    specialEffect: "FIRST_ATTACK_CHIPS_35",
    i18n: {
      es: {
        name: "Calentamiento Expr\xE9s",
        description: "+35 PEGADA en el primer ataque de cada partido."
      },
      en: {
        name: "Express Warmup",
        description: "+35 POWER on the first attack of each match."
      }
    }
  },
  // [26] C17
  {
    id: "perk-grada-joven",
    name: "Grada Joven",
    description: "+0.45 Mult adicional cuando juegas en casa.",
    operation: "+mult",
    value: 0.45,
    rarity: "COMUN",
    archetype: "FLEX",
    specialEffect: "GRADA_HOME_MULT_45",
    i18n: {
      es: {
        name: "Grada Joven",
        description: "+0.45 Mult adicional cuando juegas en casa."
      },
      en: {
        name: "Youth Stand",
        description: "+0.45 extra Mult when playing at home."
      }
    }
  },
  // [27] C18
  {
    id: "perk-banderin-corner",
    name: "Bander\xEDn Afilado",
    description: "+15 PEGADA por cada DEL presente en la jugada.",
    operation: "+fichas",
    value: 15,
    rarity: "COMUN",
    archetype: "CONTRAGOLPE",
    specialEffect: "DEL_CHIPS_15",
    i18n: {
      es: {
        name: "Bander\xEDn Afilado",
        description: "+15 PEGADA por cada DEL presente en la jugada."
      },
      en: {
        name: "Sharp Corner Flag",
        description: "+15 POWER for each FWD in the play."
      }
    }
  },
  // [28] C19
  {
    id: "perk-chubasquero-tactico",
    name: "Chubasquero del M\xEDster",
    description: "+0.50 Mult si todos los cromos de la jugada tienen F\xEDsico >= 60.",
    operation: "+mult",
    value: 0.5,
    rarity: "COMUN",
    archetype: "MURO",
    specialEffect: "ALL_FIS60_MULT_50",
    i18n: {
      es: {
        name: "Chubasquero del M\xEDster",
        description: "+0.50 Mult si todos los cromos de la jugada tienen F\xEDsico >= 60."
      },
      en: {
        name: "Gaffer's Raincoat",
        description: "+0.50 Mult if every card in play has Physical >= 60."
      }
    }
  },
  // [29] C20
  {
    id: "perk-marcaje-hombre",
    name: "Marcaje al Hombre",
    description: "Reduce la Barra Rival un 10% si participa al menos 1 DEF.",
    operation: "rival_barra_pct",
    value: -0.1,
    rarity: "COMUN",
    archetype: "MURO",
    specialEffect: "MARCAJE_DEF_10",
    i18n: {
      es: {
        name: "Marcaje al Hombre",
        description: "Reduce la Barra Rival un 10% si participa al menos 1 DEF."
      },
      en: {
        name: "Man-Marking",
        description: "Reduces the Rival Bar by 10% if at least 1 DEF is in play."
      }
    }
  },
  // --- RAROS ADICIONALES (R8..R14) ---
  // [30] R8
  {
    id: "perk-catenaccio-roto",
    name: "Catenaccio Roto",
    description: "Cadenas con >= 2 DEF otorgan x2.00 Mult en este hueco.",
    operation: "x_mult",
    value: 2,
    rarity: "RARA",
    archetype: "MURO",
    specialEffect: "CATENACCIO_ROTO_2DEF_X2",
    i18n: {
      es: {
        name: "Catenaccio Roto",
        description: "Cadenas con >= 2 DEF otorgan x2.00 Mult en este hueco."
      },
      en: {
        name: "Broken Catenaccio",
        description: "Chains with >= 2 DEF grant x2.00 Mult in this slot."
      }
    }
  },
  // [31] R9
  {
    id: "perk-aspersor-traicionero",
    name: "Aspersor Traicionero",
    description: "Las jugadas de exactamente 2 cartas multiplican su PEGADA x2.",
    operation: "+fichas",
    value: 0,
    rarity: "RARA",
    archetype: "CONTRAGOLPE",
    specialEffect: "ASPERSOR_2CARDS_X2_PEGADA",
    i18n: {
      es: {
        name: "Aspersor Traicionero",
        description: "Las jugadas de exactamente 2 cartas multiplican su PEGADA x2."
      },
      en: {
        name: "Rogue Sprinkler",
        description: "Exact 2-card plays multiply their POWER by x2."
      }
    }
  },
  // [32] R10
  {
    id: "perk-el-9-tanque",
    name: "El '9' Tanque",
    description: "Cada DEL colocado tras un MED o DEL suma +50% de su Calidad en PEGADA.",
    operation: "+fichas",
    value: 0,
    rarity: "RARA",
    archetype: "CONTRAGOLPE",
    specialEffect: "NUEVE_TANQUE_50",
    i18n: {
      es: {
        name: "El '9' Tanque",
        description: "Cada DEL colocado tras un MED o DEL suma +50% de su Calidad en PEGADA."
      },
      en: {
        name: "Target Man '9'",
        description: "Each FWD placed after a MID or FWD adds +50% of their Quality as POWER."
      }
    }
  },
  // [33] R11
  {
    id: "perk-pared-infinita",
    name: "Pared Infinita",
    description: "Dos MED consecutivos en la jugada otorgan +0.50 Mult adicional.",
    operation: "+mult",
    value: 0.5,
    rarity: "RARA",
    archetype: "TIKI_TAKA",
    specialEffect: "PARED_INFINITA_MULT_50",
    i18n: {
      es: {
        name: "Pared Infinita",
        description: "Dos MED consecutivos en la jugada otorgan +0.50 Mult adicional."
      },
      en: {
        name: "Endless One-Two",
        description: "Two consecutive MIDs in play grant an extra +0.50 Mult."
      }
    }
  },
  // [34] R12
  {
    id: "perk-estadio-caldera",
    name: "Caldera de Nervi\xF3n",
    description: "Reduce un 18% la Barra Rival en la \xFAltima ocasi\xF3n y en la Pr\xF3rroga.",
    operation: "rival_barra_pct",
    value: -0.18,
    rarity: "RARA",
    archetype: "FLEX",
    specialEffect: "CLIMAX_BARRA_MINUS_18",
    i18n: {
      es: {
        name: "Caldera de Nervi\xF3n",
        description: "Reduce un 18% la Barra Rival en la \xFAltima ocasi\xF3n y en la Pr\xF3rroga."
      },
      en: {
        name: "Boiling Cauldron",
        description: "Reduces the Rival Bar by 18% on the final chance and Extra Time."
      }
    }
  },
  // [35] R13
  {
    id: "perk-dupla-dorada",
    name: "Dupla Dorada",
    description: "Otorga x2.00 Mult si participan 2 o m\xE1s cromos Crack en la jugada.",
    operation: "x_mult",
    value: 2,
    rarity: "RARA",
    archetype: "ESTRELLAS",
    specialEffect: "CRACK_DUO_X2",
    i18n: {
      es: {
        name: "Dupla Dorada",
        description: "Otorga x2.00 Mult si participan 2 o m\xE1s cromos Crack en la jugada."
      },
      en: {
        name: "Golden Duo",
        description: "Grants x2.00 Mult if 2 or more Star cards are in play."
      }
    }
  },
  // [36] R14
  {
    id: "perk-bota-fuego",
    name: "Bota de Fuego",
    description: "+55 PEGADA si el \xFAltimo cromo rematador es un DEL.",
    operation: "+fichas",
    value: 55,
    rarity: "RARA",
    archetype: "CONTRAGOLPE",
    specialEffect: "REMATE_DEL_CHIPS_55",
    i18n: {
      es: {
        name: "Bota de Fuego",
        description: "+55 PEGADA si el \xFAltimo cromo rematador es un DEL."
      },
      en: {
        name: "Blazing Boot",
        description: "+55 POWER if the finishing last card is a FWD."
      }
    }
  },
  // --- LEGENDARIOS ADICIONALES (L4..L6) ---
  // [37] L4
  {
    id: "perk-barrilete-cosmico",
    name: "Barrilete C\xF3smico",
    description: "En la \xFAltima ocasi\xF3n regular, tu mejor cromo en cancha aporta x3.0 PEGADA.",
    operation: "+fichas",
    value: 0,
    rarity: "LEGENDARIA",
    archetype: "ESTRELLAS",
    specialEffect: "BARRILETE_CHANCE4_X3_PEGADA",
    i18n: {
      es: {
        name: "Barrilete C\xF3smico",
        description: "En la \xFAltima ocasi\xF3n regular, tu mejor cromo en cancha aporta x3.0 PEGADA."
      },
      en: {
        name: "Cosmic Kite",
        description: "On the final regular chance, your best card on the pitch adds x3.0 POWER."
      }
    }
  },
  // [38] L5
  {
    id: "perk-laser-verde",
    name: "L\xE1ser Verde en el Ojo",
    description: "Anula el margen aleatorio del portero en el duelo si tu Mult supera x3.0.",
    operation: "rival_barra_pct",
    value: 0,
    rarity: "LEGENDARIA",
    archetype: "TIKI_TAKA",
    specialEffect: "LASER_VERDE_MULT3",
    i18n: {
      es: {
        name: "L\xE1ser Verde en el Ojo",
        description: "Anula el margen aleatorio del portero en el duelo si tu Mult supera x3.0."
      },
      en: {
        name: "Green Laser Pointer",
        description: "Cancels the goalkeeper random variance in the duel if your Mult exceeds x3.0."
      }
    }
  },
  // [39] L6
  {
    id: "perk-mano-de-dios",
    name: "Mano de Dios",
    description: "Convierte 1 tiro al PALO por partido en \xA1GOL! directo.",
    operation: "+fichas",
    value: 0,
    rarity: "LEGENDARIA",
    archetype: "FLEX",
    specialEffect: "MANO_DE_DIOS_PALO_GOL",
    i18n: {
      es: {
        name: "Mano de Dios",
        description: "Convierte 1 tiro al PALO por partido en \xA1GOL! directo."
      },
      en: {
        name: "Hand of God",
        description: "Turns 1 shot off the POST per match into a direct GOAL."
      }
    }
  },
  // --- ESCALABLES DE ARQUETIPO (TANDA 1) ---
  // [40] C21 (TIKI_TAKA)
  {
    id: "perk-rondo-eterno",
    name: "Rondo Eterno",
    description: `Empieza en +${PERK_BALANCE.RONDO_ETERNO.initialChips} PEGADA y gana +${PERK_BALANCE.RONDO_ETERNO.stepChips} PEGADA permanente cada vez que se activa Pared R\xE1pida o el combo Control Total (m\xE1x. +${PERK_BALANCE.RONDO_ETERNO.maxChips} PEGADA).`,
    operation: "+fichas",
    value: PERK_BALANCE.RONDO_ETERNO.initialChips,
    rarity: PERK_BALANCE.RONDO_ETERNO.rarity,
    archetype: PERK_BALANCE.RONDO_ETERNO.archetype,
    specialEffect: "RONDO_ETERNO_PARED_CONTROL",
    i18n: {
      es: {
        name: "Rondo Eterno",
        description: `Empieza en +${PERK_BALANCE.RONDO_ETERNO.initialChips} PEGADA y gana +${PERK_BALANCE.RONDO_ETERNO.stepChips} PEGADA permanente cada vez que se activa Pared R\xE1pida o el combo Control Total (m\xE1x. +${PERK_BALANCE.RONDO_ETERNO.maxChips} PEGADA).`
      },
      en: {
        name: "Eternal Rondo",
        description: `Starts at +${PERK_BALANCE.RONDO_ETERNO.initialChips} POWER and gains +${PERK_BALANCE.RONDO_ETERNO.stepChips} permanent POWER whenever Quick One-Two or Total Control triggers (max +${PERK_BALANCE.RONDO_ETERNO.maxChips} POWER).`
      }
    }
  },
  // [41] R15 (CONTRAGOLPE)
  {
    id: "perk-cazagoles-contra",
    name: "Cazagoles de Contra",
    description: `+${PERK_BALANCE.CAZAGOLES_CONTRA.multPerGoal.toFixed(2)} Mult por cada gol marcado en esta run (m\xE1x. +${PERK_BALANCE.CAZAGOLES_CONTRA.maxMult.toFixed(2)} Mult).`,
    operation: "+mult",
    value: PERK_BALANCE.CAZAGOLES_CONTRA.initialMult,
    rarity: PERK_BALANCE.CAZAGOLES_CONTRA.rarity,
    archetype: PERK_BALANCE.CAZAGOLES_CONTRA.archetype,
    specialEffect: "CAZAGOLES_CONTRA_GOALS_MULT",
    i18n: {
      es: {
        name: "Cazagoles de Contra",
        description: `+${PERK_BALANCE.CAZAGOLES_CONTRA.multPerGoal.toFixed(2)} Mult por cada gol marcado en esta run (m\xE1x. +${PERK_BALANCE.CAZAGOLES_CONTRA.maxMult.toFixed(2)} Mult).`
      },
      en: {
        name: "Counter Poacher",
        description: `+${PERK_BALANCE.CAZAGOLES_CONTRA.multPerGoal.toFixed(2)} Mult for every goal scored in this run (max +${PERK_BALANCE.CAZAGOLES_CONTRA.maxMult.toFixed(2)} Mult).`
      }
    }
  },
  // [42] R16 (MURO)
  {
    id: "perk-fortin-inexpugnable",
    name: "Fort\xEDn Inexpugnable",
    description: `Empieza en +${PERK_BALANCE.FORTIN_INEXPUGNABLE.initialChips} PEGADA y gana +${PERK_BALANCE.FORTIN_INEXPUGNABLE.stepChips} PEGADA permanente cada vez que ganas un partido habiendo usado al menos ${PERK_BALANCE.FORTIN_INEXPUGNABLE.minDefInPlay} DEF en alguna jugada (m\xE1x. +${PERK_BALANCE.FORTIN_INEXPUGNABLE.maxChips} PEGADA).`,
    operation: "+fichas",
    value: PERK_BALANCE.FORTIN_INEXPUGNABLE.initialChips,
    rarity: PERK_BALANCE.FORTIN_INEXPUGNABLE.rarity,
    archetype: PERK_BALANCE.FORTIN_INEXPUGNABLE.archetype,
    specialEffect: "FORTIN_INEXPUGNABLE_2DEF_WIN",
    i18n: {
      es: {
        name: "Fort\xEDn Inexpugnable",
        description: `Empieza en +${PERK_BALANCE.FORTIN_INEXPUGNABLE.initialChips} PEGADA y gana +${PERK_BALANCE.FORTIN_INEXPUGNABLE.stepChips} PEGADA permanente cada vez que ganas un partido habiendo usado al menos ${PERK_BALANCE.FORTIN_INEXPUGNABLE.minDefInPlay} DEF en alguna jugada (m\xE1x. +${PERK_BALANCE.FORTIN_INEXPUGNABLE.maxChips} PEGADA).`
      },
      en: {
        name: "Impregnable Fortress",
        description: `Starts at +${PERK_BALANCE.FORTIN_INEXPUGNABLE.initialChips} POWER and gains +${PERK_BALANCE.FORTIN_INEXPUGNABLE.stepChips} permanent POWER whenever you win a match after playing ${PERK_BALANCE.FORTIN_INEXPUGNABLE.minDefInPlay}+ DEF in a chain (max +${PERK_BALANCE.FORTIN_INEXPUGNABLE.maxChips} POWER).`
      }
    }
  },
  // [43] R17 (ESTRELLAS)
  {
    id: "perk-clausula-rescision",
    name: "Cl\xE1usula de Rescisi\xF3n",
    description: `Gana +${PERK_BALANCE.CLAUSULA_RESCISION.stepMult.toFixed(2)} Mult permanente cada vez que fichas, entrenas o mejoras a Foil un cromo en la tienda (m\xE1x. +${PERK_BALANCE.CLAUSULA_RESCISION.maxMult.toFixed(2)} Mult).`,
    operation: "+mult",
    value: PERK_BALANCE.CLAUSULA_RESCISION.initialMult,
    rarity: PERK_BALANCE.CLAUSULA_RESCISION.rarity,
    archetype: PERK_BALANCE.CLAUSULA_RESCISION.archetype,
    specialEffect: "CLAUSULA_RESCISION_SHOP_MULT",
    i18n: {
      es: {
        name: "Cl\xE1usula de Rescisi\xF3n",
        description: `Gana +${PERK_BALANCE.CLAUSULA_RESCISION.stepMult.toFixed(2)} Mult permanente cada vez que fichas, entrenas o mejoras a Foil un cromo en la tienda (m\xE1x. +${PERK_BALANCE.CLAUSULA_RESCISION.maxMult.toFixed(2)} Mult).`
      },
      en: {
        name: "Release Clause",
        description: `Gains +${PERK_BALANCE.CLAUSULA_RESCISION.stepMult.toFixed(2)} permanent Mult every time you sign, train, or upgrade a card to Foil in the shop (max +${PERK_BALANCE.CLAUSULA_RESCISION.maxMult.toFixed(2)} Mult).`
      }
    }
  },
  // --- TALENTOS DE ARQUETIPO RESTANTES (TANDA 3: 12 Talentos) ---
  // [44] R18 (TIKI_TAKA)
  {
    id: "perk-metronomo-centro",
    name: "Metr\xF3nomo del Centro",
    description: `+${PERK_BALANCE.METRONOMO_CENTRO.multBonus.toFixed(2)} Mult si la cadena tiene ${PERK_BALANCE.METRONOMO_CENTRO.minCards} o m\xE1s cromos y al menos ${PERK_BALANCE.METRONOMO_CENTRO.minMed} MED.`,
    operation: "+mult",
    value: PERK_BALANCE.METRONOMO_CENTRO.multBonus,
    rarity: PERK_BALANCE.METRONOMO_CENTRO.rarity,
    archetype: PERK_BALANCE.METRONOMO_CENTRO.archetype,
    specialEffect: "METRONOMO_CENTRO_4CARDS_2MED_MULT",
    i18n: {
      es: {
        name: "Metr\xF3nomo del Centro",
        description: `+${PERK_BALANCE.METRONOMO_CENTRO.multBonus.toFixed(2)} Mult si la cadena tiene ${PERK_BALANCE.METRONOMO_CENTRO.minCards} o m\xE1s cromos y al menos ${PERK_BALANCE.METRONOMO_CENTRO.minMed} MED.`
      },
      en: {
        name: "Midfield Metronome",
        description: `+${PERK_BALANCE.METRONOMO_CENTRO.multBonus.toFixed(2)} Mult if the chain has ${PERK_BALANCE.METRONOMO_CENTRO.minCards}+ cards and at least ${PERK_BALANCE.METRONOMO_CENTRO.minMed} MID.`
      }
    }
  },
  // [45] R19 (TIKI_TAKA)
  {
    id: "perk-caja-b-masia",
    name: "Caja B de la Mas\xEDa",
    description: `Al ganar un partido habiendo activado Pared R\xE1pida o Control Total, ganas +${PERK_BALANCE.CAJA_B_MASIA.bonusCoins} MON extra.`,
    operation: "+fichas",
    value: 0,
    rarity: PERK_BALANCE.CAJA_B_MASIA.rarity,
    archetype: PERK_BALANCE.CAJA_B_MASIA.archetype,
    specialEffect: "CAJA_B_MASIA_WIN_COINS",
    i18n: {
      es: {
        name: "Caja B de la Mas\xEDa",
        description: `Al ganar un partido habiendo activado Pared R\xE1pida o Control Total, ganas +${PERK_BALANCE.CAJA_B_MASIA.bonusCoins} MON extra.`
      },
      en: {
        name: "Academy Slush Fund",
        description: `Winning a match after triggering Quick One-Two or Total Control grants +${PERK_BALANCE.CAJA_B_MASIA.bonusCoins} bonus COINS.`
      }
    }
  },
  // [46] L7 (TIKI_TAKA)
  {
    id: "perk-cerebro-total",
    name: "Cerebro Total",
    description: `x${PERK_BALANCE.CEREBRO_TOTAL.multFactor.toFixed(2)} Mult si juegas exactamente ${PERK_BALANCE.CEREBRO_TOTAL.exactCards} cromos y al menos ${PERK_BALANCE.CEREBRO_TOTAL.minMed} MED.`,
    operation: "x_mult",
    value: PERK_BALANCE.CEREBRO_TOTAL.multFactor,
    rarity: PERK_BALANCE.CEREBRO_TOTAL.rarity,
    archetype: PERK_BALANCE.CEREBRO_TOTAL.archetype,
    specialEffect: "CEREBRO_TOTAL_5CARDS_3MED_XMULT",
    i18n: {
      es: {
        name: "Cerebro Total",
        description: `x${PERK_BALANCE.CEREBRO_TOTAL.multFactor.toFixed(2)} Mult si juegas exactamente ${PERK_BALANCE.CEREBRO_TOTAL.exactCards} cromos y al menos ${PERK_BALANCE.CEREBRO_TOTAL.minMed} MED.`
      },
      en: {
        name: "Total Mastermind",
        description: `x${PERK_BALANCE.CEREBRO_TOTAL.multFactor.toFixed(2)} Mult if you play exactly ${PERK_BALANCE.CEREBRO_TOTAL.exactCards} cards and at least ${PERK_BALANCE.CEREBRO_TOTAL.minMed} MID.`
      }
    }
  },
  // [47] C22 (CONTRAGOLPE)
  {
    id: "perk-balon-en-largo",
    name: "Bal\xF3n en Largo",
    description: `+${PERK_BALANCE.BALON_EN_LARGO.chipsBonus} PEGADA si la cadena tiene ${PERK_BALANCE.BALON_EN_LARGO.minCards}-${PERK_BALANCE.BALON_EN_LARGO.maxCards} cromos sin MED o con salto directo DEF \u2192 DEL.`,
    operation: "+fichas",
    value: PERK_BALANCE.BALON_EN_LARGO.chipsBonus,
    rarity: PERK_BALANCE.BALON_EN_LARGO.rarity,
    archetype: PERK_BALANCE.BALON_EN_LARGO.archetype,
    specialEffect: "BALON_LARGO_FAST_CHIPS",
    i18n: {
      es: {
        name: "Bal\xF3n en Largo",
        description: `+${PERK_BALANCE.BALON_EN_LARGO.chipsBonus} PEGADA si la cadena tiene ${PERK_BALANCE.BALON_EN_LARGO.minCards}-${PERK_BALANCE.BALON_EN_LARGO.maxCards} cromos sin MED o con salto directo DEF \u2192 DEL.`
      },
      en: {
        name: "Long Ball",
        description: `+${PERK_BALANCE.BALON_EN_LARGO.chipsBonus} POWER if the chain has ${PERK_BALANCE.BALON_EN_LARGO.minCards}-${PERK_BALANCE.BALON_EN_LARGO.maxCards} cards with no MID or a direct DEF \u2192 FWD link.`
      }
    }
  },
  // [48] R20 (CONTRAGOLPE)
  {
    id: "perk-zancada-supersonica",
    name: "Zancada Supers\xF3nica",
    description: `+${PERK_BALANCE.ZANCADA_SUPERSONICA.multBonus.toFixed(2)} Mult si la cadena tiene ${PERK_BALANCE.ZANCADA_SUPERSONICA.maxCards} cromos o menos y el \xFAltimo es DEL con F\xEDsico >= ${PERK_BALANCE.ZANCADA_SUPERSONICA.minFisico}.`,
    operation: "+mult",
    value: PERK_BALANCE.ZANCADA_SUPERSONICA.multBonus,
    rarity: PERK_BALANCE.ZANCADA_SUPERSONICA.rarity,
    archetype: PERK_BALANCE.ZANCADA_SUPERSONICA.archetype,
    specialEffect: "ZANCADA_SUPERSONICA_DEL_FIS75_MULT",
    i18n: {
      es: {
        name: "Zancada Supers\xF3nica",
        description: `+${PERK_BALANCE.ZANCADA_SUPERSONICA.multBonus.toFixed(2)} Mult si la cadena tiene ${PERK_BALANCE.ZANCADA_SUPERSONICA.maxCards} cromos o menos y el \xFAltimo es DEL con F\xEDsico >= ${PERK_BALANCE.ZANCADA_SUPERSONICA.minFisico}.`
      },
      en: {
        name: "Supersonic Stride",
        description: `+${PERK_BALANCE.ZANCADA_SUPERSONICA.multBonus.toFixed(2)} Mult if the chain has ${PERK_BALANCE.ZANCADA_SUPERSONICA.maxCards} or fewer cards and ends with a FWD having Physical >= ${PERK_BALANCE.ZANCADA_SUPERSONICA.minFisico}.`
      }
    }
  },
  // [49] L8 (CONTRAGOLPE)
  {
    id: "perk-contragolpe-quirurgico",
    name: "Contragolpe Quir\xFArgico",
    description: `x${PERK_BALANCE.CONTRAGOLPE_QUIRURGICO.multFactor.toFixed(2)} Mult en cadenas r\xE1pidas de ${PERK_BALANCE.CONTRAGOLPE_QUIRURGICO.minCards}-${PERK_BALANCE.CONTRAGOLPE_QUIRURGICO.maxCards} cromos.`,
    operation: "x_mult",
    value: PERK_BALANCE.CONTRAGOLPE_QUIRURGICO.multFactor,
    rarity: PERK_BALANCE.CONTRAGOLPE_QUIRURGICO.rarity,
    archetype: PERK_BALANCE.CONTRAGOLPE_QUIRURGICO.archetype,
    specialEffect: "CONTRAGOLPE_QUIRURGICO_FAST_XMULT",
    i18n: {
      es: {
        name: "Contragolpe Quir\xFArgico",
        description: `x${PERK_BALANCE.CONTRAGOLPE_QUIRURGICO.multFactor.toFixed(2)} Mult en cadenas r\xE1pidas de ${PERK_BALANCE.CONTRAGOLPE_QUIRURGICO.minCards}-${PERK_BALANCE.CONTRAGOLPE_QUIRURGICO.maxCards} cromos.`
      },
      en: {
        name: "Surgical Counter",
        description: `x${PERK_BALANCE.CONTRAGOLPE_QUIRURGICO.multFactor.toFixed(2)} Mult on fast ${PERK_BALANCE.CONTRAGOLPE_QUIRURGICO.minCards}-${PERK_BALANCE.CONTRAGOLPE_QUIRURGICO.maxCards} card chains.`
      }
    }
  },
  // [50] C23 (MURO)
  {
    id: "perk-doble-cerrojo",
    name: "Doble Cerrojo",
    description: `+${PERK_BALANCE.DOBLE_CERROJO.chipsPerDefPor} PEGADA por cada cromo DEF o POR en la cadena.`,
    operation: "+fichas",
    value: PERK_BALANCE.DOBLE_CERROJO.chipsPerDefPor,
    rarity: PERK_BALANCE.DOBLE_CERROJO.rarity,
    archetype: PERK_BALANCE.DOBLE_CERROJO.archetype,
    specialEffect: "DOBLE_CERROJO_DEFPOR_CHIPS",
    i18n: {
      es: {
        name: "Doble Cerrojo",
        description: `+${PERK_BALANCE.DOBLE_CERROJO.chipsPerDefPor} PEGADA por cada cromo DEF o POR en la cadena.`
      },
      en: {
        name: "Double Deadbolt",
        description: `+${PERK_BALANCE.DOBLE_CERROJO.chipsPerDefPor} POWER for each DEF or GK card in the chain.`
      }
    }
  },
  // [51] R21 (MURO)
  {
    id: "perk-hormigon-armado",
    name: "Hormig\xF3n Armado",
    description: `Reduce la Barra Rival un ${Math.round(Math.abs(PERK_BALANCE.HORMIGON_ARMADO.rivalBarraPct) * 100)}% si juegas al menos ${PERK_BALANCE.HORMIGON_ARMADO.minDefPor} DEF/POR en la ocasi\xF3n.`,
    operation: "rival_barra_pct",
    value: PERK_BALANCE.HORMIGON_ARMADO.rivalBarraPct,
    rarity: PERK_BALANCE.HORMIGON_ARMADO.rarity,
    archetype: PERK_BALANCE.HORMIGON_ARMADO.archetype,
    specialEffect: "HORMIGON_ARMADO_RIVAL_PCT",
    i18n: {
      es: {
        name: "Hormig\xF3n Armado",
        description: `Reduce la Barra Rival un ${Math.round(Math.abs(PERK_BALANCE.HORMIGON_ARMADO.rivalBarraPct) * 100)}% si juegas al menos ${PERK_BALANCE.HORMIGON_ARMADO.minDefPor} DEF/POR en la ocasi\xF3n.`
      },
      en: {
        name: "Reinforced Concrete",
        description: `Reduces the Rival Bar by ${Math.round(Math.abs(PERK_BALANCE.HORMIGON_ARMADO.rivalBarraPct) * 100)}% if you play at least ${PERK_BALANCE.HORMIGON_ARMADO.minDefPor} DEF/GK in the chance.`
      }
    }
  },
  // [52] L9 (MURO)
  {
    id: "perk-bus-dos-pisos",
    name: "Bus de Dos Pisos",
    description: `x${PERK_BALANCE.BUS_DOS_PISOS.multFactor.toFixed(2)} Mult si juegas ${PERK_BALANCE.BUS_DOS_PISOS.minDefPor} o m\xE1s DEF/POR en la cadena.`,
    operation: "x_mult",
    value: PERK_BALANCE.BUS_DOS_PISOS.multFactor,
    rarity: PERK_BALANCE.BUS_DOS_PISOS.rarity,
    archetype: PERK_BALANCE.BUS_DOS_PISOS.archetype,
    specialEffect: "BUS_DOS_PISOS_3DEFPOR_XMULT",
    i18n: {
      es: {
        name: "Bus de Dos Pisos",
        description: `x${PERK_BALANCE.BUS_DOS_PISOS.multFactor.toFixed(2)} Mult si juegas ${PERK_BALANCE.BUS_DOS_PISOS.minDefPor} o m\xE1s DEF/POR en la cadena.`
      },
      en: {
        name: "Double-Decker Bus",
        description: `x${PERK_BALANCE.BUS_DOS_PISOS.multFactor.toFixed(2)} Mult if you play ${PERK_BALANCE.BUS_DOS_PISOS.minDefPor}+ DEF/GK in the chain.`
      }
    }
  },
  // [53] C24 (ESTRELLAS)
  {
    id: "perk-ojeador-elite",
    name: "Ojeador de \xC9lite",
    description: `Rebaja ${PERK_BALANCE.OJEADOR_ELITE.discountCoins} MON el coste de fichar cromos Raros en la tienda.`,
    operation: "+fichas",
    value: 0,
    rarity: PERK_BALANCE.OJEADOR_ELITE.rarity,
    archetype: PERK_BALANCE.OJEADOR_ELITE.archetype,
    specialEffect: "OJEADOR_ELITE_RARE_DISCOUNT",
    i18n: {
      es: {
        name: "Ojeador de \xC9lite",
        description: `Rebaja ${PERK_BALANCE.OJEADOR_ELITE.discountCoins} MON el coste de fichar cromos Raros en la tienda.`
      },
      en: {
        name: "Elite Scout",
        description: `Discounts signing Rare cards in the shop by ${PERK_BALANCE.OJEADOR_ELITE.discountCoins} COINS.`
      }
    }
  },
  // [54] R22 (ESTRELLAS)
  {
    id: "perk-ego-galactico",
    name: "Ego Gal\xE1ctico",
    description: `+${PERK_BALANCE.EGO_GALACTICO.multBonus.toFixed(2)} Mult si la cadena tiene ${PERK_BALANCE.EGO_GALACTICO.maxCards} cromos o menos y al menos uno es Raro o Foil.`,
    operation: "+mult",
    value: PERK_BALANCE.EGO_GALACTICO.multBonus,
    rarity: PERK_BALANCE.EGO_GALACTICO.rarity,
    archetype: PERK_BALANCE.EGO_GALACTICO.archetype,
    specialEffect: "EGO_GALACTICO_SHORT_STAR_MULT",
    i18n: {
      es: {
        name: "Ego Gal\xE1ctico",
        description: `+${PERK_BALANCE.EGO_GALACTICO.multBonus.toFixed(2)} Mult si la cadena tiene ${PERK_BALANCE.EGO_GALACTICO.maxCards} cromos o menos y al menos uno es Raro o Foil.`
      },
      en: {
        name: "Gal\xE1ctico Ego",
        description: `+${PERK_BALANCE.EGO_GALACTICO.multBonus.toFixed(2)} Mult if the chain has ${PERK_BALANCE.EGO_GALACTICO.maxCards} or fewer cards and at least one is Rare or Foil.`
      }
    }
  },
  // [55] L10 (ESTRELLAS)
  {
    id: "perk-tridente-galactico",
    name: "Tridente Gal\xE1ctico",
    description: `x${PERK_BALANCE.TRIDENTE_GALACTICO.multFactor.toFixed(2)} Mult si juegas exactamente ${PERK_BALANCE.TRIDENTE_GALACTICO.exactCards} cromos y todos son Raros o Foil.`,
    operation: "x_mult",
    value: PERK_BALANCE.TRIDENTE_GALACTICO.multFactor,
    rarity: PERK_BALANCE.TRIDENTE_GALACTICO.rarity,
    archetype: PERK_BALANCE.TRIDENTE_GALACTICO.archetype,
    specialEffect: "TRIDENTE_GALACTICO_3STARS_XMULT",
    i18n: {
      es: {
        name: "Tridente Gal\xE1ctico",
        description: `x${PERK_BALANCE.TRIDENTE_GALACTICO.multFactor.toFixed(2)} Mult si juegas exactamente ${PERK_BALANCE.TRIDENTE_GALACTICO.exactCards} cromos y todos son Raros o Foil.`
      },
      en: {
        name: "Gal\xE1ctico Trident",
        description: `x${PERK_BALANCE.TRIDENTE_GALACTICO.multFactor.toFixed(2)} Mult if you play exactly ${PERK_BALANCE.TRIDENTE_GALACTICO.exactCards} cards and all are Rare or Foil.`
      }
    }
  }
];
var PERK_CATALOG_STATS = {
  total: PERK_CATALOG.length,
  comun: PERK_CATALOG.filter((p) => p.rarity === "COMUN").length,
  rara: PERK_CATALOG.filter((p) => p.rarity === "RARA").length,
  legendaria: PERK_CATALOG.filter((p) => p.rarity === "LEGENDARIA").length
};

// ../../dev/shm/roguefut_work/RogueFut/src/core/formulas.ts
var B0 = 140;
var GROWTH_FACTOR_G = 2.2;
var COMBO_SOFTCAP_K = 3;
var MALDITO_BAR_MULTIPLIER = 1.2;
var MIN_RIVAL_BAR_FLOOR_RATIO = 0.25;
var PALO_WEAR_RIVAL_BARRA_PCT = -0.1;
var FACTOR_TIPO = {
  normal: 1,
  "mini-jefe": 1.25,
  jefe: 1.4
};
var DIVISIONS = [
  { id: 1, name: "Liga del Barro", tierLabel: "3\xAA Divisi\xF3n", b0: B0 },
  { id: 2, name: "Copa de Cemento", tierLabel: "2\xAA Divisi\xF3n", b0: B0 },
  { id: 3, name: "Superliga de Plata", tierLabel: "1\xAA Divisi\xF3n", b0: B0 },
  { id: 4, name: "Olimpo Continental", tierLabel: "Divisi\xF3n de \xC9lite", b0: B0 },
  { id: 5, name: "Modo Infinito \xB7 \xC9lite", tierLabel: "\xC9lite Infinita", b0: B0 }
];
var BOSS_FACTOR_BY_DIVISION = {
  1: 1.4,
  2: 1.55,
  3: 1.8,
  4: 2.15
};
function getMatchesInDivision(division) {
  return division <= 1 ? 3 : 4;
}
function getInfiniteSeason(division) {
  return division >= 5 ? division - 4 : 0;
}
function getMatchFactor(division, matchType) {
  if (matchType !== "jefe") {
    return FACTOR_TIPO[matchType];
  }
  return BOSS_FACTOR_BY_DIVISION[division] ?? 2.15;
}
var FORMATION_442_BALANCED_MULT = 0.2;
var FORMATION_433_CHIPS_PER_DEL = 12;
var FORMATION_352_MULT_PER_MED = 0.08;
var FORMATION_532_CHIPS_PER_DEF = 12;
var FORMATIONS = {
  "4-4-2": {
    id: "4-4-2",
    label: "4-4-2 Cl\xE1sica",
    summary: "+0.20 Mult en jugadas equilibradas (3+ l\xEDneas distintas, ej. DEF+MED+DEL).",
    i18n: {
      es: {
        label: "4-4-2 Cl\xE1sica",
        summary: "+0.20 Mult en jugadas equilibradas (3+ l\xEDneas distintas, ej. DEF+MED+DEL)."
      },
      en: {
        label: "4-4-2 Classic",
        summary: "+0.20 Mult on balanced plays (3+ distinct lines, e.g. DEF+MID+FWD)."
      }
    }
  },
  "5-3-2": {
    id: "5-3-2",
    label: "5-3-2 Muro Defensivo",
    summary: "Las jugadas con DEF tienen +1 carta de capacidad (hasta 6) y +12 PEGADA por cada DEF en la jugada.",
    i18n: {
      es: {
        label: "5-3-2 Muro Defensivo",
        summary: "Las jugadas con DEF tienen +1 carta de capacidad (hasta 6) y +12 PEGADA por cada DEF en la jugada."
      },
      en: {
        label: "5-3-2 Defensive Wall",
        summary: "Plays including a DEF get +1 card capacity (up to 6) and +12 POWER for each DEF in the play."
      }
    }
  },
  "4-3-3": {
    id: "4-3-3",
    label: "4-3-3 Tridente Ofensivo",
    summary: "+12 PEGADA por cada DEL que participe en la jugada.",
    i18n: {
      es: {
        label: "4-3-3 Tridente Ofensivo",
        summary: "+12 PEGADA por cada DEL que participe en la jugada."
      },
      en: {
        label: "4-3-3 Attacking Trident",
        summary: "+12 POWER for each FWD in the play."
      }
    }
  },
  "3-5-2": {
    id: "3-5-2",
    label: "3-5-2 Tiki-Taka",
    summary: "+0.08 Mult por cada MED que participe en la jugada.",
    i18n: {
      es: {
        label: "3-5-2 Tiki-Taka",
        summary: "+0.08 Mult por cada MED que participe en la jugada."
      },
      en: {
        label: "3-5-2 Tiki-Taka",
        summary: "+0.08 Mult for each MID in the play."
      }
    }
  }
};
function getLocalizedFormationText(formationId, lang = "es") {
  const spec = FORMATIONS[formationId];
  return spec.i18n?.[lang] ?? { label: spec.label, summary: spec.summary };
}
function hasFourFourTwoBalancedBonus(chain) {
  return new Set(chain.map((c) => c.position)).size >= 3;
}
function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
function clampAttribute(value) {
  return Math.max(1, Math.min(99, Math.round(value)));
}
function getDivisionInfo(division) {
  if (division >= 5) {
    const season = getInfiniteSeason(division);
    return {
      id: division,
      name: season === 1 ? "Modo Infinito \xB7 \xC9lite" : `Modo Infinito \xB7 Temporada ${season}`,
      tierLabel: season === 1 ? "\xC9lite Infinita" : `\xC9lite Infinita T${season}`,
      b0: B0
    };
  }
  const clamped = Math.max(1, Math.min(4, division));
  return DIVISIONS[clamped - 1];
}
function computeSoftCapThreshold(infiniteSeason) {
  if (infiniteSeason < 1) return Infinity;
  const raw = 1e5 * Math.pow(3, infiniteSeason - 1);
  return Number.isFinite(raw) ? raw : Number.MAX_VALUE;
}
function applyInfiniteSoftCap(value, infiniteSeason) {
  if (!Number.isFinite(value)) return computeSoftCapThreshold(Math.max(1, infiniteSeason));
  if (infiniteSeason < 1) return round2(Math.max(0, value));
  const threshold = computeSoftCapThreshold(infiniteSeason);
  if (value <= threshold) {
    return round2(Math.max(0, value));
  }
  const ratio = value / threshold;
  const logFactor = Number.isFinite(ratio) ? Math.log10(ratio) : 300;
  return round2(threshold * (1 + logFactor));
}
function applyComboSoftCap(rawComboMult) {
  if (!Number.isFinite(rawComboMult) || rawComboMult <= 1) {
    return rawComboMult <= 0 ? 0 : round2(Math.max(1, rawComboMult));
  }
  const excess = rawComboMult - 1;
  return round2(1 + excess / (1 + excess / COMBO_SOFTCAP_K));
}
function computePeligro(fichas, mult, infiniteSeason = 0) {
  const raw = Math.max(0, fichas) * Math.max(0.1, mult);
  if (infiniteSeason >= 1) {
    return applyInfiniteSoftCap(raw, infiniteSeason);
  }
  return round2(raw);
}
function computeBarraRival(division, matchNumber, matchType) {
  const d = Math.max(1, division);
  const k = Math.max(1, matchNumber);
  const factor = getMatchFactor(d, matchType);
  if (d >= 5) {
    const season = getInfiniteSeason(d);
    const barraElite = B0 * Math.pow(GROWTH_FACTOR_G, 4) * (1 + 0.15 * (k - 1)) * factor;
    const raw = barraElite * Math.pow(2.5, season - 1);
    return Number.isFinite(raw) ? round2(raw) : computeSoftCapThreshold(season);
  }
  return round2(B0 * Math.pow(GROWTH_FACTOR_G, d - 1) * (1 + 0.15 * (k - 1)) * factor);
}
function resolveDuel(peligro, barraRivalBase, adjustedBarraRival, varianceE) {
  const clampedE = Math.max(-0.1, Math.min(0.1, varianceE));
  const barraEfectiva = round2(adjustedBarraRival * (1 + clampedE));
  const finalPeligro = round2(peligro);
  const rawPaloThreshold = 0.9 * barraEfectiva;
  const paloThreshold = round2(rawPaloThreshold);
  let outcome;
  if (finalPeligro >= barraEfectiva) {
    outcome = "GOL";
  } else if (finalPeligro >= rawPaloThreshold || finalPeligro >= paloThreshold) {
    outcome = "PALO";
  } else {
    outcome = "PARADA";
  }
  return {
    barraRivalBase,
    adjustedBarraRival,
    varianceE: round2(clampedE),
    barraEfectiva,
    paloThreshold,
    peligro: finalPeligro,
    outcome
  };
}
function isRareOrSuperiorOrFoilCard(card) {
  if (card.edition === "FOIL") return true;
  if (card.rarity === "RARA" || card.rarity === "LEGENDARIA") return true;
  if (card.rarity === "COMUN") return false;
  return card.attributes.calidad >= 36;
}
function evaluatePerksLeftToRight(perks, initialFichas, initialMult, initialRivalBarraPct, context = {}) {
  let fichas = round2(initialFichas);
  let mult = round2(initialMult);
  let rivalBarraPct = round2(initialRivalBarraPct);
  const steps = [];
  const isHomeGame = context.isHomeGame ?? true;
  const bossModifier = context.bossModifier ?? "NONE";
  const chain = context.chain ?? [];
  const chanceNumber = context.chanceNumber ?? 1;
  const chancesRegularTotal = Math.max(1, context.chancesRegularTotal ?? 4);
  const isExtraTime = context.isExtraTime ?? false;
  const falso9CardId = context.falso9CardId ?? null;
  const totalRunGoals = Math.max(0, context.totalRunGoals ?? 0);
  const defCount = chain.filter((c) => c.position === "DEF").length;
  const porCount = chain.filter((c) => c.position === "POR").length;
  const defPorCount = defCount + porCount;
  const medCount = chain.filter((c) => c.position === "MED").length;
  const delCount = chain.filter(
    (c) => c.position === "DEL" || falso9CardId !== null && c.id === falso9CardId
  ).length;
  const hasPor = porCount > 0;
  const canteranoCount = chain.filter(
    (c) => c.tags.includes("Canterano") || c.edition === "CANTERANO"
  ).length;
  const crackCount = chain.filter((c) => c.tags.includes("Crack")).length;
  const hasConsecutiveMeds = chain.some(
    (c, idx) => idx > 0 && chain[idx - 1].position === "MED" && c.position === "MED"
  );
  const lastCard = chain[chain.length - 1];
  const lastIsDel = Boolean(
    lastCard && (lastCard.position === "DEL" || falso9CardId !== null && lastCard.id === falso9CardId)
  );
  const hasDirectDefToDelJump = chain.some(
    (c, idx) => idx > 0 && chain[idx - 1].position === "DEF" && (c.position === "DEL" || falso9CardId !== null && c.id === falso9CardId)
  );
  for (let i = 0; i < perks.length; i++) {
    const perk = perks[i];
    const fichasBefore = fichas;
    const multBefore = mult;
    const rivalBarraPctBefore = rivalBarraPct;
    const special = perk.specialEffect ?? "NONE";
    let blockedByBossModifier = false;
    let stepValue = perk.value;
    switch (special) {
      case "MALETIN_KICKOFF_15":
      case "MALETIN_KICKOFF_25":
      case "RULETA_X3_OR_PALO":
      case "INYECCION_REVIVE_2":
      case "SUERO_REVIVE_1":
      case "PRIMA_POR_GOL_2":
      case "FALSO_9":
      case "LASER_VERDE_MULT3":
      case "MANO_DE_DIOS_PALO_GOL":
      case "CAJA_B_MASIA_WIN_COINS":
      case "OJEADOR_ELITE_RARE_DISCOUNT":
        break;
      case "HOOLIGANS_HOME_15":
      case "HOOLIGANS_HOME_25":
        if (isHomeGame) {
          rivalBarraPct = round2(rivalBarraPct + perk.value);
        }
        break;
      case "FACTOR_ESTADIO_HOME_20":
        if (isHomeGame) {
          fichas = round2(fichas + perk.value);
        }
        break;
      case "PASE_HUECO_2_MED_25":
        if (medCount >= 2) {
          fichas = round2(fichas + (perk.value || 25));
        }
        break;
      case "AUTOBUS_DEF_35":
        if (defCount >= 1) {
          fichas = round2(fichas + (perk.value || 35));
        }
        break;
      case "CORNER_3PLUS_30":
        if (chain.length >= 3) {
          fichas = round2(fichas + (perk.value || 30));
        }
        break;
      case "CANTERA_CHIPS_18":
        if (canteranoCount > 0) {
          fichas = round2(fichas + canteranoCount * (perk.value || 18));
        }
        break;
      case "POR_MULT_60":
        if (hasPor) {
          mult = round2(mult + (perk.value || 0.6));
        }
        break;
      case "FISICO70_CHIPS_28":
        if (chain.some((c) => c.attributes.fisico >= 70)) {
          fichas = round2(fichas + (perk.value || 28));
        }
        break;
      case "FIRST_ATTACK_CHIPS_35":
        if (chanceNumber === 1) {
          fichas = round2(fichas + (perk.value || 35));
        }
        break;
      case "GRADA_HOME_MULT_45":
        if (isHomeGame) {
          mult = round2(mult + (perk.value || 0.45));
        }
        break;
      case "DEL_CHIPS_15":
        if (delCount > 0) {
          fichas = round2(fichas + delCount * (perk.value || 15));
        }
        break;
      case "ALL_FIS60_MULT_50":
        if (chain.length > 0 && chain.every((c) => c.attributes.fisico >= 60)) {
          mult = round2(mult + (perk.value || 0.5));
        }
        break;
      case "MARCAJE_DEF_10":
        if (defCount >= 1) {
          rivalBarraPct = round2(rivalBarraPct + (perk.value || -0.1));
        }
        break;
      case "CATENACCIO_ROTO_2DEF_X2":
        if (defCount >= 2) {
          const factor = perk.value || 2;
          if (bossModifier === "PETRODOLARES_MIN_X2" && factor < 2) {
            blockedByBossModifier = true;
          } else {
            mult = round2(mult * factor);
          }
        }
        break;
      case "ASPERSOR_2CARDS_X2_PEGADA":
        if (chain.length === 2) {
          fichas = round2(fichas * 2);
        }
        break;
      case "NUEVE_TANQUE_50": {
        let extraNueveChips = 0;
        for (let idx = 1; idx < chain.length; idx++) {
          const curr = chain[idx];
          const prev = chain[idx - 1];
          const isCurrDel = curr.position === "DEL" || falso9CardId !== null && curr.id === falso9CardId;
          const afterWingOrForward = prev.position === "MED" || prev.position === "DEL";
          const blockedBarro = bossModifier === "BARRO_FISICO_60" && curr.attributes.fisico < 60;
          if (isCurrDel && afterWingOrForward && !blockedBarro) {
            extraNueveChips = round2(
              extraNueveChips + clampAttribute(curr.attributes.calidad) * 0.5
            );
          }
        }
        if (extraNueveChips > 0) {
          fichas = round2(fichas + extraNueveChips);
        }
        break;
      }
      case "PARED_INFINITA_MULT_50":
        if (hasConsecutiveMeds) {
          mult = round2(mult + (perk.value || 0.5));
        }
        break;
      case "CLIMAX_BARRA_MINUS_18":
        if (chanceNumber >= chancesRegularTotal || isExtraTime) {
          rivalBarraPct = round2(rivalBarraPct + (perk.value || -0.18));
        }
        break;
      case "CRACK_DUO_X2":
        if (crackCount >= 2) {
          const factor = perk.value || 2;
          if (bossModifier === "PETRODOLARES_MIN_X2" && factor < 2) {
            blockedByBossModifier = true;
          } else {
            mult = round2(mult * factor);
          }
        }
        break;
      case "REMATE_DEL_CHIPS_55": {
        const lastCard2 = chain[chain.length - 1];
        if (lastCard2 && (lastCard2.position === "DEL" || falso9CardId !== null && lastCard2.id === falso9CardId)) {
          fichas = round2(fichas + (perk.value || 55));
        }
        break;
      }
      case "BARRILETE_CHANCE4_X3_PEGADA":
        if (chanceNumber >= chancesRegularTotal && chain.length > 0) {
          let bestCalidad = 0;
          for (const card of chain) {
            const blockedBarro = bossModifier === "BARRO_FISICO_60" && card.attributes.fisico < 60;
            if (!blockedBarro) {
              bestCalidad = Math.max(
                bestCalidad,
                clampAttribute(card.attributes.calidad)
              );
            }
          }
          if (bestCalidad > 0) {
            fichas = round2(fichas + bestCalidad * 2);
          }
        }
        break;
      case "RONDO_ETERNO_PARED_CONTROL":
        stepValue = getScaledPerkValue(perk, totalRunGoals);
        fichas = round2(fichas + stepValue);
        break;
      case "CAZAGOLES_CONTRA_GOALS_MULT":
        stepValue = getScaledPerkValue(perk, totalRunGoals);
        mult = round2(mult + stepValue);
        break;
      case "FORTIN_INEXPUGNABLE_2DEF_WIN":
        stepValue = getScaledPerkValue(perk, totalRunGoals);
        fichas = round2(fichas + stepValue);
        break;
      case "CLAUSULA_RESCISION_SHOP_MULT":
        stepValue = getScaledPerkValue(perk, totalRunGoals);
        mult = round2(mult + stepValue);
        break;
      case "METRONOMO_CENTRO_4CARDS_2MED_MULT": {
        const cfg = PERK_BALANCE.METRONOMO_CENTRO;
        stepValue = cfg.multBonus;
        if (chain.length >= cfg.minCards && medCount >= cfg.minMed) {
          mult = round2(mult + cfg.multBonus);
        }
        break;
      }
      case "CEREBRO_TOTAL_5CARDS_3MED_XMULT": {
        const cfg = PERK_BALANCE.CEREBRO_TOTAL;
        stepValue = cfg.multFactor;
        if (chain.length === cfg.exactCards && medCount >= cfg.minMed) {
          if (bossModifier === "PETRODOLARES_MIN_X2" && cfg.multFactor < 2) {
            blockedByBossModifier = true;
          } else {
            mult = round2(mult * cfg.multFactor);
          }
        }
        break;
      }
      case "BALON_LARGO_FAST_CHIPS": {
        const cfg = PERK_BALANCE.BALON_EN_LARGO;
        stepValue = cfg.chipsBonus;
        if (chain.length >= cfg.minCards && chain.length <= cfg.maxCards && (medCount === 0 || hasDirectDefToDelJump)) {
          fichas = round2(fichas + cfg.chipsBonus);
        }
        break;
      }
      case "ZANCADA_SUPERSONICA_DEL_FIS75_MULT": {
        const cfg = PERK_BALANCE.ZANCADA_SUPERSONICA;
        stepValue = cfg.multBonus;
        if (chain.length > 0 && chain.length <= cfg.maxCards && lastIsDel && lastCard.attributes.fisico >= cfg.minFisico) {
          mult = round2(mult + cfg.multBonus);
        }
        break;
      }
      case "CONTRAGOLPE_QUIRURGICO_FAST_XMULT": {
        const cfg = PERK_BALANCE.CONTRAGOLPE_QUIRURGICO;
        stepValue = cfg.multFactor;
        if (chain.length >= cfg.minCards && chain.length <= cfg.maxCards) {
          if (bossModifier === "PETRODOLARES_MIN_X2" && cfg.multFactor < 2) {
            blockedByBossModifier = true;
          } else {
            mult = round2(mult * cfg.multFactor);
          }
        }
        break;
      }
      case "DOBLE_CERROJO_DEFPOR_CHIPS": {
        const cfg = PERK_BALANCE.DOBLE_CERROJO;
        stepValue = cfg.chipsPerDefPor;
        if (defPorCount > 0) {
          fichas = round2(fichas + defPorCount * cfg.chipsPerDefPor);
        }
        break;
      }
      case "HORMIGON_ARMADO_RIVAL_PCT": {
        const cfg = PERK_BALANCE.HORMIGON_ARMADO;
        stepValue = cfg.rivalBarraPct;
        if (defPorCount >= cfg.minDefPor) {
          rivalBarraPct = round2(rivalBarraPct + cfg.rivalBarraPct);
        }
        break;
      }
      case "BUS_DOS_PISOS_3DEFPOR_XMULT": {
        const cfg = PERK_BALANCE.BUS_DOS_PISOS;
        stepValue = cfg.multFactor;
        if (defPorCount >= cfg.minDefPor) {
          if (bossModifier === "PETRODOLARES_MIN_X2" && cfg.multFactor < 2) {
            blockedByBossModifier = true;
          } else {
            mult = round2(mult * cfg.multFactor);
          }
        }
        break;
      }
      case "EGO_GALACTICO_SHORT_STAR_MULT": {
        const cfg = PERK_BALANCE.EGO_GALACTICO;
        stepValue = cfg.multBonus;
        if (chain.length > 0 && chain.length <= cfg.maxCards && chain.some((c) => isRareOrSuperiorOrFoilCard(c))) {
          mult = round2(mult + cfg.multBonus);
        }
        break;
      }
      case "TRIDENTE_GALACTICO_3STARS_XMULT": {
        const cfg = PERK_BALANCE.TRIDENTE_GALACTICO;
        stepValue = cfg.multFactor;
        if (chain.length === cfg.exactCards && chain.every((c) => isRareOrSuperiorOrFoilCard(c))) {
          if (bossModifier === "PETRODOLARES_MIN_X2" && cfg.multFactor < 2) {
            blockedByBossModifier = true;
          } else {
            mult = round2(mult * cfg.multFactor);
          }
        }
        break;
      }
      case "NONE":
      default:
        switch (perk.operation) {
          case "+fichas":
            fichas = round2(fichas + perk.value);
            break;
          case "+mult":
            mult = round2(mult + perk.value);
            break;
          case "x_mult":
            if (bossModifier === "PETRODOLARES_MIN_X2" && perk.value < 2) {
              blockedByBossModifier = true;
            } else {
              mult = round2(mult * perk.value);
            }
            break;
          case "rival_barra_pct":
            rivalBarraPct = round2(rivalBarraPct + perk.value);
            break;
        }
        break;
    }
    steps.push({
      slotIndex: i,
      perkId: perk.id,
      perkName: perk.name,
      operation: perk.operation,
      value: stepValue,
      fichasBefore,
      multBefore,
      rivalBarraPctBefore,
      fichasAfter: fichas,
      multAfter: mult,
      rivalBarraPctAfter: rivalBarraPct,
      blockedByBossModifier
    });
  }
  return { fichas, mult, rivalBarraPct, steps };
}
function evaluateSynergies(chain) {
  const grouped = /* @__PURE__ */ new Map();
  for (const card of chain) {
    const effectiveTags = new Set(card.tags);
    if (card.edition === "CANTERANO") {
      effectiveTags.add("Canterano");
    }
    for (const tag of effectiveTags) {
      const list = grouped.get(tag) ?? [];
      list.push(card);
      grouped.set(tag, list);
    }
  }
  const bonuses = [];
  for (const [tag, cards] of grouped.entries()) {
    if (cards.length < 2) continue;
    const avgFisico = cards.reduce((sum, c) => sum + c.attributes.fisico, 0) / cards.length;
    const avgMentalidad = cards.reduce((sum, c) => sum + c.attributes.mentalidad, 0) / cards.length;
    switch (tag) {
      case "Canterano":
        bonuses.push({
          tag,
          count: cards.length,
          chipsBonus: 8 * cards.length,
          multBonus: 0,
          rivalBarraPctBonus: 0,
          description: `+${8 * cards.length} PEGADA (${cards.length} cromos Canterano)`
        });
        break;
      case "Veterano": {
        const m = avgMentalidad >= 60 ? 0.15 : 0.08;
        bonuses.push({
          tag,
          count: cards.length,
          chipsBonus: 0,
          multBonus: m,
          rivalBarraPctBonus: 0,
          description: `+${m} mult (Mentalidad media ${Math.round(avgMentalidad)})`
        });
        break;
      }
      case "Crack":
        bonuses.push({
          tag,
          count: cards.length,
          chipsBonus: 0,
          multBonus: 0.25,
          rivalBarraPctBonus: 0,
          description: "+0.25 mult (2+ Crack en cadena)"
        });
        break;
      case "Bocazas":
        bonuses.push({
          tag,
          count: cards.length,
          chipsBonus: 0,
          multBonus: 0.3,
          rivalBarraPctBonus: 0.05,
          description: "+0.30 mult, +5% barra rival"
        });
        break;
      case "Muro":
        bonuses.push({
          tag,
          count: cards.length,
          chipsBonus: 0,
          multBonus: 0,
          rivalBarraPctBonus: -0.08,
          description: "-8% barra rival"
        });
        break;
      case "Tanque": {
        const c = avgFisico >= 65 ? 15 : 8;
        bonuses.push({
          tag,
          count: cards.length,
          chipsBonus: c,
          multBonus: 0,
          rivalBarraPctBonus: 0,
          description: `+${c} PEGADA (F\xEDsico medio ${Math.round(avgFisico)})`
        });
        break;
      }
    }
  }
  return bonuses;
}
function findFalso9CardId(chain, perks) {
  const hasFalso9 = perks.some((p) => p.specialEffect === "FALSO_9");
  if (!hasFalso9) return null;
  let best = null;
  for (const card of chain) {
    if (card.position !== "MED") continue;
    if (!best || card.attributes.calidad >= best.attributes.calidad) {
      best = card;
    }
  }
  return best ? best.id : null;
}
var PITCH_RANK = {
  POR: 0,
  DEF: 1,
  MED: 2,
  DEL: 3
};
function isStrictPitchProgression(chain, falso9CardId = null) {
  if (chain.length < 3) return false;
  const progressionPos = (idx) => {
    const card = chain[idx];
    if (idx === chain.length - 1 && falso9CardId && card.id === falso9CardId && card.position === "MED") {
      return "DEL";
    }
    return card.position;
  };
  const firstPos = progressionPos(0);
  const lastPos = progressionPos(chain.length - 1);
  if (firstPos !== "POR" && firstPos !== "DEF") return false;
  if (lastPos !== "DEL") return false;
  const hasMidfield = chain.some(
    (c, idx) => idx > 0 && idx < chain.length - 1 && c.position === "MED"
  );
  if (!hasMidfield) return false;
  for (let i = 0; i < chain.length - 1; i++) {
    if (PITCH_RANK[progressionPos(i)] > PITCH_RANK[progressionPos(i + 1)]) {
      return false;
    }
  }
  return true;
}
function evaluateTacticalSequence(chain, options = {}) {
  const falso9Id = options.falso9CardId ?? null;
  const bossModifier = options.bossModifier ?? "NONE";
  if (chain.length === 0) {
    return {
      cardRoles: [],
      salidaLimpiaActive: false,
      salidaLimpiaChips: 0,
      middleMedCount: 0,
      middleMedMultBonus: 0,
      paredRapidaActive: false,
      paredRapidaChips: 0,
      definicionActive: false,
      definicionChips: 0,
      jugadaDePizarraActive: false
    };
  }
  let salidaLimpiaActive = false;
  let salidaLimpiaChips = 0;
  let middleMedCount = 0;
  let middleMedMultBonus = 0;
  let paredRapidaActive = false;
  let paredRapidaChips = 0;
  let definicionActive = false;
  let definicionChips = 0;
  const cardRoles = [];
  for (let i = 0; i < chain.length; i++) {
    const card = chain[i];
    const isFirst = i === 0;
    const isLast = chain.length >= 2 && i === chain.length - 1;
    const isMiddle = !isFirst && !isLast;
    const isFalso9Final = isLast && falso9Id === card.id && card.position === "MED";
    const effectivePosition = isFalso9Final ? "DEL" : card.position;
    const paredWithPrevious = i > 0 && chain[i - 1].position === "MED" && card.position === "MED";
    if (paredWithPrevious && !paredRapidaActive) {
      paredRapidaActive = true;
      paredRapidaChips = 30;
    }
    let role;
    let roleLabel;
    let bonusLabel = null;
    let bonusActive = false;
    let chipsBonus = 0;
    let multBonus = 0;
    if (isFirst) {
      role = "SALIDA";
      roleLabel = `1\xBA Salida: ${card.position}`;
      if (card.position === "DEF" || card.position === "POR") {
        salidaLimpiaActive = true;
        salidaLimpiaChips = 25;
        bonusActive = true;
        chipsBonus = 25;
        bonusLabel = "Salida Limpia +25 PEGADA";
      }
    } else if (isLast) {
      role = "REMATE";
      roleLabel = `${i + 1}\xBA Remate: ${card.position}`;
      if (effectivePosition === "DEL") {
        const blocked = bossModifier === "BARRO_FISICO_60" && card.attributes.fisico < 60;
        const calidad = clampAttribute(card.attributes.calidad);
        definicionActive = !blocked;
        definicionChips = blocked ? 0 : round2(calidad * 0.5);
        bonusActive = !blocked;
        chipsBonus = definicionChips;
        bonusLabel = blocked ? "Bloqueado (F\xCDS < 60)" : `Definici\xF3n +50% (+${definicionChips} PEGADA)`;
      } else {
        bonusLabel = "Sin remate (No DEL)";
      }
    } else if (isMiddle) {
      role = "PASE";
      roleLabel = `${i + 1}\xBA Pase: ${card.position}`;
      if (card.position === "MED") {
        middleMedCount += 1;
        middleMedMultBonus = round2(middleMedMultBonus + 0.35);
        bonusActive = true;
        multBonus = 0.35;
        bonusLabel = "+0.35 Mult";
      }
    } else {
      role = "PASE";
      roleLabel = `${i + 1}\xBA Pase: ${card.position}`;
    }
    cardRoles.push({
      index: i,
      cardId: card.id,
      position: card.position,
      effectivePosition,
      role,
      roleLabel,
      bonusLabel,
      bonusActive,
      chipsBonus,
      multBonus,
      paredWithPrevious
    });
  }
  const jugadaDePizarraActive = isStrictPitchProgression(chain, falso9Id);
  return {
    cardRoles,
    salidaLimpiaActive,
    salidaLimpiaChips,
    middleMedCount,
    middleMedMultBonus,
    paredRapidaActive,
    paredRapidaChips,
    definicionActive,
    definicionChips,
    jugadaDePizarraActive
  };
}
function evaluatePokerCombos(chain, options = {}) {
  if (chain.length < 2) return [];
  const falso9Id = options.falso9CardId ?? null;
  const hasFalso9InChain = Boolean(
    falso9Id && chain.some((c) => c.id === falso9Id && c.position === "MED")
  );
  const defCount = chain.filter((c) => c.position === "DEF").length;
  const medCount = chain.filter((c) => c.position === "MED").length;
  const delOriginalCount = chain.filter((c) => c.position === "DEL").length;
  const delCount = delOriginalCount + (hasFalso9InChain ? 1 : 0);
  const highQualityCount = chain.filter(
    (c) => clampAttribute(c.attributes.calidad) >= 60
  ).length;
  const canteranoCount = chain.filter(
    (c) => c.tags.includes("Canterano") || c.edition === "CANTERANO"
  ).length;
  const crackCount = chain.filter((c) => c.tags.includes("Crack")).length;
  const muroCount = chain.filter((c) => c.tags.includes("Muro")).length;
  const finisherCard = chain[chain.length - 1];
  const hasTanqueFinisher = Boolean(finisherCard && finisherCard.tags.includes("Tanque"));
  const combos = [];
  if (chain.length === 2) {
    if (defCount === 1 && delCount === 1) {
      combos.push({
        id: "CONTRAGOLPE_DIRECTO",
        name: "Contragolpe Directo",
        requirementLabel: "DEF + DEL",
        effectLabel: "x1.3 Mult",
        chipsBonus: 0,
        multFactor: 1.3
      });
    }
    if (medCount === 2) {
      combos.push({
        id: "PARED_CORTA",
        name: "Pared Corta",
        requirementLabel: "MED + MED",
        effectLabel: "+25 PEGADA",
        chipsBonus: 25,
        multFactor: 1
      });
    }
    if (delCount === 2) {
      combos.push({
        id: "DOBLE_DELANTERO",
        name: "Doble Delantero",
        requirementLabel: "DEL + DEL",
        effectLabel: "+35 PEGADA",
        chipsBonus: 35,
        multFactor: 1
      });
    }
  }
  if (isStrictPitchProgression(chain, falso9Id)) {
    combos.push({
      id: "JUGADA_DE_PIZARRA",
      name: "\xA1JUGADA DE PIZARRA!",
      requirementLabel: "Progresi\xF3n estricta DEF \u2192 MED \u2192 DEL",
      effectLabel: "x2.0 Mult",
      chipsBonus: 0,
      multFactor: 2
    });
  }
  if (chain.length >= 4 && highQualityCount >= 4) {
    combos.push({
      id: "TIKI_TAKA_TOTAL",
      name: "Tiki-Taka Total",
      requirementLabel: "4+ cromos con CAL \u2265 60",
      effectLabel: "+60 PEGADA \xB7 x1.5 Mult",
      chipsBonus: 60,
      multFactor: 1.5
    });
  }
  if (chain.length >= 5) {
    combos.push({
      id: "ASEDIO_DESESPERADA",
      name: "Asedio Masivo",
      requirementLabel: "5+ cromos (agota al grupo)",
      effectLabel: "x2.5 Mult",
      chipsBonus: 0,
      multFactor: 2.5
    });
  }
  if (defCount >= 2 && delCount >= 1) {
    combos.push({
      id: "CONTRAGOLPE_LETAL",
      name: "Contragolpe Letal",
      requirementLabel: "2 DEF + 1 DEL",
      effectLabel: "x1.8 Mult",
      chipsBonus: 0,
      multFactor: 1.8
    });
  }
  if (defCount >= 1 && medCount >= 1 && delCount >= 1) {
    combos.push({
      id: "TRANSICION_PERFECTA",
      name: "Transici\xF3n Perfecta",
      requirementLabel: "DEF + MED + DEL",
      effectLabel: "x1.5 Mult",
      chipsBonus: 0,
      multFactor: 1.5
    });
  }
  if (delCount >= 3) {
    combos.push({
      id: "TRIDENTE_OFENSIVO",
      name: "Tridente Ofensivo",
      requirementLabel: "3 DEL",
      effectLabel: "+50 PEGADA",
      chipsBonus: 50,
      multFactor: 1
    });
  }
  if (medCount >= 3) {
    combos.push({
      id: "CONTROL_TOTAL",
      name: "Control Total",
      requirementLabel: "3 MED",
      effectLabel: "+40 PEGADA",
      chipsBonus: 40,
      multFactor: 1
    });
  }
  if (canteranoCount >= 2) {
    combos.push({
      id: "QUIMICA_CANTERA",
      name: "Qu\xEDmica de Cantera",
      requirementLabel: "2+ Canteranos",
      effectLabel: "+25 PEGADA",
      chipsBonus: 25,
      multFactor: 1
    });
  }
  if (crackCount >= 2) {
    combos.push({
      id: "SOCIEDAD_GALACTICA",
      name: "Sociedad Gal\xE1ctica",
      requirementLabel: "2+ Cracks",
      effectLabel: "x1.4 Mult",
      chipsBonus: 0,
      multFactor: 1.4
    });
  }
  if (muroCount >= 2) {
    combos.push({
      id: "MURO_INFRANQUEABLE",
      name: "Muro Infranqueable",
      requirementLabel: "2+ Muros",
      effectLabel: "+30 PEGADA",
      chipsBonus: 30,
      multFactor: 1
    });
  }
  if (hasTanqueFinisher) {
    combos.push({
      id: "TANQUE_ROMPEDOR",
      name: "Tanque Rompedor",
      requirementLabel: "Tanque rematando",
      effectLabel: "+40 PEGADA",
      chipsBonus: 40,
      multFactor: 1
    });
  }
  return combos;
}
function calculateChance(input) {
  const {
    chain,
    formation,
    formationChainBonusApplied,
    perks,
    revulsivo,
    barraRivalBase,
    kickoffBarraOriginal,
    paloWearActive = false,
    isExtraTime,
    bossModifier = "NONE",
    dailyModifierId = null,
    mutatorOverride = null,
    division = 1,
    matchNumber = 1,
    matchSeed = "NO-SEED",
    enablePokerCombos = false,
    enableTacticalOrder = false,
    isHomeGame = true,
    chanceNumber = 1,
    chancesRegularTotal = 4,
    infiniteSeason = 0,
    totalRunGoals = 0
  } = input;
  if (chain.length === 0) {
    throw new Error("Cannot calculate chance with an empty card chain");
  }
  const finisherCard = chain[chain.length - 1];
  const falso9CardId = findFalso9CardId(chain, perks);
  const tacticalSequence = enableTacticalOrder ? evaluateTacticalSequence(chain, { falso9CardId, bossModifier }) : void 0;
  const cardContributions = [];
  let fichas = 0;
  let mult = 1;
  let malditoCount = 0;
  for (let i = 0; i < chain.length; i++) {
    const card = chain[i];
    const isFinisher = i === chain.length - 1;
    const isFalso9 = falso9CardId === card.id;
    const baseCalidad = clampAttribute(card.attributes.calidad);
    const blockedByBossModifier = bossModifier === "BARRO_FISICO_60" && card.attributes.fisico < 60;
    const effectiveCalidad = blockedByBossModifier ? 0 : baseCalidad;
    let finisherBonusChips = 0;
    if (enableTacticalOrder) {
      if (isFinisher) {
        finisherBonusChips = tacticalSequence?.definicionChips ?? 0;
      } else if (isFalso9 && !blockedByBossModifier) {
        finisherBonusChips = round2(baseCalidad * 0.25);
      }
    } else {
      finisherBonusChips = (isFinisher || isFalso9) && !blockedByBossModifier ? round2(baseCalidad * 0.25) : 0;
    }
    let editionChips = 0;
    let editionMultFactor = 1;
    let editionRivalBarraPct = 0;
    let blockedMultByBossModifier = false;
    switch (card.edition) {
      case "FOIL":
        editionChips = blockedByBossModifier ? 0 : 20;
        break;
      case "HOLOGRAFICO":
        if (bossModifier === "PETRODOLARES_MIN_X2") {
          blockedMultByBossModifier = true;
          editionMultFactor = 1;
        } else {
          editionMultFactor = 1.5;
        }
        break;
      case "MALDITO":
        editionMultFactor = 2;
        editionRivalBarraPct = round2(MALDITO_BAR_MULTIPLIER - 1);
        malditoCount += 1;
        break;
      case "CANTERANO":
      case "NORMAL":
        break;
    }
    fichas = round2(fichas + effectiveCalidad + finisherBonusChips + editionChips);
    mult = round2(mult * editionMultFactor);
    cardContributions.push({
      cardId: card.id,
      cardName: card.name,
      position: card.position,
      edition: card.edition,
      isFinisher,
      isFalso9,
      baseCalidad: effectiveCalidad,
      finisherBonusChips,
      editionChips,
      editionMultFactor,
      editionRivalBarraPct,
      blockedByBossModifier,
      blockedMultByBossModifier
    });
  }
  if (tacticalSequence) {
    fichas = round2(
      fichas + tacticalSequence.salidaLimpiaChips + tacticalSequence.paredRapidaChips
    );
    mult = round2(mult + tacticalSequence.middleMedMultBonus);
  }
  let formationChipsBonus = 0;
  let formationMultBonus = 0;
  if (formation === "4-4-2") {
    if (hasFourFourTwoBalancedBonus(chain)) {
      formationMultBonus = FORMATION_442_BALANCED_MULT;
      mult = round2(mult + formationMultBonus);
    }
  } else if (formation === "5-3-2") {
    const defCount = chain.filter((c) => c.position === "DEF").length;
    if (defCount > 0) {
      formationChipsBonus = defCount * FORMATION_532_CHIPS_PER_DEF;
      fichas = round2(fichas + formationChipsBonus);
    }
  } else if (formation === "4-3-3") {
    const delCount = chain.filter(
      (c) => c.position === "DEL" || c.id === falso9CardId
    ).length;
    formationChipsBonus = delCount * FORMATION_433_CHIPS_PER_DEL;
    fichas = round2(fichas + formationChipsBonus);
  } else if (formation === "3-5-2") {
    const medCount = chain.filter((c) => c.position === "MED").length;
    formationMultBonus = round2(medCount * FORMATION_352_MULT_PER_MED);
    mult = round2(mult + formationMultBonus);
  }
  const synergies = evaluateSynergies(chain);
  let synergyRivalPct = 0;
  for (const syn of synergies) {
    fichas = round2(fichas + syn.chipsBonus);
    mult = round2(mult + syn.multBonus);
    synergyRivalPct = round2(synergyRivalPct + syn.rivalBarraPctBonus);
  }
  const pokerCombos = enablePokerCombos ? evaluatePokerCombos(chain, { falso9CardId }) : [];
  let rawComboMult = 1;
  for (const combo of pokerCombos) {
    fichas = round2(fichas + combo.chipsBonus);
    const effectiveComboMult = bossModifier === "PETRODOLARES_MIN_X2" && combo.multFactor > 1 && combo.multFactor < 2 ? 1 : combo.multFactor;
    rawComboMult *= effectiveComboMult;
  }
  const compressedComboMult = applyComboSoftCap(rawComboMult);
  mult = round2(mult * compressedComboMult);
  const avgFisico = chain.reduce((sum, c) => sum + c.attributes.fisico, 0) / chain.length;
  const physicalChipsBonus = avgFisico >= 70 ? 6 : 0;
  fichas = round2(fichas + physicalChipsBonus);
  const finisherMentalidad = finisherCard.attributes.mentalidad;
  const pressureMultBonus = isExtraTime && finisherMentalidad >= 70 ? 0.15 : finisherMentalidad >= 75 ? 0.05 : 0;
  mult = round2(mult + pressureMultBonus);
  const activeMutator = getMutatorById(dailyModifierId, mutatorOverride);
  let preMutatorRivalPct = 0;
  if (activeMutator?.modificarPeligro) {
    const preMutatorResult = activeMutator.modificarPeligro({
      phase: "PRE_PERKS",
      fichas,
      mult,
      peligro: round2(fichas * mult),
      chain,
      division,
      matchNumber,
      chanceNumber,
      isExtraTime,
      rng: createMutatorRngStream(
        matchSeed,
        division,
        matchNumber,
        chanceNumber,
        "peligro-pre"
      )
    });
    if (preMutatorResult) {
      if (typeof preMutatorResult.fichas === "number") {
        fichas = round2(preMutatorResult.fichas);
      }
      if (typeof preMutatorResult.mult === "number") {
        mult = round2(preMutatorResult.mult);
      }
      if (typeof preMutatorResult.rivalBarraPct === "number") {
        preMutatorRivalPct = round2(preMutatorResult.rivalBarraPct);
      }
    }
  }
  const malditoBarMultiplier = Math.pow(MALDITO_BAR_MULTIPLIER, malditoCount);
  const malditoRivalPct = round2(malditoBarMultiplier - 1);
  const baseFichasBeforePerks = fichas;
  const baseMultBeforePerks = mult;
  const baseRivalPctBeforePerks = round2(
    synergyRivalPct + preMutatorRivalPct
  );
  const perkEval = evaluatePerksLeftToRight(
    perks,
    baseFichasBeforePerks,
    baseMultBeforePerks,
    baseRivalPctBeforePerks,
    {
      isHomeGame,
      bossModifier,
      chain,
      chanceNumber,
      chancesRegularTotal,
      isExtraTime,
      falso9CardId,
      totalRunGoals
    }
  );
  let finalFichas = perkEval.fichas;
  let finalMult = perkEval.mult;
  let nonMalditoRivalPct = perkEval.rivalBarraPct;
  if (revulsivo) {
    switch (revulsivo.operation) {
      case "+fichas":
        finalFichas = round2(finalFichas + revulsivo.value);
        break;
      case "+mult":
        finalMult = round2(finalMult + revulsivo.value);
        break;
      case "x_mult":
        if (!(bossModifier === "PETRODOLARES_MIN_X2" && revulsivo.value < 2)) {
          finalMult = round2(finalMult * revulsivo.value);
        }
        break;
      case "rival_barra_pct":
        nonMalditoRivalPct = round2(nonMalditoRivalPct + revulsivo.value);
        break;
    }
  }
  if (paloWearActive) {
    nonMalditoRivalPct = round2(nonMalditoRivalPct + PALO_WEAR_RIVAL_BARRA_PCT);
  }
  if (bossModifier === "GALACTICOS_LAST_CHANCE_25" && (chanceNumber >= Math.max(1, chancesRegularTotal) || isExtraTime)) {
    nonMalditoRivalPct = round2(nonMalditoRivalPct + 0.25);
  }
  const effectiveKickoffOriginal = Math.max(
    barraRivalBase,
    kickoffBarraOriginal ?? barraRivalBase
  );
  const minBarraFloor = round2(
    effectiveKickoffOriginal * MIN_RIVAL_BAR_FLOOR_RATIO
  );
  const computeAdjustedBarra = (pct) => {
    const baseFactor = Math.max(MIN_RIVAL_BAR_FLOOR_RATIO, 1 + pct);
    const scaled = round2(barraRivalBase * baseFactor * malditoBarMultiplier);
    return round2(Math.max(minBarraFloor, scaled));
  };
  let totalRivalBarraPctModifier = round2(
    (1 + nonMalditoRivalPct) * malditoBarMultiplier - 1
  );
  let adjustedBarraRival = computeAdjustedBarra(nonMalditoRivalPct);
  let rawPeligroBeforeSoftCap = round2(
    Math.max(0, finalFichas) * Math.max(0.1, finalMult)
  );
  const softCapThreshold = infiniteSeason >= 1 ? computeSoftCapThreshold(infiniteSeason) : null;
  let peligro = computePeligro(finalFichas, finalMult, infiniteSeason);
  let softCapApplied = softCapThreshold !== null && rawPeligroBeforeSoftCap > softCapThreshold;
  if (activeMutator?.modificarPeligro) {
    const postMutatorResult = activeMutator.modificarPeligro({
      phase: "POST_PERKS",
      fichas: finalFichas,
      mult: finalMult,
      peligro,
      chain,
      division,
      matchNumber,
      chanceNumber,
      isExtraTime,
      rng: createMutatorRngStream(
        matchSeed,
        division,
        matchNumber,
        chanceNumber,
        "peligro-post"
      )
    });
    if (postMutatorResult) {
      let recalcPeligro = false;
      if (typeof postMutatorResult.fichas === "number") {
        finalFichas = round2(postMutatorResult.fichas);
        recalcPeligro = true;
      }
      if (typeof postMutatorResult.mult === "number") {
        finalMult = round2(postMutatorResult.mult);
        recalcPeligro = true;
      }
      if (typeof postMutatorResult.rivalBarraPct === "number") {
        nonMalditoRivalPct = round2(
          nonMalditoRivalPct + postMutatorResult.rivalBarraPct
        );
        totalRivalBarraPctModifier = round2(
          (1 + nonMalditoRivalPct) * malditoBarMultiplier - 1
        );
        adjustedBarraRival = computeAdjustedBarra(nonMalditoRivalPct);
      }
      if (recalcPeligro) {
        rawPeligroBeforeSoftCap = round2(
          Math.max(0, finalFichas) * Math.max(0.1, finalMult)
        );
        peligro = computePeligro(finalFichas, finalMult, infiniteSeason);
        softCapApplied = softCapThreshold !== null && rawPeligroBeforeSoftCap > softCapThreshold;
      }
      if (typeof postMutatorResult.peligro === "number") {
        peligro = round2(Math.max(0, postMutatorResult.peligro));
      }
    }
  }
  return {
    chain: [...chain],
    finisherCardId: finisherCard.id,
    falso9CardId,
    cardContributions,
    formationId: formation,
    formationChipsBonus,
    formationMultBonus,
    formationChainBonusApplied,
    synergies,
    pokerCombos,
    tacticalSequence,
    pressureMultBonus,
    physicalChipsBonus,
    baseFichasBeforePerks,
    baseMultBeforePerks,
    malditoRivalPct,
    perkSteps: perkEval.steps,
    revulsivoApplied: revulsivo ? { ...revulsivo } : null,
    finalFichas,
    finalMult,
    peligro,
    rawPeligroBeforeSoftCap,
    softCapThreshold,
    softCapApplied,
    totalRivalBarraPctModifier,
    adjustedBarraRival,
    paloWearApplied: Boolean(paloWearActive),
    bossModifier,
    dailyModifierId,
    chanceNumber
  };
}

// ../../dev/shm/roguefut_work/RogueFut/src/core/rulesMetadata.ts
var SYNERGY_TAG_RULES = {
  Canterano: {
    tag: "Canterano",
    label: { es: "Canterano", en: "Academy" },
    synergyEffect: {
      es: "+8 PEGADA por cada cromo Canterano (2+ en jugada; incluye edici\xF3n Promesa).",
      en: "+8 POWER per Academy card (2+ in play; includes Prospect edition)."
    },
    associatedCombo: {
      id: "quimica-cantera",
      name: { es: "Qu\xEDmica de Cantera", en: "Academy Chemistry" },
      requirement: { es: "2+ cromos Canteranos", en: "2+ Academy cards" },
      effect: { es: "+25 PEGADA", en: "+25 POWER" },
      pegadaText: { es: "+25 Pegada", en: "+25 Power" }
    }
  },
  Veterano: {
    tag: "Veterano",
    label: { es: "Veterano", en: "Veteran" },
    synergyEffect: {
      es: "+0.15 Mult si Mentalidad media \u2265 60, o +0.08 Mult (2+ en jugada).",
      en: "+0.15 Mult if avg Mentality \u2265 60, or +0.08 Mult (2+ in play)."
    },
    associatedCombo: null
  },
  Crack: {
    tag: "Crack",
    label: { es: "Crack", en: "Star" },
    synergyEffect: {
      es: "+0.25 Mult al juntar 2+ en jugada.",
      en: "+0.25 Mult with 2+ in play."
    },
    associatedCombo: {
      id: "sociedad-galactica",
      name: { es: "Sociedad Gal\xE1ctica", en: "Galactic Partnership" },
      requirement: { es: "2+ cromos Crack", en: "2+ Star cards" },
      effect: { es: "x1.4 Mult", en: "x1.4 Mult" },
      multText: { es: "x1.4 Mult", en: "x1.4 Mult" }
    }
  },
  Bocazas: {
    tag: "Bocazas",
    label: { es: "Bocazas", en: "Loudmouth" },
    synergyEffect: {
      es: "+0.30 Mult y +5% Barra Rival al juntar 2+ en jugada.",
      en: "+0.30 Mult & +5% Rival Bar with 2+ in play."
    },
    associatedCombo: null
  },
  Muro: {
    tag: "Muro",
    label: { es: "Muro", en: "Wall" },
    synergyEffect: {
      es: "\u22128% Barra Rival al juntar 2+ en jugada.",
      en: "\u22128% Rival Bar with 2+ in play."
    },
    associatedCombo: {
      id: "muro-infranqueable",
      name: { es: "Muro Infranqueable", en: "Impenetrable Wall" },
      requirement: { es: "2+ cromos Muro", en: "2+ Wall cards" },
      effect: { es: "+30 PEGADA", en: "+30 POWER" },
      pegadaText: { es: "+30 Pegada", en: "+30 Power" }
    }
  },
  Tanque: {
    tag: "Tanque",
    label: { es: "Tanque", en: "Tank" },
    synergyEffect: {
      es: "+15 PEGADA si F\xEDsico medio \u2265 65, o +8 PEGADA (2+ en jugada).",
      en: "+15 POWER if avg Physical \u2265 65, or +8 POWER (2+ in play)."
    },
    associatedCombo: {
      id: "tanque-rompedor",
      name: { es: "Tanque Rompedor", en: "Battering Tank" },
      requirement: { es: "Cromo Tanque rematando \xFAltimo", en: "Tank card finishing last" },
      effect: { es: "+40 PEGADA", en: "+40 POWER" },
      pegadaText: { es: "+40 Pegada", en: "+40 Power" }
    }
  }
};
var SYNERGY_TAG_ORDER = [
  "Canterano",
  "Muro",
  "Tanque",
  "Crack",
  "Veterano",
  "Bocazas"
];
var PLAYBOOK_COMBO_RULES = {
  "jugada-pizarra": {
    id: "jugada-pizarra",
    title: { es: "\xA1Jugada de Pizarra!", en: "Set-Piece Masterclass!" },
    requirement: {
      es: "Orden estricto POR/DEF \u2192 MED \u2192 DEL",
      en: "Strict order GK/DEF \u2192 MID \u2192 FWD"
    },
    multText: { es: "x2.0 Mult", en: "x2.0 Mult" }
  },
  "contragolpe-directo": {
    id: "contragolpe-directo",
    title: { es: "Contragolpe Directo", en: "Direct Counter" },
    requirement: { es: "Solo 2 cartas: DEF + DEL", en: "Exact 2 cards: DEF + FWD" },
    multText: { es: "x1.3 Mult", en: "x1.3 Mult" }
  },
  "pared-rapida": {
    id: "pared-rapida",
    title: { es: "Pared R\xE1pida", en: "Quick One-Two" },
    requirement: {
      es: "2 MED consecutivos en la jugada (1\xD7 por jugada)",
      en: "2 consecutive MIDs in play (1\xD7 per play)"
    },
    pegadaText: { es: "+30 Pegada", en: "+30 Power" }
  },
  "tridente-ofensivo": {
    id: "tridente-ofensivo",
    title: { es: "Tridente Ofensivo", en: "Attacking Trident" },
    requirement: {
      es: "3 DEL en el ataque (requiere Falso 9 con 2 DEL base)",
      en: "3 FWDs in play (requires False 9 with 2 base FWDs)"
    },
    pegadaText: { es: "+50 Pegada", en: "+50 Power" }
  },
  "tiki-taka-total": {
    id: "tiki-taka-total",
    title: { es: "Tiki-Taka Total", en: "Total Tiki-Taka" },
    requirement: {
      es: "4+ cartas con Calidad \u2265 60",
      en: "4+ cards with Quality \u2265 60"
    },
    pegadaText: { es: "+60 Pegada", en: "+60 Power" },
    multText: { es: "x1.5 Mult", en: "x1.5 Mult" }
  },
  "asedio-masivo": {
    id: "asedio-masivo",
    title: { es: "Asedio Masivo", en: "Massive Siege" },
    requirement: {
      es: "5+ cartas cualesquiera (agota al grupo)",
      en: "5+ cards of any kind (exhausts the group)"
    },
    multText: { es: "x2.5 Mult", en: "x2.5 Mult" }
  },
  "quimica-cantera": {
    id: "quimica-cantera",
    title: SYNERGY_TAG_RULES.Canterano.associatedCombo.name,
    requirement: SYNERGY_TAG_RULES.Canterano.associatedCombo.requirement,
    pegadaText: SYNERGY_TAG_RULES.Canterano.associatedCombo.pegadaText,
    associatedTag: "Canterano"
  },
  "sociedad-galactica": {
    id: "sociedad-galactica",
    title: SYNERGY_TAG_RULES.Crack.associatedCombo.name,
    requirement: SYNERGY_TAG_RULES.Crack.associatedCombo.requirement,
    multText: SYNERGY_TAG_RULES.Crack.associatedCombo.multText,
    associatedTag: "Crack"
  },
  "muro-infranqueable": {
    id: "muro-infranqueable",
    title: SYNERGY_TAG_RULES.Muro.associatedCombo.name,
    requirement: SYNERGY_TAG_RULES.Muro.associatedCombo.requirement,
    pegadaText: SYNERGY_TAG_RULES.Muro.associatedCombo.pegadaText,
    associatedTag: "Muro"
  },
  "tanque-rompedor": {
    id: "tanque-rompedor",
    title: SYNERGY_TAG_RULES.Tanque.associatedCombo.name,
    requirement: SYNERGY_TAG_RULES.Tanque.associatedCombo.requirement,
    pegadaText: SYNERGY_TAG_RULES.Tanque.associatedCombo.pegadaText,
    associatedTag: "Tanque"
  },
  "transicion-perfecta": {
    id: "transicion-perfecta",
    title: { es: "Transici\xF3n Perfecta", en: "Perfect Transition" },
    requirement: { es: "DEF + MED + DEL", en: "DEF + MID + FWD" },
    multText: { es: "x1.5 Mult", en: "x1.5 Mult" },
    secondary: true
  },
  "contragolpe-letal": {
    id: "contragolpe-letal",
    title: { es: "Contragolpe Letal", en: "Lethal Counter" },
    requirement: { es: "2 DEF + 1 DEL", en: "2 DEF + 1 FWD" },
    multText: { es: "x1.8 Mult", en: "x1.8 Mult" },
    secondary: true
  },
  "control-total": {
    id: "control-total",
    title: { es: "Control Total", en: "Total Control" },
    requirement: { es: "3 MED", en: "3 MID" },
    pegadaText: { es: "+40 Pegada", en: "+40 Power" },
    secondary: true
  },
  "pared-corta": {
    id: "pared-corta",
    title: { es: "Pared Corta", en: "Short Wall-Pass" },
    requirement: { es: "Solo 2 cartas: MED + MED", en: "Exact 2 cards: MID + MID" },
    pegadaText: { es: "+25 Pegada", en: "+25 Power" },
    secondary: true
  },
  "doble-delantero": {
    id: "doble-delantero",
    title: { es: "Doble Delantero", en: "Twin Strikers" },
    requirement: { es: "Solo 2 cartas: DEL + DEL", en: "Exact 2 cards: FWD + FWD" },
    pegadaText: { es: "+35 Pegada", en: "+35 Power" },
    secondary: true
  }
};
var POSITION_ROLE_RULES = {
  POR: {
    position: "POR",
    detailHint: {
      es: "1\xBA en jugada (Salida Limpia): +25 PEGADA.",
      en: "1st in play (Clean Build): +25 POWER."
    }
  },
  DEF: {
    position: "DEF",
    detailHint: {
      es: "1\xBA en jugada (Salida Limpia): +25 PEGADA \xB7 En 5-3-2: 6\xBA cromo y +12 PEGADA por cada DEF.",
      en: "1st in play (Clean Build): +25 POWER \xB7 In 5-3-2: 6th card & +12 POWER per DEF."
    }
  },
  MED: {
    position: "MED",
    detailHint: {
      es: "Intermedio en jugada (Pase): +0.35 Mult \xB7 2 MED seguidos: +30 PEGADA (1\xD7 por jugada).",
      en: "Middle of play (Pass): +0.35 Mult \xB7 2 consecutive MIDs: +30 POWER (1\xD7 per play)."
    }
  },
  DEL: {
    position: "DEL",
    detailHint: {
      es: "\xDAltimo en jugada (Remate): +50% Calidad en PEGADA.",
      en: "Last in play (Finish): +50% Quality as POWER."
    }
  }
};
var CARD_EDITION_RULES = {
  NORMAL: {
    edition: "NORMAL",
    label: { es: "Normal", en: "Normal" },
    shortEffect: { es: "Cromo est\xE1ndar", en: "Standard card" },
    fullDescription: {
      es: "Cromo base de colecci\xF3n sin efecto adicional de edici\xF3n. Aporta su Calidad como PEGADA y cuenta para combos y sinergias.",
      en: "Base collectible card with no extra edition effect. Contributes its Quality as POWER and counts toward combos and synergies."
    },
    synergyTip: {
      es: "Puedes mejorarlo a Foil con la recompensa de Saltar Tienda o subir su Calidad +5 en Entrenamiento.",
      en: "Upgrade it to Foil via Skip Shop rewards or train it for +5 Quality in the Shop."
    },
    shopRatePct: 80
  },
  FOIL: {
    edition: "FOIL",
    label: { es: "Foil / Brillante", en: "Foil / Shiny" },
    shortEffect: { es: "+20 PEGADA", en: "+20 POWER" },
    fullDescription: {
      es: "Acabado met\xE1lico con brillo diagonal. Suma +20 PEGADA fijos a cada jugada donde participe el cromo.",
      en: "Metallic diagonal-sheen finish. Adds +20 flat POWER to every play featuring this card."
    },
    synergyTip: {
      es: "Ideal en jugadas con muchos multiplicadores (3-5-2 o Jugada de Pizarra) y activa Ego Gal\xE1ctico / Tridente Gal\xE1ctico.",
      en: "Great in high-multiplier plays (3-5-2 or Set-Piece) and triggers Galactic Ego / Galactic Trident."
    },
    shopRatePct: 8
  },
  HOLOGRAFICO: {
    edition: "HOLOGRAFICO",
    label: { es: "Hologr\xE1fico", en: "Holographic" },
    shortEffect: { es: "x1.5 Mult", en: "x1.5 Mult" },
    fullDescription: {
      es: "Brillo arco\xEDris prism\xE1tico. Multiplica el Multiplicador de la jugada por x1.5 (ojo: bloqueado ante el Jefe Petrod\xF3lares < x2.0).",
      en: "Prismatic rainbow sheen. Multiplies play Mult by x1.5 (note: blocked against Petrodollars Boss < x2.0)."
    },
    synergyTip: {
      es: "Escala de maravilla junto a cromos con alta Calidad y Talentos de +Mult.",
      en: "Scales great alongside high-Quality cards and +Mult Talents."
    },
    shopRatePct: 4
  },
  CANTERANO: {
    edition: "CANTERANO",
    label: { es: "Promesa", en: "Prospect" },
    shortEffect: { es: "+3 CAL (victoria si juega)", en: "+3 QUA (win if played)" },
    fullDescription: {
      es: "Promesa de la Academia. Solo la edici\xF3n Promesa (no la etiqueta Canterano) gana +3 de Calidad permanente tras cada victoria en la que haya jugado (hasta 99). Tambi\xE9n cuenta para la sinergia y combo Canterano.",
      en: "Academy prospect. Only the Prospect edition (not the Academy tag) gains +3 permanent Quality after every win in which the card played (up to 99). Also counts toward Academy synergy and combo."
    },
    synergyTip: {
      es: "F\xEDchalo en Divisiones 1\u20132 y alin\xE9alo en cada victoria para escalar su Calidad; la etiqueta Canterano sola no sube Calidad.",
      en: "Sign it in Divisions 1\u20132 and field it in wins to grow Quality; the Academy tag alone does not grant Quality growth."
    },
    shopRatePct: 6
  },
  MALDITO: {
    edition: "MALDITO",
    label: { es: "Maldito", en: "Cursed" },
    shortEffect: { es: "x2.0 Mult \xB7 \xD71.20 rival", en: "x2.0 Mult \xB7 \xD71.20 rival" },
    fullDescription: {
      es: "Aura oscura de alto riesgo. Duplica tu Mult (x2.0, inmune al bloqueo de Petrod\xF3lares), pero multiplica la Barra Rival por \xD71.20 por cada cromo Maldito en la jugada.",
      en: "High-risk dark aura. Doubles your Mult (x2.0, immune to Petrodollars block), but multiplies the Rival Bar by \xD71.20 for each Cursed card in the play."
    },
    synergyTip: {
      es: "Apilar varios Malditos dispara la Barra rival de forma multiplicativa (\xD71.20\u207F); comp\xE9nsalo con Muros o Presi\xF3n Alta.",
      en: "Stacking multiple Cursed cards scales the Rival Bar multiplicatively (\xD71.20\u207F); offset it with Walls or High Press."
    },
    shopRatePct: 2
  }
};
var ATTRIBUTE_RULES = {
  calidad: {
    label: { es: "CALIDAD", en: "QUALITY" },
    short: { es: "CAL", en: "QUA" },
    hint: { es: "Base PEGADA", en: "Base POWER" }
  },
  fisico: {
    label: { es: "F\xCDSICO", en: "PHYSICAL" },
    short: { es: "F\xCDS", en: "PHY" },
    hint: {
      es: "Media F\xCDS jugada \u2265 70: +6 PEGADA",
      en: "Play avg PHY \u2265 70: +6 POWER"
    }
  },
  mentalidad: {
    label: { es: "MENTALIDAD", en: "MENTALITY" },
    short: { es: "MEN", en: "MEN" },
    hint: {
      es: "\xDAltimo \u2265 75: +0.05\xD7; Pr\xF3rr. \u2265 70: +0.15\xD7",
      en: "Last \u2265 75: +0.05\xD7; ET \u2265 70: +0.15\xD7"
    }
  }
};

// ../../dev/shm/roguefut_work/RogueFut/src/core/engine.ts
var SQUAD_SIZE = 11;
var REGULAR_CHANCES = 4;
function rollBaseChainLength(rng) {
  const r = rng.stream("partido").next();
  if (r < 0.3) return 2;
  if (r < 0.75) return 3;
  return 4;
}
function hasFiveThreeTwoBonus(squad, formation) {
  if (formation !== "5-3-2") return false;
  const defCount = squad.filter((c) => c.position === "DEF").length;
  return defCount >= 3;
}
function extractFromCircularQueue(squad, cursor, length) {
  if (squad.length !== SQUAD_SIZE) {
    throw new Error(`Squad must contain exactly ${SQUAD_SIZE} cards`);
  }
  if (length <= 0) {
    throw new Error(`Chain length must be positive, got ${length}`);
  }
  const normalizedCursor = (cursor % SQUAD_SIZE + SQUAD_SIZE) % SQUAD_SIZE;
  const chain = [];
  for (let i = 0; i < length; i++) {
    const idx = (normalizedCursor + i) % SQUAD_SIZE;
    chain.push(squad[idx]);
  }
  const nextCursor = (normalizedCursor + length) % SQUAD_SIZE;
  return { chain, nextCursor };
}
var BOSS_GOALS_REDUCTION = 1;
var BOSS_MIN_GOALS = 1;
var LAST_BREATH_REVIVE_COUNT = 3;
var CANTERANO_MATCH_WIN_GROWTH = 3;
function rollGolesRival(rng, division, matchType = "normal", bossModifier = "NONE") {
  const r = rng.stream("partido").next();
  if (bossModifier === "REGIMEN_PENALTIES_2") {
    return r < 0.35 ? 1 : 2;
  }
  if (matchType === "jefe") {
    if (division <= 1) {
      return r < 0.25 ? 0 : r < 0.7 ? 1 : 2;
    }
    return r < 0.15 ? 0 : r < 0.55 ? 1 : 2;
  }
  if (matchType === "mini-jefe") {
    return r < 0.3 ? 0 : 1;
  }
  return r < 0.45 ? 0 : 1;
}
function createMatchState(config, squad, perks, revulsivos, rng, lives = 1) {
  if (squad.length !== SQUAD_SIZE) {
    throw new Error(`Match requires exactly ${SQUAD_SIZE} cards in squad`);
  }
  const maxSlots = Math.max(1, Math.min(5, config.maxPerkSlots));
  const activePerks = perks.slice(0, maxSlots).map((p) => ({ ...p }));
  const bench = revulsivos.slice(0, 3).map((r) => ({ ...r }));
  const bossModifier = config.bossModifier ?? "NONE";
  const infiniteSeason = config.infiniteSeason ?? getInfiniteSeason(config.division);
  const dailyModifierId = config.dailyModifierId ?? null;
  const activeMutator = getMutatorById(dailyModifierId, config.mutatorOverride);
  const baseGolesRival = config.golesRivalOverride !== void 0 && config.golesRivalOverride !== null ? Math.max(0, Math.min(4, Math.round(config.golesRivalOverride))) : rollGolesRival(rng, config.division, config.matchType, bossModifier);
  const baseRawBarraRival = computeBarraRival(
    config.division,
    config.matchNumber,
    config.matchType
  );
  let golesRival = baseGolesRival;
  let rawBarraRival = baseRawBarraRival;
  if (activeMutator?.onMatchOutcome) {
    const kickoffOutcome = activeMutator.onMatchOutcome({
      phase: "KICKOFF",
      golesUsuario: 0,
      golesRival,
      barraRivalBase: rawBarraRival,
      status: "IN_PROGRESS",
      division: config.division,
      matchNumber: config.matchNumber,
      matchType: config.matchType,
      history: [],
      rng: createMutatorRngStream(
        config.seed,
        config.division,
        config.matchNumber,
        0,
        "outcome-kickoff"
      )
    });
    if (kickoffOutcome) {
      if (typeof kickoffOutcome.golesRival === "number") {
        golesRival = Math.max(0, Math.min(4, Math.round(kickoffOutcome.golesRival)));
      }
      if (typeof kickoffOutcome.barraRivalMultiplier === "number") {
        rawBarraRival = round2(rawBarraRival * kickoffOutcome.barraRivalMultiplier);
      }
    }
  }
  const baseRegularChances = config.chancesRegularTotal ?? REGULAR_CHANCES;
  const chancesRegularTotal = activeMutator?.modificarOcasiones ? Math.max(
    1,
    Math.round(
      activeMutator.modificarOcasiones({
        baseChances: baseRegularChances,
        division: config.division,
        matchNumber: config.matchNumber,
        matchType: config.matchType,
        rng: createMutatorRngStream(
          config.seed,
          config.division,
          config.matchNumber,
          0,
          "ocasiones"
        )
      })
    )
  ) : baseRegularChances;
  const maletin25 = activePerks.some(
    (p) => p.specialEffect === "MALETIN_KICKOFF_25"
  );
  const maletin15 = activePerks.some(
    (p) => p.specialEffect === "MALETIN_KICKOFF_15"
  );
  const maletinApplied = maletin25 || maletin15;
  const barraRivalBase = maletin25 ? round2(rawBarraRival * 0.75) : maletin15 ? round2(rawBarraRival * 0.85) : rawBarraRival;
  return {
    config: {
      ...config,
      maxPerkSlots: maxSlots,
      infiniteSeason,
      isHomeGame: config.isHomeGame ?? config.matchNumber % 2 === 1
    },
    divisionInfo: getDivisionInfo(config.division),
    squad: squad.map((c) => ({
      ...c,
      attributes: { ...c.attributes },
      tags: [...c.tags]
    })),
    queueCursor: 0,
    perks: activePerks,
    revulsivos: bench,
    golesRival,
    golesUsuario: 0,
    barraRivalBase,
    kickoffBarraOriginal: rawBarraRival,
    maletinApplied,
    chancesRegularTotal,
    currentChanceNumber: 0,
    status: "IN_PROGRESS",
    lives,
    selectedCardIds: [],
    exhaustedCardIds: [],
    inyeccionUsedThisMatch: false,
    sueroUsedThisMatch: false,
    manoDeDiosUsedThisMatch: false,
    paloWearActive: false,
    pendingChance: null,
    history: [],
    canteranoUpgradedThisMatch: false
  };
}
function generateNextChance(state, rng) {
  if (state.status === "VICTORIA" || state.status === "DERROTA") {
    return state;
  }
  if (state.pendingChance) {
    return state;
  }
  const nextChanceNum = state.history.length + 1;
  const isExtraTime = state.status === "EXTRA_TIME";
  const baseChainLength = rollBaseChainLength(rng);
  const formationBonus = hasFiveThreeTwoBonus(state.squad, state.config.formation);
  const finalChainLength = baseChainLength + (formationBonus ? 1 : 0);
  const { chain, nextCursor } = extractFromCircularQueue(
    state.squad,
    state.queueCursor,
    finalChainLength
  );
  const calculation = calculateChance({
    chain,
    formation: state.config.formation,
    formationChainBonusApplied: formationBonus,
    perks: state.perks.slice(0, state.config.maxPerkSlots),
    revulsivo: null,
    barraRivalBase: state.barraRivalBase,
    kickoffBarraOriginal: state.kickoffBarraOriginal ?? state.barraRivalBase,
    paloWearActive: Boolean(state.paloWearActive),
    isExtraTime,
    bossModifier: state.config.bossModifier ?? "NONE",
    dailyModifierId: state.config.dailyModifierId ?? null,
    mutatorOverride: state.config.mutatorOverride ?? null,
    division: state.config.division,
    matchNumber: state.config.matchNumber,
    matchSeed: state.config.seed,
    isHomeGame: state.config.isHomeGame ?? state.config.matchNumber % 2 === 1,
    chanceNumber: nextChanceNum,
    chancesRegularTotal: state.chancesRegularTotal,
    infiniteSeason: state.config.infiniteSeason ?? getInfiniteSeason(state.config.division),
    totalRunGoals: getTotalRunGoalsForMatch(state)
  });
  const pendingChance = {
    chanceNumber: nextChanceNum,
    isExtraTime,
    baseChainLength,
    finalChainLength,
    queueStartCursor: state.queueCursor,
    queueEndCursor: nextCursor,
    chain,
    revulsivoSlotIndex: null,
    calculation
  };
  return {
    ...state,
    currentChanceNumber: nextChanceNum,
    pendingChance
  };
}
function getActiveMatchMutator(state) {
  return getMutatorById(
    state.config.dailyModifierId ?? null,
    state.config.mutatorOverride ?? null
  );
}
function evaluateMutatorCardFilter(state, overrideSelectedIds) {
  const mutator = getActiveMatchMutator(state);
  if (!mutator?.filtrarCartas) return null;
  const selectedIds = overrideSelectedIds ?? state.selectedCardIds ?? [];
  const cardById = new Map(state.squad.map((c) => [c.id, c]));
  const chain = [];
  for (const id of selectedIds) {
    const found = cardById.get(id);
    if (found) chain.push(found);
  }
  const chanceNumber = state.history.length + 1;
  return mutator.filtrarCartas({
    squad: state.squad,
    chain,
    exhaustedCardIds: state.exhaustedCardIds ?? [],
    division: state.config.division,
    matchNumber: state.config.matchNumber,
    chanceNumber,
    rng: createMutatorRngStream(
      state.config.seed,
      state.config.division,
      state.config.matchNumber,
      chanceNumber,
      "filtrar-cartas"
    )
  });
}
function isCardBlockedByBossModifier(card, bossModifier) {
  return bossModifier === "BARRO_FISICO_60" && card.attributes.fisico < 60;
}
function getAvailableSquadCount(state) {
  const exhaustedSet = new Set(state.exhaustedCardIds ?? []);
  const filter = evaluateMutatorCardFilter(state);
  const disabledSet = new Set(filter?.disabledCardIds ?? []);
  return state.squad.filter(
    (c) => !exhaustedSet.has(c.id) && !disabledSet.has(c.id)
  ).length;
}
function getUsableAvailableSquadCount(state) {
  const exhaustedSet = new Set(state.exhaustedCardIds ?? []);
  const filter = evaluateMutatorCardFilter(state);
  const disabledSet = new Set(filter?.disabledCardIds ?? []);
  const bossModifier = state.config.bossModifier ?? "NONE";
  return state.squad.filter(
    (c) => !exhaustedSet.has(c.id) && !disabledSet.has(c.id) && !isCardBlockedByBossModifier(c, bossModifier)
  ).length;
}
function canUseEmergencyLastBreath(state) {
  const exhaustedIds = state.exhaustedCardIds ?? [];
  if (exhaustedIds.length === 0) return false;
  const rawAvailable = getAvailableSquadCount(state);
  if (rawAvailable === 0) return true;
  const isGoldenGoal = state.status === "EXTRA_TIME";
  if (!isGoldenGoal) return false;
  const usableAvailable = getUsableAvailableSquadCount(state);
  if (usableAvailable >= LAST_BREATH_REVIVE_COUNT) return false;
  const cardById = new Map(state.squad.map((c) => [c.id, c]));
  const filter = evaluateMutatorCardFilter(state);
  const disabledSet = new Set(filter?.disabledCardIds ?? []);
  const bossModifier = state.config.bossModifier ?? "NONE";
  const hasUsableExhausted = exhaustedIds.some((id) => {
    const card = cardById.get(id);
    return Boolean(card) && !disabledSet.has(id) && !isCardBlockedByBossModifier(card, bossModifier);
  });
  return rawAvailable < LAST_BREATH_REVIVE_COUNT || hasUsableExhausted;
}
function getMinCardsRequiredForAttack(state) {
  const available = getAvailableSquadCount(state);
  if (available <= 0) return 0;
  const filter = evaluateMutatorCardFilter(state);
  const baseMin = available < 2 ? available : 2;
  if (typeof filter?.minCards === "number") {
    return Math.max(1, Math.min(available, Math.round(filter.minCards)));
  }
  return baseMin;
}
function getMaxCardsAllowedForAttack(state, candidateCardId, overrideSelectedIds) {
  const filter = evaluateMutatorCardFilter(state, overrideSelectedIds);
  let baseMax = 5;
  if (state.config.formation === "5-3-2") {
    const selectedIds = overrideSelectedIds ?? state.selectedCardIds ?? [];
    const cardById = new Map(state.squad.map((c) => [c.id, c]));
    const hasDefSelected = selectedIds.some(
      (id) => cardById.get(id)?.position === "DEF"
    );
    const candidateIsDef = candidateCardId ? cardById.get(candidateCardId)?.position === "DEF" : false;
    baseMax = hasDefSelected || candidateIsDef ? 6 : 5;
  }
  if (typeof filter?.maxCards === "number") {
    return Math.max(1, Math.min(baseMax, Math.round(filter.maxCards)));
  }
  return baseMax;
}
function getTotalRunGoalsForMatch(state) {
  return Math.max(0, (state.config.runGoalsBeforeMatch ?? 0) + state.golesUsuario);
}
function isRevulsivoBlockedByBoss(rev, bossModifier) {
  return Boolean(
    rev && bossModifier === "PETRODOLARES_MIN_X2" && rev.operation === "x_mult" && rev.value < 2
  );
}
function buildActivePlayPendingChance(state, selectedCardIds, revulsivoSlotIndex) {
  const minRequired = getMinCardsRequiredForAttack(state);
  const maxAllowed = getMaxCardsAllowedForAttack(
    state,
    void 0,
    selectedCardIds
  );
  if (minRequired === 0 || selectedCardIds.length < minRequired || selectedCardIds.length > maxAllowed) {
    return null;
  }
  const cardById = new Map(state.squad.map((c) => [c.id, c]));
  const chain = [];
  for (const id of selectedCardIds) {
    const found = cardById.get(id);
    if (found) chain.push(found);
  }
  if (chain.length < minRequired) return null;
  const filter = evaluateMutatorCardFilter(state, selectedCardIds);
  if (filter) {
    if (filter.chainValid === false) return null;
    const disabledSet = new Set(filter.disabledCardIds ?? []);
    if (chain.some((c) => disabledSet.has(c.id))) return null;
    if (filter.requiredCardIds && filter.requiredCardIds.length > 0) {
      const exhaustedSet = new Set(state.exhaustedCardIds ?? []);
      const selectedSet = new Set(selectedCardIds);
      for (const reqId of filter.requiredCardIds) {
        if (!exhaustedSet.has(reqId) && !disabledSet.has(reqId) && !selectedSet.has(reqId)) {
          return null;
        }
      }
    }
  }
  const candidateRevulsivo = revulsivoSlotIndex !== null && state.revulsivos[revulsivoSlotIndex] && !state.revulsivos[revulsivoSlotIndex].used ? state.revulsivos[revulsivoSlotIndex] : null;
  const revulsivo = candidateRevulsivo && !isRevulsivoBlockedByBoss(candidateRevulsivo, state.config.bossModifier) ? candidateRevulsivo : null;
  const isExtraTime = state.status === "EXTRA_TIME";
  const nextChanceNum = state.history.length + 1;
  const calculation = calculateChance({
    chain,
    formation: state.config.formation,
    formationChainBonusApplied: false,
    perks: state.perks.slice(0, state.config.maxPerkSlots),
    revulsivo,
    barraRivalBase: state.barraRivalBase,
    kickoffBarraOriginal: state.kickoffBarraOriginal ?? state.barraRivalBase,
    paloWearActive: Boolean(state.paloWearActive),
    isExtraTime,
    bossModifier: state.config.bossModifier ?? "NONE",
    dailyModifierId: state.config.dailyModifierId ?? null,
    mutatorOverride: state.config.mutatorOverride ?? null,
    division: state.config.division,
    matchNumber: state.config.matchNumber,
    matchSeed: state.config.seed,
    enablePokerCombos: true,
    enableTacticalOrder: true,
    isHomeGame: state.config.isHomeGame ?? state.config.matchNumber % 2 === 1,
    chanceNumber: nextChanceNum,
    chancesRegularTotal: state.chancesRegularTotal,
    infiniteSeason: state.config.infiniteSeason ?? getInfiniteSeason(state.config.division),
    totalRunGoals: getTotalRunGoalsForMatch(state)
  });
  return {
    chanceNumber: nextChanceNum,
    isExtraTime,
    baseChainLength: chain.length,
    finalChainLength: chain.length,
    queueStartCursor: state.queueCursor,
    queueEndCursor: state.queueCursor,
    chain,
    revulsivoSlotIndex: revulsivo ? revulsivoSlotIndex : null,
    calculation
  };
}
function toggleActiveHandCard(state, cardId) {
  if (state.status === "VICTORIA" || state.status === "DERROTA") {
    return state;
  }
  const exhaustedSet = new Set(state.exhaustedCardIds ?? []);
  if (exhaustedSet.has(cardId)) {
    return state;
  }
  const exists = state.squad.some((c) => c.id === cardId);
  if (!exists) return state;
  const prevSelected = state.selectedCardIds ?? [];
  const alreadyIdx = prevSelected.indexOf(cardId);
  let nextSelected;
  if (alreadyIdx >= 0) {
    nextSelected = prevSelected.filter((id) => id !== cardId);
  } else {
    const filter = evaluateMutatorCardFilter(state, prevSelected);
    if (filter?.disabledCardIds?.includes(cardId)) return state;
    const maxAllowed = getMaxCardsAllowedForAttack(state, cardId, prevSelected);
    if (prevSelected.length >= maxAllowed) return state;
    nextSelected = [...prevSelected, cardId];
  }
  const prevRevSlot = state.pendingChance?.revulsivoSlotIndex ?? null;
  const pendingChance = buildActivePlayPendingChance(
    state,
    nextSelected,
    prevRevSlot
  );
  return {
    ...state,
    currentChanceNumber: state.history.length + 1,
    selectedCardIds: nextSelected,
    pendingChance
  };
}
function insertActiveHandCardAt(state, cardId, insertIndex) {
  if (state.status === "VICTORIA" || state.status === "DERROTA") {
    return state;
  }
  const exhaustedSet = new Set(state.exhaustedCardIds ?? []);
  if (exhaustedSet.has(cardId)) return state;
  if (!state.squad.some((c) => c.id === cardId)) return state;
  const prevSelected = state.selectedCardIds ?? [];
  const existingIdx = prevSelected.indexOf(cardId);
  let nextSelected;
  if (existingIdx >= 0) {
    nextSelected = prevSelected.filter((id) => id !== cardId);
    const clamped = insertIndex !== void 0 ? Math.max(0, Math.min(nextSelected.length, insertIndex)) : nextSelected.length;
    nextSelected.splice(clamped, 0, cardId);
  } else {
    const filter = evaluateMutatorCardFilter(state, prevSelected);
    if (filter?.disabledCardIds?.includes(cardId)) return state;
    const maxAllowed = getMaxCardsAllowedForAttack(state, cardId, prevSelected);
    if (prevSelected.length >= maxAllowed) return state;
    nextSelected = [...prevSelected];
    const clamped = insertIndex !== void 0 ? Math.max(0, Math.min(nextSelected.length, insertIndex)) : nextSelected.length;
    nextSelected.splice(clamped, 0, cardId);
  }
  const prevRevSlot = state.pendingChance?.revulsivoSlotIndex ?? null;
  const pendingChance = buildActivePlayPendingChance(
    state,
    nextSelected,
    prevRevSlot
  );
  return {
    ...state,
    currentChanceNumber: state.history.length + 1,
    selectedCardIds: nextSelected,
    pendingChance
  };
}
function swapActiveHandCards(state, fromIndex, toIndex) {
  if (state.status === "VICTORIA" || state.status === "DERROTA") {
    return state;
  }
  const prevSelected = state.selectedCardIds ?? [];
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= prevSelected.length || toIndex >= prevSelected.length || fromIndex === toIndex) {
    return state;
  }
  const nextSelected = [...prevSelected];
  const temp = nextSelected[fromIndex];
  nextSelected[fromIndex] = nextSelected[toIndex];
  nextSelected[toIndex] = temp;
  const prevRevSlot = state.pendingChance?.revulsivoSlotIndex ?? null;
  const pendingChance = buildActivePlayPendingChance(
    state,
    nextSelected,
    prevRevSlot
  );
  return {
    ...state,
    currentChanceNumber: state.history.length + 1,
    selectedCardIds: nextSelected,
    pendingChance
  };
}
function removeActiveHandCard(state, cardId) {
  if (state.status === "VICTORIA" || state.status === "DERROTA") {
    return state;
  }
  const prevSelected = state.selectedCardIds ?? [];
  if (!prevSelected.includes(cardId)) return state;
  const nextSelected = prevSelected.filter((id) => id !== cardId);
  const prevRevSlot = state.pendingChance?.revulsivoSlotIndex ?? null;
  const pendingChance = buildActivePlayPendingChance(
    state,
    nextSelected,
    prevRevSlot
  );
  return {
    ...state,
    currentChanceNumber: state.history.length + 1,
    selectedCardIds: nextSelected,
    pendingChance
  };
}
function activateInyeccionMilagrosa(state, targetCardIds) {
  const activePerks = state.perks.slice(0, state.config.maxPerkSlots);
  const hasPerk = activePerks.some(
    (p) => p.specialEffect === "INYECCION_REVIVE_2"
  );
  if (!hasPerk || state.inyeccionUsedThisMatch) {
    return state;
  }
  const exhaustedIds = state.exhaustedCardIds ?? [];
  if (exhaustedIds.length === 0) return state;
  let toRevive;
  if (targetCardIds && targetCardIds.length > 0) {
    const exhaustedSet = new Set(exhaustedIds);
    toRevive = Array.from(
      new Set(targetCardIds.filter((id) => exhaustedSet.has(id)))
    ).slice(0, 2);
  } else {
    const exhaustedCards = state.squad.filter((c) => exhaustedIds.includes(c.id)).sort((a, b) => b.attributes.calidad - a.attributes.calidad);
    toRevive = exhaustedCards.slice(0, 2).map((c) => c.id);
  }
  if (toRevive.length === 0) return state;
  const reviveSet = new Set(toRevive);
  const nextExhausted = exhaustedIds.filter((id) => !reviveSet.has(id));
  const nextState = {
    ...state,
    exhaustedCardIds: nextExhausted,
    inyeccionUsedThisMatch: true
  };
  const pendingChance = buildActivePlayPendingChance(
    nextState,
    nextState.selectedCardIds ?? [],
    nextState.pendingChance?.revulsivoSlotIndex ?? null
  );
  return {
    ...nextState,
    pendingChance
  };
}
function activateSueroFisiologico(state, targetCardId) {
  const activePerks = state.perks.slice(0, state.config.maxPerkSlots);
  const hasPerk = activePerks.some(
    (p) => p.specialEffect === "SUERO_REVIVE_1"
  );
  if (!hasPerk || state.sueroUsedThisMatch) {
    return state;
  }
  const exhaustedIds = state.exhaustedCardIds ?? [];
  if (exhaustedIds.length === 0) return state;
  let toReviveId;
  if (targetCardId && exhaustedIds.includes(targetCardId)) {
    toReviveId = targetCardId;
  } else {
    const bestExhausted = state.squad.filter((c) => exhaustedIds.includes(c.id)).sort((a, b) => b.attributes.calidad - a.attributes.calidad)[0];
    toReviveId = bestExhausted?.id;
  }
  if (!toReviveId) return state;
  const nextExhausted = exhaustedIds.filter((id) => id !== toReviveId);
  const nextState = {
    ...state,
    exhaustedCardIds: nextExhausted,
    sueroUsedThisMatch: true
  };
  const pendingChance = buildActivePlayPendingChance(
    nextState,
    nextState.selectedCardIds ?? [],
    nextState.pendingChance?.revulsivoSlotIndex ?? null
  );
  return {
    ...nextState,
    pendingChance
  };
}
function emergencyLastBreathRevive(state) {
  if (!canUseEmergencyLastBreath(state)) return state;
  const exhaustedIds = state.exhaustedCardIds ?? [];
  if (exhaustedIds.length === 0) return state;
  const isGoldenGoal = state.status === "EXTRA_TIME";
  const usableAvailable = getUsableAvailableSquadCount(state);
  const reviveCount = isGoldenGoal ? Math.max(1, LAST_BREATH_REVIVE_COUNT - usableAvailable) : LAST_BREATH_REVIVE_COUNT;
  const cardById = new Map(state.squad.map((c) => [c.id, c]));
  const filter = evaluateMutatorCardFilter(state);
  const disabledSet = new Set(filter?.disabledCardIds ?? []);
  const bossModifier = state.config.bossModifier ?? "NONE";
  const usableExhaustedIds = exhaustedIds.filter((id) => {
    const card = cardById.get(id);
    if (!card) return false;
    return !disabledSet.has(id) && !isCardBlockedByBossModifier(card, bossModifier);
  });
  const otherExhaustedIds = exhaustedIds.filter(
    (id) => !usableExhaustedIds.includes(id)
  );
  const prioritized = [...usableExhaustedIds, ...otherExhaustedIds];
  const toRevive = new Set(prioritized.slice(0, reviveCount));
  return {
    ...state,
    exhaustedCardIds: exhaustedIds.filter((id) => !toRevive.has(id))
  };
}
function clearActiveHandSelection(state) {
  return {
    ...state,
    selectedCardIds: [],
    pendingChance: null
  };
}
function reorderPerksInMatch(state, fromIndex, toIndex) {
  const maxAllowed = Math.min(state.perks.length, state.config.maxPerkSlots);
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= maxAllowed || toIndex >= maxAllowed || fromIndex === toIndex) {
    return state;
  }
  const nextPerks = [...state.perks];
  const [moved] = nextPerks.splice(fromIndex, 1);
  nextPerks.splice(toIndex, 0, moved);
  return recalculatePendingChance({
    ...state,
    perks: nextPerks
  });
}
function selectRevulsivoForPendingChance(state, slotIndex) {
  if (!state.pendingChance) return state;
  let chosenRevulsivo = null;
  let nextSlotIndex = null;
  if (slotIndex !== null && slotIndex >= 0 && slotIndex < state.revulsivos.length) {
    const candidate = state.revulsivos[slotIndex];
    if (!candidate.used && !isRevulsivoBlockedByBoss(candidate, state.config.bossModifier)) {
      chosenRevulsivo = candidate;
      nextSlotIndex = slotIndex;
    }
  }
  const enablePokerCombos = (state.selectedCardIds?.length ?? 0) >= 1;
  const calculation = calculateChance({
    chain: state.pendingChance.chain,
    formation: state.config.formation,
    formationChainBonusApplied: state.pendingChance.calculation.formationChainBonusApplied,
    perks: state.perks.slice(0, state.config.maxPerkSlots),
    revulsivo: chosenRevulsivo,
    barraRivalBase: state.barraRivalBase,
    kickoffBarraOriginal: state.kickoffBarraOriginal ?? state.barraRivalBase,
    paloWearActive: Boolean(state.paloWearActive),
    isExtraTime: state.pendingChance.isExtraTime,
    bossModifier: state.config.bossModifier ?? "NONE",
    dailyModifierId: state.config.dailyModifierId ?? null,
    mutatorOverride: state.config.mutatorOverride ?? null,
    division: state.config.division,
    matchNumber: state.config.matchNumber,
    matchSeed: state.config.seed,
    enablePokerCombos,
    enableTacticalOrder: enablePokerCombos,
    isHomeGame: state.config.isHomeGame ?? state.config.matchNumber % 2 === 1,
    chanceNumber: state.pendingChance.chanceNumber,
    chancesRegularTotal: state.chancesRegularTotal,
    infiniteSeason: state.config.infiniteSeason ?? getInfiniteSeason(state.config.division),
    totalRunGoals: getTotalRunGoalsForMatch(state)
  });
  return {
    ...state,
    pendingChance: {
      ...state.pendingChance,
      revulsivoSlotIndex: nextSlotIndex,
      calculation
    }
  };
}
function recalculatePendingChance(state) {
  if (!state.pendingChance) return state;
  const slotIdx = state.pendingChance.revulsivoSlotIndex;
  const candidateRev = slotIdx !== null && state.revulsivos[slotIdx] && !state.revulsivos[slotIdx].used ? state.revulsivos[slotIdx] : null;
  const revulsivo = candidateRev && !isRevulsivoBlockedByBoss(candidateRev, state.config.bossModifier) ? candidateRev : null;
  const enablePokerCombos = (state.selectedCardIds?.length ?? 0) >= 1;
  const calculation = calculateChance({
    chain: state.pendingChance.chain,
    formation: state.config.formation,
    formationChainBonusApplied: state.pendingChance.calculation.formationChainBonusApplied,
    perks: state.perks.slice(0, state.config.maxPerkSlots),
    revulsivo,
    barraRivalBase: state.barraRivalBase,
    kickoffBarraOriginal: state.kickoffBarraOriginal ?? state.barraRivalBase,
    paloWearActive: Boolean(state.paloWearActive),
    isExtraTime: state.pendingChance.isExtraTime,
    bossModifier: state.config.bossModifier ?? "NONE",
    dailyModifierId: state.config.dailyModifierId ?? null,
    mutatorOverride: state.config.mutatorOverride ?? null,
    division: state.config.division,
    matchNumber: state.config.matchNumber,
    matchSeed: state.config.seed,
    enablePokerCombos,
    enableTacticalOrder: enablePokerCombos,
    isHomeGame: state.config.isHomeGame ?? state.config.matchNumber % 2 === 1,
    chanceNumber: state.pendingChance.chanceNumber,
    chancesRegularTotal: state.chancesRegularTotal,
    infiniteSeason: state.config.infiniteSeason ?? getInfiniteSeason(state.config.division),
    totalRunGoals: getTotalRunGoalsForMatch(state)
  });
  return {
    ...state,
    pendingChance: {
      ...state.pendingChance,
      calculation
    }
  };
}
function applyCanteranoMatchGrowth(squad, wonMatch = true, participatedCardIds) {
  const playedSet = participatedCardIds === void 0 ? null : participatedCardIds instanceof Set ? participatedCardIds : new Set(participatedCardIds);
  return squad.map((card) => {
    const participated = playedSet === null || playedSet.has(card.id);
    if (!participated) {
      return { ...card };
    }
    const matchesPlayed = (card.matchesPlayed ?? 0) + 1;
    if (!wonMatch || card.edition !== "CANTERANO") {
      return { ...card, matchesPlayed };
    }
    return {
      ...card,
      matchesPlayed,
      attributes: {
        ...card.attributes,
        calidad: clampAttribute(
          card.attributes.calidad + CANTERANO_MATCH_WIN_GROWTH
        )
      }
    };
  });
}
function resolvePendingDuel(state, rng) {
  if (!state.pendingChance) return state;
  const pending = state.pendingChance;
  const activePerks = state.perks.slice(0, state.config.maxPerkSlots);
  const hasLaserVerde = activePerks.some((p) => p.specialEffect === "LASER_VERDE_MULT3") && pending.calculation.finalMult > 3;
  const varianceE = hasLaserVerde ? 0 : rng.stream("duelo").nextFloat(-0.1, 0.1);
  const hasRuleta = activePerks.some(
    (p) => p.specialEffect === "RULETA_X3_OR_PALO"
  );
  let duel = resolveDuel(
    pending.calculation.peligro,
    state.barraRivalBase,
    pending.calculation.adjustedBarraRival,
    varianceE
  );
  if (hasRuleta) {
    const ruletaRoll = rng.stream("duelo").next();
    if (ruletaRoll < 0.5) {
      const boostedPeligro = round2(pending.calculation.peligro * 3);
      duel = {
        ...resolveDuel(
          boostedPeligro,
          state.barraRivalBase,
          pending.calculation.adjustedBarraRival,
          varianceE
        ),
        ruletaResult: "JACKPOT_X3"
      };
    } else {
      duel = {
        ...duel,
        outcome: "PALO",
        ruletaResult: "PALO_FORZADO"
      };
    }
  } else {
    duel = { ...duel, ruletaResult: null };
  }
  if (duel.outcome === "PARADA" && duel.peligro < duel.barraEfectiva && (duel.peligro >= 0.9 * duel.barraEfectiva || duel.peligro >= duel.paloThreshold)) {
    duel = {
      ...duel,
      outcome: "PALO"
    };
  }
  const hasManoDeDios = activePerks.some((p) => p.specialEffect === "MANO_DE_DIOS_PALO_GOL") && !state.manoDeDiosUsedThisMatch;
  let nextManoDeDiosUsed = Boolean(state.manoDeDiosUsedThisMatch);
  let manoDeDiosTriggered = false;
  if (duel.outcome === "PALO" && hasManoDeDios) {
    duel = {
      ...duel,
      outcome: "GOL"
    };
    nextManoDeDiosUsed = true;
    manoDeDiosTriggered = true;
  }
  duel = {
    ...duel,
    laserVerdeApplied: hasLaserVerde,
    manoDeDiosTriggered
  };
  const hasPrimaPorGol = activePerks.some(
    (p) => p.specialEffect === "PRIMA_POR_GOL_2"
  );
  const instantCoinsEarned = duel.outcome === "GOL" && hasPrimaPorGol ? 2 : 0;
  const nextRevulsivos = state.revulsivos.map(
    (rev, idx) => idx === pending.revulsivoSlotIndex && !isRevulsivoBlockedByBoss(rev, state.config.bossModifier) ? { ...rev, used: true, acquired: true } : rev
  );
  let nextGolesUsuario = duel.outcome === "GOL" ? state.golesUsuario + 1 : state.golesUsuario;
  let nextGolesRival = state.golesRival;
  const record = {
    chanceNumber: pending.chanceNumber,
    isExtraTime: pending.isExtraTime,
    chain: pending.chain,
    queueStartCursor: pending.queueStartCursor,
    queueEndCursor: pending.queueEndCursor,
    calculation: pending.calculation,
    duel,
    instantCoinsEarned
  };
  let nextExhaustedIds = Array.from(
    /* @__PURE__ */ new Set([
      ...state.exhaustedCardIds ?? [],
      ...pending.chain.map((c) => c.id)
    ])
  );
  let nextSquad = state.squad;
  const activeMutator = getActiveMatchMutator(state);
  if (activeMutator?.onChanceResolved) {
    const chanceHookRes = activeMutator.onChanceResolved({
      record,
      squad: nextSquad,
      exhaustedCardIds: nextExhaustedIds,
      golesUsuario: nextGolesUsuario,
      golesRival: nextGolesRival,
      division: state.config.division,
      matchNumber: state.config.matchNumber,
      chanceNumber: pending.chanceNumber,
      rng: createMutatorRngStream(
        state.config.seed,
        state.config.division,
        state.config.matchNumber,
        pending.chanceNumber,
        "chance-resolved"
      )
    });
    if (chanceHookRes) {
      if (chanceHookRes.overrideOutcome && chanceHookRes.overrideOutcome !== duel.outcome) {
        const wasGol = duel.outcome === "GOL";
        const isNowGol = chanceHookRes.overrideOutcome === "GOL";
        duel = {
          ...duel,
          outcome: chanceHookRes.overrideOutcome
        };
        record.duel = duel;
        if (wasGol && !isNowGol) {
          nextGolesUsuario = Math.max(0, nextGolesUsuario - 1);
          if (hasPrimaPorGol) {
            record.instantCoinsEarned = Math.max(
              0,
              (record.instantCoinsEarned ?? 0) - 2
            );
          }
          if (manoDeDiosTriggered) {
            nextManoDeDiosUsed = Boolean(state.manoDeDiosUsedThisMatch);
            manoDeDiosTriggered = false;
            duel = {
              ...duel,
              manoDeDiosTriggered: false
            };
            record.duel = duel;
          }
        } else if (!wasGol && isNowGol) {
          nextGolesUsuario += 1;
          if (hasPrimaPorGol) {
            record.instantCoinsEarned = (record.instantCoinsEarned ?? 0) + 2;
          }
        }
      }
      if (typeof chanceHookRes.coinsDelta === "number") {
        record.instantCoinsEarned = (record.instantCoinsEarned ?? 0) + chanceHookRes.coinsDelta;
      }
      if (typeof chanceHookRes.golesUsuarioDelta === "number") {
        nextGolesUsuario = Math.max(
          0,
          nextGolesUsuario + Math.round(chanceHookRes.golesUsuarioDelta)
        );
      }
      if (typeof chanceHookRes.golesRivalDelta === "number") {
        nextGolesRival = Math.max(
          0,
          nextGolesRival + Math.round(chanceHookRes.golesRivalDelta)
        );
      }
      if (chanceHookRes.exhaustCardIds && chanceHookRes.exhaustCardIds.length > 0) {
        nextExhaustedIds = Array.from(
          /* @__PURE__ */ new Set([...nextExhaustedIds, ...chanceHookRes.exhaustCardIds])
        );
      }
      if (chanceHookRes.reviveCardIds && chanceHookRes.reviveCardIds.length > 0) {
        const reviveSet = new Set(chanceHookRes.reviveCardIds);
        nextExhaustedIds = nextExhaustedIds.filter((id) => !reviveSet.has(id));
      }
      if (chanceHookRes.destroyCardIds && chanceHookRes.destroyCardIds.length > 0) {
        const destroySet = new Set(chanceHookRes.destroyCardIds);
        nextSquad = nextSquad.map((card, idx) => {
          if (!destroySet.has(card.id)) return card;
          nextExhaustedIds = nextExhaustedIds.filter((id) => id !== card.id);
          return {
            id: `mut-sub-d${state.config.division}-p${state.config.matchNumber}-c${pending.chanceNumber}-${idx}`,
            name: `Canterano #${idx + 1}`,
            position: card.position,
            rarity: "COMUN",
            attributes: {
              calidad: 20,
              fisico: 50,
              mentalidad: 50
            },
            edition: "NORMAL",
            tags: [],
            matchesPlayed: 0
          };
        });
      }
    }
  }
  const nextHistory = [...state.history, record];
  let nextStatus = state.status;
  let nextLives = state.lives;
  let canteranoUpgraded = state.canteranoUpgradedThisMatch;
  if (pending.isExtraTime) {
    if (duel.outcome === "GOL") {
      nextStatus = "VICTORIA";
    } else {
      nextStatus = "DERROTA";
      nextLives = Math.max(0, state.lives - 1);
    }
  } else if (nextHistory.length >= state.chancesRegularTotal) {
    if (nextGolesUsuario > nextGolesRival) {
      nextStatus = "VICTORIA";
    } else if (nextGolesUsuario < nextGolesRival) {
      nextStatus = "DERROTA";
      nextLives = Math.max(0, state.lives - 1);
    } else {
      nextStatus = "EXTRA_TIME";
    }
  }
  let mutatorOutcomeCoinsDelta;
  const reachedMatchBoundary = pending.isExtraTime || nextHistory.length >= state.chancesRegularTotal;
  if (reachedMatchBoundary && activeMutator?.onMatchOutcome) {
    const fullTimeOutcome = activeMutator.onMatchOutcome({
      phase: "FULL_TIME",
      golesUsuario: nextGolesUsuario,
      golesRival: nextGolesRival,
      barraRivalBase: state.barraRivalBase,
      status: nextStatus,
      division: state.config.division,
      matchNumber: state.config.matchNumber,
      matchType: state.config.matchType,
      history: nextHistory,
      rng: createMutatorRngStream(
        state.config.seed,
        state.config.division,
        state.config.matchNumber,
        pending.chanceNumber,
        "outcome-fulltime"
      )
    });
    if (fullTimeOutcome) {
      let goalsChanged = false;
      if (typeof fullTimeOutcome.golesUsuario === "number") {
        nextGolesUsuario = Math.max(0, Math.round(fullTimeOutcome.golesUsuario));
        goalsChanged = true;
      }
      if (typeof fullTimeOutcome.golesRival === "number") {
        nextGolesRival = Math.max(0, Math.round(fullTimeOutcome.golesRival));
        goalsChanged = true;
      }
      if (fullTimeOutcome.status) {
        nextStatus = fullTimeOutcome.status;
        nextLives = nextStatus === "DERROTA" ? Math.max(0, state.lives - 1) : state.lives;
      } else if (goalsChanged) {
        if (pending.isExtraTime) {
          if (nextGolesUsuario > nextGolesRival) {
            nextStatus = "VICTORIA";
            nextLives = state.lives;
          } else {
            nextStatus = "DERROTA";
            nextLives = Math.max(0, state.lives - 1);
          }
        } else if (nextGolesUsuario > nextGolesRival) {
          nextStatus = "VICTORIA";
          nextLives = state.lives;
        } else if (nextGolesUsuario < nextGolesRival) {
          nextStatus = "DERROTA";
          nextLives = Math.max(0, state.lives - 1);
        } else {
          nextStatus = "EXTRA_TIME";
          nextLives = state.lives;
        }
      }
      if (typeof fullTimeOutcome.coinsDelta === "number" && fullTimeOutcome.coinsDelta !== 0) {
        mutatorOutcomeCoinsDelta = fullTimeOutcome.coinsDelta;
      }
    }
  }
  if ((nextStatus === "VICTORIA" || nextStatus === "DERROTA") && !canteranoUpgraded) {
    const playedCardIds = /* @__PURE__ */ new Set();
    for (const rec of nextHistory) {
      for (const c of rec.chain) {
        playedCardIds.add(c.id);
      }
    }
    nextSquad = applyCanteranoMatchGrowth(
      nextSquad,
      nextStatus === "VICTORIA",
      playedCardIds
    );
    canteranoUpgraded = true;
  }
  const rondoTriggered = Boolean(
    pending.calculation.tacticalSequence?.paredRapidaActive || pending.calculation.pokerCombos?.some((c) => c.id === "CONTROL_TOTAL")
  );
  const fortinTriggered = nextStatus === "VICTORIA" && state.status !== "VICTORIA" && nextHistory.some(
    (rec) => rec.chain.filter((c) => c.position === "DEF").length >= PERK_BALANCE.FORTIN_INEXPUGNABLE.minDefInPlay
  );
  const nextPerks = state.perks.map((perk, idx) => {
    if (idx >= state.config.maxPerkSlots) return perk;
    if (perk.specialEffect === "RONDO_ETERNO_PARED_CONTROL" && rondoTriggered) {
      return { ...perk, scalingStacks: (perk.scalingStacks ?? 0) + 1 };
    }
    if (perk.specialEffect === "FORTIN_INEXPUGNABLE_2DEF_WIN" && fortinTriggered) {
      return { ...perk, scalingStacks: (perk.scalingStacks ?? 0) + 1 };
    }
    return perk;
  });
  return {
    ...state,
    squad: nextSquad,
    perks: nextPerks,
    queueCursor: pending.queueEndCursor,
    revulsivos: nextRevulsivos,
    golesUsuario: nextGolesUsuario,
    golesRival: nextGolesRival,
    status: nextStatus,
    lives: nextLives,
    selectedCardIds: [],
    exhaustedCardIds: nextExhaustedIds,
    manoDeDiosUsedThisMatch: nextManoDeDiosUsed,
    paloWearActive: duel.outcome === "PALO",
    pendingChance: null,
    history: nextHistory,
    canteranoUpgradedThisMatch: canteranoUpgraded,
    ...mutatorOutcomeCoinsDelta !== void 0 ? { mutatorOutcomeCoinsDelta } : {}
  };
}

// ../../dev/shm/roguefut_work/RogueFut/src/core/data.ts
function createDefaultSquad() {
  return [
    {
      id: "card-01",
      name: "Iker Vald\xE9s",
      position: "POR",
      attributes: { calidad: 24, fisico: 68, mentalidad: 78 },
      edition: "NORMAL",
      tags: ["Muro", "Veterano"],
      matchesPlayed: 0
    },
    {
      id: "card-02",
      name: "Mateo Rojas",
      position: "DEF",
      attributes: { calidad: 22, fisico: 74, mentalidad: 65 },
      edition: "NORMAL",
      tags: ["Muro", "Tanque"],
      matchesPlayed: 0
    },
    {
      id: "card-03",
      name: "Lucas Navarro",
      position: "DEF",
      attributes: { calidad: 25, fisico: 76, mentalidad: 62 },
      edition: "CANTERANO",
      tags: ["Canterano", "Muro"],
      matchesPlayed: 0
    },
    {
      id: "card-04",
      name: "Bruno Silva",
      position: "DEF",
      attributes: { calidad: 23, fisico: 79, mentalidad: 71 },
      edition: "NORMAL",
      tags: ["Tanque", "Veterano"],
      matchesPlayed: 0
    },
    {
      id: "card-05",
      name: "Hugo M\xE9ndez",
      position: "DEF",
      attributes: { calidad: 26, fisico: 71, mentalidad: 68 },
      edition: "FOIL",
      tags: ["Muro"],
      matchesPlayed: 0
    },
    {
      id: "card-06",
      name: "Santi Vega",
      position: "MED",
      attributes: { calidad: 30, fisico: 66, mentalidad: 76 },
      edition: "NORMAL",
      tags: ["Canterano", "Crack"],
      matchesPlayed: 0
    },
    {
      id: "card-07",
      name: "Nico Pizarro",
      position: "MED",
      attributes: { calidad: 32, fisico: 64, mentalidad: 80 },
      edition: "HOLOGRAFICO",
      tags: ["Veterano", "Crack"],
      matchesPlayed: 0
    },
    {
      id: "card-08",
      name: "\xC1lex Torres",
      position: "MED",
      attributes: { calidad: 28, fisico: 56, mentalidad: 69 },
      edition: "NORMAL",
      tags: ["Canterano"],
      matchesPlayed: 0
    },
    {
      id: "card-09",
      name: "Dani Quiroga",
      position: "MED",
      attributes: { calidad: 27, fisico: 54, mentalidad: 73 },
      edition: "NORMAL",
      tags: ["Bocazas"],
      matchesPlayed: 0
    },
    {
      id: "card-10",
      name: "Kike Morales",
      position: "DEL",
      attributes: { calidad: 35, fisico: 75, mentalidad: 74 },
      edition: "MALDITO",
      tags: ["Crack", "Bocazas"],
      matchesPlayed: 0
    },
    {
      id: "card-11",
      name: "Leo Ben\xEDtez",
      position: "DEL",
      attributes: { calidad: 34, fisico: 70, mentalidad: 82 },
      edition: "CANTERANO",
      tags: ["Canterano", "Crack"],
      matchesPlayed: 0
    }
  ];
}
function createDefaultPerks() {
  return [
    { ...PERK_CATALOG[0] },
    { ...PERK_CATALOG[1] },
    { ...PERK_CATALOG[2] }
  ];
}
function createDefaultRevulsivos() {
  return [
    {
      id: "rev-sprint-final",
      name: "Sprint Final",
      description: "Un solo uso: +35 PEGADA para este duelo.",
      operation: "+fichas",
      value: 35,
      used: false
    },
    {
      id: "rev-chilena",
      name: "Remate de Chilena",
      description: "Un solo uso: x1.50 mult para este duelo.",
      operation: "x_mult",
      value: 1.5,
      used: false
    },
    {
      id: "rev-marcaje",
      name: "Marcaje F\xE9rreo",
      description: "Un solo uso: -15% Barra Rival para este duelo.",
      operation: "rival_barra_pct",
      value: -0.15,
      used: false
    }
  ];
}
function createStartingRevulsivos() {
  return createDefaultRevulsivos().map((rev) => ({
    ...rev,
    used: true,
    acquired: false
  }));
}
var INTERNATIONAL_PLAYER_POOLS = [
  {
    country: "Espa\xF1a",
    code: "ESP",
    firstNames: ["Iker", "Unai", "Gorka", "Pau", "Javi", "\xC1lvaro", "Sergi", "Pablo"],
    lastNames: ["Vald\xE9s", "Soler", "Ibarra", "Cano", "Aranda", "Navarro", "Vidal", "M\xE9ndez"]
  },
  {
    country: "Argentina",
    code: "ARG",
    firstNames: ["Mateo", "Leo", "Thiago", "Enzo", "Juli\xE1n", "Lautaro", "Franco", "Nahuel"],
    lastNames: ["Ben\xEDtez", "Pizarro", "Quiroga", "Rojas", "Peralta", "Linares", "Acu\xF1a", "Vega"]
  },
  {
    country: "Brasil",
    code: "BRA",
    firstNames: ["Vin\xEDcius", "Caio", "Bruno", "Gabriel", "Matheus", "Rafael", "Danilo", "Lucas"],
    lastNames: ["Silva", "Santos", "Barbosa", "Teixeira", "Oliveira", "Costa", "Moura", "Ribeiro"]
  },
  {
    country: "Francia",
    code: "FRA",
    firstNames: ["Th\xE9o", "Kylian", "Antoine", "Ousmane", "Jules", "Aur\xE9lien", "Romain", "Hugo"],
    lastNames: ["Morel", "Laurent", "Dupont", "Mercier", "Diaby", "Gauthier", "Fofana", "Roux"]
  },
  {
    country: "Italia",
    code: "ITA",
    firstNames: ["Marco", "Gianluca", "Lorenzo", "Niccol\xF2", "Matteo", "Federico", "Davide", "Sandro"],
    lastNames: ["Conti", "Bellini", "Moretti", "Rinaldi", "Ferrari", "Lombardi", "Esposito", "Galli"]
  },
  {
    country: "Alemania",
    code: "GER",
    firstNames: ["Lukas", "Kai", "Jonas", "Timo", "Julian", "Niklas", "Florian", "Bastian"],
    lastNames: ["Weber", "Keller", "Hoffmann", "Schreiber", "Bauer", "Vogt", "Richter", "Brandt"]
  },
  {
    country: "Inglaterra",
    code: "ENG",
    firstNames: ["Jude", "Declan", "Mason", "Bukayo", "Kieran", "Callum", "Harry", "Cole"],
    lastNames: ["Sterling", "Bennett", "Fletcher", "Ward", "Brooks", "Palmer", "Barker", "Hayes"]
  },
  {
    country: "Portugal",
    code: "POR",
    firstNames: ["Diogo", "Gon\xE7alo", "R\xFAben", "Jo\xE3o", "Tiago", "V\xEDtor", "Pedro", "Nuno"],
    lastNames: ["Ferreira", "Mendes", "Carvalho", "Tavares", "Neves", "Almeida", "Bastos", "Ramos"]
  },
  {
    country: "Colombia",
    code: "COL",
    firstNames: ["Luis", "James", "Mateo", "Camilo", "Jhon", "Yerry", "Sebasti\xE1n", "Duv\xE1n"],
    lastNames: ["Mendoza", "Salazar", "C\xE1rdenas", "Zapata", "Ospina", "Murillo", "Arias", "Borrero"]
  },
  {
    country: "Uruguay",
    code: "URU",
    firstNames: ["Fede", "Darwin", "Rodrigo", "Ronald", "Maxi", "Facundo", "Nahitan", "Diego"],
    lastNames: ["Valverde", "Gim\xE9nez", "Bentancur", "God\xEDn", "N\xFA\xF1ez", "Olivera", "Su\xE1rez", "C\xE1ceres"]
  },
  {
    country: "Marruecos",
    code: "MAR",
    firstNames: ["Achraf", "Hakim", "Sofyan", "Youssef", "Brahim", "Azzedine", "Nayef", "Bilal"],
    lastNames: ["Hakimi", "Ziyech", "Amrabat", "Bounou", "Mazraoui", "Ounahi", "Aguerd", "Sa\xEFss"]
  },
  {
    country: "Jap\xF3n",
    code: "JPN",
    firstNames: ["Takefusa", "Kaoru", "Ritsu", "Wataru", "Daichi", "Takumi", "Ao", "Koji"],
    lastNames: ["Kubo", "Mitoma", "Doan", "Endo", "Kamada", "Minamino", "Tanaka", "Tomiyasu"]
  },
  {
    country: "Pa\xEDses Bajos",
    code: "NED",
    firstNames: ["Frenkie", "Virgil", "Denzel", "Cody", "Tijjani", "Xavi", "Jurri\xEBn", "Micky"],
    lastNames: ["De Jong", "Van Dijk", "Dumfries", "Gakpo", "Koopmeiners", "Simons", "Timber", "Ak\xE9"]
  },
  {
    country: "Croacia",
    code: "CRO",
    firstNames: ["Luka", "Mateo", "Josko", "Marcelo", "Ivan", "Andrej", "Lovro", "Borna"],
    lastNames: ["Modri\u0107", "Kova\u010Di\u0107", "Gvardiol", "Brozovi\u0107", "Peri\u0161i\u0107", "Kramari\u0107", "Majer", "Sosa"]
  }
];
var TRAITS_BY_POSITION = {
  POR: [
    "Guante de Hierro",
    "Saque en Largo",
    "Reflejos Felinos",
    "Muro Bajo Palos",
    "Voz de Mando"
  ],
  DEF: [
    "Salida Lavolpiana",
    "Barrida Limpia",
    "Juego A\xE9reo",
    "Cobertura Total",
    "Central Mariscal",
    "Anticipaci\xF3n Pura"
  ],
  MED: [
    "Visi\xF3n de T\xFAnel",
    "Pared El\xE9ctrica",
    "Motor Inagotable",
    "Pase Filtrado",
    "Br\xFAjula T\xE1ctica",
    "Control Orientado"
  ],
  DEL: [
    "Disparo a la Escuadra",
    "Vaselina Letal",
    "Instinto de \xC1rea",
    "Ca\xF1onero",
    "Desmarque Fantasma",
    "Sangre Fr\xEDa"
  ]
};
var FORMATION_STARTER_COUNTS = {
  "4-4-2": { POR: 1, DEF: 4, MED: 4, DEL: 2 },
  "4-3-3": { POR: 1, DEF: 4, MED: 3, DEL: 3 },
  "3-5-2": { POR: 1, DEF: 3, MED: 5, DEL: 2 },
  "5-3-2": { POR: 1, DEF: 5, MED: 3, DEL: 2 }
};
function getFormationStarterPositions(formation) {
  const counts = FORMATION_STARTER_COUNTS[formation] ?? FORMATION_STARTER_COUNTS["4-4-2"];
  const out = [];
  ["POR", "DEF", "MED", "DEL"].forEach((pos) => {
    for (let i = 0; i < counts[pos]; i++) out.push(pos);
  });
  return out;
}
var CORE_SYNERGY_TAGS = [
  "Canterano",
  "Veterano",
  "Crack",
  "Muro",
  "Tanque"
];
var STARTER_TAG_BLUEPRINTS_BY_POSITION = {
  POR: [["Muro", "Veterano"]],
  DEF: [
    ["Muro", "Tanque"],
    ["Canterano", "Muro"],
    ["Tanque", "Veterano"],
    ["Muro", "Canterano"]
  ],
  MED: [
    ["Canterano", "Crack"],
    ["Veterano", "Crack"],
    ["Canterano", "Tanque"],
    ["Crack", "Tanque"]
  ],
  DEL: [
    ["Crack", "Tanque"],
    ["Canterano", "Crack"]
  ]
};
function normalizeStarterName(name) {
  return name.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ");
}
function extractStarterSurnames(name) {
  const parts = normalizeStarterName(name).split(" ").filter(Boolean);
  if (parts.length === 0) return [];
  const lastWord = parts[parts.length - 1];
  if (parts.length === 1) return [lastWord];
  const fullSurname = parts.slice(1).join(" ");
  return fullSurname === lastWord ? [lastWord] : [fullSurname, lastWord];
}
function createProceduralStartingSquad(rng, formation = "4-4-2") {
  const s = rng.stream("partido");
  const positionSeen = { POR: 0, DEF: 0, MED: 0, DEL: 0 };
  const usedNames = /* @__PURE__ */ new Set();
  const usedSurnames = /* @__PURE__ */ new Set();
  const hasNameOrSurnameConflict2 = (candidate) => {
    const normalized = normalizeStarterName(candidate);
    if (normalized && usedNames.has(normalized)) return true;
    for (const surname of extractStarterSurnames(candidate)) {
      if (surname && usedSurnames.has(surname)) return true;
    }
    return false;
  };
  return getFormationStarterPositions(formation).map((position, idx) => {
    let pool = s.pick(INTERNATIONAL_PLAYER_POOLS);
    let fullName = `${s.pick(pool.firstNames)} ${s.pick(pool.lastNames)}`;
    let guard = 0;
    while (hasNameOrSurnameConflict2(fullName) && guard < 64) {
      pool = s.pick(INTERNATIONAL_PLAYER_POOLS);
      fullName = `${s.pick(pool.firstNames)} ${s.pick(pool.lastNames)}`;
      guard++;
    }
    if (usedNames.has(normalizeStarterName(fullName))) {
      let suffix = 2;
      while (usedNames.has(normalizeStarterName(`${fullName} ${suffix}`))) suffix++;
      fullName = `${fullName} ${suffix}`;
    }
    usedNames.add(normalizeStarterName(fullName));
    for (const surname of extractStarterSurnames(fullName)) {
      if (surname) usedSurnames.add(surname);
    }
    const calidadRange = position === "DEL" ? [29, 37] : position === "MED" ? [26, 34] : position === "POR" ? [22, 29] : [21, 29];
    const fisicoRange = position === "DEF" ? [68, 84] : position === "DEL" ? [64, 80] : position === "POR" ? [62, 78] : [55, 76];
    const mentalidadRange = [60, 84];
    const edition = "NORMAL";
    const posBlueprints = STARTER_TAG_BLUEPRINTS_BY_POSITION[position];
    const blueprint = posBlueprints[positionSeen[position]++ % posBlueprints.length] ?? ["Canterano"];
    const isMutuallyExclusive = (a, b) => a === "Canterano" && b === "Veterano" || a === "Veterano" && b === "Canterano";
    const primaryTag = edition === "CANTERANO" && blueprint[0] === "Veterano" ? "Canterano" : blueprint[0];
    const compatibleSecondaryPool = CORE_SYNERGY_TAGS.filter(
      (tag) => tag !== primaryTag && !isMutuallyExclusive(primaryTag, tag) && !(edition === "CANTERANO" && tag === "Veterano")
    );
    const blueprintSecondary = blueprint[1];
    const isBlueprintSecondaryValid = Boolean(blueprintSecondary) && blueprintSecondary !== primaryTag && !isMutuallyExclusive(primaryTag, blueprintSecondary) && !(edition === "CANTERANO" && blueprintSecondary === "Veterano");
    const secondaryCandidate = s.next() < 0.72 && isBlueprintSecondaryValid ? blueprintSecondary : s.pick(compatibleSecondaryPool);
    const rawTags = secondaryCandidate && secondaryCandidate !== primaryTag && s.next() < 0.82 ? [primaryTag, secondaryCandidate] : [primaryTag];
    const tags = Array.from(new Set(rawTags)).slice(0, 2);
    const trait = s.pick(TRAITS_BY_POSITION[position]);
    return {
      id: `starter-${idx + 1}-${Math.floor(s.next() * 1e5)}`,
      name: fullName,
      position,
      attributes: {
        calidad: s.nextInt(calidadRange[0], calidadRange[1]),
        fisico: s.nextInt(fisicoRange[0], fisicoRange[1]),
        mentalidad: s.nextInt(mentalidadRange[0], mentalidadRange[1])
      },
      edition,
      tags,
      matchesPlayed: 0,
      nationality: pool.country,
      nationalityCode: pool.code,
      trait
    };
  });
}

// ../../dev/shm/roguefut_work/RogueFut/src/core/perkDiscovery.ts
var PERK_DISCOVERY_STORAGE_KEY = "roguefut_discovered_perks_v1";
var PERK_DISCOVERY_STORAGE_VERSION = 1;
var VALID_PERK_ID_SET = new Set(PERK_CATALOG.map((p) => p.id));
function normalizeDiscoveredIds(rawIds) {
  if (!Array.isArray(rawIds)) return [];
  const seen = /* @__PURE__ */ new Set();
  const normalized = [];
  for (const item of rawIds) {
    if (typeof item !== "string") continue;
    if (!VALID_PERK_ID_SET.has(item)) continue;
    if (seen.has(item)) continue;
    seen.add(item);
    normalized.push(item);
  }
  return normalized;
}
function migratePerkDiscoveryData(raw) {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw;
  const version = typeof obj.version === "number" ? obj.version : 1;
  if (version === PERK_DISCOVERY_STORAGE_VERSION) {
    return {
      version: PERK_DISCOVERY_STORAGE_VERSION,
      discoveredIds: normalizeDiscoveredIds(obj.discoveredIds),
      updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  if (version < PERK_DISCOVERY_STORAGE_VERSION && Array.isArray(obj.discoveredIds)) {
    return {
      version: PERK_DISCOVERY_STORAGE_VERSION,
      discoveredIds: normalizeDiscoveredIds(obj.discoveredIds),
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  return null;
}
function loadDiscoveredPerkIds() {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(PERK_DISCOVERY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const migrated = migratePerkDiscoveryData(parsed);
    return migrated ? migrated.discoveredIds : [];
  } catch {
    return [];
  }
}
function saveDiscoveredPerkIds(ids) {
  const normalized = normalizeDiscoveredIds(Array.from(ids));
  try {
    if (typeof localStorage !== "undefined") {
      const payload = {
        version: PERK_DISCOVERY_STORAGE_VERSION,
        discoveredIds: normalized,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      localStorage.setItem(PERK_DISCOVERY_STORAGE_KEY, JSON.stringify(payload));
    }
  } catch {
  }
  return normalized;
}
function markPerksDiscovered(perkIds) {
  const current = loadDiscoveredPerkIds();
  const currentSet = new Set(current);
  const newlyDiscovered = [];
  for (const rawId of perkIds) {
    if (typeof rawId !== "string") continue;
    if (!VALID_PERK_ID_SET.has(rawId)) continue;
    if (currentSet.has(rawId)) continue;
    currentSet.add(rawId);
    newlyDiscovered.push(rawId);
  }
  if (newlyDiscovered.length === 0) {
    return { discoveredIds: current, newlyDiscovered };
  }
  const saved = saveDiscoveredPerkIds(currentSet);
  return { discoveredIds: saved, newlyDiscovered };
}
function clearDiscoveredPerks() {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(PERK_DISCOVERY_STORAGE_KEY);
    }
  } catch {
  }
}
function getPerkDiscoveryStats(discoveredIds) {
  const normalized = normalizeDiscoveredIds(Array.from(discoveredIds));
  const discoveredSet = new Set(normalized);
  const totalCount = PERK_CATALOG.length;
  const discoveredCount = discoveredSet.size;
  const percentage = totalCount > 0 ? Math.round(discoveredCount / totalCount * 100) : 0;
  return {
    discoveredCount,
    totalCount,
    percentage,
    discoveredSet
  };
}

// ../../dev/shm/roguefut_work/RogueFut/src/core/shop.ts
var REVULSIVO_RESTOCK_COST = 3;
var BOOSTER_PACK_COST = 5;
var BASE_REROLL_COST = 2;
var SHOP_PERK_OFFERS_COUNT = 2;
var SKIP_SHOP_BONUS_COINS = 4;
var SHOP_PERK_RARITY_WEIGHTS_D1 = {
  COMUN: 0.7,
  RARA: 0.3,
  LEGENDARIA: 0
};
var SHOP_PERK_RARITY_WEIGHTS_D2_PLUS = {
  COMUN: 0.6,
  RARA: 0.3,
  LEGENDARIA: 0.1
};
function getShopPerkRarityWeights(division) {
  return division <= 1 ? SHOP_PERK_RARITY_WEIGHTS_D1 : SHOP_PERK_RARITY_WEIGHTS_D2_PLUS;
}
function rollShopPerkRarity(roll, division) {
  const weights = getShopPerkRarityWeights(division);
  if (roll < weights.COMUN) return "COMUN";
  if (roll < weights.COMUN + weights.RARA) return "RARA";
  return weights.LEGENDARIA > 0 ? "LEGENDARIA" : "RARA";
}
var SHOP_PERK_FALLBACK_ORDER_D1 = {
  COMUN: ["COMUN", "RARA"],
  RARA: ["RARA", "COMUN"],
  LEGENDARIA: ["RARA", "COMUN"]
};
var SHOP_PERK_FALLBACK_ORDER_D2_PLUS = {
  COMUN: ["COMUN", "RARA", "LEGENDARIA"],
  RARA: ["RARA", "COMUN", "LEGENDARIA"],
  LEGENDARIA: ["LEGENDARIA", "RARA", "COMUN"]
};
function pickShopPerkByWeightedRarity(s, pool, division) {
  const targetRarity = rollShopPerkRarity(s.next(), division);
  const fallbackOrder = division <= 1 ? SHOP_PERK_FALLBACK_ORDER_D1[targetRarity] : SHOP_PERK_FALLBACK_ORDER_D2_PLUS[targetRarity];
  for (const rarity of fallbackOrder) {
    const candidates = pool.filter((p) => (p.rarity ?? "COMUN") === rarity);
    if (candidates.length > 0) {
      return s.pick(candidates);
    }
  }
  return s.pick(pool);
}
var FIRST_NAMES = [
  "Mateo",
  "Iker",
  "Hugo",
  "Leo",
  "Santi",
  "Nico",
  "Bruno",
  "\xC1lvaro",
  "Gorka",
  "Marcos",
  "Rafa",
  "Diego",
  "Pau",
  "Adri\xE1n",
  "Unai",
  "Javi"
];
var LAST_NAMES = [
  "Mendoza",
  "Salazar",
  "C\xE1rdenas",
  "Rold\xE1n",
  "Bastos",
  "Vidal",
  "Ibarra",
  "Cano",
  "Peralta",
  "Soler",
  "Aranda",
  "Z\xFA\xF1iga",
  "Linares",
  "Gallego",
  "Montoya",
  "Fuentes"
];
var CARD_POSITION_WEIGHTS = {
  POR: 0.12,
  DEF: 0.3,
  MED: 0.3,
  DEL: 0.28
};
function rollCardPosition(roll) {
  if (roll < CARD_POSITION_WEIGHTS.POR) return "POR";
  if (roll < CARD_POSITION_WEIGHTS.POR + CARD_POSITION_WEIGHTS.DEF) return "DEF";
  if (roll < CARD_POSITION_WEIGHTS.POR + CARD_POSITION_WEIGHTS.DEF + CARD_POSITION_WEIGHTS.MED) {
    return "MED";
  }
  return "DEL";
}
var SHOP_CARD_SLOT1_RARITY_WEIGHTS_BY_DIVISION = {
  1: { COMUN: 1, RARA: 0, LEGENDARIA: 0 },
  2: { COMUN: 0.75, RARA: 0.25, LEGENDARIA: 0 },
  3: { COMUN: 0.6, RARA: 0.4, LEGENDARIA: 0 },
  4: { COMUN: 0.45, RARA: 0.55, LEGENDARIA: 0 }
};
var SHOP_CARD_SLOT2_RARITY_WEIGHTS_BY_DIVISION = {
  1: { COMUN: 0, RARA: 1, LEGENDARIA: 0 },
  2: { COMUN: 0, RARA: 0.92, LEGENDARIA: 0.08 },
  3: { COMUN: 0, RARA: 0.85, LEGENDARIA: 0.15 },
  4: { COMUN: 0, RARA: 0.78, LEGENDARIA: 0.22 }
};
var BOOSTER_PACK_BONUS_RARITY_WEIGHTS_BY_DIVISION = {
  1: { COMUN: 0.45, RARA: 0.55, LEGENDARIA: 0 },
  2: { COMUN: 0.35, RARA: 0.59, LEGENDARIA: 0.06 },
  3: { COMUN: 0.25, RARA: 0.63, LEGENDARIA: 0.12 },
  4: { COMUN: 0.18, RARA: 0.64, LEGENDARIA: 0.18 }
};
function clampDivisionTier(division) {
  if (division <= 1) return 1;
  if (division === 2) return 2;
  if (division === 3) return 3;
  return 4;
}
function getShopCardRarityWeights(division, slot) {
  const tier = clampDivisionTier(division);
  return slot === 1 ? SHOP_CARD_SLOT1_RARITY_WEIGHTS_BY_DIVISION[tier] : SHOP_CARD_SLOT2_RARITY_WEIGHTS_BY_DIVISION[tier];
}
function getBoosterPackBonusRarityWeights(division) {
  return BOOSTER_PACK_BONUS_RARITY_WEIGHTS_BY_DIVISION[clampDivisionTier(division)];
}
function rollCardRarityFromWeights(roll, weights) {
  if (roll < weights.COMUN) return "COMUN";
  if (roll < weights.COMUN + weights.RARA) return "RARA";
  if (weights.LEGENDARIA > 0) return "LEGENDARIA";
  return weights.RARA > 0 ? "RARA" : "COMUN";
}
function rollShopCardRarity(roll, division, slot) {
  return rollCardRarityFromWeights(roll, getShopCardRarityWeights(division, slot));
}
function rollBoosterPackBonusRarity(roll, division) {
  return rollCardRarityFromWeights(
    roll,
    getBoosterPackBonusRarityWeights(division)
  );
}
var SYNERGY_TAGS = [
  "Canterano",
  "Veterano",
  "Crack",
  "Muro",
  "Tanque"
];
var NON_CANTERANO_NON_VETERANO_TAGS = [
  "Crack",
  "Muro",
  "Tanque"
];
var PROSPECT_CANTERANO_TAG_AFFINITY = 0.6;
function areSynergyTagsMutuallyExclusive(a, b) {
  return a === "Canterano" && b === "Veterano" || a === "Veterano" && b === "Canterano";
}
var CARD_RARITY_PRICE = {
  COMUN: 4,
  RARA: 7,
  LEGENDARIA: 11
};
function getShopCardEffectivePrice(offer, activePerks) {
  if (offer.rarity !== "COMUN" && activePerks.some((p) => p.specialEffect === "OJEADOR_ELITE_RARE_DISCOUNT")) {
    return Math.max(
      PERK_BALANCE.OJEADOR_ELITE.minPrice,
      offer.price - PERK_BALANCE.OJEADOR_ELITE.discountCoins
    );
  }
  return offer.price;
}
function applyMutatorShopPrice(basePrice, rules) {
  if (!rules || rules.priceMultiplier === void 0 && rules.priceDelta === void 0) {
    return basePrice;
  }
  return Math.max(
    1,
    Math.round(basePrice * (rules.priceMultiplier ?? 1) + (rules.priceDelta ?? 0))
  );
}
function getCardLevelUpCost(card, mutatorRules) {
  const baseCost = card.attributes.calidad < 35 ? 5 : 8;
  return applyMutatorShopPrice(baseCost, mutatorRules);
}
function rollCardEdition(roll, division = 2) {
  if (division <= 1) {
    if (roll < 0.9) return "NORMAL";
    if (roll < 0.96) return "CANTERANO";
    return "FOIL";
  }
  if (roll < 0.8) return "NORMAL";
  if (roll < 0.88) return "FOIL";
  if (roll < 0.94) return "CANTERANO";
  if (roll < 0.98) return "HOLOGRAFICO";
  return "MALDITO";
}
function generateProceduralCard(rng, streamName, rarity, idSuffix, division = 2) {
  const s = rng.stream(streamName);
  const useIntlPool = s.next() < 0.75;
  const intlPool = s.pick(INTERNATIONAL_PLAYER_POOLS);
  const first = useIntlPool ? s.pick(intlPool.firstNames) : s.pick(FIRST_NAMES);
  const last = useIntlPool ? s.pick(intlPool.lastNames) : s.pick(LAST_NAMES);
  const position = rollCardPosition(s.next());
  const calidad = rarity === "LEGENDARIA" ? s.nextInt(51, 65) : rarity === "RARA" ? s.nextInt(36, 50) : s.nextInt(25, 35);
  const fisico = rarity === "LEGENDARIA" ? s.nextInt(74, 95) : rarity === "RARA" ? s.nextInt(62, 88) : s.nextInt(54, 78);
  const mentalidad = rarity === "LEGENDARIA" ? s.nextInt(76, 96) : rarity === "RARA" ? s.nextInt(65, 90) : s.nextInt(56, 78);
  const edition = rollCardEdition(s.next(), division);
  let tags;
  if (edition === "CANTERANO") {
    if (s.next() < PROSPECT_CANTERANO_TAG_AFFINITY) {
      const secondaryTag = s.pick(NON_CANTERANO_NON_VETERANO_TAGS);
      tags = s.next() < 0.65 ? ["Canterano", secondaryTag] : ["Canterano"];
    } else {
      const tag1 = s.pick(NON_CANTERANO_NON_VETERANO_TAGS);
      const tag2Pool = NON_CANTERANO_NON_VETERANO_TAGS.filter((t) => t !== tag1);
      const tag2Candidate = s.pick(tag2Pool);
      tags = s.next() < 0.65 ? [tag1, tag2Candidate] : [tag1];
    }
  } else {
    const tag1 = s.pick(SYNERGY_TAGS);
    const tag2Pool = SYNERGY_TAGS.filter(
      (t) => t !== tag1 && !areSynergyTagsMutuallyExclusive(tag1, t)
    );
    const tag2Candidate = s.pick(tag2Pool);
    tags = s.next() < 0.65 ? [tag1, tag2Candidate] : [tag1];
  }
  return {
    id: `proc-${idSuffix}-${Math.floor(s.next() * 1e5)}`,
    name: `${first} ${last}`,
    position,
    rarity,
    attributes: {
      calidad: clampAttribute(calidad),
      fisico: clampAttribute(fisico),
      mentalidad: clampAttribute(mentalidad)
    },
    edition,
    tags,
    matchesPlayed: 0,
    nationality: intlPool.country,
    nationalityCode: intlPool.code,
    trait: s.pick(TRAITS_BY_POSITION[position])
  };
}
var MAX_DISTINCT_CARD_ATTEMPTS = 64;
function normalizePlayerName(name) {
  return name.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ");
}
function extractPlayerSurnames(name) {
  const parts = normalizePlayerName(name).split(" ").filter(Boolean);
  if (parts.length === 0) return [];
  const lastWord = parts[parts.length - 1];
  if (parts.length === 1) return [lastWord];
  const fullSurname = parts.slice(1).join(" ");
  return fullSurname === lastWord ? [lastWord] : [fullSurname, lastWord];
}
function seedExcludedNameSets(names) {
  const excludedFullNames = /* @__PURE__ */ new Set();
  const excludedSurnames = /* @__PURE__ */ new Set();
  if (names) {
    for (const raw of names) {
      const normalized = normalizePlayerName(raw);
      if (normalized) excludedFullNames.add(normalized);
      for (const surname of extractPlayerSurnames(raw)) {
        if (surname) excludedSurnames.add(surname);
      }
    }
  }
  return { excludedFullNames, excludedSurnames };
}
function hasNameOrSurnameConflict(name, excludedFullNames, excludedSurnames) {
  const normalized = normalizePlayerName(name);
  if (normalized && excludedFullNames.has(normalized)) return true;
  for (const surname of extractPlayerSurnames(name)) {
    if (surname && excludedSurnames.has(surname)) return true;
  }
  return false;
}
function registerExcludedPlayerName(name, excludedFullNames, excludedSurnames) {
  const normalized = normalizePlayerName(name);
  if (normalized) excludedFullNames.add(normalized);
  for (const surname of extractPlayerSurnames(name)) {
    if (surname) excludedSurnames.add(surname);
  }
}
function generateDistinctProceduralCard(rng, streamName, rarity, idSuffix, excludedFullNames, excludedSurnames, excludedIds, division = 2) {
  let candidate = generateProceduralCard(
    rng,
    streamName,
    rarity,
    idSuffix,
    division
  );
  let attempts = 1;
  while ((hasNameOrSurnameConflict(
    candidate.name,
    excludedFullNames,
    excludedSurnames
  ) || excludedIds.has(candidate.id)) && attempts < MAX_DISTINCT_CARD_ATTEMPTS) {
    candidate = generateProceduralCard(
      rng,
      streamName,
      rarity,
      idSuffix,
      division
    );
    attempts++;
  }
  registerExcludedPlayerName(
    candidate.name,
    excludedFullNames,
    excludedSurnames
  );
  excludedIds.add(candidate.id);
  return candidate;
}
function generateBoosterPack(rng, source, idPrefix, division = 1, excludedSquadNames) {
  const s = rng.stream("sobres");
  const slot1Rarity = rollShopCardRarity(s.next(), division, 1);
  const slot2Rarity = rollShopCardRarity(s.next(), division, 2);
  const slot3Rarity = rollBoosterPackBonusRarity(s.next(), division);
  const { excludedFullNames, excludedSurnames } = seedExcludedNameSets(excludedSquadNames);
  const usedIds = /* @__PURE__ */ new Set();
  const cards = [
    generateDistinctProceduralCard(
      rng,
      "sobres",
      slot1Rarity,
      `${idPrefix}-1`,
      excludedFullNames,
      excludedSurnames,
      usedIds,
      division
    ),
    generateDistinctProceduralCard(
      rng,
      "sobres",
      slot2Rarity,
      `${idPrefix}-2`,
      excludedFullNames,
      excludedSurnames,
      usedIds,
      division
    ),
    generateDistinctProceduralCard(
      rng,
      "sobres",
      slot3Rarity,
      `${idPrefix}-3`,
      excludedFullNames,
      excludedSurnames,
      usedIds,
      division
    )
  ];
  return { source, cards };
}
function computePostMatchRewards(matchState, coinsBeforeReward) {
  const victory = matchState.status === "VICTORIA";
  if (!victory) {
    return {
      victory: false,
      baseCoins: 0,
      goalAdvantageBonus: 0,
      interestBonus: 0,
      bossBonus: 0,
      perkBonusCoins: 0,
      totalCoinsEarned: 0,
      isDivisionBossWin: false,
      isContinentalTrophyWin: false,
      unlockedPerkSlot: null
    };
  }
  const baseCoins = 4;
  const goalAdvantageBonus = Math.max(
    0,
    matchState.golesUsuario - matchState.golesRival
  );
  const interestBonus = Math.min(5, Math.floor(Math.max(0, coinsBeforeReward) / 5));
  const divisionBossMatch = getMatchesInDivision(matchState.config.division);
  const isDivisionBossWin = matchState.config.matchType === "jefe" && matchState.config.matchNumber === divisionBossMatch;
  const isContinentalTrophyWin = isDivisionBossWin && matchState.config.division === 4;
  const unlockedPerkSlot = isDivisionBossWin && matchState.config.division === 1 ? 4 : isDivisionBossWin && matchState.config.division === 2 ? 5 : null;
  const bossBonus = isDivisionBossWin ? matchState.config.division >= 4 ? 15 : 10 : 0;
  const activePerks = matchState.perks.slice(0, matchState.config.maxPerkSlots);
  const hasCajaBMasia = activePerks.some(
    (p) => p.specialEffect === "CAJA_B_MASIA_WIN_COINS"
  );
  const triggeredParedOrControl = matchState.history.some(
    (rec) => Boolean(
      rec.calculation.tacticalSequence?.paredRapidaActive || rec.calculation.pokerCombos?.some((c) => c.id === "CONTROL_TOTAL")
    )
  );
  const perkBonusCoins = hasCajaBMasia && triggeredParedOrControl ? PERK_BALANCE.CAJA_B_MASIA.bonusCoins : 0;
  return {
    victory: true,
    baseCoins,
    goalAdvantageBonus,
    interestBonus,
    bossBonus,
    perkBonusCoins,
    totalCoinsEarned: baseCoins + goalAdvantageBonus + interestBonus + bossBonus + perkBonusCoins,
    isDivisionBossWin,
    isContinentalTrophyWin,
    unlockedPerkSlot
  };
}
function generateSkipShopChoices() {
  return [
    {
      id: "skip-free-pack",
      type: "FREE_PACK",
      title: "Sobre Gratis",
      description: "Abre un sobre de 3 cromos sin coste y ficha a 1."
    },
    {
      id: "skip-bonus-coins",
      type: "BONUS_COINS",
      title: `+${SKIP_SHOP_BONUS_COINS} MON`,
      description: `Inyecci\xF3n directa de +${SKIP_SHOP_BONUS_COINS} MON para tu hucha.`
    },
    {
      id: "skip-foil-upgrade",
      type: "FOIL_UPGRADE",
      title: "Mejora Foil / Brillante",
      description: "Convierte un cromo de tu once a edici\xF3n FOIL (+20 PEGADA)."
    }
  ];
}
function generateShopState(rng, ownedPerkIds, rerollCount = 0, division = 1, mutator, shopContext) {
  const rules = mutator?.reglasTienda ? mutator.reglasTienda({
    division,
    matchNumber: shopContext?.matchNumber ?? 1,
    rerollCount,
    coins: shopContext?.coins ?? 0,
    rng: createMutatorRngStream(
      shopContext?.seed ?? rng.masterSeed,
      division,
      shopContext?.matchNumber ?? 1,
      rerollCount,
      "tienda"
    )
  }) : null;
  if (rules?.closed) {
    return {
      cards: [],
      perks: [],
      packPrice: applyMutatorShopPrice(BOOSTER_PACK_COST, rules),
      packBought: true,
      hasPurchased: false,
      trainingUsed: false,
      rerollCount,
      rerollCost: applyMutatorShopPrice(BASE_REROLL_COST + rerollCount, rules),
      skipChoices: rules.disableSkipRewards ? [] : generateSkipShopChoices(),
      mutatorRules: rules
    };
  }
  const s = rng.stream("tienda");
  const tag = `r${rerollCount}`;
  const slot1Rarity = rollShopCardRarity(s.next(), division, 1);
  const slot2Rarity = rollShopCardRarity(s.next(), division, 2);
  const { excludedFullNames, excludedSurnames } = seedExcludedNameSets(
    shopContext?.excludedSquadNames
  );
  const usedCardIds = /* @__PURE__ */ new Set();
  const slot1Card = generateDistinctProceduralCard(
    rng,
    "tienda",
    slot1Rarity,
    `${tag}-c1`,
    excludedFullNames,
    excludedSurnames,
    usedCardIds,
    division
  );
  const slot2Card = generateDistinctProceduralCard(
    rng,
    "tienda",
    slot2Rarity,
    `${tag}-c2`,
    excludedFullNames,
    excludedSurnames,
    usedCardIds,
    division
  );
  let cards = [
    {
      offerId: `offer-card-1-${tag}`,
      card: slot1Card,
      rarity: slot1Rarity,
      price: CARD_RARITY_PRICE[slot1Rarity],
      sold: false
    },
    {
      offerId: `offer-card-2-${tag}`,
      card: slot2Card,
      rarity: slot2Rarity,
      price: CARD_RARITY_PRICE[slot2Rarity],
      sold: false
    }
  ];
  const excludedIds = new Set(ownedPerkIds);
  const pickedIds = /* @__PURE__ */ new Set();
  let perks = [];
  for (let i = 0; i < SHOP_PERK_OFFERS_COUNT; i++) {
    const unowned = PERK_CATALOG.filter((p) => !excludedIds.has(p.id));
    const fallbackDistinct = unowned.length > 0 ? unowned : PERK_CATALOG.filter((p) => !pickedIds.has(p.id));
    const pool = fallbackDistinct.length > 0 ? fallbackDistinct : PERK_CATALOG;
    const chosenPerk = pickShopPerkByWeightedRarity(s, pool, division);
    excludedIds.add(chosenPerk.id);
    pickedIds.add(chosenPerk.id);
    const rarity = chosenPerk.rarity ?? "COMUN";
    perks.push({
      offerId: `offer-perk-${i + 1}-${chosenPerk.id}-${tag}`,
      perk: { ...chosenPerk },
      rarity,
      price: PERK_RARITY_PRICE[rarity],
      sold: false
    });
  }
  if (rules) {
    if (typeof rules.maxCardOffers === "number") {
      cards = cards.slice(0, Math.max(0, Math.round(rules.maxCardOffers)));
    }
    if (typeof rules.maxPerkOffers === "number") {
      perks = perks.slice(0, Math.max(0, Math.round(rules.maxPerkOffers)));
    }
    cards = cards.map((c) => ({
      ...c,
      price: applyMutatorShopPrice(c.price, rules)
    }));
    perks = perks.map((p) => ({
      ...p,
      price: applyMutatorShopPrice(p.price, rules)
    }));
    return {
      cards,
      perks,
      packPrice: applyMutatorShopPrice(BOOSTER_PACK_COST, rules),
      packBought: Boolean(rules.disablePack),
      hasPurchased: false,
      trainingUsed: false,
      rerollCount,
      rerollCost: applyMutatorShopPrice(BASE_REROLL_COST + rerollCount, rules),
      skipChoices: rules.disableSkipRewards ? [] : generateSkipShopChoices(),
      mutatorRules: rules
    };
  }
  return {
    cards,
    perks,
    packPrice: BOOSTER_PACK_COST,
    packBought: false,
    hasPurchased: false,
    trainingUsed: false,
    rerollCount,
    rerollCost: BASE_REROLL_COST + rerollCount,
    skipChoices: generateSkipShopChoices()
  };
}
function restockRevulsivoSlot(revulsivos, slotIndex) {
  return revulsivos.map(
    (rev, idx) => idx === slotIndex ? { ...rev, used: false, acquired: true } : { ...rev }
  );
}
function getEligibleSquadIndicesForPosition(squad, position) {
  const indices = [];
  for (let i = 0; i < squad.length; i++) {
    if (squad[i].position === position) {
      indices.push(i);
    }
  }
  return indices;
}
function canReplaceSquadCardWithPosition(squad, replaceSquadIndex, incomingPosition) {
  const target = squad[replaceSquadIndex];
  return Boolean(target && target.position === incomingPosition);
}
function canSkipShop(shop) {
  if (!shop) return false;
  if (shop.mutatorRules?.disableSkipRewards) return false;
  if (shop.hasPurchased) return false;
  if (shop.packBought) return false;
  if (shop.cards.some((c) => c.sold)) return false;
  if (shop.perks.some((p) => p.sold)) return false;
  return true;
}

// ../../dev/shm/roguefut_work/RogueFut/src/core/run.ts
var fallbackSeedCounter = 0;
function createRandomRunSeed() {
  fallbackSeedCounter += 1;
  if (typeof globalThis !== "undefined" && globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    const arr = new Uint32Array(2);
    globalThis.crypto.getRandomValues(arr);
    const hex = `${arr[0].toString(16).padStart(8, "0")}${arr[1].toString(16).padStart(8, "0")}`.toUpperCase();
    return `RUN-${hex}`;
  }
  return `RUN-SESSION-${fallbackSeedCounter}`;
}
var PROCEDURAL_RIVAL_POOLS = {
  1: [
    {
      names: ["Atl\xE9tico Chabisque", "Real Terrapl\xE9n", "C.D. Gravilla", "Uni\xF3n Arrabal"],
      archetype: "MUD",
      palettes: [
        { primary: "#d97706", secondary: "#78350f", accent: "#a3e635" },
        { primary: "#ea580c", secondary: "#451a03", accent: "#fde047" },
        { primary: "#84cc16", secondary: "#3f6212", accent: "#fef08a" }
      ]
    },
    {
      names: ["Rayo Pol\xEDgono", "Chispa del Sur F.C.", "Voltio Comarcal", "Trueno de Barrio"],
      archetype: "LIGHTNING",
      palettes: [
        { primary: "#facc15", secondary: "#0369a1", accent: "#00f0ff" },
        { primary: "#00f0ff", secondary: "#1e1b4b", accent: "#fde047" },
        { primary: "#a3e635", secondary: "#0f172a", accent: "#38bdf8" }
      ]
    },
    {
      names: ["Furia de Ladrillo", "Brava Cantera C.F.", "Sporting Albero", "Diablos de Arena"],
      archetype: "FIRE",
      palettes: [
        { primary: "#ef4444", secondary: "#7f1d1d", accent: "#fde047" },
        { primary: "#f97316", secondary: "#431407", accent: "#fed7aa" }
      ]
    }
  ],
  2: [
    {
      names: ["Uni\xF3n Comarcal", "Costa Brava F.C.", "Marea del Puerto", "Atl\xE1ntico Sur"],
      archetype: "OCEAN",
      palettes: [
        { primary: "#0ea5e9", secondary: "#1e3a8a", accent: "#00f0ff" },
        { primary: "#14b8a6", secondary: "#0f172a", accent: "#5eead4" }
      ]
    },
    {
      names: ["Deportivo Sierra", "Muralla de Hormig\xF3n", "Basti\xF3n Norte", "Cemento Unido"],
      archetype: "WALL",
      palettes: [
        { primary: "#94a3b8", secondary: "#1e293b", accent: "#34d399" },
        { primary: "#64748b", secondary: "#0f172a", accent: "#38bdf8" }
      ]
    },
    {
      names: ["Real Metr\xF3poli", "Palacio F.C.", "Corona de Asfalto", "Distrito Dorado"],
      archetype: "GOLD",
      palettes: [
        { primary: "#facc15", secondary: "#581c87", accent: "#ffffff" },
        { primary: "#fbbf24", secondary: "#1e293b", accent: "#fde047" }
      ]
    }
  ],
  3: [
    {
      names: ["Atl\xE9tico Puerto", "Tiburones Azules", "Bah\xEDa Ol\xEDmpica", "Tridente del Mar"],
      archetype: "OCEAN",
      palettes: [
        { primary: "#0284c7", secondary: "#082f49", accent: "#7dd3fc" },
        { primary: "#2563eb", secondary: "#172554", accent: "#00f0ff" }
      ]
    },
    {
      names: ["Muralla Acero F.C.", "Sporting Hierro", "Blindado Central", "Tit\xE1n Industrial"],
      archetype: "WALL",
      palettes: [
        { primary: "#cbd5e1", secondary: "#334155", accent: "#34d399" },
        { primary: "#94a3b8", secondary: "#09090b", accent: "#facc15" }
      ]
    },
    {
      names: ["Rel\xE1mpago Real", "Alta Tensi\xF3n C.F.", "Centella de Plata", "D\xEDnamo Voltaje"],
      archetype: "LIGHTNING",
      palettes: [
        { primary: "#fde047", secondary: "#0c4a6e", accent: "#38bdf8" },
        { primary: "#38bdf8", secondary: "#1e1b4b", accent: "#facc15" }
      ]
    }
  ],
  4: [
    {
      names: ["Furia Roja C.F.", "Volc\xE1n Continental", "Legi\xF3n Escarlata", "Dragones del Este"],
      archetype: "FIRE",
      palettes: [
        { primary: "#ef4444", secondary: "#450a0a", accent: "#fbbf24" },
        { primary: "#e11d48", secondary: "#1e1b4b", accent: "#fda4af" }
      ]
    },
    {
      names: ["Centella Azul", "Tormenta Astral", "Rel\xE1mpago Boreal", "Olimpo El\xE9ctrico"],
      archetype: "LIGHTNING",
      palettes: [
        { primary: "#00f0ff", secondary: "#0c4a6e", accent: "#fef08a" },
        { primary: "#facc15", secondary: "#172554", accent: "#00f0ff" }
      ]
    },
    {
      names: ["Imperio Dorado", "Soberanos F.C.", "Dinast\xEDa Real", "Corona Continental"],
      archetype: "GOLD",
      palettes: [
        { primary: "#fde047", secondary: "#4c1d95", accent: "#ffffff" },
        { primary: "#eab308", secondary: "#0f172a", accent: "#fef08a" }
      ]
    }
  ]
};
var JERSEY_PATTERNS = [
  "stripes",
  "sash",
  "halves",
  "hoops",
  "armored"
];
var INFINITE_BOSS_ROTATION = [
  {
    modifier: "GALACTICOS_LAST_CHANCE_25",
    title: "Modificador \xC9lite: Presi\xF3n Gal\xE1ctica",
    description: "La barra rival gana +25% de defensa en la \xFAltima ocasi\xF3n."
  },
  {
    modifier: "PETRODOLARES_MIN_X2",
    title: "Modificador \xC9lite: Chequera Gal\xE1ctica",
    description: "Anula multiplicadores individuales < x2.0 (incl. Hologr\xE1fico x1.5 y Chilena x1.5), no el Mult total."
  },
  {
    modifier: "REGIMEN_PENALTIES_2",
    title: "Modificador \xC9lite: Arbitraje Comprado",
    description: "El rival arranca con ventaja arbitral (1 - 2 goles)."
  },
  {
    modifier: "BARRO_FISICO_60",
    title: "Modificador \xC9lite: Terreno Pesado",
    description: "Solo aportan PEGADA los cromos con F\xEDsico >= 60."
  }
];
function getOpponentMeta(division, matchNumber, runSeed) {
  const isHomeGame = matchNumber % 2 === 1;
  const maxMatches = getMatchesInDivision(division);
  const isBossMatch = matchNumber >= maxMatches;
  const rollNonBossFromPool = (divKey, fallbackName, matchType2, golesRivalHint) => {
    if (!runSeed) {
      return {
        division,
        matchNumber,
        matchType: matchType2,
        rivalName: fallbackName,
        isHomeGame,
        bossModifier: "NONE",
        bossModifierTitle: null,
        bossModifierDescription: null,
        golesRivalHint
      };
    }
    const divRng = new RogueFutRng(`${runSeed}-DIV-${division}`).stream("partido");
    const rRng = new RogueFutRng(`${runSeed}-OPP-D${division}-P${matchNumber}`).stream("partido");
    const templates = PROCEDURAL_RIVAL_POOLS[divKey] ?? PROCEDURAL_RIVAL_POOLS[1];
    const divOffset = divRng.nextInt(0, templates.length - 1);
    const template = templates[(matchNumber - 1 + divOffset) % templates.length];
    const rivalName = rRng.pick(template.names);
    const palette = rRng.pick(template.palettes);
    const jerseyPattern = rRng.pick(JERSEY_PATTERNS);
    return {
      division,
      matchNumber,
      matchType: matchType2,
      rivalName,
      isHomeGame,
      bossModifier: "NONE",
      bossModifierTitle: null,
      bossModifierDescription: null,
      golesRivalHint,
      archetypeHint: template.archetype,
      kitPrimary: palette.primary,
      kitSecondary: palette.secondary,
      kitAccent: palette.accent,
      jerseyPattern
    };
  };
  if (division === 1) {
    if (matchNumber === 1) {
      return rollNonBossFromPool(1, "Atl\xE9tico Chabisque", "normal", "0 - 1 goles");
    }
    if (matchNumber === 2) {
      return rollNonBossFromPool(1, "Rayo Pol\xEDgono", "mini-jefe", "0 - 1 goles");
    }
    return {
      division: 1,
      matchNumber: 3,
      matchType: "jefe",
      rivalName: "Barro F.C.",
      isHomeGame,
      bossModifier: "BARRO_FISICO_60",
      bossModifierTitle: "Modificador de Jefe: Barrizal Extremo",
      bossModifierDescription: "Solo aportan PEGADA los cromos con F\xEDsico >= 60.",
      golesRivalHint: "0 - 2 goles"
    };
  }
  const matchType = matchNumber === 2 ? "mini-jefe" : isBossMatch ? "jefe" : "normal";
  if (division === 2) {
    if (!isBossMatch) {
      const defaults = {
        1: "Uni\xF3n Comarcal",
        2: "Deportivo Sierra",
        3: "Real Metr\xF3poli"
      };
      return rollNonBossFromPool(
        2,
        defaults[matchNumber] ?? "Uni\xF3n Comarcal",
        matchType,
        "0 - 1 goles"
      );
    }
    return {
      division: 2,
      matchNumber,
      matchType: "jefe",
      rivalName: "Club de los Petrod\xF3lares",
      isHomeGame,
      bossModifier: "PETRODOLARES_MIN_X2",
      bossModifierTitle: "Modificador de Jefe: Chequera Gal\xE1ctica",
      bossModifierDescription: "Anula multiplicadores individuales < x2.0 (incl. Hologr\xE1fico x1.5 y Chilena x1.5), no el Mult total.",
      golesRivalHint: "0 - 2 goles"
    };
  }
  if (division === 3) {
    if (!isBossMatch) {
      const defaults = {
        1: "Atl\xE9tico Puerto",
        2: "Muralla Acero F.C.",
        3: "Sporting Hierro"
      };
      return rollNonBossFromPool(
        3,
        defaults[matchNumber] ?? "Atl\xE9tico Puerto",
        matchType,
        "0 - 1 goles"
      );
    }
    return {
      division: 3,
      matchNumber,
      matchType: "jefe",
      rivalName: "Equipo del R\xE9gimen",
      isHomeGame,
      bossModifier: "REGIMEN_PENALTIES_2",
      bossModifierTitle: "Modificador de Jefe: Arbitraje Comprado",
      bossModifierDescription: "El rival arranca con ventaja arbitral (1 - 2 goles).",
      golesRivalHint: "1 - 2 goles (penalti)"
    };
  }
  if (division === 4) {
    if (!isBossMatch) {
      const defaults = {
        1: "Furia Roja C.F.",
        2: "Centella Azul",
        3: "Imperio Dorado"
      };
      return rollNonBossFromPool(
        4,
        defaults[matchNumber] ?? "Furia Roja C.F.",
        matchType,
        "0 - 1 goles"
      );
    }
    return {
      division: 4,
      matchNumber,
      matchType: "jefe",
      rivalName: "Gal\xE1cticos Continentales",
      isHomeGame,
      bossModifier: "GALACTICOS_LAST_CHANCE_25",
      bossModifierTitle: "GRAN FINAL: Gal\xE1cticos Continentales",
      bossModifierDescription: "La barra rival gana +25% de defensa en la \xFAltima ocasi\xF3n.",
      golesRivalHint: "0 - 2 goles"
    };
  }
  const season = getInfiniteSeason(division);
  const infiniteNames = {
    1: `\xC9lite C\xF3smica T${season}`,
    2: `Rayo Estelar T${season}`,
    3: `Titanes de Oro T${season}`,
    4: `Soberanos \xC9lite T${season}`
  };
  const isBoss = matchNumber >= 4;
  const bossConfig = INFINITE_BOSS_ROTATION[(season - 1) % INFINITE_BOSS_ROTATION.length];
  const baseInfinite = rollNonBossFromPool(
    (season + matchNumber) % 4 + 1,
    infiniteNames[matchNumber] ?? `Club Infinito T${season}-${matchNumber}`,
    matchType,
    isBoss && bossConfig.modifier === "REGIMEN_PENALTIES_2" ? "1 - 2 goles (penalti)" : isBoss ? "0 - 2 goles" : "0 - 1 goles"
  );
  return {
    ...baseInfinite,
    bossModifier: isBoss ? bossConfig.modifier : "NONE",
    bossModifierTitle: isBoss ? bossConfig.title : null,
    bossModifierDescription: isBoss ? bossConfig.description : null
  };
}
function syncOpponentGolesHintWithMatch(opponent, matchState, isDailyChallenge) {
  if (!isDailyChallenge) return opponent;
  return {
    ...opponent,
    golesRivalHint: `0 - ${matchState.golesRival}`
  };
}
function buildMatchConfigForRun(runSeed, division, matchNumber, retryCount, formation, maxPerkSlots, dailyModifierId = null, runGoalsBeforeMatch = 0, mutatorOverride = null) {
  const opponent = getOpponentMeta(division, matchNumber, runSeed);
  const seed = `${runSeed}-D${division}-P${matchNumber}-R${retryCount}`;
  return {
    opponent,
    config: {
      seed,
      division,
      matchNumber,
      matchType: opponent.matchType,
      golesRivalOverride: null,
      formation,
      maxPerkSlots,
      bossModifier: opponent.bossModifier,
      dailyModifierId,
      ...mutatorOverride ? { mutatorOverride } : {},
      rivalName: opponent.rivalName,
      isHomeGame: opponent.isHomeGame,
      infiniteSeason: getInfiniteSeason(division),
      runGoalsBeforeMatch
    }
  };
}
var STARTER_ARCHETYPE_ORDER = [
  "TIKI_TAKA",
  "CONTRAGOLPE",
  "MURO",
  "ESTRELLAS",
  "FLEX"
];
function generateStarterPerkChoices(runSeed) {
  const rng = new RogueFutRng(`${runSeed}-STARTER-PERK`).stream("tienda");
  const eligible = PERK_CATALOG.filter(
    (p) => p.rarity === "COMUN" || p.rarity === "RARA"
  );
  const buckets = /* @__PURE__ */ new Map();
  for (const arch of STARTER_ARCHETYPE_ORDER) {
    buckets.set(arch, []);
  }
  for (const perk of eligible) {
    const arch = getPerkArchetype(perk);
    const list = buckets.get(arch);
    if (list) {
      list.push(perk);
    }
  }
  const availableArchetypes = STARTER_ARCHETYPE_ORDER.filter(
    (arch) => (buckets.get(arch)?.length ?? 0) > 0
  );
  const selectedArchetypes = [];
  const pool = [...availableArchetypes];
  while (selectedArchetypes.length < 3 && pool.length > 0) {
    const idx = rng.nextInt(0, pool.length - 1);
    const [pickedArch] = pool.splice(idx, 1);
    selectedArchetypes.push(pickedArch);
  }
  return selectedArchetypes.map((arch) => {
    const bucket = buckets.get(arch);
    return { ...rng.pick(bucket) };
  });
}
var DEFAULT_STARTER_FORMATION = "4-4-2";
var STARTER_FORMATION_OPTIONS = [
  "4-4-2",
  "4-3-3",
  "3-5-2",
  "5-3-2"
];
function getDailyFormationForSeed(dailySeed) {
  const rng = new RogueFutRng(`${dailySeed}-FORMATION`).stream("partido");
  return STARTER_FORMATION_OPTIONS[rng.nextInt(0, STARTER_FORMATION_OPTIONS.length - 1)];
}
function getLiveTotalRunGoals(run) {
  return run.phase === "IN_MATCH" ? Math.max(0, run.totalGoalsScored + run.matchState.golesUsuario) : Math.max(0, run.totalGoalsScored);
}
function createInitialRun(runSeed = createRandomRunSeed()) {
  const division = 1;
  const matchNumber = 1;
  const retryCount = 0;
  const lives = 1;
  const maxLives = 1;
  const coins = 6;
  const maxPerkSlots = 3;
  const formation = DEFAULT_STARTER_FORMATION;
  const squad = createProceduralStartingSquad(
    new RogueFutRng(`${runSeed}-SQUAD`),
    formation
  );
  const perks = [];
  const starterPerkOffers = null;
  const revulsivos = createStartingRevulsivos();
  const { config, opponent } = buildMatchConfigForRun(
    runSeed,
    division,
    matchNumber,
    retryCount,
    formation,
    maxPerkSlots,
    null
  );
  const matchRng = new RogueFutRng(config.seed);
  const matchState = createMatchState(
    config,
    squad,
    perks,
    revulsivos,
    matchRng,
    lives
  );
  const syncedOpponent = syncOpponentGolesHintWithMatch(
    opponent,
    matchState,
    true
  );
  return {
    runSeed,
    phase: "PRE_MATCH",
    division,
    matchNumber,
    retryCount,
    lives,
    maxLives,
    coins,
    maxPerkSlots,
    isInfiniteMode: false,
    infiniteSeason: 0,
    hasContinentalTrophy: false,
    squad,
    perks,
    starterPerkOffers,
    revulsivos,
    formation,
    opponent: syncedOpponent,
    matchState,
    lastRewards: null,
    shop: null,
    activePack: null,
    matchesWon: 0,
    divisionsCleared: 0,
    totalGoalsScored: 0,
    totalCoinsEarned: 0,
    totalPeligro: 0,
    isDailyChallenge: false,
    dailyChallenge: null
  };
}
function createDailyRun(dateKeyOrSeed = getDailyDateKeyUtc(), forcedModifierId) {
  const dailyMeta = getDailyChallengeMeta(
    dateKeyOrSeed,
    forcedModifierId
  );
  const mutator = getMutatorById(dailyMeta.modifierId);
  const runSeed = dailyMeta.dailySeed;
  const division = 1;
  const matchNumber = 1;
  const retryCount = 0;
  const lives = 1;
  const maxLives = 1;
  const coins = mutator?.startingCoins ?? 6;
  const maxPerkSlots = 3;
  const formation = getDailyFormationForSeed(runSeed);
  const baseSquad = createProceduralStartingSquad(
    new RogueFutRng(`${runSeed}-SQUAD`),
    formation
  );
  const squad = baseSquad.map(
    (c) => applyDailyModifierToCard(c, dailyMeta.modifierId)
  );
  const perks = [];
  const starterPerkOffers = null;
  const revulsivos = createStartingRevulsivos();
  const { config, opponent } = buildMatchConfigForRun(
    runSeed,
    division,
    matchNumber,
    retryCount,
    formation,
    maxPerkSlots,
    dailyMeta.modifierId
  );
  const matchRng = new RogueFutRng(config.seed);
  const matchState = createMatchState(
    config,
    squad,
    perks,
    revulsivos,
    matchRng,
    lives
  );
  const syncedOpponent = syncOpponentGolesHintWithMatch(
    opponent,
    matchState,
    true
  );
  return {
    runSeed,
    phase: "PRE_MATCH",
    division,
    matchNumber,
    retryCount,
    lives,
    maxLives,
    coins,
    maxPerkSlots,
    isInfiniteMode: false,
    infiniteSeason: 0,
    hasContinentalTrophy: false,
    squad,
    perks,
    starterPerkOffers,
    revulsivos,
    formation,
    opponent: syncedOpponent,
    matchState,
    lastRewards: null,
    shop: null,
    activePack: null,
    matchesWon: 0,
    divisionsCleared: 0,
    totalGoalsScored: 0,
    totalCoinsEarned: 0,
    totalPeligro: 0,
    isDailyChallenge: true,
    dailyChallenge: dailyMeta
  };
}
function canChooseStarterFormation(run) {
  return !run.isDailyChallenge && run.phase === "PRE_MATCH" && run.division === 1 && run.matchNumber === 1 && run.retryCount === 0;
}
function chooseStarterFormation(run, formation) {
  if (!canChooseStarterFormation(run)) return run;
  if (!STARTER_FORMATION_OPTIONS.includes(formation)) return run;
  if (run.formation === formation) return run;
  const squad = createProceduralStartingSquad(
    new RogueFutRng(`${run.runSeed}-SQUAD`),
    formation
  );
  const config = { ...run.matchState.config, formation };
  const matchState = createMatchState(
    config,
    squad,
    run.perks,
    run.revulsivos,
    new RogueFutRng(config.seed),
    run.lives
  );
  return { ...run, formation, squad, matchState };
}
function chooseStarterPerk(run, perkId) {
  if (run.phase !== "STARTER_PICK") return run;
  const offers = run.starterPerkOffers && run.starterPerkOffers.length === 3 ? run.starterPerkOffers : generateStarterPerkChoices(run.runSeed);
  const chosen = offers.find((p) => p.id === perkId);
  if (!chosen) return run;
  const nextPerks = [{ ...chosen }];
  const matchRng = new RogueFutRng(run.matchState.config.seed);
  const nextMatchState = createMatchState(
    run.matchState.config,
    run.squad,
    nextPerks,
    run.revulsivos,
    matchRng,
    run.lives
  );
  return {
    ...run,
    phase: "PRE_MATCH",
    perks: nextPerks,
    starterPerkOffers: null,
    matchState: nextMatchState
  };
}
function startRunMatch(run) {
  if (run.phase !== "PRE_MATCH") return run;
  const { config, opponent } = buildMatchConfigForRun(
    run.runSeed,
    run.division,
    run.matchNumber,
    run.retryCount,
    run.formation,
    run.maxPerkSlots,
    run.dailyChallenge?.modifierId ?? null,
    run.totalGoalsScored,
    run.mutatorOverride ?? null
  );
  const matchRng = new RogueFutRng(config.seed);
  const matchState = createMatchState(
    config,
    run.squad,
    run.perks,
    run.revulsivos,
    matchRng,
    run.lives
  );
  const syncedOpponent = syncOpponentGolesHintWithMatch(
    opponent,
    matchState,
    Boolean(run.isDailyChallenge)
  );
  return {
    ...run,
    phase: "IN_MATCH",
    opponent: syncedOpponent,
    matchState,
    lastRewards: null
  };
}
function runGenerateNextChance(run, matchRng) {
  if (run.phase !== "IN_MATCH") return run;
  return {
    ...run,
    matchState: generateNextChance(run.matchState, matchRng)
  };
}
function runToggleCardSelection(run, cardId) {
  if (run.phase !== "IN_MATCH") return run;
  return {
    ...run,
    matchState: toggleActiveHandCard(run.matchState, cardId)
  };
}
function runInsertCardAt(run, cardId, insertIndex) {
  if (run.phase !== "IN_MATCH") return run;
  return {
    ...run,
    matchState: insertActiveHandCardAt(run.matchState, cardId, insertIndex)
  };
}
function runSwapSelectedCards(run, fromIndex, toIndex) {
  if (run.phase !== "IN_MATCH") return run;
  return {
    ...run,
    matchState: swapActiveHandCards(run.matchState, fromIndex, toIndex)
  };
}
function runRemoveSelectedCard(run, cardId) {
  if (run.phase !== "IN_MATCH") return run;
  return {
    ...run,
    matchState: removeActiveHandCard(run.matchState, cardId)
  };
}
function runClearCardSelection(run) {
  if (run.phase !== "IN_MATCH") return run;
  return {
    ...run,
    matchState: clearActiveHandSelection(run.matchState)
  };
}
function runReorderPerks(run, fromIndex, toIndex) {
  const nextMatch = reorderPerksInMatch(run.matchState, fromIndex, toIndex);
  return {
    ...run,
    perks: nextMatch.perks,
    matchState: nextMatch
  };
}
function runSelectRevulsivo(run, slotIndex) {
  if (run.phase !== "IN_MATCH") return run;
  return {
    ...run,
    matchState: selectRevulsivoForPendingChance(run.matchState, slotIndex)
  };
}
function runActivateInyeccion(run, targetCardIds) {
  if (run.phase !== "IN_MATCH") return run;
  return {
    ...run,
    matchState: activateInyeccionMilagrosa(run.matchState, targetCardIds)
  };
}
function runActivateSuero(run, targetCardId) {
  if (run.phase !== "IN_MATCH") return run;
  return {
    ...run,
    matchState: activateSueroFisiologico(run.matchState, targetCardId)
  };
}
function runSellPerk(run, slotIndex) {
  if (slotIndex < 0 || slotIndex >= run.perks.length) return run;
  const soldPerk = run.perks[slotIndex];
  if (!soldPerk) return run;
  const refund = getPerkSellPrice(soldPerk);
  const nextPerks = run.perks.filter((_, idx) => idx !== slotIndex);
  const updatedMatch = recalculatePendingChance({
    ...run.matchState,
    perks: nextPerks
  });
  return {
    ...run,
    coins: run.coins + refund,
    perks: nextPerks,
    matchState: updatedMatch
  };
}
function runEmergencyLastBreath(run) {
  if (run.phase !== "IN_MATCH") return run;
  return {
    ...run,
    matchState: emergencyLastBreathRevive(run.matchState)
  };
}
function incrementShopScalingPerks(perks, maxSlots) {
  return perks.map((perk, idx) => {
    if (idx >= maxSlots) return perk;
    if (perk.specialEffect === "CLAUSULA_RESCISION_SHOP_MULT") {
      return { ...perk, scalingStacks: (perk.scalingStacks ?? 0) + 1 };
    }
    return perk;
  });
}
function runResolveDuel(run, matchRng) {
  if (run.phase !== "IN_MATCH") return run;
  const nextMatch = resolvePendingDuel(run.matchState, matchRng);
  const syncedPerks = run.perks.map(
    (p, idx) => idx < nextMatch.perks.length ? nextMatch.perks[idx] : p
  );
  const lastRecord = nextMatch.history[nextMatch.history.length - 1];
  const instantCoins = lastRecord?.instantCoinsEarned ?? 0;
  const outcomeCoins = nextMatch.mutatorOutcomeCoinsDelta ?? 0;
  const shotPeligro = lastRecord?.calculation.peligro ?? 0;
  const nextTotalPeligro = round2((run.totalPeligro ?? 0) + shotPeligro);
  const coinsAfterGoal = Math.max(0, run.coins + instantCoins + outcomeCoins);
  const totalEarnedWithInstant = run.totalCoinsEarned + Math.max(0, instantCoins) + Math.max(0, outcomeCoins);
  if (nextMatch.status === "VICTORIA") {
    const rewards = computePostMatchRewards(nextMatch, coinsAfterGoal);
    return {
      ...run,
      coins: coinsAfterGoal,
      squad: nextMatch.squad,
      perks: syncedPerks,
      revulsivos: nextMatch.revulsivos,
      matchState: nextMatch,
      lastRewards: rewards,
      phase: "POST_MATCH",
      matchesWon: run.matchesWon + 1,
      totalGoalsScored: run.totalGoalsScored + nextMatch.golesUsuario,
      totalCoinsEarned: totalEarnedWithInstant + rewards.totalCoinsEarned,
      totalPeligro: nextTotalPeligro
    };
  }
  if (nextMatch.status === "DERROTA") {
    const rewards = computePostMatchRewards(nextMatch, coinsAfterGoal);
    return {
      ...run,
      coins: coinsAfterGoal,
      lives: nextMatch.lives,
      squad: nextMatch.squad,
      perks: syncedPerks,
      revulsivos: nextMatch.revulsivos,
      matchState: nextMatch,
      lastRewards: rewards,
      phase: "POST_MATCH",
      totalGoalsScored: run.totalGoalsScored + nextMatch.golesUsuario,
      totalCoinsEarned: totalEarnedWithInstant,
      totalPeligro: nextTotalPeligro
    };
  }
  return {
    ...run,
    coins: coinsAfterGoal,
    squad: nextMatch.squad !== run.matchState.squad ? nextMatch.squad : run.squad,
    perks: syncedPerks,
    totalCoinsEarned: totalEarnedWithInstant,
    totalPeligro: nextTotalPeligro,
    matchState: nextMatch
  };
}
function proceedAfterPostMatch(run, runRng) {
  if (run.phase !== "POST_MATCH") return run;
  if (run.matchState.status === "DERROTA") {
    return {
      ...run,
      lives: 0,
      phase: "GAME_OVER"
    };
  }
  const earned = run.lastRewards?.totalCoinsEarned ?? 0;
  const nextCoins = run.coins + earned;
  if (run.lastRewards?.isDivisionBossWin) {
    let unlockedSlots = run.maxPerkSlots;
    if (run.division === 1) {
      unlockedSlots = Math.max(4, run.maxPerkSlots);
    } else if (run.division >= 2) {
      unlockedSlots = Math.max(5, run.maxPerkSlots);
    }
    const wonTrophy = run.hasContinentalTrophy || run.division >= 4;
    return {
      ...run,
      coins: nextCoins,
      maxPerkSlots: unlockedSlots,
      hasContinentalTrophy: wonTrophy,
      divisionsCleared: (run.divisionsCleared ?? 0) + 1,
      phase: "PROMOTED"
    };
  }
  const activeMutator = getMutatorById(
    run.dailyChallenge?.modifierId ?? null,
    run.mutatorOverride ?? null
  );
  const shop = generateShopState(
    runRng,
    run.perks.map((p) => p.id),
    0,
    run.division,
    activeMutator,
    {
      seed: run.runSeed,
      matchNumber: run.matchNumber,
      coins: nextCoins,
      excludedSquadNames: run.squad.map((c) => c.name)
    }
  );
  const shopRun = {
    ...run,
    coins: nextCoins,
    shop,
    phase: "SHOP"
  };
  if (shop.mutatorRules?.closed) {
    return advanceFromShopToNextMatch(shopRun);
  }
  return shopRun;
}
function enterShopAfterPromotion(run, runRng) {
  if (run.phase !== "PROMOTED") return run;
  const nextDivision = run.division + 1;
  const infiniteSeason = getInfiniteSeason(nextDivision);
  const activeMutator = getMutatorById(
    run.dailyChallenge?.modifierId ?? null,
    run.mutatorOverride ?? null
  );
  const shop = generateShopState(
    runRng,
    run.perks.map((p) => p.id),
    0,
    nextDivision,
    activeMutator,
    {
      seed: run.runSeed,
      matchNumber: 1,
      coins: run.coins,
      excludedSquadNames: run.squad.map((c) => c.name)
    }
  );
  const shopRun = {
    ...run,
    division: nextDivision,
    matchNumber: 1,
    retryCount: 0,
    isInfiniteMode: nextDivision >= 5,
    infiniteSeason,
    shop,
    phase: "SHOP"
  };
  if (shop.mutatorRules?.closed) {
    return advanceFromShopToNextMatch(shopRun);
  }
  return shopRun;
}
function advanceFromShopToNextMatch(run) {
  if (run.phase !== "SHOP") return run;
  const maxMatches = getMatchesInDivision(run.division);
  const nextMatchNum = run.lastRewards?.isDivisionBossWin ? 1 : Math.min(maxMatches, run.matchNumber + 1);
  const { config, opponent } = buildMatchConfigForRun(
    run.runSeed,
    run.division,
    nextMatchNum,
    0,
    run.formation,
    run.maxPerkSlots,
    run.dailyChallenge?.modifierId ?? null,
    run.totalGoalsScored,
    run.mutatorOverride ?? null
  );
  const freshRng = new RogueFutRng(config.seed);
  const matchState = createMatchState(
    config,
    run.squad,
    run.perks,
    run.revulsivos,
    freshRng,
    run.lives
  );
  const syncedOpponent = syncOpponentGolesHintWithMatch(
    opponent,
    matchState,
    Boolean(run.isDailyChallenge)
  );
  return {
    ...run,
    matchNumber: nextMatchNum,
    retryCount: 0,
    phase: "PRE_MATCH",
    opponent: syncedOpponent,
    matchState,
    shop: null,
    activePack: null,
    lastRewards: null
  };
}
function rerollShopInRun(run, runRng) {
  if (!run.shop || run.shop.mutatorRules?.closed || run.shop.mutatorRules?.disableReroll || run.coins < run.shop.rerollCost) {
    return run;
  }
  const nextRerollCount = run.shop.rerollCount + 1;
  const remainingCoins = run.coins - run.shop.rerollCost;
  const activeMutator = getMutatorById(
    run.dailyChallenge?.modifierId ?? null,
    run.mutatorOverride ?? null
  );
  const nextShop = {
    ...generateShopState(
      runRng,
      run.perks.map((p) => p.id),
      nextRerollCount,
      run.division,
      activeMutator,
      {
        seed: run.runSeed,
        matchNumber: run.matchNumber,
        coins: remainingCoins,
        excludedSquadNames: run.squad.map((c) => c.name)
      }
    ),
    hasPurchased: Boolean(run.shop.hasPurchased),
    packBought: Boolean(run.shop.packBought),
    trainingUsed: Boolean(run.shop.trainingUsed)
  };
  return {
    ...run,
    coins: remainingCoins,
    shop: nextShop
  };
}
function buyShopCardAndReplace(run, offerId, replaceSquadIndex) {
  if (!run.shop || run.shop.mutatorRules?.closed) return run;
  const offer = run.shop.cards.find((c) => c.offerId === offerId);
  const effectivePrice = offer ? getShopCardEffectivePrice(offer, run.perks.slice(0, run.maxPerkSlots)) : 0;
  if (!offer || offer.sold || run.coins < effectivePrice) return run;
  const draftedCard = applyDailyModifierToCard(
    { ...offer.card },
    run.dailyChallenge?.modifierId ?? null,
    run.mutatorOverride ?? null
  );
  if (!canReplaceSquadCardWithPosition(
    run.squad,
    replaceSquadIndex,
    draftedCard.position
  )) {
    return run;
  }
  const nextSquad = run.squad.map(
    (c, idx) => idx === replaceSquadIndex ? draftedCard : c
  );
  const nextCards = run.shop.cards.map(
    (c) => c.offerId === offerId ? { ...c, sold: true } : c
  );
  const nextPerks = incrementShopScalingPerks(run.perks, run.maxPerkSlots);
  return {
    ...run,
    coins: run.coins - effectivePrice,
    squad: nextSquad,
    perks: nextPerks,
    shop: { ...run.shop, cards: nextCards, hasPurchased: true }
  };
}
function buyShopPerk(run, offerId, replaceSlotIndex = null) {
  if (!run.shop || run.shop.mutatorRules?.closed) return run;
  const perkOffer = run.shop.perks.find((p) => p.offerId === offerId);
  if (!perkOffer || perkOffer.sold || run.coins < perkOffer.price) return run;
  let nextPerks = [...run.perks];
  if (nextPerks.length < run.maxPerkSlots) {
    nextPerks.push({ ...perkOffer.perk });
  } else if (replaceSlotIndex !== null && replaceSlotIndex >= 0 && replaceSlotIndex < run.maxPerkSlots) {
    nextPerks = nextPerks.map(
      (p, idx) => idx === replaceSlotIndex ? { ...perkOffer.perk } : p
    );
  } else {
    return run;
  }
  return {
    ...run,
    coins: run.coins - perkOffer.price,
    perks: nextPerks,
    shop: {
      ...run.shop,
      perks: run.shop.perks.map(
        (p) => p.offerId === offerId ? { ...p, sold: true } : p
      ),
      hasPurchased: true
    }
  };
}
function buyBoosterPackInRun(run, runRng) {
  if (!run.shop || run.shop.mutatorRules?.closed || run.shop.mutatorRules?.disablePack || run.shop.packBought || run.coins < run.shop.packPrice) {
    return run;
  }
  const pack = generateBoosterPack(
    runRng,
    "SHOP",
    `d${run.division}-p${run.matchNumber}-r${run.shop.rerollCount}`,
    run.division,
    run.squad.map((c) => c.name)
  );
  return {
    ...run,
    coins: run.coins - run.shop.packPrice,
    activePack: pack,
    shop: {
      ...run.shop,
      packBought: true,
      hasPurchased: true
    }
  };
}
function pickCardFromBoosterPack(run, packCardIndex, replaceSquadIndex) {
  if (!run.activePack) return run;
  const chosen = run.activePack.cards[packCardIndex];
  if (!chosen) return run;
  const draftedCard = applyDailyModifierToCard(
    { ...chosen },
    run.dailyChallenge?.modifierId ?? null,
    run.mutatorOverride ?? null
  );
  if (!canReplaceSquadCardWithPosition(
    run.squad,
    replaceSquadIndex,
    draftedCard.position
  )) {
    return run;
  }
  const nextSquad = run.squad.map(
    (c, idx) => idx === replaceSquadIndex ? draftedCard : c
  );
  const wasSkipPack = run.activePack.source === "SKIP_REWARD";
  const nextPerks = incrementShopScalingPerks(run.perks, run.maxPerkSlots);
  const nextRun = {
    ...run,
    squad: nextSquad,
    perks: nextPerks,
    activePack: null
  };
  return wasSkipPack ? advanceFromShopToNextMatch(nextRun) : nextRun;
}
function dismissBoosterPack(run) {
  if (!run.activePack) return run;
  const wasSkipPack = run.activePack.source === "SKIP_REWARD";
  const nextRun = {
    ...run,
    activePack: null
  };
  return wasSkipPack ? advanceFromShopToNextMatch(nextRun) : nextRun;
}
function restockRevulsivoInShop(run, slotIndex) {
  if (!run.shop || run.shop.mutatorRules?.closed || run.shop.mutatorRules?.disableRevulsivos) {
    return run;
  }
  const cost = applyMutatorShopPrice(
    REVULSIVO_RESTOCK_COST,
    run.shop.mutatorRules
  );
  if (run.coins < cost) return run;
  const target = run.revulsivos[slotIndex];
  if (!target || !target.used) return run;
  return {
    ...run,
    coins: run.coins - cost,
    revulsivos: restockRevulsivoSlot(run.revulsivos, slotIndex),
    shop: {
      ...run.shop,
      hasPurchased: true
    }
  };
}
function levelUpCardInShop(run, squadIndex) {
  if (!run.shop || run.shop.mutatorRules?.closed || run.shop.mutatorRules?.disableTraining || run.shop.trainingUsed) {
    return run;
  }
  const card = run.squad[squadIndex];
  if (!card || card.attributes.calidad >= 99) return run;
  const cost = getCardLevelUpCost(card, run.shop.mutatorRules);
  if (run.coins < cost) return run;
  const nextSquad = run.squad.map(
    (c, idx) => idx === squadIndex ? {
      ...c,
      attributes: {
        ...c.attributes,
        calidad: clampAttribute(c.attributes.calidad + 5)
      }
    } : c
  );
  const nextPerks = incrementShopScalingPerks(run.perks, run.maxPerkSlots);
  return {
    ...run,
    coins: run.coins - cost,
    squad: nextSquad,
    perks: nextPerks,
    shop: {
      ...run.shop,
      hasPurchased: true,
      trainingUsed: true
    }
  };
}
function applySkipShopReward(run, rewardType, runRng, foilTargetSquadIndex) {
  if (run.phase !== "SHOP" || !canSkipShop(run.shop)) return run;
  if (rewardType === "BONUS_COINS") {
    const rewarded = {
      ...run,
      coins: run.coins + SKIP_SHOP_BONUS_COINS,
      totalCoinsEarned: run.totalCoinsEarned + SKIP_SHOP_BONUS_COINS
    };
    return advanceFromShopToNextMatch(rewarded);
  }
  if (rewardType === "FREE_PACK") {
    const pack = generateBoosterPack(
      runRng,
      "SKIP_REWARD",
      `skip-d${run.division}-p${run.matchNumber}`,
      run.division,
      run.squad.map((c) => c.name)
    );
    return {
      ...run,
      activePack: pack
    };
  }
  if (foilTargetSquadIndex !== void 0 && foilTargetSquadIndex >= 0 && foilTargetSquadIndex < run.squad.length) {
    const nextSquad = run.squad.map(
      (c, idx) => idx === foilTargetSquadIndex ? { ...c, edition: "FOIL" } : c
    );
    const nextPerks = incrementShopScalingPerks(run.perks, run.maxPerkSlots);
    return advanceFromShopToNextMatch({
      ...run,
      squad: nextSquad,
      perks: nextPerks
    });
  }
  return run;
}
function abandonRunToGameOver(run) {
  if (run.phase === "GAME_OVER") return run;
  return {
    ...run,
    lives: 0,
    phase: "GAME_OVER",
    abandoned: true,
    shop: null,
    activePack: null,
    lastRewards: null
  };
}
function syncPreMatchEdits(run, squad, perks) {
  const formation = run.formation;
  const updatedMatch = recalculatePendingChance({
    ...run.matchState,
    squad,
    perks,
    config: {
      ...run.matchState.config,
      formation,
      maxPerkSlots: run.maxPerkSlots
    }
  });
  return {
    ...run,
    squad,
    perks,
    formation,
    matchState: updatedMatch
  };
}

// ../../dev/shm/roguefut_work/RogueFut/src/core/verification.ts
var CONTENT_VERSION = "1.0.0";
var RULES_VERSION = "2.9.0";
var SHA256_K = new Uint32Array([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]);
function rotr(value, bits) {
  return value >>> bits | value << 32 - bits;
}
function sha256Hex(message) {
  const bytes = new TextEncoder().encode(message);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 128;
  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 4294967296);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);
  let h0 = 1779033703;
  let h1 = 3144134277;
  let h2 = 1013904242;
  let h3 = 2773480762;
  let h4 = 1359893119;
  let h5 = 2600822924;
  let h6 = 528734635;
  let h7 = 1541459225;
  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ w[i - 15] >>> 3;
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ w[i - 2] >>> 10;
      w[i] = w[i - 16] + s0 + w[i - 7] + s1 >>> 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = e & f ^ ~e & g;
      const temp1 = h + S1 + ch + SHA256_K[i] + w[i] >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = a & b ^ a & c ^ b & c;
      const temp2 = S0 + maj >>> 0;
      h = g;
      g = f;
      f = e;
      e = d + temp1 >>> 0;
      d = c;
      c = b;
      b = a;
      a = temp1 + temp2 >>> 0;
    }
    h0 = h0 + a >>> 0;
    h1 = h1 + b >>> 0;
    h2 = h2 + c >>> 0;
    h3 = h3 + d >>> 0;
    h4 = h4 + e >>> 0;
    h5 = h5 + f >>> 0;
    h6 = h6 + g >>> 0;
    h7 = h7 + h >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((n) => n.toString(16).padStart(8, "0")).join("");
}
function moveArrayItem(items, fromIndex, toIndex) {
  const copy = [...items];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}
function summarizeRun(run) {
  return {
    partidosGanados: run.matchesWon,
    divisionesSuperadas: run.divisionsCleared ?? 0,
    peligroAcumulado: round2(run.totalPeligro ?? 0),
    golesTotales: run.totalGoalsScored,
    faseFinal: run.phase
  };
}
function kickoffMatchHeadless(run) {
  const readyRun = run.phase === "PRE_MATCH" ? startRunMatch(run) : run;
  return {
    readyRun,
    matchRng: new RogueFutRng(readyRun.matchState.config.seed)
  };
}
function verifyRun(payload) {
  const versionContenido = payload.versionContenido ?? CONTENT_VERSION;
  const versionReglas = payload.versionReglas ?? RULES_VERSION;
  const semilla = (payload.semilla ?? "").trim();
  const decisiones = Array.isArray(payload.decisiones) ? payload.decisiones : [];
  const esRetoDiario = Boolean(payload.esRetoDiario) || semilla.toUpperCase().startsWith("DAILY-");
  const buildInvalid = (reason, validatedCount, currentRun) => {
    const summary = currentRun ? summarizeRun(currentRun) : {
      partidosGanados: 0,
      divisionesSuperadas: 0,
      peligroAcumulado: 0,
      golesTotales: 0,
      faseFinal: "PRE_MATCH"
    };
    const digestInput2 = JSON.stringify({
      versionContenido,
      versionReglas,
      semilla,
      esRetoDiario,
      valida: false,
      reason,
      decisionesValidadas: validatedCount,
      resumenVerificado: summary
    });
    return {
      valida: false,
      motivoInvalidez: reason,
      hashCriptografico: sha256Hex(digestInput2),
      versionContenido,
      versionReglas,
      semilla,
      esRetoDiario,
      decisionesValidadas: validatedCount,
      resumenVerificado: summary,
      finalRunState: currentRun
    };
  };
  if (!semilla) {
    return buildInvalid("La semilla de la partida est\xE1 vac\xEDa.", 0, null);
  }
  if (versionContenido !== CONTENT_VERSION) {
    return buildInvalid(
      `Versi\xF3n de contenido incompatible (${versionContenido} !== ${CONTENT_VERSION}).`,
      0,
      null
    );
  }
  if (versionReglas !== RULES_VERSION) {
    return buildInvalid(
      `Versi\xF3n de reglas incompatible (${versionReglas} !== ${RULES_VERSION}).`,
      0,
      null
    );
  }
  let run = esRetoDiario ? createDailyRun(semilla) : createInitialRun(semilla);
  const runRng = new RogueFutRng(run.runSeed);
  let matchRng = new RogueFutRng(run.matchState.config.seed);
  for (let i = 0; i < decisiones.length; i++) {
    const accion = decisiones[i];
    if (!accion || typeof accion !== "object" || !("tipo" in accion)) {
      return buildInvalid(`Decisi\xF3n #${i + 1} malformada.`, i, run);
    }
    switch (accion.tipo) {
      case "ELEGIR_PERK_INICIAL": {
        if (run.phase !== "STARTER_PICK") {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: ELEGIR_PERK_INICIAL solo es v\xE1lida en fase STARTER_PICK (fase actual: ${run.phase}).`,
            i,
            run
          );
        }
        const offers = run.starterPerkOffers && run.starterPerkOffers.length === 3 ? run.starterPerkOffers : generateStarterPerkChoices(run.runSeed);
        if (typeof accion.perkId !== "string" || !offers.some((p) => p.id === accion.perkId)) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: el talento inicial "${String(accion.perkId)}" no pertenece a las 3 opciones v\xE1lidas para esta semilla.`,
            i,
            run
          );
        }
        run = chooseStarterPerk(run, accion.perkId);
        break;
      }
      case "ELEGIR_FORMACION_INICIAL": {
        if (esRetoDiario) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: en el Reto Diario la formaci\xF3n es fija por semilla (${run.formation}); no se puede elegir.`,
            i,
            run
          );
        }
        if (run.phase !== "PRE_MATCH" || run.division !== 1 || run.matchNumber !== 1 || run.retryCount !== 0) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: la formaci\xF3n inicial solo puede elegirse en la previa del Partido 1 de 3\xAA Divisi\xF3n (fase actual: ${run.phase}, D${run.division}-P${run.matchNumber}); queda bloqueada al empezar el partido.`,
            i,
            run
          );
        }
        if (typeof accion.formacion !== "string" || !STARTER_FORMATION_OPTIONS.includes(accion.formacion)) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: formaci\xF3n inicial inv\xE1lida "${String(accion.formacion)}".`,
            i,
            run
          );
        }
        run = chooseStarterFormation(run, accion.formacion);
        break;
      }
      case "MOVER_CROMO_PLANTILLA": {
        if (run.phase !== "PRE_MATCH" && run.phase !== "SHOP") {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: no se puede reordenar plantilla en fase ${run.phase}.`,
            i,
            run
          );
        }
        if (!Number.isInteger(accion.desde) || !Number.isInteger(accion.hasta) || accion.desde < 0 || accion.hasta < 0 || accion.desde >= run.squad.length || accion.hasta >= run.squad.length) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: \xEDndices inv\xE1lidos al mover cromo.`,
            i,
            run
          );
        }
        const nextSquad = moveArrayItem(run.squad, accion.desde, accion.hasta);
        run = syncPreMatchEdits(run, nextSquad, run.perks);
        break;
      }
      case "REORDENAR_PERKS": {
        const maxAllowed = Math.min(run.perks.length, run.maxPerkSlots);
        if (!Number.isInteger(accion.desde) || !Number.isInteger(accion.hasta) || accion.desde < 0 || accion.hasta < 0 || accion.desde >= maxAllowed || accion.hasta >= maxAllowed) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: \xEDndices de perks fuera de rango.`,
            i,
            run
          );
        }
        if (run.phase === "IN_MATCH") {
          run = runReorderPerks(run, accion.desde, accion.hasta);
        } else {
          const nextPerks = moveArrayItem(run.perks, accion.desde, accion.hasta);
          run = syncPreMatchEdits(run, run.squad, nextPerks);
        }
        break;
      }
      case "VENDER_PERK": {
        if (run.phase !== "PRE_MATCH" && run.phase !== "IN_MATCH" && run.phase !== "SHOP") {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: VENDER_PERK no permitido en fase ${run.phase}.`,
            i,
            run
          );
        }
        if (!Number.isInteger(accion.hueco) || accion.hueco < 0 || accion.hueco >= run.perks.length) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: hueco de perk inv\xE1lido (${accion.hueco}).`,
            i,
            run
          );
        }
        run = runSellPerk(run, accion.hueco);
        break;
      }
      case "INICIAR_PARTIDO": {
        if (run.phase !== "PRE_MATCH") {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: INICIAR_PARTIDO requiere fase PRE_MATCH.`,
            i,
            run
          );
        }
        const kicked = kickoffMatchHeadless(run);
        run = kicked.readyRun;
        matchRng = kicked.matchRng;
        break;
      }
      case "ACTIVAR_INYECCION": {
        if (run.phase !== "IN_MATCH") {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: Inyecci\xF3n solo puede usarse en partido.`,
            i,
            run
          );
        }
        const beforeUsed = Boolean(run.matchState.inyeccionUsedThisMatch);
        run = runActivateInyeccion(run, accion.targetCardIds);
        if (beforeUsed || !run.matchState.inyeccionUsedThisMatch) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: activaci\xF3n ilegal de Inyecci\xF3n Milagrosa.`,
            i,
            run
          );
        }
        break;
      }
      case "ACTIVAR_SUERO": {
        if (run.phase !== "IN_MATCH") {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: Suero solo puede usarse en partido.`,
            i,
            run
          );
        }
        const beforeUsed = Boolean(run.matchState.sueroUsedThisMatch);
        run = runActivateSuero(run, accion.targetCardId);
        if (beforeUsed || !run.matchState.sueroUsedThisMatch) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: activaci\xF3n ilegal de Suero Fisiol\xF3gico.`,
            i,
            run
          );
        }
        break;
      }
      case "ULTIMO_ALIENTO": {
        if (run.phase !== "IN_MATCH") {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: \xDAltimo Aliento solo v\xE1lido en partido.`,
            i,
            run
          );
        }
        run = runEmergencyLastBreath(run);
        break;
      }
      case "EJECUTAR_ATAQUE": {
        if (run.phase !== "IN_MATCH") {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: EJECUTAR_ATAQUE fuera de partido (${run.phase}).`,
            i,
            run
          );
        }
        const expectedIdx = run.matchState.history.length + 1;
        if (!Number.isInteger(accion.indiceAtaque) || accion.indiceAtaque !== expectedIdx) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: \xEDndice de ataque inconsistente (${accion.indiceAtaque} !== ${expectedIdx}).`,
            i,
            run
          );
        }
        if (!Array.isArray(accion.cardIds)) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: lista de cromos malformada.`,
            i,
            run
          );
        }
        const uniqueIds = new Set(accion.cardIds);
        if (uniqueIds.size !== accion.cardIds.length) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: cromos duplicados en una misma jugada.`,
            i,
            run
          );
        }
        const squadIds = new Set(run.squad.map((c) => c.id));
        const exhaustedIds = new Set(run.matchState.exhaustedCardIds ?? []);
        for (const cid of accion.cardIds) {
          if (!squadIds.has(cid)) {
            return buildInvalid(
              `Decisi\xF3n #${i + 1}: el cromo "${cid}" no pertenece al once titular.`,
              i,
              run
            );
          }
          if (exhaustedIds.has(cid)) {
            return buildInvalid(
              `Decisi\xF3n #${i + 1}: el cromo "${cid}" estaba agotado.`,
              i,
              run
            );
          }
        }
        run = runClearCardSelection(run);
        for (const cid of accion.cardIds) {
          run = runInsertCardAt(run, cid);
        }
        if (!run.matchState.pendingChance) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: selecci\xF3n de cromos insuficiente o inv\xE1lida para disparar.`,
            i,
            run
          );
        }
        if (accion.revulsivoSlot !== null) {
          if (!Number.isInteger(accion.revulsivoSlot) || accion.revulsivoSlot < 0 || accion.revulsivoSlot >= run.matchState.revulsivos.length) {
            return buildInvalid(
              `Decisi\xF3n #${i + 1}: \xEDndice de revulsivo inv\xE1lido (hueco ${String(accion.revulsivoSlot)}).`,
              i,
              run
            );
          }
          const rev = run.matchState.revulsivos[accion.revulsivoSlot];
          if (!rev || rev.used) {
            return buildInvalid(
              `Decisi\xF3n #${i + 1}: revulsivo inv\xE1lido o ya consumido (hueco ${accion.revulsivoSlot}).`,
              i,
              run
            );
          }
          run = runSelectRevulsivo(run, accion.revulsivoSlot);
        }
        run = runResolveDuel(run, matchRng);
        break;
      }
      case "AVANZAR_POST_PARTIDO": {
        if (run.phase !== "POST_MATCH") {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: AVANZAR_POST_PARTIDO inv\xE1lido en fase ${run.phase}.`,
            i,
            run
          );
        }
        run = proceedAfterPostMatch(run, runRng);
        if (run.phase === "PRE_MATCH") {
          const kicked = kickoffMatchHeadless(run);
          run = kicked.readyRun;
          matchRng = kicked.matchRng;
        }
        break;
      }
      case "ENTRAR_TIENDA_ASCENSO": {
        if (run.phase !== "PROMOTED") {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: ENTRAR_TIENDA_ASCENSO inv\xE1lido en fase ${run.phase}.`,
            i,
            run
          );
        }
        run = enterShopAfterPromotion(run, runRng);
        break;
      }
      case "REFRESCAR_TIENDA": {
        if (run.phase !== "SHOP" || !run.shop || run.shop.mutatorRules?.closed || run.shop.mutatorRules?.disableReroll || run.coins < run.shop.rerollCost) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: refresco de tienda inv\xE1lido o sin MON suficientes.`,
            i,
            run
          );
        }
        run = rerollShopInRun(run, runRng);
        break;
      }
      case "COMPRAR_CROMO_TIENDA": {
        if (run.phase !== "SHOP" || !run.shop) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: compra de cromo fuera de tienda.`,
            i,
            run
          );
        }
        const offer = run.shop.cards.find((c) => c.offerId === accion.offerId);
        const effectivePrice = offer ? getShopCardEffectivePrice(
          offer,
          run.perks.slice(0, run.maxPerkSlots)
        ) : 0;
        if (!offer || offer.sold || run.coins < effectivePrice) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: oferta de cromo inv\xE1lida, vendida o sin saldo.`,
            i,
            run
          );
        }
        if (!Number.isInteger(accion.replaceSquadIndex) || accion.replaceSquadIndex < 0 || accion.replaceSquadIndex >= run.squad.length) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: \xEDndice de sustituci\xF3n en once inv\xE1lido.`,
            i,
            run
          );
        }
        const draftedShopCard = applyDailyModifierToCard(
          { ...offer.card },
          run.dailyChallenge?.modifierId ?? null,
          run.mutatorOverride ?? null
        );
        if (!canReplaceSquadCardWithPosition(
          run.squad,
          accion.replaceSquadIndex,
          draftedShopCard.position
        )) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: solo se puede sustituir por un jugador de su misma posici\xF3n (${draftedShopCard.position}).`,
            i,
            run
          );
        }
        run = buyShopCardAndReplace(
          run,
          accion.offerId,
          accion.replaceSquadIndex
        );
        break;
      }
      case "COMPRAR_PERK_TIENDA": {
        if (run.phase !== "SHOP" || !run.shop) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: compra de perk fuera de tienda.`,
            i,
            run
          );
        }
        const perkOffer = run.shop.perks.find(
          (p) => p.offerId === accion.offerId
        );
        const validReplaceSlot = accion.replaceSlotIndex === null ? run.perks.length < run.maxPerkSlots : Number.isInteger(accion.replaceSlotIndex) && accion.replaceSlotIndex >= 0 && accion.replaceSlotIndex < run.maxPerkSlots;
        if (!perkOffer || perkOffer.sold || run.coins < perkOffer.price || !validReplaceSlot) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: compra de perk inv\xE1lida o sin saldo.`,
            i,
            run
          );
        }
        run = buyShopPerk(run, accion.offerId, accion.replaceSlotIndex);
        break;
      }
      case "COMPRAR_SOBRE": {
        if (run.phase !== "SHOP" || !run.shop || run.shop.mutatorRules?.closed || run.shop.mutatorRules?.disablePack || run.shop.packBought || run.coins < run.shop.packPrice) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: compra de sobre inv\xE1lida o sin saldo.`,
            i,
            run
          );
        }
        run = buyBoosterPackInRun(run, runRng);
        break;
      }
      case "ELEGIR_CROMO_SOBRE": {
        if (!run.activePack || !Number.isInteger(accion.packCardIndex) || accion.packCardIndex < 0 || accion.packCardIndex >= run.activePack.cards.length || !run.activePack.cards[accion.packCardIndex] || !Number.isInteger(accion.replaceSquadIndex) || accion.replaceSquadIndex < 0 || accion.replaceSquadIndex >= run.squad.length) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: selecci\xF3n de cromo de sobre inv\xE1lida.`,
            i,
            run
          );
        }
        const chosenPackCard = run.activePack.cards[accion.packCardIndex];
        const draftedPackCard = applyDailyModifierToCard(
          { ...chosenPackCard },
          run.dailyChallenge?.modifierId ?? null,
          run.mutatorOverride ?? null
        );
        if (!canReplaceSquadCardWithPosition(
          run.squad,
          accion.replaceSquadIndex,
          draftedPackCard.position
        )) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: solo se puede sustituir un cromo del sobre por otro de su misma posici\xF3n (${draftedPackCard.position}).`,
            i,
            run
          );
        }
        run = pickCardFromBoosterPack(
          run,
          accion.packCardIndex,
          accion.replaceSquadIndex
        );
        if (run.phase === "PRE_MATCH") {
          const kicked = kickoffMatchHeadless(run);
          run = kicked.readyRun;
          matchRng = kicked.matchRng;
        }
        break;
      }
      case "DESCARTAR_SOBRE": {
        if (!run.activePack) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: no hay sobre activo para descartar.`,
            i,
            run
          );
        }
        run = dismissBoosterPack(run);
        if (run.phase === "PRE_MATCH") {
          const kicked = kickoffMatchHeadless(run);
          run = kicked.readyRun;
          matchRng = kicked.matchRng;
        }
        break;
      }
      case "REPONER_REVULSIVO": {
        if (!Number.isInteger(accion.slotIndex) || accion.slotIndex < 0 || accion.slotIndex >= run.revulsivos.length) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: \xEDndice de revulsivo inv\xE1lido.`,
            i,
            run
          );
        }
        const rev = run.revulsivos[accion.slotIndex];
        const restockCost = applyMutatorShopPrice(
          REVULSIVO_RESTOCK_COST,
          run.shop?.mutatorRules
        );
        if (run.phase !== "SHOP" || !run.shop || run.shop.mutatorRules?.closed || run.shop.mutatorRules?.disableRevulsivos || !rev || !rev.used || run.coins < restockCost) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: reposici\xF3n de revulsivo inv\xE1lida.`,
            i,
            run
          );
        }
        run = restockRevulsivoInShop(run, accion.slotIndex);
        break;
      }
      case "ENTRENAR_CROMO": {
        if (!Number.isInteger(accion.squadIndex) || accion.squadIndex < 0 || accion.squadIndex >= run.squad.length) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: \xEDndice de cromo inv\xE1lido para entrenar.`,
            i,
            run
          );
        }
        const card = run.squad[accion.squadIndex];
        if (run.phase !== "SHOP" || !run.shop || run.shop.mutatorRules?.closed || run.shop.mutatorRules?.disableTraining || run.shop.trainingUsed || !card || card.attributes.calidad >= 99 || run.coins < getCardLevelUpCost(card, run.shop.mutatorRules)) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: entrenamiento de cromo inv\xE1lido.`,
            i,
            run
          );
        }
        run = levelUpCardInShop(run, accion.squadIndex);
        break;
      }
      case "SALTAR_TIENDA": {
        if (run.phase !== "SHOP" || !canSkipShop(run.shop)) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: no se puede saltar la tienda en fase ${run.phase} o tras realizar compras.`,
            i,
            run
          );
        }
        if (accion.rewardType !== "FREE_PACK" && accion.rewardType !== "BONUS_COINS" && accion.rewardType !== "FOIL_UPGRADE") {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: recompensa al saltar tienda inv\xE1lida (${String(accion.rewardType)}).`,
            i,
            run
          );
        }
        if (accion.foilTargetSquadIndex !== void 0 && (!Number.isInteger(accion.foilTargetSquadIndex) || accion.foilTargetSquadIndex < 0 || accion.foilTargetSquadIndex >= run.squad.length)) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: \xEDndice de cromo para mejora FOIL inv\xE1lido.`,
            i,
            run
          );
        }
        run = applySkipShopReward(
          run,
          accion.rewardType,
          runRng,
          accion.foilTargetSquadIndex
        );
        if (run.phase === "PRE_MATCH") {
          const kicked = kickoffMatchHeadless(run);
          run = kicked.readyRun;
          matchRng = kicked.matchRng;
        }
        break;
      }
      case "SIGUIENTE_PARTIDO": {
        if (run.phase !== "SHOP") {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: SIGUIENTE_PARTIDO inv\xE1lido en fase ${run.phase}.`,
            i,
            run
          );
        }
        run = advanceFromShopToNextMatch(run);
        const kicked = kickoffMatchHeadless(run);
        run = kicked.readyRun;
        matchRng = kicked.matchRng;
        break;
      }
      case "ABANDONAR_RUN": {
        if (run.phase === "GAME_OVER" || run.matchesWon < 1) {
          return buildInvalid(
            `Decisi\xF3n #${i + 1}: ABANDONAR_RUN requiere >= 1 partido ganado y run activa.`,
            i,
            run
          );
        }
        run = abandonRunToGameOver(run);
        break;
      }
      default:
        return buildInvalid(`Acci\xF3n desconocida en decisi\xF3n #${i + 1}.`, i, run);
    }
  }
  const resumenVerificado = summarizeRun(run);
  if (payload.resumenCliente) {
    const cli = payload.resumenCliente;
    if (cli.partidosGanados !== resumenVerificado.partidosGanados || cli.divisionesSuperadas !== resumenVerificado.divisionesSuperadas || cli.golesTotales !== resumenVerificado.golesTotales || cli.faseFinal !== resumenVerificado.faseFinal || Math.abs(cli.peligroAcumulado - resumenVerificado.peligroAcumulado) > 0.05) {
      return buildInvalid(
        `Discrepancia detectada entre el cliente y la simulaci\xF3n determinista (Cliente: ${cli.partidosGanados}V/${cli.peligroAcumulado}P vs Motor: ${resumenVerificado.partidosGanados}V/${resumenVerificado.peligroAcumulado}P).`,
        decisiones.length,
        run
      );
    }
  }
  const digestInput = JSON.stringify({
    versionContenido,
    versionReglas,
    semilla,
    esRetoDiario,
    valida: true,
    decisiones,
    resumenVerificado
  });
  return {
    valida: true,
    motivoInvalidez: null,
    hashCriptografico: sha256Hex(digestInput),
    versionContenido,
    versionReglas,
    semilla,
    esRetoDiario,
    decisionesValidadas: decisiones.length,
    resumenVerificado,
    finalRunState: run
  };
}
var DAILY_SERVER_MAX_DECISIONS = 5e3;
function verifyDailyRunServer(payload, serverNow) {
  const ctx = resolveDailyContextForServerDate(serverNow);
  const fail = (errorCode, message, verification2 = null) => ({
    ok: false,
    errorCode,
    message,
    dateKey: ctx.dateKey,
    catalogVersion: ctx.catalogVersion,
    modifierId: ctx.modifierId,
    verification: verification2
  });
  const semilla = (payload?.semilla ?? "").toString().trim().toUpperCase();
  if (!semilla.startsWith("DAILY-")) {
    return fail("DAILY_SEED_INVALID", "La semilla no corresponde a un reto diario.");
  }
  const seedDate = parseDateKeyFromDailySeed(semilla);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(seedDate)) {
    return fail("DAILY_SEED_INVALID", `Fecha de semilla malformada (${seedDate}).`);
  }
  if (seedDate < ctx.dateKey) {
    return fail(
      "DAILY_DATE_EXPIRED",
      `El reto del ${seedDate} ha caducado (hoy es ${ctx.dateKey} UTC).`
    );
  }
  if (seedDate > ctx.dateKey) {
    return fail(
      "DAILY_DATE_INVALID",
      `La semilla (${seedDate}) es posterior a la fecha del servidor (${ctx.dateKey}).`
    );
  }
  const versionReglas = payload.versionReglas;
  if (versionReglas !== RULES_VERSION) {
    return fail(
      "RULES_VERSION_MISMATCH",
      `Versi\xF3n de reglas incompatible (${String(versionReglas)} !== ${RULES_VERSION}).`
    );
  }
  const versionContenido = payload.versionContenido;
  if (versionContenido !== CONTENT_VERSION) {
    return fail(
      "CONTENT_VERSION_MISMATCH",
      `Versi\xF3n de contenido incompatible (${String(versionContenido)} !== ${CONTENT_VERSION}).`
    );
  }
  if (payload.versionCatalogo !== ctx.catalogVersion) {
    return fail(
      "CATALOG_VERSION_MISMATCH",
      `Versi\xF3n de cat\xE1logo incompatible (${String(payload.versionCatalogo)} !== ${ctx.catalogVersion}).`
    );
  }
  if (payload.modificadorId !== void 0 && payload.modificadorId !== null && payload.modificadorId !== ctx.modifierId) {
    return fail(
      "MUTATOR_MISMATCH",
      `El mutador declarado (${payload.modificadorId}) no coincide con el del d\xEDa (${ctx.modifierId}).`
    );
  }
  if (!Array.isArray(payload.decisiones) || payload.decisiones.length === 0) {
    return fail("DECISIONS_MISSING", "El registro de decisiones est\xE1 vac\xEDo.");
  }
  if (payload.decisiones.length > DAILY_SERVER_MAX_DECISIONS) {
    return fail(
      "DECISIONS_TOO_MANY",
      `Demasiadas decisiones (${payload.decisiones.length} > ${DAILY_SERVER_MAX_DECISIONS}).`
    );
  }
  const verification = verifyRun({
    versionContenido: CONTENT_VERSION,
    versionReglas: RULES_VERSION,
    semilla: ctx.dailySeed,
    esRetoDiario: true,
    decisiones: payload.decisiones,
    resumenCliente: payload.resumenCliente
  });
  if (!verification.valida) {
    return fail(
      "REPLAY_INVALID",
      verification.motivoInvalidez ?? "La re-simulaci\xF3n determinista fall\xF3.",
      verification
    );
  }
  if (verification.resumenVerificado.faseFinal !== "GAME_OVER") {
    return fail(
      "REPLAY_INVALID",
      `La run del Reto Diario debe finalizar en GAME_OVER (fase final: ${verification.resumenVerificado.faseFinal}).`,
      verification
    );
  }
  const finalMeta = verification.finalRunState?.dailyChallenge;
  if (!finalMeta || finalMeta.modifierId !== ctx.modifierId || finalMeta.catalogVersion !== ctx.catalogVersion) {
    return fail(
      "MUTATOR_MISMATCH",
      "La run rejugada no usa el mutador/cat\xE1logo derivado de la fecha del servidor.",
      verification
    );
  }
  return {
    ok: true,
    errorCode: null,
    message: null,
    dateKey: ctx.dateKey,
    catalogVersion: ctx.catalogVersion,
    modifierId: ctx.modifierId,
    verification
  };
}
var CAREER_SERVER_MAX_DECISIONS = 5e3;
var CAREER_SEED_REGEX = /^RUN-[A-Za-z0-9_-]{4,64}$/;
function verifyCareerRunServer(payload) {
  const semilla = (payload?.semilla ?? "").toString().trim();
  const fail = (errorCode, message, verification2 = null) => ({
    ok: false,
    errorCode,
    message,
    semilla,
    verification: verification2
  });
  if (!semilla || semilla.toUpperCase().startsWith("DAILY-") || !CAREER_SEED_REGEX.test(semilla)) {
    return fail(
      "CAREER_SEED_INVALID",
      "La semilla no corresponde a una run de Carrera v\xE1lida (formato RUN-*)."
    );
  }
  const versionReglas = payload.versionReglas;
  if (versionReglas !== RULES_VERSION) {
    return fail(
      "RULES_VERSION_MISMATCH",
      `Versi\xF3n de reglas incompatible (${String(versionReglas)} !== ${RULES_VERSION}).`
    );
  }
  const versionContenido = payload.versionContenido;
  if (versionContenido !== CONTENT_VERSION) {
    return fail(
      "CONTENT_VERSION_MISMATCH",
      `Versi\xF3n de contenido incompatible (${String(versionContenido)} !== ${CONTENT_VERSION}).`
    );
  }
  if (!Array.isArray(payload.decisiones) || payload.decisiones.length === 0) {
    return fail("DECISIONS_MISSING", "El registro de decisiones est\xE1 vac\xEDo.");
  }
  if (payload.decisiones.length > CAREER_SERVER_MAX_DECISIONS) {
    return fail(
      "DECISIONS_TOO_MANY",
      `Demasiadas decisiones (${payload.decisiones.length} > ${CAREER_SERVER_MAX_DECISIONS}).`
    );
  }
  const verification = verifyRun({
    versionContenido: CONTENT_VERSION,
    versionReglas: RULES_VERSION,
    semilla,
    esRetoDiario: false,
    decisiones: payload.decisiones,
    resumenCliente: payload.resumenCliente
  });
  if (!verification.valida) {
    return fail(
      "REPLAY_INVALID",
      verification.motivoInvalidez ?? "La re-simulaci\xF3n determinista fall\xF3.",
      verification
    );
  }
  const finalPhase = verification.resumenVerificado.faseFinal;
  const finalDivision = verification.finalRunState?.division ?? 0;
  const isAllowedFinalPhase = finalPhase === "GAME_OVER" || finalPhase === "PROMOTED" && finalDivision >= 4;
  if (!isAllowedFinalPhase) {
    return fail(
      "REPLAY_INVALID",
      `La run de Carrera debe finalizar en GAME_OVER o PROMOTED (divisi\xF3n >= 4); fase final: ${finalPhase} (D${finalDivision}).`,
      verification
    );
  }
  return {
    ok: true,
    errorCode: null,
    message: null,
    semilla,
    verification
  };
}

// ../../dev/shm/roguefut_work/RogueFut/src/core/rivalThemes.ts
var MAIN_MENU_MUSIC_THEME = {
  id: "menu",
  rootMidi: 48,
  // C3
  scaleIntervals: [0, 2, 4, 7, 9, 11],
  tempoBpm: 78,
  bassWave: "sine",
  arpWave: "triangle",
  leadWave: "sine",
  filterCutoffHz: 950,
  chordProgression: [0, 4, 2, 3],
  bassPattern: [0, -1, -1, -1, -1, -1, 2, -1, 0, -1, -1, -1, -1, -1, -1, -1],
  arpPattern: [0, -1, 2, -1, -1, 4, -1, -1, 2, -1, -1, 3, -1, 4, -1, -1],
  arpPatternB: [0, -1, -1, 4, -1, 2, -1, 5, -1, -1, 4, -1, 2, -1, -1, -1],
  leadPatternB: [4, -1, -1, -1, -1, 5, -1, 4, -1, -1, 2, -1, -1, -1, -1, -1],
  percPattern: [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0],
  percGain: 0.08,
  swing: 0.08
};
var THEMES_BY_ARCHETYPE = {
  FIRE: {
    archetype: "FIRE",
    elementLabel: "Fuego Volc\xE1nico",
    primaryColor: "#ef4444",
    secondaryColor: "#f97316",
    accentColor: "#fde047",
    glowColor: "rgba(239, 68, 68, 0.55)",
    netColor: "#ef4444",
    netSecondaryColor: "#fb923c",
    postStopTop: "#fecaca",
    postStopMid: "#ef4444",
    postStopBottom: "#7f1d1d",
    postStroke: "#fb923c",
    gaugeTrackGradient: "linear-gradient(90deg, #991b1b 0%, #ef4444 55%, #f97316 100%)",
    arenaBgGradient: "linear-gradient(180deg, #240909 0%, #1b1712 52%, #072916 100%)",
    spotlightColor: "rgba(239, 68, 68, 0.22)",
    jerseyPattern: "stripes",
    shortsColor: "#450a0a",
    socksPrimary: "#dc2626",
    socksStripe: "#fb923c",
    musicTheme: {
      id: "archetype:FIRE",
      rootMidi: 40,
      // E2
      scaleIntervals: [0, 1, 4, 5, 7, 8, 10],
      // Frigia dominante
      tempoBpm: 104,
      bassWave: "triangle",
      arpWave: "triangle",
      leadWave: "sine",
      filterCutoffHz: 1350,
      chordProgression: [0, 1, 0, 4],
      bassPattern: [0, -1, -1, -1, 0, -1, 4, -1, 0, -1, -1, -1, 3, -1, -1, -1],
      arpPattern: [0, -1, 2, -1, 4, -1, -1, 2, 0, -1, 4, -1, -1, 5, 4, -1],
      arpPatternB: [2, -1, 4, -1, -1, 5, 4, -1, 2, -1, 1, -1, 4, -1, -1, -1],
      leadPatternB: [4, -1, -1, -1, 5, -1, 4, -1, -1, -1, 2, -1, 1, -1, -1, -1],
      percPattern: [1, 0, 2, 0, 4, 0, 0, 2, 1, 0, 2, 0, 4, 0, 2, 0],
      percGain: 0.42,
      swing: 0.06
    }
  },
  LIGHTNING: {
    archetype: "LIGHTNING",
    elementLabel: "Rayo El\xE9ctrico",
    primaryColor: "#facc15",
    secondaryColor: "#00f0ff",
    accentColor: "#fef9c3",
    glowColor: "rgba(250, 204, 21, 0.55)",
    netColor: "#facc15",
    netSecondaryColor: "#00f0ff",
    postStopTop: "#fef9c3",
    postStopMid: "#facc15",
    postStopBottom: "#0369a1",
    postStroke: "#00f0ff",
    gaugeTrackGradient: "linear-gradient(90deg, #ca8a04 0%, #facc15 55%, #00f0ff 100%)",
    arenaBgGradient: "linear-gradient(180deg, #071929 0%, #122126 52%, #062616 100%)",
    spotlightColor: "rgba(250, 204, 21, 0.2)",
    jerseyPattern: "sash",
    shortsColor: "#0c4a6e",
    socksPrimary: "#eab308",
    socksStripe: "#00f0ff",
    musicTheme: {
      id: "archetype:LIGHTNING",
      rootMidi: 45,
      // A2
      scaleIntervals: [0, 2, 3, 5, 7, 9, 10],
      // Dórica
      tempoBpm: 108,
      bassWave: "triangle",
      arpWave: "sine",
      leadWave: "triangle",
      filterCutoffHz: 1600,
      chordProgression: [0, 3, 5, 4],
      bassPattern: [0, -1, -1, 0, -1, -1, 4, -1, 0, -1, -1, -1, 2, -1, -1, -1],
      arpPattern: [0, -1, 2, 4, -1, 6, -1, 4, 2, -1, 4, -1, 5, -1, -1, -1],
      arpPatternB: [4, -1, 2, -1, 6, -1, 4, 5, -1, 2, -1, 4, 3, -1, -1, -1],
      leadPatternB: [6, -1, -1, -1, 4, -1, -1, 5, -1, -1, 4, -1, 2, -1, -1, -1],
      percPattern: [1, 0, 2, 0, 4, 0, 2, 0, 1, 0, 2, 0, 4, 0, 2, 0],
      percGain: 0.4,
      swing: 0.09
    }
  },
  MUD: {
    archetype: "MUD",
    elementLabel: "Barrizal Extremo",
    primaryColor: "#d97706",
    secondaryColor: "#78350f",
    accentColor: "#a3e635",
    glowColor: "rgba(217, 119, 6, 0.5)",
    netColor: "#d97706",
    netSecondaryColor: "#84cc16",
    postStopTop: "#a16207",
    postStopMid: "#78350f",
    postStopBottom: "#451a03",
    postStroke: "#d97706",
    gaugeTrackGradient: "linear-gradient(90deg, #451a03 0%, #b45309 55%, #84cc16 100%)",
    arenaBgGradient: "linear-gradient(180deg, #1d1208 0%, #1e1911 55%, #082414 100%)",
    spotlightColor: "rgba(217, 119, 6, 0.2)",
    jerseyPattern: "hoops",
    shortsColor: "#292524",
    socksPrimary: "#78350f",
    socksStripe: "#a3e635",
    musicTheme: {
      id: "archetype:MUD",
      rootMidi: 38,
      // D2
      scaleIntervals: [0, 2, 3, 5, 7, 8, 10],
      // Menor oscura
      tempoBpm: 92,
      bassWave: "sine",
      arpWave: "triangle",
      leadWave: "sine",
      filterCutoffHz: 850,
      chordProgression: [0, 5, 3, 2],
      bassPattern: [0, -1, -1, -1, -1, -1, 4, -1, 0, -1, -1, -1, 2, -1, -1, -1],
      arpPattern: [0, -1, -1, 2, 4, -1, -1, -1, 2, -1, 4, -1, -1, 3, -1, -1],
      arpPatternB: [0, -1, 4, -1, -1, 2, -1, 5, -1, -1, 4, -1, 2, -1, -1, -1],
      leadPatternB: [4, -1, -1, -1, -1, 3, -1, -1, 2, -1, -1, -1, 0, -1, -1, -1],
      percPattern: [1, 0, 0, 2, 4, 0, 0, 0, 1, 0, 2, 0, 4, 0, 0, 0],
      percGain: 0.38,
      swing: 0.11
    }
  },
  GOLD: {
    archetype: "GOLD",
    elementLabel: "Oro Imperial",
    primaryColor: "#fde047",
    secondaryColor: "#7e22ce",
    accentColor: "#ffffff",
    glowColor: "rgba(253, 224, 71, 0.6)",
    netColor: "#fde047",
    netSecondaryColor: "#c084fc",
    postStopTop: "#ffffff",
    postStopMid: "#facc15",
    postStopBottom: "#854d0e",
    postStroke: "#fef08a",
    gaugeTrackGradient: "linear-gradient(90deg, #7e22ce 0%, #eab308 55%, #fef08a 100%)",
    arenaBgGradient: "linear-gradient(180deg, #1e0b2e 0%, #1f190b 52%, #072616 100%)",
    spotlightColor: "rgba(253, 224, 71, 0.22)",
    jerseyPattern: "sash",
    shortsColor: "#3b0764",
    socksPrimary: "#eab308",
    socksStripe: "#a855f7",
    musicTheme: {
      id: "archetype:GOLD",
      rootMidi: 43,
      // G2
      scaleIntervals: [0, 2, 3, 5, 7, 8, 11],
      // Menor armónica
      tempoBpm: 98,
      bassWave: "triangle",
      arpWave: "triangle",
      leadWave: "sine",
      filterCutoffHz: 1450,
      chordProgression: [0, 5, 3, 4],
      bassPattern: [0, -1, -1, -1, 4, -1, -1, -1, 0, -1, -1, 2, -1, -1, -1, -1],
      arpPattern: [0, -1, 2, -1, 4, -1, 6, -1, -1, 4, 2, -1, 5, -1, -1, -1],
      arpPatternB: [2, -1, 4, -1, 6, -1, -1, 4, 5, -1, 4, -1, 2, -1, -1, -1],
      leadPatternB: [6, -1, -1, -1, -1, 4, -1, 5, -1, -1, -1, 4, 2, -1, -1, -1],
      percPattern: [1, 0, 2, 0, 4, 0, 0, 2, 1, 0, 2, 0, 4, 0, 2, 0],
      percGain: 0.36,
      swing: 0.1
    }
  },
  OCEAN: {
    archetype: "OCEAN",
    elementLabel: "Marea Azul",
    primaryColor: "#0ea5e9",
    secondaryColor: "#00f0ff",
    accentColor: "#e0f2fe",
    glowColor: "rgba(14, 165, 233, 0.55)",
    netColor: "#00f0ff",
    netSecondaryColor: "#3b82f6",
    postStopTop: "#e0f2fe",
    postStopMid: "#0ea5e9",
    postStopBottom: "#1e3a8a",
    postStroke: "#00f0ff",
    gaugeTrackGradient: "linear-gradient(90deg, #1d4ed8 0%, #0ea5e9 55%, #00f0ff 100%)",
    arenaBgGradient: "linear-gradient(180deg, #071936 0%, #072433 52%, #062819 100%)",
    spotlightColor: "rgba(0, 240, 255, 0.2)",
    jerseyPattern: "halves",
    shortsColor: "#172554",
    socksPrimary: "#0284c7",
    socksStripe: "#00f0ff",
    musicTheme: {
      id: "archetype:OCEAN",
      rootMidi: 41,
      // F2
      scaleIntervals: [0, 2, 3, 5, 7, 8, 10],
      // Menor natural
      tempoBpm: 96,
      bassWave: "sine",
      arpWave: "sine",
      leadWave: "triangle",
      filterCutoffHz: 1100,
      chordProgression: [0, 2, 5, 4],
      bassPattern: [0, -1, -1, -1, -1, -1, 4, -1, 0, -1, -1, -1, -1, -1, 2, -1],
      arpPattern: [0, -1, 2, -1, 4, -1, -1, 5, -1, 4, -1, 2, -1, 4, -1, -1],
      arpPatternB: [2, -1, 4, -1, 5, -1, -1, 4, 2, -1, -1, 4, 5, -1, -1, -1],
      leadPatternB: [4, -1, -1, 5, -1, -1, 4, -1, -1, -1, 2, -1, 4, -1, -1, -1],
      percPattern: [1, 0, 0, 2, 0, 0, 2, 0, 1, 0, 0, 2, 4, 0, 0, 0],
      percGain: 0.3,
      swing: 0.08
    }
  },
  WALL: {
    archetype: "WALL",
    elementLabel: "Muralla de Acero",
    primaryColor: "#94a3b8",
    secondaryColor: "#34d399",
    accentColor: "#f8fafc",
    glowColor: "rgba(52, 211, 153, 0.45)",
    netColor: "#94a3b8",
    netSecondaryColor: "#34d399",
    postStopTop: "#f1f5f9",
    postStopMid: "#64748b",
    postStopBottom: "#1e293b",
    postStroke: "#34d399",
    gaugeTrackGradient: "linear-gradient(90deg, #334155 0%, #64748b 45%, #34d399 100%)",
    arenaBgGradient: "linear-gradient(180deg, #0f172a 0%, #172326 52%, #062616 100%)",
    spotlightColor: "rgba(148, 163, 184, 0.2)",
    jerseyPattern: "armored",
    shortsColor: "#0f172a",
    socksPrimary: "#475569",
    socksStripe: "#34d399",
    musicTheme: {
      id: "archetype:WALL",
      rootMidi: 36,
      // C2
      scaleIntervals: [0, 1, 3, 5, 7, 8, 10],
      // Frigia
      tempoBpm: 94,
      bassWave: "triangle",
      arpWave: "sawtooth",
      leadWave: "triangle",
      filterCutoffHz: 920,
      chordProgression: [0, 0, 5, 1],
      bassPattern: [0, -1, -1, -1, 0, -1, -1, -1, 4, -1, -1, -1, 1, -1, -1, -1],
      arpPattern: [0, -1, -1, 4, -1, 1, -1, -1, 4, -1, -1, 3, -1, 1, -1, -1],
      arpPatternB: [0, -1, 4, -1, -1, 5, -1, 4, -1, 1, -1, -1, 4, -1, -1, -1],
      leadPatternB: [4, -1, -1, -1, 5, -1, -1, -1, 4, -1, -1, 1, -1, -1, -1, -1],
      percPattern: [1, 0, 2, 0, 4, 0, 2, 0, 1, 0, 2, 0, 4, 0, 0, 2],
      percGain: 0.42,
      swing: 0.05
    }
  }
};
function hashRivalName(name) {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i++) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}
function rotatePattern(pattern, shift) {
  const len = pattern.length;
  if (len === 0) return [];
  const offset = (shift % len + len) % len;
  return pattern.map((_, idx) => pattern[(idx + offset) % len]);
}
function computeInitials(name) {
  const words = name.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9\s]/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "RF";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}
function resolveRivalTheme(opponent) {
  const lower = opponent.rivalName.toLowerCase();
  let archetype = opponent.archetypeHint ?? null;
  if (!archetype) {
    if (lower.includes("barro") || opponent.bossModifier === "BARRO_FISICO_60" && opponent.division === 1) {
      archetype = "MUD";
    } else if (lower.includes("rayo") || lower.includes("centella") || lower.includes("trueno") || lower.includes("estelar")) {
      archetype = "LIGHTNING";
    } else if (lower.includes("petrod") || lower.includes("gal\xE1ct") || lower.includes("galact") || lower.includes("real") || lower.includes("dorado") || lower.includes("imperio") || lower.includes("oro")) {
      archetype = "GOLD";
    } else if (lower.includes("puerto") || lower.includes("mar") || lower.includes("comarcal") || lower.includes("azul") || lower.includes("atl\xE1ntico") || lower.includes("c\xF3smica") || lower.includes("cosmica")) {
      archetype = "OCEAN";
    } else if (lower.includes("sierra") || lower.includes("muralla") || lower.includes("acero") || lower.includes("hierro") || lower.includes("tit\xE1n")) {
      archetype = "WALL";
    } else if (lower.includes("chabisque") || lower.includes("r\xE9gimen") || lower.includes("regimen") || lower.includes("furia") || lower.includes("roja") || lower.includes("fuego") || lower.includes("diablo")) {
      archetype = "FIRE";
    }
  }
  if (!archetype) {
    const cycle = [
      "FIRE",
      "LIGHTNING",
      "MUD",
      "OCEAN",
      "WALL",
      "GOLD"
    ];
    const idx = (opponent.division * 3 + opponent.matchNumber) % cycle.length;
    archetype = cycle[idx];
  }
  const base = THEMES_BY_ARCHETYPE[archetype];
  const primaryColor = opponent.kitPrimary ?? base.primaryColor;
  const secondaryColor = opponent.kitSecondary ?? base.secondaryColor;
  const accentColor = opponent.kitAccent ?? base.accentColor;
  const normalizedName = opponent.rivalName.trim().toLowerCase();
  const hash = hashRivalName(normalizedName);
  const rootShift = (hash % 3 - 1) * 2;
  const tempoShift = ((hash >>> 3) % 3 - 1) * 2;
  const arpShift = (hash >>> 5) % 4 * 4;
  const isBoss = opponent.matchType === "jefe" || opponent.bossModifier !== "NONE";
  const baseMusic = base.musicTheme;
  const resolvedTempo = Math.min(
    116,
    baseMusic.tempoBpm + tempoShift + (isBoss ? 5 : 0)
  );
  const resolvedCutoff = Math.min(
    1750,
    baseMusic.filterCutoffHz + (isBoss ? 100 : 0)
  );
  return {
    ...base,
    primaryColor,
    secondaryColor,
    accentColor,
    netColor: primaryColor,
    netSecondaryColor: secondaryColor,
    postStopMid: primaryColor,
    postStopBottom: secondaryColor,
    postStroke: accentColor,
    jerseyPattern: opponent.jerseyPattern ?? base.jerseyPattern,
    socksPrimary: primaryColor,
    socksStripe: accentColor,
    initials: computeInitials(opponent.rivalName),
    musicTheme: {
      ...baseMusic,
      id: `rival:${archetype}:${normalizedName}:${isBoss ? "boss" : "std"}`,
      rootMidi: baseMusic.rootMidi + rootShift,
      tempoBpm: resolvedTempo,
      filterCutoffHz: resolvedCutoff,
      arpPattern: rotatePattern(baseMusic.arpPattern, arpShift),
      arpPatternB: rotatePattern(baseMusic.arpPatternB, arpShift)
    }
  };
}

// ../../dev/shm/roguefut_work/RogueFut/src/core/generator/namesData.ts
var FIRST_NAMES_EXTENDED = [
  "Mateo",
  "Lucas",
  "Iker",
  "Thiago",
  "Enzo",
  "Gorka",
  "Brahim",
  "Facundo",
  "Lautaro",
  "Declan",
  "Fede",
  "Darwin",
  "Rodrigo",
  "Ronald",
  "Maxi",
  "Antoine",
  "Kylian",
  "Virgil",
  "Frenkie",
  "Luka",
  "Marco",
  "Gianluca",
  "Takefusa",
  "Ritsu",
  "Achraf",
  "Hakim",
  "Sofyan",
  "Diogo",
  "Gon\xE7alo",
  "R\xFAben",
  "Camilo",
  "Duv\xE1n",
  "Sebasti\xE1n",
  "Nahuel",
  "Franco",
  "Leandro",
  "Jes\xFAs",
  "Pablo",
  "Alexis",
  "Vin\xEDcius",
  "Rodrygo",
  "Endrick",
  "Gavi",
  "Pedri",
  "Ferran",
  "Dani",
  "Ansu",
  "Mikel",
  "Oihan",
  "\xC1lex",
  "Jon",
  "Unai",
  "Jo\xE3o",
  "Rafael",
  "Renato",
  "Nuno",
  "Vitinha",
  "Willian",
  "Reece",
  "Trent",
  "Bukayo",
  "Jude",
  "Cole",
  "Phil",
  "Harry",
  "Sandro",
  "Niccol\xF2",
  "Davide",
  "Bastian",
  "Florian",
  "Julian",
  "Th\xE9o",
  "Jules",
  "Aur\xE9lien",
  "Nico",
  "Santi",
  "Hugo",
  "Bruno",
  "Kike",
  "Leo"
];
var LAST_NAMES_EXTENDED = [
  "Navarro",
  "Vald\xE9s",
  "M\xE9ndez",
  "Pizarro",
  "Ben\xEDtez",
  "Barreto",
  "Oyarzabal",
  "Larsson",
  "Kovacic",
  "Modric",
  "Gvardiol",
  "Musiala",
  "Bellingham",
  "Saka",
  "Foden",
  "Palmer",
  "Gallagher",
  "Rice",
  "Alexander-Arnold",
  "Trippier",
  "Dias",
  "Stones",
  "Walker",
  "Raya",
  "Flekken",
  "Cancelo",
  "Neves",
  "Carvalho",
  "Trincao",
  "Horta",
  "Conceicao",
  "Doku",
  "De Bruyne",
  "Haaland",
  "Salah",
  "Nunez",
  "Mac Allister",
  "Szoboszlai",
  "Jota",
  "Gravenberch",
  "Van Dijk",
  "Alisson",
  "Gomez",
  "Konate",
  "Robertson",
  "Tsimikas",
  "Branthwaite",
  "Mykolenko",
  "Lindstrom",
  "Calvert-Lewin",
  "Barkley",
  "Tarkowski",
  "Silva",
  "Santos",
  "Barbosa",
  "Teixeira",
  "Oliveira",
  "Costa",
  "Moura",
  "Ribeiro",
  "Morel",
  "Laurent",
  "Dupont",
  "Mercier",
  "Fofana",
  "Conti",
  "Bellini",
  "Moretti",
  "Ferrari",
  "Lombardi",
  "Weber",
  "Keller",
  "Hoffmann",
  "Bauer",
  "Brandt",
  "Zapata",
  "Ospina",
  "Murillo",
  "Valverde",
  "Gim\xE9nez",
  "Hakimi",
  "Ziyech",
  "Amrabat",
  "Bounou",
  "Kubo",
  "Mitoma",
  "Doan",
  "Endo",
  "Rojas",
  "Quiroga",
  "Peralta",
  "Linares",
  "Acu\xF1a",
  "Vega",
  "Soler",
  "Ibarra",
  "Cano",
  "Aranda",
  "Vidal",
  "Morales"
];
var CLUB_PREFIXES = [
  "Atl\xE9tico",
  "Real",
  "Sporting",
  "Dinamo",
  "Deportivo",
  "CF",
  "Rayo",
  "Uni\xF3n",
  "Club",
  "Racing",
  "Olimpia",
  "Victoria",
  "Estrella",
  "Hierro",
  "Balompi\xE9",
  "Inter",
  "Polideportivo",
  "Alianza"
];
var CLUB_MONIKERS = [
  "del Acero",
  "Minero",
  "Portuario",
  "de la Ribera",
  "Vulcano",
  "Bohemios",
  "del Valle",
  "del Pinar",
  "San Lorenzo",
  "Albero",
  "del Dique",
  "Ol\xEDmpico",
  "del Norte",
  "del Sur",
  "de los Andes",
  "del Mar",
  "Caldera",
  "Industrial",
  "Gal\xE1ctico",
  "Imperial",
  "El\xE9ctrico",
  "del Hierro",
  "de la Cantera",
  "del Asfalto",
  "del Rel\xE1mpago",
  "de la Costa",
  "de la Sierra",
  "Centenario"
];
var CLUB_COLOR_PALETTES = [
  {
    name: "Crimson / White",
    primary: "#dc2626",
    secondary: "#ffffff",
    accent: "#facc15",
    goalpostColor: "#ffffff"
  },
  {
    name: "Navy / Gold",
    primary: "#1e3a8a",
    secondary: "#facc15",
    accent: "#38bdf8",
    goalpostColor: "#facc15"
  },
  {
    name: "Emerald / Black",
    primary: "#059669",
    secondary: "#09090b",
    accent: "#34d399",
    goalpostColor: "#34d399"
  },
  {
    name: "Amber / Navy",
    primary: "#f59e0b",
    secondary: "#0f172a",
    accent: "#60a5fa",
    goalpostColor: "#f59e0b"
  },
  {
    name: "Purple / White",
    primary: "#7c3aed",
    secondary: "#ffffff",
    accent: "#f472b6",
    goalpostColor: "#ffffff"
  },
  {
    name: "Cyan / Slate",
    primary: "#06b6d4",
    secondary: "#1e293b",
    accent: "#fde047",
    goalpostColor: "#00f0ff"
  },
  {
    name: "Scarlet / Black",
    primary: "#991b1b",
    secondary: "#09090b",
    accent: "#fbbf24",
    goalpostColor: "#fbbf24"
  },
  {
    name: "Sky Blue / White",
    primary: "#0284c7",
    secondary: "#ffffff",
    accent: "#fef08a",
    goalpostColor: "#ffffff"
  },
  {
    name: "Forest Green / Gold",
    primary: "#14532d",
    secondary: "#eab308",
    accent: "#86efac",
    goalpostColor: "#eab308"
  },
  {
    name: "Deep Indigo / Neon Coral",
    primary: "#312e81",
    secondary: "#fb7185",
    accent: "#a5f3fc",
    goalpostColor: "#fb7185"
  },
  {
    name: "Rust Orange / Charcoal",
    primary: "#c2410c",
    secondary: "#18181b",
    accent: "#fdba74",
    goalpostColor: "#ffffff"
  },
  {
    name: "Royal Violet / Bright Amber",
    primary: "#581c87",
    secondary: "#fbbf24",
    accent: "#ffffff",
    goalpostColor: "#fbbf24"
  }
];
var POSITION_TRAITS = {
  POR: [
    "Guante de Hierro",
    "Reflejos Felinos",
    "Muro Bajo Palos",
    "Voz de Mando",
    "Saque en Largo",
    "Cerrojo Imbatible"
  ],
  DEF: [
    "Salida Lavolpiana",
    "Barrida Limpia",
    "Juego A\xE9reo",
    "Cobertura Total",
    "Central Mariscal",
    "Anticipaci\xF3n Pura",
    "Cierre a Destiempo",
    "Pared Blindada"
  ],
  MED: [
    "Visi\xF3n de T\xFAnel",
    "Pared El\xE9ctrica",
    "Motor Inagotable",
    "Pase Filtrado",
    "Br\xFAjula T\xE1ctica",
    "Control Orientado",
    "Llegada de Segunda L\xEDnea",
    "Pivote Organizador"
  ],
  DEL: [
    "Disparo a la Escuadra",
    "Vaselina Letal",
    "Instinto de \xC1rea",
    "Ca\xF1onero",
    "Desmarque Fantasma",
    "Sangre Fr\xEDa",
    "Remate de Tijera",
    "Olfato de Gol"
  ]
};

// ../../dev/shm/roguefut_work/RogueFut/src/core/generator/procedural.ts
function generateClubIdentity(seed) {
  const rng = new RogueFutRng(String(seed)).stream("partido");
  const prefix = rng.pick(CLUB_PREFIXES);
  const moniker = rng.pick(CLUB_MONIKERS);
  const palette = rng.pick(CLUB_COLOR_PALETTES);
  const shapes = [
    "shield",
    "circle",
    "diamond",
    "banner"
  ];
  const crestShape = rng.pick(shapes);
  const name = `${prefix} ${moniker}`;
  const words = name.split(" ").filter(Boolean);
  let shortName = words.map((w) => w[0].toUpperCase()).join("").slice(0, 3);
  if (shortName.length < 2) {
    shortName = name.slice(0, 3).toUpperCase();
  }
  return {
    name,
    shortName,
    prefix,
    moniker,
    palette,
    stadiumGoalpostColor: palette.goalpostColor,
    crestShape
  };
}
function pickProceduralPlayerName(rngStream) {
  const firstName = rngStream.pick(FIRST_NAMES_EXTENDED);
  const lastName = rngStream.pick(LAST_NAMES_EXTENDED);
  return {
    fullName: `${firstName} ${lastName}`,
    firstName,
    lastName
  };
}
function generateProceduralPlayer(seed, position, index = 1) {
  const rng = new RogueFutRng(String(seed)).stream("partido");
  const { fullName } = pickProceduralPlayerName(rng);
  const calidadRange = position === "DEL" ? [29, 38] : position === "MED" ? [26, 35] : position === "POR" ? [22, 29] : [21, 30];
  const fisicoRange = position === "DEF" ? [68, 86] : position === "DEL" ? [64, 82] : position === "POR" ? [62, 79] : [55, 78];
  const mentalidadRange = [60, 85];
  const roll = rng.next();
  let edition = "NORMAL";
  if (roll >= 0.96) edition = "MALDITO";
  else if (roll >= 0.9) edition = "HOLOGRAFICO";
  else if (roll >= 0.8) edition = "FOIL";
  else if (roll >= 0.65) edition = "CANTERANO";
  const traitsList = POSITION_TRAITS[position] ?? POSITION_TRAITS.MED;
  const trait = rng.pick(traitsList);
  const tagsList = ["Canterano", "Veterano", "Crack", "Muro", "Tanque"];
  const nonCanteranoNonVeterano = ["Crack", "Muro", "Tanque"];
  let tags;
  if (edition === "CANTERANO") {
    if (rng.next() < 0.6) {
      const tag2 = rng.pick(nonCanteranoNonVeterano);
      tags = ["Canterano", tag2];
    } else {
      const tag1 = rng.pick(nonCanteranoNonVeterano);
      const tag2 = rng.pick(nonCanteranoNonVeterano);
      tags = tag1 === tag2 ? [tag1] : [tag1, tag2];
    }
  } else {
    const tag1 = rng.pick(tagsList);
    const compatible = tagsList.filter(
      (t) => !(tag1 === "Canterano" && t === "Veterano") && !(tag1 === "Veterano" && t === "Canterano")
    );
    const tag2 = rng.pick(compatible);
    tags = tag1 === tag2 ? [tag1] : [tag1, tag2];
  }
  return {
    id: `proc-${position.toLowerCase()}-${index}-${Math.floor(rng.next() * 1e5)}`,
    name: fullName,
    position,
    attributes: {
      calidad: rng.nextInt(calidadRange[0], calidadRange[1]),
      fisico: rng.nextInt(fisicoRange[0], fisicoRange[1]),
      mentalidad: rng.nextInt(mentalidadRange[0], mentalidadRange[1])
    },
    edition,
    tags,
    matchesPlayed: 0,
    trait
  };
}
var STARTER_POSITIONS = [
  "POR",
  "DEF",
  "DEF",
  "DEF",
  "DEF",
  "MED",
  "MED",
  "MED",
  "MED",
  "DEL",
  "DEL"
];
function generateProceduralSquad(seed) {
  const usedNames = /* @__PURE__ */ new Set();
  const rng = new RogueFutRng(String(seed));
  return STARTER_POSITIONS.map((pos, idx) => {
    let card = generateProceduralPlayer(`${seed}-P${idx + 1}`, pos, idx + 1);
    let guard = 0;
    while (usedNames.has(card.name) && guard < 10) {
      guard++;
      card = generateProceduralPlayer(`${seed}-P${idx + 1}-R${guard}`, pos, idx + 1);
    }
    usedNames.add(card.name);
    return card;
  });
}
export {
  ATTRIBUTE_RULES,
  B0,
  BASE_REROLL_COST,
  BOOSTER_PACK_BONUS_RARITY_WEIGHTS_BY_DIVISION,
  BOOSTER_PACK_COST,
  BOSS_FACTOR_BY_DIVISION,
  BOSS_GOALS_REDUCTION,
  BOSS_MIN_GOALS,
  CANTERANO_MATCH_WIN_GROWTH,
  CARD_EDITION_RULES,
  CARD_POSITION_WEIGHTS,
  CARD_RARITY_PRICE,
  CAREER_SERVER_MAX_DECISIONS,
  CLUB_COLOR_PALETTES,
  CLUB_MONIKERS,
  CLUB_PREFIXES,
  COMBO_SOFTCAP_K,
  CONTENT_VERSION,
  DAILY_SERVER_MAX_DECISIONS,
  DEFAULT_STARTER_FORMATION,
  DIVISIONS,
  FACTOR_TIPO,
  FIRST_NAMES_EXTENDED,
  FORMATIONS,
  FORMATION_352_MULT_PER_MED,
  FORMATION_433_CHIPS_PER_DEL,
  FORMATION_442_BALANCED_MULT,
  FORMATION_532_CHIPS_PER_DEF,
  FORMATION_STARTER_COUNTS,
  GROWTH_FACTOR_G,
  INTERNATIONAL_PLAYER_POOLS,
  LAST_BREATH_REVIVE_COUNT,
  LAST_NAMES_EXTENDED,
  MAIN_MENU_MUSIC_THEME,
  MALDITO_BAR_MULTIPLIER,
  MIN_RIVAL_BAR_FLOOR_RATIO,
  Mulberry32Stream,
  PALO_WEAR_RIVAL_BARRA_PCT,
  PERK_BALANCE,
  PERK_CATALOG,
  PERK_CATALOG_STATS,
  PERK_DISCOVERY_STORAGE_KEY,
  PERK_DISCOVERY_STORAGE_VERSION,
  PERK_RARITY_PRICE,
  PLAYBOOK_COMBO_RULES,
  POSITION_ROLE_RULES,
  POSITION_TRAITS,
  REGULAR_CHANCES,
  REVULSIVO_RESTOCK_COST,
  RNG_STREAMS,
  RULES_VERSION,
  RogueFutRng,
  SHOP_CARD_SLOT1_RARITY_WEIGHTS_BY_DIVISION,
  SHOP_CARD_SLOT2_RARITY_WEIGHTS_BY_DIVISION,
  SHOP_PERK_OFFERS_COUNT,
  SHOP_PERK_RARITY_WEIGHTS_D1,
  SHOP_PERK_RARITY_WEIGHTS_D2_PLUS,
  SKIP_SHOP_BONUS_COINS,
  SQUAD_SIZE,
  STARTER_FORMATION_OPTIONS,
  SYNERGY_TAG_ORDER,
  SYNERGY_TAG_RULES,
  TRAITS_BY_POSITION,
  abandonRunToGameOver,
  activateInyeccionMilagrosa,
  activateSueroFisiologico,
  advanceFromShopToNextMatch,
  applyCanteranoMatchGrowth,
  applyComboSoftCap,
  applyInfiniteSoftCap,
  applyMutatorShopPrice,
  applySkipShopReward,
  buyBoosterPackInRun,
  buyShopCardAndReplace,
  buyShopPerk,
  calculateChance,
  canChooseStarterFormation,
  canReplaceSquadCardWithPosition,
  canSkipShop,
  canUseEmergencyLastBreath,
  chooseStarterFormation,
  chooseStarterPerk,
  clampAttribute,
  clearActiveHandSelection,
  clearDiscoveredPerks,
  computeBarraRival,
  computePeligro,
  computePostMatchRewards,
  computeSoftCapThreshold,
  createDailyRun,
  createDefaultPerks,
  createDefaultRevulsivos,
  createDefaultSquad,
  createInitialRun,
  createMatchState,
  createProceduralStartingSquad,
  createRandomRunSeed,
  createStartingRevulsivos,
  deriveStreamSeed,
  dismissBoosterPack,
  emergencyLastBreathRevive,
  enterShopAfterPromotion,
  evaluateMutatorCardFilter,
  evaluatePerksLeftToRight,
  evaluatePokerCombos,
  evaluateSynergies,
  evaluateTacticalSequence,
  extractFromCircularQueue,
  extractPlayerSurnames,
  findFalso9CardId,
  generateBoosterPack,
  generateClubIdentity,
  generateNextChance,
  generateProceduralCard,
  generateProceduralPlayer,
  generateProceduralSquad,
  generateShopState,
  generateSkipShopChoices,
  generateStarterPerkChoices,
  getAvailableSquadCount,
  getBoosterPackBonusRarityWeights,
  getCardLevelUpCost,
  getDailyFormationForSeed,
  getDivisionInfo,
  getEligibleSquadIndicesForPosition,
  getFormationStarterPositions,
  getInfiniteSeason,
  getLiveTotalRunGoals,
  getLocalizedFormationText,
  getLocalizedPerkText,
  getMatchFactor,
  getMatchesInDivision,
  getMaxCardsAllowedForAttack,
  getMinCardsRequiredForAttack,
  getOpponentMeta,
  getPerkArchetype,
  getPerkDiscoveryStats,
  getPerkPurchasePrice,
  getPerkSellPrice,
  getScaledPerkValue,
  getShopCardEffectivePrice,
  getShopCardRarityWeights,
  getShopPerkRarityWeights,
  getUsableAvailableSquadCount,
  hasFiveThreeTwoBonus,
  hasFourFourTwoBalancedBonus,
  hashSeed,
  insertActiveHandCardAt,
  isCardBlockedByBossModifier,
  isRareOrSuperiorOrFoilCard,
  isRevulsivoBlockedByBoss,
  isStrictPitchProgression,
  levelUpCardInShop,
  loadDiscoveredPerkIds,
  markPerksDiscovered,
  normalizePlayerName,
  pickCardFromBoosterPack,
  pickProceduralPlayerName,
  proceedAfterPostMatch,
  recalculatePendingChance,
  removeActiveHandCard,
  reorderPerksInMatch,
  rerollShopInRun,
  resolveDuel,
  resolvePendingDuel,
  resolveRivalTheme,
  restockRevulsivoInShop,
  restockRevulsivoSlot,
  rollBaseChainLength,
  rollBoosterPackBonusRarity,
  rollCardEdition,
  rollCardPosition,
  rollGolesRival,
  rollShopCardRarity,
  rollShopPerkRarity,
  round2,
  runActivateInyeccion,
  runActivateSuero,
  runClearCardSelection,
  runEmergencyLastBreath,
  runGenerateNextChance,
  runInsertCardAt,
  runRemoveSelectedCard,
  runReorderPerks,
  runResolveDuel,
  runSelectRevulsivo,
  runSellPerk,
  runSwapSelectedCards,
  runToggleCardSelection,
  saveDiscoveredPerkIds,
  selectRevulsivoForPendingChance,
  sha256Hex,
  startRunMatch,
  swapActiveHandCards,
  syncPreMatchEdits,
  toggleActiveHandCard,
  verifyCareerRunServer,
  verifyDailyRunServer,
  verifyRun
};
