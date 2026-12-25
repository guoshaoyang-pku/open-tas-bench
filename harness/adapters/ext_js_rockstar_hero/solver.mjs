import { DEFAULT_TICK_RATE_HZ, replayChartSync } from "./adapter.mjs";

const LANE_COUNT = 5;

function sortActions(actions) {
  const order = { R: 0, P: 1, S: 2 };
  return [...actions].sort((a, b) => {
    if (a[1] !== b[1]) return a[1] - b[1];
    if (order[a[0]] !== order[b[0]]) return order[a[0]] - order[b[0]];
    return (a[2] ?? 0) - (b[2] ?? 0);
  });
}

/**
 * Generates clean frame-exact P/R actions for every note on a discrete tick grid.
 * Never alters hit windows or passes fractional timestamps to Judge.
 */
export function buildNoteActions(chart, tickRateHz = DEFAULT_TICK_RATE_HZ) {
  const totalTicks = Math.ceil((chart.duration + 0.05) * tickRateHz);
  const actions = [];
  const laneNotes = Array.from({ length: LANE_COUNT }, () => []);

  for (const note of chart.notes) {
    laneNotes[note.lane].push(note);
  }

  for (let lane = 0; lane < LANE_COUNT; lane += 1) {
    const notes = laneNotes[lane];
    for (let i = 0; i < notes.length; i += 1) {
      const note = notes[i];
      const pressTick = Math.max(0, Math.round(note.time * tickRateHz));
      const nextNote = notes[i + 1];
      const nextPressTick = nextNote
        ? Math.max(0, Math.round(nextNote.time * tickRateHz))
        : totalTicks;

      let releaseTick;
      if (note.duration > 0) {
        releaseTick = Math.ceil((note.time + note.duration) * tickRateHz) + 1;
      } else {
        releaseTick = pressTick + 2;
      }
      if (releaseTick > nextPressTick) releaseTick = nextPressTick;
      if (releaseTick > totalTicks) releaseTick = totalTicks;

      actions.push(["P", pressTick, lane]);
      if (releaseTick > pressTick) {
        actions.push(["R", releaseTick, lane]);
      } else {
        actions.push(["R", pressTick, lane]);
      }
    }
  }

  return sortActions(actions);
}

/**
 * Baseline 1: All notes hit cleanly at nearest discrete tick, NO Surge activations.
 */
export function solveBaselineNoSurge(chart, mods, tickRateHz = DEFAULT_TICK_RATE_HZ) {
  const actions = buildNoteActions(chart, tickRateHz);
  const result = replayChartSync(chart, mods, actions, tickRateHz);
  return { actions, result, strategy: "baseline_no_surge" };
}

/**
 * Baseline 2 (upstream bot.ts equivalent): Activate Surge immediately when ready.
 */
export function solveGreedySurge(chart, mods, tickRateHz = DEFAULT_TICK_RATE_HZ) {
  const baseActions = buildNoteActions(chart, tickRateHz);
  const dt = 1 / tickRateHz;
  const totalTicks = Math.ceil((chart.duration + 0.05) * tickRateHz);

  const byTick = new Map();
  for (const act of baseActions) {
    let list = byTick.get(act[1]);
    if (!list) {
      list = [];
      byTick.set(act[1], list);
    }
    list.push(act);
  }

  const judge = new mods.Judge(chart.notes);
  const score = new mods.ScoreKeeper(chart);
  const pressed = Array.from({ length: LANE_COUNT }, () => false);
  const firstNote = chart.notes[0];
  const surgeTicks = [];

  function handle(events) {
    for (const ev of events) score.apply(ev);
  }

  for (let tick = 0; tick <= totalTicks; tick += 1) {
    const t = tick / tickRateHz;
    const list = byTick.get(tick);
    if (list) {
      for (const act of list) {
        if (act[0] === "R" && pressed[act[2]]) {
          pressed[act[2]] = false;
          handle(judge.release(act[2], t));
        }
      }
      for (const act of list) {
        if (act[0] === "P" && !pressed[act[2]]) {
          pressed[act[2]] = true;
          const isWarmup = firstNote !== undefined && t < firstNote.time - mods.HIT_WINDOWS.good;
          if (!isWarmup) handle(judge.press(act[2], t));
        }
      }
    }
    if (score.canActivateSurge && score.activateSurge()) {
      surgeTicks.push(tick);
    }
    handle(judge.advance(t));
    score.tick(dt);
    if (score.isFailed || t >= chart.duration) break;
  }

  const actions = sortActions([
    ...baseActions,
    ...surgeTicks.map((tk) => ["S", tk]),
  ]);
  const result = replayChartSync(chart, mods, actions, tickRateHz);
  return { actions, result, surgeTicks, strategy: "greedy_surge" };
}

