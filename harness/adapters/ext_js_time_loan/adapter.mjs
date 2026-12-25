// Headless deterministic TRUE-TAS adapter for JohannesRabauer/time-loan
// Reuses unmodified public/js/rules.js and public/js/content.js directly.
import crypto from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const UPSTREAM_REPO = ["https:", "", "github.com", "JohannesRabauer", "time-loan"].join("/");
export const UPSTREAM_SHA = "84b152ed7fd6def72fda3082a918a3dc43367943";
export const UPSTREAM_LICENSE = "MIT";
export const GAME_ID = "ext_js_time_loan";
export const TICK_RATE_HZ = 120;

const DEFAULT_UPSTREAM_DIR =
  process.env.TIME_LOAN_DIR ||
  "/tmp/open-tas-ext-batch25/time-loan/time-loan-main";

const rulesUrl = pathToFileURL(
  path.join(DEFAULT_UPSTREAM_DIR, "public/js/rules.js")
).href;
const contentUrl = pathToFileURL(
  path.join(DEFAULT_UPSTREAM_DIR, "public/js/content.js")
).href;

export const rules = await import(rulesUrl);
export const content = await import(contentUrl);

export const {
  TICK,
  ARENAS,
  PLAYER_R,
  SPEED,
  SMALL,
  FEE,
  RATINGS,
  MULT,
  createGame,
  step,
  chooseTerm,
  overtime,
  dueOf,
  yearsAt,
  radiusOf,
  lastMoment,
  isLate,
  enough,
  rng,
} = rules;

export const { DEF, ACCOUNTS, TERMS, LAST_FLOOR, FLOORS, PLACES } = content;

// 17 discrete directions: 0 = idle, 1..16 = 16 evenly spaced angles
export const DIRS = [[0, 0]];
for (let i = 0; i < 16; i++) {
  const a = (i * Math.PI * 2) / 16;
  DIRS.push([Math.round(Math.cos(a) * 1e6) / 1e6, Math.round(Math.sin(a) * 1e6) / 1e6]);
}

export function decodeDir(idx) {
  return DIRS[idx] || DIRS[0];
}

