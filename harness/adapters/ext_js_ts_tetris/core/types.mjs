export const COLS = 10;
export const VISIBLE_ROWS = 20;
export const HIDDEN_ROWS = 2;
export const TOTAL_ROWS = VISIBLE_ROWS + HIDDEN_ROWS;
export const CLEAR_TYPE_BONUS = {
    single: 0,
    double: 50,
    triple: 150,
    tetris: 400
};
export const CLEAR_TYPE_LABEL = {
    single: 'Single',
    double: 'Doble',
    triple: 'Triple',
    tetris: 'TETRIS'
};
export const CLEAR_TYPE_COLOR = {
    single: 0xffffff,
    double: 0xffcb3d,
    triple: 0xb477e6,
    tetris: 0x46c6d4
};
export function comboBonusFor(combo, level) {
    if (combo <= 0) return 0;
    const base = 50 * combo * level;
    let extra = 0;
    if (combo >= 10) extra = 100 * level;
    else if (combo >= 5) extra = 50 * level;
    else if (combo >= 2) extra = 25 * level;
    return base + extra;
}
export const ALL_KINDS = [
    'I',
    'O',
    'T',
    'S',
    'Z',
    'J',
    'L'
];
export const PIECE_COLORS = {
    I: 0x46c6d4,
    O: 0xffcb3d,
    T: 0xb477e6,
    S: 0x63c26b,
    Z: 0xe4573f,
    J: 0x4d8fe0,
    L: 0xf2953a
};
export const LINE_POINTS = [
    0,
    100,
    300,
    500,
    800
];
export const TSPIN_POINTS = {
    mini: [
        0,
        200,
        400
    ],
    full: [
        0,
        800,
        1200,
        1600
    ]
};
export const TSPIN_NO_LINES = {
    mini: 100,
    full: 400
};
export const B2B_MULTIPLIER = 1.5;
export const PERFECT_CLEAR_POINTS = [
    0,
    800,
    1200,
    1800,
    2000
];
export function emptyRunStats() {
    return {
        pieces: 0,
        clears: {
            single: 0,
            double: 0,
            triple: 0,
            tetris: 0
        },
        tspins: {
            mini: 0,
            full: 0
        },
        maxCombo: 0,
        maxB2b: 0,
        perfectClears: 0,
        holds: 0,
        hardDrops: 0
    };
}
export const LINES_PER_LEVEL = 10;
export const SECONDS_PER_LEVEL = 45;
export const MAX_LEVEL = 20;
export const SPECIAL_PROBABILITY = 0.07;
export const BOMB_ROWS = 2;
export const BOLT_BREAKS = 4;
export const DRILL_DEPTH = 2;
export const JUNK_CELLS = 4;
export const JUNK_COLOR = 0x9d8a6b;
export const HAIL_COLUMNS = 2;
export const PILE_LIMIT = 18;
export const DRILL_COLOR = 0xe4573f;
export const DRILL_CONE_WIDTH = 1;
export const DRILL_COLUMNS = 1;


//# sourceURL=types.ts