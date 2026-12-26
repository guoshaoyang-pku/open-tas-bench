import { BacktrackingEngine } from './backtracking.mjs';
import { ConstraintPropagationEngine } from './constraint-propagation.mjs';
import { DLXEngine } from './dlx.mjs';
export const ENGINES = [
    BacktrackingEngine,
    ConstraintPropagationEngine,
    DLXEngine
];
export const ENGINES_MAP = new Map(ENGINES.map((engine)=>[
        engine.id,
        engine
    ]));
export function getEngine(id) {
    const engine = ENGINES_MAP.get(id);
    if (!engine) throw new Error(`Unknown engine ID: ${id}`);
    return engine;
}


//# sourceURL=solvers/index.ts