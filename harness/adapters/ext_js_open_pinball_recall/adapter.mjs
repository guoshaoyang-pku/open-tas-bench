import crypto from 'node:crypto';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const UPSTREAM_REPO = 'mathieucaroff/open-pinball-recall';
const UPSTREAM_COMMIT = '67ce554ae9e9a9d51968c745e09611b112d7a38f';
const GAME_ID = 'ext_js_open_pinball_recall';
const LICENSE = 'ISC';
const ROUND_COUNT = 7;

// CLI: node --experimental-transform-types adapter.mjs <repoDir> <outDir> [summaryOut] [seedsCsv] [difficultiesCsv]
const args = process.argv.slice(2);
const repoDir = path.resolve(args[0] || '/dev/shm/open_pinball_recall_work/repo');
const outDir = path.resolve(args[1] || '/dev/shm/open_pinball_recall_work/runs');
const summaryOut = args[2] ? path.resolve(args[2]) : null;
const seeds = args[3] ? args[3].split(',').map(Number).filter((n) => Number.isFinite(n)) : [1, 42, 1337];
const difficulties = args[4] ? args[4].split(',') : ['4:5', '7:12'];

fs.mkdirSync(outDir, { recursive: true });

// Resolve extensionless TypeScript imports in unmodified upstream sources.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../config/config') {
      return { url: 'data:text/javascript,export const PinballConfig = null;', shortCircuit: true };
    }
    if (specifier === 'seedrandom') {
      return { url: 'data:text/javascript,export const PRNG = null;', shortCircuit: true };
    }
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


const { createGame } = await import(pathToFileURL(path.join(repoDir, 'src/logic/game.ts')).href);
const { resolveRound } = await import(pathToFileURL(path.join(repoDir, 'src/logic/round.ts')).href);
const { bumperTurn, moveFromDirection, opposite } = await import(pathToFileURL(path.join(repoDir, 'src/util.ts')).href);

