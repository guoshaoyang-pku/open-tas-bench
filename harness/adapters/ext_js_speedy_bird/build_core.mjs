import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPSTREAM = process.argv[2] || "/tmp/open-tas-ext-batch34/jonathanperis__speedy-bird-lynx";
const OUT = path.join(__dirname, "core");
const tsc = path.join(UPSTREAM, "node_modules", ".bin", "tsc");

fs.rmSync(OUT, { recursive: true, force: true });
execFileSync(
  tsc,
  [
    "--ignoreConfig",
    "--outDir",
    OUT,
    "--module",
    "NodeNext",
    "--moduleResolution",
    "NodeNext",
    "--target",
    "ES2022",
    "--skipLibCheck",
    "--noEmitOnError",
    "src/constants.ts",
    "src/types.ts",
    "src/game/engine.ts",
  ],
  { cwd: UPSTREAM, stdio: "inherit" }
);
fs.writeFileSync(path.join(OUT, "package.json"), JSON.stringify({ type: "module" }) + "\n");
console.log("Compiled unmodified core modules into", OUT);
