#!/usr/bin/env node
"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ENGINE_PATH =
  process.env.WITCH_ENGINE_PATH ||
  "/tmp/open-tas-ext-batch40/tomasz-grzeskowiak__witch-and-whiskers/src/engine.js";
const E = require(ENGINE_PATH);

const COMMIT_SHA = "1d09f15b";
const GAME_ID = "ext_js_witch_and_whiskers";
const LEVEL_ID = "cellar_run_floor9_grimble";
const SCHEMA_VERSION = "1.0";
const MAX_ACTIONS = 2500;

const DIR_TOKENS = { U: [0, -1], R: [1, 0], D: [0, 1], L: [-1, 0] };
const DIR_BY_KEY = { "0,-1": "U", "1,0": "R", "0,1": "D", "-1,0": "L" };

// Cloneable Mulberry32 PRNG for deterministic engine RNG and exact state cloning during search.
function makeRng(seed) {
  let s = seed | 0;
  const fn = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  fn.getState = () => s;
  fn.setState = (v) => {
    s = v | 0;
  };
  return fn;
}

function cloneGame(G) {
  const savedRnd = G.rnd;
  const rngState = savedRnd.getState();
  const data = {};
  for (const k of Object.keys(G)) {
    if (k === "rnd" || k === "pk") continue;
    if (k === "ev" || k === "log") {
      data[k] = [];
      continue;
    }
    data[k] = G[k];
  }
  const cloned = JSON.parse(JSON.stringify(data));
  cloned.rnd = makeRng(0);
  cloned.rnd.setState(rngState);
  cloned.pk = G.pk;
  return cloned;
}

function computeScore(G) {
  const solved = G.state === "win";
  const floorReached = G.floor || 0;
  const kills = G.kills || 0;
  const hp = Math.max(0, G.hp || 0);
  const earned = G.earned || 0;
  const turns = G.turn || 0;
  const raw = (solved ? 5000 : 0) + floorReached * 200 + kills * 15 + hp * 25 + earned * 5 - turns;
  return Math.max(0, raw);
}

function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function canonicalState(G) {
  const out = {
    state: G.state,
    floor: G.floor,
    turn: G.turn,
    hp: G.hp,
    max: G.max,
    dmg: G.dmg,
    catDmg: G.catDmg,
    pot: G.pot,
    shield: G.shield,
    earned: G.earned,
    kills: G.kills,
    hits: G.hits,
    p: G.p,
    cat: G.cat,
    active: G.active,
    passive: G.passive,
    boons: G.boons,
    cd: G.cd,
    coins: G.meta ? G.meta.coins : 0,
    trophies: G.meta ? Object.keys(G.meta.trophies || {}).sort() : [],
    foes: (G.foes || []).map((f) => ({ k: f.k, x: f.x, y: f.y, hp: f.hp, down: f.down || 0, ally: f.ally || 0 })),
    items: (G.items || []).map((i) => ({ k: i.k, t: i.t || "", x: i.x, y: i.y })),
    ending: G.state === "win" ? E.ending(G) : null,
    rng_state: G.rnd && G.rnd.getState ? G.rnd.getState() : 0,
  };
  return JSON.stringify(out);
}

// Single authoritative action executor used by BOTH solvers and replay verification.
function applyAction(G, token) {
  if (token === "MEM") {
    if (G.state !== "memory") return false;
    G.state = "play";
    return true;
  }
  if (token === "GO:1" || token === "GO:0") {
    if (G.state !== "find" && G.state !== "diary") return false;
    E.goOn(G, token === "GO:1");
    return true;
  }
  if (token.startsWith("BOON:")) {
    if (G.state !== "boon") return false;
    const idx = parseInt(token.slice(5), 10);
    const offered = E.offer(G);
    if (Number.isNaN(idx) || idx < 0 || idx >= offered.length) return false;
    E.takeBoon(G, offered[idx]);
    return true;
  }
  if (token === "MEET") {
    if (G.state !== "boon" || G.floor % 2 !== 0 || G.event) return false;
    E.meet(G);
    return true;
  }
  if (token.startsWith("EVT:")) {
    if (G.state !== "event" || !G.event) return false;
    const arg = token.slice(4);
    if (arg === "SKIP") {
      G.event = null;
      G.state = "boon";
      return true;
    }
    const idx = parseInt(arg, 10);
    if (Number.isNaN(idx) || !G.event.o || !G.event.o[idx]) return false;
    const done = E.settle(G, idx);
    if (done) {
      G.event = null;
      G.state = "boon";
    }
    return true;
  }
  if (token === "DESC") {
    if (G.state !== "boon") return false;
    G.event = null;
    E.descend(G);
    return true;
  }
  if (G.state !== "play") return false;
  if (DIR_TOKENS[token]) return E.act(G, DIR_TOKENS[token]);
  if (token === "W") return E.act(G, "wait");
  if (token === "FIRE") return E.act(G, "fire");
  if (token === "SWAP") return E.act(G, "swap");
  if (token === "NIP") return E.act(G, "nip");
  if (token === "POT") return E.act(G, "pot");
  if (token === "ITEM") return E.act(G, "item");
  return false;
}

