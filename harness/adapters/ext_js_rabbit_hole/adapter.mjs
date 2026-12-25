// Headless deterministic 120 Hz TRUE-TAS adapter for brennengreen/rabbit-hole (MIT, da3819c8529330bb809588757d9fcadaa4f98dfd).
// Uses upstream stripped-TS modules in ./vendor/ with zero runtime dependencies and zero Date.now() / Math.random() in simulation.
import crypto from "node:crypto";
import { F } from "./vendor/level/types.mjs";
import { buildLevel, approxMeasure } from "./vendor/level/layout.mjs";
import { World } from "./vendor/game/world.mjs";
import { Player, PHYS } from "./vendor/game/player.mjs";
import { Enemy } from "./vendor/game/actors.mjs";

export const GAME_ID = "ext_js_rabbit_hole";
export const COMMIT_SHA = "da3819c8529330bb809588757d9fcadaa4f98dfd";
export const TICK_RATE_HZ = 120;
export const DT = 1 / TICK_RATE_HZ;

export const ACTIONS = ["N", "L", "R", "U", "D", "J", "LJ", "RJ", "V"];

const para = (runs, style = "normal", indent = 0) => ({ kind: "para", runs, style, indent });
const heading = (level, text) => ({ kind: "heading", level, text });
const figure = (captionText, width = 200, height = 140) => ({
  kind: "figure",
  image: { src: "synthetic://figure", width, height },
  align: "right",
  caption: [{ text: captionText }],
});

const FILLER_A =
  "Precision platforming turns every paragraph into vertical terrain where bold words launch upward and italic passages stay slick underfoot.";
const FILLER_B =
  "Short gaps between sentences create natural drop shafts down toward lower sections while citations mark rewarding detours along the route.";
const FILLER_C =
  "Timed numerals cycle on a predictable clock so a frame-exact runner can slip through openings without losing momentum or touching hazards.";

