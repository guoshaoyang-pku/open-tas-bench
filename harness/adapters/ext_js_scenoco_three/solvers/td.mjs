import { MEADOW, MEADOW_PATH, TOWERS, TdSim, pathAt } from '../core/td.mjs';

function computePadCoverage() {
  const samplePts = [];
  for (let d = 0; d <= MEADOW_PATH.length; d += 1.0) {
    samplePts.push(pathAt(d));
  }
  return MEADOW.pads.map(([x, z], idx) => {
    let cov = 0;
    for (const p of samplePts) {
      if (Math.hypot(p.x - x, p.z - z) <= 6.5) cov += 1;
    }
    return { idx, x, z, cov };
  }).sort((a, b) => b.cov - a.cov);
}

const PADS_BY_COV = computePadCoverage();

function runTdPlan(seed, plan, callEarly = true, maxFrames = 9000) {
  const sim = new TdSim(seed);
  const actions = [];
  let planIdx = 0;
  let lastEarlyWave = -1;

  for (let f = 0; f < maxFrames && sim.phase !== 'won' && sim.phase !== 'lost'; f++) {
    const cmds = [];
    let availGold = sim.gold;
    if (sim.phase === 'ready') {
      cmds.push({ type: 'next_wave' });
    } else if (callEarly && sim.phase === 'between' && sim.wave > lastEarlyWave && sim.enemies.length <= 2) {
      cmds.push({ type: 'next_wave' });
      availGold += sim.getEarlyBonus();
      lastEarlyWave = sim.wave;
    }

    // Track projected levels so we never skip a build/upgrade on the same tick
    const projTower = new Map();
    for (const t of sim.towers) projTower.set(t.padIdx, { kind: t.kind, level: t.level });

    while (planIdx < plan.length) {
      const step = plan[planIdx];
      if (step.type === 'build') {
        if (projTower.has(step.pad)) { planIdx++; continue; }
        const cost = TOWERS[step.kind].levels[0].cost;
        if (availGold >= cost) {
          cmds.push({ type: 'build', pad: step.pad, kind: step.kind });
          availGold -= cost;
          projTower.set(step.pad, { kind: step.kind, level: 1 });
          planIdx++;
        } else break;
      } else if (step.type === 'upgrade') {
        const pt = projTower.get(step.pad);
        if (!pt || pt.level >= 3) { planIdx++; continue; }
        const cost = TOWERS[pt.kind].levels[pt.level].cost;
        if (availGold >= cost) {
          cmds.push({ type: 'upgrade', pad: step.pad });
          availGold -= cost;
          pt.level += 1;
          planIdx++;
        } else break;
      } else {
        planIdx++;
      }
    }

    if (cmds.length > 0) actions.push({ f, cmds });
    sim.step(cmds);
  }

  return { actions, snapshot: sim.snapshot() };
}

export function solveTdBaseline(seed = 42, maxFrames = 9000) {
  const plan = [
    { type: 'build', pad: 0, kind: 'archer' },
    { type: 'build', pad: 2, kind: 'archer' },
    { type: 'build', pad: 5, kind: 'archer' },
    { type: 'upgrade', pad: 0 },
    { type: 'build', pad: 6, kind: 'cannon' },
    { type: 'build', pad: 7, kind: 'archer' },
    { type: 'upgrade', pad: 2 },
    { type: 'build', pad: 8, kind: 'archer' },
    { type: 'build', pad: 12, kind: 'archer' },
    { type: 'build', pad: 14, kind: 'cannon' },
    { type: 'upgrade', pad: 5 },
    { type: 'build', pad: 13, kind: 'archer' },
  ];
  return runTdPlan(seed, plan, false, maxFrames);
}

export function solveTdTas(seed = 42, maxFrames = 9000) {
  const top = PADS_BY_COV.map((p) => p.idx);
  const candidates = [
    // Build A: Mage + Frost + Cannon killzone on top coverage pads
    [
      { type: 'build', pad: top[0], kind: 'mage' },
      { type: 'build', pad: top[1], kind: 'frost' },
      { type: 'upgrade', pad: top[0] },
      { type: 'build', pad: top[2], kind: 'cannon' },
      { type: 'upgrade', pad: top[1] },
      { type: 'build', pad: top[3], kind: 'mage' },
      { type: 'upgrade', pad: top[0] },
      { type: 'upgrade', pad: top[2] },
      { type: 'build', pad: top[4], kind: 'frost' },
      { type: 'upgrade', pad: top[3] },
      { type: 'upgrade', pad: top[2] },
      { type: 'upgrade', pad: top[3] },
      { type: 'build', pad: top[5], kind: 'mage' },
      { type: 'upgrade', pad: top[5] },
      { type: 'upgrade', pad: top[5] },
      { type: 'build', pad: top[6], kind: 'cannon' },
      { type: 'upgrade', pad: top[6] },
    ],
    // Build B: Double mage + frost early, aggressive early calls
    [
      { type: 'build', pad: top[0], kind: 'mage' },
      { type: 'build', pad: top[1], kind: 'mage' },
      { type: 'build', pad: top[2], kind: 'frost' },
      { type: 'upgrade', pad: top[0] },
      { type: 'upgrade', pad: top[1] },
      { type: 'build', pad: top[3], kind: 'cannon' },
      { type: 'upgrade', pad: top[2] },
      { type: 'upgrade', pad: top[0] },
      { type: 'upgrade', pad: top[1] },
      { type: 'upgrade', pad: top[3] },
      { type: 'upgrade', pad: top[3] },
      { type: 'build', pad: top[4], kind: 'mage' },
      { type: 'upgrade', pad: top[4] },
      { type: 'upgrade', pad: top[4] },
      { type: 'build', pad: top[5], kind: 'frost' },
      { type: 'upgrade', pad: top[5] },
      { type: 'build', pad: top[6], kind: 'mage' },
    ],
    // Build C: Balanced archer/mage/frost/cannon scaling
    [
      { type: 'build', pad: top[0], kind: 'archer' },
      { type: 'build', pad: top[1], kind: 'mage' },
      { type: 'build', pad: top[2], kind: 'frost' },
      { type: 'upgrade', pad: top[1] },
      { type: 'upgrade', pad: top[0] },
      { type: 'build', pad: top[3], kind: 'cannon' },
      { type: 'upgrade', pad: top[2] },
      { type: 'upgrade', pad: top[1] },
      { type: 'build', pad: top[4], kind: 'mage' },
      { type: 'upgrade', pad: top[3] },
      { type: 'upgrade', pad: top[4] },
      { type: 'upgrade', pad: top[4] },
      { type: 'upgrade', pad: top[0] },
      { type: 'upgrade', pad: top[3] },
      { type: 'build', pad: top[5], kind: 'mage' },
      { type: 'upgrade', pad: top[5] },
    ],
  ];

  let best = null;
  for (const plan of candidates) {
    for (const callEarly of [false, true]) {
      const res = runTdPlan(seed, plan, callEarly, maxFrames);
      const s = res.snapshot.score;
      if (!best || s > best.score) best = { ...res, score: s };
    }
  }
  return { actions: best.actions, snapshot: best.snapshot };
}
