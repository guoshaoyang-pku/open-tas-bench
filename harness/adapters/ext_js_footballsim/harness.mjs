import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const DEFAULT_ENGINE_DIR =
  process.env.FOOTBALLSIM_DIR || "/tmp/open-tas-ext-batch38/eozgit__footballsim";

export const HALF_TICKS = 10000;
export const TOTAL_TICKS = HALF_TICKS * 2;
export const MAX_SUBS = 3;
export const COMMIT_SHA = "ea35bbd3";

// All formations define 11 slots [position, x, y] on the TOP half (pitchWidth=680, pitchHeight=1050).
// GK is always slot 0 at [340, 0]. Outfield coordinates stay strictly within x:[40,640], y:[40,520].
export const FORMATIONS = {
  "4-4-2": [
    ["GK", 340, 0],
    ["LB", 80, 80], ["CB", 230, 80], ["CB", 420, 80], ["RB", 600, 80],
    ["LM", 80, 270], ["CM", 230, 270], ["CM", 420, 270], ["RM", 600, 270],
    ["ST", 280, 500], ["ST", 440, 500],
  ],
  "4-3-3": [
    ["GK", 340, 0],
    ["LB", 90, 90], ["CB", 250, 80], ["CB", 430, 80], ["RB", 590, 90],
    ["CM", 180, 260], ["CM", 340, 240], ["CM", 500, 260],
    ["ST", 160, 490], ["ST", 340, 510], ["ST", 520, 490],
  ],
  "3-5-2": [
    ["GK", 340, 0],
    ["CB", 180, 90], ["CB", 340, 75], ["CB", 500, 90],
    ["LM", 70, 290], ["CM", 210, 250], ["CM", 340, 290], ["CM", 470, 250], ["RM", 610, 290],
    ["ST", 260, 505], ["ST", 420, 505],
  ],
  "4-2-3-1": [
    ["GK", 340, 0],
    ["LB", 85, 85], ["CB", 250, 75], ["CB", 430, 75], ["RB", 595, 85],
    ["CM", 250, 210], ["CM", 430, 210],
    ["LM", 120, 360], ["CM", 340, 355], ["RM", 560, 360],
    ["ST", 340, 510],
  ],
  "3-4-3": [
    ["GK", 340, 0],
    ["CB", 190, 95], ["CB", 340, 80], ["CB", 490, 95],
    ["LM", 80, 280], ["CM", 260, 265], ["CM", 420, 265], ["RM", 600, 280],
    ["ST", 170, 500], ["ST", 340, 515], ["ST", 510, 500],
  ],
  "5-3-2": [
    ["GK", 340, 0],
    ["LB", 70, 120], ["CB", 200, 85], ["CB", 340, 70], ["CB", 480, 85], ["RB", 610, 120],
    ["CM", 200, 270], ["CM", 340, 260], ["CM", 480, 270],
    ["ST", 270, 495], ["ST", 410, 495],
  ],
  "4-5-1": [
    ["GK", 340, 0],
    ["LB", 85, 90], ["CB", 250, 80], ["CB", 430, 80], ["RB", 595, 90],
    ["LM", 75, 290], ["CM", 205, 260], ["CM", 340, 240], ["CM", 475, 260], ["RM", 605, 290],
    ["ST", 340, 505],
  ],
  "4-1-4-1": [
    ["GK", 340, 0],
    ["LB", 85, 90], ["CB", 250, 80], ["CB", 430, 80], ["RB", 595, 90],
    ["CM", 340, 185],
    ["LM", 85, 340], ["CM", 250, 325], ["CM", 430, 325], ["RM", 595, 340],
    ["ST", 340, 510],
  ],
  "3-3-4": [
    ["GK", 340, 0],
    ["CB", 190, 95], ["CB", 340, 80], ["CB", 490, 95],
    ["CM", 180, 275], ["CM", 340, 260], ["CM", 500, 275],
    ["ST", 140, 495], ["ST", 275, 515], ["ST", 405, 515], ["ST", 540, 495],
  ],
  "2-4-4": [
    ["GK", 340, 0],
    ["CB", 230, 95], ["CB", 450, 95],
    ["LM", 90, 285], ["CM", 260, 275], ["CM", 420, 275], ["RM", 590, 285],
    ["ST", 150, 495], ["ST", 275, 515], ["ST", 405, 515], ["ST", 530, 495],
  ],
  "4-4-2-press": [
    ["GK", 340, 0],
    ["LB", 100, 190], ["CB", 255, 175], ["CB", 425, 175], ["RB", 580, 190],
    ["LM", 95, 370], ["CM", 260, 360], ["CM", 420, 360], ["RM", 585, 370],
    ["ST", 270, 515], ["ST", 410, 515],
  ],
  "4-4-2-low": [
    ["GK", 340, 0],
    ["LB", 110, 55], ["CB", 265, 50], ["CB", 415, 50], ["RB", 570, 55],
    ["LM", 105, 175], ["CM", 260, 170], ["CM", 420, 170], ["RM", 575, 175],
    ["ST", 280, 390], ["ST", 400, 390],
  ],
  "3-5-2-press": [
    ["GK", 340, 0],
    ["CB", 200, 185], ["CB", 340, 170], ["CB", 480, 185],
    ["LM", 85, 360], ["CM", 220, 330], ["CM", 340, 355], ["CM", 460, 330], ["RM", 595, 360],
    ["ST", 285, 515], ["ST", 395, 515],
  ],
  "4-2-4-narrow": [
    ["GK", 340, 0],
    ["LB", 110, 110], ["CB", 260, 90], ["CB", 420, 90], ["RB", 570, 110],
    ["CM", 260, 260], ["CM", 420, 260],
    ["ST", 220, 485], ["ST", 300, 515], ["ST", 380, 515], ["ST", 460, 485],
  ],
  "5-4-1-compact": [
    ["GK", 340, 0],
    ["LB", 130, 80], ["CB", 235, 65], ["CB", 340, 60], ["CB", 445, 65], ["RB", 550, 80],
    ["LM", 130, 225], ["CM", 270, 215], ["CM", 410, 215], ["RM", 550, 225],
    ["ST", 340, 450],
  ],
  "2-3-5-blitz": [
    ["GK", 340, 0],
    ["CB", 240, 140], ["CB", 440, 140],
    ["CM", 180, 310], ["CM", 340, 300], ["CM", 500, 310],
    ["ST", 150, 505], ["ST", 245, 515], ["ST", 340, 520], ["ST", 435, 515], ["ST", 530, 505],
  ],
};

