// ESM loader hook for running upstream johnameyer/cards-ts (core + state-machine + hearts)
// directly in Node.js v22 with `--experimental-transform-types` and zero npm install.
import { register } from "node:module";

const hookSource = `
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(${JSON.stringify(import.meta.url)}));
const UPSTREAM_DIR = path.join(HERE, "upstream");
const MAP = {
  "@cards-ts/core": path.join(HERE, "upstream/libs/core/src/index.ts"),
  "@cards-ts/state-machine": path.join(HERE, "upstream/libs/state-machine/src/index.ts"),
  "@cards-ts/hearts": path.join(HERE, "upstream/libs/hearts/src/index.ts"),
  "inquirer": path.join(HERE, "shims/inquirer.mjs"),
  "inquirer-select-line": path.join(HERE, "shims/inquirer-select-line.mjs"),
  "rxjs": path.join(HERE, "shims/rxjs.mjs"),
};

export async function resolve(specifier, context, nextResolve) {
  if (Object.prototype.hasOwnProperty.call(MAP, specifier)) {
    return {
      url: pathToFileURL(MAP[specifier]).href,
      shortCircuit: true,
    };
  }

  const isRelative = specifier.startsWith("./") || specifier.startsWith("../");
  if (isRelative && context.parentURL && context.parentURL.startsWith("file://")) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    if (specifier.endsWith(".js")) {
      const asTs = path.resolve(parentDir, specifier.slice(0, -3) + ".ts");
      if (fs.existsSync(asTs) && fs.statSync(asTs).isFile()) {
        return { url: pathToFileURL(asTs).href, shortCircuit: true };
      }
      const asIndexTs = path.resolve(parentDir, specifier.slice(0, -3), "index.ts");
      if (fs.existsSync(asIndexTs) && fs.statSync(asIndexTs).isFile()) {
        return { url: pathToFileURL(asIndexTs).href, shortCircuit: true };
      }
    } else if (!path.extname(specifier)) {
      const asTs = path.resolve(parentDir, specifier + ".ts");
      if (fs.existsSync(asTs) && fs.statSync(asTs).isFile()) {
        return { url: pathToFileURL(asTs).href, shortCircuit: true };
      }
      const asIndexTs = path.resolve(parentDir, specifier, "index.ts");
      if (fs.existsSync(asIndexTs) && fs.statSync(asIndexTs).isFile()) {
        return { url: pathToFileURL(asIndexTs).href, shortCircuit: true };
      }
    }
  }
  return nextResolve(specifier, context);
}

// Node v22 strip/transform-types keeps non-\`type\` imports of TS interfaces/types as ESM bindings.
// Emit harmless \`export const <Name> = undefined;\` stubs for exported interfaces/types in upstream TS files.
export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context);
  if (url.startsWith("file://") && url.endsWith(".ts")) {
    const filePath = fileURLToPath(url);
    if (filePath.startsWith(UPSTREAM_DIR)) {
      const raw = fs.readFileSync(filePath, "utf8");
      const src = typeof result.source === "string"
        ? result.source
        : Buffer.from(result.source).toString("utf8");

      const valueNames = new Set();
      for (const m of raw.matchAll(/^\\s*export\\s+(?:abstract\\s+|declare\\s+)*(?:class|const|let|var|function|enum|namespace)\\s+(\\w+)/gm)) {
        valueNames.add(m[1]);
      }
      for (const m of src.matchAll(/^\\s*export\\s+(?:class|const|let|var|function)\\s+(\\w+)/gm)) {
        valueNames.add(m[1]);
      }
      const typeNames = new Set();
      for (const m of raw.matchAll(/^\\s*export\\s+(?:interface|type)\\s+(\\w+)/gm)) {
        if (!valueNames.has(m[1])) {
          typeNames.add(m[1]);
        }
      }
      if (typeNames.size > 0) {
        const stubs = [...typeNames].map((n) => "export const " + n + " = undefined;").join("\\n");
        return {
          ...result,
          source: src + "\\n" + stubs + "\\n",
        };
      }
    }
  }
  return result;
}
`;

register("data:text/javascript," + encodeURIComponent(hookSource), import.meta.url);
