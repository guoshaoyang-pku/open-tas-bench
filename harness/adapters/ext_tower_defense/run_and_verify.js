"use strict";

const fs = require("fs");
const path = require("path");
const adapter = require("./adapter");

const ROOT_DIR = path.resolve(__dirname, "../../..");
const RUNS_DIR = path.join(ROOT_DIR, "submissions", "runs");
const TARGET_WAVE = Number(process.env.TARGET_WAVE || 120);
const MAX_FRAMES_PER_WAVE = 20000;
const MAX_TOTAL_FRAMES = 700000;

function runAgent(agentId, targetWave, options = {}) {
  const env = adapter.createEnv(options);
  const rankedTiles = adapter.getBuildableTilesByCoverage();
  let tileIdx = 0;
  let firstLeakWave = null;

  function maybeBuildTowers() {
    if (agentId !== "scripted_tower_greedy") return;
    while (tileIdx < rankedTiles.length) {
      const hud = adapter.getHud(env);
      if (hud.isOver || hud.money < adapter.TOWER_COST) break;
      const tile = rankedTiles[tileIdx];
      tileIdx += 1;
      adapter.clickCanvasTile(env, tile.c, tile.r);
    }
  }

  while (env.frames < MAX_TOTAL_FRAMES) {
    const hud = adapter.getHud(env);
    if (hud.isOver) break;
    if (env.wavesCleared >= targetWave) break;

    if (hud.wave === 0 || hud.isWaveCleared) {
      maybeBuildTowers();
      adapter.clickStart(env);
    }

    let waveFrames = 0;
    while (waveFrames < MAX_FRAMES_PER_WAVE && env.frames < MAX_TOTAL_FRAMES) {
      adapter.stepFrames(env, 1);
      waveFrames += 1;
      const h = adapter.getHud(env);
      if (firstLeakWave === null && h.lives < 20) {
        firstLeakWave = h.wave;
      }
      if (h.isOver || h.isWaveCleared) break;
    }
  }

  // Coalesce consecutive WAIT tokens for compact canonical replay JSON
  const compactActions = [];
  for (const tok of env.actions) {
    if (tok.startsWith("WAIT:")) {
      const n = Number(tok.slice(5));
      if (
        compactActions.length > 0 &&
        compactActions[compactActions.length - 1].startsWith("WAIT:")
      ) {
        const prev = Number(compactActions[compactActions.length - 1].slice(5));
        compactActions[compactActions.length - 1] = `WAIT:${prev + n}`;
      } else {
        compactActions.push(`WAIT:${n}`);
      }
    } else {
      compactActions.push(tok);
    }
  }

  const state = adapter.getCanonicalState(env, targetWave);
  const determinismHash = adapter.computeDeterminismHash(state);
  return { state, determinismHash, actions: compactActions, firstLeakWave };
}

function verifyAndSave(agentId, outName, targetWave, notes) {
  const run1 = runAgent(agentId, targetWave);
  // Double-run strictly from the recorded action trace in a fresh Node VM
  const replayEnv = adapter.replayActions(run1.actions);
  const replayState = adapter.getCanonicalState(replayEnv, targetWave);
  const replayHash = adapter.computeDeterminismHash(replayState);

  if (run1.determinismHash !== replayHash) {
    throw new Error(
      `Determinism mismatch for ${agentId}: run1=${run1.determinismHash} replay=${replayHash}`,
    );
  }

  // Second fresh live execution to confirm policy determinism
  const run2 = runAgent(agentId, targetWave);
  if (run1.determinismHash !== run2.determinismHash) {
    throw new Error(
      `Live double-run mismatch for ${agentId}: run1=${run1.determinismHash} run2=${run2.determinismHash}`,
    );
  }

  const s = run1.state;
  const replayDoc = {
    schema_version: "1.0",
    game_id: "ext_tower_defense",
    commit_sha: adapter.COMMIT_SHA,
    level_id: `wave_${targetWave}_clear_lives_gt_0`,
    rng_seed: 0,
    tick_rate_hz: adapter.TICK_RATE_HZ,
    actions: run1.actions,
    final_score: s.waves_cleared,
    frames_or_moves: s.frames,
    metric_label: "waves_cleared",
    higher_is_better: true,
    determinism_hash: run1.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      upstream_repo: adapter.UPSTREAM_REPO,
      upstream_url: adapter.UPSTREAM_URL,
      license: adapter.UPSTREAM_LICENSE,
      target_wave: targetWave,
      solved: s.solved,
      wave_reached: s.wave_reached,
      waves_cleared: s.waves_cleared,
      first_leak_wave: run1.firstLeakWave,
      lives_left: s.lives,
      money_left: s.money,
      towers_built: s.towers_built,
      over: s.over,
      message: s.message,
      active_enemies_at_end: s.active_enemies,
      action_count: run1.actions.length,
    },
  };

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const outPath = path.join(RUNS_DIR, outName);
  fs.writeFileSync(outPath, JSON.stringify(replayDoc, null, 2) + "\n", "utf8");
  console.log(
    JSON.stringify(
      {
        agent: agentId,
        file: path.relative(ROOT_DIR, outPath),
        solved: s.solved,
        wave_reached: s.wave_reached,
        waves_cleared: s.waves_cleared,
        first_leak_wave: run1.firstLeakWave,
        lives: s.lives,
        money: s.money,
        towers_built: s.towers_built,
        frames: s.frames,
        actions: run1.actions.length,
        hash: run1.determinismHash,
      },
      null,
      2,
    ),
  );
  return replayDoc;
}

function main() {
  verifyAndSave(
    "baseline_noop",
    "ext_tower_defense_baseline_noop.json",
    TARGET_WAVE,
    `No-op baseline (0 towers) against strict hard target: clear ${TARGET_WAVE} waves with lives > 0.`,
  );
  verifyAndSave(
    "scripted_tower_greedy",
    "ext_tower_defense_scripted_greedy.json",
    TARGET_WAVE,
    `Lightweight greedy path-coverage tower placement strategy against strict hard target: clear ${TARGET_WAVE} waves with lives > 0.`,
  );
}

main();
