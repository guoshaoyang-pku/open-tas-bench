import crypto from 'node:crypto';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const UPSTREAM_REPO = 'ArsalanRC/siege';
const UPSTREAM_COMMIT = '535298ffa42fb1bca3a4861281f907e4714e9a32';
const GAME_ID = 'ext_js_siege_pinball';
const LICENSE = 'MIT';
const TICK_RATE_HZ = 60;
const DT = 1 / TICK_RATE_HZ;
const MAX_TICKS = 10800;

const args = process.argv.slice(2);
const repoDir = path.resolve(args[0] || '/dev/shm/siege_pinball_v2_work/siege');
const siegeActionsPath = path.resolve(args[1]);
const novaActionsPath = path.resolve(args[2]);
const outDir = path.resolve(args[3] || '/dev/shm/siege_pinball_v2_work/final_runs');
const summaryOut = args[4] ? path.resolve(args[4]) : null;

fs.mkdirSync(outDir, { recursive: true });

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

const gameMod = await import(pathToFileURL(path.join(repoDir, 'src/engine/game.ts')).href);
const flipperMod = await import(pathToFileURL(path.join(repoDir, 'src/engine/flipper.ts')).href);
const { createGame, stepGame, BALLS_PER_GAME, PLUNGER_CHARGE_TIME } = gameMod;
const { FLIPPER_LENGTH } = flipperMod;

