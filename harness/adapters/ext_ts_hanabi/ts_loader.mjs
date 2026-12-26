import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const upstreamSrc = path.join(here, "upstream", "src");
const shimsDir = path.join(here, "shims");

const shimMap = {
  lodash: pathToFileURL(path.join(shimsDir, "lodash.mjs")).href,
  mem: pathToFileURL(path.join(shimsDir, "mem.mjs")).href,
  "shuffle-seed": pathToFileURL(path.join(shimsDir, "shuffle-seed.mjs")).href,
};

const TYPE_ONLY_IMPORTS = new Set([
  "ID",
  "IAction",
  "ICard",
  "ICardHint",
  "IGameOptions",
  "IHand",
  "IHintAction",
  "IMessage",
  "INumber",
  "IPlayer",
  "IGameState",
]);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (Object.prototype.hasOwnProperty.call(shimMap, specifier)) {
      return { url: shimMap[specifier], shortCircuit: true };
    }

    if (specifier.startsWith("~/")) {
      const targetBase = path.join(upstreamSrc, specifier.slice(2));
      for (const candidate of [targetBase + ".ts", path.join(targetBase, "index.ts"), targetBase]) {
        if (existsSync(candidate)) {
          return { url: pathToFileURL(candidate).href, shortCircuit: true };
        }
      }
    }

    if (
      context.parentURL &&
      context.parentURL.includes("/upstream/src/lib/") &&
      specifier === "./id"
    ) {
      return { url: pathToFileURL(path.join(shimsDir, "id.mjs")).href, shortCircuit: true };
    }

    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL &&
      context.parentURL.includes("/upstream/src/") &&
      !path.extname(specifier)
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, specifier + ".ts");
      if (existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
    }

    return nextResolve(specifier, context);
  },

  load(url, context, nextLoad) {
    if (url.includes("/upstream/src/") && url.endsWith(".ts")) {
      let source = readFileSync(fileURLToPath(url), "utf8");
      // Mark known type-only named imports as `type <Name>` so Node v22 transform-types
      // loads unmodified upstream TypeScript cleanly without needing tsc.
      source = source.replace(/import\s+(?:([A-Za-z0-9_]+)\s*,\s*)?\{([^}]+)\}\s+from\s+("[^"]+"|'[^']+');/g, (full, defImp, named, fromSpec) => {
        const parts = named
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .map((p) => (TYPE_ONLY_IMPORTS.has(p) ? `type ${p}` : p));
        const defStmt = defImp ? (TYPE_ONLY_IMPORTS.has(defImp) ? `import type ${defImp} from ${fromSpec};\n` : `import ${defImp} from ${fromSpec};\n`) : "";
        return `${defStmt}import { ${parts.join(", ")} } from ${fromSpec};`;
      });
      return { format: "module-typescript", source, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
