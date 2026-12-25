import crypto from "node:crypto";
import * as iio from "./core/iio.js";

export const ADAPTER_ID = "ext_js_iioengine";
export const UPSTREAM_REPO = "https://github.com/sbiermanlytle/iioengine";
export const COMMIT_SHA = "f63fac4d64641961207bfde17f6c93c9a3755c8c";
export const LICENSE = "MIT";

export const TICK_HZ = 60;
export const DT = 1 / TICK_HZ;

export function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================
// 1. PLATFORMER (exact mirror of demos/platformer/demo.ts)
// ============================================================
export const PLATFORMER_MAX_TICKS = 1800; // 30s at 60 Hz
export const PLATFORMER_LEVEL = [
  "................................................................................",
  "................................................................................",
  "................................................................................",
  "................................................................................",
  ".........................ooo....................................................",
  "...............o........=====...............o.o.o...............................",
  "..............===.........................=========.....o.o...............F.....",
  ".......o..............o.o..............................=====..........##########",
  "......===............=====...........o.....o........................############",
  ".....................................==....==.......o.............##############",
  ".@...............................==...................==........################",
  "#############....###########..#########..........############.##################",
  "#############....###########..#########..........############.##################",
];
export const PLATFORMER_WIDTH = PLATFORMER_LEVEL[0].length;
export const PLATFORMER_HEIGHT = PLATFORMER_LEVEL.length;

function platCell(col, row) {
  return [col + 0.5, PLATFORMER_HEIGHT - 1 - row + 0.5];
}
function platFind(ch) {
  const row = PLATFORMER_LEVEL.findIndex((r) => r.includes(ch));
  return platCell(PLATFORMER_LEVEL[row].indexOf(ch), row);
}

export function createPlatformerSim() {
  const scene = new iio.Scene();
  const rows = PLATFORMER_LEVEL.map((row, r) =>
    [...row]
      .map((ch) => (ch === "#" ? (PLATFORMER_LEVEL[r - 1]?.[0] !== undefined && ch === "#" ? "#" : "#") : ch === "=" ? "=" : "."))
      .join("")
  );
  scene.add(
    iio.tilemap({
      rows,
      yUp: true,
      tiles: {
        "#": { solid: true },
        "=": { solid: true },
      },
    })
  );

  const goalPos = platFind("F");
  scene.add({ pos: [goalPos[0], goalPos[1] + 1], collider: { box: [1, 3] }, tags: ["goal"] });

  let totalCoins = 0;
  PLATFORMER_LEVEL.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      if (ch !== "o") return;
      totalCoins++;
      scene.add({ pos: platCell(c, r), collider: { circle: 0.25 }, tags: ["coin"] });
    });
  });

  const home = platFind("@");
  let currentAction = 0;
  let coins = 0;
  let finished = false;
  let falls = 0;
  let ticks = 0;
  let maxX = home[0];

  const run = iio.platformer({
    speed: 7,
    jump: 3.6,
    gravity: 32,
    controls: () => ({
      move: finished ? 0 : ((currentAction & 2) ? 1 : 0) - ((currentAction & 1) ? 1 : 0),
      jump: !finished && Boolean(currentAction & 4),
    }),
  });

  const player = scene.add({
    pos: home,
    collider: { box: [0.7, 0.9] },
    tags: ["player"],
    behaviors: [run],
  });

  scene.collide("player", "solid", undefined, { response: "block", ground: { up: [0, 1] } });
  scene.collide("player", "coin", (_p, coin) => {
    coin.untag("coin");
    coin.collider = null;
    coins++;
  });
  scene.collide("player", "goal", () => {
    if (!finished) finished = true;
  });

  return {
    get state() {
      return {
        x: player.pos.x,
        y: player.pos.y,
        vx: player.vel.x,
        vy: player.vel.y,
        grounded: run.grounded,
        coins,
        totalCoins,
        finished,
        falls,
        ticks,
        maxX,
        time: scene.time,
      };
    },
    step(actionMask) {
      currentAction = actionMask & 7;
      scene.step(DT);
      ticks++;
      if (player.pos.y < -3) {
        falls++;
        player.pos.set(...home);
        player.vel.set(0, 0);
      }
      if (player.pos.x > maxX) maxX = player.pos.x;
      return finished;
    },
    result() {
      const score = finished
        ? coins * 1000 + Math.max(0, PLATFORMER_MAX_TICKS - ticks)
        : coins * 1000 + Math.round(maxX * 10);
      return {
        solved: finished,
        end_reason: finished ? "goal_reached" : "max_ticks",
        score,
        coins,
        total_coins: totalCoins,
        deaths: falls,
        ticks,
        final_x: Number(player.pos.x.toFixed(4)),
        final_y: Number(player.pos.y.toFixed(4)),
        max_x: Number(maxX.toFixed(4)),
        rng_used: false,
      };
    },
  };
}

