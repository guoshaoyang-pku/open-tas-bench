import { SPIKE_HITBOX_THICKNESS, WORLD } from "../constants.mjs";
import { Entity } from "./core/Entity.mjs";
import { Grid } from "./core/Grid.mjs";
import { Hitbox } from "./core/Hitbox.mjs";
export const REFILL_PICKUP_SIZE = 6;
function spikeHitbox(dir) {
    switch(dir){
        case "up":
            return new Hitbox(WORLD.tile, SPIKE_HITBOX_THICKNESS, 0, WORLD.tile - SPIKE_HITBOX_THICKNESS);
        case "down":
            return new Hitbox(WORLD.tile, SPIKE_HITBOX_THICKNESS);
        case "left":
            return new Hitbox(SPIKE_HITBOX_THICKNESS, WORLD.tile, WORLD.tile - SPIKE_HITBOX_THICKNESS, 0);
        case "right":
        default:
            return new Hitbox(SPIKE_HITBOX_THICKNESS, WORLD.tile);
    }
}
export class WorldEntity extends Entity {
    id;
    constructor(id, x = 0, y = 0){
        super(x, y);
        this.id = id;
    }
}
export class CameraControllerEntity extends WorldEntity {
    kind = "cameraController";
    offsetX = 0;
    offsetY = 0;
    anchorX = 0;
    anchorY = 0;
    anchorLerpX = 0;
    anchorLerpY = 0;
    anchorIgnoreX = false;
    anchorIgnoreY = false;
    lockMode = "none";
    upwardMaxY = Number.POSITIVE_INFINITY;
    constructor(id){
        super(id, 0, 0);
        this.collidable = false;
    }
}
export class CameraKillboxEntity extends WorldEntity {
    kind = "cameraKillbox";
    active = true;
    constructor(id, x, y, w, h, active = true){
        super(id, x, y);
        this.active = active;
        this.collidable = active;
        this.collider = new Hitbox(w, h);
    }
    get bounds() {
        return this.collider?.bounds ?? {
            x: this.x,
            y: this.y,
            w: 0,
            h: 0
        };
    }
}
export class SolidTilesEntity extends WorldEntity {
    kind = "solidGrid";
    grid;
    constructor(id, cols, rows){
        super(id, 0, 0);
        this.grid = new Grid(cols, rows, WORLD.tile, WORLD.tile);
        this.collider = this.grid;
    }
}
export class JumpThruTilesEntity extends WorldEntity {
    kind = "jumpThruGrid";
    grid;
    constructor(id, cols, rows){
        super(id, 0, 0);
        this.grid = new Grid(cols, rows, WORLD.tile, WORLD.tile);
        this.collider = this.grid;
    }
}
export class RefillPickupEntity extends WorldEntity {
    kind = "refill";
    type;
    active = true;
    baseY;
    visualOffsetY = 0;
    respawnTimer = 0;
    respawnDelay;
    constructor(id, x, y, type, respawnDelay){
        super(id, x, y);
        this.type = type;
        this.baseY = y;
        this.respawnDelay = respawnDelay;
        this.collider = new Hitbox(REFILL_PICKUP_SIZE, REFILL_PICKUP_SIZE, -REFILL_PICKUP_SIZE / 2, -REFILL_PICKUP_SIZE / 2);
    }
    get visualY() {
        return this.baseY + this.visualOffsetY;
    }
    get bounds() {
        return this.collider?.bounds ?? {
            x: this.x - REFILL_PICKUP_SIZE / 2,
            y: this.y - REFILL_PICKUP_SIZE / 2,
            w: REFILL_PICKUP_SIZE,
            h: REFILL_PICKUP_SIZE
        };
    }
}
export class SpikeHazardEntity extends WorldEntity {
    kind = "spike";
    dir;
    constructor(id, x, y, dir){
        super(id, x, y);
        this.dir = dir;
        this.collider = spikeHitbox(dir);
    }
}
