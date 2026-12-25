import fs from "node:fs";
import path from "node:path";
import { stripTypeScriptTypes } from "node:module";

const upstreamDir = process.argv[2] || "/dev/shm/golf_2d_work/upstream";
const outFile = process.argv[3] || path.join(path.dirname(new URL(import.meta.url).pathname), "core/golf_2d_core.mjs");

const files = [
  "src/game/courses.ts",
  "src/game/hazards.ts",
  "src/game/physics.ts",
  "src/game/scoring.ts",
];

let bundled = `// Auto-generated verbatim from Gryczka/cloudflare-multiplayer-2d-golf-demo\n`;
bundled += `// Commit: 073ebcb314f0bd758b4557ebc11802a96f5d6b76 (MIT License)\n\n`;

for (const rel of files) {
  const src = fs.readFileSync(path.join(upstreamDir, rel), "utf8");
  const js = stripTypeScriptTypes(src, { mode: "strip" })
    .replace(/^\s*import\s+type\s+[\s\S]*?from\s+["\x27][^"\x27]+["\x27];?\s*$/gm, "")
    .replace(/^\s*import\s+[\s\S]*?from\s+["\x27][^"\x27]+["\x27];?\s*$/gm, "");
  bundled += `// --- ${rel} ---\n${js}\n\n`;
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, bundled, "utf8");
console.log(`Wrote ${outFile} (${Buffer.byteLength(bundled)} bytes)`);
