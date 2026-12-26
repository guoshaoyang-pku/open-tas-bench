// Curated benchmark corpus extracted verbatim from approximatelabs/pencil-puzzle-bench
// (commit 518012b082873f4d1691e320d2de00a0b896dafa), vendored ppbench/vendor/pzprjs/dist/js/pzpr-samples/*.js

export const UPSTREAM_REPO = "approximatelabs/pencil-puzzle-bench";
export const UPSTREAM_COMMIT = "518012b08287";
export const UPSTREAM_COMMIT_FULL = "518012b082873f4d1691e320d2de00a0b896dafa";
export const UPSTREAM_LICENSE = "MIT";
export const GAME_ID = "ext_js_pencil_puzzle_bench";
export const METRIC_LABEL = "Verified solve score (10000 - actions when pzpr.js check().complete is true; higher is better)";

export const LEVELS = [
  {
    level_id: "nurikabe_5x5",
    pid: "nurikabe",
    name: "Nurikabe 5x5",
    puzzle_url: "nurikabe/5/5/g5k2o1k3g",
    grid_size: "5x5",
    difficulty: "easy",
    category: "shading_islands",
    source_file: "ppbench/vendor/pzprjs/dist/js/pzpr-samples/nurikabe.js",
  },
  {
    level_id: "slither_5x5",
    pid: "slither",
    name: "Slitherlink 5x5",
    puzzle_url: "slither/5/5/cbcbcddad",
    grid_size: "5x5",
    difficulty: "medium",
    category: "edge_loop",
    source_file: "ppbench/vendor/pzprjs/dist/js/pzpr-samples/slither.js",
  },
  {
    level_id: "lightup_6x6",
    pid: "lightup",
    name: "Akari (Light Up) 6x6",
    puzzle_url: "lightup/6/6/nekcakbl",
    grid_size: "6x6",
    difficulty: "easy",
    category: "illumination",
    source_file: "ppbench/vendor/pzprjs/dist/js/pzpr-samples/lightup.js",
  },
  {
    level_id: "shikaku_6x6",
    pid: "shikaku",
    name: "Shikaku 6x6",
    puzzle_url: "shikaku/6/6/j3g56h6t6h23g5j",
    grid_size: "6x6",
    difficulty: "medium",
    category: "rect_partition",
    source_file: "ppbench/vendor/pzprjs/dist/js/pzpr-samples/shikaku.js",
  },
  {
    level_id: "heyawake_6x6",
    pid: "heyawake",
    name: "Heyawake 6x6",
    puzzle_url: "heyawake/6/6/lll155007rs12222j",
    grid_size: "6x6",
    difficulty: "hard",
    category: "room_shading",
    source_file: "ppbench/vendor/pzprjs/dist/js/pzpr-samples/heyawake.js",
  },
  {
    level_id: "mashu_6x6",
    pid: "mashu",
    name: "Masyu 6x6",
    puzzle_url: "mashu/6/6/1063000i3000",
    grid_size: "6x6",
    difficulty: "hard",
    category: "cell_loop",
    source_file: "ppbench/vendor/pzprjs/dist/js/pzpr-samples/mashu.js",
  },
  {
    level_id: "tapa_5x5",
    pid: "tapa",
    name: "Tapa 5x5",
    puzzle_url: "tapa/5/5/3n5hchhajn2",
    grid_size: "5x5",
    difficulty: "medium",
    category: "wall_shading",
    source_file: "ppbench/vendor/pzprjs/dist/js/pzpr-samples/tapa.js",
  },
  {
    level_id: "kakuro_5x5",
    pid: "kakuro",
    name: "Kakuro 5x5",
    puzzle_url: "kakuro/5/5/48la0.na0lh3l0Bn.0cl.c4a3",
    grid_size: "5x5",
    difficulty: "medium",
    category: "cross_sum",
    source_file: "ppbench/vendor/pzprjs/dist/js/pzpr-samples/kakuro.js",
  },
];