/**
 * Extract per-tick exact score delta (without Surge) and phrase completion ticks
 * from an unmodified simulation pass with no Surge.
 */
function extractTimeline(chart, mods, baseActions, tickRateHz) {
  const dt = 1 / tickRateHz;
  const totalTicks = Math.ceil((chart.duration + 0.05) * tickRateHz);
  const byTick = new Map();
  for (const act of baseActions) {
    let list = byTick.get(act[1]);
    if (!list) {
      list = [];
      byTick.set(act[1], list);
    }
    list.push(act);
  }

  const judge = new mods.Judge(chart.notes);
  const score = new mods.ScoreKeeper(chart);
  const pressed = Array.from({ length: LANE_COUNT }, () => false);
  const firstNote = chart.notes[0];

  // gain[tick] = points earned during tick BEFORE score.tick (under 1x surge).
  // When Surge is active during tick, points earned are 2 * gain[tick], so extra = gain[tick].
  const gain = new Float64Array(totalTicks + 1);
  const phraseAt = new Int32Array(totalTicks + 1); // count of phrase completions at tick

  let finishedAt = totalTicks;
  for (let tick = 0; tick <= totalTicks; tick += 1) {
    const t = tick / tickRateHz;
    const prevScore = score.score;
    const list = byTick.get(tick);
    if (list) {
      for (const act of list) {
        if (act[0] === "R" && pressed[act[2]]) {
          pressed[act[2]] = false;
          for (const ev of judge.release(act[2], t)) {
            const fb = score.apply(ev);
            if (fb.phraseCompleted) phraseAt[tick] += 1;
          }
        }
      }
      for (const act of list) {
        if (act[0] === "P" && !pressed[act[2]]) {
          pressed[act[2]] = true;
          const isWarmup = firstNote !== undefined && t < firstNote.time - mods.HIT_WINDOWS.good;
          if (!isWarmup) {
            for (const ev of judge.press(act[2], t)) {
              const fb = score.apply(ev);
              if (fb.phraseCompleted) phraseAt[tick] += 1;
            }
          }
        }
      }
    }
    for (const ev of judge.advance(t)) {
      const fb = score.apply(ev);
      if (fb.phraseCompleted) phraseAt[tick] += 1;
    }
    gain[tick] = score.score - prevScore;
    score.tick(dt);
    if (t >= chart.duration) {
      finishedAt = tick;
      break;
    }
  }

  return { gain, phraseAt, totalTicks: finishedAt };
}

/**
 * Exact Dynamic Programming solver for Surge activation schedule on a coarse
 * integer grid (stride = 12 ticks = 0.1s at 120 Hz, where 1.0 Surge = 160 units
 * and +0.25 Surge = +40 units exactly), followed by single-tick coordinate
 * refinement directly against the unmodified upstream simulator.
 */
