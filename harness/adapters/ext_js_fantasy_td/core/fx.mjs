import { Rng } from "./rng.mjs";
export const MAX_PARTICLES = 500;
export class Fx {
    p = [];
    rings = [];
    beams = [];
    floaters = [];
    flashes = [];
    scorches = [];
    rng = new Rng(12345);
    clear() {
        this.p.length = 0;
        this.rings.length = 0;
        this.beams.length = 0;
        this.floaters.length = 0;
        this.flashes.length = 0;
        this.scorches.length = 0;
    }
    add(p) {
        if (this.p.length >= MAX_PARTICLES) this.p.shift();
        this.p.push(p);
    }
    burst(kind, x, y, z, n, color, speed, up, life, size) {
        const r = this.rng;
        for(let i = 0; i < n; i++){
            const a = r.uniform(0, Math.PI * 2);
            const s = speed * r.uniform(0.35, 1);
            const l = life * r.uniform(0.6, 1.1);
            this.add({
                kind,
                x,
                y,
                z,
                vx: Math.cos(a) * s,
                vy: Math.sin(a) * s * 0.5,
                vz: up * r.uniform(0.4, 1.1),
                life: l,
                max: l,
                size: size * r.uniform(0.7, 1.2),
                color
            });
        }
    }
    ring(x, y, maxR, dur, color, inner, ground = false) {
        this.rings.push({
            x,
            y,
            ground,
            maxR,
            t: dur,
            dur,
            color,
            inner
        });
    }
    beam(sx, sy, tx, ty, hit) {
        this.beams.push({
            sx,
            sy,
            tx,
            ty,
            t: 0.18,
            dur: 0.18,
            hit
        });
    }
    floater(x, y, text, color) {
        if (this.floaters.length > 40) this.floaters.shift();
        this.floaters.push({
            x,
            y,
            text,
            color,
            t: 0.9,
            dur: 0.9
        });
    }
    flash(x, y, size, color, dur = 0.07) {
        if (this.flashes.length > 60) this.flashes.shift();
        this.flashes.push({
            x,
            y,
            t: dur,
            dur,
            size,
            color
        });
    }
    scorch(x, y, r) {
        if (this.scorches.length > 24) this.scorches.shift();
        this.scorches.push({
            x,
            y,
            r,
            t: 6,
            dur: 6
        });
    }
    update(dt) {
        for (const q of this.p){
            q.life -= dt;
            q.x += q.vx * dt;
            q.y += q.vy * dt;
            if (q.kind === "puff") {
                q.z += q.vz * dt;
                q.vz *= 1 - 1.5 * dt;
                q.vx *= 1 - 2 * dt;
                q.vy *= 1 - 2 * dt;
            } else if (q.kind === "feather") {
                q.vz -= 60 * dt;
                q.vz = Math.max(q.vz, -25);
                q.z += q.vz * dt;
                q.vx *= 1 - 1.2 * dt;
            } else {
                q.vz -= 420 * dt;
                q.z += q.vz * dt;
                if (q.z < 0) {
                    q.z = 0;
                    q.vz *= -0.35;
                    q.vx *= 0.6;
                    q.vy *= 0.6;
                }
            }
        }
        this.p = this.p.filter((q)=>q.life > 0);
        for (const list of [
            this.rings,
            this.beams,
            this.floaters,
            this.flashes,
            this.scorches
        ])for (const e of list)e.t -= dt;
        this.rings = this.rings.filter((e)=>e.t > 0);
        this.beams = this.beams.filter((e)=>e.t > 0);
        this.floaters = this.floaters.filter((e)=>e.t > 0);
        this.flashes = this.flashes.filter((e)=>e.t > 0);
        this.scorches = this.scorches.filter((e)=>e.t > 0);
    }
}
