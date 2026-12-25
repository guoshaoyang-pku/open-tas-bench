import crypto from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { EventBus } = require("./core/core/engine/events.js");
const { GameEngine } = require("./core/core/engine/GameEngine.js");
const { GameSession } = require("./core/core/game/GameSession.js");
const { InputState } = require("./core/core/input/InputState.js");
const { TICK_MS } = require("./core/core/constants.js");
const { getLevelCount, getLevelData, getLevelName } = require("./core/levels/index.js");

export const GAME_ID = "ext_js_supaplex";
export const COMMIT_SHA = "d8ddeb630ecc";
export const TICK_RATE_HZ = Math.round(1000 / TICK_MS); // 20 Hz (TICK_MS = 50)
export const ACTION_MAP = {
  U: "UP",
  D: "DOWN",
  L: "LEFT",
  R: "RIGHT",
  N: null,
};

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function hashActions(actions) {
  return sha256Hex(JSON.stringify(actions));
}

export function slugifyLevel(index) {
  const name = getLevelName(index).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return `level_${String(index + 1).padStart(2, "0")}_${name}`;
}

export function listLevels() {
  const count = getLevelCount();
  const out = [];
  for (let i = 0; i < count; i++) {
    const data = getLevelData(i);
    out.push({
      index: i,
      level_id: slugifyLevel(i),
      name: getLevelName(i),
      width: data.width,
      height: data.height,
      infotrons: data.infotronCount,
      portals: data.portalPairs.length,
    });
  }
  return out;
}

export function createRunner(levelIndex) {
  const level = getLevelData(levelIndex);
  const bus = new EventBus();
  const input = new InputState();
  const engine = new GameEngine(level, bus, input);
  const session = new GameSession();

  const metrics = {
    level_index: levelIndex,
    level_id: slugifyLevel(levelIndex),
    level_name: getLevelName(levelIndex),
    infotrons_total: level.infotronCount,
    infotrons_collected: 0,
    electrons_deposited: 0,
    deaths: 0,
    base_opened: false,
    level_cleared: false,
    game_over: false,
  };

  bus.on((ev) => {
    if (ev.type === "infotronCollected") {
      metrics.infotrons_collected += 1;
      session.addInfotron();
    } else if (ev.type === "electronDeposited") {
      metrics.electrons_deposited += 1;
      session.addElectron();
    } else if (ev.type === "baseOpened") {
      metrics.base_opened = true;
    } else if (ev.type === "murphyDied") {
      metrics.deaths += 1;
      const over = session.loseLife();
      if (over) metrics.game_over = true;
    } else if (ev.type === "levelComplete") {
      metrics.level_cleared = true;
      session.addLevelComplete();
    }
  });

  return { level, bus, input, engine, session, metrics };
}

export function stepRunner(runner, action) {
  if (!(action in ACTION_MAP)) {
    throw new Error(`Invalid action: ${String(action)}`);
  }
  const dir = ACTION_MAP[action];
  runner.input.clear();
  if (dir !== null) {
    runner.input.press(dir);
  }
  runner.engine.step();
}

export function snapshotDigest(runner) {
  const snap = runner.engine.buildSnapshot();
  const tilesHash = sha256Hex(Buffer.from(snap.tiles).toString("hex"));
  return {
    tick: snap.tick,
    murphyPos: snap.murphyPos,
    murphyVisible: snap.murphyVisible,
    zonkPositions: snap.zonkPositions,
    snikSnakPositions: snap.snikSnakPositions,
    explosionPositions: snap.explosionPositions,
    infotronCount: snap.infotronCount,
    terminalFilled: snap.terminalFilled,
    baseOpen: snap.baseOpen,
    tiles_sha256: tilesHash,
  };
}

