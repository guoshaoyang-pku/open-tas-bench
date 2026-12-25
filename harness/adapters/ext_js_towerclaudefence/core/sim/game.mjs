import { BOSS_SLOW_FACTOR, BOSS_WAVE_CLEAR_MULT, CHAIN_FALLOFF, CHAIN_JUMP_RANGE, DIFFICULTIES, EARLY_CALL_MAX, EARLY_CALL_PER_SECOND, ENEMIES, MAPS, MID_BOSS_BOUNTY, MID_BOSS_HP_MULT, POWERS, buildWaves, hpExponent, SELL_REFUND, SHELL_SCATTER, SPLASH_INNER, SPLASH_OUTER_MULT, TOWERS, UNDO_REFUND, WAVE_CLEAR_BASE, WAVE_CLEAR_PER_WAVE, WAVE_COUNTDOWN, WAVE_MAX_HOLD } from '../data/index.mjs';
import { FIXED_DT } from './constants.mjs';
import { resolveHit } from './damage.mjs';
import { buildPath, pointAt } from './path.mjs';
import { inRange, rankTargets } from './targeting.mjs';
const EPS = 1e-9;
const dt = FIXED_DT;
const ok = {
    ok: true
};
const fail = (error)=>({
        ok: false,
        error
    });
const dist = (a, x, y)=>Math.hypot(a.x - x, a.y - y);
export function earlyCallBonus(nextWaveIn, difficultyId) {
    if (nextWaveIn === null) return 0;
    return Math.floor(Math.min(EARLY_CALL_MAX, EARLY_CALL_PER_SECOND * Math.floor(nextWaveIn)) * DIFFICULTIES[difficultyId].cashMult);
}
export function createGame(config) {
    return createSim(config).game;
}
export function createSim(config) {
    const map = MAPS[config.mapId];
    const diff = DIFFICULTIES[config.difficultyId];
    const paths = map.paths.map(buildPath);
    const growth = map.hpGrowth + diff.growthAdd;
    const waves = buildWaves(map, config.waveCount);
    const exponent = (wave)=>hpExponent(wave, map.waves.length);
    const scaleCash = (n)=>Math.floor(n * diff.cashMult);
    const s = {
        mapId: config.mapId,
        difficultyId: config.difficultyId,
        status: 'playing',
        speed: 1,
        time: 0,
        cash: Math.floor(map.startingCash * diff.startCashMult),
        lives: diff.lives,
        waveIndex: -1,
        waveCount: waves.length,
        waveActive: false,
        nextWaveIn: null,
        towers: [],
        enemies: [],
        projectiles: [],
        powers: {
            tremor_mines: {
                charges: 0,
                charge: 0
            },
            lance_strike: {
                charges: 0,
                charge: 0
            }
        },
        mines: [],
        tremorFields: [],
        strikes: [],
        events: []
    };
    let tick = 0;
    let nextEnemyId = 1;
    let nextTowerId = 1;
    let nextProjectileId = 1;
    let nextMineId = 1;
    let nextStrikeId = 1;
    let spawner = null;
    let held = 0;
    const cleared = waves.map(()=>false);
    const emit = (e)=>s.events.push(e);
    const findEnemy = (id)=>id === null ? undefined : s.enemies.find((e)=>e.id === id && !e.dead);
    const level = (t)=>t.def.levels[t.level - 1];
    function spawnEnemy(defId, pathIndex, wave, progress = 0, midBoss = false) {
        const def = ENEMIES[defId];
        const path = paths[pathIndex];
        const scale = diff.hpMult * growth ** exponent(wave) * (midBoss ? MID_BOSS_HP_MULT : 1);
        const p = pointAt(path, progress);
        const e = {
            id: nextEnemyId++,
            defId,
            pathIndex,
            x: p.x,
            y: p.y,
            progress,
            distanceToCore: path.length - progress,
            heading: p.heading,
            hp: def.hp * scale,
            maxHp: def.hp * scale,
            shield: def.shield * scale,
            maxShield: def.shield * scale,
            slowed: false,
            midBoss,
            def,
            wave,
            armor: def.armor + diff.armorAdd,
            speed: def.speed * diff.speedMult,
            bounty: scaleCash(midBoss ? MID_BOSS_BOUNTY : def.bounty),
            slowImmune: def.ability?.kind === 'slowImmune',
            slow: 0,
            slowTime: 0,
            lastDamagedAt: s.time,
            birthTimer: 0,
            dead: false
        };
        s.enemies.push(e);
        emit({
            type: 'spawn',
            enemyId: e.id,
            defId,
            x: e.x,
            y: e.y
        });
        return e;
    }
    function kill(e, tower) {
        e.dead = true;
        e.hp = 0;
        s.cash += e.bounty;
        if (tower) tower.kills++;
        emit({
            type: 'death',
            enemyId: e.id,
            defId: e.defId,
            x: e.x,
            y: e.y,
            bounty: e.bounty
        });
        const a = e.def.ability;
        if (a?.kind === 'broodBurst') {
            for(let i = 0; i < a.count; i++){
                const back = a.count > 1 ? a.spread * i / (a.count - 1) : 0;
                spawnEnemy(a.spawn, e.pathIndex, e.wave, Math.max(0, e.progress - back));
            }
        }
    }
    function hit(e, damage, type, shieldMult, towerId, execute = 0) {
        if (e.dead) return;
        const r = resolveHit(e.shield, e.armor, e.def.size, damage, type, shieldMult);
        const hpBefore = e.hp;
        const hadShield = e.shield > 0;
        e.shield -= r.shieldDamage;
        e.hp -= r.hpDamage;
        e.lastDamagedAt = s.time;
        emit({
            type: 'hit',
            enemyId: e.id,
            x: e.x,
            y: e.y,
            damageType: type,
            damage: r.hpDamage,
            shield: r.shieldDamage
        });
        if (hadShield && e.shield <= 0) {
            e.shield = 0;
            emit({
                type: 'shieldBreak',
                enemyId: e.id,
                x: e.x,
                y: e.y
            });
        }
        if (execute > 0 && e.hp > 0 && e.shield === 0 && !e.def.isBoss && e.hp <= execute * e.maxHp) e.hp = 0;
        const tower = s.towers.find((t)=>t.id === towerId);
        if (tower) tower.totalDamage += r.shieldDamage + hpBefore - Math.max(0, e.hp);
        if (e.hp <= 0) kill(e, tower);
    }
    function applySlow(e, slow, duration) {
        if (e.dead || e.slowImmune) return;
        const strength = slow * (e.def.isBoss ? BOSS_SLOW_FACTOR : 1);
        if (strength > e.slow || e.slowTime <= 0) {
            e.slow = strength;
            e.slowTime = duration;
        } else if (strength === e.slow) {
            e.slowTime = Math.max(e.slowTime, duration);
        }
        e.slowed = true;
    }
    function explode(x, y, primary, p) {
        const r = p.splashRadius;
        emit({
            type: 'explosion',
            x,
            y,
            radius: r
        });
        const victims = s.enemies.filter((e)=>!e.dead && (e === primary || dist(e, x, y) <= r));
        for (const e of victims){
            const full = e === primary || dist(e, x, y) <= SPLASH_INNER * r;
            hit(e, p.damage * (full ? 1 : SPLASH_OUTER_MULT), p.damageType, p.shieldMult, p.towerId);
        }
    }
    function launch(t, lvl, target, kind, offsetX = 0, offsetY = 0) {
        const x = t.col + 0.5;
        const y = t.row + 0.5;
        emit({
            type: 'shot',
            towerId: t.id,
            defId: t.defId,
            targetId: target.id
        });
        s.projectiles.push({
            id: nextProjectileId++,
            kind,
            towerId: t.id,
            damageType: t.def.damageType,
            x,
            y,
            originX: x,
            originY: y,
            targetId: target.id,
            targetX: target.x + offsetX,
            targetY: target.y + offsetY,
            damage: lvl.damage,
            speed: lvl.projectileSpeed,
            splashRadius: lvl.splashRadius,
            shieldMult: lvl.shieldMult,
            offsetX,
            offsetY,
            done: false
        });
    }
    function fire(t, lvl, ranked) {
        const target = ranked[0];
        const type = t.def.damageType;
        t.targetId = target.id;
        switch(t.def.delivery){
            case 'hitscan':
                emit({
                    type: 'shot',
                    towerId: t.id,
                    defId: t.defId,
                    targetId: target.id
                });
                hit(target, lvl.damage, type, lvl.shieldMult, t.id, lvl.executeThreshold);
                break;
            case 'beam':
                for (const e of ranked.slice(0, lvl.beamTargets)){
                    emit({
                        type: 'shot',
                        towerId: t.id,
                        defId: t.defId,
                        targetId: e.id
                    });
                    hit(e, lvl.damage, type, lvl.shieldMult, t.id);
                    applySlow(e, lvl.slow, lvl.slowDuration);
                }
                break;
            case 'chain':
                {
                    emit({
                        type: 'shot',
                        towerId: t.id,
                        defId: t.defId,
                        targetId: target.id
                    });
                    const points = [
                        {
                            x: t.col + 0.5,
                            y: t.row + 0.5
                        }
                    ];
                    const struck = new Set();
                    let cur = target;
                    let d = lvl.damage;
                    for(let k = 0; k <= lvl.chainTargets; k++){
                        points.push({
                            x: cur.x,
                            y: cur.y
                        });
                        struck.add(cur);
                        hit(cur, d, type, lvl.shieldMult, t.id);
                        let next;
                        let best = CHAIN_JUMP_RANGE;
                        for (const e of s.enemies){
                            const dd = dist(e, cur.x, cur.y);
                            if (!e.dead && !struck.has(e) && (dd < best || dd === best && !next)) {
                                best = dd;
                                next = e;
                            }
                        }
                        if (!next) break;
                        cur = next;
                        d *= CHAIN_FALLOFF;
                    }
                    emit({
                        type: 'chain',
                        towerId: t.id,
                        points
                    });
                    break;
                }
            case 'shell':
            case 'missile':
                launch(t, lvl, target, t.def.delivery);
                break;
        }
        t.salvoLeft = lvl.shots - 1;
        t.salvoTimer = lvl.salvoInterval;
    }
    function salvoShot(t, lvl, ranked) {
        const primary = findEnemy(t.targetId);
        if (t.def.delivery === 'shell') {
            const k = lvl.shots - t.salvoLeft;
            const next = ranked().filter((e)=>e !== primary)[k - 1];
            const target = next ?? primary ?? ranked()[0];
            if (!target) return;
            const a = 2 * Math.PI * k / lvl.shots;
            const r = next ? 0 : SHELL_SCATTER;
            launch(t, lvl, target, 'shell', r * Math.cos(a), r * Math.sin(a));
            return;
        }
        const target = primary ?? ranked()[0];
        if (target) {
            t.targetId = target.id;
            launch(t, lvl, target, 'missile');
        }
    }
    function updateTower(t) {
        const lvl = level(t);
        const cx = t.col + 0.5;
        const cy = t.row + 0.5;
        t.cooldown = Math.max(0, t.cooldown - dt);
        const current = findEnemy(t.targetId);
        if (!current || !inRange(current, cx, cy, lvl.range, lvl.minRange)) t.targetId = null;
        const ranked = ()=>rankTargets(s.enemies.filter((e)=>!e.dead), cx, cy, lvl.range, lvl.minRange, t.targeting, t.def.prefersUnslowed);
        if (t.salvoLeft > 0) {
            t.salvoTimer -= dt;
            if (t.salvoTimer <= EPS) {
                salvoShot(t, lvl, ranked);
                t.salvoLeft--;
                t.salvoTimer += lvl.salvoInterval;
            }
        } else if (t.cooldown <= EPS) {
            const targets = ranked();
            if (targets.length > 0) {
                t.rotation = Math.atan2(targets[0].y - cy, targets[0].x - cx);
                fire(t, lvl, targets);
                t.cooldown = lvl.cooldown;
            }
        }
        const aim = findEnemy(t.targetId);
        if (aim) t.rotation = Math.atan2(aim.y - cy, aim.x - cx);
        else t.targetId = null;
    }
    function updateProjectile(p) {
        const target = findEnemy(p.targetId);
        if (p.targetId !== null && !target) {
            if (p.kind === 'missile') {
                p.done = true;
                return;
            }
            p.targetId = null;
        }
        if (target) {
            p.targetX = target.x + p.offsetX;
            p.targetY = target.y + p.offsetY;
        }
        const d = dist(p, p.targetX, p.targetY);
        const travel = p.speed * dt;
        if (d > travel) {
            p.x += (p.targetX - p.x) / d * travel;
            p.y += (p.targetY - p.y) / d * travel;
            return;
        }
        p.x = p.targetX;
        p.y = p.targetY;
        p.done = true;
        if (p.kind === 'shell') explode(p.x, p.y, target, p);
        else if (target) hit(target, p.damage, p.damageType, p.shieldMult, p.towerId);
    }
    function sellValue(t) {
        const fresh = t.undoMark === nextEnemyId ? t.undoable : 0;
        return fresh * UNDO_REFUND + Math.floor((t.invested - fresh) * SELL_REFUND);
    }
    function refreshSellValues() {
        for (const t of s.towers)t.sellValue = sellValue(t);
    }
    function launchWave(earlyBonus) {
        s.waveIndex++;
        spawner = {
            wave: s.waveIndex,
            ticks: 0,
            spawned: waves[s.waveIndex].groups.map(()=>0)
        };
        s.waveActive = true;
        s.nextWaveIn = null;
        s.cash += earlyBonus;
        emit({
            type: 'waveStart',
            index: s.waveIndex,
            earlyBonus,
            boss: waves[s.waveIndex].boss
        });
    }
    function updateSpawner() {
        if (!spawner) return;
        const wave = waves[spawner.wave];
        const t = spawner.ticks * dt + EPS;
        let done = true;
        wave.groups.forEach((g, i)=>{
            let n = spawner.spawned[i];
            while(n < g.count && t >= g.delay + n * g.interval){
                spawnEnemy(g.enemyId, g.pathIndex, spawner.wave, 0, wave.boss === 'mid' && ENEMIES[g.enemyId].isBoss);
                n++;
            }
            spawner.spawned[i] = n;
            if (n < g.count) done = false;
        });
        spawner.ticks++;
        if (done) {
            spawner = null;
            s.waveActive = false;
            if (s.waveIndex < s.waveCount - 1) s.nextWaveIn = WAVE_COUNTDOWN;
            held = 0;
        }
    }
    function updateEnemies() {
        const heal = new Map();
        for (const m of s.enemies){
            const a = m.def.ability;
            if (a?.kind !== 'repairField') continue;
            for (const o of s.enemies){
                if (o !== m && dist(o, m.x, m.y) <= a.radius) heal.set(o, Math.max(heal.get(o) ?? 0, a.hpPerSecond));
            }
        }
        const count = s.enemies.length;
        for(let i = 0; i < count; i++){
            const e = s.enemies[i];
            const a = e.def.ability;
            const regen = (heal.get(e) ?? 0) + (a?.kind === 'regen' ? a.hpPerSecond : 0);
            if (regen > 0) e.hp = Math.min(e.maxHp, e.hp + regen * dt);
            if (a?.kind === 'shieldReboot' && s.time - e.lastDamagedAt >= a.delay - EPS) {
                e.shield = Math.min(e.maxShield, e.shield + a.perSecond * dt);
            }
            if (a?.kind === 'birthing') {
                e.birthTimer += dt;
                if (e.birthTimer >= a.interval - EPS) {
                    e.birthTimer -= a.interval;
                    for(let k = 0; k < a.count; k++){
                        spawnEnemy(a.spawn, e.pathIndex, e.wave, Math.max(0, e.progress - a.offset * (k + 1)));
                    }
                }
            }
            if (e.slowTime > 0) {
                e.slowTime -= dt;
                if (e.slowTime <= EPS) {
                    e.slowTime = 0;
                    e.slow = 0;
                }
            }
            e.slowed = e.slowTime > 0;
            e.progress += e.speed * (1 - e.slow) * dt;
            const path = paths[e.pathIndex];
            if (e.progress >= path.length) {
                e.dead = true;
                s.lives -= e.def.lives;
                emit({
                    type: 'leak',
                    enemyId: e.id,
                    defId: e.defId,
                    lives: e.def.lives
                });
                continue;
            }
            const p = pointAt(path, e.progress);
            e.x = p.x;
            e.y = p.y;
            e.heading = p.heading;
            e.distanceToCore = path.length - e.progress;
        }
    }
    function checkWaves() {
        const alive = new Set(s.enemies.map((e)=>e.wave));
        for(let w = 0; w <= s.waveIndex; w++){
            if (cleared[w] || spawner?.wave === w || alive.has(w)) continue;
            cleared[w] = true;
            const boss = waves[w].boss ? BOSS_WAVE_CLEAR_MULT : 1;
            const bonus = scaleCash((WAVE_CLEAR_BASE + WAVE_CLEAR_PER_WAVE * (w + 1)) * boss);
            s.cash += bonus;
            emit({
                type: 'waveClear',
                index: w,
                bonus
            });
        }
    }
    const MINES = POWERS.tremor_mines;
    const LANCE = POWERS.lance_strike;
    function chargePowers() {
        if (s.waveIndex < 0) return;
        for (const def of [
            MINES,
            LANCE
        ]){
            const p = s.powers[def.id];
            if (p.charges >= def.maxCharges) continue;
            p.charge += dt;
            if (p.charge < def.chargeTime - EPS) continue;
            p.charges++;
            p.charge = 0;
            emit({
                type: 'powerReady',
                power: def.id,
                charges: p.charges
            });
        }
    }
    function updateMines() {
        for (const m of [
            ...s.mines
        ]){
            if (!s.enemies.some((e)=>!e.dead && dist(e, m.x, m.y) <= MINES.triggerRadius)) continue;
            s.mines = s.mines.filter((x)=>x !== m);
            s.tremorFields.push({
                id: m.id,
                x: m.x,
                y: m.y,
                radius: MINES.fieldRadius,
                timeLeft: MINES.fieldDuration
            });
            emit({
                type: 'mineTriggered',
                mineId: m.id,
                x: m.x,
                y: m.y,
                radius: MINES.fieldRadius
            });
        }
        for (const f of s.tremorFields){
            for (const e of s.enemies)if (dist(e, f.x, f.y) <= f.radius) applySlow(e, MINES.slow, MINES.slowLinger);
            f.timeLeft -= dt;
        }
        s.tremorFields = s.tremorFields.filter((f)=>f.timeLeft > EPS);
    }
    function pulse(st, index) {
        emit({
            type: 'strikePulse',
            strikeId: st.id,
            x: st.x,
            y: st.y,
            radius: st.radius,
            index
        });
        const damage = LANCE.pulseDamage * map.hpGrowth ** exponent(Math.max(0, s.waveIndex));
        const victims = s.enemies.filter((e)=>!e.dead && dist(e, st.x, st.y) <= st.radius);
        for (const e of victims){
            const d = e.def.isBoss ? LANCE.bossFraction * (e.maxHp + e.maxShield) / LANCE.pulses : damage;
            hit(e, d, LANCE.damageType, LANCE.shieldMult, null);
        }
    }
    function updateStrikes() {
        const beam = LANCE.pulses * LANCE.pulseInterval;
        for (const st of s.strikes){
            st.timeLeft -= dt;
            if (st.phase === 'telegraph') {
                if (st.timeLeft > EPS) continue;
                st.phase = 'firing';
                st.timeLeft = beam;
            }
            if (st.fired < LANCE.pulses && beam - st.timeLeft >= st.fired * LANCE.pulseInterval - EPS) pulse(st, st.fired++);
        }
        s.strikes = s.strikes.filter((st)=>st.phase === 'telegraph' || st.timeLeft > EPS);
    }
    function powerError(power, col, row) {
        if (s.powers[power].charges < 1) return 'Charging';
        const tile = map.tiles[row]?.[col];
        if (tile === undefined) return 'Out of bounds';
        if (POWERS[power].kind === 'mine') {
            if (tile !== 'path') return 'Mines go on the lane';
            if (s.mines.some((m)=>m.col === col && m.row === row)) return 'Mine already there';
        }
        return null;
    }
    function usePower(power, col, row) {
        const error = powerError(power, col, row);
        if (error) return fail(error);
        s.powers[power].charges--;
        const x = col + 0.5;
        const y = row + 0.5;
        if (power === 'tremor_mines') {
            const m = {
                id: nextMineId++,
                col,
                row,
                x,
                y
            };
            s.mines.push(m);
            emit({
                type: 'minePlanted',
                mineId: m.id,
                col,
                row,
                x,
                y
            });
        } else {
            const st = {
                id: nextStrikeId++,
                col,
                row,
                x,
                y,
                radius: LANCE.radius,
                phase: 'telegraph',
                timeLeft: LANCE.telegraph,
                fired: 0
            };
            s.strikes.push(st);
            emit({
                type: 'strikeTelegraph',
                strikeId: st.id,
                x,
                y,
                radius: st.radius,
                delay: LANCE.telegraph
            });
        }
        return ok;
    }
    function step() {
        if (s.status !== 'playing') return;
        if (s.nextWaveIn !== null && !cleared[s.waveIndex] && held < WAVE_MAX_HOLD - EPS) {
            held += dt;
        } else if (s.nextWaveIn !== null) {
            s.nextWaveIn -= dt;
            if (s.nextWaveIn <= EPS) launchWave(0);
        }
        chargePowers();
        updateSpawner();
        updateEnemies();
        updateMines();
        updateStrikes();
        for (const t of s.towers)updateTower(t);
        for (const p of s.projectiles)updateProjectile(p);
        s.projectiles = s.projectiles.filter((p)=>!p.done);
        s.enemies = s.enemies.filter((e)=>!e.dead);
        checkWaves();
        if (s.lives <= 0) {
            s.lives = 0;
            s.status = 'defeat';
            emit({
                type: 'gameOver',
                result: 'defeat'
            });
        } else if (s.waveIndex === s.waveCount - 1 && !spawner && s.enemies.length === 0) {
            s.status = 'victory';
            emit({
                type: 'gameOver',
                result: 'victory'
            });
        }
        refreshSellValues();
        tick++;
        s.time = tick * dt;
    }
    function canBuild(col, row) {
        return map.tiles[row]?.[col] === 'build' && !s.towers.some((t)=>t.col === col && t.row === row);
    }
    function apply(cmd) {
        switch(cmd.type){
            case 'build':
                {
                    const def = TOWERS[cmd.defId];
                    if (!def) return fail('Unknown structure');
                    if (!canBuild(cmd.col, cmd.row)) return fail('Cannot build there');
                    const cost = def.levels[0].cost;
                    if (s.cash < cost) return fail('Not enough credits');
                    s.cash -= cost;
                    const t = {
                        id: nextTowerId++,
                        defId: def.id,
                        col: cmd.col,
                        row: cmd.row,
                        level: 1,
                        targeting: def.defaultTargeting,
                        rotation: 0,
                        cooldown: 0,
                        targetId: null,
                        totalDamage: 0,
                        kills: 0,
                        sellValue: cost,
                        def,
                        invested: cost,
                        undoMark: nextEnemyId,
                        undoable: cost,
                        salvoLeft: 0,
                        salvoTimer: 0
                    };
                    s.towers.push(t);
                    emit({
                        type: 'build',
                        towerId: t.id,
                        defId: def.id,
                        col: t.col,
                        row: t.row
                    });
                    return ok;
                }
            case 'upgrade':
                {
                    const t = s.towers.find((x)=>x.id === cmd.towerId);
                    if (!t) return fail('No such structure');
                    if (t.level === 3) return fail('Maximum level reached');
                    const cost = t.def.levels[t.level].cost;
                    if (s.cash < cost) return fail('Not enough credits');
                    s.cash -= cost;
                    t.level = t.level === 1 ? 2 : 3;
                    t.invested += cost;
                    t.undoable = (t.undoMark === nextEnemyId ? t.undoable : 0) + cost;
                    t.undoMark = nextEnemyId;
                    emit({
                        type: 'upgrade',
                        towerId: t.id,
                        level: t.level
                    });
                    return ok;
                }
            case 'sell':
                {
                    const t = s.towers.find((x)=>x.id === cmd.towerId);
                    if (!t) return fail('No such structure');
                    const refund = sellValue(t);
                    s.towers = s.towers.filter((x)=>x !== t);
                    s.cash += refund;
                    emit({
                        type: 'sell',
                        towerId: t.id,
                        col: t.col,
                        row: t.row,
                        refund
                    });
                    return ok;
                }
            case 'setTargeting':
                {
                    const t = s.towers.find((x)=>x.id === cmd.towerId);
                    if (!t) return fail('No such structure');
                    t.targeting = cmd.mode;
                    return ok;
                }
            case 'callWave':
                {
                    if (s.waveIndex >= s.waveCount - 1) return fail('No more waves');
                    if (spawner) return fail('Wave still deploying');
                    launchWave(earlyCallBonus(s.nextWaveIn, config.difficultyId));
                    return ok;
                }
            case 'usePower':
                return usePower(cmd.power, cmd.col, cmd.row);
            case 'pause':
                if (s.status !== 'playing') return fail('Not playing');
                s.status = 'paused';
                return ok;
            case 'resume':
                if (s.status !== 'paused') return fail('Not paused');
                s.status = 'playing';
                return ok;
            case 'setSpeed':
                if (![
                    1,
                    2,
                    3
                ].includes(cmd.speed)) return fail('Invalid speed');
                s.speed = cmd.speed;
                return ok;
        }
    }
    function dispatch(cmd) {
        if (s.status === 'victory' || s.status === 'defeat') return fail('Mission over');
        if (s.status === 'paused' && cmd.type !== 'resume' && cmd.type !== 'setSpeed') return fail('Game paused');
        const r = apply(cmd);
        refreshSellValues();
        return r;
    }
    const game = {
        get state () {
            return s;
        },
        dispatch,
        step,
        canBuild,
        canUsePower: (power, col, row)=>powerError(power, col, row) === null,
        drainEvents () {
            const events = s.events;
            s.events = [];
            return events;
        }
    };
    return {
        game,
        state: s,
        spawnEnemy
    };
}
