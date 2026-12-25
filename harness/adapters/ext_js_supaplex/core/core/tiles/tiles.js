"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BASE = exports.WALL = exports.TILE_META = void 0;
exports.isSolidTile = isSolidTile;
exports.isDestructible = isDestructible;
exports.isPassableTile = isPassableTile;
exports.isOneWay = isOneWay;
const types_1 = require("../types");
const WALL = "WALL";
exports.WALL = WALL;
const BASE = "BASE";
exports.BASE = BASE;
/** Everything that is not a solid, passable obstacle. */
const PASSABLE = { solid: false, destructible: false };
const TILE_META = {
    [types_1.TileKind.EMPTY]: PASSABLE,
    [types_1.TileKind.WALL]: { solid: true, destructible: false },
    [types_1.TileKind.DESTRUCTIBLE_WALL]: { solid: true, destructible: true },
    [types_1.TileKind.MURPHY]: PASSABLE,
    [types_1.TileKind.INFOTRON]: PASSABLE,
    [types_1.TileKind.ZONK]: PASSABLE,
    [types_1.TileKind.SNIK_SNAK]: PASSABLE,
    [types_1.TileKind.BASE]: PASSABLE,
    [types_1.TileKind.TERMINAL]: PASSABLE,
    [types_1.TileKind.ELECTRON]: PASSABLE,
    [types_1.TileKind.EXPLOSION_GENERATOR]: { solid: true, destructible: false },
    [types_1.TileKind.PORTAL]: PASSABLE,
    [types_1.TileKind.ONE_WAY_UP]: { solid: false, destructible: false, oneWayDir: "UP", blockedDir: "DOWN" },
    [types_1.TileKind.ONE_WAY_DOWN]: { solid: false, destructible: false, oneWayDir: "DOWN", blockedDir: "UP" },
    [types_1.TileKind.ONE_WAY_LEFT]: { solid: false, destructible: false, oneWayDir: "LEFT", blockedDir: "RIGHT" },
    [types_1.TileKind.ONE_WAY_RIGHT]: { solid: false, destructible: false, oneWayDir: "RIGHT", blockedDir: "LEFT" },
};
exports.TILE_META = TILE_META;
/** Tiles that are solid to movers, including one-way walls approached from the blocked side. */
function isSolidTile(tile, fromDir) {
    const meta = TILE_META[tile];
    if (meta.solid)
        return true;
    if (meta.oneWayDir !== undefined && fromDir !== undefined) {
        // One-way: passable only when moving in `oneWayDir`.
        return fromDir !== meta.oneWayDir;
    }
    return false;
}
/** Whether a blast can pass through / destroy this tile. */
function isDestructible(tile) {
    return TILE_META[tile].destructible;
}
/** Whether a mover can enter this cell given the direction it is coming from. */
function isPassableTile(tile, fromDir) {
    return !isSolidTile(tile, fromDir);
}
function isOneWay(tile) {
    return TILE_META[tile].oneWayDir !== undefined;
}
