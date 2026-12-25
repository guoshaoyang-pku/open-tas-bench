// ../../tmp/open-tas-build-pocket-peak/upstream/physics.ts
var BODY = { radius: 0.32, height: 1.2 };
var MOTION = {
  gravity: 25,
  jump: 10.8,
  doubleJump: 10.2,
  walk: 5.2,
  run: 7.4,
  coyote: 0.12,
  buffer: 0.14
};
function createBody(spawn) {
  return {
    position: { ...spawn },
    velocity: { x: 0, y: 0, z: 0 },
    grounded: true,
    platformId: "home",
    coyote: MOTION.coyote,
    jumpBuffer: 0,
    jumps: 0
  };
}
function contains(platform, x, z, margin = 0) {
  if (platform.radius)
    return Math.hypot(x - platform.x, z - platform.z) <= platform.radius + margin;
  return Math.abs(x - platform.x) <= platform.width / 2 + margin && Math.abs(z - platform.z) <= platform.depth / 2 + margin;
}
function floorAt(platforms, x, z, ceiling = Infinity) {
  let floor = null;
  for (const p of platforms)
    if (p.y <= ceiling && contains(p, x, z) && (floor === null || p.y > floor)) floor = p.y;
  return floor;
}
function stepPlayer(body, input, platforms, dt) {
  const events = { jumped: false, doubleJumped: false, landed: false, bumped: null };
  const p = body.position, v = body.velocity;
  body.coyote = body.grounded ? MOTION.coyote : Math.max(0, body.coyote - dt);
  body.jumpBuffer = input.jumpPressed ? MOTION.buffer : Math.max(0, body.jumpBuffer - dt);
  if (body.jumpBuffer > 0 && (body.coyote > 0 || body.jumps < 2)) {
    const first = body.coyote > 0;
    v.y = first ? MOTION.jump : MOTION.doubleJump;
    body.jumps = first ? 1 : 2;
    body.grounded = false;
    body.platformId = null;
    body.coyote = 0;
    body.jumpBuffer = 0;
    events.jumped = true;
    events.doubleJumped = !first;
  }
  const length = Math.hypot(input.x, input.z);
  const speed = input.run ? MOTION.run : MOTION.walk;
  const tx = length > 0 ? input.x / Math.max(1, length) * speed : 0;
  const tz = length > 0 ? input.z / Math.max(1, length) * speed : 0;
  const response = 1 - Math.exp(-(body.grounded ? 17 : 8) * dt);
  v.x += (tx - v.x) * response;
  v.z += (tz - v.z) * response;
  p.x += v.x * dt;
  p.z += v.z * dt;
  for (const platform of platforms) {
    if (p.y >= platform.y - 0.06 || p.y + BODY.height <= platform.y - platform.thickness + 0.03)
      continue;
    if (platform.radius) {
      const dx = p.x - platform.x, dz = p.z - platform.z, distance = Math.hypot(dx, dz);
      if (distance < platform.radius + BODY.radius && distance > 1e-3) {
        const push = platform.radius + BODY.radius - distance;
        p.x += dx / distance * push;
        p.z += dz / distance * push;
      }
    } else {
      const nx = Math.max(
        platform.x - platform.width / 2,
        Math.min(p.x, platform.x + platform.width / 2)
      );
      const nz = Math.max(
        platform.z - platform.depth / 2,
        Math.min(p.z, platform.z + platform.depth / 2)
      );
      const dx = p.x - nx, dz = p.z - nz, distance = Math.hypot(dx, dz);
      if (distance > 1e-4 && distance < BODY.radius) {
        p.x += dx / distance * (BODY.radius - distance);
        p.z += dz / distance * (BODY.radius - distance);
      } else if (distance <= 1e-4) {
        const ox = platform.width / 2 + BODY.radius - Math.abs(p.x - platform.x);
        const oz = platform.depth / 2 + BODY.radius - Math.abs(p.z - platform.z);
        if (ox < oz) p.x += (p.x >= platform.x ? 1 : -1) * ox;
        else p.z += (p.z >= platform.z ? 1 : -1) * oz;
      }
    }
  }
  const previousY = p.y;
  v.y -= MOTION.gravity * (v.y > 0 && !input.jumpHeld ? 2.05 : 1) * dt;
  p.y += v.y * dt;
  const wasGrounded = body.grounded;
  body.grounded = false;
  body.platformId = null;
  for (const platform of platforms) {
    if (!contains(platform, p.x, p.z, BODY.radius * 0.35)) continue;
    if (v.y <= 0 && previousY >= platform.y - 0.07 && p.y <= platform.y && (!body.grounded || platform.y > p.y)) {
      p.y = platform.y;
      v.y = 0;
      body.grounded = true;
      body.platformId = platform.id;
      body.jumps = 0;
    } else {
      const bottom = platform.y - platform.thickness;
      if (v.y > 0 && previousY + BODY.height <= bottom + 0.03 && p.y + BODY.height >= bottom) {
        p.y = bottom - BODY.height;
        v.y = 0;
        events.bumped = platform.id;
      }
    }
  }
  events.landed = body.grounded && !wasGrounded;
  return events;
}

