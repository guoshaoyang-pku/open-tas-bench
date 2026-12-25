import { SPIKE_RENDER_HEIGHT, WORLD } from "../constants.mjs";
import { TILE_EMPTY, TILE_JUMP_THROUGH, TILE_SOLID } from "../grid.mjs";
import { stepTimer, toFloat } from "../player/math.mjs";

import { Collider } from "./core/Collider.mjs";
import { Entity } from "./core/Entity.mjs";
import { Tracker } from "./core/Tracker.mjs";
import { CameraControllerEntity, CameraKillboxEntity, JumpThruTilesEntity, RefillPickupEntity, SolidTilesEntity, SpikeHazardEntity, WorldEntity } from "./runtime.mjs";

const REFILL_RESPAWN_TIME = 2.5;
const REFILL_BOB_AMPLITUDE = WORLD.tile * 0.1;
const SPIKE_SIZE = WORLD.tile;
const SPIKE_HEIGHT = SPIKE_RENDER_HEIGHT;
export class EntityWorld {
    cols;
    rows;
    data;
    tracker = new Tracker();
    entities = [];
    cameraController;
    solidTiles;
    jumpThruTiles;
    nextEntityId = 1;
    constructor(cols, rows, specs){
        this.cols = cols;
        this.rows = rows;
        this.data = new Uint8Array(cols * rows);
        this.data.fill(TILE_EMPTY);
        this.cameraController = this.addEntity(new CameraControllerEntity(this.nextId()));
        this.solidTiles = this.addEntity(new SolidTilesEntity(this.nextId(), cols, rows));
        this.jumpThruTiles = this.addEntity(new JumpThruTilesEntity(this.nextId(), cols, rows));
        for (const spec of specs){
            this.addSpec(spec);
        }
    }
    static fromSpecs(cols, rows, specs) {
        return new EntityWorld(cols, rows, specs);
    }
    get refills() {
        return this.getEntities(RefillPickupEntity);
    }
    get spikes() {
        return this.getEntities(SpikeHazardEntity);
    }
    get cameraKillboxes() {
        return this.getEntities(CameraKillboxEntity);
    }
    update(dt, timeSeconds) {
        for (const refill of this.refills){
            if (!refill.active) {
                refill.respawnTimer = stepTimer(refill.respawnTimer, dt);
                if (refill.respawnTimer === 0) {
                    refill.active = true;
                    refill.collidable = true;
                }
            }
            const bob = Math.sin(timeSeconds * 4 + refill.x * 0.05) * REFILL_BOB_AMPLITUDE;
            refill.visualOffsetY = bob;
        }
    }
    resetTransientState() {
        for (const refill of this.refills){
            refill.active = true;
            refill.collidable = true;
            refill.respawnTimer = 0;
            refill.visualOffsetY = 0;
        }
    }
    collideSolidAt(x, y, w, h) {
        return this.solidTiles.grid.collidesRectValues(x, y, w, h);
    }
    collideAt(x, y, w, h, fromY, movingDown) {
        const left = Math.floor(x / WORLD.tile);
        const right = Math.floor((x + w - 1) / WORLD.tile);
        const top = Math.floor(y / WORLD.tile);
        const bottom = Math.floor((y + h - 1) / WORLD.tile);
        const beforeBottom = fromY + h;
        const afterBottom = y + h;
        for(let row = top; row <= bottom; row++){
            for(let col = left; col <= right; col++){
                const tile = this.tileAtCell(col, row);
                if (tile === TILE_SOLID) {
                    return true;
                }
                if (!movingDown || tile !== TILE_JUMP_THROUGH) {
                    continue;
                }
                const tileTop = row * WORLD.tile;
                const crossedTop = beforeBottom <= tileTop && afterBottom > tileTop;
                if (crossedTop) {
                    return true;
                }
            }
        }
        return false;
    }
    wallDirAt(x, y, w, h) {
        if (this.collideSolidAt(x - 1, y, w, h)) return -1;
        if (this.collideSolidAt(x + 1, y, w, h)) return 1;
        return 0;
    }
    probeGround(x, y, w, h) {
        const nextY = y + 1;
        const left = Math.floor(x / WORLD.tile);
        const right = Math.floor((x + w - 1) / WORLD.tile);
        const row = Math.floor((nextY + h - 1) / WORLD.tile);
        const beforeBottom = y + h;
        const afterBottom = nextY + h;
        let onJumpThrough = false;
        for(let col = left; col <= right; col++){
            const tile = this.tileAtCell(col, row);
            if (tile === TILE_SOLID) {
                return {
                    onGround: true,
                    onJumpThrough: false
                };
            }
            if (tile !== TILE_JUMP_THROUGH) {
                continue;
            }
            const tileTop = row * WORLD.tile;
            const crossedTop = beforeBottom <= tileTop && afterBottom > tileTop;
            if (crossedTop) {
                onJumpThrough = true;
            }
        }
        return {
            onGround: onJumpThrough,
            onJumpThrough
        };
    }
    overlapsJumpThrough(x, y, w, h) {
        return this.jumpThruTiles.grid.collidesRectValues(x, y, w, h);
    }
    findJumpThruTop(x, y, w, h, maxNudge) {
        const left = Math.floor(x / WORLD.tile);
        const right = Math.floor((x + w - 1) / WORLD.tile);
        const top = Math.floor(y / WORLD.tile);
        const bottom = Math.floor((y + h - 1) / WORLD.tile);
        const bodyBottom = y + h;
        let bestY = null;
        for(let row = top; row <= bottom; row++){
            for(let col = left; col <= right; col++){
                if (this.tileAtCell(col, row) !== TILE_JUMP_THROUGH) {
                    continue;
                }
                const tileTop = row * WORLD.tile;
                const penetration = bodyBottom - tileTop;
                if (penetration <= 0 || penetration > maxNudge) {
                    continue;
                }
                if (bestY === null || tileTop > bestY) {
                    bestY = tileTop;
                }
            }
        }
        return bestY;
    }
    consumeTouchingRefills(playerBounds, tryConsume) {
        const consumed = [];
        for (const refill of this.refills){
            if (!refill.active) {
                continue;
            }
            const pickupBox = refill.bounds;
            if (!this.overlapAabb(playerBounds, pickupBox)) {
                continue;
            }
            if (!tryConsume(refill.type)) {
                continue;
            }
            refill.active = false;
            refill.collidable = false;
            refill.respawnTimer = toFloat(refill.respawnDelay);
            consumed.push(refill);
        }
        return consumed;
    }
    overlapsSpike(bounds) {
        return this.collideCheck(SpikeHazardEntity, bounds);
    }
    collidesWithSpike(hurtbox, vx = 0, vy = 0) {
        for (const spike of this.spikes){
            if (!spike.collidable || this.isSafeFromSpike(spike, vx, vy)) {
                continue;
            }
            if (!spike.collider?.collidesRect(hurtbox)) {
                continue;
            }
            if (spike.dir === "up" && hurtbox.y + hurtbox.h > spike.collider.absoluteBottom) {
                continue;
            }
            return spike;
        }
        return null;
    }
    collidesWithSpikeAt(x, y, w, h, vx, vy) {
        return this.collidesWithSpike({
            x,
            y,
            w,
            h
        }, vx, vy) !== null;
    }
    getEntity(type) {
        return this.tracker.getEntity(type);
    }
    getEntities(type) {
        return this.tracker.getEntities(type);
    }
    collideCheck(type, target) {
        return this.collideFirst(type, target) !== null;
    }
    collideFirst(type, target) {
        for (const entity of this.getEntities(type)){
            if (!entity.collidable || entity.collider === null) {
                continue;
            }
            if (this.targetCollides(entity.collider, target)) {
                return entity;
            }
        }
        return null;
    }
    collideAll(type, target) {
        const hits = [];
        for (const entity of this.getEntities(type)){
            if (!entity.collidable || entity.collider === null) {
                continue;
            }
            if (this.targetCollides(entity.collider, target)) {
                hits.push(entity);
            }
        }
        return hits;
    }
    setCameraKillboxes(killboxes) {
        this.clearCameraKillboxes();
        for (const box of killboxes){
            this.addEntity(new CameraKillboxEntity(this.nextId(), box.x, box.y, box.w, box.h, box.active !== false));
        }
    }
    clearCameraKillboxes() {
        for (const killbox of [
            ...this.cameraKillboxes
        ]){
            this.removeEntity(killbox);
        }
    }
    addSpec(spec) {
        if (spec.kind === "solidTile" || spec.kind === "jumpThruTile") {
            this.addTile(spec.kind, spec.col, spec.row);
            return;
        }
        if (spec.kind === "refill") {
            this.addEntity(new RefillPickupEntity(this.nextId(), spec.x, spec.y, spec.type, REFILL_RESPAWN_TIME));
            return;
        }
        this.addEntity(new SpikeHazardEntity(this.nextId(), spec.col * WORLD.tile, spec.row * WORLD.tile, spec.dir));
    }
    addTile(kind, col, row) {
        const idx = row * this.cols + col;
        if (kind === "solidTile") {
            this.data[idx] = TILE_SOLID;
            this.solidTiles.grid.setCell(col, row, true);
            return;
        }
        this.data[idx] = TILE_JUMP_THROUGH;
        this.jumpThruTiles.grid.setCell(col, row, true);
    }
    addEntity(entity) {
        this.entities.push(entity);
        this.tracker.track(entity);
        return entity;
    }
    removeEntity(entity) {
        const index = this.entities.indexOf(entity);
        if (index >= 0) {
            this.entities.splice(index, 1);
        }
        this.tracker.untrack(entity);
        entity.collider = null;
    }
    nextId() {
        const id = this.nextEntityId;
        this.nextEntityId++;
        return id;
    }
    targetCollides(source, target) {
        if (target instanceof Entity) {
            if (!target.collidable || target.collider === null) {
                return false;
            }
            return source.collides(target.collider);
        }
        if (target instanceof Collider) {
            return source.collides(target);
        }
        return source.collidesRect(target);
    }
    tileAtCell(col, row) {
        if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) {
            return TILE_EMPTY;
        }
        return this.data[row * this.cols + col];
    }
    isSafeFromSpike(spike, vx, vy) {
        switch(spike.dir){
            case "up":
                return vy < 0;
            case "down":
                return vy > 0;
            case "left":
                return vx < 0;
            case "right":
            default:
                return vx > 0;
        }
    }
    overlapAabb(a, b) {
        return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    }
}
export function spikeTrianglePoints(spike) {
    const tris = spikeTriangles(spike);
    return tris[0];
}
export function spikeTriangles(spike) {
    const x = spike.x;
    const y = spike.y;
    const s = SPIKE_SIZE;
    const half = s * 0.5;
    const quarter = s * 0.25;
    const h = SPIKE_HEIGHT;
    const dir = spike.dir;
    if (dir === "up") {
        return [
            [
                {
                    x,
                    y: y + s
                },
                {
                    x: x + quarter,
                    y: y + s - h
                },
                {
                    x: x + half,
                    y: y + s
                }
            ],
            [
                {
                    x: x + half,
                    y: y + s
                },
                {
                    x: x + quarter * 3,
                    y: y + s - h
                },
                {
                    x: x + s,
                    y: y + s
                }
            ]
        ];
    }
    if (dir === "down") {
        return [
            [
                {
                    x,
                    y
                },
                {
                    x: x + quarter,
                    y: y + h
                },
                {
                    x: x + half,
                    y
                }
            ],
            [
                {
                    x: x + half,
                    y
                },
                {
                    x: x + quarter * 3,
                    y: y + h
                },
                {
                    x: x + s,
                    y
                }
            ]
        ];
    }
    if (dir === "left") {
        return [
            [
                {
                    x: x + s,
                    y
                },
                {
                    x: x + s - h,
                    y: y + quarter
                },
                {
                    x: x + s,
                    y: y + half
                }
            ],
            [
                {
                    x: x + s,
                    y: y + half
                },
                {
                    x: x + s - h,
                    y: y + quarter * 3
                },
                {
                    x: x + s,
                    y: y + s
                }
            ]
        ];
    }
    return [
        [
            {
                x,
                y
            },
            {
                x: x + h,
                y: y + quarter
            },
            {
                x,
                y: y + half
            }
        ],
        [
            {
                x,
                y: y + half
            },
            {
                x: x + h,
                y: y + quarter * 3
            },
            {
                x,
                y: y + s
            }
        ]
    ];
}
