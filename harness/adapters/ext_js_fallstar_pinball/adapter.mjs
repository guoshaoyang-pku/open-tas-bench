import crypto from 'node:crypto';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const UPSTREAM_REPO = 'Charbo23/fallstar';
const UPSTREAM_COMMIT = '65a6eff43340ddcd6b44272f2ae864ae558d1892';
const GAME_ID = 'ext_js_fallstar_pinball';
const LICENSE = 'MIT';
const TICK_RATE_HZ = 125; // dt = 0.008s = 2 * SLICE (0.004s) = 8 * STEP (0.001s)
const DT = 1 / TICK_RATE_HZ;
const MAX_SECONDS_DEFAULT = 900;
const HOME_HIT = 99;
const LATE = 0.85;

// CLI: node --experimental-transform-types adapter.mjs <repoDir> <outDir> [summaryOut] [maxSeconds] [seedsCsv]
const args = process.argv.slice(2);
const repoDir = path.resolve(args[0] || '/dev/shm/fallstar_pinball_work/repo');
const outDir = path.resolve(args[1] || '/dev/shm/fallstar_pinball_work/runs');
const summaryOut = args[2] ? path.resolve(args[2]) : null;
const maxSeconds = args[3] !== undefined ? Number(args[3]) : MAX_SECONDS_DEFAULT;
const seeds = args[4] ? args[4].split(',').map(Number).filter((n) => Number.isFinite(n)) : [1, 42, 1337];

fs.mkdirSync(outDir, { recursive: true });

