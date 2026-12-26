import { register } from "node:module";

const hookSource = `
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TYPE_NAMES = new Set([
  "IHitoriBoard",
  "IHitoriRow",
  "IHitoriColumn",
  "IHitoriCell",
  "LineTransformer",
  "BoardTransformer",
  "LineChecker",
  "BoardChecker",
]);

function annotateTypeImports(code) {
  return code.replace(
    /(import|export)\\s*\\{([^}]*)\\}(\\s*from\\s*['"][^'"]+['"])/g,
    (match, kw, specList, fromPart) => {
      const specs = specList
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (specs.length === 0) return match;
      const rewritten = specs.map((s) => {
        if (s.startsWith("type ")) return s;
        const base = s.split(/\\s+as\\s+/)[0].trim();
        return TYPE_NAMES.has(base) ? "type " + s : s;
      });
      return kw + " { " + rewritten.join(", ") + " }" + fromPart;
    }
  );
}

export async function resolve(specifier, context, nextResolve) {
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

export async function load(url, context, nextLoad) {
  const res = await nextLoad(url, context);
  if (url.endsWith(".ts") && url.includes("/upstream/src/") && res.source != null) {
    const raw =
      typeof res.source === "string"
        ? res.source
        : Buffer.from(res.source).toString("utf8");
    return {
      ...res,
      source: annotateTypeImports(raw),
    };
  }
  return res;
}
`;

register("data:text/javascript," + encodeURIComponent(hookSource), import.meta.url);
