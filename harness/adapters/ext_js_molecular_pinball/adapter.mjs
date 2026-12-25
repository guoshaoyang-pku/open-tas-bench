import crypto from 'node:crypto';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const UPSTREAM_REPO = 'niket-sharma/MolecularPinball';
const UPSTREAM_COMMIT = '96d64c5cc2f9533a49f1c7919265c6d4dec1b472';
const GAME_ID = 'ext_js_molecular_pinball';
const LICENSE = 'MIT';
const TICK_RATE_HZ = 60;
const DEFAULT_SEED = 42;

const args = process.argv.slice(2);
const repoDir = path.resolve(args[0] || '/dev/shm/batch45_work/niket-sharma__MolecularPinball');
const outDir = path.resolve(args[1] || '/dev/shm/molecular_pinball_work/runs');
const summaryOut = args[2] ? path.resolve(args[2]) : null;
const levelsArg = args[3] ? args[3].split(',').filter(Boolean) : null;
const seedArg = args[4] !== undefined ? Number(args[4]) : DEFAULT_SEED;

fs.mkdirSync(outDir, { recursive: true });

// Synchronous ESM hook so Node v22.24.0 (--experimental-transform-types)
// loads unmodified MolecularPinball TypeScript sources (extensionless -> .ts).
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL &&
      context.parentURL.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const directTs = path.resolve(parentDir, specifier + '.ts');
      if (fs.existsSync(directTs)) {
        return { url: pathToFileURL(directTs).href, shortCircuit: true };
      }
      const indexTs = path.resolve(parentDir, specifier, 'index.ts');
      if (fs.existsSync(indexTs)) {
        return { url: pathToFileURL(indexTs).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const mpRoot = path.join(repoDir, 'MolecularPinball/src');
const worldMod = await import(pathToFileURL(path.join(mpRoot, 'engine/physics/world.ts')).href);
const scoringMod = await import(pathToFileURL(path.join(mpRoot, 'engine/scoring.ts')).href);
const molMod = await import(pathToFileURL(path.join(mpRoot, 'engine/chemistry/molecules.ts')).href);
const levelsMod = await import(pathToFileURL(path.join(mpRoot, 'data/levels.ts')).href);
const builderMod = await import(pathToFileURL(path.join(mpRoot, 'utils/levelBuilder.ts')).href);

const { createWorld, stepWorld } = worldMod;
const { calculateScore, getStars } = scoringMod;
const { moleculesMatch } = molMod;
const { LEVELS } = levelsMod;
const { buildPhysicsObjects } = builderMod;

function sha256(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

// Deterministic seeded PRNG (Mulberry32)
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round6(v) {
  return Math.round(v * 1e6) / 1e6;
}

function clonePlaced(placed) {
  return placed.map((o) => ({
    id: o.id,
    type: o.type,
    x: round6(o.x),
    y: round6(o.y),
    ...(o.angle !== undefined ? { angle: round6(o.angle) } : {}),
    ...(o.radius !== undefined ? { radius: o.radius } : {}),
    ...(o.width !== undefined ? { width: o.width } : {}),
    ...(o.height !== undefined ? { height: o.height } : {}),
    ...(o.catalystDefId !== undefined ? { catalystDefId: o.catalystDefId } : {}),
  }));
}

function getLevelBudgetCatalysts(level) {
  const out = [];
  for (const c of level.playerBudget?.catalysts || []) {
    const defId = c.catalystDefId || c.type;
    const count = c.count || 0;
    for (let i = 0; i < count; i++) out.push(defId);
  }
  return out;
}

function simulate(level, angle, power, placedObjects, captureTrace = false) {
  const objects = buildPhysicsObjects(level, placedObjects);
  const vx = Math.cos(angle) * power;
  const vy = Math.sin(angle) * power;
  const world = createWorld(
    level.startMolecule,
    level.launcher.x,
    level.launcher.y,
    vx,
    vy,
    objects,
    level.chamber.width,
    level.chamber.height,
    level.chamber.gravity,
    level.chamber.airDrag
  );

  const maxFrames = Math.min(3600, Math.max(600, Math.round((level.maxTime || 30) * TICK_RATE_HZ)));
  const transformLog = [];
  const samplePoints = captureTrace ? [] : null;
  let exitReached = false;
  let shattered = false;
  let minExitDist = Infinity;
  const exitCx = level.exitZone.x + level.exitZone.width * 0.5;
  const exitCy = level.exitZone.y + level.exitZone.height * 0.5;
  let maxTemp = world.particle.temperature;
  let minTemp = world.particle.temperature;
  let maxKE = world.particle.kineticEnergy;

  for (let f = 0; f < maxFrames; f++) {
    const res = stepWorld(world);
    const p = world.particle;
    if (p.temperature > maxTemp) maxTemp = p.temperature;
    if (p.temperature < minTemp) minTemp = p.temperature;
    if (p.kineticEnergy > maxKE) maxKE = p.kineticEnergy;

    const dx = p.pos.x - exitCx;
    const dy = p.pos.y - exitCy;
    const d = Math.hypot(dx, dy);
    if (d < minExitDist) minExitDist = d;

    if (res.transformEvents.length > 0) {
      for (const ev of res.transformEvents) transformLog.push(ev);
    }
    if (captureTrace && (f % 10 === 0 || res.transformEvents.length > 0 || res.exitReached || res.shattered)) {
      samplePoints.push({
        f: world.frame,
        x: round6(p.pos.x),
        y: round6(p.pos.y),
        ke: round6(p.kineticEnergy),
        t: round6(p.temperature),
        mol: p.state.id,
      });
    }
    if (res.exitReached) {
      exitReached = true;
      break;
    }
    if (res.shattered) {
      shattered = true;
      break;
    }
  }

  const matched = moleculesMatch(world.particle.state, level.targetMolecule);
  const solved = exitReached && matched && !shattered;
  const scoreObj = calculateScore(
    world.particle.state,
    level.targetMolecule,
    transformLog,
    world.frame,
    level,
    placedObjects.length,
    shattered
  );
  const stars = solved ? getStars(scoreObj.totalReward, level.parScore) : 0;

  return {
    solved,
    exitReached,
    matched,
    shattered,
    frames: world.frame,
    finalMolecule: world.particle.state.id,
    finalPos: { x: round6(world.particle.pos.x), y: round6(world.particle.pos.y) },
    finalVel: { x: round6(world.particle.vel.x), y: round6(world.particle.vel.y) },
    finalTemp: round6(world.particle.temperature),
    finalKE: round6(world.particle.kineticEnergy),
    maxTemp: round6(maxTemp),
    minTemp: round6(minTemp),
    maxKE: round6(maxKE),
    minExitDist: round6(minExitDist),
    transforms: transformLog.length,
    transformIds: transformLog.map((t) => t.toState.id),
    scoreObj,
    finalScore: scoreObj.totalReward,
    stars,
    samplePoints,
  };
}

function isBetter(a, b) {
  if (!b) return true;
  if (a.solved !== b.solved) return a.solved;
  if (a.solved) {
    if (a.finalScore !== b.finalScore) return a.finalScore > b.finalScore;
    if (a.frames !== b.frames) return a.frames < b.frames;
    return false;
  }
  // Unsolved heuristic: matched molecule > transforms > not shattered > closer to exit
  if (a.matched !== b.matched) return a.matched;
  if (a.transforms !== b.transforms) return a.transforms > b.transforms;
  if (a.shattered !== b.shattered) return !a.shattered;
  if (a.finalScore !== b.finalScore) return a.finalScore > b.finalScore;
  return a.minExitDist < b.minExitDist;
}

function buildSearchResult(level, angle, power, placed, sim) {
  return { angle: round6(angle), power: round6(power), placed: clonePlaced(placed), sim };
}

function runBaseline(level) {
  const angle = round6((level.launcher.angleMin + level.launcher.angleMax) * 0.5);
  const power = round6((level.launcher.powerMin + level.launcher.powerMax) * 0.5);
  const placed = [];
  const sim = simulate(level, angle, power, placed, false);
  return buildSearchResult(level, angle, power, placed, sim);
}

function getArcPoints(level, angle, power, count) {
  const objects = buildPhysicsObjects(level, []);
  const world = createWorld(
    level.startMolecule,
    level.launcher.x,
    level.launcher.y,
    Math.cos(angle) * power,
    Math.sin(angle) * power,
    objects,
    level.chamber.width,
    level.chamber.height,
    level.chamber.gravity,
    level.chamber.airDrag
  );
  const pts = [];
  for (let f = 0; f < 400; f++) {
    const res = stepWorld(world);
    if (f >= 15 && f % 5 === 0) {
      pts.push({ x: world.particle.pos.x, y: world.particle.pos.y, f });
    }
    if (res.exitReached || res.shattered) break;
  }
  if (pts.length === 0) return [];
  const out = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.min(pts.length - 1, Math.floor(((i + 1) / (count + 1)) * pts.length));
    out.push(pts[idx]);
  }
  return out;
}

function runTasSearch(level, seed) {
  const rng = makeRng(seed);
  const aMin = level.launcher.angleMin;
  const aMax = level.launcher.angleMax;
  const pMin = level.launcher.powerMin;
  const pMax = level.launcher.powerMax;
  const W = level.chamber.width;
  const H = level.chamber.height;
  const budgetCats = getLevelBudgetCatalysts(level);

  let best = null;
  let evals = 0;

  const tryCandidate = (angle, power, placed) => {
    const a = round6(Math.max(aMin, Math.min(aMax, angle)));
    const p = round6(Math.max(pMin, Math.min(pMax, power)));
    const sim = simulate(level, a, p, placed, false);
    evals++;
    if (!best || isBetter(sim, best.sim)) {
      best = buildSearchResult(level, a, p, placed, sim);
    }
    return sim;
  };

  // Phase 1: Dense deterministic grid sweep with 0 placed objects (saves placementEconomy!)
  if (budgetCats.length === 0) {
    const nAngles = 36;
    const nPowers = 18;
    for (let i = 0; i <= nAngles; i++) {
      const a = aMin + (i / nAngles) * (aMax - aMin);
      for (let j = 0; j <= nPowers; j++) {
        const p = pMin + (j / nPowers) * (pMax - pMin);
        tryCandidate(a, p, []);
      }
    }

    // Phase 2: Local coordinate refinement around best zero-placement shot
    if (best) {
      let stepA = (aMax - aMin) / nAngles;
      let stepP = (pMax - pMin) / nPowers;
      for (let round = 0; round < 4; round++) {
        const ca = best.angle;
        const cp = best.power;
        for (let da = -3; da <= 3; da++) {
          for (let dp = -3; dp <= 3; dp++) {
            tryCandidate(ca + da * stepA * 0.5, cp + dp * stepP * 0.5, []);
          }
        }
        stepA *= 0.45;
        stepP *= 0.45;
      }
    }
  }

  // Phase 3: Seeded catalyst-placement search along trajectory when level requires placed catalysts
  if (budgetCats.length > 0) {
    for (let trial = 0; trial < 280; trial++) {
      const a = aMin + rng() * (aMax - aMin);
      const p = pMin + rng() * (pMax - pMin);
      const arc = getArcPoints(level, a, p, budgetCats.length);
      if (arc.length < budgetCats.length) continue;
      const placed = budgetCats.map((defId, idx) => ({
        id: `p_cat_${idx}`,
        type: 'catalyst',
        catalystDefId: defId,
        x: round6(Math.max(45, Math.min(W - 45, arc[idx].x + (rng() - 0.5) * 24))),
        y: round6(Math.max(45, Math.min(H - 45, arc[idx].y + (rng() - 0.5) * 24))),
      }));
      tryCandidate(a, p, placed);
    }
    // Refine best catalyst-placement candidate
    if (best && best.placed.length > 0) {
      for (let r = 0; r < 160; r++) {
        const scale = r < 80 ? 0.04 : 0.012;
        const a = best.angle + (rng() - 0.5) * (aMax - aMin) * scale;
        const p = best.power + (rng() - 0.5) * (pMax - pMin) * scale;
        const placed = best.placed.map((o) => ({
          ...o,
          x: round6(Math.max(45, Math.min(W - 45, o.x + (rng() - 0.5) * (r < 80 ? 28 : 10)))),
          y: round6(Math.max(45, Math.min(H - 45, o.y + (rng() - 0.5) * (r < 80 ? 28 : 10)))),
        }));
        tryCandidate(a, p, placed);
      }
    }
  }

  // Phase 4: If still unsolved (or to boost score), try deterministic seeded object placement within budget
  const b = level.playerBudget || {};
  const hasObjects =
    (b.bumpers || 0) + (b.barriers || 0) + (b.ramps || 0) +
    (b.heaters || 0) + (b.coolers || 0) + (b.gravityWells || 0) > 0;

  if ((!best || !best.sim.solved) && hasObjects) {
    const samplePlaced = (baseCats) => {
      const placed = baseCats.map((o) => ({ ...o }));
      const maxBump = b.bumpers || 0;
      const nBump = Math.floor(rng() * (maxBump + 1));
      for (let i = 0; i < nBump; i++) {
        placed.push({ id: `pb_${i}`, type: 'bumper', x: round6(120 + rng() * (W - 220)), y: round6(70 + rng() * (H - 140)) });
      }
      const maxRamp = b.ramps || 0;
      const nRamp = Math.floor(rng() * (maxRamp + 1));
      for (let i = 0; i < nRamp; i++) {
        placed.push({
          id: `pr_${i}`,
          type: 'ramp',
          x: round6(120 + rng() * (W - 220)),
          y: round6(70 + rng() * (H - 140)),
          angle: round6((rng() - 0.5) * Math.PI * 0.6),
        });
      }
      const maxBar = b.barriers || 0;
      const nBar = Math.floor(rng() * (maxBar + 1));
      for (let i = 0; i < nBar; i++) {
        placed.push({
          id: `pw_${i}`,
          type: 'barrier',
          x: round6(120 + rng() * (W - 220)),
          y: round6(70 + rng() * (H - 140)),
          angle: round6((rng() - 0.5) * Math.PI * 0.5),
        });
      }
      if ((b.heaters || 0) > 0 && rng() < 0.7) {
        placed.push({ id: 'ph_0', type: 'heater', x: round6(150 + rng() * (W - 260)), y: round6(80 + rng() * (H - 160)) });
      }
      if ((b.coolers || 0) > 0 && rng() < 0.7) {
        placed.push({ id: 'pc_0', type: 'cooler', x: round6(150 + rng() * (W - 260)), y: round6(80 + rng() * (H - 160)) });
      }
      if ((b.gravityWells || 0) > 0 && rng() < 0.7) {
        placed.push({ id: 'pg_0', type: 'gravity_well', x: round6(150 + rng() * (W - 260)), y: round6(80 + rng() * (H - 160)) });
      }
      return placed;
    };

    const baseCats = best && budgetCats.length > 0 ? best.placed.filter((o) => o.type === 'catalyst') : [];
    for (let trial = 0; trial < 2000; trial++) {
      const a = aMin + rng() * (aMax - aMin);
      const p = pMin + rng() * (pMax - pMin);
      const placed = samplePlaced(baseCats);
      tryCandidate(a, p, placed);
    }
    // Fine-tune best placement
    if (best && !best.sim.solved) {
      for (let r = 0; r < 500; r++) {
        const a = best.angle + (rng() - 0.5) * (aMax - aMin) * 0.05;
        const p = best.power + (rng() - 0.5) * (pMax - pMin) * 0.05;
        const placed = best.placed.map((o) => ({
          ...o,
          x: round6(Math.max(45, Math.min(W - 45, o.x + (rng() - 0.5) * 30))),
          y: round6(Math.max(45, Math.min(H - 45, o.y + (rng() - 0.5) * 30))),
          ...(o.angle !== undefined ? { angle: round6(o.angle + (rng() - 0.5) * 0.15) } : {}),
        }));
        tryCandidate(a, p, placed);
      }
    }
  }

  // Final refinement around best shot while preserving exact placed objects
  if (best && best.sim.solved) {
    const fixedPlaced = best.placed;
    let stepA = (aMax - aMin) * 0.015;
    let stepP = (pMax - pMin) * 0.015;
    for (let round = 0; round < 3; round++) {
      const ca = best.angle;
      const cp = best.power;
      for (let da = -2; da <= 2; da++) {
        for (let dp = -2; dp <= 2; dp++) {
          tryCandidate(ca + da * stepA, cp + dp * stepP, fixedPlaced);
        }
      }
      stepA *= 0.4;
      stepP *= 0.4;
    }
  }

  best.evals = evals;
  return best;
}

function replayAndVerify(level, policyName, agentId, seed, candidate) {
  const actions = [
    {
      tick: 0,
      action: 'launch',
      angle: candidate.angle,
      power: candidate.power,
      placed: candidate.placed,
    },
  ];
  const actionsStr = JSON.stringify(actions);
  const actionsHash = sha256(actionsStr);

  // Double-run from scratch using ONLY the discrete actions list
  const runSingle = () => {
    const t0 = Date.now();
    const act = JSON.parse(actionsStr)[0];
    const sim = simulate(level, act.angle, act.power, act.placed, true);
    const ms = Date.now() - t0;
    const statePayload = JSON.stringify({
      solved: sim.solved,
      exitReached: sim.exitReached,
      matched: sim.matched,
      shattered: sim.shattered,
      frames: sim.frames,
      finalMolecule: sim.finalMolecule,
      finalPos: sim.finalPos,
      finalVel: sim.finalVel,
      finalTemp: sim.finalTemp,
      finalKE: sim.finalKE,
      finalScore: sim.finalScore,
      transforms: sim.transforms,
      transformIds: sim.transformIds,
      traceHash: sha256(JSON.stringify(sim.samplePoints)),
    });
    const stateHash = sha256(statePayload);
    const detHash = sha256(`${GAME_ID}|${UPSTREAM_COMMIT}|${level.id}|${policyName}|${seed}|${actionsHash}|${stateHash}`);
    return { sim, ms, stateHash, detHash };
  };

  const r1 = runSingle();
  const r2 = runSingle();
  const exactMatch =
    r1.detHash === r2.detHash &&
    r1.stateHash === r2.stateHash &&
    r1.sim.finalScore === r2.sim.finalScore &&
    r1.sim.frames === r2.sim.frames &&
    r1.sim.solved === r2.sim.solved;

  if (!exactMatch) {
    throw new Error(`Determinism mismatch for ${level.id} (${policyName})`);
  }

  const levelId = `${level.id}_${policyName}`;
  const fileName = `${GAME_ID}_${levelId}.json`;
  const record = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    level_id: levelId,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: r1.sim.finalScore,
    frames_or_moves: r1.sim.frames,
    metric_label: 'molecular_pinball_score (higher_is_better)',
    higher_is_better: true,
    determinism_hash: r1.detHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `${UPSTREAM_REPO} headless TS level=${level.id} (${level.title}, ${level.difficulty}) policy=${policyName} 60Hz (solved=${r1.sim.solved}, exit=${r1.sim.exitReached}, matched=${r1.sim.matched}, shattered=${r1.sim.shattered}, mol=${r1.sim.finalMolecule}/${level.targetMolecule.id}, placed=${candidate.placed.length}). Double-run verified on pro5kvrdma2.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      license: LICENSE,
      level: level.id,
      title: level.title,
      difficulty: level.difficulty,
      policy: policyName,
      solved: r1.sim.solved,
      exit_reached: r1.sim.exitReached,
      molecule_matched: r1.sim.matched,
      shattered: r1.sim.shattered,
      start_molecule: level.startMolecule.id,
      target_molecule: level.targetMolecule.id,
      final_molecule: r1.sim.finalMolecule,
      transforms: r1.sim.transforms,
      optimal_transformations: level.optimalTransformations,
      placed_count: candidate.placed.length,
      stars: r1.sim.stars,
      par_score: level.parScore,
      score_breakdown: r1.sim.scoreObj,
      angle: candidate.angle,
      power: candidate.power,
      final_temp: r1.sim.finalTemp,
      final_ke: r1.sim.finalKE,
      min_exit_dist: r1.sim.minExitDist,
      search_evals: candidate.evals || 1,
      actions_sha256: actionsHash,
      state_sha256: r1.stateHash,
      run1_ms: r1.ms,
      run2_ms: r2.ms,
      independent_replay_verified: true,
    },
  };

  fs.writeFileSync(path.join(outDir, fileName), JSON.stringify(record, null, 2) + '\n');
  return { fileName, record };
}

const targetLevels = levelsArg
  ? LEVELS.filter((l) => levelsArg.includes(l.id))
  : LEVELS;

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: UPSTREAM_COMMIT,
  license: LICENSE,
  rng_seed: seedArg,
  tick_rate_hz: TICK_RATE_HZ,
  generated_at: new Date().toISOString(),
  runs: [],
};

for (const level of targetLevels) {
  const baseCand = runBaseline(level);
  const baseRes = replayAndVerify(level, 'baseline', 'baseline_midpoint_launch', seedArg, baseCand);

  const tasCand = runTasSearch(level, seedArg + targetLevels.indexOf(level) * 1009);
  const tasRes = replayAndVerify(level, 'tas', 'tas_physics_chem_search', seedArg + targetLevels.indexOf(level) * 1009, tasCand);

  summary.runs.push({
    level: level.id,
    title: level.title,
    difficulty: level.difficulty,
    baseline_file: baseRes.fileName,
    baseline_score: baseRes.record.final_score,
    baseline_solved: baseRes.record.extra.solved,
    baseline_frames: baseRes.record.frames_or_moves,
    baseline_det_hash: baseRes.record.determinism_hash,
    baseline_actions_sha256: baseRes.record.extra.actions_sha256,
    baseline_state_sha256: baseRes.record.extra.state_sha256,
    tas_file: tasRes.fileName,
    tas_score: tasRes.record.final_score,
    tas_solved: tasRes.record.extra.solved,
    tas_frames: tasRes.record.frames_or_moves,
    tas_placed: tasRes.record.extra.placed_count,
    tas_evals: tasRes.record.extra.search_evals,
    tas_stars: tasRes.record.extra.stars,
    tas_det_hash: tasRes.record.determinism_hash,
    tas_actions_sha256: tasRes.record.extra.actions_sha256,
    tas_state_sha256: tasRes.record.extra.state_sha256,
  });

  console.log(
    `${level.id.padEnd(8)} (${level.difficulty.padEnd(8)}) | base: score=${String(baseRes.record.final_score).padStart(3)} solved=${String(baseRes.record.extra.solved).padEnd(5)} f=${String(baseRes.record.frames_or_moves).padStart(4)} | tas: score=${String(tasRes.record.final_score).padStart(3)} solved=${String(tasRes.record.extra.solved).padEnd(5)} f=${String(tasRes.record.frames_or_moves).padStart(4)} placed=${tasRes.record.extra.placed_count} evals=${tasRes.record.extra.search_evals}`
  );
}

if (summaryOut) {
  fs.writeFileSync(summaryOut, JSON.stringify(summary, null, 2) + '\n');
}
