import * as Nape from "/tmp/open-tas-ext-batch36/nape-js/packages/nape-js/dist/index.js";

const {
  Space,
  Body,
  BodyType,
  Circle,
  Polygon,
  Material,
  Vec2,
  PivotJoint,
  LineJoint,
  DistanceJoint,
  MotorJoint,
  WeldJoint,
  AngleJoint,
} = Nape;

export const DT = 1 / 60;
export const VEL_ITERS = 8;
export const POS_ITERS = 3;
export const ENGINE_VERSION = Nape.VERSION;
export const NAPE_COMMIT_SHA = "b6b0e867a670";

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeStaticSegment(space, x1, y1, x2, y2, thickness, mat, group = null) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const cx = (x1 + x2) * 0.5;
  const cy = (y1 + y2) * 0.5;
  const angle = Math.atan2(dy, dx);
  const body = new Body(BodyType.STATIC, new Vec2(cx, cy));
  body.rotation = angle;
  const poly = new Polygon(Polygon.box(len + 2, thickness), mat);
  body.shapes.add(poly);
  if (group) body.group = group;
  body.space = space;
  return body;
}

function makeBox(space, x, y, w, h, type, mat, density = 1) {
  const body = new Body(type, new Vec2(x, y));
  const poly = new Polygon(Polygon.box(w, h), mat);
  poly.material = mat;
  body.shapes.add(poly);
  body.space = space;
  if (type === BodyType.DYNAMIC && density !== 1) {
    body.setShapeMaterials(mat);
  }
  return body;
}

export function roundNum(v, digits = 4) {
  const f = 10 ** digits;
  const r = Math.round(v * f) / f;
  return r === 0 ? 0 : r;
}

// =====================================================================
// Scenario 1: hill_climb_sprint
// 2-wheel suspended rover with chassis pitch & dual wheel motor torque.
// =====================================================================
export const HILL_CLIMB_ACTIONS = [
  "IDLE",
  "D",     // throttle forward
  "A",     // brake / reverse
  "E",     // pitch forward (nose down)
  "Q",     // pitch back (nose up)
  "D+E",   // throttle + nose down
  "D+Q",   // throttle + nose up
  "A+E",   // brake + nose down
  "A+Q",   // brake + nose up
];

