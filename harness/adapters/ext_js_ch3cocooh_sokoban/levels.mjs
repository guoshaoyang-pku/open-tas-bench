// Curated Sokoban levels in exact upstream CH3COCOOH/sokoban alphabet:
//   1 = player, x = border/wall, @ = target, B = box, + = floor/space, - = unreachable space
export const UPSTREAM_META = {
  repo: "CH3COCOOH/sokoban",
  url: "https://github.com/CH3COCOOH/sokoban",
  commitFull: "5e2cee8bf91dbb24558ab7fc2a3739c878053251",
  commitShort: "5e2cee8b",
  license: "MIT",
  copyright: "Copyright (c) 2026 CH3COCOOH",
  shim: "Minimal lodash cloneDeep shim (lodash_shim.mjs)",
};

export const LEVELS = [
  {
    id: "level_01_upstream_1",
    name: "upstream_level_1",
    source: "upstream:src/backend/level.ts#1",
    rows: 6,
    cols: 6,
    raw: `
    xxxxx-
    x+++xx
    x++B1x
    xxB+@x
    -x++@x
    -xxxxx
`,
  },
  {
    id: "level_02_upstream_2",
    name: "upstream_level_2",
    source: "upstream:src/backend/level.ts#2",
    rows: 3,
    cols: 6,
    raw: `
    xxxxxx
    x1B+@x
    xxxxxx
`,
  },
  {
    id: "level_03_l_corridor",
    name: "l_corridor",
    source: "curated_corridor",
    rows: 6,
    cols: 7,
    raw: `
    xxxxxxx
    x1++@+x
    x+BxB+x
    x++++@x
    x+++xxx
    xxxxx--
`,
  },
  {
    id: "level_04_two_box_detour",
    name: "two_box_detour",
    source: "curated_detour",
    rows: 6,
    cols: 8,
    raw: `
    xxxxxxxx
    x@+++++x
    x+xB+B+x
    x+1+++xx
    x+++++@x
    xxxxxxxx
`,
  },
  {
    id: "level_05_three_box_chamber",
    name: "three_box_chamber",
    source: "curated_chamber",
    rows: 7,
    cols: 7,
    raw: `
    xxxxxxx
    x@+++@x
    x+B+B+x
    x++x++x
    x+1B+@x
    x+++++x
    xxxxxxx
`,
  },
  {
    id: "level_06_three_box_switchback",
    name: "three_box_switchback",
    source: "curated_switchback",
    rows: 7,
    cols: 8,
    raw: `
    -xxxxxxx
    xx++@++x
    x+B+xB+x
    x+1++++x
    x++B+@+x
    xx++++@x
    -xxxxxxx
`,
  },
  {
    id: "level_07_four_box_cross",
    name: "four_box_cross",
    source: "curated_cross",
    rows: 8,
    cols: 8,
    raw: `
    --xxxx--
    xxx++xxx
    x@+B++@x
    x+B1+B+x
    x++x+++x
    x@++B+@x
    xxx++xxx
    --xxxx--
`,
  },
];
