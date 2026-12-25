import { B2B_MULTIPLIER, CLEAR_TYPE_BONUS, LINE_POINTS, PERFECT_CLEAR_POINTS, TSPIN_NO_LINES, TSPIN_POINTS, comboBonusFor } from './types.mjs';
export function isDifficultClear(clearType, tSpin) {
    if (tSpin !== 'none') return true;
    return clearType === 'tetris';
}
function tSpinPoints(tSpin, lines) {
    if (tSpin === 'none') return 0;
    const table = TSPIN_POINTS[tSpin];
    const index = Math.min(Math.max(0, lines), table.length - 1);
    return table[index] ?? 0;
}
export function scoreClear(input) {
    const { level, lines, clearType, tSpin } = input;
    const hasLines = lines > 0 && clearType !== null;
    let basePoints = 0;
    if (hasLines) {
        basePoints = tSpin === 'none' ? (LINE_POINTS[lines] ?? 0) + CLEAR_TYPE_BONUS[clearType] : tSpinPoints(tSpin, lines);
    } else if (tSpin !== 'none') {
        basePoints = TSPIN_NO_LINES[tSpin];
    }
    const base = basePoints * level;
    const difficult = hasLines && isDifficultClear(clearType, tSpin);
    const b2bBonus = difficult && input.b2bActive ? Math.floor(base * (B2B_MULTIPLIER - 1)) : 0;
    const comboBonus = hasLines && input.combo > 0 ? comboBonusFor(input.combo, level) : 0;
    const perfectBonus = hasLines && input.perfectClear ? (PERFECT_CLEAR_POINTS[lines] ?? 0) * level : 0;
    return {
        total: base + b2bBonus + comboBonus + perfectBonus,
        base,
        b2bBonus,
        comboBonus,
        perfectBonus
    };
}


//# sourceURL=scoring.ts