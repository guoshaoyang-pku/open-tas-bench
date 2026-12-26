/* 8 diverse deterministic 2-player Azul setups for ext_js_azul_ludometer. */
import { AzulState, Rng, NUM_COLORS, TILES_PER_COLOR, WALL_IDX } from "./upstream/web/player/js/engine.js";

function fullGameSetup(seed) {
  return () => AzulState.newGame(seed, new Rng(seed));
}

function buildPartialWall(coords) {
  const w = new Array(25).fill(0);
  for (const [r, c] of coords) {
    w[WALL_IDX[c * 5 + r]] = 1;
  }
  return w;
}

function countUsedTiles(state) {
  const used = [0, 0, 0, 0, 0];
  for (let p = 0; p < 2; p++) {
    for (let c = 0; c < NUM_COLORS; c++) {
      for (let r = 0; r < 5; r++) {
        if (state.walls[p][WALL_IDX[c * 5 + r]]) used[c] += 1;
      }
    }
    for (let r = 0; r < 5; r++) {
      if (state.pl_color[p][r] >= 0) used[state.pl_color[p][r]] += state.pl_count[p][r];
    }
    for (let c = 0; c < NUM_COLORS; c++) used[c] += state.floor[p][c];
  }
  for (const f of state.factories) {
    for (let c = 0; c < NUM_COLORS; c++) used[c] += f[c];
  }
  for (let c = 0; c < NUM_COLORS; c++) used[c] += state.center[c];
  return used;
}

function makeBag(used, rng) {
  const bag = [];
  for (let c = 0; c < NUM_COLORS; c++) {
    const rem = Math.max(0, TILES_PER_COLOR - used[c]);
    for (let i = 0; i < rem; i++) bag.push(c);
  }
  rng.shuffle(bag);
  return bag;
}

function buildCuratedSetup({ seed, factories, center, markerInCenter, walls, plColor, plCount, floor, floorMarker, scores, currentPlayer, firstPlayer, roundIndex }) {
  const rng = new Rng(seed);
  const setup = {
    bag: [],
    lid: [0, 0, 0, 0, 0],
    factories,
    center,
    marker_in_center: markerInCenter,
    walls,
    pl_color: plColor,
    pl_count: plCount,
    floor,
    floor_marker: floorMarker,
    scores,
    current_player: currentPlayer,
    first_player: firstPlayer,
    round_index: roundIndex,
    is_terminal: false,
    exhausted: false,
  };
  const used = countUsedTiles(setup);
  setup.bag = makeBag(used, rng);
  return AzulState.fromSetup(setup, rng);
}