function makeDocs() {
  return {
    room_1_lead: {
      exitTitle: "TargetWarren",
      doc: {
        title: "Room 1 Lead",
        displayTitle: "Rabbit Hole Lead",
        description: "A concise introductory article with springs, ice, timed numerals, and a target link.",
        pageId: 101,
        revId: 1,
        lang: "en",
        blocks: [
          para([
            { text: "The " },
            { text: "European rabbit", bold: true },
            { text: " (" },
            { text: "Oryctolagus cuniculus", italic: true },
            { text: ") navigates burrows built around 1998 and leaps across " },
            { text: "broken ground", red: true, link: "MissingBurrow" },
            { text: " toward deep meadows. " },
            { text: "1", cite: true },
            { text: ` ${FILLER_A} ` },
            { text: "2", cite: true },
            { text: " Follow the trail straight into the " },
            { text: "TargetWarren", link: "TargetWarren" },
            { text: " below." },
          ]),
        ],
      },
    },
    room_2_mechanics: {
      exitTitle: "QuantumTunnel",
      doc: {
        title: "Room 2 Mechanics",
        displayTitle: "Mechanics Gallery",
        description: "Springs, ice slides, one-way parentheticals, timed numbers, hazards, and citations.",
        pageId: 102,
        revId: 1,
        lang: "en",
        blocks: [
          para([
            { text: "Movement relies on " },
            { text: "bold springs", bold: true },
            { text: " (" },
            { text: "which act as one-way ledges", italic: true },
            { text: ") paired with " },
            { text: "glacial ice", italic: true },
            { text: " corridors dated 2004 and 2012. " },
            { text: "1", cite: true },
            { text: ` ${FILLER_B} ` },
            { text: "Watch for " },
            { text: "unwritten pages", red: true, link: "DeadLinkAlpha" },
            { text: " near the edge. " },
            { text: "2", cite: true },
          ]),
          para([
            { text: "Lower prose introduces " },
            { text: "momentum boosts", bold: true },
            { text: " across 1776, 1848, and 1969 timed blocks. " },
            { text: FILLER_C },
            { text: " A second " },
            { text: "red citation", red: true, link: "DeadLinkBeta" },
            { text: " guards the shortcut beside the (" },
            { text: "parenthetical drop", italic: true },
            { text: ") leading straight to " },
            { text: "QuantumTunnel", link: "QuantumTunnel" },
            { text: ". " },
            { text: "3", cite: true },
          ]),
        ],
      },
    },
    room_3_multi_section: {
      exitTitle: "DeepArchive",
      doc: {
        title: "Room 3 Multi Section",
        displayTitle: "Multi-Section Descent",
        description: "Three H2 headings with a Table of Contents, figures, hazards, and a deep exit link.",
        pageId: 103,
        revId: 1,
        lang: "en",
        blocks: [
          para([
            { text: "Opening notes establish the " },
            { text: "contents box", bold: true },
            { text: " (" },
            { text: "for fast vertical drops", italic: true },
            { text: ") above the main body. " },
            { text: "1", cite: true },
            { text: ` ${FILLER_A}` },
          ]),
          heading(2, "First Descent"),
          para([
            { text: "Readers traverse " },
            { text: "frozen shelves", italic: true },
            { text: " created in 1984 while dodging " },
            { text: "stub hazard", red: true, link: "StubOne" },
            { text: ` words. ${FILLER_B} ` },
            { text: "2", cite: true },
          ]),
          heading(2, "Middle Passage"),
          figure("A diagram of sentence gaps and vertical drops."),
          para([
            { text: "Bounce off " },
            { text: "rebound headers", bold: true },
            { text: " past 2001 and 2020 timed platforms. " },
            { text: `${FILLER_C} ` },
            { text: "3", cite: true },
          ]),
          heading(2, "Archive Exit"),
          para([
            { text: "Careful drops clear the " },
            { text: "final", bold: true },
            { text: " " },
            { text: "corrupted entry", red: true, link: "StubTwo" },
            { text: " and reach the " },
            { text: "DeepArchive", link: "DeepArchive" },
            { text: " portal below. " },
            { text: "4", cite: true },
          ]),
        ],
      },
    },
    room_4_gauntlet: {
      exitTitle: "FinalRabbitHole",
      doc: {
        title: "Room 4 Gauntlet",
        displayTitle: "The Gauntlet",
        description: "Four-section precision run with red-link hazards, timed blocks, springs, and ice.",
        pageId: 104,
        revId: 1,
        lang: "en",
        blocks: [
          para([
            { text: "This final test opens with " },
            { text: "high springs", bold: true },
            { text: " and (" },
            { text: "slippery ice", italic: true },
            { text: ") spanning 1905 to 1955. " },
            { text: "1", cite: true },
            { text: ` ${FILLER_A}` },
          ]),
          heading(2, "Hazard Gallery"),
          para([
            { text: "Avoid " },
            { text: "first trap", red: true, link: "TrapOne" },
            { text: ", " },
            { text: "second trap", red: true, link: "TrapTwo" },
            { text: ", and " },
            { text: "third trap", red: true, link: "TrapThree" },
            { text: " scattered among 1972 and 1999 timed ledges. " },
            { text: `${FILLER_B} ` },
            { text: "2", cite: true },
          ]),
          heading(2, "Timed Clockwork"),
          para([
            { text: "Every numeral from 2010 through 2015 and 2022 vanishes briefly. " },
            { text: "Bold anchors", bold: true },
            { text: ` help recover height over ${FILLER_C} ` },
            { text: "3", cite: true },
          ]),
          heading(2, "Ice Labyrinth"),
          figure("Schematic of timed passages and rebound words."),
          para([
            { text: "Slide across " },
            { text: "slick paragraphs", italic: true },
            { text: " past " },
            { text: "fourth trap", red: true, link: "TrapFour" },
            { text: ` without falling into lower hazards. ${FILLER_A} ` },
            { text: "4", cite: true },
          ]),
          heading(2, "Bottom Chamber"),
          para([
            { text: "Drop cleanly through the final (" },
            { text: "one-way clause", italic: true },
            { text: ") onto " },
            { text: "FinalRabbitHole", link: "FinalRabbitHole" },
            { text: " and dive to clear the run. " },
            { text: "5", cite: true },
          ]),
        ],
      },
    },
  };
}

export const ROOM_SPECS = makeDocs();
export const ROOM_IDS = Object.keys(ROOM_SPECS);

const LEVEL_CACHE = new Map();

