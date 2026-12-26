// 8 deterministic openings across upstream rulesets (Italian, English, Brazilian).
// Each opening applies explicit legal plies from INITIAL_PIECES before the agents play.
export const SCENARIOS = [
  {
    id: "opening_it_01",
    name: "Italian - Wing Advance (a3-b4)",
    version: "italian",
    category: "italian_opening",
    maxPlies: 160,
    openingMoves: [
      { fromX: 0, fromY: 5, toX: 1, toY: 4 },
      { fromX: 1, fromY: 2, toX: 0, toY: 3 },
    ],
  },
  {
    id: "opening_it_02",
    name: "Italian - Center Left (c3-b4)",
    version: "italian",
    category: "italian_opening",
    maxPlies: 160,
    openingMoves: [
      { fromX: 2, fromY: 5, toX: 1, toY: 4 },
      { fromX: 3, fromY: 2, toX: 2, toY: 3 },
    ],
  },
  {
    id: "opening_it_03",
    name: "Italian - Center Push (c3-d4)",
    version: "italian",
    category: "italian_opening",
    maxPlies: 160,
    openingMoves: [
      { fromX: 2, fromY: 5, toX: 3, toY: 4 },
      { fromX: 5, fromY: 2, toX: 4, toY: 3 },
    ],
  },
  {
    id: "opening_it_04",
    name: "Italian - Right Flank (e3-d4)",
    version: "italian",
    category: "italian_opening",
    maxPlies: 160,
    openingMoves: [
      { fromX: 4, fromY: 5, toX: 3, toY: 4 },
      { fromX: 1, fromY: 2, toX: 2, toY: 3 },
    ],
  },
  {
    id: "opening_en_01",
    name: "English - Old Faithful (b6-a5, c3-d4)",
    version: "english",
    category: "english_opening",
    maxPlies: 160,
    openingMoves: [
      { fromX: 1, fromY: 2, toX: 0, toY: 3 },
      { fromX: 2, fromY: 5, toX: 3, toY: 4 },
    ],
  },
  {
    id: "opening_en_02",
    name: "English - Double Corner (d6-c5, e3-d4)",
    version: "english",
    category: "english_opening",
    maxPlies: 160,
    openingMoves: [
      { fromX: 3, fromY: 2, toX: 2, toY: 3 },
      { fromX: 4, fromY: 5, toX: 3, toY: 4 },
    ],
  },
  {
    id: "opening_br_01",
    name: "Brazilian - Flying Kings Central (e3-f4)",
    version: "brazilian",
    category: "brazilian_opening",
    maxPlies: 160,
    openingMoves: [
      { fromX: 4, fromY: 5, toX: 5, toY: 4 },
      { fromX: 3, fromY: 2, toX: 4, toY: 3 },
    ],
  },
  {
    id: "opening_br_02",
    name: "Brazilian - Flying Kings Flank (g3-f4)",
    version: "brazilian",
    category: "brazilian_opening",
    maxPlies: 160,
    openingMoves: [
      { fromX: 6, fromY: 5, toX: 5, toY: 4 },
      { fromX: 5, fromY: 2, toX: 6, toY: 3 },
    ],
  },
];
