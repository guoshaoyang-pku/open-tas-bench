import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  LICENSE,
  TICK_RATE_HZ,
  loadRules,
  createInitialGame,
  replayActions,
  doubleRunVerify,
} from "./adapter.mjs";

const cross = (a, b, c) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function polygonMeta(pinsById, ids) {
  let pearls = 0;
  let joker = false;
  for (const id of ids) {
    const p = pinsById.get(id);
    if (p.pearl) pearls++;
    if (p.joker) joker = true;
  }
  return { n: ids.length, shape: Math.min(9, ids.length), pearls, joker, ids };
}

/**
 * Enumerate high-value empty convex polygons (slack=0) on `pins`.
 * Uses the exact same lowest-vertex triangle-fan DP as upstream bestBand,
 * but retains Pareto-best chains by (len, pearls, joker) at each edge.
 */
function enumerateEmptyConvexPolygons(pins, { maxLen = 9 } = {}) {
  const results = new Map(); // canonical sorted key -> polygon info
  const addPoly = (arr) => {
    if (arr.length < 3) return;
    const ids = arr.map((p) => p.id);
    const key = ids.slice().sort((a, b) => a - b).join(",");
    if (results.has(key)) return;
    let pearls = 0;
    let joker = false;
    for (const p of arr) {
      if (p.pearl) pearls++;
      if (p.joker) joker = true;
    }
    results.set(key, {
      n: arr.length,
      shape: Math.min(9, arr.length),
      pearls,
      joker,
      ids,
      arr,
    });
  };

  for (const p of pins) {
    const q = pins
      .filter((a) => a !== p && (a.y > p.y || (a.y === p.y && a.x > p.x)))
      .sort((a, b) => -cross(p, a, b));
    const n = q.length;
    if (n < 2) continue;

    // L[i][j] = array of Pareto-best states { len, pearls, joker, poly }
    // bounded to keep search super fast.
    const L = Array.from({ length: n }, () => new Array(n).fill(null));
    const pPearl = p.pearl ? 1 : 0;
    const pJoker = p.joker ? 1 : 0;

    for (let j = 1; j < n; j++) {
      for (let i = 0; i < j; i++) {
        let clear = true;
        for (let k = i + 1; k < j && clear; k++) {
          if (cross(q[i], q[j], q[k]) > 0) clear = false;
        }
        if (!clear) continue;

        const qi = q[i],
          qj = q[j];
        const basePearls = pPearl + (qi.pearl ? 1 : 0) + (qj.pearl ? 1 : 0);
        const baseJoker = pJoker || !!qi.joker || !!qj.joker;

        // Track best by (len, joker) -> max pearls state
        const bestMap = new Map();
        const pushState = (st) => {
          const mk = `${Math.min(maxLen, st.len)}:${st.joker ? 1 : 0}`;
          const prev = bestMap.get(mk);
          if (
            !prev ||
            st.pearls > prev.pearls ||
            (st.pearls === prev.pearls && st.len < prev.len)
          ) {
            bestMap.set(mk, st);
          }
        };

        pushState({
          len: 3,
          pearls: basePearls,
          joker: baseJoker,
          prev: null,
          idx: [i, j],
        });

        for (let k = 0; k < i; k++) {
          const prevList = L[k][i];
          if (!prevList) continue;
          if (cross(q[k], qi, qj) <= 0) continue;
          for (const st of prevList) {
            if (st.len >= maxLen) continue;
            pushState({
              len: st.len + 1,
              pearls: st.pearls + (qj.pearl ? 1 : 0),
              joker: st.joker || !!qj.joker,
              prev: st,
              idx: [i, j],
            });
          }
        }

        const kept = [...bestMap.values()];
        // Prune dominated states of same len
        L[i][j] = kept;

        for (const st of kept) {
          if (st.len >= 3) {
            // Reconstruct only high-value ones right away to stay lean
            const arr = [p];
            const stack = [];
            let cur = st;
            while (cur) {
              stack.push(q[cur.idx[1]]);
              if (!cur.prev) stack.push(q[cur.idx[0]]);
              cur = cur.prev;
            }
            for (let t = stack.length - 1; t >= 0; t--) arr.push(stack[t]);
            addPoly(arr);
          }
        }
      }
    }
  }

  return [...results.values()];
}