function replayActions(seed, actions) {
  const rng = makeRng(seed);
  const meta = E.newMeta();
  const G = E.newRun(meta, rng);
  let applied = 0;
  let rejected = 0;
  for (const tok of actions) {
    if (G.state === "win" || G.state === "dead") break;
    const ok = applyAction(G, tok);
    if (ok) applied++;
    else rejected++;
    G.ev = [];
    G.log = [];
  }
  const finalStateJson = canonicalState(G);
  const actionsSha = sha256Hex(JSON.stringify(actions));
  const detHash = sha256Hex(finalStateJson + "|" + actionsSha);
  const score = computeScore(G);
  const solved = G.state === "win";
  return {
    G,
    score,
    solved,
    applied,
    rejected,
    actions_sha256: actionsSha,
    determinism_hash: detHash,
  };
}

// =========================================================================
// BASELINE POLICY (faithful deterministic port of upstream tools/bot.js)
// =========================================================================
function botFld(G, tx, ty) {
  const slip = (x, y) => E.soap(G, x, y) || E.chute(G, x, y) || E.beltAt(G, x, y) >= 0;
  const d = Array.from({ length: 11 }, () => Array(11).fill(99));
  d[ty][tx] = 0;
  for (let q = [[tx, ty]], i = 0; i < q.length; i++) {
    const [x, y] = q[i];
    for (const [a, c] of E.DIRS) {
      const u = x + a;
      const v = y + c;
      if (!E.solid(G, u, v) && !E.water(G, u, v) && !slip(u, v) && d[v][u] === 99) {
        d[v][u] = d[y][x] + 1;
        q.push([u, v]);
      }
    }
  }
  if (d[G.p.y][G.p.x] < 99 || E.DIRS.some(([a, c]) => d[G.p.y + c] && d[G.p.y + c][G.p.x + a] < 99)) return d;
  G.lost = 1;
  return E.field(G, tx, ty, true);
}

