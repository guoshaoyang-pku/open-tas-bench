import fs from "node:fs";
import path from "node:path";
import { stripTypeScriptTypes } from "node:module";

const SRC_ROOT = process.argv[2] || "/tmp/open-tas-ext-batch35/pixel-forge/src";
const OUT_ROOT = process.argv[3] || "/tmp/open-tas-ext-batch35/pixel-forge-adapter/core";

const ENTRY_FILES = [
  "engine/sim.ts",
  "engine/greybox.ts",
  "engine/core/input.ts",
  "engine/core/constants.ts",
  "engine/core/flags.ts",
  "engine/math/fixed.ts",
  "engine/level/compile.ts",
  "format/level.ts",
  "format/parts.ts",
];

fs.rmSync(OUT_ROOT, { recursive: true, force: true });
fs.mkdirSync(OUT_ROOT, { recursive: true });

const visited = new Set();
const outFiles = [];

function resolveImport(fromFile, spec) {
  let base;
  if (spec.startsWith("@/")) {
    base = path.resolve(SRC_ROOT, spec.slice(2));
  } else if (spec.startsWith(".")) {
    base = path.resolve(path.dirname(fromFile), spec);
  } else {
    return null;
  }
  for (const c of [base, base + ".ts", path.join(base, "index.ts")]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  throw new Error(`Cannot resolve ${spec} from ${fromFile}`);
}

function collectRuntimeExports(code) {
  const names = new Set();
  for (const m of code.matchAll(/\bexport\s+(?:async\s+)?(?:function\*?|class|const|let|var|enum)\s+([A-Za-z_$][\w$]*)/g)) {
    names.add(m[1]);
  }
  for (const m of code.matchAll(/\bexport\s*\{([^}]+)\}/g)) {
    for (const part of m[1].split(",")) {
      const s = part.trim();
      if (!s) continue;
      const asMatch = s.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
      names.add(asMatch ? asMatch[2] : s);
    }
  }
  return names;
}

function processFile(absPath) {
  if (visited.has(absPath)) return;
  visited.add(absPath);
  const rel = path.relative(SRC_ROOT, absPath);
  const code = fs.readFileSync(absPath, "utf8");
  let out = stripTypeScriptTypes(code, { mode: "transform" });

  const rewrite = (match, prefix, spec, suffix) => {
    if (!spec.startsWith(".") && !spec.startsWith("@/")) return match;
    const resolved = resolveImport(absPath, spec);
    if (!resolved) return match;
    processFile(resolved);
    let relTarget = path.relative(path.dirname(absPath), resolved);
    if (!relTarget.startsWith(".")) relTarget = "./" + relTarget;
    relTarget = relTarget.replace(/\.ts$/, ".mjs");
    return `${prefix}${relTarget}${suffix}`;
  };

  out = out.replace(/(\bfrom\s+["'])([^"']+)(["'])/g, rewrite);
  out = out.replace(/(\bimport\s+["'])([^"']+)(["'])/g, rewrite);

  const outFile = path.join(OUT_ROOT, rel.replace(/\.ts$/, ".mjs"));
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, out, "utf8");
  outFiles.push(outFile);
}

for (const e of ENTRY_FILES) {
  processFile(path.join(SRC_ROOT, e));
}

// Pass 2: collect runtime exports per emitted file, then drop type-only import specifiers
const exportsMap = new Map();
for (const f of outFiles) {
  exportsMap.set(f, collectRuntimeExports(fs.readFileSync(f, "utf8")));
}
for (const f of outFiles) {
  let code = fs.readFileSync(f, "utf8");
  code = code.replace(
    /^import\s*\{([^}]+)\}\s*from\s*(["'])(\.[^"']+)\2\s*;?\s*$/gm,
    (full, list, quote, spec) => {
      const target = path.resolve(path.dirname(f), spec);
      const exps = exportsMap.get(target);
      if (!exps) return full;
      const kept = list
        .split(",")
        .map((s) => s.trim())
        .filter((s) => {
          if (!s) return false;
          const orig = s.split(/\s+as\s+/)[0].trim();
          return exps.has(orig);
        });
      if (kept.length === 0) return "";
      return `import { ${kept.join(", ")} } from ${quote}${spec}${quote};`;
    }
  );
  fs.writeFileSync(f, code, "utf8");
}

console.log(`Built ${visited.size} core modules to ${OUT_ROOT}`);