function createHillClimb(seed) {
  const rng = mulberry32(seed ^ 0x1337a5);
  const space = new Space(new Vec2(0, 620));
  space.deterministic = true;

  const groundMat = new Material(0.05, 1.35, 1.6, 1.0, 0.01);
  const tireMat = new Material(0.15, 1.65, 1.9, 1.4, 0.02);
  const chassisMat = new Material(0.12, 0.5, 0.7, 1.2, 0.01);

  // Build hilly terrain with seed-perturbed crests
  const finishX = 2500;
  const segW = 90;
  const pts = [];
  const totalSegs = 34;
  const p1 = 0.0085 + rng() * 0.002;
  const p2 = 0.017 + rng() * 0.004;
  const ph1 = rng() * Math.PI * 2;
  const ph2 = rng() * Math.PI * 2;
  for (let i = 0; i <= totalSegs; i++) {
    const x = -120 + i * segW;
    let y = 420;
    if (x > 260) {
      const ramp = Math.min(1, (x - 260) / 450);
      const wave =
        Math.sin(x * p1 + ph1) * 58 +
        Math.sin(x * p2 + ph2) * 32 +
        Math.cos(x * 0.0052 + seed * 0.1) * 28;
      // Progressive climb toward finish
      const slope = -Math.max(0, (x - 320) * 0.055);
      y = 420 + ramp * (wave + slope);
    }
    pts.push({ x, y });
  }
  for (let i = 0; i < pts.length - 1; i++) {
    makeStaticSegment(space, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, 36, groundMat);
  }
  // Back wall
  makeStaticSegment(space, -130, 120, -130, 500, 28, groundMat);

  // Rover chassis + 2 wheels (rear and front)
  const startX = 120;
  const startY = 348;
  const chassis = new Body(BodyType.DYNAMIC, new Vec2(startX, startY));
  chassis.shapes.add(new Polygon(Polygon.box(92, 24), chassisMat));
  // Small top rollbar box (distinct mass distribution)
  const roof = new Polygon(Polygon.box(42, 16), chassisMat);
  roof.translate(new Vec2(-6, -18));
  chassis.shapes.add(roof);
  chassis.mass = 4.2;
  chassis.inertia = 4800;
  chassis.space = space;

  const wheelR = 19;
  const rearWheel = new Body(BodyType.DYNAMIC, new Vec2(startX - 31, startY + 28));
  rearWheel.shapes.add(new Circle(wheelR, new Vec2(0, 0), tireMat));
  rearWheel.mass = 1.1;
  rearWheel.inertia = 380;
  rearWheel.space = space;

  const frontWheel = new Body(BodyType.DYNAMIC, new Vec2(startX + 31, startY + 28));
  frontWheel.shapes.add(new Circle(wheelR, new Vec2(0, 0), tireMat));
  frontWheel.mass = 1.1;
  frontWheel.inertia = 380;
  frontWheel.space = space;

  // Suspension: LineJoint keeps wheels on vertical shock travel + DistanceJoint acts as spring
  const rearLine = new LineJoint(
    chassis,
    rearWheel,
    new Vec2(-31, 14),
    new Vec2(0, 0),
    new Vec2(0, 1),
    0,
    24
  );
  rearLine.stiff = true;
  rearLine.ignore = true;
  rearLine.space = space;

  const frontLine = new LineJoint(
    chassis,
    frontWheel,
    new Vec2(31, 14),
    new Vec2(0, 0),
    new Vec2(0, 1),
    0,
    24
  );
  frontLine.stiff = true;
  frontLine.ignore = true;
  frontLine.space = space;

  const rearSpring = new DistanceJoint(chassis, rearWheel, new Vec2(-31, 6), new Vec2(0, 0), 18, 22);
  rearSpring.stiff = false;
  rearSpring.frequency = 6.5;
  rearSpring.damping = 0.85;
  rearSpring.ignore = true;
  rearSpring.space = space;

  const frontSpring = new DistanceJoint(chassis, frontWheel, new Vec2(31, 6), new Vec2(0, 0), 18, 22);
  frontSpring.stiff = false;
  frontSpring.frequency = 6.5;
  frontSpring.damping = 0.85;
  frontSpring.ignore = true;
  frontSpring.space = space;

  // Drive motors relative to chassis
  const rearMotor = new MotorJoint(chassis, rearWheel, 0, 1);
  rearMotor.maxForce = 26000;
  rearMotor.space = space;

  const frontMotor = new MotorJoint(chassis, frontWheel, 0, 1);
  frontMotor.maxForce = 20000;
  frontMotor.space = space;

  const maxTicks = 780;
  let tick = 0;
  let done = false;
  let solved = false;
  let endReason = "running";
  let maxX = startX;
  let maxVx = 0;
  let flips = 0;

  function applyAction(action) {
    let throttle = 0;
    let pitch = 0;
    if (action.includes("D")) throttle = 1;
    else if (action.includes("A")) throttle = -1;
    if (action.includes("E")) pitch = 1;
    else if (action.includes("Q")) pitch = -1;

    if (throttle > 0) {
      rearMotor.enabled = true;
      frontMotor.enabled = true;
      rearMotor.rate = 34;
      frontMotor.rate = 34;
    } else if (throttle < 0) {
      rearMotor.enabled = true;
      frontMotor.enabled = true;
      rearMotor.rate = -20;
      frontMotor.rate = -20;
    } else {
      rearMotor.enabled = false;
      frontMotor.enabled = false;
    }

    if (pitch !== 0) {
      chassis.angularVel += pitch * 0.42;
      if (chassis.angularVel > 6.5) chassis.angularVel = 6.5;
      if (chassis.angularVel < -6.5) chassis.angularVel = -6.5;
    }
  }

  function step(action = "IDLE") {
    if (done) return;
    applyAction(action);
    space.step(DT, VEL_ITERS, POS_ITERS);
    tick++;

    const cx = chassis.position.x;
    const cy = chassis.position.y;
    const vx = chassis.velocity.x;
    const ang = chassis.rotation;
    if (cx > maxX) maxX = cx;
    if (vx > maxVx) maxVx = vx;

    if (cx >= finishX) {
      done = true;
      solved = true;
      endReason = "goal_reached";
    } else if (Math.abs(ang) > 2.35) {
      done = true;
      solved = false;
      flips++;
      endReason = "chassis_flipped";
    } else if (cy > 620) {
      done = true;
      solved = false;
      endReason = "fell_out_of_bounds";
    } else if (tick >= maxTicks) {
      done = true;
      solved = false;
      endReason = "timeout";
    }
  }

  function getScore() {
    if (solved) {
      const speedBonus = Math.min(2000, Math.round(maxVx * 2.5));
      return Math.max(1000, 20000 - tick * 12 + speedBonus);
    }
    return Math.round(Math.max(0, maxX - startX) * 2.0);
  }

  return {
    levelId: "hill_climb_sprint",
    scenarioLabel: "Hill-Climb Rover Sprint (2-Wheel Suspension)",
    metricLabel: "Score (higher is better; finish 2500px fast without flipping)",
    higherIsBetter: true,
    maxTicks,
    finishX,
    actionsList: HILL_CLIMB_ACTIONS,
    space,
    applyAction,
    step,
    isDone: () => done,
    getTick: () => tick,
    getStateSnapshot: () => ({
      t: tick,
      cx: roundNum(chassis.position.x),
      cy: roundNum(chassis.position.y),
      cr: roundNum(chassis.rotation),
      cvx: roundNum(chassis.velocity.x),
      cvy: roundNum(chassis.velocity.y),
      rwx: roundNum(rearWheel.position.x),
      rwy: roundNum(rearWheel.position.y),
      fwx: roundNum(frontWheel.position.x),
      fwy: roundNum(frontWheel.position.y),
    }),
    getMetrics: () => ({
      score: getScore(),
      solved,
      end_reason: endReason,
      ticks: tick,
      max_x: roundNum(maxX, 2),
      progress_pct: roundNum(Math.min(100, ((maxX - startX) / (finishX - startX)) * 100), 2),
      max_vx: roundNum(maxVx, 2),
      flips,
      finish_x: finishX,
    }),
    getTerrainPoints: () => pts,
  };
}

