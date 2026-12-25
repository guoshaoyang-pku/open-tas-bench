import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { F } from "./vendor/level/types.mjs";
import {
  GAME_ID,
  COMMIT_SHA,
  TICK_RATE_HZ,
  ROOM_IDS,
  getLevelData,
  RabbitHoleEnv,
} from "./adapter.mjs";

const OUT_DIR = process.env.OUT_DIR || "/tmp/open-tas-bench/submissions/runs";
const ADAPTER_DIR = "/tmp/open-tas-bench/harness/adapters/ext_js_rabbit_hole";
fs.mkdirSync(OUT_DIR, { recursive: true });

// Compute a 2D spatial BFS distance field from the exit link tile back to every reachable cell.
function buildDistanceField(roomId, cell = 16) {
  const { level, exitCenter } = getLevelData(roomId);
  const cols = Math.ceil((level.width + 64) / cell);
  const rows = Math.ceil((level.height + 64) / cell);
  const blocked = new Uint8Array(cols * rows);
  const hazard = new Uint8Array(cols * rows);
  const dist = new Float32Array(cols * rows);
  dist.fill(1e9);

  for (let gy = 0; gy < rows; gy++) {
    const wy = gy * cell + cell * 0.5;
    for (let gx = 0; gx < cols; gx++) {
      const wx = gx * cell + cell * 0.5;
      const idx = gy * cols + gx;
      if (wx < 0 || wx > level.width || wy < 0 || wy > level.height + 20) {
        blocked[idx] = 1;
        continue;
      }
      // Check tile overlap with a small probe box
      const hits = level.tiles.filter(
        (t) => t.x < wx + 4 && t.x + t.w > wx - 4 && t.y < wy + 4 && t.y + t.h > wy - 4
      );
      for (const t of hits) {
        if (t.flags & F.HAZARD) hazard[idx] = 1;
        // Solid non-timed non-oneway tiles block straight-line BFS
        if ((t.flags & F.SOLID) && !(t.flags & F.ONEWAY) && !(t.flags & F.TIMED)) {
          blocked[idx] = 1;
        }
      }
    }
  }

  // Goal cells: just above the exit tile surface
  const qx = [];
  const qy = [];
  const ex0 = Math.max(0, Math.floor((exitCenter.x - 16) / cell));
  const ex1 = Math.min(cols - 1, Math.floor((exitCenter.x + 16) / cell));
  const ey = Math.max(0, Math.min(rows - 1, Math.floor((exitCenter.y - 10) / cell)));
  for (let gx = ex0; gx <= ex1; gx++) {
    const idx = ey * cols + gx;
    blocked[idx] = 0;
    dist[idx] = 0;
    qx.push(gx);
    qy.push(ey);
  }

  // Build reverse teleport edges for TOC doors: from destination section spawn -> door tile top
  const revTele = new Map();
  for (const t of level.tiles) {
    if (t.door && t.door.kind === "toc") {
      const dest = level.sections[t.door.section]?.spawn;
      if (!dest) continue;
      const sgx = Math.max(0, Math.min(cols - 1, Math.floor((dest.x + 6) / cell)));
      const sgy = Math.max(0, Math.min(rows - 1, Math.floor((dest.y + 9) / cell)));
      const dgx = Math.max(0, Math.min(cols - 1, Math.floor((t.x + t.w * 0.5) / cell)));
      const dgy = Math.max(0, Math.min(rows - 1, Math.floor((t.y - 6) / cell)));
      const sk = sgy * cols + sgx;
      if (!revTele.has(sk)) revTele.set(sk, []);
      revTele.get(sk).push([dgx, dgy]);
    }
  }

  // Weighted BFS (treat going DOWN as cheap, going UP slightly more expensive, TOC teleports cost 0.5)
  let head = 0;
  const dirs = [
    [1, 0, 1.0],
    [-1, 0, 1.0],
    [0, 1, 0.9],
    [0, -1, 1.4],
  ];
  while (head < qx.length) {
    const cx = qx[head];
    const cy = qy[head];
    head++;
    const cidx = cy * cols + cx;
    const cd = dist[cidx];
    for (const [dx, dy, cost] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const nidx = ny * cols + nx;
      if (blocked[nidx]) continue;
      const penalty = hazard[nidx] ? 8.0 : 0.0;
      const nd = cd + cost + penalty;
      if (nd + 1e-6 < dist[nidx]) {
        dist[nidx] = nd;
        qx.push(nx);
        qy.push(ny);
      }
    }
    const teles = revTele.get(cidx);
    if (teles) {
      for (const [tx, ty] of teles) {
        const tidx = ty * cols + tx;
        const nd = cd + 0.5;
        if (nd + 1e-6 < dist[tidx]) {
          blocked[tidx] = 0;
          dist[tidx] = nd;
          qx.push(tx);
          qy.push(ty);
        }
      }
    }
  }

  return function distToExit(x, y) {
    const gx = Math.max(0, Math.min(cols - 1, Math.floor(x / cell)));
    const gy = Math.max(0, Math.min(rows - 1, Math.floor(y / cell)));
    const d = dist[gy * cols + gx];
    if (d < 1e8) return d * cell;
    // Fallback Manhattan if inside a solid cell edge
    return Math.abs(x - exitCenter.x) + Math.abs(y - exitCenter.y) + 200;
  };
}

