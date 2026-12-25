import { HeadlessTD, TOWERS, mulberry32 } from './engine.mjs';

function getPathCoverageCells(scenario, refRange = 100) {
  const sim = new HeadlessTD(scenario);
  const pathPts = sim.path;
  const cells = [];

  for (let y = 0; y < sim.grid.rows; y++) {
    for (let x = 0; x < sim.grid.cols; x++) {
      if (!sim.grid.isBuildable({ x, y })) continue;
      const wp = sim.grid.cellToWorld({ x, y });
      let covered = 0;
      let minDist = Infinity;
      let sumProgress = 0;
      let progressCount = 0;
      for (let i = 0; i < pathPts.length; i++) {
        const d = Math.hypot(wp.x - pathPts[i].x, wp.y - pathPts[i].y);
        if (d < minDist) minDist = d;
        if (d <= refRange) {
          covered += 1;
          sumProgress += i;
          progressCount += 1;
        }
      }
      if (covered > 0) {
        cells.push({
          x,
          y,
          covered,
          minDist,
          avgProgress: progressCount > 0 ? sumProgress / progressCount : 0,
          pathLen: pathPts.length,
        });
      }
    }
  }
  return cells;
}

function isBetter(a, b) {
  if (!b) return true;
  if (a.solved !== b.solved) return a.solved;
  if (a.waves_cleared !== b.waves_cleared) return a.waves_cleared > b.waves_cleared;
  if (a.lives_remaining !== b.lives_remaining) return a.lives_remaining > b.lives_remaining;
  if (a.enemies_killed !== b.enemies_killed) return a.enemies_killed > b.enemies_killed;
  if (a.score !== b.score) return a.score > b.score;
  return a.ticks < b.ticks;
}

function runPolicy(scenario, orderedCells, policy, maxTicks = 60 * 600) {
  const sim = new HeadlessTD(scenario);
  const actions = [];
  const used = new Set();

  function act(a) {
    if (sim.applyAction(a)) {
      actions.push(a);
      return true;
    }
    sim.invalidActions -= 1;
    return false;
  }

  function pickNextCell() {
    for (const c of orderedCells) {
      if (!used.has(`${c.x},${c.y}`)) return c;
    }
    return null;
  }

  function spendGold() {
    let madeProgress = true;
    while (madeProgress) {
      madeProgress = false;
      const nTowers = sim.towers.length;

      // Upgrade logic
      if (policy.allowUpgrade && nTowers >= policy.upgradeAfterTowers) {
        let upgCandidate = null;
        for (const t of sim.towers) {
          if (t.level >= policy.maxLevel) continue;
          if (policy.upgradePriority && !policy.upgradePriority.includes(t.type)) continue;
          const cost = t.data.upgradeCost;
          if (cost > 0 && sim.gold >= cost) {
            if (!upgCandidate || t.level < upgCandidate.level) {
              upgCandidate = t;
            }
          }
        }
        if (upgCandidate) {
          if (act({ tick: sim.tick, type: 'upgradeTower', x: upgCandidate.cellX, y: upgCandidate.cellY })) {
            madeProgress = true;
            continue;
          }
        }
      }

      if (nTowers >= policy.maxTowers) break;
      const desiredType = policy.buildOrder[nTowers % policy.buildOrder.length];
      const cost = TOWERS[desiredType][1].cost;
      if (sim.gold < cost) {
        // Optional emergency fallback: spend on archer instead of stalling early waves
        if (policy.earlyFallback && nTowers < policy.earlyFallbackCount && sim.gold >= 50) {
          const cell = pickNextCell();
          if (cell && act({ tick: sim.tick, type: 'placeTower', towerType: 'archer', x: cell.x, y: cell.y })) {
            used.add(`${cell.x},${cell.y}`);
            madeProgress = true;
            continue;
          }
        }
        break;
      }

      const cell = pickNextCell();
      if (!cell) break;
      used.add(`${cell.x},${cell.y}`);
      if (act({ tick: sim.tick, type: 'placeTower', towerType: desiredType, x: cell.x, y: cell.y })) {
        madeProgress = true;
      } else {
        madeProgress = true;
      }
    }
  }

  spendGold();
  act({ tick: 0, type: 'startNextWave' });

  while (sim.tick < maxTicks && sim.phase !== 'win' && sim.phase !== 'over') {
    sim.step();
    if (sim.tick % 10 === 0) {
      spendGold();
    }
    if (sim.phase === 'betweenWaves' && !sim.waveActive) {
      spendGold();
      act({ tick: sim.tick, type: 'startNextWave' });
    }
  }

  return { actions, summary: sim.getSummary() };
}

