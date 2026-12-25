import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createVampireEnv, PINNED_SHA, TICK_RATE_HZ } from './adapter.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions/runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const GAME_ID = 'ext_vampire_survivors';
const STAGE_ID = 'crypt';
const DIFFICULTY = 'nightmare';
const MAX_TICKS = 15600; // 260s @ 60 Hz (past Sunken Crypt Reaper spawn at 240s)
const LEVEL_ID = 'crypt_nightmare_reaper_clear';
const SEED = 42;

const UPGRADE_PRIORITY = {
  soul_drain: 100,
  frost_nova: 95,
  garlic: 92,
  orbit: 90,
  magic_wand: 88,
  lightning: 85,
  knife: 82,
  boomerang: 80,
  mine: 76,
  whip: 75,
  damage_reduction: 94,
  recovery: 90,
  max_hp: 88,
  armor: 86,
  dodge: 84,
  cooldown: 82,
  might: 80,
  movespeed: 78,
  area: 74,
  magnet: 70,
  magnet_plus: 72,
  growth: 68,
  luck: 60,
};

function vecToDirToken(vx, vy) {
  if (Math.hypot(vx, vy) < 0.08) return 'N';
  const angle = Math.atan2(vy, vx);
  // Quantize to 8 directions
  const oct = Math.round(angle / (Math.PI / 4));
  switch (oct) {
    case 0: return 'R';
    case 1: return 'DR';
    case 2: return 'D';
    case 3: return 'DL';
    case 4:
    case -4: return 'L';
    case -3: return 'UL';
    case -2: return 'U';
    case -1: return 'UR';
    default: return 'N';
  }
}

function chooseUpgradeIndex(choices) {
  if (!choices || choices.length === 0) return 0;
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < choices.length; i++) {
    const c = choices[i];
    const base = UPGRADE_PRIORITY[c.id] ?? 50;
    const bonus = c.type === 'weapon' ? 6 : 0;
    const s = base + bonus;
    if (s > bestScore) {
      bestScore = s;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function makeScriptedKitingPolicy() {
  return (env, state) => {
    const info = env.getEntitiesForPolicy();
    const { px, py, arenaW, arenaH, enemies, enemyProjectiles, orbs, pendingChoices } = info;

    let fx = 0;
    let fy = 0;

    // Find nearest enemy for combat spacing (keep at weapon sweet spot ~75px when healthy)
    let nearest = null;
    let minEnemyDist = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(px - e.x, py - e.y);
      if (d < minEnemyDist) {
        minEnemyDist = d;
        nearest = e;
      }
    }

    // Strong inverse-square repulsion from enemies closer than safety radius
    const safeRadius = state.hp < state.maxHp * 0.5 ? 110 : 62;
    for (const e of enemies) {
      const dx = px - e.x;
      const dy = py - e.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < safeRadius) {
        const w = (e.boss ? 4.0 : 1.6) * (1 / ((d / 45) ** 2 + 0.12));
        fx += (dx / d) * w;
        fy += (dy / d) * w;
      } else if (d < 150 && e.boss) {
        fx += (dx / d) * 1.4;
        fy += (dy / d) * 1.4;
      }
    }

    // Dodge enemy projectiles aggressively
    for (const ep of enemyProjectiles) {
      const dx = px - ep.x;
      const dy = py - ep.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 170) {
        const w = 2.8 * (1 / ((d / 45) ** 2 + 0.1));
        fx += (dx / d) * w;
        fy += (dy / d) * w;
      }
    }

    // Actively orbit / close in toward nearest enemy so starting Whip & aura weapons hit
    if (nearest && minEnemyDist > 75 && state.hp > state.maxHp * 0.35) {
      const dx = nearest.x - px;
      const dy = nearest.y - py;
      const d = Math.hypot(dx, dy) || 1;
      fx += (dx / d) * 0.9;
      fy += (dy / d) * 0.9;
      // Add slight tangential strafe to dodge shots while fighting
      fx += (-dy / d) * 0.35;
      fy += (dx / d) * 0.35;
    }

    // Attract to nearby XP orbs to level up weapons/passives
    if (minEnemyDist > 60) {
      let bestOrb = null;
      let bestOrbDist = 300;
      for (const o of orbs) {
        const d = Math.hypot(o.x - px, o.y - py);
        if (d < bestOrbDist) {
          bestOrbDist = d;
          bestOrb = o;
        }
      }
      if (bestOrb) {
        const dx = bestOrb.x - px;
        const dy = bestOrb.y - py;
        const d = Math.hypot(dx, dy) || 1;
        fx += (dx / d) * 1.2;
        fy += (dy / d) * 1.2;
      }
    }

    // Soft wall / corner avoidance so we don't get pinned
    const margin = 180;
    if (px < margin) fx += ((margin - px) / margin) * 2.5;
    if (px > arenaW - margin) fx -= ((px - (arenaW - margin)) / margin) * 2.5;
    if (py < margin) fy += ((margin - py) / margin) * 2.5;
    if (py > arenaH - margin) fy -= ((py - (arenaH - margin)) / margin) * 2.5;

    // Gentle tangential swirl when crowded to kite in circles
    if (Math.hypot(fx, fy) < 0.2) {
      const cx = arenaW / 2;
      const cy = arenaH / 2;
      const dx = px - cx;
      const dy = py - cy;
      const angle = state.frame * 0.01;
      fx += Math.cos(angle) * 0.5 - dx * 0.0005;
      fy += Math.sin(angle) * 0.5 - dy * 0.0005;
    }

    const dir = vecToDirToken(fx, fy);
    if (state.pendingLevelUps > 0 && pendingChoices.length > 0) {
      const idx = chooseUpgradeIndex(pendingChoices);
      return idx === 0 ? dir : `${dir}${idx}`;
    }
    return dir;
  };
}

