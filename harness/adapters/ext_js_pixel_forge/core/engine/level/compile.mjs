import { fromTiles } from "../math/fixed.mjs";
import { TileFlags } from "../core/flags.mjs";
import { Tilemap } from "../collision/tilemap.mjs";
import { Shape } from "../collision/tileShapes.mjs";
import { MARKER_GOAL, MARKER_START, cellPart } from "../../format/level.mjs";
import { isPipeMouth, partByKey, partById } from "../../format/parts.mjs";
const FALLBACK_SPAWN_TX = 3;
const FALLBACK_SPAWN_TY = 3;
const PIPE_TILE = 9;
function mouthDir(parts, w, h, tx, ty) {
    const at = (x, y)=>x < 0 || y < 0 || x >= w || y >= h ? 0 : parts[y * w + x];
    if (at(tx, ty + 1) === PIPE_TILE) return "down";
    if (at(tx, ty - 1) === PIPE_TILE) return "up";
    if (at(tx - 1, ty) === PIPE_TILE) return "left";
    if (at(tx + 1, ty) === PIPE_TILE) return "right";
    if (at(tx, ty + 1) !== 0) return "down";
    if (at(tx - 1, ty) !== 0) return "left";
    if (at(tx + 1, ty) !== 0) return "right";
    if (at(tx, ty - 1) !== 0) return "up";
    return null;
}
function isPipeEnd(parts, w, h, tx, ty) {
    const at = (x, y)=>x < 0 || y < 0 || x >= w || y >= h ? 0 : parts[y * w + x];
    const sides = [
        {
            dx: 0,
            dy: -1
        },
        {
            dx: 0,
            dy: 1
        },
        {
            dx: -1,
            dy: 0
        },
        {
            dx: 1,
            dy: 0
        }
    ];
    const joined = sides.filter((s)=>at(tx + s.dx, ty + s.dy) === PIPE_TILE);
    if (joined.length > 1) return false;
    if (joined.length === 0) return at(tx, ty - 1) === 0;
    const away = joined[0];
    return at(tx - away.dx, ty - away.dy) === 0;
}
function opposite(dir) {
    return dir === "down" ? "up" : dir === "up" ? "down" : dir === "left" ? "right" : "left";
}
function linkPipes(mouths, parts, w, h) {
    const links = [];
    for (const [partId, cells] of mouths){
        if (cells.length < 2) continue;
        const [a, b] = cells;
        const da = mouthDir(parts, w, h, a.tx, a.ty);
        const db = mouthDir(parts, w, h, b.tx, b.ty);
        if (!da || !db) continue;
        links.push({
            partId,
            tx: a.tx,
            ty: a.ty,
            dir: da,
            toTx: b.tx,
            toTy: b.ty,
            exitDir: opposite(db)
        });
        links.push({
            partId,
            tx: b.tx,
            ty: b.ty,
            dir: db,
            toTx: a.tx,
            toTy: a.ty,
            exitDir: opposite(da)
        });
    }
    return links;
}
export function compileArea(area) {
    const map = new Tilemap(area.w, area.h);
    const parts = new Uint16Array(area.w * area.h);
    const unknown = new Set();
    for(let ty = 0; ty < area.h; ty++){
        for(let tx = 0; tx < area.w; tx++){
            const cell = area.tiles[ty * area.w + tx] ?? 0;
            if (cell === 0) continue;
            const partId = cellPart(cell);
            const def = partById(partId);
            if (!def) {
                unknown.add(partId);
                continue;
            }
            map.set(tx, ty, def.shape, def.flags);
            parts[ty * area.w + tx] = partId;
        }
    }
    let spawnTx = FALLBACK_SPAWN_TX;
    let spawnTy = FALLBACK_SPAWN_TY;
    let goalTx = area.w - 4;
    let goalTy = FALLBACK_SPAWN_TY;
    const spawns = [];
    const stackCount = new Map();
    const mouths = new Map();
    for (const obj of area.objects){
        if (obj.part === MARKER_START) {
            spawnTx = obj.tx;
            spawnTy = obj.ty;
            continue;
        }
        if (obj.part === MARKER_GOAL) {
            goalTx = obj.tx;
            goalTy = obj.ty;
            continue;
        }
        const def = partByKey(obj.part);
        if (!def) {
            unknown.add(-1);
            continue;
        }
        if (isPipeMouth(def.id)) {
            const list = mouths.get(def.id) ?? [];
            list.push({
                tx: obj.tx,
                ty: obj.ty
            });
            mouths.set(def.id, list);
            continue;
        }
        if (def.plane === "object") {
            const stack = stackCount.get(obj.ty * area.w + obj.tx) ?? 0;
            stackCount.set(obj.ty * area.w + obj.tx, stack + 1);
            spawns.push({
                partId: def.id,
                tx: obj.tx,
                ty: obj.ty,
                stack
            });
        }
    }
    spawns.sort((a, b)=>a.tx - b.tx || a.ty - b.ty || a.stack - b.stack);
    const greenMouths = [];
    for(let ty = 0; ty < area.h; ty++){
        for(let tx = 0; tx < area.w; tx++){
            if (parts[ty * area.w + tx] !== PIPE_TILE) continue;
            if (isPipeEnd(parts, area.w, area.h, tx, ty)) greenMouths.push({
                tx,
                ty
            });
        }
    }
    if (greenMouths.length > 0) mouths.set(PIPE_TILE, greenMouths);
    const pipes = linkPipes(mouths, parts, area.w, area.h);
    return {
        map,
        parts,
        width: area.w,
        height: area.h,
        spawnX: fromTiles(spawnTx) + fromTiles(1) / 2,
        spawnY: fromTiles(spawnTy),
        goalTx,
        goalTy,
        spawns,
        pipes,
        unknownParts: [
            ...unknown
        ]
    };
}
export function compileLevel(doc) {
    return compileArea(doc.areas[0]);
}
export function validateLevel(doc) {
    const issues = [];
    const area = doc.areas[0];
    const hasStart = area.objects.some((o)=>o.part === MARKER_START);
    const hasGoal = area.objects.some((o)=>o.part === MARKER_GOAL);
    if (!hasStart) {
        issues.push({
            severity: "warning",
            message: "No start flag, so you'll begin at the top left."
        });
    }
    if (!hasGoal) {
        issues.push({
            severity: "error",
            message: "No finish flag, so this level can't be won yet."
        });
    }
    const solidCount = area.tiles.reduce((n, cell)=>cell === 0 ? n : n + 1, 0);
    if (solidCount === 0) {
        issues.push({
            severity: "error",
            message: "This level is empty. Draw some ground first."
        });
    }
    const compiled = compileArea(area);
    const mouthCounts = new Map();
    for (const obj of area.objects){
        const def = partByKey(obj.part);
        if (def && isPipeMouth(def.id)) {
            mouthCounts.set(obj.part, (mouthCounts.get(obj.part) ?? 0) + 1);
        }
    }
    for (const [part, count] of mouthCounts){
        const label = partByKey(part)?.label ?? "pipe";
        if (count === 1) {
            issues.push({
                severity: "warning",
                message: `Only one ${label.toLowerCase()} - add a second one for it to lead to.`
            });
        }
    }
    const linkedCells = new Set(compiled.pipes.map((p)=>`${p.tx},${p.ty}`));
    const strandedMouths = area.objects.filter((o)=>{
        const def = partByKey(o.part);
        if (!def || !isPipeMouth(def.id)) return false;
        return (mouthCounts.get(o.part) ?? 0) > 1 && !linkedCells.has(`${o.tx},${o.ty}`);
    });
    if (strandedMouths.length > 0) {
        issues.push({
            severity: "warning",
            message: "A pipe end is floating - put it on the ground or against a wall."
        });
    }
    if (compiled.unknownParts.length > 0) {
        issues.push({
            severity: "warning",
            message: `${compiled.unknownParts.length} part(s) came from a newer version and can't be shown.`
        });
    }
    return issues;
}
export { Shape, TileFlags };