let cachedEngine = null;
let cachedDefaults = null;

export async function loadEngine(engineDir = DEFAULT_ENGINE_DIR) {
  if (cachedEngine) return { ...cachedEngine, ...cachedDefaults };
  const engineUrl = pathToFileURL(path.join(engineDir, "dist/engine.js")).href;
  const commonUrl = pathToFileURL(path.join(engineDir, "dist/lib/common.js")).href;
  const engineMod = await import(engineUrl);
  const commonMod = await import(commonUrl);
  cachedEngine = {
    initiateGame: engineMod.initiateGame,
    playIteration: engineMod.playIteration,
    startSecondHalf: engineMod.startSecondHalf,
    setMatchSeed: commonMod.setMatchSeed,
  };
  const cfgDir = path.join(engineDir, "src/init_config");
  cachedDefaults = {
    pitch: JSON.parse(fs.readFileSync(path.join(cfgDir, "pitch.json"), "utf8")),
    team1: JSON.parse(fs.readFileSync(path.join(cfgDir, "team1.json"), "utf8")),
    team2: JSON.parse(fs.readFileSync(path.join(cfgDir, "team2.json"), "utf8")),
  };
  return { ...cachedEngine, ...cachedDefaults };
}

export function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function getTeamSide(team, pitchHeight) {
  const gk = team.players[0];
  return gk.originPOS[1] < pitchHeight / 2 ? "top" : "bottom";
}

function applyFormationToTeam(team, formationName, pitchHeight, moveCurrentPos = false) {
  const slots = FORMATIONS[formationName];
  if (!slots) throw new Error(`Unknown formation: ${formationName}`);
  const isTop = getTeamSide(team, pitchHeight) === "top";
  for (let i = 0; i < 11; i++) {
    const [pos, x, y] = slots[i];
    const mappedY = isTop ? y : pitchHeight - y;
    const p = team.players[i];
    p.position = pos;
    p.originPOS = [x, mappedY];
    if (moveCurrentPos) {
      p.currentPOS = [x, mappedY];
      p.intentPOS = [x, mappedY];
    }
  }
}

function applyFormationToPreGameTeam(team, formationName) {
  const slots = FORMATIONS[formationName];
  if (!slots) throw new Error(`Unknown formation: ${formationName}`);
  for (let i = 0; i < 11; i++) {
    const [pos, x, y] = slots[i];
    team.players[i].position = pos;
    team.players[i].currentPOS = [x, y];
  }
}

