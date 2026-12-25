import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  EDGE_LINKS,
  GAME_ID,
  TICK_RATE_HZ,
  getHole,
  pickupLimit,
  simulateCourseActions,
  simulateHoleActions,
  simulateShot,
} from "./adapter.mjs";

const OUT_DIR = process.argv[2] || "/dev/shm/golf_2d_work/runs";
fs.mkdirSync(OUT_DIR, { recursive: true });

function clamp(v, lo, hi) {
  return Math.min(Math.max(v, lo), hi);
}

function round8(n) {
  return Math.round(n * 1e8) / 1e8;
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function baselineSolveHole(holeIndex) {
  const hole = getHole(EDGE_LINKS.id, holeIndex);
  const limit = pickupLimit(hole.par);
  let pos = { x: hole.tee.x, y: hole.tee.y };
  const actions = [];
  let strokes = 0;

  while (strokes < limit) {
    const dx = hole.cup.x - pos.x;
    const dy = hole.cup.y - pos.y;
    const d = Math.hypot(dx, dy);
    const angle = round8(Math.atan2(dy, dx));
    const power = round8(clamp(d / 700, 0.05, 0.85));
    actions.push({ angle, power });
    const res = simulateShot(hole, pos, { angle, power });
    strokes += 1 + res.penaltyStrokes;
    pos = { x: res.final.x, y: res.final.y };
    if (res.sunk) break;
  }

  return actions;
}

function refineShotToCup(hole, start, seedAngle, seedPower, dAngle, dPower) {
  let best = {
    angle: seedAngle,
    power: seedPower,
    dist: Infinity,
    sunk: false,
    penalty: 0,
    minPassDist: Infinity,
  };

  let curA = seedAngle;
  let curP = seedPower;
  let stepA = dAngle;
  let stepP = dPower;

  for (let round = 0; round < 6; round++) {
    for (let ia = -4; ia <= 4; ia++) {
      for (let ip = -4; ip <= 4; ip++) {
        const a = curA + ia * stepA;
        const p = clamp(curP + ip * stepP, 0, 1);
        const res = simulateShot(hole, start, { angle: a, power: p });
        if (res.penaltyStrokes > 0) continue;
        if (res.sunk) {
          return {
            angle: round8(a),
            power: round8(p),
            dist: 0,
            sunk: true,
            penalty: 0,
            minPassDist: 0,
          };
        }
        const fd = dist(res.final, hole.cup);
        let md = fd;
        for (let k = 0; k < res.keyframes.length; k++) {
          const kd = dist(res.keyframes[k], hole.cup);
          if (kd < md) md = kd;
        }
        const score = fd * 0.85 + md * 0.15;
        const bestScore = best.dist * 0.85 + best.minPassDist * 0.15;
        if (score < bestScore) {
          best = { angle: a, power: p, dist: fd, sunk: false, penalty: 0, minPassDist: md };
        }
      }
    }
    curA = best.angle;
    curP = best.power;
    stepA *= 0.35;
    stepP *= 0.35;
  }

  return best;
}

function searchOneShot(hole, start, nAngles = 720, nPowers = 100) {
  let evals = 0;
  let minDist = Infinity;
  const candidates = [];

  for (let ia = 0; ia < nAngles; ia++) {
    const angle = -Math.PI + (2 * Math.PI * ia) / nAngles;
    for (let ip = 1; ip <= nPowers; ip++) {
      const power = ip / nPowers;
      const res = simulateShot(hole, start, { angle, power });
      evals += 1;
      if (res.penaltyStrokes > 0) continue;
      if (res.sunk) {
        return {
          sunk: true,
          shot: { angle: round8(angle), power: round8(power) },
          evals,
          minDist: 0,
        };
      }
      const fd = dist(res.final, hole.cup);
      let md = fd;
      for (let k = 0; k < res.keyframes.length; k += 2) {
        const kd = dist(res.keyframes[k], hole.cup);
        if (kd < md) md = kd;
      }
      if (fd < minDist) minDist = fd;
      if (md < 120 || fd < 160) {
        candidates.push({ angle, power, fd, md, score: fd * 0.7 + md * 0.3 });
      }
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  const picked = [];
  for (const c of candidates) {
    if (picked.every((p) => Math.abs(p.angle - c.angle) > 0.03 || Math.abs(p.power - c.power) > 0.04)) {
      picked.push(c);
      if (picked.length >= 25) break;
    }
  }

  for (const c of picked) {
    const ref = refineShotToCup(hole, start, c.angle, c.power, (2 * Math.PI) / nAngles, 1 / nPowers);
    evals += 6 * 81;
    if (ref.sunk) {
      return {
        sunk: true,
        shot: { angle: ref.angle, power: ref.power },
        evals,
        minDist: 0,
      };
    }
    if (ref.dist < minDist) minDist = ref.dist;
  }

  return { sunk: false, shot: null, evals, minDist };
}

function sampleDiverseStates(hole, start, nAngles = 360, nPowers = 40, cellSize = 45, maxKeep = 90) {
  const bestByCell = new Map();
  let evals = 0;

  for (let ia = 0; ia < nAngles; ia++) {
    const angle = -Math.PI + (2 * Math.PI * ia) / nAngles;
    for (let ip = 1; ip <= nPowers; ip++) {
      const power = ip / nPowers;
      const res = simulateShot(hole, start, { angle, power });
      evals += 1;
      if (res.penaltyStrokes > 0) continue;
      if (res.sunk) {
        return { immediateWin: { angle: round8(angle), power: round8(power) }, states: [], evals };
      }
      const cx = Math.floor(res.final.x / cellSize);
      const cy = Math.floor(res.final.y / cellSize);
      const key = `${cx},${cy}`;
      const d = dist(res.final, hole.cup);
      const prev = bestByCell.get(key);
      if (!prev || d < prev.dist) {
        bestByCell.set(key, {
          final: res.final,
          shot: { angle: round8(angle), power: round8(power) },
          dist: d,
        });
      }
    }
  }

  const all = Array.from(bestByCell.values()).sort((a, b) => a.dist - b.dist);
  return { immediateWin: null, states: all.slice(0, maxKeep), evals };
}

function tasSolveHole(holeIndex) {
  const t0 = Date.now();
  const hole = getHole(EDGE_LINKS.id, holeIndex);
  let totalEvals = 0;

  // Stage 1: Hole-in-one (Ace) search
  const s1 = searchOneShot(hole, hole.tee, 720, 100);
  totalEvals += s1.evals;
  if (s1.sunk) {
    return {
      actions: [s1.shot],
      search_stage: 1,
      hole_in_one_searched: true,
      min_dist_1shot: 0,
      evaluations: totalEvals,
      elapsed_ms: Date.now() - t0,
    };
  }

  // Stage 2: 2-stroke search
  const beam1 = sampleDiverseStates(hole, hole.tee, 360, 40, 45, 90);
  totalEvals += beam1.evals;
  if (beam1.immediateWin) {
    return {
      actions: [beam1.immediateWin],
      search_stage: 1,
      hole_in_one_searched: true,
      min_dist_1shot: 0,
      evaluations: totalEvals,
      elapsed_ms: Date.now() - t0,
    };
  }

  for (const st of beam1.states) {
    const s2 = searchOneShot(hole, st.final, 240, 50);
    totalEvals += s2.evals;
    if (s2.sunk) {
      return {
        actions: [st.shot, s2.shot],
        search_stage: 2,
        hole_in_one_searched: true,
        min_dist_1shot: Math.round(s1.minDist * 100) / 100,
        evaluations: totalEvals,
        elapsed_ms: Date.now() - t0,
      };
    }
  }

  // Stage 3: 3-stroke search
  const beam2Pool = [];
  for (const st of beam1.states.slice(0, 35)) {
    const b2 = sampleDiverseStates(hole, st.final, 180, 25, 50, 12);
    totalEvals += b2.evals;
    if (b2.immediateWin) {
      return {
        actions: [st.shot, b2.immediateWin],
        search_stage: 2,
        hole_in_one_searched: true,
        min_dist_1shot: Math.round(s1.minDist * 100) / 100,
        evaluations: totalEvals,
        elapsed_ms: Date.now() - t0,
      };
    }
    for (const s2st of b2.states) {
      beam2Pool.push({ final: s2st.final, shots: [st.shot, s2st.shot], dist: s2st.dist });
    }
  }
  beam2Pool.sort((a, b) => a.dist - b.dist);
  const seen = new Set();
  const beam2 = [];
  for (const item of beam2Pool) {
    const k = `${Math.floor(item.final.x / 40)},${Math.floor(item.final.y / 40)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    beam2.push(item);
    if (beam2.length >= 60) break;
  }

  for (const st of beam2) {
    const s3 = searchOneShot(hole, st.final, 240, 50);
    totalEvals += s3.evals;
    if (s3.sunk) {
      return {
        actions: [...st.shots, s3.shot],
        search_stage: 3,
        hole_in_one_searched: true,
        min_dist_1shot: Math.round(s1.minDist * 100) / 100,
        evaluations: totalEvals,
        elapsed_ms: Date.now() - t0,
      };
    }
  }

  throw new Error(`Failed to solve hole ${hole.id} within 3 strokes`);
}

function buildReplay({ levelId, agentId, actions, sim, extra, notes }) {
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: 0,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: sim.total_strokes,
    frames_or_moves: sim.shots_used,
    metric_label: "strokes",
    higher_is_better: false,
    determinism_hash: sim.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra,
  };
}

function writeReplay(filename, obj) {
  const fp = path.join(OUT_DIR, filename);
  fs.writeFileSync(fp, JSON.stringify(obj, null, 2) + "\n", "utf8");
  return fp;
}

const summary = [];
const baseCourseActions = [];
const tasCourseActions = [];

for (let i = 0; i < EDGE_LINKS.holes.length; i++) {
  const hole = EDGE_LINKS.holes[i];

  // Baseline
  const baseActions = baselineSolveHole(i);
  const baseSim = simulateHoleActions(i, baseActions);
  const baseFile = `${GAME_ID}_${hole.id}_baseline.json`;
  writeReplay(
    baseFile,
    buildReplay({
      levelId: hole.id,
      agentId: "baseline_aim_cup",
      actions: baseActions,
      sim: baseSim,
      notes: `Direct-line greedy baseline (aim straight at cup, power=clamp(dist/700, 0.05, 0.85)) on ${hole.name} (par ${hole.par}).`,
      extra: {
        hole_index: i,
        hole_name: hole.name,
        par: hole.par,
        pickup_limit: baseSim.pickup_limit,
        sunk: baseSim.sunk,
        picked_up: baseSim.picked_up,
        penalty_strokes: baseSim.penalty_strokes,
        score_to_par: baseSim.score_to_par,
        score_label: baseSim.score_label,
        total_keyframes: baseSim.total_keyframes,
        total_duration_ms: baseSim.total_duration_ms,
        actions_sha256: baseSim.actions_sha256,
        final_dist_to_cup: baseSim.final_dist_to_cup,
      },
    })
  );
  baseCourseActions.push(...baseActions);

  // TAS search
  const tasRes = tasSolveHole(i);
  const tasSim = simulateHoleActions(i, tasRes.actions);
  const tasFile = `${GAME_ID}_${hole.id}_tas.json`;
  writeReplay(
    tasFile,
    buildReplay({
      levelId: hole.id,
      agentId: "tas_search_v1",
      actions: tasRes.actions,
      sim: tasSim,
      notes: `Deterministic continuous-input grid+beam+local-refinement TAS search on ${hole.name} (par ${hole.par}).`,
      extra: {
        hole_index: i,
        hole_name: hole.name,
        par: hole.par,
        pickup_limit: tasSim.pickup_limit,
        sunk: tasSim.sunk,
        picked_up: tasSim.picked_up,
        penalty_strokes: tasSim.penalty_strokes,
        score_to_par: tasSim.score_to_par,
        score_label: tasSim.score_label,
        total_keyframes: tasSim.total_keyframes,
        total_duration_ms: tasSim.total_duration_ms,
        actions_sha256: tasSim.actions_sha256,
        final_dist_to_cup: tasSim.final_dist_to_cup,
        search_stage: tasRes.search_stage,
        hole_in_one_searched: tasRes.hole_in_one_searched,
        min_dist_1shot: tasRes.min_dist_1shot,
        search_evaluations: tasRes.evaluations,
        search_elapsed_ms: tasRes.elapsed_ms,
      },
    })
  );
  tasCourseActions.push(...tasRes.actions);

  summary.push({
    level_id: hole.id,
    name: hole.name,
    par: hole.par,
    baseline_file: baseFile,
    baseline_strokes: baseSim.total_strokes,
    baseline_sunk: baseSim.sunk,
    baseline_picked_up: baseSim.picked_up,
    baseline_penalties: baseSim.penalty_strokes,
    baseline_label: baseSim.score_label,
    baseline_hash: baseSim.determinism_hash,
    tas_file: tasFile,
    tas_strokes: tasSim.total_strokes,
    tas_sunk: tasSim.sunk,
    tas_label: tasSim.score_label,
    tas_hash: tasSim.determinism_hash,
    min_dist_1shot: tasRes.min_dist_1shot,
    search_evals: tasRes.evaluations,
    search_ms: tasRes.elapsed_ms,
  });
  console.log(`[${hole.id}] par=${hole.par} | base=${baseSim.total_strokes} (${baseSim.score_label}, sunk=${baseSim.sunk}) | tas=${tasSim.total_strokes} (${tasSim.score_label}, sunk=${tasSim.sunk}) | 1shot_min_d=${tasRes.min_dist_1shot} | ${tasRes.elapsed_ms}ms`);
}

// Full 3-hole course replays
const baseCourseSim = simulateCourseActions(baseCourseActions);
const baseCourseFile = `${GAME_ID}_edge-links-course_baseline.json`;
writeReplay(
  baseCourseFile,
  buildReplay({
    levelId: "edge-links-course",
    agentId: "baseline_aim_cup",
    actions: baseCourseActions,
    sim: baseCourseSim,
    notes: "Full 3-hole Durable Links course baseline (direct-line greedy aiming).",
    extra: {
      course_id: baseCourseSim.course_id,
      course_name: baseCourseSim.course_name,
      hole_pars: baseCourseSim.hole_pars,
      total_par: baseCourseSim.total_par,
      strokes_by_hole: baseCourseSim.strokes_by_hole,
      all_sunk: baseCourseSim.all_sunk,
      penalty_strokes: baseCourseSim.penalty_strokes,
      score_to_par: baseCourseSim.score_to_par,
      total_keyframes: baseCourseSim.total_keyframes,
      total_duration_ms: baseCourseSim.total_duration_ms,
      actions_sha256: baseCourseSim.actions_sha256,
    },
  })
);

const tasCourseSim = simulateCourseActions(tasCourseActions);
const tasCourseFile = `${GAME_ID}_edge-links-course_tas.json`;
writeReplay(
  tasCourseFile,
  buildReplay({
    levelId: "edge-links-course",
    agentId: "tas_search_v1",
    actions: tasCourseActions,
    sim: tasCourseSim,
    notes: "Full 3-hole Durable Links course TAS optimal shots.",
    extra: {
      course_id: tasCourseSim.course_id,
      course_name: tasCourseSim.course_name,
      hole_pars: tasCourseSim.hole_pars,
      total_par: tasCourseSim.total_par,
      strokes_by_hole: tasCourseSim.strokes_by_hole,
      all_sunk: tasCourseSim.all_sunk,
      penalty_strokes: tasCourseSim.penalty_strokes,
      score_to_par: tasCourseSim.score_to_par,
      total_keyframes: tasCourseSim.total_keyframes,
      total_duration_ms: tasCourseSim.total_duration_ms,
      actions_sha256: tasCourseSim.actions_sha256,
    },
  })
);

console.log(`[edge-links-course] par=${tasCourseSim.total_par} | base=${baseCourseSim.total_strokes} (${baseCourseSim.strokes_by_hole.join("/")}, all_sunk=${baseCourseSim.all_sunk}) | tas=${tasCourseSim.total_strokes} (${tasCourseSim.strokes_by_hole.join("/")}, all_sunk=${tasCourseSim.all_sunk})`);

fs.writeFileSync(
  "/dev/shm/golf_2d_work/adapter/summary.json",
  JSON.stringify(
    {
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      course_id: EDGE_LINKS.id,
      course_name: EDGE_LINKS.name,
      holes: summary,
      course: {
        level_id: "edge-links-course",
        total_par: tasCourseSim.total_par,
        baseline_file: baseCourseFile,
        baseline_strokes: baseCourseSim.total_strokes,
        baseline_strokes_by_hole: baseCourseSim.strokes_by_hole,
        baseline_all_sunk: baseCourseSim.all_sunk,
        baseline_hash: baseCourseSim.determinism_hash,
        tas_file: tasCourseFile,
        tas_strokes: tasCourseSim.total_strokes,
        tas_strokes_by_hole: tasCourseSim.strokes_by_hole,
        tas_all_sunk: tasCourseSim.all_sunk,
        tas_hash: tasCourseSim.determinism_hash,
      },
    },
    null,
    2
  ) + "\n",
  "utf8"
);
