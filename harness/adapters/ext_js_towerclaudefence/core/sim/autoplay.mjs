import { buildWaves, CHAIN_FALLOFF, CHAIN_JUMP_RANGE, DIFFICULTIES, ENEMIES, hpExponent, MAPS, MID_BOSS_HP_MULT, POWERS, TOWER_LIST, TOWERS } from '../data/index.mjs';
import { resolveHit } from './damage.mjs';
import { createGame } from './game.mjs';
import { buildPath } from './path.mjs';
import { inRange } from './targeting.mjs';
const DEFAULT_ORDER = [
    'picket',
    'thumper',
    'picket',
    'arc_coil',
    'longshot',
    'stasis',
    'breacher',
    'thumper',
    'arc_coil',
    'longshot'
];
function pathCells(map) {
    const cells = new Map();
    for (const path of map.paths){
        const seen = new Set();
        for(let i = 1; i < path.length; i++){
            const [c0, r0] = path[i - 1];
            const [c1, r1] = path[i];
            const steps = Math.abs(c1 - c0) + Math.abs(r1 - r0);
            for(let k = 0; k <= steps; k++){
                const col = c0 + Math.sign(c1 - c0) * k;
                const row = r0 + Math.sign(r1 - r0) * k;
                const key = `${col},${row}`;
                if (seen.has(key)) continue;
                seen.add(key);
                const cell = cells.get(key) ?? {
                    x: col + 0.5,
                    y: row + 0.5,
                    w: 0
                };
                cell.w++;
                cells.set(key, cell);
            }
        }
    }
    return [
        ...cells.values()
    ];
}
function coverage(cells, col, row, lvl) {
    let score = 0;
    for (const c of cells)if (inRange(c, col + 0.5, row + 0.5, lvl.range, lvl.minRange)) score += c.w;
    return score;
}
function bestPad(game, map, cells, lvl) {
    let best = null;
    for(let row = 0; row < map.rows; row++){
        for(let col = 0; col < map.cols; col++){
            if (!game.canBuild(col, row)) continue;
            const score = coverage(cells, col, row, lvl);
            if (!best || score > best.score) best = {
                col,
                row,
                score
            };
        }
    }
    return best;
}
export function greedyStrategy(order = DEFAULT_ORDER) {
    let next = 0;
    let upgradeTurn = false;
    let cells = null;
    return (game, map)=>{
        const s = game.state;
        cells ??= pathCells(map);
        const def = TOWERS[order[next % order.length]];
        const best = bestPad(game, map, cells, def.levels[0]);
        const up = s.towers.filter((t)=>t.level < 3).sort((a, b)=>a.level - b.level || a.id - b.id)[0];
        const wantUpgrade = up && (!best || s.towers.length >= 6 && upgradeTurn);
        if (wantUpgrade && game.dispatch({
            type: 'upgrade',
            towerId: up.id
        }).ok) {
            upgradeTurn = false;
        } else if (!wantUpgrade && best && game.dispatch({
            type: 'build',
            defId: def.id,
            col: best.col,
            row: best.row
        }).ok) {
            next++;
            upgradeTurn = true;
        } else if (s.waveIndex < 0) {
            game.dispatch({
                type: 'callWave'
            });
        }
    };
}
function threats(map, waves, diff, from, to) {
    const out = [];
    const lengths = map.paths.map((p)=>buildPath(p).length);
    for(let w = Math.max(0, from); w <= Math.min(to, waves.length - 1); w++){
        const wave = waves[w];
        const growth = (map.hpGrowth + diff.growthAdd) ** hpExponent(w, map.waves.length) * diff.hpMult;
        const push = (id, count, interval, pathIndex)=>{
            const def = ENEMIES[id];
            const scale = growth * (wave.boss === 'mid' && def.isBoss ? MID_BOSS_HP_MULT : 1);
            const speed = def.speed * diff.speedMult;
            const regen = def.ability?.kind === 'regen' ? def.ability.hpPerSecond * lengths[pathIndex] / speed : 0;
            out.push({
                def,
                hp: def.hp * scale,
                shield: def.shield * scale,
                armor: def.armor + diff.armorAdd,
                speed,
                count,
                interval,
                pathIndex,
                ehp: (def.hp + def.shield) * scale + regen,
                stake: count * def.lives
            });
        };
        for (const grp of wave.groups){
            push(grp.enemyId, grp.count, grp.interval, grp.pathIndex);
            const a = ENEMIES[grp.enemyId].ability;
            if (a?.kind === 'broodBurst') push(a.spawn, a.count * grp.count, grp.interval / a.count, grp.pathIndex);
            if (a?.kind === 'birthing') push(a.spawn, Math.ceil(60 / a.interval) * a.count, a.interval / a.count, grp.pathIndex);
        }
    }
    return out;
}
const MARGIN = 2;
const BOSS_DISTRACTION = 0.4;
const SETTLE = 0.8;
const SLOW_VALUE = 40;
function effDps(def, L, t) {
    const hpHit = resolveHit(0, t.armor, t.def.size, L.damage, def.damageType, 1).hpDamage;
    const shHit = L.damage * L.shieldMult;
    const exec = t.def.isBoss || t.shield > 0 ? 1 : 1 - L.executeThreshold;
    const hits = Math.ceil(t.shield / shHit + t.hp * exec / hpHit - 1e-6);
    const spacing = t.speed * t.interval;
    let multi = L.shots * Math.min(L.beamTargets, t.count);
    if (L.splashRadius > 0 && t.count > 1) multi *= 1 + 0.3 * Math.min(t.count - 1, L.splashRadius / spacing);
    if (L.chainTargets > 0 && t.count > 1 && spacing <= CHAIN_JUMP_RANGE) {
        for(let k = 1; k <= Math.min(L.chainTargets, t.count - 1); k++)multi += CHAIN_FALLOFF ** k;
    }
    const dps = (t.hp + t.shield) / hits * (multi / L.cooldown);
    const slow = L.slow > 0 && t.def.ability?.kind !== 'slowImmune' ? L.slow * SLOW_VALUE * (t.def.isBoss ? 0.5 : 1) : 0;
    return dps + slow;
}
export function competentStrategy(only) {
    const allowed = only ? only.map((id)=>TOWERS[id]) : TOWER_LIST;
    let cells = null;
    let all = null;
    let waves = null;
    return (game, map)=>{
        cells ??= map.paths.map((p)=>pathCells({
                ...map,
                paths: [
                    p
                ]
            }));
        all ??= pathCells(map);
        const s = game.state;
        waves ??= buildWaves(map, s.waveCount);
        const pool = threats(map, waves, DIFFICULTIES[s.difficultyId], s.waveIndex, s.waveIndex + 3);
        const contrib = (def, L, col, row)=>pool.map((t)=>{
                const exposure = coverage(cells[t.pathIndex], col, row, L) / t.speed + (t.count - 1) * t.interval;
                const focus = t.def.isBoss && def.defaultTargeting !== 'strongest' ? BOSS_DISTRACTION : 1;
                return focus * effDps(def, L, t) * exposure / (t.count * t.ehp);
            });
        const r = pool.map(()=>0);
        for (const tw of s.towers){
            const def = TOWERS[tw.defId];
            contrib(def, def.levels[tw.level - 1], tw.col, tw.row).forEach((v, i)=>r[i] += v);
        }
        const leak2 = (t, ri)=>(t.stake * Math.exp(-ri / MARGIN)) ** 2;
        const gain = (delta)=>pool.reduce((a, t, i)=>a + leak2(t, r[i]) - leak2(t, r[i] + delta[i]), 0);
        const actions = [];
        const consider = (value, cost, run)=>actions.push({
                ratio: value / cost,
                cost,
                run
            });
        for (const def of allowed){
            const L = def.levels[0];
            const pad = bestPad(game, map, all, L);
            if (!pad || pad.score === 0) continue;
            consider(gain(contrib(def, L, pad.col, pad.row)), L.cost, ()=>game.dispatch({
                    type: 'build',
                    defId: def.id,
                    col: pad.col,
                    row: pad.row
                }).ok);
        }
        for (const tw of s.towers){
            if (tw.level === 3) continue;
            const def = TOWERS[tw.defId];
            const now = contrib(def, def.levels[tw.level - 1], tw.col, tw.row);
            const next = contrib(def, def.levels[tw.level], tw.col, tw.row);
            consider(gain(next.map((v, i)=>v - now[i])), def.levels[tw.level].cost, ()=>game.dispatch({
                    type: 'upgrade',
                    towerId: tw.id
                }).ok);
        }
        actions.sort((a, b)=>b.ratio - a.ratio);
        const top = actions[0];
        const pick = actions.find((a)=>a.cost <= s.cash && a.ratio >= top.ratio * SETTLE);
        if (pick?.run()) return;
        if (s.waveIndex < 0) game.dispatch({
            type: 'callWave'
        });
    };
}
export function withPowers(strategy) {
    let cells = null;
    return (game, map)=>{
        strategy(game, map);
        cells ??= pathCells(map);
        const s = game.state;
        const mines = POWERS.tremor_mines;
        const [coreCol, coreRow] = map.paths[0].at(-1);
        const toCore = (c)=>Math.hypot(c.x - coreCol - 0.5, c.y - coreRow - 0.5);
        while(s.powers.tremor_mines.charges > 0){
            let best = null;
            for (const c of cells){
                const col = Math.floor(c.x);
                const row = Math.floor(c.y);
                if (!game.canUsePower('tremor_mines', col, row)) continue;
                if (s.mines.some((m)=>Math.hypot(m.x - c.x, m.y - c.y) <= mines.fieldRadius)) continue;
                const rings = s.towers.filter((t)=>{
                    const L = TOWERS[t.defId].levels[t.level - 1];
                    return inRange(c, t.col + 0.5, t.row + 0.5, L.range, L.minRange);
                }).length;
                if (!best || rings > best.rings || rings === best.rings && toCore(c) < toCore(best.cell)) best = {
                    cell: c,
                    rings
                };
            }
            if (!best) break;
            game.dispatch({
                type: 'usePower',
                power: 'tremor_mines',
                col: Math.floor(best.cell.x),
                row: Math.floor(best.cell.y)
            });
        }
        const lance = POWERS.lance_strike;
        if (s.powers.lance_strike.charges < 1) return;
        const alive = s.enemies.filter((e)=>e.hp > 0);
        const boss = alive.find((e)=>ENEMIES[e.defId].isBoss);
        let target = boss;
        if (!target) {
            const full = lance.pulses * lance.pulseDamage * map.hpGrowth ** hpExponent(Math.max(0, s.waveIndex), map.waves.length);
            let most = 0;
            for (const e of alive){
                const cx = Math.floor(e.x) + 0.5;
                const cy = Math.floor(e.y) + 0.5;
                let held = 0;
                for (const o of alive)if (Math.hypot(o.x - cx, o.y - cy) <= lance.radius) held += o.hp + o.shield;
                if (held > most) [most, target] = [
                    held,
                    e
                ];
            }
            if (most < full) return;
        }
        if (target) game.dispatch({
            type: 'usePower',
            power: 'lance_strike',
            col: Math.floor(target.x),
            row: Math.floor(target.y)
        });
    };
}
export function runAutoplay(config, strategy = greedyStrategy(), maxSteps = 60 * 60 * 90) {
    const game = createGame(config);
    const map = MAPS[config.mapId];
    for(let i = 0; i < maxSteps && game.state.status === 'playing'; i++){
        if (i % 15 === 0) strategy(game, map);
        game.step();
        game.drainEvents();
    }
    const s = game.state;
    const result = s.status === 'victory' || s.status === 'defeat' ? s.status : 'timeout';
    return {
        result,
        waveReached: s.waveIndex + 1,
        lives: s.lives,
        cash: s.cash
    };
}
