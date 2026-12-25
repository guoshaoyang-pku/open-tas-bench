import crypto from "node:crypto";
import { createGame, FIXED_DT } from "./core/sim/index.mjs";
import { DIFFICULTIES, MAPS } from "./core/data/index.mjs";
import { COMMIT_SHA, GAME_ID, MAX_TICKS, TICK_RATE_HZ } from "./levels.mjs";

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function roundNum(x, digits = 6) {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}

export function computeScore({ cleared, leaks, lives, cash, ticks, earlyBonusTotal, waveReached }) {
  return (
    (cleared ? 100000 : 0) +
    (cleared && leaks === 0 ? 50000 : 0) +
    lives * 5000 +
    Math.round(cash) +
    (cleared ? Math.max(0, 60000 - ticks) : 0) +
    Math.round(earlyBonusTotal) * 2 +
    (cleared ? 0 : waveReached * 2000)
  );
}

/**
 * Pure deterministic replay of recorded command actions against src/sim/.
 * Each action entry is { t: number, cmd: Command }.
 */
export function replayActions(level, actions, maxTicks = MAX_TICKS) {
  const game = createGame({
    mapId: level.mapId,
    difficultyId: level.difficultyId,
  });
  const startLives = DIFFICULTIES[level.difficultyId].lives;

  // Group by tick preserving order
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
  let kills = 0;
  let leaks = 0;
  let leakLives = 0;
  let earlyBonusTotal = 0;
  let towersBuilt = 0;
  let upgradesDone = 0;
  let powersUsed = 0;
  let wavesCalled = 0;
  let totalDamage = 0;
  let rejected = 0;

  const drain = () => {
    const evs = game.drainEvents();
    for (const ev of evs) {
      if (ev.type === "death") kills++;
      else if (ev.type === "leak") {
        leaks++;
        leakLives += ev.lives;
      } else if (ev.type === "waveStart") {
        earlyBonusTotal += ev.earlyBonus;
      } else if (ev.type === "hit") {
        totalDamage += ev.damage + ev.shield;
      }
    }
  };

  while (game.state.status === "playing" && ticks < maxTicks) {
    const cmds = byTick.get(ticks);
    if (cmds) {
      for (const cmd of cmds) {
        const res = game.dispatch(cmd);
        if (res.ok) {
          if (cmd.type === "build") towersBuilt++;
          else if (cmd.type === "upgrade") upgradesDone++;
          else if (cmd.type === "usePower") powersUsed++;
          else if (cmd.type === "callWave") wavesCalled++;
        } else {
          rejected++;
        }
      }
      drain();
    }
    game.step();
    drain();
    ticks++;
  }

  const s = game.state;
  const cleared = s.status === "victory";
  const waveReached = Math.max(0, s.waveIndex + 1);
  const score = computeScore({
    cleared,
    leaks,
    lives: s.lives,
    cash: s.cash,
    ticks,
    earlyBonusTotal,
    waveReached,
  });

  const canonicalState = {
    mapId: s.mapId,
    difficultyId: s.difficultyId,
    status: s.status,
    ticks,
    time: roundNum(s.time, 6),
    cash: roundNum(s.cash, 4),
    lives: s.lives,
    startLives,
    waveIndex: s.waveIndex,
    waveCount: s.waveCount,
    kills,
    leaks,
    leakLives,
    earlyBonusTotal: roundNum(earlyBonusTotal, 4),
    totalDamage: roundNum(totalDamage, 2),
    towersBuilt,
    upgradesDone,
    powersUsed,
    wavesCalled,
    rejected,
    towers: s.towers.map((t) => ({
      id: t.id,
      defId: t.defId,
      col: t.col,
      row: t.row,
      level: t.level,
      targeting: t.targeting,
      kills: t.kills,
      totalDamage: roundNum(t.totalDamage, 2),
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
  const map = MAPS[level.mapId];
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
      "Composite score: cleared(+100k) + zero_leaks(+50k) + lives*5k + cash + max(0,60000-ticks) + early_bonus*2",
    higher_is_better: true,
    determinism_hash: verified.determinism_hash,
    actions_sha256: verified.actions_sha256,
    agent_id,
    verified_at: new Date().toISOString(),
    verified_double_run: verified.verified_double_run,
    notes,
    extra: {
      repo_url: "https://github.com/petsto/towerclaudefence",
      license: "MIT",
      map_id: level.mapId,
      map_size: `${map.cols}x${map.rows}`,
      paths: map.paths.length,
      difficulty_id: level.difficultyId,
      fixed_dt: FIXED_DT,
      rng_calls: 0,
      cleared: verified.cleared,
      status: st.status,
      wave_reached: Math.max(0, st.waveIndex + 1),
      wave_count: st.waveCount,
      lives: st.lives,
      start_lives: st.startLives,
      leaks: st.leaks,
      leak_lives: st.leakLives,
      cash: st.cash,
      sim_seconds: st.time,
      kills: st.kills,
      total_damage: st.totalDamage,
      early_call_bonus_total: st.earlyBonusTotal,
      towers_built: st.towersBuilt,
      towers_final: st.towers.length,
      upgrades_done: st.upgradesDone,
      powers_used: st.powersUsed,
      waves_called: st.wavesCalled,
      action_count: actions.length,
      rejected_commands: st.rejected,
      ...extra,
    },
  };
}
