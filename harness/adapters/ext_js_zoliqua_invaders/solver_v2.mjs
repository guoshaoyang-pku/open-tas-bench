import fs from "node:fs";
import path from "node:path";
import {
  tick,
  aliveCount,
  bombSpeed,
  decodeAction,
  replayActions,
  createRun,
  GAME_ID,
  COMMIT_SHA,
  LEVEL_ID,
  TICK_RATE_HZ,
  TARGET_WAVES,
  MAX_TICKS,
  PLAYER_MIN_X,
  PLAYER_MAX_X,
  PLAYER_SPEED,
  PLAYER_W,
  PLAYER_Y,
  PLAYER_H,
  SHOT_SPEED,
  SHOT_H,
  BUNKER_Y,
  COLS,
  BOMB_W,
  BOMB_H,
  alienBox,
  bottomRowInColumn,
  formationBounds,
  marchInterval,
  bunkerPixel,
} from "./adapter.mjs";

const HALF_PW = Math.floor(PLAYER_W / 2); // 6
const CLAMP_PX = (x) => Math.min(PLAYER_MAX_X, Math.max(PLAYER_MIN_X, x));

// Check if firing straight up from shotX will clear bunkers up to alienTopY.
function bunkerClearAtX(state, shotX, alienY) {
  for (let y = BUNKER_Y + 15; y >= Math.max(BUNKER_Y, alienY); y--) {
    if (bunkerPixel(state.bunkers, shotX, y)) return false;
  }
  return true;
}

// Fast exact check: if we fire on THIS tick after applying moveCode, does it hit an alien?
function simulateFire(state, moveCode, maxSteps = 56) {
  if (state.shot || state.shotCooldown > 0 || state.phase !== "play") {
    return { hit: "none", ticks: 999, alienY: 0 };
  }
  const fireCode = moveCode === "." ? "F" : moveCode + "F";
  let s = tick(state, decodeAction(fireCode));
  if (s.phase === "dying" || s.status === "gameOver") {
    return { hit: "die", ticks: 0, alienY: 0 };
  }
  if (s.phase === "waveClear") {
    return { hit: "alien", ticks: 1, alienY: 0 };
  }
  if (!s.shot) {
    if (aliveCount(s.alive) < aliveCount(state.alive)) return { hit: "alien", ticks: 1, alienY: 0 };
    if (s.bombs.length < state.bombs.length) return { hit: "bomb", ticks: 1, alienY: 0 };
    return { hit: "bunker", ticks: 1, alienY: 0 };
  }
  for (let k = 2; k <= maxSteps; k++) {
    const prevAlive = aliveCount(s.alive);
    const prevBombs = s.bombs.length;
    const prevUfo = s.ufo !== null;
    s = tick(s, decodeAction("."));
    if (s.phase === "waveClear") {
      return { hit: "alien", ticks: k, alienY: 0 };
    }
    if (!s.shot) {
      if (aliveCount(s.alive) < prevAlive) return { hit: "alien", ticks: k, alienY: 0 };
      if (prevUfo && !s.ufo) return { hit: "ufo", ticks: k, alienY: 0 };
      if (s.bombs.length < prevBombs) return { hit: "bomb", ticks: k, alienY: 0 };
      const hitTop = s.effects.some((e) => e.kind === "shot" && e.ttl >= 15);
      return { hit: hitTop ? "top" : "bunker", ticks: k, alienY: 0 };
    }
  }
  return { hit: "none", ticks: 999, alienY: 0 };
}

// Fast bomb safety check: can we survive `horizon` ticks with constant dodge L/R/.?
function hasNearbyBomb(state, marginY = 66, marginX = 32) {
  if (state.bombs.length === 0) return false;
  const cx = state.playerX + 6.5;
  for (let i = 0; i < state.bombs.length; i++) {
    const b = state.bombs[i];
    if (b.y + BOMB_H >= PLAYER_Y - marginY && b.y <= PLAYER_Y + PLAYER_H) {
      if (Math.abs(b.x + 1.5 - cx) <= marginX) return true;
    }
  }
  return false;
}

