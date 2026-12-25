import { COLS, HEADER_H, PACE, PANEL_X, PATH_WAYPOINTS, ROWS, SH, TOWER_DEFS } from "./config.mjs";
import { PATH_LEN_AT, PATH_PX, gridToPixel, groundDist, inGrid, isPath, pixelToGrid } from "./iso.mjs";
export const FLY_HEIGHT = 32;
export const WALKER_BODY = 22;
export const FLY_BOB = 5;
export const MAX_JUMP = 26;
export const JUMP_SPEED = 5.5;
export const LASER_RANGE = 165;
export const JUMP_HITS_AIRSHIP = 8;
let nextId = 1;
export class Enemy {
    id = nextId++;
    maxHp;
    hp;
    speed;
    reward;
    kind;
    jumpFreqMult;
    bomber;
    laser;
    radius;
    x;
    y;
    visualY;
    waypointIdx = 0;
    alive = true;
    reachedEnd = false;
    progress = 0;
    walkPhase;
    pulsePhase;
    jumpHeight = 0;
    jumpPhase = 0;
    jumpActive = false;
    jumpTimer;
    flyPhase;
    detour = [];
    laserCd;
    hitFlash = 0;
    constructor(o, rng){
        this.maxHp = o.hp;
        this.hp = o.hp;
        this.speed = o.speed;
        this.reward = o.reward;
        this.kind = o.kind ?? "walker";
        this.jumpFreqMult = o.jumpFreqMult ?? 1;
        this.bomber = o.bomber ?? false;
        this.laser = (o.laser ?? false) && this.kind === "walker";
        this.radius = this.kind === "flyer" ? 9 : 10;
        this.pulsePhase = rng.uniform(0, Math.PI * 2);
        [this.x, this.y] = PATH_PX[0];
        this.visualY = this.y - WALKER_BODY;
        this.walkPhase = rng.uniform(0, Math.PI * 2);
        this.jumpTimer = rng.uniform(3.5, 9.0) / this.jumpFreqMult;
        this.flyPhase = rng.uniform(0, Math.PI * 2);
        this.laserCd = this.laser ? rng.uniform(4.5, 9.0) : 0;
        if (this.kind === "flyer") this.visualY = this.y - FLY_HEIGHT - Math.sin(this.flyPhase) * FLY_BOB;
    }
    get wandering() {
        return this.detour.length > 0;
    }
    get airY() {
        return this.y - this.lift;
    }
    get lift() {
        return this.kind === "walker" ? this.jumpHeight : FLY_HEIGHT + Math.sin(this.flyPhase) * FLY_BOB;
    }
    update(dt, towerCells, rng) {
        if (!this.alive || this.reachedEnd) return;
        let step = this.speed * dt;
        while(step > 0 && this.detour.length){
            const [tx, ty] = this.detour[0];
            const d = Math.hypot(tx - this.x, ty - this.y);
            if (step >= d) {
                this.x = tx;
                this.y = ty;
                this.detour.shift();
                step -= d;
            } else {
                this.x += (tx - this.x) / d * step;
                this.y += (ty - this.y) / d * step;
                step = 0;
            }
        }
        while(step > 0 && !this.detour.length && this.waypointIdx + 1 < PATH_PX.length){
            const [tx, ty] = PATH_PX[this.waypointIdx + 1];
            const d = Math.hypot(tx - this.x, ty - this.y);
            if (step >= d) {
                this.x = tx;
                this.y = ty;
                this.waypointIdx++;
                this.progress = PATH_LEN_AT[this.waypointIdx];
                step -= d;
                if (this.waypointIdx + 1 >= PATH_PX.length) {
                    this.reachedEnd = true;
                    break;
                }
                if (this.kind === "walker" && rng.random() < 0.2) this.startDetour(towerCells, rng);
            } else {
                this.x += (tx - this.x) / d * step;
                this.y += (ty - this.y) / d * step;
                this.progress += step;
                step = 0;
            }
        }
        this.walkPhase += dt * 5.2 * Math.sqrt(PACE.goblinSpeed);
        this.pulsePhase += dt * 4.0;
        if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
        if (this.kind === "walker") {
            if (!this.jumpActive) {
                this.jumpTimer -= dt;
                if (this.jumpTimer <= 0) {
                    this.jumpActive = true;
                    this.jumpPhase = 0;
                    this.jumpTimer = rng.uniform(3.5, 9.0) / this.jumpFreqMult;
                }
            } else {
                this.jumpPhase += JUMP_SPEED * dt;
                this.jumpHeight = Math.sin(this.jumpPhase) * MAX_JUMP;
                if (this.jumpPhase >= Math.PI) {
                    this.jumpActive = false;
                    this.jumpHeight = 0;
                }
            }
            this.visualY = this.y - WALKER_BODY - this.jumpHeight;
        } else {
            this.flyPhase += dt * 1.6;
            this.visualY = this.y - FLY_HEIGHT - Math.sin(this.flyPhase) * FLY_BOB;
        }
    }
    predict(t) {
        if (this.detour.length || this.reachedEnd) return [
            this.x,
            this.y
        ];
        let x = this.x;
        let y = this.y;
        let left = this.speed * t;
        for(let i = this.waypointIdx + 1; i < PATH_PX.length && left > 0; i++){
            const [tx, ty] = PATH_PX[i];
            const d = Math.hypot(tx - x, ty - y);
            if (left >= d) {
                x = tx;
                y = ty;
                left -= d;
            } else {
                x += (tx - x) / d * left;
                y += (ty - y) / d * left;
                left = 0;
            }
        }
        return [
            x,
            y
        ];
    }
    startDetour(towerCells, rng) {
        const [col, row] = PATH_WAYPOINTS[this.waypointIdx];
        const free = (c, r)=>{
            const out = [];
            for (const [dc, dr] of [
                [
                    0,
                    1
                ],
                [
                    0,
                    -1
                ],
                [
                    1,
                    0
                ],
                [
                    -1,
                    0
                ]
            ]){
                const nc = c + dc;
                const nr = r + dr;
                if (inGrid(nc, nr) && !isPath(nc, nr) && !towerCells.has(nc * 100 + nr)) out.push([
                    nc,
                    nr
                ]);
            }
            return out;
        };
        const first = free(col, row);
        if (!first.length) return;
        const c1 = rng.choice(first);
        const out = [
            gridToPixel(c1[0], c1[1])
        ];
        const second = free(c1[0], c1[1]);
        if (second.length) {
            const c2 = rng.choice(second);
            out.push(gridToPixel(c2[0], c2[1]), gridToPixel(c1[0], c1[1]));
        }
        out.push([
            this.x,
            this.y
        ]);
        this.detour = out;
    }
    takeDamage(dmg) {
        if (!this.alive) return false;
        this.hp = Math.max(0, this.hp - dmg);
        this.hitFlash = 0.12;
        if (this.hp === 0) {
            this.alive = false;
            return true;
        }
        return false;
    }
    tryLaserShot(dt, towers, rng) {
        if (!this.laser || !this.alive || this.reachedEnd) return null;
        this.laserCd -= dt;
        if (this.laserCd > 0) return null;
        this.laserCd = rng.uniform(5.0, 9.5);
        const inRange = towers.filter((t)=>t.alive && groundDist(t.x - this.x, t.y - this.y) <= LASER_RANGE);
        if (!inRange.length) return null;
        let target = inRange[0];
        for (const t of inRange)if (t.x > target.x) target = t;
        let [tx, ty] = target.aimPoint();
        const hit = rng.random() < 0.25;
        if (!hit) {
            tx += rng.uniform(-26, 26);
            ty += rng.uniform(-18, 18);
        }
        return {
            victim: hit ? target : null,
            beam: {
                sx: this.x,
                sy: this.visualY - this.radius * 0.25,
                tx,
                ty,
                hit
            }
        };
    }
}
export const TUNING = {
    catchUp: 1.25
};
export class Projectile {
    x;
    y;
    target;
    aimX;
    aimY;
    groundX;
    groundY;
    damage;
    speed;
    color;
    splash;
    pierce;
    kind;
    firedBy;
    alive = true;
    radius;
    hit = new Set();
    lifetime = 2.0;
    vx = 0;
    vy = 0;
    end = null;
    constructor(sx, sy, target, def, kind, firedBy){
        this.x = sx;
        this.y = sy;
        this.target = target;
        this.aimX = target.x;
        this.aimY = target.visualY;
        this.groundX = target.x;
        this.groundY = target.y;
        this.damage = def.damage;
        this.speed = def.projSpeed;
        this.color = def.projColor;
        this.splash = def.splash;
        this.pierce = def.pierce;
        this.kind = kind;
        this.firedBy = firedBy;
        this.radius = this.splash > 0 ? 5 : 3;
        if (this.pierce) {
            const lift = target.y - target.visualY;
            for(let i = 0, t = 0; i < 4; i++){
                t = Math.hypot(this.aimX - sx, this.aimY - sy) / this.speed;
                const [px, py] = target.predict(t);
                this.aimX = px;
                this.aimY = py - lift;
            }
            const d = Math.hypot(this.aimX - sx, this.aimY - sy) || 1;
            this.vx = (this.aimX - sx) / d;
            this.vy = (this.aimY - sy) / d;
        }
    }
    update(dt, enemies) {
        if (!this.alive) return [];
        return this.pierce ? this.updatePierce(dt, enemies) : this.updateHoming(dt, enemies);
    }
    updatePierce(dt, enemies) {
        const kills = [];
        const x0 = this.x;
        const y0 = this.y;
        this.x += this.vx * this.speed * dt;
        this.y += this.vy * this.speed * dt;
        this.lifetime -= dt;
        for (const e of enemies){
            if (!e.alive || this.hit.has(e.id)) continue;
            if (segPointDist(x0, y0, this.x, this.y, e.x, e.visualY) < e.radius + this.radius) {
                this.hit.add(e.id);
                if (e.takeDamage(this.damage)) kills.push(e);
            }
        }
        if (this.lifetime <= 0 || this.x < -50 || this.x > PANEL_X + 30 || this.y < HEADER_H - 30 || this.y > SH + 50) {
            this.alive = false;
            this.end = "fizzle";
        }
        return kills;
    }
    updateHoming(dt, enemies) {
        const t = this.target;
        let speed = this.speed;
        if (t && t.alive) {
            this.aimX = t.x;
            this.aimY = t.visualY;
            this.groundX = t.x;
            this.groundY = t.y;
            speed = Math.max(speed, t.speed * TUNING.catchUp);
        } else if (t) {
            this.target = null;
        }
        const dx = this.aimX - this.x;
        const dy = this.aimY - this.y;
        const dist = Math.hypot(dx, dy);
        const step = speed * dt;
        if (step < dist) {
            this.x += dx / dist * step;
            this.y += dy / dist * step;
            return [];
        }
        this.x = this.aimX;
        this.y = this.aimY;
        this.alive = false;
        const kills = [];
        if (this.splash > 0) {
            this.end = "boom";
            for (const e of enemies){
                if (!e.alive) continue;
                if (groundDist(e.x - this.groundX, e.y - this.groundY) <= this.splash && e.takeDamage(this.damage)) kills.push(e);
            }
        } else if (this.target) {
            this.end = "hit";
            if (this.target.takeDamage(this.damage)) kills.push(this.target);
        } else {
            this.end = "fizzle";
        }
        return kills;
    }
}
export function segPointDist(ax, ay, bx, by, px, py) {
    const vx = bx - ax;
    const vy = by - ay;
    const l2 = vx * vx + vy * vy;
    let k = l2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / l2 : 0;
    k = Math.max(0, Math.min(1, k));
    return Math.hypot(ax + vx * k - px, ay + vy * k - py);
}
export const BASE_H = 5;
export const TWR_HW = 13;
export const TWR_HH = 6;
export class Tower {
    id = nextId++;
    flying = false;
    kind;
    def;
    col;
    row;
    x;
    y;
    cooldown = 0;
    kills = 0;
    alive = true;
    sinceShot = 99;
    aim = 0;
    age = 0;
    constructor(col, row, kind){
        this.kind = kind;
        this.def = TOWER_DEFS[kind];
        this.col = col;
        this.row = row;
        [this.x, this.y] = gridToPixel(col, row);
    }
    idle(dt) {
        this.age += dt;
        this.sinceShot += dt;
    }
    muzzle() {
        return [
            this.x,
            this.y - BASE_H - this.def.blockH
        ];
    }
    aimPoint() {
        return [
            this.x,
            this.y - BASE_H - this.def.blockH / 2
        ];
    }
    cell() {
        return [
            this.col,
            this.row
        ];
    }
    inRange(e) {
        return groundDist(e.x - this.x, e.y - this.y) <= this.def.range;
    }
    findTarget(enemies) {
        let best = null;
        for (const e of enemies)if (e.alive && !e.reachedEnd && this.inRange(e) && (!best || e.progress > best.progress)) best = e;
        return best;
    }
    update(dt, enemies) {
        this.age += dt;
        this.sinceShot += dt;
        this.cooldown = Math.max(0, this.cooldown - dt);
        if (this.cooldown > 0) return null;
        const target = this.findTarget(enemies);
        if (!target) return null;
        this.cooldown = this.def.fireRate / PACE.towerRate;
        return this.fire(target);
    }
    fire(target) {
        const [mx, my] = this.muzzle();
        this.sinceShot = 0;
        this.aim = Math.atan2(target.visualY - my, target.x - mx);
        return new Projectile(mx, my, target, this.def, this.kind, this);
    }
}
export class Airship extends Tower {
    flying = true;
    static FLY_HEIGHT = 30;
    static FLY_BOB = 6;
    static PATROL_SPEED = 58;
    static COLL_RADIUS = 20;
    static EXPL_RADIUS = 72;
    static EXPL_DAMAGE = 220;
    static CLONE_MIN = 18;
    static CLONE_MAX = 35;
    flyPhase;
    destX;
    destY;
    patrolTimer = 0;
    visualY;
    propAngle = 0;
    cloneTimer;
    facing = 1;
    constructor(col, row, rng){
        super(col, row, "airship");
        this.flyPhase = rng.uniform(0, Math.PI * 2);
        this.destX = this.x;
        this.destY = this.y;
        this.visualY = this.y - Airship.FLY_HEIGHT;
        this.cloneTimer = rng.uniform(Airship.CLONE_MIN, Airship.CLONE_MAX);
    }
    idle(dt) {
        super.idle(dt);
        this.flyPhase += dt * 1.8;
        this.propAngle += dt * 6.0;
        this.visualY = this.y - Airship.FLY_HEIGHT + Math.sin(this.flyPhase) * Airship.FLY_BOB;
    }
    muzzle() {
        return [
            this.x,
            this.visualY
        ];
    }
    aimPoint() {
        return [
            this.x,
            this.visualY
        ];
    }
    cell() {
        return pixelToGrid(this.x, this.y);
    }
    fly(dt, enemies, rng) {
        this.age += dt;
        this.sinceShot += dt;
        this.flyPhase += dt * 1.8;
        this.propAngle += dt * 6.0;
        let clone = false;
        this.cloneTimer -= dt;
        if (this.cloneTimer <= 0) {
            clone = true;
            this.cloneTimer = rng.uniform(Airship.CLONE_MIN, Airship.CLONE_MAX);
        }
        this.patrolTimer -= dt;
        if (this.patrolTimer <= 0) {
            this.pickDest(rng);
            this.patrolTimer = rng.uniform(2.5, 5.5);
        }
        const dx = this.destX - this.x;
        const dy = this.destY - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 2) {
            const step = Math.min(Airship.PATROL_SPEED * dt, dist);
            this.x += dx / dist * step;
            this.y += dy / dist * step;
            if (Math.abs(dx) > 4) this.facing = dx > 0 ? 1 : -1;
        }
        this.visualY = this.y - Airship.FLY_HEIGHT + Math.sin(this.flyPhase) * Airship.FLY_BOB;
        this.cooldown = Math.max(0, this.cooldown - dt);
        let shot = null;
        if (this.cooldown === 0) {
            const target = this.findTarget(enemies);
            if (target) {
                shot = this.fire(target);
                this.cooldown = this.def.fireRate / PACE.towerRate;
            }
        }
        return {
            shot,
            clone
        };
    }
    pickDest(rng) {
        for(let i = 0; i < 30; i++){
            const col = rng.randint(1, COLS - 2);
            const row = rng.randint(1, ROWS - 2);
            if (!isPath(col, row)) {
                [this.destX, this.destY] = gridToPixel(col, row);
                return;
            }
        }
    }
    touchedBy(enemies) {
        for (const e of enemies){
            if (!e.alive) continue;
            if (e.kind === "walker" && e.jumpHeight <= JUMP_HITS_AIRSHIP) continue;
            if (Math.hypot(e.x - this.x, e.airY - this.visualY) < Airship.COLL_RADIUS) return e;
        }
        return null;
    }
    explode(enemies) {
        this.alive = false;
        const kills = [];
        for (const e of enemies)if (e.alive && Math.hypot(e.x - this.x, e.airY - this.visualY) < Airship.EXPL_RADIUS && e.takeDamage(Airship.EXPL_DAMAGE)) kills.push(e);
        return kills;
    }
}
