import { resolveAction } from '../actionResolution.mjs';
import { hasStatus } from '../statuses.mjs';
export const openTheWound = {
    id: 'open_the_wound',
    heroClass: 'bloodmage',
    name: 'Open the Wound',
    energyCost: 1,
    axes: [
        'Pressure',
        'Stability'
    ],
    rulesText: 'Apply 3 bleed. If target is already bleeding, also apply vulnerable.',
    narrativeLine: 'Deliberate. Not an accident.'
};
export const bloodrite = {
    id: 'bloodrite',
    heroClass: 'bloodmage',
    name: 'Bloodrite',
    energyCost: 2,
    axes: [
        'Conversion',
        'Pressure'
    ],
    rulesText: 'Deal 8 damage. Take 3 self-damage.',
    narrativeLine: 'You pay in blood for power.'
};
export const chaosBolt = {
    id: 'chaos_bolt',
    heroClass: 'bloodmage',
    name: 'Chaos Bolt',
    energyCost: 1,
    axes: [
        'Tempo',
        'Pressure'
    ],
    rulesText: 'Deal 5 damage to a random target.',
    narrativeLine: 'Reality fractures at the point of impact.'
};
export const BLOODMAGE_CARDS = [
    openTheWound,
    bloodrite,
    chaosBolt
];
export function playOpenTheWound(state, targetId) {
    const allEntities = [
        state.hero,
        ...state.enemies
    ];
    const target = allEntities.find((e)=>e.id === targetId);
    const targetWasBleeding = target ? hasStatus(target, 'bleed') : false;
    let s = resolveAction(state, {
        type: 'applyStatus',
        sourceId: 'hero',
        targetId,
        status: {
            name: 'bleed',
            stacks: 3
        }
    });
    if (targetWasBleeding) {
        s = resolveAction(s, {
            type: 'applyStatus',
            sourceId: 'hero',
            targetId,
            status: {
                name: 'vulnerable',
                stacks: 1
            }
        });
    }
    return s;
}
export function playBloodrite(state, targetId) {
    let s = resolveAction(state, {
        type: 'damage',
        sourceId: 'hero',
        targetId,
        amount: 8
    });
    const currentHp = s.hero.hp;
    const newHp = Math.max(0, currentHp - 3);
    let newState = s.hero.state;
    if (newHp === 0 && s.hero.state === 'alive') newState = 'death_door';
    else if (newHp === 0 && s.hero.state === 'death_door') newState = 'dead';
    s = {
        ...s,
        hero: {
            ...s.hero,
            hp: newHp,
            state: newState
        }
    };
    return s;
}
export function playChaosBolt(state, targetId) {
    return resolveAction(state, {
        type: 'damage',
        sourceId: 'hero',
        targetId,
        amount: 5
    });
}
