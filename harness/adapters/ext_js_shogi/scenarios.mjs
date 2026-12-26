/**
 * Curated Shogi benchmark scenarios (SFEN) spanning tsume, tactics, endgame, middlegame, and opening.
 * Black (Sente) is always the evaluated agent; White (Gote) is the fixed deterministic opponent.
 */
export const SCENARIOS = [
  {
    id: "tsume1_gold_head",
    name: "Tsume-1: Head Gold Drop",
    category: "tsume_1",
    fen: "4k4/9/4G4/9/9/9/9/9/4K4 b G 1",
    maxPlies: 6,
  },
  {
    id: "tsume3_silver_gold",
    name: "Tsume-3: Silver & Gold Corner Net",
    category: "tsume_3",
    fen: "7gk/9/7P1/9/9/9/9/9/4K4 b GS 1",
    maxPlies: 10,
  },
  {
    id: "tsume5_rook_gold",
    name: "Tsume-5: Rook & Gold Edge Mate",
    category: "tsume_5",
    fen: "6nkl/7pp/6G2/9/9/9/9/9/4K4 b RG 1",
    maxPlies: 14,
  },
  {
    id: "tactic_knight_fork",
    name: "Tactic: Knight Promotion & Rook Skirmish",
    category: "tactic",
    fen: "lnsgk1snl/1r4gb1/pppppp1pp/6p2/5N3/2P3P2/PP1PPP1PP/1B4SR1/LNSGK2NL b - 1",
    maxPlies: 30,
  },
  {
    id: "tactic_rook_break",
    name: "Tactic: Rook Breakthrough & Horse",
    category: "tactic",
    fen: "ln1gk1snl/1r4gb1/p1ppppppp/1p6P/9/2P3B2/PP1PPPP2/1S4SR1/LN1GK2NL b R 1",
    maxPlies: 32,
  },
  {
    id: "endgame_race",
    name: "Endgame: Mutual King Attack Race",
    category: "endgame",
    fen: "4kg3/5s3/3+R1p3/4P4/9/4p4/3P1G3/5S3/4KG3 b G 1",
    maxPlies: 36,
  },
  {
    id: "middlegame_yagura",
    name: "Middlegame: Yagura Tension",
    category: "middlegame",
    fen: "ln1gk1snl/1r4gb1/p1ppppppp/1p7/9/2PP1P3/PP2P1PPP/1BSG1S1R1/LN2KG1NL b - 1",
    maxPlies: 32,
  },
  {
    id: "opening_hirate",
    name: "Opening: Standard Hirate",
    category: "opening",
    fen: "lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1",
    maxPlies: 30,
  },
];
