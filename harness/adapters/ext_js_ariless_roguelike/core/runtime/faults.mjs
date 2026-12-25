import { tickStatuses } from '../engine/statuses.mjs';
export const NO_FAULTS = {};
export function tickWithFaults(state, entityId, faults) {
    if (!faults.bleedOffByOne) return tickStatuses(state, entityId);
    const isHero = entityId === state.hero.id;
    const entity = isHero ? state.hero : state.enemies.find((e)=>e.id === entityId);
    if (!entity) return tickStatuses(state, entityId);
    const bleed = entity.statuses.find((s)=>s.name === 'bleed');
    if (!bleed || bleed.stacks <= 0) return tickStatuses(state, entityId);
    const withReducedBleed = isHero ? {
        ...state,
        hero: {
            ...state.hero,
            statuses: state.hero.statuses.map((s)=>s.name === 'bleed' ? {
                    ...s,
                    stacks: Math.max(0, s.stacks - 1)
                } : s)
        }
    } : {
        ...state,
        enemies: state.enemies.map((e)=>e.id === entityId ? {
                ...e,
                statuses: e.statuses.map((s)=>s.name === 'bleed' ? {
                        ...s,
                        stacks: Math.max(0, s.stacks - 1)
                    } : s)
            } : e)
    };
    return tickStatuses(withReducedBleed, entityId);
}