function isSafeAction(state, code, horizon = 40) {
  if (!hasNearbyBomb(state, 56, 28)) {
    const bnd = formationBounds(state.alive, state.fx, state.fy);
    if (!bnd || bnd.bottom < PLAYER_Y - 12) return true;
  }
  let s = tick(state, decodeAction(code));
  if (s.phase === "dying" || s.status === "gameOver") return false;
  if (!hasNearbyBomb(s, 54, 26) || s.phase === "waveClear") return true;
  for (const esc of [".", "L", "R"]) {
    let cur = s;
    const inp = decodeAction(esc);
    let ok = true;
    for (let k = 1; k < horizon; k++) {
      if (cur.bombs.length === 0 || cur.phase === "waveClear") break;
      cur = tick(cur, inp);
      if (cur.phase === "dying" || cur.status === "gameOver") {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  // 2-segment escape fallback for tight weaves
  const step1 = 10;
  for (const d1 of ["L", "R", "."]) {
    let cur = s;
    let dead = false;
    for (let k = 1; k < step1; k++) {
      cur = tick(cur, decodeAction(d1));
      if (cur.phase === "dying" || cur.status === "gameOver") {
        dead = true;
        break;
      }
      if (cur.bombs.length === 0 || cur.phase === "waveClear") return true;
    }
    if (dead) continue;
    for (const d2 of ["L", "R", "."]) {
      let cur2 = cur;
      let ok = true;
      for (let k = step1; k < horizon; k++) {
        if (cur2.bombs.length === 0 || cur2.phase === "waveClear") break;
        cur2 = tick(cur2, decodeAction(d2));
        if (cur2.phase === "dying" || cur2.status === "gameOver") {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
  }
  return false;
}

// Predict the shotX targets for each live column given a target formation state.
function getColumnTargets(state, futureTicks, allowBunker = false) {
  const px = state.playerX;
  const alive = aliveCount(state.alive);
  const interval = marchInterval(Math.max(1, alive), state.wave);
  const freezeTicks = state.effects.reduce((m, e) => (e.kind === "alien" ? Math.max(m, e.ttl) : m), 0);
  const targets = [];

  for (let col = 0; col < COLS; col++) {
    const row = bottomRowInColumn(state.alive, col);
    if (row < 0) continue;
    const b = alienBox(row * COLS + col, state.fx, state.fy, state.frame);
    const flightTicks = Math.max(1, (PLAYER_Y - (b.y + 4)) / SHOT_SPEED);

    const effMarch = Math.max(0, futureTicks + flightTicks - freezeTicks);
    const steps = Math.floor((effMarch + Math.max(0, interval - state.marchTimer)) / interval);
    const shift = state.dir * 2 * steps;

    // Candidate pixel offsets across this alien sprite
    let bestOpenX = null;
    let bestOpenDist = Infinity;
    let bestAnyX = CLAMP_PX(Math.floor(b.x + shift + b.mask.w / 2) - HALF_PW);
    let bestAnyDist = Math.abs(bestAnyX - px);

    for (let dx = 1; dx <= b.mask.w - 2; dx++) {
      const shotX = Math.floor(b.x + shift + dx);
      if (shotX < PLAYER_MIN_X + HALF_PW || shotX > PLAYER_MAX_X + HALF_PW) continue;
      const tpx = CLAMP_PX(shotX - HALF_PW);
      const d = Math.abs(tpx - px);
      if (bunkerClearAtX(state, shotX, b.y)) {
        if (d < bestOpenDist) {
          bestOpenDist = d;
          bestOpenX = tpx;
        }
      }
      if (d < bestAnyDist) {
        bestAnyDist = d;
        bestAnyX = tpx;
      }
    }

    if (bestOpenX !== null) {
      targets.push({ col, row, targetPX: bestOpenX, moveTicks: bestOpenDist / PLAYER_SPEED, flightTicks, alienY: b.y, clear: true });
    } else if (allowBunker) {
      targets.push({ col, row, targetPX: bestAnyX, moveTicks: bestAnyDist / PLAYER_SPEED, flightTicks, alienY: b.y, clear: false });
    }
  }
  return targets;
}

// Reconstruct action array from linked list node
function reconstructActions(node) {
  const chunks = [];
  let cur = node;
  while (cur && cur.parent) {
    chunks.push(cur.chunk);
    cur = cur.parent;
  }
  chunks.reverse();
  const out = [];
  for (const ch of chunks) {
    for (let i = 0; i < ch.length; i++) out.push(ch[i]);
  }
  return out;
}

// Check immediate threat score for dodging tie-break
function minBombThreat(state, moveCode) {
  const s = tick(state, decodeAction(moveCode));
  if (s.bombs.length === 0) return 999;
  const cx = s.playerX + PLAYER_W / 2;
  let minD = 999;
  for (const b of s.bombs) {
    if (b.y > PLAYER_Y + PLAYER_H) continue;
    const dx = Math.abs(b.x + BOMB_W / 2 - cx);
    const dy = Math.max(0, PLAYER_Y - (b.y + BOMB_H));
    const d = dx * 2.2 + dy * 0.4;
    if (d < minD) minD = d;
  }
  return minD;
}

// Simulate moving toward targetPX until either we fire an alien-hitting shot or maxWait ticks elapse.
function executeMacroToTarget(startState, targetPX, opts) {
  const { allowBunkerShot = false, allowBombShot = false, maxWaitAfterReady = 22 } = opts;
  let s = startState;
  const chunk = [];
  let readyWait = 0;
  let shotOutcome = null;

  for (let step = 0; step < 90; step++) {
    if (s.phase !== "play" || s.status !== "running") break;

    const canFire = !s.shot && s.shotCooldown === 0;
    const desired =
      targetPX > s.playerX + PLAYER_SPEED * 0.45
        ? "R"
        : targetPX < s.playerX - PLAYER_SPEED * 0.45
        ? "L"
        : ".";

    // Ordered move preferences
    const order = desired === "L" ? ["L", ".", "R"] : desired === "R" ? ["R", ".", "L"] : [".", "L", "R"];

    if (canFire) {
      // Check if any safe move lets us fire right now at an alien (0 idle!)
      let chosen = null;
      for (const m of order) {
        const fireCode = m === "." ? "F" : m + "F";
        if (!isSafeAction(s, fireCode, 46)) continue;
        const sim = simulateFire(s, m);
        if (sim.hit === "alien") {
          chosen = { code: fireCode, sim };
          break;
        }
      }
      if (!chosen && allowBunkerShot && readyWait >= 6) {
        for (const m of order) {
          const fireCode = m === "." ? "F" : m + "F";
          if (!isSafeAction(s, fireCode, 46)) continue;
          const sim = simulateFire(s, m);
          if (sim.hit === "bunker") {
            chosen = { code: fireCode, sim };
            break;
          }
        }
      }
      if (!chosen && allowBombShot && readyWait >= 4) {
        for (const m of order) {
          const fireCode = m === "." ? "F" : m + "F";
          if (!isSafeAction(s, fireCode, 46)) continue;
          const sim = simulateFire(s, m);
          if (sim.hit === "bomb") {
            chosen = { code: fireCode, sim };
            break;
          }
        }
      }

      if (chosen) {
        chunk.push(chosen.code);
        s = tick(s, decodeAction(chosen.code));
        shotOutcome = chosen.sim;
        break;
      }

      readyWait++;
      if (readyWait > maxWaitAfterReady) return null;
    }

    // Move safely without firing
    let chosenMove = null;
    for (const m of order) {
      if (isSafeAction(s, m, 46)) {
        chosenMove = m;
        break;
      }
    }
    if (!chosenMove) {
      // Emergency bomb-shoot if no non-fire move is safe!
      if (canFire) {
        for (const m of order) {
          const fc = m === "." ? "F" : m + "F";
          if (isSafeAction(s, fc, 46)) {
            chunk.push(fc);
            s = tick(s, decodeAction(fc));
            shotOutcome = { hit: "emergency", ticks: 10 };
            return { state: s, chunk, readyWait, shotOutcome };
          }
        }
      }
      return null; // dead branch
    }
    chunk.push(chosenMove);
    s = tick(s, decodeAction(chosenMove));
  }

  if (s.phase === "dying" || s.status === "gameOver") return null;
  if (!shotOutcome && s.phase === "play") return null;
  return { state: s, chunk, readyWait, shotOutcome };
}

// Compute beam score for a state (lower is better)
function beamHeuristic(state, ticksSoFar, shotsFired, opts) {
  let alive = 0;
  let sumY = 0;
  let minCol = 99, maxCol = -1;
  for (let i = 0; i < state.alive.length; i++) {
    if (!state.alive[i]) continue;
    alive++;
    const row = Math.floor(i / COLS);
    const col = i % COLS;
    sumY += state.fy + row * 16 + 4;
    if (col < minCol) minCol = col;
    if (col > maxCol) maxCol = col;
  }
  if (alive === 0) return ticksSoFar - 10000;
  const avgY = sumY / alive;
  const estFlight = Math.max(8, (PLAYER_Y - avgY) / SHOT_SPEED) + 4;
  const wasted = Math.max(0, state.shotsFired - (55 * state.wave - alive));
  const width = maxCol >= minCol ? (maxCol - minCol) * 16 : 0;
  return ticksSoFar + alive * estFlight + opts.wWasted * wasted + opts.edgeWeight * width;
}

// Solve a single wave using beam search over shot decisions.
function solveWaveBeam(startState, beamWidth, opts) {
  let startNode = { state: startState, parent: null, chunk: [], shots: 0, ticks: startState.tick };

  // Handle waveClear pre-positioning toward optimal first shot X of the next wave
  if (startState.phase === "waveClear") {
    let s = startState;
    const ch = [];
    const targetX = opts.waveStartX ?? 26; // col 0 open gap
    while (s.phase === "waveClear" && s.status === "running") {
      let c = ".";
      if (s.playerX < targetX - 0.6) c = "R";
      else if (s.playerX > targetX + 0.6) c = "L";
      ch.push(c);
      s = tick(s, decodeAction(c));
    }
    startNode = { state: s, parent: startNode, chunk: ch, shots: 0, ticks: s.tick };
  }

  let beam = [startNode];
  const maxIter = 95;
  let bestFinished = null;

  for (let iter = 0; iter < maxIter && beam.length > 0; iter++) {
    const nextBeam = [];
    const seen = new Set();

    for (const node of beam) {
      const s = node.state;
      if (s.phase === "waveClear" || aliveCount(s.alive) === 0) {
        if (!bestFinished || s.tick < bestFinished.state.tick) {
          bestFinished = node;
        }
        continue;
      }

      // Compute approx ticks until next shot can fire
      const estReady = s.shot ? Math.max(0, (s.shot.y - 100) / SHOT_SPEED) + 4 : s.shotCooldown;
      const alive = aliveCount(s.alive);
      const targets = getColumnTargets(s, estReady, alive <= 12);
      targets.sort((a, b) => Math.abs(a.moveTicks - estReady) - Math.abs(b.moveTicks - estReady));

      // Keep top K column targets (plus edge columns if available)
      const chosenTargets = [];
      const addedX = new Set();
      for (const t of targets) {
        const key = Math.round(t.targetPX / 3);
        if (!addedX.has(key) && chosenTargets.length < opts.branchK) {
          addedX.add(key);
          chosenTargets.push(t);
        }
      }
      // Also always include the leftmost and rightmost live column
      if (targets.length > 0) {
        const leftMost = targets.reduce((m, t) => (t.col < m.col ? t : m), targets[0]);
        const rightMost = targets.reduce((m, t) => (t.col > m.col ? t : m), targets[0]);
        for (const t of [leftMost, rightMost]) {
          const key = Math.round(t.targetPX / 3);
          if (!addedX.has(key)) {
            addedX.add(key);
            chosenTargets.push(t);
          }
        }
      }

      let expandedAny = false;
      for (const t of chosenTargets) {
        const res = executeMacroToTarget(s, t.targetPX, {
          allowBunkerShot: !t.clear || alive <= 6,
          allowBombShot: false,
          maxWaitAfterReady: alive <= 6 ? 35 : 22,
        });
        if (!res) continue;
        expandedAny = true;
        const shots = node.shots + (res.shotOutcome ? 1 : 0);
        const h = beamHeuristic(res.state, res.state.tick, shots, opts);
        const dedupKey = `${Math.round(res.state.playerX)}|${res.state.alive.map(a => a ? 1 : 0).join("")}|${Math.floor(res.state.tick / 3)}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);
        nextBeam.push({ state: res.state, parent: node, chunk: res.chunk, shots, ticks: res.state.tick, h });
      }

      // Fallback if no clean target succeeded (e.g., all columns behind bunkers or heavy bomb rain)
      if (!expandedAny) {
        const fallbackTargets = getColumnTargets(s, estReady, true);
        for (const t of fallbackTargets.slice(0, 4)) {
          const res = executeMacroToTarget(s, t.targetPX, {
            allowBunkerShot: true,
            allowBombShot: true,
            maxWaitAfterReady: 55,
          });
          if (!res) continue;
          const shots = node.shots + (res.shotOutcome ? 1 : 0);
          const h = beamHeuristic(res.state, res.state.tick, shots, opts);
          nextBeam.push({ state: res.state, parent: node, chunk: res.chunk, shots, ticks: res.state.tick, h });
        }
      }
    }

    if (bestFinished && beam.every((n) => n.state.tick >= bestFinished.state.tick)) {
      break;
    }

    nextBeam.sort((a, b) => a.h - b.h);
    beam = nextBeam.slice(0, beamWidth);
  }

  if (!bestFinished && beam.length > 0) {
    // Check if any beam node finished
    const fin = beam.filter((n) => n.state.phase === "waveClear" || aliveCount(n.state.alive) === 0);
    if (fin.length > 0) {
      fin.sort((a, b) => a.state.tick - b.state.tick);
      bestFinished = fin[0];
    }
  }
  return bestFinished;
}

export function solveTasV2(seed, opts = {}) {
  const {
    beamWidth = 20,
    branchK = 6,
    wWasted = 22,
    edgeWeight = 0.0,
    waveStartX = 26,
    targetWaves = TARGET_WAVES,
  } = opts;

  const t0 = performance.now();
  let state = createRun(seed);
  const allActions = [];

  for (let wave = 1; wave <= targetWaves; wave++) {
    const startX = wave === 1 ? 26 : waveStartX;
    const wt0 = performance.now(); const node = solveWaveBeam(state, beamWidth, {
      branchK,
      wWasted,
      edgeWeight,
      waveStartX: startX,
    });
    if (!node) {
      throw new Error(`Beam search failed on seed=${seed} wave=${wave}`);
    }
    const waveActions = reconstructActions(node);
    for (const a of waveActions) allActions.push(a);
    state = node.state; if (process.env.VERBOSE) console.error(`[s${seed} w${wave}] ticks=${state.tick} shots=${state.shotsFired} elapsed=${((performance.now()-wt0)/1000).toFixed(2)}s`);
  }

  const elapsedSec = (performance.now() - t0) / 1000;
  return { actions: allActions, elapsedSec, finalState: state };
}

// CLI entrypoint
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const getArg = (name, def) => {
    const idx = args.indexOf(name);
    return idx >= 0 ? args[idx + 1] : def;
  };
  const seeds = (getArg("--seeds", "42,99")).split(",").map(Number);
  const beamWidth = Number(getArg("--beam", "20"));
  const branchK = Number(getArg("--branch", "6"));
  const wWasted = Number(getArg("--w-wasted", "22"));
  const edgeWeight = Number(getArg("--edge-w", "0"));
  const waveStartX = Number(getArg("--start-x", "26"));
  const writeOut = args.includes("--write");
  const outDir = getArg("--out-dir", "/tmp/open-tas-bench/submissions/runs");

  for (const seed of seeds) {
    const { actions, elapsedSec } = solveTasV2(seed, { beamWidth, branchK, wWasted, edgeWeight, waveStartX });
    const r1 = replayActions(seed, actions, TARGET_WAVES);
    const r2 = replayActions(seed, actions, TARGET_WAVES);
    const detMatch = r1.determinism_hash === r2.determinism_hash && r1.actions_sha256 === r2.actions_sha256;
    const acc = r1.shots_fired > 0 ? ((r1.aliens_killed / r1.shots_fired) * 100).toFixed(2) : "0.00";
    console.log(JSON.stringify({
      seed,
      beamWidth,
      branchK,
      wWasted,
      edgeWeight,
      solved: r1.solved,
      deaths: r1.deaths,
      ticks: r1.tick,
      wave_clear_ticks: r1.wave_clear_ticks,
      shots: r1.shots_fired,
      kills: r1.aliens_killed,
      accuracy_pct: Number(acc),
      ufo_hits: r1.ufo_hits,
      score: r1.score,
      elapsed_sec: Number(elapsedSec.toFixed(3)),
      verified_double_run: detMatch,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.actions_sha256,
    }));

    if (writeOut && r1.solved && r1.deaths === 0 && detMatch) {
      const payload = {
        schema_version: "1.0",
        game_id: GAME_ID,
        commit_sha: COMMIT_SHA,
        level_id: LEVEL_ID,
        rng_seed: seed,
        tick_rate_hz: TICK_RATE_HZ,
        actions,
        final_score: r1.score,
        frames_or_moves: r1.tick,
        metric_label: "Score (higher is better; target 3 waves cleared, 0 deaths)",
        higher_is_better: true,
        determinism_hash: r1.determinism_hash,
        agent_id: "tas_v2",
        verified_at: new Date().toISOString(),
        verified_double_run: true,
        notes: `waves_cleared=${r1.waves_cleared}/${TARGET_WAVES}, deaths=${r1.deaths}, shots=${r1.shots_fired}, kills=${r1.aliens_killed}, ufo_hits=${r1.ufo_hits}, accuracy=${acc}%, end_reason=${r1.end_reason}`,
        extra: {
          agent_tier: "tas",
          solved: r1.solved,
          end_reason: r1.end_reason,
          waves_cleared: r1.waves_cleared,
          wave_reached: r1.wave,
          wave_clear_ticks: r1.wave_clear_ticks,
          deaths: r1.deaths,
          lives_remaining: r1.lives,
          shots_fired: r1.shots_fired,
          aliens_killed: r1.aliens_killed,
          ufo_hits: r1.ufo_hits,
          accuracy_pct: Number(acc),
          actions_sha256: r1.actions_sha256,
          solve_elapsed_sec: Number(elapsedSec.toFixed(3)),
          solver_params: { beamWidth, branchK, wWasted, edgeWeight },
        },
      };
      const outPath = path.join(outDir, `${GAME_ID}_tas_v2_seed${seed}.json`);
      fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n");
      console.log(`Wrote ${outPath}`);
    }
  }
}
