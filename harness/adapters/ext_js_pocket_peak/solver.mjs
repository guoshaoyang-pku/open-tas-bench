import {
  BOUNCE,
  ENEMIES,
  FRAGMENTS,
  PLATFORMS,
  SUMMIT,
} from "./physics_bundle.mjs";
import {
  cloneState,
  createState,
  encodeAction,
  step,
} from "./adapter.mjs";

const RAD_TO_DEG = 180 / Math.PI;
const normDeg = (d) => ((Math.round(d) % 360) + 360) % 360;
const angleDeg = (fx, fz, tx, tz) => normDeg(Math.atan2(tz - fz, tx - fx) * RAD_TO_DEG);
const distXZ = (ax, az, bx, bz) => Math.hypot(bx - ax, bz - az);

// Target specs: each leg guides the beam solver cleanly without altering physics.
function getLegTargetPos(s, goal) {
  if (goal.type === "frag") {
    const f = FRAGMENTS[goal.idx];
    const fy = f.y + Math.sin(s.worldTime * 2 + goal.idx) * 0.13;
    return { x: f.x, y: fy, z: f.z };
  }
  if (goal.type === "summit") {
    const sy = SUMMIT.y + Math.sin(s.worldTime * 2) * 0.16;
    return { x: SUMMIT.x, y: sy, z: SUMMIT.z };
  }
  return { x: goal.x, y: goal.y, z: goal.z };
}

function isGoalReached(s, goal) {
  if (goal.type === "frag") return !!(s.fragmentsMask & (1 << goal.idx));
  if (goal.type === "summit") return s.mode === "won";
  const p = s.player.position;
  return distXZ(p.x, p.z, goal.x, goal.z) <= (goal.radius ?? 0.9) &&
    Math.abs(p.y - goal.y) <= (goal.yTol ?? 1.2);
}

// Compute a clean heuristic distance to goal (lower is better).
function scoreState(s, goal, startTick) {
  const p = s.player.position;
  const v = s.player.velocity;
  if (s.falls > 0 || s.deaths > 0 || s.hits > 0) return 1e9;
  if (p.y < -2.0) return 1e8;

  const t = getLegTargetPos(s, goal);
  const dx = t.x - p.x;
  const dz = t.z - p.z;
  const dXZ = Math.hypot(dx, dz);
  // Center height vs target height
  const centerY = p.y + 0.65;
  const dy = t.y - centerY;
  const d3 = Math.hypot(dx, dy, dz);

  // Bonus for moving toward target
  const dirLen = Math.max(0.01, dXZ);
  const vToward = (v.x * dx + v.z * dz) / dirLen;

  let score = d3 * 2.0 + dXZ * 0.8 - vToward * 0.12;
  // Penalize being far below target without upward velocity or jumps left
  if (dy > 0.6) {
    const jumpsLeft = Math.max(0, 2 - s.player.jumps);
    if (!s.player.grounded && jumpsLeft === 0 && v.y < 0) {
      score += 4.0 * dy;
    } else {
      score += 1.2 * dy;
    }
  }
  // Strong penalty for falling below platform level when close to gap
  if (p.y < -0.5) score += 20.0 * Math.abs(p.y);
  // Tiny preference for keeping jumps available while grounded
  if (s.player.grounded) score -= 0.15;
  // Time tie-break
  score += (s.tick - startTick) * 0.002;
  return score;
}

