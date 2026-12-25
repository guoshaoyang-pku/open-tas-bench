'use strict';

/**
 * Deterministic read-only adapter for simpleusername96/ink-fill
 * Pinned commit: 9ac8f362e4cf9a2b215fae2e80adfe26bbecb7e7 (MIT)
 *
 * Reuses upstream /tmp/open-tas-ext-batch12/ink-fill/tools/campaign.cjs
 * and tests/campaign-certificate.json strictly read-only.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const UPSTREAM_ROOT = '/tmp/open-tas-ext-batch12/ink-fill';
const PINNED_COMMIT = '9ac8f362e4cf9a2b215fae2e80adfe26bbecb7e7';
const BENCH_ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(BENCH_ROOT, 'submissions', 'runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const campaign = require(path.join(UPSTREAM_ROOT, 'tools', 'campaign.cjs'));
const CERT_PATH = path.join(UPSTREAM_ROOT, 'tests', 'campaign-certificate.json');

// Hard late-stage & boss suite (all 6 are par=6 World 3-6 bosses or late challenges)
const SUITE_STAGE_IDS = [
  'boss-final',
  'boss-ink',
  'boss-goblin',
  'challenge-erase',
  'challenge-timing',
  'final',
];

function sha256(data) {
  return 'sha256:' + crypto.createHash('sha256').update(data).digest('hex');
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}

function gridDigest(grid) {
  if (!grid) return '';
  if (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(grid)) {
    return crypto.createHash('sha256').update(Buffer.from(grid.buffer, grid.byteOffset, grid.byteLength)).digest('hex');
  }
  return crypto.createHash('sha256').update(JSON.stringify(grid)).digest('hex');
}

function serializeWorldState(w, totalFrames, events) {
  const payload = {
    result: w.result || null,
    shots: w.shots,
    lives: w.lives,
    inkCount: w.inkCount,
    wetCount: w.wetCount,
    playable: w.playable,
    blade: w.blade,
    ball: { x: round4(w.ball.x), y: round4(w.ball.y), vx: round4(w.ball.vx || 0), vy: round4(w.ball.vy || 0) },
    enemies: (w.enemies || []).map(e => ({
      kind: e.kind,
      boss: Boolean(e.boss),
      hp: e.hp ?? null,
      x: round4(e.x),
      y: round4(e.y),
      frozen: e.frozen ? round4(e.frozen) : 0,
    })),
    orbs: (w.orbs || []).map(o => ({ kind: o.kind, x: round4(o.x), y: round4(o.y) })),
    totalFrames,
    gridSha: gridDigest(w.grid),
    eventsCount: events.length,
  };
  return JSON.stringify(payload);
}

function executeShot(engine, base, action) {
  const w = engine.cloneWorld(base);
  if (w.result) return { w, frames: 0 };
  const angle = Math.atan2(action.y - w.ball.y, action.x - w.ball.x);
  const power = Math.max(0.03, Math.min(1, action.power));
  if (!engine.shoot(w, angle, power)) {
    throw new Error('Rejected shot: ' + JSON.stringify(action));
  }
  let frames = 0;
  while (w.moving && frames < 1500) {
    engine.step(w);
    frames++;
  }
  if (w.moving) {
    throw new Error('Simulation exceeded shot ceiling (1500 frames)');
  }
  return { w, frames };
}

function replayActions(engine, stage, actions) {
  let w = engine.makeWorld(stage);
  w.quiet = true;
  let totalFrames = 0;
  const events = [];
  let executedShots = 0;
  for (let i = 0; i < actions.length && !w.result; i++) {
    const res = executeShot(engine, w, actions[i]);
    w = res.w;
    totalFrames += res.frames;
    executedShots++;
    if (Array.isArray(w.shotEvents)) events.push(...w.shotEvents);
  }
  const coveragePct = round4((w.inkCount / w.playable) * 100);
  const win = w.result === 'win';
  const stars = win ? engine.starsFor(w) : 0;
  const bossHpRemaining = (w.enemies || [])
    .filter(e => e.boss)
    .reduce((sum, e) => sum + (e.hp || 0), 0);
  const stateJson = serializeWorldState(w, totalFrames, events);
  return {
    w,
    win,
    stars,
    shots: w.shots,
    executedShots,
    lives: w.lives,
    coveragePct,
    bossHpRemaining,
    enemiesRemaining: (w.enemies || []).length,
    totalFrames,
    endReason: w.result || 'par_budget_exhausted',
    hash: sha256(stateJson),
  };
}

// Mirrors upstream candidate generator (read-only) for greedy 1-ply heuristic agent
function heuristicCandidates(w) {
  const out = [
    { x: w.ball.x, y: 0, power: 0.95 },
    { x: w.ball.x, y: 640, power: 0.95 },
    { x: 0, y: w.ball.y, power: 0.95 },
    { x: 960, y: w.ball.y, power: 0.95 },
  ];
  for (const x of [80, 240, 480, 720, 880]) {
    for (const y of [0, 640]) out.push({ x, y, power: 0.95 });
  }
  for (const x of [0, 960]) {
    for (const y of [80, 240, 400, 560]) out.push({ x, y, power: 0.95 });
  }
  for (const o of w.orbs || []) {
    for (const power of [0.7, 0.95]) out.push({ x: o.x, y: o.y, power });
  }
  if (w.blade > 0) {
    for (const e of w.enemies || []) {
      for (const power of [0.7, 0.95]) out.push({ x: e.x, y: e.y, power });
    }
  }
  for (const z of w.zones || []) {
    if (z.kind === 'boost') out.push({ x: (z.x0 + z.x1) / 2, y: (z.y0 + z.y1) / 2, power: 0.85 });
  }
  return out.filter(a => Math.hypot(a.x - w.ball.x, a.y - w.ball.y) > 64);
}

function scoreState(w) {
  if (w.result === 'win') return 200;
  if (w.result === 'lose') return -1000;
  return (
    (w.inkCount / w.playable) * 100 +
    (w.wetCount / w.playable) * 25 -
    (w.enemies || []).reduce((n, e) => n + (e.boss ? 50 * e.hp : 25), 0) +
    w.lives * 25 +
    (w.enemies || []).reduce((n, e) => n + (e.frozen ? 18 : 0), 0)
  );
}

function runBaselineNaiveCardinal(engine, stage) {
  const targets = [
    { x: 480, y: 0, power: 0.95 },
    { x: 960, y: 320, power: 0.95 },
    { x: 480, y: 640, power: 0.95 },
    { x: 0, y: 320, power: 0.95 },
    { x: 960, y: 0, power: 0.95 },
    { x: 0, y: 640, power: 0.95 },
  ];
  let w = engine.makeWorld(stage);
  w.quiet = true;
  const actions = [];
  for (let i = 0; i < stage.par && !w.result; i++) {
    let pick = targets[i % targets.length];
    if (Math.hypot(pick.x - w.ball.x, pick.y - w.ball.y) <= 64) {
      pick = targets[(i + 1) % targets.length];
    }
    actions.push({ x: pick.x, y: pick.y, power: pick.power });
    w = executeShot(engine, w, pick).w;
  }
  return actions;
}

function runGreedy1PlyHeuristic(engine, stage) {
  let w = engine.makeWorld(stage);
  w.quiet = true;
  const actions = [];
  for (let i = 0; i < stage.par && !w.result; i++) {
    const cands = heuristicCandidates(w);
    let bestAction = cands[0];
    let bestScore = -Infinity;
    let bestWorld = null;
    for (const a of cands) {
      const next = executeShot(engine, w, a).w;
      const sc = scoreState(next);
      if (sc > bestScore) {
        bestScore = sc;
        bestAction = a;
        bestWorld = next;
      }
    }
    actions.push({ x: round4(bestAction.x), y: round4(bestAction.y), power: round4(bestAction.power) });
    w = bestWorld;
  }
  return actions;
}

function sanitizeLevel(id) {
  return id.replace(/[^a-z0-9_]+/gi, '_').toLowerCase();
}

function main() {
  const engine = campaign.loadEngine();
  const cert = JSON.parse(fs.readFileSync(CERT_PATH, 'utf8'));
  if (cert.schema !== 2 || cert.fingerprint !== engine.fingerprint) {
    throw new Error('Upstream campaign certificate fingerprint mismatch');
  }

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const verifiedAt = new Date().toISOString();
  const results = [];

  for (const stageId of SUITE_STAGE_IDS) {
    const stageIndex = engine.CAMPAIGN.findIndex(r => r.id === stageId);
    if (stageIndex < 0) throw new Error('Stage not found: ' + stageId);
    const recipe = engine.CAMPAIGN[stageIndex];
    const stage = engine.generateStage(recipe);
    engine.validateStage(stage);
    const proof = cert.stages[stageId];
    if (!proof) throw new Error('Missing upstream witness for: ' + stageId);

    // Double-check upstream certificate validity (nominal + corner noise cases)
    const robustCases = campaign.verifyStage(engine, recipe, proof);
    const witnessActions = proof.routes[0].actions.map(a => ({
      x: round4(a.x),
      y: round4(a.y),
      power: round4(a.power),
    }));

    const agentPlans = [
      {
        agent_id: 'baseline_naive_cardinal',
        actions: runBaselineNaiveCardinal(engine, stage),
        notes: 'Naive rotating cardinal/corner edge shots (power=0.95) up to par budget.',
      },
      {
        agent_id: 'greedy_1ply_heuristic',
        actions: runGreedy1PlyHeuristic(engine, stage),
        notes: '1-ply greedy agent picking highest immediate state value from edge/orb/blade/boost candidates.',
      },
      {
        agent_id: 'upstream_witness_cert',
        actions: witnessActions,
        notes: `Read-only verified nominal witness from upstream tests/campaign-certificate.json (${robustCases}/3 noise cases verified).`,
      },
    ];

    for (const plan of agentPlans) {
      // Double-run deterministic verification from fresh initial state
      const run1 = replayActions(engine, stage, plan.actions);
      const run2 = replayActions(engine, stage, plan.actions);

      if (
        run1.hash !== run2.hash ||
        run1.coveragePct !== run2.coveragePct ||
        run1.shots !== run2.shots ||
        run1.win !== run2.win ||
        run1.totalFrames !== run2.totalFrames
      ) {
        throw new Error(`Determinism mismatch on ${stageId} / ${plan.agent_id}: ${run1.hash} vs ${run2.hash}`);
      }

      const replayFile = `ext_ink_fill_${sanitizeLevel(stageId)}_${plan.agent_id}.json`;
      const replayPath = path.join(RUNS_DIR, replayFile);

      const record = {
        schema_version: '1.0',
        game_id: 'ext_ink_fill',
        commit_sha: PINNED_COMMIT,
        level_id: stageId,
        rng_seed: 0,
        tick_rate_hz: 120,
        actions: plan.actions,
        final_score: run1.coveragePct,
        frames_or_moves: run1.shots,
        metric_label: 'ink_coverage_pct',
        higher_is_better: true,
        determinism_hash: run1.hash,
        agent_id: plan.agent_id,
        verified_at: verifiedAt,
        verified_double_run: true,
        notes: plan.notes,
        extra: {
          solved: run1.win,
          win: run1.win,
          end_reason: run1.endReason,
          shots: run1.shots,
          par: stage.par,
          lives: run1.lives,
          stars: run1.stars,
          boss_hp_remaining: run1.bossHpRemaining,
          enemies_remaining: run1.enemiesRemaining,
          frames_simulated: run1.totalFrames,
          stage_index: stageIndex,
          chapter: recipe.chapter,
          variant: recipe.variant,
          mechanics: engine.recipeMechanics(recipe),
          goal_pct: stage.goal ?? null,
          upstream_fingerprint: engine.fingerprint,
          noise_robust_cases_verified: plan.agent_id === 'upstream_witness_cert' ? robustCases : null,
        },
      };

      fs.writeFileSync(replayPath, JSON.stringify(record, null, 2) + '\n', 'utf8');

      results.push({
        stage_id: stageId,
        stage_index: stageIndex,
        par: stage.par,
        agent_id: plan.agent_id,
        solved: run1.win,
        end_reason: run1.endReason,
        coverage_pct: run1.coveragePct,
        shots: run1.shots,
        lives: run1.lives,
        stars: run1.stars,
        boss_hp_remaining: run1.bossHpRemaining,
        enemies_remaining: run1.enemiesRemaining,
        frames_simulated: run1.totalFrames,
        determinism_hash: run1.hash,
        replay_file: `submissions/runs/${replayFile}`,
      });

      console.log(
        `${stageId.padEnd(18)} | ${plan.agent_id.padEnd(24)} | solved=${String(run1.win).padEnd(5)} | cov=${run1.coveragePct.toFixed(2).padStart(6)}% | shots=${run1.shots}/${stage.par} | lives=${run1.lives} | bossHP=${run1.bossHpRemaining} | ${run1.hash.slice(0, 19)}...`
      );
    }
  }

  const summary = {
    game_id: 'ext_ink_fill',
    upstream_repo: 'simpleusername96/ink-fill',
    commit_sha: PINNED_COMMIT,
    license: 'MIT',
    engine_fingerprint: engine.fingerprint,
    verified_at: verifiedAt,
    suite_stage_ids: SUITE_STAGE_IDS,
    total_runs: results.length,
    solved_counts: {
      baseline_naive_cardinal: results.filter(r => r.agent_id === 'baseline_naive_cardinal' && r.solved).length,
      greedy_1ply_heuristic: results.filter(r => r.agent_id === 'greedy_1ply_heuristic' && r.solved).length,
      upstream_witness_cert: results.filter(r => r.agent_id === 'upstream_witness_cert' && r.solved).length,
    },
    results,
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log('\nSaved summary to', SUMMARY_PATH);
  console.log('Solved counts:', JSON.stringify(summary.solved_counts));
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(err.stack || err.message);
    process.exitCode = 1;
  }
}
