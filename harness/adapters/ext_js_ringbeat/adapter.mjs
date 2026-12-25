import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const REPO_SRC = process.env.RINGBEAT_SRC || "/tmp/open-tas-ext-batch26/GIider__ringbeat/ringbeat-main/src";
const COMMIT_SHA = "2e66134d483bb6499f2bdfd8495a536c956b633f";
const TICK_RATE_HZ = 120;
const END_PADDING_TICKS = Math.ceil(0.6 * TICK_RATE_HZ) + 2;

const { SONGS } = await import(`${REPO_SRC}/songs.js`);
const { parseRTTTL } = await import(`${REPO_SRC}/rtttl.js`);
const { generateChart } = await import(`${REPO_SRC}/chart.js`);
const { headlessGame } = await import(`${REPO_SRC}/replay.js`);
const { planBot, LADDER } = await import(`${REPO_SRC}/bot.js`);

function cloneChart(chart) {
  return {
    ...chart,
    notes: chart.notes.map((n) => ({
      ...n,
      ...(n.ticks ? { ticks: n.ticks.slice() } : {}),
      ...(n.chordLanes ? { chordLanes: n.chordLanes.slice() } : {}),
    })),
    ...(chart.backing ? { backing: chart.backing.map((b) => ({ ...b })) } : {}),
  };
}

function buildChart(songId) {
  const meta = SONGS.find((s) => s.id === songId);
  if (!meta) throw new Error(`Unknown songId: ${songId}`);
  const parsed = parseRTTTL(meta.rtttl);
  const chart = generateChart(parsed);
  return { meta, chart };
}

function planTasEvents(chart) {
  const ev = [];
  const sorted = chart.notes.slice().sort((a, b) => a.time - b.time || a.lane - b.lane);
  for (const n of sorted) {
    if (n.isRoll) {
      const startTick = Math.ceil(n.time * TICK_RATE_HZ);
      const endTick = Math.floor((n.time + n.duration) * TICK_RATE_HZ);
      const goal = Math.max(n.goal || 1, (n.ticks || []).length);
      const tickSet = new Set();
      for (const o of n.ticks || []) {
        const tk = Math.max(startTick, Math.min(endTick, Math.round((n.time + o) * TICK_RATE_HZ)));
        tickSet.add(tk);
      }
      // Guarantee enough presses inside [n.time, n.time + n.duration] to reach n.goal for PERFECT.
      let tk = startTick;
      while (tickSet.size < goal && tk <= endTick) {
        tickSet.add(tk);
        tk++;
      }
      for (const t of [...tickSet].sort((a, b) => a - b)) {
        ev.push({ tick: t, type: "press", lane: n.lane });
      }
      continue;
    }
    const pressTick = Math.max(0, Math.round(n.time * TICK_RATE_HZ));
    ev.push({ tick: pressTick, type: "press", lane: n.lane });
    if (n.isHold) {
      const relTick = Math.max(pressTick + 1, Math.round((n.time + n.duration) * TICK_RATE_HZ));
      ev.push({ tick: relTick, type: "release", lane: n.lane });
    } else {
      ev.push({ tick: pressTick + 1, type: "release", lane: n.lane });
    }
  }
  ev.sort((a, b) => a.tick - b.tick || (a.type === "release" ? -1 : 1) || a.lane - b.lane);
  return ev;
}

function planBaselineEvents(chart, seed) {
  const profile = LADDER[2]; // L3 generalist MID profile from upstream bot.js
  const raw = planBot(chart, profile, seed);
  const ev = raw
    .map((e) => ({
      tick: Math.max(0, Math.round(e.t * TICK_RATE_HZ)),
      type: e.type,
      lane: e.lane,
    }))
    .sort((a, b) => a.tick - b.tick || (a.type === "release" ? -1 : 1) || a.lane - b.lane);
  return { ev, profileName: profile.name, sigmaMs: profile.sigma, minGapMs: profile.minGap };
}

