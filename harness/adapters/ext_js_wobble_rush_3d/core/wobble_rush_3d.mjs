// ../../tmp/open-tas-ext-batch34/code-yeongyu__wobble-rush-3d/src/shared/constants.ts
var FIXED_STEP_SEC = 1 / 60;
var RUNNER = {
  /** Collision sphere radius; the visual body is slightly taller than wide. */
  radius: 0.45,
  /** Eye-height offset used for camera framing. */
  height: 1.1,
  /** Top ground speed, m/s. */
  runSpeed: 8.2,
  /** Ground acceleration, m/s^2 — high so the runner feels responsive. */
  groundAccel: 62,
  /** Ground deceleration when no input, m/s^2. */
  groundFriction: 48,
  /** Air acceleration, m/s^2 — lower than ground but generous (forgiving). */
  airAccel: 34,
  /** Air drag when no input, m/s^2. */
  airFriction: 6,
  /** Upward speed at jump start, m/s. Apex ~1.55 m under `gravity`. */
  jumpSpeed: 9.4,
  /** Gravity while rising with jump held, m/s^2. */
  gravityRise: 28,
  /** Stronger gravity while falling — snappy, arcade-feeling arcs. */
  gravityFall: 42,
  /** Gravity when the jump key is released early (variable jump height). */
  gravityCut: 62,
  /** Terminal downward speed, m/s. */
  maxFallSpeed: 34,
  /** Grace period after walking off a ledge during which jump still works. */
  coyoteSec: 0.14,
  /** Window in which a jump pressed before landing still fires. */
  jumpBufferSec: 0.16,
  /** Forward speed added at dive start, m/s. */
  diveSpeed: 13.5,
  /** Small hop added at dive start, m/s. */
  diveLift: 3.4,
  /** Dive duration, s. */
  diveSec: 0.42,
  /** Cooldown between dives, s. */
  diveCooldownSec: 0.75,
  /** Stumble duration after an obstacle hit, s. */
  stumbleSec: 0.55,
  /** Turn rate towards the movement direction, radians/s. */
  turnRate: 14,
  /** Landing impact speed above which a landing puff spawns. */
  landEffectSpeed: 6
};
var NPC = {
  /** Speed multiplier range applied per NPC so the pack spreads out. */
  minSkill: 0.82,
  maxSkill: 1,
  /** Distance to a waypoint at which the NPC targets the next one, m. */
  waypointRadius: 2.4,
  /** Look-ahead distance used to decide when to jump, m. */
  jumpLookAhead: 3.2,
  /** Reaction delay before an NPC responds to a hazard, s. */
  reactionSec: 0.18,
  /** Steering noise amplitude so NPCs do not run a perfect line. */
  wobbleAmplitude: 0.35,
  wobbleHz: 0.6
};
var COURSE_METRICS = {
  /** Lane width for the main path, m. */
  laneWidth: 7,
  /** Narrow bridge width, m — ~3x the runner diameter: tense but fair. */
  bridgeWidth: 2.1,
  /** Sweeper arm underside height above the deck, m — clears a full jump. */
  sweeperClearance: 0.55
};

// ../../tmp/open-tas-ext-batch34/code-yeongyu__wobble-rush-3d/src/shared/course-palette.ts
var PALETTE = {
  deckAqua: "#2FB3E8",
  deckSun: "#FFC02E",
  deckRest: "#5FD44A",
  deckBridge: "#FF8A1F",
  deckRamp: "#FF5FA8",
  hazard: "#F5273F",
  hazardStripe: "#FFD400",
  bumper: "#F857C4",
  mover: "#8B62FF",
  finish: "#FFD62E",
  ink: "#2A2440",
  skyTop: "#7FA8FF",
  skyHorizon: "#FFE0C0",
  cloud: "#FFFFFF"
};

// ../../tmp/open-tas-ext-batch34/code-yeongyu__wobble-rush-3d/src/shared/types.ts
var asPlayerId = (value) => value;
var asObstacleId = (value) => value;
var asCheckpointIndex = (value) => value;
function assertNever(value, context) {
  throw new UnreachableVariantError(context, value);
}
var UnreachableVariantError = class extends Error {
  context;
  value;
  constructor(context, value) {
    super(`Unreachable variant in ${context}: ${JSON.stringify(value)}`);
    this.name = "UnreachableVariantError";
    this.context = context;
    this.value = value;
  }
};
var vec3 = (x, y, z) => ({ x, y, z });
var ZERO_VEC3 = { x: 0, y: 0, z: 0 };
var NEUTRAL_INPUT = {
  forward: 0,
  strafe: 0,
  jumpHeld: false,
  jumpPressed: false,
  divePressed: false,
  cameraYaw: 0
};

// ../../tmp/open-tas-ext-batch34/code-yeongyu__wobble-rush-3d/src/shared/course-builders.ts
var DECK_HALF_THICKNESS = 0.35;
var box = (center, halfExtents, yaw = 0) => ({
  center,
  halfExtents,
  yaw
});
function deck(id, kind, color, x0, x1, z0, z1, top = 0) {
  return {
    id: asObstacleId(id),
    kind,
    color,
    box: box(
      { x: (x0 + x1) / 2, y: top - DECK_HALF_THICKNESS, z: (z0 + z1) / 2 },
      { x: (x1 - x0) / 2, y: DECK_HALF_THICKNESS, z: (z1 - z0) / 2 }
    )
  };
}
var sweeper = (id, pivot, armLength, angularVelocityDeg, phaseDeg, knockbackSpeed = 7.5) => ({
  kind: "sweeper",
  id: asObstacleId(id),
  pivot,
  armLength,
  armHalfThickness: 0.3,
  armHalfHeight: 0.35,
  angularVelocityDeg,
  phaseDeg,
  knockbackSpeed,
  knockbackLift: 4.2,
  color: PALETTE.hazard
});
var bumper = (id, x, z, radius = 1.1) => ({
  kind: "bumper",
  id: asObstacleId(id),
  center: { x, y: 0.32, z },
  radius,
  impulseSpeed: 12.5,
  impulseLift: 6.4,
  bobAmplitude: 0.22,
  bobPeriodSec: 2.4,
  color: PALETTE.bumper
});
var checkpointBox = (x0, x1, z0, z1, top = 0) => box(
  { x: (x0 + x1) / 2, y: top + 1.4, z: (z0 + z1) / 2 },
  { x: (x1 - x0) / 2, y: 1.8, z: (z1 - z0) / 2 }
);

