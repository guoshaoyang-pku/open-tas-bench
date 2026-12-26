// Curated diverse Xiangqi benchmark positions for ext_js_xiangqi
// FEN convention: 10 rows (rank 0 = Black back rank, rank 9 = Red back rank), 9 files (a..i).
// Uppercase = Red (moves up toward rank 0), lowercase = Black (moves down toward rank 9).

export const SCENARIOS = [
  {
    id: "open_standard",
    category: "opening",
    name: "Standard Opening (32 pieces)",
    fen: "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w",
    maxPlies: 24,
  },
  {
    id: "open_central_cannon",
    category: "opening",
    name: "Central Cannon vs Screen Horse",
    fen: "1rbakabnr/9/1cn4c1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C1N2/9/RNBAKAB1R w",
    maxPlies: 24,
  },
  {
    id: "tactic_fork_pin",
    category: "tactic",
    name: "Central File Pressure (R+C+N)",
    fen: "3akab2/9/4c2n1/p3r3p/4R4/2N3P2/P7P/4C4/9/3AKAB2 w",
    maxPlies: 24,
  },
  {
    id: "tactic_discovered_check",
    category: "tactic",
    name: "Cannon-Rook Battery Attack",
    fen: "3aka3/9/2n1c4/r8/9/4R4/6N2/4C4/9/3K5 w",
    maxPlies: 20,
  },
  {
    id: "tactic_backrank_mate",
    category: "tactic",
    name: "Back-Rank Palace Assault (R+N+C)",
    fen: "2b1k4/3a1a3/9/9/9/4N4/9/4R3r/4C4/3K5 w",
    maxPlies: 20,
  },
  {
    id: "endgame_rook_pawn_vs_rook_guards",
    category: "endgame",
    name: "Rook + High Pawn vs Rook + 2 Guards",
    fen: "3aka3/9/4P4/9/3r5/9/9/3R5/4A4/4K4 w",
    maxPlies: 24,
  },
  {
    id: "endgame_knight_pawn_vs_guards",
    category: "endgame",
    name: "Knight + High Pawn vs 2 Guards",
    fen: "3aka3/9/4P4/9/2N6/9/9/9/9/3K5 w",
    maxPlies: 24,
  },
  {
    id: "endgame_double_rook_mate",
    category: "endgame",
    name: "Double Rook vs Full Palace Defense",
    fen: "2bakab2/9/9/9/9/9/9/1R5R1/9/3K5 w",
    maxPlies: 24,
  },
];
