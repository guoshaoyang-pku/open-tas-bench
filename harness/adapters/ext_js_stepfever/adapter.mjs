import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as core from "/tmp/open-tas-ext-batch24/stepfever/packages/core/src/index.ts";

export const GAME_ID = "ext_js_stepfever";
export const REPO = "religa/stepfever";
export const COMMIT_SHA = "bfc323222aae35bbc9a35c7ec2ab7ccf3d0a9268";
export const LICENSE = "MIT";
export const DEFAULT_TICK_RATE_HZ = 60;

export function loadDifficulty(smPath, difficultyName) {
  const smText = fs.readFileSync(smPath, "utf8");
  const chart = core.parseSM(smText);
  const diff = chart.difficulties.find(
    (d) => d.name.toLowerCase() === difficultyName.toLowerCase()
  );
  if (!diff) {
    throw new Error(`Difficulty "${difficultyName}" not found in ${smPath}`);
  }
  return { chart, diff };
}

export function buildPlan(chart, diff, { tickRateHz = DEFAULT_TICK_RATE_HZ, offsetMs = 0 } = {}) {
  const timing = new core.TimingEngine(chart.bpmChanges, chart.stops, chart.offset);
  const offsetSec = offsetMs / 1000;
  const actions = [];
  let maxFrame = 0;

  for (const note of diff.notes) {
    if (note.noteType === "mine" || note.noteType === "fake") continue;
    const noteTime = timing.getAudioTimeAtBeat(note.beat);
    const frame = Math.max(0, Math.round((noteTime + offsetSec) * tickRateHz));
    actions.push({ frame, col: note.column, noteType: note.noteType });
    if (frame > maxFrame) maxFrame = frame;
  }

  actions.sort((a, b) => a.frame - b.frame || a.col - b.col);
  return {
    tickRateHz,
    offsetMs,
    maxFrame,
    actions: actions.map((a) => `${a.col}:${a.frame}`),
  };
}

export function simulateReplay(chart, diff, plan) {
  const tickRateHz = plan.tickRateHz;
  const dt = 1 / tickRateHz;
  const timeProvider = new core.VirtualTimeProvider();
  const timing = new core.TimingEngine(chart.bpmChanges, chart.stops, chart.offset);

  const playableNotes = diff.notes.filter((n) => n.noteType !== "mine" && n.noteType !== "fake");
  const lastNoteTime = playableNotes.reduce(
    (m, n) => Math.max(m, timing.getAudioTimeAtBeat(n.beat)),
    0
  );

  // Schedule actions by frame
  const byFrame = new Map();
  let lastActionFrame = 0;
  for (const act of plan.actions) {
    const [colStr, frameStr] = String(act).split(":");
    const col = Number(colStr);
    const frame = Number(frameStr);
    if (!byFrame.has(frame)) byFrame.set(frame, []);
    byFrame.get(frame).push(col);
    if (frame > lastActionFrame) lastActionFrame = frame;
  }

  const endFrame = Math.max(
    lastActionFrame + 1,
    Math.ceil((lastNoteTime + 0.5) * tickRateHz)
  );

  const conductor = new core.Conductor({
    bpmChanges: chart.bpmChanges,
    stops: chart.stops,
    offset: chart.offset,
    notes: playableNotes,
    timeProvider,
    globalOffset: 0,
  });

  const absErrorsMs = [];
  const signedErrorsMs = [];
  let strayInputs = 0;

  timeProvider.setTime(0);
  conductor.start();

  for (let frame = 0; frame <= endFrame; frame++) {
    const t = frame * dt;
    timeProvider.setTime(t);

    const cols = byFrame.get(frame);
    if (cols) {
      for (const col of cols) {
        const res = conductor.handleInput(col);
        if (res) {
          absErrorsMs.push(Math.abs(res.timingError));
          signedErrorsMs.push(res.timingError);
        } else {
          strayInputs++;
        }
      }
    }
    conductor.update(dt);
  }

  const finalScore = conductor.finalize();
  conductor.stop();

  const weightedPoints = Object.entries(finalScore.judgments).reduce(
    (sum, [j, count]) => sum + (core.JUDGMENT_WEIGHTS[j] ?? 0) * count,
    0
  );
  const maxWeightedPoints = playableNotes.length * 100;

  const meanAbsDeltaMs =
    absErrorsMs.length > 0
      ? Number((absErrorsMs.reduce((a, b) => a + b, 0) / absErrorsMs.length).toFixed(6))
      : null;
  const maxAbsDeltaMs =
    absErrorsMs.length > 0
      ? Number(Math.max(...absErrorsMs).toFixed(6))
      : null;

  const canonical = {
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    tick_rate_hz: tickRateHz,
    total_notes: playableNotes.length,
    total_frames: endFrame + 1,
    actions: plan.actions,
    judgments: finalScore.judgments,
    combo: finalScore.combo,
    max_combo: finalScore.maxCombo,
    accuracy: Number(finalScore.accuracy.toFixed(6)),
    grade: finalScore.grade,
    weighted_points: weightedPoints,
    max_weighted_points: maxWeightedPoints,
    stray_inputs: strayInputs,
    mean_abs_delta_ms: meanAbsDeltaMs,
    max_abs_delta_ms: maxAbsDeltaMs,
  };

  const hash =
    "sha256:" +
    crypto.createHash("sha256").update(JSON.stringify(canonical)).digest("hex");

  return { canonical, determinism_hash: hash, finalScore };
}