function botMove(G, pRng) {
  const p = G.p;
  const adj = E.DIRS.filter(([a, c]) => E.foeAt(G, p.x + a, p.y + c) && !E.foeAt(G, p.x + a, p.y + c).ally);
  const bad = (x, y) => G.marks.some((m) => m.x === x && m.y === y);
  if (G.hp <= Math.max(4, G.max * 0.35) && E.canCast(G, "pot") && !bad(p.x, p.y)) return "POT";
  if (bad(p.x, p.y)) {
    const o = E.DIRS.filter(
      ([a, c]) => !E.solid(G, p.x + a, p.y + c) && !E.foeAt(G, p.x + a, p.y + c) && !bad(p.x + a, p.y + c)
    );
    if (o.length) return DIR_BY_KEY[o[0][0] + "," + o[0][1]];
    if (E.canCast(G, "swap") && !bad(G.cat.x, G.cat.y)) return "SWAP";
  }
  if (
    E.canCast(G, "item") &&
    (G.active !== "watch" || G.hp <= 3) &&
    (adj.length || (G.active === "cocoa" && G.hp < G.max - 3))
  )
    return "ITEM";
  if (E.canCast(G, "fire")) return "FIRE";
  if (E.canCast(G, "nip")) return "NIP";
  if (G.boons.trade && E.canCast(G, "swap") && adj.length) return "SWAP";
  if (G.boons.safe && E.canCast(G, "swap") && adj.length && !G.shield) return "SWAP";
  if (adj.length) {
    adj.sort((a, c) => E.foeAt(G, p.x + a[0], p.y + a[1]).hp - E.foeAt(G, p.x + c[0], p.y + c[1]).hp);
    return DIR_BY_KEY[adj[0][0] + "," + adj[0][1]];
  }
  const d0 = E.field(G, p.x, p.y, true);
  const it = G.items
    .filter((o) => d0[o.y][o.x] < 99 && !(o.k === "trinket" && (E.USE[o.t] ? G.active : G.passive)))
    .sort((a, c) => d0[a.y][a.x] - d0[c.y][c.x])[0];
  const f = G.foes.filter((e) => !e.down && !e.ally).sort((a, c) => d0[a.y][a.x] - d0[c.y][c.x])[0];
  if (f && d0[f.y][f.x] === 2 && !E.FOES[f.k].still && pRng() < 0.7) return "W";
  if (G.botF !== G.floor) {
    G.botF = G.floor;
    G.botT = G.turn;
  }
  const mini = G.foes.some((e) => E.FOES[e.k].mini);
  const late = G.turn - G.botT > 150;
  const t = (G.boss || mini) && f ? f : late ? G.stairs : f && G.hp > G.max * 0.6 && !f.asleep ? f : it || G.stairs;
  G.lost = 0;
  let d = botFld(G, t.x, t.y);
  if (G.lost) {
    const ch = [];
    for (let y = 1; y < 10; y++)
      for (let x = 1; x < 10; x++)
        if (E.chute(G, x, y) && d0[y][x] < 99 && (x !== p.x || y !== p.y)) ch.push({ x, y });
    ch.sort((a, c) => d0[a.y][a.x] - d0[c.y][c.x]);
    if (ch.length && pRng() < 0.8) d = E.field(G, ch[0].x, ch[0].y, true);
    else if (pRng() < 0.3) {
      const w = E.DIRS.filter(([a, c]) => !E.solid(G, p.x + a, p.y + c) && !E.water(G, p.x + a, p.y + c));
      if (w.length) {
        const pick = w[Math.floor(pRng() * w.length)];
        return DIR_BY_KEY[pick[0] + "," + pick[1]];
      }
    }
  }
  const o = E.DIRS.filter(
    ([a, c]) => !E.solid(G, p.x + a, p.y + c) && !E.water(G, p.x + a, p.y + c) && !bad(p.x + a, p.y + c)
  ).sort((a, c) => d[p.y + a[1]][p.x + a[0]] - d[p.y + c[1]][p.x + c[0]]);
  return o[0] ? DIR_BY_KEY[o[0][0] + "," + o[0][1]] : "W";
}

function runBaseline(seed) {
  const rng = makeRng(seed);
  const pRng = makeRng(seed ^ 0x51a7f3);
  const meta = E.newMeta();
  const G = E.newRun(meta, rng);
  const actions = [];
  let tookBoonFloor = 0;
  let metFloor = 0;
  while (actions.length < MAX_ACTIONS && G.state !== "win" && G.state !== "dead") {
    if (G.state === "play") {
      let tok = botMove(G, pRng);
      if (!applyAction(G, tok)) {
        tok = "W";
        applyAction(G, tok);
      }
      actions.push(tok);
    } else if (G.state === "find" || G.state === "diary") {
      const tok = pRng() < 0.5 ? "GO:1" : "GO:0";
      applyAction(G, tok);
      actions.push(tok);
    } else if (G.state === "memory") {
      applyAction(G, "MEM");
      actions.push("MEM");
    } else if (G.state === "boon") {
      if (tookBoonFloor !== G.floor) {
        const cg = cloneGame(G);
        const offered = E.offer(cg);
        const idx = Math.floor(pRng() * offered.length);
        const tok = "BOON:" + idx;
        applyAction(G, tok);
        actions.push(tok);
        tookBoonFloor = G.floor;
      } else if (G.floor % 2 === 0 && metFloor !== G.floor) {
        metFloor = G.floor;
        applyAction(G, "MEET");
        actions.push("MEET");
      } else {
        applyAction(G, "DESC");
        actions.push("DESC");
      }
    } else if (G.state === "event" && G.event) {
      const q = G.event.o.map((x, i) => i).filter((i) => E.canTake(G, G.event.o[i]));
      if (q.length && G.event.k !== "merchant" && pRng() < 0.7) {
        const idx = q[Math.floor(pRng() * q.length)];
        const tok = "EVT:" + idx;
        applyAction(G, tok);
        actions.push(tok);
      } else {
        applyAction(G, "EVT:SKIP");
        actions.push("EVT:SKIP");
      }
    } else {
      break;
    }
    G.ev = [];
    G.log = [];
  }
  return { actions, G };
}

