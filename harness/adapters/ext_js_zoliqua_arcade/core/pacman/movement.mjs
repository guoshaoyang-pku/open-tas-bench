// apps/pacman/src/logic/grid.ts
function key(v) {
  return `${v.x},${v.y}`;
}
function inBounds(v, cols, rows) {
  return v.x >= 0 && v.x < cols && v.y >= 0 && v.y < rows;
}
function isWall(v, walls) {
  return walls.has(key(v));
}
function neighbour(pos, dir) {
  switch (dir) {
    case "UP":
      return { x: pos.x, y: pos.y - 1 };
    case "DOWN":
      return { x: pos.x, y: pos.y + 1 };
    case "LEFT":
      return { x: pos.x - 1, y: pos.y };
    case "RIGHT":
      return { x: pos.x + 1, y: pos.y };
    case "NONE":
      return { x: pos.x, y: pos.y };
  }
}
function tunnelWrap(v, tunnelRow, cols) {
  if (v.y !== tunnelRow) return v;
  if (v.x < 0) return { x: cols - 1, y: v.y };
  if (v.x >= cols) return { x: 0, y: v.y };
  return v;
}

// apps/pacman/src/logic/movement.ts
function stepWithWrap(pos, dir, tunnelRow, cols) {
  if (dir === "NONE") return pos;
  return tunnelWrap(neighbour(pos, dir), tunnelRow, cols);
}
function canMove(pos, dir, walls, cols, rows, tunnelRow) {
  if (dir === "NONE") return false;
  const next = stepWithWrap(pos, dir, tunnelRow, cols);
  return inBounds(next, cols, rows) && !isWall(next, walls);
}
export {
  canMove,
  stepWithWrap
};