// =====================================================================
// Scenario 2: catapult_target_course
// Articulated catapult launches heavy cannonball past an oscillating
// pendulum gate into a multi-block tower containing a golden core orb.
// =====================================================================
export const CATAPULT_ACTIONS = [
  "IDLE",
  "WIND",    // pull throwing arm back
  "FIRE",    // swing throwing arm forward with high torque
  "RELEASE", // detach projectile weld constraint at launch window
];

function createCatapult(seed) {
  const rng = mulberry32(seed ^ 0x55aa33);
  const space = new Space(new Vec2(0, 640));
  space.deterministic = true;

  const groundMat = new Material(0.1, 0.9, 1.1, 1.0, 0.01);
  const armMat = new Material(0.1, 0.4, 0.5, 1.0, 0.01);
  const ballMat = new Material(0.28, 0.45, 0.6, 3.8, 0.01);
  const blockMat = new Material(0.08, 0.65, 0.85, 0.75, 0.01);
  const coreMat = new Material(0.25, 0.4, 0.55, 0.6, 0.01);

  // Ground floor and tower platform
  makeStaticSegment(space, -100, 520, 1400, 520, 40, groundMat);
  const towerBaseX = 820 + Math.round((rng() - 0.5) * 90);
  const towerBaseY = 470;
  makeStaticSegment(space, towerBaseX - 110, towerBaseY + 12, towerBaseX + 110, towerBaseY + 12, 24, groundMat);

  // Catapult pivot mount
  const pivotX = 180;
  const pivotY = 440;
  const armLen = 135;
  const arm = new Body(BodyType.DYNAMIC, new Vec2(pivotX, pivotY - armLen * 0.4));
  arm.shapes.add(new Polygon(Polygon.box(16, armLen), armMat));
  arm.mass = 2.8;
  arm.inertia = 9500;
  arm.space = space;

  const armPivot = new PivotJoint(
    space.world,
    arm,
    new Vec2(pivotX, pivotY),
    new Vec2(0, armLen * 0.4)
  );
  armPivot.space = space;

  const armMotor = new MotorJoint(space.world, arm, 0, 1);
  armMotor.maxForce = 4500000;
  armMotor.enabled = false;
  armMotor.space = space;

  // Limit arm rotation between -1.55 rad (wound back) and +0.65 rad (forward stop)
  const armLimit = new AngleJoint(space.world, arm, -1.55, 0.65, 1);
  armLimit.stiff = true;
  armLimit.space = space;

  // Cannonball welded to tip of arm until RELEASE
  const ball = new Body(BodyType.DYNAMIC, new Vec2(pivotX, pivotY - armLen * 0.85));
  ball.shapes.add(new Circle(16, new Vec2(0, 0), ballMat));
  ball.mass = 3.2;
  ball.inertia = 420;
  ball.space = space;

  const ballWeld = new WeldJoint(arm, ball, new Vec2(0, -armLen * 0.46), new Vec2(0, 0), 0);
  ballWeld.stiff = true;
  ballWeld.ignore = true;
  ballWeld.space = space;

  // Oscillating pendulum barrier between catapult and tower
  const pendX = Math.round((pivotX + towerBaseX) * 0.48);
  const pendY = 110;
  const pendLen = 185 + Math.round((rng() - 0.5) * 20);
  const pendPhase = rng() * Math.PI * 2;
  const pendFreq = 0.056 + rng() * 0.012;
  const pendBob = new Body(BodyType.KINEMATIC, new Vec2(pendX, pendY + pendLen));
  pendBob.shapes.add(new Polygon(Polygon.box(26, 118), groundMat));
  pendBob.space = space;

  // Target tower: 6 dynamic blocks + 1 golden core orb perched cleanly on platform
  // Platform top surface is at y = towerBaseY (thickness 24 centered at towerBaseY + 12)
  const blocks = [];
  const initBlockPos = [];
  const colOffsets = [-44, 0, 44];
  // Bottom row pillars (height 60 -> center at towerBaseY - 30)
  for (const dx of colOffsets) {
    const b = makeBox(space, towerBaseX + dx, towerBaseY - 30, 24, 60, BodyType.DYNAMIC, blockMat);
    b.mass = 0.7;
    blocks.push(b);
    initBlockPos.push({ x: towerBaseX + dx, y: towerBaseY - 30 });
  }
  // Mid crossbeam (height 18 -> bottom at towerBaseY - 60, center at towerBaseY - 69)
  const beam1 = makeBox(space, towerBaseX, towerBaseY - 69, 120, 18, BodyType.DYNAMIC, blockMat);
  beam1.mass = 0.9;
  blocks.push(beam1);
  initBlockPos.push({ x: towerBaseX, y: towerBaseY - 69 });

  // Upper pillars (height 56 -> bottom at towerBaseY - 78, center at towerBaseY - 106)
  for (const dx of [-36, 36]) {
    const b = makeBox(space, towerBaseX + dx, towerBaseY - 106, 20, 56, BodyType.DYNAMIC, blockMat);
    b.mass = 0.6;
    blocks.push(b);
    initBlockPos.push({ x: towerBaseX + dx, y: towerBaseY - 106 });
  }

  // Golden core target orb resting on beam1 (radius 15 -> bottom at towerBaseY - 78, center at towerBaseY - 93)
  const coreInitX = towerBaseX;
  const coreInitY = towerBaseY - 93;
  const core = new Body(BodyType.DYNAMIC, new Vec2(coreInitX, coreInitY));
  core.shapes.add(new Circle(15, new Vec2(0, 0), coreMat));
  core.mass = 0.5;
  core.space = space;

  const maxTicks = 280;
  let tick = 0;
  let done = false;
  let solved = false;
  let endReason = "running";
  let released = false;
  let releaseTick = null;
  let coreHitTick = null;
  let pendulumBlocked = false;
  let minCoreDist = 9999;

  function applyAction(action) {
    if (action === "WIND") {
      armMotor.enabled = true;
      armMotor.rate = -4.2;
    } else if (action === "FIRE") {
      armMotor.enabled = true;
      armMotor.rate = 7.2;
    } else {
      armMotor.enabled = false;
    }
    if (action === "RELEASE" && !released) {
      armMotor.enabled = true;
      armMotor.rate = 7.2;
      released = true;
      releaseTick = tick;
      ballWeld.space = null;
    }
  }

  function step(action = "IDLE") {
    if (done) return;
    applyAction(action);

    // Move deterministic pendulum barrier
    const ang = Math.sin(tick * pendFreq + pendPhase) * 0.42;
    const targetX = pendX + Math.sin(ang) * pendLen;
    const targetY = pendY + Math.cos(ang) * pendLen;
    pendBob.velocity.setxy((targetX - pendBob.position.x) / DT, (targetY - pendBob.position.y) / DT);
    pendBob.angularVel = (-ang - pendBob.rotation) / DT;
    pendBob.position.setxy(targetX, targetY);
    pendBob.rotation = -ang;

    space.step(DT, VEL_ITERS, POS_ITERS);
    tick++;

    // Detect pendulum collision deflection
    if (released && !pendulumBlocked) {
      const dx = Math.abs(ball.position.x - pendBob.position.x);
      const dy = Math.abs(ball.position.y - pendBob.position.y);
      if (dx < 32 && dy < 76) {
        pendulumBlocked = true;
      }
    }

    const cDist = Math.hypot(ball.position.x - core.position.x, ball.position.y - core.position.y);
    if (cDist < minCoreDist) minCoreDist = cDist;

    const coreDisp = Math.hypot(core.position.x - coreInitX, core.position.y - coreInitY);
    if (coreHitTick === null && (coreDisp > 35 || core.position.y > towerBaseY - 50)) {
      coreHitTick = tick;
      solved = true;
    }

    if (tick >= maxTicks) {
      done = true;
      endReason = solved ? "core_destroyed" : pendulumBlocked ? "blocked_by_pendulum" : "missed_core";
    }
  }

  function getStats() {
    let displacedBlocks = 0;
    for (let i = 0; i < blocks.length; i++) {
      const d = Math.hypot(
        blocks[i].position.x - initBlockPos[i].x,
        blocks[i].position.y - initBlockPos[i].y
      );
      if (d > 26) displacedBlocks++;
    }
    const coreDisp = Math.hypot(core.position.x - coreInitX, core.position.y - coreInitY);
    const hitBonus = coreHitTick !== null ? Math.max(0, 1400 - coreHitTick * 4) : 0;
    const proximityBonus = solved ? 0 : Math.max(0, Math.round(1200 - minCoreDist * 2.2));
    const score =
      (solved ? 10000 : 0) +
      displacedBlocks * 300 +
      Math.min(1500, Math.round(coreDisp * 6)) +
      hitBonus +
      proximityBonus;
    return {
      score,
      displacedBlocks,
      coreDisp: roundNum(coreDisp, 2),
      minCoreDist: roundNum(minCoreDist, 2),
      coreHitTick,
      releaseTick,
      pendulumBlocked,
    };
  }

  return {
    levelId: "catapult_target_course",
    scenarioLabel: "Pendulum-Gate Catapult & Tower Core",
    metricLabel: "Score (higher is better; knock core orb + collapse tower fast)",
    higherIsBetter: true,
    maxTicks,
    actionsList: CATAPULT_ACTIONS,
    space,
    applyAction,
    step,
    isDone: () => done,
    getTick: () => tick,
    getStateSnapshot: () => ({
      t: tick,
      ar: roundNum(arm.rotation),
      bx: roundNum(ball.position.x),
      by: roundNum(ball.position.y),
      cx: roundNum(core.position.x),
      cy: roundNum(core.position.y),
      px: roundNum(pendBob.position.x),
      py: roundNum(pendBob.position.y),
    }),
    getMetrics: () => {
      const s = getStats();
      return {
        score: s.score,
        solved,
        end_reason: endReason,
        ticks: tick,
        core_hit_tick: s.coreHitTick,
        release_tick: s.releaseTick,
        displaced_blocks: s.displacedBlocks,
        total_blocks: blocks.length,
        core_displacement: s.coreDisp,
        min_core_dist: s.minCoreDist,
        pendulum_blocked: s.pendulumBlocked,
      };
    },
  };
}