export function solveTasOptimalSurge(chart, mods, tickRateHz = DEFAULT_TICK_RATE_HZ) {
  const baseActions = buildNoteActions(chart, tickRateHz);
  const { gain, phraseAt, totalTicks } = extractTimeline(chart, mods, baseActions, tickRateHz);

  // At 120 Hz: SURGE_DRAIN_PER_SECOND = 1/16, so 16s = 1920 ticks.
  // With stride = 12 ticks (0.1s): 16s = 160 integer units; +0.25 surge = +40 units; min activate = 80 units.
  const stride = Math.max(1, Math.round(tickRateHz / 10));
  const B = Math.ceil((totalTicks + 1) / stride);
  const S_MAX = Math.round((1 / mods.SURGE_DRAIN_PER_SECOND) * (tickRateHz / stride));
  const S_ADD = Math.round(mods.SURGE_PER_PHRASE * S_MAX);
  const S_MIN = Math.round(mods.SURGE_TO_ACTIVATE * S_MAX);

  const bGain = new Float64Array(B);
  const bPhrase = new Int32Array(B);
  for (let t = 0; t <= totalTicks; t += 1) {
    const b = Math.floor(t / stride);
    bGain[b] += gain[t];
    bPhrase[b] += phraseAt[t];
  }

  // Forward DP: dp[active * (S_MAX + 1) + s] = best extra points from Surge
  // Keep backpointers compactly to reconstruct activation buckets.
  const W = S_MAX + 1;
  const N = 2 * W;
  const NEG_INF = -1e18;

  let cur = new Float64Array(N).fill(NEG_INF);
  cur[0] = 0; // inactive, surge = 0

  // Parent arrays per bucket (Uint16 stores encoded prev state, or 0xffff = none; Uint8 stores didActivate)
  const parentState = new Array(B);
  const didActivate = new Array(B);

  for (let b = 0; b < B; b += 1) {
    const next = new Float64Array(N).fill(NEG_INF);
    const pState = new Int32Array(N).fill(-1);
    const pAct = new Uint8Array(N);
    const g = bGain[b];
    const pDelta = bPhrase[b] * S_ADD;

    for (let idx = 0; idx < N; idx += 1) {
      const val = cur[idx];
      if (val <= NEG_INF * 0.5) continue;
      const active = idx >= W ? 1 : 0;
      const s0 = active ? idx - W : idx;

      // Phrase completions at bucket b happen before decision
      const sAfterPhrase = Math.min(S_MAX, s0 + pDelta);

      // Branch 1: keep current active state
      {
        const nActive = active;
        const nVal = val + (nActive ? g : 0);
        const sNext = nActive ? sAfterPhrase - 1 : sAfterPhrase;
        const finalActive = nActive && sNext > 0 ? 1 : 0;
        const finalS = Math.max(0, sNext);
        const nIdx = finalActive * W + finalS;
        if (nVal > next[nIdx]) {
          next[nIdx] = nVal;
          pState[nIdx] = idx;
          pAct[nIdx] = 0;
        }
      }

      // Branch 2: activate Surge if inactive and sAfterPhrase >= S_MIN
      if (!active && sAfterPhrase >= S_MIN) {
        const nVal = val + g;
        const sNext = sAfterPhrase - 1;
        const finalActive = sNext > 0 ? 1 : 0;
        const finalS = Math.max(0, sNext);
        const nIdx = finalActive * W + finalS;
        if (nVal > next[nIdx]) {
          next[nIdx] = nVal;
          pState[nIdx] = idx;
          pAct[nIdx] = 1;
        }
      }
    }

    parentState[b] = pState;
    didActivate[b] = pAct;
    cur = next;
  }

  let bestIdx = 0;
  let bestVal = NEG_INF;
  for (let idx = 0; idx < N; idx += 1) {
    if (cur[idx] > bestVal) {
      bestVal = cur[idx];
      bestIdx = idx;
    }
  }

  const dpBuckets = [];
  let trace = bestIdx;
  for (let b = B - 1; b >= 0; b -= 1) {
    if (didActivate[b][trace]) dpBuckets.push(b);
    trace = parentState[b][trace];
  }
  dpBuckets.reverse();

  // Map bucket starts to exact earliest eligible tick in [b*stride, (b+1)*stride)
  let surgeTicks = dpBuckets.map((b) => Math.min(totalTicks, b * stride));

  const evalSurge = (ticks) => {
    const clean = [...new Set(ticks.filter((t) => t >= 0 && t <= totalTicks))].sort((a, b) => a - b);
    const actions = sortActions([...baseActions, ...clean.map((t) => ["S", t])]);
    const res = replayChartSync(chart, mods, actions, tickRateHz);
    return { ticks: clean, actions, res };
  };

  let best = evalSurge(surgeTicks);

  // Coarse-to-fine local coordinate refinement against exact unmodified simulator
  const stepSizes = [stride * 2, stride, 4, 2, 1];
  for (const step of stepSizes) {
    let improved = true;
    let guard = 0;
    while (improved && guard < 12) {
      improved = false;
      guard += 1;
      for (let i = 0; i < best.ticks.length; i += 1) {
        const orig = best.ticks[i];
        const offsets = [-3 * step, -2 * step, -step, step, 2 * step, 3 * step];
        for (const off of offsets) {
          const candTick = orig + off;
          if (candTick < 0 || candTick > totalTicks) continue;
          const candTicks = [...best.ticks];
          candTicks[i] = candTick;
          const cand = evalSurge(candTicks);
          if (cand.res.finalScore > best.res.finalScore + 1e-6) {
            best = cand;
            improved = true;
            break;
          }
        }
      }
    }
  }

  return {
    actions: best.actions,
    result: best.res,
    surgeTicks: best.ticks,
    dpBuckets,
    dpExtraScoreEstimate: Number(bestVal.toFixed(4)),
    strategy: "tas_dp_surge_opt",
  };
}