// ../../tmp/open-tas-ext-batch34/code-yeongyu__wobble-rush-3d/src/shared/sunrise-scramble.ts
var platforms = [
  // --- Segment 0: start plaza -------------------------------------------------
  deck("start-plaza", "start", PALETTE.deckSun, -6.5, 6.5, -9, 6),
  // --- Segment 1: sweeper lane ------------------------------------------------
  // Wide enough that a sweeper hit knocks you around rather than straight off.
  deck("lane-sweeper", "path", PALETTE.deckAqua, -5.2, 5.2, 6, 22),
  deck("pad-cp1", "path", PALETTE.deckRest, -5.2, 5.2, 22, 26),
  deck("lane-sweeper-2", "path", PALETTE.deckAqua, -5.2, 5.2, 26, 40),
  // --- Segment 2: rest pad / checkpoint ---------------------------------------
  deck("pad-cp2", "path", PALETTE.deckRest, -5, 5, 40, 45),
  // --- Segment 3: the hop chain ------------------------------------------------
  // Three islands with 3.2 m gaps: always clearable with one jump, so a mistimed
  // ride is a fall you recover from, never a dead end. The sliding platforms
  // sweep through the gaps as both a shortcut and a shove.
  deck("hop-1", "path", PALETTE.deckSun, -3.2, 3.2, 48.2, 52.6),
  deck("hop-2", "path", PALETTE.deckSun, -3.2, 3.2, 55.8, 60.2),
  deck("hop-3", "path", PALETTE.deckSun, 0.4, 6.8, 63.4, 67.8),
  deck("pad-cp3", "path", PALETTE.deckRest, 4, 11, 71, 76),
  // --- Segment 4: bumper field ------------------------------------------------
  deck("lane-bumper", "path", PALETTE.deckAqua, 2.6, 12.4, 76, 100),
  // --- Segment 5: rest pad / checkpoint ---------------------------------------
  deck("pad-cp4", "path", PALETTE.deckRest, 4, 11, 100, 105),
  // --- Segment 6: the narrow bridge -------------------------------------------
  // 2.8 m for a 0.9 m runner: tense, but you can correct a wobble.
  deck("bridge", "bridge", PALETTE.deckBridge, 6.1, 8.9, 105, 127),
  // --- Segment 7: rest pad / checkpoint ---------------------------------------
  deck("pad-cp5", "path", PALETTE.deckRest, 4.5, 10.5, 127, 133),
  // --- Segment 8: the climb — shallow toy steps into the finish gate ---------
  deck("ramp-1", "ramp", PALETTE.deckRamp, 4.5, 10.5, 133, 133.9, 0.15),
  deck("ramp-2", "ramp", PALETTE.deckRamp, 4.5, 10.5, 133.9, 134.8, 0.3),
  deck("ramp-3", "ramp", PALETTE.deckRamp, 4.5, 10.5, 134.8, 135.7, 0.45),
  deck("ramp-4", "ramp", PALETTE.deckRamp, 4.5, 10.5, 135.7, 136.6, 0.6),
  deck("ramp-5", "ramp", PALETTE.deckRamp, 4.5, 10.5, 136.6, 137.5, 0.75),
  deck("ramp-6", "ramp", PALETTE.deckRamp, 4.5, 10.5, 137.5, 138.4, 0.9),
  deck("ramp-7", "ramp", PALETTE.deckRamp, 4.5, 10.5, 138.4, 139.3, 1.05),
  deck("ramp-8", "ramp", PALETTE.deckRamp, 4.5, 10.5, 139.3, 140.2, 1.2),
  // --- Segment 9: finish plateau ----------------------------------------------
  deck("finish-plateau", "finish", PALETTE.finish, 3, 12, 140.2, 152, 1.2)
];
var obstacles = [
  // Sweeper lane — three arms, alternating direction, speeding up as you go.
  // Arm underside sits 0.55 m above the deck: a full jump clears it, a walk does not.
  sweeper("sweep-1", { x: 0, y: 0.9, z: 13 }, 5.4, 85, 0),
  sweeper("sweep-2", { x: 0, y: 0.9, z: 19 }, 5.4, -100, 140),
  sweeper("sweep-3", { x: 0, y: 0.9, z: 31 }, 5.4, 115, 60),
  sweeper("sweep-4", { x: 0, y: 0.9, z: 37 }, 5.4, -130, 210),
  // Sliding platforms sweep across the hop-chain gaps: ride one for a free crossing,
  // or jump the gap yourself. Either way the route is always completable.
  {
    kind: "mover",
    id: asObstacleId("slider-1"),
    from: { x: -7.5, y: -0.35, z: 54.2 },
    to: { x: 7.5, y: -0.35, z: 54.2 },
    halfExtents: { x: 2.4, y: 0.35, z: 1.5 },
    travelSec: 3.4,
    dwellSec: 0.8,
    phaseSec: 0,
    color: PALETTE.mover
  },
  {
    kind: "mover",
    id: asObstacleId("slider-2"),
    from: { x: 9, y: -0.35, z: 61.8 },
    to: { x: -5.5, y: -0.35, z: 61.8 },
    halfExtents: { x: 2.4, y: 0.35, z: 1.5 },
    travelSec: 3,
    dwellSec: 0.7,
    phaseSec: 1.6,
    color: PALETTE.mover
  },
  // A rideable lift that ferries you from the last island onto the checkpoint pad.
  // It shuttles inside the 3.2 m gap with the sliders' 0.1 m clearance on each
  // side, so its box never clips the decks it docks with.
  {
    kind: "mover",
    id: asObstacleId("ferry-1"),
    from: { x: 5.6, y: -0.35, z: 69.4 },
    to: { x: 7.5, y: -0.35, z: 69.4 },
    halfExtents: { x: 2.6, y: 0.35, z: 1.5 },
    travelSec: 2,
    dwellSec: 0.9,
    phaseSec: 0,
    color: PALETTE.mover
  },
  // Bumper field — six bobbing domes that pop you sideways.
  bumper("bump-1", 5, 80),
  bumper("bump-2", 10, 83.5),
  bumper("bump-3", 7.5, 87),
  bumper("bump-4", 4.4, 90.5),
  bumper("bump-5", 10.6, 91.5),
  bumper("bump-6", 7.5, 95),
  // One last arm guarding the exit of the bumper field.
  sweeper("sweep-5", { x: 7.5, y: 0.9, z: 98 }, 4.6, -115, 200, 6),
  // The bridge sweeper: slow, long telegraph, and a gentle shove — the drop does the work.
  sweeper("sweep-bridge", { x: 7.5, y: 0.9, z: 115 }, 3.4, 74, 25, 4.5)
];
var checkpoints = [
  {
    index: asCheckpointIndex(0),
    id: asObstacleId("cp-start"),
    respawn: { x: 0, y: 1.1, z: -4 },
    trigger: checkpointBox(-6.5, 6.5, -9, 6),
    label: "Start"
  },
  {
    index: asCheckpointIndex(1),
    id: asObstacleId("cp-1"),
    respawn: { x: 0, y: 1.1, z: 24 },
    trigger: checkpointBox(-5.2, 5.2, 22, 26),
    label: "First sweepers cleared"
  },
  {
    index: asCheckpointIndex(2),
    id: asObstacleId("cp-2"),
    respawn: { x: 0, y: 1.1, z: 42.5 },
    trigger: checkpointBox(-5, 5, 40, 45),
    label: "Sweeper lane cleared"
  },
  {
    index: asCheckpointIndex(3),
    id: asObstacleId("cp-3"),
    respawn: { x: 7.5, y: 1.1, z: 73.5 },
    trigger: checkpointBox(4, 11, 71, 76),
    label: "Hop chain cleared"
  },
  {
    index: asCheckpointIndex(4),
    id: asObstacleId("cp-4"),
    respawn: { x: 7.5, y: 1.1, z: 102.5 },
    trigger: checkpointBox(4, 11, 100, 105),
    label: "Bumpers cleared"
  },
  {
    index: asCheckpointIndex(5),
    id: asObstacleId("cp-5"),
    respawn: { x: 7.5, y: 1.1, z: 130 },
    trigger: checkpointBox(4.5, 10.5, 127, 133),
    label: "Bridge cleared"
  }
];
var waypoints = [
  { x: 0, y: 0, z: 2 },
  { x: 0, y: 0, z: 10 },
  { x: 0, y: 0, z: 16 },
  { x: 0, y: 0, z: 24 },
  { x: 0, y: 0, z: 34 },
  { x: 0, y: 0, z: 42.5 },
  { x: 0, y: 0, z: 50.4 },
  { x: 0, y: 0, z: 58 },
  { x: 3.6, y: 0, z: 65.6 },
  { x: 7, y: 0, z: 70 },
  { x: 7.5, y: 0, z: 73.5 },
  { x: 6.5, y: 0, z: 81 },
  { x: 8.6, y: 0, z: 86 },
  { x: 7.5, y: 0, z: 93 },
  { x: 7.5, y: 0, z: 102.5 },
  { x: 7.5, y: 0, z: 110 },
  { x: 7.5, y: 0, z: 119 },
  { x: 7.5, y: 0, z: 125 },
  { x: 7.5, y: 0, z: 130 },
  { x: 7.5, y: 0.6, z: 136 },
  { x: 7.5, y: 1.2, z: 142 },
  { x: 7.5, y: 1.2, z: 148 }
];
var SUNRISE_SCRAMBLE = {
  id: "sunrise-scramble",
  name: "Sunrise Scramble",
  spawn: { x: 0, y: 1.1, z: -4 },
  spawnYaw: 0,
  platforms,
  obstacles,
  checkpoints,
  finish: box({ x: 7.5, y: 2.6, z: 146.5 }, { x: 4.5, y: 2.4, z: 5.5 }),
  killY: -14,
  waypoints
};

