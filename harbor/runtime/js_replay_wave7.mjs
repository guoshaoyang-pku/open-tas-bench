#!/usr/bin/env node
/**
 * Shared Node.js replay bridge for Wave 7 external JS/TS Harbor v1.0 tasks.
 *
 * Covers 33 newly added zero-temp-dir in-repo JS/TS games across 23 adapter
 * directories without duplicating any game kernels or touching existing files.
 * Reads one JSON request on stdin and writes one JSON result line on stdout.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

function sha256(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s).digest("hex");
}

function assertArray(actions, name, nonEmpty = false) {
  if (!Array.isArray(actions)) {
    throw new Error(`${name}: actions must be an array`);
  }
  if (nonEmpty && actions.length === 0) {
    throw new Error(`${name}: actions must be non-empty`);
  }
}

function assertRegexStrings(actions, re, name) {
  assertArray(actions, name, true);
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (typeof a !== "string" || !re.test(a)) {
      throw new Error(`${name}: invalid action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
}

function assertIntRange(actions, lo, hi, name, nonEmpty = true) {
  assertArray(actions, name, nonEmpty);
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!Number.isInteger(a) || a < lo || a > hi) {
      throw new Error(`${name}: invalid integer action at index ${i}: ${JSON.stringify(a)}`);
    }
  }
}

function assertDicts(actions, requiredKeys, name, nonEmpty = true) {
  assertArray(actions, name, nonEmpty);
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (!a || typeof a !== "object" || Array.isArray(a)) {
      throw new Error(`${name}: action[${i}] must be a JSON object`);
    }
    for (const k of requiredKeys) {
      if (!(k in a)) {
        throw new Error(`${name}: action[${i}] missing required key '${k}'`);
      }
    }
  }
}

async function importAdapter(repoRoot, relPath) {
  const full = path.join(repoRoot, "harness", "adapters", relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing adapter module: ${full}`);
  }
  return import(pathToFileURL(full).href);
}

async function dispatch(req) {
  const { repo_root: repoRoot, adapter, game_id: gameId, level_id: levelId, rng_seed: rngSeed, actions } = req;
  const rp = req.replay_params || {};

  // 1. ext_js_canvas_sidescroller
  if (adapter === "ext_js_canvas_sidescroller") {
    assertRegexStrings(actions, /^[LRJ.N]+$/, adapter);
    const m = await importAdapter(repoRoot, "ext_js_canvas_sidescroller/adapter.mjs");
    const res = m.replayActions(levelId, actions);
    return {
      final_score: Number(res.ticks),
      frames_or_moves: Number(res.ticks),
      determinism_hash: String(res.determinism_hash),
      solved: Boolean(res.cleared ?? (res.status === "won")),
      info: { status: res.status, deaths: res.deaths },
    };
  }

  // 2-3. ext_js_claude_game (fresh_survival, prestige_wave10)
  if (adapter === "ext_js_claude_game") {
    assertDicts(actions, ["frame", "op"], adapter, true);
    const m = await importAdapter(repoRoot, "ext_js_claude_game/core/sim_runner.mjs");
    const scenarioKey = rp.scenario_key || levelId;
    const res = m.runSimulation({ scenarioKey, seed: Number(rngSeed), actionsTape: actions });
    return {
      final_score: Number(res.finalMetricValue),
      frames_or_moves: Number(res.frames),
      determinism_hash: String(res.determinism_hash),
      solved: Boolean(res.solved),
      info: { endReason: res.endReason, waveReached: res.waveReached },
    };
  }

  // 4. ext_js_dead_signal_zombies
  if (adapter === "ext_js_dead_signal_zombies") {
    assertArray(actions, adapter, true);
    for (let i = 0; i < actions.length; i++) {
      const a = actions[i];
      if (!Array.isArray(a) || a.length !== 3 || !a.every((x) => Number.isInteger(x))) {
        throw new Error(`${adapter}: action[${i}] must be [mask, dx, dy] int triple`);
      }
    }
    const m = await importAdapter(repoRoot, "ext_js_dead_signal_zombies/adapter_v5.mjs");
    const res = m.replayActions(Number(rngSeed), actions);
    return {
      final_score: Number(res.score),
      frames_or_moves: Number(res.summary.ticks ?? actions.length),
      determinism_hash: String(res.determinism_hash),
      solved: res.summary.outcome === "victory",
      info: { outcome: res.summary.outcome, kills: res.summary.kills },
    };
  }

  // 5. ext_js_epica_cartas
  if (adapter === "ext_js_epica_cartas") {
    assertDicts(actions, ["step", "turn", "actor", "phase", "action"], adapter, true);
    const { crearCombate, ejecutar } = await importAdapter(repoRoot, "ext_js_epica_cartas/engine/combate.js");
    const { SCENARIOS } = await importAdapter(repoRoot, "ext_js_epica_cartas/scenarios.mjs");
    const sc = SCENARIOS.find((s) => s.id === levelId);
    if (!sc) throw new Error(`Unknown ext_js_epica_cartas scenario: ${levelId}`);
    const m = crearCombate(sc.encuentro, Number(rngSeed), sc.apertura);
    for (let i = 0; i < actions.length; i++) {
      const entry = actions[i];
      if (!entry.action || typeof entry.action !== "object" || typeof entry.action.tipo !== "string") {
        throw new Error(`${adapter}: invalid action entry at index ${i}`);
      }
      ejecutar(m, entry.action);
    }
    const bandoSummary = (b) => ({
      pv: b.pv,
      máximo: b.máximo,
      éter: b.éter,
      límite: b.límite,
      aumentoLímite: b.aumentoLímite ?? 0,
      fatiga: b.fatiga,
      mano: b.mano.map((id) => ({ id, card: m.cartas[id].id })),
      mazo_len: b.mazo.length,
      descarte_len: b.descarte.length,
      agotadas_len: b.agotadas?.length ?? 0,
      fila: b.fila.map((c) =>
        c
          ? {
              id: c.id,
              card: m.cartas[c.id].id,
              res: c.res,
              escudo: c.escudo,
              veneno: c.veneno,
              furia: c.furia,
              temporal: c.temporal,
              oculta: c.oculta,
              usada: c.usada,
              equipos: [...c.equipos],
            }
          : null
      ),
      soporte: b.soporte.map((id) => (id === null ? null : { id, card: m.cartas[id].id })),
      reliquias: b.reliquias.map((id) => m.cartas[id].id),
    });
    const finalState = {
      turno: m.turno,
      activo: m.activo,
      fase: m.fase,
      faseJefe: m.faseJefe ?? -1,
      ganador: m.ganador,
      azar: m.azar,
      bandos: [bandoSummary(m.bandos[0]), bandoSummary(m.bandos[1])],
    };
    const b0 = m.bandos[0];
    const b1 = m.bandos[1];
    const finalScore =
      m.ganador === 0
        ? 1000 + b0.pv * 10 + Math.max(0, 30 - m.turno) * 5
        : Math.max(0, (b1.máximo - b1.pv) * 5 + m.turno * 5);
    const agentId = rp.agent_id || "tas_beam_lookahead_v1";
    const detHash = sha256({
      game_id: "ext_js_epica_cartas",
      level_id: sc.id,
      rng_seed: Number(rngSeed),
      agent_id: agentId,
      winner: m.ganador,
      turn: m.turno,
      frames_or_moves: actions.length,
      final_score: finalScore,
      actions_sha256: sha256(actions),
      state_sha256: sha256(finalState),
    });
    return {
      final_score: Number(finalScore),
      frames_or_moves: actions.length,
      determinism_hash: detHash,
      solved: m.ganador === 0,
      info: { winner: m.ganador, turn: m.turno },
    };
  }

  // 6. ext_js_grimsheet
  if (adapter === "ext_js_grimsheet") {
    assertRegexStrings(actions, /^[0-9a-z-]+:(MOVE|EDIT|WAIT|RESTART|USE)(?::.*)?$/, adapter);
    const m = await importAdapter(repoRoot, "ext_js_grimsheet/adapter.mjs");
    const res = m.replayCampaign(actions, Number(rngSeed));
    return {
      final_score: Number(res.final_score ?? res.score),
      frames_or_moves: Number(res.frames_or_moves ?? actions.length),
      determinism_hash: String(res.determinism_hash),
      solved: Boolean(res.cleared ?? res.clears === 6),
      info: { clears: res.clears },
    };
  }

  // 7-9. ext_js_hayao_js (lumen, small_flame, sokoban)
  if (adapter === "ext_js_hayao_js") {
    const sub = rp.subgame;
    const m = await importAdapter(repoRoot, "ext_js_hayao_js/adapter.mjs");
    if (sub === "lumen") {
      assertIntRange(actions, 0, 35, adapter, true);
      const res = m.replayLumen(Number(rngSeed), actions);
      return {
        final_score: Number(res.final_score ?? res.score),
        frames_or_moves: Number(res.frames_or_moves ?? actions.length),
        determinism_hash: String(res.determinism_hash),
        solved: Boolean(res.solved ?? res.cleared ?? (Number(res.final_score ?? res.score) > 0)),
        info: { subgame: sub },
      };
    }
    if (sub === "small_flame") {
      assertIntRange(actions, 0, 63, adapter, true);
      const res = m.replaySmallFlame(Number(rngSeed), actions);
      return {
        final_score: Number(res.final_score ?? res.score),
        frames_or_moves: Number(res.frames_or_moves ?? res.ticks ?? actions.length),
        determinism_hash: String(res.determinism_hash),
        solved: Boolean(res.won ?? res.solved ?? res.cleared ?? (Number(res.final_score ?? res.score) > 0)),
        info: { subgame: sub },
      };
    }
    if (sub === "sokoban") {
      assertIntRange(actions, 0, 3, adapter, true);
      const res = m.replaySokoban(Number(rngSeed), actions);
      return {
        final_score: Number(res.final_score ?? res.score),
        frames_or_moves: Number(res.frames_or_moves ?? actions.length),
        determinism_hash: String(res.determinism_hash),
        solved: Boolean(res.solved ?? res.all_cleared ?? (Number(res.final_score ?? res.score) > 0)),
        info: { subgame: sub },
      };
    }
    throw new Error(`Unknown ext_js_hayao_js subgame: ${sub}`);
  }

  // 10-12. ext_js_iioengine (platformer, racer, scrollshooter)
  if (adapter === "ext_js_iioengine") {
    const sub = rp.subgame;
    assertIntRange(actions, 0, 63, adapter, true);
    const m = await importAdapter(repoRoot, "ext_js_iioengine/adapter.mjs");
    let res;
    if (sub === "platformer") res = m.replayPlatformer(Number(rngSeed), actions);
    else if (sub === "racer") res = m.replayRacer(Number(rngSeed), actions);
    else if (sub === "scrollshooter") res = m.replayScrollShooter(Number(rngSeed), actions);
    else throw new Error(`Unknown ext_js_iioengine subgame: ${sub}`);
    return {
      final_score: Number(res.final_score ?? res.score),
      frames_or_moves: Number(res.frames_or_moves ?? res.ticks ?? actions.length),
      determinism_hash: String(res.determinism_hash),
      solved: Boolean(res.won ?? res.cleared ?? res.finished ?? (Number(res.final_score ?? res.score) > 0)),
      info: { subgame: sub },
    };
  }

  // 13. ext_js_koala_tower
  if (adapter === "ext_js_koala_tower") {
    assertDicts(actions, ["t", "cmd"], adapter, true);
    const m = await importAdapter(repoRoot, "ext_js_koala_tower/adapter.mjs");
    const res = m.replayActions(Number(rngSeed), actions);
    return {
      final_score: Number(res.snap.final_score),
      frames_or_moves: Number(res.snap.ticks),
      determinism_hash: String(res.determinism_hash),
      solved: true,
      info: { waves: res.snap.waves_cleared },
    };
  }

  // 14. ext_js_ludus (sokoban, fifteen, lights_out)
  if (adapter === "ext_js_ludus") {
    const sub = rp.subgame;
    const agentId = rp.agent_id;
    let st;
    let solved = false;
    let canon;
    if (sub === "sokoban") {
      assertRegexStrings(actions, /^(up|down|left|right)$/, adapter);
      const skLevels = await importAdapter(repoRoot, "ext_js_ludus/engine/sokoban/levels.mjs");
      const skUtils = await importAdapter(repoRoot, "ext_js_ludus/engine/sokoban/solver-utils.mjs");
      st = structuredClone(skLevels.getLevel(Number(rp.level_index)));
      for (const a of actions) {
        const legal = skUtils.legalMoves(st);
        const mv = legal.find((x) => x.direction === a);
        if (!mv) throw new Error(`${adapter} sokoban: illegal move '${a}'`);
        st = skUtils.applyMove(st, mv);
      }
      solved = Boolean(skUtils.isSolved(st));
      canon = { player: st.player, boxes: st.boxes };
    } else if (sub === "fifteen") {
      assertRegexStrings(actions, /^tile:\d+@\d+->\d+$/, adapter);
      const fGen = await importAdapter(repoRoot, "ext_js_ludus/engine/fifteen/generator.mjs");
      const fRules = await importAdapter(repoRoot, "ext_js_ludus/engine/fifteen/rules.mjs");
      st = structuredClone(
        fGen.generateFifteenLevel({
          seed: Number(rngSeed),
          difficultyRange: rp.difficulty_range,
          gameParams: { scrambleDepth: Number(rp.scramble_depth) },
        }).initialState
      );
      for (const a of actions) {
        const match = /^tile:(\d+)@(\d+)->(\d+)$/.exec(a);
        const tileVal = Number(match[1]);
        const tileIdx = Number(match[2]);
        const emptyIdx = Number(match[3]);
        if (fRules.findEmpty(st.grid) !== emptyIdx || st.grid[tileIdx] !== tileVal) {
          throw new Error(`${adapter} fifteen: illegal move '${a}'`);
        }
        st = fRules.applyMove(st, { tileIndex: tileIdx });
      }
      solved = Boolean(fRules.isSolved(st));
      canon = { grid: st.grid };
    } else if (sub === "lights_out") {
      assertRegexStrings(actions, /^r\d+c\d+$/, adapter);
      const lGen = await importAdapter(repoRoot, "ext_js_ludus/engine/lights-out/generator.mjs");
      const lRules = await importAdapter(repoRoot, "ext_js_ludus/engine/lights-out/rules.mjs");
      st = structuredClone(
        lGen.generateLightsOutLevel({
          seed: Number(rngSeed),
          difficultyRange: rp.difficulty_range,
          gameParams: { gridSize: Number(rp.grid_size || 5) },
        }).initialState
      );
      for (const a of actions) {
        const match = /^r(\d+)c(\d+)$/.exec(a);
        const row = Number(match[1]);
        const col = Number(match[2]);
        if (row < 0 || row >= st.n || col < 0 || col >= st.n) {
          throw new Error(`${adapter} lights_out: out-of-bounds '${a}'`);
        }
        st = lRules.applyMove(st, { row, col });
      }
      solved = Boolean(lRules.isSolved(st));
      canon = { n: st.n, grid: st.grid };
    } else {
      throw new Error(`Unknown ext_js_ludus subgame: ${sub}`);
    }
    const det = sha256({
      game_id: "ext_js_ludus",
      level_id: levelId,
      rng_seed: Number(rngSeed),
      agent_id: agentId,
      actions,
      final_state: canon,
      frames_or_moves: actions.length,
      solved,
    });
    return {
      final_score: Number(actions.length),
      frames_or_moves: actions.length,
      determinism_hash: det,
      solved,
      info: { subgame: sub },
    };
  }

  // 15. ext_js_narabe
  if (adapter === "ext_js_narabe") {
    assertDicts(actions, ["ply", "player", "move", "key"], adapter, true);
    const { SCENARIOS } = await importAdapter(repoRoot, "ext_js_narabe/scenarios.mjs");
    const sol = await importAdapter(repoRoot, "ext_js_narabe/solver.mjs");
    const narabe = sol.narabe;
    const scenarioId = rp.scenario_id;
    const agentId = rp.agent_id || "tas_id_alphabeta";
    const sc = SCENARIOS.find((s) => s.id === scenarioId);
    if (!sc) throw new Error(`Unknown ext_js_narabe scenario: ${scenarioId}`);
    let state = sol.buildInitialState(sc);
    for (let i = 0; i < actions.length; i++) {
      const entry = actions[i];
      const mv = entry.move;
      if (!mv || typeof mv !== "object") throw new Error(`${adapter}: invalid move at ply ${i + 1}`);
      if (mv.kind === "pass") state = narabe.passTurn(state);
      else if (mv.kind === "place") state = narabe.playMove(state, { row: mv.row, col: mv.col });
      else if (mv.kind === "move") {
        state = narabe.movePiece(
          state,
          { row: mv.fromRow, col: mv.fromCol },
          { row: mv.toRow, col: mv.toCol }
        );
      } else {
        throw new Error(`${adapter}: unknown move kind ${JSON.stringify(mv.kind)}`);
      }
    }
    const plies = actions.length;
    let outcome = "draw";
    if (state.status !== narabe.GAME_STATUS.playing) {
      if (state.winner === sc.agentColor) outcome = "win";
      else if (state.winner !== null) outcome = "loss";
    } else {
      outcome = "draw_cap";
    }
    const solved = outcome === "win";
    const finalScore = outcome === "win" ? 200 - plies : outcome === "loss" ? plies - 200 : 0;
    const det = sha256({
      scenario_id: sc.id,
      agent_id: agentId,
      actions_sha256: sha256(actions),
      state_sha256: sha256({
        variant: sc.variant,
        size: sc.size,
        status: state.status,
        winner: state.winner,
        winBy: state.winBy,
        final_board: state.board,
        plies,
      }),
      final_score: finalScore,
      plies,
      solved,
    });
    return {
      final_score: Number(finalScore),
      frames_or_moves: plies,
      determinism_hash: det,
      solved,
      info: { outcome, variant: sc.variant },
    };
  }

  // 16. ext_js_neon_roads
  if (adapter === "ext_js_neon_roads") {
    assertRegexStrings(actions, /^-?\d+:-?\d+:[01]$/, adapter);
    const m = await importAdapter(repoRoot, "ext_js_neon_roads/adapter.mjs");
    const { road } = m.findRoadById(levelId);
    const res = m.replayActions(road, actions);
    const solved = res.state.phase === "finished";
    return {
      final_score: Number(res.state.steps),
      frames_or_moves: Number(res.state.steps),
      determinism_hash: String(res.determinism_hash),
      solved,
      info: { phase: res.state.phase, deaths: res.state.deaths },
    };
  }

  // 17. ext_js_pixel_forge
  if (adapter === "ext_js_pixel_forge") {
    assertRegexStrings(actions, /^[LRUDAB.N]*$/, adapter);
    const m = await importAdapter(repoRoot, "ext_js_pixel_forge/adapter.mjs");
    const res = m.runLevel(levelId, actions);
    return {
      final_score: Number(res.cleared ? res.cleared_tick : res.ticks),
      frames_or_moves: Number(res.ticks),
      determinism_hash: String(res.determinism_hash),
      solved: Boolean(res.cleared),
      info: { deaths: res.deaths, coins: res.coins },
    };
  }

  // 18. ext_js_pocket_peak
  if (adapter === "ext_js_pocket_peak") {
    assertRegexStrings(actions, /^(?:N|M:-?\d+:[01]:[01])$/, adapter);
    const m = await importAdapter(repoRoot, "ext_js_pocket_peak/adapter.mjs");
    const s = m.runReplay(actions);
    const sum = m.stateSummary(s);
    return {
      final_score: Number(sum.won ? sum.ticks : 999999),
      frames_or_moves: Number(sum.ticks),
      determinism_hash: String(m.computeDeterminismHash(s, actions)),
      solved: Boolean(sum.won),
      info: { mode: s.mode },
    };
  }

  // 19-21. ext_js_quintus2 (artillery, breakout, space_shooter)
  if (adapter === "ext_js_quintus2") {
    const sub = rp.subgame;
    assertIntRange(actions, 0, 63, adapter, true);
    const m = await importAdapter(repoRoot, "ext_js_quintus2/adapter.mjs");
    let res;
    if (sub === "artillery") res = m.replayArtillery(Number(rngSeed), actions);
    else if (sub === "breakout") res = m.replayBreakout(Number(rngSeed), actions);
    else if (sub === "space_shooter") res = m.replaySpaceShooter(Number(rngSeed), actions);
    else throw new Error(`Unknown ext_js_quintus2 subgame: ${sub}`);
    return {
      final_score: Number(res.score ?? res.final_score),
      frames_or_moves: Number(res.ticks ?? res.frames_or_moves ?? actions.length),
      determinism_hash: String(res.determinism_hash),
      solved: true,
      info: { subgame: sub },
    };
  }

  // 22. ext_js_rabbit_hole
  if (adapter === "ext_js_rabbit_hole") {
    assertRegexStrings(actions, /^[LRUDJV.N]+$/, adapter);
    const m = await importAdapter(repoRoot, "ext_js_rabbit_hole/adapter.mjs");
    const env = new m.RabbitHoleEnv(levelId, Number(rngSeed));
    for (let i = 0; i < actions.length; i++) {
      env.step(actions[i]);
      if (env.won) break;
    }
    const sum = env.stateSummary(actions);
    return {
      final_score: Number(env.score()),
      frames_or_moves: Number(env.ticks),
      determinism_hash: String(sum.determinism_hash),
      solved: Boolean(env.won),
      info: { deaths: env.deaths, sources: env.sources },
    };
  }

  // 23. ext_js_raceforge
  if (adapter === "ext_js_raceforge") {
    assertRegexStrings(actions, /^[WSADLRBNC]+$/, adapter);
    const m = await importAdapter(repoRoot, "ext_js_raceforge/adapter.mjs");
    const trackId = rp.track_id || levelId.split("_")[0];
    const carId = rp.car_id || "balanced";
    const res = m.replayActions(trackId, carId, actions);
    return {
      final_score: Number(res.episode.raceTime.toFixed(6)),
      frames_or_moves: Number(res.episode.ticks),
      determinism_hash: String(res.stateHash),
      solved: Boolean(res.episode.progress.finished),
      info: { collisions: res.episode.progress.collisions },
    };
  }

  // 24. ext_js_retro_arcade (tetris)
  if (adapter === "ext_js_retro_arcade") {
    assertRegexStrings(actions, /^\d+:[A-Z]+$/, adapter);
    const m = await importAdapter(repoRoot, "ext_js_retro_arcade/adapter.mjs");
    const frames = Number(rp.frames_or_moves || 1500);
    const res = m.replayTetris({
      game_id: gameId,
      commit_sha: m.SHORT_SHA,
      level_id: levelId,
      rng_seed: Number(rngSeed),
      tick_rate_hz: m.TICK_RATE_HZ,
      frames_or_moves: frames,
      actions,
    });
    return {
      final_score: Number(res.final_score),
      frames_or_moves: frames,
      determinism_hash: String(res.determinism_hash),
      solved: !res.game_over,
      info: { lines: res.lines },
    };
  }

  // 25. ext_js_roadster
  if (adapter === "ext_js_roadster") {
    assertRegexStrings(actions, /^-?\d+:-?\d+:-?\d+:-?\d+$/, adapter);
    const m = await importAdapter(repoRoot, "ext_js_roadster/adapter.mjs");
    const res = m.runSimulation(levelId, actions);
    return {
      final_score: Number(res.finalScore),
      frames_or_moves: Number(res.ticks ?? actions.length),
      determinism_hash: String(res.determinismHash),
      solved: true,
      info: { stats: res.stats || {} },
    };
  }

  // 26. ext_js_space_pinball
  if (adapter === "ext_js_space_pinball") {
    assertRegexStrings(actions, /^[.LRP]+$/, adapter);
    const m = await importAdapter(repoRoot, "ext_js_space_pinball/adapter.mjs");
    const res = m.replayActions(Number(rngSeed), actions);
    return {
      final_score: Number(res.summary.score),
      frames_or_moves: Number(res.summary.ticks),
      determinism_hash: String(res.determinism_hash),
      solved: true,
      info: { balls_lost: res.summary.balls_lost },
    };
  }

  // 27. ext_js_towerclaudefence
  if (adapter === "ext_js_towerclaudefence") {
    assertDicts(actions, ["t", "cmd"], adapter, true);
    const m = await importAdapter(repoRoot, "ext_js_towerclaudefence/adapter.mjs");
    const lv = await importAdapter(repoRoot, "ext_js_towerclaudefence/levels.mjs");
    const level = lv.LEVELS.find((l) => l.level_id === levelId);
    if (!level) throw new Error(`Unknown ext_js_towerclaudefence level: ${levelId}`);
    const res = m.replayActions(level, actions);
    return {
      final_score: Number(res.final_score ?? res.score),
      frames_or_moves: Number(res.ticks ?? res.frames_or_moves ?? actions.length),
      determinism_hash: String(res.determinism_hash),
      solved: Boolean(res.cleared ?? res.victory ?? (Number(res.final_score ?? res.score) > 0)),
      info: { cleared: res.cleared, lives: res.lives },
    };
  }

  // 28. ext_js_unicorn_drift
  if (adapter === "ext_js_unicorn_drift") {
    assertRegexStrings(actions, /^[NWSADLRBHJ]+$/, adapter);
    const m = await importAdapter(repoRoot, "ext_js_unicorn_drift/adapter.mjs");
    const res = m.replayActions(actions);
    return {
      final_score: Number(res.metrics.race_time_sec),
      frames_or_moves: Number(res.executedTicks),
      determinism_hash: String(res.stateHash),
      solved: Boolean(res.metrics.finished),
      info: { crashes: res.metrics.crashes },
    };
  }

  // 29. ext_js_vibez_surf
  if (adapter === "ext_js_vibez_surf") {
    assertRegexStrings(actions, /^[LNR]$/, adapter);
    const m = await importAdapter(repoRoot, "ext_js_vibez_surf/adapter.mjs");
    const sc = m.buildScenario(levelId, Number(rngSeed));
    const res = m.runReplay(sc, actions);
    return {
      final_score: Number(res.final_score ?? res.score),
      frames_or_moves: Number(res.frames_or_moves ?? actions.length),
      determinism_hash: String(res.determinism_hash),
      solved: true,
      info: { track: levelId },
    };
  }

  // 30-32. ext_js_zoliqua_arcade (breakout, pacman, tetris)
  if (adapter === "ext_js_zoliqua_arcade") {
    const sub = rp.subgame;
    const m = await importAdapter(repoRoot, "ext_js_zoliqua_arcade/adapter.mjs");
    let res;
    if (sub === "breakout") {
      assertIntRange(actions, 0, 15, adapter, true);
      res = m.replayBreakout(Number(rngSeed), actions);
    } else if (sub === "pacman") {
      assertIntRange(actions, 0, 4, adapter, true);
      res = m.replayPacman(Number(rngSeed), actions);
    } else if (sub === "tetris") {
      assertRegexStrings(actions, /^(?:L|R|D|HD|CW|CCW|H|N|\.|SD)$/, adapter);
      res = m.replayTetris(Number(rngSeed), actions);
    } else {
      throw new Error(`Unknown ext_js_zoliqua_arcade subgame: ${sub}`);
    }
    return {
      final_score: Number(res.final_score ?? res.score),
      frames_or_moves: Number(res.frames_or_moves ?? res.ticks ?? actions.length),
      determinism_hash: String(res.determinism_hash),
      solved: Boolean(res.cleared ?? res.won ?? res.solved ?? (Number(res.final_score ?? res.score) > 0)),
      info: { subgame: sub },
    };
  }

  // 33. ext_js_zoliqua_invaders
  if (adapter === "ext_js_zoliqua_invaders") {
    assertRegexStrings(actions, /^[.LRF]+$/, adapter);
    const m = await importAdapter(repoRoot, "ext_js_zoliqua_invaders/adapter.mjs");
    const res = m.replayActions(Number(rngSeed), actions);
    return {
      final_score: Number(res.final_score ?? res.score),
      frames_or_moves: Number(res.frames_or_moves ?? res.ticks ?? actions.length),
      determinism_hash: String(res.determinism_hash),
      solved: Boolean(res.cleared ?? res.won ?? res.solved ?? (Number(res.final_score ?? res.score) > 0)),
      info: {},
    };
  }

  throw new Error(`Unsupported Wave 7 JS adapter: ${adapter}`);
}

async function main() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  const req = JSON.parse(raw);
  const res = await dispatch(req);
  process.stdout.write(JSON.stringify({ ok: true, ...res }) + "\n");
}

main().catch((err) => {
  process.stdout.write(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }) + "\n");
  process.exit(1);
});
