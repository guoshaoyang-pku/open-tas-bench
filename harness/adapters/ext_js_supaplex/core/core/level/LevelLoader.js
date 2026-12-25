"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TILE_FROM_ID = exports.TILE_ID = void 0;
exports.parseLevel = parseLevel;
const types_1 = require("../types");
/**
 * Character legend for level maps. Rows must all be the same length.
 * Lines starting with `//` are comments. Lines are trimmed of
 * surrounding whitespace; interior spaces are not allowed.
 */
const CHAR_TO_TILE = {
    ".": types_1.TileKind.EMPTY,
    "#": types_1.TileKind.WALL,
    "~": types_1.TileKind.DESTRUCTIBLE_WALL,
    "M": types_1.TileKind.MURPHY,
    "I": types_1.TileKind.INFOTRON,
    "Z": types_1.TileKind.ZONK,
    "S": types_1.TileKind.SNIK_SNAK,
    "B": types_1.TileKind.BASE,
    "T": types_1.TileKind.TERMINAL,
    "E": types_1.TileKind.ELECTRON,
    "X": types_1.TileKind.EXPLOSION_GENERATOR,
    "O": types_1.TileKind.PORTAL,
    "^": types_1.TileKind.ONE_WAY_UP,
    "v": types_1.TileKind.ONE_WAY_DOWN,
    "<": types_1.TileKind.ONE_WAY_LEFT,
    ">": types_1.TileKind.ONE_WAY_RIGHT,
};
/** Parse a text level map into a LevelData. Throws descriptive errors. */
function parseLevel(name, source) {
    const rows = source
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith("//"));
    if (rows.length === 0) {
        throw new Error(`Level "${name}" is empty`);
    }
    const width = rows[0].length;
    if (rows.some((row) => row.length !== width)) {
        throw new Error(`Level "${name}": all rows must have the same width (${width})`);
    }
    if (width === 0) {
        throw new Error(`Level "${name}": empty rows`);
    }
    const tiles = new Uint8Array(width * rows.length);
    let murphySpawn = null;
    let infotronCount = 0;
    const portalPositions = [];
    for (let y = 0; y < rows.length; y++) {
        const row = rows[y];
        for (let x = 0; x < width; x++) {
            const ch = row[x];
            const tile = CHAR_TO_TILE[ch];
            if (tile === undefined) {
                throw new Error(`Level "${name}" at (${x},${y}): unknown tile character '${ch}'`);
            }
            tiles[y * width + x] = exports.TILE_ID[tile];
            if (tile === types_1.TileKind.MURPHY)
                murphySpawn = { x, y };
            if (tile === types_1.TileKind.INFOTRON)
                infotronCount++;
            if (tile === types_1.TileKind.PORTAL)
                portalPositions.push({ x, y });
        }
    }
    if (murphySpawn === null) {
        throw new Error(`Level "${name}": missing Murphy (M)`);
    }
    if (infotronCount === 0) {
        throw new Error(`Level "${name}": must contain at least one Infotron (I)`);
    }
    if (portalPositions.length % 2 !== 0) {
        throw new Error(`Level "${name}": portals must come in pairs`);
    }
    const portalPairs = [];
    for (let i = 0; i < portalPositions.length; i += 2) {
        portalPairs.push([portalPositions[i], portalPositions[i + 1]]);
    }
    return {
        width,
        height: rows.length,
        tiles,
        murphySpawn,
        infotronCount,
        portalPairs,
    };
}
/** Numeric ids for tiles, used in the Uint8Array. */
exports.TILE_ID = Object.fromEntries(Object.values(types_1.TileKind).map((kind, i) => [kind, i]));
exports.TILE_FROM_ID = Object.values(types_1.TileKind);
