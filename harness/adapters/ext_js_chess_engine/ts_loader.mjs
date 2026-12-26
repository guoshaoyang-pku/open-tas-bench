import fs from "node:fs";
import module from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VENDOR_ROOT = path.resolve(__dirname, "vendor");

function resolveTs(parentFile, specifier) {
  const base = path.resolve(path.dirname(parentFile), specifier);
  if (fs.existsSync(base + ".ts")) return base + ".ts";
  if (fs.existsSync(path.join(base, "index.ts"))) return path.join(base, "index.ts");
  if (fs.existsSync(base) && fs.statSync(base).isFile()) return base;
  return null;
}

const runtimeExportsCache = new Map();

function getRuntimeExports(filePath) {
  if (runtimeExportsCache.has(filePath)) return runtimeExportsCache.get(filePath);
  const raw = fs.readFileSync(filePath, "utf8");
  const names = new Set();
  runtimeExportsCache.set(filePath, names);
  for (const m of raw.matchAll(/^\s*export\s+(?:async\s+)?(?:function|class|const|let|var|enum)\s+([A-Za-z0-9_$]+)/gm)) {
    names.add(m[1]);
  }
  for (const m of raw.matchAll(/^\s*export\s+\*\s+from\s+["']([^"']+)["']/gm)) {
    const target = resolveTs(filePath, m[1]);
    if (target) {
      for (const n of getRuntimeExports(target)) names.add(n);
    }
  }
  for (const m of raw.matchAll(/^\s*export\s+\{([^}]+)\}\s+from\s+["']([^"']+)["']/gm)) {
    const target = resolveTs(filePath, m[2]);
    const targetSet = target ? getRuntimeExports(target) : null;
    for (const part of m[1].split(",")) {
      const clean = part.trim();
      if (!clean || clean.startsWith("type ")) continue;
      const [orig, alias] = clean.split(/\s+as\s+/).map((s) => s.trim());
      if (!targetSet || targetSet.has(orig)) names.add(alias || orig);
    }
  }
  return names;
}

function stripTypeSpecifiers(filePath, code) {
  return code.replace(/^(\s*)(import|export)\s+\{([^}]+)\}\s+from\s+(["'])([^"']+)\4\s*;?/gm, (full, indent, kw, list, q, spec) => {
    if (!spec.startsWith("./") && !spec.startsWith("../")) return full;
    const target = resolveTs(filePath, spec);
    if (!target) return full;
    const allowed = getRuntimeExports(target);
    const kept = list
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith("type "))
      .filter((s) => {
        const orig = s.split(/\s+as\s+/)[0].trim();
        return allowed.has(orig);
      });
    if (kept.length === 0) return "";
    return `${indent}${kw} { ${kept.join(", ")} } from ${q}${spec}${q};`;
  });
}

let registered = false;

export async function loadJsChessEngine() {
  if (!registered) {
    module.registerHooks({
      resolve(specifier, context, nextResolve) {
        if (
          (specifier.startsWith("./") || specifier.startsWith("../")) &&
          context.parentURL &&
          context.parentURL.includes(VENDOR_ROOT)
        ) {
          const target = resolveTs(fileURLToPath(context.parentURL), specifier);
          if (target) {
            return { url: pathToFileURL(target).href, shortCircuit: true };
          }
        }
        return nextResolve(specifier, context);
      },
      load(url, context, nextLoad) {
        if (url.endsWith(".ts") && url.includes(VENDOR_ROOT)) {
          const filePath = fileURLToPath(url);
          const raw = fs.readFileSync(filePath, "utf8");
          const transformed = module.stripTypeScriptTypes(raw, { mode: "transform", sourceUrl: url });
          const cleaned = stripTypeSpecifiers(filePath, transformed);
          return { format: "module", source: cleaned, shortCircuit: true };
        }
        return nextLoad(url, context);
      },
    });
    registered = true;
  }
  return import(pathToFileURL(path.join(VENDOR_ROOT, "index.ts")).href);
}
