import { AREA_H, AREA_MAX_W } from "../engine/core/constants.mjs";
export const FORMAT_VERSION = 1;
export const MIN_READER_VERSION = 1;
export const PART_SPAN = 4096;
export function makeCell(part, variant = 0) {
    return part + variant * PART_SPAN;
}
export function cellPart(cell) {
    return cell % PART_SPAN;
}
export function cellVariant(cell) {
    return Math.floor(cell / PART_SPAN);
}
export const DEFAULT_AREA_W = 120;
export const DEFAULT_AREA_H = AREA_H;
export const MAX_AREA_W = AREA_MAX_W;
export const MARKER_START = "startMarker";
export const MARKER_GOAL = "goalPole";
export function createEmptyLevel(id, title = "My level") {
    const w = DEFAULT_AREA_W;
    const h = DEFAULT_AREA_H;
    const tiles = new Array(w * h).fill(0);
    const floorTop = h - 5;
    for(let ty = floorTop; ty < h; ty++){
        for(let tx = 0; tx < w; tx++)tiles[ty * w + tx] = makeCell(1);
    }
    return {
        format: FORMAT_VERSION,
        minReader: MIN_READER_VERSION,
        id,
        title,
        timeLimit: 300,
        areas: [
            {
                w,
                h,
                tiles,
                objects: [
                    {
                        id: 1,
                        part: MARKER_START,
                        tx: 3,
                        ty: floorTop - 1
                    },
                    {
                        id: 2,
                        part: MARKER_GOAL,
                        tx: 28,
                        ty: floorTop - 1
                    }
                ]
            }
        ]
    };
}
export function contentHash(doc) {
    let hash = 0x811c9dc5;
    const mix = (n)=>{
        hash ^= n & 0xff;
        hash = Math.imul(hash, 0x01000193) >>> 0;
        hash ^= n >>> 8 & 0xff;
        hash = Math.imul(hash, 0x01000193) >>> 0;
    };
    for (const area of doc.areas){
        mix(area.w);
        mix(area.h);
        for (const cell of area.tiles)mix(cell);
        for (const obj of area.objects){
            mix(obj.tx);
            mix(obj.ty);
            for(let i = 0; i < obj.part.length; i++)mix(obj.part.charCodeAt(i));
        }
    }
    mix(doc.timeLimit);
    return hash.toString(16).padStart(8, "0");
}
