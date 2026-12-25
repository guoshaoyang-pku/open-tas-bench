import { tickStatuses } from './statuses.mjs';
export function step1_battlefieldConditions(state) {
    return state;
}
export function step2_turnOrder(state) {
    return state;
}
export function step3_startOfTurnPassives(state, handlers) {
    return handlers?.onStartOfTurnPassives?.(state) ?? state;
}
export function step4_playerActions(state, handlers) {
    return handlers?.playerActions?.(state) ?? state;
}
export function step5_enemyActions(state, handlers) {
    return handlers?.enemyActions?.(state) ?? state;
}
export function step6_damageResolution(state) {
    return state;
}
export function step7_statusTick(state) {
    const ids = [
        state.hero.id,
        ...state.enemies.map((e)=>e.id)
    ];
    return ids.reduce((s, id)=>tickStatuses(s, id), state);
}
export function step8_endOfTurnEffects(state, handlers) {
    return handlers?.endOfTurnEffects?.(state) ?? state;
}
export function step9_deathResolution(state) {
    const sweep = (entity)=>entity.hp === 0 && entity.state === 'alive' ? {
            ...entity,
            state: 'death_door'
        } : entity;
    return {
        ...state,
        hero: sweep(state.hero),
        enemies: state.enemies.map((e)=>sweep(e))
    };
}
export function runTurn(state, handlers) {
    let s = state;
    s = step1_battlefieldConditions(s);
    s = step2_turnOrder(s);
    s = step3_startOfTurnPassives(s, handlers);
    s = step4_playerActions(s, handlers);
    s = step5_enemyActions(s, handlers);
    s = step6_damageResolution(s);
    s = step7_statusTick(s);
    s = step8_endOfTurnEffects(s, handlers);
    s = step9_deathResolution(s);
    return {
        ...s,
        turn: s.turn + 1
    };
}