function generateCandidates(rules, g, { topK = 14 } = {}) {
  const slack = g.kind === "soft" || g.perks.slack ? 1 : 0;
  const own = rules.shapesOf(g.songs[g.turn]);
  const needCount = rules.need(g);
  const inChorus = !!g.chorus;
  const missing = new Set(rules.SHAPES.filter((s) => !g.songs[g.turn][s]));

  let polys = enumerateEmptyConvexPolygons(g.pins, { maxLen: 9 });

  // Also explore slack=1 polygons by temporarily hiding one interior pin
  if (slack === 1) {
    const seen = new Set(polys.map((p) => p.ids.slice().sort((a, b) => a - b).join(",")));
    const pins = g.pins;
    // Only test removing each pin once
    for (let r = 0; r < pins.length; r++) {
      const sub = pins.slice(0, r).concat(pins.slice(r + 1));
      const subPolys = enumerateEmptyConvexPolygons(sub, { maxLen: 9 });
      for (const sp of subPolys) {
        if (sp.n < 6 && sp.pearls === 0 && !sp.joker) continue;
        const key = sp.ids.slice().sort((a, b) => a - b).join(",");
        if (seen.has(key)) continue;
        const chk = rules.check(pins, sp.ids, 1);
        if (chk.ok) {
          seen.add(key);
          polys.push(sp);
        }
      }
    }
  }

  // Score each polygon for candidate selection (ignoring timing for grouping)
  const smallMult = g.perks.small ? 3 : 1;
  const bigMult = g.perks.big ? 2 : 1;
  const payOf = (p) => {
    const s = p.shape;
    return (
      rules.PAY[s] *
      (s < 5 ? smallMult : 1) *
      (s > 6 ? bigMult : 1) *
      2 ** p.pearls
    );
  };

  // Bucket 1: Best immediate raw payout polygons (top by payOf)
  const byPay = polys
    .slice()
    .sort((a, b) => payOf(b) - payOf(a) || b.n - a.n || a.pearls - b.pearls);

  const chosen = new Map();
  const add = (p) => {
    const key = p.ids.slice().sort((a, b) => a - b).join(",");
    if (!chosen.has(key)) chosen.set(key, p);
  };

  // Always take top 5 raw payout polygons
  for (let i = 0; i < Math.min(5, byPay.length); i++) add(byPay[i]);

  // Bucket 2: Best polygon for each (shape, hasJoker) that adds a fresh shape or triggers chorus
  if (!inChorus) {
    for (const s of rules.SHAPES) {
      if (!missing.has(s)) continue;
      const matching = byPay.filter((p) => p.shape === s);
      if (matching.length > 0) add(matching[0]);
      const matchingJoker = matching.find((p) => p.joker);
      if (matchingJoker) add(matchingJoker);
    }
    // Best joker polygon regardless of shape (adds smallest missing shape!)
    const jokers = byPay.filter((p) => p.joker);
    if (jokers.length > 0) add(jokers[0]);
    if (jokers.length > 1) add(jokers[1]);
  }

  // Bucket 3: Best pearl-heavy polygons
  const pearlBest = byPay.filter((p) => p.pearls > 0);
  for (let i = 0; i < Math.min(4, pearlBest.length); i++) add(pearlBest[i]);

  // Bucket 4: Also allow a fast small polygon (shape 3 or 4) for groove building when groove < 2
  if (g.groove[g.turn] < 2 && !inChorus) {
    const cheapFresh = byPay.find((p) => p.shape <= 4 && missing.has(p.shape));
    if (cheapFresh) add(cheapFresh);
    const cheap = byPay.find((p) => p.shape === 3);
    if (cheap) add(cheap);
  }

  // Verify every candidate via upstream check() and keep topK ranked by heuristic
  const valid = [];
  for (const p of chosen.values()) {
    if (!rules.check(g.pins, p.ids, slack).ok) continue;
    const isFresh = missing.has(p.shape);
    const willChorus =
      !inChorus && own.length + (isFresh ? 1 : 0) + (p.joker ? 1 : 0) >= needCount;
    const hScore =
      payOf(p) +
      (willChorus ? 5000 : 0) +
      (isFresh && !inChorus ? 1500 : 0) +
      (p.joker && !inChorus ? 1200 : 0);
    valid.push({ ...p, rawPay: payOf(p), isFresh, willChorus, hScore });
  }

  valid.sort((a, b) => b.hScore - a.hScore || b.rawPay - a.rawPay || a.n - b.n);
  return valid.slice(0, topK);
}

