"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GameEngine = void 0;
const grid_1 = require("../grid");
const constants_1 = require("../constants");
const types_1 = require("../types");
const types_2 = require("../types");
const direction_1 = require("../direction");
const tiles_1 = require("../tiles/tiles");
const LevelLoader_1 = require("../level/LevelLoader");
const MURPHY_ENTITY = types_2.EntityKind.MURPHY;
const EXPLOSION_LIFETIME_TICKS = 15;
/**
 * The deterministic game engine. Pure: no DOM, no timers, no randomness.
 * Drive it with {@link step} at a fixed rate and observe results via the
 * event bus and {@link buildSnapshot}.
 */
class GameEngine {
    constructor(level, bus, input) {
        this.movers = [];
        this.generators = [];
        this.explosions = new Map();
        this.murphyCarrying = false;
        this.murphyDead = false;
        this.baseOpen = false;
        this.levelComplete = false;
        this.tickCount = 0;
        this.width = level.width;
        this.height = level.height;
        this.grid = new grid_1.Grid(level);
        this.bus = bus;
        this.input = input;
        this.infotronsRemaining = level.infotronCount;
        this.electronsRemaining = countTiles(level, types_1.TileKind.ELECTRON);
        this.portalPairs = level.portalPairs;
        this.murphyX = level.murphySpawn.x;
        this.murphyY = level.murphySpawn.y;
        this.grid.setEntity(this.murphyX, this.murphyY, MURPHY_ENTITY);
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                const kind = this.grid.entityAt(x, y);
                if (kind === types_2.EntityKind.ZONK) {
                    this.movers.push({ kind, x, y, dir: "RIGHT", fallDir: null });
                }
                else if (kind === types_2.EntityKind.SNIK_SNAK) {
                    this.movers.push({ kind, x, y, dir: "UP", fallDir: null });
                }
            }
        }
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                if (this.grid.tileAt(x, y) === types_1.TileKind.EXPLOSION_GENERATOR) {
                    this.generators.push({
                        x,
                        y,
                        reach: { UP: 0, DOWN: 0, LEFT: 0, RIGHT: 0 },
                        pulseTick: 0,
                    });
                }
            }
        }
    }
    get tick() {
        return this.tickCount;
    }
    get murphyPosition() {
        return { x: this.murphyX, y: this.murphyY };
    }
    get murphyAlive() {
        return !this.murphyDead;
    }
    get infotronsLeft() {
        return this.infotronsRemaining;
    }
    get electronsLeft() {
        return this.electronsRemaining;
    }
    get isBaseOpen() {
        return this.baseOpen;
    }
    get murphyCarriesElectron() {
        return this.murphyCarrying;
    }
    get isLevelComplete() {
        return this.levelComplete;
    }
    /** Advance the simulation by one fixed tick. */
    step() {
        if (this.levelComplete)
            return;
        this.tickCount++;
        if (this.murphyAlive && this.tickCount % constants_1.MURPHY_STEP_TICKS === 0) {
            const dir = this.input.poll();
            if (dir)
                this.tryMoveMurphy(dir);
        }
        if (this.tickCount % constants_1.ZONK_STEP_TICKS === 0) {
            for (const mover of this.movers) {
                if (mover.kind === types_2.EntityKind.ZONK)
                    this.stepZonk(mover);
            }
        }
        if (this.tickCount % constants_1.SNIK_SNAK_STEP_TICKS === 0) {
            for (const mover of this.movers) {
                if (mover.kind === types_2.EntityKind.SNIK_SNAK)
                    this.stepSnikSnak(mover);
            }
        }
        this.stepExplosions();
        // Death check after movement.
        if (this.murphyAlive) {
            const here = this.grid.entityAt(this.murphyX, this.murphyY);
            if (here === types_2.EntityKind.ZONK ||
                here === types_2.EntityKind.SNIK_SNAK ||
                this.explosions.has(cellKey(this.murphyX, this.murphyY))) {
                this.killMurphy();
            }
        }
    }
    tryMoveMurphy(dir) {
        const d = (0, direction_1.directionDelta)(dir);
        const nx = this.murphyX + d.x;
        const ny = this.murphyY + d.y;
        if (!this.grid.inBounds(nx, ny))
            return;
        const tile = this.grid.tileAt(nx, ny);
        if (!(0, tiles_1.isPassableTile)(tile, dir))
            return;
        const occupant = this.grid.entityAt(nx, ny);
        if (occupant === types_2.EntityKind.ZONK || occupant === types_2.EntityKind.SNIK_SNAK) {
            this.killMurphy();
            return;
        }
        if (occupant === MURPHY_ENTITY || occupant === types_2.EntityKind.EXPLOSION)
            return;
        // Commit the move.
        this.grid.setEntity(this.murphyX, this.murphyY, null);
        this.murphyX = nx;
        this.murphyY = ny;
        this.grid.setEntity(nx, ny, MURPHY_ENTITY);
        this.handleCellContents(nx, ny, tile);
        // Teleport through portals, preserving travel direction.
        if (tile === types_1.TileKind.PORTAL) {
            const target = this.portalExit(nx, ny);
            if (target) {
                const tx = target.x + d.x;
                const ty = target.y + d.y;
                if (this.grid.inBounds(tx, ty) && (0, tiles_1.isPassableTile)(this.grid.tileAt(tx, ty), dir)) {
                    this.grid.setEntity(nx, ny, null);
                    this.murphyX = tx;
                    this.murphyY = ty;
                    this.grid.setEntity(tx, ty, MURPHY_ENTITY);
                    this.handleCellContents(tx, ty, this.grid.tileAt(tx, ty));
                }
            }
        }
        if (tile === types_1.TileKind.BASE && this.baseOpen) {
            this.levelComplete = true;
            this.bus.emit({ type: "levelComplete", score: 0, levelIndex: 0 });
        }
    }
    /** Handle collecting items and depositing electrons on a cell the player occupies. */
    handleCellContents(x, y, tile) {
        if (tile === types_1.TileKind.INFOTRON) {
            this.grid.setTile(x, y, types_1.TileKind.EMPTY);
            this.infotronsRemaining--;
            this.bus.emit({ type: "infotronCollected", remaining: this.infotronsRemaining });
            if (this.infotronsRemaining === 0 && !this.baseOpen) {
                this.baseOpen = true;
                this.bus.emit({ type: "baseOpened" });
            }
        }
        else if (tile === types_1.TileKind.ELECTRON) {
            this.grid.setTile(x, y, types_1.TileKind.EMPTY);
            this.electronsRemaining--;
            this.murphyCarrying = true;
        }
        else if (tile === types_1.TileKind.TERMINAL && this.murphyCarrying) {
            this.murphyCarrying = false;
            this.bus.emit({ type: "electronDeposited", remaining: this.electronsRemaining });
        }
    }
    portalExit(x, y) {
        for (const [a, b] of this.portalPairs) {
            if (a.x === x && a.y === y)
                return b;
            if (b.x === x && b.y === y)
                return a;
        }
        return null;
    }
    killMurphy() {
        if (this.murphyDead)
            return;
        this.murphyDead = true;
        this.grid.setEntity(this.murphyX, this.murphyY, null);
        this.bus.emit({ type: "murphyDied" });
    }
    // ---- Zonk physics ----
    stepZonk(m) {
        if (this.grid.entityAt(m.x, m.y) !== types_2.EntityKind.ZONK)
            return;
        // Fall: if the cell below is free (not solid, no blocking entity), fall one cell.
        if (this.canZonkEnter(m.x, m.y + 1, "DOWN")) {
            m.fallDir = "DOWN";
            this.grid.moveEntity(m.x, m.y, m.x, m.y + 1);
            m.y += 1;
            return;
        }
        // On the ground: if we were falling, flip to horizontal bounce.
        if (m.fallDir !== null) {
            m.fallDir = null;
            if (m.dir === null)
                m.dir = "RIGHT";
            return;
        }
        // Horizontal travel.
        const d = (0, direction_1.directionDelta)(m.dir);
        const nx = m.x + d.x;
        const ny = m.y + d.y;
        if (this.canZonkEnter(nx, ny, m.dir)) {
            this.grid.moveEntity(m.x, m.y, nx, ny);
            m.x = nx;
            m.y = ny;
            // Rolled off the edge: start falling next tick.
        }
        else {
            m.dir = (0, direction_1.opposite)(m.dir);
        }
    }
    /** Zonk can enter a cell if it's in bounds, passable, and free of blockers. */
    canZonkEnter(x, y, dir) {
        if (!this.grid.inBounds(x, y))
            return false;
        if ((0, tiles_1.isSolidTile)(this.grid.tileAt(x, y), dir))
            return false;
        const occupant = this.grid.entityAt(x, y);
        return occupant === null || occupant === types_2.EntityKind.ZONK;
    }
    // ---- Snik Snak AI ----
    stepSnikSnak(m) {
        if (this.grid.entityAt(m.x, m.y) !== types_2.EntityKind.SNIK_SNAK)
            return;
        if (this.murphyDead)
            return;
        // Greedy pursuit of Murphy on the 8-direction lattice, wall-avoiding.
        let best = null;
        let bestDist = Number.POSITIVE_INFINITY;
        for (const d8 of direction_1.ALL_DIRECTIONS8) {
            const d = (0, direction_1.direction8Delta)(d8);
            const nx = m.x + d.x;
            const ny = m.y + d.y;
            if (!this.grid.inBounds(nx, ny))
                continue;
            if ((0, tiles_1.isSolidTile)(this.grid.tileAt(nx, ny), (0, direction_1.fromDir8)(d8)))
                continue;
            const occupant = this.grid.entityAt(nx, ny);
            // Murphy's cell is a valid target; other movers and explosions block.
            if (occupant !== null &&
                occupant !== types_2.EntityKind.ZONK &&
                occupant !== types_2.EntityKind.SNIK_SNAK &&
                occupant !== MURPHY_ENTITY) {
                continue;
            }
            const dist = Math.abs(nx - this.murphyX) + Math.abs(ny - this.murphyY);
            if (dist < bestDist) {
                bestDist = dist;
                best = d8;
            }
        }
        if (best === null)
            return;
        const d = (0, direction_1.direction8Delta)(best);
        const nx = m.x + d.x;
        const ny = m.y + d.y;
        const occupant = this.grid.entityAt(nx, ny);
        if (occupant === MURPHY_ENTITY) {
            this.killMurphy();
            return;
        }
        if (occupant === types_2.EntityKind.ZONK || occupant === types_2.EntityKind.SNIK_SNAK)
            return;
        this.grid.moveEntity(m.x, m.y, nx, ny);
        m.x = nx;
        m.y = ny;
        if (nx === this.murphyX && ny === this.murphyY && !this.murphyDead) {
            this.killMurphy();
        }
    }
    // ---- Explosions ----
    stepExplosions() {
        for (const gen of this.generators) {
            gen.pulseTick++;
            if (gen.pulseTick % constants_1.GENERATOR_PULSE_TICKS === 0) {
                this.advanceReach(gen, "UP");
                this.advanceReach(gen, "DOWN");
                this.advanceReach(gen, "LEFT");
                this.advanceReach(gen, "RIGHT");
            }
        }
        for (const key of this.explosions.keys()) {
            const { x, y } = unkey(key);
            const expiry = this.explosions.get(key);
            if (expiry <= this.tickCount) {
                this.explosions.delete(key);
                continue;
            }
            const tile = this.grid.tileAt(x, y);
            if ((0, tiles_1.isDestructible)(tile))
                this.grid.setTile(x, y, types_1.TileKind.EMPTY);
            const ent = this.grid.entityAt(x, y);
            if (ent === types_2.EntityKind.ZONK ||
                ent === types_2.EntityKind.SNIK_SNAK ||
                ent === types_2.EntityKind.INFOTRON ||
                ent === types_2.EntityKind.ELECTRON) {
                this.grid.setEntity(x, y, null);
            }
        }
    }
    advanceReach(gen, dir) {
        const next = gen.reach[dir] + 1;
        const d = (0, direction_1.directionDelta)(dir);
        const x = gen.x + d.x * next;
        const y = gen.y + d.y * next;
        if (!this.grid.inBounds(x, y))
            return;
        const tile = this.grid.tileAt(x, y);
        // Solid, non-destructible tiles block the blast; everything else burns.
        if ((0, tiles_1.isSolidTile)(tile, dir) && !(0, tiles_1.isDestructible)(tile))
            return;
        gen.reach[dir] = next;
        this.explosions.set(cellKey(x, y), this.tickCount + EXPLOSION_LIFETIME_TICKS);
    }
    // ---- Snapshot ----
    /** Build a renderer-friendly snapshot of the current state. */
    buildSnapshot() {
        const zonkPositions = [];
        const snikSnakPositions = [];
        for (const m of this.movers) {
            if (m.kind === types_2.EntityKind.ZONK)
                zonkPositions.push({ x: m.x, y: m.y });
            else
                snikSnakPositions.push({ x: m.x, y: m.y });
        }
        const explosionPositions = [];
        for (const key of this.explosions.keys()) {
            explosionPositions.push(unkey(key));
        }
        return {
            tiles: this.grid.tileBuffer.slice(),
            width: this.width,
            height: this.height,
            murphyPos: { x: this.murphyX, y: this.murphyY },
            murphyVisible: !this.murphyDead,
            zonkPositions,
            snikSnakPositions,
            explosionPositions,
            infotronCount: this.infotronsRemaining,
            terminalFilled: !this.murphyCarrying,
            baseOpen: this.baseOpen,
            tick: this.tickCount,
        };
    }
}
exports.GameEngine = GameEngine;
function cellKey(x, y) {
    return y * 100000 + x;
}
function unkey(key) {
    return { x: key % 100000, y: Math.floor(key / 100000) };
}
function countTiles(level, kind) {
    const id = LevelLoader_1.TILE_ID[kind];
    let count = 0;
    for (let i = 0; i < level.tiles.length; i++) {
        if (level.tiles[i] === id)
            count++;
    }
    return count;
}