// Fair substitution: replaces a tired player with a fresh (fitness 100) bench player
// possessing baseline ThisTeam 20-tier skills (no stat inflation above starter baseline).
function applyLegalSub(team, slotIdx, subNumber) {
  const p = team.players[slotIdx];
  if (!p) return false;
  p.name = `Bench Sub ${subNumber}`;
  p.fitness = 100;
  p.injured = false;
  p.skill = {
    passing: 20,
    shooting: 20,
    tackling: 20,
    saving: 20,
    agility: 20,
    strength: 20,
    penalty_taking: 20,
    jumping: 20,
  };
  p.rating = "75";
  return true;
}

function normalizeShots(shots) {
  if (typeof shots === "number") return { total: shots, on: 0, off: shots };
  return {
    total: Number(shots?.total ?? 0),
    on: Number(shots?.on ?? 0),
    off: Number(shots?.off ?? 0),
  };
}

/**
 * Action format: array of strings:
 *   "t=<tick>:formation:<name>"
 *   "t=<tick>:tempo:<attack|defend|default>"
 *   "t=<tick>:sub:<slotIdx>"
 *   "t=<tick>:swap:<idxA>:<idxB>"
 */
export function parseAction(str) {
  const parts = String(str).split(":");
  const tickPart = parts[0];
  const tick = tickPart.startsWith("t=") ? Number(tickPart.slice(2)) : 0;
  const cmd = parts[1];
  const args = parts.slice(2);
  return { tick, cmd, args };
}

export async function runMatch({ seed, actions = [], halfTicks = HALF_TICKS, engineDir = DEFAULT_ENGINE_DIR }) {
  const { initiateGame, playIteration, startSecondHalf, setMatchSeed, pitch, team1, team2 } =
    await loadEngine(engineDir);

  const pitchCfg = structuredClone(pitch);
  const t1 = structuredClone(team1);
  const t2 = structuredClone(team2);

  const parsed = actions.map(parseAction);
  const preKickoff = parsed.filter((a) => a.tick === 0 && a.cmd === "formation");
  if (preKickoff.length > 0) {
    applyFormationToPreGameTeam(t1, preKickoff[preKickoff.length - 1].args[0]);
  }

  // Group in-match actions by tick
  const byTick = new Map();
  for (const a of parsed) {
    if (a.tick === 0 && a.cmd === "formation") continue;
    if (!byTick.has(a.tick)) byTick.set(a.tick, []);
    byTick.get(a.tick).push(a);
  }

  setMatchSeed(seed);
  let md = initiateGame(t1, t2, pitchCfg);
  const pitchHeight = md.pitchSize[1];
  const isKoTeam = md.kickOffTeam.name === "ThisTeam";
  const getUs = (m) => (isKoTeam ? m.kickOffTeam : m.secondTeam);
  const getOurStats = (m) => (isKoTeam ? m.kickOffTeamStatistics : m.secondTeamStatistics);
  const getOppStats = (m) => (isKoTeam ? m.secondTeamStatistics : m.kickOffTeamStatistics);

  let subsUsed = 0;
  const appliedSubs = [];

  const execTickActions = (tick, isStartOfHalf = false) => {
    const list = byTick.get(tick);
    if (!list) return;
    const us = getUs(md);
    for (const a of list) {
      if (a.cmd === "formation") {
        applyFormationToTeam(us, a.args[0], pitchHeight, isStartOfHalf);
      } else if (a.cmd === "tempo") {
        const mode = a.args[0];
        if (mode === "attack" || mode === "defend" || mode === "none") {
          us.intent = mode;
        }
      } else if (a.cmd === "sub") {
        if (subsUsed < MAX_SUBS) {
          const slotIdx = Number(a.args[0]);
          if (Number.isInteger(slotIdx) && slotIdx >= 1 && slotIdx <= 10) {
            if (applyLegalSub(us, slotIdx, subsUsed + 1)) {
              subsUsed++;
              appliedSubs.push({ tick, slotIdx, subNumber: subsUsed });
            }
          }
        }
      } else if (a.cmd === "swap") {
        const i1 = Number(a.args[0]);
        const i2 = Number(a.args[1]);
        if (i1 >= 1 && i1 <= 10 && i2 >= 1 && i2 <= 10 && i1 !== i2) {
          const p1 = us.players[i1];
          const p2 = us.players[i2];
          const tmpPos = p1.position;
          const tmpOrigin = [...p1.originPOS];
          p1.position = p2.position;
          p1.originPOS = [...p2.originPOS];
          p2.position = tmpPos;
          p2.originPOS = tmpOrigin;
        }
      }
    }
  };

  let htScore = null;
  for (let t = 0; t < halfTicks; t++) {
    execTickActions(t, t === 0);
    md = playIteration(md);
  }
  const htOur = getOurStats(md).goals;
  const htOpp = getOppStats(md).goals;
  htScore = [htOur, htOpp];

  md = startSecondHalf(md);
  for (let t = halfTicks; t < halfTicks * 2; t++) {
    execTickActions(t, t === halfTicks);
    md = playIteration(md);
  }

  const ourStats = getOurStats(md);
  const oppStats = getOppStats(md);
  const ourShots = normalizeShots(ourStats.shots);
  const oppShots = normalizeShots(oppStats.shots);
  const goalsFor = Number(ourStats.goals);
  const goalsAgainst = Number(oppStats.goals);
  const goalDiff = goalsFor - goalsAgainst;
  const us = getUs(md);
  const avgFitnessEnd = Number(
    (us.players.reduce((s, p) => s + Number(p.fitness), 0) / us.players.length).toFixed(2)
  );

  const canonicalState = {
    seed,
    total_ticks: halfTicks * 2,
    ko_team: md.kickOffTeam.name,
    ht_score: htScore,
    goals_for: goalsFor,
    goals_against: goalsAgainst,
    goal_diff: goalDiff,
    our_shots: ourShots,
    opp_shots: oppShots,
    our_corners: ourStats.corners,
    opp_corners: oppStats.corners,
    our_freekicks: ourStats.freekicks,
    opp_freekicks: oppStats.freekicks,
    our_penalties: ourStats.penalties,
    opp_penalties: oppStats.penalties,
    our_fouls: ourStats.fouls,
    opp_fouls: oppStats.fouls,
    ball_pos: md.ball.position.map((v) => Number(Number(v).toFixed(4))),
    players_ko: md.kickOffTeam.players.map((p) => ({
      n: p.name,
      p: p.position,
      xy: p.currentPOS.map((v) => (typeof v === "number" ? Number(v.toFixed(4)) : v)),
      f: Number(Number(p.fitness).toFixed(4)),
      g: p.stats.goals,
      s: p.stats.shots.total,
    })),
    players_sec: md.secondTeam.players.map((p) => ({
      n: p.name,
      p: p.position,
      xy: p.currentPOS.map((v) => (typeof v === "number" ? Number(v.toFixed(4)) : v)),
      f: Number(Number(p.fitness).toFixed(4)),
      g: p.stats.goals,
      s: p.stats.shots.total,
    })),
    actions_sha256: sha256(JSON.stringify(actions)),
  };

  return {
    seed,
    total_ticks: halfTicks * 2,
    ko_team: md.kickOffTeam.name,
    ht_score: htScore,
    goals_for: goalsFor,
    goals_against: goalsAgainst,
    goal_diff: goalDiff,
    result: goalDiff > 0 ? "win" : goalDiff < 0 ? "loss" : "draw",
    our_shots: ourShots,
    opp_shots: oppShots,
    our_corners: ourStats.corners,
    opp_corners: oppStats.corners,
    our_freekicks: ourStats.freekicks,
    opp_freekicks: oppStats.freekicks,
    our_penalties: ourStats.penalties,
    opp_penalties: oppStats.opp_penalties ?? oppStats.penalties,
    our_fouls: ourStats.fouls,
    opp_fouls: oppStats.fouls,
    subs_used: subsUsed,
    applied_subs: appliedSubs,
    avg_fitness_end: avgFitnessEnd,
    actions_sha256: canonicalState.actions_sha256,
    determinism_hash: sha256(JSON.stringify(canonicalState)),
  };
}

