import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import {
  BAR,
  WELL_DEPTH,
  WELL_WIDTH,
  WORST_PIECES,
  getLogic,
  hatetrisRotationSystem,
  encodeHex,
  encodeRaw,
} from "./engine.mjs";

const FULL_ROW = (1 << WELL_WIDTH) - 1;
const logic = getLogic();
const rot = hatetrisRotationSystem;

function wellKey(well) {
  let first = 0;
  while (first < WELL_DEPTH && well[first] === 0) first++;
  if (first === WELL_DEPTH) return "";
  let s = "" + first + ":";
  for (let i = first; i < WELL_DEPTH; i++) {
    s += (i > first ? "," : "") + well[i].toString(32);
  }
  return s;
}

function topSigKey(well) {
  let first = 0;
  while (first < WELL_DEPTH && well[first] === 0) first++;
  if (first === WELL_DEPTH) return "empty";
  const end = Math.min(WELL_DEPTH, first + 4);
  let s = first + ":";
  for (let i = first; i < end; i++) {
    s += well[i].toString(32) + ",";
  }
  return s;
}

function lockPieceAndClear(well, piece) {
  const o = rot.rotations[piece.id][piece.o];
  const lx = piece.x + o.xMin;
  const ly = piece.y + o.yMin;
  const nextWell = well.slice();
  for (let r = 0; r < o.yDim; r++) {
    nextWell[ly + r] |= o.rows[r] << lx;
  }
  let cleared = 0;
  for (let r = 0; r < o.yDim; r++) {
    if (ly >= BAR && nextWell[ly + r] === FULL_ROW) {
      for (let k = ly + r; k > 1; k--) {
        nextWell[k] = nextWell[k - 1];
      }
      nextWell[0] = 0;
      cleared++;
    }
  }
  return { well: nextWell, cleared, ly };
}

function isObstructed(well, piece) {
  const o = rot.rotations[piece.id][piece.o];
  const xa = piece.x + o.xMin;
  const ya = piece.y + o.yMin;
  if (xa < 0 || xa + o.xDim > WELL_WIDTH || ya < 0 || ya + o.yDim > WELL_DEPTH) {
    return true;
  }
  for (let y = 0; y < o.yDim; y++) {
    if (well[ya + y] & (o.rows[y] << xa)) return true;
  }
  return false;
}

// Returns unique reachable lock states for (well, pieceId)
// If withMoves=true, also returns minimal legal L/R/D/U move list.
function getPlacements(well, pieceId, withMoves = false) {
  let px = Math.floor((WELL_WIDTH - 4) / 2);
  let py = 0;
  let po = 0;
  let prefixDrops = 0;
  while (py + 4 < WELL_DEPTH && well[py + 4] === 0) {
    py++;
    prefixDrops++;
  }

  const hash = (x, y, o) => ((x + 3) * (WELL_DEPTH + 3) + y) * 4 + o;
  const qx = [px];
  const qy = [py];
  const qo = [po];
  const qPrev = [-1];
  const qMove = [""];
  const seen = new Set([hash(px, py, po)]);

  const results = new Map();
  const moveNames = ["L", "R", "D", "U"];
  const dxs = [-1, 1, 0, 0];
  const dys = [0, 0, 1, 0];
  const dos = [0, 0, 0, 1];

  const pieceObj = { id: pieceId, x: 0, y: 0, o: 0 };
  let head = 0;
  while (head < qx.length) {
    const cx = qx[head];
    const cy = qy[head];
    const co = qo[head];

    for (let m = 0; m < 4; m++) {
      const nx = cx + dxs[m];
      const ny = cy + dys[m];
      const no = (co + dos[m]) & 3;
      pieceObj.x = nx;
      pieceObj.y = ny;
      pieceObj.o = no;

      if (isObstructed(well, pieceObj)) {
        if (m === 2) {
          // Lock at (cx, cy, co)
          pieceObj.x = cx;
          pieceObj.y = cy;
          pieceObj.o = co;
          const locked = lockPieceAndClear(well, pieceObj);
          const wk = wellKey(locked.well);
          if (!results.has(wk)) {
            let moves = null;
            if (withMoves) {
              const rev = ["D"];
              let idx = head;
              while (idx > 0) {
                rev.push(qMove[idx]);
                idx = qPrev[idx];
              }
              for (let d = 0; d < prefixDrops; d++) rev.push("D");
              rev.reverse();
              moves = rev;
            }
            results.set(wk, {
              well: locked.well,
              wk,
              cleared: locked.cleared,
              alive: locked.well[BAR - 1] === 0,
              moves,
            });
          }
        }
      } else {
        const h = hash(nx, ny, no);
        if (!seen.has(h)) {
          seen.add(h);
          qx.push(nx);
          qy.push(ny);
          qo.push(no);
          qPrev.push(head);
          qMove.push(moveNames[m]);
        }
      }
    }
    head++;
  }

  return Array.from(results.values());
}

