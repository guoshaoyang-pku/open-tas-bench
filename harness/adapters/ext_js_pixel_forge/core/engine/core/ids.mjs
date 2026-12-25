import { MAX_ENTITIES } from "./constants.mjs";
export const NULL_ENTITY = 0;
export const INDEX_SPAN = 1024;
export const GEN_SPAN = 1048576;
if (MAX_ENTITIES > INDEX_SPAN) {
    throw new Error(`MAX_ENTITIES (${MAX_ENTITIES}) must not exceed INDEX_SPAN (${INDEX_SPAN})`);
}
export function makeEntityId(index, generation) {
    return generation * INDEX_SPAN + index;
}
export function entityIndex(id) {
    return id % INDEX_SPAN;
}
export function entityGeneration(id) {
    return Math.floor(id / INDEX_SPAN);
}
export function nextGeneration(generation) {
    const next = generation + 1;
    return next >= GEN_SPAN ? 1 : next;
}
