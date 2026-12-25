import fs from "node:fs";
import path from "node:path";
import { stripTypeScriptTypes } from "node:module";

const SRC_ROOT = process.argv[2] || "/tmp/open-tas-ext-batch36/towerclaudefence/src";
const OUT_ROOT = process.argv[3] || "/tmp/open-tas-ext-batch36/towerclaudefence-adapter/core";

const ENTRY_FILES = [
  "sim/index.ts",
  "sim/autoplay.ts",
  "sim/constants.ts",
  "sim/damage.ts",
  "sim/game.ts",
  "sim/path.ts",
  "sim/targeting.ts",
  "data/index.ts",
];

fs.rmSync(OUT_ROOT, { recursive: true, force: true });
fs.mkdirSync(OUT_ROOT, { recursive: true });

const visited = new Set();
const outFiles = [];

function resolveImport(fromFile, spec) {
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(fromFile), spec);
  for (const c of [base, base + ".ts", path.join(base, "index.ts")]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  throw new Error(`Cannot resolve ${spec} from ${fromFile}`);
}

function processFile(absPath) {
  if (visited.has(absPath)) return;
  visited.add(absPath);
  const rel = path.relative(SRC_ROOT, absPath);
  const code = fs.readFileSync(absPath, "utf8");
  let out = stripTypeScriptTypes(code, { mode: "transform" });

  const rewrite = (match, prefix, spec, suffix) => {
    if (!spec.startsWith(".")) return match;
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

// Pass 2: collect runtime exports recursively (handling export * from)
const rawCode = new Map(outFiles.map((f) => [f, fs.readFileSync(f, "utf8")]));
const exportsCache = new Map();

function getExports(f, seen = new Set()) {
  if (exportsCache.has(f)) return exportsCache.get(f);
  if (seen.has(f)) return new Set();
  seen.add(f);
  const code = rawCode.get(f) || "";
  const names = new Set();
  for (const m of code.matchAll(/\bexport\s+(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g)) {
    names.add(m[1]);
  }
  for (const m of code.matchAll(/\bexport\s*\{([^}]+)\}(?!\s*from)/g)) {
    for (const part of m[1].split(",")) {
      const s = part.trim();
      if (!s) continue;
      const asMatch = s.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
      names.add(asMatch ? asMatch[2] : s);
    }
  }
  for (const m of code.matchAll(/\bexport\s*\{([^}]+)\}\s*from\s*["'](\.[^"']+)["']/g)) {
    const target = path.resolve(path.dirname(f), m[2]);
    const sub = getExports(target, seen);
    for (const part of m[1].split(",")) {
      const s = part.trim();
      if (!s) continue;
      const asMatch = s.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
      const orig = asMatch ? asMatch[1] : s;
      if (sub.has(orig)) names.add(asMatch ? asMatch[2] : orig);
    }
  }
  for (const m of code.matchAll(/\bexport\s*\*\s*from\s*["'](\.[^"']+)["']/g)) {
    const target = path.resolve(path.dirname(f), m[1]);
    for (const n of getExports(target, seen)) names.add(n);
  }
  exportsCache.set(f, names);
  return names;
}

for (const f of outFiles) {
  let code = rawCode.get(f);
  code = code.replace(
    /^import\s*\{([^}]+)\}\s*from\s*(["'])(\.[^"']+)\2\s*;?\s*$/gm,
    (full, list, quote, spec) => {
      const target = path.resolve(path.dirname(f), spec);
      if (!rawCode.has(target)) return full;
      const exps = getExports(target);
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
