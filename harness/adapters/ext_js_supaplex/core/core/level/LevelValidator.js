"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateLevel = validateLevel;
const types_1 = require("../types");
const LevelLoader_1 = require("./LevelLoader");
/**
 * Structural validation for a parsed LevelData. Throws descriptive errors
 * for levels that cannot be played.
 */
function validateLevel(level, name) {
    if (level.width <= 0 || level.height <= 0) {
        throw new Error(`Level "${name}": invalid dimensions`);
    }
    if (level.tiles.length !== level.width * level.height) {
        throw new Error(`Level "${name}": tile buffer size mismatch`);
    }
    let murphyCount = 0;
    let baseCount = 0;
    for (let i = 0; i < level.tiles.length; i++) {
        const tile = LevelLoader_1.TILE_FROM_ID[level.tiles[i]];
        if (tile === types_1.TileKind.MURPHY)
            murphyCount++;
        if (tile === types_1.TileKind.BASE)
            baseCount++;
    }
    if (murphyCount !== 1) {
        throw new Error(`Level "${name}": expected exactly one Murphy, found ${murphyCount}`);
    }
    if (baseCount !== 1) {
        throw new Error(`Level "${name}": expected exactly one Base (B), found ${baseCount}`);
    }
    if (level.infotronCount < 1) {
        throw new Error(`Level "${name}": must contain at least one Infotron (I)`);
    }
}