// ../../tmp/open-tas-ext-batch34/code-yeongyu__wobble-rush-3d/src/shared/course-catalog.ts
var COURSES = [SUNRISE_SCRAMBLE];

// ../../tmp/open-tas-ext-batch34/code-yeongyu__wobble-rush-3d/src/shared/contact-response.ts
var CONTACT_LOCKOUT_SEC = 0.5;
var KNOCKBACK_KEEP = 0.45;
function applyContactImpulses(sim, impulses, events) {
  for (const impulse of impulses) {
    if (sim.contactLockout > 0 && impulse.obstacle === sim.lastContactId) continue;
    sim.lastContactId = impulse.obstacle;
    sim.contactLockout = CONTACT_LOCKOUT_SEC;
    const slam = Math.min(1, impulse.depth / RUNNER.radius);
    const imparted = impulse.speed * (0.65 + 0.35 * slam);
    sim.velocity.x = sim.velocity.x * KNOCKBACK_KEEP + impulse.direction.x * imparted;
    sim.velocity.z = sim.velocity.z * KNOCKBACK_KEEP + impulse.direction.z * imparted;
    sim.velocity.y = Math.max(sim.velocity.y, impulse.lift);
    switch (impulse.kind) {
      case "sweeper":
        sim.stumbleTimer = RUNNER.stumbleSec;
        events.push({
          kind: "hit",
          position: impulse.point,
          obstacle: impulse.obstacle,
          impactSpeed: imparted
        });
        break;
      case "bumper":
        events.push({
          kind: "bounce",
          position: impulse.point,
          obstacle: impulse.obstacle,
          impactSpeed: imparted
        });
        break;
      default:
        assertNever(impulse.kind, "ContactImpulse.kind");
    }
  }
}

