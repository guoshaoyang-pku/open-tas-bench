export const SCENARIOS = [
  {
    "level_id": "ripple_5x5_01",
    "rng_seed": 5901,
    "n": 5,
    "regionOf": [
      2,
      2,
      1,
      4,
      4,
      2,
      1,
      1,
      4,
      4,
      1,
      1,
      7,
      0,
      0,
      6,
      3,
      7,
      0,
      5,
      3,
      3,
      3,
      3,
      5
    ],
    "region_count": 8,
    "givens": [
      [
        3,
        1
      ],
      [
        7,
        5
      ],
      [
        23,
        5
      ]
    ],
    "move_limit": 25,
    "difficulty": "hidden",
    "source": "deterministic_gen(seed=5901)",
    "description": "5x5 deterministic Ripple Effect puzzle verified unique via upstream probe"
  },
  {
    "level_id": "ripple_5x5_02",
    "rng_seed": 5902,
    "n": 5,
    "regionOf": [
      4,
      4,
      1,
      1,
      3,
      4,
      4,
      7,
      1,
      3,
      6,
      8,
      0,
      2,
      2,
      6,
      6,
      0,
      0,
      2,
      9,
      9,
      9,
      5,
      5
    ],
    "region_count": 10,
    "givens": [
      [
        0,
        1
      ],
      [
        1,
        2
      ]
    ],
    "move_limit": 25,
    "difficulty": "ripple",
    "source": "deterministic_gen(seed=5902)",
    "description": "5x5 deterministic Ripple Effect puzzle verified unique via upstream probe"
  },
  {
    "level_id": "ripple_6x6_ripple",
    "rng_seed": 5903,
    "n": 6,
    "regionOf": [
      2,
      2,
      9,
      9,
      5,
      8,
      4,
      2,
      9,
      9,
      5,
      8,
      4,
      2,
      9,
      5,
      5,
      6,
      1,
      1,
      3,
      0,
      5,
      6,
      1,
      1,
      3,
      0,
      0,
      6,
      7,
      7,
      3,
      10,
      10,
      6
    ],
    "region_count": 11,
    "givens": [
      [
        1,
        1
      ],
      [
        9,
        5
      ],
      [
        12,
        2
      ],
      [
        24,
        4
      ]
    ],
    "move_limit": 36,
    "difficulty": "ripple",
    "source": "upstream/src/puzzles.json[6]",
    "description": "6x6 upstream Ripple Effect puzzle (ripple difficulty)"
  },
  {
    "level_id": "ripple_6x6_hidden",
    "rng_seed": 5904,
    "n": 6,
    "regionOf": [
      12,
      0,
      0,
      7,
      7,
      4,
      8,
      1,
      0,
      7,
      2,
      4,
      8,
      8,
      0,
      7,
      2,
      4,
      6,
      6,
      6,
      3,
      2,
      11,
      6,
      3,
      3,
      3,
      2,
      2,
      9,
      9,
      5,
      5,
      5,
      10
    ],
    "region_count": 13,
    "givens": [
      [
        16,
        1
      ],
      [
        20,
        2
      ],
      [
        21,
        4
      ]
    ],
    "move_limit": 36,
    "difficulty": "hidden",
    "source": "upstream/src/puzzles.json[6]",
    "description": "6x6 upstream Ripple Effect puzzle (hidden difficulty)"
  },
  {
    "level_id": "ripple_8x8_ripple",
    "rng_seed": 5905,
    "n": 8,
    "regionOf": [
      12,
      14,
      14,
      10,
      21,
      21,
      17,
      17,
      12,
      14,
      3,
      3,
      13,
      13,
      17,
      17,
      19,
      14,
      3,
      3,
      13,
      13,
      2,
      4,
      1,
      20,
      5,
      11,
      7,
      13,
      13,
      4,
      1,
      20,
      5,
      5,
      7,
      7,
      7,
      4,
      1,
      6,
      6,
      6,
      16,
      7,
      7,
      9,
      15,
      15,
      6,
      8,
      8,
      18,
      9,
      9,
      15,
      15,
      6,
      8,
      8,
      8,
      0,
      9
    ],
    "region_count": 22,
    "givens": [
      [
        15,
        4
      ],
      [
        20,
        6
      ],
      [
        55,
        3
      ],
      [
        59,
        1
      ],
      [
        60,
        2
      ]
    ],
    "move_limit": 64,
    "difficulty": "ripple",
    "source": "upstream/src/puzzles.json[8]",
    "description": "8x8 upstream Ripple Effect puzzle (ripple difficulty)"
  },
  {
    "level_id": "ripple_8x8_hidden",
    "rng_seed": 5906,
    "n": 8,
    "regionOf": [
      3,
      3,
      3,
      1,
      0,
      0,
      0,
      0,
      3,
      3,
      2,
      1,
      1,
      4,
      16,
      0,
      7,
      3,
      2,
      1,
      1,
      4,
      4,
      0,
      7,
      7,
      2,
      1,
      13,
      9,
      4,
      9,
      5,
      2,
      2,
      11,
      9,
      9,
      9,
      9,
      5,
      5,
      6,
      6,
      6,
      8,
      8,
      8,
      5,
      6,
      6,
      6,
      10,
      10,
      10,
      14,
      15,
      12,
      12,
      12,
      10,
      14,
      14,
      14
    ],
    "region_count": 17,
    "givens": [
      [
        6,
        5
      ],
      [
        7,
        4
      ],
      [
        17,
        2
      ],
      [
        19,
        4
      ],
      [
        27,
        6
      ],
      [
        30,
        4
      ],
      [
        32,
        3
      ],
      [
        33,
        5
      ],
      [
        38,
        2
      ],
      [
        39,
        6
      ],
      [
        44,
        1
      ],
      [
        57,
        2
      ]
    ],
    "move_limit": 64,
    "difficulty": "hidden",
    "source": "upstream/src/puzzles.json[8]",
    "description": "8x8 upstream Ripple Effect puzzle (hidden difficulty)"
  },
  {
    "level_id": "ripple_10x10_01",
    "rng_seed": 5907,
    "n": 10,
    "regionOf": [
      20,
      8,
      22,
      22,
      22,
      21,
      26,
      26,
      0,
      18,
      20,
      8,
      8,
      22,
      21,
      21,
      27,
      15,
      0,
      0,
      20,
      8,
      8,
      21,
      21,
      21,
      21,
      15,
      15,
      0,
      14,
      17,
      17,
      23,
      6,
      6,
      15,
      15,
      15,
      15,
      14,
      17,
      17,
      5,
      13,
      6,
      24,
      9,
      2,
      2,
      19,
      19,
      17,
      5,
      5,
      25,
      25,
      9,
      4,
      2,
      11,
      19,
      19,
      16,
      5,
      16,
      10,
      9,
      7,
      2,
      11,
      11,
      1,
      16,
      16,
      16,
      10,
      9,
      7,
      12,
      11,
      11,
      1,
      28,
      3,
      16,
      10,
      10,
      12,
      12,
      11,
      11,
      1,
      3,
      3,
      3,
      10,
      10,
      12,
      12
    ],
    "region_count": 29,
    "givens": [
      [
        11,
        5
      ],
      [
        22,
        4
      ],
      [
        24,
        7
      ],
      [
        30,
        2
      ],
      [
        31,
        4
      ],
      [
        37,
        3
      ],
      [
        38,
        6
      ],
      [
        39,
        7
      ],
      [
        70,
        6
      ],
      [
        71,
        7
      ],
      [
        85,
        6
      ],
      [
        95,
        3
      ],
      [
        96,
        2
      ],
      [
        99,
        5
      ]
    ],
    "move_limit": 100,
    "difficulty": "hidden",
    "source": "upstream/src/puzzles.json[10][0]",
    "description": "10x10 upstream Ripple Effect puzzle (hidden difficulty)"
  },
  {
    "level_id": "ripple_10x10_02",
    "rng_seed": 5908,
    "n": 10,
    "regionOf": [
      6,
      6,
      10,
      10,
      10,
      10,
      21,
      7,
      7,
      7,
      6,
      6,
      6,
      6,
      6,
      20,
      20,
      7,
      7,
      2,
      14,
      14,
      23,
      16,
      16,
      20,
      20,
      19,
      2,
      2,
      14,
      14,
      14,
      16,
      16,
      24,
      20,
      2,
      2,
      2,
      14,
      11,
      1,
      16,
      17,
      17,
      5,
      5,
      15,
      2,
      14,
      11,
      1,
      25,
      17,
      4,
      0,
      0,
      15,
      15,
      11,
      11,
      1,
      1,
      17,
      4,
      0,
      12,
      12,
      12,
      22,
      9,
      13,
      13,
      4,
      4,
      0,
      12,
      12,
      12,
      22,
      9,
      13,
      13,
      13,
      4,
      3,
      3,
      18,
      18,
      9,
      9,
      13,
      13,
      3,
      3,
      3,
      3,
      8,
      8
    ],
    "region_count": 26,
    "givens": [
      [
        2,
        3
      ],
      [
        7,
        3
      ],
      [
        14,
        2
      ],
      [
        21,
        3
      ],
      [
        26,
        4
      ],
      [
        32,
        2
      ],
      [
        40,
        7
      ],
      [
        44,
        1
      ],
      [
        49,
        7
      ],
      [
        59,
        2
      ],
      [
        72,
        5
      ],
      [
        78,
        6
      ],
      [
        80,
        2
      ],
      [
        84,
        1
      ],
      [
        92,
        2
      ]
    ],
    "move_limit": 100,
    "difficulty": "hidden",
    "source": "upstream/src/puzzles.json[10][1]",
    "description": "10x10 upstream Ripple Effect puzzle (hidden difficulty)"
  }
];
