import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  UPSTREAM_LICENSE,
  LOCAL_CHECKOUT,
  STAGE_ID,
  BOSS_ID,
  CHARACTER_ID,
  DIFFICULTY,
  LEVEL_ID,
  TICK_RATE_HZ,
  MAX_TICKS,
  runEpisode,
} from './adapter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
mkdirSync(RUNS_DIR, { recursive: true });

function baselineNoop(_run, _tick, _Button) {
  return 0;
}

/**
 * Deterministic reactive bullet-hell dodge + fire policy.
 * Zero bombs used so hit/death counts directly reflect dodging skill.
 */
function scriptedDodgeFire(run, tick, Button) {
  if (run.dialogue !== undefined) {
    return tick % 2 === 0 ? Button.Shot : 0;
  }

  const p = run.player;
  const field = run.field;
  const fw = field.width;
  const fh = field.height;
  const margin = field.margin + 10;

  let fx = 0;
  let fy = 0;
  let nearestDist = Infinity;

  // Repulsion from enemy bullets with simple radial inverse-cube weight.
  for (const bl of run.bullets.bullets) {
    if (bl.faction !== 'enemy') continue;
    const dx = p.x - bl.x;
    const dy = p.y - bl.y;
    const d2 = dx * dx + dy * dy;
    if (d2 > 140 * 140) continue;
    const d = Math.sqrt(d2) || 0.001;
    if (d < nearestDist) nearestDist = d;
    if (d < 110) {
      // Slightly prefer dodging below/sideways over rushing straight into emitters.
      const w = 18000 / (d * d * d + 120);
      fx += (dx / d) * w;
      fy += (dy / d) * w;
    }
  }

  // Soft repulsion from enemies to avoid body collisions.
  for (const e of run.enemies.enemies) {
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < 85 * 85) {
      const d = Math.sqrt(d2) || 0.001;
      const w = 9000 / (d * d + 60);
      fx += (dx / d) * w;
      fy += (dy / d) * w;
    }
  }

  // Gentle wall repulsion so player avoids getting corner-trapped.
  if (p.x < margin + 35) fx += (margin + 35 - p.x) * 0.14;
  if (p.x > fw - margin - 35) fx -= (p.x - (fw - margin - 35)) * 0.14;
  if (p.y < margin + 120) fy += (margin + 120 - p.y) * 0.08;
  if (p.y > fh - margin - 18) fy -= (p.y - (fh - margin - 18)) * 0.22;

  // Target boss or nearest enemy along X, staying in lower combat band.
  let targetX = fw * 0.5;
  if (run.boss.active && run.boss.boss !== undefined) {
    targetX = run.boss.boss.x;
  } else if (run.enemies.enemies.length > 0) {
    let best = null;
    let bestScore = Infinity;
    for (const e of run.enemies.enemies) {
      if (e.y > p.y) continue;
      const s = Math.abs(e.x - p.x) + Math.abs(fh * 0.25 - e.y) * 0.4;
      if (s < bestScore) {
        bestScore = s;
        best = e;
      }
    }
    if (best !== null) targetX = best.x;
  }

  const targetY = fh - 88;
  const calmFactor = nearestDist > 90 ? 1.0 : 0.2;
  fx += Math.max(-1.2, Math.min(1.2, (targetX - p.x) * 0.03)) * calmFactor;
  fy += Math.max(-1.0, Math.min(1.0, (targetY - p.y) * 0.03)) * calmFactor;

  let mask = Button.Shot;
  if (fx < -0.22) mask |= Button.Left;
  else if (fx > 0.22) mask |= Button.Right;
  if (fy < -0.25) mask |= Button.Up;
  else if (fy > 0.25) mask |= Button.Down;
  if (nearestDist < 42) mask |= Button.Slow;

  return mask;
}

function buildReplayDoc(agentId, res, verifiedDoubleRun, notes) {
  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: res.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: res.actions,
    final_score: res.final_score,
    frames_or_moves: res.frames_or_moves,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: res.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      stage: res.stage,
      boss_target: BOSS_ID,
      character: res.character,
      difficulty: res.difficulty,
      content_fingerprint: res.content_fingerprint,
      solved: res.solved,
      cleared: res.cleared,
      outcome: res.outcome,
      end_reason: res.end_reason,
      deaths: res.deaths,
      first_death_tick: res.first_death_tick,
      lives_remaining: res.lives_remaining,
      bombs_remaining: res.bombs_remaining,
      graze: res.graze,
      power: res.power,
      boss_reached: res.boss_reached,
      boss_name: res.boss_name,
      max_boss_phase_reached: res.max_boss_phase_reached,
      boss_hp_at_end: res.boss_hp_at_end,
      max_bullets_on_screen: res.max_bullets_on_screen,
      shots_held_ticks: res.shots_held_ticks,
      actions_sha256: res.actions_sha256,
    },
  };
}

