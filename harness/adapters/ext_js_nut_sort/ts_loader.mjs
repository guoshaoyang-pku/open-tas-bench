import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

export async function resolve(specifier, context, nextResolve) {
  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    !path.extname(specifier) &&
    context.parentURL &&
    context.parentURL.endsWith(".ts")
  ) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const candidate = path.join(parentDir, `${specifier}.ts`);
    if (fs.existsSync(candidate)) {
      return { url: pathToFileURL(candidate).href, shortCircuit: true };
    }
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.endsWith(".json")) {
    const source = fs.readFileSync(fileURLToPath(url), "utf8");
    return { format: "json", source, shortCircuit: true };
  }
  if (url.endsWith(".ts")) {
    const source = fs.readFileSync(fileURLToPath(url), "utf8");
    const stripped = stripTypeScriptTypes(source, { mode: "strip", sourceUrl: url });
    return { format: "module", source: stripped, shortCircuit: true };
  }
  return nextLoad(url, context);
}
