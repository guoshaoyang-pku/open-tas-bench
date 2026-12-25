import { Rng } from "../math/rng.mjs";
import { MAX_ENTITIES } from "./constants.mjs";
import { ComponentStore } from "./components.mjs";
import { EntityFlags, hasAll, hasAny, withFlags } from "./flags.mjs";
import { NULL_ENTITY, entityGeneration, entityIndex, makeEntityId, nextGeneration } from "./ids.mjs";
export class World {
    store = new ComponentStore();
    rng;
    tick = 0;
    freeSlots = new Int32Array(MAX_ENTITIES);
    freeCount = MAX_ENTITIES;
    doomed = new Int32Array(MAX_ENTITIES);
    doomedCount = 0;
    constructor(seed = 1){
        this.rng = new Rng(seed);
        this.reset();
    }
    reset() {
        this.tick = 0;
        this.freeCount = MAX_ENTITIES;
        this.doomedCount = 0;
        for(let i = 0; i < MAX_ENTITIES; i++){
            this.freeSlots[i] = MAX_ENTITIES - 1 - i;
            this.store.clear(i);
            this.store.generation[i] = 1;
        }
    }
    spawn(options) {
        if (this.freeCount === 0) return NULL_ENTITY;
        this.freeCount -= 1;
        const index = this.freeSlots[this.freeCount];
        const s = this.store;
        s.clear(index);
        s.kind[index] = options.kind;
        s.x[index] = options.x;
        s.y[index] = options.y;
        s.prevX[index] = options.x;
        s.prevY[index] = options.y;
        s.halfW[index] = options.halfW;
        s.halfH[index] = options.halfH;
        s.face[index] = options.face ?? 1;
        s.hp[index] = options.hp ?? 1;
        s.spawnIndex[index] = options.spawnIndex ?? -1;
        s.flags[index] = withFlags(options.flags ?? 0, EntityFlags.ACTIVE);
        return makeEntityId(index, s.generation[index]);
    }
    despawn(id) {
        const index = this.resolve(id);
        if (index < 0) return;
        const s = this.store;
        if (hasAny(s.flags[index], EntityFlags.DOOMED)) return;
        s.flags[index] = withFlags(s.flags[index], EntityFlags.DOOMED);
        this.doomed[this.doomedCount++] = index;
    }
    sweep() {
        const s = this.store;
        for(let i = 0; i < this.doomedCount; i++){
            const index = this.doomed[i];
            s.generation[index] = nextGeneration(s.generation[index]);
            s.clear(index);
            this.freeSlots[this.freeCount++] = index;
        }
        this.doomedCount = 0;
    }
    isAlive(id) {
        return this.resolve(id) >= 0;
    }
    resolve(id) {
        if (id === NULL_ENTITY) return -1;
        const index = entityIndex(id);
        if (index >= MAX_ENTITIES) return -1;
        if (this.store.generation[index] !== entityGeneration(id)) return -1;
        if (!hasAll(this.store.flags[index], EntityFlags.ACTIVE)) return -1;
        return index;
    }
    idAt(index) {
        return makeEntityId(index, this.store.generation[index]);
    }
    isActive(index) {
        const f = this.store.flags[index];
        return hasAll(f, EntityFlags.ACTIVE) && !hasAny(f, EntityFlags.DOOMED);
    }
    countActive() {
        let n = 0;
        for(let i = 0; i < MAX_ENTITIES; i++)if (this.isActive(i)) n++;
        return n;
    }
    capturePrevious() {
        const s = this.store;
        for(let i = 0; i < MAX_ENTITIES; i++){
            if (!this.isActive(i)) continue;
            s.prevX[i] = s.x[i];
            s.prevY[i] = s.y[i];
        }
    }
}