export function solveBaseline(scenario) {
  const cells = getPathCoverageCells(scenario, 100).sort((a, b) => {
    if (a.y !== b.y) return a.y - b.y;
    return a.x - b.x;
  });
  return runPolicy(scenario, cells, {
    buildOrder: ['archer'],
    allowUpgrade: false,
    upgradeAfterTowers: 99,
    maxLevel: 1,
    maxTowers: 20,
    earlyFallback: true,
    earlyFallbackCount: 2,
  });
}

export function solveTasBeam(scenario) {
  const rng = mulberry32(scenario.rng_seed);
  const baseCells = getPathCoverageCells(scenario, 100);

  const byCoverage = [...baseCells].sort((a, b) => b.covered - a.covered || a.minDist - b.minDist || a.y - b.y || a.x - b.x);
  const byEarlyCoverage = [...baseCells].sort((a, b) => {
    const sa = a.covered * (1 - 0.35 * (a.avgProgress / a.pathLen));
    const sb = b.covered * (1 - 0.35 * (b.avgProgress / b.pathLen));
    return sb - sa || a.minDist - b.minDist;
  });
  const byMidCoverage = [...baseCells].sort((a, b) => {
    const sa = a.covered * (1 - Math.abs(a.avgProgress / a.pathLen - 0.45));
    const sb = b.covered * (1 - Math.abs(b.avgProgress / b.pathLen - 0.45));
    return sb - sa || a.minDist - b.minDist;
  });
  const byLateCoverage = [...baseCells].sort((a, b) => {
    const sa = a.covered * (0.65 + 0.35 * (a.avgProgress / a.pathLen));
    const sb = b.covered * (0.65 + 0.35 * (b.avgProgress / b.pathLen));
    return sb - sa || a.minDist - b.minDist;
  });
  const byRowMajor = [...baseCells].sort((a, b) => a.y - b.y || a.x - b.x);

  const cellOrderings = [byCoverage, byEarlyCoverage, byMidCoverage, byLateCoverage, byRowMajor];

  const fixedPolicies = [
    // Strong early archer openings (no gold hoarding)
    { buildOrder: ['archer'], allowUpgrade: false, upgradeAfterTowers: 99, maxLevel: 1, maxTowers: 30, earlyFallback: true, earlyFallbackCount: 5 },
    { buildOrder: ['archer', 'archer', 'archer', 'frost', 'archer', 'cannon'], allowUpgrade: true, upgradeAfterTowers: 6, maxLevel: 3, maxTowers: 30, upgradePriority: ['archer', 'cannon', 'frost'], earlyFallback: true, earlyFallbackCount: 4 },
    { buildOrder: ['archer', 'archer', 'archer', 'archer', 'frost', 'archer'], allowUpgrade: true, upgradeAfterTowers: 8, maxLevel: 2, maxTowers: 32, upgradePriority: ['archer', 'frost'], earlyFallback: true, earlyFallbackCount: 5 },
    { buildOrder: ['archer', 'archer', 'frost', 'archer', 'archer', 'cannon'], allowUpgrade: true, upgradeAfterTowers: 5, maxLevel: 3, maxTowers: 30, upgradePriority: ['archer', 'cannon'], earlyFallback: true, earlyFallbackCount: 4 },
    { buildOrder: ['archer', 'archer', 'cannon', 'archer', 'frost'], allowUpgrade: true, upgradeAfterTowers: 4, maxLevel: 3, maxTowers: 26, upgradePriority: ['cannon', 'archer'], earlyFallback: true, earlyFallbackCount: 3 },
    { buildOrder: ['frost', 'archer', 'archer', 'archer', 'cannon'], allowUpgrade: true, upgradeAfterTowers: 5, maxLevel: 3, maxTowers: 28, upgradePriority: ['archer', 'cannon', 'frost'], earlyFallback: true, earlyFallbackCount: 3 },
    { buildOrder: ['archer', 'frost', 'cannon', 'archer', 'archer'], allowUpgrade: true, upgradeAfterTowers: 4, maxLevel: 3, maxTowers: 26, upgradePriority: ['cannon', 'archer', 'frost'], earlyFallback: true, earlyFallbackCount: 2 },
    { buildOrder: ['cannon', 'archer', 'archer', 'frost', 'archer'], allowUpgrade: true, upgradeAfterTowers: 3, maxLevel: 3, maxTowers: 24, upgradePriority: ['cannon', 'archer'], earlyFallback: true, earlyFallbackCount: 2 },
    { buildOrder: ['archer'], allowUpgrade: true, upgradeAfterTowers: 6, maxLevel: 3, maxTowers: 30, upgradePriority: ['archer'], earlyFallback: true, earlyFallbackCount: 4 },
    { buildOrder: ['archer'], allowUpgrade: true, upgradeAfterTowers: 4, maxLevel: 2, maxTowers: 28, upgradePriority: ['archer'], earlyFallback: true, earlyFallbackCount: 3 },
  ];

  let best = null;
  const topOrderings = [];

  for (const ordering of cellOrderings) {
    for (const policy of fixedPolicies) {
      const cand = runPolicy(scenario, ordering, policy);
      if (isBetter(cand.summary, best?.summary)) {
        best = cand;
      }
      topOrderings.push({ summary: cand.summary, ordering, policy });
    }
  }

  topOrderings.sort((a, b) => (isBetter(a.summary, b.summary) ? -1 : 1));
  const elite = topOrderings.slice(0, 6);

  // Seeded beam/evolutionary search around top orderings & policies (360 rollouts)
  const towerPool = ['archer', 'frost', 'cannon'];
  for (let trial = 0; trial < 360; trial++) {
    const parent = elite[trial % elite.length];
    const jitterScale = trial < 180 ? 1.5 : 3.2;
    const ordering = parent.ordering
      .map((c, idx) => ({
        c,
        key: -idx * 0.4 + c.covered * 0.8 + (rng() - 0.5) * jitterScale,
      }))
      .sort((a, b) => b.key - a.key)
      .map((e) => e.c);

    const orderLen = 3 + Math.floor(rng() * 6);
    const buildOrder = [];
    for (let i = 0; i < orderLen; i++) {
      const r = rng();
      if (i < 2) buildOrder.push(r < 0.7 ? 'archer' : r < 0.9 ? 'frost' : 'cannon');
      else buildOrder.push(r < 0.55 ? 'archer' : r < 0.8 ? 'frost' : 'cannon');
    }

    const policy = {
      buildOrder,
      allowUpgrade: rng() < 0.75,
      upgradeAfterTowers: 2 + Math.floor(rng() * 10),
      maxLevel: rng() < 0.65 ? 3 : 2,
      maxTowers: 16 + Math.floor(rng() * 20),
      upgradePriority: [...towerPool].sort(() => rng() - 0.5),
      earlyFallback: rng() < 0.7,
      earlyFallbackCount: 2 + Math.floor(rng() * 4),
    };

    const cand = runPolicy(scenario, ordering, policy);
    if (isBetter(cand.summary, best?.summary)) {
      best = cand;
    }
  }

  return best;
}