// Bit-exact cloneable mulberry32 matching rules.js rng()
export function makeCloneableRng(stateObj) {
  return () => {
    stateObj.a = (stateObj.a + 0x6d2b79f5) | 0;
    let t = Math.imul(stateObj.a ^ (stateObj.a >>> 15), 1 | stateObj.a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function findRngOffset(seed, nextVal) {
  const r = rng(seed);
  for (let i = 0; i < 512; i++) {
    if (r() === nextVal) return i;
  }
  throw new Error("Failed to find PRNG offset for seed " + seed);
}

function createStateAtOffset(seed, offset) {
  const state = { a: seed >>> 0 };
  const fn = makeCloneableRng(state);
  for (let i = 0; i < offset; i++) fn();
  return state;
}

export function attachCloneableRngs(g) {
  // Probe exact PRNG offsets after createGame() (which runs planFloor + welcome)
  const randOff = findRngOffset(g.seed ^ 0x51ed, g.rand());
  const planOff = findRngOffset(g.seed * 31 + g.floor * 7919, g.plan());
  g._randState = createStateAtOffset(g.seed ^ 0x51ed, randOff);
  g._planFloorTracked = g.floor;
  g._planState = createStateAtOffset(g.seed * 31 + g.floor * 7919, planOff);
  g.rand = makeCloneableRng(g._randState);
  g.plan = makeCloneableRng(g._planState);
  return g;
}

export function syncPlanRngAfterFloorChange(g) {
  if (g.floor !== g._planFloorTracked) {
    g._planFloorTracked = g.floor;
    const planOff = findRngOffset(g.seed * 31 + g.floor * 7919, g.plan());
    g._planState = createStateAtOffset(g.seed * 31 + g.floor * 7919, planOff);
    g.plan = makeCloneableRng(g._planState);
  }
}

export function stepCloneable(g, inputs) {
  step(g, inputs);
  syncPlanRngAfterFloorChange(g);
  return g;
}

export function chooseTermCloneable(g, idx) {
  const ok = chooseTerm(g, idx);
  if (ok) syncPlanRngAfterFloorChange(g);
  return ok;
}

export function cloneArrObj(arr) {
  const out = new Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    out[i] = { ...arr[i] };
  }
  return out;
}

export function cloneGame(g) {
  const players = g.players.map((p) => ({
    ...p,
    lock: p.lock ? { ...p.lock } : null,
  }));
  const groupMap = new Map();
  const balls = g.balls.map((b) => {
    let grp = b.group;
    if (grp) {
      let ng = groupMap.get(grp);
      if (!ng) {
        ng = { ...grp };
        groupMap.set(grp, ng);
      }
      grp = ng;
    }
    return { ...b, group: grp };
  });
  const randState = { a: g._randState.a };
  const planState = { a: g._planState.a };
  return {
    mode: g.mode,
    seed: g.seed,
    arena: g.arena,
    w: g.w,
    h: g.h,
    account: g.account,
    place: g.place,
    remix: g.remix,
    lesson: g.lesson,
    demo: g.demo,
    market: g.market,
    marketT: g.marketT,
    pool: g.pool,
    terms: { ...g.terms },
    rand: makeCloneableRng(randState),
    plan: makeCloneableRng(planState),
    _randState: randState,
    _planState: planState,
    _planFloorTracked: g._planFloorTracked,
    tick: g.tick,
    t: g.t,
    phase: g.phase,
    players,
    ents: cloneArrObj(g.ents),
    bullets: cloneArrObj(g.bullets),
    balls,
    zones: cloneArrObj(g.zones),
    arrivals: cloneArrObj(g.arrivals),
    pending: cloneArrObj(g.pending),
    events: [],
    id: g.id,
    score: g.score,
    rating: g.rating,
    credit: g.credit,
    idle: g.idle,
    floor: g.floor,
    waves: g.waves,
    wave: g.wave,
    waveT: g.waveT,
    clearT: g.clearT,
    seen: { ...g.seen },
    mutator: g.mutator,
    offers: g.offers.length ? [...g.offers] : [],
    round: g.round,
    roundT: g.roundT,
    winner: g.winner,
    cause: g.cause,
    won: g.won,
    hurtOnFloor: g.hurtOnFloor,
    healed: g.healed,
    stats: { ...g.stats },
  };
}

export function createHeadlessGame({
  seed = 42,
  account = "giro",
  arena = "portrait",
  place = "haupt",
} = {}) {
  return createGame({
    mode: "solo",
    seed,
    arena,
    account,
    place,
    lesson: false,
    demo: false,
  });
}

export function stateSnapshot(g) {
  return {
    tick: g.tick,
    t: Number(g.t.toFixed(6)),
    phase: g.phase,
    score: g.score,
    rating: g.rating,
    credit: Number(g.credit.toFixed(6)),
    floor: g.floor,
    wave: g.wave,
    won: g.won,
    hurtOnFloor: g.hurtOnFloor,
    cause: g.cause,
    mutator: g.mutator,
    terms: g.terms,
    players: g.players.map((p) => ({
      x: Number(p.x.toFixed(4)),
      y: Number(p.y.toFixed(4)),
      lives: p.lives,
      hold: p.hold,
      t: Number(p.t.toFixed(4)),
      years: Number(p.years.toFixed(4)),
      pay: Number(p.pay.toFixed(4)),
      rate: Number(p.rate.toFixed(4)),
      inv: Number(p.inv.toFixed(4)),
      dead: p.dead,
    })),
    ents: g.ents.length,
    bullets: g.bullets.length,
    balls: g.balls.length,
    stats: g.stats,
  };
}

export function sha256Prefixed(objOrStr) {
  const s = typeof objOrStr === "string" ? objOrStr : JSON.stringify(objOrStr);
  return "sha256:" + crypto.createHash("sha256").update(s).digest("hex");
}

export function stateHash(g) {
  return sha256Prefixed(stateSnapshot(g));
}

export function compressActions(rawActions) {
  const out = [];
  for (const a of rawActions) {
    if (Array.isArray(a)) {
      out.push(a);
      continue;
    }
    const last = out[out.length - 1];
    if (
      last &&
      typeof last[0] === "number" &&
      last[1] === a.dir &&
      last[2] === (a.hold ? 1 : 0)
    ) {
      last[0] += 1;
    } else {
      out.push([1, a.dir, a.hold ? 1 : 0]);
    }
  }
  return out;
}

export function replayActions({
  seed = 42,
  account = "giro",
  arena = "portrait",
  place = "haupt",
  actions = [],
  maxTicks = 40000,
} = {}) {
  const g = createHeadlessGame({ seed, account, arena, place });
  const initLives = g.players[0].lives;
  let deaths = 0;
  let hitsTaken = 0;
  let prevLives = initLives;

  for (const entry of actions) {
    if (g.phase === "over" || g.phase === "won") break;
    if (g.tick >= maxTicks) break;
    if (typeof entry[0] === "string") {
      if (entry[0] === "draft") {
        chooseTerm(g, entry[1]);
      } else if (entry[0] === "overtime") {
        overtime(g);
      }
      continue;
    }
    const [count, dirIdx, holdFlag] = entry;
    const [dx, dy] = decodeDir(dirIdx);
    const inp = [{ x: dx, y: dy, hold: Boolean(holdFlag) }];
    for (let k = 0; k < count; k++) {
      if (g.phase !== "play" || g.tick >= maxTicks) break;
      step(g, inp);
      const p = g.players[0];
      if (p.lives < prevLives) {
        hitsTaken += prevLives - p.lives;
      }
      prevLives = p.lives;
      if (p.dead) {
        deaths = 1;
        break;
      }
    }
  }

  return {
    game: g,
    score: g.score,
    ticks: g.tick,
    phase: g.phase,
    won: g.won,
    floor: g.floor,
    bosses: g.stats.bosses,
    cleanFloors: g.stats.cleanFloors,
    rating: RATINGS[g.rating],
    hitsTaken,
    deaths,
    hash: stateHash(g),
  };
}
