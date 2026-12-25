import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const valibotUrl = pathToFileURL(path.join(here, "valibot_stub.mjs")).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "valibot") {
    return { url: valibotUrl, shortCircuit: true };
  }
  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    !path.extname(specifier) &&
    context.parentURL?.startsWith("file://")
  ) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const tsPath = path.resolve(parentDir, specifier + ".ts");
    if (fs.existsSync(tsPath)) {
      return { url: pathToFileURL(tsPath).href, shortCircuit: true };
    }
    const indexTs = path.resolve(parentDir, specifier, "index.ts");
    if (fs.existsSync(indexTs)) {
      return { url: pathToFileURL(indexTs).href, shortCircuit: true };
    }
  }
  return nextResolve(specifier, context);
}
