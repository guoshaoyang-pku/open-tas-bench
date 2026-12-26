// Deterministic headless 2D physics & DOM/RNG/clock shim for metaincognita-pachinko.
// Implements the exact scene.matter surface used by PlayField, PinField, BallPool, and gates.

export const STEP_MS = 1000 / 60;
const SUBSTEPS = 4;

/** Seeded Mulberry32 PRNG — replaces Math.random deterministically. */
export function createSeededRandom(seed) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Inert proxy absorbing all Phaser graphics/text/container drawing calls. */
export const inert = new Proxy(function () { /* noop */ }, {
  get: () => () => inert,
  set: () => true,
});

function createEmitter() {
  const handlers = Object.create(null);
  return {
    on(name, fn) {
      if (!handlers[name]) handlers[name] = [];
      handlers[name].push(fn);
    },
    emit(name, ...args) {
      const list = handlers[name];
      if (!list) return;
      for (let i = 0; i < list.length; i++) list[i](...args);
    },
  };
}

function makeCircle(x, y, radius, opts = {}) {
  const area = Math.PI * radius * radius;
  const density = opts.density ?? 0.004;
  const mass = area * density;
  return {
    kind: 'circle',
    label: opts.label ?? '',
    position: { x, y },
    velocity: { x: 0, y: 0 },
    force: { x: 0, y: 0 },
    angularVelocity: 0,
    radius,
    angle: opts.angle ?? 0,
    isStatic: Boolean(opts.isStatic),
    isSensor: Boolean(opts.isSensor),
    restitution: opts.restitution ?? 0,
    friction: opts.friction ?? 0.01,
    frictionAir: opts.frictionAir ?? 0.002,
    density,
    mass,
    invMass: opts.isStatic ? 0 : 1 / mass,
    collisionFilter: {
      category: opts.collisionFilter?.category ?? 0x0001,
      mask: opts.collisionFilter?.mask ?? 0xffff,
    },
  };
}

function makeRectangle(x, y, width, height, opts = {}) {
  const area = width * height;
  const density = opts.density ?? 0.004;
  const mass = area * density;
  const angle = opts.angle ?? 0;
  return {
    kind: 'rectangle',
    label: opts.label ?? '',
    position: { x, y },
    velocity: { x: 0, y: 0 },
    force: { x: 0, y: 0 },
    angularVelocity: 0,
    width,
    height,
    hw: width * 0.5,
    hh: height * 0.5,
    angle,
    cosA: Math.cos(-angle),
    sinA: Math.sin(-angle),
    cosFwd: Math.cos(angle),
    sinFwd: Math.sin(angle),
    isStatic: Boolean(opts.isStatic),
    isSensor: Boolean(opts.isSensor),
    restitution: opts.restitution ?? 0.3,
    friction: opts.friction ?? 0.05,
    frictionAir: opts.frictionAir ?? 0,
    density,
    mass,
    invMass: opts.isStatic ? 0 : 1 / mass,
    collisionFilter: {
      category: opts.collisionFilter?.category ?? 0x0004,
      mask: opts.collisionFilter?.mask ?? 0xffff,
    },
  };
}

function canCollide(a, b) {
  return ((a.collisionFilter.category & b.collisionFilter.mask) !== 0) &&
         ((b.collisionFilter.category & a.collisionFilter.mask) !== 0);
}

function circleVsRectInfo(ball, rect) {
  const dx = ball.position.x - rect.position.x;
  const dy = ball.position.y - rect.position.y;
  // Rotate into rect local space
  const lx = dx * rect.cosA - dy * rect.sinA;
  const ly = dx * rect.sinA + dy * rect.cosA;
  const cx = Math.max(-rect.hw, Math.min(rect.hw, lx));
  const cy = Math.max(-rect.hh, Math.min(rect.hh, ly));
  const dlx = lx - cx;
  const dly = ly - cy;
  const distSq = dlx * dlx + dly * dly;
  const r = ball.radius;
  if (distSq >= r * r) return null;

  let nlx, nly, depth;
  if (distSq > 1e-12) {
    const dist = Math.sqrt(distSq);
    nlx = dlx / dist;
    nly = dly / dist;
    depth = r - dist;
  } else {
    // Center inside rectangle: push along nearest face
    const ox = rect.hw - Math.abs(lx);
    const oy = rect.hh - Math.abs(ly);
    if (ox < oy) {
      nlx = lx >= 0 ? 1 : -1;
      nly = 0;
      depth = ox + r;
    } else {
      nlx = 0;
      nly = ly >= 0 ? 1 : -1;
      depth = oy + r;
    }
  }
  // Rotate normal back to world space
  const nx = nlx * rect.cosFwd - nly * rect.sinFwd;
  const ny = nlx * rect.sinFwd + nly * rect.cosFwd;
  return { nx, ny, depth };
}