export function getLevelData(roomId) {
  if (LEVEL_CACHE.has(roomId)) return LEVEL_CACHE.get(roomId);
  const spec = ROOM_SPECS[roomId];
  if (!spec) throw new Error(`Unknown roomId: ${roomId}`);
  const level = buildLevel(spec.doc, { measure: approxMeasure, hasBack: true });
  const exitTiles = [];
  for (const t of level.tiles) {
    if ((t.flags & F.LINK) && t.link === spec.exitTitle) {
      t.flags |= F.EXIT;
      exitTiles.push(t);
    }
  }
  const exitInfo = level.links.get(spec.exitTitle);
  if (exitInfo) exitInfo.flags |= F.EXIT;
  if (exitTiles.length === 0) {
    throw new Error(`Room ${roomId} has no exit tile for ${spec.exitTitle}`);
  }
  // Compute canonical exit target center (first exit tile group)
  const exitTile = exitTiles[0];
  const exitCenter = {
    x: exitTile.x + exitTile.w / 2,
    y: exitTile.y,
    tiles: exitTiles,
    title: spec.exitTitle,
  };
  const data = { roomId, level, exitCenter, spec };
  LEVEL_CACHE.set(roomId, data);
  return data;
}

export function decodeAction(act, prevJump = false) {
  const left = act === "L" || act === "LJ";
  const right = act === "R" || act === "RJ";
  const up = act === "U";
  const down = act === "D";
  const jump = act === "J" || act === "LJ" || act === "RJ";
  const dive = act === "V";
  return { left, right, up, down, jump, jumpPressed: jump && !prevJump, dive, downPressed: down };
}

export class RabbitHoleEnv {
  constructor(roomId, rngSeed = 42, { _skipInit = false } = {}) {
    const data = getLevelData(roomId);
    this.roomId = roomId;
    this.rngSeed = rngSeed;
    this.level = data.level;
    this.exitCenter = data.exitCenter;
    this.world = new World(this.level);
    this.player = new Player(this.level.spawn.x, this.level.spawn.y);
    this.enemies = [];
    this.coinsTaken = new Uint8Array(this.level.coins.length);
    this.checkpoint = 0;
    this.sources = 0;
    this.deaths = 0;
    this.firstDeathTick = null;
    this.ticks = 0;
    this.won = false;
    this.prevJump = false;
    this.prevDown = false;
    this.prevDive = false;
    this.rngCalls = 0;
    if (!_skipInit) {
      this.enemies = this.level.enemies.map((sp, i) => {
        const e = new Enemy(sp.x, sp.y - 16, sp.kind, i % 2 === 0 ? 1 : -1);
        e.phase = 0;
        return e;
      });
    }
  }

  clone() {
    const c = new RabbitHoleEnv(this.roomId, this.rngSeed, { _skipInit: true });
    c.world.time = this.world.time;
    const p = this.player;
    const cp = c.player;
    cp.x = p.x;
    cp.y = p.y;
    cp.vx = p.vx;
    cp.vy = p.vy;
    cp.onGround = p.onGround;
    cp.standing = p.standing.slice();
    cp.coyote = p.coyote;
    cp.buffer = p.buffer;
    cp.facing = p.facing;
    cp.climbing = p.climbing;
    cp.dropTimer = p.dropTimer;
    cp.invuln = p.invuln;
    cp.airTime = p.airTime;
    cp.runPhase = p.runPhase;
    cp.squash = p.squash;
    c.enemies = this.enemies.map((e) => {
      const ce = new Enemy(e.x, e.y, e.kind, 1);
      ce.vx = e.vx;
      ce.vy = e.vy;
      ce.alive = e.alive;
      ce.deadT = e.deadT;
      ce.onGround = e.onGround;
      ce.phase = e.phase;
      return ce;
    });
    c.coinsTaken = new Uint8Array(this.coinsTaken);
    c.checkpoint = this.checkpoint;
    c.sources = this.sources;
    c.deaths = this.deaths;
    c.firstDeathTick = this.firstDeathTick;
    c.ticks = this.ticks;
    c.won = this.won;
    c.prevJump = this.prevJump;
    c.prevDown = this.prevDown;
    c.prevDive = this.prevDive;
    c.rngCalls = this.rngCalls;
    return c;
  }

