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

// Exact Mulberry32 cloneable PRNG (matches harness.js)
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
  const rngState = G.rnd.getState();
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

function macroEval(G, targetEnding) {
  if (G.state === "dead") return -1e9;
  const f = G.floor || 1;
  const floorsLeft = Math.max(0, 9 - f);
  let sc = computeScore(G);
  sc += (G.max || 9) * 20;
  sc += (G.dmg || 2) * (18 + floorsLeft * 14);
  sc += (G.catDmg || 1) * (10 + floorsLeft * 6);
  sc += (G.pot || 0) * (G.hp < G.max ? 30 : 22);
  sc += (G.shield || 0) * 18;
  sc += (G.helm || 0) * 16;
  if (G.boons) {
    if (G.boons.harvest) sc += 25 + floorsLeft * 10;
    if (G.boons.heart) sc += 20;
    if (G.boons.blood) sc += 15 + floorsLeft * 8;
    if (G.boons.hell) sc += 15 + floorsLeft * 8;
    if (G.boons.trade) sc += 12 + floorsLeft * 6;
    if (G.boons.haste) sc += 10 + floorsLeft * 5;
    if (G.boons.claws) sc += 10 + floorsLeft * 5;
    if (G.boons.ward) sc += 14 + floorsLeft * 4;
    if (G.boons.hearth) sc += 14 + floorsLeft * 4;
    if (G.boons.loyal) sc += 12 + floorsLeft * 4;
  }
  if (G.active) sc += 18;
  if (G.passive) sc += 18;
  if (G.snack) sc += 10;
  if (G.hp <= 2) sc -= 80;
  else if (G.hp <= 4) sc -= 25;
  if (targetEnding && f >= 6) {
    const e = E.ending(G);
    if (e === targetEnding) sc += 120;
    else sc -= 60;
  }
  return sc;
}

function chooseFloorTarget(G, mode) {
  const mini = (G.foes || []).find((e) => !e.down && !e.ally && E.FOES[e.k] && E.FOES[e.k].mini);
  const boss = (G.foes || []).find((e) => !e.down && !e.ally && E.FOES[e.k] && E.FOES[e.k].boss);
  if (boss) return boss;
  if (mini) return mini;

  const d0 = E.field(G, G.p.x, G.p.y, true);
  const gm = (G.foes || []).find((e) => !e.down && !e.ally && e.k === "gold_mouse" && d0[e.y][e.x] < 99);
  if (gm) return gm;

  if (mode === "rush") {
    return G.stairs;
  }

  const items = (G.items || []).filter((i) => d0[i.y][i.x] < 99);
  if (items.length > 0) {
    let bestItem = null;
    let bestVal = -1e9;
    for (const i of items) {
      const dist = d0[i.y][i.x];
      let val = 0;
      if (i.k === "coin") val = 10;
      else if (i.k === "heal" || i.k === "snack") val = G.hp < G.max ? 40 : 4;
      else if (i.k === "pot") val = 35;
      else if (i.k === "trinket") val = 35;
      else if (i.k === "diary") val = 5;
      else val = 8;
      const net = val - dist * 1.4;
      if (net > bestVal && (mode === "sweep" ? net > -4 : net > 1.5)) {
        bestVal = net;
        bestItem = i;
      }
    }
    if (bestItem) return bestItem;
  }

  const foes = (G.foes || []).filter((e) => !e.down && !e.ally && d0[e.y][e.x] < 99);
  if (foes.length > 0 && (mode === "sweep" || mode === "value")) {
    let bestFoe = null;
    let bestVal = -1e9;
    for (const e of foes) {
      const dist = d0[e.y][e.x];
      const info = E.FOES[e.k] || { hp: 3, c: 1 };
      let val = 15 + info.c * 5;
      if (e.k === "dust_bunny") val += 22;
      if (e.k === "cupcake") val += 14;
      if (e.loot) val += e.loot * 5;
      const turnCost = dist + Math.ceil(e.hp / Math.max(1, G.dmg || 2));
      const net = val - turnCost * (mode === "sweep" ? 1.1 : 1.8);
      if (net > bestVal && (mode === "sweep" || net > 4)) {
        bestVal = net;
        bestFoe = e;
      }
    }
    if (bestFoe && (G.hp >= 4 || mode === "value")) return bestFoe;
  }

  return G.stairs;
}