// ../../tmp/open-tas-ext-batch34/code-yeongyu__wobble-rush-3d/src/shared/player.ts
var RUN_SPEED_THRESHOLD = 0.35;
var DIVE_DIRECTION_SPEED = 0.5;
var YAW_TRACK_SPEED = 0.1;
var DIVE_STEER_FACTOR = 0.35;
var STUMBLE_DEAD_SEC = 0.15;
var STUMBLE_RAMP_SEC = (RUNNER.stumbleSec - STUMBLE_DEAD_SEC) * 0.75;
var horizontalSpeed = (velocity) => Math.hypot(velocity.x, velocity.z);
var snapshotOf = (v) => vec3(v.x, v.y, v.z);
var shortestAngle = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
var deriveState = (sim, speed) => {
  if (sim.stumbleTimer > 0) return "stumble";
  if (sim.diveTimer > 0) return "dive";
  if (!sim.grounded) return "air";
  if (speed > RUN_SPEED_THRESHOLD) return "run";
  return "idle";
};
var stumbleSteerAuthority = (stumbleTimer) => {
  if (stumbleTimer <= 0) return 1;
  const elapsed = RUNNER.stumbleSec - stumbleTimer - STUMBLE_DEAD_SEC;
  return Math.max(0, Math.min(1, elapsed / STUMBLE_RAMP_SEC));
};
var decayHorizontal = (velocity, amount, floor) => {
  const speed = horizontalSpeed(velocity);
  if (speed <= floor) return;
  const next = Math.max(floor, speed - amount);
  const scale = next / speed;
  velocity.x *= scale;
  velocity.z *= scale;
};
var approachHorizontal = (velocity, targetX, targetZ, maxDelta) => {
  const dx = targetX - velocity.x;
  const dz = targetZ - velocity.z;
  const distance = Math.hypot(dx, dz);
  if (distance <= maxDelta) {
    velocity.x = targetX;
    velocity.z = targetZ;
    return;
  }
  velocity.x += dx / distance * maxDelta;
  velocity.z += dz / distance * maxDelta;
};
function createRunner(spawn, yaw) {
  return {
    position: { x: spawn.x, y: spawn.y, z: spawn.z },
    velocity: { x: 0, y: 0, z: 0 },
    yaw,
    grounded: false,
    timeSinceGrounded: 0,
    jumpBuffer: 0,
    diveTimer: 0,
    diveCooldown: 0,
    stumbleTimer: 0,
    jumpRising: false,
    state: "idle",
    checkpoint: asCheckpointIndex(-1),
    carry: { x: 0, y: 0, z: 0 },
    lastContactId: null,
    contactLockout: 0
  };
}
function respawnRunner(sim, respawnPoint) {
  sim.position.x = respawnPoint.x;
  sim.position.y = respawnPoint.y;
  sim.position.z = respawnPoint.z;
  sim.velocity.x = 0;
  sim.velocity.y = 0;
  sim.velocity.z = 0;
  sim.grounded = false;
  sim.timeSinceGrounded = 0;
  sim.jumpBuffer = 0;
  sim.diveTimer = 0;
  sim.diveCooldown = 0;
  sim.stumbleTimer = 0;
  sim.jumpRising = false;
  sim.state = "idle";
  sim.carry.x = 0;
  sim.carry.y = 0;
  sim.carry.z = 0;
  sim.lastContactId = null;
  sim.contactLockout = 0;
}
function stepRunner(sim, input, world, dt, respawnPoint) {
  const events = [];
  sim.jumpBuffer = Math.max(0, sim.jumpBuffer - dt);
  sim.diveTimer = Math.max(0, sim.diveTimer - dt);
  sim.diveCooldown = Math.max(0, sim.diveCooldown - dt);
  sim.stumbleTimer = Math.max(0, sim.stumbleTimer - dt);
  sim.contactLockout = Math.max(0, sim.contactLockout - dt);
  const authority = stumbleSteerAuthority(sim.stumbleTimer);
  if (sim.stumbleTimer <= 0 && input.jumpPressed) sim.jumpBuffer = RUNNER.jumpBufferSec;
  const canJump = sim.grounded || sim.timeSinceGrounded <= RUNNER.coyoteSec;
  if (sim.jumpBuffer > 0 && !sim.jumpRising && canJump) {
    sim.velocity.y = RUNNER.jumpSpeed;
    sim.grounded = false;
    sim.jumpRising = true;
    sim.jumpBuffer = 0;
    events.push({ kind: "jump", position: snapshotOf(sim.position) });
  }
  if (sim.stumbleTimer <= 0 && input.divePressed && sim.diveCooldown <= 0 && sim.diveTimer <= 0) {
    const speed2 = horizontalSpeed(sim.velocity);
    const dirX = speed2 > DIVE_DIRECTION_SPEED ? sim.velocity.x / speed2 : Math.sin(sim.yaw);
    const dirZ = speed2 > DIVE_DIRECTION_SPEED ? sim.velocity.z / speed2 : Math.cos(sim.yaw);
    sim.velocity.x += dirX * RUNNER.diveSpeed;
    sim.velocity.z += dirZ * RUNNER.diveSpeed;
    sim.velocity.y += RUNNER.diveLift;
    sim.diveTimer = RUNNER.diveSec;
    sim.diveCooldown = RUNNER.diveCooldownSec;
    events.push({ kind: "dive", position: snapshotOf(sim.position) });
  }
  const magnitude = Math.hypot(input.forward, input.strafe);
  if (magnitude > 0) {
    const inputScale = magnitude > 1 ? 1 / magnitude : 1;
    const forward = input.forward * inputScale;
    const strafe = input.strafe * inputScale;
    const sin = Math.sin(input.cameraYaw);
    const cos = Math.cos(input.cameraYaw);
    const wishX = sin * forward - cos * strafe;
    const wishZ = cos * forward + sin * strafe;
    const diving = sim.diveTimer > 0;
    const accel = (diving ? RUNNER.airAccel * DIVE_STEER_FACTOR : sim.grounded ? RUNNER.groundAccel : RUNNER.airAccel) * authority;
    if (horizontalSpeed(sim.velocity) <= RUNNER.runSpeed) {
      approachHorizontal(sim.velocity, wishX * RUNNER.runSpeed, wishZ * RUNNER.runSpeed, accel * dt);
    } else {
      const friction = (sim.grounded ? RUNNER.groundFriction : RUNNER.airFriction) * dt;
      decayHorizontal(sim.velocity, friction, RUNNER.runSpeed);
      if (diving) {
        const speed2 = horizontalSpeed(sim.velocity);
        approachHorizontal(sim.velocity, wishX * speed2, wishZ * speed2, accel * dt);
      }
    }
  } else {
    const friction = (sim.grounded ? RUNNER.groundFriction : RUNNER.airFriction) * dt;
    decayHorizontal(sim.velocity, friction, 0);
  }
  if (sim.velocity.y > 0) {
    sim.velocity.y -= (input.jumpHeld ? RUNNER.gravityRise : RUNNER.gravityCut) * dt;
  } else {
    sim.velocity.y -= RUNNER.gravityFall * dt;
  }
  if (sim.velocity.y < -RUNNER.maxFallSpeed) sim.velocity.y = -RUNNER.maxFallSpeed;
  const wasAirborne = !sim.grounded;
  const impactSpeed = Math.abs(Math.min(0, sim.velocity.y));
  const previous = snapshotOf(sim.position);
  const desired = vec3(
    previous.x + sim.velocity.x * dt,
    previous.y + sim.velocity.y * dt,
    previous.z + sim.velocity.z * dt
  );
  const contact = world.resolve(previous, desired, snapshotOf(sim.velocity), RUNNER.radius);
  sim.position.x = contact.position.x;
  sim.position.y = contact.position.y;
  sim.position.z = contact.position.z;
  sim.velocity.x = contact.velocity.x;
  sim.velocity.y = contact.velocity.y;
  sim.velocity.z = contact.velocity.z;
  sim.grounded = contact.grounded;
  sim.carry.x = contact.carry.x;
  sim.carry.y = contact.carry.y;
  sim.carry.z = contact.carry.z;
  sim.position.x += contact.carry.x * dt;
  sim.position.y += contact.carry.y * dt;
  sim.position.z += contact.carry.z * dt;
  if (world.hasFallen(snapshotOf(sim.position))) {
    respawnRunner(sim, respawnPoint);
    events.push({ kind: "respawn", position: respawnPoint });
    return events;
  }
  applyContactImpulses(sim, contact.impulses, events);
  if (wasAirborne && sim.grounded) {
    events.push({ kind: "land", position: snapshotOf(sim.position), impactSpeed });
    sim.jumpRising = false;
  }
  const checkpoint = world.checkpointAt(snapshotOf(sim.position), RUNNER.radius);
  if (checkpoint !== null && checkpoint.index > sim.checkpoint) {
    sim.checkpoint = checkpoint.index;
    events.push({
      kind: "checkpoint",
      position: snapshotOf(sim.position),
      index: checkpoint.index
    });
  }
  if (world.isFinished(snapshotOf(sim.position), RUNNER.radius)) {
    events.push({ kind: "finish", position: snapshotOf(sim.position) });
  }
  if (sim.grounded) {
    sim.timeSinceGrounded = 0;
  } else {
    sim.timeSinceGrounded += dt;
  }
  const speed = horizontalSpeed(sim.velocity);
  if (speed > YAW_TRACK_SPEED) {
    const target = Math.atan2(sim.velocity.x, sim.velocity.z);
    const delta = shortestAngle(sim.yaw, target);
    const maxTurn = RUNNER.turnRate * dt;
    sim.yaw += Math.max(-maxTurn, Math.min(maxTurn, delta));
  }
  sim.state = deriveState(sim, speed);
  return events;
}