/**
 * Find optimal snap tick wait offsets within the next bar (~150 ticks).
 */
function findTimingOptions(rules, g) {
  const barTicks = Math.ceil(rules.barTime(g) / rules.DT) + 2;
  const sim = structuredClone(g);
  let bestFactor = -1;
  let bestDt = 0;
  let bestMeta = null;

  let firstBeatDt = -1;
  let firstBeatFactor = -1;
  let firstBeatMeta = null;

  const d0Mult = rules.multNow(sim);
  const d0Groove = rules.grooveNow(sim);
  const d0Factor = d0Mult * (1 + d0Groove);
  const d0Beat = rules.onBeat(sim);

  for (let dt = 0; dt <= barTicks; dt++) {
    const mult = rules.multNow(sim);
    const groove = rules.grooveNow(sim);
    const beat = rules.onBeat(sim);
    const factor = mult * (1 + groove);

    if (factor > bestFactor) {
      bestFactor = factor;
      bestDt = dt;
      bestMeta = { dt, mult, groove, beat, factor };
    }
    if (beat && firstBeatDt < 0) {
      firstBeatDt = dt;
      firstBeatFactor = factor;
      firstBeatMeta = { dt, mult, groove, beat, factor };
    }
    rules.step(sim);
  }

  const opts = [bestMeta];
  // If we are in chorus, factor is constant per groove level, so earliest onBeat IS optimal.
  // Outside chorus, if firstBeat is faster and beats d0, include it as an alternate branch.
  if (
    firstBeatMeta &&
    firstBeatDt !== bestDt &&
    g.groove[g.turn] < 2 &&
    firstBeatFactor >= d0Factor
  ) {
    opts.push(firstBeatMeta);
  }
  return opts;
}

function solveBaselineNoop(rules, config) {
  const g = createInitialGame(rules, config);
  const actions = [];
  let tick = 0;
  while (!g.over && tick < 20000) {
    if (g.offer) {
      const choice = g.offer[0];
      actions.push({ tick, op: "pick", id: choice });
      rules.pick(g, choice);
      continue;
    }
    const band = rules.bestBand(g.pins);
    const ids = band.map((p) => p.id);
    actions.push({ tick, op: "select_and_snap", ids });
    for (const id of ids) rules.toggle(g, id);
    const res = rules.snap(g);
    if (!res) throw new Error("Baseline noop snap failed");
    if (g.over) break;
    rules.step(g);
    tick++;
  }
  return actions;
}

