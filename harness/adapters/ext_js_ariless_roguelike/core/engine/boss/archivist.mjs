export const ARCHIVIST_HP = 60;
export const PHASE_THRESHOLDS = {
    phase1: 0.75,
    phase2: 0.50,
    phase3: 0.25,
    phase4: 0.00
};
export function initialPhaseState() {
    return {
        phase1Fired: false,
        phase2Fired: false,
        phase3Fired: false,
        phase4Fired: false,
        memorySuppression: 0,
        timelineInversion: false
    };
}
export function checkPhases(state, bossHp, phases) {
    const hpPct = bossHp / ARCHIVIST_HP;
    const events = [];
    const next = {
        ...phases
    };
    if (!phases.phase1Fired && hpPct < PHASE_THRESHOLDS.phase1) {
        next.phase1Fired = true;
        next.memorySuppression = 2;
        events.push({
            type: 'memory_suppression',
            appliedAt: state.turn,
            scope: 'nextTurn',
            reversible: true,
            constraintViolation: false
        });
    }
    if (!phases.phase2Fired && hpPct < PHASE_THRESHOLDS.phase2) {
        next.phase2Fired = true;
        next.timelineInversion = true;
        events.push({
            type: 'timeline_inversion',
            appliedAt: state.turn,
            scope: 'thisTurn',
            reversible: true,
            constraintViolation: false
        });
    }
    if (!phases.phase3Fired && hpPct < PHASE_THRESHOLDS.phase3) {
        next.phase3Fired = true;
        events.push({
            type: 'state_reset',
            appliedAt: state.turn,
            scope: 'permanent',
            reversible: false,
            constraintViolation: false
        });
    }
    if (!phases.phase4Fired && bossHp === 0) {
        next.phase4Fired = true;
        events.push({
            type: 'invariant_breach',
            appliedAt: state.turn,
            scope: 'permanent',
            reversible: false,
            constraintViolation: true
        });
    }
    return {
        events,
        phases: next
    };
}
export function applyCorruptionEvent(state, event) {
    switch(event.type){
        case 'memory_suppression':
            return state;
        case 'timeline_inversion':
            return state;
        case 'state_reset':
            {
                const resetEntity = (e)=>({
                        ...e,
                        statuses: []
                    });
                return {
                    ...state,
                    hero: resetEntity(state.hero),
                    enemies: state.enemies.map(resetEntity)
                };
            }
        case 'invariant_breach':
            {
                const firstDead = state.enemies.find((e)=>e.state === 'dead');
                if (firstDead) {
                    return {
                        ...state,
                        enemies: state.enemies.map((e)=>e.id === firstDead.id ? {
                                ...e,
                                hp: e.maxHp
                            } : e)
                    };
                }
                return {
                    ...state,
                    hero: {
                        ...state.hero,
                        hp: state.hero.maxHp + 10
                    }
                };
            }
    }
}
export function tickPhases(phases) {
    return {
        ...phases,
        memorySuppression: Math.max(0, phases.memorySuppression - 1),
        timelineInversion: false
    };
}
