// 8 curated diverse Mancala (Kalah 6x4, 48 total stones) positions.
// Layout: [P1: 0..5, P1_STORE: 6, P2: 7..12, P2_STORE: 13]. P1 always moves first.
export const SCENARIOS = [
  {
    level_id: 'opening_standard',
    seed: 101,
    phase: 'opening',
    difficulty: 'medium',
    description: 'Classic Kalah starting position (4 stones per pit, empty stores).',
    pits: [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0],
  },
  {
    level_id: 'opening_after_extra_turn',
    seed: 202,
    phase: 'opening',
    difficulty: 'medium',
    description: 'Common opening after P1 took the pit-2 extra turn and played pit 5.',
    pits: [4, 4, 0, 5, 5, 0, 2, 5, 5, 5, 5, 4, 4, 0],
  },
  {
    level_id: 'midgame_extra_turn_chain',
    seed: 303,
    phase: 'midgame',
    difficulty: 'medium',
    description: 'Tactical midgame featuring chained extra-turn setups on P1 side.',
    pits: [6, 5, 4, 3, 2, 1, 4, 3, 2, 4, 5, 3, 2, 4],
  },
  {
    level_id: 'midgame_capture_trap',
    seed: 404,
    phase: 'midgame',
    difficulty: 'hard',
    description: 'Position where P1 pit 0 lands empty at pit 1 for a tempting capture that risks counterplay.',
    pits: [1, 0, 3, 2, 5, 1, 8, 2, 1, 4, 1, 7, 3, 10],
  },
  {
    level_id: 'midgame_starvation_race',
    seed: 505,
    phase: 'midgame',
    difficulty: 'hard',
    description: 'Asymmetric race where P2 is low on stones and sweep-end timing is critical.',
    pits: [2, 3, 1, 4, 2, 5, 12, 1, 0, 2, 1, 1, 1, 13],
  },
  {
    level_id: 'midgame_heavy_p1_pit',
    seed: 606,
    phase: 'midgame',
    difficulty: 'hard',
    description: 'Loaded P1 pit with 11 stones enabling wrap-around sowing and multi-pit swings.',
    pits: [11, 2, 0, 3, 1, 2, 7, 3, 2, 4, 1, 3, 1, 8],
  },
  {
    level_id: 'endgame_close_tactical',
    seed: 707,
    phase: 'endgame',
    difficulty: 'hard',
    description: 'Tight endgame (14 stones remaining on board) decided by exact search.',
    pits: [0, 2, 1, 0, 3, 1, 17, 1, 0, 2, 1, 2, 1, 17],
  },
  {
    level_id: 'endgame_uphill_defense',
    seed: 808,
    phase: 'endgame',
    difficulty: 'xhard',
    description: 'Uphill endgame where P1 trails in stores (15 vs 21); preserves honest draws/losses.',
    pits: [1, 0, 2, 1, 1, 2, 15, 0, 1, 0, 2, 1, 1, 21],
  },
];

for (const sc of SCENARIOS) {
  const sum = sc.pits.reduce((a, b) => a + b, 0);
  if (sc.pits.length !== 14 || sum !== 48) {
    throw new Error(`Invalid scenario ${sc.level_id}: len=${sc.pits.length}, sum=${sum}`);
  }
}