// Beam search for a single leg
function solveLegBeam(initialState, goal, opts = {}) {
  const beamWidth = opts.beamWidth ?? 28;
  const macroTicks = opts.macroTicks ?? 10;
  const maxSteps = opts.maxSteps ?? 120; // maxSteps * macroTicks ticks
  const useRun = opts.run !== false;
  const angleOffsets = opts.angleOffsets ?? [0, -25, 25, -55, 55];

  const startTick = initialState.tick;
  let beam = [{ state: cloneState(initialState), actions: [] }];

  for (let stepIdx = 0; stepIdx < maxSteps; stepIdx++) {
    const nextBeam = [];
    for (const node of beam) {
      if (isGoalReached(node.state, goal)) {
        return node;
      }
      const s0 = node.state;
      const p0 = s0.player.position;
      const t0 = getLegTargetPos(s0, goal);
      const baseDeg = angleDeg(p0.x, p0.z, t0.x, t0.z);
      const dXZ = distXZ(p0.x, p0.z, t0.x, t0.z);
      const dy = t0.y - (p0.y + 0.65);

      const candidates = [];
      // Build action candidates: (angle, jumpMode)
      // jumpMode: 0 = release all, 1 = hold full macro, 2 = press tick 0 then hold
      const jumpsLeft = s0.player.grounded || s0.player.coyote > 0 || s0.player.jumps < 2;
      const jumpModes = [0];
      if (jumpsLeft || s0.prevJumpHeld) jumpModes.push(1);
      if (jumpsLeft && s0.prevJumpHeld) jumpModes.push(3); // release 1 tick then press+hold (for double jump!)

      // If close to target vertically or horizontally, include tighter angles
      const offsets = dXZ < 2.2 ? [0, -15, 15, -40, 40, -90, 90] : angleOffsets;

      for (const off of offsets) {
        const deg = normDeg(baseDeg + off);
        for (const jm of jumpModes) {
          // Prune obviously useless double-jump while still low on flat ground
          if (jm === 3 && s0.player.grounded) continue;
          candidates.push({ deg, jm });
        }
      }
      // Also allow staying straight toward target with no move when nearly directly beneath
      if (dXZ < 0.8 && dy > 0.3) {
        candidates.push({ deg: -1, jm: 1 });
        if (s0.prevJumpHeld && jumpsLeft) candidates.push({ deg: -1, jm: 3 });
      }

      for (const c of candidates) {
        const ns = cloneState(s0);
        const acts = [];
        let reached = false;
        let bad = false;
        for (let k = 0; k < macroTicks; k++) {
          let jumpHeld = false;
          if (c.jm === 1) jumpHeld = true;
          else if (c.jm === 3) jumpHeld = k >= 1;
          const tok = c.deg < 0
            ? (jumpHeld ? "J" : "N")
            : encodeAction({ deg: c.deg, jumpHeld, run: useRun });
          step(ns, tok);
          acts.push(tok);
          if (ns.falls > 0 || ns.deaths > 0 || ns.hits > 0 || ns.player.position.y < -2.0) {
            bad = true;
            break;
          }
          if (isGoalReached(ns, goal)) {
            reached = true;
            break;
          }
        }
        if (bad) continue;
        if (reached) {
          return { state: ns, actions: node.actions.concat(acts) };
        }
        const sc = scoreState(ns, goal, startTick);
        nextBeam.push({ state: ns, actions: node.actions.concat(acts), score: sc });
      }
    }
    if (nextBeam.length === 0) break;
    // Spatial-state deduplication so beam explores diverse trajectories
    nextBeam.sort((a, b) => a.score - b.score);
    const pruned = [];
    const seen = new Set();
    for (const n of nextBeam) {
      const p = n.state.player.position;
      const key = `${Math.round(p.x * 2)}:${Math.round(p.y * 2)}:${Math.round(p.z * 2)}:${n.state.player.grounded ? 1 : 0}:${n.state.player.jumps}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pruned.push(n);
      if (pruned.length >= beamWidth) break;
    }
    beam = pruned;
  }
  return null;
}

// Execute a multi-leg plan using beam search on each leg
function solveRoute(legs, opts = {}) {
  let state = createState();
  let allActions = [];
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const legOpts = { ...opts, ...(leg.opts || {}) };
    const res = solveLegBeam(state, leg.goal, legOpts);
    if (!res) return null;
    state = res.state;
    allActions = allActions.concat(res.actions);
  }
  return { state, actions: allActions };
}

// Build exact waypoint legs for a given fragment permutation [a, b, c] -> summit
export function buildRouteLegs(perm, useBounce = false) {
  const legs = [];
  let loc = "home";
  const goTo = (target) => {
    if (target === "frag0") {
      if (loc === "island") legs.push({ goal: { type: "wp", x: 7.4, y: 0.0, z: -3.5, radius: 1.5, yTol: 1.5 } });
      if (loc === "home" && useBounce) {
        legs.push({ goal: { type: "wp", x: BOUNCE.x, y: 0.0, z: BOUNCE.z, radius: 0.7, yTol: 0.5 } });
      }
      legs.push({ goal: { type: "frag", idx: 0 } });
      loc = "garden";
    } else if (target === "frag1") {
      if (loc === "garden" || loc === "upper" || loc === "summit") {
        legs.push({ goal: { type: "wp", x: 5.5, y: 0.0, z: -3.2, radius: 1.8, yTol: 1.5 } });
      }
      // Approach edge of home at x=8.2, z=-3.7 then jump to frag 1
      legs.push({ goal: { type: "wp", x: 7.6, y: 0.0, z: -3.7, radius: 1.1, yTol: 1.0 } });
      legs.push({ goal: { type: "frag", idx: 1 } });
      loc = "island";
    } else if (target === "frag2") {
      if (loc === "island") {
        legs.push({ goal: { type: "wp", x: 7.6, y: 0.0, z: -3.7, radius: 1.3, yTol: 1.0 } });
        legs.push({ goal: { type: "wp", x: 1.5, y: 2.85, z: -4.2, radius: 1.4, yTol: 1.2 } });
      } else if (loc === "home") {
        if (useBounce) {
          legs.push({ goal: { type: "wp", x: BOUNCE.x, y: 0.0, z: BOUNCE.z, radius: 0.7, yTol: 0.5 } });
        } else {
          legs.push({ goal: { type: "wp", x: -0.9, y: 1.5, z: -2.3, radius: 1.2, yTol: 1.0 } });
        }
      }
      legs.push({ goal: { type: "frag", idx: 2 } });
      loc = "upper";
    }
  };
  for (const idx of perm) goTo(`frag${idx}`);
  if (loc === "island") {
    legs.push({ goal: { type: "wp", x: 7.6, y: 0.0, z: -3.7, radius: 1.3, yTol: 1.0 } });
    legs.push({ goal: { type: "wp", x: 1.5, y: 2.85, z: -4.2, radius: 1.4, yTol: 1.2 } });
  } else if (loc === "garden") {
    legs.push({ goal: { type: "wp", x: -0.9, y: 1.5, z: -2.3, radius: 1.2, yTol: 1.0 } });
    legs.push({ goal: { type: "wp", x: 1.5, y: 2.85, z: -4.2, radius: 1.4, yTol: 1.2 } });
  }
  legs.push({ goal: { type: "summit" } });
  return legs;
}

// Direct leg-free beam solver per fragment (tries straight jump chains!)
export function buildDirectLegs(perm) {
  const legs = perm.map((idx) => ({ goal: { type: "frag", idx } }));
  legs.push({ goal: { type: "summit" } });
  return legs;
}

export function solveBaselineNoop() {
  const actions = Array.from({ length: 120 }, () => "N");
  const s = createState();
  for (const a of actions) step(s, a);
  return { name: "baseline_noop", state: s, actions };
}

export function solveBaselineWalk() {
  // Naive walk-speed route (run: false) visiting standard platforms
  const legs = buildRouteLegs([0, 2, 1], false);
  // Insert explicit step/middle for classic walk route
  const walkLegs = [
    { goal: { type: "frag", idx: 0 } },
    { goal: { type: "wp", x: -0.9, y: 1.5, z: -2.3, radius: 1.0, yTol: 1.0 } },
    { goal: { type: "wp", x: 1.5, y: 2.85, z: -4.2, radius: 1.2, yTol: 1.0 } },
    { goal: { type: "frag", idx: 2 } },
    { goal: { type: "wp", x: 7.5, y: 0.0, z: -3.7, radius: 1.3, yTol: 1.0 } },
    { goal: { type: "frag", idx: 1 } },
    { goal: { type: "wp", x: 7.5, y: 0.0, z: -3.7, radius: 1.3, yTol: 1.0 } },
    { goal: { type: "wp", x: -0.9, y: 1.5, z: -2.3, radius: 1.0, yTol: 1.0 } },
    { goal: { type: "wp", x: 1.5, y: 2.85, z: -4.2, radius: 1.2, yTol: 1.0 } },
    { goal: { type: "summit" } },
  ];
  const res = solveRoute(walkLegs, {
    run: false,
    beamWidth: 24,
    macroTicks: 12,
    maxSteps: 140,
    angleOffsets: [0, -25, 25, -55, 55],
  });
  return res ? { name: "baseline_walk_classic", ...res } : null;
}

export function solveAllRoutes(opts = {}) {
  const perms = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];
  const results = [];
  for (const perm of perms) {
    // 1. Direct (no forced intermediate waypoints)
    const directRes = solveRoute(buildDirectLegs(perm), {
      run: true,
      beamWidth: opts.beamWidth ?? 44,
      macroTicks: opts.macroTicks ?? 8,
      maxSteps: opts.maxSteps ?? 120,
      angleOffsets: [0, -18, 18, -38, 38, -65, 65],
    });
    if (directRes && directRes.state.mode === "won") {
      results.push({ name: `direct_${perm.join("")}`, perm, mode: "direct", ...directRes });
    }
    // 2. Waypoint-guided
    const wpRes = solveRoute(buildRouteLegs(perm, false), {
      run: true,
      beamWidth: opts.beamWidth ?? 36,
      macroTicks: opts.macroTicks ?? 8,
      maxSteps: opts.maxSteps ?? 110,
      angleOffsets: [0, -20, 20, -45, 45],
    });
    if (wpRes && wpRes.state.mode === "won") {
      results.push({ name: `wp_${perm.join("")}`, perm, mode: "wp", ...wpRes });
    }
    // 3. Bounce-assisted (only for orders starting with 0 or 2)
    if (perm[0] === 0 || perm[0] === 2) {
      const bRes = solveRoute(buildRouteLegs(perm, true), {
        run: true,
        beamWidth: opts.beamWidth ?? 36,
        macroTicks: opts.macroTicks ?? 8,
        maxSteps: opts.maxSteps ?? 110,
        angleOffsets: [0, -20, 20, -45, 45],
      });
      if (bRes && bRes.state.mode === "won") {
        results.push({ name: `bounce_${perm.join("")}`, perm, mode: "bounce", ...bRes });
      }
    }
  }
  results.sort((a, b) => a.state.tick - b.state.tick);
  return results;
}
