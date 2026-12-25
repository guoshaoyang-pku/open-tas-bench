import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HALF_TICKS, runMatch } from "./harness.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const targetDir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, "runs");

const files = fs
  .readdirSync(targetDir)
  .filter((f) => f.startsWith("ext_js_footballsim_") && f.endsWith(".json"))
  .sort();

if (files.length === 0) {
  console.error(`No ext_js_footballsim_*.json files found in ${targetDir}`);
  process.exit(1);
}

let allOk = true;
for (const file of files) {
  const fullPath = path.join(targetDir, file);
  const replay = JSON.parse(fs.readFileSync(fullPath, "utf8"));
  const halfTicks = Math.floor((replay.frames_or_moves || HALF_TICKS * 2) / 2);
  const r1 = await runMatch({ seed: replay.rng_seed, actions: replay.actions, halfTicks });
  const r2 = await runMatch({ seed: replay.rng_seed, actions: replay.actions, halfTicks });

  const matchHash =
    r1.determinism_hash === r2.determinism_hash && r1.determinism_hash === replay.determinism_hash;
  const matchActions =
    r1.actions_sha256 === r2.actions_sha256 && r1.actions_sha256 === replay.extra?.actions_sha256;
  const matchScore =
    r1.goal_diff === r2.goal_diff && r1.goal_diff === replay.final_score;
  const ok = matchHash && matchActions && matchScore && replay.verified_double_run === true;

  console.log(
    `${ok ? "PASS" : "FAIL"} ${file}: score=${r1.goals_for}-${r1.goals_against} (diff=${r1.goal_diff}) hash=${r1.determinism_hash.slice(0, 19)}... actions=${r1.actions_sha256.slice(0, 19)}...`
  );
  if (!ok) {
    console.error("  Mismatch details:", {
      matchHash,
      matchActions,
      matchScore,
      verified_double_run: replay.verified_double_run,
    });
    allOk = false;
  }
}

if (!allOk) process.exit(1);
console.log(`All ${files.length} replays passed double-run SHA-256 verification.`);