function runFixedDt(chart, events) {
  const c = cloneChart(chart);
  const g = headlessGame();
  let finished = null;
  g.onFinish = (r) => {
    finished = r;
  };
  g.start(c, { leadIn: 0, backing: false, windowScale: 1, suddenDeath: false });

  const totalTicks = Math.ceil((c.length + 0.65) * TICK_RATE_HZ) + END_PADDING_TICKS;
  const actions = [];
  let idx = 0;
  let tick = 0;

  while (tick <= totalTicks && g.state === "running") {
    const t = tick / TICK_RATE_HZ;
    g.synth.ctx.currentTime = t;
    while (idx < events.length && events[idx].tick <= tick) {
      const e = events[idx++];
      if (e.type === "press") {
        g.press(e.lane, t);
        actions.push(`${tick}:${e.lane}:1`);
      } else {
        g.release(e.lane, t);
        actions.push(`${tick}:${e.lane}:0`);
      }
    }
    g.update(t);
    tick++;
  }
  const result = finished || g.results();
  const absDeltasMs = result.deltas.map((d) => Math.abs(d) * 1000);
  const maxAbsErrMs = absDeltasMs.length ? Number(Math.max(...absDeltasMs).toFixed(4)) : 0;
  const meanAbsErrMs = absDeltasMs.length
    ? Number((absDeltasMs.reduce((a, b) => a + b, 0) / absDeltasMs.length).toFixed(4))
    : 0;

  const payloadForHash = {
    tick_rate_hz: TICK_RATE_HZ,
    ticks: tick,
    actions,
    score: result.score,
    maxCombo: result.maxCombo,
    counts: result.counts,
    accuracy: Number(result.accuracy.toFixed(6)),
    grade: result.grade,
    ghosts: result.ghosts,
    fc: result.fc,
    ap: result.ap,
    maxAbsErrMs,
    meanAbsErrMs,
  };
  const hash =
    "sha256:" + crypto.createHash("sha256").update(JSON.stringify(payloadForHash)).digest("hex");

  return {
    ticks: tick,
    actions,
    result,
    maxAbsErrMs,
    meanAbsErrMs,
    hash,
  };
}

function summarizeChart(chart) {
  return {
    lanes: chart.lanes,
    bpm: chart.bpm,
    length_sec: Number(chart.length.toFixed(3)),
    total_notes: chart.notes.length,
    holds: chart.notes.filter((n) => n.isHold).length,
    rolls: chart.notes.filter((n) => n.isRoll).length,
    chords: chart.notes.filter((n) => n.chordLanes).length,
  };
}

