import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createFallbackFloorContentProvider } from "./engine.bundle.mjs";
import {
  COMMIT_SHA,
  FINAL_FLOOR,
  GAME_ID,
  LICENSE,
  MAX_TURNS,
  SCENARIOS,
  UPSTREAM_REPO,
} from "./scenarios.mjs";
import { replayActions, runBaseline, runTASPortfolio } from "./solver.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = process.argv[2]
  ? resolve(process.argv[2])
  : resolve(__dirname, "../../../submissions/runs");
mkdirSync(OUT_DIR, { recursive: true });

const contentRoot = pathToFileURL(resolve(__dirname, "content/fallback") + "/");
const provider = createFallbackFloorContentProvider({ root: contentRoot });

function sha256(str) {
  return `sha256:${createHash("sha256").update(str).digest("hex")}`;
}

function canonicalStateDigest(res) {
  const s = res.state;
  const payload = {
    terminalStatus: s.run.terminalStatus,
    depth: res.depth,
    turns: res.turns,
    kills: res.kills,
    hp: s.player.hp.current,
    maxHp: s.player.hp.max,
    pos: s.player.position,
    rng: s.rng,
  };
  return JSON.stringify(payload);
}

const verifiedAt = new Date().toISOString();
const METRIC_LABEL = "Run score (10000 - turns if cleared; else floor * 100)";

console.log(
  `| Scenario | Seed | Baseline | TAS (lookahead portfolio) | Delta | Double-Run |`,
);
console.log(`| --- | --- | --- | --- | ---: | --- |`);

const written = [];
for (const sc of SCENARIOS) {
  const baseRun = runBaseline(provider, sc.seed_str, MAX_TURNS);
  const tasRun = runTASPortfolio(provider, sc.seed_str, MAX_TURNS);

  const pairs = [
    { agentId: "baseline_balanced", tier: "baseline", run: baseRun },
    { agentId: "tas_omniscient_lookahead_v1", tier: "tas", run: tasRun },
  ];

  const cells = {};
  for (const { agentId, tier, run } of pairs) {
    // Double-run determinism verification from pure action replay
    const r1 = replayActions(provider, sc.seed_str, run.actions);
    const r2 = replayActions(provider, sc.seed_str, run.actions);
    const actionsJson = JSON.stringify(run.actions);
    const s1 = canonicalStateDigest(r1);
    const s2 = canonicalStateDigest(r2);
    const actionsSha = sha256(actionsJson);
    const stateSha1 = sha256(s1);
    const stateSha2 = sha256(s2);
    const verified =
      stateSha1 === stateSha2 &&
      r1.terminal === run.terminal &&
      r1.depth === run.depth &&
      r1.turns === run.turns &&
      r1.kills === run.kills &&
      r1.hp === run.hp;
    if (!verified) {
      throw new Error(
        `Determinism verification failed for ${sc.level_id} ${agentId}`,
      );
    }
    const detHash = sha256(`${actionsSha}:${stateSha1}`);

    const replay = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: sc.level_id,
      rng_seed: sc.rng_seed,
      tick_rate_hz: 1,
      actions: run.actions,
      final_score: run.score,
      frames_or_moves: run.turns,
      metric_label: METRIC_LABEL,
      higher_is_better: true,
      solved: run.solved,
      determinism_hash: detHash,
      agent_id: agentId,
      verified_at: verifiedAt,
      verified_double_run: true,
      notes: `Upstream ${UPSTREAM_REPO} (${LICENSE}, commit ${COMMIT_SHA.slice(0, 10)}, 123 test files). seed=${sc.seed_str}, strategy=${run.strategy}, terminal=${run.terminal}, depth=${run.depth}/${FINAL_FLOOR}, turns=${run.turns}, kills=${run.kills}, hp=${run.hp}/${run.maxHp}, actions=${run.actions.length}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: LICENSE,
        agent_tier: tier,
        strategy: run.strategy,
        seed_str: sc.seed_str,
        prng: "engine_seeded_rng",
        actions_sha256: actionsSha,
        state_sha256: stateSha1,
        replay_verified: true,
        solved: run.solved,
        terminal_status: run.terminal,
        depth_reached: run.depth,
        final_floor: FINAL_FLOOR,
        turns: run.turns,
        kills: run.kills,
        hp_remaining: run.hp,
        hp_max: run.maxHp,
        actions_count: run.actions.length,
        scenario_description: sc.description,
      },
    };

    const filename = `${GAME_ID}_${sc.level_id}_${agentId}.json`;
    const outPath = resolve(OUT_DIR, filename);
    writeFileSync(outPath, `${JSON.stringify(replay, null, 2)}\n`, "utf8");
    written.push({ filename, agentId, level: sc.level_id, detHash, actionsSha, stateSha: stateSha1, run });
    cells[tier] = run;
  }

  const b = cells.baseline;
  const t = cells.tas;
  const delta = t.score - b.score;
  console.log(
    `| ${sc.level_id} | \`${sc.seed_str}\` | ${b.terminal} d=${b.depth} t=${b.turns} k=${b.kills} hp=${b.hp}/${b.maxHp} (**${b.score}**) | ${t.terminal} d=${t.depth} t=${t.turns} k=${t.kills} hp=${t.hp}/${t.maxHp} (**${t.score}**, \`${t.strategy}\`) | ${delta >= 0 ? "+" : ""}${delta} | PASS |`,
  );
}

console.log(`\nWrote ${written.length} verified replay JSON files to ${OUT_DIR}`);
