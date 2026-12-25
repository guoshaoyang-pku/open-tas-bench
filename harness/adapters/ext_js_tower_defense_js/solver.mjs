import {
  TowerDefenseEngine,
  TOWER_SPECS,
  gridNumX,
  gridNumY,
  index2Px,
  calcDist,
  computeBfs,
} from './engine.mjs';

function pathCoverage(path, col, row, rangePx) {
  const { x, y } = index2Px(col, row);
  let count = 0;
  for (let i = 0; i < path.length; i++) {
    const p = index2Px(path[i][0], path[i][1]);
    if (calcDist(x, y, p.x, p.y) < rangePx) count++;
  }
  return count;
}

// Baseline agent: simple greedy placement of BULLET towers adjacent to the initial path.
// No maze elongation (no BLOCKs), no upgrades, no LASER/FIRE/SLOW synergy.
export function solveBaseline(scenario) {
  const engine = new TowerDefenseEngine(scenario);
  const actions = [];
  const initPath = engine.currentPath.map((p) => [...p]);

  function tryPlaceBullet() {
    if (engine.money < TOWER_SPECS.BULLET.cost) return false;
    let best = null;
    for (let col = 0; col < gridNumX; col++) {
      for (let row = 0; row < gridNumY; row++) {
        if (!engine.canPlace(col, row, 'BULLET')) continue;
        // Prefer cell closest to startPoint with non-zero path coverage
        const cov = pathCoverage(initPath, col, row, TOWER_SPECS.BULLET.range);
        if (cov === 0) continue;
        const dStart = Math.abs(col - engine.startPoint[0]) + Math.abs(row - engine.startPoint[1]);
        const score = -dStart * 10 + cov;
        if (!best || score > best.score) best = { col, row, score };
      }
    }
    if (!best) return false;
    const act = { tick: engine.tick, op: 'PLACE', col: best.col, row: best.row, towerType: 'BULLET' };
    if (engine.applyAction(act)) {
      actions.push(act);
      return true;
    }
    return false;
  }

  while (engine.status === 'running') {
    if (engine.tick % 60 === 0) {
      let guard = 0;
      while (guard < 8 && tryPlaceBullet()) guard++;
    }
    engine.step();
  }

  return { actions, summary: engine.getSummary() };
}

