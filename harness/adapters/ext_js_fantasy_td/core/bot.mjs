import { COLS, ROWS, TOWER_DEFS } from "./config.mjs";
import { PATH_PX, gridToPixel, groundDist, isPath } from "./iso.mjs";
const ROAD = (()=>{
    const out = [];
    for(let i = 1; i < PATH_PX.length; i++){
        const [ax, ay] = PATH_PX[i - 1];
        const [bx, by] = PATH_PX[i];
        const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 8);
        for(let k = 0; k < n; k++)out.push([
            ax + (bx - ax) * k / n,
            ay + (by - ay) * k / n
        ]);
    }
    return out.slice(4);
})();
export const DEFAULT_PLAN = [
    "rifleman",
    "machine_gun",
    "elf_archer",
    "rifleman",
    "crossbow",
    "artillery",
    "elf_archer",
    "machine_gun",
    "airship",
    "crossbow",
    "artillery",
    "elf_archer"
];
export class Bot {
    plan;
    next = 0;
    pauseBeforeWave;
    wait = 0;
    maxBuys;
    constructor(plan = DEFAULT_PLAN, pauseBeforeWave = 1.0, maxBuys = Infinity){
        this.plan = plan;
        this.pauseBeforeWave = pauseBeforeWave;
        this.maxBuys = maxBuys;
    }
    static coverage(kind, col, row) {
        const [x, y] = gridToPixel(col, row);
        const r = TOWER_DEFS[kind].range;
        let n = 0;
        for (const [px, py] of ROAD)if (groundDist(px - x, py - y) <= r) n++;
        return n;
    }
    bestSpot(game, kind) {
        let best = null;
        let bestScore = 0;
        for(let c = 0; c < COLS; c++)for(let r = 0; r < ROWS; r++){
            if (isPath(c, r) || game.groundTowerAt(c, r)) continue;
            let crowd = 0;
            for (const t of game.towers)if (!t.flying && Math.abs(t.col - c) <= 1 && Math.abs(t.row - r) <= 1) crowd++;
            const s = Bot.coverage(kind, c, r) - crowd * 3;
            if (s > bestScore) {
                bestScore = s;
                best = [
                    c,
                    r
                ];
            }
        }
        return best;
    }
    control(game, dt) {
        if (game.state !== "build" && game.state !== "playing") return;
        if (this.plan.length) {
            for(let guard = 0; guard < 4 && this.next < this.maxBuys; guard++){
                const kind = this.plan[this.next % this.plan.length];
                if (game.gold < TOWER_DEFS[kind].cost) break;
                const spot = this.bestSpot(game, kind);
                if (!spot) break;
                game.select(kind);
                if (game.tryPlace(spot[0], spot[1], kind)) this.next++;
                else break;
            }
        }
        if (game.state === "build") {
            this.wait += dt;
            if (this.wait >= this.pauseBeforeWave) {
                this.wait = 0;
                game.startNextWave();
            }
        }
    }
}
