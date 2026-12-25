import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const VIRTUAL_PINIA = "virtual:eonova-pinia-stub";

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "pinia") {
    return { url: VIRTUAL_PINIA, shortCircuit: true };
  }
  if (specifier === "@/data") {
    const repoRoot = process.env.EONOVA_SOKOBAN_REPO;
    if (!repoRoot) {
      throw new Error("EONOVA_SOKOBAN_REPO environment variable is not set");
    }
    const candidate = path.join(repoRoot, "src", "data", "index.ts");
    return { url: pathToFileURL(candidate).href, shortCircuit: true };
  }
  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    !path.extname(specifier) &&
    context.parentURL &&
    context.parentURL.endsWith(".ts")
  ) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const candidateTs = path.join(parentDir, `${specifier}.ts`);
    if (fs.existsSync(candidateTs)) {
      return { url: pathToFileURL(candidateTs).href, shortCircuit: true };
    }
    const candidateIdx = path.join(parentDir, specifier, "index.ts");
    if (fs.existsSync(candidateIdx)) {
      return { url: pathToFileURL(candidateIdx).href, shortCircuit: true };
    }
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url === VIRTUAL_PINIA) {
    return {
      format: "module",
      source: "export function defineStore(_id, setup) { return setup; }\n",
      shortCircuit: true,
    };
  }
  if (url.endsWith(".ts")) {
    const source = fs.readFileSync(fileURLToPath(url), "utf8");
    const stripped = stripTypeScriptTypes(source, { mode: "transform", sourceUrl: url });
    return { format: "module", source: stripped, shortCircuit: true };
  }
  return nextLoad(url, context);
}
