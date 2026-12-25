// Stripped verbatim from zxj0302/Ludus@7097dc6887 packages/games/src/fifteen/difficulty.ts
export function computeFifteenDifficulty(scrambleDepth) {
    const score = Math.min(100, Math.round(scrambleDepth / 80 * 100));
    let labelKey;
    if (score <= 33) labelKey = 'difficulty.easy';
    else if (score <= 66) labelKey = 'difficulty.medium';
    else labelKey = 'difficulty.hard';
    return {
        score,
        factors: {
            scrambleDepth
        },
        labelKey
    };
}


//# sourceURL=fifteen/difficulty.ts