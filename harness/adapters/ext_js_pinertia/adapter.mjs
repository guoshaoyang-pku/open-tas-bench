import crypto from 'node:crypto';
import { createWorld, slope, STEPS_PER_SECOND } from './core/pinertia.min.js';

export const COMMIT_SHA = 'b4e85d0088d20b03c8bc45094d85d372100d4f4f';
export const GAME_ID = 'ext_js_pinertia';
export const TICK_RATE_HZ = STEPS_PER_SECOND; // 240 Hz

// Seeded Mulberry32 PRNG replacing Math.random() in examples/table.html:97
export function makePrng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildTinyTableSolids() {
  const wall = (path, thick = 10) => ({ is: 'wall', path, thick, top: 40 });
  const flipper = (id, side) => ({
    id,
    shapes: [{ is: 'wall', path: [[-80 * side, 96], [-18 * side, 96]], thick: 18, thickEnd: 12, bottom: 3, top: 30 }],
    motion: {
      is: 'hinge',
      at: [-80 * side, 96, 0],
      stops: [-25 * side, 25 * side],
      tipSpeed: { up: 7 },
    },
    bounce: { slow: 0.6, fast: 0.4 },
    grip: 0.4,
  });
  const bumper = (id, x, y) => ({
    id,
    shapes: [wall([[x, y]], 48)],
    bounce: 0.5,
    grip: 0.2,
    kick: 1.8,
  });
  return [
    { id: 'floor', shapes: [{ is: 'floor', outline: [[-210, 0], [250, 0], [250, 790], [-210, 790]], z: 0 }], bounce: 0.3, grip: 0.2 },
    {
      id: 'walls',
      shapes: [
        wall([[-91, 106], [-200, 180], [-200, 560]]),
        { is: 'arc', at: [20, 560], radius: 220, start: 0, sweep: 180, thick: 10, top: 40 },
        wall([[-75, 760], [-55, 715]]),
        wall([[240, 560], [240, 60], [200, 60], [200, 500]]),
        wall([[200, 180], [91, 106]]),
      ],
      bounce: 0.5,
      grip: 0.2,
    },
    {
      id: 'gate',
      shapes: [wall([[200, 500], [240, 550]], 4)],
      bounce: 0.3,
      grip: 0.2,
      decide: ({ away }) => (away[1] < 0 ? 'pass' : 'bounce'),
    },
    bumper('bumper 1', -80, 560),
    bumper('bumper 2', 80, 560),
    bumper('bumper 3', 0, 450),
    flipper('left', 1),
    flipper('right', -1),
    { id: 'drain', shapes: [wall([[-200, 15], [190, 15]], 20)], sensor: true },
  ];
}

export function buildAimTargetSolids() {
  const wall = (path, thick = 10) => ({ is: 'wall', path, thick, top: 40 });
  const floor = { is: 'floor', outline: [[-250, 0], [250, 0], [250, 800], [-250, 800]], z: 0 };
  return [
    { id: 'floor', shapes: [floor], bounce: 0.3, grip: 0.2 },
    { id: 'walls', shapes: [wall([[-250, 0], [-250, 800], [250, 800], [250, 0]])], bounce: 0.5, grip: 0.2 },
    { id: 'lane', shapes: [wall([[-240, 230], [-108, 118]])], bounce: 0.3, grip: 0.2 },
    { id: 'target', shapes: [wall([[-20, 640], [20, 640]])], bounce: 0.3, grip: 0.2 },
    {
      id: 'flipper',
      shapes: [{ is: 'wall', path: [[-100, 100], [-30, 100]], thick: 18, thickEnd: 12, bottom: 3, top: 30 }],
      motion: { is: 'hinge', at: [-100, 100, 0], stops: [-25, 25], tipSpeed: { up: 8 } },
      bounce: 0.5,
      grip: 0.4,
    },
  ];
}

function hashStateStream(h, world, score, ballsLeft, step) {
  const b = world.balls[0];
  if (b) {
    h.update(`${step}|${score}|${ballsLeft}|${b.x.toFixed(6)},${b.y.toFixed(6)},${b.z.toFixed(6)},${b.vx.toFixed(6)},${b.vy.toFixed(6)}\n`);
  }
}

export function replayTinyTable(seed, actions, maxSteps = 240 * 45) {
  const world = createWorld();
  world.gravity = slope(6.5);
  for (const solid of buildTinyTableSolids()) world.put(solid);

  const start = { at: [220, 80, 13.5] };
  const ball = world.add(start);
  const prng = makePrng(seed);
  const launch = () => world.push(ball, [0, 1.78 + prng() * 0.4, 0]);

  let score = 0;
  let ballsLeft = 3;
  let bumperHits = 0;
  let maxStep = 0;
  let actionIdx = 0;
  const h = crypto.createHash('sha256');
  const sorted = [...actions].sort((a, b) => a.step - b.step || a.id.localeCompare(b.id));

  launch();
  for (let step = 0; step < maxSteps && ballsLeft > 0; step++) {
    while (actionIdx < sorted.length && sorted[actionIdx].step === step) {
      const a = sorted[actionIdx++];
      world.power(a.id, Boolean(a.on));
    }
    world.step();
    maxStep = step + 1;
    for (const { solid } of world.hits) {
      if (solid.startsWith('bumper')) {
        score += 100;
        bumperHits++;
      }
    }
    for (const { what, solid } of world.crossings) {
      if (what === 'enter' && solid === 'drain') {
        ballsLeft--;
        world.place(ball, start);
        world.power('left', false);
        world.power('right', false);
        if (ballsLeft > 0) launch();
      }
    }
    if (step % 60 === 0 || ballsLeft === 0) hashStateStream(h, world, score, ballsLeft, step);
  }
  const b = world.balls[0];
  h.update(`FINAL|${score}|${bumperHits}|${ballsLeft}|${maxStep}|${b ? b.x.toFixed(6) : 0},${b ? b.y.toFixed(6) : 0}`);
  return {
    score,
    bumper_hits: bumperHits,
    balls_left: ballsLeft,
    frames_or_moves: maxStep,
    solved: ballsLeft === 0 ? false : false,
    determinism_hash: 'sha256:' + h.digest('hex'),
  };
}

export function replayAimTarget(seed, actions, maxSteps = 240 * 3) {
  const world = createWorld();
  world.gravity = slope(6.5);
  for (const solid of buildAimTargetSolids()) world.put(solid);
  world.add({ at: [-200, 230, 13.5] });

  let hitStep = -1;
  let maxStep = 0;
  let actionIdx = 0;
  const h = crypto.createHash('sha256');
  const sorted = [...actions].sort((a, b) => a.step - b.step);

  for (let step = 0; step < maxSteps; step++) {
    while (actionIdx < sorted.length && sorted[actionIdx].step === step) {
      const a = sorted[actionIdx++];
      world.power('flipper', Boolean(a.on));
    }
    world.step();
    maxStep = step + 1;
    if (world.hits.some(({ solid }) => solid === 'target')) {
      hitStep = step + 1;
      hashStateStream(h, world, 1, 1, step);
      break;
    }
    if (step % 30 === 0) hashStateStream(h, world, 0, 1, step);
  }
  const b = world.balls[0];
  h.update(`FINAL|${hitStep}|${maxStep}|${b ? b.x.toFixed(6) : 0},${b ? b.y.toFixed(6) : 0}`);
  return {
    hit: hitStep > 0,
    hit_step: hitStep,
    frames_or_moves: hitStep > 0 ? hitStep : maxSteps,
    score: hitStep > 0 ? hitStep : maxSteps,
    determinism_hash: 'sha256:' + h.digest('hex'),
  };
}