export function replayPlatformer(seed, actions) {
  const sim = createPlatformerSim();
  for (let i = 0; i < actions.length && i < PLATFORMER_MAX_TICKS; i++) {
    if (sim.step(actions[i])) break;
  }
  const res = sim.result();
  const actionsJson = JSON.stringify(actions);
  const actionsSha = sha256(actionsJson);
  const stateStr = JSON.stringify({
    game: "platformer",
    seed,
    score: res.score,
    solved: res.solved,
    coins: res.coins,
    deaths: res.deaths,
    ticks: res.ticks,
    final_x: res.final_x,
    final_y: res.final_y,
    actions_sha256: actionsSha,
  });
  return { ...res, actions_sha256: actionsSha, determinism_hash: sha256(stateStr) };
}

// ============================================================
// 2. RACER (exact mirror of demos/racer/demo.ts)
// ============================================================
export const RACER_MAX_TICKS = 9000; // 150s at 60 Hz
export const RACER_LAPS = 3;
export const RACER_TRAFFIC = [
  { lane: -1, y: 120, speed: 34 },
  { lane: 0, y: 260, speed: 40 },
  { lane: 1, y: 420, speed: 30 },
  { lane: 0, y: 700, speed: 44 },
  { lane: -1, y: 1000, speed: 38 },
  { lane: 1, y: 1500, speed: 32 },
];

export function createRacerRoad() {
  return iio.road({
    track: [
      { length: 200 },
      { length: 300, curve: 0.006, hill: 20 },
      { length: 150 },
      { length: 250, curve: -0.01, hill: -10 },
      { length: 200, hill: 15 },
      { length: 300, curve: 0.004 },
      { length: 200, curve: -0.008, hill: -25 },
      { length: 300 },
      { length: 200, curve: 0.012 },
      { length: 200 },
    ],
    halfWidth: 6,
    height: 2.6,
    behind: 7,
    drawDistance: 280,
  });
}

export function createRacerSim() {
  const projection = createRacerRoad();
  const LENGTH = projection.length;
  const W = projection.halfWidth;
  const scene = new iio.Scene();

  const traffic = RACER_TRAFFIC.map((t) =>
    scene.add({
      pos: [(t.lane * 2 * W) / 3, t.y],
      collider: { box: [2, 3.5] },
      tags: ["traffic"],
      behaviors: [iio.velocity([0, t.speed])],
    })
  );

  let currentAction = 0;
  let finished = false;
  let lap = 1;
  let lapTime = 0;
  let totalTime = 0;
  let bestLap = Infinity;
  let ticks = 0;
  let offRoadTicks = 0;
  let collisions = 0;
  let prevCollided = false;

  const drive = iio.carHandling({
    road: projection,
    maxSpeed: 70,
    accel: 22,
    controls: () => ({
      throttle: !finished && (currentAction & 1) ? 1 : 0,
      brake: finished || (currentAction & 2) ? 1 : 0,
      steer: finished ? 0 : ((currentAction & 8) ? 1 : 0) - ((currentAction & 4) ? 1 : 0),
    }),
  });

  const player = scene.add({
    pos: [0, 0],
    collider: { box: [2, 3.5] },
    tags: ["player"],
    behaviors: [drive],
  });

  let tickCollided = false;
  scene.collide(
    "player",
    "traffic",
    () => {
      tickCollided = true;
    },
    { response: "block" }
  );

  function wrap(e) {
    if (e.pos.y < LENGTH) return false;
    e.pos.y -= LENGTH;
    e.savePrev();
    return true;
  }

  return {
    projection,
    LENGTH,
    W,
    get state() {
      return {
        x: player.pos.x,
        y: player.pos.y,
        speed: drive.speed,
        offRoad: drive.offRoad,
        lap,
        lapTime,
        totalTime,
        bestLap,
        finished,
        ticks,
        offRoadTicks,
        collisions,
        traffic: traffic.map((t) => ({ x: t.pos.x, y: t.pos.y, vy: t.vel.y })),
      };
    },
    step(actionMask) {
      currentAction = actionMask & 15;
      tickCollided = false;
      scene.step(DT);
      ticks++;
      if (tickCollided && !prevCollided) collisions++;
      prevCollided = tickCollided;
      if (drive.offRoad && !finished) offRoadTicks++;
      for (const t of traffic) wrap(t);
      if (wrap(player) && !finished) {
        bestLap = Math.min(bestLap, lapTime);
        if (lap === RACER_LAPS) {
          finished = true;
        } else {
          lap++;
          lapTime = 0;
        }
      }
      if (!finished) {
        lapTime += DT;
        totalTime += DT;
      }
      return finished;
    },
    result() {
      const totalDist = finished ? LENGTH * RACER_LAPS : (lap - 1) * LENGTH + player.pos.y;
      const score = finished ? (RACER_MAX_TICKS - ticks) * 10 : Math.round(totalDist);
      return {
        solved: finished,
        end_reason: finished ? "finished_3laps" : "max_ticks",
        score,
        lap: finished ? RACER_LAPS : lap,
        race_time_sec: Number(totalTime.toFixed(4)),
        best_lap_sec: bestLap < Infinity ? Number(bestLap.toFixed(4)) : null,
        total_dist: Number(totalDist.toFixed(2)),
        ticks,
        off_road_ticks: offRoadTicks,
        collisions,
        deaths: 0,
        final_x: Number(player.pos.x.toFixed(4)),
        final_y: Number(player.pos.y.toFixed(4)),
        rng_used: false,
      };
    },
  };
}