// Fast exact Hatetris AI using a Map<wellKey, count> instead of Trie.
function predictWorstPiece(well, seenMap) {
  const wk = wellKey(well);
  const nextSeen = new Map(seenMap);
  nextSeen.set(wk, (nextSeen.get(wk) ?? 0) + 1);

  let bestPiece = "S";
  let bestLoops = Infinity;
  let bestPeak = Infinity;

  for (let p = 0; p < WORST_PIECES.length; p++) {
    const pieceId = WORST_PIECES[p];
    const placements = getPlacements(well, pieceId, false);
    let maxLoops = -Infinity;
    let highestPeak = -Infinity;
    for (let i = 0; i < placements.length; i++) {
      const pl = placements[i];
      const loops = nextSeen.get(pl.wk) ?? 0;
      if (loops > maxLoops) maxLoops = loops;

      let rating = WELL_DEPTH;
      const w = pl.well;
      for (let r = 0; r < WELL_DEPTH; r++) {
        if (w[r] !== 0) {
          rating = r;
          break;
        }
      }
      if (rating > highestPeak) highestPeak = rating;
    }

    if (
      maxLoops < bestLoops ||
      (maxLoops === bestLoops && highestPeak < bestPeak)
    ) {
      bestLoops = maxLoops;
      bestPeak = highestPeak;
      bestPiece = pieceId;
    }
  }

  return { pieceId: bestPiece, seenMap: nextSeen };
}

function boardFeatures(well) {
  let firstRow = WELL_DEPTH;
  let rowTransitions = 0;
  let totalFilled = 0;

  for (let r = 0; r < WELL_DEPTH; r++) {
    const row = well[r];
    if (row !== 0 && firstRow === WELL_DEPTH) firstRow = r;
    if (r >= firstRow) {
      let prev = 1; // wall
      for (let c = 0; c < WELL_WIDTH; c++) {
        const cur = (row >> c) & 1;
        if (cur) totalFilled++;
        if (cur !== prev) rowTransitions++;
        prev = cur;
      }
      if (prev === 0) rowTransitions++; // right wall
    }
  }

  const maxHeight = WELL_DEPTH - firstRow;
  let colTransitions = 0;
  let aggregateHeight = 0;
  let holes = 0;
  let buriedHoles = 0;
  let wells = 0;
  const colHeights = new Int32Array(WELL_WIDTH);

  for (let c = 0; c < WELL_WIDTH; c++) {
    const bit = 1 << c;
    let foundTop = false;
    let h = 0;
    let blocksAbove = 0;
    let prev = 0;
    for (let r = firstRow; r < WELL_DEPTH; r++) {
      const cur = (well[r] & bit) ? 1 : 0;
      if (r > firstRow && cur !== prev) colTransitions++;
      if (cur) {
        if (!foundTop) {
          foundTop = true;
          h = WELL_DEPTH - r;
        }
        blocksAbove++;
      } else if (foundTop) {
        holes++;
        buriedHoles += blocksAbove;
      }
      prev = cur;
    }
    if (foundTop && prev === 0) colTransitions++; // floor
    colHeights[c] = h;
    aggregateHeight += h;
  }

  let bumpiness = 0;
  for (let c = 0; c < WELL_WIDTH; c++) {
    if (c + 1 < WELL_WIDTH) {
      bumpiness += Math.abs(colHeights[c] - colHeights[c + 1]);
    }
    const left = c === 0 ? WELL_DEPTH : colHeights[c - 1];
    const right = c === WELL_WIDTH - 1 ? WELL_DEPTH : colHeights[c + 1];
    const diff = Math.min(left, right) - colHeights[c];
    if (diff > 0) {
      wells += (diff * (diff + 1)) / 2;
    }
  }

  return {
    maxHeight,
    aggregateHeight,
    holes,
    buriedHoles,
    bumpiness,
    wells,
    rowTransitions,
    colTransitions,
    totalFilled,
    colHeights,
  };
}

// Baseline: simple naive 1-ply greedy minimizing maxHeight + aggregateHeight + basic holes
function evalBaseline(well, cleared) {
  const f = boardFeatures(well);
  return (
    cleared * 20.0 -
    f.maxHeight * 3.0 -
    f.aggregateHeight * 0.5 -
    f.holes * 4.0 -
    f.bumpiness * 0.5
  );
}

