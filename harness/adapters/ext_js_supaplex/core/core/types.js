"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Direction8 = exports.Direction = exports.EntityKind = exports.TileKind = void 0;
/** Static world tiles. */
exports.TileKind = {
    EMPTY: "EMPTY",
    WALL: "WALL",
    DESTRUCTIBLE_WALL: "DESTRUCTIBLE_WALL",
    MURPHY: "MURPHY",
    INFOTRON: "INFOTRON",
    ZONK: "ZONK",
    SNIK_SNAK: "SNIK_SNAK",
    BASE: "BASE",
    TERMINAL: "TERMINAL",
    ELECTRON: "ELECTRON",
    EXPLOSION_GENERATOR: "EXPLOSION_GENERATOR",
    PORTAL: "PORTAL",
    ONE_WAY_UP: "ONE_WAY_UP",
    ONE_WAY_DOWN: "ONE_WAY_DOWN",
    ONE_WAY_LEFT: "ONE_WAY_LEFT",
    ONE_WAY_RIGHT: "ONE_WAY_RIGHT",
};
/** Dynamic entities that exist per-cell in the spatial index. */
exports.EntityKind = {
    MURPHY: "MURPHY",
    ZONK: "ZONK",
    SNIK_SNAK: "SNIK_SNAK",
    EXPLOSION: "EXPLOSION",
    EXPLOSION_GENERATOR: "EXPLOSION_GENERATOR",
    INFOTRON: "INFOTRON",
    ELECTRON: "ELECTRON",
};
exports.Direction = {
    UP: "UP",
    DOWN: "DOWN",
    LEFT: "LEFT",
    RIGHT: "RIGHT",
};
/** Orthogonal + diagonal, used by Snik Snak pursuit. */
exports.Direction8 = {
    UP: "UP",
    DOWN: "DOWN",
    LEFT: "LEFT",
    RIGHT: "RIGHT",
    UP_LEFT: "UP_LEFT",
    UP_RIGHT: "UP_RIGHT",
    DOWN_LEFT: "DOWN_LEFT",
    DOWN_RIGHT: "DOWN_RIGHT",
};
