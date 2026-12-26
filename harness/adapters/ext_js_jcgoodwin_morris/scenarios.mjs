// 8 deterministic Nine Men's Morris opening prefixes (all placements, standard algebraic coords).
export const SCENARIOS = [
  {
    id: "std_start",
    name: "Standard Empty Start (0-ply)",
    prefix: [],
  },
  {
    id: "outer_corners",
    name: "Outer Corners Race (4-ply)",
    prefix: ["a7", "g7", "g1", "a1"],
  },
  {
    id: "middle_cross",
    name: "Middle Cross Battle (4-ply)",
    prefix: ["d6", "d2", "b4", "f4"],
  },
  {
    id: "inner_hub",
    name: "Inner Square Hub (4-ply)",
    prefix: ["c5", "e5", "e3", "c3"],
  },
  {
    id: "mill_threat",
    name: "Asymmetric Mill Threat (4-ply)",
    prefix: ["a7", "d6", "d7", "f4"],
  },
  {
    id: "diagonal_lock",
    name: "Outer-Middle Diagonal (4-ply)",
    prefix: ["a7", "b6", "g1", "f2"],
  },
  {
    id: "center_band",
    name: "Central Band Clash (4-ply)",
    prefix: ["b4", "f4", "d6", "d2"],
  },
  {
    id: "wide_flank",
    name: "Wide Opposite Flanks (4-ply)",
    prefix: ["a4", "g4", "d7", "d1"],
  },
];
