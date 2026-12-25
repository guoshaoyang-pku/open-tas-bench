export const UNKNOWN = 0;
export const FILLED = 1;
export const EMPTY = 2;
export const DIFFICULTIES = [
    'easy',
    'medium',
    'hard',
    'expert'
];
export const DEFAULT_DAILY_ROTATION = [
    'medium',
    'easy',
    'medium',
    'hard',
    'medium',
    'hard',
    'expert'
];
export const CELL_TO_STATE = [
    'empty',
    'filled',
    'marked'
];
export const STATE_TO_CELL = {
    empty: UNKNOWN,
    filled: FILLED,
    marked: EMPTY
};
export function cellToState(value) {
    return CELL_TO_STATE[value] ?? 'empty';
}
export function stateToCell(state) {
    return STATE_TO_CELL[state];
}
export const DIFFICULTY_META = {
    easy: {
        label: '简单',
        boardSize: 5,
        minSize: 5,
        maxSize: 10,
        estimatedMinutes: [
            1,
            3
        ],
        fillMin: 0.4,
        fillMax: 0.6,
        description: '纯行列约束传播即可解出，无需任何猜测',
        accent: 'emerald'
    },
    medium: {
        label: '中等',
        boardSize: 10,
        minSize: 10,
        maxSize: 15,
        estimatedMinutes: [
            3,
            8
        ],
        fillMin: 0.45,
        fillMax: 0.62,
        description: '需要多轮行列交叉传播，回溯 0~2 次',
        accent: 'sky'
    },
    hard: {
        label: '困难',
        boardSize: 15,
        minSize: 15,
        maxSize: 20,
        estimatedMinutes: [
            5,
            15
        ],
        fillMin: 0.5,
        fillMax: 0.68,
        description: '需要 3~10 次回溯，或存在长线索交叉',
        accent: 'amber'
    },
    expert: {
        label: '专家',
        boardSize: 20,
        minSize: 20,
        maxSize: 25,
        estimatedMinutes: [
            10,
            25
        ],
        fillMin: 0.52,
        fillMax: 0.7,
        description: '回溯超过 10 次，或需要深层假设链',
        accent: 'rose'
    }
};
export const MIN_EDITOR_SIZE = 5;
export const MAX_EDITOR_SIZE = 50;
export const MAX_PLAY_SIZE = 25;
export function exceedsComfortablePlaySize(width, height) {
    return width > MAX_PLAY_SIZE || height > MAX_PLAY_SIZE;
}
export function isDifficulty(value) {
    return typeof value === 'string' && DIFFICULTIES.includes(value);
}


//# sourceURL=types.ts