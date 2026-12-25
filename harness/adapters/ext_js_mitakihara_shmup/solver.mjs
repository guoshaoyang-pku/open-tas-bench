/**
 * solver.mjs — Baseline vs Rolling-Beam / Potential-Field Bullet-Dodging TAS Solver
 * Uses exact cloned Q16.16 states from adapter.mjs (zero-float physics, deterministic).
 */

import { ACTIONS, ARENA_W, ARENA_H, encodeAction } from "./adapter.mjs";

export function runBaseline(adapter, maxTicks = 7200) {
  adapter.reset();
  const actions = [];
  for (let t = 0; t < maxTicks; t++) {
    const st = adapter.getState();
    if (st.gameOver || st.cleared) break;
    // Simple deterministic horizontal triangle sweep at bottom center (no dodging intelligence)
    const period = 160;
    const phase = t % period;
    const dirX = phase < period / 2 ? -1 : 1;
    const act = encodeAction(dirX, 0, false);
    actions.push(act);
    adapter.step(act);
  }
  return { actions, state: adapter.getState() };
}

function scoreState(st, core, hitsDelta, killsDelta, seedsDelta, cfg) {
  const { fromQ16 } = core;
  const p = st.player;
  const px = fromQ16(p.xQ16);
  const py = fromQ16(p.yQ16);

  if (st.gameOver || st.deaths > 0) return -1e9;
  if (st.cleared) return 1e8 - st.tick;

  let val = 0;
  val -= hitsDelta * cfg.hitPenalty;
  val += killsDelta * 220;
  val += seedsDelta * 140;
  val += st.score * 0.25;
  val += p.hopeMana * 1.2;
  val -= p.despairCorrupt * 0.8;

  // Potential field: repulse enemy bullets strongly
  let minBulletDistSq = 1e12;
  for (let i = 0; i < st.enemyBullets.length; i++) {
    const eb = st.enemyBullets[i];
    const ex = fromQ16(eb.xQ16);
    const ey = fromQ16(eb.yQ16);
    const dx = px - ex;
    const dy = py - ey;
    const d2 = dx * dx + dy * dy;
    if (d2 < minBulletDistSq) minBulletDistSq = d2;
    if (d2 < 90 * 90) {
      val -= cfg.bulletRepulse / (d2 + 80);
    }
  }

  // Potential field: repulse familiars so player doesn't ram them
  for (let i = 0; i < st.familiars.length; i++) {
    const fam = st.familiars[i];
    const fx = fromQ16(fam.xQ16);
    const fy = fromQ16(fam.yQ16);
    const dx = px - fx;
    const dy = py - fy;
    const d2 = dx * dx + dy * dy;
    if (d2 < 75 * 75) {
      val -= cfg.famRepulse / (d2 + 120);
    }
  }

  // Target alignment (maximize Madoka 3-way spread DPS)
  if (st.boss) {
    const bx = fromQ16(st.boss.xQ16);
    val -= Math.abs(px - bx) * cfg.bossAlignWeightX;
    val += (st.boss.maxHp - st.boss.hp) * 18;
    // Stay in lower-mid lane against boss for dodge room
    val -= Math.abs(py - cfg.bossPreferredY) * cfg.alignWeightY;
  } else {
    // Pick nearest / lowest threatening familiar to intercept from below
    let bestFam = null;
    let bestScore = -1e9;
    for (let i = 0; i < st.familiars.length; i++) {
      const fam = st.familiars[i];
      const fx = fromQ16(fam.xQ16);
      const fy = fromQ16(fam.yQ16);
      if (fy > py - 10) continue;
      const priority = fy * 1.4 - Math.abs(px - fx) * 0.45 + (fam.isElite ? 60 : 0);
      if (priority > bestScore) {
        bestScore = priority;
        bestFam = fam;
      }
    }
    if (bestFam) {
      val -= Math.abs(px - fromQ16(bestFam.xQ16)) * cfg.famAlignWeightX;
    } else {
      val -= Math.abs(px - ARENA_W * 0.5) * 0.15;
    }
    val -= Math.abs(py - cfg.stagePreferredY) * cfg.alignWeightY;
  }

  // Gentle attraction to safe Grief Seeds
  for (let i = 0; i < st.griefSeeds.length; i++) {
    const sd = st.griefSeeds[i];
    const sx = fromQ16(sd.xQ16);
    const sy = fromQ16(sd.yQ16);
    if (sy > py - 220 && sy < ARENA_H - 12 && minBulletDistSq > 55 * 55) {
      const dist = Math.hypot(px - sx, py - sy);
      val += (sd.isMajor ? 180 : 95) / (dist + 25);
    }
  }

  // Soft wall margin penalty (avoid corner traps)
  const wm = cfg.wallMargin;
  if (px < wm) val -= (wm - px) * 2.2;
  if (px > ARENA_W - wm) val -= (px - (ARENA_W - wm)) * 2.2;
  if (py < 200) val -= (200 - py) * 0.8;
  if (py > ARENA_H - 22) val -= (py - (ARENA_H - 22)) * 2.5;

  return val;
}

