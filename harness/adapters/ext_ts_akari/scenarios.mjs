import "./ts_shim.mjs";
import { PUZZLE_DEFS, buildPuzzle } from "./upstream/src/puzzles.ts";

function findDef(name) {
  const found = PUZZLE_DEFS.find((d) => d.name === name);
  if (!found) throw new Error(`Missing upstream puzzle def: ${name}`);
  return found;
}

export const SCENARIO_DEFS = [
  {
    level_id: "akari_5x5_alcove",
    rng_seed: 1001,
    difficulty: "easy",
    source: "curated 5x5 (solver-derived unique clues)",
    description: "5x5 compact alcove grid with rotational wall symmetry.",
    def: {
      name: "Alcove",
      mask: [
        ".....",
        ".#.#.",
        "..#..",
        ".#.#.",
        ".....",
      ],
    },
  },
  {
    level_id: "akari_6x6_cross",
    rng_seed: 1002,
    difficulty: "easy",
    source: "curated 6x6 (solver-derived unique clues)",
    description: "6x6 offset cross layout creating tight beam corridors.",
    def: {
      name: "Cross",
      mask: [
        "..#...",
        ".#..#.",
        "......",
        "......",
        ".#..#.",
        "...#..",
      ],
    },
  },
  {
    level_id: "akari_6x6_corners",
    rng_seed: 1003,
    difficulty: "medium",
    source: "curated 6x6 (solver-derived unique clues, requires search)",
    description: "6x6 sparse corner-wall layout requiring multi-clue branching.",
    def: {
      name: "Corners",
      mask: [
        ".....#",
        "...#..",
        "#.....",
        ".....#",
        "..#...",
        "#.....",
      ],
    },
  },
  {
    level_id: "akari_7x7_foyer",
    rng_seed: 1004,
    difficulty: "easy",
    source: "upstream PUZZLE_DEFS[Foyer]",
    description: "Official upstream 7x7 Foyer puzzle (10 walls, 7 bulbs).",
    def: findDef("Foyer"),
  },
  {
    level_id: "akari_7x7_lantern",
    rng_seed: 1005,
    difficulty: "medium",
    source: "upstream PUZZLE_DEFS[Lantern]",
    description: "Official upstream 7x7 Lantern puzzle (12 walls, 7 bulbs).",
    def: findDef("Lantern"),
  },
  {
    level_id: "akari_8x8_pinwheel",
    rng_seed: 1006,
    difficulty: "medium",
    source: "upstream PUZZLE_DEFS[Pinwheel]",
    description: "Official upstream 8x8 Pinwheel puzzle (16 walls, 10 bulbs).",
    def: findDef("Pinwheel"),
  },
  {
    level_id: "akari_9x9_courtyard",
    rng_seed: 1007,
    difficulty: "hard",
    source: "upstream PUZZLE_DEFS[Courtyard]",
    description: "Official upstream 9x9 Courtyard puzzle (16 walls, 10 bulbs).",
    def: findDef("Courtyard"),
  },
  {
    level_id: "akari_10x10_gallery",
    rng_seed: 1008,
    difficulty: "hard",
    source: "upstream PUZZLE_DEFS[Gallery]",
    description: "Official upstream 10x10 Gallery puzzle (20 walls, 16 bulbs).",
    def: findDef("Gallery"),
  },
];

export function buildScenarios() {
  return SCENARIO_DEFS.map((s) => {
    const built = buildPuzzle(s.def);
    return {
      ...s,
      rows: built.puzzle.rows,
      cols: built.puzzle.cols,
      puzzle: built.puzzle,
      expectedSolution: built.solution,
    };
  });
}
