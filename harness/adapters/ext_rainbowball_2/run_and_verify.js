'use strict';

const fs = require('fs');
const path = require('path');
const {
  PINNED_SHA,
  TICK_RATE_HZ,
  MAX_MATCH_TICKS,
  createRainbowballEnv,
} = require('./adapter');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(ROOT, 'submissions', 'runs');
const SEED = 42;
const LEVEL_ID = 'div0-match0';

function dirToToken(dx, dy, dead = 3) {
  let tok = '';
  if (dx < -dead) tok += 'L';
  else if (dx > dead) tok += 'R';
  if (dy < -dead) tok += 'U';
  else if (dy > dead) tok += 'D';
  return tok;
}

function scriptedPolicy(state) {
  if (state.st !== 'play' || state.hurt || !state.hero) return 'N';
  const h = state.hero;
  const b = state.ball;
  const { CX, FT, GX0, GX1 } = state.bounds;
  const goalY = FT + 6;
  const owner = b.ownIdx >= 0 ? state.players[b.ownIdx] : null;

  // We own the ball
  if (owner && b.ownTeam === 0 && b.ownIdx === h.idx) {
    const dxGoal = CX - h.x;
    const dyGoal = goalY - h.y;
    const distGoal = Math.hypot(dxGoal, dyGoal);
    // Point toward goal
    let tok = dirToToken(dxGoal, dyGoal, 4);
    // Check if aligned with goal mouth and close enough to shoot
    const aligned = Math.abs(h.x - CX) < (GX1 - GX0) * 0.42;
    const facingUp = h.vy < -0.2 || h.ang < -0.4;
    if (distGoal < 105 && aligned && facingUp && h.cool === 0) {
      return (tok || 'U') + 'A';
    }
    // Near goal mouth, shoot straight in even if slightly angled
    if (Math.abs(h.y - goalY) < 62 && Math.abs(h.x - CX) < 38 && h.cool === 0) {
      return (tok || 'U') + 'A';
    }
    // Fire rainbow rail toward goal when meter allows and opponent is nearby
    if (state.meter >= 25 && h.bcd === 0 && distGoal < 135 && distGoal > 45 && aligned) {
      return (tok || 'U') + 'B';
    }
    return tok || 'U';
  }

  // Enemy owns the ball: chase & tackle
  if (owner && b.ownTeam === 1) {
    const tx = owner.x + owner.vx * 3;
    const ty = owner.y + owner.vy * 3;
    const dx = tx - h.x;
    const dy = ty - h.y;
    const d = Math.hypot(dx, dy);
    let tok = dirToToken(dx, dy, 2);
    if (d < 18 && h.cool === 0) {
      tok = (tok || '') + 'A';
    }
    return tok || 'N';
  }

  // Loose ball: sprint to intercept predicted position
  const tx = b.x + b.vx * 6;
  const ty = b.y + b.vy * 6;
  const tok = dirToToken(tx - h.x, ty - h.y, 2);
  return tok || 'N';
}

function recordRun(agentId, policyFn, seed) {
  const env = createRainbowballEnv({ seed });
  const actions = [];
  for (let i = 0; i < MAX_MATCH_TICKS && !env.isDone(); i++) {
    const state = env.getState();
    const act = policyFn(state);
    actions.push(act);
    env.step(act);
  }
  const finalState = env.getState();
  const hash1 = env.hashState(actions);
  return { actions, finalState, hash1 };
}

function replayAndVerify(actions, seed, expectedHash, expectedScore) {
  const env = createRainbowballEnv({ seed });
  for (let i = 0; i < actions.length; i++) {
    env.step(actions[i]);
  }
  const finalState = env.getState();
  const hash2 = env.hashState(actions);
  if (hash2 !== expectedHash) {
    throw new Error(`Determinism mismatch! expected=${expectedHash} got=${hash2}`);
  }
  if (finalState.sc[0] !== expectedScore) {
    throw new Error(`Score mismatch! expected=${expectedScore} got=${finalState.sc[0]}`);
  }
  return { hash2, finalState };
}

function buildRecord(agentId, actions, finalState, hash, notes) {
  return {
    schema_version: '1.0',
    game_id: 'ext_rainbowball_2',
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: finalState.sc[0],
    frames_or_moves: actions.length,
    metric_label: 'score_points',
    higher_is_better: true,
    determinism_hash: hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      opponent_score: finalState.sc[1],
      score_margin: finalState.sc[0] - finalState.sc[1],
      goals_scored: finalState.gls,
      won: finalState.held === 1 || finalState.held === true,
      final_state_tag: finalState.st,
      arena_name: finalState.arena.n,
      arena_len: finalState.arena.len,
      arena_hazards: {
        zap: finalState.arena.zap,
        move: finalState.arena.move,
        ice: finalState.arena.ice,
        sky: finalState.arena.sky,
      },
      stars_home: finalState.bank.filter((v) => v === 1).length,
      stars_away: finalState.bank.filter((v) => v === 2).length,
      final_prng_seed: finalState.seed,
      money_earned: finalState.money,
    },
  };
}

function runAndSave(filename, agentId, policyFn, notes) {
  const { actions, finalState, hash1 } = recordRun(agentId, policyFn, SEED);
  replayAndVerify(actions, SEED, hash1, finalState.sc[0]);
  const record = buildRecord(agentId, actions, finalState, hash1, notes);
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const outPath = path.join(RUNS_DIR, filename);
  fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + '\n', 'utf8');
  console.log(
    `[OK] ${filename}: score=${finalState.sc[0]}-${finalState.sc[1]} (gls=${finalState.gls}) ticks=${actions.length} hash=${hash1}`
  );
  return record;
}

function main() {
  const base = runAndSave(
    'ext_rainbowball_2_baseline_noop_seed42.json',
    'baseline_noop',
    () => 'N',
    'No-op baseline (all controls released; AI teammates play on their own) in Fluffy League Match 1/3.'
  );
  const scripted = runAndSave(
    'ext_rainbowball_2_scripted_striker_seed42.json',
    'scripted_striker',
    scriptedPolicy,
    'Heuristic striker agent controlling active hero: chases/tackles ball carrier, intercepts loose ball, dribbles to enemy goal, shoots and fires rainbow rails.'
  );
  console.log(
    `Delta: player_score ${base.final_score} -> ${scripted.final_score} (diff=${scripted.final_score - base.final_score}), margin ${base.extra.score_margin} -> ${scripted.extra.score_margin}`
  );
}

if (require.main === module) {
  main();
}