function evalPlayState(G, targetFloor, distField, mode) {
  if (G.state === "dead") return -1e9;
  if (G.state === "win") return 1e9 + computeScore(G) * 100;
  if (G.state === "memory") return 700000 + macroEval(G, null) * 10;
  if (G.state === "boon") return 600000 + macroEval(G, null) * 10;
  if (G.state === "find" || G.state === "diary") return 500000 + macroEval(G, null) * 10;

  let sc = 0;
  sc += (G.floor - targetFloor) * 90000;
  sc += G.kills * 150;
  sc += G.earned * 50;
  sc += G.hp * 290;
  sc += (G.max || 9) * 160;
  sc -= (G.turn || 0) * 12;

  sc += (G.shield || 0) * 200;
  sc += (G.helm || 0) * 160;
  sc += (G.pot || 0) * 270;
  sc += (G.rage || 0) * 60;
  if (G.snack) sc += 90;
  if (G.active) sc += 140;
  if (G.passive) sc += 160;

  if (G.marks && G.marks.some((m) => m.x === G.p.x && m.y === G.p.y)) sc -= 1800;

  if (G.hp <= 1) sc -= 2500;
  else if (G.hp <= 2) sc -= 1000;
  else if (G.hp <= 3) sc -= 400;

  let bossHp = 0;
  let miniHp = 0;
  let adjDmg = 0;
  for (const e of G.foes || []) {
    if (e.down || e.ally) continue;
    const info = E.FOES[e.k] || { hp: 3, c: 1, dmg: 1 };
    if (info.boss) bossHp += Math.max(0, e.hp);
    else if (info.mini) miniHp += Math.max(0, e.hp);
    else {
      sc -= Math.max(0, e.hp) * (mode === "sweep" ? 32 : 14);
      if (Math.abs(e.x - G.p.x) + Math.abs(e.y - G.p.y) === 1) adjDmg += info.dmg || 0;
    }
  }
  sc -= bossHp * 110;
  sc -= miniHp * 90;
  if (G.hp <= adjDmg + 1) sc -= 350;

  if (distField && distField[G.p.y] && distField[G.p.y][G.p.x] < 99) {
    sc -= distField[G.p.y][G.p.x] * (mode === "rush" ? 34 : mode === "sweep" ? 24 : 26);
  }
  return sc;
}

function stateSig(G) {
  let fsum = 0;
  for (const e of G.foes || []) {
    if (!e.down && !e.ally) fsum += e.x * 13 + e.y * 31 + e.hp * 97;
  }
  return `${G.state}|${G.p.x},${G.p.y}|${G.hp}|${G.shield}|${G.pot}|${G.kills}|${G.earned}|${G.foes.length}|${fsum}|${G.items.length}`;
}

function choosePlayAction(G, mode, combatDepth, exploreDepth, beamWidth) {
  const targetFloor = G.floor;
  const target = chooseFloorTarget(G, mode);
  const distField = target ? E.field(G, target.x, target.y, true) : null;
  const cands = getCandidatePlayActions(G);
  const adjFoes = (G.foes || []).filter(
    (e) => !e.down && !e.ally && Math.abs(e.x - G.p.x) + Math.abs(e.y - G.p.y) <= 3
  );
  const inCombat = adjFoes.length > 0 || G.boss || (G.marks && G.marks.length > 0);
  const depth = inCombat ? combatDepth : exploreDepth;
  const width = inCombat ? beamWidth : Math.max(6, Math.floor(beamWidth / 2));

  let beam = [];
  for (const tok of cands) {
    const cg = cloneGame(G);
    if (!applyAction(cg, tok)) continue;
    const sc = evalPlayState(cg, targetFloor, distField, mode);
    beam.push({ G: cg, first: tok, sc });
  }
  if (!beam.length) return "W";
  beam.sort((a, b) => b.sc - a.sc);
  beam = beam.slice(0, width);

  for (let step = 1; step < depth; step++) {
    const seen = new Set();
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
        const sig = stateSig(cg);
        const sc = evalPlayState(cg, targetFloor, distField, mode);
        if (!seen.has(sig) || sc > 400000) {
          seen.add(sig);
          next.push({ G: cg, first: node.first, sc });
        }
      }
    }
    if (!next.length) break;
    next.sort((a, b) => b.sc - a.sc);
    beam = next.slice(0, width);
    if (beam[0].sc > 500000) break;
  }
  return beam[0].first;
}

function playOutFloor(startG, startActions, cfg) {
  const G = cloneGame(startG);
  const actions = startActions.slice();
  const floor0 = G.floor;
  let floorTurns = 0;
  const maxFloorTurns = cfg.maxFloorTurns || 100;

  while (actions.length < MAX_ACTIONS && G.state !== "win" && G.state !== "dead" && G.state !== "boon") {
    if (G.state === "play") {
      floorTurns++;
      if (floorTurns > maxFloorTurns + 60) break;
      const effMode = floorTurns > maxFloorTurns ? "rush" : cfg.mode;
      const tok = choosePlayAction(G, effMode, cfg.combatDepth, cfg.exploreDepth, cfg.beamWidth);
      if (!applyAction(G, tok)) {
        applyAction(G, "W");
        actions.push("W");
      } else {
        actions.push(tok);
      }
      if (G.floor !== floor0) break;
    } else if (G.state === "memory") {
      applyAction(G, "MEM");
      actions.push("MEM");
    } else if (G.state === "find" || G.state === "diary") {
      if (G.state === "diary") {
        applyAction(G, "GO:1");
        actions.push("GO:1");
      } else {
        const g1 = cloneGame(G);
        const g0 = cloneGame(G);
        applyAction(g1, "GO:1");
        applyAction(g0, "GO:0");
        const tok = macroEval(g1, null) >= macroEval(g0, null) ? "GO:1" : "GO:0";
        applyAction(G, tok);
        actions.push(tok);
      }
    } else {
      break;
    }
    G.ev = [];
    G.log = [];
  }
  return { G, actions };
}