// =====================================================================
// Scenario 3: rube_goldberg_relay
// A marble drops down an angled pinball/relay course with 3 actuated
// flippers (F1, F2, F3) to launch through 2 checkpoints into a goal cup.
// =====================================================================
export const RELAY_ACTIONS = [
  "IDLE",
  "F1",
  "F2",
  "F3",
  "F1+F2",
  "F2+F3",
  "F1+F3",
  "ALL",
];

function createRelay(seed) {
  const rng = mulberry32(seed ^ 0x9911cc);
  const space = new Space(new Vec2(0, 620));
  space.deterministic = true;

  const railMat = new Material(0.28, 0.25, 0.35, 1.0, 0.01);
  const flipperMat = new Material(0.45, 0.2, 0.3, 1.2, 0.01);
  const ballMat = new Material(0.32, 0.12, 0.18, 1.6, 0.005);

  const jitterX = Math.round((rng() - 0.5) * 28);
  const jitterY = Math.round((rng() - 0.5) * 18);

  // Upper entry chute feeding into Flipper 1 (steeper stop wall lip requires F1 lift)
  makeStaticSegment(space, 60, 120, 212, 242, 16, railMat);
  // Left boundary wall
  makeStaticSegment(space, 50, 40, 50, 620, 18, railMat);
  // Right boundary wall
  makeStaticSegment(space, 980, 40, 980, 620, 18, railMat);
  // High barrier between stage 1 & 2 (ball falls into pit if F1 does not launch over)
  makeStaticSegment(space, 355 + jitterX, 110, 430 + jitterX, 175, 16, railMat);
  // Middle chute feeding Flipper 2 (shifted slightly higher)
  makeStaticSegment(space, 335, 330, 488, 395, 16, railMat);
  // Lower ramp feeding Flipper 3
  makeStaticSegment(space, 605, 365, 725, 445, 16, railMat);
  // Mid guide rail
  makeStaticSegment(space, 505, 240 + jitterY, 635, 295 + jitterY, 16, railMat);

  // Goal cup on upper-right ledge
  const goalX = 880;
  const goalY = 345;
  makeStaticSegment(space, goalX - 48, goalY + 40, goalX + 48, goalY + 40, 14, railMat);
  makeStaticSegment(space, goalX - 48, goalY - 12, goalX - 48, goalY + 40, 14, railMat);
  makeStaticSegment(space, goalX + 48, goalY - 110, goalX + 48, goalY + 40, 14, railMat);

  function makeFlipper(px, py, len, minAng, maxAng, dir = -1) {
    const f = new Body(BodyType.DYNAMIC, new Vec2(px + (len * 0.5) * (dir < 0 ? 1 : -1), py));
    f.shapes.add(new Polygon(Polygon.box(len, 16), flipperMat));
    f.mass = 2.0;
    f.inertia = 2400;
    f.space = space;

    const pivot = new PivotJoint(
      space.world,
      f,
      new Vec2(px, py),
      new Vec2(dir < 0 ? -len * 0.5 : len * 0.5, 0)
    );
    pivot.space = space;

    const motor = new MotorJoint(space.world, f, 0, 1);
    motor.maxForce = 420000;
    motor.space = space;

    const limit = new AngleJoint(space.world, f, minAng, maxAng, 1);
    limit.stiff = true;
    limit.space = space;

    return { body: f, motor, restRate: dir < 0 ? 7.5 : -7.5, strikeRate: dir < 0 ? -19.5 : 19.5 };
  }

  // Flippers oriented left-to-right to punt marble right & upward
  const f1 = makeFlipper(214, 250, 94, -0.82, 0.42, -1);
  const f2 = makeFlipper(488, 406, 100, -0.85, 0.38, -1);
  const f3 = makeFlipper(725, 455, 104, -0.88, 0.38, -1);

  const ball = new Body(BodyType.DYNAMIC, new Vec2(96, 86));
  ball.shapes.add(new Circle(13, new Vec2(0, 0), ballMat));
  ball.mass = 1.0;
  ball.space = space;

  // Checkpoints (x zones)
  const cp1 = { x: 350, y: 260, r: 95, hit: false };
  const cp2 = { x: 630, y: 315, r: 95, hit: false };

  const maxTicks = 540;
  let tick = 0;
  let done = false;
  let solved = false;
  let endReason = "running";
  let maxX = ball.position.x;
  let checkpointsHit = 0;

  function applyAction(action) {
    const a1 = action.includes("F1") || action === "ALL";
    const a2 = action.includes("F2") || action === "ALL";
    const a3 = action.includes("F3") || action === "ALL";
    f1.motor.rate = a1 ? f1.strikeRate : f1.restRate;
    f2.motor.rate = a2 ? f2.strikeRate : f2.restRate;
    f3.motor.rate = a3 ? f3.strikeRate : f3.restRate;
  }

  function step(action = "IDLE") {
    if (done) return;
    applyAction(action);
    space.step(DT, VEL_ITERS, POS_ITERS);
    tick++;

    const bx = ball.position.x;
    const by = ball.position.y;
    if (bx > maxX) maxX = bx;

    if (!cp1.hit && Math.hypot(bx - cp1.x, by - cp1.y) < cp1.r) {
      cp1.hit = true;
      checkpointsHit++;
    }
    if (!cp2.hit && Math.hypot(bx - cp2.x, by - cp2.y) < cp2.r) {
      cp2.hit = true;
      checkpointsHit++;
    }

    const inGoal = Math.abs(bx - goalX) < 40 && by > goalY - 14 && by < goalY + 38;
    if (inGoal) {
      done = true;
      solved = true;
      endReason = "goal_cup_reached";
    } else if (by > 630) {
      done = true;
      solved = false;
      endReason = "ball_fell_out";
    } else if (tick >= maxTicks) {
      done = true;
      solved = false;
      endReason = "timeout";
    }
  }

  function getScore() {
    if (solved) {
      return 15000 - tick * 8 + checkpointsHit * 1000;
    }
    const progress = Math.max(0, Math.min(1, (maxX - 96) / (goalX - 96)));
    return checkpointsHit * 1000 + Math.round(progress * 2500);
  }

  return {
    levelId: "rube_goldberg_relay",
    scenarioLabel: "3-Flipper Physics Relay Course",
    metricLabel: "Score (higher is better; reach goal cup via checkpoints fast)",
    higherIsBetter: true,
    maxTicks,
    actionsList: RELAY_ACTIONS,
    space,
    applyAction,
    step,
    isDone: () => done,
    getTick: () => tick,
    getStateSnapshot: () => ({
      t: tick,
      bx: roundNum(ball.position.x),
      by: roundNum(ball.position.y),
      f1r: roundNum(f1.body.rotation),
      f2r: roundNum(f2.body.rotation),
      f3r: roundNum(f3.body.rotation),
    }),
    getMetrics: () => ({
      score: getScore(),
      solved,
      end_reason: endReason,
      ticks: tick,
      checkpoints_hit: checkpointsHit,
      total_checkpoints: 2,
      max_x: roundNum(maxX, 2),
      goal_x: goalX,
      goal_y: goalY,
    }),
  };
}

export const SCENARIO_IDS = [
  "hill_climb_sprint",
  "catapult_target_course",
  "rube_goldberg_relay",
];

export function createScenario(levelId, seed) {
  if (levelId === "hill_climb_sprint") return createHillClimb(seed);
  if (levelId === "catapult_target_course") return createCatapult(seed);
  if (levelId === "rube_goldberg_relay") return createRelay(seed);
  throw new Error(`Unknown scenario: ${levelId}`);
}
