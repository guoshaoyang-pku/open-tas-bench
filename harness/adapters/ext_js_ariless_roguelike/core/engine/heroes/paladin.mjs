import { resolveAction } from '../actionResolution.mjs';
import { hasStatus } from '../statuses.mjs';
export const righteousStrike = {
    id: 'righteous_strike',
    heroClass: 'paladin',
    name: 'Righteous Strike',
    energyCost: 1,
    axes: [
        'Tempo',
        'Conversion'
    ],
    rulesText: 'Deal 5 damage. If target is vulnerable, gain 1 charge.'
};
export const stubbornRecovery = {
    id: 'stubborn_recovery',
    heroClass: 'paladin',
    name: 'Stubborn Recovery',
    energyCost: 1,
    axes: [
        'Stability',
        'Conversion'
    ],
    rulesText: 'Heal self for 6 HP.',
    narrativeLine: 'Not healing — refusing to die.'
};
export const divineCharge = {
    id: 'divine_charge',
    heroClass: 'paladin',
    name: 'Divine Charge',
    energyCost: 1,
    axes: [
        'Tempo',
        'Conversion'
    ],
    rulesText: 'Gain 1 charge (max 3). At 3 charges your next attack deals double damage.'
};
export const PALADIN_CARDS = [
    righteousStrike,
    stubbornRecovery,
    divineCharge
];
export function playRighteousStrike(state, targetId) {
    const charges = state.hero.chargeStacks ?? 0;
    const isChargeActive = charges >= 3;
    const allEntities = [
        state.hero,
        ...state.enemies
    ];
    const target = allEntities.find((e)=>e.id === targetId);
    const targetWasVulnerable = target ? hasStatus(target, 'vulnerable') : false;
    const amount = isChargeActive ? 10 : 5;
    let s = resolveAction(state, {
        type: 'damage',
        sourceId: 'hero',
        targetId,
        amount
    });
    if (isChargeActive) {
        s = {
            ...s,
            hero: {
                ...s.hero,
                chargeStacks: 0
            }
        };
    }
    if (targetWasVulnerable) {
        const newCharge = Math.min((s.hero.chargeStacks ?? 0) + 1, 3);
        s = {
            ...s,
            hero: {
                ...s.hero,
                chargeStacks: newCharge
            }
        };
    }
    return s;
}
export function playStubbornRecovery(state) {
    return resolveAction(state, {
        type: 'heal',
        sourceId: 'hero',
        targetId: 'hero',
        amount: 6
    });
}
export function playDivineCharge(state) {
    const charges = state.hero.chargeStacks ?? 0;
    return {
        ...state,
        hero: {
            ...state.hero,
            chargeStacks: Math.min(charges + 1, 3)
        }
    };
}
