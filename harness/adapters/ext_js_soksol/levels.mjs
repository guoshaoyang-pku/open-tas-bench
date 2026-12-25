// Curated Sokoban puzzle suite in exact alexander-fenster/soksol input.txt format.
// Alphabet: '#' wall, '.' empty floor, 'o' goal, 'x' box, 'X' box on goal,
//           's' player start, 'S' player start on goal.
// Bounds: 1 <= rows (M), cols (N) <= 14 (upstream NMAX = 16 with 1-cell border walls).

export const UPSTREAM_META = {
  repo: "alexander-fenster/soksol",
  url: "https://github.com/alexander-fenster/soksol",
  commitFull: "6d00bc311e217f3e88c30f58bfd7def9f2eb595e",
  commitShort: "6d00bc31",
  license: "MIT",
  copyright: "Copyright (c) 2013 Alexander Fenster",
  batch: 45,
};

export const LEVELS = [
  {
    id: "level_01_micro_pair",
    name: "micro_pair",
    source: "curated_warmup",
    notes: "5x6 warmup, 2 boxes, exact move-optimal baseline vs TAS",
    rows: 5,
    cols: 6,
    grid: [
      "######",
      "#s...#",
      "#.x.o#",
      "#.x.o#",
      "######",
    ],
  },
  {
    id: "level_02_start_on_goal",
    name: "start_on_goal",
    source: "curated_alphabet_test",
    notes: "6x6, 2 boxes, exercises upstream X (box-on-goal) and S (player-on-goal) tokens",
    rows: 6,
    cols: 6,
    grid: [
      "######",
      "#....#",
      "#.X..#",
      "#.xS.#",
      "#....#",
      "######",
    ],
  },
  {
    id: "level_03_corridor_shuffle",
    name: "corridor_shuffle",
    source: "curated_nonsquare",
    notes: "7x6 non-square (M!=N), 2 boxes, corridor parking and routing",
    rows: 7,
    cols: 6,
    grid: [
      "######",
      "#o...#",
      "#.##.#",
      "#.xs.#",
      "#..x.#",
      "#...o#",
      "######",
    ],
  },
  {
    id: "level_04_nonsquare_preplaced",
    name: "nonsquare_preplaced",
    source: "curated_bug_probe",
    notes: "6x8 non-square (M!=N), 3 boxes with 1 pre-placed X; exercises upstream soksol.c:345 field[j][i] swap bug",
    rows: 6,
    cols: 8,
    grid: [
      "########",
      "#o..o.X#",
      "#..#x..#",
      "#s.x...#",
      "#......#",
      "########",
    ],
  },
  {
    id: "level_05_fenster_input",
    name: "fenster_input",
    source: "upstream:input.txt",
    notes: "Exact verbatim upstream alexander-fenster/soksol input.txt (9x9, 4 boxes; upstream BFS = 185 moves)",
    rows: 9,
    cols: 9,
    grid: [
      "#####....",
      "#...#####",
      "#.#.#...#",
      "#.x...x.#",
      "#oo#x#x##",
      "#osx...#.",
      "#oo..###.",
      "######...",
      ".........",
    ],
  },
  {
    id: "level_06_three_box_vault",
    name: "three_box_vault",
    source: "curated_vault",
    notes: "7x7, 3 boxes, tight inner divider requiring sequential vault routing",
    rows: 7,
    cols: 7,
    grid: [
      "#######",
      "#..o..#",
      "#.x#x.#",
      "#o.s.o#",
      "#..x..#",
      "#.....#",
      "#######",
    ],
  },
  {
    id: "level_07_four_box_cross",
    name: "four_box_cross",
    source: "curated_cross",
    notes: "8x8, 4 boxes, symmetric cross room with central pillar and corner avoidance",
    rows: 8,
    cols: 8,
    grid: [
      "########",
      "#..oo..#",
      "#..#...#",
      "#o.xx.o#",
      "#..sx..#",
      "#..x...#",
      "#......#",
      "########",
    ],
  },
];

export function formatInputTxt(level) {
  return `${level.rows} ${level.cols}\n${level.grid.join("\n")}\n`;
}