  sectionAt(y) {
    const s = this.level.sections;
    let lo = 0;
    let hi = s.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (s[mid].y <= y) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  hurt() {
    const p = this.player;
    if (p.invuln > 0 || this.won) return;
    this.deaths++;
    if (this.firstDeathTick === null) this.firstDeathTick = this.ticks;
    const s = this.level.sections[this.checkpoint] ?? this.level.sections[0];
    p.teleport(s.spawn.x, s.spawn.y);
    p.invuln = 1.4;
  }

  step(act) {
    if (this.won) return;
    const p = this.player;
    const world = this.world;
    const level = this.level;
    world.time += DT;
    const onCol = p.onLadder(world);
    const dec = decodeAction(act, this.prevJump);
    const downEdge = dec.down && !this.prevDown;
    const diveEdge = dec.dive && !this.prevDive;
    this.prevJump = dec.jump;
    this.prevDown = dec.down;
    this.prevDive = dec.dive;

    if ((downEdge || diveEdge) && p.onGround) {
      const t = p.actionTile();
      if (t) {
        if (t.door) {
          let dest;
          if (t.door.kind === "toc") dest = level.sections[t.door.section]?.spawn;
          else if (t.door.kind === "contents") dest = level.tocSpawn ?? level.spawn;
          else if (t.door.kind === "top") dest = level.spawn;
          if (dest) {
            p.teleport(dest.x, dest.y);
            this.ticks++;
            return;
          }
        }
        if ((t.flags & F.LINK) && (t.flags & F.EXIT)) {
          this.won = true;
          this.ticks++;
          return;
        }
      }
      const g = p.ground;
      if (downEdge && g && (g.flags & F.ONEWAY) && !onCol) {
        p.dropTimer = 0.22;
      }
    }

    p.step(
      DT,
      {
        left: dec.left,
        right: dec.right,
        up: dec.up,
        down: dec.down,
        jump: dec.jump || (dec.up && !onCol),
        jumpPressed: dec.jumpPressed || (dec.up && !onCol && !this.prevJump),
      },
      world,
      (e) => {
        if (e === "hazard") this.hurt();
      }
    );

    if (p.onGround) this.checkpoint = this.sectionAt(p.y + p.h);

    // Coins
    const coins = level.coins;
    for (let i = 0; i < coins.length; i++) {
      if (this.coinsTaken[i]) continue;
      const c = coins[i];
      if (Math.abs(c.x - p.cx) < 13 && c.y > p.y - 9 && c.y < p.y + p.h + 7) {
        this.coinsTaken[i] = 1;
        this.sources++;
      }
    }

    // Enemies
    for (const e of this.enemies) {
      if (Math.abs(e.y - p.y) > 1000) continue;
      e.step(DT, world);
      if (!e.alive) continue;
      if (p.x < e.x + e.w && p.x + p.w > e.x && p.y < e.y + e.h && p.y + p.h > e.y) {
        if (p.vy > 60 && p.y + p.h - e.y < 10) {
          e.alive = false;
          p.vy = -430;
          this.sources += 2;
        } else {
          this.hurt();
        }
      }
    }

    if (p.y > level.height + 100) this.hurt();
    this.ticks++;
  }

  score() {
    // Higher is better: reward clearing, zero deaths, sources collected, and fewest ticks
    return (this.won ? 100000 : 0) + this.sources * 500 - this.deaths * 50000 - this.ticks;
  }

  stateSummary(actions = []) {
    const actionsSha = crypto.createHash("sha256").update(JSON.stringify(actions)).digest("hex");
    const payload = {
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      room_id: this.roomId,
      rng_seed: this.rngSeed,
      ticks: this.ticks,
      won: this.won,
      deaths: this.deaths,
      sources: this.sources,
      total_coins: this.level.coins.length,
      enemies_alive: this.enemies.filter((e) => e.alive).length,
      total_enemies: this.enemies.length,
      final_x: this.player.x,
      final_y: this.player.y,
      final_vx: this.player.vx,
      final_vy: this.player.vy,
      on_ground: this.player.onGround,
      coins_taken: Array.from(this.coinsTaken),
      actions_sha256: actionsSha,
    };
    const detHash = crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
    return { ...payload, determinism_hash: `sha256:${detHash}`, actions_sha256: `sha256:${actionsSha}` };
  }
}
