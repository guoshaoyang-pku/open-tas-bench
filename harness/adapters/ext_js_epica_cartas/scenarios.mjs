// Deterministic duel/deck scenarios for AruberutoKun/EPICA-CARTAS-ENGINE (MIT, commit 815b428811)

const c = (id, cost, atk, res, keywords = [], effects = []) => ({
  id, type: 'creature', cost, atk, res, keywords, effects,
})
const s = (id, cost, effects, extra = {}) => ({
  id, type: 'spell', subtype: 'inmediato', cost, keywords: [], effects, ...extra,
})
const eq = (id, cost, effects) => ({
  id, type: 'item', subtype: 'equipo', cost, keywords: [], effects,
})
const react = (id, cost, effects) => ({
  id, type: 'reaction', cost, keywords: [], effects,
})
const rel = (id, effects) => ({
  id, type: 'relic', keywords: [], effects,
})

function repeat(defs, counts) {
  const out = []
  for (const [k, n] of Object.entries(counts)) {
    for (let i = 0; i < n; i++) out.push(structuredClone(defs[k]))
  }
  return out
}

const CARDS = {
  // Core creatures
  escudero: c('escudero', 1, 1, 3, ['Guardia']),
  explorador: c('explorador', 1, 2, 2, ['Asalto']),
  centinela: c('centinela', 2, 2, 4, ['Guardia', { name: 'Escudo', value: 1 }]),
  lancero: c('lancero', 2, 3, 2, ['Furia']),
  arquero: c('arquero', 2, 2, 3, ['A distancia']),
  batidor: c('batidor', 2, 2, 2, ['Sigilo']),
  alcon: c('alcon', 2, 2, 2, ['Volador', 'Asalto']),
  muralla: c('muralla', 3, 1, 7, ['Guardia', { name: 'Escudo', value: 2 }]),
  campeon: c('campeon', 3, 4, 4, ['Arrollar']),
  vibora: c('vibora', 3, 2, 3, ['Sigilo', { name: 'Veneno', value: 2 }]),
  grifo: c('grifo', 3, 3, 3, ['Volador']),
  ballestero: c('ballestero', 3, 3, 4, ['A distancia']),
  paladin: c('paladin', 4, 3, 6, ['Guardia', { name: 'Escudo', value: 2 }], [
    { trigger: 'alEntrar', action: 'curar', target: 'héroePropio', value: 2 },
  ]),
  berserker: c('berserker', 4, 5, 4, ['Furia', 'Arrollar']),
  titan: c('titan', 5, 6, 6, ['Arrollar', { name: 'Escudo', value: 2 }]),
  coloso: c('coloso', 5, 4, 8, ['Guardia', { name: 'Escudo', value: 3 }]),
  asaltante: c('asaltante', 2, 3, 2, ['Asalto']),
  acechador: c('acechador', 3, 3, 2, ['Sigilo', 'Asalto']),
  sabio: c('sabio', 2, 1, 3, [], [{ trigger: 'alEntrar', action: 'robar', target: 'héroePropio', value: 1 }]),
  piromante: c('piromante', 3, 2, 3, [], [{ trigger: 'alEntrar', action: 'daño', target: 'unaRival', value: 2 }]),
  hechicero: c('hechicero', 4, 3, 4, [], [{ trigger: 'alEntrar', action: 'daño', target: 'todasRivales', value: 1 }]),
  // Spells
  chispa: s('chispa', 1, [{ trigger: 'alJugar', action: 'daño', target: 'unaRival', value: 2 }]),
  saeta: s('saeta', 2, [{ trigger: 'alJugar', action: 'daño', target: 'unaRival', value: 3 }]),
  descarga: s('descarga', 3, [{ trigger: 'alJugar', action: 'daño', target: 'unaRival', value: 5 }]),
  tormenta: s('tormenta', 3, [{ trigger: 'alJugar', action: 'daño', target: 'todasRivales', value: 2 }]),
  empuje: s('empuje', 1, [{ trigger: 'alJugar', action: 'modificarATQ', target: 'unaAliada', value: 2, duration: 'finTurno' }]),
  respiro: s('respiro', 1, [{ trigger: 'alJugar', action: 'curar', target: 'héroePropio', value: 4 }]),
  baluarte: s('baluarte', 2, [{ trigger: 'alJugar', action: 'darEscudo', target: 'todasAliadas', value: 2 }]),
  vision: s('vision', 1, [{ trigger: 'alJugar', action: 'robar', target: 'héroePropio', value: 2 }]),
  flujo: s('flujo', 1, [{ trigger: 'alJugar', action: 'ganarÉter', target: 'héroePropio', value: 2 }]),
  canal: s('canal', 2, [{ trigger: 'alJugar', action: 'subirLímite', target: 'héroePropio', value: 1 }], { agotar: true }),
  ponzona: s('ponzona', 2, [{ trigger: 'alJugar', action: 'envenenar', target: 'unaRival', value: 2 }]),
  eco: s('eco', 2, [{ trigger: 'alJugar', action: 'descubrir', target: 'héroePropio', value: 3 }]),
  // Equipment & reactions
  espada: eq('espada', 2, [{ trigger: 'mientrasActiva', action: 'modificarATQ', target: 'portadora', value: 2 }]),
  egida: eq('egida', 1, [{ trigger: 'alEntrar', action: 'darEscudo', target: 'portadora', value: 2 }]),
  trampa: react('trampa', 2, [{ trigger: 'ataqueRival', action: 'daño', target: 'atacante', value: 3 }]),
  venenoTrap: react('venenoTrap', 2, [{ trigger: 'ataqueRival', action: 'envenenar', target: 'atacante', value: 2 }]),
  // Relics
  amuletoLuz: rel("amuletoLuz", [{ trigger: 'inicioPropio', action: 'curar', target: 'héroePropio', value: 1 }]),
  coronaGuerra: rel("coronaGuerra", [{ trigger: 'mientrasActiva', action: 'modificarATQ', target: 'todasAliadas', value: 1 }]),
  orbeEter: rel("orbeEter", [{ trigger: 'inicioPropio', action: 'robar', target: 'héroePropio', value: 1 }]),
}