// ../../tmp/open-tas-ext-batch34/code-yeongyu__wobble-rush-3d/src/shared/collision.ts
var clamp = (value, lo, hi) => Math.min(Math.max(value, lo), hi);
var toLocal = (dx, dz, cos, sin) => ({
  lx: dx * cos - dz * sin,
  lz: dx * sin + dz * cos
});
var toWorld = (lx, lz, cos, sin) => ({
  wx: lx * cos + lz * sin,
  wz: -lx * sin + lz * cos
});
function sphereVsBox(center, radius, box2) {
  const cos = Math.cos(box2.yaw);
  const sin = Math.sin(box2.yaw);
  const { lx, lz } = toLocal(center.x - box2.center.x, center.z - box2.center.z, cos, sin);
  const ly = center.y - box2.center.y;
  const cx = clamp(lx, -box2.halfExtents.x, box2.halfExtents.x);
  const cy = clamp(ly, -box2.halfExtents.y, box2.halfExtents.y);
  const cz = clamp(lz, -box2.halfExtents.z, box2.halfExtents.z);
  const ddx = lx - cx;
  const ddy = ly - cy;
  const ddz = lz - cz;
  const distSq = ddx * ddx + ddy * ddy + ddz * ddz;
  const closestWorld = () => {
    const { wx: wx2, wz: wz2 } = toWorld(cx, cz, cos, sin);
    return vec3(box2.center.x + wx2, box2.center.y + cy, box2.center.z + wz2);
  };
  if (distSq > 0) {
    const dist = Math.sqrt(distSq);
    const { wx: wx2, wz: wz2 } = toWorld(ddx / dist, ddz / dist, cos, sin);
    const normal2 = vec3(wx2, ddy / dist, wz2);
    if (dist >= radius) {
      return { hit: false, normal: normal2, depth: 0, point: closestWorld() };
    }
    return { hit: true, normal: normal2, depth: radius - dist, point: closestWorld() };
  }
  const penX = box2.halfExtents.x - Math.abs(lx);
  const penY = box2.halfExtents.y - Math.abs(ly);
  const penZ = box2.halfExtents.z - Math.abs(lz);
  let nlx = 0;
  let nly = 0;
  let nlz = 0;
  let escapeDist = penX;
  if (penY <= penX && penY <= penZ) {
    nly = ly >= 0 ? 1 : -1;
    escapeDist = penY;
  } else if (penZ <= penX && penZ <= penY) {
    nlz = lz >= 0 ? 1 : -1;
    escapeDist = penZ;
  } else {
    nlx = lx >= 0 ? 1 : -1;
  }
  const { wx, wz } = toWorld(nlx, nlz, cos, sin);
  const normal = vec3(wx, nly, wz);
  const surfaceDist = escapeDist;
  return {
    hit: true,
    normal,
    depth: escapeDist + radius,
    point: vec3(
      center.x + wx * surfaceDist,
      center.y + nly * surfaceDist,
      center.z + wz * surfaceDist
    )
  };
}
function sphereVsSphere(a, ra, b, rb) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  const distSq = dx * dx + dy * dy + dz * dz;
  const radiusSum = ra + rb;
  if (distSq >= radiusSum * radiusSum) {
    if (distSq > 0) {
      const dist2 = Math.sqrt(distSq);
      const normal2 = vec3(dx / dist2, dy / dist2, dz / dist2);
      const point2 = vec3(b.x + normal2.x * rb, b.y + normal2.y * rb, b.z + normal2.z * rb);
      return { hit: false, normal: normal2, depth: 0, point: point2 };
    }
    return { hit: false, normal: ZERO_VEC3, depth: 0, point: b };
  }
  if (distSq === 0) {
    const normal2 = vec3(0, 1, 0);
    return { hit: true, normal: normal2, depth: radiusSum, point: a };
  }
  const dist = Math.sqrt(distSq);
  const normal = vec3(dx / dist, dy / dist, dz / dist);
  const depth = radiusSum - dist;
  const point = vec3(
    b.x + normal.x * (rb - depth * 0.5),
    b.y + normal.y * (rb - depth * 0.5),
    b.z + normal.z * (rb - depth * 0.5)
  );
  return { hit: true, normal, depth, point };
}

