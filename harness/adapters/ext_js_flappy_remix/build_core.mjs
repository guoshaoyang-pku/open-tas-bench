import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoDir = process.argv[2] || "/tmp/open-tas-ext-batch32/Horsti95_Flappy-Remix";
const esbuildBin = path.join(repoDir, "node_modules", ".bin", "esbuild");
const tmpEntry = path.join("/tmp", "flappy_remix_core_entry.ts");
const outFile = path.join(__dirname, "core_bundle.mjs");

const entrySrc = `export { DEFAULT_CONFIG, type SimConfig } from "${repoDir}/src/game/config";
export { Rng, hashStringToSeed } from "${repoDir}/src/game/rng";
export { Sim, type InputEvent, type InputAction, type Pipe, type SimSnapshot } from "${repoDir}/src/game/sim";
export { replayRun, validateInputCadence, type ReplayResult } from "${repoDir}/src/game/replay";
`;

fs.writeFileSync(tmpEntry, entrySrc, "utf8");
execFileSync(
  esbuildBin,
  [
    tmpEntry,
    "--bundle",
    "--format=esm",
    "--platform=node",
    "--target=node22",
    `--outfile=${outFile}`,
  ],
  { stdio: "inherit" },
);
fs.unlinkSync(tmpEntry);
console.log(`Built ${outFile}`);
