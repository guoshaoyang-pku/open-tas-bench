// v2 TAS solver & verifier for ext_js_hatetris (Wave 37 polish).
// Strict isolation: leaves engine.mjs, harness.mjs, solver.mjs, and Wave 37 runs untouched.
// Modes:
//   1) Import & verify an externally searched move sequence (e.g. from C++ beam search):
//        node solver_v2.mjs --moves-file <path> --agent-id <id> --out <submission.json> [--notes "..."] [--elapsed <sec>] [--beam <n>] [--profile <p>]
//   2) Standalone JS v2 beam search (wider beam + deduplicated well-state TT + adversarial piece-picker awareness):
//        node solver_v2.mjs --run-js [--beam 2400] [--max-pieces 260] [--max-sec 120] --out <submission.json>

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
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

function sha256(str) {
  return "sha256:" + createHash("sha256").update(str).digest("hex");
}

function hashResult(res) {
  return sha256(
    JSON.stringify({
      score: res.score,
      well: res.well,
      gameOver: res.gameOver,
      piecesPlaced: res.piecesPlaced,
      movesApplied: res.movesApplied,
      pieceSequence: res.pieceSequence,
    })
  );
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        args[k] = argv[++i];
      } else {
        args[k] = true;
      }
    }
  }
  return args;
}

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

function topSigKey(well, rows = 4) {
  let first = 0;
  while (first < WELL_DEPTH && well[first] === 0) first++;
  if (first === WELL_DEPTH) return "empty";
  const end = Math.min(WELL_DEPTH, first + rows);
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

  return { pieceId: bestPiece, seenMap: nextSeen, bestLoops };
}

function boardFeatures(well) {
  let firstRow = WELL_DEPTH;
  let rowTransitions = 0;
  let totalFilled = 0;
  let nearFull = 0;

  for (let r = 0; r < WELL_DEPTH; r++) {
    const row = well[r];
    if (row !== 0 && firstRow === WELL_DEPTH) firstRow = r;
    if (r >= firstRow) {
      let rowPop = 0;
      let prev = 1;
      for (let c = 0; c < WELL_WIDTH; c++) {
        const cur = (row >> c) & 1;
        if (cur) {
          totalFilled++;
          rowPop++;
        }
        if (cur !== prev) rowTransitions++;
        prev = cur;
      }
      if (prev === 0) rowTransitions++;
      if (rowPop === 9) nearFull += 3;
      else if (rowPop === 8) nearFull += 1;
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
    if (foundTop && prev === 0) colTransitions++;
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
    nearFull,
  };
}

function evalBeamV2(well, score, loopsCount) {
  const f = boardFeatures(well);
  return (
    score * 220.0 -
    f.holes * 30.0 -
    f.buriedHoles * 3.5 -
    f.maxHeight * 6.0 -
    (f.maxHeight > 12 ? (f.maxHeight - 12) * 22.0 : 0) -
    f.aggregateHeight * 0.55 -
    f.bumpiness * 3.0 -
    f.rowTransitions * 4.5 -
    f.colTransitions * 6.0 -
    f.wells * 3.0 +
    f.nearFull * 2.5 +
    (loopsCount > 0 ? 12.0 : 0.0)
  );
}

const PIECE_BONUS = { S: -8, Z: -4, O: 6, I: 18, L: 8, J: 8, T: 10 };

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
    for (let j = 0; j < chunks[i].length; j++) flat.push(chunks[i][j]);
  }
  return flat;
}