// Strong TAS agent: greedy BFS-maze elongation + multi-tower coverage/upgrade optimization.
export function solveTasMaze(scenario) {
  const engine = new TowerDefenseEngine(scenario);
  const actions = [];

  function findBestMazeBlock(minGain = 2) {
    const baseLen = engine.currentPath.length;
    let best = null;
    const pathSet = new Set(engine.currentPath.map((p) => `${p[0]},${p[1]}`));

    for (let col = 0; col < gridNumX; col++) {
      for (let row = 0; row < gridNumY; row++) {
        // Only blocking cells on the current path can lengthen the shortest BFS path
        if (!pathSet.has(`${col},${row}`)) continue;
        if (col === engine.startPoint[0] && row === engine.startPoint[1]) continue;
        if (col === engine.endPoint[0] && row === engine.endPoint[1]) continue;
        if (engine.coord[col][row] === 'T' || engine.coord[col][row] === 'B') continue;
        if (!engine.canPlace(col, row, 'BLOCK')) continue;

        const testBfs = computeBfs(engine.coord, engine.endPoint, [col, row]);
        const newPath = testBfs.findPath(engine.startPoint);
        const gain = newPath.length - baseLen;
        if (gain < minGain) continue;

        // Tie-break: maximize proximity to existing combat towers
        let nearDmg = 0;
        for (const t of engine.towers) {
          if (t.type === 'BLOCK') continue;
          const tp = index2Px(col, row);
          if (calcDist(t.x, t.y, tp.x, tp.y) < t.range) nearDmg += 1;
        }
        const score = gain * 100 + nearDmg * 5;
        if (!best || score > best.score) {
          best = { col, row, gain, score };
        }
      }
    }
    return best;
  }

  function findBestTowerPlacement(allowedTypes) {
    let best = null;
    const baseLen = engine.currentPath.length;
    const hasSlow = engine.towers.some((t) => t.type === 'SLOW');
    const fireCount = engine.towers.filter((t) => t.type === 'FIRE').length;

    for (const towerType of allowedTypes) {
      const spec = TOWER_SPECS[towerType];
      if (engine.money < spec.cost) continue;

      for (let col = 0; col < gridNumX; col++) {
        for (let row = 0; row < gridNumY; row++) {
          if (!engine.canPlace(col, row, towerType)) continue;
          const testBfs = computeBfs(engine.coord, engine.endPoint, [col, row]);
          const newPath = testBfs.findPath(engine.startPoint);
          const lenGain = newPath.length - baseLen;
          const cov = pathCoverage(newPath, col, row, spec.range);
          if (cov === 0) continue;

          // Estimate effective DPS-per-gold value
          let effVal = 0;
          if (towerType === 'LASER') {
            effVal = (cov * 0.1 * 60) / spec.cost; // 6 DPS * coverage
          } else if (towerType === 'BULLET') {
            effVal = (cov * 5 * 2 * 0.85) / spec.cost; // ~8.5 DPS single target
          } else if (towerType === 'FIRE') {
            // AoE value scales strongly with density/coverage, cap count
            const mult = fireCount < 2 ? 1.8 : 0.9;
            effVal = (cov * 0.05 * 60 * mult) / spec.cost;
          } else if (towerType === 'SLOW') {
            if (hasSlow) continue;
            effVal = (cov * 4.5) / spec.cost;
          }

          // Bonus if placing the tower also extends the BFS maze
          const score = effVal * 100 + lenGain * 14 + cov * 0.4;
          if (!best || score > best.score) {
            best = { col, row, towerType, score, lenGain, cov };
          }
        }
      }
    }
    return best;
  }

  function findBestUpgrade() {
    let best = null;
    for (const t of engine.towers) {
      if (t.type === 'BLOCK' || t.level >= 4) continue;
      if (engine.money < t.upgradeCost) continue;
      const cov = pathCoverage(engine.currentPath, t.col, t.row, t.range);
      const nextCov = pathCoverage(engine.currentPath, t.col, t.row, t.range * 1.25);
      let baseDps = 0;
      if (t.type === 'BULLET') baseDps = t.damage * 2;
      else if (t.type === 'LASER') baseDps = t.damage * 60;
      else if (t.type === 'FIRE') baseDps = t.damage * 60 * 2.5;
      else continue;
      const gainDps = baseDps * 0.5 * (1 + Math.max(0, nextCov - cov) * 0.08);
      const score = (gainDps * Math.max(1, cov)) / t.upgradeCost;
      if (!best || score > best.score) {
        best = { col: t.col, row: t.row, score };
      }
    }
    return best;
  }

  function decideAtTick() {
    const combatCount = engine.towers.filter((t) => t.type !== 'BLOCK').length;
    const blockCount = engine.towers.filter((t) => t.type === 'BLOCK').length;

    // 1. Ensure at least one high-coverage combat tower immediately
    if (combatCount === 0 && engine.money >= 200) {
      const p = findBestTowerPlacement(['LASER', 'BULLET']);
      if (p) {
        const act = { tick: engine.tick, op: 'PLACE', col: p.col, row: p.row, towerType: p.towerType };
        if (engine.applyAction(act)) {
          actions.push(act);
          return true;
        }
      }
    }

    // 2. Early maze elongation using cheap BLOCKs (only if gain >= 2 and capped)
    if (
      engine.tick === 0 &&
      blockCount < 14 &&
      engine.money >= 250 &&
      engine.currentPath.length < 34
    ) {
      const b = findBestMazeBlock(2);
      if (b) {
        const act = { tick: engine.tick, op: 'PLACE', col: b.col, row: b.row, towerType: 'BLOCK' };
        if (engine.applyAction(act)) {
          actions.push(act);
          return true;
        }
      }
    }

    // 3. Mid-game opportunistic maze extension if path gain is big (>= 4)
    if (
      engine.tick > 0 &&
      blockCount < 20 &&
      engine.money >= 50 &&
      engine.currentPath.length < 40 &&
      combatCount >= 2
    ) {
      const b = findBestMazeBlock(4);
      if (b) {
        const act = { tick: engine.tick, op: 'PLACE', col: b.col, row: b.row, towerType: 'BLOCK' };
        if (engine.applyAction(act)) {
          actions.push(act);
          return true;
        }
      }
    }

    // 4. Compare best upgrade vs best new tower
    const up = findBestUpgrade();
    const tw = findBestTowerPlacement(['LASER', 'FIRE', 'BULLET', 'SLOW']);

    if (up && (!tw || (combatCount >= 3 && up.score > tw.score * 0.08))) {
      const act = { tick: engine.tick, op: 'UPGRADE', col: up.col, row: up.row };
      if (engine.applyAction(act)) {
        actions.push(act);
        return true;
      }
    }
    if (tw) {
      const act = { tick: engine.tick, op: 'PLACE', col: tw.col, row: tw.row, towerType: tw.towerType };
      if (engine.applyAction(act)) {
        actions.push(act);
        return true;
      }
    }
    if (up) {
      const act = { tick: engine.tick, op: 'UPGRADE', col: up.col, row: up.row };
      if (engine.applyAction(act)) {
        actions.push(act);
        return true;
      }
    }
    return false;
  }

  // Initial pre-wave planning loop at tick 0
  let initGuard = 0;
  while (initGuard < 30 && decideAtTick()) initGuard++;

  while (engine.status === 'running') {
    if (engine.tick > 0 && engine.tick % 45 === 0) {
      let guard = 0;
      while (guard < 6 && decideAtTick()) guard++;
    }
    engine.step();
  }

  return { actions, summary: engine.getSummary() };
}