// Resolve extensionless TypeScript imports in unmodified upstream sources.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL &&
      context.parentURL.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const directTs = path.resolve(parentDir, specifier + '.ts');
      if (fs.existsSync(directTs)) {
        return { url: pathToFileURL(directTs).href, shortCircuit: true };
      }
      const indexTs = path.resolve(parentDir, specifier, 'index.ts');
      if (fs.existsSync(indexTs)) {
        return { url: pathToFileURL(indexTs).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const gameMod = await import(pathToFileURL(path.join(repoDir, 'src/game.ts')).href);
const tableMod = await import(pathToFileURL(path.join(repoDir, 'src/table.ts')).href);
const { Game, RULES } = gameMod;
const { AIM, STAR_IDS } = tableMod;

function sha256(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function round6(v) {
  return Math.round(v * 1e6) / 1e6;
}

// Deterministic seeded PRNG (Lehmer LCG matching upstream tests/players.ts)
function makeRng(seed) {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => ((s = (s * 48271) % 2147483647) / 2147483647);
}

// Defensively patch Math.random with seeded PRNG per run so no stray call can leak nondeterminism.
function withSeededRandom(seed, fn) {
  const origRandom = Math.random;
  Math.random = makeRng(seed);
  try {
    return fn();
  } finally {
    Math.random = origRandom;
  }
}

function createSeededGame(seed) {
  const g = new Game();
  g.world.seed = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return g;
}

function snapshotState(g, ticks) {
  return {
    ticks,
    phase: g.phase,
    score: g.score,
    night: g.night,
    balls_left: g.balls,
    lit: g.lit.map((v) => (v ? 1 : 0)).join(''),
    gates: g.gates.map((v) => (v ? 1 : 0)).join(''),
    gifts: g.gifts,
    double_left: round6(g.doubleLeft),
    next: g.next,
    aim: g.aim,
    world_seed: g.world.seed,
    ball_count: g.world.balls.length,
    balls: g.world.balls.map((b) => ({
      x: round6(b.x),
      y: round6(b.y),
      vx: round6(b.vx),
      vy: round6(b.vy),
      spin: round6(b.spin),
    })),
  };
}

// Action-recording wrapper around Game so every press/release is logged with its exact tick.
function makeRecorder(g) {
  const actions = [];
  const down = new Set();
  let currentTick = 0;

  return {
    actions,
    setTick(t) {
      currentTick = t;
    },
    isDown(c) {
      return down.has(c);
    },
    press(c) {
      if (down.has(c)) return;
      down.add(c);
      actions.push({ tick: currentTick, action: 'press', control: c });
      g.press(c);
    },
    release(c) {
      if (!down.delete(c)) return;
      actions.push({ tick: currentTick, action: 'release', control: c });
      g.release(c);
    },
    releaseAll() {
      for (const c of [...down]) {
        actions.push({ tick: currentTick, action: 'release', control: c });
        g.release(c);
      }
      down.clear();
    },
  };
}

// Compute first star/home hit if flipper on `side` is raised immediately from `from`.
function predictShot(g, from, side, assist = false) {
  const w = from.clone();
  w.hold(side, true);
  w.events.length = 0;
  let y = w.ball.y;
  for (let i = 0; i < 700; i++) {
    w.step();
    if (assist && y < 4.6 && w.ball.y >= 4.6) g.assist(w.ball);
    y = w.ball.y;
    const hit = w.events.find(
      (e) => e.type !== 'flipper' && (e.id !== 'home' || g.open) && !e.id.startsWith('kick') && !e.id.startsWith('gate')
    );
    if (hit) {
      return hit.id === 'home' ? HOME_HIT : STAR_IDS.indexOf(hit.id);
    }
    w.events.length = 0;
  }
  return -1;
}

const GIFT_PRIORITY = ['guard', 'double', 'lamp', 'meteor', 'steady', 'star'];

function runPolicy(policy, seed, maxSec) {
  return withSeededRandom(seed, () => {
    const rnd = makeRng(seed);
    const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7;
    const g = createSeededGame(seed);
    const rec = makeRecorder(g);
    const maxTicks = Math.round(maxSec * TICK_RATE_HZ);

    const ERROR = policy === 'upstream_expert_ai' ? 0.018 : 0;
    const LAPSE = policy === 'upstream_expert_ai' ? 0.03 : 0;
    const NOTICE = policy === 'upstream_expert_ai' ? 0.95 : policy === 'tas_exact_lookahead' ? 1.0 : 0;

    const hold = { left: 0, right: 0 };
    const plan = { left: -1, right: -1 };
    const seen = { left: -9, right: -9 };
    let plungeTargetTicks = -1;
    let plungeHeldTicks = 0;
    let look = -1;

    const stats = {
      shots: 0,
      hits: 0,
      stars: 0,
      linked: 0,
      gates: 0,
      aimed: 0,
      launches: 0,
      doubled: 0,
      wishes: 0,
      first_night_s: null,
      drains: 0,
      saves: 0,
      gifts_picked: [],
    };
    let shotAt = -9;
    let maxNight = 1;

    const decide = (side) => {
      if (ERROR === 0 && LAPSE === 0) {
        plan[side] = 0;
      } else {
        plan[side] = rnd() < LAPSE ? 0.33 : Math.max(0, gauss() * ERROR);
      }
    };

    const nearFlipper = (f, b) => {
      const c = Math.cos(f.rest);
      const n = Math.sin(f.rest);
      const along = ((b.x - f.x) * c + (b.y - f.y) * n) / f.len;
      const high = Math.abs(-(b.x - f.x) * n + (b.y - f.y) * c);
      return { along, reach: along > 0.15 && along < 1.12 && high < 0.75 && b.y > f.y - 1.1 };
    };

    let tick = 0;
    for (; tick < maxTicks && g.phase !== 'over'; tick++) {
      rec.setTick(tick);
      const time = tick * DT;

      // Plunger state machine driven strictly through press/release ticks
      if (plungeTargetTicks >= 0) {
        plungeHeldTicks++;
        if (plungeHeldTicks >= plungeTargetTicks) {
          rec.release('plunge');
          plungeTargetTicks = -1;
          plungeHeldTicks = 0;
        }
      } else if (g.armed && !rec.isDown('plunge')) {
        rec.releaseAll();
        hold.left = 0;
        hold.right = 0;
        plan.left = -1;
        plan.right = -1;
        rec.press('plunge');
        let targetSec;
        if (policy === 'baseline_random_mash') {
          targetSec = rnd() * 0.9;
        } else {
          const [a, b] = AIM[Math.max(0, g.aim)];
          const mid = (a + b) * 0.5 * RULES.chargeSeconds;
          targetSec = Math.max(0.01, mid + (ERROR > 0 ? gauss() * ERROR : 0));
        }
        plungeTargetTicks = Math.max(1, Math.min(Math.round(0.9 / DT), Math.round(targetSec / DT)));
        plungeHeldTicks = 0;
      }

      // Gift selection
      if (g.pickable && g.offer) {
        rec.releaseAll();
        hold.left = 0;
        hold.right = 0;
        let side;
        if (policy === 'tas_exact_lookahead') {
          const [g0, g1] = g.offer;
          const r0 = GIFT_PRIORITY.indexOf(g0);
          const r1 = GIFT_PRIORITY.indexOf(g1);
          side = r0 <= r1 ? 'left' : 'right';
        } else {
          side = rnd() < 0.5 ? 'left' : 'right';
        }
        stats.gifts_picked.push(side === 'left' ? g.offer[0] : g.offer[1]);
        rec.press(side);
        hold[side] = 0.1;
      }

      // Top gate shifting
      const top = g.world.ball;
      if (!(top.y > 15.2 && top.x < 9.2)) {
        look = -1;
      } else if (look < 0) {
        look = policy === 'tas_exact_lookahead' ? 0 : rnd() < NOTICE ? 0.18 : 99;
      } else if (
        (policy === 'tas_exact_lookahead' || policy === 'upstream_expert_ai') &&
        (look -= DT) <= 0 &&
        g.phase === 'live' &&
        g.gates.some(Boolean)
      ) {
        look = policy === 'tas_exact_lookahead' ? 0.08 : 0.18;
        const w = g.world.clone(0);
        w.events.length = 0;
        let into = -1;
        for (let i = 0; i < 1200 && into < 0 && w.ball.y > 15.2; i++) {
          w.step();
          const e = w.events.find((ev) => ev.id.startsWith('gate'));
          if (e) into = Number(e.id.slice(-1));
          w.events.length = 0;
        }
        if (into >= 0 && g.gates[into]) {
          const side = !g.gates[(into + 1) % 3] ? 'left' : 'right';
          if (hold[side] <= 0) {
            rec.press(side);
            hold[side] = 0.08;
          }
        }
      }

      // Flipper control
      for (const side of ['left', 'right']) {
        const f = g.world.flippers[side === 'left' ? 0 : 1];
        // Pick the ball on this flipper that is closest to draining (lowest y) if twin balls
        let bestIdx = 0;
        let bestY = Infinity;
        for (let i = 0; i < g.world.balls.length; i++) {
          const b = g.world.balls[i];
          if (nearFlipper(f, b).reach && b.y < bestY) {
            bestY = b.y;
            bestIdx = i;
          }
        }
        const b = g.world.balls[bestIdx];
        const { along, reach } = nearFlipper(f, b);

        if (hold[side] > 0) {
          hold[side] -= DT;
          if (hold[side] <= 0) rec.release(side);
          continue;
        }

        const go = () => {
          rec.press(side);
          hold[side] = policy === 'tas_exact_lookahead' ? 0.12 : 0.16;
          plan[side] = -1;
          if (reach) {
            stats.shots++;
            shotAt = time;
          }
        };

        if (policy === 'baseline_random_mash') {
          if (rnd() < DT * 2.2) go();
          continue;
        }

        if (plan[side] >= 0) {
          plan[side] -= DT;
          if (plan[side] <= 0) go();
          continue;
        }

        if (!reach || b.vy > 6) continue;

        if (policy === 'tas_exact_lookahead') {
          // Exact rollout window optimization: evaluate immediate shot vs future ticks in window
          if (g.open) {
            const hit = predictShot(g, g.world.clone(bestIdx), side, true);
            if (hit === HOME_HIT || along > LATE) {
              go();
              continue;
            }
            // Look ahead slightly to see if a better tick exists
            if (time - seen[side] > 0.25) {
              seen[side] = time;
              const w = g.world.clone(bestIdx);
              for (let stepIdx = 1; stepIdx <= 50; stepIdx++) {
                for (let k = 0; k < 8; k++) w.step();
                if (!nearFlipper(f, w.ball).reach) break;
                if (predictShot(g, w, side, true) === HOME_HIT) {
                  plan[side] = stepIdx * DT;
                  break;
                }
              }
            }
            continue;
          }

          // Not open: prioritize chain star (g.worth) and unlit stars with exact tick timing
          if (time - seen[side] > 0.3) {
            seen[side] = time;
            const w = g.world.clone(bestIdx);
            let bestVal = -1;
            let bestDelay = -1;
            for (let stepIdx = 0; stepIdx < 60 && nearFlipper(f, w.ball).reach; stepIdx++) {
              const idx = predictShot(g, w, side, true);
              let val = 0;
              if (idx >= 0 && !g.lit[idx]) {
                val = g.worth(idx);
                if (g.next === idx) val += 400; // bonus priority for keeping chain alive
              } else if (idx >= 0 && g.lit[idx]) {
                val = 50; // still keeps ball alive
              }
              if (val > bestVal) {
                bestVal = val;
                bestDelay = stepIdx * DT;
              }
              if (idx === g.next && g.next >= 0) break; // immediate chain hit found
              for (let k = 0; k < 8; k++) w.step();
            }
            if (bestVal > 0) {
              if (bestDelay <= DT * 0.5) {
                go();
              } else {
                plan[side] = bestDelay;
              }
              continue;
            }
          }

          if (along > LATE) go();
          continue;
        }

        // upstream_expert_ai (matches tests/players.ts 高手 behavior)
        const star = predictShot(g, g.world.clone(bestIdx), side, false);
        const good = g.open ? star === HOME_HIT : star >= 0 && !g.lit[star];
        if (good || along > LATE) decide(side);
      }

      g.advance(DT);
      if (g.night > maxNight) maxNight = g.night;

      for (const e of g.take()) {
        if (e.type === 'gate' || e.type === 'aimed') stats.gates++;
        if (e.type === 'aimed') stats.aimed++;
        if (e.type === 'launch') stats.launches++;
        if (e.type === 'double') stats.doubled++;
        if (e.type === 'wish') stats.wishes++;
        if (e.type === 'drain') stats.drains++;
        if (e.type === 'save') stats.saves++;
        if (e.type === 'star') {
          stats.stars++;
          if (e.combo) stats.linked++;
          if (time - shotAt < 1.2) {
            stats.hits++;
            shotAt = -9;
          }
        }
        if (e.type === 'night' && stats.first_night_s === null) {
          stats.first_night_s = round6(time);
        }
      }
    }

    const actions = rec.actions;
    const state = snapshotState(g, tick);
    const actionsSha = sha256(JSON.stringify(actions));
    const stateSha = sha256(JSON.stringify(state));
    const detHash = sha256(
      JSON.stringify({
        actions_sha256: actionsSha,
        state_sha256: stateSha,
        final_score: g.score,
        frames_or_moves: tick,
      })
    );

    return {
      score: g.score,
      night: g.night,
      max_night: maxNight,
      ticks: tick,
      duration_s: round6(tick * DT),
      phase: g.phase,
      solved: g.night > 1,
      actions,
      state,
      stats,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      determinism_hash: detHash,
    };
  });
}

// Independent pure replay verification from scratch
function verifyReplay(actions, seed, totalTicks) {
  return withSeededRandom(seed, () => {
    const g = createSeededGame(seed);
    let idx = 0;
    for (let tick = 0; tick < totalTicks; tick++) {
      while (idx < actions.length && actions[idx].tick === tick) {
        const a = actions[idx++];
        if (a.action === 'press') g.press(a.control);
        else if (a.action === 'release') g.release(a.control);
      }
      g.advance(DT);
      g.take();
    }
    const state = snapshotState(g, totalTicks);
    const actionsSha = sha256(JSON.stringify(actions));
    const stateSha = sha256(JSON.stringify(state));
    const detHash = sha256(
      JSON.stringify({
        actions_sha256: actionsSha,
        state_sha256: stateSha,
        final_score: g.score,
        frames_or_moves: totalTicks,
      })
    );
    return {
      score: g.score,
      night: g.night,
      ticks: totalTicks,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      determinism_hash: detHash,
    };
  });
}

const POLICIES = [
  { id: 'baseline_random_mash', levelSuffix: 'baseline', agentId: 'baseline_random_mash' },
  { id: 'upstream_expert_ai', levelSuffix: 'upstream_expert', agentId: 'upstream_expert_ai' },
  { id: 'tas_exact_lookahead', levelSuffix: 'tas', agentId: 'tas_exact_lookahead' },
];

const results = [];
let allVerified = true;

for (const seed of seeds) {
  for (const p of POLICIES) {
    const t0 = Date.now();
    const run1 = runPolicy(p.id, seed, maxSeconds);
    const run2 = verifyReplay(run1.actions, seed, run1.ticks);
    const elapsedMs = Date.now() - t0;

    const verified =
      run1.determinism_hash === run2.determinism_hash &&
      run1.actions_sha256 === run2.actions_sha256 &&
      run1.state_sha256 === run2.state_sha256 &&
      run1.score === run2.score &&
      run1.ticks === run2.ticks;

    if (!verified) allVerified = false;

    const levelId = `seed${seed}_${p.levelSuffix}`;
    const filename = `${GAME_ID}_${levelId}.json`;
    const replay = {
      schema_version: '1.0',
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT,
      level_id: levelId,
      rng_seed: seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions: run1.actions,
      final_score: run1.score,
      frames_or_moves: run1.ticks,
      metric_label: 'fallstar_pinball_score (higher_is_better)',
      higher_is_better: true,
      determinism_hash: run1.determinism_hash,
      agent_id: p.agentId,
      verified_at: new Date().toISOString(),
      verified_double_run: verified,
      notes: `${UPSTREAM_REPO} headless TS seed=${seed} policy=${p.id} ${TICK_RATE_HZ}Hz (night=${run1.night}, stars=${run1.stats.stars}, gates=${run1.stats.gates}, doubled=${run1.stats.doubled}, wishes=${run1.stats.wishes}, phase=${run1.phase}, events=${run1.actions.length}). Double-run verified on pro5kvrdma2.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: LICENSE,
        policy: p.id,
        seed,
        max_seconds: maxSeconds,
        duration_s: run1.duration_s,
        night: run1.night,
        max_night: run1.max_night,
        solved: run1.solved,
        phase: run1.phase,
        action_events: run1.actions.length,
        actions_sha256: run1.actions_sha256,
        state_sha256: run1.state_sha256,
        stats: run1.stats,
        final_state: run1.state,
        elapsed_ms: elapsedMs,
      },
    };

    fs.writeFileSync(path.join(outDir, filename), JSON.stringify(replay, null, 2) + '\n', 'utf8');

    const row = {
      file: filename,
      seed,
      policy: p.id,
      score: run1.score,
      night: run1.night,
      stars: run1.stats.stars,
      linked: run1.stats.linked,
      gates: run1.stats.gates,
      aimed: run1.stats.aimed,
      doubled: run1.stats.doubled,
      wishes: run1.stats.wishes,
      duration_s: run1.duration_s,
      ticks: run1.ticks,
      action_events: run1.actions.length,
      phase: run1.phase,
      verified_double_run: verified,
      actions_sha256: run1.actions_sha256,
      state_sha256: run1.state_sha256,
      determinism_hash: run1.determinism_hash,
      elapsed_ms: elapsedMs,
    };
    results.push(row);
    console.log(
      `[${verified ? 'PASS' : 'FAIL'}] ${filename} score=${row.score.toLocaleString()} night=${row.night} stars=${row.stars} gates=${row.gates} doubled=${row.doubled} wishes=${row.wishes} events=${row.action_events} (${elapsedMs}ms)`
    );
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: UPSTREAM_COMMIT,
  license: LICENSE,
  tick_rate_hz: TICK_RATE_HZ,
  max_seconds: maxSeconds,
  seeds,
  total_runs: results.length,
  all_verified: allVerified,
  runs: results,
};

if (summaryOut) {
  fs.mkdirSync(path.dirname(summaryOut), { recursive: true });
  fs.writeFileSync(summaryOut, JSON.stringify(summary, null, 2) + '\n', 'utf8');
}

if (!allVerified) {
  console.error('DOUBLE-RUN VERIFICATION FAILED');
  process.exit(1);
}
console.log(`ALL ${results.length}/${results.length} RUNS DOUBLE-RUN VERIFIED.`);
