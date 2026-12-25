function findEntity(state, id) {
    if (state.hero.id === id) return state.hero;
    return state.enemies.find((e)=>e.id === id);
}
function updateEntity(state, updated) {
    if (state.hero.id === updated.id) {
        return {
            ...state,
            hero: updated
        };
    }
    return {
        ...state,
        enemies: state.enemies.map((e)=>e.id === updated.id ? updated : e)
    };
}
export function applyDamage(state, targetId, amount) {
    const target = findEntity(state, targetId);
    if (!target || target.state === 'dead') return state;
    const defend = target.statuses.find((s)=>s.name === 'defend');
    let remaining = amount;
    let newStatuses = target.statuses;
    if (defend && defend.stacks > 0) {
        const absorbed = Math.min(defend.stacks, remaining);
        remaining -= absorbed;
        newStatuses = newStatuses.map((s)=>s.name === 'defend' ? {
                ...s,
                stacks: s.stacks - absorbed
            } : s).filter((s)=>s.name !== 'defend' || s.stacks > 0);
    }
    const newHp = Math.max(0, target.hp - remaining);
    let newState = target.state;
    if (newHp === 0 && target.state === 'alive') {
        newState = 'death_door';
    } else if (remaining > 0 && target.state === 'death_door') {
        newState = 'dead';
    }
    const updated = {
        ...target,
        hp: newHp,
        state: newState,
        statuses: newStatuses
    };
    return updateEntity(state, updated);
}
export function applyHeal(state, targetId, amount) {
    const target = findEntity(state, targetId);
    if (!target) return state;
    const newHp = Math.min(target.hp + amount, target.maxHp);
    const newState = target.state === 'death_door' ? 'alive' : target.state;
    const updated = {
        ...target,
        hp: newHp,
        state: newState
    };
    return updateEntity(state, updated);
}
