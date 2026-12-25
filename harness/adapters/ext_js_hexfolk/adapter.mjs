import crypto from 'node:crypto';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const UPSTREAM_REPO = 'federicolucca/hexfolk';
const UPSTREAM_COMMIT = '1127da69f76f90202015aab0798aee11f8eb8be1';
const GAME_ID = 'ext_js_hexfolk';
const LICENSE = 'MIT';
const PLAYERS = 2;
const TURN_LIMIT = 30;
const MAX_ACTIONS_PER_TURN = 20;
const SEEDS = [42, 99];

const args = process.argv.slice(2);
const repoDir = path.resolve(args[0] || '/dev/shm/hexfolk_work/repo');
const outDir = path.resolve(args[1] || '/dev/shm/hexfolk_work/runs');
const summaryOut = args[2] ? path.resolve(args[2]) : null;

fs.mkdirSync(outDir, { recursive: true });

// Register a minimal synchronous ESM resolve hook so Node v22.24.0
// (--experimental-strip-types) can import hexfolk's extensionless relative TS modules unmodified.
registerHooks({
  resolve(specifier, context, nextResolve) {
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

const engineMod = await import(pathToFileURL(path.join(repoDir, 'src/core/engine.ts')).href);
const economyMod = await import(pathToFileURL(path.join(repoDir, 'src/core/economy.ts')).href);
const baselinesMod = await import(pathToFileURL(path.join(repoDir, 'src/core/bench/baselines.ts')).href);
const searchMod = await import(pathToFileURL(path.join(repoDir, 'src/core/bench/search.ts')).href);

const { newGame, legalActions, observe, step } = engineMod;
const { score: scoreOf } = economyMod;
const { RuleStepAgent, GreedyStepAgent } = baselinesMod;
const { SearchStepAgent } = searchMod;

function sha256(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function canonicalStateHash(state) {
  return sha256(JSON.stringify(state));
}

function makeAgent(kind) {
  if (kind === 'baseline') return new RuleStepAgent();
  if (kind === 'tas') return new SearchStepAgent({ width: 6, depth: 5, models: ['greedy', 'rule'] });
  if (kind === 'opp') return new GreedyStepAgent('normal');
  throw new Error(`Unknown agent kind: ${kind}`);
}

async function runEpisode(seed, policyKind) {
  let state = newGame({ seed, players: PLAYERS, turnLimit: TURN_LIMIT });
  const agents = [makeAgent(policyKind), makeAgent('opp')];
  const actions = [];
  let p0Actions = 0;
  let p1Actions = 0;
  let rejectedCount = 0;
  let cappedTurns = 0;
  let turnKey = '';
  let actionsInTurn = 0;
  let guard = 0;

  while (!state.over && guard++ < 5000) {
    const player = state.current;
    const key = `${state.turn}:${player}`;
    if (key !== turnKey) {
      turnKey = key;
      actionsInTurn = 0;
    }
    const legal = legalActions(state, player);
    let chosen;
    if (actionsInTurn >= MAX_ACTIONS_PER_TURN - 1 || legal.length <= 1) {
      chosen = { type: 'end_turn' };
      if (actionsInTurn >= MAX_ACTIONS_PER_TURN - 1) cappedTurns++;
    } else {
      const decision = await agents[player].choose(observe(state, player), legal);
      chosen = decision?.action ?? { type: 'end_turn' };
    }

    const res = step(state, player, [chosen]);
    if (res.rejected.length > 0) {
      rejectedCount += res.rejected.length;
      const fallback = { type: 'end_turn' };
      const fbRes = step(state, player, [fallback]);
      state = fbRes.state;
      actions.push({ i: actions.length, turn: state.turn, player, action: fallback, fallback_from_illegal: true });
      actionsInTurn = 0;
    } else {
      const turnBefore = state.turn;
      state = res.state;
      actions.push({ i: actions.length, turn: turnBefore, player, action: chosen });
      actionsInTurn = chosen.type === 'end_turn' ? 0 : actionsInTurn + 1;
    }
    if (player === 0) p0Actions++;
    else p1Actions++;
  }

  const s0 = scoreOf(state, 0);
  const s1 = scoreOf(state, 1);
  const scoreDiff = s0 - s1;
  const winBonus = state.winner === 0 ? 1000 : state.winner === null ? 0 : -1000;
  const finalScore = winBonus + scoreDiff;
  const stateHash = canonicalStateHash(state);
  const actionsHash = sha256(JSON.stringify(actions));
  const detHash = sha256(JSON.stringify({ stateHash, actionsHash, finalScore, frames: actions.length }));

  const reason = state.over
    ? (state.winner !== null && state.players.filter((p) => p.alive).length === 1 ? 'domination' : 'turn_limit')
    : 'unfinished';

  return {
    state,
    actions,
    finalScore,
    s0,
    s1,
    scoreDiff,
    winBonus,
    winner: state.winner,
    turnsPlayed: Math.min(state.turn, state.turnLimit),
    reason,
    p0Actions,
    p1Actions,
    rejectedCount,
    cappedTurns,
    stateHash,
    actionsHash,
    detHash,
  };
}

function replayVerify(seed, actions, expectedStateHash) {
  let state = newGame({ seed, players: PLAYERS, turnLimit: TURN_LIMIT });
  for (let i = 0; i < actions.length; i++) {
    const stepRec = actions[i];
    if (stepRec.player !== state.current) {
      throw new Error(`Replay mismatch at i=${i}: expected player ${state.current}, got ${stepRec.player}`);
    }
    const res = step(state, stepRec.player, [stepRec.action]);
    if (res.rejected.length > 0) {
      throw new Error(`Replay rejected action at i=${i}: ${JSON.stringify(res.rejected)}`);
    }
    state = res.state;
  }
  const actualHash = canonicalStateHash(state);
  if (actualHash !== expectedStateHash) {
    throw new Error(`Replay state hash mismatch: expected ${expectedStateHash}, got ${actualHash}`);
  }
  return actualHash;
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: UPSTREAM_COMMIT,
  license: LICENSE,
  node_version: process.version,
  players: PLAYERS,
  turn_limit: TURN_LIMIT,
  opponent_policy: 'greedy-normal',
  runs: [],
};

for (const seed of SEEDS) {
  for (const policyKind of ['baseline', 'tas']) {
    const t0 = performance.now();
    const run1 = await runEpisode(seed, policyKind);
    const run2 = await runEpisode(seed, policyKind);
    const elapsedMs = Math.round(performance.now() - t0);

    const exactMatch =
      run1.detHash === run2.detHash &&
      run1.actionsHash === run2.actionsHash &&
      run1.stateHash === run2.stateHash &&
      run1.finalScore === run2.finalScore &&
      run1.actions.length === run2.actions.length;

    if (!exactMatch) {
      throw new Error(`Non-determinism detected for seed=${seed} policy=${policyKind}`);
    }

    replayVerify(seed, run1.actions, run1.stateHash);

    const levelId = `s${seed}_${policyKind}`;
    const agentId = policyKind === 'baseline' ? 'baseline_rule' : 'tas_rollout_search_w6_d5';
    const fileName = `${GAME_ID}_s${seed}_${policyKind}.json`;
    const filePath = path.join(outDir, fileName);

    const payload = {
      schema_version: '1.0',
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT,
      level_id: levelId,
      rng_seed: seed,
      tick_rate_hz: 0,
      actions: run1.actions,
      final_score: run1.finalScore,
      frames_or_moves: run1.actions.length,
      metric_label: 'win_bonus_plus_score_diff (win=+1000, draw=0, loss=-1000, +score_diff)',
      higher_is_better: true,
      determinism_hash: run1.detHash,
      agent_id: agentId,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: `hexfolk 2P turnLimit=${TURN_LIMIT} seed=${seed} (${policyKind}) vs fixed upstream greedy-normal opponent. Double-run & action-replay verified on pro5kvrdma2.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: LICENSE,
        policy: policyKind,
        seat: 0,
        opponent_policy: 'greedy-normal',
        winner: run1.winner,
        solved: run1.winner === 0,
        termination_reason: run1.reason,
        turns_played: run1.turnsPlayed,
        turn_limit: TURN_LIMIT,
        p0_score: run1.s0,
        p1_score: run1.s1,
        score_diff: run1.scoreDiff,
        win_bonus: run1.winBonus,
        p0_actions: run1.p0Actions,
        p1_actions: run1.p1Actions,
        rejected_actions: run1.rejectedCount,
        capped_turns: run1.cappedTurns,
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
      winner: run1.winner,
      solved: run1.winner === 0,
      reason: run1.reason,
      turns_played: run1.turnsPlayed,
      p0_score: run1.s0,
      p1_score: run1.s1,
      score_diff: run1.scoreDiff,
      final_score: run1.finalScore,
      frames_or_moves: run1.actions.length,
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
