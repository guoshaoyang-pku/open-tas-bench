// Minimal lodash shim for CH3COCOOH/sokoban src/backend/{game,solver}.ts.
// Upstream imports only `_.cloneDeep(...)`.
export function cloneDeep(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (value instanceof Set) {
    const out = new Set();
    for (const item of value) out.add(cloneDeep(item));
    return out;
  }
  if (value instanceof Map) {
    const out = new Map();
    for (const [k, v] of value.entries()) out.set(cloneDeep(k), cloneDeep(v));
    return out;
  }
  if (Array.isArray(value)) {
    return value.map((item) => cloneDeep(item));
  }
  const copy = Object.create(Object.getPrototypeOf(value));
  for (const key of Object.keys(value)) {
    copy[key] = cloneDeep(value[key]);
  }
  return copy;
}

export default { cloneDeep };
