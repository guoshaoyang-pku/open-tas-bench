/**
 * Baseline scripted player vs frame-exact Beam/A* + post-polish speedrun TAS solver
 * directly over the live 120 Hz TriquiEngine physics core (zero surrogate physics).
 */
import { createSim, ROOMS } from "./adapter.mjs";

/**
 * Simple human-style scripted baseline agent:
 * - Steers horizontally toward the next waypoint (or goal).
 * - Jumps on landing, wall contact, or air-jump when below target.
 * - Uses dash (up-right / up-left) when available and below target.
 */
export function solveBaseline(roomId) {
  const t0 = process.hrtime.bigint();
  const sim = createSim(roomId);
  const room = ROOMS[roomId];
  const actions = [];
  let wpIdx = 0;
  let cleared = false;
  let lastJumpTick = -100;
  let jumpHoldTicks = 0;

  for (let t = 0; t < room.maxTicks; t++) {
    const b = sim.body;
    const p = sim.player;
    const wp = room.waypoints[Math.min(wpIdx, room.waypoints.length - 1)];
    const dx = wp.x - b.x;
    const dy = wp.y - b.y;
    if (wpIdx < room.waypoints.length - 1 && Math.hypot(dx, dy) < 42) {
      wpIdx++;
    }

    let a = "";
    if (roomId === "walljump") {
      const phase = Math.floor(t / 28) % 2;
      a += phase === 0 ? "L" : "R";
      if ((b.grounded || p.wallSide !== 0) && t - lastJumpTick >= 20) {
        a += "J";
        lastJumpTick = t;
        jumpHoldTicks = 18;
      } else if (jumpHoldTicks > 0) {
        a += "J";
        jumpHoldTicks--;
      }
    } else if (roomId === "oneway") {
      if (b.grounded && t - lastJumpTick >= 14) {
        a += "J";
        lastJumpTick = t;
        jumpHoldTicks = 42;
      } else if (jumpHoldTicks > 0) {
        a += "J";
        jumpHoldTicks--;
      }
    } else {
      if (dx > 8) a += "R";
      else if (dx < -8) a += "L";

      if (dy < -12 && b.grounded && t - lastJumpTick >= 10) {
        a += "J";
        lastJumpTick = t;
        jumpHoldTicks = 36;
      } else if (jumpHoldTicks > 0) {
        a += "J";
        jumpHoldTicks--;
      } else if (
        roomId === "airjump" &&
        !b.grounded &&
        b.velocityY > 40 &&
        p.jumpsLeft > 0 &&
        t - lastJumpTick >= 18
      ) {
        a += "J";
        lastJumpTick = t;
        jumpHoldTicks = 24;
      } else if (
        roomId === "dash" &&
        !b.grounded &&
        p.dashesLeft > 0 &&
        p.dashing <= 0 &&
        b.velocityY > -80 &&
        t - lastJumpTick >= 14
      ) {
        a = (dx >= 0 ? "UR" : "UL") + "X";
        lastJumpTick = t;
      }
    }
    if (!a) a = "_";
    actions.push(a);
    sim.step(a);
    if (sim.isGoal()) {
      cleared = true;
      break;
    }
  }
  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  return { cleared, ticks: actions.length, actions, evals: actions.length, elapsedSec };
}

function getActionPalette(roomId) {
  if (roomId === "dash") {
    return ["L", "R", "LJ", "RJ", "J", "_", "RX", "LX", "UX", "URX", "ULX"];
  }
  return ["L", "R", "LJ", "RJ", "J", "_"];
}

function stateBucket(s, roomId) {
  const bx = Math.floor(s.x / 6);
  const by = Math.floor(s.y / 6);
  const bvx = Math.round(s.vx / 55);
  const bvy = Math.round(s.vy / 65);
  const g = s.touchB ? 1 : 0;
  const w = s.wallSide + 1;
  const jh = s.inJump ? 1 : 0;
  const dash = s.dashing > 0 ? 1 : 0;
  const dc = roomId === "dash" ? (s.sinceDash < 0.2 ? 1 : 0) : 0;
  return `${bx},${by},${bvx},${bvy},${g},${w},${s.jumpsLeft},${s.dashesLeft},${dash},${dc},${jh}`;
}

function heuristic(s, room) {
  const g = room.goal;
  const cx = s.x + 10;
  const feetY = s.y + 28;
  const gx = g.targetX + 10;
  const gy = g.targetY + 28;
  const dy = Math.abs(feetY - gy);
  const dx = Math.abs(cx - gx);
  const base =
    room.id === "walljump" || room.id === "oneway"
      ? dy * 2.2 + dx * 0.25
      : dy * 1.65 + dx * 0.85;
  const velBonus = feetY > gy && s.vy < 0 ? Math.max(-25, s.vy * 0.04) : 0;
  const airPenalty = 0;
  const dashBonus = room.id === "dash" ? -s.dashesLeft * 12 : 0;
  return base + velBonus + airPenalty + dashBonus;
}

function reconstructActions(node) {
  const chunks = [];
  let cur = node;
  while (cur && cur.parent) {
    chunks.push(cur.chunk);
    cur = cur.parent;
  }
  chunks.reverse();
  return chunks.flat();
}