function solveBaselineExpertBot(rules, config) {
  const g = createInitialGame(rules, config);
  const rng = { s: config.seed ^ 0x5bd1e995 };
  const actions = [];
  let tick = 0;
  const b = { see: 8, think: 2, time: "soon", song: true };
  let left = b.think;
  let held = -1;
  let pendingIds = null;

  const choose = () => {
    const best = rules.hull(rules.bestBand(g.pins));
    const max = Math.min(b.see, best.length);
    let k = max;
    const own = rules.shapesOf(g.songs[g.turn]);
    if (b.song && !g.chorus && g.pins.length <= 24) {
      const more = rules.need(g) - own.length;
      const w = (3 * rules.PAY[rules.cap9(max)] * rules.need(g)) / Math.max(1, more);
      let top = -1;
      for (let n = 3; n <= max; n++) {
        const s = rules.cap9(n);
        const v = rules.PAY[s] * (own.length || 1) + (own.includes(s) ? 0 : w);
        if (v > top) {
          top = v;
          k = n;
        }
      }
    }
    const h = best.slice();
    while (h.length > k) h.splice(Math.floor(rules.random(rng) * h.length), 1);
    return h.map((p) => p.id);
  };

  const waitSec = () => {
    const bar = rules.barTime(g);
    const phase = g.phase;
    const value = (at) => {
      g.phase = at;
      const v = rules.multNow(g) * (1 + rules.grooveNow(g));
      g.phase = phase;
      return v;
    };
    let best = 0;
    let top = value(phase);
    const dots = rules
      .moments(rules.shapesOf(g.songs[g.turn]))
      .filter((m) => m.n > 1)
      .map((m) => m.at);
    for (const at of [...dots, ...Array.from({ length: rules.BEATS }, (_, i) => i / rules.BEATS)]) {
      const d = ((at - g.phase + 1) % 1) * bar;
      const v = value(at);
      if (v > top) {
        top = v;
        best = d;
      }
    }
    return best;
  };

  while (!g.over && tick < 20000) {
    if (g.offer) {
      const choice = g.offer[Math.floor(rules.random(rng) * 2)];
      actions.push({ tick, op: "pick", id: choice });
      rules.pick(g, choice);
      continue;
    }
    if (held < 0) {
      left -= rules.DT;
      if (left <= 0) {
        pendingIds = choose();
        held = waitSec();
        if (held > 0) held += (rules.random(rng) - 0.5) * 0.16;
      }
    } else {
      held -= rules.DT;
    }

    if (pendingIds && held <= 0) {
      if (rules.check(g.pins, pendingIds, g.kind === "soft" || g.perks.slack ? 1 : 0).ok) {
        actions.push({ tick, op: "select_and_snap", ids: pendingIds });
        for (const id of pendingIds) rules.toggle(g, id);
        rules.snap(g);
        left = b.think * (0.7 + 0.6 * rules.random(rng));
      } else {
        left = b.think * 0.4;
      }
      pendingIds = null;
      held = -1;
      if (g.over) break;
    }
    rules.step(g);
    tick++;
  }
  return actions;
}

function statePotential(rules, g, remainingSnaps) {
  let pot = g.scores[0];
  // Value active chorus remaining bands strongly
  if (g.chorus) {
    const mult = rules.shapesOf(g.songs[0]).length + Math.min(rules.LOUDER, g.verse);
    pot += Math.min(g.chorus.left, remainingSnaps) * 4500 * mult * 0.35;
  } else {
    const ownLen = rules.shapesOf(g.songs[0]).length;
    const needLen = rules.need(g);
    // Reward progress toward chorus when snaps remain
    if (remainingSnaps >= 3) {
      pot += (ownLen / Math.max(1, needLen)) * (3500 + g.verse * 1500);
    }
  }
  // Reward groove maintenance
  pot += g.groove[0] * 1800 * Math.min(1, remainingSnaps / 4);
  // Reward high-value perks when snaps remain
  const perkScale = remainingSnaps / 20;
  if (g.perks.big) pot += 35000 * perkScale;
  if (g.perks.echo) pot += 20000 * perkScale;
  if (g.perks.slack) pot += 25000 * perkScale;
  if (g.perks.pearls) pot += 16000 * perkScale;
  if (g.perks.keep) pot += 10000 * perkScale;
  if (g.perks.small) pot += 2000 * perkScale;
  if (g.perks.stars) pot += 6000 * perkScale;
  return pot;
}

