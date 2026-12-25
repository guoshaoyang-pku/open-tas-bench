import { Entity } from "./Entity.mjs";
function constructorChain(entity) {
    const types = [];
    let proto = Object.getPrototypeOf(entity);
    while(proto !== null){
        const ctor = proto.constructor;
        if (ctor === undefined || ctor === Object) {
            break;
        }
        types.push(ctor);
        if (ctor === Entity) {
            break;
        }
        proto = Object.getPrototypeOf(proto);
    }
    return types;
}
export class Tracker {
    entities = new Map();
    track(entity) {
        for (const type of constructorChain(entity)){
            const bucket = this.entities.get(type);
            if (bucket !== undefined) {
                bucket.push(entity);
            } else {
                this.entities.set(type, [
                    entity
                ]);
            }
        }
    }
    untrack(entity) {
        for (const type of constructorChain(entity)){
            const bucket = this.entities.get(type);
            if (bucket === undefined) {
                continue;
            }
            const index = bucket.indexOf(entity);
            if (index >= 0) {
                bucket.splice(index, 1);
            }
        }
    }
    getEntity(type) {
        const bucket = this.entities.get(type);
        if (bucket === undefined || bucket.length === 0) {
            return null;
        }
        return bucket[0];
    }
    getEntities(type) {
        const bucket = this.entities.get(type);
        if (bucket === undefined) {
            return [];
        }
        return bucket;
    }
}
