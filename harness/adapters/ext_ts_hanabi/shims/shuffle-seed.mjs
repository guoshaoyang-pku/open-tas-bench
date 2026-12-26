import crypto from "node:crypto";

/**
 * Deterministic SHA-256-seeded Fisher-Yates shuffle shim for `shuffle-seed`.
 * Guarantees 100% cross-run and cross-platform determinism for any string seed.
 */
export function shuffle(arr, seed) {
  const out = Array.isArray(arr) ? arr.slice() : [];
  const seedStr = String(seed ?? "0");
  let counter = 0;

  function nextUint32() {
    const h = crypto.createHash("sha256").update(`${seedStr}:${counter++}`).digest();
    return h.readUInt32BE(0);
  }

  for (let i = out.length - 1; i > 0; i--) {
    const j = nextUint32() % (i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}