function solveBeamTAS(rules, config, { beamWidth = 28, topK = 12 } = {}) {
  const g0 = createInitialGame(rules, config);
  let beam = [{ g: g0, tick: 0, actions: [], pot: 0 }];
  let bestFinished = null;

  for (let depth = 0; depth < rules.DAILY; depth++) {
    const remaining = rules.DAILY - depth;
    const nextBeam = [];

    for (const node of beam) {
      if (node.g.over) {
        if (
          !bestFinished ||
          node.g.scores[0] > bestFinished.g.scores[0] ||
          (node.g.scores[0] === bestFinished.g.scores[0] && node.tick < bestFinished.tick)
        ) {
          bestFinished = node;
        }
        continue;
      }

      // Expand perk offer choices if pending
      const startStates = node.g.offer
        ? node.g.offer.map((perkId) => {
            const gCopy = structuredClone(node.g);
            rules.pick(gCopy, perkId);
            return {
              g: gCopy,
              tick: node.tick,
              actions: node.actions.concat([{ tick: node.tick, op: "pick", id: perkId }]),
            };
          })
        : [{ g: node.g, tick: node.tick, actions: node.actions }];

      for (const st of startStates) {
        const cands = generateCandidates(rules, st.g, { topK });
        const timings = findTimingOptions(rules, st.g);

        for (const tOpt of timings) {
          const gTimed = structuredClone(st.g);
          for (let i = 0; i < tOpt.dt; i++) rules.step(gTimed);
          const snapTick = st.tick + tOpt.dt;

          for (const cand of cands) {
            const gNext = structuredClone(gTimed);
            for (const id of cand.ids) rules.toggle(gNext, id);
            const res = rules.snap(gNext);
            if (!res) continue;

            const actions = st.actions.concat([
              { tick: snapTick, op: "select_and_snap", ids: cand.ids },
            ]);
            const nextNode = {
              g: gNext,
              tick: snapTick,
              actions,
              pot: statePotential(rules, gNext, remaining - 1),
            };
            if (gNext.over) {
              if (
                !bestFinished ||
                gNext.scores[0] > bestFinished.g.scores[0] ||
                (gNext.scores[0] === bestFinished.g.scores[0] && snapTick < bestFinished.tick)
              ) {
                bestFinished = nextNode;
              }
            } else {
              nextBeam.push(nextNode);
            }
          }
        }
      }
    }

    // Sort & deduplicate similar states (keep diverse perks/verse/groove/score)
    nextBeam.sort(
      (a, b) =>
        b.pot - a.pot ||
        b.g.scores[0] - a.g.scores[0] ||
        a.tick - b.tick
    );

    const deduped = [];
    const seen = new Set();
    for (const n of nextBeam) {
      const perkKey = Object.keys(n.g.perks).sort().join(",");
      const songKey = rules.shapesOf(n.g.songs[0]).join("");
      const chKey = n.g.chorus ? `c${n.g.chorus.left}` : "v";
      const k = `${n.g.scores[0]}|${n.g.verse}|${chKey}|${n.g.groove[0]}|${perkKey}|${songKey}|${n.g.pins.length}`;
      if (seen.has(k)) continue;
      seen.add(k);
      deduped.push(n);
      if (deduped.length >= beamWidth) break;
    }
    beam = deduped;
    if (beam.length === 0) break;
  }

  for (const n of beam) {
    if (
      !bestFinished ||
      n.g.scores[0] > bestFinished.g.scores[0] ||
      (n.g.scores[0] === bestFinished.g.scores[0] && n.tick < bestFinished.tick)
    ) {
      bestFinished = n;
    }
  }
  return bestFinished.actions;
}

