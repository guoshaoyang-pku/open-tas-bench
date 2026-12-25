// Stripped verbatim from zxj0302/Ludus@7097dc6887 packages/games/src/sokoban/solver-utils.ts
import { DIRECTION_DELTA } from './types.mjs';
export function isWall(state, row, col) {
    if (row < 0 || row >= state.height || col < 0 || col >= state.width) return true;
    return state.walls[row][col];
}
export function isBox(state, row, col) {
    return state.boxes.some((b)=>b.row === row && b.col === col);
}
export function isGoal(state, row, col) {
    return state.goals.some((g)=>g.row === row && g.col === col);
}
export function legalMoves(state) {
    const moves = [];
    for (const dir of [
        'up',
        'down',
        'left',
        'right'
    ]){
        const { dr, dc } = DIRECTION_DELTA[dir];
        const nr = state.player.row + dr;
        const nc = state.player.col + dc;
        if (isWall(state, nr, nc)) continue;
        if (isBox(state, nr, nc)) {
            const br = nr + dr;
            const bc = nc + dc;
            if (isWall(state, br, bc) || isBox(state, br, bc)) continue;
        }
        moves.push({
            direction: dir
        });
    }
    return moves;
}
export function applyMove(state, move) {
    const { dr, dc } = DIRECTION_DELTA[move.direction];
    const nr = state.player.row + dr;
    const nc = state.player.col + dc;
    if (isWall(state, nr, nc)) return state;
    if (isBox(state, nr, nc)) {
        const br = nr + dr;
        const bc = nc + dc;
        if (isWall(state, br, bc) || isBox(state, br, bc)) return state;
    }
    const pushing = isBox(state, nr, nc);
    const newBoxes = pushing ? state.boxes.map((b)=>b.row === nr && b.col === nc ? {
            row: nr + dr,
            col: nc + dc
        } : {
            ...b
        }) : [
        ...state.boxes
    ];
    return {
        ...state,
        player: {
            row: nr,
            col: nc
        },
        boxes: newBoxes
    };
}
export function isSolved(state) {
    return state.boxes.every((b)=>isGoal(state, b.row, b.col));
}
export function isDeadlock(state) {
    for (const b of state.boxes){
        if (isGoal(state, b.row, b.col)) continue;
        const cornerPairs = [
            [
                [
                    -1,
                    0
                ],
                [
                    0,
                    -1
                ]
            ],
            [
                [
                    -1,
                    0
                ],
                [
                    0,
                    1
                ]
            ],
            [
                [
                    1,
                    0
                ],
                [
                    0,
                    -1
                ]
            ],
            [
                [
                    1,
                    0
                ],
                [
                    0,
                    1
                ]
            ]
        ];
        let cornerDead = false;
        for (const pair of cornerPairs){
            const d1r = pair[0][0], d1c = pair[0][1];
            const d2r = pair[1][0], d2c = pair[1][1];
            if (isWall(state, b.row + d1r, b.col + d1c) && isWall(state, b.row + d2r, b.col + d2c)) {
                cornerDead = true;
                break;
            }
        }
        if (cornerDead) return true;
        const edgeChecks = [
            {
                wr: -1,
                wc: 0,
                along: [
                    [
                        [
                            0,
                            -1
                        ],
                        [
                            0,
                            1
                        ]
                    ]
                ]
            },
            {
                wr: 1,
                wc: 0,
                along: [
                    [
                        [
                            0,
                            -1
                        ],
                        [
                            0,
                            1
                        ]
                    ]
                ]
            },
            {
                wr: 0,
                wc: -1,
                along: [
                    [
                        [
                            -1,
                            0
                        ],
                        [
                            1,
                            0
                        ]
                    ]
                ]
            },
            {
                wr: 0,
                wc: 1,
                along: [
                    [
                        [
                            -1,
                            0
                        ],
                        [
                            1,
                            0
                        ]
                    ]
                ]
            }
        ];
        for (const { wr, wc, along } of edgeChecks){
            if (!isWall(state, b.row + wr, b.col + wc)) continue;
            let stuck = true;
            for (const pair of along){
                const d1r = pair[0][0], d1c = pair[0][1];
                const d2r = pair[1][0], d2c = pair[1][1];
                const b1 = isWall(state, b.row + d1r, b.col + d1c) || isBox(state, b.row + d1r, b.col + d1c);
                const b2 = isWall(state, b.row + d2r, b.col + d2c) || isBox(state, b.row + d2r, b.col + d2c);
                if (!b1 || !b2) {
                    stuck = false;
                    break;
                }
            }
            if (stuck) return true;
        }
    }
    return false;
}
export function expandState(state) {
    const result = [];
    const moves = legalMoves(state);
    for (const move of moves){
        const { dr, dc } = DIRECTION_DELTA[move.direction];
        const nr = state.player.row + dr;
        const nc = state.player.col + dc;
        const isPush = isBox(state, nr, nc);
        const next = applyMove(state, move);
        result.push({
            direction: move.direction,
            state: next,
            isPush,
            isDeadlock: isPush ? isDeadlock(next) : false,
            isSolved: isPush ? isSolved(next) : false
        });
    }
    return result;
}
export function stateHash(state) {
    const player = `${state.player.row},${state.player.col}`;
    const boxes = state.boxes.map((b)=>`${b.row},${b.col}`).join('|');
    return `${player}|${boxes}`;
}
export function cloneState(state) {
    return {
        ...state,
        player: {
            ...state.player
        },
        walls: state.walls.map((row)=>[
                ...row
            ]),
        goals: state.goals.map((g)=>({
                ...g
            })),
        boxes: state.boxes.map((b)=>({
                ...b
            }))
    };
}
export function computeSokobanDifficulty(state) {
    const size = state.width * state.height;
    const boxCount = state.boxes.length;
    const sizeFactor = Math.max(0, Math.min((size - 20) / 80, 1));
    const boxFactor = Math.max(0, Math.min((boxCount - 1) / 7, 1));
    const score = Math.round(sizeFactor * 40 + boxFactor * 60);
    const clamped = Math.max(0, Math.min(100, score));
    const labelKey = clamped <= 33 ? 'difficulty.easy' : clamped <= 66 ? 'difficulty.medium' : 'difficulty.hard';
    return {
        score: clamped,
        factors: {
            size,
            boxCount
        },
        labelKey
    };
}


//# sourceURL=sokoban/solver-utils.ts