// Strong Hatetris heuristic for beam search
function evalBeam(well, score, loopsCount, piecesPlaced) {
  const f = boardFeatures(well);
  // In Hatetris, keeping rows packed (low holes/transitions) and flat/low is king,
  // while strongly rewarding line clears and penalizing deep holes & tall stacks.
  return (
    score * 160.0 -
    f.holes * 26.0 -
    f.buriedHoles * 3.5 -
    f.maxHeight * 6.5 -
    (f.maxHeight > 12 ? (f.maxHeight - 12) * 18.0 : 0) -
    f.aggregateHeight * 0.65 -
    f.bumpiness * 3.2 -
    f.rowTransitions * 3.8 -
    f.colTransitions * 5.2 -
    f.wells * 3.0 +
    (loopsCount > 0 ? 4.0 : 0.0)
  );
}

function reconstructMoves(node) {
  const chunks = [];
  let cur = node;
  while (cur && cur.parent !== null) {
    chunks.push(cur.moves);
    cur = cur.parent;
  }
  chunks.reverse();
  const flat = [];
  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    for (let j = 0; j < ch.length; j++) flat.push(ch[j]);
  }
  return flat;
}

function runBaselineGreedy(maxPieces = 200) {
  const t0 = performance.now();
  const emptyWell = Array(WELL_DEPTH).fill(0);
  const init = predictWorstPiece(emptyWell, new Map());
  let well = emptyWell;
  let score = 0;
  let seenMap = init.seenMap;
  let pieceId = init.pieceId;
  const allMoves = [];
  let piecesPlaced = 0;
  let gameOver = false;

  while (piecesPlaced < maxPieces && !gameOver) {
    const placements = getPlacements(well, pieceId, true);
    let best = null;
    let bestVal = -Infinity;
    for (const pl of placements) {
      let val = evalBaseline(pl.well, pl.cleared);
      if (!pl.alive) val -= 1e9;
      if (val > bestVal) {
        bestVal = val;
        best = pl;
      }
    }
    if (!best) break;
    for (const m of best.moves) allMoves.push(m);
    piecesPlaced++;
    score += best.cleared;
    well = best.well;
    if (!best.alive) {
      gameOver = true;
      break;
    }
    const nxt = predictWorstPiece(well, seenMap);
    pieceId = nxt.pieceId;
    seenMap = nxt.seenMap;
  }

  return {
    agentId: "baseline_greedy",
    actions: allMoves,
    score,
    piecesPlaced,
    gameOver,
    elapsedSec: (performance.now() - t0) / 1000,
  };
}

