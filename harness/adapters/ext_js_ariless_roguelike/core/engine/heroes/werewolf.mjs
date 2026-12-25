import { resolveAction } from '../actionResolution.mjs';
export const lunarStrike = {
    id: 'lunar_strike',
    heroClass: 'werewolf',
    name: 'Lunar Strike',
    energyCost: 1,
    axes: [
        'Tempo',
        'Pressure'
    ],
    rulesText: 'Deal 5 damage. If HP ≤ 50%, deal 8 instead.',
    narrativeLine: 'The moon sharpens every instinct.'
};
export const packSense = {
    id: 'pack_sense',
    heroClass: 'werewolf',
    name: 'Pack Sense',
    energyCost: 1,
    axes: [
        'Pressure',
        'Stability'
    ],
    rulesText: 'Apply vulnerable to target. Gain 2 defend.',
    narrativeLine: 'Weakness is a scent.'
};
export const stalk = {
    id: 'stalk',
    heroClass: 'werewolf',
    name: 'Stalk',
    energyCost: 1,
    axes: [
        'Stability',
        'Conversion'
    ],
    rulesText: 'Gain 5 defend. Apply 1 bleed to target.',
    narrativeLine: 'Patience is predatory.'
};
export const rend = {
    id: 'rend',
    heroClass: 'werewolf',
    name: 'Rend',
    energyCost: 1,
    axes: [
        'Pressure',
        'Tempo'
    ],
    rulesText: 'Deal 8 damage. Apply 2 bleed.',
    narrativeLine: 'The wound opens. It does not close.'
};
export const rampage = {
    id: 'rampage',
    heroClass: 'werewolf',
    name: 'Rampage',
    energyCost: 2,
    axes: [
        'Tempo',
        'Pressure'
    ],
    rulesText: 'Deal 4 damage to all enemies.',
    narrativeLine: 'Nothing escapes.'
};
export const realityCrack = {
    id: 'reality_crack',
    heroClass: 'werewolf',
    name: 'Reality Crack',
    energyCost: 1,
    axes: [
        'Pressure',
        'Conversion'
    ],
    rulesText: 'Apply vulnerable to all enemies.',
    narrativeLine: 'In wolf form, the world around you breaks.'
};
export const WEREWOLF_HUMAN_CARDS = [
    lunarStrike,
    packSense,
    stalk
];
export const WEREWOLF_WOLF_CARDS = [
    rend,
    rampage,
    realityCrack
];
export const WEREWOLF_CARDS = [
    ...WEREWOLF_HUMAN_CARDS,
    ...WEREWOLF_WOLF_CARDS
];
export function wolfDamage(hero, base) {
    const missing = hero.maxHp - hero.hp;
    return Math.floor(base * (1 + missing / hero.maxHp));
}
export function checkWerewolfTransform(state) {
    if (state.hero.heroClass !== 'werewolf') return state;
    const hero = state.hero;
    const hpPct = hero.maxHp > 0 ? hero.hp / hero.maxHp : 1;
    if (hero.formState === 'human') {
        if (hpPct <= 0.5 && hero.state !== 'dead') {
            return {
                ...state,
                hero: {
                    ...hero,
                    formState: 'werewolf',
                    werewolfTurnsLeft: 3
                }
            };
        }
        return state;
    }
    const newTurnsLeft = (hero.werewolfTurnsLeft ?? 0) - 1;
    if (newTurnsLeft <= 0 || hpPct > 0.5) {
        return {
            ...state,
            hero: {
                ...hero,
                formState: 'human',
                werewolfTurnsLeft: 0
            }
        };
    }
    return {
        ...state,
        hero: {
            ...hero,
            werewolfTurnsLeft: newTurnsLeft
        }
    };
}
export function playLunarStrike(state, targetId) {
    const hpPct = state.hero.maxHp > 0 ? state.hero.hp / state.hero.maxHp : 1;
    const amount = hpPct <= 0.5 ? 8 : 5;
    return resolveAction(state, {
        type: 'damage',
        sourceId: 'hero',
        targetId,
        amount
    });
}
export function playPackSense(state, targetId) {
    let s = resolveAction(state, {
        type: 'applyStatus',
        sourceId: 'hero',
        targetId,
        status: {
            name: 'vulnerable',
            stacks: 1
        }
    });
    s = resolveAction(s, {
        type: 'applyStatus',
        sourceId: 'hero',
        targetId: s.hero.id,
        status: {
            name: 'defend',
            stacks: 2
        }
    });
    return s;
}
export function playStalk(state, targetId) {
    let s = resolveAction(state, {
        type: 'applyStatus',
        sourceId: 'hero',
        targetId: state.hero.id,
        status: {
            name: 'defend',
            stacks: 5
        }
    });
    s = resolveAction(s, {
        type: 'applyStatus',
        sourceId: 'hero',
        targetId,
        status: {
            name: 'bleed',
            stacks: 1
        }
    });
    return s;
}
export function playRend(state, targetId) {
    const amount = wolfDamage(state.hero, 8);
    let s = resolveAction(state, {
        type: 'damage',
        sourceId: 'hero',
        targetId,
        amount
    });
    s = resolveAction(s, {
        type: 'applyStatus',
        sourceId: 'hero',
        targetId,
        status: {
            name: 'bleed',
            stacks: 2
        }
    });
    return s;
}
export function playRampage(state) {
    const amount = wolfDamage(state.hero, 4);
    return state.enemies.reduce((s, enemy)=>{
        if (enemy.state === 'dead') return s;
        return resolveAction(s, {
            type: 'damage',
            sourceId: 'hero',
            targetId: enemy.id,
            amount
        });
    }, state);
}
export function playRealityCrack(state) {
    return state.enemies.reduce((s, enemy)=>{
        if (enemy.state === 'dead') return s;
        return resolveAction(s, {
            type: 'applyStatus',
            sourceId: 'hero',
            targetId: enemy.id,
            status: {
                name: 'vulnerable',
                stacks: 1
            }
        });
    }, state);
}