// =========================================================================
// TAS BEAM / LOOKAHEAD POLICY (clones engine state + PRNG state!)
// =========================================================================
const BOON_PRIORITY = {
  vamp: 98,
  hell: 95,
  trade: 92,
  blood: 90,
  iron: 88,
  thorn: 86,
  burn: 85,
  echo: 83,
  claws: 82,
  ward: 80,
  hearth: 79,
  safe: 78,
  feral: 76,
  warm: 75,
  quick: 72,
  heavy: 70,
  focus: 68,
  lucky: 60,
  greed: 45,
};

function evalState(G, targetFloor, distField) {
  if (G.state === "dead") return -1e9;
  if (G.state === "win") return 1e9 - G.turn;
  if (G.state === "memory") return 600000 + G.hp * 300 + G.floor * 8000 - G.turn * 5;
  if (G.state === "boon") return 500000 + G.hp * 300 + G.floor * 8000 - G.turn * 5;

  let sc = 0;
  sc += (G.floor - targetFloor) * 80000;
  sc += G.hp * 260;
  sc += (G.max || 9) * 60;
  sc += (G.shield || 0) * 180;
  sc += (G.helm || 0) * 140;
  sc += (G.pot || 0) * 260;
  sc += (G.earned || 0) * 8;
  sc += (G.kills || 0) * 55;
  sc -= (G.turn || 0) * 3.0;

  if (G.marks && G.marks.some((m) => m.x === G.p.x && m.y === G.p.y)) sc -= 1200;

  let foeHp = 0;
  let activeFoes = 0;
  let bossHp = 0;
  let miniHp = 0;
  for (const e of G.foes || []) {
    if (e.down || e.ally) continue;
    activeFoes++;
    foeHp += Math.max(0, e.hp);
    if (E.FOES[e.k] && E.FOES[e.k].boss) bossHp += Math.max(0, e.hp);
    if (E.FOES[e.k] && E.FOES[e.k].mini) miniHp += Math.max(0, e.hp);
  }
  sc -= foeHp * 28;
  sc -= activeFoes * 45;
  sc -= bossHp * 95;
  sc -= miniHp * 75;

  if (distField && distField[G.p.y] && distField[G.p.y][G.p.x] < 99) {
    sc -= distField[G.p.y][G.p.x] * 22;
  }

  if (G.passive) sc += 150;
  if (G.active) sc += 130;
  if (G.snack) sc += 60;
  if (G.scout) sc += 40;
  if (G.peek) sc += 30;
  if (G.cat && !G.cat.away) sc += 40;
  return sc;
}

function getCandidatePlayActions(G) {
  const out = [];
  const p = G.p;
  for (const [tok, [dx, dy]] of Object.entries(DIR_TOKENS)) {
    const nx = p.x + dx;
    const ny = p.y + dy;
    if (!E.solid(G, nx, ny) && !E.water(G, nx, ny)) out.push(tok);
  }
  if (E.canCast(G, "fire")) out.push("FIRE");
  if (E.canCast(G, "nip")) out.push("NIP");
  if (E.canCast(G, "swap")) out.push("SWAP");
  if (E.canCast(G, "item")) out.push("ITEM");
  if (E.canCast(G, "pot") && G.hp < G.max) out.push("POT");
  out.push("W");
  return out;
}

