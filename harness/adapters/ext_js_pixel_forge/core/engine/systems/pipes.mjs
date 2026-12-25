import { TILE, fromPx } from "../math/fixed.mjs";
import { Button, isHeld } from "../core/input.mjs";
export const PIPE_FRAMES = 22;
const PIPE_SPEED = fromPx(1);
const PIPE_ALIGN = fromPx(10);
function dirOf(dir) {
    if (dir === "down") return {
        dx: 0,
        dy: 1
    };
    if (dir === "up") return {
        dx: 0,
        dy: -1
    };
    if (dir === "left") return {
        dx: -1,
        dy: 0
    };
    return {
        dx: 1,
        dy: 0
    };
}
const DIR_CODE = {
    up: 1,
    down: 2,
    left: 3,
    right: 4
};
const CODE_BUTTON = [
    0,
    Button.UP,
    Button.DOWN,
    Button.LEFT,
    Button.RIGHT
];
function buttonFor(dir) {
    return dir === "up" ? Button.UP : dir === "down" ? Button.DOWN : dir === "left" ? Button.LEFT : Button.RIGHT;
}
function pressingInto(input, dir) {
    return isHeld(input, buttonFor(dir));
}
function aligned(p, link) {
    const cx = link.tx * TILE + TILE / 2;
    const cy = link.ty * TILE + TILE / 2;
    if (link.dir === "down" || link.dir === "up") {
        if (Math.abs(p.x - cx) > PIPE_ALIGN) return false;
        return link.dir === "down" ? p.grounded && Math.abs(p.y + p.halfH - cy) <= TILE : Math.abs(p.y - p.halfH - cy) <= TILE;
    }
    if (Math.abs(p.y - cy) > PIPE_ALIGN) return false;
    if (!p.grounded) return false;
    return link.dir === "left" ? Math.abs(p.x - p.halfW - cx) <= TILE : Math.abs(p.x + p.halfW - cx) <= TILE;
}
export function tryEnterPipe(p, input, pipes) {
    if (p.pipeFrames > 0) return null;
    if (p.pipeArmDir !== 0) {
        if (isHeld(input, CODE_BUTTON[p.pipeArmDir])) return null;
        p.pipeArmDir = 0;
    }
    for (const link of pipes){
        if (!pressingInto(input, link.dir)) continue;
        if (!aligned(p, link)) continue;
        const d = dirOf(link.dir);
        p.pipeFrames = PIPE_FRAMES;
        p.pipePhase = 1;
        p.pipeDx = d.dx;
        p.pipeDy = d.dy;
        p.pipeArmDir = DIR_CODE[link.dir];
        p.vx = 0;
        p.vy = 0;
        return link;
    }
    return null;
}
export function exitPipe(p, link) {
    const d = dirOf(link.exitDir);
    const cx = link.toTx * TILE + TILE / 2;
    const cy = link.toTy * TILE + TILE / 2;
    p.x = cx - d.dx * TILE;
    p.y = cy - d.dy * TILE;
    p.pipeFrames = PIPE_FRAMES;
    p.pipePhase = -1;
    p.pipeDx = d.dx;
    p.pipeDy = d.dy;
    p.vx = 0;
    p.vy = 0;
    p.grounded = false;
    if (d.dx !== 0) p.face = d.dx > 0 ? 1 : -1;
}
export function stepPipe(p) {
    if (p.pipeFrames <= 0) return false;
    p.x = p.x + p.pipeDx * PIPE_SPEED;
    p.y = p.y + p.pipeDy * PIPE_SPEED;
    p.pipeFrames -= 1;
    if (p.pipeFrames > 0) return false;
    const wasEntering = p.pipePhase === 1;
    p.pipePhase = 0;
    return wasEntering;
}