function buildReplayJson({ config, agentId, actions, verified, notes }) {
  const g = verified.g;
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `${config.mode}_${config.kind}_g${config.goals}`,
    rng_seed: config.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: g.scores[0],
    frames_or_moves: verified.ticks,
    metric_label: "total_score",
    higher_is_better: true,
    determinism_hash: verified.hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verified.verified_double_run,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      license: LICENSE,
      mode: config.mode,
      kind: config.kind,
      goals_unlocked: config.goals,
      snaps: g.snaps,
      choruses: g.choruses,
      verse_reached: g.verse,
      in_time: g.inTime,
      best_streak: g.bestStreak,
      perfect_bands: g.perfect,
      together_snaps: g.together,
      perks_chosen: Object.keys(g.perks).sort(),
      over: g.over,
      snap_events: verified.snapEvents,
    },
  };
}

async function main() {
  const rules = await loadRules();
  const outDir = process.env.OUT_DIR || "/tmp/open-tas-ext-batch25/work_ext_js_twang/out";
  fs.mkdirSync(outDir, { recursive: true });

  const configs = [
    { mode: "daily", seed: 42, kind: "classic", goals: 15 },
    { mode: "daily", seed: 20261225, kind: "classic", goals: 15 },
  ];

  const summaryResults = [];

  for (const config of configs) {
    const t0 = Date.now();
    const agents = [
      {
        id: "baseline_bestband_noop",
        run: () => solveBaselineNoop(rules, config),
        notes: "Greedy largest empty convex polygon (bestBand), immediate snap (dt=0), first perk offer.",
      },
      {
        id: "baseline_expert_bot",
        run: () => solveBaselineExpertBot(rules, config),
        notes: "Faithful deterministic port of upstream tools/bots.js expert bot (see=8, song=true, time=soon).",
      },
      {
        id: "tas_beam_physics_timing",
        run: () => solveBeamTAS(rules, config, { beamWidth: 128, topK: 20 }),
        notes: "Beam search (width=128, topK=20) over Pareto-optimal empty/slack-1 convex polygons, pearl/joker valuation, perk branching, and exact 60Hz beat/together snap timing.",
      },
    ];

    for (const agent of agents) {
      const aT0 = Date.now();
      const actions = agent.run();
      const verified = doubleRunVerify(rules, config, actions);
      const elapsedMs = Date.now() - aT0;

      const fileName = `${GAME_ID}_${config.mode}_${agent.id}_seed${config.seed}.json`;
      const replay = buildReplayJson({
        config,
        agentId: agent.id,
        actions,
        verified,
        notes: agent.notes,
      });
      fs.writeFileSync(path.join(outDir, fileName), JSON.stringify(replay, null, 2));

      const row = {
        file: fileName,
        agent_id: agent.id,
        mode: config.mode,
        kind: config.kind,
        seed: config.seed,
        over: verified.g.over,
        final_score: verified.g.scores[0],
        snaps: verified.g.snaps,
        ticks: verified.ticks,
        choruses: verified.g.choruses,
        verse: verified.g.verse,
        in_time: verified.g.inTime,
        best_streak: verified.g.bestStreak,
        perfect_bands: verified.g.perfect,
        together_snaps: verified.g.together,
        perks: Object.keys(verified.g.perks).sort(),
        determinism_hash: verified.hash,
        verified_double_run: verified.verified_double_run,
        solve_ms: elapsedMs,
      };
      summaryResults.push(row);
      console.log(
        `[seed=${config.seed}] ${agent.id.padEnd(25)} score=${String(row.final_score).padStart(9)} snaps=${row.snaps} ticks=${String(row.ticks).padStart(4)} choruses=${row.choruses} inTime=${row.in_time} streak=${row.best_streak} perks=[${row.perks.join(",")}] ${elapsedMs}ms ${row.determinism_hash.slice(0, 19)}`
      );
    }
    console.log(`--- finished seed=${config.seed} in ${Date.now() - t0}ms ---`);
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: UPSTREAM_REPO,
    commit_sha: COMMIT_SHA,
    license: LICENSE,
    tick_rate_hz: TICK_RATE_HZ,
    dt_ms: 1000 / TICK_RATE_HZ,
    generated_at: new Date().toISOString(),
    results: summaryResults,
  };
  fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