function sha256(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function initStats() {
  return {
    bumpers: 0,
    slings: 0,
    targets: 0,
    gatesOpened: 0,
    keepsTaken: 0,
    scoopsCaught: 0,
    lampsLitEvents: 0,
    lampsComplete: 0,
    ballSaves: 0,
    drains: 0,
    maxSiegeLevel: 1,
  };
}

function recordEvents(stats, evs, g) {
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

function sampleState(t, g) {
  return {
    t,
    phase: g.phase,
    score: g.score,
    ballNumber: g.ballNumber,
    ballsLeft: g.ballsLeft,
    siegeLevel: g.siegeLevel,
    bx: Math.round(g.ball.pos.x * 1000) / 1000,
    by: Math.round(g.ball.pos.y * 1000) / 1000,
    vx: Math.round(g.ball.vel.x * 1000) / 1000,
    vy: Math.round(g.ball.vel.y * 1000) / 1000,
  };
}

function replayActions(tableId, actions, totalTicks) {
  const g = createGame(tableId);
  const stats = initStats();
  const stateSamples = [];
  let idx = 0;
  let cur = { left: false, right: false, plunger: false };
  let t = 0;
  for (; t < totalTicks && g.phase !== 'gameOver'; t++) {
    while (idx < actions.length && actions[idx].t === t) {
      cur = {
        left: Boolean(actions[idx].left),
        right: Boolean(actions[idx].right),
        plunger: Boolean(actions[idx].plunger),
      };
      idx++;
    }
    const evs = stepGame(g, cur, DT);
    recordEvents(stats, evs, g);
    if (t % 300 === 0) stateSamples.push(sampleState(t, g));
  }
  const finalSnapshot = {
    table: tableId,
    ticks: t,
    phase: g.phase,
    score: g.score,
    ballNumber: g.ballNumber,
    ballsLeft: g.ballsLeft,
    siegeLevel: g.siegeLevel,
    gateOpen: g.gateOpen,
    targetsDown: [...g.targetsDown],
    lampsLit: Array.from(g.lampsLit.values()).sort(),
    ball: { x: g.ball.pos.x, y: g.ball.pos.y, vx: g.ball.vel.x, vy: g.ball.vel.y },
    stats,
    stateSamples,
  };
  const actionsJson = JSON.stringify(actions);
  const stateJson = JSON.stringify(finalSnapshot);
  const detPayload = JSON.stringify({
    game_id: GAME_ID,
    commit: UPSTREAM_COMMIT,
    table: tableId,
    ticks: t,
    score: g.score,
    actions_sha256: sha256(actionsJson),
    state_sha256: sha256(stateJson),
  });
  return {
    tableId,
    ticks: t,
    capped: g.phase !== 'gameOver',
    phase: g.phase,
    final_score: g.score,
    balls_left: g.ballsLeft,
    ball_number: g.ballNumber,
    siege_level: g.siegeLevel,
    stats,
    actions,
    actions_sha256: sha256(actionsJson),
    state_sha256: sha256(stateJson),
    determinism_hash: sha256(detPayload),
  };
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: UPSTREAM_COMMIT,
  license: LICENSE,
  node_version: process.version,
  tick_rate_hz: TICK_RATE_HZ,
  max_ticks: MAX_TICKS,
  balls_per_game: BALLS_PER_GAME,
  plunger_charge_time_s: PLUNGER_CHARGE_TIME,
  flipper_length: FLIPPER_LENGTH,
  version: 'v2',
  tables: ['siege', 'nova'],
  runs: [],
};

const targets = [
  { tableId: 'siege', srcPath: siegeActionsPath },
  { tableId: 'nova', srcPath: novaActionsPath },
];

for (const { tableId, srcPath } of targets) {
  const src = JSON.parse(fs.readFileSync(srcPath, 'utf8'));
  const t0 = Date.now();
  const run1 = replayActions(tableId, src.actions, MAX_TICKS);
  const t1 = Date.now();
  const run2 = replayActions(tableId, src.actions, MAX_TICKS);
  const t2 = Date.now();

  const doubleMatch =
    run1.determinism_hash === run2.determinism_hash &&
    run1.actions_sha256 === run2.actions_sha256 &&
    run1.state_sha256 === run2.state_sha256 &&
    run1.final_score === run2.final_score &&
    run1.ticks === run2.ticks &&
    run1.actions.length === run2.actions.length &&
    run1.final_score === src.final_score;

  if (!doubleMatch) {
    throw new Error(`Determinism verification FAILED for ${tableId}: run1=${run1.final_score} run2=${run2.final_score} src=${src.final_score}`);
  }

  const levelId = `${tableId}_tas_v2`;
  const filename = `${GAME_ID}_${levelId}.json`;
  const record = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    level_id: levelId,
    rng_seed: 0,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run1.actions,
    final_score: run1.final_score,
    frames_or_moves: run1.ticks,
    metric_label: 'pinball_score (higher_is_better)',
    higher_is_better: true,
    determinism_hash: run1.determinism_hash,
    agent_id: 'tas_v2_fine_timing_search',
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `ArsalanRC/siege headless TS table=${tableId} policy=tas_v2 (profile=${src.name}) 60Hz (max_ticks=${MAX_TICKS}, balls=${BALLS_PER_GAME}, phase=${run1.phase}, capped=${run1.capped}). Double-run & independent action-replay verified on pro5kvrdma2.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      license: LICENSE,
      table: tableId,
      policy: 'tas_v2',
      search_profile: src.name,
      search_config: src.cfg || {},
      phase: run1.phase,
      capped: run1.capped,
      balls_left: run1.balls_left,
      ball_number: run1.ball_number,
      siege_level: run1.siege_level,
      max_siege_level: run1.stats.maxSiegeLevel,
      keeps_taken: run1.stats.keepsTaken,
      gates_opened: run1.stats.gatesOpened,
      targets_hit: run1.stats.targets,
      bumpers_hit: run1.stats.bumpers,
      slings_hit: run1.stats.slings,
      scoops_caught: run1.stats.scoopsCaught,
      lamps_hit: run1.stats.lampsLitEvents,
      lamps_complete: run1.stats.lampsComplete,
      ball_saves: run1.stats.ballSaves,
      drains: run1.stats.drains,
      action_changes: run1.actions.length,
      actions_sha256: run1.actions_sha256,
      state_sha256: run1.state_sha256,
      run1_ms: t1 - t0,
      run2_ms: t2 - t1,
      independent_replay_verified: true,
    },
  };
  fs.writeFileSync(path.join(outDir, filename), JSON.stringify(record, null, 2) + '\n');

  const row = {
    file: filename,
    table: tableId,
    level_id: levelId,
    policy: 'tas_v2',
    agent_id: 'tas_v2_fine_timing_search',
    search_profile: src.name,
    final_score: run1.final_score,
    frames_or_moves: run1.ticks,
    phase: run1.phase,
    capped: run1.capped,
    max_siege_level: run1.stats.maxSiegeLevel,
    keeps_taken: run1.stats.keepsTaken,
    gates_opened: run1.stats.gatesOpened,
    targets_hit: run1.stats.targets,
    bumpers_hit: run1.stats.bumpers,
    scoops_caught: run1.stats.scoopsCaught,
    lamps_complete: run1.stats.lampsComplete,
    drains: run1.stats.drains,
    ball_saves: run1.stats.ballSaves,
    action_changes: run1.actions.length,
    determinism_hash: run1.determinism_hash,
    actions_sha256: run1.actions_sha256,
    state_sha256: run1.state_sha256,
    verified_double_run: true,
    independent_replay_verified: true,
    elapsed_ms: t2 - t0,
  };
  summary.runs.push(row);
  console.log(JSON.stringify(row));
}

if (summaryOut) {
  fs.mkdirSync(path.dirname(summaryOut), { recursive: true });
  fs.writeFileSync(summaryOut, JSON.stringify(summary, null, 2) + '\n');
}
