import fs from "node:fs";
import path from "node:path";
import { stripTypeScriptTypes } from "node:module";

const SRC = "/dev/shm/mayaramyadav_sudoku_work/upstream/src/lib";
const OUT = "/dev/shm/mayaramyadav_sudoku_work/adapter/upstream_mjs";

const FILES = [
  "sudoku/constants.ts",
  "sudoku/board.ts",
  "sudoku/validator.ts",
  "sudoku/candidates.ts",
  "sudoku/serializer.ts",
  "solvers/backtracking.ts",
  "solvers/constraint-propagation.ts",
  "solvers/dlx.ts",
  "solvers/index.ts",
];

function rewriteImports(code) {
  // Rewrite relative extensionless imports to .mjs
  return code.replace(
    /((?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["'])(\.\.?\/[^"']+?)(["'])/g,
    (match, pre, spec, post) => {
      if (spec.endsWith(".mjs") || spec.endsWith(".js")) return match;
      return `${pre}${spec}.mjs${post}`;
    }
  );
}

for (const rel of FILES) {
  const srcPath = path.join(SRC, rel);
  let ts = fs.readFileSync(srcPath, "utf8");
  // Drop pure type-only imports to keep ESM clean without creating empty .mjs files
  ts = ts.replace(/^import\s+type\s+\{[^}]*\}\s+from\s+["'][^"']+["'];?\s*$/gm, "");
  let js = stripTypeScriptTypes(ts, { mode: "transform", sourceUrl: rel });
  js = rewriteImports(js);
  if (rel === "solvers/constraint-propagation.ts") {
    js += "\nexport { propagate, propagateWithSteps, getPeers };\n";
  }
  const outRel = rel.replace(/\.ts$/, ".mjs");
  const outPath = path.join(OUT, outRel);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, js, "utf8");
  console.log("built:", outRel, js.length, "bytes");
}