// CLI mode: node harness.mjs --replay <path> [--verify]
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const replayIdx = args.indexOf("--replay");
  const verify = args.includes("--verify");
  if (replayIdx === -1 || !args[replayIdx + 1]) {
    console.error("Usage: node harness.mjs --replay <replay.json> [--verify]");
    process.exit(1);
  }
  const replayPath = args[replayIdx + 1];
  const replay = JSON.parse(fs.readFileSync(replayPath, "utf8"));
  const r1 = await runMatch({
    seed: replay.rng_seed,
    actions: replay.actions,
    halfTicks: Math.floor((replay.frames_or_moves || TOTAL_TICKS) / 2),
  });
  if (verify) {
    const r2 = await runMatch({
      seed: replay.rng_seed,
      actions: replay.actions,
      halfTicks: Math.floor((replay.frames_or_moves || TOTAL_TICKS) / 2),
    });
    const ok =
      r1.determinism_hash === r2.determinism_hash &&
      r1.actions_sha256 === r2.actions_sha256 &&
      r1.goal_diff === r2.goal_diff &&
      r1.determinism_hash === replay.determinism_hash;
    console.log(JSON.stringify({ ok, file: replayPath, r1, r2_hash: r2.determinism_hash }, null, 2));
    if (!ok) process.exit(2);
  } else {
    console.log(JSON.stringify(r1, null, 2));
  }
}