function sha256(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function makeConfig(difficulty, seed) {
  const [sizeStr, bumperStr] = difficulty.split(':');
  return {
    difficulty,
    size: Number(sizeStr),
    bumperCount: Number(bumperStr),
    baseBumperViewTimeMs: 2000,
    perBumperViewTimeMs: 200,
    ballSpeed: 100,
    roundCount: ROUND_COUNT,
    remaining: ROUND_COUNT,
    score: 0,
    practiceMode: false,
    successCount: 0,
    failureCount: 0,
    seed: String(seed),
    pauseAfterSuccess: false,
    pauseAfterFailure: true,
    backgroundColor: 0x503010,
    ballColor: 0x18b0e8,
    boardColor: 0x705028,
    bumperColor: 0xffffff,
    indicatorColor: 0x805028,
    indicatorStrokeColor: 0x3a200a,
    indicatorLitColor: 0xfcf0bc,
    slateColor: 0x38200a,
    trailDotColor: 0x604008,
    successDiskColor: 0x60d038,
    errorDiskColor: 0xff0000,
  };
}

function getAllPerimeterExits(size) {
  const exits = [];
  for (let i = 1; i <= size; i++) {
    exits.push({ x: i, y: 0 });
    exits.push({ x: i, y: size + 1 });
    exits.push({ x: 0, y: i });
    exits.push({ x: size + 1, y: i });
  }
  return exits;
}

function straightLineExit(size, start) {
  if (start.direction === 'up') return { x: start.x, y: 0 };
  if (start.direction === 'down') return { x: start.x, y: size + 1 };
  if (start.direction === 'left') return { x: 0, y: start.y };
  return { x: size + 1, y: start.y };
}

// Independent ray-tracer using unmodified upstream bumperTurn / moveFromDirection / opposite.
function traceExit(size, start, grid) {
  let x = start.x;
  let y = start.y;
  let direction = start.direction;
  const maxSteps = size * size * 4 + 16;
  for (let step = 0; step < maxSteps; step++) {
    const delta = moveFromDirection(direction);
    x += delta.x;
    y += delta.y;
    if (x <= 0 || x > size || y <= 0 || y > size) {
      return { x, y };
    }
    const bumper = grid[y - 1][x - 1];
    const enter = opposite(direction);
    direction = bumperTurn(bumper, enter);
  }
  throw new Error('Ray trace exceeded max steps');
}

function makeSeededPrng(seedStr) {
  // Deterministic SHA-256-seeded Mulberry32 PRNG (zero npm dependencies, identical across Node versions)
  const digest = crypto.createHash("sha256").update(seedStr).digest();
  let state = digest.readUInt32LE(0);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRng(seed) {
  // Deterministic PRNG for baseline random policy (distinct stream from game seedrandom)
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => ((s = (s * 48271) % 2147483647) / 2147483647);
}

function runEpisode({ difficulty, seed, policy, replayActions = null }) {
  const rng = makeSeededPrng('opr:' + difficulty + ':' + seed);
  const policyRng = makeRng(seed * 7919 + 17);
  const cfg = makeConfig(difficulty, seed);

  let progress = {
    size: cfg.size,
    bumperCount: cfg.bumperCount,
    remaining: ROUND_COUNT,
    score: 0,
    practiceMode: false,
  };

  const actions = [];
  const roundRecords = [];
  let wins = 0;
  let losses = 0;
  let totalTrailSteps = 0;

  for (let r = 0; r < ROUND_COUNT; r++) {
    const roundCfg = {
      ...cfg,
      size: progress.size,
      bumperCount: progress.bumperCount,
      remaining: progress.remaining,
      score: progress.score,
    };
    const game = createGame(roundCfg, rng, r === 0);
    const exit = game.trail[game.trail.length - 1];
    const target = { x: exit.x, y: exit.y };
    totalTrailSteps += game.trail.length;

    let guess;
    if (replayActions !== null) {
      const a = replayActions[r];
      guess = { x: a.guess_x, y: a.guess_y };
    } else if (policy === 'baseline_random_guess') {
      const exits = getAllPerimeterExits(progress.size);
      guess = exits[Math.floor(policyRng() * exits.length)];
    } else if (policy === 'heuristic_straight_line') {
      guess = straightLineExit(progress.size, game.start);
    } else if (policy === 'tas_exact_raytrace') {
      guess = traceExit(progress.size, game.start, game.grid);
    } else {
      throw new Error('Unknown policy: ' + policy);
    }

    const victory = guess.x === target.x && guess.y === target.y;
    if (victory) wins++;
    else losses++;

    actions.push({ round: r, guess_x: guess.x, guess_y: guess.y });
    roundRecords.push({
      round: r,
      size: progress.size,
      bumper_count: progress.bumperCount,
      start: game.start,
      target,
      guess,
      victory,
      trail_len: game.trail.length,
    });

    progress = resolveRound(progress, victory);
    roundRecords[roundRecords.length - 1].score_after = progress.score;
  }

  const finalState = {
    rounds_played: ROUND_COUNT,
    wins,
    losses,
    final_score: progress.score,
    final_size: progress.size,
    final_bumper_count: progress.bumperCount,
    remaining: progress.remaining,
    total_trail_steps: totalTrailSteps,
    rounds: roundRecords,
  };

  const actionsSha = sha256(JSON.stringify(actions));
  const stateSha = sha256(JSON.stringify(finalState));
  const levelId = 'd' + difficulty.replace(':', '_') + '_seed' + seed;
  const detDigest = sha256(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT,
      level_id: levelId,
      rng_seed: seed,
      policy,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      final_score: progress.score,
      frames_or_moves: ROUND_COUNT,
    }),
  );

  return {
    actions,
    finalState,
    wins,
    losses,
    score: progress.score,
    framesOrMoves: ROUND_COUNT,
    totalTrailSteps,
    actionsSha,
    stateSha,
    determinismHash: detDigest,
    levelId,
  };
}

