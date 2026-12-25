import { createGame } from "./core/sim/index.mjs";
import { resolveHit } from "./core/sim/damage.mjs";
import { buildPath } from "./core/sim/path.mjs";
import { inRange } from "./core/sim/targeting.mjs";
import {
  buildWaves,
  CHAIN_FALLOFF,
  CHAIN_JUMP_RANGE,
  DIFFICULTIES,
  ENEMIES,
  hpExponent,
  MAPS,
  MID_BOSS_HP_MULT,
  POWERS,
  TOWER_LIST,
  TOWERS,
} from "./core/data/index.mjs";
import { computeScore } from "./adapter.mjs";
import { MAX_TICKS } from "./levels.mjs";

const DEFAULT_ORDER = [
  "picket", "thumper", "picket", "arc_coil", "longshot", "stasis",
  "breacher", "thumper", "arc_coil", "longshot",
];

function pathCells(map) {
  const cells = new Map();
  for (const path of map.paths) {
    const seen = new Set();
    for (let i = 1; i < path.length; i++) {
      const [c0, r0] = path[i - 1];
      const [c1, r1] = path[i];
      const steps = Math.abs(c1 - c0) + Math.abs(r1 - r0);
      for (let k = 0; k <= steps; k++) {
        const col = c0 + Math.sign(c1 - c0) * k;
        const row = r0 + Math.sign(r1 - r0) * k;
        const key = `${col},${row}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const cell = cells.get(key) ?? { x: col + 0.5, y: row + 0.5, w: 0 };
        cell.w++;
        cells.set(key, cell);
      }
    }
  }
  return [...cells.values()];
}

function coverage(cells, col, row, lvl) {
  let score = 0;
  for (const c of cells) {
    if (inRange(c, col + 0.5, row + 0.5, lvl.range, lvl.minRange)) score += c.w;
  }
  return score;
}

function bestPad(game, map, cells, lvl, topK = 1) {
  const cands = [];
  for (let row = 0; row < map.rows; row++) {
    for (let col = 0; col < map.cols; col++) {
      if (!game.canBuild(col, row)) continue;
      const score = coverage(cells, col, row, lvl);
      if (score > 0) cands.push({ col, row, score });
    }
  }
  if (cands.length === 0) return null;
  cands.sort((a, b) => b.score - a.score || a.row - b.row || a.col - b.col);
  return topK === 1 ? cands[0] : cands.slice(0, topK);
}

/**
 * Baseline strategy: upstream-style greedy cycle on best path coverage.
 * No command powers, no early wave calls, no threat model.
 */
export function runBaseline(level, maxTicks = MAX_TICKS) {
  const game = createGame({ mapId: level.mapId, difficultyId: level.difficultyId });
  const map = MAPS[level.mapId];
  const cells = pathCells(map);
  const actions = [];
  let next = 0;
  let upgradeTurn = false;
  let ticks = 0;

  const dispatchRec = (cmd) => {
    const res = game.dispatch(cmd);
    if (res.ok) actions.push({ t: ticks, cmd });
    return res.ok;
  };

  while (game.state.status === "playing" && ticks < maxTicks) {
    if (ticks % 15 === 0) {
      const s = game.state;
      const def = TOWERS[DEFAULT_ORDER[next % DEFAULT_ORDER.length]];
      const best = bestPad(game, map, cells, def.levels[0]);
      const up = s.towers
        .filter((t) => t.level < 3)
        .sort((a, b) => a.level - b.level || a.id - b.id)[0];
      const wantUpgrade = up && (!best || (s.towers.length >= 6 && upgradeTurn));
      if (wantUpgrade && dispatchRec({ type: "upgrade", towerId: up.id })) {
        upgradeTurn = false;
      } else if (
        !wantUpgrade &&
        best &&
        dispatchRec({ type: "build", defId: def.id, col: best.col, row: best.row })
      ) {
        next++;
        upgradeTurn = true;
      } else if (s.waveIndex < 0) {
        dispatchRec({ type: "callWave" });
      }
    }
    game.drainEvents();
    game.step();
    ticks++;
  }
  game.drainEvents();
  return { actions, ticks, status: game.state.status };
}

function threats(map, waves, diff, from, to) {
  const out = [];
  const lengths = map.paths.map((p) => buildPath(p).length);
  for (let w = Math.max(0, from); w <= Math.min(to, waves.length - 1); w++) {
    const wave = waves[w];
    const growth =
      (map.hpGrowth + diff.growthAdd) ** hpExponent(w, map.waves.length) * diff.hpMult;
    const push = (id, count, interval, pathIndex) => {
      const def = ENEMIES[id];
      const scale = growth * (wave.boss === "mid" && def.isBoss ? MID_BOSS_HP_MULT : 1);
      const speed = def.speed * diff.speedMult;
      const regen =
        def.ability?.kind === "regen" ? (def.ability.hpPerSecond * lengths[pathIndex]) / speed : 0;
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
        stake: count * def.lives,
      });
    };
    for (const grp of wave.groups) {
      push(grp.enemyId, grp.count, grp.interval, grp.pathIndex);
      const a = ENEMIES[grp.enemyId].ability;
      if (a?.kind === "broodBurst")
        push(a.spawn, a.count * grp.count, grp.interval / a.count, grp.pathIndex);
      if (a?.kind === "birthing")
        push(a.spawn, Math.ceil(60 / a.interval) * a.count, a.interval / a.count, grp.pathIndex);
    }
  }
  return out;
}

function effDps(def, L, t, slowValue) {
  const hpHit = resolveHit(0, t.armor, t.def.size, L.damage, def.damageType, 1).hpDamage;
  const shHit = L.damage * L.shieldMult;
  const exec = t.def.isBoss || t.shield > 0 ? 1 : 1 - L.executeThreshold;
  const hits = Math.ceil(t.shield / shHit + (t.hp * exec) / hpHit - 1e-6);
  const spacing = t.speed * t.interval;
  let multi = L.shots * Math.min(L.beamTargets, t.count);
  if (L.splashRadius > 0 && t.count > 1) {
    multi *= 1 + 0.3 * Math.min(t.count - 1, L.splashRadius / spacing);
  }
  if (L.chainTargets > 0 && t.count > 1 && spacing <= CHAIN_JUMP_RANGE) {
    for (let k = 1; k <= Math.min(L.chainTargets, t.count - 1); k++) {
      multi += CHAIN_FALLOFF ** k;
    }
  }
  const dps = ((t.hp + t.shield) / hits) * (multi / L.cooldown);
  const slow =
    L.slow > 0 && t.def.ability?.kind !== "slowImmune"
      ? L.slow * slowValue * (t.def.isBoss ? 0.5 : 1)
      : 0;
  return dps + slow;
}

/**
 * Evaluate a parameterized TAS policy for tower placement, upgrades, targeting,
 * command powers, and early wave-call timing.
 */
export function runPolicy(level, cfg, maxTicks = MAX_TICKS) {
  const {
    margin = 2.0,
    settle = 0.8,
    slowValue = 40,
    bossDistraction = 0.4,
    horizon = 3,
    upgradeBias = 1.0,
    stepEvery = 20,
    earlyCallMaxEnemies = 0, // 0 = disabled, >0 = call early when enemies <= this
    earlyCallWhenNoBoss = true,
    earlyCallSkipFirst = false,
    earlyCallMinNextWaveIn = 0,
    earlyCallMinRemainingSec = 0,
    earlyCallMaxWave = 999,
    usePowers = true,
    lanceThreshold = 0.7,
    bossStrongest = true,
    padChoices = 1, // >1 picks best scoring pad among top-K
    towerWeights = {},
  } = cfg;

  const game = createGame({ mapId: level.mapId, difficultyId: level.difficultyId });
  const map = MAPS[level.mapId];
  const diff = DIFFICULTIES[level.difficultyId];
  const waves = buildWaves(map, game.state.waveCount);
  const pathCellList = map.paths.map((p) => pathCells({ ...map, paths: [p] }));
  const allCells = pathCells(map);
  const [coreCol, coreRow] = map.paths[0].at(-1);
  const toCore = (c) => Math.hypot(c.x - coreCol - 0.5, c.y - coreRow - 0.5);

  const actions = [];
  let ticks = 0;
  let leaks = 0;
  let earlyBonusTotal = 0;
  const targetedBossTowers = new Set();

  const drain = () => {
    for (const ev of game.drainEvents()) {
      if (ev.type === "leak") leaks++;
      else if (ev.type === "waveStart") earlyBonusTotal += ev.earlyBonus;
    }
  };

  const dispatchRec = (cmd) => {
    const res = game.dispatch(cmd);
    if (res.ok) {
      actions.push({ t: ticks, cmd });
      drain();
    }
    return res.ok;
  };

  while (game.state.status === "playing" && ticks < maxTicks) {
    if (ticks % stepEvery === 0) {
      const s = game.state;

      // Build/upgrade threat-model decision (multi-action per tick when rich)
      for (let act = 0; act < 3; act++) {
        const pool = threats(map, waves, diff, s.waveIndex, s.waveIndex + horizon);
        const contrib = (def, L, col, row) =>
          pool.map((t) => {
            const exposure =
              coverage(pathCellList[t.pathIndex], col, row, L) / t.speed +
              (t.count - 1) * t.interval;
            const focus =
              t.def.isBoss && def.defaultTargeting !== "strongest" ? bossDistraction : 1;
            return (focus * effDps(def, L, t, slowValue) * exposure) / (t.count * t.ehp);
          });
        const r = pool.map(() => 0);
        for (const tw of s.towers) {
          const def = TOWERS[tw.defId];
          contrib(def, def.levels[tw.level - 1], tw.col, tw.row).forEach((v, i) => (r[i] += v));
        }
        const leak2 = (t, ri) => (t.stake * Math.exp(-ri / margin)) ** 2;
        const gain = (delta) =>
          pool.reduce((a, t, i) => a + leak2(t, r[i]) - leak2(t, r[i] + delta[i]), 0);

        const cands = [];
        for (const def of TOWER_LIST) {
          const w = towerWeights[def.id] ?? 1.0;
          const L = def.levels[0];
          const pads = bestPad(game, map, allCells, L, padChoices);
          if (!pads) continue;
          const padList = Array.isArray(pads) ? pads : [pads];
          for (const pad of padList) {
            const val = gain(contrib(def, L, pad.col, pad.row)) * w;
            cands.push({
              ratio: val / L.cost,
              cost: L.cost,
              cmd: { type: "build", defId: def.id, col: pad.col, row: pad.row },
            });
          }
        }
        for (const tw of s.towers) {
          if (tw.level === 3) continue;
          const def = TOWERS[tw.defId];
          const w = (towerWeights[def.id] ?? 1.0) * upgradeBias;
          const now = contrib(def, def.levels[tw.level - 1], tw.col, tw.row);
          const next = contrib(def, def.levels[tw.level], tw.col, tw.row);
          const val = gain(next.map((v, i) => v - now[i])) * w;
          const cost = def.levels[tw.level].cost;
          cands.push({
            ratio: val / cost,
            cost,
            cmd: { type: "upgrade", towerId: tw.id },
          });
        }
        if (cands.length === 0) break;
        cands.sort((a, b) => b.ratio - a.ratio);
        const top = cands[0];
        const pick = cands.find((c) => c.cost <= s.cash && c.ratio >= top.ratio * settle);
        if (!pick) break;
        if (!dispatchRec(pick.cmd)) break;
      }

      // Optional boss targeting optimization
      if (bossStrongest && s.waveIndex >= 0 && waves[s.waveIndex]?.boss) {
        for (const tw of s.towers) {
          if ((tw.defId === "longshot" || tw.defId === "breacher") && tw.targeting !== "strongest" && !targetedBossTowers.has(tw.id)) {
            if (dispatchRec({ type: "setTargeting", towerId: tw.id, mode: "strongest" })) {
              targetedBossTowers.add(tw.id);
            }
          }
        }
      }

      // Command powers
      if (usePowers) {
        const mines = POWERS.tremor_mines;
        while (s.powers.tremor_mines.charges > 0) {
          let best = null;
          for (const c of allCells) {
            const col = Math.floor(c.x);
            const row = Math.floor(c.y);
            if (!game.canUsePower("tremor_mines", col, row)) continue;
            if (s.mines.some((m) => Math.hypot(m.x - c.x, m.y - c.y) <= mines.fieldRadius)) continue;
            const rings = s.towers.filter((t) => {
              const L = TOWERS[t.defId].levels[t.level - 1];
              return inRange(c, t.col + 0.5, t.row + 0.5, L.range, L.minRange);
            }).length;
            if (!best || rings > best.rings || (rings === best.rings && toCore(c) < toCore(best.cell))) {
              best = { cell: c, rings };
            }
          }
          if (!best || best.rings === 0) break;
          if (!dispatchRec({ type: "usePower", power: "tremor_mines", col: Math.floor(best.cell.x), row: Math.floor(best.cell.y) })) break;
        }

        const lance = POWERS.lance_strike;
        const totalStrikeDmg =
          lance.impactDamage + lance.pulseDamage * Math.floor(lance.duration / lance.pulseInterval);
        if (s.powers.lance_strike.charges > 0 && s.enemies.length > 0) {
          const boss = s.enemies.find((e) => ENEMIES[e.defId].isBoss);
          if (boss) {
            dispatchRec({
              type: "usePower",
              power: "lance_strike",
              col: Math.floor(boss.x),
              row: Math.floor(boss.y),
            });
          } else {
            let bestTile = null;
            for (const e of s.enemies) {
              const col = Math.floor(e.x);
              const row = Math.floor(e.y);
              if (!game.canUsePower("lance_strike", col, row)) continue;
              const cx = col + 0.5;
              const cy = row + 0.5;
              let val = 0;
              for (const o of s.enemies) {
                if (Math.hypot(o.x - cx, o.y - cy) <= lance.radius) val += o.hp + o.shield;
              }
              if (!bestTile || val > bestTile.val) bestTile = { col, row, val };
            }
            if (bestTile && bestTile.val >= totalStrikeDmg * lanceThreshold) {
              dispatchRec({
                type: "usePower",
                power: "lance_strike",
                col: bestTile.col,
                row: bestTile.row,
              });
            }
          }
        }
      }

      // Wave calling: start wave 1 immediately once initial towers are placed, and optionally early-call subsequent waves
      if (s.waveIndex < 0) {
        dispatchRec({ type: "callWave" });
      } else if (
        earlyCallMaxEnemies > 0 &&
        s.nextWaveIn !== null &&
        s.waveIndex + 1 < s.waveCount &&
        s.waveIndex + 1 <= earlyCallMaxWave &&
        (!earlyCallSkipFirst || s.waveIndex >= 1) &&
        s.enemies.length <= earlyCallMaxEnemies &&
        s.nextWaveIn >= earlyCallMinNextWaveIn &&
        (!earlyCallWhenNoBoss || (!waves[s.waveIndex]?.boss && !waves[s.waveIndex + 1]?.boss)) &&
        s.nextWaveIn >= earlyCallMinRemainingSec
      ) {
        dispatchRec({ type: "callWave" });
      }
    }

    game.step();
    drain();
    ticks++;
  }

  const s = game.state;
  const cleared = s.status === "victory";
  const score = computeScore({
    cleared,
    leaks,
    lives: s.lives,
    cash: s.cash,
    ticks,
    earlyBonusTotal,
    waveReached: Math.max(0, s.waveIndex + 1),
  });

  return {
    cfg,
    actions,
    cleared,
    leaks,
    lives: s.lives,
    cash: s.cash,
    ticks,
    earlyBonusTotal,
    waveReached: Math.max(0, s.waveIndex + 1),
    score,
    status: s.status,
  };
}

/**
 * Deterministic multi-stage TAS search over solver + early-call + power + targeting parameters.
 */
export function runTasSearch(level) {
  const candidates = [
    // Core threat-model anchors
    { label: "default_powers", margin: 2.0, settle: 0.8, slowValue: 40, bossDistraction: 0.4, horizon: 3, upgradeBias: 1.0, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 0 },
    { label: "safe_early_2", margin: 2.0, settle: 0.8, slowValue: 40, bossDistraction: 0.4, horizon: 3, upgradeBias: 1.0, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 2, earlyCallWhenNoBoss: true },
    { label: "safe_early_5", margin: 2.0, settle: 0.8, slowValue: 40, bossDistraction: 0.4, horizon: 3, upgradeBias: 1.0, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 5, earlyCallWhenNoBoss: true },
    { label: "safe_early_10", margin: 2.0, settle: 0.8, slowValue: 40, bossDistraction: 0.4, horizon: 3, upgradeBias: 1.0, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 10, earlyCallWhenNoBoss: true },
    { label: "all_early_4", margin: 2.0, settle: 0.8, slowValue: 40, bossDistraction: 0.4, horizon: 3, upgradeBias: 1.0, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 4, earlyCallWhenNoBoss: false },
    { label: "all_early_8", margin: 2.2, settle: 0.8, slowValue: 40, bossDistraction: 0.4, horizon: 3, upgradeBias: 1.0, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 8, earlyCallWhenNoBoss: false },
    { label: "all_early_15", margin: 2.4, settle: 0.75, slowValue: 50, bossDistraction: 0.4, horizon: 3, upgradeBias: 1.05, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 15, earlyCallWhenNoBoss: false },
    { label: "all_early_25", margin: 2.5, settle: 0.75, slowValue: 50, bossDistraction: 0.4, horizon: 4, upgradeBias: 1.1, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 25, earlyCallWhenNoBoss: false },
    { label: "all_early_40", margin: 2.5, settle: 0.75, slowValue: 50, bossDistraction: 0.4, horizon: 4, upgradeBias: 1.15, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 40, earlyCallWhenNoBoss: false },
    // Margin / horizon / settle / upgrade sweeps
    { label: "m1.5_h3_u1.2", margin: 1.5, settle: 0.75, slowValue: 50, bossDistraction: 0.35, horizon: 3, upgradeBias: 1.2, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 5, earlyCallWhenNoBoss: false },
    { label: "m1.8_h4_s0.9", margin: 1.8, settle: 0.9, slowValue: 60, bossDistraction: 0.3, horizon: 4, upgradeBias: 1.15, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 5, earlyCallWhenNoBoss: false },
    { label: "m2.4_h4_s0.85", margin: 2.4, settle: 0.85, slowValue: 60, bossDistraction: 0.3, horizon: 4, upgradeBias: 1.1, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 5, earlyCallWhenNoBoss: false },
    { label: "m3.0_h5_u1.3", margin: 3.0, settle: 0.8, slowValue: 70, bossDistraction: 0.25, horizon: 5, upgradeBias: 1.3, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 3, earlyCallWhenNoBoss: true },
    { label: "m2.2_slow80", margin: 2.2, settle: 0.8, slowValue: 80, bossDistraction: 0.35, horizon: 4, upgradeBias: 1.0, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 4, earlyCallWhenNoBoss: false },
    { label: "m2.2_lowslow", margin: 2.2, settle: 0.8, slowValue: 20, bossDistraction: 0.35, horizon: 4, upgradeBias: 1.0, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 4, earlyCallWhenNoBoss: false },
    // Tower weight variants (boss killer / splash / chain)
    { label: "heavy_breacher_long", margin: 2.2, settle: 0.8, slowValue: 50, bossDistraction: 0.3, horizon: 4, upgradeBias: 1.1, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 4, earlyCallWhenNoBoss: false, towerWeights: { breacher: 1.35, longshot: 1.25, stasis: 1.1 } },
    { label: "heavy_arc_thumper", margin: 2.2, settle: 0.8, slowValue: 50, bossDistraction: 0.4, horizon: 3, upgradeBias: 1.05, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 4, earlyCallWhenNoBoss: false, towerWeights: { arc_coil: 1.3, thumper: 1.25, stasis: 1.15 } },
    { label: "heavy_picket_up", margin: 2.0, settle: 0.8, slowValue: 40, bossDistraction: 0.4, horizon: 3, upgradeBias: 1.35, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 4, earlyCallWhenNoBoss: false, towerWeights: { picket: 1.25, breacher: 1.2 } },
    { label: "pad3_early4", margin: 2.2, settle: 0.8, slowValue: 50, bossDistraction: 0.35, horizon: 4, upgradeBias: 1.1, stepEvery: 20, usePowers: true, padChoices: 3, earlyCallMaxEnemies: 4, earlyCallWhenNoBoss: false },
    { label: "early_wave_fast_50", margin: 2.2, settle: 0.75, slowValue: 55, bossDistraction: 0.35, horizon: 4, upgradeBias: 1.15, stepEvery: 20, usePowers: true, earlyCallMaxEnemies: 50, earlyCallWhenNoBoss: false },
  ];

  let best = null;
  let evals = 0;
  const log = [];

  // Stage 1: coarse sweep
  for (const cfg of candidates) {
    const res = runPolicy(level, cfg);
    evals++;
    log.push({
      label: cfg.label,
      cleared: res.cleared,
      leaks: res.leaks,
      lives: res.lives,
      ticks: res.ticks,
      cash: Math.round(res.cash),
      earlyBonus: Math.round(res.earlyBonusTotal),
      score: res.score,
    });
    if (!best || res.score > best.score) best = res;
  }

  // Stage 2: local refinement around best config (push earlyCallMaxEnemies & lance/margin/upgrade/settle)
  const baseCfg = { ...best.cfg };
  const refines = [
    { ...baseCfg, label: "refine_early_plus10", earlyCallMaxEnemies: Math.max(0, (baseCfg.earlyCallMaxEnemies ?? 0) + 10), earlyCallWhenNoBoss: false },
    { ...baseCfg, label: "refine_early_plus20", earlyCallMaxEnemies: Math.max(0, (baseCfg.earlyCallMaxEnemies ?? 0) + 20), earlyCallWhenNoBoss: false },
    { ...baseCfg, label: "refine_early_100", earlyCallMaxEnemies: 100, earlyCallWhenNoBoss: false },
    { ...baseCfg, label: "refine_early_100_skip1", earlyCallMaxEnemies: 100, earlyCallWhenNoBoss: false, earlyCallSkipFirst: true },
    { ...baseCfg, label: "refine_early_half", earlyCallMaxEnemies: Math.max(0, Math.floor((baseCfg.earlyCallMaxEnemies ?? 0) / 2)) },
    { ...baseCfg, label: "refine_lance_0.4", lanceThreshold: 0.4 },
    { ...baseCfg, label: "refine_lance_0.9", lanceThreshold: 0.9 },
    { ...baseCfg, label: "refine_up_1.3", upgradeBias: 1.3 },
    { ...baseCfg, label: "refine_up_0.85", upgradeBias: 0.85 },
    { ...baseCfg, label: "refine_settle_0.65", settle: 0.65 },
    { ...baseCfg, label: "refine_settle_0.95", settle: 0.95 },
    { ...baseCfg, label: "refine_step_10", stepEvery: 10 },
  ];

  for (const cfg of refines) {
    const res = runPolicy(level, cfg);
    evals++;
    log.push({
      label: cfg.label,
      cleared: res.cleared,
      leaks: res.leaks,
      lives: res.lives,
      ticks: res.ticks,
      cash: Math.round(res.cash),
      earlyBonus: Math.round(res.earlyBonusTotal),
      score: res.score,
    });
    if (res.score > best.score) best = res;
  }

  return { best, evals, log };
}
