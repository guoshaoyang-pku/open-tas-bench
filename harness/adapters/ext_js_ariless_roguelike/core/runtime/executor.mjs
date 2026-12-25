import { createRng, pick } from './rng.mjs';
import { tickWithFaults, NO_FAULTS } from './faults.mjs';
import { assertValidGameState } from '../engine/invariants.mjs';
import { step9_deathResolution } from '../engine/turnPipeline.mjs';
import { addStatus, canAct } from '../engine/statuses.mjs';
import { applyDamage } from '../engine/resolution.mjs';
import { checkWerewolfTransform } from '../engine/heroes/werewolf.mjs';
import { playRighteousStrike, playStubbornRecovery, playDivineCharge } from '../engine/heroes/paladin.mjs';
import { playOpenTheWound, playBloodrite, playChaosBolt } from '../engine/heroes/bloodmage.mjs';
import { playSavageLunge, playPrimalFury, playPrimalDodge } from '../engine/heroes/berserker.mjs';
import { playLunarStrike, playPackSense, playStalk, playRend, playRampage, playRealityCrack } from '../engine/heroes/werewolf.mjs';
function hashState(state) {
    const str = JSON.stringify({
        hero: state.hero,
        enemies: state.enemies
    });
    let h = 0;
    for(let i = 0; i < str.length; i++){
        h = Math.imul(31, h) + str.charCodeAt(i) | 0;
    }
    return (h >>> 0).toString(16).slice(0, 6).padStart(6, '0');
}
export const ENEMY_INTENTS = {
    goblin: [
        {
            type: 'attack',
            value: 6
        },
        {
            type: 'attack',
            value: 6
        },
        {
            type: 'attack',
            value: 6
        }
    ],
    guardian: [
        {
            type: 'defend'
        },
        {
            type: 'stun'
        },
        {
            type: 'attack',
            value: 10
        }
    ],
    vampire: [
        {
            type: 'attack',
            value: 6,
            lifesteal: true
        },
        {
            type: 'bleed',
            value: 2
        },
        {
            type: 'attack',
            value: 12
        }
    ],
    necromancer: [
        {
            type: 'bleed',
            value: 3
        },
        {
            type: 'raise'
        },
        {
            type: 'empower',
            value: 3
        }
    ],
    skeleton: [
        {
            type: 'attack',
            value: 4
        }
    ]
};
const ENEMY_STATS = {
    goblin: {
        name: 'Goblin',
        hp: 20
    },
    guardian: {
        name: 'Guardian',
        hp: 35
    },
    vampire: {
        name: 'Vampire',
        hp: 30
    },
    necromancer: {
        name: 'Necromancer',
        hp: 25
    },
    skeleton: {
        name: 'Skeleton',
        hp: 8
    }
};
const SKELETON_INTENT = {
    type: 'attack',
    value: 4
};
export function resolveIntent(enemyType, turnIndex, state) {
    const intents = ENEMY_INTENTS[enemyType];
    const intent = intents[turnIndex % intents.length];
    if (intent.type === 'raise') {
        return hasRaisableCorpse(state) ? intent : {
            type: 'bleed',
            value: 3
        };
    }
    if (intent.type === 'empower') {
        return hasLivingSkeleton(state) ? intent : {
            type: 'bleed',
            value: 3
        };
    }
    return intent;
}
function hasRaisableCorpse(state) {
    return state.enemies.some((e)=>e.state === 'dead' && e.raisedOnce !== true);
}
function hasLivingSkeleton(state) {
    return state.enemies.some((e)=>e.enemyType === 'skeleton' && e.state !== 'dead');
}
const HERO_STATS = {
    paladin: {
        name: 'Paladin',
        hp: 30,
        hand: [
            'righteous_strike',
            'stubborn_recovery',
            'divine_charge'
        ]
    },
    bloodmage: {
        name: 'Blood Mage',
        hp: 25,
        hand: [
            'open_the_wound',
            'bloodrite',
            'chaos_bolt'
        ]
    },
    berserker: {
        name: 'Berserker',
        hp: 28,
        hand: [
            'savage_lunge',
            'primal_fury',
            'primal_dodge'
        ]
    },
    werewolf: {
        name: 'Werewolf',
        hp: 28,
        hand: [
            'lunar_strike',
            'pack_sense',
            'stalk'
        ]
    }
};
function makeInitialState(config) {
    const h = HERO_STATS[config.heroClass];
    const e = ENEMY_STATS[config.enemyType];
    return {
        seed: config.seed,
        turn: 1,
        hero: {
            id: 'hero',
            name: h.name,
            hp: h.hp,
            maxHp: h.hp,
            state: 'alive',
            statuses: [],
            row: 'front',
            heroClass: config.heroClass,
            formState: 'human',
            hand: [
                ...h.hand
            ],
            energy: 3,
            ...config.heroClass === 'paladin' ? {
                chargeStacks: 0
            } : {},
            ...config.heroClass === 'berserker' ? {
                rageStacks: 0
            } : {},
            ...config.heroClass === 'werewolf' ? {
                werewolfTurnsLeft: 0
            } : {}
        },
        enemies: makeEncounter(config.enemyType),
        isOver: false
    };
}
function makeEncounter(enemyType) {
    const spawn = (type, id)=>{
        const stats = ENEMY_STATS[type];
        return {
            id,
            name: stats.name,
            hp: stats.hp,
            maxHp: stats.hp,
            state: 'alive',
            statuses: [],
            row: 'front',
            enemyType: type,
            intent: ENEMY_INTENTS[type][0]
        };
    };
    if (enemyType === 'necromancer') {
        return [
            spawn('goblin', 'e0'),
            spawn('necromancer', 'e1')
        ];
    }
    return [
        spawn(enemyType, 'enemy')
    ];
}
const CARD_COSTS = {
    righteous_strike: 1,
    stubborn_recovery: 1,
    divine_charge: 1,
    open_the_wound: 1,
    bloodrite: 2,
    chaos_bolt: 1,
    savage_lunge: 1,
    primal_fury: 1,
    primal_dodge: 1,
    lunar_strike: 1,
    pack_sense: 1,
    stalk: 1,
    rend: 1,
    rampage: 2,
    reality_crack: 1
};
function resolveAndCheckWin(s, faults = {}) {
    if (s.isOver) return s;
    if (!faults.ignoreDeathDoor) {
        s = {
            ...s,
            enemies: s.enemies.map((e)=>e.state === 'death_door' ? {
                    ...e,
                    state: 'dead'
                } : e)
        };
    }
    if (s.enemies.every((e)=>e.state === 'dead')) {
        return {
            ...s,
            isOver: true,
            winner: 'hero'
        };
    }
    if (s.hero.state === 'dead') {
        return {
            ...s,
            isOver: true,
            winner: 'enemies'
        };
    }
    return s;
}
function checkWin(s, f = {}) {
    return resolveAndCheckWin(s, f);
}
function dispatchCard(state, cardId, targetId, rng) {
    const enemyId = state.enemies[0]?.id ?? 'enemy';
    switch(cardId){
        case 'righteous_strike':
            return playRighteousStrike(state, targetId || enemyId);
        case 'stubborn_recovery':
            return playStubbornRecovery(state);
        case 'divine_charge':
            return playDivineCharge(state);
        case 'open_the_wound':
            return playOpenTheWound(state, targetId || enemyId);
        case 'bloodrite':
            return playBloodrite(state, targetId || enemyId);
        case 'chaos_bolt':
            {
                const living = state.enemies.filter((e)=>e.state !== 'dead');
                const target = living.length > 0 ? pick(rng, living) : state.enemies[0];
                return playChaosBolt(state, target.id);
            }
        case 'savage_lunge':
            return playSavageLunge(state, targetId || enemyId);
        case 'primal_fury':
            return playPrimalFury(state, targetId || enemyId);
        case 'primal_dodge':
            return playPrimalDodge(state);
        case 'lunar_strike':
            return playLunarStrike(state, targetId || enemyId);
        case 'pack_sense':
            return playPackSense(state, targetId || enemyId);
        case 'stalk':
            return playStalk(state, targetId || enemyId);
        case 'rend':
            return playRend(state, targetId || enemyId);
        case 'rampage':
            return playRampage(state);
        case 'reality_crack':
            return playRealityCrack(state);
        default:
            return state;
    }
}
export function executeIntent(state, intent, actorId) {
    const heroId = state.hero.id;
    const actor = actorId ?? state.enemies[0]?.id;
    switch(intent.type){
        case 'attack':
            {
                const heroBefore = state.hero.hp;
                const acting = state.enemies.find((e)=>e.id === actor);
                const bonus = acting?.empowered ?? 0;
                let s = applyDamage(state, heroId, intent.value + bonus);
                if (bonus > 0) {
                    s = {
                        ...s,
                        enemies: s.enemies.map((e)=>e.id === actor ? {
                                ...e,
                                empowered: 0
                            } : e)
                    };
                }
                if (intent.lifesteal) {
                    const actualDmg = heroBefore - s.hero.hp;
                    if (actualDmg > 0) {
                        s = {
                            ...s,
                            enemies: s.enemies.map((e)=>e.id === actor ? {
                                    ...e,
                                    hp: Math.min(e.maxHp, e.hp + Math.min(actualDmg, e.maxHp - e.hp))
                                } : e)
                        };
                    }
                }
                return s;
            }
        case 'bleed':
            return addStatus(state, heroId, {
                name: 'bleed',
                stacks: intent.value
            });
        case 'defend':
            return addStatus(state, actor, {
                name: 'defend',
                stacks: 8
            });
        case 'stun':
            return addStatus(state, heroId, {
                name: 'stun',
                stacks: 1
            });
        case 'raise':
            {
                const corpse = state.enemies.find((e)=>e.state === 'dead' && e.raisedOnce !== true);
                if (!corpse) return state;
                const raisedSoFar = state.enemies.filter((e)=>e.enemyType === 'skeleton').length;
                const skeleton = {
                    id: `skeleton-${raisedSoFar + 1}`,
                    name: ENEMY_STATS.skeleton.name,
                    hp: ENEMY_STATS.skeleton.hp,
                    maxHp: ENEMY_STATS.skeleton.hp,
                    state: 'alive',
                    statuses: [],
                    row: 'front',
                    enemyType: 'skeleton',
                    intent: SKELETON_INTENT
                };
                return {
                    ...state,
                    enemies: [
                        ...state.enemies.map((e)=>e.id === corpse.id ? {
                                ...e,
                                raisedOnce: true
                            } : e),
                        skeleton
                    ]
                };
            }
        case 'empower':
            {
                const skeleton = state.enemies.find((e)=>e.enemyType === 'skeleton' && e.state !== 'dead');
                if (!skeleton) return state;
                return {
                    ...state,
                    enemies: state.enemies.map((e)=>e.id === skeleton.id ? {
                            ...e,
                            empowered: (e.empowered ?? 0) + intent.value
                        } : e)
                };
            }
        default:
            return state;
    }
}
export function createGame(config) {
    const rng = createRng(config.seed);
    const faults = config.faults ?? NO_FAULTS;
    let state = makeInitialState(config);
    let intentIndex = 0;
    const log = {
        seed: config.seed,
        heroClass: config.heroClass,
        enemyType: config.enemyType,
        faults: {
            bleedOffByOne: !!faults.bleedOffByOne,
            ignoreStun: !!faults.ignoreStun
        },
        events: [],
        snapshots: [],
        outcome: 'in_progress'
    };
    let turnEvents = [];
    function record(type, pre, post, extra) {
        const ev = {
            type,
            turn: state.turn,
            preStateHash: hashState(pre),
            postStateHash: hashState(post),
            ...extra
        };
        log.events.push(ev);
        turnEvents.push(ev);
    }
    function recordSnapshot(s) {
        const snap = {
            turn: s.turn,
            hero: {
                id: s.hero.id,
                name: s.hero.name,
                hp: s.hero.hp,
                maxHp: s.hero.maxHp,
                state: s.hero.state,
                statuses: s.hero.statuses.map((st)=>({
                        name: st.name,
                        stacks: st.stacks
                    })),
                formState: s.hero.formState
            },
            enemies: s.enemies.map((e)=>({
                    id: e.id,
                    name: e.name,
                    hp: e.hp,
                    maxHp: e.maxHp,
                    state: e.state,
                    statuses: e.statuses.map((st)=>({
                            name: st.name,
                            stacks: st.stacks
                        }))
                })),
            events: [
                ...turnEvents
            ],
            hashValid: turnEvents.every((ev)=>ev.preStateHash !== '000000' && ev.postStateHash !== '000000')
        };
        log.snapshots.push(snap);
        turnEvents = [];
    }
    function applyStartOfTurnPassives() {
        if (config.heroClass !== 'werewolf') return;
        const pre = state;
        state = checkWerewolfTransform(state);
        if (hashState(pre) !== hashState(state)) {
            record('transform', pre, state);
            if (state.hero.formState === 'werewolf') {
                state = {
                    ...state,
                    hero: {
                        ...state.hero,
                        hand: [
                            'rend',
                            'rampage',
                            'reality_crack'
                        ]
                    }
                };
            } else {
                state = {
                    ...state,
                    hero: {
                        ...state.hero,
                        hand: HERO_STATS.werewolf.hand.slice()
                    }
                };
            }
        }
    }
    return {
        playCard (cardId, targetId = '') {
            if (state.isOver) return state;
            if (!canAct(state.hero)) return state;
            const cost = CARD_COSTS[cardId];
            if (cost === undefined) return state;
            if (state.hero.energy < cost) return state;
            const pre = state;
            state = {
                ...state,
                hero: {
                    ...state.hero,
                    energy: state.hero.energy - cost
                }
            };
            let rngValue;
            let dispatchRng = rng;
            if (cardId === 'chaos_bolt') {
                rngValue = rng();
                dispatchRng = ()=>rngValue;
            }
            state = dispatchCard(state, cardId, targetId, dispatchRng);
            state = resolveAndCheckWin(state, faults);
            assertValidGameState(state);
            record('play_card', pre, state, {
                cardId,
                targetId: targetId || undefined,
                rngValue
            });
            if (state.isOver) log.outcome = state.winner === 'hero' ? 'hero_wins' : 'hero_loses';
            return state;
        },
        endTurn () {
            if (state.isOver) return state;
            const turnEndPre = state;
            {
                const pre = state;
                state = tickWithFaults(state, state.hero.id, faults);
                record('status_tick', pre, state, {
                    targetId: 'hero'
                });
                if (state.isOver) {
                    log.outcome = 'hero_loses';
                    record('turn_end', turnEndPre, state);
                    recordSnapshot(state);
                    record('game_over', state, state);
                    return state;
                }
            }
            {
                const actingIds = state.enemies.filter((e)=>e.state !== 'dead').map((e)=>e.id);
                for (const actorId of actingIds){
                    const enemy = state.enemies.find((e)=>e.id === actorId);
                    if (!enemy || enemy.state === 'dead' || state.isOver) continue;
                    const intent = enemy.enemyType === 'skeleton' ? enemy.intent : resolveIntent(enemy.enemyType, intentIndex, state);
                    const pre = state;
                    state = executeIntent(state, intent, actorId);
                    state = checkWin(state, faults);
                    record('enemy_action', pre, state, {
                        targetId: 'hero'
                    });
                    if (state.isOver) {
                        log.outcome = 'hero_loses';
                        record('turn_end', turnEndPre, state);
                        recordSnapshot(state);
                        record('game_over', state, state);
                        return state;
                    }
                }
            }
            {
                const pre = state;
                state = tickWithFaults(state, state.enemies[0]?.id ?? 'enemy', faults);
                state = checkWin(state, faults);
                record('status_tick', pre, state, {
                    targetId: 'enemy'
                });
                if (state.isOver) {
                    log.outcome = 'hero_wins';
                    record('turn_end', turnEndPre, state);
                    recordSnapshot(state);
                    record('game_over', state, state);
                    return state;
                }
            }
            {
                const pre = state;
                state = step9_deathResolution(state);
                if (hashState(pre) !== hashState(state)) record('death_resolution', pre, state);
            }
            intentIndex = (intentIndex + 1) % ENEMY_INTENTS[config.enemyType].length;
            state = {
                ...state,
                turn: state.turn + 1,
                hero: {
                    ...state.hero,
                    energy: 3
                },
                enemies: state.enemies.map((e)=>e.enemyType === 'skeleton' ? e : {
                        ...e,
                        intent: resolveIntent(e.enemyType, intentIndex, state)
                    })
            };
            applyStartOfTurnPassives();
            assertValidGameState(state);
            record('turn_end', turnEndPre, state);
            recordSnapshot(state);
            if (state.isOver) {
                log.outcome = state.winner === 'hero' ? 'hero_wins' : 'hero_loses';
                record('game_over', state, state);
            }
            return state;
        },
        getState () {
            return state;
        },
        getLog () {
            return {
                ...log,
                events: [
                    ...log.events
                ]
            };
        }
    };
}
