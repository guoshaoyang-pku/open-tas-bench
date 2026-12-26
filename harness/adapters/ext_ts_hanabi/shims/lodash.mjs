export function cloneDeep(v) {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(cloneDeep);
  const out = {};
  for (const k of Object.keys(v)) {
    out[k] = cloneDeep(v[k]);
  }
  return out;
}

export function defaults(obj, ...sources) {
  const out = obj == null ? {} : { ...obj };
  for (const src of sources) {
    if (!src) continue;
    for (const k of Object.keys(src)) {
      if (out[k] === undefined || out[k] === null) {
        out[k] = src[k];
      }
    }
  }
  return out;
}

export function findIndex(arr, pred) {
  if (!Array.isArray(arr)) return -1;
  for (let i = 0; i < arr.length; i++) {
    if (pred(arr[i], i, arr)) return i;
  }
  return -1;
}

export function flatMap(arr, fn) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const res = fn(arr[i], i, arr);
    if (Array.isArray(res)) out.push(...res);
    else out.push(res);
  }
  return out;
}

export function last(arr) {
  return Array.isArray(arr) && arr.length ? arr[arr.length - 1] : undefined;
}

export function omit(obj, keys) {
  const set = new Set(Array.isArray(keys) ? keys : [keys]);
  const out = {};
  if (!obj) return out;
  for (const k of Object.keys(obj)) {
    if (!set.has(k)) out[k] = obj[k];
  }
  return out;
}

export function range(start, end) {
  if (end === undefined) {
    end = start;
    start = 0;
  }
  const out = [];
  for (let i = start; i < end; i++) out.push(i);
  return out;
}

export function shuffle(arr) {
  // Deterministic identity copy (recreateGame is not used in adapter)
  return Array.isArray(arr) ? arr.slice() : [];
}

export function zipObject(keys, values) {
  const out = {};
  for (let i = 0; i < keys.length; i++) {
    out[keys[i]] = values[i];
  }
  return out;
}
