export function addStatus(state, targetId, incoming) {
    const target = findEntity(state, targetId);
    if (!target) return state;
    const updated = applyStatusToEntity(target, incoming);
    return updateEntity(state, updated);
}
function applyStatusToEntity(entity, incoming) {
    const existing = entity.statuses.find((s)=>s.name === incoming.name);
    if (incoming.name === 'stun') {
        if (existing) {
            return {
                ...entity,
                statuses: entity.statuses.map((s)=>s.name === 'stun' ? {
                        ...s,
                        duration: 1
                    } : s)
            };
        }
        return {
            ...entity,
            statuses: [
                ...entity.statuses,
                {
                    ...incoming,
                    duration: 1
                }
            ]
        };
    }
    if (incoming.name === 'bleed') {
        if (existing) {
            const newStacks = Math.min(existing.stacks + incoming.stacks, 10);
            return {
                ...entity,
                statuses: entity.statuses.map((s)=>s.name === 'bleed' ? {
                        ...s,
                        stacks: newStacks
                    } : s)
            };
        }
        return {
            ...entity,
            statuses: [
                ...entity.statuses,
                {
                    ...incoming,
                    stacks: Math.min(incoming.stacks, 10)
                }
            ]
        };
    }
    if (incoming.name === 'defend') {
        if (existing) {
            return {
                ...entity,
                statuses: entity.statuses.map((s)=>s.name === 'defend' ? {
                        ...s,
                        stacks: s.stacks + incoming.stacks
                    } : s)
            };
        }
        return {
            ...entity,
            statuses: [
                ...entity.statuses,
                incoming
            ]
        };
    }
    if (!existing) {
        return {
            ...entity,
            statuses: [
                ...entity.statuses,
                incoming
            ]
        };
    }
    return entity;
}
export function tickStatuses(state, targetId) {
    const target = findEntity(state, targetId);
    if (!target) return state;
    let entity = {
        ...target,
        statuses: [
            ...target.statuses
        ]
    };
    const bleed = entity.statuses.find((s)=>s.name === 'bleed');
    if (bleed) {
        entity = {
            ...entity,
            hp: Math.max(0, entity.hp - bleed.stacks)
        };
        if (entity.hp === 0 && entity.state === 'alive') {
            entity = {
                ...entity,
                state: 'death_door'
            };
        }
    }
    entity = {
        ...entity,
        statuses: entity.statuses.map((s)=>s.duration !== undefined ? {
                ...s,
                duration: s.duration - 1
            } : s).filter((s)=>s.duration === undefined || s.duration > 0)
    };
    return updateEntity(state, entity);
}
export function hasStatus(entity, name) {
    return entity.statuses.some((s)=>s.name === name);
}
export function canAct(entity) {
    return !hasStatus(entity, 'stun');
}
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
