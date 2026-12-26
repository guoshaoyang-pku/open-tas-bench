/**
 * Lightweight headless Node v22 shim for unmodified upstream moku-labs/game TS modules.
 * Resolves extensionless relative imports (e.g. "./prng" -> "./prng.ts") and strips
 * Bun/browser assumptions so core flow/rng/journal modules run with zero DOM and zero GPU.
 */
import fs from "node:fs";
import module from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const hookSource = `
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export async function resolve(specifier, context, nextResolve) {
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const candidateTs = path.resolve(parentDir, specifier + ".ts");
    if (!path.extname(specifier) && fs.existsSync(candidateTs)) {
      return { url: pathToFileURL(candidateTs).href, shortCircuit: true };
    }
  }
  return nextResolve(specifier, context);
}
`;

if (typeof module.registerHooks === "function") {
  module.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (
        (specifier.startsWith("./") || specifier.startsWith("../")) &&
        context.parentURL?.startsWith("file:") &&
        !path.extname(specifier)
      ) {
        const parentDir = path.dirname(fileURLToPath(context.parentURL));
        const candidateTs = path.resolve(parentDir, specifier + ".ts");
        if (fs.existsSync(candidateTs)) {
          return { url: pathToFileURL(candidateTs).href, shortCircuit: true };
        }
      }
      return nextResolve(specifier, context);
    },
  });
} else {
  module.register(
    "data:text/javascript;base64," + Buffer.from(hookSource, "utf8").toString("base64"),
    import.meta.url
  );
}
