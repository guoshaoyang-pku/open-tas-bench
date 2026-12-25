'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const {
  createBombermanEnv,
  CLEAR_TARGET,
  PINNED_SHA,
  TICK_RATE_HZ,
  TILE_SIZE,
  CANVAS_W,
  CANVAS_H,
} = require('../ext_js_bomberman/adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const OUT_DIR = __dirname;
const GAME_ID = 'ext_js_bomberman_sweep';
const AGENT_ID = 'bomb_sweep_avoidance';
const SEEDS = [42, 99];
const COLS = CANVAS_W / TILE_SIZE; // 17
const ROWS = CANVAS_H / TILE_SIZE; // 9
const DIRS = [
  { tok: 'U', dc: 0, dr: -1 },
  { tok: 'D', dc: 0, dr: 1 },
  { tok: 'L', dc: -1, dr: 0 },
  { tok: 'R', dc: 1, dr: 0 },
];

function sha256Str(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function key(c, r) {
  return r * COLS + c;
}

function inBounds(c, r) {
  return c >= 0 && c < COLS && r >= 0 && r < ROWS;
}

function tileOfCoord(x, y) {
  return {
    c: Math.max(0, Math.min(COLS - 1, Math.floor(x / TILE_SIZE))),
    r: Math.max(0, Math.min(ROWS - 1, Math.floor(y / TILE_SIZE))),
  };
}

function blastTilesOf(bc, br, solidSet) {
  const out = [{ c: bc, r: br }];
  for (const d of DIRS) {
    const nc = bc + d.dc;
    const nr = br + d.dr;
    if (!inBounds(nc, nr)) continue;
    if (solidSet.has(key(nc, nr))) continue;
    out.push({ c: nc, r: nr });
  }
  return out;
}

function buildGrid(state) {
  const solidSet = new Set();
  for (const b of state.blocks) {
    solidSet.add(key(Math.round(b.x / TILE_SIZE), Math.round(b.y / TILE_SIZE)));
  }
  const breakableSet = new Set();
  for (const b of state.breakableSample) {
    breakableSet.add(key(Math.round(b.x / TILE_SIZE), Math.round(b.y / TILE_SIZE)));
  }
  const bombTileSet = new Set();
  const dangerTicks = new Float32Array(COLS * ROWS);
  dangerTicks.fill(Infinity);
  const targetedBreakables = new Set();

  for (const h of state.activeBombs) {
    const bc = Math.round(h.tileX / TILE_SIZE);
    const br = Math.round(h.tileY / TILE_SIZE);
    bombTileSet.add(key(bc, br));
    const blast = blastTilesOf(bc, br, solidSet);
    for (const bt of blast) {
      const k = key(bt.c, bt.r);
      if (h.ticksLeft < dangerTicks[k]) dangerTicks[k] = h.ticksLeft;
      if (breakableSet.has(k)) targetedBreakables.add(k);
    }
  }
  return { solidSet, breakableSet, bombTileSet, dangerTicks, targetedBreakables };
}

function isBlockedAt(x, y, nx, ny, w, h, blocks, breakables, bombs) {
  // Exact upstream Player bounds: moveUp requires y>3, moveLeft requires x>3
  if (nx < x && x <= 3) return true;
  if (ny < y && y <= 3) return true;
  if (nx > x && x >= CANVAS_W - w) return true;
  if (ny > y && y >= CANVAS_H - h) return true;

  const speed = 3;
  const checkList = [...blocks, ...breakables];
  for (const b of checkList) {
    if (nx > x) {
      if ((b.x - speed <= x + w && x + w <= b.x) &&
        ((b.y < y && y < b.y + TILE_SIZE) || (b.y < y + h && y + h < b.y + TILE_SIZE))) return true;
    } else if (nx < x) {
      if ((x <= b.x + TILE_SIZE + speed && x >= b.x + TILE_SIZE) &&
        ((b.y < y && y < b.y + TILE_SIZE) || (b.y < y + h && y + h < b.y + TILE_SIZE))) return true;
    } else if (ny < y) {
      if ((y <= b.y + TILE_SIZE + speed && y >= b.y + TILE_SIZE) &&
        ((b.x < x && x < b.x + TILE_SIZE) || (b.x < x + w && x + w < b.x + TILE_SIZE))) return true;
    } else if (ny > y) {
      if ((y + h <= b.y && y + h >= b.y - speed) &&
        ((b.x < x && x < b.x + TILE_SIZE) || (b.x < x + w && x + w < b.x + TILE_SIZE))) return true;
    }
  }
  if (bombs) {
    for (const bomb of bombs) {
      const bx = bomb.x;
      const by = bomb.y;
      const bw = 25;
      const bh = 25;
      if (ny < y) {
        if ((by + bh + speed > y) && (by + bh + speed <= y + h) && (bx + bw > x) && (bx < x + w)) return true;
      } else if (ny > y) {
        if ((y + h + speed > by) && (y + h + speed <= by + bh) && (bx + bw > x) && (bx < x + w)) return true;
      } else if (nx > x) {
        if ((x + w + speed >= bx) && (x + w + speed <= bx + bw) && (by + bh > y) && (by < y + h)) return true;
      } else if (nx < x) {
        if ((bx + bw + speed >= x) && (bx + bw + speed <= x + w) && (by + bh > y) && (by < y + h)) return true;
      }
    }
  }
  return false;
}

function bfsDistances(startC, startR, grid, extraDanger = null) {
  const dist = new Int16Array(COLS * ROWS);
  dist.fill(-1);
  const parent = new Int16Array(COLS * ROWS);
  parent.fill(-1);
  const q = [];
  const sk = key(startC, startR);
  dist[sk] = 0;
  q.push({ c: startC, r: startR });

  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    const ck = key(cur.c, cur.r);
    const cd = dist[ck];
    for (const d of DIRS) {
      const nc = cur.c + d.dc;
      const nr = cur.r + d.dr;
      if (!inBounds(nc, nr)) continue;
      const nk = key(nc, nr);
      if (dist[nk] !== -1) continue;
      if (grid.solidSet.has(nk) || grid.breakableSet.has(nk)) continue;
      if (grid.bombTileSet.has(nk)) continue;
      const estTicks = (cd + 1) * 24;
      if (grid.dangerTicks[nk] <= estTicks + 14) continue;
      if (extraDanger && extraDanger.has(nk) && 180 <= estTicks + 14) continue;
      dist[nk] = cd + 1;
      parent[nk] = ck;
      q.push({ c: nc, r: nr });
    }
  }
  return { dist, parent, q };
}

function firstStepToward(startKey, targetKey, parent) {
  let cur = targetKey;
  if (cur === startKey || parent[cur] === -1) return null;
  while (parent[cur] !== startKey && parent[cur] !== -1) {
    cur = parent[cur];
  }
  return { c: cur % COLS, r: Math.floor(cur / COLS) };
}

function countNewBreakables(bc, br, grid) {
  let cnt = 0;
  for (const d of DIRS) {
    const nc = bc + d.dc;
    const nr = br + d.dr;
    if (!inBounds(nc, nr)) continue;
    const nk = key(nc, nr);
    if (grid.breakableSet.has(nk) && !grid.targetedBreakables.has(nk)) cnt++;
  }
  return cnt;
}

function predictBombTile(p1) {
  return tileOfCoord(p1.x + 30, p1.y + 47.5);
}

function hasSafeEscape(startC, startR, bc, br, grid, minSpare = 40) {
  const extraDanger = new Set();
  for (const bt of blastTilesOf(bc, br, grid.solidSet)) {
    extraDanger.add(key(bt.c, bt.r));
  }
  const { dist, q } = bfsDistances(startC, startR, grid, extraDanger);
  for (const node of q) {
    const k = key(node.c, node.r);
    if (grid.dangerTicks[k] < Infinity) continue;
    if (extraDanger.has(k)) continue;
    if (dist[k] * 24 + minSpare < 180) {
      return { ok: true, safeTile: node, dist: dist[k] };
    }
  }
  return { ok: false };
}

function p2HitByBlast(bc, br, p2, solidSet) {
  const p2t = tileOfCoord(p2.x + 2, p2.y + 2);
  const p2t2 = tileOfCoord(p2.x + p2.width - 2, p2.y + p2.height - 2);
  for (const bt of blastTilesOf(bc, br, solidSet)) {
    if ((bt.c === p2t.c && bt.r === p2t.r) || (bt.c === p2t2.c && bt.r === p2t2.r)) {
      return true;
    }
  }
  return false;
}

function steerToPoint(p1, tx, ty, state, dangerTicks, allowDanger = false) {
  const dirs = [
    { tok: 'U', dx: 0, dy: -p1.speed },
    { tok: 'D', dx: 0, dy: p1.speed },
    { tok: 'L', dx: -p1.speed, dy: 0 },
    { tok: 'R', dx: p1.speed, dy: 0 },
  ];
  const curTile = tileOfCoord(p1.x + p1.width / 2, p1.y + p1.height / 2);
  const curDanger = dangerTicks[key(curTile.c, curTile.r)];
  let bestTok = 'N';
  let bestScore = -Infinity;

  for (const d of dirs) {
    const nx = p1.x + d.dx;
    const ny = p1.y + d.dy;
    if (nx < 3 || ny < 3 || nx + p1.width > CANVAS_W - 2 || ny + p1.height > CANVAS_H - 2) continue;
    if (isBlockedAt(p1.x, p1.y, nx, ny, p1.width, p1.height, state.blocks, state.breakableSample, null)) {
      continue;
    }
    const tC = tileOfCoord(nx + p1.width / 2, ny + p1.height / 2);
    const tTL = tileOfCoord(nx + 2, ny + 2);
    const nextD = Math.min(dangerTicks[key(tC.c, tC.r)], dangerTicks[key(tTL.c, tTL.r)]);
    const dist = Math.abs(nx - tx) + Math.abs(ny - ty);
    let score = -dist;
    if (!allowDanger && nextD < 150 && nextD < curDanger) {
      score -= (180 - nextD) * 5;
    }
    if (score > bestScore) {
      bestScore = score;
      bestTok = d.tok;
    }
  }
  return bestTok;
}


function tileOpenDegree(c, r, grid) {
  let deg = 0;
  for (const d of DIRS) {
    const nc = c + d.dc;
    const nr = r + d.dr;
    if (!inBounds(nc, nr)) continue;
    const nk = key(nc, nr);
    if (grid.solidSet.has(nk) || grid.breakableSet.has(nk) || grid.bombTileSet.has(nk)) continue;
    deg++;
  }
  return deg;
}

function makeBombSweepPolicy() {
  let lastPlantTick = -999;

  return function bombSweepPolicy(state) {
    const p1 = state.playerOne;
    const p2 = state.playerTwo;

    // Recover immediately if upstream adjustForBombDeployment pushed P1 off the top/left edge

    const grid = buildGrid(state);
    const p1CenterTile = tileOfCoord(p1.cx, p1.cy);
    const p1TopLeftTile = tileOfCoord(p1.x + 2, p1.y + 2);
    const p1BotRightTile = tileOfCoord(p1.x + p1.width - 2, p1.y + p1.height - 2);
    const curKey = key(p1CenterTile.c, p1CenterTile.r);

    const curDanger = Math.min(
      grid.dangerTicks[key(p1TopLeftTile.c, p1TopLeftTile.r)],
      grid.dangerTicks[key(p1BotRightTile.c, p1BotRightTile.r)],
      grid.dangerTicks[curKey]
    );

    const pendingTotal = state.blocksDestroyed + grid.targetedBreakables.size;
    const huntMode = state.blocksDestroyed >= CLEAR_TARGET.min_blocks_destroyed || state.tick >= 3050;
    const canPlant = (state.tick - lastPlantTick) >= 22;

    const p2Tile = tileOfCoord(p2.cx, p2.cy);
    const { dist, parent, q } = bfsDistances(p1CenterTile.c, p1CenterTile.r, grid, null);

    // 2. Blast avoidance: if standing in ANY active bomb's blast zone, flee to best safe tile (prefer high degree)
    if (curDanger < 170) {
      let bestSafe = null;
      let bestScore = -Infinity;
      for (const node of q) {
        const k = key(node.c, node.r);
        if (grid.dangerTicks[k] < Infinity) continue;
        const deg = tileOpenDegree(node.c, node.r, grid);
        const s = deg * 10 - dist[k] * 4;
        if (s > bestScore) {
          bestScore = s;
          bestSafe = node;
        }
      }
      if (bestSafe) {
        const step = firstStepToward(curKey, key(bestSafe.c, bestSafe.r), parent);
        const target = step || bestSafe;
        const ty = target.r * TILE_SIZE + 17;
        return steerToPoint(p1, target.c * TILE_SIZE + 17, ty, state, grid.dangerTicks, false);
      }
      let bestTok = 'N';
      let bestD = curDanger;
      for (const d of [
        { tok: 'U', dx: 0, dy: -p1.speed },
        { tok: 'D', dx: 0, dy: p1.speed },
        { tok: 'L', dx: -p1.speed, dy: 0 },
        { tok: 'R', dx: p1.speed, dy: 0 },
      ]) {
        const nx = p1.x + d.dx;
        const ny = p1.y + d.dy;
        if (isBlockedAt(p1.x, p1.y, nx, ny, p1.width, p1.height, state.blocks, state.breakableSample, state.activeBombs)) continue;
        const t = tileOfCoord(nx + p1.width / 2, ny + p1.height / 2);
        const dt = grid.dangerTicks[key(t.c, t.r)];
        if (dt > bestD) {
          bestD = dt;
          bestTok = d.tok;
        }
      }
      return bestTok;
    }

    // 1. Opportunistic bomb planting if we can escape safely (multi-bomb sweep!)
    if (canPlant) {
      const bt = predictBombTile(p1);
      const bk = key(bt.c, bt.r);
      const alreadyBombHere = grid.bombTileSet.has(bk);
      const aligned = (p1.y >= p1CenterTile.r * TILE_SIZE + 3 && p1.y <= p1CenterTile.r * TILE_SIZE + 30);

      if (!alreadyBombHere && aligned && bt.c === p1CenterTile.c && bt.r === p1CenterTile.r) {
        const hitsP2 = p2HitByBlast(bt.c, bt.r, p2, grid.solidSet);
        const p2Dist = Math.abs(bt.c - p2Tile.c) + Math.abs(bt.r - p2Tile.r);
        const newBreaks = countNewBreakables(bt.c, bt.r, grid);

        const wantPlantSweep = !huntMode && pendingTotal < CLEAR_TARGET.min_blocks_destroyed && newBreaks >= 1 && p2Dist >= 3 && !hitsP2;
        const wantPlantHunt = huntMode && (hitsP2 || p2Dist <= 2 || newBreaks >= 1);

        if (wantPlantSweep || wantPlantHunt) {
          const esc = hasSafeEscape(p1CenterTile.c, p1CenterTile.r, bt.c, bt.r, grid, 45);
          if (esc.ok) {
            lastPlantTick = state.tick;
            return 'B';
          }
        }
      }
    }

    // 3. Target selection via BFS (prefer open corridors & high new breakables per distance)
    let targetKey = -1;
    let bestScore = -Infinity;

    if (huntMode) {
      for (const node of q) {
        const k = key(node.c, node.r);
        if (grid.dangerTicks[k] < Infinity) continue;
        const p2d = Math.abs(node.c - p2Tile.c) + Math.abs(node.r - p2Tile.r);
        const nb = countNewBreakables(node.c, node.r, grid);
        const s = -p2d * 10 - dist[k] * 1.2 + (p2d <= 1 ? 50 : 0) + nb * 0.5;
        if (s > bestScore) {
          bestScore = s;
          targetKey = k;
        }
      }
    } else {
      for (const node of q) {
        const k = key(node.c, node.r);
        if (grid.dangerTicks[k] < Infinity) continue;
        const p2d = Math.abs(node.c - p2Tile.c) + Math.abs(node.r - p2Tile.r);
        if (p2d < 3) continue;
        const nb = countNewBreakables(node.c, node.r, grid);
        if (nb === 0) continue;
        const s = nb * 18 - dist[k] * 2.5 - (p2d < 4 ? 10 : 0);
        if (s > bestScore) {
          bestScore = s;
          targetKey = k;
        }
      }
    }

    if (targetKey === -1) {
      let bestSafe = null;
      let bestSafeScore = -Infinity;
      for (const node of q) {
        const k = key(node.c, node.r);
        if (grid.dangerTicks[k] < Infinity) continue;
        const deg = tileOpenDegree(node.c, node.r, grid);
        const s = deg * 10 - dist[k] * 2;
        if (s > bestSafeScore) {
          bestSafeScore = s;
          bestSafe = node;
        }
      }
      if (bestSafe) targetKey = key(bestSafe.c, bestSafe.r);
    }

    if (targetKey === -1) return 'N';

    if (targetKey === curKey) {
      const targetY = p1CenterTile.r * TILE_SIZE + 17;
      return steerToPoint(p1, p1CenterTile.c * TILE_SIZE + 17, targetY, state, grid.dangerTicks, false);
    }

    const step = firstStepToward(curKey, targetKey, parent);
    if (!step) return 'N';
    const targetY = step.r * TILE_SIZE + 17;
    return steerToPoint(p1, step.c * TILE_SIZE + 17, targetY, state, grid.dangerTicks, false);
  };
}

function runEpisode(policyFn, seed, maxTicks) {
  const env = createBombermanEnv({ seed, tickRateHz: TICK_RATE_HZ });
  const actions = [];
  let state = env.getState();

  while (state.tick < maxTicks && state.play && !state.solved) {
    const act = policyFn(state);
    actions.push(act);
    state = env.step(act);
  }
  const digest = env.stateDigest();
  return { state, actions, digest, upstreamClasses: env.upstreamClasses };
}

function replayEpisode(actions, seed) {
  const env = createBombermanEnv({ seed, tickRateHz: TICK_RATE_HZ });
  let state = env.getState();
  for (let i = 0; i < actions.length; i++) {
    state = env.step(actions[i]);
  }
  return { state, digest: env.stateDigest() };
}

function runSeed(seed) {
  const t0 = Date.now();
  const r1 = runEpisode(makeBombSweepPolicy(), seed, CLEAR_TARGET.max_ticks);
  const r2 = replayEpisode(r1.actions, seed);
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(4));

  if (r1.digest !== r2.digest) {
    throw new Error(`Determinism mismatch seed=${seed}: ${r1.digest} vs ${r2.digest}`);
  }
  if (r1.state.score !== r2.state.score || r1.state.tick !== r2.state.tick) {
    throw new Error(`State mismatch seed=${seed}: score/tick diverged`);
  }

  const s = r1.state;
  const actionsSha = sha256Str(JSON.stringify(r1.actions));
  const record = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: CLEAR_TARGET.level_id,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: r1.actions,
    final_score: s.score,
    frames_or_moves: s.tick,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: r1.digest,
    agent_id: AGENT_ID,
    verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    verified_double_run: true,
    notes: `Deterministic BFS multi-bomb sweep + blast-avoidance agent targeting ${CLEAR_TARGET.level_id} (seed=${seed}, 60 Hz Node VM, reusing ext_js_bomberman/adapter.js read-only). Unmodified upstream ends game immediately when P2 self-KOs (tick 739 seed=42, tick 321 seed=99).`,
    extra: {
      solved: s.solved,
      clear_target: CLEAR_TARGET,
      blocks_total: s.blocksTotal,
      blocks_remaining: s.blocksRemaining,
      blocks_destroyed: s.blocksDestroyed,
      enemy_ko: s.enemyKo,
      explosions_triggered: s.explosionsTriggered,
      p1_bombs_planted: s.p1BombsPlanted,
      p2_bombs_planted: s.p2BombsPlanted,
      hazard_bombs_planted: s.hazardBombsPlanted,
      alive_end: s.playerOne.alive,
      first_death_tick: s.firstDeathTick,
      p2_death_tick: s.p2DeathTick,
      time_left: s.timeLeft,
      game_over: !s.play,
      upstream_player_one_score: s.playerOneScoreUpstream,
      upstream_player_two_score: s.playerTwoScoreUpstream,
      upstream_classes: r1.upstreamClasses,
      actions_sha256: actionsSha,
      rng_type: 'LCG_1664525_1013904223',
      upstream_repo: 'https://github.com/roscalabrin/bomberman',
      reused_adapter: 'harness/adapters/ext_js_bomberman/adapter.js',
      assets_redistributed: false,
    },
  };

  const outPath = path.join(RUNS_DIR, `${GAME_ID}_${AGENT_ID}_seed${seed}.json`);
  fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + '\n', 'utf8');
  return { outPath, record, elapsedSec };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const runs = [];
  for (const seed of SEEDS) {
    const { outPath, record, elapsedSec } = runSeed(seed);
    const e = record.extra;
    runs.push({
      name: `${AGENT_ID}_seed${seed}`,
      agent_id: AGENT_ID,
      seed,
      replay_file: path.relative(ROOT, outPath),
      solved: e.solved,
      final_score: record.final_score,
      blocks_destroyed: e.blocks_destroyed,
      blocks_total: e.blocks_total,
      enemy_ko: e.enemy_ko,
      explosions_triggered: e.explosions_triggered,
      p1_bombs_planted: e.p1_bombs_planted,
      p2_bombs_planted: e.p2_bombs_planted,
      hazard_bombs_planted: e.hazard_bombs_planted,
      alive_end: e.alive_end,
      first_death_tick: e.first_death_tick,
      p2_death_tick: e.p2_death_tick,
      frames_or_moves: record.frames_or_moves,
      actions_sha256: e.actions_sha256,
      determinism_hash: record.determinism_hash,
      verified_double_run: record.verified_double_run,
      elapsed_sec: elapsedSec,
    });
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: 'https://github.com/roscalabrin/bomberman',
    commit_sha: PINNED_SHA,
    upstream_license: 'MIT',
    reused_adapter: 'harness/adapters/ext_js_bomberman/adapter.js (read-only)',
    level_id: CLEAR_TARGET.level_id,
    clear_target: CLEAR_TARGET,
    seeds: SEEDS,
    seed99_diverged: runs.length >= 2 && runs[0].determinism_hash !== runs[1].determinism_hash,
    tick_rate_hz: TICK_RATE_HZ,
    generated_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    runs,
  };

  fs.writeFileSync(path.join(OUT_DIR, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  main();
}
