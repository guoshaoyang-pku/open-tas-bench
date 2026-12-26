import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.join(__dirname, "upstream", "src");

const ALIAS_PREFIXES = ["bitboard/", "common/", "0x88/"];
const TYPE_ONLY_NAMES = new Set([
  "Board",
  "Game",
  "Move",
  "Countdown",
  "Mask64",
  "MinimaxOutput",
  "TranspositionTable",
  "PgnGame",
  "PgnMove",
  "PgnParseOptions",
  "PgnExportOptions",
  "SharedBounds",
  "FenInfo",
]);

function tryResolveTsFile(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.mts`,
    path.join(basePath, "index.ts"),
    path.join(basePath, "index.mts"),
  ];
  for (const c of candidates) {
    try {
      if (fs.statSync(c).isFile()) {
        return pathToFileURL(c).href;
      }
    } catch {
      // ignore missing path
    }
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  for (const prefix of ALIAS_PREFIXES) {
    if (specifier.startsWith(prefix)) {
      const target = tryResolveTsFile(path.join(SRC_ROOT, specifier));
      if (target) {
        return { url: target, shortCircuit: true };
      }
    }
  }

  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    context.parentURL &&
    context.parentURL.startsWith("file://")
  ) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const resolved = path.resolve(parentDir, specifier);
    if (resolved.startsWith(SRC_ROOT)) {
      const target = tryResolveTsFile(resolved);
      if (target) {
        return { url: target, shortCircuit: true };
      }
    }
  }

  return nextResolve(specifier, context);
}

function patchTypeOnlyImports(source) {
  return source.replace(/^import\s+\{([^}]+)\}\s+from\s+("[^"]+"|'[^']+')/gm, (full, specs, mod) => {
    const parts = specs
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        if (s.startsWith("type ")) return s;
        const baseName = s.split(/\s+as\s+/)[0].trim();
        return TYPE_ONLY_NAMES.has(baseName) ? `type ${s}` : s;
      });
    return `import { ${parts.join(", ")} } from ${mod}`;
  });
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file://") && url.endsWith(".ts")) {
    const filePath = fileURLToPath(url);
    if (filePath.startsWith(SRC_ROOT)) {
      const raw = fs.readFileSync(filePath, "utf8");
      const patched = patchTypeOnlyImports(raw);
      return {
        format: "module-typescript",
        source: patched,
        shortCircuit: true,
      };
    }
  }
  return nextLoad(url, context);
}
