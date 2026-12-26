#!/usr/bin/env node
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const REPO_URL = 'https://github.com/gddickinson/table_games';
const COMMIT_SHA = 'c6185a5621759fcf7ee2b9b04c076dee4c8bfeac';
const GAME_ID = 'ext_js_table_games';
const METRIC_LABEL = 'Seat 0 round net score (+1000 win bonus + hand points on win, 0 on exhaustive draw, -hand points on opponent win, extra -250 on deal-in; higher is better)';

const UPSTREAM_DIR = process.env.TABLE_GAMES_UPSTREAM_DIR
  ? path.resolve(process.env.TABLE_GAMES_UPSTREAM_DIR)
  : path.join(__dirname, 'upstream');
const OUT_DIR = process.env.TABLE_GAMES_OUT_DIR
  ? path.resolve(process.env.TABLE_GAMES_OUT_DIR)
  : path.join(__dirname, 'runs');

const realDateNow = Date.now.bind(Date);
const realPerfNow = (typeof performance !== 'undefined' && performance.now)
  ? performance.now.bind(performance)
  : () => realDateNow();
const origRandom = Math.random;

const MODS = [
  'constants', 'tile', 'wall', 'hand', 'scoring', 'player', 'dora',
  'shanten-table', 'ai-engine', 'ai-learning', 'ai', 'difficulty',
  'exploitative-ai', 'furiten', 'scoring-preview', 'hand-path',
  'hint-engine', 'python-bridge', 'stats', 'claude-player', 'headless'
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sha256(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

function installDomStubs() {
  global.window = global;
  global.MJ = {};
  global.document = {
    readyState: 'complete',
    addEventListener: () => {},
    getElementById: () => null,
    body: {},
    createElement: () => ({
      className: '',
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      appendChild() {},
      addEventListener() {},
      dataset: {},
      style: {},
      innerHTML: '',
      textContent: '',
      querySelectorAll() { return []; },
      querySelector() { return null; },
      outerHTML: '',
      title: ''
    }),
    querySelector: () => null,
    querySelectorAll: () => []
  };
  global.localStorage = {
    _data: {},
    getItem(k) { return this._data[k] || null; },
    setItem(k, v) { this._data[k] = v; }
  };
  global.requestAnimationFrame = (f) => setTimeout(f, 0);
}

function loadFreshUpstreamModules() {
  installDomStubs();
  const origLog = console.log;
  console.log = () => {};
  try {
    for (const m of MODS) {
      const p = path.join(UPSTREAM_DIR, 'js', `${m}.js`);
      delete require.cache[require.resolve(p)];
      require(p);
    }
  } finally {
    console.log = origLog;
  }
}

const DEALS = [
  { level_id: 'mahjong_deal_01_east_r1', seed: 101, round_num: 1, wind: 'east', dealer_seat: 0, description: 'East round 1 (Seat 0 dealer), flowers & riichi enabled' },
  { level_id: 'mahjong_deal_02_east_r2', seed: 202, round_num: 2, wind: 'east', dealer_seat: 1, description: 'East round 2 (Seat 1 dealer), flowers & riichi enabled' },
  { level_id: 'mahjong_deal_03_east_r3', seed: 303, round_num: 3, wind: 'east', dealer_seat: 2, description: 'East round 3 (Seat 2 dealer), flowers & riichi enabled' },
  { level_id: 'mahjong_deal_04_east_r4', seed: 404, round_num: 4, wind: 'east', dealer_seat: 3, description: 'East round 4 (Seat 3 dealer), flowers & riichi enabled' },
  { level_id: 'mahjong_deal_05_south_r1', seed: 505, round_num: 5, wind: 'south', dealer_seat: 0, description: 'South round 1 (Seat 0 dealer), flowers & riichi enabled' },
  { level_id: 'mahjong_deal_06_south_r2', seed: 606, round_num: 6, wind: 'south', dealer_seat: 1, description: 'South round 2 (Seat 1 dealer), flowers & riichi enabled' },
  { level_id: 'mahjong_deal_07_south_r3', seed: 707, round_num: 7, wind: 'south', dealer_seat: 2, description: 'South round 3 (Seat 2 dealer), flowers & riichi enabled' },
  { level_id: 'mahjong_deal_08_south_r4', seed: 808, round_num: 8, wind: 'south', dealer_seat: 3, description: 'South round 4 (Seat 3 dealer), flowers & riichi enabled' }
];

const POLICIES = [
  { agent_id: 'baseline_naive_discard_v1', tier: 'baseline' },
  { agent_id: 'tas_shanten_safe_v1', tier: 'tas' }
];

function computeNetScore(r) {
  if (r.draw) return 0;
  if (r.winner === 0) return 1000 + r.score;
  return -r.score - (r.dealInBy === 0 ? 250 : 0);
}

function runOnce(deal, policy) {
  let fakeNow = 1700000000000;
  let fakePerf = 0;
  Math.random = mulberry32(deal.seed);
  Date.now = () => (fakeNow += 1);
  if (typeof performance !== 'undefined') {
    performance.now = () => (fakePerf += 1);
  }

  let roundResult;
  const actions = [];
  let seat0Discards = 0;
  let seat0ClaimsOffered = 0;
  let seat0ClaimsAccepted = 0;
  let elapsedSec = 0;

  try {
    loadFreshUpstreamModules();
    const MJ = global.MJ;
    const Tile = MJ.Tile;
    const AIE = MJ.AIEngine;

    const tasWeights = {
      ...AIE.AIEngine.defaultWeights(),
      shanten: 1200,
      ukeire: 20,
      handValue: 10,
      defense: 950,
      aggressionBase: 0.68
    };
    const tasEngine = new AIE.AIEngine(tasWeights);

    const callback = (action, player, state, extraTile) => {
      const turn = state.turnCount || 0;
      if (action === 'discard') {
        let chosen = null;
        if (policy.tier === 'baseline') {
          const last = player.lastDrawnTile;
          const inHand = last && player.hand.concealed.find((t) => Tile.getId(t) === Tile.getId(last));
          chosen = inHand || player.hand.concealed[player.hand.concealed.length - 1] || null;
        } else {
          chosen = tasEngine.selectDiscard(player, state);
        }
        if (chosen) {
          seat0Discards += 1;
          actions.push(`t${turn}:discard:${Tile.getName(chosen)}`);
        }
        return chosen;
      }
      if (action === 'claim_pong' || action === 'claim_chow') {
        seat0ClaimsOffered += 1;
        let accept = false;
        if (policy.tier === 'tas') {
          const kind = action === 'claim_pong' ? 'pong' : 'chow';
          accept = !!tasEngine.shouldClaimMeld(player, extraTile, kind, state);
        }
        if (accept) seat0ClaimsAccepted += 1;
        actions.push(`t${turn}:${action}:${Tile.getName(extraTile)}:${accept ? 'yes' : 'no'}`);
        return accept;
      }
      return false;
    };

    const t0 = realPerfNow();
    const stats = new MJ.Stats.GameStats();
    const game = new MJ.Headless.HeadlessGame({
      verbose: false,
      playerTypes: ['claude', 'ai', 'ai', 'ai'],
      claudeCallback: callback,
      includeFlowers: true,
      riichiEnabled: true,
      maxRounds: 1
    });
    game.init(stats, null);
    roundResult = game.runRound(deal.round_num);
    elapsedSec = (realPerfNow() - t0) / 1000;
  } finally {
    Math.random = origRandom;
    Date.now = realDateNow;
    if (typeof performance !== 'undefined') performance.now = realPerfNow;
  }

  const solved = !roundResult.draw && roundResult.winner === 0;
  const finalScore = computeNetScore(roundResult);
  const outcome = roundResult.draw ? 'draw' : (solved ? 'win' : 'loss');

  const statePayload = {
    level_id: deal.level_id,
    seed: deal.seed,
    round_num: deal.round_num,
    wind: deal.wind,
    dealer_seat: deal.dealer_seat,
    outcome,
    winner: roundResult.winner,
    score: roundResult.score,
    net_score: finalScore,
    turns: roundResult.turns,
    wall_remaining: roundResult.wallRemaining,
    deal_in_by: roundResult.dealInBy,
    flowers: roundResult.flowers,
    breakdown: roundResult.breakdown.map((b) => ({ name: b.name, points: b.points })),
    seat0_discards: seat0Discards,
    seat0_claims_offered: seat0ClaimsOffered,
    seat0_claims_accepted: seat0ClaimsAccepted
  };

  const actionsSha = sha256(JSON.stringify(actions));
  const stateSha = sha256(JSON.stringify(statePayload));
  const detHash = sha256(`${GAME_ID}|${COMMIT_SHA}|${deal.level_id}|${deal.seed}|${policy.agent_id}|${actionsSha}|${stateSha}`);

  return {
    actions,
    roundResult,
    solved,
    finalScore,
    outcome,
    seat0Discards,
    seat0ClaimsOffered,
    seat0ClaimsAccepted,
    actionsSha,
    stateSha,
    detHash,
    elapsedSec
  };
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const verifiedAt = new Date(realDateNow()).toISOString();

  const summary = [];
  let mismatches = 0;

  for (const deal of DEALS) {
    for (const policy of POLICIES) {
      const r1 = runOnce(deal, policy);
      const r2 = runOnce(deal, policy);
      const match = (
        r1.detHash === r2.detHash &&
        r1.actionsSha === r2.actionsSha &&
        r1.stateSha === r2.stateSha
      );
      if (!match) {
        mismatches += 1;
        console.error(`MISMATCH for ${deal.level_id} / ${policy.agent_id}`);
      }

      const fileName = `${GAME_ID}_${deal.level_id}_${policy.agent_id}_seed${deal.seed}.json`;
      const payload = {
        schema_version: '1.0',
        game_id: GAME_ID,
        commit_sha: COMMIT_SHA,
        level_id: deal.level_id,
        rng_seed: deal.seed,
        tick_rate_hz: 1,
        actions: r1.actions,
        final_score: r1.finalScore,
        frames_or_moves: r1.seat0Discards,
        metric_label: METRIC_LABEL,
        higher_is_better: true,
        solved: r1.solved,
        determinism_hash: r1.detHash,
        agent_id: policy.agent_id,
        verified_at: verifiedAt,
        verified_double_run: match,
        notes: `Upstream ${REPO_URL} (MIT, commit ${COMMIT_SHA.slice(0, 12)}). 4-player Mahjong headless runner (run-headless.js modules). ${deal.description}, seed=${deal.seed}. outcome=${r1.outcome}, winner=${r1.roundResult.winner}, hand_score=${r1.roundResult.score}, net_score=${r1.finalScore}, solved=${r1.solved}, turns=${r1.roundResult.turns}, wall_remaining=${r1.roundResult.wallRemaining}, deal_in_by=${r1.roundResult.dealInBy}.`,
        extra: {
          upstream_repo: REPO_URL,
          license: 'MIT',
          agent_tier: policy.tier,
          ruleset: '4-player Mahjong (flowers + riichi, headless)',
          round_num: deal.round_num,
          wind: deal.wind,
          dealer_seat: deal.dealer_seat,
          description: deal.description,
          outcome: r1.outcome,
          winner_seat: r1.roundResult.winner,
          hand_score: r1.roundResult.score,
          deal_in_by: r1.roundResult.dealInBy,
          total_turns: r1.roundResult.turns,
          wall_remaining: r1.roundResult.wallRemaining,
          flowers: r1.roundResult.flowers,
          win_breakdown: r1.roundResult.breakdown,
          seat0_discards: r1.seat0Discards,
          seat0_claims_offered: r1.seat0ClaimsOffered,
          seat0_claims_accepted: r1.seat0ClaimsAccepted,
          opponent_policy: '3x upstream MJ.AIEngine.AIEngine (Seats 1-3)',
          solved: r1.solved,
          actions_sha256: r1.actionsSha,
          state_sha256: r1.stateSha,
          replay_verified: match,
          double_run_match: match,
          elapsed_sec: Number(r1.elapsedSec.toFixed(6))
        }
      };

      fs.writeFileSync(path.join(OUT_DIR, fileName), JSON.stringify(payload, null, 2) + '\n', 'utf8');
      summary.push({
        file: fileName,
        level_id: deal.level_id,
        seed: deal.seed,
        agent_id: policy.agent_id,
        tier: policy.tier,
        outcome: r1.outcome,
        winner: r1.roundResult.winner,
        hand_score: r1.roundResult.score,
        final_score: r1.finalScore,
        solved: r1.solved,
        turns: r1.roundResult.turns,
        discards: r1.seat0Discards,
        double_run_match: match,
        determinism_hash: r1.detHash,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha
      });
    }
  }

  fs.writeFileSync(path.join(OUT_DIR, '_summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ total_runs: summary.length, mismatches, summary }, null, 2));
  if (mismatches > 0) process.exit(1);
}

main();