// Baseline reactive runner: alternates walking right/left, jumps periodically, dives if on exit.
function runBaseline(roomId, rngSeed = 42, maxTicks = 4800) {
  const env = new RabbitHoleEnv(roomId, rngSeed);
  const actions = [];
  let dir = "R";
  let lastX = env.player.x;
  let stuck = 0;

  for (let t = 0; t < maxTicks && !env.won; t++) {
    let act = dir;
    if (env.player.onGround) {
      const at = env.player.actionTile();
      if (at && (at.flags & F.LINK) && (at.flags & F.EXIT)) {
        act = "V";
      } else if (t % 90 >= 75 && t % 90 < 85) {
        act = dir === "R" ? "RJ" : "LJ";
      }
    }
    env.step(act);
    actions.push(act);
    if (Math.abs(env.player.x - lastX) < 0.05) {
      stuck++;
      if (stuck > 40) {
        dir = dir === "R" ? "L" : "R";
        stuck = 0;
      }
    } else {
      stuck = 0;
    }
    lastX = env.player.x;
  }
  return { env, actions };
}

// Frame-exact 120 Hz BFS-guided Beam Search speedrun TAS solver (0-death hard constraint).
function runBeamTas(roomId, rngSeed = 42, opts = {}) {
  const t0 = performance.now();
  const beamWidth = opts.beamWidth ?? 80;
  const macroTicks = opts.macroTicks ?? 8;
  const maxSteps = opts.maxSteps ?? 450; // up to 3600 ticks (30s @ 120 Hz)
  const distFn = buildDistanceField(roomId, 16);
  const { exitCenter } = getLevelData(roomId);

  const initEnv = new RabbitHoleEnv(roomId, rngSeed);
  let beam = [
    {
      env: initEnv,
      actions: [],
      h: distFn(initEnv.player.cx, initEnv.player.y + initEnv.player.h * 0.5),
    },
  ];

  const expandActions = ["R", "L", "D", "RJ", "LJ", "J", "N", "U", "V"];
  let bestWin = null;
  let bestAny = beam[0];
  let bestHSeen = bestAny.h;
  let stagnant = 0;

  for (let stepIdx = 0; stepIdx < maxSteps; stepIdx++) {
    const nextBuckets = new Map();
    for (const node of beam) {
      if (node.env.won) continue;
      for (const act of expandActions) {
        const c = node.env.clone();
        const seq = [];
        let died = false;
        for (let k = 0; k < macroTicks; k++) {
          // Instant exact-frame exit dive check
          if (c.player.onGround) {
            const at = c.player.actionTile();
            if (at && (at.flags & F.LINK) && (at.flags & F.EXIT)) {
              c.step("V");
              seq.push("V");
              break;
            }
          }
          c.step(act);
          seq.push(act);
          if (c.deaths > node.env.deaths) {
            died = true;
            break;
          }
          if (c.won) break;
        }
        if (died) continue;

        const fullActions = node.actions.concat(seq);
        if (c.won) {
          if (!bestWin || c.ticks < bestWin.env.ticks) {
            bestWin = { env: c, actions: fullActions, h: 0 };
          }
          continue;
        }

        const p = c.player;
        const h = distFn(p.cx, p.y + p.h * 0.5);
        // Trust BFS-with-TOC-teleports distance field; reward keeping safe height/momentum near hazards
        const euclid = Math.hypot(p.cx - exitCenter.x, p.y + p.h - exitCenter.y);
        let hazPen = 0;
        const nearHaz = c.level.tiles.some(
          (t) => (t.flags & F.HAZARD) && t.x < p.cx + 12 && t.x + t.w > p.cx - 12 && t.y >= p.y + p.h - 2 && t.y - (p.y + p.h) < 36
        );
        if (nearHaz && p.vy > 0) hazPen = 80;
        const rank = -(h * 4.0) - (h < 180 ? euclid * 0.2 : 0) + c.sources * 15 - c.ticks * 0.05 - hazPen;

        const cand = { env: c, actions: fullActions, h, rank };
        if (h < bestAny.h) bestAny = cand;

        const bx = Math.floor(p.x / 10);
        const by = Math.floor(p.y / 10);
        const bvx = Math.round(p.vx / 60);
        const bvy = Math.round(p.vy / 90);
        const key = `${bx},${by},${bvx},${bvy},${p.onGround ? 1 : 0},${p.climbing ? 1 : 0}`;
        const prev = nextBuckets.get(key);
        if (!prev || cand.rank > prev.rank) {
          nextBuckets.set(key, cand);
        }
      }
    }

    if (bestWin) {
      // Stop once we have a guaranteed 0-death win at this macro step
      break;
    }

    const candidates = Array.from(nextBuckets.values());
    if (candidates.length === 0) break;
    candidates.sort((a, b) => b.rank - a.rank);

    if (candidates[0].h < bestHSeen - 1) {
      bestHSeen = candidates[0].h;
      stagnant = 0;
    } else {
      stagnant++;
    }
    if (stagnant > 120) break;
    // Diversity: reserve top 30% for highest-y/airborne velocity diversity, rest pure best rank
    const nextBeam = candidates.slice(0, Math.floor(beamWidth * 0.65));
    const seen = new Set(nextBeam);
    // Reserve slots for airborne high-velocity states (spring super-jumps) ignoring temporary altitude gain
    const byAir = candidates
      .filter((c) => !c.env.player.onGround)
      .sort((a, b) => {
        const ax = Math.abs(a.env.player.cx - exitCenter.x) + Math.max(0, Math.abs(a.env.player.y - exitCenter.y) - 180) * 2;
        const bx = Math.abs(b.env.player.cx - exitCenter.x) + Math.max(0, Math.abs(b.env.player.y - exitCenter.y) - 180) * 2;
        return ax - bx;
      });
    for (const c of byAir) {
      if (nextBeam.length >= beamWidth) break;
      if (!seen.has(c)) {
        nextBeam.push(c);
        seen.add(c);
      }
    }
    for (const c of candidates) {
      if (nextBeam.length >= beamWidth) break;
      if (!seen.has(c)) {
        nextBeam.push(c);
        seen.add(c);
      }
    }
    beam = nextBeam;
  }

  const chosen = bestWin ?? bestAny;
  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));
  return { env: chosen.env, actions: chosen.actions, solved: !!bestWin, searchElapsedSec: elapsedSec };
}