function makeTargetField(G, opts) {
  const mini = (G.foes || []).find((e) => !e.down && !e.ally && E.FOES[e.k] && E.FOES[e.k].mini);
  const boss = (G.foes || []).find((e) => !e.down && !e.ally && E.FOES[e.k] && E.FOES[e.k].boss);
  let target = G.stairs;
  if (boss) target = boss;
  else if (mini) target = mini;
  else if (opts && opts.huntThreshold && G.hp >= G.max * opts.huntThreshold) {
    const d0 = E.field(G, G.p.x, G.p.y, true);
    const heal = (G.items || [])
      .filter((i) => (i.k === "heal" || i.k === "pot" || i.k === "trinket") && d0[i.y][i.x] < 99)
      .sort((a, b) => d0[a.y][a.x] - d0[b.y][b.x])[0];
    if (heal && G.hp < G.max - 1) target = heal;
    else {
      const foe = (G.foes || [])
        .filter((e) => !e.down && !e.ally && !e.asleep && d0[e.y][e.x] < 99)
        .sort((a, b) => d0[a.y][a.x] - d0[b.y][b.x])[0];
      if (foe && opts.huntMaxDist >= d0[foe.y][foe.x]) target = foe;
    }
  }
  if (!target) return null;
  return E.field(G, target.x, target.y, true);
}

function choosePlayActionBeam(G, opts) {
  const targetFloor = G.floor;
  const distField = makeTargetField(G, opts);
  const cands = getCandidatePlayActions(G);
  const adjFoes = (G.foes || []).filter(
    (e) => !e.down && !e.ally && Math.abs(e.x - G.p.x) + Math.abs(e.y - G.p.y) <= 3
  );
  const inCombat = adjFoes.length > 0 || G.boss || (G.marks && G.marks.length > 0);
  const depth = inCombat ? opts.combatDepth : opts.exploreDepth;
  const beamWidth = inCombat ? opts.beamWidth : Math.max(4, Math.floor(opts.beamWidth / 2));

  let beam = [];
  for (const tok of cands) {
    const cg = cloneGame(G);
    if (!applyAction(cg, tok)) continue;
    const sc = evalState(cg, targetFloor, distField);
    beam.push({ G: cg, first: tok, sc });
  }
  if (!beam.length) return "W";
  beam.sort((a, b) => b.sc - a.sc);
  beam = beam.slice(0, beamWidth);

  for (let step = 1; step < depth; step++) {
    const next = [];
    for (const node of beam) {
      if (node.G.state !== "play") {
        next.push(node);
        continue;
      }
      const nextCands = getCandidatePlayActions(node.G);
      for (const tok of nextCands) {
        const cg = cloneGame(node.G);
        if (!applyAction(cg, tok)) continue;
        const sc = evalState(cg, targetFloor, distField);
        next.push({ G: cg, first: node.first, sc });
      }
    }
    if (!next.length) break;
    next.sort((a, b) => b.sc - a.sc);
    beam = next.slice(0, beamWidth);
    if (beam[0].sc > 400000) break;
  }
  return beam[0].first;
}