export const SCENARIOS = [
  {
    id: 'mirror_tempo',
    title: 'Mirror Tempo Duel',
    description: 'Balanced midrange mirror matchup with Guard, Shield, Fury, Assault, and burn spells.',
    seed: 42,
    encuentro: {
      mazos: [
        repeat(CARDS, { escudero: 3, centinela: 3, lancero: 3, arquero: 2, campeon: 3, paladin: 2, chispa: 2, saeta: 2 }),
        repeat(CARDS, { escudero: 3, centinela: 3, lancero: 3, arquero: 2, campeon: 3, paladin: 2, chispa: 2, saeta: 2 }),
      ],
      pvJugador: 25, máximoJugador: 25, pvRival: 25,
      perfilIA: 'control',
      calibración: 6,
    },
    apertura: { inicia: 0 },
  },
  {
    id: 'aggro_vs_wall',
    title: 'Aggro vs Fortified Wall',
    description: 'High-tempo Assault/Fury/Overwhelm deck breaking through a Guard/Shield wall AI.',
    seed: 137,
    encuentro: {
      mazos: [
        repeat(CARDS, { explorador: 3, asaltante: 3, lancero: 3, campeon: 3, berserker: 2, chispa: 2, saeta: 2, empuje: 2 }),
        repeat(CARDS, { escudero: 3, centinela: 3, muralla: 3, paladin: 3, coloso: 2, respiro: 2, baluarte: 2, egida: 2 }),
      ],
      pvJugador: 22, máximoJugador: 22, pvRival: 26,
      perfilIA: 'muro',
      calibración: 6,
    },
    apertura: { inicia: 0 },
  },
  {
    id: 'shadow_ambush',
    title: 'Shadow & Poison Ambush',
    description: 'Stealth, Flying, Ranged, and Poison duel against the sombra trap profile.',
    seed: 256,
    encuentro: {
      mazos: [
        repeat(CARDS, { batidor: 3, alcon: 3, arquero: 3, vibora: 2, ballestero: 3, grifo: 2, ponzona: 2, saeta: 2 }),
        repeat(CARDS, { batidor: 3, vibora: 3, acechador: 3, alcon: 2, ballestero: 2, ponzona: 3, trampa: 2, venenoTrap: 2 }),
      ],
      pvJugador: 22, máximoJugador: 22, pvRival: 22,
      perfilIA: 'sombra',
      calibración: 6,
    },
    apertura: { inicia: 0 },
  },
  {
    id: 'boss_phased',
    title: 'Phased Boss Encounter',
    description: '32-HP boss with two ATK escalation phases and a War Crown relic vs player Light Amulet.',
    seed: 512,
    encuentro: {
      mazos: [
        repeat(CARDS, { centinela: 3, sabio: 2, piromante: 3, campeon: 2, paladin: 2, titan: 2, respiro: 2, saeta: 2, tormenta: 2 }),
        repeat(CARDS, { explorador: 2, lancero: 3, asaltante: 3, campeon: 3, berserker: 3, titan: 2, chispa: 2, descarga: 2 }),
      ],
      pvJugador: 24, máximoJugador: 24, pvRival: 32,
      reliquias: [CARDS.amuletoLuz],
      reliquiasRival: [CARDS.coronaGuerra],
      fasesJefe: [
        { hastaPV: 20, anuncio: 'Furia desatada', atqCriaturas: 1 },
        { hastaPV: 10, anuncio: 'Ira ancestral', atqCriaturas: 2 },
      ],
      perfilIA: 'agresivo',
      calibración: 6,
    },
    apertura: { inicia: 0 },
  },
  {
    id: 'relic_control',
    title: 'Ether & Relic Control',
    description: 'High-value ramp/draw duel with ether cap 7, replenishment threshold 1, and Discover/Exhaust spells.',
    seed: 777,
    encuentro: {
      mazos: [
        repeat(CARDS, { escudero: 2, sabio: 3, piromante: 2, ballestero: 2, hechicero: 2, titan: 2, flujo: 2, canal: 1, eco: 2, descarga: 2 }),
        repeat(CARDS, { centinela: 3, arquero: 2, piromante: 3, campeon: 2, paladin: 2, coloso: 2, vision: 2, tormenta: 2, espada: 2 }),
      ],
      pvJugador: 25, máximoJugador: 25, pvRival: 28,
      reliquias: [CARDS.orbeEter],
      perfilIA: 'control',
      calibración: 6,
      topeÉter: 7,
      umbralReposición: 1,
    },
    apertura: { inicia: 0 },
  },
  {
    id: 'siege_comeback',
    title: 'Low-HP Siege Comeback',
    description: 'Start at 14 HP vs a 24 HP aggressive opponent with War Crown; requires stabilization and lethal sequencing.',
    seed: 1024,
    encuentro: {
      mazos: [
        repeat(CARDS, { escudero: 3, centinela: 3, piromante: 2, paladin: 3, coloso: 2, respiro: 2, baluarte: 1, saeta: 2, tormenta: 2 }),
        repeat(CARDS, { explorador: 3, lancero: 3, asaltante: 3, campeon: 3, berserker: 2, chispa: 2, empuje: 2, espada: 2 }),
      ],
      pvJugador: 14, máximoJugador: 22, pvRival: 24,
      reliquiasRival: [CARDS.coronaGuerra],
      perfilIA: 'agresivo',
      calibración: 6,
    },
    apertura: { inicia: 0 },
  },
]