// Strict double-run replay verification from scratch
function doubleRunVerify(roomId, rngSeed, actions) {
  const t0 = performance.now();
  const r1 = new RabbitHoleEnv(roomId, rngSeed);
  for (const a of actions) r1.step(a);
  const s1 = r1.stateSummary(actions);
  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(5));

  const r2 = new RabbitHoleEnv(roomId, rngSeed);
  for (const a of actions) r2.step(a);
  const s2 = r2.stateSummary(actions);

  const match = s1.determinism_hash === s2.determinism_hash;
  if (!match) {
    throw new Error(`DETERMINISM MISMATCH on ${roomId}: ${s1.determinism_hash} vs ${s2.determinism_hash}`);
  }
  return { env: r1, summary: s1, match, replayElapsedSec: elapsedSec };
}

function writeSubmission({ roomId, agentId, rngSeed, actions, env, summary, extra = {} }) {
  const fileName = `${GAME_ID}_${roomId}_${agentId}_seed${rngSeed}.json`;
  const filePath = path.join(OUT_DIR, fileName);
  const doc = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: roomId,
    rng_seed: rngSeed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: env.score(),
    frames_or_moves: env.ticks,
    metric_label: "score (100000*won + 500*sources - 50000*deaths - ticks)",
    higher_is_better: true,
    determinism_hash: summary.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `${roomId} ${agentId}: won=${env.won}, ticks=${env.ticks}, deaths=${env.deaths}, sources=${env.sources}/${env.level.coins.length}, rng_calls=0`,
    extra: {
      solved: env.won,
      deaths: env.deaths,
      first_death_tick: env.firstDeathTick,
      sources: env.sources,
      total_coins: env.level.coins.length,
      enemies_alive: env.enemies.filter((e) => e.alive).length,
      total_enemies: env.enemies.length,
      final_x: Number(env.player.x.toFixed(4)),
      final_y: Number(env.player.y.toFixed(4)),
      exit_x: Number(env.exitCenter.x.toFixed(2)),
      exit_y: Number(env.exitCenter.y.toFixed(2)),
      rng_calls: 0,
      actions_sha256: summary.actions_sha256,
      upstream_repo: "https://github.com/brennengreen/rabbit-hole",
      upstream_license: "MIT",
      ...extra,
    },
  };
  fs.writeFileSync(filePath, JSON.stringify(doc, null, 2) + "\n", "utf8");
  return { fileName, filePath, doc };
}