function runBeamSearchV2({ beamWidth = 2400, maxPieces = 260, maxPerSig = 4, maxSec = 120 } = {}) {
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
      evalScore: evalBeamV2(emptyWell, 0, 0),
      piecesPlaced: 0,
    },
  ];

  let bestDead = null;
  let bestAlive = beam[0];

  for (let step = 0; step < maxPieces; step++) {
    if ((performance.now() - t0) / 1000 > maxSec) break;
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
            };
          }
          continue;
        }
        const loopsCount = node.seenMap.get(pl.wk) ?? 0;
        const ev = evalBeamV2(pl.well, newScore, loopsCount);
        const ex = candidates.get(pl.wk);
        if (!ex || newScore > ex.score || (newScore === ex.score && ev > ex.evalScore)) {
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
    const rerank = sorted.slice(0, Math.min(sorted.length, beamWidth * 2));
    for (const c of rerank) {
      const nxt = predictWorstPiece(c.well, c.parent.seenMap);
      c._nxt = nxt;
      c.evalScore += PIECE_BONUS[nxt.pieceId] ?? 0;
      if (nxt.bestLoops > 0) c.evalScore += 6.0;
    }
    rerank.sort((a, b) => b.evalScore - a.evalScore);

    const nextBeam = [];
    const sigCounts = new Map();
    const overflow = [];
    const maxScore = rerank.reduce((m, c) => (c.score > m ? c.score : m), 0);
    if (maxScore > 0) {
      const reserve = Math.floor(beamWidth * 0.25);
      for (const c of rerank) {
        if (nextBeam.length >= reserve) break;
        if (c.score === maxScore) {
          c._picked = true;
          const sig = topSigKey(c.well);
          sigCounts.set(sig, (sigCounts.get(sig) ?? 0) + 1);
          nextBeam.push(c);
        }
      }
    }
    for (const c of rerank) {
      if (nextBeam.length >= beamWidth) break;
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
    for (const c of overflow) {
      if (nextBeam.length >= beamWidth) break;
      nextBeam.push(c);
    }

    beam = nextBeam.map((c) => {
      const nxt = c._nxt ?? predictWorstPiece(c.well, c.parent.seenMap);
      return {
        well: c.well,
        wk: c.wk,
        score: c.score,
        seenMap: nxt.seenMap,
        pieceId: nxt.pieceId,
        parent: c.parent,
        moves: c.moves,
        evalScore: c.evalScore,
        piecesPlaced: step + 1,
      };
    });

    const top = beam.reduce((a, b) => (b.score > a.score ? b : a));
    if (top.score > bestAlive.score || (top.score === bestAlive.score && top.piecesPlaced > bestAlive.piecesPlaced)) {
      bestAlive = top;
    }
  }

  if (bestDead && bestDead.score >= bestAlive.score) {
    return {
      moves: reconstructMoves(bestDead),
      elapsedSec: (performance.now() - t0) / 1000,
    };
  }
  return {
    moves: reconstructMoves(bestAlive),
    elapsedSec: (performance.now() - t0) / 1000,
  };
}

function buildVerifiedSubmission({ moves, agentId, elapsedSec = 0, extraMeta = {} }) {
  const v1 = logic.replayMoves(moves);
  const v2 = logic.replayMoves(moves);
  const h1 = hashResult(v1);
  const h2 = hashResult(v2);
  if (h1 !== h2) {
    throw Error(`Double-run hash mismatch: ${h1} vs ${h2}`);
  }
  const appliedMoves = moves.slice(0, v1.movesApplied);
  const actionsHex = encodeHex(appliedMoves);
  const actionsHash = sha256(encodeRaw(appliedMoves));

  return {
    schema_version: "1.0",
    game_id: "ext_js_hatetris",
    commit_sha: "ffd85f50",
    level_id: "hatetris_standard_10x20_bar4",
    rng_seed: 0,
    tick_rate_hz: 1,
    actions: appliedMoves,
    final_score: v1.score,
    frames_or_moves: v1.movesApplied,
    metric_label: "Lines cleared under canonical adversarial Hatetris AI (higher is better)",
    higher_is_better: true,
    determinism_hash: h1,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `${agentId} lines=${v1.score}, pieces=${v1.piecesPlaced}, moves=${v1.movesApplied}, game_over=${v1.gameOver}, replay_hex_len=${actionsHex.length}`,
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
      agent_tier: "tas",
      solve_elapsed_sec: Number(elapsedSec.toFixed(3)),
      ...extraMeta,
    },
  };
}

const args = parseArgs(process.argv.slice(2));
const agentId = args["agent-id"] || "tas_beam_search_v2";
const outPath = args["out"];
if (!outPath) {
  console.error("Usage: node solver_v2.mjs (--moves-file <path> | --run-js) --out <submission.json>");
  process.exit(2);
}

let moves;
let elapsedSec = Number(args["elapsed"] || 0);
const extraMeta = {};
if (args["profile"] !== undefined) extraMeta.search_profile = Number(args["profile"]);
if (args["beam"] !== undefined) extraMeta.beam_width = Number(args["beam"]);

if (args["moves-file"]) {
  moves = readFileSync(args["moves-file"], "utf8").trim().split("");
  extraMeta.search_engine = "cpp_bitboard_beam_v2";
} else if (args["run-js"]) {
  const res = runBeamSearchV2({
    beamWidth: Number(args["beam"] || 2400),
    maxPieces: Number(args["max-pieces"] || 260),
    maxSec: Number(args["max-sec"] || 120),
  });
  moves = res.moves;
  elapsedSec = res.elapsedSec;
  extraMeta.search_engine = "js_beam_v2";
} else {
  console.error("Specify --moves-file or --run-js");
  process.exit(2);
}

const sub = buildVerifiedSubmission({ moves, agentId, elapsedSec, extraMeta });
writeFileSync(outPath, JSON.stringify(sub, null, 2) + "\n");
console.log(
  JSON.stringify(
    {
      out: outPath,
      agent_id: sub.agent_id,
      score: sub.final_score,
      pieces_placed: sub.extra.pieces_placed,
      moves_applied: sub.frames_or_moves,
      game_over: sub.extra.game_over,
      determinism_hash: sub.determinism_hash,
      actions_sha256: sub.extra.actions_sha256,
      replay_hex_len: sub.extra.hatetris_replay_hex.length,
    },
    null,
    2
  )
);
