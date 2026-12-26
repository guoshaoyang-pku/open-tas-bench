let seq = 0;

export const ID = String;

export function readableUniqueId() {
  return `HanabiGame${++seq}`;
}

export function nextGameId() {
  return readableUniqueId();
}

export function uniqueId() {
  return `id_${++seq}`;
}

export function generateShuffleSeed() {
  return `deterministic_seed_${++seq}`;
}
