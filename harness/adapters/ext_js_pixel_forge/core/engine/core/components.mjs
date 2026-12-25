import { MAX_ENTITIES, SCRATCH_SLOTS } from "./constants.mjs";
export class ComponentStore {
    capacity = MAX_ENTITIES;
    generation = new Uint32Array(MAX_ENTITIES);
    kind = new Uint16Array(MAX_ENTITIES);
    flags = new Uint32Array(MAX_ENTITIES);
    x = new Int32Array(MAX_ENTITIES);
    y = new Int32Array(MAX_ENTITIES);
    vx = new Int32Array(MAX_ENTITIES);
    vy = new Int32Array(MAX_ENTITIES);
    halfW = new Int32Array(MAX_ENTITIES);
    halfH = new Int32Array(MAX_ENTITIES);
    prevX = new Int32Array(MAX_ENTITIES);
    prevY = new Int32Array(MAX_ENTITIES);
    state = new Uint8Array(MAX_ENTITIES);
    timer = new Int16Array(MAX_ENTITIES);
    face = new Int8Array(MAX_ENTITIES);
    hp = new Int8Array(MAX_ENTITIES);
    ground = new Int32Array(MAX_ENTITIES);
    link = new Int32Array(MAX_ENTITIES);
    spawnIndex = new Int32Array(MAX_ENTITIES);
    scratch = new Int32Array(MAX_ENTITIES * SCRATCH_SLOTS);
    clear(index) {
        this.kind[index] = 0;
        this.flags[index] = 0;
        this.x[index] = 0;
        this.y[index] = 0;
        this.vx[index] = 0;
        this.vy[index] = 0;
        this.halfW[index] = 0;
        this.halfH[index] = 0;
        this.prevX[index] = 0;
        this.prevY[index] = 0;
        this.state[index] = 0;
        this.timer[index] = 0;
        this.face[index] = 1;
        this.hp[index] = 0;
        this.ground[index] = 0;
        this.link[index] = 0;
        this.spawnIndex[index] = -1;
        const base = index * SCRATCH_SLOTS;
        for(let i = 0; i < SCRATCH_SLOTS; i++)this.scratch[base + i] = 0;
    }
}
export function scratchIndex(entityIndex, slot) {
    return entityIndex * SCRATCH_SLOTS + slot;
}