const POLICIES = [
  { id: 'baseline_random_guess', suffix: 'baseline' },
  { id: 'heuristic_straight_line', suffix: 'heuristic' },
  { id: 'tas_exact_raytrace', suffix: 'tas' },
];

const results = [];
let allVerified = true;

for (const difficulty of difficulties) {
  for (const seed of seeds) {
    for (const pol of POLICIES) {
      const t0 = Date.now();
      const run1 = runEpisode({ difficulty, seed, policy: pol.id });
      const run2 = runEpisode({ difficulty, seed, policy: pol.id, replayActions: run1.actions });
      const elapsedMs = Date.now() - t0;

      const verified =
        run1.actionsSha === run2.actionsSha &&
        run1.stateSha === run2.stateSha &&
        run1.determinismHash === run2.determinismHash &&
        run1.score === run2.score &&
        run1.framesOrMoves === run2.framesOrMoves;

      if (!verified) {
        allVerified = false;
        throw new Error('Determinism mismatch for ' + difficulty + ' seed=' + seed + ' policy=' + pol.id);
      }

      const fileName = GAME_ID + '_d' + difficulty.replace(':', '_') + '_seed' + seed + '_' + pol.suffix + '.json';
      const replay = {
        schema_version: '1.0',
        game_id: GAME_ID,
        commit_sha: UPSTREAM_COMMIT,
        level_id: run1.levelId,
        rng_seed: seed,
        tick_rate_hz: 1,
        actions: run1.actions,
        final_score: run1.score,
        frames_or_moves: run1.framesOrMoves,
        metric_label: 'open_pinball_recall_score (higher_is_better)',
        higher_is_better: true,
        determinism_hash: run1.determinismHash,
        agent_id: pol.id,
        verified_at: new Date().toISOString(),
        verified_double_run: verified,
        notes:
          UPSTREAM_REPO +
          ' headless TS difficulty=' +
          difficulty +
          ' seed=' +
          seed +
          ' policy=' +
          pol.id +
          ' (score=' +
          run1.score +
          ', wins=' +
          run1.wins +
          '/' +
          ROUND_COUNT +
          ', final_grid=' +
          run1.finalState.final_size +
          'x' +
          run1.finalState.final_size +
          ', final_bumpers=' +
          run1.finalState.final_bumper_count +
          '). Double-run verified on pro5kvrdma2.',
        extra: {
          upstream_repo: UPSTREAM_REPO,
          license: LICENSE,
          difficulty,
          policy: pol.id,
          seed,
          rounds: ROUND_COUNT,
          wins: run1.wins,
          losses: run1.losses,
          solved: run1.wins === ROUND_COUNT,
          total_trail_steps: run1.totalTrailSteps,
          actions_sha256: run1.actionsSha,
          state_sha256: run1.stateSha,
          final_state: run1.finalState,
          elapsed_ms: elapsedMs,
        },
      };

      fs.writeFileSync(path.join(outDir, fileName), JSON.stringify(replay, null, 2) + '\n');
      results.push({
        file: fileName,
        difficulty,
        seed,
        policy: pol.id,
        score: run1.score,
        wins: run1.wins,
        losses: run1.losses,
        solved: run1.wins === ROUND_COUNT,
        determinism_hash: run1.determinismHash,
        actions_sha256: run1.actionsSha,
        state_sha256: run1.stateSha,
        verified_double_run: verified,
        elapsed_ms: elapsedMs,
      });
    }
  }
}

if (summaryOut) {
  fs.writeFileSync(summaryOut, JSON.stringify({ game_id: GAME_ID, upstream_repo: UPSTREAM_REPO, commit_sha: UPSTREAM_COMMIT, all_verified: allVerified, runs: results }, null, 2) + '\n');
}

console.log(JSON.stringify({ all_verified: allVerified, count: results.length, runs: results }, null, 2));