export function runReplay(levelIndex, actions) {
  const runner = createRunner(levelIndex);
  for (let i = 0; i < actions.length; i++) {
    stepRunner(runner, actions[i]);
    if (runner.metrics.level_cleared || runner.metrics.deaths > 0) {
      break;
    }
  }
  const ticks = runner.engine.tick;
  const actionsUsed = actions.slice(0, ticks);
  const actionsHash = hashActions(actionsUsed);
  const finalSnap = snapshotDigest(runner);
  const score = runner.session.getScore();

  const detPayload = {
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: runner.metrics.level_id,
    tick_rate_hz: TICK_RATE_HZ,
    cleared: runner.metrics.level_cleared,
    deaths: runner.metrics.deaths,
    infotrons_collected: runner.metrics.infotrons_collected,
    electrons_deposited: runner.metrics.electrons_deposited,
    game_score: score,
    ticks,
    final_snapshot: finalSnap,
    actions_sha256: actionsHash,
  };

  return {
    level_index: levelIndex,
    level_id: runner.metrics.level_id,
    level_name: runner.metrics.level_name,
    cleared: runner.metrics.level_cleared,
    deaths: runner.metrics.deaths,
    infotrons_collected: runner.metrics.infotrons_collected,
    infotrons_total: runner.metrics.infotrons_total,
    electrons_deposited: runner.metrics.electrons_deposited,
    game_score: score,
    ticks,
    moves: Math.ceil(ticks / 2),
    actions: actionsUsed,
    actions_sha256: actionsHash,
    determinism_hash: sha256Hex(JSON.stringify(detPayload)),
    final_snapshot: finalSnap,
  };
}

export function verifyDoubleRun(levelIndex, actions) {
  const run1 = runReplay(levelIndex, actions);
  const run2 = runReplay(levelIndex, actions);
  const match =
    run1.determinism_hash === run2.determinism_hash &&
    run1.actions_sha256 === run2.actions_sha256 &&
    run1.ticks === run2.ticks &&
    run1.game_score === run2.game_score &&
    run1.cleared === run2.cleared &&
    run1.deaths === run2.deaths;
  return { match, run1, run2 };
}

export function buildReplayJson(result, agentId, verifiedDoubleRun, notes = "") {
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: result.level_id,
    rng_seed: 0,
    tick_rate_hz: TICK_RATE_HZ,
    actions: result.actions,
    final_score: result.ticks,
    frames_or_moves: result.ticks,
    metric_label: "ticks_to_clear",
    higher_is_better: false,
    determinism_hash: result.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes,
    extra: {
      level_index: result.level_index,
      level_name: result.level_name,
      level_cleared: result.cleared,
      infotrons_collected: result.infotrons_collected,
      infotrons_total: result.infotrons_total,
      electrons_deposited: result.electrons_deposited,
      deaths: result.deaths,
      game_score: result.game_score,
      ticks: result.ticks,
      moves: result.moves,
      actions_sha256: result.actions_sha256,
      final_murphy_pos: result.final_snapshot.murphyPos,
      final_tiles_sha256: result.final_snapshot.tiles_sha256,
    },
  };
}

// CLI mode: node adapter.mjs --list | --replay <file.json>
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  if (args.includes("--list")) {
    console.log(JSON.stringify(listLevels(), null, 2));
  } else if (args[0] === "--replay" && args[1]) {
    const fs = await import("node:fs");
    const doc = JSON.parse(fs.readFileSync(args[1], "utf8"));
    const levelIndex = doc.extra?.level_index ?? 0;
    const { match, run1, run2 } = verifyDoubleRun(levelIndex, doc.actions);
    console.log(
      JSON.stringify(
        {
          file: args[1],
          verified_double_run: match,
          expected_det: doc.determinism_hash,
          actual_det: run1.determinism_hash,
          det_match: doc.determinism_hash === run1.determinism_hash,
          actions_sha256_run1: run1.actions_sha256,
          actions_sha256_run2: run2.actions_sha256,
          cleared: run1.cleared,
          deaths: run1.deaths,
          ticks: run1.ticks,
          game_score: run1.game_score,
        },
        null,
        2,
      ),
    );
    if (!match || doc.determinism_hash !== run1.determinism_hash) {
      process.exit(1);
    }
  } else {
    console.error("Usage: node adapter.mjs --list | --replay <replay.json>");
    process.exit(1);
  }
}
