import { applyDamage, applyHeal } from './resolution.mjs';
import { addStatus, hasStatus } from './statuses.mjs';
export function arp1_stateTransitions(state, action, handlers) {
    return handlers?.onStateTransition?.(state, action) ?? state;
}
export function arp2_statusApplication(state, action) {
    if (action.type !== 'applyStatus') return state;
    return addStatus(state, action.targetId, action.status);
}
export function arp3_isBlocked(state, action) {
    if (action.type !== 'damage' || action.rangeType !== 'melee') return false;
    const target = state.enemies.find((e)=>e.id === action.targetId);
    if (!target || target.row !== 'back') return false;
    return state.enemies.some((e)=>e.row === 'front' && e.state !== 'dead' && e.id !== action.targetId);
}
export function arp4_calculate(state, action) {
    if (action.type === 'damage') {
        const target = [
            state.hero,
            ...state.enemies
        ].find((e)=>e.id === action.targetId);
        if (!target) return {
            state
        };
        let amount = action.amount;
        if (hasStatus(target, 'vulnerable')) {
            amount = Math.floor(amount * 1.5);
        }
        return {
            state: applyDamage(state, action.targetId, amount),
            finalAmount: amount
        };
    }
    if (action.type === 'heal') {
        return {
            state: applyHeal(state, action.targetId, action.amount),
            finalAmount: action.amount
        };
    }
    return {
        state
    };
}
export function arp5_postEffects(state, action, finalAmount, handlers) {
    return handlers?.onPostEffects?.(state, action, finalAmount) ?? state;
}
export function resolveAction(state, action, handlers) {
    let s = state;
    s = arp1_stateTransitions(s, action, handlers);
    s = arp2_statusApplication(s, action);
    if (arp3_isBlocked(s, action)) return s;
    const { state: s4, finalAmount } = arp4_calculate(s, action);
    s = s4;
    s = arp5_postEffects(s, action, finalAmount, handlers);
    return s;
}
