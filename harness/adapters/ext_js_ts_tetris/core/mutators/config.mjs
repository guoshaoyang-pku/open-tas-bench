export const DEFAULT_MUTATOR_CONFIG = {
    pool: [
        'wind',
        'rain',
        'lightning',
        'hail',
        'drill'
    ],
    firstDelaySec: 18,
    warnSec: 1.6,
    activeSec: 18,
    cooldownSec: 12,
    windIntervalSec: 6,
    windWarnSec: 1.2,
    windFirstGustSec: 3,
    lightningIntervalSec: 5,
    lightningFirstStrikeSec: 3,
    lightningBreaks: 3,
    lightningStunSec: 0.9,
    hailIntervalSec: 2.2,
    hailFirstFallSec: 3,
    hailMeltSec: 7,
    hailMaxPerWave: 2,
    drillIntervalSec: 4.0,
    drillFirstStrikeSec: 3,
    drillWarnSec: 1.2,
    drillConeWidth: 1
};


//# sourceURL=mutators/config.ts