function recordRun(policyFactory) {
  const env = createVampireEnv({
    seed: SEED,
    stageId: STAGE_ID,
    difficulty: DIFFICULTY,
    maxTicks: MAX_TICKS,
  });
  const policy = policyFactory();
  const actions = [];
  let state = env.getState();
  while (state.frame < MAX_TICKS && !state.dead) {
    const act = policy(env, state);
    actions.push(act);
    state = env.step(act);
  }
  const hash = env.hashSnapshot();
  return { actions, state, hash };
}

function verifyReplay(actions) {
  const env = createVampireEnv({
    seed: SEED,
    stageId: STAGE_ID,
    difficulty: DIFFICULTY,
    maxTicks: MAX_TICKS,
  });
  let state = env.getState();
  for (let i = 0; i < actions.length; i++) {
    state = env.step(actions[i]);
  }
  const hash = env.hashSnapshot();
  return { state, hash };
}

function runAndSave({ agentId, agentTier, filename, policyFactory, notes }) {
  const t0 = Date.now();
  const r1 = recordRun(policyFactory);
  const r2 = verifyReplay(r1.actions);
  const elapsedSec = Math.round(((Date.now() - t0) / 1000) * 1000) / 1000;

  if (
    r1.hash !== r2.hash ||
    r1.state.frame !== r2.state.frame ||
    r1.state.score !== r2.state.score ||
    r1.state.kills !== r2.state.kills ||
    r1.state.deathTick !== r2.state.deathTick
  ) {
    throw new Error(
      `Determinism FAILED for ${agentId}: hash1=${r1.hash} hash2=${r2.hash}, ` +
      `frame1=${r1.state.frame} frame2=${r2.state.frame}, score1=${r1.state.score} score2=${r2.state.score}`
    );
  }

  const actionsHash = 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(r1.actions)).digest('hex');
  const s = r1.state;
  const payload = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: r1.actions,
    final_score: s.score,
    frames_or_moves: s.frame,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: r1.hash,
    agent_id: agentId,
    verified_at: new Date().toISOString().slice(0, 19) + 'Z',
    verified_double_run: true,
    notes,
    extra: {
      solved: s.solved,
      end_reason: s.dead ? 'death' : 'survived_horizon',
      stage_id: STAGE_ID,
      difficulty: DIFFICULTY,
      max_ticks_budget: MAX_TICKS,
      time_survived_sec: s.timeSurvived,
      wave_label: s.waveLabel,
      death_tick: s.deathTick,
      kills: s.kills,
      level: s.level,
      hp: s.hp,
      max_hp: s.maxHp,
      max_enemies_active: s.maxEnemiesActive,
      weapons: s.weapons,
      passives: s.passives,
      bosses_spawned: s.bossesSpawned,
      bosses_defeated: s.bossesDefeated,
      actions_sha256: actionsHash,
      rng_type: 'LCG_1664525_1013904223',
      upstream_repo: 'https://github.com/ricardo-foundry/canvas-vampire-survivors',
      assets_redistributed: false,
    },
  };

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const outPath = path.join(RUNS_DIR, filename);
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');

  console.log(
    `[OK] ${agentId}: solved=${s.solved}, end=${s.dead ? 'death' : 'survived'}, ` +
    `time=${s.timeSurvived}s, wave="${s.waveLabel}", kills=${s.kills}, lvl=${s.level}, ` +
    `hp=${s.hp}/${s.maxHp}, score=${s.score}, frame=${s.frame}, death_tick=${s.deathTick}, ` +
    `hash=${r1.hash}, elapsed=${elapsedSec}s`
  );

  return {
    agent_id: agentId,
    agent_tier: agentTier,
    replay_file: `submissions/runs/${filename}`,
    solved: s.solved,
    end_reason: s.dead ? 'death' : 'survived_horizon',
    time_survived_sec: s.timeSurvived,
    wave_label: s.waveLabel,
    death_tick: s.deathTick,
    frames_or_moves: s.frame,
    kills: s.kills,
    level: s.level,
    hp: s.hp,
    max_hp: s.maxHp,
    final_score: s.score,
    weapons: s.weapons,
    passives: s.passives,
    max_enemies_active: s.maxEnemiesActive,
    actions_sha256: actionsHash,
    determinism_hash: r1.hash,
    verified_double_run: true,
    elapsed_sec: elapsedSec,
  };
}

