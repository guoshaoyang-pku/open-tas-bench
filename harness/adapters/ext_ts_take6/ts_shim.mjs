// ESM loader hook for running upstream boardgamers/take6 engine/ directly in
// Node.js v22 with `--experimental-transform-types` and zero npm install.
import { register } from "node:module";

const hookSource = `
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(${JSON.stringify(import.meta.url)}));
const SHIMS = {
  "seedrandom": path.join(HERE, "shims/seedrandom.mjs"),
  "lodash/isEqual.js": path.join(HERE, "shims/lodash_isEqual.mjs"),
  "lodash/sumBy.js": path.join(HERE, "shims/lodash_sumBy.mjs"),
  "lodash/cloneDeep.js": path.join(HERE, "shims/lodash_cloneDeep.mjs"),
};

export async function resolve(specifier, context, nextResolve) {
  if (Object.prototype.hasOwnProperty.call(SHIMS, specifier)) {
    return {
      url: pathToFileURL(SHIMS[specifier]).href,
      shortCircuit: true,
    };
  }

  const isRelative =
    specifier.startsWith("./") ||
    specifier.startsWith("../");

  if (
    isRelative &&
    specifier.endsWith(".js") &&
    context.parentURL &&
    context.parentURL.startsWith("file://")
  ) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const asTs = path.resolve(parentDir, specifier.slice(0, -3) + ".ts");
    if (fs.existsSync(asTs) && fs.statSync(asTs).isFile()) {
      return {
        url: pathToFileURL(asTs).href,
        shortCircuit: true,
      };
    }
  }
  return nextResolve(specifier, context);
}
`;

register("data:text/javascript," + encodeURIComponent(hookSource), import.meta.url);