function chooseBestBoonIdx(G, opts) {
  // Clone G so calling E.offer(cg) never mutates the live G.rnd!
  const cgBase = cloneGame(G);
  const offered = E.offer(cgBase);
  let bestIdx = 0;
  let bestSc = -1e9;
  for (let i = 0; i < offered.length; i++) {
    const k = offered[i];
    let sc = BOON_PRIORITY[k] || 40;
    if (opts.style === "charm" && E.CHARMS.includes(k)) sc += 30;
    if (opts.style === "hex" && E.HEXES.includes(k)) sc += 30;
    const cg = cloneGame(cgBase);
    E.takeBoon(cg, k);
    sc += (cg.max - G.max) * 18 + (cg.hp - G.hp) * 12 + (cg.dmg - G.dmg) * 50 + (cg.pot - G.pot) * 30;
    if (sc > bestSc) {
      bestSc = sc;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function evalEventState(G) {
  return (
    G.hp * 26 +
    G.max * 40 +
    G.dmg * 130 +
    G.catDmg * 70 +
    G.pot * 90 +
    (G.helm || 0) * 65 +
    (G.snack ? 35 : 0) +
    (G.scout ? 30 : 0) +
    (G.peek ? 20 : 0) +
    (G.passive ? 100 : 0) +
    (G.active ? 90 : 0) +
    Object.keys(G.boons || {}).length * 105 +
    (G.meta ? G.meta.coins * 2 : 0)
  );
}

function chooseBestEventAction(G) {
  if (!G.event || !G.event.o) return "EVT:SKIP";
  let bestTok = "EVT:SKIP";
  let bestSc = evalEventState(G);
  for (let i = 0; i < G.event.o.length; i++) {
    const o = G.event.o[i];
    if (!E.canTake(G, o)) continue;
    const cg = cloneGame(G);
    applyAction(cg, "EVT:" + i);
    const sc = evalEventState(cg);
    if (sc > bestSc) {
      bestSc = sc;
      bestTok = "EVT:" + i;
    }
  }
  return bestTok;
}

function runTasBeam(seed, opts) {
  const rng = makeRng(seed);
  const meta = E.newMeta();
  const G = E.newRun(meta, rng);
  const actions = [];
  let tookBoonFloor = 0;
  let metFloor = 0;
  let eventSteps = 0;
  let sameFloorTurns = 0;
  let lastFloor = G.floor;

  while (actions.length < MAX_ACTIONS && G.state !== "win" && G.state !== "dead") {
    if (G.floor !== lastFloor) {
      lastFloor = G.floor;
      sameFloorTurns = 0;
    }
    if (G.state === "play") {
      sameFloorTurns++;
      const effOpts = sameFloorTurns > 60 ? { ...opts, huntThreshold: 2 } : opts;
      const tok = choosePlayActionBeam(G, effOpts);
      if (!applyAction(G, tok)) {
        applyAction(G, "W");
        actions.push("W");
      } else {
        actions.push(tok);
      }
    } else if (G.state === "find" || G.state === "diary") {
      if (G.state === "diary") {
        applyAction(G, "GO:1");
        actions.push("GO:1");
      } else {
        const g1 = cloneGame(G);
        const g0 = cloneGame(G);
        applyAction(g1, "GO:1");
        applyAction(g0, "GO:0");
        const s1 = evalState(g1, G.floor, null);
        const s0 = evalState(g0, G.floor, null);
        const tok = s1 >= s0 ? "GO:1" : "GO:0";
        applyAction(G, tok);
        actions.push(tok);
      }
    } else if (G.state === "memory") {
      applyAction(G, "MEM");
      actions.push("MEM");
    } else if (G.state === "boon") {
      if (tookBoonFloor !== G.floor) {
        const idx = chooseBestBoonIdx(G, opts);
        const tok = "BOON:" + idx;
        applyAction(G, tok);
        actions.push(tok);
        tookBoonFloor = G.floor;
      } else if (G.floor % 2 === 0 && metFloor !== G.floor) {
        metFloor = G.floor;
        eventSteps = 0;
        applyAction(G, "MEET");
        actions.push("MEET");
      } else {
        applyAction(G, "DESC");
        actions.push("DESC");
      }
    } else if (G.state === "event" && G.event) {
      if (eventSteps >= 4) {
        applyAction(G, "EVT:SKIP");
        actions.push("EVT:SKIP");
      } else {
        const tok = chooseBestEventAction(G);
        applyAction(G, tok);
        actions.push(tok);
        eventSteps++;
      }
    } else {
      break;
    }
    G.ev = [];
    G.log = [];
  }
  return { actions, G };
}

function buildSubmission({ seed, agentId, agentTier, actions, elapsedSec, notesExtra }) {
  const r1 = replayActions(seed, actions);
  const r2 = replayActions(seed, actions);
  const verifiedDoubleRun =
    r1.determinism_hash === r2.determinism_hash &&
    r1.actions_sha256 === r2.actions_sha256 &&
    r1.score === r2.score &&
    r1.solved === r2.solved &&
    r1.rejected === 0 &&
    r2.rejected === 0;

  const G = r1.G;
  const ending = G.state === "win" ? E.ending(G) : G.state;
  const trophies = Object.keys(G.meta.trophies || {}).sort();
  const boons = Object.keys(G.boons || {}).sort();
  const endReason =
    G.state === "win"
      ? "victory_grimble"
      : G.state === "dead"
        ? "defeated_floor_" + G.floor
        : "max_actions_cap";

  return {
    schema_version: SCHEMA_VERSION,
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: 1,
    actions,
    final_score: r1.score,
    frames_or_moves: actions.length,
    metric_label: "Score (higher is better; target floor 9 Grimble victory, max HP/earned, min turns)",
    higher_is_better: true,
    determinism_hash: r1.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes: `${agentId} floor=${G.floor}/9, hp=${G.hp}/${G.max}, kills=${G.kills}, earned=${G.earned}, turns=${G.turn}, trophies=${trophies.length}, end_reason=${endReason}${notesExtra ? ", " + notesExtra : ""}`,
    extra: {
      game: "witch-and-whiskers",
      seed,
      solved: r1.solved,
      floor_reached: G.floor,
      hp_remaining: G.hp,
      hp_max: G.max,
      kills: G.kills,
      hits_taken: G.hits,
      coins_earned: G.earned,
      coins_final: G.meta.coins,
      turns: G.turn,
      actions_count: actions.length,
      rejected_actions: r1.rejected,
      trophies,
      boons,
      active_trinket: G.active || null,
      passive_trinket: G.passive || null,
      ending,
      end_reason: endReason,
      actions_sha256: r1.actions_sha256,
      determinism_hash: r1.determinism_hash,
      agent_tier: agentTier,
      solve_elapsed_sec: Number(elapsedSec.toFixed(3)),
    },
  };
}

function main() {
  const args = process.argv.slice(2);
  const mode = args[0] || "all";
  const outDir = args[1] || "/tmp/open-tas-bench/submissions/runs";
  const seeds = [42, 99];
  fs.mkdirSync(outDir, { recursive: true });

  const results = [];
  for (const seed of seeds) {
    if (mode === "all" || mode === "baseline") {
      const t0 = Date.now();
      const { actions } = runBaseline(seed);
      const elapsed = (Date.now() - t0) / 1000;
      const sub = buildSubmission({
        seed,
        agentId: "baseline_bot",
        agentTier: "baseline",
        actions,
        elapsedSec: elapsed,
      });
      const outPath = path.join(outDir, `${GAME_ID}_baseline_bot_seed${seed}.json`);
      fs.writeFileSync(outPath, JSON.stringify(sub, null, 2) + "\n");
      results.push({ file: outPath, ...sub.extra, final_score: sub.final_score, verified_double_run: sub.verified_double_run });
    }

    if (mode === "all" || mode === "tas") {
      const t0 = Date.now();
      const configs = [
        { name: "rush_charm_d3_b10", combatDepth: 3, exploreDepth: 2, beamWidth: 10, style: "charm", huntThreshold: 2, huntMaxDist: 0 },
        { name: "rush_balanced_d4_b10", combatDepth: 4, exploreDepth: 2, beamWidth: 10, style: "balanced", huntThreshold: 2, huntMaxDist: 0 },
        { name: "hunt_charm_d3_b12", combatDepth: 3, exploreDepth: 2, beamWidth: 12, style: "charm", huntThreshold: 0.65, huntMaxDist: 4 },
        { name: "hunt_hex_d3_b12", combatDepth: 3, exploreDepth: 2, beamWidth: 12, style: "hex", huntThreshold: 0.6, huntMaxDist: 5 },
      ];
      let bestSub = null;
      for (const cfg of configs) {
        const { actions } = runTasBeam(seed, cfg);
        const elapsed = (Date.now() - t0) / 1000;
        const sub = buildSubmission({
          seed,
          agentId: "tas_beam_lookahead",
          agentTier: "tas",
          actions,
          elapsedSec: elapsed,
          notesExtra: `profile=${cfg.name}`,
        });
        console.log(
          `[TAS candidate] seed=${seed} profile=${cfg.name} solved=${sub.extra.solved} floor=${sub.extra.floor_reached} hp=${sub.extra.hp_remaining}/${sub.extra.hp_max} kills=${sub.extra.kills} turns=${sub.extra.turns} rej=${sub.extra.rejected_actions} score=${sub.final_score} verified=${sub.verified_double_run}`
        );
        if (
          !bestSub ||
          (sub.extra.solved && !bestSub.extra.solved) ||
          (sub.extra.solved === bestSub.extra.solved && sub.final_score > bestSub.final_score)
        ) {
          bestSub = sub;
        }
      }
      const outPath = path.join(outDir, `${GAME_ID}_tas_beam_lookahead_seed${seed}.json`);
      fs.writeFileSync(outPath, JSON.stringify(bestSub, null, 2) + "\n");
      results.push({ file: outPath, ...bestSub.extra, final_score: bestSub.final_score, verified_double_run: bestSub.verified_double_run });
    }
  }

  console.log("=== SUMMARY ===");
  for (const r of results) {
    console.log(JSON.stringify(r));
  }
}

if (require.main === module) main();