// ../../tmp/open-tas-ext-batch34/code-yeongyu__wobble-rush-3d/src/shared/obstacles.ts
var DEG_TO_RAD = Math.PI / 180;
var TWO_PI = Math.PI * 2;
var smoothstep = (t) => t * t * (3 - 2 * t);
var smoothstepDerivative = (t) => 6 * t * (1 - t);
function sweeperAngleAt(spec, timeSec) {
  return (spec.phaseDeg + spec.angularVelocityDeg * timeSec) * DEG_TO_RAD;
}
function sweeperArmAt(spec, timeSec) {
  const angle = sweeperAngleAt(spec, timeSec);
  const dirX = Math.cos(angle);
  const dirZ = -Math.sin(angle);
  const halfLength = spec.armLength / 2;
  return {
    center: vec3(spec.pivot.x + dirX * halfLength, spec.pivot.y, spec.pivot.z + dirZ * halfLength),
    halfExtents: vec3(halfLength, spec.armHalfHeight, spec.armHalfThickness),
    yaw: angle
  };
}
var moverProgress = (spec, timeSec) => {
  const cycle = spec.travelSec * 2 + spec.dwellSec * 2;
  const raw = (timeSec + spec.phaseSec) % cycle;
  const t = raw < 0 ? raw + cycle : raw;
  const travelEnd = spec.travelSec;
  const dwellToEnd = travelEnd + spec.dwellSec;
  const returnEnd = dwellToEnd + spec.travelSec;
  if (t < travelEnd) {
    const u = t / spec.travelSec;
    return { s: smoothstep(u), dsdt: smoothstepDerivative(u) / spec.travelSec };
  }
  if (t < dwellToEnd) {
    return { s: 1, dsdt: 0 };
  }
  if (t < returnEnd) {
    const u = (t - dwellToEnd) / spec.travelSec;
    return { s: 1 - smoothstep(u), dsdt: -smoothstepDerivative(u) / spec.travelSec };
  }
  return { s: 0, dsdt: 0 };
};
function moverBoxAt(spec, timeSec) {
  const { s } = moverProgress(spec, timeSec);
  return {
    center: vec3(
      spec.from.x + (spec.to.x - spec.from.x) * s,
      spec.from.y + (spec.to.y - spec.from.y) * s,
      spec.from.z + (spec.to.z - spec.from.z) * s
    ),
    halfExtents: spec.halfExtents,
    yaw: 0
  };
}
function moverVelocityAt(spec, timeSec) {
  const { dsdt } = moverProgress(spec, timeSec);
  return vec3(
    (spec.to.x - spec.from.x) * dsdt,
    (spec.to.y - spec.from.y) * dsdt,
    (spec.to.z - spec.from.z) * dsdt
  );
}
function bumperSphereAt(spec, timeSec) {
  const bob = spec.bobAmplitude * Math.sin(TWO_PI * timeSec / spec.bobPeriodSec);
  return {
    center: vec3(spec.center.x, spec.center.y + bob, spec.center.z),
    radius: spec.radius
  };
}

