// src/shared.ts
var MANEUVERS = ["pursue", "climb", "descend", "break_left", "break_right", "extend"];

// src/simulation.ts
var FIXED_DT = 1 / 60;
var TAU = Math.PI * 2;
var HALF_PI = Math.PI / 2;
var MAX_PITCH = 1.22;
var MAX_ROLL = 1.18;
var PLAYER_STALL_SPEED = 68;
var TARGET_RADIUS = 44;
var PLAYER_RADIUS = 22;
var GUN_RANGE = 2400;
var GUN_SPEED = 560;
var ISLANDS = [
  { x: -2200, z: -2900, radius: 1450, height: 430 },
  { x: 2450, z: -4850, radius: 1650, height: 520 },
  { x: -2800, z: -7250, radius: 1900, height: 680 },
  { x: 3100, z: 1200, radius: 1300, height: 360 }
];
var internals = /* @__PURE__ */ new WeakMap();
var Lcg = class {
  value;
  constructor(seed) {
    this.value = Math.trunc(seed) >>> 0 || 1831565813;
  }
  next() {
    this.value = Math.imul(this.value, 1664525) + 1013904223 >>> 0;
    return this.value / 4294967296;
  }
};
var clamp = (value, low, high) => Math.min(high, Math.max(low, value));
var finiteOr = (value, fallback) => Number.isFinite(value) ? value : fallback;
var clampControl = (value) => clamp(finiteOr(value, 0), -1, 1);
var wrapAngle = (value) => {
  let angle = value;
  while (angle > Math.PI) angle -= TAU;
  while (angle < -Math.PI) angle += TAU;
  return angle;
};
var distanceSquared = (a, b) => {
  const x = a.x - b.x;
  const y = a.y - b.y;
  const z = a.z - b.z;
  return x * x + y * y + z * z;
};
var distance = (a, b) => Math.sqrt(distanceSquared(a, b));
var add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
var subtract = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
var multiply = (a, scalar) => ({
  x: a.x * scalar,
  y: a.y * scalar,
  z: a.z * scalar
});
var dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
var normalize = (value) => {
  const length = Math.hypot(value.x, value.y, value.z);
  if (length < 1e-8) return { x: 0, y: 0, z: 0 };
  return multiply(value, 1 / length);
};
function forward(heading, pitch) {
  const h = finiteOr(heading, 0);
  const p = clamp(finiteOr(pitch, 0), -HALF_PI, HALF_PI);
  const horizontal = Math.cos(p);
  return {
    x: Math.sin(h) * horizontal,
    y: Math.sin(p),
    z: -Math.cos(h) * horizontal
  };
}
function rightOf(heading) {
  return { x: Math.cos(heading), y: 0, z: Math.sin(heading) };
}
function terrainHeight(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  let height = 0;
  for (const island of ISLANDS) {
    const dx = x - island.x;
    const dz = z - island.z;
    const radial = Math.sqrt(dx * dx + dz * dz);
    const core = Math.exp(-(radial * radial) / (island.radius * island.radius * 0.46));
    const shelf = Math.exp(-(radial * radial) / (island.radius * island.radius * 1.8));
    height += island.height * core + island.height * 0.075 * shelf;
  }
  return Math.max(0, height - 25);
}
function aircraftVelocity(aircraft) {
  return multiply(forward(aircraft.heading, aircraft.pitch), Math.max(0, aircraft.speed));
}
function pushEvent(state, text, kind) {
  state.events.push({ time: state.time, text, kind });
  if (state.events.length > 80) state.events.splice(0, state.events.length - 80);
}
function ensureInternals(state) {
  let current = internals.get(state);
  if (current) return current;
  current = {
    rng: new Lcg(state.seed),
    nextProjectileId: state.projectiles.reduce((maximum, projectile) => Math.max(maximum, projectile.id), 0) + 1,
    stallTime: 0,
    lastTerrainWarning: -Infinity,
    lastStallWarning: -Infinity,
    routePhase: state.targets.map((target) => target.id * 1.37),
    routeHeading: state.targets.map((target) => target.heading),
    previousPositions: /* @__PURE__ */ new Map()
  };
  internals.set(state, current);
  return current;
}
function makeAircraft(position, heading, pitch, speed) {
  return {
    position: { ...position },
    heading,
    pitch,
    roll: 0,
    speed,
    throttle: 0.78,
    health: 100
  };
}
function makeTarget(id, position, heading, pitch, speed) {
  return {
    ...makeAircraft(position, heading, pitch, speed),
    id,
    alive: true
  };
}
function createFlight(mission = "intercept", seed = 7) {
  const normalizedMission = mission === "freeflight" ? "freeflight" : "intercept";
  const player = makeAircraft({ x: 0, y: 820, z: 0 }, 0, 0.015, 188);
  const targets = normalizedMission === "freeflight" ? [] : [
    // The first target is visible soon after take-off, while the other two leave room
    // for a chase and a turn. All start in open water and above the terrain safety floor.
    makeTarget(1, { x: 85, y: 835, z: -1250 }, 0.02, 0.01, 132),
    makeTarget(2, { x: -520, y: 910, z: -2650 }, -0.03, -0.02, 145),
    makeTarget(3, { x: 620, y: 770, z: -4050 }, 0.045, 0.015, 152)
  ];
  const state = {
    time: 0,
    tick: 0,
    seed: Math.trunc(finiteOr(seed, 7)),
    mission: normalizedMission,
    status: "flying",
    player,
    targets,
    projectiles: [],
    score: 0,
    kills: 0,
    ammo: 180,
    flares: 6,
    flareUntil: 0,
    gunCooldown: 0,
    enemyCooldown: 2.2,
    events: []
  };
  internals.set(state, {
    rng: new Lcg(state.seed),
    nextProjectileId: 1,
    stallTime: 0,
    lastTerrainWarning: -Infinity,
    lastStallWarning: -Infinity,
    routePhase: [0.37, 1.91, 3.44],
    routeHeading: targets.map((target) => target.heading),
    previousPositions: /* @__PURE__ */ new Map()
  });
  pushEvent(state, normalizedMission === "intercept" ? "Intercept vector active \u2014 three drones" : "Free-flight vector active", "info");
  return state;
}
function normalizedControls(controls) {
  return {
    pitch: clampControl(controls?.pitch ?? 0),
    roll: clampControl(controls?.roll ?? 0),
    yaw: clampControl(controls?.yaw ?? 0),
    throttle: clamp(finiteOr(controls?.throttle ?? 0.7, 0.7), 0, 1),
    fire: Boolean(controls?.fire),
    flare: Boolean(controls?.flare),
    afterburner: Boolean(controls?.afterburner)
  };
}
function updateAircraftOrientation(aircraft, controls, dt) {
  const rollInput = controls.roll;
  const pitchInput = controls.pitch;
  const yawInput = controls.yaw;
  const desiredRoll = rollInput * MAX_ROLL;
  const desiredPitch = clamp(pitchInput * 0.95, -MAX_PITCH, MAX_PITCH);
  aircraft.roll += (desiredRoll - aircraft.roll) * Math.min(1, 5.8 * dt);
  aircraft.pitch += (desiredPitch - aircraft.pitch) * Math.min(1, 4.2 * dt);
  aircraft.roll = clamp(aircraft.roll, -MAX_ROLL, MAX_ROLL);
  aircraft.pitch = clamp(aircraft.pitch, -MAX_PITCH, MAX_PITCH);
  const bankTurn = Math.sin(aircraft.roll) * 0.72;
  aircraft.heading = wrapAngle(aircraft.heading + (yawInput * 0.95 + bankTurn) * dt);
}
function updatePlayer(state, controls, dt, flight) {
  const player = state.player;
  updateAircraftOrientation(player, controls, dt);
  player.throttle = controls.throttle;
  const maxSpeed = controls.afterburner ? 405 : 315;
  const targetSpeed = 78 + player.throttle * (maxSpeed - 78);
  const acceleration = controls.afterburner ? 108 : 74;
  player.speed += (targetSpeed - player.speed) * Math.min(1, acceleration * dt / 100);
  player.speed -= Math.max(0, Math.abs(player.pitch) - 0.58) * 23 * dt;
  player.speed = clamp(player.speed, 0, 430);
  const previous = { ...player.position };
  player.position = add(player.position, multiply(forward(player.heading, player.pitch), player.speed * dt));
  const groundAtStart = terrainHeight(previous.x, previous.z) + 14;
  const midpoint = {
    x: (previous.x + player.position.x) * 0.5,
    y: (previous.y + player.position.y) * 0.5,
    z: (previous.z + player.position.z) * 0.5
  };
  const groundAtMidpoint = terrainHeight(midpoint.x, midpoint.z) + 14;
  const groundAtEnd = terrainHeight(player.position.x, player.position.z) + 14;
  if (player.position.y <= groundAtStart || midpoint.y <= groundAtMidpoint || player.position.y <= groundAtEnd) {
    crash(state, "Ground impact");
    return;
  }
  const stall = player.speed < PLAYER_STALL_SPEED || player.speed < 86 && Math.abs(player.pitch) > 0.72;
  if (stall) flight.stallTime += dt;
  else flight.stallTime = Math.max(0, flight.stallTime - dt * 2);
  if (stall && state.time - flight.lastStallWarning > 1.1) {
    pushEvent(state, "STALL \u2014 unload and add power", "danger");
    flight.lastStallWarning = state.time;
  }
  if (flight.stallTime > 1.15) {
    player.position.y -= Math.min(18, (flight.stallTime - 1.15) * 7) * dt;
  }
  const agl = player.position.y - terrainHeight(player.position.x, player.position.z);
  if (agl < 125 && state.time - flight.lastTerrainWarning > 1.1) {
    pushEvent(state, "PULL UP \u2014 terrain proximity", "danger");
    flight.lastTerrainWarning = state.time;
  }
}
function targetForward(target) {
  return forward(target.heading, target.pitch);
}
function updateTargets(state, dt, flight) {
  state.targets.forEach((target, index) => {
    if (!target.alive) return;
    const phase = flight.routePhase[index] ?? target.id;
    flight.routePhase[index] = phase + dt * (0.24 + index * 0.025);
    const desiredHeading = (flight.routeHeading[index] ?? target.heading) + Math.sin(phase) * 0.28;
    const headingError = wrapAngle(desiredHeading - target.heading);
    target.heading = wrapAngle(target.heading + clamp(headingError, -0.52 * dt, 0.52 * dt));
    const desiredPitch = Math.sin(phase * 0.83 + index) * 0.09;
    target.pitch += clamp(desiredPitch - target.pitch, -0.38 * dt, 0.38 * dt);
    target.roll = clamp(headingError * 0.8, -0.7, 0.7);
    const desiredSpeed = 128 + index * 11;
    target.speed += (desiredSpeed - target.speed) * Math.min(1, 42 * dt / 100);
    target.position = add(target.position, multiply(targetForward(target), target.speed * dt));
    const safetyFloor = terrainHeight(target.position.x, target.position.z) + 260;
    if (target.position.y < safetyFloor) {
      target.position.y = safetyFloor;
      target.pitch = Math.max(target.pitch, 0.12);
    }
  });
}
function segmentSphereHit(start, end, center, radius) {
  const direction = subtract(end, start);
  const offset = subtract(start, center);
  const a = dot(direction, direction);
  const radiusSquared = radius * radius;
  if (a < 1e-10) return distanceSquared(start, center) <= radiusSquared ? 0 : null;
  const b = 2 * dot(offset, direction);
  const c = dot(offset, offset) - radiusSquared;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  const root = Math.sqrt(discriminant);
  const first = (-b - root) / (2 * a);
  const second = (-b + root) / (2 * a);
  if (first >= 0 && first <= 1) return first;
  if (second >= 0 && second <= 1) return second;
  return null;
}
function makeProjectile(id, owner, position, velocity, ttl) {
  return { id, owner, position: { ...position }, velocity: { ...velocity }, ttl };
}
function firePlayerGun(state, flight) {
  if (state.ammo <= 0 || state.gunCooldown > 0 || state.status !== "flying") return;
  const direction = forward(state.player.heading, state.player.pitch);
  const muzzle = add(state.player.position, multiply(direction, 13));
  const velocity = multiply(direction, GUN_SPEED + state.player.speed);
  state.projectiles.push(makeProjectile(flight.nextProjectileId++, "player", muzzle, velocity, 3.8));
  state.ammo -= 1;
  state.gunCooldown = 0.13;
}
function fireEnemyGun(state, flight) {
  if (state.status !== "flying") return;
  const playerPosition = state.player.position;
  let shooter = null;
  let shooterDistance = Infinity;
  for (const target of state.targets) {
    if (!target.alive) continue;
    const currentDistance = distance(target.position, playerPosition);
    if (currentDistance < shooterDistance) {
      shooter = target;
      shooterDistance = currentDistance;
    }
  }
  if (!shooter || shooterDistance > 2800) return;
  const lead = add(playerPosition, multiply(aircraftVelocity(state.player), 0.35));
  const direction = normalize(subtract(lead, shooter.position));
  const muzzle = add(shooter.position, multiply(direction, 16));
  state.projectiles.push(makeProjectile(flight.nextProjectileId++, "enemy", muzzle, multiply(direction, 350), 4.8));
  state.enemyCooldown = 3.1 + flight.rng.next() * 1.4;
}
function damageTarget(state, target) {
  target.health = Math.max(0, target.health - 36);
  pushEvent(state, `Drone ${target.id} hit`, "hit");
  if (target.health <= 0) {
    target.alive = false;
    state.kills += 1;
    state.score += 100;
    pushEvent(state, `Drone ${target.id} destroyed`, "hit");
  }
}
function damagePlayer(state, amount) {
  state.player.health = Math.max(0, state.player.health - amount);
  pushEvent(state, `Aircraft damaged \u2014 ${Math.round(state.player.health)}%`, "danger");
  if (state.player.health <= 0) crash(state, "Aircraft destroyed");
}
function resolveProjectiles(state, dt) {
  const remaining = [];
  for (const projectile of state.projectiles) {
    const start = { ...projectile.position };
    const end = add(start, multiply(projectile.velocity, dt));
    projectile.position = end;
    projectile.ttl -= dt;
    if (projectile.ttl <= 0) continue;
    if (projectile.owner === "player") {
      let hitTarget = null;
      let hitTime = Infinity;
      for (const target of state.targets) {
        if (!target.alive) continue;
        const hit = segmentSphereHit(start, end, target.position, TARGET_RADIUS);
        if (hit !== null && hit < hitTime) {
          hitTime = hit;
          hitTarget = target;
        }
      }
      if (hitTarget) {
        damageTarget(state, hitTarget);
        continue;
      }
    } else {
      if (state.flareUntil > state.time && distance(end, state.player.position) < 460) continue;
      if (segmentSphereHit(start, end, state.player.position, PLAYER_RADIUS) !== null) {
        damagePlayer(state, 12);
        continue;
      }
    }
    remaining.push(projectile);
  }
  state.projectiles = remaining;
}
function launchFlare(state) {
  if (state.flares <= 0 || state.status !== "flying" || state.flareUntil > state.time) return;
  state.flares -= 1;
  state.flareUntil = Math.max(state.flareUntil, state.time + 2.5);
  pushEvent(state, "FLARE deployed", "info");
}
function updateEnemyWeapon(state, dt, flight) {
  state.enemyCooldown = Math.max(0, state.enemyCooldown - dt);
  if (state.enemyCooldown <= 0) fireEnemyGun(state, flight);
}
function crash(state, reason) {
  if (state.status !== "flying") return;
  state.status = "crashed";
  pushEvent(state, reason, "danger");
}
function maybeWin(state) {
  if (state.mission !== "intercept" || state.status !== "flying") return;
  if (state.targets.length > 0 && state.targets.every((target) => !target.alive)) {
    state.status = "won";
    state.score += 500;
    pushEvent(state, "INTERCEPT COMPLETE \u2014 airspace clear", "hit");
  }
}
function stepFixed(state, rawControls, dt) {
  if (state.status !== "flying") return;
  const controls = normalizedControls(rawControls);
  const flight = ensureInternals(state);
  state.time += dt;
  state.tick += 1;
  state.gunCooldown = Math.max(0, state.gunCooldown - dt);
  if (controls.flare) launchFlare(state);
  updatePlayer(state, controls, dt, flight);
  if (state.status !== "flying") return;
  updateTargets(state, dt, flight);
  if (controls.fire) firePlayerGun(state, flight);
  updateEnemyWeapon(state, dt, flight);
  resolveProjectiles(state, dt);
  maybeWin(state);
}
function stepFlight(state, controls, dt) {
  if (!state || state.status !== "flying") return;
  const elapsed = clamp(finiteOr(dt, 0), 0, 4);
  if (elapsed <= 0) return;
  let remaining = elapsed;
  while (remaining > 1e-8 && state.status === "flying") {
    const slice = Math.min(FIXED_DT, remaining);
    stepFixed(state, controls, slice);
    remaining -= slice;
  }
}
function nearestTarget(state) {
  let nearest = null;
  let nearestDistance = Infinity;
  for (const target of state.targets) {
    if (!target.alive) continue;
    const currentDistance = distance(state.player.position, target.position);
    if (currentDistance < nearestDistance) {
      nearestDistance = currentDistance;
      nearest = target;
    }
  }
  return nearest;
}
function targetTelemetry(state, target) {
  const relative = subtract(target.position, state.player.position);
  const playerForward = forward(state.player.heading, state.player.pitch);
  const playerRight = rightOf(state.player.heading);
  const horizontalDistance = Math.hypot(relative.x, relative.z);
  const range = Math.max(1e-6, Math.hypot(relative.x, relative.y, relative.z));
  const targetBearing = Math.atan2(dot(relative, playerRight), dot(relative, playerForward));
  const targetElevation = Math.atan2(relative.y, Math.max(1, horizontalDistance)) - state.player.pitch;
  const lineOfSight = multiply(relative, 1 / range);
  const relativeVelocity = subtract(aircraftVelocity(state.player), aircraftVelocity(target));
  const closingSpeed = dot(relativeVelocity, lineOfSight);
  return {
    id: target.id,
    distance: range,
    bearing: wrapAngle(targetBearing),
    elevation: clamp(targetElevation, -HALF_PI, HALF_PI),
    health: target.health,
    closingSpeed
  };
}
function incomingThreat(state) {
  return state.projectiles.some((projectile) => {
    if (projectile.owner !== "enemy") return false;
    const toPlayer = subtract(state.player.position, projectile.position);
    const projectileDirection = normalize(projectile.velocity);
    return distanceSquared(projectile.position, state.player.position) < 1e3 * 1e3 && dot(toPlayer, projectileDirection) > 0;
  });
}
function observe(state) {
  const target = nearestTarget(state);
  const terrain = terrainHeight(state.player.position.x, state.player.position.z);
  const altitude = Math.max(0, state.player.position.y - terrain);
  const stall = state.player.speed < PLAYER_STALL_SPEED || state.player.speed < 86 && Math.abs(state.player.pitch) > 0.72;
  const terrainDanger = altitude < 125;
  return {
    tick: state.tick,
    time: state.time,
    mission: state.mission,
    status: state.status,
    player: {
      altitude,
      speed: state.player.speed,
      heading: state.player.heading,
      pitch: state.player.pitch,
      roll: state.player.roll,
      health: state.player.health,
      throttle: state.player.throttle
    },
    target: target ? targetTelemetry(state, target) : null,
    weapons: {
      ammo: state.ammo,
      flares: state.flares,
      canFire: state.status === "flying" && state.ammo > 0 && state.gunCooldown <= 0
    },
    threat: {
      terrain: terrainDanger,
      stall,
      incoming: incomingThreat(state)
    },
    progress: {
      kills: state.kills,
      total: state.targets.length,
      score: state.score
    }
  };
}
function probabilityMap(preferred, secondary) {
  const probabilities = {};
  for (const maneuver of MANEUVERS) probabilities[maneuver] = 0.04;
  probabilities[preferred] = secondary ? 0.64 : 0.8;
  if (secondary) probabilities[secondary] = 0.2;
  const total = MANEUVERS.reduce((sum, maneuver) => sum + probabilities[maneuver], 0);
  for (const maneuver of MANEUVERS) probabilities[maneuver] /= total;
  return probabilities;
}
function makeDecision(maneuver, telemetry, options) {
  const threatScore = 1 + (telemetry.threat.terrain ? 3 : 0) + (telemetry.threat.stall ? 3 : 0) + (telemetry.threat.incoming ? 3 : 0);
  return {
    maneuver,
    fire: Boolean(options.fire),
    flare: Boolean(options.flare),
    afterburner: Boolean(options.afterburner),
    threat: clamp(threatScore, 1, 10),
    probabilities: probabilityMap(maneuver, options.secondary),
    latencyMs: 0,
    source: "local",
    reason: options.reason
  };
}
function localDecision(telemetry) {
  if (telemetry.status !== "flying") {
    return makeDecision("extend", telemetry, { reason: "Sortie complete", afterburner: false });
  }
  if (telemetry.threat.terrain) {
    return makeDecision("climb", telemetry, {
      afterburner: true,
      flare: telemetry.threat.incoming && telemetry.weapons.flares > 0,
      reason: "Terrain warning: trade speed for clearance",
      secondary: "extend"
    });
  }
  if (telemetry.threat.stall) {
    return makeDecision("descend", telemetry, {
      afterburner: true,
      flare: telemetry.threat.incoming && telemetry.weapons.flares > 0,
      reason: "Stall recovery: unload and add power",
      secondary: "extend"
    });
  }
  if (telemetry.threat.incoming) {
    const breakDirection = telemetry.target && telemetry.target.bearing >= 0 ? "break_right" : "break_left";
    return makeDecision(breakDirection, telemetry, {
      afterburner: true,
      flare: telemetry.weapons.flares > 0,
      reason: "Incoming fire: beam and deploy countermeasure",
      secondary: "extend"
    });
  }
  if (!telemetry.target) {
    return makeDecision("extend", telemetry, { afterburner: false, reason: "No live target: conserve energy" });
  }
  const target = telemetry.target;
  const absBearing = Math.abs(target.bearing);
  const absElevation = Math.abs(target.elevation);
  const fire = telemetry.weapons.canFire && target.distance < GUN_RANGE && absBearing < 0.16 && absElevation < 0.16 && target.closingSpeed > -100;
  if (absBearing > 0.34) {
    return makeDecision(target.bearing > 0 ? "break_right" : "break_left", telemetry, {
      fire,
      afterburner: target.distance > 900,
      reason: "Rotate nose onto target bearing",
      secondary: "pursue"
    });
  }
  if (target.elevation > 0.2) {
    return makeDecision("climb", telemetry, {
      fire,
      afterburner: target.distance > 900,
      reason: "Match target elevation from below",
      secondary: "pursue"
    });
  }
  if (target.elevation < -0.2) {
    return makeDecision("descend", telemetry, {
      fire,
      afterburner: target.distance > 900,
      reason: "Match target elevation from above",
      secondary: "pursue"
    });
  }
  return makeDecision("pursue", telemetry, {
    fire,
    afterburner: target.distance > 1e3,
    reason: fire ? "Guns solution: maintain lead pursuit" : "Close range while preserving energy",
    secondary: target.distance > 1300 ? "extend" : void 0
  });
}
function controlsForDecision(state, decision) {
  const telemetry = observe(state);
  const target = telemetry.target;
  let pitch = 0;
  let roll = 0;
  let yaw = 0;
  let throttle = 0.72;
  let afterburner = Boolean(decision.afterburner);
  if (target) {
    const bearing = clamp(target.bearing / 0.42, -1, 1);
    const elevation = clamp(target.elevation / 0.28, -1, 1);
    const targetPitch = clamp((state.player.pitch + target.elevation) / 0.95, -1, 1);
    switch (decision.maneuver) {
      case "pursue":
        yaw = bearing * 0.84;
        roll = clamp(bearing * 0.9, -1, 1);
        pitch = targetPitch;
        throttle = target.distance > 800 ? 0.93 : 0.7;
        break;
      case "climb":
        pitch = clamp(Math.max(targetPitch, 0.2), -1, 1);
        yaw = bearing * 0.62;
        roll = bearing * 0.55;
        throttle = 0.94;
        afterburner = Boolean(decision.afterburner);
        break;
      case "descend":
        pitch = clamp(Math.min(targetPitch, -0.2), -1, 1);
        yaw = bearing * 0.62;
        roll = bearing * 0.55;
        throttle = 0.84;
        afterburner = Boolean(decision.afterburner);
        break;
      case "break_left":
        {
          const turn = -1;
          roll = clamp(turn * 0.74, -0.82, 0.82);
          yaw = clamp(turn * 0.62, -0.72, 0.72);
          pitch = target ? clamp(targetPitch, -0.48, 0.48) : 0;
          throttle = target && target.distance < 700 ? 0.78 : 0.94;
        }
        break;
      case "break_right":
        {
          const turn = 1;
          roll = clamp(turn * 0.74, -0.82, 0.82);
          yaw = clamp(turn * 0.62, -0.72, 0.72);
          pitch = target ? clamp(targetPitch, -0.48, 0.48) : 0;
          throttle = target && target.distance < 700 ? 0.78 : 0.94;
        }
        break;
      case "extend":
        pitch = telemetry.player.altitude < 260 ? 0.4 : 0.02;
        yaw = bearing * 0.22;
        roll = bearing * 0.24;
        throttle = 1;
        afterburner = Boolean(decision.afterburner);
        break;
    }
  } else {
    if (decision.maneuver === "climb") pitch = 0.72;
    if (decision.maneuver === "descend") pitch = -0.4;
    if (decision.maneuver === "break_left") {
      roll = -0.9;
      yaw = -0.5;
    }
    if (decision.maneuver === "break_right") {
      roll = 0.9;
      yaw = 0.5;
    }
    if (decision.maneuver === "extend") {
      throttle = 0.9;
      afterburner = Boolean(decision.afterburner);
    }
  }
  if (telemetry.threat.terrain) {
    pitch = Math.max(pitch, 0.65);
    throttle = 1;
    afterburner = true;
  } else if (telemetry.threat.stall) {
    pitch = Math.min(pitch, -0.2);
    throttle = 1;
    afterburner = true;
  }
  return {
    pitch: clamp(pitch, -1, 1),
    roll: clamp(roll, -1, 1),
    yaw: clamp(yaw, -1, 1),
    throttle: clamp(throttle, 0, 1),
    fire: Boolean(decision.fire && telemetry.weapons.canFire),
    flare: Boolean(decision.flare && telemetry.weapons.flares > 0),
    afterburner
  };
}
export {
  controlsForDecision,
  createFlight,
  forward,
  localDecision,
  observe,
  stepFlight,
  terrainHeight
};
