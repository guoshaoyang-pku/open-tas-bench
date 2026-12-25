// Stripped verbatim from zxj0302/Ludus@7097dc6887 packages/games/src/sokoban/solver.ts
import { legalMoves, applyMove, isSolved, isDeadlock, stateHash } from './solver-utils.mjs';
export const SOKOBAN_BFS_TIMEOUT_MS = 8000;
export function solveSokobanBFS(state, timeoutMs = SOKOBAN_BFS_TIMEOUT_MS) {
    const t0 = performance.now();
    const initialHash = stateHash(state);
    if (isSolved(state)) {
        return {
            solvable: true,
            moves: [],
            trace: buildTrace([], 0, t0, 0, 'solved', 0),
            stats: buildStats(0, 0, t0, 'solved')
        };
    }
    const visited = new Map();
    visited.set(initialHash, {
        state,
        move: null,
        parentHash: null,
        depth: 0
    });
    const queue = [
        initialHash
    ];
    let head = 0;
    let nodesExplored = 0;
    const traceSteps = [];
    let maxDepth = 0;
    let lastTraceTime = t0;
    traceSteps.push({
        description: `Depth 0: start, frontier 1`,
        data: {
            depth: 0,
            nodesExplored: 0,
            frontier: 1
        }
    });
    while(head < queue.length){
        if (performance.now() - t0 > timeoutMs) {
            return {
                solvable: false,
                moves: [],
                trace: buildTrace(traceSteps, nodesExplored, t0, null, 'timeout', maxDepth),
                stats: buildStats(nodesExplored, 0, t0, 'timeout')
            };
        }
        const hash = queue[head++];
        const node = visited.get(hash);
        nodesExplored++;
        if (node.depth > maxDepth) {
            maxDepth = node.depth;
            const now = performance.now();
            if (now - lastTraceTime > 200) {
                lastTraceTime = now;
                traceSteps.push({
                    description: `Depth ${maxDepth}: explored ${nodesExplored} nodes, frontier ${queue.length - head}`,
                    data: {
                        depth: maxDepth,
                        nodesExplored,
                        frontier: queue.length - head
                    }
                });
            }
        }
        const moves = legalMoves(node.state);
        for (const move of moves){
            const nextState = applyMove(node.state, move);
            if (isDeadlock(nextState)) continue;
            const nextHash = stateHash(nextState);
            if (visited.has(nextHash)) continue;
            const nextNode = {
                state: nextState,
                move,
                parentHash: hash,
                depth: node.depth + 1
            };
            visited.set(nextHash, nextNode);
            queue.push(nextHash);
            if (isSolved(nextState)) {
                const path = reconstructPath(visited, nextHash);
                return {
                    solvable: true,
                    moves: path,
                    trace: buildTrace(traceSteps, nodesExplored, t0, path.length, 'solved', maxDepth),
                    stats: buildStats(nodesExplored, path.length, t0, 'solved')
                };
            }
        }
    }
    return {
        solvable: false,
        moves: [],
        trace: buildTrace(traceSteps, nodesExplored, t0, null, 'exhausted', maxDepth),
        stats: buildStats(nodesExplored, 0, t0, 'exhausted')
    };
}
function reconstructPath(visited, goalHash) {
    const moves = [];
    let current = visited.get(goalHash);
    while(current.parentHash != null){
        moves.push(current.move);
        current = visited.get(current.parentHash);
    }
    moves.reverse();
    return moves;
}
function buildTrace(steps, nodesExplored, t0, solutionLength, terminated, maxDepth) {
    const elapsed = Math.round(performance.now() - t0);
    return {
        type: 'search-tree',
        steps: steps.length > 0 ? steps : [
            {
                description: `BFS explored ${nodesExplored} nodes in ${elapsed}ms`,
                data: {
                    nodesExplored,
                    timeMs: elapsed,
                    solutionLength,
                    depth: maxDepth
                }
            }
        ],
        visualizationData: {
            nodesExplored,
            timeMs: elapsed,
            solutionLength,
            maxDepth,
            terminated
        }
    };
}
function buildStats(nodesExplored, solutionLength, t0, terminated) {
    return {
        nodesExplored,
        timeMs: Math.round(performance.now() - t0),
        solutionLength,
        solverName: 'BFS + deadlock detection',
        terminated
    };
}


//# sourceURL=sokoban/solver.ts