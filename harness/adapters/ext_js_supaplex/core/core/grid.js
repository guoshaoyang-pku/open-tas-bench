"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Grid = void 0;
const types_1 = require("./types");
const LevelLoader_1 = require("./level/LevelLoader");
/**
 * The live game grid. Holds the mutable tile array plus a per-cell entity
 * slot for dynamic objects (movers and items). Each cell holds at most one
 * entity; collectibles are stored as tiles and "collected" when a mover
 * enters their cell.
 */
class Grid {
    constructor(level) {
        this.width = level.width;
        this.height = level.height;
        this.tiles = new Uint8Array(level.tiles);
        this.entity = new Array(level.tiles.length).fill(null);
        // Promote static spawn tiles into entity slots and clear them from the tile layer.
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                const tile = this.tileAt(x, y);
                if (tile === types_1.TileKind.MURPHY || tile === types_1.TileKind.ZONK || tile === types_1.TileKind.SNIK_SNAK) {
                    this.setTile(x, y, types_1.TileKind.EMPTY);
                    this.entity[y * this.width + x] = toEntityKind(tile);
                }
            }
        }
    }
    idx(x, y) {
        return y * this.width + x;
    }
    inBounds(x, y) {
        return x >= 0 && y >= 0 && x < this.width && y < this.height;
    }
    tileAt(x, y) {
        if (!this.inBounds(x, y))
            return types_1.TileKind.WALL;
        return LevelLoader_1.TILE_FROM_ID[this.tiles[this.idx(x, y)]];
    }
    setTile(x, y, kind) {
        if (this.inBounds(x, y)) {
            this.tiles[this.idx(x, y)] = LevelLoader_1.TILE_ID[kind];
        }
    }
    entityAt(x, y) {
        if (!this.inBounds(x, y))
            return null;
        return this.entity[this.idx(x, y)] ?? null;
    }
    /** Read-only view of the live tile buffer. */
    get tileBuffer() {
        return this.tiles;
    }
    setEntity(x, y, kind) {
        if (this.inBounds(x, y)) {
            this.entity[this.idx(x, y)] = kind;
        }
    }
    /** Move an entity from one cell to another (no validation). */
    moveEntity(fromX, fromY, toX, toY) {
        const kind = this.entityAt(fromX, fromY);
        this.setEntity(fromX, fromY, null);
        this.setEntity(toX, toY, kind);
    }
    /** Count live entities of a kind. */
    countEntities(kind) {
        let count = 0;
        for (const e of this.entity) {
            if (e === kind)
                count++;
        }
        return count;
    }
    /** Whether any entity of a kind exists. */
    hasEntity(kind) {
        return this.entity.includes(kind);
    }
    /** First cell containing an entity kind, or null. */
    findEntity(kind) {
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                if (this.entityAt(x, y) === kind)
                    return { x, y };
            }
        }
        return null;
    }
}
exports.Grid = Grid;
/** Map a spawn tile kind to its dynamic entity kind. */
function toEntityKind(tile) {
    switch (tile) {
        case types_1.TileKind.MURPHY:
            return "MURPHY";
        case types_1.TileKind.ZONK:
            return "ZONK";
        case types_1.TileKind.SNIK_SNAK:
            return "SNIK_SNAK";
        default:
            throw new Error(`Tile ${tile} is not a spawnable entity`);
    }
}