export function runSuite({ outDir }) {
  fs.mkdirSync(outDir, { recursive: true });
  const specs = [
    { songId: "ode", seed: 42 },
    { songId: "ode", seed: 99 },
    { songId: "tetris", seed: 42 },
    { songId: "commando", seed: 42 },
    { songId: "madforest", seed: 42 },
    { songId: "elise-full", seed: 42 },
  ];

  const summary = [];
  for (const spec of specs) {
    const { meta, chart } = buildChart(spec.songId);
    const chartStats = summarizeChart(chart);

    const basePlan = planBaselineEvents(chart, spec.seed);
    const base1 = runFixedDt(chart, basePlan.ev);
    const base2 = runFixedDt(chart, basePlan.ev);
    if (base1.hash !== base2.hash) {
      throw new Error(`Determinism mismatch on baseline ${spec.songId} s${spec.seed}: ${base1.hash} != ${base2.hash}`);
    }

    const tasEv = planTasEvents(chart);
    const tas1 = runFixedDt(chart, tasEv);
    const tas2 = runFixedDt(chart, tasEv);
    if (tas1.hash !== tas2.hash) {
      throw new Error(`Determinism mismatch on TAS ${spec.songId} s${spec.seed}: ${tas1.hash} != ${tas2.hash}`);
    }

    const verifiedAt = new Date().toISOString();
    const baseFile = `ext_js_ringbeat_${spec.songId.replace(/[^a-z0-9]+/gi, "_")}_baseline_s${spec.seed}.json`;
    const tasFile = `ext_js_ringbeat_${spec.songId.replace(/[^a-z0-9]+/gi, "_")}_tas_s${spec.seed}.json`;

    const makeSub = (agentId, run, extraNotes, extraObj) => ({
      schema_version: "1.0",
      game_id: "ext_js_ringbeat",
      commit_sha: COMMIT_SHA,
      level_id: spec.songId,
      rng_seed: spec.seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions: run.actions,
      final_score: run.result.score,
      frames_or_moves: run.ticks,
      metric_label: "accuracy_pct_and_score",
      higher_is_better: true,
      determinism_hash: run.hash,
      agent_id: agentId,
      verified_at: verifiedAt,
      verified_double_run: true,
      notes: extraNotes,
      extra: {
        repo: "GIider/ringbeat",
        license: "MIT",
        title: meta.title,
        category: meta.category,
        ...chartStats,
        accuracy: Number(run.result.accuracy.toFixed(4)),
        grade: run.result.grade,
        max_combo: run.result.maxCombo,
        counts: run.result.counts,
        ghosts: run.result.ghosts,
        full_combo: run.result.fc,
        all_perfect: run.result.ap,
        timing: {
          max_abs_error_ms: run.maxAbsErrMs,
          mean_abs_error_ms: run.meanAbsErrMs,
        },
        ...extraObj,
      },
    });

    const baseSub = makeSub(
      `baseline_bot_${basePlan.profileName.toLowerCase()}`,
      base1,
      `GIider/ringbeat (MIT) ${spec.songId} (${meta.title}) baseline ${basePlan.profileName} (sigma=${basePlan.sigmaMs}ms, minGap=${basePlan.minGapMs}ms): acc=${base1.result.accuracy.toFixed(2)}% (${base1.result.grade}), score=${base1.result.score}, max_combo=${base1.result.maxCombo}, counts=${JSON.stringify(base1.result.counts)}, ghosts=${base1.result.ghosts}`,
      { bot_profile: basePlan.profileName, sigma_ms: basePlan.sigmaMs, min_gap_ms: basePlan.minGapMs }
    );

    const tasSub = makeSub(
      "tas_ap_fc_120hz",
      tas1,
      `GIider/ringbeat (MIT) ${spec.songId} (${meta.title}) TAS AP/FC 120Hz: acc=${tas1.result.accuracy.toFixed(2)}% (${tas1.result.grade}), score=${tas1.result.score}, max_combo=${tas1.result.maxCombo}, counts=${JSON.stringify(tas1.result.counts)}, ghosts=${tas1.result.ghosts}`,
      { solver: "fixed_dt_120hz_ap_fc_exact_note_and_roll_quantizer" }
    );

    fs.writeFileSync(path.join(outDir, baseFile), JSON.stringify(baseSub, null, 2) + "\n");
    fs.writeFileSync(path.join(outDir, tasFile), JSON.stringify(tasSub, null, 2) + "\n");

    summary.push({
      song_id: spec.songId,
      title: meta.title,
      seed: spec.seed,
      ...chartStats,
      baseline: {
        file: baseFile,
        score: base1.result.score,
        accuracy: Number(base1.result.accuracy.toFixed(4)),
        grade: base1.result.grade,
        max_combo: base1.result.maxCombo,
        counts: base1.result.counts,
        ghosts: base1.result.ghosts,
        fc: base1.result.fc,
        ap: base1.result.ap,
        ticks: base1.ticks,
        actions: base1.actions.length,
        hash: base1.hash,
      },
      tas: {
        file: tasFile,
        score: tas1.result.score,
        accuracy: Number(tas1.result.accuracy.toFixed(4)),
        grade: tas1.result.grade,
        max_combo: tas1.result.maxCombo,
        counts: tas1.result.counts,
        ghosts: tas1.result.ghosts,
        fc: tas1.result.fc,
        ap: tas1.result.ap,
        ticks: tas1.ticks,
        actions: tas1.actions.length,
        max_abs_error_ms: tas1.maxAbsErrMs,
        mean_abs_error_ms: tas1.meanAbsErrMs,
        hash: tas1.hash,
      },
    });
  }

  fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify({
    game_id: "ext_js_ringbeat",
    repo: "GIider/ringbeat",
    license: "MIT",
    commit_sha: COMMIT_SHA,
    tick_rate_hz: TICK_RATE_HZ,
    verified_double_run: true,
    runs: summary,
  }, null, 2) + "\n");

  console.log(JSON.stringify(summary, null, 2));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const outDir = process.argv[2] || "/tmp/open-tas-ext-ringbeat-work/out";
  runSuite({ outDir });
}