// ../../tmp/open-tas-ext-batch34/code-yeongyu__wobble-rush-3d/src/shared/world.ts
var GROUND_NORMAL_Y = 0.6;
var MAX_RESOLVE_ITERATIONS = 4;
function containsColumn(box2, x, z) {
  const dx = x - box2.center.x;
  const dz = z - box2.center.z;
  const cos = Math.cos(-box2.yaw);
  const sin = Math.sin(-box2.yaw);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  return Math.abs(localX) <= box2.halfExtents.x && Math.abs(localZ) <= box2.halfExtents.z;
}
function highestSupport(boxes, x, z, fromY) {
  let best = null;
  for (const box2 of boxes) {
    if (!containsColumn(box2, x, z)) continue;
    const top = box2.center.y + box2.halfExtents.y;
    if (top > fromY) continue;
    if (best === null || top > best) best = top;
  }
  return best;
}
function createWorldSnapshot(course, timeSec) {
  const platformBoxes = course.platforms.map((p) => p.box);
  const movers = [];
  const sweepers = [];
  const bumpers = [];
  for (const obstacle of course.obstacles) {
    switch (obstacle.kind) {
      case "mover":
        movers.push({ spec: obstacle, box: moverBoxAt(obstacle, timeSec) });
        break;
      case "sweeper":
        sweepers.push({ spec: obstacle, arm: sweeperArmAt(obstacle, timeSec) });
        break;
      case "bumper":
        bumpers.push({ spec: obstacle, sphere: bumperSphereAt(obstacle, timeSec) });
        break;
      default:
        assertNever(obstacle, "createWorldSnapshot");
    }
  }
  const resolve = (_previous, desired, velocity, radius) => {
    let px = desired.x;
    let py = desired.y;
    let pz = desired.z;
    let vx = velocity.x;
    let vy = velocity.y;
    let vz = velocity.z;
    let grounded = false;
    let carry = ZERO_VEC3;
    const wallNormals = /* @__PURE__ */ new Map();
    const impulses = /* @__PURE__ */ new Map();
    const depenetrateSolid = (key, box2, moverSpec) => {
      const hit = sphereVsBox(vec3(px, py, pz), radius, box2);
      if (!hit.hit) return;
      anyHit = true;
      px += hit.normal.x * hit.depth;
      py += hit.normal.y * hit.depth;
      pz += hit.normal.z * hit.depth;
      if (hit.normal.y >= GROUND_NORMAL_Y) {
        grounded = true;
        if (moverSpec !== null) carry = moverVelocityAt(moverSpec, timeSec);
      } else if (!wallNormals.has(key)) {
        wallNormals.set(key, hit.normal);
      }
    };
    const depenetrateSweeper = (entry) => {
      const hit = sphereVsBox(vec3(px, py, pz), radius, entry.arm);
      if (!hit.hit) return;
      anyHit = true;
      px += hit.normal.x * hit.depth;
      py += hit.normal.y * hit.depth;
      pz += hit.normal.z * hit.depth;
      if (impulses.has(entry.spec.id)) return;
      const spin = entry.spec.angularVelocityDeg >= 0 ? 1 : -1;
      const rx = px - entry.spec.pivot.x;
      const rz = pz - entry.spec.pivot.z;
      let tx = spin * rz;
      let tz = -spin * rx;
      const tangentLen = Math.hypot(tx, tz);
      if (tangentLen > 1e-9) {
        tx /= tangentLen;
        tz /= tangentLen;
      } else {
        const normalLen = Math.hypot(hit.normal.x, hit.normal.z);
        if (normalLen > 1e-9) {
          tx = hit.normal.x / normalLen;
          tz = hit.normal.z / normalLen;
        } else {
          tx = 1;
          tz = 0;
        }
      }
      impulses.set(entry.spec.id, {
        kind: "sweeper",
        obstacle: entry.spec.id,
        direction: vec3(tx, 0, tz),
        speed: entry.spec.knockbackSpeed,
        lift: entry.spec.knockbackLift,
        point: hit.point,
        depth: hit.depth
      });
    };
    const depenetrateBumper = (entry) => {
      const hit = sphereVsSphere(vec3(px, py, pz), radius, entry.sphere.center, entry.sphere.radius);
      if (!hit.hit) return;
      anyHit = true;
      px += hit.normal.x * hit.depth;
      py += hit.normal.y * hit.depth;
      pz += hit.normal.z * hit.depth;
      if (impulses.has(entry.spec.id)) return;
      let ox = hit.normal.x;
      let oz = hit.normal.z;
      const outwardLen = Math.hypot(ox, oz);
      if (outwardLen > 1e-9) {
        ox /= outwardLen;
        oz /= outwardLen;
      } else {
        ox = 1;
        oz = 0;
      }
      impulses.set(entry.spec.id, {
        kind: "bumper",
        obstacle: entry.spec.id,
        direction: vec3(ox, 0, oz),
        speed: entry.spec.impulseSpeed,
        lift: entry.spec.impulseLift,
        point: hit.point,
        depth: hit.depth
      });
    };
    let anyHit = false;
    for (let iteration = 0; iteration < MAX_RESOLVE_ITERATIONS; iteration++) {
      anyHit = false;
      for (const [index, box2] of platformBoxes.entries()) depenetrateSolid(`p:${index}`, box2, null);
      for (const [index, entry] of movers.entries())
        depenetrateSolid(`m:${index}`, entry.box, entry.spec);
      for (const entry of sweepers) depenetrateSweeper(entry);
      for (const entry of bumpers) depenetrateBumper(entry);
      if (!anyHit) break;
    }
    for (const normal of wallNormals.values()) {
      const into = vx * normal.x + vy * normal.y + vz * normal.z;
      if (into < 0) {
        vx -= normal.x * into;
        vy -= normal.y * into;
        vz -= normal.z * into;
      }
    }
    if (grounded && vy < 0) vy = 0;
    return {
      position: vec3(px, py, pz),
      velocity: vec3(vx, vy, vz),
      grounded,
      carry,
      impulses: [...impulses.values()]
    };
  };
  const checkpointAt = (position, radius) => {
    let best = null;
    for (const checkpoint of course.checkpoints) {
      if (!sphereVsBox(position, radius, checkpoint.trigger).hit) continue;
      if (best === null || checkpoint.index > best.index) best = checkpoint;
    }
    return best;
  };
  const isFinished = (position, radius) => sphereVsBox(position, radius, course.finish).hit;
  const hasFallen = (position) => position.y < course.killY;
  const supportHeightAt = (x, z, fromY) => highestSupport([...platformBoxes, ...movers.map((entry) => entry.box)], x, z, fromY);
  return { timeSec, resolve, checkpointAt, isFinished, hasFallen, supportHeightAt };
}

