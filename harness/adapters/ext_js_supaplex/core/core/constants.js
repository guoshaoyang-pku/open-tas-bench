"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEVEL_COUNT = exports.EXTRA_LIFE_EVERY = exports.SCORE_LEVEL_COMPLETE = exports.SCORE_ELECTRON = exports.SCORE_INFOTRON = exports.START_LIVES = exports.EXPLOSION_STEP_TICKS = exports.GENERATOR_PULSE_TICKS = exports.SNIK_SNAK_STEP_TICKS = exports.ZONK_STEP_TICKS = exports.MURPHY_STEP_TICKS = exports.TICK_MS = void 0;
/** Fixed simulation timestep in milliseconds. */
exports.TICK_MS = 50;
/** Murphy advances one cell every N ticks while a direction is held. */
exports.MURPHY_STEP_TICKS = 2;
/** Zonk changes axis/turns every N ticks (classic bounce cadence). */
exports.ZONK_STEP_TICKS = 2;
/** Snik Snak advances one cell every N ticks. */
exports.SNIK_SNAK_STEP_TICKS = 2;
/** Explosion generator pulses a new blast every N ticks. */
exports.GENERATOR_PULSE_TICKS = 6;
/** Blast front advances one cell every N ticks. */
exports.EXPLOSION_STEP_TICKS = 2;
/** Starting lives. */
exports.START_LIVES = 3;
/** Points for collecting an Infotron. */
exports.SCORE_INFOTRON = 100;
/** Points for depositing an Electron in a Terminal. */
exports.SCORE_ELECTRON = 250;
/** Points for completing a level. */
exports.SCORE_LEVEL_COMPLETE = 1000;
/** Extra life every N points. */
exports.EXTRA_LIFE_EVERY = 10000;
/** Number of sample levels. */
exports.LEVEL_COUNT = 8;
