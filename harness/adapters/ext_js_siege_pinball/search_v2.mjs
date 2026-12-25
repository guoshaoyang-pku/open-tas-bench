import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TICK_RATE_HZ = 60;
const DT = 1 / TICK_RATE_HZ;
const MAX_TICKS = 10800;

const args = process.argv.slice(2);
const repoDir = path.resolve(args[0]);
const tableId = args[1];
const outFile = path.resolve(args[2]);
const cfg = JSON.parse(args[3] || '{}');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      specifier.endsWith('.js') &&
      context.parentURL &&
      context.parentURL.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const tsCandidate = path.resolve(parentDir, specifier.slice(0, -3) + '.ts');
      if (fs.existsSync(tsCandidate)) {
        return { url: pathToFileURL(tsCandidate).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const { createGame, stepGame } = await import(pathToFileURL(path.join(repoDir, 'src/engine/game.ts')).href);

function saveState(g) {
  return {
    ball: { pos: { x: g.ball.pos.x, y: g.ball.pos.y }, vel: { x: g.ball.vel.x, y: g.ball.vel.y }, radius: g.ball.radius },
    left: { ...g.left, pivot: { x: g.left.pivot.x, y: g.left.pivot.y } },
    right: { ...g.right, pivot: { x: g.right.pivot.x, y: g.right.pivot.y } },
    phase: g.phase,
    score: g.score,
    ballNumber: g.ballNumber,
    ballsLeft: g.ballsLeft,
    targetsDown: [...g.targetsDown],
    gateOpen: g.gateOpen,
    siegeLevel: g.siegeLevel,
    plungerCharge: g.plungerCharge,
    cooldowns: Array.from(g.cooldowns.entries()),
    serveDelay: g.serveDelay,
    ballSave: g.ballSave,
    saveSpent: g.saveSpent,
    scoopHold: g.scoopHold ? { ...g.scoopHold } : null,
    lampsLit: Array.from(g.lampsLit.values()),
    targetActives: g.table.targets.map((t) => t.active),
    laneGateActive: g.table.laneGate.active,
    portcullisActive: g.table.portcullis.active,
    shutterActives: g.table.scoops.map((s) => s.shutter.active),
  };
}

function restoreState(g, s) {
  g.ball = { pos: { x: s.ball.pos.x, y: s.ball.pos.y }, vel: { x: s.ball.vel.x, y: s.ball.vel.y }, radius: s.ball.radius };
  g.left = { ...s.left, pivot: { x: s.left.pivot.x, y: s.left.pivot.y } };
  g.right = { ...s.right, pivot: { x: s.right.pivot.x, y: s.right.pivot.y } };
  g.phase = s.phase;
  g.score = s.score;
  g.ballNumber = s.ballNumber;
  g.ballsLeft = s.ballsLeft;
  g.targetsDown = [...s.targetsDown];
  g.gateOpen = s.gateOpen;
  g.siegeLevel = s.siegeLevel;
  g.plungerCharge = s.plungerCharge;
  g.cooldowns.clear();
  for (const [k, v] of s.cooldowns) g.cooldowns.set(k, v);
  g.serveDelay = s.serveDelay;
  g.ballSave = s.ballSave;
  g.saveSpent = s.saveSpent;
  g.scoopHold = s.scoopHold ? { ...s.scoopHold } : null;
  g.lampsLit.clear();
  for (const k of s.lampsLit) g.lampsLit.add(k);
  for (let i = 0; i < g.table.targets.length; i++) g.table.targets[i].active = s.targetActives[i];
  g.table.laneGate.active = s.laneGateActive;
  g.table.portcullis.active = s.portcullisActive;
  for (let i = 0; i < g.table.scoops.length; i++) g.table.scoops[i].shutter.active = s.shutterActives[i];
}

function reactiveFlipperInput(g) {
  if (g.phase !== 'playing') return { left: false, right: false };
  const bx = g.ball.pos.x, by = g.ball.pos.y, vy = g.ball.vel.y;
  const lp = g.table.pivots.left, rp = g.table.pivots.right;
  const centerX = (lp.x + rp.x) * 0.5, py = lp.y;
  if (!(by > py - 45 && by < py + 115 && vy > -250)) return { left: false, right: false };
  return { left: bx >= lp.x - 45 && bx <= centerX + 20, right: bx <= rp.x + 45 && bx >= centerX - 20 };
}

const g = createGame(tableId);
const lp = g.table.pivots.left, rp = g.table.pivots.right;
const centerX = (lp.x + rp.x) * 0.5, py = lp.y, laneX = g.table.laneX;

const name = cfg.name || 'default';
const scoreW = cfg.scoreW ?? 1.0;
const levelW = cfg.levelW ?? 80000;
const keepW = cfg.keepW ?? 80000;
const gateW = cfg.gateW ?? 20000;
const targetW = cfg.targetW ?? 4500;
const scoopW = cfg.scoopW ?? 12000;
const lampW = cfg.lampW ?? 600;
const lampCompW = cfg.lampCompW ?? 20000;
const aliveW = cfg.aliveW ?? 18;
const drainPen = cfg.drainPen ?? 350000;
const savePen = cfg.savePen ?? 120000;
const horizon = cfg.horizon ?? 210;
const coarseDelays = cfg.coarseDelays ?? [0, 2, 4, 7, 10, 13, 16];
const coarseHolds = cfg.coarseHolds ?? [6, 12];
const useFine = cfg.useFine ?? true;
const fastSpeedBonus = cfg.fastSpeedBonus ?? 0;
const heightBonus = cfg.heightBonus ?? 0;
const triggerYOffset = cfg.triggerYOffset ?? 250;
const cooldownMult = cfg.cooldownMult ?? 0.6;
const minCooldown = cfg.minCooldown ?? 6;
const plungerStep = cfg.plungerStep ?? 2;
const scoopHoldPen = cfg.scoopHoldPen ?? 0;
const allowBothExtra = cfg.allowBothExtra ?? false;
const upBias = cfg.upBias ?? 0;

function evalCand(snap, cand, h) {
  restoreState(g, snap);
  let alive = 0, maxScore = snap.score;
  let keepsD = 0, gatesD = 0, targsD = 0, scoopsD = 0, lampsD = 0, lampCD = 0;
  let minY = snap.ball.pos.y;
  let firstKeepTick = -1;
  let firstGateTick = -1;
  let firstTargTick = -1;
  let flipL = 0, flipR = 0;
  const windowEnd = cand.delay + cand.hold;
  for (let k = 0; k < h && g.phase !== 'gameOver'; k++) {
    let left = false, right = false;
    if (cand.side !== 'none' && k >= cand.delay && k < windowEnd) {
      left = cand.side === 'left' || cand.side === 'both';
      right = cand.side === 'right' || cand.side === 'both';
    } else if (k >= windowEnd + 3) {
      const r = reactiveFlipperInput(g);
      if (r.left && flipL === 0) flipL = 8;
      if (r.right && flipR === 0) flipR = 8;
      left = flipL > 0;
      right = flipR > 0;
      if (flipL > 0) flipL--;
      if (flipR > 0) flipR--;
    }
    const evs = stepGame(g, { left, right, plunger: false }, DT);
    for (const e of evs) {
      if (e.kind === 'keepTaken') { keepsD++; if (firstKeepTick < 0) firstKeepTick = k; }
      else if (e.kind === 'gateOpen') { gatesD++; if (firstGateTick < 0) firstGateTick = k; }
      else if (e.kind === 'target') { targsD++; if (firstTargTick < 0) firstTargTick = k; }
      else if (e.kind === 'scoopCaught') scoopsD++;
      else if (e.kind === 'lamp') lampsD++;
      else if (e.kind === 'lampsComplete') lampCD++;
    }
    if (g.score > maxScore) maxScore = g.score;
    if (g.ball.pos.y < minY) minY = g.ball.pos.y;
    if (g.ballsLeft === snap.ballsLeft && g.phase === 'playing') alive++;
    if (g.ballsLeft < snap.ballsLeft) break;
  }
  const ballsLost = snap.ballsLeft - g.ballsLeft;
  const saveUsed = !snap.saveSpent && g.saveSpent && ballsLost === 0 ? 1 : 0;
  const levelGain = g.siegeLevel - snap.siegeLevel;
  const gateBonus = g.gateOpen && !snap.gateOpen ? 1 : 0;
  const targGain = g.targetsDown.filter(Boolean).length - snap.targetsDown.filter(Boolean).length;
  const speedB =
    (firstKeepTick >= 0 ? (h - firstKeepTick) * fastSpeedBonus * 3 : 0) +
    (firstGateTick >= 0 ? (h - firstGateTick) * fastSpeedBonus * 1.5 : 0) +
    (firstTargTick >= 0 ? (h - firstTargTick) * fastSpeedBonus : 0);
  const hB = (py - minY) * heightBonus;
  const scoopEff = scoopsD * (scoopW + scoopHoldPen * (snap.siegeLevel > 20 ? -1 : 1));
  const upB = g.ball.vel.y < -300 ? upBias : 0;
  return (
    (g.score - snap.score) * scoreW +
    (maxScore - snap.score) * 0.1 +
    levelGain * levelW +
    keepsD * keepW +
    (gateBonus + gatesD) * gateW +
    Math.max(0, targGain + targsD * 0.5) * targetW +
    scoopEff +
    lampsD * lampW +
    lampCD * lampCompW +
    alive * aliveW +
    speedB +
    hB +
    upB -
    ballsLost * drainPen -
    saveUsed * savePen
  );
}

function choosePlungerHold(gRef) {
  const snap = saveState(gRef);
  let bestHold = 50, bestVal = -Infinity;
  const h = 360;
  for (let hold = 12; hold <= 66; hold += plungerStep) {
    restoreState(gRef, snap);
    let alive = 0, maxScore = snap.score, keepsD = 0, gatesD = 0, targsD = 0, scoopsD = 0, lampsD = 0, lampCD = 0;
    let flipL = 0, flipR = 0;
    for (let k = 0; k < h && gRef.phase !== 'gameOver'; k++) {
      const plunger = k < hold && gRef.phase === 'ready';
      const r = reactiveFlipperInput(gRef);
      if (r.left && flipL === 0) flipL = 8;
      if (r.right && flipR === 0) flipR = 8;
      const evs = stepGame(gRef, { left: flipL > 0, right: flipR > 0, plunger }, DT);
      if (flipL > 0) flipL--;
      if (flipR > 0) flipR--;
      for (const e of evs) {
        if (e.kind === 'keepTaken') keepsD++;
        else if (e.kind === 'gateOpen') gatesD++;
        else if (e.kind === 'target') targsD++;
        else if (e.kind === 'scoopCaught') scoopsD++;
        else if (e.kind === 'lamp') lampsD++;
        else if (e.kind === 'lampsComplete') lampCD++;
      }
      if (gRef.score > maxScore) maxScore = gRef.score;
      if (gRef.ballsLeft === snap.ballsLeft && gRef.phase === 'playing') alive++;
      if (gRef.ballsLeft < snap.ballsLeft) break;
    }
    const ballsLost = snap.ballsLeft - gRef.ballsLeft;
    const saveUsed = !snap.saveSpent && gRef.saveSpent && ballsLost === 0 ? 1 : 0;
    const val = (gRef.score - snap.score) * scoreW + (gRef.siegeLevel - snap.siegeLevel) * levelW + keepsD * keepW + gatesD * gateW + targsD * targetW + scoopsD * scoopW + lampsD * lampW + lampCD * lampCompW + alive * aliveW - ballsLost * drainPen - saveUsed * savePen;
    if (val > bestVal) { bestVal = val; bestHold = hold; }
  }
  restoreState(gRef, snap);
  return bestHold;
}

function chooseFlipperPlan(gRef) {
  const snap = saveState(gRef);
  const bx = snap.ball.pos.x;
  const leftDist = Math.abs(bx - (lp.x + 65));
  const rightDist = Math.abs(bx - (rp.x - 65));
  const nearCenter = Math.abs(bx - centerX) < 80;
  let sides;
  if (nearCenter) sides = ['both', 'left', 'right'];
  else if (leftDist < rightDist) sides = allowBothExtra ? ['left', 'both', 'right'] : ['left', 'both'];
  else sides = allowBothExtra ? ['right', 'both', 'left'] : ['right', 'both'];

  const cands = [{ side: 'none', delay: 0, hold: 6 }];
  for (const side of sides) {
    for (const delay of coarseDelays) {
      for (const hold of coarseHolds) {
        cands.push({ side, delay, hold });
      }
    }
  }

  let scored = cands.map((c) => ({ cand: c, val: evalCand(snap, c, horizon) }));
  scored.sort((a, b) => b.val - a.val);

  if (useFine) {
    const seen = new Set(cands.map((c) => `${c.side}:${c.delay}:${c.hold}`));
    const extra = [];
    for (let i = 0; i < Math.min(2, scored.length); i++) {
      const top = scored[i].cand;
      if (top.side === 'none') continue;
      for (const dd of [-1, 1]) {
        const nd = top.delay + dd;
        if (nd < 0 || nd > 24) continue;
        for (const nh of [Math.max(4, top.hold - 2), top.hold, Math.min(18, top.hold + 3)]) {
          const key = `${top.side}:${nd}:${nh}`;
          if (seen.has(key)) continue;
          seen.add(key);
          extra.push({ side: top.side, delay: nd, hold: nh });
        }
      }
    }
    for (const ec of extra) {
      scored.push({ cand: ec, val: evalCand(snap, ec, horizon) });
    }
    scored.sort((a, b) => b.val - a.val);
  }

  restoreState(gRef, snap);
  const best = scored[0].cand;
  const out = [];
  if (best.side === 'none') {
    for (let i = 0; i < 6; i++) out.push({ left: false, right: false, plunger: false });
  } else {
    for (let i = 0; i < best.delay; i++) out.push({ left: false, right: false, plunger: false });
    for (let i = 0; i < best.hold; i++) out.push({ left: best.side === 'left' || best.side === 'both', right: best.side === 'right' || best.side === 'both', plunger: false });
  }
  return out;
}

const t0 = Date.now();
const actions = [];
let prev = { left: false, right: false, plunger: false };
const plan = [];
let planCooldown = 0;
const stats = { bumpers: 0, slings: 0, targets: 0, gatesOpened: 0, keepsTaken: 0, scoopsCaught: 0, lampsLitEvents: 0, lampsComplete: 0, ballSaves: 0, drains: 0, maxSiegeLevel: 1 };

let t = 0;
for (; t < MAX_TICKS && g.phase !== 'gameOver'; t++) {
  if (g.phase === 'ready' && plan.length === 0) {
    const hold = choosePlungerHold(g);
    for (let i = 0; i < hold; i++) plan.push({ left: false, right: false, plunger: true });
    plan.push({ left: false, right: false, plunger: false });
  }
  if (
    g.phase === 'playing' &&
    plan.length === 0 &&
    planCooldown <= 0 &&
    g.ball.pos.y > py - triggerYOffset &&
    g.ball.pos.y < py + 112 &&
    g.ball.vel.y > -220 &&
    g.ball.pos.x < laneX - 20
  ) {
    const seq = chooseFlipperPlan(g);
    for (const s of seq) plan.push(s);
    planCooldown = Math.max(minCooldown, Math.floor(seq.length * cooldownMult));
  }
  if (planCooldown > 0) planCooldown--;
  const inp = plan.length > 0 ? plan.shift() : { left: false, right: false, plunger: false };
  if (inp.left !== prev.left || inp.right !== prev.right || inp.plunger !== prev.plunger) {
    actions.push({ t, left: inp.left, right: inp.right, plunger: inp.plunger });
    prev = inp;
  }
  const evs = stepGame(g, inp, DT);
  for (const e of evs) {
    if (e.kind === 'bumper') stats.bumpers++;
    else if (e.kind === 'sling') stats.slings++;
    else if (e.kind === 'target') stats.targets++;
    else if (e.kind === 'gateOpen') stats.gatesOpened++;
    else if (e.kind === 'keepTaken') stats.keepsTaken++;
    else if (e.kind === 'scoopCaught') stats.scoopsCaught++;
    else if (e.kind === 'lamp') stats.lampsLitEvents++;
    else if (e.kind === 'lampsComplete') stats.lampsComplete++;
    else if (e.kind === 'ballSaved') stats.ballSaves++;
    else if (e.kind === 'drain') stats.drains++;
  }
  if (g.siegeLevel > stats.maxSiegeLevel) stats.maxSiegeLevel = g.siegeLevel;
}

const row = {
  tableId, name, final_score: g.score, ticks: t, phase: g.phase,
  max_siege_level: stats.maxSiegeLevel, keeps_taken: stats.keepsTaken,
  gates_opened: stats.gatesOpened, targets_hit: stats.targets,
  scoops_caught: stats.scoopsCaught, lamps_complete: stats.lampsComplete,
  drains: stats.drains, ball_saves: stats.ballSaves,
  action_changes: actions.length, elapsed_ms: Date.now() - t0,
};
fs.writeFileSync(outFile, JSON.stringify({ ...row, cfg, stats, actions }));
console.log(JSON.stringify(row));