function runBeamSearch({ beamWidth = 220, maxPieces = 160, maxPerSig = 3, maxSec = 90 } = {}) {
  const t0 = performance.now();
  const emptyWell = Array(WELL_DEPTH).fill(0);
  const init = predictWorstPiece(emptyWell, new Map());

  let beam = [
    {
      well: emptyWell,
      wk: wellKey(emptyWell),
      score: 0,
      seenMap: init.seenMap,
      pieceId: init.pieceId,
      parent: null,
      moves: [],
      evalScore: evalBeam(emptyWell, 0, 0, 0),
    },
  ];

  let bestDead = null;
  let bestAlive = beam[0];

  for (let step = 0; step < maxPieces; step++) {
    if ((performance.now() - t0) / 1000 > maxSec) {
      console.log(`Beam hit time limit at step ${step}`);
      break;
    }

    const candidates = new Map();
    for (let i = 0; i < beam.length; i++) {
      const node = beam[i];
      const placements = getPlacements(node.well, node.pieceId, true);
      for (let j = 0; j < placements.length; j++) {
        const pl = placements[j];
        const newScore = node.score + pl.cleared;

        if (!pl.alive) {
          if (
            !bestDead ||
            newScore > bestDead.score ||
            (newScore === bestDead.score && step + 1 > bestDead.piecesPlaced)
          ) {
            bestDead = {
              well: pl.well,
              score: newScore,
              piecesPlaced: step + 1,
              parent: node,
              moves: pl.moves,
              gameOver: true,
            };
          }
          continue;
        }

        const loopsCount = node.seenMap.get(pl.wk) ?? 0;
        const ev = evalBeam(pl.well, newScore, loopsCount, step + 1);
        const existing = candidates.get(pl.wk);
        if (!existing || newScore > existing.score || (newScore === existing.score && ev > existing.evalScore)) {
          candidates.set(pl.wk, {
            well: pl.well,
            wk: pl.wk,
            score: newScore,
            parent: node,
            moves: pl.moves,
            evalScore: ev,
          });
        }
      }
    }

    if (candidates.size === 0) break;

    const sorted = Array.from(candidates.values()).sort((a, b) => b.evalScore - a.evalScore);
    const nextBeam = [];
    const sigCounts = new Map();
    const overflow = [];

    // First pass: keep top score-leaders unconditionally (up to 25% of beam)
    const maxScore = Math.max(...sorted.map((c) => c.score));
    if (maxScore > 0) {
      const scoreLeaders = sorted.filter((c) => c.score === maxScore);
      const reserve = Math.min(Math.floor(beamWidth * 0.25), scoreLeaders.length);
      for (let i = 0; i < reserve; i++) {
        const c = scoreLeaders[i];
        c._picked = true;
        const sig = topSigKey(c.well);
        sigCounts.set(sig, (sigCounts.get(sig) ?? 0) + 1);
        nextBeam.push(c);
      }
    }

    // Second pass: fill remaining beam with top-signature diversity
    for (let i = 0; i < sorted.length && nextBeam.length < beamWidth; i++) {
      const c = sorted[i];
      if (c._picked) continue;
      const sig = topSigKey(c.well);
      const cnt = sigCounts.get(sig) ?? 0;
      if (cnt < maxPerSig) {
        c._picked = true;
        sigCounts.set(sig, cnt + 1);
        nextBeam.push(c);
      } else {
        overflow.push(c);
      }
    }

    // Third pass: backfill if needed
    for (let i = 0; i < overflow.length && nextBeam.length < beamWidth; i++) {
      nextBeam.push(overflow[i]);
    }

    // Compute exact next adversarial piece for each kept beam node
    const promoted = [];
    for (let i = 0; i < nextBeam.length; i++) {
      const c = nextBeam[i];
      const nxt = predictWorstPiece(c.well, c.parent.seenMap);
      promoted.push({
        well: c.well,
        wk: c.wk,
        score: c.score,
        seenMap: nxt.seenMap,
        pieceId: nxt.pieceId,
        parent: c.parent,
        moves: c.moves,
        evalScore: c.evalScore,
        piecesPlaced: step + 1,
      });
    }

    beam = promoted;
    const topByScore = promoted.reduce((a, b) =>
      b.score > a.score || (b.score === a.score && b.evalScore > a.evalScore) ? b : a
    );
    if (
      !bestAlive ||
      topByScore.score > bestAlive.score ||
      (topByScore.score === bestAlive.score && topByScore.piecesPlaced > bestAlive.piecesPlaced)
    ) {
      bestAlive = topByScore;
    }

    if ((step + 1) % 10 === 0 || topByScore.score > (bestDead ? bestDead.score : 0)) {
      const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
      console.log(
        `[beam] piece=${step + 1} beam=${beam.length} cands=${candidates.size} topScore=${topByScore.score} bestDead=${bestDead ? bestDead.score : -1} elapsed=${elapsed}s`
      );
    }
  }

  // Pick best run; if bestAlive beats bestDead, greedily finish bestAlive to GAME_OVER
  let chosen = bestDead;
  if (!chosen || (bestAlive && bestAlive.score > chosen.score)) {
    let cur = bestAlive;
    let well = cur.well;
    let score = cur.score;
    let seenMap = cur.seenMap;
    let pieceId = cur.pieceId;
    const extraMoves = [];
    let piecesPlaced = cur.piecesPlaced;
    let gameOver = false;
    while (!gameOver && piecesPlaced < maxPieces + 100) {
      const placements = getPlacements(well, pieceId, true);
      let best = null;
      let bestVal = -Infinity;
      for (const pl of placements) {
        let val = evalBeam(pl.well, score + pl.cleared, 0, piecesPlaced + 1);
        if (!pl.alive) val -= 1e9;
        if (val > bestVal) {
          bestVal = val;
          best = pl;
        }
      }
      if (!best) break;
      for (const m of best.moves) extraMoves.push(m);
      piecesPlaced++;
      score += best.cleared;
      well = best.well;
      if (!best.alive) {
        gameOver = true;
        break;
      }
      const nxt = predictWorstPiece(well, seenMap);
      pieceId = nxt.pieceId;
      seenMap = nxt.seenMap;
    }
    const baseMoves = reconstructMoves(cur);
    return {
      agentId: "tas_beam_search",
      actions: baseMoves.concat(extraMoves),
      score,
      piecesPlaced,
      gameOver,
      elapsedSec: (performance.now() - t0) / 1000,
    };
  }

  return {
    agentId: "tas_beam_search",
    actions: reconstructMoves(chosen),
    score: chosen.score,
    piecesPlaced: chosen.piecesPlaced,
    gameOver: true,
    elapsedSec: (performance.now() - t0) / 1000,
  };
}

