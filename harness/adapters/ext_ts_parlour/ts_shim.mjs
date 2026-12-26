// ESM loader hook for running upstream @parlour/engine and @parlour/game-freecell
// directly in Node.js v22 native type-stripping mode with zero build step.
// Maps workspace alias `@parlour/engine`, shims `pure-rand`, and resolves
// extensionless relative `.ts` imports.

import { register } from "node:module";

const hookSource = `
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ENGINE_ENTRY = path.resolve(
  path.dirname(fileURLToPath(${JSON.stringify(import.meta.url)})),
  "upstream/packages/engine/src/index.ts"
);
const PURE_RAND_SHIM = path.resolve(
  path.dirname(fileURLToPath(${JSON.stringify(import.meta.url)})),
  "pure_rand_shim.mjs"
);

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@parlour/engine") {
    return {
      url: pathToFileURL(ENGINE_ENTRY).href,
      shortCircuit: true,
    };
  }
  if (specifier === "pure-rand") {
    return {
      url: pathToFileURL(PURE_RAND_SHIM).href,
      shortCircuit: true,
    };
  }

  const isRelative =
    specifier === "." ||
    specifier === ".." ||
    specifier.startsWith("./") ||
    specifier.startsWith("../");

  if (isRelative && context.parentURL && context.parentURL.startsWith("file://")) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const base = path.resolve(parentDir, specifier);
    const candidates = [
      base,
      base + ".ts",
      path.join(base, "index.ts"),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return {
          url: pathToFileURL(candidate).href,
          shortCircuit: true,
        };
      }
    }
  }
  return nextResolve(specifier, context);
}
`;

register("data:text/javascript," + encodeURIComponent(hookSource), import.meta.url);