// ../../tmp/open-tas-ext-batch34/code-yeongyu__wobble-rush-3d/src/shared/rng.ts
function mulberry32(seed) {
  let state = seed | 0;
  return () => {
    state = state + 1831565813 | 0;
    let t = Math.imul(state ^ state >>> 15, 1 | state);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hashString(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
function randomRange(rng, min, max) {
  return min + rng() * (max - min);
}

// ../../tmp/open-tas-ext-batch34/code-yeongyu__wobble-rush-3d/src/shared/npc.ts
var NPC_NAMES = [
  "Bolt Biscuit",
  "Wobbly Wendy",
  "Turbo Tofu",
  "Captain Crumble",
  "Zigzag Zelda",
  "Pickle Rocket",
  "Noodle Knight",
  "Blimp Betty",
  "Socks McGee",
  "Fumblebee"
];
var REACTION_READY = -0.5;
var JUMP_LATCHED = -1;
var ELEVATED_JUMP_DELTA = 0.6;
var GAP_PROBE_DROP = 1.2;
var DIVE_DISTANCE = 6;
var DIVE_SPEED_FRACTION = 0.85;
var shuffle = (items, rng) => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const a = result[i];
    const b = result[j];
    if (a !== void 0 && b !== void 0) {
      result[i] = b;
      result[j] = a;
    }
  }
  return result;
};
var clamp2 = (value, min, max) => Math.min(Math.max(value, min), max);
function createNpcRacers(course, seed, count) {
  const rng = mulberry32((seed ^ hashString(course.id)) >>> 0);
  const names = shuffle(NPC_NAMES, rng);
  const racers = [];
  for (let i = 0; i < count; i++) {
    const cycle = Math.floor(i / names.length);
    const base = names[i % names.length] ?? `Racer ${i + 1}`;
    racers.push({
      id: asPlayerId(`npc-${i}`),
      name: cycle === 0 ? base : `${base} ${cycle + 1}`,
      colorIndex: i,
      skill: randomRange(rng, NPC.minSkill, NPC.maxSkill),
      waypointIndex: 0,
      reactionTimer: 0,
      wobblePhase: randomRange(rng, 0, Math.PI * 2),
      finishedAtMs: null
    });
  }
  return racers;
}
var detectJumpCondition = (sim, target, dist, dirX, dirZ, world) => {
  if (target.y - sim.position.y > ELEVATED_JUMP_DELTA && dist <= NPC.jumpLookAhead) {
    return true;
  }
  if (dist <= 1e-6) {
    return false;
  }
  const speed = Math.hypot(sim.velocity.x, sim.velocity.z);
  const lookAhead = Math.min(NPC.jumpLookAhead, speed * (NPC.reactionSec + 0.06) + 0.5);
  const aheadX = sim.position.x + dirX * lookAhead;
  const aheadZ = sim.position.z + dirZ * lookAhead;
  const support = world.supportHeightAt(aheadX, aheadZ, sim.position.y);
  return support === null || sim.position.y - support > GAP_PROBE_DROP;
};
function npcInput(npc, sim, course, world, timeSec) {
  const waypoints2 = course.waypoints;
  const lastIndex = waypoints2.length - 1;
  const targetIndex = clamp2(npc.waypointIndex, 0, Math.max(lastIndex, 0));
  const target = waypoints2[targetIndex];
  if (target === void 0) {
    return NEUTRAL_INPUT;
  }
  const dx = target.x - sim.position.x;
  const dz = target.z - sim.position.z;
  const dist = Math.hypot(dx, dz);
  const dirX = dist > 1e-6 ? dx / dist : 0;
  const dirZ = dist > 1e-6 ? dz / dist : 0;
  let forward = dirZ * npc.skill;
  let strafe = -dirX * npc.skill;
  strafe += Math.sin(timeSec * 2 * Math.PI * NPC.wobbleHz + npc.wobblePhase) * NPC.wobbleAmplitude;
  const jumpCondition = detectJumpCondition(sim, target, dist, dirX, dirZ, world);
  let jumpPressed = false;
  if (jumpCondition) {
    if (npc.reactionTimer === 0) {
      npc.reactionTimer = NPC.reactionSec;
    } else if (npc.reactionTimer === REACTION_READY) {
      jumpPressed = true;
      npc.reactionTimer = JUMP_LATCHED;
    }
  } else if (npc.reactionTimer !== 0) {
    npc.reactionTimer = 0;
  }
  const jumpHeld = jumpPressed || sim.jumpRising;
  const finalWaypoint = waypoints2[lastIndex];
  let divePressed = false;
  if (finalWaypoint !== void 0 && sim.grounded && sim.diveTimer <= 0 && sim.diveCooldown <= 0) {
    const finalDist = Math.hypot(finalWaypoint.x - sim.position.x, finalWaypoint.z - sim.position.z);
    const speed = Math.hypot(sim.velocity.x, sim.velocity.z);
    if (finalDist < DIVE_DISTANCE && speed >= RUNNER.runSpeed * npc.skill * DIVE_SPEED_FRACTION) {
      divePressed = true;
    }
  }
  forward = clamp2(Number.isFinite(forward) ? forward : 0, -1, 1);
  strafe = clamp2(Number.isFinite(strafe) ? strafe : 0, -1, 1);
  return { forward, strafe, jumpHeld, jumpPressed, divePressed, cameraYaw: 0 };
}
function updateNpcProgress(npc, sim, course, dt) {
  if (npc.reactionTimer > 0) {
    npc.reactionTimer -= dt;
    if (npc.reactionTimer <= 0) {
      npc.reactionTimer = REACTION_READY;
    }
  }
  const waypoints2 = course.waypoints;
  const lastIndex = waypoints2.length - 1;
  if (lastIndex < 0) {
    return;
  }
  npc.waypointIndex = clamp2(npc.waypointIndex, 0, lastIndex);
  while (npc.waypointIndex < lastIndex) {
    const target = waypoints2[npc.waypointIndex];
    if (target === void 0) {
      break;
    }
    const dist = Math.hypot(target.x - sim.position.x, target.z - sim.position.z);
    if (dist >= NPC.waypointRadius) {
      break;
    }
    npc.waypointIndex += 1;
  }
}
export {
  COURSES,
  COURSE_METRICS,
  FIXED_STEP_SEC,
  NEUTRAL_INPUT,
  NPC,
  RUNNER,
  SUNRISE_SCRAMBLE,
  asCheckpointIndex,
  asObstacleId,
  asPlayerId,
  bumperSphereAt,
  createNpcRacers,
  createRunner,
  createWorldSnapshot,
  moverBoxAt,
  moverVelocityAt,
  npcInput,
  respawnRunner,
  stepRunner,
  sweeperArmAt,
  updateNpcProgress,
  vec3
};
