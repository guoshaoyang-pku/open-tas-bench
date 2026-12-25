import crypto from 'node:crypto';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const UPSTREAM_REPO = 'RohanFredriksson/vanilla-slice';
const UPSTREAM_COMMIT = '67279ac9144063079effaa4657188604bb51029c';
const GAME_ID = 'ext_js_vanilla_slice';
const LICENSE = 'MIT';

const TICK_RATE_HZ = 60;
const DT = 1 / TICK_RATE_HZ;
const TOTAL_TICKS = 900;
const SPAWN_INTERVAL = 45;
const MAX_WAVES = 18;
const COOLDOWN_TICKS = 15;
const HALF_LEN = 3.0;
const HALF_THICK = 0.6;
const HALF_DEPTH = 1.5;
const SEEDS = [42, 99];

const args = process.argv.slice(2);
const repoDir = path.resolve(args[0] || '/dev/shm/vanilla_slice_work/repo');
const outDir = path.resolve(args[1] || '/dev/shm/vanilla_slice_work/runs');
const summaryOut = args[2] ? path.resolve(args[2]) : null;

fs.mkdirSync(outDir, { recursive: true });

// Minimal synchronous ESM resolve hook so Node v22.24.0 (--experimental-transform-types)
// loads unmodified @vanilla-slice/* workspace TS sources directly without npm install or bundling.
const tsconfig = JSON.parse(fs.readFileSync(path.join(repoDir, 'tsconfig.base.json'), 'utf8'));
const pathsMap = tsconfig.compilerOptions.paths;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (pathsMap[specifier]) {
      const target = path.resolve(repoDir, pathsMap[specifier][0]);
      if (fs.existsSync(target)) {
        return { url: pathToFileURL(target).href, shortCircuit: true };
      }
    }
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL &&
      context.parentURL.startsWith('file://') &&
      !path.extname(specifier)
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const tsCandidate = path.resolve(parentDir, `${specifier}.ts`);
      if (fs.existsSync(tsCandidate)) {
        return { url: pathToFileURL(tsCandidate).href, shortCircuit: true };
      }
      const idxCandidate = path.resolve(parentDir, specifier, 'index.ts');
      if (fs.existsSync(idxCandidate)) {
        return { url: pathToFileURL(idxCandidate).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const core = await import('@vanilla-slice/core');
const {
  createWorld,
  createBox,
  createPlane,
  fromNormalAndPoint,
  defineMaterial,
  sliceVolume,
  boxRegion,
  createRng,
} = core;

function sha256(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function texturedBox(size = 1) {
  const box = createBox(size, size, size);
  const uvs = [];
  for (let i = 0; i < box.positions.length; i += 3) {
    uvs.push(box.positions[i] / size + 0.5, box.positions[i + 1] / size + 0.5);
  }
  return { ...box, uvs, tex3: box.positions.slice() };
}

function makeWorld() {
  return createWorld({
    gravity: [0, -9.81, 0],
    fixedTimestep: DT,
    maxSubSteps: 8,
    bounds: { min: [-20, -20, -20], max: [20, 20, 20] },
    materials: [
      defineMaterial('watermelon', {
        density: 0.9,
        toughness: 1e6,
        brittleness: 0.2,
        restitution: 0.1,
        friction: 0.6,
      }),
    ],
  });
}

function buildSwipeVolume(px, py, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Blade runs along (cos, sin, 0); cutting plane normal is (-sin, cos, 0).
  const plane = fromNormalAndPoint(createPlane(), [-sin, cos, 0], [px, py, 0]);
  const halfAngle = angle * 0.5;
  const orientation = [0, 0, Math.sin(halfAngle), Math.cos(halfAngle)];
  return sliceVolume(plane, boxRegion([px, py, 0], [HALF_LEN, HALF_THICK, HALF_DEPTH], orientation));
}

function spawnWave(world, rng, waveIndex, generations) {
  const count = waveIndex % 2 === 1 ? 2 : 1;
  const spawned = [];
  for (let i = 0; i < count; i++) {
    const x = (rng() * 2 - 1) * 3.0;
    const vy = 9.0 + rng() * 2.2;
    const ax = (rng() * 2 - 1) * 1.5;
    const ay = (rng() * 2 - 1) * 1.5;
    const az = (rng() * 2 - 1) * 1.5;
    const id = world.spawn({
      geometry: texturedBox(1.0),
      meshRef: 'watermelon',
      material: 'watermelon',
      position: [x, -6, 0],
      velocity: [-x * 0.5, vy, 0],
      angularVelocity: [ax, ay, az],
      mass: 1,
      tags: ['fruit'],
    });
    generations.set(id, 0);
    spawned.push(id);
  }
  return spawned;
}

function applySliceAction(world, px, py, angle, generations, stats) {
  const vol = buildSwipeVolume(px, py, angle);
  const outcome = world.slice(vol);
  stats.totalSlices++;
  if (outcome.removed.length === 0) {
    return 0;
  }

  let hits = 0;
  let swipePts = 0;
  // Estimate child generation from parent(s) removed in this slice.
  let minRemovedGen = 99;
  for (const rid of outcome.removed) {
    const g = generations.get(rid) ?? 0;
    if (g < minRemovedGen) minRemovedGen = g;
    generations.delete(rid);
    hits++;
    if (g === 0) {
      stats.wholeSliced++;
      swipePts += 100;
    } else if (g === 1) {
      stats.fragsSliced++;
      swipePts += 25;
    }
  }
  const childGen = minRemovedGen + 1;
  for (const cid of outcome.created) {
    generations.set(cid, childGen);
  }
  if (hits >= 2) {
    stats.comboSwipes++;
    if (hits > stats.maxCombo) stats.maxCombo = hits;
    swipePts += (hits - 1) * 50;
  }
  stats.score += swipePts;
  return hits;
}

function canonicalStateHash(world, stats) {
  const entities = [];
  for (const [id, body] of world.bodies.entries()) {
    entities.push({
      id,
      p: body.position,
      v: body.velocity,
      q: body.orientation,
      w: body.angularVelocity,
    });
  }
  entities.sort((a, b) => a.id - b.id);
  return sha256(JSON.stringify({ entities, stats }));
}

function estimateSwipeHits(candidates, px, py, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const nx = -sin;
  const ny = cos;
  let hits = 0;
  let pts = 0;
  let urgent = false;
  for (const c of candidates) {
    const dx = c.x - px;
    const dy = c.y - py;
    // Local coordinates along blade (u) and normal to blade (v).
    const u = dx * cos + dy * sin;
    const v = dx * nx + dy * ny;
    // Require the plane to pass near the body center so sliceMesh splits it into >= 2 pieces.
    const margin = c.g === 0 ? 0.36 : 0.22;
    if (Math.abs(u) <= HALF_LEN && Math.abs(v) <= margin) {
      hits++;
      pts += c.g === 0 ? 100 : 25;
      if (c.y < -3.0 && c.vy < 0) urgent = true;
    }
  }
  if (hits >= 2) {
    pts += (hits - 1) * 50;
  }
  return { hits, pts, urgent };
}

function chooseTasAction(world, generations) {
  const candidates = [];
  let hasUrgent = false;
  for (const [id, body] of world.bodies.entries()) {
    const g = generations.get(id) ?? 99;
    if (g > 1) continue;
    const [x, y, z] = body.position;
    if (Math.abs(z) > HALF_DEPTH) continue;
    if (y < -5.8) continue;
    const vy = body.velocity[1];
    candidates.push({ id, x, y, vy, g });
    if (y < -2.8 && vy < 0) hasUrgent = true;
  }
  if (candidates.length === 0) return null;

  const proposals = [];
  // Pairwise oriented line cuts across every pair of sliceable targets within blade reach.
  for (let i = 0; i < candidates.length; i++) {
    const a = candidates[i];
    for (let j = i + 1; j < candidates.length; j++) {
      const b = candidates[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.05 && dist <= HALF_LEN * 1.9) {
        proposals.push({
          px: (a.x + b.x) * 0.5,
          py: (a.y + b.y) * 0.5,
          angle: Math.atan2(dy, dx),
        });
      }
    }
  }
  // Single-entity cuts at 6 angles (to catch nearby overlapping targets).
  const singleAngles = [0, Math.PI / 6, -Math.PI / 6, Math.PI / 3, -Math.PI / 3, Math.PI / 2];
  for (const a of candidates) {
    for (const angle of singleAngles) {
      proposals.push({ px: a.x, py: a.y, angle });
    }
  }

  let best = null;
  for (const prop of proposals) {
    const est = estimateSwipeHits(candidates, prop.px, prop.py, prop.angle);
    if (est.hits === 0) continue;
    // Slight preference for cutting closer to apex / higher value / urgent falling targets.
    const tie = est.urgent ? 5 : 0;
    const score = est.pts + tie;
    if (!best || score > best.score) {
      best = { ...prop, ...est, score };
    }
  }

  if (!best) return null;
  // Wait briefly if only a single non-urgent target is rising, giving multi-cut combos time to align.
  if (best.hits === 1 && !hasUrgent && candidates.length >= 2) {
    const onlyRising = candidates.every((c) => c.vy > 1.2 || c.y > -2.5);
    if (onlyRising && best.pts < 100) return null;
  }
  // For single gen-0 fruits with plenty of height left, allow 1-2 extra fruits to enter play for combos.
  if (best.hits === 1 && !hasUrgent && candidates.length === 1 && candidates[0].vy > 2.5) {
    return null;
  }

  return {
    px: Math.round(best.px * 10000) / 10000,
    py: Math.round(best.py * 10000) / 10000,
    angle: Math.round(best.angle * 10000) / 10000,
  };
}

function runEpisode(seed, policyKind, replayActions = null) {
  const world = makeWorld();
  const rng = createRng(seed);
  const generations = new Map();
  const stats = {
    score: 0,
    wholeSliced: 0,
    fragsSliced: 0,
    comboSwipes: 0,
    maxCombo: 0,
    totalSlices: 0,
    totalSpawned: 0,
  };
  const actions = [];
  const replayByTick = new Map();
  if (replayActions) {
    for (const a of replayActions) replayByTick.set(a.t, a);
  }

  let cooldown = 0;
  let waveIndex = 0;

  for (let t = 0; t < TOTAL_TICKS; t++) {
    if (t % SPAWN_INTERVAL === 0 && waveIndex < MAX_WAVES) {
      const ids = spawnWave(world, rng, waveIndex, generations);
      stats.totalSpawned += ids.length;
      waveIndex++;
    }

    let action = null;
    if (replayActions) {
      const ra = replayByTick.get(t);
      if (ra && cooldown === 0) {
        action = { px: ra.px, py: ra.py, angle: ra.angle };
      }
    } else if (cooldown === 0) {
      if (policyKind === 'baseline') {
        if (t > 0 && t % (COOLDOWN_TICKS * 2) === 0) {
          action = { px: 0, py: 0, angle: 0 };
        }
      } else if (policyKind === 'tas') {
        action = chooseTasAction(world, generations);
      }
    }

    if (action) {
      const hits = applySliceAction(world, action.px, action.py, action.angle, generations, stats);
      actions.push({ t, type: 'slice', px: action.px, py: action.py, angle: action.angle, hits });
      cooldown = COOLDOWN_TICKS;
    }

    world.update(DT);
    // Clean up generation tracking for entities culled by world bounds.
    for (const id of [...generations.keys()]) {
      if (!world.has(id)) generations.delete(id);
    }
    if (cooldown > 0) cooldown--;
  }

  const stateHash = canonicalStateHash(world, stats);
  const actionsHash = sha256(JSON.stringify(actions));
  const detHash = sha256(JSON.stringify({ stateHash, actionsHash, finalScore: stats.score, frames: TOTAL_TICKS }));

  return {
    stats,
    actions,
    stateHash,
    actionsHash,
    detHash,
  };
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: UPSTREAM_COMMIT,
  license: LICENSE,
  node_version: process.version,
  tick_rate_hz: TICK_RATE_HZ,
  total_ticks: TOTAL_TICKS,
  spawn_interval: SPAWN_INTERVAL,
  max_waves: MAX_WAVES,
  cooldown_ticks: COOLDOWN_TICKS,
  half_len: HALF_LEN,
  half_thick: HALF_THICK,
  runs: [],
};

for (const seed of SEEDS) {
  for (const policyKind of ['baseline', 'tas']) {
    const t0 = performance.now();
    const run1 = runEpisode(seed, policyKind);
    const run2 = runEpisode(seed, policyKind);
    const replay = runEpisode(seed, policyKind, run1.actions);
    const elapsedMs = Math.round(performance.now() - t0);

    const exactMatch =
      run1.detHash === run2.detHash &&
      run1.actionsHash === run2.actionsHash &&
      run1.stateHash === run2.stateHash &&
      run1.stats.score === run2.stats.score &&
      run1.actions.length === run2.actions.length;

    const replayMatch =
      replay.detHash === run1.detHash &&
      replay.stateHash === run1.stateHash &&
      replay.stats.score === run1.stats.score;

    if (!exactMatch) {
      throw new Error(`Double-run mismatch for seed=${seed} policy=${policyKind}`);
    }
    if (!replayMatch) {
      throw new Error(`Replay mismatch for seed=${seed} policy=${policyKind}`);
    }

    const levelId = `s${seed}_${policyKind}`;
    const agentId = policyKind === 'baseline' ? 'baseline_periodic_horizontal' : 'tas_lookahead_combo';
    const fileName = `${GAME_ID}_s${seed}_${policyKind}.json`;
    const filePath = path.join(outDir, fileName);

    const payload = {
      schema_version: '1.0',
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT,
      level_id: levelId,
      rng_seed: seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions: run1.actions,
      final_score: run1.stats.score,
      frames_or_moves: TOTAL_TICKS,
      metric_label: 'slice_score (gen0=+100, gen1=+25, multi_combo=+50*(hits-1))',
      higher_is_better: true,
      determinism_hash: run1.detHash,
      agent_id: agentId,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: `vanilla-slice headless @vanilla-slice/core 60Hz (${TOTAL_TICKS} ticks, ${run1.stats.totalSpawned} spawned watermelons via createRng(${seed})). Policy=${policyKind}. Double-run & independent action-replay verified on pro5kvrdma2.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: LICENSE,
        policy: policyKind,
        total_spawned: run1.stats.totalSpawned,
        whole_sliced: run1.stats.wholeSliced,
        frags_sliced: run1.stats.fragsSliced,
        combo_swipes: run1.stats.comboSwipes,
        max_combo: run1.stats.maxCombo,
        total_slices: run1.stats.totalSlices,
        clear_rate_whole: Math.round((run1.stats.wholeSliced / run1.stats.totalSpawned) * 10000) / 10000,
        state_sha256: run1.stateHash,
        actions_sha256: run1.actionsHash,
        double_run_elapsed_ms: elapsedMs,
      },
    };

    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2) + '\n', 'utf8');

    const row = {
      file: fileName,
      level_id: levelId,
      seed,
      policy: policyKind,
      agent_id: agentId,
      final_score: run1.stats.score,
      total_spawned: run1.stats.totalSpawned,
      whole_sliced: run1.stats.wholeSliced,
      frags_sliced: run1.stats.fragsSliced,
      combo_swipes: run1.stats.comboSwipes,
      max_combo: run1.stats.maxCombo,
      total_slices: run1.stats.totalSlices,
      frames_or_moves: TOTAL_TICKS,
      determinism_hash: run1.detHash,
      actions_sha256: run1.actionsHash,
      state_sha256: run1.stateHash,
      verified_double_run: true,
      elapsed_ms: elapsedMs,
    };
    summary.runs.push(row);
    console.log(JSON.stringify(row));
  }
}

if (summaryOut) {
  fs.writeFileSync(summaryOut, JSON.stringify(summary, null, 2) + '\n', 'utf8');
}
