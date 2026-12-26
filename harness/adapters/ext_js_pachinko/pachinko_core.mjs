// Core Pachinko board, gates, economy, and launcher logic adapted directly from
// cschweda/metaincognita-pachinko (commit 6591807ff4d067f4a8bde82ad74629222f8ed08a, MIT).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHeadlessScene, STEP_MS } from './physics_shim.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_LAYOUT = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'upstream', 'default.json'), 'utf8'),
);

// Upstream constants (src/utils/constants.ts)
export const CATEGORY_BALL   = 0x0001;
export const CATEGORY_PIN    = 0x0002;
export const CATEGORY_WALL   = 0x0004;
export const CATEGORY_GATE   = 0x0008;
export const CATEGORY_SENSOR = 0x0010;

export const PIN_RADIUS = 2;
export const BALL_RADIUS = 5;
export const MAX_BALLS = 30;
export const DEAD_ZONE_THRESHOLD = 0.20;
export const MIN_LAUNCH_VELOCITY = 0;
export const MAX_LAUNCH_VELOCITY = 12;
export const EXIT_ZONE_Y = 990;

// Upstream economy/gate payouts
export const NORMAL_SPIN_PAYOUT = 3;      // StartChakker
export const PAYOUT_BALLS_PER_ENTRY = 15; // PayoutGate (when open)
export const TULIP_PAYOUT = 1;            // TulipGate toggle-to-open
export const MINOR_POCKET_PAYOUT = 3;     // SidePocket minor

// BallPool safety net constants
const MAX_BALL_LIFETIME_MS = 30000;
const STUCK_SPEED_THRESHOLD = 0.15;
const STUCK_CHECK_INTERVAL_MS = 2000;
const NUDGE_FORCE = 0.0005;

// Upstream DEFAULT_TUNING (src/types/physics.ts)
export const DEFAULT_TUNING = {
  gravityY: 0.7,
  ballRestitution: 0.45,
  ballFriction: 0.01,
  ballFrictionAir: 0.002,
  ballDensity: 0.004,
  pinRestitution: 0.6,
  launchInterval: 1000,
  ballToBallCollisions: true,
};

function createLocalBridge() {
  const listeners = new Map();
  return {
    on(type, fn) {
      let set = listeners.get(type);
      if (!set) { set = new Set(); listeners.set(type, set); }
      set.add(fn);
    },
    emit(ev) {
      const set = listeners.get(ev.type);
      if (!set) return;
      for (const fn of set) fn(ev.data);
    },
  };
}

function onBallEnter(scene, label, isActive, capture, onCaptured) {
  scene.matter.world.on('collisionstart', (event) => {
    for (const { bodyA, bodyB } of event.pairs) {
      const ball = bodyA.label === 'ball' ? bodyA : bodyB;
      const sensor = ball === bodyA ? bodyB : bodyA;
      if (ball.label !== 'ball' || sensor.label !== label) continue;
      if (isActive() && capture(ball)) onCaptured();
    }
  });
}

class TulipGate {
  constructor(scene, x, y, capture, onToggle) {
    this.isOpen = false;
    this.x = x;
    this.y = y;
    this.onToggle = onToggle;
    this.linkedTulip = null;
    this.addSensor(scene, 'closed', 4, capture);
    this.addSensor(scene, 'open', 18, capture);
  }
  addSensor(scene, state, width, capture) {
    const label = `tulip_${state}_${this.x}_${this.y}`;
    scene.matter.add.rectangle(this.x, this.y, width, 14, {
      isStatic: true,
      isSensor: true,
      collisionFilter: { category: CATEGORY_SENSOR, mask: CATEGORY_BALL },
      label,
    });
    onBallEnter(scene, label, () => this.isOpen === (state === 'open'), capture, () => {
      this.forceToggle();
      this.linkedTulip?.forceToggle();
    });
  }
  setLinkedTulip(tulip) { this.linkedTulip = tulip; }
  forceToggle() {
    this.isOpen = !this.isOpen;
    this.onToggle(this.isOpen);
  }
}