function expandIntermission(node, targetEnding, maxBranches) {
  const results = [];
  const cgBase = cloneGame(node.G);
  const offered = E.offer(cgBase);

  for (let i = 0; i < offered.length; i++) {
    const bKey = offered[i];
    const g1 = cloneGame(node.G);
    const a1 = node.actions.slice();
    if (!applyAction(g1, "BOON:" + i)) continue;
    a1.push("BOON:" + i);

    if (g1.floor % 2 === 0) {
      const gm = cloneGame(g1);
      const am = a1.slice();
      if (applyAction(gm, "MEET")) {
        am.push("MEET");
        const evStack = [{ G: gm, actions: am, depth: 0 }];
        const evDone = [];
        while (evStack.length) {
          const cur = evStack.pop();
          if (cur.G.state !== "event" || !cur.G.event || cur.depth >= 2) {
            const gs = cloneGame(cur.G);
            const as = cur.actions.slice();
            if (gs.state === "event") {
              applyAction(gs, "EVT:SKIP");
              as.push("EVT:SKIP");
            }
            evDone.push({ G: gs, actions: as });
            continue;
          }
          const opts = cur.G.event.o || [];
          for (let oi = 0; oi < opts.length; oi++) {
            if (!E.canTake(cur.G, opts[oi])) continue;
            const gn = cloneGame(cur.G);
            const an = cur.actions.slice();
            if (applyAction(gn, "EVT:" + oi)) {
              an.push("EVT:" + oi);
              evStack.push({ G: gn, actions: an, depth: cur.depth + 1 });
            }
          }
          const gskip = cloneGame(cur.G);
          const askip = cur.actions.slice();
          applyAction(gskip, "EVT:SKIP");
          askip.push("EVT:SKIP");
          evDone.push({ G: gskip, actions: askip });
        }
        evDone.sort((x, y) => macroEval(y.G, targetEnding) - macroEval(x.G, targetEnding));
        for (const ed of evDone.slice(0, 2)) {
          const gd = cloneGame(ed.G);
          const ad = ed.actions.slice();
          if (applyAction(gd, "DESC")) {
            ad.push("DESC");
            results.push({ G: gd, actions: ad, score: macroEval(gd, targetEnding), boon: bKey });
          }
        }
      }
    }

    const gd = cloneGame(g1);
    const ad = a1.slice();
    if (applyAction(gd, "DESC")) {
      ad.push("DESC");
      results.push({ G: gd, actions: ad, score: macroEval(gd, targetEnding), boon: bKey });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, maxBranches);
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
    notes: `${agentId} floor=${G.floor}/9, hp=${G.hp}/${G.max}, kills=${G.kills}, earned=${G.earned}, turns=${G.turn}, trophies=${trophies.length}, ending=${ending}, end_reason=${endReason}${notesExtra ? ", " + notesExtra : ""}`,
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

function solveSeed(seed, targetEnding, outDir) {
  const t0 = Date.now();
  const rng = makeRng(seed);
  const meta = E.newMeta();
  const G0 = E.newRun(meta, rng);

  const FLOOR_BEAM = parseInt(process.env.FLOOR_BEAM || "14", 10);
  const FLOOR_PROFILES = [
    { name: "sweep_d4_b14", mode: "sweep", combatDepth: 4, exploreDepth: 2, beamWidth: 14, maxFloorTurns: 70 },
    { name: "value_d4_b16", mode: "value", combatDepth: 4, exploreDepth: 2, beamWidth: 16, maxFloorTurns: 65 },
    { name: "rush_d4_b14", mode: "rush", combatDepth: 4, exploreDepth: 2, beamWidth: 14, maxFloorTurns: 55 },
  ];
  const BOSS_PROFILES = [
    { name: "boss_d4_b18", mode: "value", combatDepth: 4, exploreDepth: 2, beamWidth: 18, maxFloorTurns: 110 },
    { name: "boss_d5_b16", mode: "rush", combatDepth: 5, exploreDepth: 2, beamWidth: 16, maxFloorTurns: 110 },
  ];

  let beam = [{ G: G0, actions: [], score: 0 }];
  let bestWin = null;
  let bestWinAnyEnding = null;

  for (let floor = 1; floor <= 9; floor++) {
    const isBoss = floor === 3 || floor === 6 || floor === 9;
    const profiles = isBoss ? BOSS_PROFILES : FLOOR_PROFILES;
    const nextFloorBoons = [];
    const tF = Date.now();

    for (const node of beam) {
      if (node.G.state !== "play") continue;
      for (const cfg of profiles) {
        const res = playOutFloor(node.G, node.actions, cfg);
        if (res.G.state === "win") {
          const sc = computeScore(res.G);
          const end = E.ending(res.G);
          if (!bestWinAnyEnding || sc > bestWinAnyEnding.score) {
            bestWinAnyEnding = { actions: res.actions, score: sc, ending: end, G: res.G };
          }
          if ((!targetEnding || end === targetEnding) && (!bestWin || sc > bestWin.score)) {
            bestWin = { actions: res.actions, score: sc, ending: end, G: res.G };
          }
        } else if (res.G.state === "boon") {
          nextFloorBoons.push({ G: res.G, actions: res.actions, score: macroEval(res.G, targetEnding) });
        }
      }
    }

    if (floor === 9) break;

    nextFloorBoons.sort((a, b) => b.score - a.score);
    const dedup = [];
    const seen = new Set();
    for (const n of nextFloorBoons) {
      const k = `${n.G.hp}|${n.G.max}|${n.G.kills}|${n.G.earned}|${n.G.turn}|${Object.keys(n.G.boons).sort().join(",")}|${n.G.active || ""}|${n.G.passive || ""}`;
      if (!seen.has(k)) {
        seen.add(k);
        dedup.push(n);
      }
    }
    const topBoons = dedup.slice(0, FLOOR_BEAM);

    const nextStarts = [];
    for (const bnode of topBoons) {
      const branches = expandIntermission(bnode, targetEnding, 3);
      for (const br of branches) nextStarts.push(br);
    }
    nextStarts.sort((a, b) => b.score - a.score);
    const seenStart = new Set();
    beam = [];
    for (const ns of nextStarts) {
      const k = `${ns.G.hp}|${ns.G.max}|${ns.G.kills}|${ns.G.earned}|${ns.G.turn}|${Object.keys(ns.G.boons).sort().join(",")}|${ns.G.dmg}|${ns.G.rnd.getState()}`;
      if (!seenStart.has(k)) {
        seenStart.add(k);
        beam.push(ns);
        if (beam.length >= FLOOR_BEAM) break;
      }
    }
    const elapsedF = ((Date.now() - tF) / 1000).toFixed(1);
    const top = beam[0];
    console.log(
      `[seed=${seed} target=${targetEnding}] Floor ${floor} done in ${elapsedF}s | boons=${topBoons.length} nextBeam=${beam.length} | top: hp=${top ? top.G.hp + "/" + top.G.max : "-"} kills=${top ? top.G.kills : "-"} earned=${top ? top.G.earned : "-"} turns=${top ? top.G.turn : "-"} rawScore=${top ? computeScore(top.G) : "-"}`
    );
    if (!beam.length) break;
  }

  const chosen = bestWin || bestWinAnyEnding;
  const elapsedSec = (Date.now() - t0) / 1000;
  if (!chosen) {
    console.log(`[seed=${seed}] NO WIN FOUND in ${elapsedSec.toFixed(1)}s`);
    return null;
  }

  const sub = buildSubmission({
    seed,
    agentId: "tas_floor_beam_v2",
    agentTier: "tas",
    actions: chosen.actions,
    elapsedSec,
    notesExtra: `target_ending=${targetEnding || "any"}, floor_beam=${FLOOR_BEAM}`,
  });
  const outPath = path.join(outDir, `${GAME_ID}_tas_floor_beam_v2_seed${seed}.json`);
  fs.writeFileSync(outPath, JSON.stringify(sub, null, 2) + "\n");
  console.log(
    `=== WIN seed=${seed} ending=${sub.extra.ending} score=${sub.final_score} turns=${sub.extra.turns} kills=${sub.extra.kills} hp=${sub.extra.hp_remaining}/${sub.extra.hp_max} earned=${sub.extra.coins_earned} hits=${sub.extra.hits_taken} actions=${sub.frames_or_moves} verified=${sub.verified_double_run} elapsed=${elapsedSec.toFixed(1)}s ===`
  );
  return sub;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const seed = parseInt(args[0] || "42", 10);
  const targetEnding = args[1] || (seed === 42 ? "mighty" : "wise");
  const outDir = args[2] || "/tmp/open-tas-bench/submissions/runs";
  fs.mkdirSync(outDir, { recursive: true });
  solveSeed(seed, targetEnding, outDir);
}