export function replayRacer(seed, actions) {
  const sim = createRacerSim();
  for (let i = 0; i < actions.length && i < RACER_MAX_TICKS; i++) {
    if (sim.step(actions[i])) break;
  }
  const res = sim.result();
  const actionsJson = JSON.stringify(actions);
  const actionsSha = sha256(actionsJson);
  const stateStr = JSON.stringify({
    game: "racer",
    seed,
    score: res.score,
    solved: res.solved,
    race_time_sec: res.race_time_sec,
    best_lap_sec: res.best_lap_sec,
    ticks: res.ticks,
    off_road_ticks: res.off_road_ticks,
    collisions: res.collisions,
    final_x: res.final_x,
    final_y: res.final_y,
    actions_sha256: actionsSha,
  });
  return { ...res, actions_sha256: actionsSha, determinism_hash: sha256(stateStr) };
}

// ============================================================
// 3. SCROLL SHOOTER (exact mirror of demos/scrollshooter/demo.ts)
// ============================================================
export const SHOOTER_WIDTH = 1280;
export const SHOOTER_HEIGHT = 720;
export const SHOOTER_MAX_TICKS = 3600; // 60s at 60 Hz
const SMALL_METEORS = 20;
const BIG_METEORS = 10;
const BIG_HEALTH = 5;
const COOLDOWN = 0.35;
// Exact PNG dimensions from archived-v1/demos/scrollshooter/assets/images/
const SHIP_W = 99;
const SHIP_H = 75;
const METEOR_BIG_R = Math.min(136, 111) * 0.42; // 46.62
const METEOR_SMALL_R = Math.min(44, 42) * 0.42; // 17.64
const LASER_W = 9;
const LASER_H = 33;