export function solveBeamTAS(roomId, opts = {}) {
  const t0 = process.hrtime.bigint();
  const room = ROOMS[roomId];
  const sim = createSim(roomId);
  const palette = getActionPalette(roomId);
  const beamWidth =
    opts.beamWidth ?? (roomId === "dash" ? 420 : roomId === "airjump" ? 900 : 260);
  const macroTicks =
    opts.macroTicks ?? (roomId === "walljump" ? 4 : (roomId === "oneway" || roomId === "airjump") ? 5 : 6);
  const maxDepth = opts.maxDepth ?? Math.ceil(room.maxTicks / macroTicks);

  let evals = 0;
  const initSnap = sim.snapshot();
  let beam = [
    {
      snap: initSnap,
      h: heuristic(initSnap, room),
      parent: null,
      chunk: null,
      ticks: 0,
    },
  ];

  const visitedBestTick = new Map();
  visitedBestTick.set(stateBucket(initSnap, roomId), 0);

  let bestSolution = null;

  for (let depth = 0; depth < maxDepth; depth++) {
    const nextMap = new Map();

    for (let bi = 0; bi < beam.length; bi++) {
      const node = beam[bi];
      if (bestSolution && node.ticks >= bestSolution.ticks) continue;

      const s0 = node.snap;
      const distY = Math.abs(s0.y + 28 - (room.goal.targetY + 28));
      const distX = Math.abs(s0.x + 10 - (room.goal.targetX + 10));
      const nearGoal = distY < 70 && distX < 90;
      const stepLen = nearGoal ? Math.min(macroTicks, 3) : macroTicks;

      for (let ai = 0; ai < palette.length; ai++) {
        const a = palette[ai];
        if (
          a.includes("X") &&
          (s0.dashesLeft <= 0 ||
            s0.dashing > 0 ||
            s0.sinceDash < room.tuning.dashCooldown)
        ) {
          continue;
        }
        sim.restore(s0);
        const chunk = [];
        let cleared = false;
        let hitTick = 0;

        for (let k = 0; k < stepLen; k++) {
          const act = k === 0 ? a : a.replace("X", "");
          const actClean = act || "_";
          sim.step(actClean);
          chunk.push(actClean);
          evals++;
          if (sim.isGoal()) {
            cleared = true;
            hitTick = k + 1;
            break;
          }
        }

        if (cleared) {
          const totalTicks = s0.ticks + hitTick;
          if (!bestSolution || totalTicks < bestSolution.ticks) {
            bestSolution = {
              ticks: totalTicks,
              actions: reconstructActions({
                parent: node,
                chunk: chunk.slice(0, hitTick),
              }),
            };
          }
          continue;
        }

        const ns = sim.snapshot();
        if (ns.deaths > 0) continue;
        const bk = stateBucket(ns, roomId);
        const prevTick = visitedBestTick.get(bk);
        if (prevTick !== undefined && prevTick <= ns.ticks - macroTicks) {
          continue;
        }
        const h = heuristic(ns, room);
        const existing = nextMap.get(bk);
        if (
          !existing ||
          h < existing.h ||
          (h === existing.h && ns.ticks < existing.ticks)
        ) {
          nextMap.set(bk, {
            snap: ns,
            h,
            parent: node,
            chunk,
            ticks: ns.ticks,
          });
        }
      }
    }

    if (nextMap.size === 0) break;
    const candidates = [...nextMap.values()];
    candidates.sort((a, b) => a.h - b.h || a.ticks - b.ticks);

    const keepTop = Math.floor(beamWidth * 0.85);
    const nextBeam = candidates.slice(0, keepTop);
    if (candidates.length > keepTop) {
      const rest = candidates.slice(keepTop);
      rest.sort((a, b) => a.snap.y - b.snap.y || Math.abs(a.snap.vx) - Math.abs(b.snap.vx));
      nextBeam.push(...rest.slice(0, beamWidth - keepTop));
    }

    for (const c of nextBeam) {
      const bk = stateBucket(c.snap, roomId);
      const prev = visitedBestTick.get(bk);
      if (prev === undefined || c.ticks < prev) {
        visitedBestTick.set(bk, c.ticks);
      }
    }
    beam = nextBeam;

    if (bestSolution && depth > Math.ceil(bestSolution.ticks / macroTicks) + 4) {
      break;
    }
  }

  let polished = bestSolution ? [...bestSolution.actions] : [];
  let polishEvals = 0;
  if (polished.length > 0) {
    const res = polishActions(roomId, polished);
    polished = res.actions;
    polishEvals = res.evals;
  }

  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  return {
    cleared: polished.length > 0,
    ticks: polished.length,
    rawBeamTicks: bestSolution ? bestSolution.ticks : 0,
    actions: polished,
    evals: evals + polishEvals,
    elapsedSec,
  };
}

function polishActions(roomId, initialActions) {
  let best = [...initialActions];
  let evals = 0;

  const evalSeq = (seq) => {
    const sim = createSim(roomId);
    for (let i = 0; i < seq.length; i++) {
      sim.step(seq[i]);
      evals++;
      if (sim.isGoal()) return i + 1;
    }
    return 0;
  };

  for (const delLen of [4, 2, 1]) {
    let improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i + delLen < best.length; i++) {
        const cand = best.slice(0, i).concat(best.slice(i + delLen));
        const hit = evalSeq(cand);
        if (hit > 0 && hit < best.length) {
          best = cand.slice(0, hit);
          improved = true;
          break;
        }
      }
    }
  }

  return { actions: best, evals };
}