const report = {
  game_id: GAME_ID,
  upstream_repo: "brennengreen/rabbit-hole",
  upstream_license: "MIT",
  commit_sha: COMMIT_SHA,
  tick_rate_hz: TICK_RATE_HZ,
  rooms: [],
  generated_files: [],
};

for (const roomId of ROOM_IDS) {
  console.log(`\n=== ${roomId} ===`);
  // 1. Baseline
  const base = runBaseline(roomId, 42, 3600);
  const baseVer = doubleRunVerify(roomId, 42, base.actions);
  const baseOut = writeSubmission({
    roomId,
    agentId: "baseline_naive_descent",
    rngSeed: 42,
    actions: base.actions,
    env: baseVer.env,
    summary: baseVer.summary,
    extra: {
      policy_description: "Reactive alternating L/R walk with periodic jumps and exit dive.",
      replay_elapsed_sec: baseVer.replayElapsedSec,
    },
  });
  console.log(
    `  BASE: won=${baseVer.env.won} ticks=${baseVer.env.ticks} deaths=${baseVer.env.deaths} sources=${baseVer.env.sources} sha=${baseVer.summary.determinism_hash.slice(0, 19)}`
  );

  // 2. Frame-exact BFS-guided Beam Search TAS
  const beamWidth = roomId === "room_4_gauntlet" ? 120 : roomId === "room_3_multi_section" ? 160 : 80;
  const maxSteps = roomId === "room_4_gauntlet" ? 600 : roomId === "room_3_multi_section" ? 500 : 350;
  const tas = runBeamTas(roomId, 42, { beamWidth: Math.max(beamWidth, 100), macroTicks: 8, maxSteps: Math.min(maxSteps, 450) });
  const tasVer = doubleRunVerify(roomId, 42, tas.actions);
  const tasOut = writeSubmission({
    roomId,
    agentId: "tas_beam_speedrun",
    rngSeed: 42,
    actions: tas.actions,
    env: tasVer.env,
    summary: tasVer.summary,
    extra: {
      policy_description: `Frame-exact 120 Hz BFS-guided physics beam search (width=${beamWidth}, macro=8 ticks, 0-death hard constraint).`,
      search_elapsed_sec: tas.searchElapsedSec,
      replay_elapsed_sec: tasVer.replayElapsedSec,
    },
  });
  console.log(
    `  TAS : won=${tasVer.env.won} ticks=${tasVer.env.ticks} deaths=${tasVer.env.deaths} sources=${tasVer.env.sources} search=${tas.searchElapsedSec}s sha=${tasVer.summary.determinism_hash.slice(0, 19)}`
  );

  report.rooms.push({
    room_id: roomId,
    baseline: {
      file: baseOut.fileName,
      won: baseVer.env.won,
      ticks: baseVer.env.ticks,
      deaths: baseVer.env.deaths,
      sources: baseVer.env.sources,
      score: baseVer.env.score(),
      determinism_hash: baseVer.summary.determinism_hash,
      actions_sha256: baseVer.summary.actions_sha256,
      double_run_match: baseVer.match,
    },
    tas: {
      file: tasOut.fileName,
      won: tasVer.env.won,
      ticks: tasVer.env.ticks,
      deaths: tasVer.env.deaths,
      sources: tasVer.env.sources,
      score: tasVer.env.score(),
      determinism_hash: tasVer.summary.determinism_hash,
      actions_sha256: tasVer.summary.actions_sha256,
      double_run_match: tasVer.match,
      search_elapsed_sec: tas.searchElapsedSec,
    },
  });
  report.generated_files.push(baseOut.fileName, tasOut.fileName);
}

fs.writeFileSync(path.join(ADAPTER_DIR, "summary.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
console.log("\nSUMMARY WRITTEN TO", path.join(ADAPTER_DIR, "summary.json"));
