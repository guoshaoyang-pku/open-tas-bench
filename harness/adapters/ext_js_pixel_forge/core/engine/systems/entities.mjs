import { abs, fromPx, fromTiles } from "../math/fixed.mjs";
import { DESPAWN_MARGIN, LOGICAL_H, LOGICAL_W, MAX_ENTITIES, TILE } from "../core/constants.mjs";
import { EntityFlags, TileFlags, hasAny, setFlags } from "../core/flags.mjs";
import { moveActor } from "../collision/resolve.mjs";
import { DEATH_FRAMES, EntityState, SHELL_DEF, SHELL_PART, anyDefFor, entityDefFor, flagsFor } from "../entities/defs.mjs";
import { MAX_FALL, JUMP_TIERS } from "../styles/retro.mjs";
const GRAVITY = JUMP_TIERS[0].gravityFall;
const SPAWN_MARGIN = fromPx(32);
export function streamEntities(ctx) {
    const { world, area } = ctx;
    const left = ctx.cameraX - SPAWN_MARGIN;
    const right = ctx.cameraX + fromPx(LOGICAL_W) + SPAWN_MARGIN;
    const alive = new Set();
    for(let i = 0; i < MAX_ENTITIES; i++){
        if (world.isActive(i)) alive.add(world.store.spawnIndex[i]);
    }
    for(let s = 0; s < area.spawns.length; s++){
        if (alive.has(s) || ctx.consumed[s] === 1) continue;
        const record = area.spawns[s];
        const x = fromTiles(record.tx);
        if (x < left || x > right) continue;
        const def = entityDefFor(record.partId);
        if (!def) continue;
        world.spawn({
            kind: record.partId,
            x: x + TILE / 2,
            y: fromTiles(record.ty) + TILE - def.halfH - record.stack * STACK_LIFT,
            halfW: def.halfW,
            halfH: def.halfH,
            flags: flagsFor(def),
            face: -1,
            spawnIndex: s
        });
    }
    const cullLeft = ctx.cameraX - DESPAWN_MARGIN;
    const cullRight = ctx.cameraX + fromPx(LOGICAL_W) + DESPAWN_MARGIN;
    const cullBottom = ctx.cameraY + fromPx(LOGICAL_H) + fromTiles(6);
    for(let i = 0; i < MAX_ENTITIES; i++){
        if (!world.isActive(i)) continue;
        if (hasAny(world.store.flags[i], EntityFlags.PERSISTENT)) continue;
        const x = world.store.x[i];
        const y = world.store.y[i];
        if (x < cullLeft || x > cullRight || y > cullBottom) {
            world.despawn(world.idAt(i));
        }
    }
}
const STACK_LIFT = TILE;
const STACK_GRIP = fromPx(2);
export function resolveEntityStacking(ctx) {
    const { world } = ctx;
    const s = world.store;
    for(let i = 0; i < MAX_ENTITIES; i++){
        if (!world.isActive(i)) continue;
        if (s.state[i] === EntityState.DYING) continue;
        if (s.vy[i] < 0) continue;
        if (!hasAny(s.flags[i], EntityFlags.GRAVITY)) continue;
        const feet = s.y[i] + s.halfH[i];
        const left = s.x[i] - s.halfW[i];
        const right = s.x[i] + s.halfW[i];
        let bestTop = 0;
        let carrier = -1;
        for(let j = 0; j < MAX_ENTITIES; j++){
            if (j === i || !world.isActive(j)) continue;
            if (s.state[j] === EntityState.DYING) continue;
            const jl = s.x[j] - s.halfW[j];
            const jr = s.x[j] + s.halfW[j];
            if (right <= jl || left >= jr) continue;
            const top = s.y[j] - s.halfH[j];
            if (feet < top - STACK_GRIP) continue;
            if (feet > s.y[j]) continue;
            if (carrier === -1 || top < bestTop) {
                bestTop = top;
                carrier = j;
            }
        }
        if (carrier === -1) continue;
        s.y[i] = bestTop - s.halfH[i];
        s.vy[i] = 0;
        s.flags[i] = setFlags(s.flags[i], EntityFlags.GROUNDED, true);
    }
}
export function updateEntities(ctx) {
    const { world, map } = ctx;
    const s = world.store;
    for(let i = 0; i < MAX_ENTITIES; i++){
        if (!world.isActive(i)) continue;
        const def = anyDefFor(s.kind[i]);
        if (!def) continue;
        if (s.state[i] === EntityState.DYING) {
            s.timer[i] -= 1;
            if (s.timer[i] <= 0) world.despawn(world.idAt(i));
            continue;
        }
        if (hasAny(s.flags[i], EntityFlags.GRAVITY)) {
            const next = s.vy[i] + GRAVITY;
            s.vy[i] = next > MAX_FALL ? MAX_FALL : next;
        }
        switch(def.behavior){
            case "walk":
            case "walkCareful":
                s.vx[i] = def.speed * s.face[i];
                break;
            case "shell":
                s.vx[i] = s.state[i] === EntityState.DORMANT ? 0 : SHELL_DEF.speed * s.face[i];
                break;
            case "static":
                break;
        }
        const actor = {
            x: s.x[i],
            y: s.y[i],
            vx: s.vx[i],
            vy: s.vy[i],
            halfW: s.halfW[i],
            halfH: s.halfH[i],
            prevBottom: s.y[i] + s.halfH[i],
            wasGrounded: hasAny(s.flags[i], EntityFlags.GROUNDED)
        };
        const result = moveActor(map, actor);
        s.x[i] = actor.x;
        s.y[i] = actor.y;
        s.vx[i] = actor.vx;
        s.vy[i] = actor.vy;
        s.flags[i] = setFlags(s.flags[i], EntityFlags.GROUNDED, result.grounded);
        if (result.hitWallLeft) s.face[i] = 1;
        else if (result.hitWallRight) s.face[i] = -1;
        if (def.behavior === "walkCareful" && result.grounded) {
            const aheadX = s.x[i] + s.face[i] * (s.halfW[i] + fromPx(2));
            const belowY = s.y[i] + s.halfH[i] + fromPx(2);
            const tx = Math.floor(aheadX / TILE);
            const ty = Math.floor(belowY / TILE);
            if (!map.isSolid(tx, ty) && !map.isOneWay(tx, ty)) s.face[i] = -s.face[i];
        }
    }
}
export function resolvePlayerVsEntities(ctx, player, onEvent) {
    const { world } = ctx;
    const s = world.store;
    const pl = player.x - player.halfW;
    const pr = player.x + player.halfW;
    const pt = player.y - player.halfH;
    const pb = player.y + player.halfH;
    for(let i = 0; i < MAX_ENTITIES; i++){
        if (!world.isActive(i)) continue;
        if (s.state[i] === EntityState.DYING) continue;
        const def = anyDefFor(s.kind[i]);
        if (!def) continue;
        const el = s.x[i] - s.halfW[i];
        const er = s.x[i] + s.halfW[i];
        const et = s.y[i] - s.halfH[i];
        const eb = s.y[i] + s.halfH[i];
        if (pr <= el || pl >= er || pb <= et || pt >= eb) continue;
        if (def.onTouch === "collect" && def.collect) {
            onEvent({
                collected: {
                    kind: def.collect,
                    x: s.x[i],
                    y: s.y[i],
                    points: def.points
                },
                spawnIndex: s.spawnIndex[i]
            });
            world.despawn(world.idAt(i));
            continue;
        }
        const descending = player.vy > 0;
        const feetAboveMiddle = pb - s.halfH[i] < s.y[i];
        if (descending && feetAboveMiddle && def.onStomp !== "reject") {
            if (def.onStomp === "toShell") {
                s.kind[i] = SHELL_PART;
                s.halfH[i] = SHELL_DEF.halfH;
                s.state[i] = EntityState.DORMANT;
                s.vx[i] = 0;
            } else {
                s.state[i] = EntityState.DYING;
                s.timer[i] = DEATH_FRAMES;
                s.vx[i] = 0;
            }
            onEvent({
                stomped: {
                    x: s.x[i],
                    y: s.y[i],
                    points: def.points
                },
                spawnIndex: def.onStomp === "defeat" ? s.spawnIndex[i] : undefined
            });
            continue;
        }
        if (s.kind[i] === SHELL_PART && s.state[i] === EntityState.DORMANT) {
            s.state[i] = EntityState.ACTIVE;
            s.face[i] = player.x < s.x[i] ? 1 : -1;
            onEvent({
                stomped: {
                    x: s.x[i],
                    y: s.y[i],
                    points: 0
                }
            });
            continue;
        }
        if (def.onTouch === "hurt") onEvent({
            hurt: true
        });
    }
}
export function touchingHazardTile(map, player) {
    const skin = fromPx(1);
    const left = Math.floor((player.x - player.halfW - skin) / TILE);
    const right = Math.floor((player.x + player.halfW + skin - 1) / TILE);
    const top = Math.floor((player.y - player.halfH - skin) / TILE);
    const bottom = Math.floor((player.y + player.halfH + skin - 1) / TILE);
    for(let ty = top; ty <= bottom; ty++){
        for(let tx = left; tx <= right; tx++){
            if (hasAny(map.flagsAt(tx, ty), TileFlags.HAZARD)) return true;
        }
    }
    return false;
}
export { abs };
