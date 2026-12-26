// 8 deterministic Reversi/Othello openings for ext_js_reversai.
// Each sequence is applied from the standard initial 4-disc position using upstream Game.placePiece().

export const SCENARIOS = [
  {
    id: "std_start",
    category: "opening",
    name: "Standard Start (4 discs)",
    prefix: [],
  },
  {
    id: "tiger",
    category: "opening",
    name: "Tiger Opening",
    prefix: ["d3", "c3", "c4", "c5", "b4", "d2"],
  },
  {
    id: "rose_tamenori",
    category: "opening",
    name: "Rose-v-Tamenori Opening",
    prefix: ["d3", "c3", "c4", "e3", "f4", "c5"],
  },
  {
    id: "cow",
    category: "opening",
    name: "Cow Opening (5-ply)",
    prefix: ["d3", "c5", "d6", "e3", "f4"],
  },
  {
    id: "diagonal",
    category: "opening",
    name: "Diagonal Opening (5-ply)",
    prefix: ["d3", "c3", "c4", "c5", "d6"],
  },
  {
    id: "parallel",
    category: "opening",
    name: "Parallel Opening (3-ply)",
    prefix: ["d3", "c5", "f6"],
  },
  {
    id: "heath",
    category: "opening",
    name: "Heath Opening",
    prefix: ["d3", "c3", "c4", "e3", "f4", "f5"],
  },
  {
    id: "perpendicular",
    category: "opening",
    name: "Perpendicular Opening (3-ply)",
    prefix: ["d3", "c5", "e6"],
  },
];