function main() {
  const base = runAndSave({
    agentId: 'baseline_noop',
    agentTier: 'baseline',
    filename: 'ext_vampire_survivors_baseline_noop_seed42.json',
    policyFactory: () => () => 'N',
    notes: 'No-op baseline sending N every 60Hz tick on Sunken Crypt (Nightmare, 260s survival target past 240s Reaper spawn, seed=42).',
  });

  const scripted = runAndSave({
    agentId: 'scripted_kiting_upgrade',
    agentTier: 'scripted',
    filename: 'ext_vampire_survivors_scripted_kiting_seed42.json',
    policyFactory: makeScriptedKitingPolicy,
    notes: 'Lightweight scripted combat-kiting + projectile dodging + XP attraction + upgrade-priority agent on Sunken Crypt (Nightmare, 260s survival target past 240s Reaper spawn, seed=42).',
  });

  const summary = {
    game_id: GAME_ID,
    upstream_repo: 'https://github.com/ricardo-foundry/canvas-vampire-survivors',
    commit_sha: PINNED_SHA,
    upstream_license: 'MIT',
    stage_id: STAGE_ID,
    difficulty: DIFFICULTY,
    level_id: LEVEL_ID,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    max_ticks_budget: MAX_TICKS,
    win_condition: 'Survive 260 seconds (15,600 ticks @ 60 Hz, past the 240s Reaper boss spawn) on Sunken Crypt (Nightmare: 1.75x HP, 1.5x DMG, 1.6x spawn, ranged mages from t=0s) with HP > 0.',
    generated_at: new Date().toISOString(),
    runs: [base, scripted],
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`[OK] Wrote summary -> ${SUMMARY_PATH}`);
}

main();