export const SCENARIOS = [
  {
    level_id: "opening_seed_101",
    rng_seed: 101,
    phase: "opening",
    difficulty: "medium",
    description: "Full 2-player Azul game from deterministic deal seed 101.",
    buildState: fullGameSetup(101),
  },
  {
    level_id: "opening_seed_202",
    rng_seed: 202,
    phase: "opening",
    difficulty: "medium",
    description: "Full 2-player Azul game from deterministic deal seed 202.",
    buildState: fullGameSetup(202),
  },
  {
    level_id: "opening_seed_303",
    rng_seed: 303,
    phase: "opening",
    difficulty: "hard",
    description: "Full 2-player Azul game from deterministic deal seed 303.",
    buildState: fullGameSetup(303),
  },
  {
    level_id: "opening_seed_404",
    rng_seed: 404,
    phase: "opening",
    difficulty: "medium",
    description: "Full 2-player Azul game from deterministic deal seed 404.",
    buildState: fullGameSetup(404),
  },
  {
    level_id: "opening_seed_505",
    rng_seed: 505,
    phase: "opening",
    difficulty: "hard",
    description: "Full 2-player Azul game from deterministic deal seed 505.",
    buildState: fullGameSetup(505),
  },
  {
    level_id: "midgame_adjacency_race",
    rng_seed: 606,
    phase: "midgame",
    difficulty: "hard",
    description: "Round 3 midgame where vertical/horizontal adjacency clusters dominate scoring.",
    buildState: () =>
      buildCuratedSetup({
        seed: 606,
        factories: [
          [2, 1, 1, 0, 0],
          [0, 2, 0, 1, 1],
          [1, 0, 2, 1, 0],
          [0, 1, 1, 0, 2],
          [1, 0, 0, 2, 1],
        ],
        center: [0, 0, 0, 0, 0],
        markerInCenter: true,
        walls: [
          buildPartialWall([[0, 0], [0, 1], [1, 0], [2, 1], [3, 2]]),
          buildPartialWall([[0, 1], [0, 2], [1, 1], [2, 2], [3, 0]]),
        ],
        plColor: [[-1, 1, -1, 3, -1], [-1, -1, 0, -1, 4]],
        plCount: [[0, 1, 0, 2, 0], [0, 0, 2, 0, 1]],
        floor: [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]],
        floorMarker: [false, false],
        scores: [14, 15],
        currentPlayer: 0,
        firstPlayer: 0,
        roundIndex: 2,
      }),
  },
  {
    level_id: "midgame_floor_pressure",
    rng_seed: 707,
    phase: "midgame",
    difficulty: "hard",
    description: "Crowded center with large color stacks forcing careful overflow/penalty management.",
    buildState: () =>
      buildCuratedSetup({
        seed: 707,
        factories: [
          [3, 0, 1, 0, 0],
          [0, 3, 0, 1, 0],
          [0, 0, 0, 0, 0],
          [0, 0, 0, 0, 0],
          [0, 0, 0, 0, 0],
        ],
        center: [2, 1, 3, 2, 3],
        markerInCenter: true,
        walls: [
          buildPartialWall([[0, 0], [0, 2], [1, 2], [1, 3], [2, 0], [2, 3]]),
          buildPartialWall([[0, 1], [0, 3], [1, 0], [1, 4], [2, 2], [3, 1]]),
        ],
        plColor: [[-1, 0, 2, 4, -1], [-1, 1, 3, -1, 0]],
        plCount: [[0, 1, 2, 2, 0], [0, 1, 1, 0, 3]],
        floor: [[1, 0, 0, 0, 0], [0, 0, 0, 0, 0]],
        floorMarker: [false, false],
        scores: [22, 24],
        currentPlayer: 0,
        firstPlayer: 1,
        roundIndex: 3,
      }),
  },
  {
    level_id: "endgame_row_finish",
    rng_seed: 808,
    phase: "endgame",
    difficulty: "hard",
    description: "Tight endgame with both players 1 tile away from completing a horizontal row and triggering game end.",
    buildState: () =>
      buildCuratedSetup({
        seed: 808,
        factories: [
          [1, 1, 1, 1, 0],
          [0, 2, 0, 1, 1],
          [1, 0, 2, 0, 1],
          [0, 0, 0, 0, 0],
          [0, 0, 0, 0, 0],
        ],
        center: [1, 0, 1, 2, 1],
        markerInCenter: false,
        walls: [
          buildPartialWall([
            [0, 0], [0, 1], [0, 2], [0, 3],
            [1, 0], [1, 2], [1, 3],
            [2, 1], [2, 2], [2, 4],
            [3, 0], [3, 3],
          ]),
          buildPartialWall([
            [0, 0], [0, 1], [0, 3], [0, 4],
            [1, 1], [1, 2], [1, 4],
            [2, 0], [2, 2], [2, 3],
            [3, 1], [3, 2],
          ]),
        ],
        plColor: [[-1, 1, -1, 2, 4], [-1, -1, 4, 0, 1]],
        plCount: [[0, 1, 0, 2, 3], [0, 0, 2, 3, 2]],
        floor: [[0, 0, 0, 0, 0], [0, 1, 0, 0, 0]],
        floorMarker: [false, true],
        scores: [42, 44],
        currentPlayer: 0,
        firstPlayer: 1,
        roundIndex: 4,
      }),
  },
];
