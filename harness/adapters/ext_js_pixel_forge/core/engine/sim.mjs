import { fromPx, fromTiles, raw } from "./math/fixed.mjs";
import { LOGICAL_H, LOGICAL_W, TICK_HZ, TILE } from "./core/constants.mjs";
import { Button, EMPTY_INPUT, isHeld } from "./core/input.mjs";
import { World } from "./core/world.mjs";
import { compileLevel } from "./level/compile.mjs";
import { exitPipe, stepPipe, tryEnterPipe } from "./systems/pipes.mjs";
import { createPlayer, damagePlayer, setPowerTier, stepPlayer } from "./systems/player.mjs";
import { resolveEntityStacking, resolvePlayerVsEntities, streamEntities, touchingHazardTile, updateEntities } from "./systems/entities.mjs";
const PLAYER_HALF_W = fromPx(6);
const PIT_MARGIN_TILES = 4;
const STOMP_HITSTOP = 4;
const DAMAGE_HITSTOP = 8;
const STOMP_BOUNCE = raw(-14336);
const STOMP_BOUNCE_HELD = raw(-20480);
const STOMP_CHAIN = [
    100,
    200,
    400,
    800,
    1000,
    2000,
    4000,
    8000
];
export class Sim {
    area;
    map;
    player;
    world = new World(1);
    tick = 0;
    deaths = 0;
    coins = 0;
    score = 0;
    cleared = false;
    lives = 3;
    pendingPipe = null;
    timeLeft = 0;
    timeLimit = 0;
    warnedOnTime = false;
    clockTicks = 0;
    cameraX = 0;
    cameraY = 0;
    hitstop = 0;
    shakeFrames = 0;
    shakeMagnitude = 0;
    stompChain = 0;
    consumed;
    lastResult = null;
    events = [];
    constructor(area){
        this.area = area;
        this.map = area.map;
        this.consumed = new Uint8Array(area.spawns.length);
        this.player = createPlayer(area.spawnX, area.spawnY, PLAYER_HALF_W, fromPx(12));
        this.updateCamera();
    }
    static fromDoc(doc) {
        const sim = new Sim(compileLevel(doc));
        sim.setTimeLimit(doc.timeLimit);
        return sim;
    }
    setTimeLimit(seconds) {
        this.timeLimit = Math.max(0, seconds);
        this.timeLeft = this.timeLimit;
        this.warnedOnTime = false;
        this.clockTicks = 0;
    }
    loadArea(area, timeLimit = this.timeLimit) {
        this.area = area;
        this.map = area.map;
        this.consumed = new Uint8Array(area.spawns.length);
        this.timeLimit = Math.max(0, timeLimit);
        this.cleared = false;
        this.coins = 0;
        this.score = 0;
        this.lives = 3;
        this.respawn();
    }
    respawn() {
        this.player = createPlayer(this.area.spawnX, this.area.spawnY, PLAYER_HALF_W, fromPx(12));
        this.world.reset();
        this.consumed.fill(0);
        this.timeLeft = this.timeLimit;
        this.warnedOnTime = false;
        this.clockTicks = 0;
        this.tick = 0;
        this.hitstop = 0;
        this.shakeFrames = 0;
        this.stompChain = 0;
        this.updateCamera();
    }
    step(input = EMPTY_INPUT) {
        this.events.length = 0;
        if (this.hitstop > 0) {
            this.hitstop -= 1;
            this.decayShake();
            this.tick += 1;
            return;
        }
        const ctx = {
            world: this.world,
            map: this.map,
            area: this.area,
            cameraX: this.cameraX,
            cameraY: this.cameraY,
            consumed: this.consumed
        };
        streamEntities(ctx);
        updateEntities(ctx);
        resolveEntityStacking(ctx);
        if (this.player.pipeFrames > 0) {
            const arrived = stepPipe(this.player);
            if (arrived && this.pendingPipe) {
                exitPipe(this.player, this.pendingPipe);
                this.pendingPipe = null;
            }
            this.updateCamera();
            this.decayShake();
            this.tick += 1;
            return;
        }
        const entered = tryEnterPipe(this.player, input, this.area.pipes);
        if (entered) {
            this.pendingPipe = entered;
            this.emit("pipe", this.player.x, this.player.y, 0);
        }
        this.lastResult = stepPlayer(this.player, this.map, input);
        if (this.lastResult.grounded) this.stompChain = 0;
        if (this.player.justJumped) this.emit("jump", this.player.x, this.player.y, 0);
        this.tickClock();
        resolvePlayerVsEntities(ctx, this.player, (interaction)=>this.applyInteraction(interaction, input));
        if (touchingHazardTile(this.map, this.player)) this.hurt();
        const pitY = (this.map.height + PIT_MARGIN_TILES) * TILE;
        if (this.player.y > pitY) {
            this.die();
        } else if (!this.cleared && this.touchingGoal()) {
            this.cleared = true;
            this.emit("reachedGoal", this.player.x, this.player.y, 0);
        }
        this.world.sweep();
        this.decayShake();
        this.updateCamera();
        this.tick += 1;
    }
    applyInteraction(interaction, input) {
        const idx = interaction.spawnIndex;
        if (idx !== undefined && idx >= 0 && idx < this.consumed.length) this.consumed[idx] = 1;
        if (interaction.collected) {
            const { kind, x, y, points } = interaction.collected;
            if (kind === "coin") {
                this.coins += 1;
                if (this.coins % 100 === 0) this.lives += 1;
            } else if (kind === "life") {
                this.lives += 1;
            } else {
                setPowerTier(this.player, this.player.powerTier + 1);
            }
            this.score += points;
            this.emit(kind === "coin" ? "coin" : kind === "life" ? "oneUp" : "grow", x, y, points);
            return;
        }
        if (interaction.stomped) {
            const { x, y, points } = interaction.stomped;
            const step = Math.min(this.stompChain, STOMP_CHAIN.length - 1);
            const award = points > 0 ? STOMP_CHAIN[step] : 0;
            this.score += award;
            if (points > 0) this.stompChain += 1;
            const holdingJump = isHeld(input, Button.A);
            this.player.vy = holdingJump ? STOMP_BOUNCE_HELD : STOMP_BOUNCE;
            this.player.jumpRising = holdingJump;
            this.player.grounded = false;
            this.hitstop = STOMP_HITSTOP;
            this.addShake(2, 6);
            this.emit("stomp", x, y, award);
            return;
        }
        if (interaction.hurt) this.hurt();
    }
    tickClock() {
        if (this.timeLimit <= 0 || this.cleared) return;
        this.clockTicks += 1;
        if (this.clockTicks >= TICK_HZ) {
            this.clockTicks = 0;
            this.timeLeft -= 1;
        }
        if (!this.warnedOnTime && this.timeLeft <= 30 && this.timeLeft > 0) {
            this.warnedOnTime = true;
            this.emit("timeWarning", this.player.x, this.player.y, 0);
        }
        if (this.timeLeft <= 0) this.die();
    }
    hurt() {
        if (this.player.iFrames > 0) return;
        const died = damagePlayer(this.player);
        this.hitstop = DAMAGE_HITSTOP;
        this.addShake(3, 12);
        this.emit("hurt", this.player.x, this.player.y, 0);
        if (died) this.die();
    }
    die() {
        this.deaths += 1;
        this.lives = Math.max(0, this.lives - 1);
        this.emit("died", this.player.x, this.player.y, 0);
        this.respawn();
    }
    emit(kind, x, y, points) {
        this.events.push({
            kind,
            x,
            y,
            points
        });
    }
    addShake(magnitude, frames) {
        this.shakeMagnitude = Math.max(this.shakeMagnitude, magnitude);
        this.shakeFrames = Math.max(this.shakeFrames, frames);
    }
    decayShake() {
        if (this.shakeFrames > 0) {
            this.shakeFrames -= 1;
            if (this.shakeFrames === 0) this.shakeMagnitude = 0;
        }
    }
    touchingGoal() {
        const gx = fromTiles(this.area.goalTx);
        const gy = fromTiles(this.area.goalTy);
        const dx = Math.abs(this.player.x - (gx + TILE / 2));
        const dy = Math.abs(this.player.y - (gy + TILE / 2));
        return dx < TILE && dy < TILE * 2;
    }
    updateCamera() {
        const halfViewX = fromPx(LOGICAL_W / 2);
        const halfViewY = fromPx(LOGICAL_H / 2);
        const maxX = Math.max(0, this.map.width * TILE - fromPx(LOGICAL_W));
        const maxY = Math.max(0, this.map.height * TILE - fromPx(LOGICAL_H));
        let cx = this.player.x - halfViewX;
        let cy = this.player.y - halfViewY;
        if (cx < 0) cx = 0;
        if (cy < 0) cy = 0;
        if (cx > maxX) cx = maxX;
        if (cy > maxY) cy = maxY;
        this.cameraX = cx;
        this.cameraY = cy;
    }
}