async function runAndDoubleVerify(spec) {
  const r1 = await runEpisode(spec.policy, { seed: spec.seed });
  const r2 = await runEpisode(null, { seed: spec.seed, replayActions: r1.actions });

  const verified =
    r1.determinism_hash === r2.determinism_hash &&
    r1.final_score === r2.final_score &&
    r1.frames_or_moves === r2.frames_or_moves &&
    r1.deaths === r2.deaths &&
    r1.outcome === r2.outcome;

  if (!verified) {
    throw new Error(
      `Determinism check FAILED for ${spec.name}: r1=${r1.determinism_hash} vs r2=${r2.determinism_hash}`,
    );
  }

  const relReplayPath = `submissions/runs/${spec.filename}`;
  const fullReplayPath = path.join(REPO_ROOT, relReplayPath);
  const doc = buildReplayDoc(spec.agentId, r1, verified, spec.notes);
  writeFileSync(fullReplayPath, JSON.stringify(doc, null, 2) + '\n', 'utf8');

  return {
    name: spec.name,
    agent_id: spec.agentId,
    agent_tier: spec.agentTier,
    rng_seed: r1.seed,
    replay_file: relReplayPath,
    solved: r1.solved,
    cleared: r1.cleared,
    outcome: r1.outcome,
    end_reason: r1.end_reason,
    deaths: r1.deaths,
    first_death_tick: r1.first_death_tick,
    lives_remaining: r1.lives_remaining,
    bombs_remaining: r1.bombs_remaining,
    frames_or_moves: r1.frames_or_moves,
    final_score: r1.final_score,
    graze: r1.graze,
    power: r1.power,
    boss_reached: r1.boss_reached,
    boss_name: r1.boss_name,
    max_boss_phase_reached: r1.max_boss_phase_reached,
    boss_hp_at_end: r1.boss_hp_at_end,
    max_bullets_on_screen: r1.max_bullets_on_screen,
    shots_held_ticks: r1.shots_held_ticks,
    actions_sha256: r1.actions_sha256,
    determinism_hash: r1.determinism_hash,
    verified_double_run: verified,
    elapsed_sec: r1.elapsed_sec,
  };
}

const SPECS = [
  {
    name: 'baseline_noop',
    agentId: 'baseline_noop',
    agentTier: 'baseline',
    seed: 42,
    policy: baselineNoop,
    filename: 'ext_js_danmaku_baseline_noop_seed42.json',
    notes: '0-input baseline on stage-1 (sentinel) seed=42, scout, normal.',
  },
  {
    name: 'scripted_dodge_fire',
    agentId: 'scripted_dodge_fire',
    agentTier: 'scripted',
    seed: 42,
    policy: scriptedDodgeFire,
    filename: 'ext_js_danmaku_scripted_dodge_fire_seed42.json',
    notes: 'Deterministic reactive dodge/fire policy (0 bombs) on stage-1 (sentinel) seed=42.',
  },
  {
    name: 'scripted_dodge_fire_seed99',
    agentId: 'scripted_dodge_fire',
    agentTier: 'scripted',
    seed: 99,
    policy: scriptedDodgeFire,
    filename: 'ext_js_danmaku_scripted_dodge_fire_seed99.json',
    notes: 'RNG divergence check on stage-1 (sentinel) seed=99 with scripted_dodge_fire.',
  },
];

const results = [];
for (const spec of SPECS) {
  const res = await runAndDoubleVerify(spec);
  results.push(res);
  console.log(
    `[${res.name}] seed=${res.rng_seed} solved=${res.solved} outcome=${res.outcome} ` +
      `ticks=${res.frames_or_moves} score=${res.final_score} deaths=${res.deaths} ` +
      `first_death=${res.first_death_tick} graze=${res.graze} boss=${res.boss_reached} ` +
      `max_bullets=${res.max_bullets_on_screen} verified=${res.verified_double_run} ` +
      `hash=${res.determinism_hash.slice(0, 18)}...`,
  );
}

const s42 = results.find((r) => r.name === 'scripted_dodge_fire');
const s99 = results.find((r) => r.name === 'scripted_dodge_fire_seed99');
const seedDivergence = s42.determinism_hash !== s99.determinism_hash;
console.log(`seed_divergence_verified (42 vs 99): ${seedDivergence}`);

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  upstream_license: UPSTREAM_LICENSE,
  local_checkout: LOCAL_CHECKOUT,
  stage: STAGE_ID,
  boss_target: BOSS_ID,
  character: CHARACTER_ID,
  difficulty: DIFFICULTY,
  level_id: LEVEL_ID,
  win_condition: {
    description:
      'Strict hard shmup clear: clear stage-1 and defeat boss sentinel (outcome === "cleared") with 0 hits/deaths (deathCount === 0) within 9000 ticks (150.0s @ 60 Hz).',
    target_outcome: 'cleared',
    max_deaths: 0,
    max_ticks_budget: MAX_TICKS,
  },
  tick_rate_hz: TICK_RATE_HZ,
  seed_divergence_verified: seedDivergence,
  generated_at: new Date().toISOString(),
  runs: results,
};

writeFileSync(path.join(HERE, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
console.log('Wrote summary.json');