export function createHeadlessScene(seed) {
  const rng = createSeededRandom(seed);
  let clockMs = 0;

  const bodies = [];
  const staticPins = [];
  const staticWalls = [];
  const staticSensors = [];
  const dynamicBalls = [];
  const worldEvents = createEmitter();
  const input = createEmitter();
  const gravity = { x: 0, y: 0.7 };

  function addBody(body) {
    bodies.push(body);
    if (body.isSensor) {
      staticSensors.push(body);
    } else if (body.kind === 'rectangle' && body.isStatic) {
      staticWalls.push(body);
    } else if (body.kind === 'circle' && body.label === 'pin') {
      staticPins.push(body);
    } else if (body.label === 'ball') {
      dynamicBalls.push(body);
    }
    return body;
  }

  function removeBody(body) {
    const removeFrom = (arr) => {
      const idx = arr.indexOf(body);
      if (idx >= 0) arr.splice(idx, 1);
    };
    removeFrom(bodies);
    removeFrom(staticSensors);
    removeFrom(staticWalls);
    removeFrom(staticPins);
    removeFrom(dynamicBalls);
  }

  const BodyAPI = {
    setStatic(body, isStatic) {
      body.isStatic = isStatic;
      body.invMass = isStatic ? 0 : 1 / (body.mass || 1);
      if (isStatic) {
        body.velocity.x = 0;
        body.velocity.y = 0;
        body.force.x = 0;
        body.force.y = 0;
      }
    },
    setPosition(body, pos) {
      body.position.x = pos.x;
      body.position.y = pos.y;
    },
    setVelocity(body, vel) {
      body.velocity.x = vel.x;
      body.velocity.y = vel.y;
    },
    setAngularVelocity(body, av) {
      body.angularVelocity = av;
    },
    setDensity(body, density) {
      body.density = density;
      const area = body.kind === 'circle'
        ? Math.PI * body.radius * body.radius
        : body.width * body.height;
      body.mass = area * density;
      body.invMass = body.isStatic ? 0 : 1 / body.mass;
    },
    applyForce(body, _pos, force) {
      body.force.x += force.x;
      body.force.y += force.y;
    },
  };

  function resolvePinCollision(ball, pin) {
    const dx = ball.position.x - pin.position.x;
    const dy = ball.position.y - pin.position.y;
    const minDist = ball.radius + pin.radius;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist || distSq < 1e-12) return;

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const depth = minDist - dist;

    // Positional separation
    ball.position.x += nx * depth;
    ball.position.y += ny * depth;

    const vn = ball.velocity.x * nx + ball.velocity.y * ny;
    if (vn < 0) {
      const e = Math.max(ball.restitution, pin.restitution);
      const j = -(1 + e) * vn;
      ball.velocity.x += nx * j;
      ball.velocity.y += ny * j;

      // Tangential friction
      const tx = -ny;
      const ty = nx;
      const vt = ball.velocity.x * tx + ball.velocity.y * ty;
      const mu = ball.friction * 0.5;
      ball.velocity.x -= tx * vt * mu;
      ball.velocity.y -= ty * vt * mu;
    }
  }

  function resolveWallCollision(ball, wall) {
    const hit = circleVsRectInfo(ball, wall);
    if (!hit) return;
    const { nx, ny, depth } = hit;
    ball.position.x += nx * depth;
    ball.position.y += ny * depth;

    const vn = ball.velocity.x * nx + ball.velocity.y * ny;
    if (vn < 0) {
      const e = Math.max(ball.restitution, wall.restitution);
      const j = -(1 + e) * vn;
      ball.velocity.x += nx * j;
      ball.velocity.y += ny * j;

      const tx = -ny;
      const ty = nx;
      const vt = ball.velocity.x * tx + ball.velocity.y * ty;
      const mu = Math.max(ball.friction, wall.friction);
      ball.velocity.x -= tx * vt * mu;
      ball.velocity.y -= ty * vt * mu;
    }
  }

  function resolveBallPair(a, b) {
    if (!canCollide(a, b)) return;
    const dx = b.position.x - a.position.x;
    const dy = b.position.y - a.position.y;
    const minDist = a.radius + b.radius;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist || distSq < 1e-12) return;

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const depth = (minDist - dist) * 0.5;

    a.position.x -= nx * depth;
    a.position.y -= ny * depth;
    b.position.x += nx * depth;
    b.position.y += ny * depth;

    const rvx = b.velocity.x - a.velocity.x;
    const rvy = b.velocity.y - a.velocity.y;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      const e = Math.max(a.restitution, b.restitution);
      const j = -(1 + e) * vn * 0.5;
      a.velocity.x -= nx * j;
      a.velocity.y -= ny * j;
      b.velocity.x += nx * j;
      b.velocity.y += ny * j;
    }
  }

  function step() {
    const dtSub = 1 / SUBSTEPS;
    // Match Matter.js 60Hz integration feel: gravity.y=0.7 produces ~0.27 px/tick^2 acceleration
    const gravityScale = 0.36;
    const pairs = [];

    for (let s = 0; s < SUBSTEPS; s++) {
      // Integrate active balls
      for (let i = 0; i < dynamicBalls.length; i++) {
        const b = dynamicBalls[i];
        if (b.isStatic) continue;
        // Apply external forces (e.g. anti-stuck nudge)
        if (b.force.x !== 0 || b.force.y !== 0) {
          b.velocity.x += (b.force.x / Math.max(b.mass, 1e-6)) * dtSub * 12;
          b.velocity.y += (b.force.y / Math.max(b.mass, 1e-6)) * dtSub * 12;
          b.force.x = 0;
          b.force.y = 0;
        }
        b.velocity.x += gravity.x * gravityScale * dtSub;
        b.velocity.y += gravity.y * gravityScale * dtSub;
        const air = Math.pow(1 - b.frictionAir, dtSub);
        b.velocity.x *= air;
        b.velocity.y *= air;
        b.position.x += b.velocity.x * dtSub;
        b.position.y += b.velocity.y * dtSub;
      }

      // Ball vs static pins
      for (let i = 0; i < dynamicBalls.length; i++) {
        const b = dynamicBalls[i];
        if (b.isStatic) continue;
        for (let j = 0; j < staticPins.length; j++) {
          resolvePinCollision(b, staticPins[j]);
        }
        for (let j = 0; j < staticWalls.length; j++) {
          resolveWallCollision(b, staticWalls[j]);
        }
      }

      // Ball vs ball
      for (let i = 0; i < dynamicBalls.length; i++) {
        const a = dynamicBalls[i];
        if (a.isStatic) continue;
        for (let j = i + 1; j < dynamicBalls.length; j++) {
          const b = dynamicBalls[j];
          if (b.isStatic) continue;
          resolveBallPair(a, b);
        }
      }

      // Sensor overlaps (check every substep so fast balls never tunnel through gates)
      for (let i = 0; i < dynamicBalls.length; i++) {
        const b = dynamicBalls[i];
        if (b.isStatic) continue;
        for (let j = 0; j < staticSensors.length; j++) {
          const sensor = staticSensors[j];
          if (circleVsRectInfo(b, sensor)) {
            pairs.push({ bodyA: b, bodyB: sensor });
          }
        }
      }
    }

    if (pairs.length > 0) {
      worldEvents.emit('collisionstart', { pairs });
    }

    clockMs += STEP_MS;
    return STEP_MS;
  }

  const time = {
    get now() { return clockMs; },
  };

  const scene = {
    time,
    input,
    add: { graphics: () => inert, text: () => inert, container: () => inert },
    matter: {
      body: BodyAPI,
      add: {
        circle: (x, y, r, o) => addBody(makeCircle(x, y, r, o)),
        rectangle: (x, y, w, h, o) => addBody(makeRectangle(x, y, w, h, o)),
      },
      world: {
        on: (name, fn) => worldEvents.on(name, fn),
        setGravity: (gx, gy) => { gravity.x = gx; gravity.y = gy; },
        remove: (body) => removeBody(body),
      },
    },
  };

  return {
    scene,
    random: rng,
    nowMs: () => clockMs,
    gravityY: () => gravity.y,
    step,
    getDynamicBalls: () => dynamicBalls.filter(b => !b.isStatic),
  };
}