export function createScrollShooterSim(seed) {
  const rng = mulberry32(seed);
  const random = (min, max) => min + rng() * (max - min);
  const scene = new iio.Scene({ cellSize: 64 });

  let score = 0;
  let wave = 1;
  let shotsFired = 0;
  let hits = 0;
  let bigDestroyed = 0;
  let smallDestroyed = 0;
  let cooldown = 0;
  let ticks = 0;
  let currentAction = 0;

  function wrapToTop(e) {
    if (e.pos.y < SHOOTER_HEIGHT + 100) return;
    e.pos.set(random(0, SHOOTER_WIDTH), -100);
    e.savePrev();
  }

  function spawnMeteor(isBig, pos, vxRange = [-180, 180], spinMax = 2.4) {
    const r = isBig ? METEOR_BIG_R : METEOR_SMALL_R;
    const e = scene.add({
      pos: pos ?? [random(0, SHOOTER_WIDTH), random(-100, SHOOTER_HEIGHT)],
      rotation: random(-Math.PI, Math.PI),
      tags: ["meteor"],
      collider: { circle: r },
      data: isBig ? { health: BIG_HEALTH } : {},
      onUpdate: wrapToTop,
    });
    e.vel.set(random(vxRange[0], vxRange[1]), random(240, 360));
    e.spin = random(-spinMax, spinMax);
    return e;
  }

  function addWave() {
    for (let i = 0; i < BIG_METEORS; i++) {
      spawnMeteor(true, [random(0, SHOOTER_WIDTH), random(-SHOOTER_HEIGHT, -100)]);
    }
    for (let i = 0; i < SMALL_METEORS; i++) {
      spawnMeteor(false, [random(0, SHOOTER_WIDTH), random(-SHOOTER_HEIGHT, -100)]);
    }
  }

  for (let i = 0; i < BIG_METEORS; i++) spawnMeteor(true);
  for (let i = 0; i < SMALL_METEORS; i++) spawnMeteor(false);

  function fireLaser(x, y) {
    scene.add({
      pos: [x, y],
      tags: ["laser"],
      collider: { box: [LASER_W, LASER_H] },
      behaviors: [
        iio.velocity([0, -1200]),
        iio.bounds({ min: [-100, -100], max: [SHOOTER_WIDTH + 100, SHOOTER_HEIGHT + 100] }),
      ],
    });
    shotsFired++;
  }

  const player = scene.add({
    pos: [SHOOTER_WIDTH / 2, SHOOTER_HEIGHT - 100],
    onUpdate(e, dt) {
      const halfW = SHIP_W / 2;
      const halfH = SHIP_H / 2;
      const right = Boolean(currentAction & 2) && e.pos.x + halfW < SHOOTER_WIDTH;
      const left = !right && Boolean(currentAction & 1) && e.pos.x - halfW > 0;
      e.vel.x = right ? 480 : left ? -480 : 0;
      const up = Boolean(currentAction & 4) && e.pos.y - halfH > 0;
      const down = !up && Boolean(currentAction & 8) && e.pos.y + halfH < SHOOTER_HEIGHT;
      e.vel.y = up ? -540 : down ? 300 : 0;

      const firing = Boolean(currentAction & 16);
      if (firing && cooldown <= 0) {
        fireLaser(e.pos.x - SHIP_W / 3, e.pos.y + 10);
        fireLaser(e.pos.x + SHIP_W / 3, e.pos.y + 10);
        cooldown = COOLDOWN;
      } else {
        cooldown -= firing ? dt : dt * 2;
      }
    },
  });

  scene.collide("laser", "meteor", (laser, meteor) => {
    laser.remove();
    hits++;
    const health = meteor.data.health;
    if (health !== undefined && health > 0) {
      meteor.data.health = health - 1;
    } else {
      if (health !== undefined) {
        bigDestroyed++;
        for (let i = 0; i < 5; i++) {
          spawnMeteor(
            false,
            [meteor.pos.x + random(-30, 30), meteor.pos.y + random(-30, 30)],
            [-60, 120],
            12
          );
        }
      } else {
        smallDestroyed++;
      }
      meteor.remove();
      score += health !== undefined ? 50 : 10;
    }
  });

  scene.every(0.5, () => {
    if (scene.find("meteor").length > 0) return;
    wave++;
    addWave();
  });

  player.savePrev();

  return {
    get state() {
      return {
        x: player.pos.x,
        y: player.pos.y,
        cooldown,
        score,
        wave,
        shotsFired,
        hits,
        bigDestroyed,
        smallDestroyed,
        ticks,
        time: scene.time,
        meteors: scene
          .find("meteor")
          .map((m) => ({
            x: m.pos.x,
            y: m.pos.y,
            vx: m.vel.x,
            vy: m.vel.y,
            isBig: m.data.health !== undefined,
            health: m.data.health ?? 0,
            r: m.data.health !== undefined ? METEOR_BIG_R : METEOR_SMALL_R,
          })),
      };
    },
    step(actionMask) {
      currentAction = actionMask & 31;
      scene.step(DT);
      ticks++;
      return ticks >= SHOOTER_MAX_TICKS;
    },
    result() {
      return {
        solved: score > 0,
        end_reason: "time_up",
        score,
        wave,
        shots_fired: shotsFired,
        hits,
        big_destroyed: bigDestroyed,
        small_destroyed: smallDestroyed,
        deaths: 0,
        ticks,
        final_x: Number(player.pos.x.toFixed(4)),
        final_y: Number(player.pos.y.toFixed(4)),
        rng_used: true,
      };
    },
  };
}

export function replayScrollShooter(seed, actions) {
  const sim = createScrollShooterSim(seed);
  for (let i = 0; i < actions.length && i < SHOOTER_MAX_TICKS; i++) {
    if (sim.step(actions[i])) break;
  }
  const res = sim.result();
  const actionsJson = JSON.stringify(actions);
  const actionsSha = sha256(actionsJson);
  const stateStr = JSON.stringify({
    game: "scrollshooter",
    seed,
    score: res.score,
    wave: res.wave,
    shots_fired: res.shots_fired,
    hits: res.hits,
    big_destroyed: res.big_destroyed,
    small_destroyed: res.small_destroyed,
    ticks: res.ticks,
    final_x: res.final_x,
    final_y: res.final_y,
    actions_sha256: actionsSha,
  });
  return { ...res, actions_sha256: actionsSha, determinism_hash: sha256(stateStr) };
}
