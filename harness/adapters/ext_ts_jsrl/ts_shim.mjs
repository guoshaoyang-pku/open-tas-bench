import { register } from "node:module";

// Minimal headless window.ut.Tile stub for upstream jsrl data/model modules.
if (!globalThis.window) {
  globalThis.window = {};
}
if (!globalThis.window.ut) {
  globalThis.window.ut = {
    Tile: class Tile {
      constructor(ch, r, g, b) {
        this.ch = ch;
        this.r = r;
        this.g = g;
        this.b = b;
      }
    },
  };
}

// Deterministic Mulberry32 PRNG replacing upstream Math.random in Random.ts.
function createMulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let rngFn = createMulberry32(1);

globalThis.__JSRL_SEED_RNG__ = {
  n(a, b) {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    return Math.floor(rngFn() * (hi - lo + 1)) + lo;
  },
  float() {
    return rngFn();
  },
};

globalThis.__jsrlSetSeed = function __jsrlSetSeed(seed) {
  rngFn = createMulberry32(Number(seed) >>> 0);
};

// ESM resolve + load hook: resolve extensionless relative .ts imports
// and swap upstream Random.ts to delegate to globalThis.__JSRL_SEED_RNG__.
const hookSource = `
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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
  if (url.endsWith("/upstream/src/ts/Random.ts")) {
    return {
      format: "module",
      shortCircuit: true,
      source: \`export default {
  n: (a, b) => globalThis.__JSRL_SEED_RNG__.n(a, b),
};
\`,
    };
  }
  return nextLoad(url, context);
}
`;

register("data:text/javascript," + encodeURIComponent(hookSource), import.meta.url);
