// ../open-tas-ext-batch32/Horsti95_Flappy-Remix/src/game/config.ts
var DEFAULT_CONFIG = {
  worldWidth: 360,
  worldHeight: 640,
  tickHz: 60,
  gravity: 1500,
  flapImpulse: 420,
  scrollSpeed: 140,
  birdX: 96,
  birdStartY: 280,
  birdRadius: 14,
  pipeWidth: 56,
  pipeSpacing: 200,
  pipeGapBase: 170,
  pipeGapMin: 100,
  pipeMargin: 56,
  speedScale: 1.04,
  gapShrinkPerStep: 4,
  difficultyStep: 20,
  // Level 20 = score 400: speed tops out at ~2.19× (≈307 world px/s,
  // ~5 px/tick — far from tunneling); the gap floor (100) is already
  // reached at level 17.5, so gaps are unaffected by the cap.
  maxDifficultyLevel: 20
};

// ../open-tas-ext-batch32/Horsti95_Flappy-Remix/src/game/rng.ts
var Rng = class {
  state;
  constructor(seed) {
    this.state = seed | 0;
  }
  next() {
    let a = this.state + 1831565813 | 0;
    this.state = a;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t = t ^ t + Math.imul(t ^ t >>> 7, t | 61) | 0;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  nextInt(min, maxExclusive) {
    return min + Math.floor(this.next() * (maxExclusive - min));
  }
  nextFloat(min, max) {
    return min + this.next() * (max - min);
  }
  getState() {
    return this.state;
  }
};
function hashStringToSeed(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ../open-tas-ext-batch32/Horsti95_Flappy-Remix/src/game/sim.ts
var Sim = class {
  cfg;
  seed;
  rng;
  tick = 0;
  birdY;
  birdVY = 0;
  pipes = [];
  nextPipeId = 0;
  inputs = [];
  inputIdx = 0;
  score = 0;
  alive = true;
  dieTick = -1;
  /** How the run ended: which surface killed the bird (null while alive). */
  deathCause = null;
  /** Practice/training: never die. Bird clamps inside the world and passes
   *  through pipes. Off for all scored modes, so determinism is untouched. */
  noFail = false;
  startGrace = true;
  prevBirdY;
  prevPipeXs = /* @__PURE__ */ new Map();
  /** World-Y centre of the most recently passed pipe's gap. Cosmetic only
   *  (drives the pitch of the gate-pass sound); never read by the sim, so it
   *  doesn't touch determinism. */
  lastPassedGapCenter;
  constructor(seed, cfg, noFail = false) {
    this.seed = seed >>> 0;
    this.cfg = cfg;
    this.noFail = noFail;
    this.rng = new Rng(this.seed);
    this.birdY = cfg.birdStartY;
    this.prevBirdY = cfg.birdStartY;
    this.lastPassedGapCenter = cfg.worldHeight / 2;
    this.spawnInitialPipes();
  }
  queueInputs(inputs) {
    for (const ev of inputs) {
      if (ev.action === "flap") this.inputs.push({ tick: ev.tick, action: ev.action });
    }
    this.inputs.sort((a, b) => a.tick - b.tick);
  }
  queueInput(ev) {
    this.inputs.push({ tick: ev.tick, action: ev.action });
  }
  snapshot() {
    return {
      birdY: this.birdY,
      birdVY: this.birdVY,
      pipes: this.pipes.map((p) => ({ ...p })),
      score: this.score,
      alive: this.alive
    };
  }
  step() {
    if (!this.alive) return;
    const dt = 1 / this.cfg.tickHz;
    this.prevBirdY = this.birdY;
    this.prevPipeXs.clear();
    for (const p of this.pipes) this.prevPipeXs.set(p.id, p.x);
    while (this.inputIdx < this.inputs.length && this.inputs[this.inputIdx].tick <= this.tick) {
      const ev = this.inputs[this.inputIdx++];
      if (ev.action === "flap") {
        this.birdVY = -this.cfg.flapImpulse;
        this.startGrace = false;
      }
    }
    if (this.startGrace) {
      this.birdVY = 0;
    } else {
      this.birdVY += this.cfg.gravity * dt;
      this.birdY += this.birdVY * dt;
    }
    const speed = this.currentScrollSpeed();
    for (const p of this.pipes) p.x -= speed * dt;
    const OFFSCREEN_MARGIN = this.cfg.worldWidth * 2;
    while (this.pipes.length > 0 && this.pipes[0].x + this.cfg.pipeWidth < -OFFSCREEN_MARGIN) {
      this.pipes.shift();
    }
    const lastPipe = this.pipes[this.pipes.length - 1];
    if (!lastPipe || lastPipe.x < this.cfg.worldWidth - this.cfg.pipeSpacing) {
      this.spawnPipe(lastPipe ? lastPipe.x + this.cfg.pipeSpacing : this.cfg.worldWidth);
    }
    for (const p of this.pipes) {
      if (!p.passed && p.x + this.cfg.pipeWidth < this.cfg.birdX) {
        p.passed = true;
        this.score++;
        this.lastPassedGapCenter = p.gapY + p.gapH / 2;
      }
    }
    this.checkCollisions();
    this.tick++;
  }
  currentScrollSpeed() {
    const level = Math.min(
      Math.floor(this.score / this.cfg.difficultyStep),
      this.cfg.maxDifficultyLevel
    );
    return this.cfg.scrollSpeed * Math.pow(this.cfg.speedScale, level);
  }
  currentGapH() {
    const level = Math.min(
      Math.floor(this.score / this.cfg.difficultyStep),
      this.cfg.maxDifficultyLevel
    );
    return Math.max(this.cfg.pipeGapMin, this.cfg.pipeGapBase - level * this.cfg.gapShrinkPerStep);
  }
  spawnInitialPipes() {
    const startX = this.cfg.worldWidth + this.cfg.pipeWidth;
    const count = Math.ceil(this.cfg.worldWidth / this.cfg.pipeSpacing) + 1;
    for (let i = 0; i < count; i++) this.spawnPipe(startX + i * this.cfg.pipeSpacing);
  }
  spawnPipe(x) {
    const gapH = this.currentGapH();
    const minY = this.cfg.pipeMargin;
    const maxY = this.cfg.worldHeight - this.cfg.pipeMargin - gapH;
    const gapY = this.rng.nextFloat(minY, maxY);
    this.pipes.push({ id: this.nextPipeId++, x, gapY, gapH, passed: false });
  }
  checkCollisions() {
    const r = this.cfg.birdRadius;
    if (this.noFail) {
      if (this.birdY - r < 0) {
        this.birdY = r;
        if (this.birdVY < 0) this.birdVY = 0;
      } else if (this.birdY + r > this.cfg.worldHeight) {
        this.birdY = this.cfg.worldHeight - r;
        if (this.birdVY > 0) this.birdVY = 0;
      }
      return;
    }
    if (this.birdY - r < 0) {
      this.kill("ceiling");
      return;
    }
    if (this.birdY + r > this.cfg.worldHeight) {
      this.kill("floor");
      return;
    }
    const bx = this.cfg.birdX;
    const by = this.birdY;
    for (const p of this.pipes) {
      if (p.x + this.cfg.pipeWidth < bx - r) continue;
      if (p.x > bx + r) break;
      if (this.circleRect(bx, by, r, p.x, 0, this.cfg.pipeWidth, p.gapY)) {
        this.kill("pillar");
        return;
      }
      const bottomY = p.gapY + p.gapH;
      if (this.circleRect(bx, by, r, p.x, bottomY, this.cfg.pipeWidth, this.cfg.worldHeight - bottomY)) {
        this.kill("pillar");
        return;
      }
    }
  }
  circleRect(cx, cy, cr, rx, ry, rw, rh) {
    const nx = Math.max(rx, Math.min(cx, rx + rw));
    const ny = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - nx;
    const dy = cy - ny;
    return dx * dx + dy * dy < cr * cr;
  }
  kill(cause) {
    this.alive = false;
    this.dieTick = this.tick;
    this.deathCause = cause;
  }
};

// ../open-tas-ext-batch32/Horsti95_Flappy-Remix/src/game/replay.ts
function replayRun(seed, inputs, cfg, maxTicks = 60 * 60 * 5) {
  const sim = new Sim(seed, cfg);
  sim.queueInputs(inputs);
  while (sim.alive && sim.tick < maxTicks) {
    sim.step();
  }
  return { score: sim.score, alive: sim.alive, ticks: sim.tick, dieTick: sim.dieTick };
}
function validateInputCadence(inputs, tickHz, minMsBetween = 50, maxBurst = 8) {
  if (inputs.length < 2) return true;
  const minTicks = Math.ceil(minMsBetween / 1e3 * tickHz);
  const ticks = inputs.filter((e) => e.action === "flap").map((e) => e.tick).sort((a, b) => a - b);
  if (ticks.length < 2) return true;
  const span = ticks[ticks.length - 1] - ticks[0];
  if (span / (ticks.length - 1) < minTicks) return false;
  const win = Math.min(maxBurst, ticks.length);
  for (let i = 0; i + win - 1 < ticks.length; i++) {
    const windowSpan = ticks[i + win - 1] - ticks[i];
    if (windowSpan < minTicks * (win - 1)) return false;
  }
  return true;
}
export {
  DEFAULT_CONFIG,
  Rng,
  Sim,
  hashStringToSeed,
  replayRun,
  validateInputCadence
};