function sha256(str) {
  return "sha256:" + createHash("sha256").update(str).digest("hex");
}

function buildSubmission(run) {
  // Double-run verification strictly via unmodified engine.mjs (Tree-based hatetrisAi)
  const v1 = logic.replayMoves(run.actions);
  const v2 = logic.replayMoves(run.actions);
  const payload1 = JSON.stringify({
    score: v1.score,
    well: v1.well,
    gameOver: v1.gameOver,
    piecesPlaced: v1.piecesPlaced,
    movesApplied: v1.movesApplied,
    pieceSequence: v1.pieceSequence,
  });
  const payload2 = JSON.stringify({
    score: v2.score,
    well: v2.well,
    gameOver: v2.gameOver,
    piecesPlaced: v2.piecesPlaced,
    movesApplied: v2.movesApplied,
    pieceSequence: v2.pieceSequence,
  });
  const h1 = sha256(payload1);
  const h2 = sha256(payload2);
  if (h1 !== h2) {
    throw Error(`Double-run hash mismatch for ${run.agentId}: ${h1} vs ${h2}`);
  }
  if (v1.score !== run.score) {
    throw Error(`Score mismatch vs engine.mjs for ${run.agentId}: solver=${run.score} engine=${v1.score}`);
  }
  const actionsHex = encodeHex(run.actions);
  const actionsRaw = encodeRaw(run.actions);
  const actionsHash = sha256(actionsRaw);

  return {
    schema_version: "1.0",
    game_id: "ext_js_hatetris",
    commit_sha: "ffd85f50",
    level_id: "hatetris_standard_10x20_bar4",
    rng_seed: 0,
    tick_rate_hz: 1,
    actions: run.actions,
    final_score: v1.score,
    frames_or_moves: v1.movesApplied,
    metric_label: "Lines cleared under canonical adversarial Hatetris AI (higher is better)",
    higher_is_better: true,
    determinism_hash: h1,
    agent_id: run.agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `${run.agentId} lines=${v1.score}, pieces=${v1.piecesPlaced}, moves=${v1.movesApplied}, game_over=${v1.gameOver}, replay_hex_len=${actionsHex.length}`,
    extra: {
      game: "hatetris",
      upstream_repo: "https://github.com/qntm/hatetris",
      upstream_commit: "ffd85f505fb3b6a6138ba89cade2e059ebcad7ca",
      license: "MIT",
      well_width: WELL_WIDTH,
      well_depth: WELL_DEPTH,
      bar: BAR,
      solved: v1.score > 0,
      game_over: v1.gameOver,
      pieces_placed: v1.piecesPlaced,
      moves_applied: v1.movesApplied,
      piece_counts: v1.pieceCounts,
      hatetris_replay_hex: actionsHex,
      actions_sha256: actionsHash,
      determinism_hash: h1,
      double_run_hash_match: h1 === h2,
      agent_tier: run.agentId === "baseline_greedy" ? "baseline" : "tas",
      solve_elapsed_sec: Number(run.elapsedSec.toFixed(3)),
    },
  };
}

const baseline = runBaselineGreedy(200);
console.log("BASELINE:", baseline.agentId, "score=", baseline.score, "pieces=", baseline.piecesPlaced, "moves=", baseline.actions.length, "gameOver=", baseline.gameOver, "elapsed=", baseline.elapsedSec.toFixed(3) + "s");

const baseSub = buildSubmission(baseline);
writeFileSync("/dev/shm/hatetris_work/ext_js_hatetris_baseline_greedy_seed0.json", JSON.stringify(baseSub, null, 2) + "\n");

const tas = runBeamSearch({ beamWidth: 1600, maxPieces: 240, maxPerSig: 4, maxSec: 75 });
console.log("TAS:", tas.agentId, "score=", tas.score, "pieces=", tas.piecesPlaced, "moves=", tas.actions.length, "gameOver=", tas.gameOver, "elapsed=", tas.elapsedSec.toFixed(3) + "s");

const tasSub = buildSubmission(tas);
writeFileSync("/dev/shm/hatetris_work/ext_js_hatetris_tas_beam_search_seed0.json", JSON.stringify(tasSub, null, 2) + "\n");

console.log("DONE. Both verified via double-run engine.mjs!");
