"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GameSession = exports.GameRules = void 0;
const constants_1 = require("../constants");
/** Score table. Single place to tune points. */
exports.GameRules = {
    infotron: constants_1.SCORE_INFOTRON,
    electron: constants_1.SCORE_ELECTRON,
    levelComplete: constants_1.SCORE_LEVEL_COMPLETE,
    extraLifeEvery: constants_1.EXTRA_LIFE_EVERY,
};
/**
 * Tracks score, lives, and extra-life milestones across a playthrough.
 * The app layer calls the add* methods in response to engine events.
 */
class GameSession {
    constructor(lives = constants_1.START_LIVES) {
        this.score = 0;
        this.lives = lives;
        this.nextExtraLifeAt = exports.GameRules.extraLifeEvery;
    }
    getScore() {
        return this.score;
    }
    getLives() {
        return this.lives;
    }
    addInfotron() {
        this.addScore(exports.GameRules.infotron);
    }
    addElectron() {
        this.addScore(exports.GameRules.electron);
    }
    addLevelComplete() {
        this.addScore(exports.GameRules.levelComplete);
    }
    /** Add an arbitrary score amount (e.g. from a bonus). */
    addScore(amount) {
        this.score += amount;
        while (this.score >= this.nextExtraLifeAt) {
            this.lives++;
            this.nextExtraLifeAt += exports.GameRules.extraLifeEvery;
        }
    }
    loseLife() {
        this.lives--;
        return this.lives <= 0;
    }
}
exports.GameSession = GameSession;