export function buildPinField(scene, layout, tuning, spacingX = 28, spacingY = 30) {
  const walls = [];
  for (const wall of layout.walls) {
    const cx = (wall.x1 + wall.x2) / 2;
    const cy = (wall.y1 + wall.y2) / 2;
    const dx = wall.x2 - wall.x1;
    const dy = wall.y2 - wall.y1;
    const length = Math.sqrt(dx * dx + dy * dy);
    const angle = Math.atan2(dy, dx);
    const thickness = wall.thickness ?? 4;
    walls.push(scene.matter.add.rectangle(cx, cy, length, thickness, {
      isStatic: true,
      angle,
      restitution: 0.3,
      friction: 0.05,
      collisionFilter: { category: CATEGORY_WALL, mask: CATEGORY_BALL },
      label: 'wall',
    }));
  }

  const pins = [];
  const startX = 50;
  const endX = 715;
  const startY = 55;
  const endY = 950;
  const lcd = layout.lcdDisplay;
  const chakker = layout.startChakker;
  const launchRailLeft = 715;

  let rowIndex = 0;
  for (let y = startY; y < endY; y += spacingY) {
    const offset = (rowIndex % 2 === 1) ? spacingX / 2 : 0;
    for (let x = startX + offset; x < endX; x += spacingX) {
      if (x > launchRailLeft) continue;
      if (lcd && x > lcd.x - 20 && x < lcd.x + lcd.width + 20 &&
          y > lcd.y - 20 && y < lcd.y + lcd.height + 20) continue;
      if (chakker && x > chakker.x - 30 && x < chakker.x + chakker.width + 30 &&
          y > chakker.y - 15 && y < chakker.y + chakker.height + 15) continue;
      if (y > 700) {
        const funnelFactor = (y - 700) / 300;
        const innerLeft = startX + funnelFactor * 60;
        const innerRight = endX - funnelFactor * 60;
        if (x < innerLeft || x > innerRight) continue;
      }
      pins.push(scene.matter.add.circle(x, y, PIN_RADIUS, {
        isStatic: true,
        restitution: tuning.pinRestitution,
        friction: 0,
        collisionFilter: { category: CATEGORY_PIN, mask: CATEGORY_BALL },
        label: 'pin',
      }));
    }
    rowIndex++;
  }
  return { pinCount: pins.length, wallCount: walls.length };
}

/**
 * Run a complete deterministic Pachinko episode using a sequence of dial powers.
 * `actions`: array of dial power values in [0.20, 1.00] (numbers or numeric strings),
 * one per ball launched.
 */