export function runBeamPotentialTas(adapter, core, opts = {}) {
  const cfg = {
    maxTicks: opts.maxTicks ?? 7200,
    horizonStep: opts.horizonStep ?? 6,
    beamDepth: opts.beamDepth ?? 2,
    beamWidth: opts.beamWidth ?? 4,
    hitPenalty: opts.hitPenalty ?? 6e6,
    bulletRepulse: opts.bulletRepulse ?? 28000,
    famRepulse: opts.famRepulse ?? 22000,
    bossAlignWeightX: opts.bossAlignWeightX ?? 0.65,
    famAlignWeightX: opts.famAlignWeightX ?? 0.55,
    alignWeightY: opts.alignWeightY ?? 0.25,
    bossPreferredY: opts.bossPreferredY ?? 415,
    stagePreferredY: opts.stagePreferredY ?? 428,
    wallMargin: opts.wallMargin ?? 36,
  };

  adapter.reset();
  const actions = [];

  for (let t = 0; t < cfg.maxTicks; t++) {
    const st = adapter.getState();
    if (st.gameOver || st.cleared) break;

    const baseHits = st.hitsTaken;
    const baseKills = st.killsTotal;
    const baseSeeds = st.griefSeedsCollected;

    // 1-ply beam search over macro-actions of length horizonStep
    let beam = [{ state: st, firstAct: null, score: 0 }];

    for (let d = 0; d < cfg.beamDepth; d++) {
      const nextBeam = [];
      for (const node of beam) {
        for (let ai = 0; ai < ACTIONS.length; ai++) {
          const act = ACTIONS[ai];
          const clone = adapter.cloneState(node.state);
          const steps = d === 0 ? cfg.horizonStep : cfg.horizonStep;
          for (let k = 0; k < steps; k++) {
            if (clone.gameOver || clone.cleared) break;
            adapter.stepClone(clone, act);
          }
          const sc = scoreState(
            clone,
            core,
            clone.hitsTaken - baseHits,
            clone.killsTotal - baseKills,
            clone.griefSeedsCollected - baseSeeds,
            cfg
          );
          nextBeam.push({
            state: clone,
            firstAct: node.firstAct ?? act,
            score: sc,
          });
        }
      }
      nextBeam.sort((a, b) => b.score - a.score);
      beam = nextBeam.slice(0, cfg.beamWidth);
    }

    let chosenAct = beam[0]?.firstAct || "N";

    // Optimal Law of Cycles ultimate check (Madoka: purges bullets, clears fams, -350 boss HP, -40 despair)
    const p = st.player;
    if (p.hopeMana >= 100) {
      const imminentHit = beam[0] && beam[0].score < -1e5;
      const bossReady = st.boss && st.boss.hp >= 220;
      const highDespair = p.despairCorrupt >= 70;
      if (imminentHit || bossReady || highDespair) {
        chosenAct = `${chosenAct}!`;
      }
    }

    actions.push(chosenAct);
    adapter.step(chosenAct);
  }

  return { actions, state: adapter.getState() };
}