// ../../tmp/open-tas-build-pocket-peak/upstream/level.ts
var SPAWN = { x: 0, y: 0, z: 5.7 };
var SUMMIT = { x: 0.3, y: 6.65, z: -7.4 };
var COIN_TOTAL = 15;
var PLATFORMS = [
  {
    id: "home",
    x: 0,
    y: 0,
    z: 0,
    width: 18.6,
    depth: 18.6,
    radius: 9.3,
    thickness: 3.8,
    kind: "island"
  },
  {
    id: "garden",
    x: -4.5,
    y: 1.15,
    z: -1.2,
    width: 4.2,
    depth: 4.2,
    thickness: 1.5,
    kind: "grass"
  },
  { id: "step", x: -0.9, y: 1.5, z: -2.3, width: 2.2, depth: 2.2, thickness: 1.8, kind: "grass" },
  { id: "middle", x: 1.5, y: 2.85, z: -4.2, width: 4, depth: 3.5, thickness: 3.15, kind: "grass" },
  { id: "upper", x: -1.9, y: 4.2, z: -6, width: 3.4, depth: 2.7, thickness: 4.5, kind: "grass" },
  {
    id: "summit",
    x: 0.3,
    y: 5.55,
    z: -7.4,
    width: 2.6,
    depth: 2.5,
    thickness: 5.85,
    kind: "grass"
  },
  {
    id: "little-island",
    x: 11,
    y: 1.4,
    z: -3.7,
    width: 3.2,
    depth: 3.2,
    radius: 1.6,
    thickness: 2.3,
    kind: "island"
  },
  {
    id: "ferry",
    x: 8.35,
    y: 0.65,
    z: -3.7,
    width: 1.9,
    depth: 1.9,
    thickness: 0.4,
    kind: "moving"
  },
  { id: "surprise", x: 2.5, y: 2.6, z: 1.4, width: 1, depth: 1, thickness: 1, kind: "block" }
];
var COINS = [
  { x: -1.9, y: 0.7, z: 4.8 },
  { x: -3.7, y: 0.7, z: 4 },
  { x: -5.5, y: 0.7, z: 2.5 },
  { x: -5.6, y: 1.85, z: -0.2 },
  { x: -3.7, y: 1.85, z: -2.2 },
  { x: -0.9, y: 2.2, z: -2.3 },
  { x: 1.1, y: 3.55, z: -3.5 },
  { x: 2.4, y: 3.55, z: -4.7 },
  { x: -1.5, y: 4.9, z: -5.8 },
  { x: 0.3, y: 6.25, z: -7.2 },
  { x: 4.7, y: 0.7, z: 3.6 },
  { x: 6.5, y: 0.7, z: 1.3 },
  { x: 7.1, y: 0.7, z: -2.8 },
  { x: 10.8, y: 2.1, z: -2.9 },
  { x: 2.5, y: 3.45, z: 1.4 }
];
var FRAGMENTS = [
  { x: -5.3, y: 2.05, z: -1.7 },
  { x: 11.3, y: 2.3, z: -4.1 },
  { x: -2.4, y: 5.1, z: -6.1 }
];
var BOUNCE = { x: -5.9, y: 0.02, z: 1.5 };
var ENEMIES = [
  { x: 3.8, y: 0, z: 2.3, axis: "x", distance: 1.3, speed: 0.8 },
  { x: -4.5, y: 1.15, z: -0.4, axis: "x", distance: 1.15, speed: 1 }
];
function createPlatforms() {
  return PLATFORMS.map((p) => ({ ...p }));
}
function animatePlatforms(platforms, time) {
  const ferry = platforms.find((p) => p.id === "ferry");
  if (ferry) ferry.x = 8.45 + Math.sin(time * 0.8) * 0.65;
}
export {
  BODY,
  BOUNCE,
  COINS,
  COIN_TOTAL,
  ENEMIES,
  FRAGMENTS,
  MOTION,
  PLATFORMS,
  SPAWN,
  SUMMIT,
  animatePlatforms,
  contains,
  createBody,
  createPlatforms,
  floorAt,
  stepPlayer
};
