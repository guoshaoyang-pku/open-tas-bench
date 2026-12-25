import { resolveAction } from '../actionResolution.mjs';
export const savageLunge = {
    id: 'savage_lunge',
    heroClass: 'berserker',
    name: 'Savage Lunge',
    energyCost: 1,
    axes: [
        'Tempo',
        'Stability'
    ],
    rulesText: 'Deal 6 damage (×1.5 in Rage). Push target to back row.',
    narrativeLine: 'The world narrows to a single point of impact.'
};
export const primalFury = {
    id: 'primal_fury',
    heroClass: 'berserker',
    name: 'Primal Fury',
    energyCost: 1,
    axes: [
        'Conversion',
        'Tempo'
    ],
    rulesText: 'Deal 4 damage (×1.5 in Rage). Gain 1 rage stack.',
    narrativeLine: 'Every blow feeds the fire.'
};
export const primalDodge = {
    id: 'primal_dodge',
    heroClass: 'berserker',
    name: 'Primal Dodge',
    energyCost: 1,
    axes: [
        'Stability',
        'Conversion'
    ],
    rulesText: 'Gain 4 defend. In Rage, gain 1 energy.',
    narrativeLine: 'Pain sharpens reflex.'
};
export const BERSERKER_CARDS = [
    savageLunge,
    primalFury,
    primalDodge
];
export function isInRage(hero) {
    return hero.state !== 'dead' && hero.hp <= Math.floor(hero.maxHp * 0.25);
}
export function rageDamage(hero, base) {
    return isInRage(hero) ? Math.floor(base * 1.5) : base;
}
export function playSavageLunge(state, targetId) {
    const amount = rageDamage(state.hero, 6);
    let s = resolveAction(state, {
        type: 'damage',
        sourceId: 'hero',
        targetId,
        amount,
        rangeType: 'melee'
    });
    s = {
        ...s,
        enemies: s.enemies.map((e)=>e.id === targetId ? {
                ...e,
                row: 'back'
            } : e)
    };
    return s;
}
export function playPrimalFury(state, targetId) {
    const amount = rageDamage(state.hero, 4);
    let s = resolveAction(state, {
        type: 'damage',
        sourceId: 'hero',
        targetId,
        amount
    });
    const newRage = Math.min((s.hero.rageStacks ?? 0) + 1, 5);
    return {
        ...s,
        hero: {
            ...s.hero,
            rageStacks: newRage
        }
    };
}
export function playPrimalDodge(state) {
    let s = resolveAction(state, {
        type: 'applyStatus',
        sourceId: 'hero',
        targetId: state.hero.id,
        status: {
            name: 'defend',
            stacks: 4
        }
    });
    if (isInRage(s.hero)) {
        s = {
            ...s,
            hero: {
                ...s.hero,
                energy: s.hero.energy + 1
            }
        };
    }
    return s;
}