export function runEpisode(scenario, actions) {
  const tuning = { ...DEFAULT_TUNING, ...(scenario.tuning ?? {}) };
  const spacingX = scenario.spacingX ?? 28;
  const spacingY = scenario.spacingY ?? 30;
  const ballCount = scenario.ballCount;
  const gateOpen = Boolean(scenario.gateOpen);
  const seed = scenario.seed;

  const headless = createHeadlessScene(seed);
  const { scene, step, random } = headless;
  scene.matter.world.setGravity(0, tuning.gravityY);

  const bridge = createLocalBridge();
  const { pinCount } = buildPinField(scene, DEFAULT_LAYOUT, tuning, spacingX, spacingY);

  const stats = {
    ballsLaunched: 0,
    ballsWon: 0,
    chakkerHits: 0,
    payoutGateHits: 0,
    tulipTogglesOpen: 0,
    minorPocketHits: 0,
    deadPocketHits: 0,
    drained: 0,
    captured: 0,
    rescued: 0,
    eventTrace: [], // concise deterministic trace of capture/exit events for state hashing
  };

  let clock = 0;
  const pool = [];
  const maskBase = CATEGORY_PIN | CATEGORY_WALL | CATEGORY_GATE | CATEGORY_SENSOR;
  const ballMask = tuning.ballToBallCollisions ? (maskBase | CATEGORY_BALL) : maskBase;

  for (let i = 0; i < MAX_BALLS; i++) {
    const body = scene.matter.add.circle(-100, -100, BALL_RADIUS, {
      collisionFilter: { category: CATEGORY_BALL, mask: ballMask },
      label: 'ball',
    });
    scene.matter.body.setStatic(body, true);
    pool.push({ body, active: false, captured: false, spawnTime: 0, lastMovingTime: 0, ballIdx: -1 });
  }

  const capture = (ball) => {
    const slot = pool.find(b => b.body === ball);
    if (!slot || !slot.active || slot.captured) return false;
    slot.captured = true;
    return true;
  };

  // StartChakker (+3 balls)
  const c = DEFAULT_LAYOUT.startChakker;
  scene.matter.add.rectangle(c.x + c.width / 2, c.y + c.height / 2, c.width, c.height, {
    isStatic: true, isSensor: true,
    collisionFilter: { category: CATEGORY_SENSOR, mask: CATEGORY_BALL },
    label: 'startChakker',
  });
  onBallEnter(scene, 'startChakker', () => true, capture, () => {
    stats.ballsWon += NORMAL_SPIN_PAYOUT;
    stats.chakkerHits++;
    stats.eventTrace.push(`C@${Math.round(clock)}`);
  });

  // PayoutGate (+15 balls when open)
  scene.matter.add.rectangle(300 + 80, 940 + 10, 160, 20, {
    isStatic: true, isSensor: true,
    collisionFilter: { category: CATEGORY_SENSOR, mask: CATEGORY_BALL },
    label: 'payoutGateSensor',
  });
  onBallEnter(scene, 'payoutGateSensor', () => gateOpen, capture, () => {
    stats.ballsWon += PAYOUT_BALLS_PER_ENTRY;
    stats.payoutGateHits++;
    stats.eventTrace.push(`P@${Math.round(clock)}`);
  });

  // Linked TulipGates (+1 ball per tulip toggling open)
  const onToggle = (isOpen) => {
    if (isOpen) {
      stats.ballsWon += TULIP_PAYOUT;
      stats.tulipTogglesOpen++;
      stats.eventTrace.push(`T@${Math.round(clock)}`);
    }
  };
  const upperLeft = new TulipGate(scene, 320, 610, capture, onToggle);
  const upperRight = new TulipGate(scene, 450, 610, capture, onToggle);
  const lowerLeft = new TulipGate(scene, 250, 700, capture, onToggle);
  const lowerRight = new TulipGate(scene, 510, 700, capture, onToggle);
  upperLeft.setLinkedTulip(lowerLeft);
  upperRight.setLinkedTulip(lowerRight);

  // SidePockets (minor +3, dead +0)
  for (const x of [120, 626]) {
    const label = `sidePocket_minor_${x}_755`;
    scene.matter.add.rectangle(x + 7, 755 + 10, 14, 20, {
      isStatic: true, isSensor: true,
      collisionFilter: { category: CATEGORY_SENSOR, mask: CATEGORY_BALL },
      label,
    });
    onBallEnter(scene, label, () => true, capture, () => {
      stats.ballsWon += MINOR_POCKET_PAYOUT;
      stats.minorPocketHits++;
      stats.eventTrace.push(`M@${Math.round(clock)}`);
    });
  }
  for (const x of [32, 708]) {
    for (const y of [650, 750, 850]) {
      const label = `sidePocket_dead_${x}_${y}`;
      scene.matter.add.rectangle(x + 10, y + 15, 20, 30, {
        isStatic: true, isSensor: true,
        collisionFilter: { category: CATEGORY_SENSOR, mask: CATEGORY_BALL },
        label,
      });
      onBallEnter(scene, label, () => true, capture, () => {
        stats.deadPocketHits++;
        stats.eventTrace.push(`D@${Math.round(clock)}`);
      });
    }
  }

  function despawn(slot, reason) {
    slot.active = false;
    scene.matter.body.setStatic(slot.body, true);
    scene.matter.body.setPosition(slot.body, { x: -100, y: -100 });
    scene.matter.body.setVelocity(slot.body, { x: 0, y: 0 });
    stats[reason]++;
  }

  function fireBall(powerVal) {
    const power = Math.max(0, Math.min(1, Number(powerVal)));
    if (power <= DEAD_ZONE_THRESHOLD) return false;
    const slot = pool.find(b => !b.active);
    if (!slot) return false;

    const speed = MIN_LAUNCH_VELOCITY + power * (MAX_LAUNCH_VELOCITY - MIN_LAUNCH_VELOCITY);
    const powerRange = Math.max(0, power - DEAD_ZONE_THRESHOLD) / (1 - DEAD_ZONE_THRESHOLD);
    const spawnXBase = 680 - powerRange * 620;

    // Exact upstream LauncherDial jitter (now 100% seeded via `random`)
    const jitterX = (random() - 0.5) * 10;
    const jitterY = (random() - 0.5) * 6;
    const spawnX = spawnXBase + jitterX;
    const spawnY = 20 + jitterY;

    const speedJitter = 1 + (random() - 0.5) * 0.06;
    const angleJitter = (random() - 0.5) * 0.12;
    const vx = (random() - 0.5) * 2 + angleJitter * speed * 0.3;
    const vy = speed * 0.2 * speedJitter;

    slot.active = true;
    slot.captured = false;
    slot.spawnTime = clock;
    slot.lastMovingTime = clock;
    slot.ballIdx = stats.ballsLaunched;
    scene.matter.body.setStatic(slot.body, false);
    slot.body.restitution = tuning.ballRestitution;
    slot.body.friction = tuning.ballFriction;
    slot.body.frictionAir = tuning.ballFrictionAir;
    scene.matter.body.setDensity(slot.body, tuning.ballDensity);
    slot.body.collisionFilter.mask = ballMask;
    scene.matter.body.setPosition(slot.body, { x: spawnX, y: spawnY });
    scene.matter.body.setVelocity(slot.body, { x: vx, y: vy });
    scene.matter.body.setAngularVelocity(slot.body, 0);

    stats.ballsLaunched++;
    bridge.emit({ type: 'ball:launched' });
    return true;
  }

  let ticks = 0;
  let lastFireTime = -tuning.launchInterval - 1;
  const maxTicks = Math.max(6000, Math.ceil((ballCount * (tuning.launchInterval + 1000) + 35000) / STEP_MS));

  while (ticks < maxTicks) {
    const activeCount = pool.reduce((n, b) => n + (b.active ? 1 : 0), 0);
    if (stats.ballsLaunched >= ballCount && activeCount === 0) break;

    if (stats.ballsLaunched < ballCount && (clock - lastFireTime) > tuning.launchInterval) {
      const p = actions[stats.ballsLaunched] ?? actions[actions.length - 1] ?? 0.55;
      if (fireBall(p)) {
        lastFireTime = clock;
      }
    }

    const deltaMs = step();
    ticks++;
    clock += deltaMs;

    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      if (!slot.active) continue;
      if (slot.captured) { despawn(slot, 'captured'); continue; }
      if (slot.body.position.y > EXIT_ZONE_Y) { despawn(slot, 'drained'); continue; }
      if (slot.body.position.x < -50 || slot.body.position.x > 850) { despawn(slot, 'rescued'); continue; }

      const vx = slot.body.velocity.x;
      const vy = slot.body.velocity.y;
      const speed = Math.sqrt(vx * vx + vy * vy);
      if (speed > STUCK_SPEED_THRESHOLD) {
        slot.lastMovingTime = clock;
      } else if (clock - slot.lastMovingTime > STUCK_CHECK_INTERVAL_MS) {
        const nudgeX = (random() - 0.5) * NUDGE_FORCE * 2;
        const nudgeY = NUDGE_FORCE + random() * NUDGE_FORCE;
        scene.matter.body.applyForce(slot.body, slot.body.position, { x: nudgeX, y: nudgeY });
        slot.lastMovingTime = clock;
      }

      if (clock - slot.spawnTime > MAX_BALL_LIFETIME_MS) {
        despawn(slot, 'rescued');
      }
    }
  }

  return {
    pinCount,
    ticks,
    finalScore: stats.ballsWon,
    solved: stats.ballsWon >= scenario.targetScore,
    ballsLaunched: stats.ballsLaunched,
    returnPerBall: Number((stats.ballsWon / Math.max(1, stats.ballsLaunched)).toFixed(4)),
    chakkerHits: stats.chakkerHits,
    payoutGateHits: stats.payoutGateHits,
    tulipTogglesOpen: stats.tulipTogglesOpen,
    minorPocketHits: stats.minorPocketHits,
    deadPocketHits: stats.deadPocketHits,
    drained: stats.drained,
    captured: stats.captured,
    rescued: stats.rescued,
    eventTrace: stats.eventTrace,
  };
}
