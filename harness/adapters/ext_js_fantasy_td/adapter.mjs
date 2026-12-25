import crypto from "node:crypto";
import { Game } from "./core/game.mjs";
import { COLS, ROWS, STARTING_GOLD, STARTING_LIVES, STEP, TOTAL_WAVES, TOWER_KEYS } from "./core/config.mjs";
import { COMMIT_SHA, GAME_ID, LICENSE, MAX_TICKS, REPO_SLUG, TICK_RATE_HZ } from "./levels.mjs";

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function roundNum(x, digits = 6) {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}

export function computeScore({ cleared, leaks, lives, kills, gold, ticks, waveReached }) {
  return (
    (cleared ? 100000 : 0) +
    (cleared && leaks === 0 ? 50000 : 0) +
    lives * 5000 +
    kills * 100 +
    Math.round(gold) +
    (cleared ? Math.max(0, MAX_TICKS - ticks) * 10 : 0) +
    (cleared ? 0 : waveReached * 2000)
  );
}

/**
 * Pure deterministic replay of recorded command actions against upstream src/core/game.ts.
 * Each action entry is { t: number, cmd: { type: "place", kind, col, row } | { type: "startWave" } }.
 */
export function replayActions(level, actions, maxTicks = MAX_TICKS) {
  const game = new Game(level.rng_seed);
  game.autoplay = false;

  const byTick = new Map();
  for (const a of actions) {
    let list = byTick.get(a.t);
    if (!list) {
      list = [];
      byTick.set(a.t, list);
    }
    list.push(a.cmd);
  }

  let ticks = 0;
  let towersBuilt = 0;
  let wavesStarted = 0;
  let rejected = 0;
  let towersLost = 0;

  // Hook destroyTower to count towers destroyed accurately
  const origDestroy = game.destroyTower.bind(game);
  game.destroyTower = (t) => {
    if (t.alive) towersLost++;
    origDestroy(t);
  };

  while (game.state !== "victory" && game.state !== "gameover" && ticks < maxTicks) {
    const cmds = byTick.get(ticks);
    if (cmds) {
      for (const cmd of cmds) {
        if (cmd.type === "place") {
          game.select(cmd.kind);
          if (game.tryPlace(cmd.col, cmd.row, cmd.kind)) {
            towersBuilt++;
          } else {
            rejected++;
          }
        } else if (cmd.type === "startWave") {
          const prevWave = game.wave;
          game.startNextWave();
          if (game.wave > prevWave) wavesStarted++;
          else rejected++;
        } else {
          rejected++;
        }
      }
    }
    game.update(STEP);
    if (game.sounds.length) game.sounds.length = 0;
    ticks++;
  }

  const cleared = game.state === "victory";
  const leaks = STARTING_LIVES - game.lives;
  const waveReached = game.wave;
  const score = computeScore({
    cleared,
    leaks,
    lives: game.lives,
    kills: game.score,
    gold: game.gold,
    ticks,
    waveReached,
  });

  const killsByKind = {};
  for (const k of TOWER_KEYS) killsByKind[k] = game.killsByKind[k];

  const canonicalState = {
    level_id: level.level_id,
    rng_seed: level.rng_seed,
    status: game.state,
    ticks,
    time_s: roundNum(game.t, 6),
    wave_reached: waveReached,
    total_waves: TOTAL_WAVES,
    lives: game.lives,
    start_lives: STARTING_LIVES,
    leaks,
    kills: game.score,
    gold: game.gold,
    start_gold: STARTING_GOLD,
    towers_built: towersBuilt,
    towers_surviving: game.towers.length,
    towers_lost: towersLost,
    airships_bought: game.airshipsBought,
    airships_surviving: game.airships.length,
    waves_started: wavesStarted,
    rejected,
    kills_by_kind: killsByKind,
    towers: game.towers.map((t) => ({
      kind: t.kind,
      col: t.col,
      row: t.row,
      flying: Boolean(t.flying),
      kills: t.kills,
    })),
  };

  return {
    cleared,
    score,
    ticks,
    canonicalState,
    determinism_hash: sha256Hex(JSON.stringify(canonicalState)),
    actions_sha256: sha256Hex(JSON.stringify(actions)),
  };
}

export function verifyDoubleRun(level, actions) {
  const r1 = replayActions(level, actions);
  const r2 = replayActions(level, actions);
  const verified =
    r1.determinism_hash === r2.determinism_hash &&
    r1.actions_sha256 === r2.actions_sha256;
  if (!verified) {
    throw new Error(
      `Determinism check FAILED for ${level.level_id}: ${r1.determinism_hash} vs ${r2.determinism_hash}`
    );
  }
  return { ...r1, verified_double_run: true };
}

export function buildReplayJson({ level, agent_id, actions, verified, notes, extra = {} }) {
  const st = verified.canonicalState;
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: level.level_id,
    rng_seed: level.rng_seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: verified.score,
    frames_or_moves: verified.ticks,
    metric_label:
      "Composite score: cleared(+100k) + zero_leaks(+50k) + lives*5k + kills*100 + gold + max(0,36000-ticks)*10",
    higher_is_better: true,
    determinism_hash: verified.determinism_hash,
    actions_sha256: verified.actions_sha256,
    agent_id,
    verified_at: new Date().toISOString(),
    verified_double_run: verified.verified_double_run,
    notes,
    extra: {
      repo_slug: REPO_SLUG,
      license: LICENSE,
      map_size: `${COLS}x${ROWS}`,
      total_waves: TOTAL_WAVES,
      step_dt: STEP,
      rng_type: "sfc32 (splitmix32 seeded)",
      cleared: verified.cleared,
      status: st.status,
      wave_reached: st.wave_reached,
      lives: st.lives,
      start_lives: st.start_lives,
      leaks: st.leaks,
      kills: st.kills,
      gold: st.gold,
      ticks: st.ticks,
      time_s: st.time_s,
      towers_built: st.towers_built,
      towers_surviving: st.towers_surviving,
      towers_lost: st.towers_lost,
      airships_bought: st.airships_bought,
      airships_surviving: st.airships_surviving,
      waves_started: st.waves_started,
      rejected_actions: st.rejected,
      kills_by_kind: st.kills_by_kind,
      ...extra,
    },
  };
}
