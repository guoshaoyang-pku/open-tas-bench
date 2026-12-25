// ../mbutler__pirate-cup/src/core/config/GameConfig.ts
var DEFAULT_STARTING_POSITIONS = [
  "a30",
  "b36",
  "c40",
  "d44",
  "a29",
  "c39"
];
var DEFAULT_SHIP_COLORS = [
  "red",
  "blue",
  "green",
  "yellow",
  "white",
  "black"
];
function createGameConfig(overrides = {}) {
  const playerCount = overrides.playerCount ?? 6;
  return {
    playerCount,
    lapsToWin: overrides.lapsToWin ?? 3,
    flogAttemptsPerTurn: overrides.flogAttemptsPerTurn ?? 6,
    startingPositions: overrides.startingPositions ?? DEFAULT_STARTING_POSITIONS.slice(0, playerCount),
    shipColors: overrides.shipColors ?? DEFAULT_SHIP_COLORS.slice(0, playerCount)
  };
}

// ../mbutler__pirate-cup/src/core/track/data/track.json
var track_default = [
  {
    name: "a1",
    x: 1423,
    y: 432,
    angle: 90,
    moves: [
      "wall",
      "a2",
      "b2",
      "b1",
      "a30",
      "wall"
    ]
  },
  {
    name: "a2",
    x: 1293,
    y: 432,
    angle: 90,
    moves: [
      "wall",
      "a3",
      "b3",
      "b2",
      "a1",
      "wall"
    ]
  },
  {
    name: "a3",
    x: 1186,
    y: 432,
    angle: 90,
    moves: [
      "x1",
      "a4",
      "b4",
      "b3",
      "a2",
      "wall"
    ]
  },
  {
    name: "a4",
    x: 1071,
    y: 432,
    angle: 90,
    moves: [
      "x2",
      "a5",
      "b5",
      "b4",
      "a3",
      "x1"
    ]
  },
  {
    name: "a5",
    x: 956,
    y: 432,
    angle: 90,
    moves: [
      "x3",
      "a6",
      "b6",
      "b5",
      "a4",
      "x2"
    ]
  },
  {
    name: "a6",
    x: 835,
    y: 432,
    angle: 90,
    moves: [
      "x4",
      "a7",
      "b7",
      "b6",
      "a5",
      "x3"
    ]
  },
  {
    name: "a7",
    x: 728,
    y: 432,
    angle: 90,
    moves: [
      "wall",
      "a8",
      "b8",
      "b7",
      "a6",
      "x4"
    ]
  },
  {
    name: "a8",
    x: 618,
    y: 432,
    angle: 90,
    moves: [
      "wall",
      "a9",
      "b9",
      "b8",
      "a7",
      "wall"
    ]
  },
  {
    name: "a9",
    x: 503,
    y: 432,
    angle: 90,
    moves: [
      "wall",
      "a10",
      "b10",
      "b9",
      "a8",
      "wall"
    ]
  },
  {
    name: "a10",
    x: 388,
    y: 432,
    angle: 90,
    moves: [
      "wall",
      "a11",
      "b11",
      "b10",
      "a9",
      "wall"
    ]
  },
  {
    name: "a11",
    x: 271,
    y: 432,
    angle: 75,
    moves: [
      "a12",
      "b13",
      "b12",
      "b11",
      "a10",
      "wall"
    ]
  },
  {
    name: "a12",
    x: 181,
    y: 490,
    angle: 20,
    moves: [
      "wall",
      "a13",
      "b14",
      "b13",
      "a11",
      "wall"
    ],
    speed: 3
  },
  {
    name: "a13",
    x: 181,
    y: 592,
    angle: -37,
    moves: [
      "wall",
      "a14",
      "b16",
      "b15",
      "a12",
      "wall"
    ],
    speed: 3
  },
  {
    name: "a14",
    x: 288,
    y: 654,
    angle: -90,
    moves: [
      "wall",
      "a15",
      "b18",
      "b17",
      "a13",
      "wall"
    ]
  },
  {
    name: "a15",
    x: 388,
    y: 654,
    angle: -90,
    moves: [
      "wall",
      "a16",
      "b19",
      "b18",
      "a14",
      "wall"
    ]
  },
  {
    name: "a16",
    x: 506,
    y: 654,
    angle: -90,
    moves: [
      "wall",
      "a17",
      "b20",
      "b19",
      "a15",
      "wall"
    ]
  },
  {
    name: "a17",
    x: 611,
    y: 654,
    angle: -90,
    moves: [
      "wall",
      "a18",
      "b21",
      "b20",
      "a16",
      "wall"
    ]
  },
  {
    name: "a18",
    x: 733,
    y: 647,
    angle: -90,
    moves: [
      "x11",
      "a19",
      "b22",
      "b21",
      "a17",
      "wall"
    ]
  },
  {
    name: "a19",
    x: 845,
    y: 647,
    angle: -90,
    moves: [
      "x10",
      "a20",
      "b23",
      "b22",
      "a18",
      "x11"
    ]
  },
  {
    name: "a20",
    x: 958,
    y: 647,
    angle: -90,
    moves: [
      "x9",
      "a21",
      "b24",
      "b23",
      "a19",
      "x10"
    ]
  },
  {
    name: "a21",
    x: 1076,
    y: 647,
    angle: -90,
    moves: [
      "x8",
      "a22",
      "b25",
      "b24",
      "a20",
      "x9"
    ]
  },
  {
    name: "a22",
    x: 1188,
    y: 647,
    angle: -90,
    moves: [
      "wall",
      "a23",
      "b26",
      "b25",
      "a21",
      "x8"
    ]
  },
  {
    name: "a23",
    x: 1305,
    y: 649,
    angle: -90,
    moves: [
      "wall",
      "a24",
      "b27",
      "b26",
      "a22",
      "wall"
    ]
  },
  {
    name: "a24",
    x: 1415,
    y: 649,
    angle: -90,
    moves: [
      "wall",
      "a25",
      "b28",
      "b27",
      "a23",
      "wall"
    ]
  },
  {
    name: "a25",
    x: 1523,
    y: 649,
    angle: -90,
    moves: [
      "wall",
      "a26",
      "b29",
      "b28",
      "a24",
      "wall"
    ]
  },
  {
    name: "a26",
    x: 1645,
    y: 649,
    angle: -99,
    moves: [
      "a27",
      "b31",
      "b30",
      "b29",
      "a25",
      "wall"
    ]
  },
  {
    name: "a27",
    x: 1745,
    y: 579,
    angle: -155,
    moves: [
      "wall",
      "a28",
      "b32",
      "b31",
      "a26",
      "wall"
    ],
    speed: 3
  },
  {
    name: "a28",
    x: 1740,
    y: 485,
    angle: 143,
    moves: [
      "wall",
      "a29",
      "b34",
      "b33",
      "a27",
      "wall"
    ],
    speed: 3
  },
  {
    name: "a29",
    x: 1638,
    y: 430,
    angle: 90,
    moves: [
      "wall",
      "a30",
      "b36",
      "b35",
      "a28",
      "wall"
    ]
  },
  {
    name: "a30",
    x: 1525,
    y: 430,
    angle: 90,
    moves: [
      "wall",
      "a1",
      "b1",
      "b36",
      "a29",
      "wall"
    ]
  },
  {
    name: "b1",
    x: 1471,
    y: 384,
    angle: 90,
    moves: [
      "a1",
      "b2",
      "c1",
      "c40",
      "b36",
      "a30"
    ]
  },
  {
    name: "b2",
    x: 1353,
    y: 384,
    angle: 90,
    moves: [
      "a2",
      "b3",
      "c2",
      "c1",
      "b1",
      "a1"
    ]
  },
  {
    name: "b3",
    x: 1241,
    y: 384,
    angle: 90,
    moves: [
      "a3",
      "b4",
      "c3",
      "c2",
      "b2",
      "a2"
    ]
  },
  {
    name: "b4",
    x: 1128,
    y: 384,
    angle: 90,
    moves: [
      "a4",
      "b5",
      "c4",
      "c3",
      "b3",
      "a3"
    ]
  },
  {
    name: "b5",
    x: 1015,
    y: 384,
    angle: 90,
    moves: [
      "a5",
      "b6",
      "c5",
      "c4",
      "b4",
      "a4"
    ]
  },
  {
    name: "b6",
    x: 895,
    y: 384,
    angle: 90,
    moves: [
      "a6",
      "b7",
      "c6",
      "c5",
      "b5",
      "a5"
    ]
  },
  {
    name: "b7",
    x: 783,
    y: 384,
    angle: 90,
    moves: [
      "a7",
      "b8",
      "c7",
      "c6",
      "b6",
      "a6"
    ]
  },
  {
    name: "b8",
    x: 671,
    y: 384,
    angle: 90,
    moves: [
      "a8",
      "b9",
      "c8",
      "c7",
      "b7",
      "a7"
    ]
  },
  {
    name: "b9",
    x: 555,
    y: 384,
    angle: 90,
    moves: [
      "a9",
      "b10",
      "c9",
      "c8",
      "b8",
      "a8"
    ]
  },
  {
    name: "b10",
    x: 446,
    y: 384,
    angle: 90,
    moves: [
      "a10",
      "b11",
      "c10",
      "c9",
      "b9",
      "a9"
    ]
  },
  {
    name: "b11",
    x: 335,
    y: 384,
    angle: 90,
    moves: [
      "a11",
      "b12",
      "c11",
      "c10",
      "b10",
      "a10"
    ]
  },
  {
    name: "b12",
    x: 231,
    y: 390,
    angle: 68,
    moves: [
      "a11",
      "b13",
      "c12",
      "c11",
      "b11",
      "a11"
    ],
    speed: 6
  },
  {
    name: "b13",
    x: 163,
    y: 432,
    angle: 39,
    moves: [
      "a12",
      "b14",
      "c14",
      "c12",
      "b12",
      "a11"
    ],
    speed: 5
  },
  {
    name: "b14",
    x: 125,
    y: 500,
    angle: 12,
    moves: [
      "a12",
      "b15",
      "c15",
      "c14",
      "b13",
      "a12"
    ],
    speed: 4
  },
  {
    name: "b15",
    x: 125,
    y: 575,
    angle: -19,
    moves: [
      "a13",
      "b16",
      "c16",
      "c15",
      "b14",
      "a13"
    ],
    speed: 4
  },
  {
    name: "b16",
    x: 165,
    y: 647,
    angle: -46,
    moves: [
      "a14",
      "b17",
      "c18",
      "c16",
      "b15",
      "a13"
    ],
    speed: 5
  },
  {
    name: "b17",
    x: 238,
    y: 690,
    angle: -69,
    moves: [
      "a14",
      "b18",
      "c19",
      "c18",
      "b16",
      "a14"
    ],
    speed: 6
  },
  {
    name: "b18",
    x: 336,
    y: 694,
    angle: -90,
    moves: [
      "a15",
      "b19",
      "c20",
      "c19",
      "b17",
      "a14"
    ]
  },
  {
    name: "b19",
    x: 448,
    y: 694,
    angle: -90,
    moves: [
      "a16",
      "b20",
      "c21",
      "c20",
      "b18",
      "a15"
    ]
  },
  {
    name: "b20",
    x: 558,
    y: 694,
    angle: -90,
    moves: [
      "a17",
      "b21",
      "c22",
      "c21",
      "b19",
      "a16"
    ]
  },
  {
    name: "b21",
    x: 671,
    y: 694,
    angle: -90,
    moves: [
      "a18",
      "b22",
      "c23",
      "c22",
      "b20",
      "a17"
    ]
  },
  {
    name: "b22",
    x: 785,
    y: 694,
    angle: -90,
    moves: [
      "a19",
      "b23",
      "c24",
      "c23",
      "b21",
      "a18"
    ]
  },
  {
    name: "b23",
    x: 905,
    y: 694,
    angle: -90,
    moves: [
      "a20",
      "b24",
      "c25",
      "c24",
      "b22",
      "a19"
    ]
  },
  {
    name: "b24",
    x: 1016,
    y: 694,
    angle: -90,
    moves: [
      "a21",
      "b25",
      "c26",
      "c25",
      "b23",
      "a20"
    ]
  },
  {
    name: "b25",
    x: 1133,
    y: 694,
    angle: -90,
    moves: [
      "a22",
      "b26",
      "c27",
      "c26",
      "b24",
      "a21"
    ]
  },
  {
    name: "b26",
    x: 1245,
    y: 694,
    angle: -90,
    moves: [
      "a23",
      "b27",
      "c28",
      "c27",
      "b25",
      "a22"
    ]
  },
  {
    name: "b27",
    x: 1360,
    y: 694,
    angle: -90,
    moves: [
      "a24",
      "b28",
      "c29",
      "c28",
      "b26",
      "a23"
    ]
  },
  {
    name: "b28",
    x: 1470,
    y: 694,
    angle: -90,
    moves: [
      "a25",
      "b29",
      "c30",
      "c29",
      "b27",
      "a24"
    ]
  },
  {
    name: "b29",
    x: 1586,
    y: 694,
    angle: -90,
    moves: [
      "a26",
      "b30",
      "c31",
      "c30",
      "b28",
      "a25"
    ]
  },
  {
    name: "b30",
    x: 1681,
    y: 692,
    angle: -109,
    moves: [
      "a26",
      "b31",
      "c32",
      "c31",
      "b29",
      "a26"
    ],
    speed: 6
  },
  {
    name: "b31",
    x: 1756,
    y: 647,
    angle: -136,
    moves: [
      "a27",
      "b32",
      "c34",
      "c32",
      "b30",
      "a26"
    ],
    speed: 5
  },
  {
    name: "b32",
    x: 1795,
    y: 575,
    angle: -160,
    moves: [
      "a27",
      "b33",
      "c35",
      "c34",
      "b31",
      "a27"
    ],
    speed: 4
  },
  {
    name: "b33",
    x: 1795,
    y: 504,
    angle: 165,
    moves: [
      "a28",
      "b34",
      "c36",
      "c35",
      "b32",
      "a28"
    ],
    speed: 4
  },
  {
    name: "b34",
    x: 1758,
    y: 432,
    angle: 139,
    moves: [
      "a29",
      "b35",
      "c38",
      "c36",
      "b33",
      "a28"
    ],
    speed: 5
  },
  {
    name: "b35",
    x: 1680,
    y: 389,
    angle: 105,
    moves: [
      "a29",
      "b36",
      "c39",
      "c38",
      "b34",
      "a29"
    ],
    speed: 6
  },
  {
    name: "b36",
    x: 1580,
    y: 385,
    angle: 90,
    moves: [
      "a30",
      "b1",
      "c40",
      "c39",
      "b35",
      "a29"
    ]
  },
  {
    name: "c1",
    x: 1423,
    y: 339,
    angle: 90,
    moves: [
      "b2",
      "c2",
      "d2",
      "d1",
      "c40",
      "b1"
    ]
  },
  {
    name: "c2",
    x: 1296,
    y: 339,
    angle: 90,
    moves: [
      "b3",
      "c3",
      "d3",
      "d2",
      "c1",
      "b2"
    ]
  },
  {
    name: "c3",
    x: 1181,
    y: 339,
    angle: 90,
    moves: [
      "b4",
      "c4",
      "d4",
      "d3",
      "c2",
      "b3"
    ]
  },
  {
    name: "c4",
    x: 1065,
    y: 339,
    angle: 90,
    moves: [
      "b5",
      "c5",
      "d5",
      "d4",
      "c3",
      "b4"
    ]
  },
  {
    name: "c5",
    x: 955,
    y: 339,
    angle: 90,
    moves: [
      "b6",
      "c6",
      "d6",
      "d5",
      "c4",
      "b5"
    ]
  },
  {
    name: "c6",
    x: 838,
    y: 339,
    angle: 90,
    moves: [
      "b7",
      "c7",
      "d7",
      "d6",
      "c5",
      "b6"
    ]
  },
  {
    name: "c7",
    x: 731,
    y: 339,
    angle: 90,
    moves: [
      "b8",
      "c8",
      "d8",
      "d7",
      "c6",
      "b7"
    ]
  },
  {
    name: "c8",
    x: 615,
    y: 339,
    angle: 90,
    moves: [
      "b9",
      "c9",
      "d9",
      "d8",
      "c7",
      "b8"
    ]
  },
  {
    name: "c9",
    x: 501,
    y: 339,
    angle: 90,
    moves: [
      "b10",
      "c10",
      "d10",
      "d9",
      "c8",
      "b9"
    ]
  },
  {
    name: "c10",
    x: 393,
    y: 339,
    angle: 90,
    moves: [
      "b11",
      "c11",
      "d11",
      "d10",
      "c9",
      "b10"
    ]
  },
  {
    name: "c11",
    x: 288,
    y: 339,
    angle: 86,
    moves: [
      "b12",
      "c12",
      "d12",
      "d11",
      "c10",
      "b11"
    ]
  },
  {
    name: "c12",
    x: 203,
    y: 354,
    angle: 58,
    moves: [
      "b13",
      "c13",
      "d14",
      "d13",
      "c11",
      "b12"
    ],
    speed: 7
  },
  {
    name: "c13",
    x: 135,
    y: 394,
    angle: 38,
    moves: [
      "b13",
      "c14",
      "d15",
      "d14",
      "c12",
      "b13"
    ],
    speed: 6
  },
  {
    name: "c14",
    x: 91,
    y: 457,
    angle: 22,
    moves: [
      "b14",
      "c15",
      "d16",
      "d15",
      "c13",
      "b13"
    ],
    speed: 6
  },
  {
    name: "c15",
    x: 73,
    y: 544,
    angle: -3,
    moves: [
      "b15",
      "c16",
      "d17",
      "d16",
      "c14",
      "b14"
    ],
    speed: 5
  },
  {
    name: "c16",
    x: 93,
    y: 622,
    angle: -25,
    moves: [
      "b16",
      "c17",
      "d18",
      "d17",
      "c15",
      "b15"
    ],
    speed: 6
  },
  {
    name: "c17",
    x: 131,
    y: 682,
    angle: -47,
    moves: [
      "b16",
      "c18",
      "d19",
      "d18",
      "c16",
      "b16"
    ],
    speed: 6
  },
  {
    name: "c18",
    x: 198,
    y: 727,
    angle: -60,
    moves: [
      "b17",
      "c19",
      "d21",
      "d19",
      "c17",
      "b16"
    ],
    speed: 7
  },
  {
    name: "c19",
    x: 291,
    y: 740,
    angle: -90,
    moves: [
      "b18",
      "c20",
      "d22",
      "d21",
      "c18",
      "b17"
    ]
  },
  {
    name: "c20",
    x: 393,
    y: 740,
    angle: -90,
    moves: [
      "b19",
      "c21",
      "d23",
      "d22",
      "c19",
      "b18"
    ]
  },
  {
    name: "c21",
    x: 505,
    y: 740,
    angle: -90,
    moves: [
      "b20",
      "c22",
      "d24",
      "d23",
      "c20",
      "b19"
    ]
  },
  {
    name: "c22",
    x: 616,
    y: 740,
    angle: -90,
    moves: [
      "b21",
      "c23",
      "d25",
      "d24",
      "c21",
      "b20"
    ]
  },
  {
    name: "c23",
    x: 733,
    y: 740,
    angle: -90,
    moves: [
      "b22",
      "c24",
      "d26",
      "d25",
      "c22",
      "b21"
    ]
  },
  {
    name: "c24",
    x: 851,
    y: 740,
    angle: -90,
    moves: [
      "b23",
      "c25",
      "d27",
      "d26",
      "c23",
      "b22"
    ]
  },
  {
    name: "c25",
    x: 965,
    y: 740,
    angle: -90,
    moves: [
      "b24",
      "c26",
      "d28",
      "d27",
      "c24",
      "b23"
    ]
  },
  {
    name: "c26",
    x: 1080,
    y: 740,
    angle: -90,
    moves: [
      "b25",
      "c27",
      "d29",
      "d28",
      "c25",
      "b24"
    ]
  },
  {
    name: "c27",
    x: 1186,
    y: 740,
    angle: -90,
    moves: [
      "b26",
      "c28",
      "d30",
      "d29",
      "c26",
      "b25"
    ]
  },
  {
    name: "c28",
    x: 1303,
    y: 740,
    angle: -90,
    moves: [
      "b27",
      "c29",
      "d31",
      "d30",
      "c27",
      "b26"
    ]
  },
  {
    name: "c29",
    x: 1416,
    y: 740,
    angle: -90,
    moves: [
      "b28",
      "c30",
      "d32",
      "d31",
      "c28",
      "b27"
    ]
  },
  {
    name: "c30",
    x: 1526,
    y: 740,
    angle: -90,
    moves: [
      "b29",
      "c31",
      "d33",
      "d32",
      "c29",
      "b28"
    ]
  },
  {
    name: "c31",
    x: 1630,
    y: 740,
    angle: -94,
    moves: [
      "b30",
      "c32",
      "d34",
      "d33",
      "c30",
      "b29"
    ]
  },
  {
    name: "c32",
    x: 1723,
    y: 725,
    angle: -113,
    moves: [
      "b31",
      "c33",
      "d36",
      "d35",
      "c31",
      "b30"
    ],
    speed: 7
  },
  {
    name: "c33",
    x: 1783,
    y: 684,
    angle: -133,
    moves: [
      "b31",
      "c34",
      "d37",
      "d36",
      "c32",
      "b31"
    ],
    speed: 6
  },
  {
    name: "c34",
    x: 1828,
    y: 622,
    angle: -155,
    moves: [
      "b32",
      "c35",
      "d38",
      "d37",
      "c33",
      "b31"
    ],
    speed: 6
  },
  {
    name: "c35",
    x: 1848,
    y: 535,
    angle: -179,
    moves: [
      "b33",
      "c36",
      "d39",
      "d38",
      "c34",
      "b32"
    ],
    speed: 5
  },
  {
    name: "c36",
    x: 1828,
    y: 454,
    angle: 149,
    moves: [
      "b34",
      "c37",
      "d40",
      "d39",
      "c35",
      "b33"
    ],
    speed: 6
  },
  {
    name: "c37",
    x: 1785,
    y: 394,
    angle: 140,
    moves: [
      "b34",
      "c38",
      "d41",
      "d40",
      "c36",
      "b34"
    ],
    speed: 6
  },
  {
    name: "c38",
    x: 1713,
    y: 352,
    angle: 108,
    moves: [
      "b35",
      "c39",
      "d43",
      "d41",
      "c37",
      "b34"
    ],
    speed: 7
  },
  {
    name: "c39",
    x: 1630,
    y: 340,
    angle: 90,
    moves: [
      "b36",
      "c40",
      "d44",
      "d43",
      "c38",
      "b35"
    ]
  },
  {
    name: "c40",
    x: 1526,
    y: 340,
    angle: 90,
    moves: [
      "b1",
      "c1",
      "d1",
      "d44",
      "c39",
      "b36"
    ]
  },
  {
    name: "d1",
    x: 1470,
    y: 294,
    angle: 90,
    moves: [
      "c1",
      "d2",
      "wall",
      "wall",
      "d44",
      "c40"
    ]
  },
  {
    name: "d2",
    x: 1351,
    y: 294,
    angle: 90,
    moves: [
      "c2",
      "d3",
      "wall",
      "wall",
      "d1",
      "c1"
    ]
  },
  {
    name: "d3",
    x: 1240,
    y: 294,
    angle: 90,
    moves: [
      "c3",
      "d4",
      "wall",
      "wall",
      "d2",
      "c2"
    ]
  },
  {
    name: "d4",
    x: 1123,
    y: 294,
    angle: 90,
    moves: [
      "c4",
      "d5",
      "wall",
      "wall",
      "d3",
      "c3"
    ]
  },
  {
    name: "d5",
    x: 1006,
    y: 294,
    angle: 90,
    moves: [
      "c5",
      "d6",
      "wall",
      "wall",
      "d4",
      "c4"
    ]
  },
  {
    name: "d6",
    x: 901,
    y: 294,
    angle: 90,
    moves: [
      "c6",
      "d7",
      "wall",
      "wall",
      "d5",
      "c5"
    ]
  },
  {
    name: "d7",
    x: 776,
    y: 294,
    angle: 90,
    moves: [
      "c7",
      "d8",
      "wall",
      "wall",
      "d6",
      "c6"
    ]
  },
  {
    name: "d8",
    x: 671,
    y: 294,
    angle: 90,
    moves: [
      "c8",
      "d9",
      "wall",
      "wall",
      "d7",
      "c7"
    ]
  },
  {
    name: "d9",
    x: 556,
    y: 294,
    angle: 90,
    moves: [
      "c9",
      "d10",
      "wall",
      "wall",
      "d8",
      "c8"
    ]
  },
  {
    name: "d10",
    x: 443,
    y: 294,
    angle: 90,
    moves: [
      "c10",
      "d11",
      "wall",
      "wall",
      "d9",
      "c9"
    ]
  },
  {
    name: "d11",
    x: 326,
    y: 294,
    angle: 90,
    moves: [
      "c11",
      "d12",
      "wall",
      "wall",
      "d10",
      "c10"
    ]
  },
  {
    name: "d12",
    x: 245,
    y: 294,
    angle: 75,
    moves: [
      "c12",
      "d13",
      "wall",
      "wall",
      "d11",
      "c11"
    ]
  },
  {
    name: "d13",
    x: 181,
    y: 312,
    angle: 57,
    moves: [
      "c12",
      "d14",
      "wall",
      "wall",
      "d12",
      "c12"
    ],
    speed: 7
  },
  {
    name: "d14",
    x: 113,
    y: 349,
    angle: 43,
    moves: [
      "c13",
      "d15",
      "wall",
      "wall",
      "d13",
      "c12"
    ],
    speed: 7
  },
  {
    name: "d15",
    x: 60,
    y: 419,
    angle: 23,
    moves: [
      "c14",
      "d16",
      "wall",
      "wall",
      "d14",
      "c13"
    ],
    speed: 7
  },
  {
    name: "d16",
    x: 30,
    y: 500,
    angle: 7,
    moves: [
      "c15",
      "d17",
      "wall",
      "wall",
      "d15",
      "c14"
    ],
    speed: 7
  },
  {
    name: "d17",
    x: 30,
    y: 579,
    angle: -8,
    moves: [
      "c16",
      "d18",
      "wall",
      "wall",
      "d16",
      "c15"
    ],
    speed: 7
  },
  {
    name: "d18",
    x: 60,
    y: 665,
    angle: -32,
    moves: [
      "c17",
      "d19",
      "wall",
      "wall",
      "d17",
      "c16"
    ],
    speed: 7
  },
  {
    name: "d19",
    x: 111,
    y: 725,
    angle: -48,
    moves: [
      "c18",
      "d20",
      "wall",
      "wall",
      "d18",
      "c17"
    ],
    speed: 7
  },
  {
    name: "d20",
    x: 176,
    y: 767,
    angle: -62,
    moves: [
      "c18",
      "d21",
      "wall",
      "wall",
      "d19",
      "c18"
    ],
    speed: 7
  },
  {
    name: "d21",
    x: 243,
    y: 785,
    angle: -78,
    moves: [
      "c19",
      "d22",
      "wall",
      "wall",
      "d20",
      "c18"
    ]
  },
  {
    name: "d22",
    x: 338,
    y: 787,
    angle: -90,
    moves: [
      "c20",
      "d23",
      "wall",
      "wall",
      "d21",
      "c19"
    ]
  },
  {
    name: "d23",
    x: 451,
    y: 787,
    angle: -90,
    moves: [
      "c21",
      "d24",
      "wall",
      "wall",
      "d22",
      "c20"
    ]
  },
  {
    name: "d24",
    x: 565,
    y: 787,
    angle: -90,
    moves: [
      "c22",
      "d25",
      "wall",
      "wall",
      "d23",
      "c21"
    ]
  },
  {
    name: "d25",
    x: 678,
    y: 787,
    angle: -90,
    moves: [
      "c23",
      "d26",
      "wall",
      "wall",
      "d24",
      "c22"
    ]
  },
  {
    name: "d26",
    x: 793,
    y: 787,
    angle: -90,
    moves: [
      "c24",
      "d27",
      "wall",
      "wall",
      "d25",
      "c23"
    ]
  },
  {
    name: "d27",
    x: 901,
    y: 787,
    angle: -90,
    moves: [
      "c25",
      "d28",
      "wall",
      "wall",
      "d26",
      "c24"
    ]
  },
  {
    name: "d28",
    x: 1021,
    y: 787,
    angle: -90,
    moves: [
      "c26",
      "d29",
      "wall",
      "wall",
      "d27",
      "c25"
    ]
  },
  {
    name: "d29",
    x: 1138,
    y: 787,
    angle: -90,
    moves: [
      "c27",
      "d30",
      "wall",
      "wall",
      "d28",
      "c26"
    ]
  },
  {
    name: "d30",
    x: 1248,
    y: 787,
    angle: -90,
    moves: [
      "c28",
      "d31",
      "wall",
      "wall",
      "d29",
      "c27"
    ]
  },
  {
    name: "d31",
    x: 1358,
    y: 787,
    angle: -90,
    moves: [
      "c29",
      "d32",
      "wall",
      "wall",
      "d30",
      "c28"
    ]
  },
  {
    name: "d32",
    x: 1471,
    y: 787,
    angle: -90,
    moves: [
      "c30",
      "d33",
      "wall",
      "wall",
      "d31",
      "c29"
    ]
  },
  {
    name: "d33",
    x: 1583,
    y: 787,
    angle: -90,
    moves: [
      "c31",
      "d34",
      "wall",
      "wall",
      "d32",
      "c30"
    ]
  },
  {
    name: "d34",
    x: 1673,
    y: 785,
    angle: -101,
    moves: [
      "c32",
      "d35",
      "wall",
      "wall",
      "d33",
      "c31"
    ]
  },
  {
    name: "d35",
    x: 1740,
    y: 769,
    angle: -114,
    moves: [
      "c32",
      "d36",
      "wall",
      "wall",
      "d34",
      "c32"
    ],
    speed: 7
  },
  {
    name: "d36",
    x: 1808,
    y: 729,
    angle: -130,
    moves: [
      "c33",
      "d37",
      "wall",
      "wall",
      "d35",
      "c32"
    ],
    speed: 7
  },
  {
    name: "d37",
    x: 1861,
    y: 662,
    angle: -145,
    moves: [
      "c34",
      "d38",
      "wall",
      "wall",
      "d36",
      "c33"
    ],
    speed: 7
  },
  {
    name: "d38",
    x: 1890,
    y: 579,
    angle: -178,
    moves: [
      "c35",
      "d39",
      "wall",
      "wall",
      "d37",
      "c34"
    ],
    speed: 7
  },
  {
    name: "d39",
    x: 1890,
    y: 497,
    angle: 169,
    moves: [
      "c36",
      "d40",
      "wall",
      "wall",
      "d38",
      "c35"
    ],
    speed: 7
  },
  {
    name: "d40",
    x: 1858,
    y: 415,
    angle: 146,
    moves: [
      "c37",
      "d41",
      "wall",
      "wall",
      "d39",
      "c36"
    ],
    speed: 7
  },
  {
    name: "d41",
    x: 1803,
    y: 345,
    angle: 130,
    moves: [
      "c38",
      "d42",
      "wall",
      "wall",
      "d40",
      "c37"
    ],
    speed: 7
  },
  {
    name: "d42",
    x: 1740,
    y: 312,
    angle: 115,
    moves: [
      "c38",
      "d43",
      "wall",
      "wall",
      "d41",
      "c38"
    ],
    speed: 7
  },
  {
    name: "d43",
    x: 1676,
    y: 292,
    angle: 97,
    moves: [
      "c39",
      "d44",
      "wall",
      "wall",
      "d42",
      "c38"
    ]
  },
  {
    name: "d44",
    x: 1580,
    y: 292,
    angle: 90,
    moves: [
      "c40",
      "d1",
      "wall",
      "wall",
      "d43",
      "c39"
    ]
  },
  {
    name: "x1",
    x: 1123,
    y: 482,
    angle: 90,
    moves: [
      "x5",
      "x2",
      "a4",
      "a3",
      "wall",
      "wall"
    ]
  },
  {
    name: "x2",
    x: 1015,
    y: 482,
    angle: 90,
    moves: [
      "x6",
      "x3",
      "a5",
      "a4",
      "x1",
      "x5"
    ]
  },
  {
    name: "x3",
    x: 898,
    y: 482,
    angle: 90,
    moves: [
      "x7",
      "x4",
      "a6",
      "a5",
      "x2",
      "x6"
    ]
  },
  {
    name: "x4",
    x: 788,
    y: 482,
    angle: 90,
    moves: [
      "wall",
      "wall",
      "a7",
      "a6",
      "x3",
      "x7"
    ]
  },
  {
    name: "x5",
    x: 1075,
    y: 537,
    angle: 90,
    moves: [
      "x9",
      "x6",
      "x2",
      "x1",
      "x4",
      "x8"
    ]
  },
  {
    name: "x6",
    x: 960,
    y: 537,
    angle: 90,
    moves: [
      "x10",
      "x7",
      "x3",
      "x2",
      "x5",
      "x9"
    ]
  },
  {
    name: "x7",
    x: 846,
    y: 537,
    angle: 90,
    moves: [
      "x11",
      "wall",
      "x4",
      "x3",
      "x6",
      "x10"
    ]
  },
  {
    name: "x8",
    x: 1131,
    y: 594,
    angle: -90,
    moves: [
      "wall",
      "wall",
      "a22",
      "a21",
      "x9",
      "x5"
    ]
  },
  {
    name: "x9",
    x: 1018,
    y: 594,
    angle: -90,
    moves: [
      "x5",
      "x8",
      "a21",
      "a20",
      "x10",
      "x6"
    ]
  },
  {
    name: "x10",
    x: 900,
    y: 594,
    angle: -90,
    moves: [
      "x6",
      "x9",
      "a20",
      "a19",
      "x11",
      "x7"
    ]
  },
  {
    name: "x11",
    x: 786,
    y: 594,
    angle: -90,
    moves: [
      "x7",
      "x10",
      "a19",
      "a18",
      "wall",
      "wall"
    ]
  }
];

// ../mbutler__pirate-cup/src/core/track/types.ts
var MOVE = {
  laneIn: 0,
  forward: 1,
  laneOut: 2,
  rearRight: 3,
  rear: 4,
  rearLeft: 5
};
var WALL = "wall";

// ../mbutler__pirate-cup/src/core/track/TrackGraph.ts
var MOVE_DIRECTIONS = [
  "laneIn",
  "forward",
  "laneOut",
  "rearRight",
  "rear",
  "rearLeft"
];
function normalizeNode(raw) {
  const neighbors = {};
  MOVE_DIRECTIONS.forEach((direction, index) => {
    neighbors[direction] = raw.moves[index] ?? WALL;
  });
  return {
    id: raw.name,
    x: raw.x,
    y: raw.y,
    angle: raw.angle,
    safeSpeed: raw.speed,
    neighbors
  };
}
var TrackGraph = class _TrackGraph {
  nodes;
  raceProgress = /* @__PURE__ */ new Map();
  constructor(rawNodes = track_default) {
    this.nodes = new Map(
      rawNodes.map((raw) => [raw.name, normalizeNode(raw)])
    );
    this.raceProgress = _TrackGraph.buildRaceProgress(this);
  }
  /** Project onto the course oval, rather than shortest paths through its shortcut. */
  static buildRaceProgress(track) {
    const progress = /* @__PURE__ */ new Map();
    for (const node of track.nodes.values()) {
      let distance;
      if (node.x < 260) {
        distance = 1240 + (Math.atan2(node.y - 540, 260 - node.x) + Math.PI / 2) / Math.PI * 400;
      } else if (node.x > 1660) {
        distance = 3040 + (Math.PI / 2 - Math.atan2(node.y - 540, node.x - 1660)) / Math.PI * 400;
      } else {
        distance = node.y < 540 ? 1500 - node.x : 1640 + node.x - 260;
      }
      progress.set(node.id, (distance % 3600 + 3600) % 3600 / 3600);
    }
    return progress;
  }
  raceProgressFromStart(id) {
    return this.raceProgress.get(id) ?? 0;
  }
  getNode(id) {
    const node = this.nodes.get(id);
    if (!node) {
      throw new Error(`Unknown track node: ${id}`);
    }
    return node;
  }
  neighbor(id, direction) {
    return this.getNode(id).neighbors[direction];
  }
  isWall(neighbor) {
    return neighbor === WALL;
  }
  /** Player movement options: lane in, forward, lane out — excluding walls. */
  playerMoves(from) {
    const node = this.getNode(from);
    return [MOVE.laneIn, MOVE.forward, MOVE.laneOut].map((index) => node.neighbors[MOVE_DIRECTIONS[index]]).filter((target) => !this.isWall(target));
  }
  safeSpeedAt(id) {
    return this.getNode(id).safeSpeed;
  }
  /** How many cornering checks are owed when entering this hex at `speed`. */
  corneringChecksOwed(speed, nodeId) {
    const safeSpeed = this.safeSpeedAt(nodeId);
    if (safeSpeed === void 0 || speed <= safeSpeed) {
      return 0;
    }
    return speed - safeSpeed;
  }
};
var defaultTrack = new TrackGraph();

// ../mbutler__pirate-cup/src/core/entities/types.ts
var DEFAULT_HULL = {
  front: 29,
  rear: 28,
  left: 56,
  right: 56,
  structure: 30
};
function hullPoints(hull) {
  return hull.front + hull.rear + hull.left + hull.right + hull.structure;
}
var MAX_HULL_POINTS = hullPoints(DEFAULT_HULL);
var DEFAULT_CREW = {
  captainHp: 10,
  boarderHp: 10
};
var DEFAULT_ROWERS = {
  hp: 60,
  temperament: "calm"
};
function sailsFromMastHp(_mastHp) {
  const mastHp = _mastHp;
  if (mastHp < 1) return 0;
  if (mastHp <= 8) return 1;
  if (mastHp <= 15) return 2;
  if (mastHp <= 21) return 3;
  if (mastHp <= 26) return 4;
  if (mastHp <= 31) return 5;
  if (mastHp <= 40) return 6;
  if (mastHp <= 46) return 7;
  return 8;
}
function maxSpeedFromRowers(rowers) {
  return sailsFromMastHp(rowers.hp);
}
function hitSideToHullKey(side) {
  return side;
}

// ../mbutler__pirate-cup/src/core/state/GameState.ts
function createShipState(id, color, positionId, config) {
  const rowers = { ...DEFAULT_ROWERS };
  return {
    id,
    ownerId: id,
    color,
    positionId,
    lapsCompleted: 0,
    nextCheckpoint: 0,
    hasStarted: false,
    maxSpeed: maxSpeedFromRowers(rowers),
    chosenSpeed: 0,
    movementRemaining: 0,
    corneringChecksRemaining: 0,
    driftRemaining: 0,
    bonusMovement: 0,
    flogAttemptsRemaining: config.flogAttemptsPerTurn,
    turnDamageTaken: 0,
    destroyed: false,
    hull: { ...DEFAULT_HULL },
    crew: { ...DEFAULT_CREW },
    rowers
  };
}
function createInitialState(seed, configOverrides = {}) {
  const config = createGameConfig(configOverrides);
  const ships = {};
  for (let i = 0; i < config.playerCount; i++) {
    const id = `player-${i + 1}`;
    ships[id] = createShipState(
      id,
      config.shipColors[i] ?? DEFAULT_SHIP_COLORS[i],
      config.startingPositions[i],
      config
    );
  }
  const firstPlayerId = Object.keys(ships)[0] ?? null;
  return {
    config,
    seed,
    turn: 1,
    phase: "input",
    activePlayerId: firstPlayerId,
    movementOrder: [],
    movementIndex: 0,
    ships,
    displacedCrew: {},
    activeCrewId: null,
    inputs: {},
    pendingCombat: [],
    winnerId: null,
    finishReason: null
  };
}
function allInputsSubmitted(state) {
  const activeShips = Object.values(state.ships).filter(
    (ship) => !ship.destroyed
  );
  return activeShips.every((ship) => state.inputs[ship.id] !== void 0);
}
function computeMovementOrder(state) {
  return Object.values(state.ships).filter((ship) => !ship.destroyed && state.inputs[ship.id]).sort((a, b) => {
    const speedA = state.inputs[a.id]?.speed ?? 0;
    const speedB = state.inputs[b.id]?.speed ?? 0;
    return speedB - speedA;
  }).map((ship) => ship.id);
}

// ../mbutler__pirate-cup/src/core/rng/Rng.ts
function createRng(seed) {
  let state = hashSeed(seed);
  const nextUint32 = () => {
    state = state + 1831565813 | 0;
    let t = Math.imul(state ^ state >>> 15, state | 1);
    t = t + Math.imul(t ^ t >>> 7, t | 61) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  const makeRng = (label) => ({
    int(min, max) {
      const range = max - min + 1;
      return min + Math.floor(nextUint32() * range);
    },
    next: nextUint32,
    fork(childLabel) {
      const nonce = nextUint32();
      return createRng(`${seed}:${label}:${childLabel}:${nonce}`);
    }
  });
  return makeRng("root");
}
function hashSeed(seed) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// ../mbutler__pirate-cup/src/core/cards/decks.ts
function totalWeight(outcomes) {
  return outcomes.reduce((sum, outcome) => sum + outcome.weight, 0);
}
function drawFromDeck(deck, rng) {
  const roll = rng.int(1, totalWeight(deck.outcomes));
  let cursor = 0;
  for (const outcome of deck.outcomes) {
    cursor += outcome.weight;
    if (roll <= cursor) {
      return outcome.id;
    }
  }
  return deck.outcomes[deck.outcomes.length - 1].id;
}
var CORNERING_DECK = {
  id: "cornering",
  outcomes: [
    { id: "hold", weight: 30 },
    { id: "drift1", weight: 15 },
    { id: "drift2", weight: 6 },
    { id: "moveIn1", weight: 6 },
    { id: "drift3", weight: 3 }
  ]
};
var FLOGGING_DECK = {
  id: "flogging",
  outcomes: [
    { id: "damage3Front1Mast", weight: 3 },
    { id: "damage3Front", weight: 3 },
    { id: "damage2Front1Mast", weight: 3 },
    { id: "move1Damage1Mast", weight: 12 },
    { id: "damage2Front", weight: 3 },
    { id: "move1", weight: 15 },
    { id: "damage1Front", weight: 3 },
    { id: "move2EndTurn", weight: 3 },
    { id: "move2", weight: 3 },
    { id: "move1EndTurn", weight: 3 },
    { id: "damage1Front1Mast", weight: 3 },
    { id: "mutiny", weight: 6 }
  ]
};
var WALL_COLLISION_DECK = {
  id: "wall-collision",
  outcomes: [
    { id: "hull3EndChecks", weight: 1 },
    { id: "mast3EndChecks", weight: 1 },
    { id: "both3EndChecks", weight: 3 },
    { id: "both6EndChecks", weight: 1 },
    { id: "crashKeepFrenzy", weight: 2 },
    { id: "crash", weight: 2 }
  ]
};
function resolveRamming(hitSide) {
  if (hitSide === "left") {
    return {
      rammedSide: "left",
      rammerSide: "right",
      rammedDamage: 6,
      rammerDamage: 3
    };
  }
  if (hitSide === "right") {
    return {
      rammedSide: "right",
      rammerSide: "left",
      rammedDamage: 6,
      rammerDamage: 3
    };
  }
  return {
    rammedSide: "rear",
    rammedDamage: 6,
    rammerSide: "front",
    rammerDamage: 2,
    rammerMastDamage: 4
  };
}
function drawCornering(rng) {
  return drawFromDeck(CORNERING_DECK, rng);
}
function drawFlogging(rng) {
  return drawFromDeck(FLOGGING_DECK, rng);
}
function drawWallCollision(rng) {
  return drawFromDeck(WALL_COLLISION_DECK, rng);
}

// ../mbutler__pirate-cup/src/core/rules/damage.ts
function applyHullDamage(ship, side, amount) {
  const hull = { ...ship.hull };
  const key = hitSideToHullKey(side);
  const absorbed = Math.min(hull[key], amount);
  hull[key] -= absorbed;
  const overflow = amount - absorbed;
  hull.structure = Math.max(0, hull.structure - overflow);
  const destroyed = ship.destroyed || hull.structure <= 0;
  return {
    ship: {
      ...ship,
      hull,
      destroyed
    },
    overflowToStructure: overflow,
    destroyed
  };
}
function applyMastDamage(ship, amount) {
  const rowers = {
    ...ship.rowers,
    hp: Math.max(0, ship.rowers.hp - amount)
  };
  return {
    ...ship,
    rowers,
    maxSpeed: maxSpeedFromRowers(rowers),
    destroyed: ship.destroyed || rowers.hp === 0
  };
}
function applyBoarderDamage(ship, amount) {
  return {
    ...ship,
    crew: {
      ...ship.crew,
      boarderHp: Math.max(0, ship.crew.boarderHp - amount)
    }
  };
}

// ../mbutler__pirate-cup/src/core/rules/race.ts
var FINISH_LINE = { x: 1500, top: 270, bottom: 450 };
function checkpointAfterMove(checkpoint, x, y) {
  if (checkpoint === 0 && x < 300) return 1;
  if (checkpoint === 1 && x > 900 && y > 600) return 2;
  if (checkpoint === 2 && x > 1650) return 3;
  return checkpoint;
}
function finishRace(state, winnerId, reason, events) {
  if (state.phase === "finished") return state;
  if (winnerId) events.push({ type: "RACE_WON", playerId: winnerId });
  else events.push({ type: "RACE_DRAWN" });
  events.push({ type: "PHASE_CHANGED", from: state.phase, to: "finished" });
  return {
    ...state,
    phase: "finished",
    activePlayerId: null,
    activeCrewId: null,
    winnerId,
    finishReason: reason,
    pendingCombat: []
  };
}
function moveShip(state, playerId, to, events, track = defaultTrack) {
  const ship = state.ships[playerId];
  if (!ship || ship.destroyed || state.phase === "finished" || ship.positionId === to)
    return state;
  const from = track.getNode(ship.positionId);
  const target = track.getNode(to);
  const crossesFinish = from.x >= FINISH_LINE.x && target.x < FINISH_LINE.x && from.y < FINISH_LINE.bottom && target.y < FINISH_LINE.bottom;
  const completedLap = ship.nextCheckpoint === 3 && crossesFinish;
  const updated = {
    ...ship,
    positionId: to,
    nextCheckpoint: completedLap ? 0 : checkpointAfterMove(ship.nextCheckpoint, target.x, target.y),
    lapsCompleted: ship.lapsCompleted + (completedLap ? 1 : 0),
    hasStarted: ship.hasStarted || crossesFinish
  };
  events.push({ type: "SHIP_MOVED", playerId, from: ship.positionId, to });
  let next = { ...state, ships: { ...state.ships, [playerId]: updated } };
  if (completedLap) {
    events.push({
      type: "LAP_COMPLETED",
      playerId,
      lap: updated.lapsCompleted
    });
    if (updated.lapsCompleted >= state.config.lapsToWin)
      next = finishRace(next, playerId, "laps", events);
  }
  return next;
}
function raceScore(ship, track = defaultTrack) {
  const progress = track.raceProgressFromStart(ship.positionId);
  if (!ship.hasStarted && ship.nextCheckpoint === 0)
    return ship.lapsCompleted - (1 - progress);
  const bounds = [0, 0.3, 0.63, 0.83, 1];
  return ship.lapsCompleted + Math.max(
    bounds[ship.nextCheckpoint],
    Math.min(bounds[ship.nextCheckpoint + 1] - 1e-4, progress)
  );
}
function raceStandings(state) {
  return Object.values(state.ships).sort((a, b) => {
    if (a.id === state.winnerId) return -1;
    if (b.id === state.winnerId) return 1;
    if (a.destroyed !== b.destroyed) return a.destroyed ? 1 : -1;
    return raceScore(b) - raceScore(a);
  });
}

// ../mbutler__pirate-cup/src/core/rules/crewSkill.ts
var CAPTAIN_SKILL = 8;
var BOARDER_HELM_SKILL = 7;
function helmSkill(crew) {
  const hp = crew.captainHp > 0 ? crew.captainHp : crew.boarderHp;
  if (hp <= 0) return 0;
  const base = crew.captainHp > 0 ? CAPTAIN_SKILL : BOARDER_HELM_SKILL;
  return Math.max(1, base - Math.floor(Math.max(0, 10 - hp) / 3));
}
function hijackStrength(crew) {
  return helmSkill(crew) + (crew.captainHp > 0 && crew.boarderHp > 0 ? 1 : 0);
}
function hijackChance(attacker, defender) {
  let wins = 0;
  for (let attack = 1; attack <= 10; attack++)
    for (let defense = 1; defense <= 10; defense++)
      if (attack + hijackStrength(attacker) > defense + hijackStrength(defender))
        wins++;
  return wins;
}

// ../mbutler__pirate-cup/src/core/rules/frenzy.ts
var FRENZY_TEMPERAMENT = "mutiny";
var DEFAULT_FRENZY_CONFIG = {
  criticalTurnDamage: 15,
  criticalRowersHp: 20
};
function isInFrenzy(ship) {
  return !ship.destroyed && ship.rowers.temperament === FRENZY_TEMPERAMENT;
}
function frenzySpeed(maxSpeed, rng) {
  const roll = rng.int(1, 10);
  return { roll, speed: maxSpeed + roll };
}
function markFrenzy(ship) {
  if (ship.destroyed || isInFrenzy(ship)) {
    return ship;
  }
  return {
    ...ship,
    rowers: { ...ship.rowers, temperament: FRENZY_TEMPERAMENT },
    flogAttemptsRemaining: 0
  };
}
function calmFrenzy(ship) {
  if (!isInFrenzy(ship)) {
    return ship;
  }
  return {
    ...ship,
    rowers: { ...ship.rowers, temperament: "calm" }
  };
}
function recordTurnDamage(ship, amount) {
  if (amount <= 0) {
    return ship;
  }
  return {
    ...ship,
    turnDamageTaken: ship.turnDamageTaken + amount
  };
}
function shouldTriggerCriticalFrenzy(ship, config = DEFAULT_FRENZY_CONFIG) {
  if (ship.destroyed || isInFrenzy(ship)) {
    return false;
  }
  return ship.turnDamageTaken >= config.criticalTurnDamage || ship.rowers.hp <= config.criticalRowersHp;
}
function wallOutcomeEndsFrenzy(outcome) {
  return outcome === "crash";
}
function rollFrenzyCooldown(ship, rng) {
  const roll = rng.int(1, 10);
  const skill = helmSkill(ship.crew);
  const calmed = roll <= skill;
  return {
    roll,
    skill,
    calmed,
    ship: calmed ? calmFrenzy(ship) : ship
  };
}
function findLastPlaceShipId(state) {
  const racers = raceStandings(state).filter((ship) => !ship.destroyed);
  return racers.length > 1 ? racers[racers.length - 1].id : null;
}
function resetTurnDamage(ship) {
  return { ...ship, turnDamageTaken: 0 };
}
function integratePostDamage(state, playerId, damageDealt, events) {
  let ship = state.ships[playerId];
  if (!ship) {
    return state;
  }
  if (damageDealt > 0) {
    ship = recordTurnDamage(ship, damageDealt);
  }
  if (ship.destroyed) {
    const wasMutinous = ship.rowers.temperament === "mutiny";
    ship = {
      ...ship,
      movementRemaining: 0,
      driftRemaining: 0,
      corneringChecksRemaining: 0,
      flogAttemptsRemaining: 0,
      bonusMovement: 0,
      rowers: { ...ship.rowers, temperament: "calm" }
    };
    if (wasMutinous)
      events.push({ type: "MUTINY_ENDED", playerId, reason: "wreck" });
  } else if (shouldTriggerCriticalFrenzy(ship)) {
    ship = markFrenzy(ship);
    events.push({
      type: "MUTINY_STARTED",
      playerId,
      reason: "critical_damage"
    });
  }
  return {
    ...state,
    ships: { ...state.ships, [playerId]: ship }
  };
}
function resolveCleanupPhase(state, rng) {
  const events = [];
  let ships = { ...state.ships };
  for (const [playerId, ship] of Object.entries(ships)) {
    if (isInFrenzy(ship)) {
      const cooldown = rollFrenzyCooldown(ship, rng);
      ships[playerId] = resetTurnDamage(cooldown.ship);
      events.push({
        type: "FRENZY_COOLDOWN_ROLL",
        playerId,
        roll: cooldown.roll,
        skill: cooldown.skill,
        calmed: cooldown.calmed
      });
      if (cooldown.calmed) {
        events.push({
          type: "MUTINY_ENDED",
          playerId,
          reason: "cooldown"
        });
      }
    } else {
      ships[playerId] = resetTurnDamage(ship);
    }
  }
  const lastPlaceId = findLastPlaceShipId({ ...state, ships });
  if (lastPlaceId) {
    const lastPlace = ships[lastPlaceId];
    if (lastPlace && !isInFrenzy(lastPlace)) {
      ships[lastPlaceId] = markFrenzy(lastPlace);
      events.push({ type: "ARENA_LASER", playerId: lastPlaceId });
      events.push({
        type: "MUTINY_STARTED",
        playerId: lastPlaceId,
        reason: "arena_laser"
      });
    }
  }
  return {
    state: { ...state, ships, phase: "cleanup" },
    events
  };
}

// ../mbutler__pirate-cup/src/core/rules/wallCollision.ts
function resolveWallCollisionForShip(state, playerId, side, rng) {
  const ship = state.ships[playerId];
  if (!ship || ship.destroyed) {
    return { state, events: [] };
  }
  const outcome = drawWallCollision(rng);
  const events = [
    { type: "WALL_COLLISION", playerId, side, outcome }
  ];
  let nextShip = {
    ...ship,
    corneringChecksRemaining: 0,
    driftRemaining: 0
  };
  switch (outcome) {
    case "hull3EndChecks":
      nextShip = applyHullDamage(nextShip, side, 3).ship;
      break;
    case "mast3EndChecks":
      nextShip = applyMastDamage(nextShip, 3);
      break;
    case "both3EndChecks":
      nextShip = applyHullDamage(nextShip, side, 3).ship;
      nextShip = applyMastDamage(nextShip, 3);
      break;
    case "both6EndChecks":
      nextShip = applyHullDamage(nextShip, side, 6).ship;
      nextShip = applyMastDamage(nextShip, 6);
      break;
    default:
      nextShip = applyHullDamage(nextShip, side, 6).ship;
      nextShip = applyMastDamage(nextShip, 6);
      nextShip = { ...nextShip, movementRemaining: 0 };
      break;
  }
  if (nextShip.destroyed) {
    events.push({ type: "SHIP_DESTROYED", playerId });
  }
  let nextState = {
    ...state,
    ships: { ...state.ships, [playerId]: nextShip }
  };
  const hullDamage = outcome === "hull3EndChecks" ? 3 : outcome === "both3EndChecks" ? 3 : outcome === "both6EndChecks" || outcome === "crashKeepFrenzy" || outcome === "crash" ? 6 : 0;
  const rowerDamage = outcome === "mast3EndChecks" ? 3 : outcome === "both3EndChecks" ? 3 : outcome === "both6EndChecks" || outcome === "crashKeepFrenzy" || outcome === "crash" ? 6 : 0;
  nextState = integratePostDamage(
    nextState,
    playerId,
    hullDamage + rowerDamage,
    events
  );
  nextShip = nextState.ships[playerId] ?? nextShip;
  if (isInFrenzy(nextShip) && wallOutcomeEndsFrenzy(outcome)) {
    nextShip = calmFrenzy(nextShip);
    events.push({ type: "MUTINY_ENDED", playerId, reason: "crash" });
    nextState = {
      ...nextState,
      ships: { ...nextState.ships, [playerId]: nextShip }
    };
  }
  return {
    state: nextState,
    events
  };
}
function wallSideForPush(pushSide) {
  return pushSide === "left" ? "right" : "left";
}

// ../mbutler__pirate-cup/src/core/rules/ramming.ts
var MOVE_DIRECTIONS2 = [
  "laneIn",
  "forward",
  "laneOut",
  "rearRight",
  "rear",
  "rearLeft"
];
function findMoveIndex(fromId, toId, track = defaultTrack) {
  const node = track.getNode(fromId);
  for (let index = 0; index < MOVE_DIRECTIONS2.length; index++) {
    if (node.neighbors[MOVE_DIRECTIONS2[index]] === toId) {
      return index;
    }
  }
  return -1;
}
function inferRamHitSideFromApproach(rammerFrom, collisionHex, track = defaultTrack) {
  const moveIndex = findMoveIndex(rammerFrom, collisionHex, track);
  switch (moveIndex) {
    case 0:
      return "right";
    case 1:
      return "rear";
    case 2:
      return "left";
    case 5:
      return "right";
    case 3:
      return "left";
    default:
      return "front";
  }
}
function resolveFrontHitBounce(hitSide, rammedAt, track = defaultTrack) {
  if (hitSide !== "front") {
    return hitSide;
  }
  const node = track.getNode(rammedAt);
  if (track.isWall(node.neighbors.rearRight)) {
    return "right";
  }
  if (track.isWall(node.neighbors.rearLeft)) {
    return "left";
  }
  return hitSide;
}
function pushSideForDisplacement(hitSide, rng) {
  if (hitSide === "left") {
    return "left";
  }
  if (hitSide === "right") {
    return "right";
  }
  return rng.int(0, 1) === 0 ? "left" : "right";
}
function displacementDirection(pushSide) {
  return pushSide === "left" ? "rearRight" : "rearLeft";
}
function applyRammingDamage(state, rammerId, rammedId, hitSide, events) {
  const result = resolveRamming(hitSide);
  let nextState = { ...state, ships: { ...state.ships } };
  const rammed = nextState.ships[rammedId];
  const rammer = nextState.ships[rammerId];
  if (!rammed || !rammer || rammed.destroyed || rammer.destroyed) {
    return nextState;
  }
  events.push({
    type: "RAMMING",
    rammerId,
    rammedId,
    hitSide,
    rammedSide: result.rammedSide,
    rammedDamage: result.rammedDamage,
    rammerHullSide: result.rammerSide,
    rammerHullDamage: result.rammerDamage,
    rammerMastDamage: result.rammerMastDamage
  });
  let updatedRammed = applyHullDamage(
    rammed,
    result.rammedSide,
    result.rammedDamage
  ).ship;
  let updatedRammer = rammer;
  if (result.rammerMastDamage) {
    updatedRammer = applyMastDamage(updatedRammer, result.rammerMastDamage);
  }
  if (result.rammerSide && result.rammerDamage) {
    updatedRammer = applyHullDamage(
      updatedRammer,
      result.rammerSide,
      result.rammerDamage
    ).ship;
  }
  nextState.ships[rammedId] = updatedRammed;
  nextState.ships[rammerId] = updatedRammer;
  if (updatedRammed.destroyed) {
    events.push({ type: "SHIP_DESTROYED", playerId: rammedId });
  }
  if (updatedRammer.destroyed) {
    events.push({ type: "SHIP_DESTROYED", playerId: rammerId });
  }
  const rammedDamage = result.rammedDamage;
  const rammerDamage = (result.rammerDamage ?? 0) + (result.rammerMastDamage ?? 0);
  nextState = integratePostDamage(nextState, rammedId, rammedDamage, events);
  nextState = integratePostDamage(nextState, rammerId, rammerDamage, events);
  return nextState;
}
function resolveRammingChain(state, rammerId, rammedId, rammerFrom, collisionHex, rng, track = defaultTrack, forced = false, involved = /* @__PURE__ */ new Set()) {
  const events = [];
  const chainIds = /* @__PURE__ */ new Set([...involved, rammerId, rammedId]);
  let hitSide = inferRamHitSideFromApproach(rammerFrom, collisionHex, track);
  hitSide = resolveFrontHitBounce(hitSide, collisionHex, track);
  let nextState = applyRammingDamage(
    state,
    rammerId,
    rammedId,
    hitSide,
    events
  );
  const rammed = nextState.ships[rammedId];
  if (!rammed || rammed.destroyed) {
    nextState = voluntaryMoveRammer(
      nextState,
      rammerId,
      rammerFrom,
      collisionHex,
      track,
      events,
      forced
    );
    return { state: nextState, events };
  }
  const pushSide = pushSideForDisplacement(hitSide, rng);
  let pushDirection = displacementDirection(pushSide);
  let pushTarget = track.neighbor(collisionHex, pushDirection);
  if (track.isWall(pushTarget)) {
    const wallHit = resolveWallCollisionForShip(
      nextState,
      rammedId,
      wallSideForPush(pushSide),
      rng
    );
    nextState = wallHit.state;
    events.push(...wallHit.events);
    pushDirection = "rear";
    pushTarget = track.neighbor(collisionHex, pushDirection);
  }
  if (track.isWall(pushTarget)) {
    const crushHit = resolveWallCollisionForShip(
      nextState,
      rammedId,
      "rear",
      rng
    );
    nextState = crushHit.state;
    events.push(...crushHit.events);
  } else {
    const rammedAfterWall = nextState.ships[rammedId];
    if (rammedAfterWall && !rammedAfterWall.destroyed) {
      const occupantId = getOccupyingShipId(
        nextState,
        pushTarget,
        rammedId
      );
      if (occupantId && !chainIds.has(occupantId)) {
        const chain = resolveRammingChain(
          nextState,
          rammedId,
          occupantId,
          collisionHex,
          pushTarget,
          rng,
          track,
          true,
          chainIds
        );
        nextState = chain.state;
        events.push(...chain.events);
      }
      if (nextState.phase === "finished")
        return { state: nextState, events };
      if (!getOccupyingShipId(nextState, pushTarget, rammedId)) {
        nextState = moveShip(
          nextState,
          rammedId,
          pushTarget,
          events,
          track
        );
      }
    }
  }
  nextState = voluntaryMoveRammer(
    nextState,
    rammerId,
    rammerFrom,
    collisionHex,
    track,
    events,
    forced
  );
  return { state: nextState, events };
}
function voluntaryMoveRammer(state, rammerId, from, to, track, events, forced) {
  const ship = state.ships[rammerId];
  if (!ship || ship.destroyed) {
    return state;
  }
  if (state.phase === "finished") return state;
  const moved = getOccupyingShipId(state, to, rammerId) ? state : moveShip(state, rammerId, to, events, track);
  const changedPosition = moved.ships[rammerId].positionId !== from;
  return {
    ...moved,
    ships: {
      ...moved.ships,
      [rammerId]: {
        ...moved.ships[rammerId],
        movementRemaining: forced ? ship.movementRemaining : Math.max(0, ship.movementRemaining - 1),
        corneringChecksRemaining: forced || !changedPosition ? ship.corneringChecksRemaining : track.corneringChecksOwed(ship.chosenSpeed, to)
      }
    }
  };
}

// ../mbutler__pirate-cup/src/core/rules/movement.ts
function getOccupyingShipId(state, positionId, excludeId) {
  return Object.values(state.ships).find(
    (ship) => !ship.destroyed && ship.id !== excludeId && ship.positionId === positionId
  )?.id;
}
function applyMove(state, playerId, direction, track = defaultTrack, rng, forced = false) {
  const ship = state.ships[playerId];
  if (!ship || ship.destroyed) {
    return { state, events: [] };
  }
  const from = ship.positionId;
  const targetId = track.neighbor(from, direction);
  if (track.isWall(targetId)) {
    return { state, events: [] };
  }
  const rammedId = getOccupyingShipId(state, targetId, playerId);
  if (rammedId && rng) {
    return resolveRammingChain(
      state,
      playerId,
      rammedId,
      from,
      targetId,
      rng,
      track,
      forced
    );
  }
  const events = [];
  const moved = moveShip(state, playerId, targetId, events, track);
  const updatedShip = {
    ...moved.ships[playerId],
    movementRemaining: forced ? ship.movementRemaining : Math.max(0, ship.movementRemaining - 1),
    // A forced drift resolves an existing check; it must not create new checks recursively.
    corneringChecksRemaining: forced ? ship.corneringChecksRemaining : track.corneringChecksOwed(ship.chosenSpeed, targetId)
  };
  return {
    state: { ...moved, ships: { ...moved.ships, [playerId]: updatedShip } },
    events
  };
}
function prepareShipForMovement(state, playerId) {
  const input = state.inputs[playerId];
  const ship = state.ships[playerId];
  if (!input || !ship) {
    return state;
  }
  return {
    ...state,
    activePlayerId: playerId,
    ships: {
      ...state.ships,
      [playerId]: {
        ...ship,
        chosenSpeed: input.speed,
        movementRemaining: input.speed,
        corneringChecksRemaining: 0,
        driftRemaining: 0,
        bonusMovement: 0,
        flogAttemptsRemaining: state.config.flogAttemptsPerTurn
      }
    }
  };
}

// ../mbutler__pirate-cup/src/core/rules/combat.ts
var BOARDER_MELEE_DAMAGE = 4;
function boardingTargets(state, attackerId) {
  const attacker = state.ships[attackerId];
  if (!attacker || attacker.destroyed || attacker.crew.boarderHp <= 0)
    return [];
  const neighbors = Object.values(
    defaultTrack.getNode(attacker.positionId).neighbors
  );
  return Object.values(state.ships).filter(
    (target) => target.id !== attackerId && !target.destroyed && target.crew.boarderHp > 0 && (neighbors.includes(target.positionId) || Object.values(
      defaultTrack.getNode(target.positionId).neighbors
    ).includes(attacker.positionId))
  ).map((target) => target.id);
}
function nextCombatCaptain(state) {
  return Object.keys(state.ships).find(
    (id) => boardingTargets(state, id).length > 0 && !state.pendingCombat.some((attack) => attack.attackerId === id)
  ) ?? null;
}
function beginCombat(state) {
  const next = {
    ...state,
    phase: "combat",
    pendingCombat: [],
    activePlayerId: null
  };
  return { ...next, activePlayerId: nextCombatCaptain(next) };
}
function queueAttack(state, attackerId, targetId) {
  if (state.phase !== "combat" || nextCombatCaptain(state) !== attackerId)
    return state;
  if (targetId !== null && !boardingTargets(state, attackerId).includes(targetId))
    return state;
  const next = {
    ...state,
    pendingCombat: [...state.pendingCombat, { attackerId, targetId }]
  };
  return { ...next, activePlayerId: nextCombatCaptain(next) };
}
function resolveCombatPhase(state) {
  if (state.phase !== "combat" || nextCombatCaptain(state) !== null)
    return { state, events: [] };
  const events = [];
  const damage = /* @__PURE__ */ new Map();
  const seen = /* @__PURE__ */ new Set();
  for (const attack of state.pendingCombat) {
    if (seen.has(attack.attackerId)) continue;
    seen.add(attack.attackerId);
    if (!attack.targetId || !boardingTargets(state, attack.attackerId).includes(attack.targetId))
      continue;
    damage.set(
      attack.targetId,
      (damage.get(attack.targetId) ?? 0) + BOARDER_MELEE_DAMAGE
    );
    events.push({
      type: "COMBAT_RESOLVED",
      attackerId: attack.attackerId,
      targetId: attack.targetId,
      damage: BOARDER_MELEE_DAMAGE
    });
  }
  const ships = { ...state.ships };
  for (const [id, amount] of damage) {
    ships[id] = applyBoarderDamage(ships[id], amount);
    if (ships[id].crew.boarderHp === 0)
      events.push({ type: "BOARDER_DEFEATED", playerId: id });
  }
  return {
    state: {
      ...state,
      ships,
      pendingCombat: [],
      phase: "cleanup",
      activePlayerId: null
    },
    events
  };
}

// ../mbutler__pirate-cup/src/core/rules/crew.ts
function rescueWreckedCrews(state, events) {
  let next = state;
  for (const ship of Object.values(state.ships)) {
    if (!ship.destroyed || ship.crew.captainHp + ship.crew.boarderHp <= 0)
      continue;
    next = {
      ...next,
      ships: {
        ...next.ships,
        [ship.id]: { ...ship, crew: { captainHp: 0, boarderHp: 0 } }
      },
      displacedCrew: {
        ...next.displacedCrew,
        [ship.ownerId]: {
          id: ship.ownerId,
          color: ship.color,
          positionId: ship.positionId,
          ...ship.crew,
          lapsCompleted: ship.lapsCompleted,
          actedTurn: 0
        }
      }
    };
    events.push({
      type: "CREW_MESSAGE",
      message: `${ship.color} crew escapes ${ship.rowers.hp === 0 && ship.hull.structure > 0 ? "the disabled ship \u2014 no rowers remain" : "the wreck"} in a dinghy.`
    });
  }
  return next;
}
function crewDestinations(state, crewId) {
  const crew = state.displacedCrew[crewId];
  if (!crew) return [];
  return [
    ...new Set(
      Object.values(defaultTrack.getNode(crew.positionId).neighbors)
    )
  ].filter((id) => id !== "wall");
}
function hijackTargets(state, crewId) {
  const crew = state.displacedCrew[crewId];
  if (!crew) return [];
  const reachable = [crew.positionId, ...crewDestinations(state, crewId)];
  return Object.values(state.ships).filter(
    (ship) => !ship.destroyed && reachable.includes(ship.positionId)
  ).map((ship) => ship.id);
}
function beginCrewPhase(state) {
  const next = Object.values(state.displacedCrew).find(
    (crew) => crew.actedTurn !== state.turn
  );
  return next ? {
    ...state,
    phase: "crew",
    activePlayerId: null,
    activeCrewId: next.id
  } : beginCombat({ ...state, activeCrewId: null });
}
function resolveCrewAction(state, action, rng) {
  const crew = state.displacedCrew[action.crewId];
  if (state.phase !== "crew" || state.activeCrewId !== action.crewId || !crew || crew.actedTurn === state.turn)
    return { state, events: [] };
  let next = {
    ...state,
    displacedCrew: {
      ...state.displacedCrew,
      [crew.id]: { ...crew, actedTurn: state.turn }
    }
  };
  const events = [];
  const say = (message, capturedShipId) => events.push({
    type: "CREW_MESSAGE",
    message,
    ...capturedShipId ? { capturedShipId } : {}
  });
  if (action.type === "CREW_MOVE") {
    if (!crewDestinations(state, crew.id).includes(action.destinationId))
      return { state, events: [] };
    next.displacedCrew[crew.id] = {
      ...next.displacedCrew[crew.id],
      positionId: action.destinationId
    };
    say(
      `${crew.color} crew rows to ${action.destinationId.toUpperCase()}.`
    );
  } else if (action.type === "CREW_RETIRE") {
    delete next.displacedCrew[crew.id];
    say(`${crew.color} crew retires from the race.`);
  } else if (action.type === "HIJACK") {
    if (!hijackTargets(state, crew.id).includes(action.targetId))
      return { state, events: [] };
    const target = state.ships[action.targetId];
    const attack = rng.int(1, 10) + hijackStrength(crew);
    const defense = rng.int(1, 10) + hijackStrength(target.crew);
    if (attack > defense) {
      delete next.displacedCrew[crew.id];
      if (target.crew.captainHp + target.crew.boarderHp > 0)
        next.displacedCrew[target.ownerId] = {
          id: target.ownerId,
          color: target.color,
          positionId: target.positionId,
          ...target.crew,
          lapsCompleted: target.lapsCompleted,
          actedTurn: state.turn
        };
      next.ships = {
        ...state.ships,
        [target.id]: {
          ...target,
          ownerId: crew.id,
          color: crew.color,
          crew: {
            captainHp: crew.captainHp,
            boarderHp: crew.boarderHp
          },
          lapsCompleted: crew.lapsCompleted,
          nextCheckpoint: 0,
          hasStarted: true
        }
      };
      say(
        `${crew.color} hijacks ${target.color}'s ship (${attack} vs ${defense})! ${target.color}'s crew is displaced. Earned laps stay with each captain; the current lap restarts.`,
        target.id
      );
    } else {
      const captainHp = Math.max(0, crew.captainHp - 4);
      const boarderHp = Math.max(
        0,
        crew.boarderHp - Math.max(0, 4 - crew.captainHp)
      );
      if (captainHp + boarderHp === 0) delete next.displacedCrew[crew.id];
      else
        next.displacedCrew[crew.id] = {
          ...next.displacedCrew[crew.id],
          positionId: target.positionId,
          captainHp,
          boarderHp
        };
      say(
        `${crew.color}'s hijack fails (${attack} vs ${defense}; ties defend). Crew loses 4 health${captainHp + boarderHp === 0 ? " and is eliminated" : ""}.`
      );
    }
  } else {
    say(`${crew.color} crew waits for a better opportunity.`);
  }
  next = beginCrewPhase(next);
  if (next.phase === "combat")
    events.push({ type: "PHASE_CHANGED", from: "crew", to: "combat" });
  return { state: next, events };
}

// ../mbutler__pirate-cup/src/core/engine/GameEngine.ts
function reduce(state, action, rng) {
  if (state.phase === "finished") return { state, events: [] };
  if ("playerId" in action) {
    const ship = state.ships[action.playerId];
    if (!ship || ship.destroyed || state.activePlayerId !== action.playerId)
      return { state, events: [] };
    if (action.type === "SUBMIT_TURN_INPUT") {
      if (state.phase !== "input" || !Number.isFinite(action.input.speed))
        return { state, events: [] };
    } else {
      if (state.phase !== "movement") return { state, events: [] };
      if (action.type === "CHOOSE_MOVE" && (ship.movementRemaining <= 0 || !["laneIn", "forward", "laneOut"].includes(
        action.direction
      ) || isInFrenzy(ship) && action.direction !== "forward"))
        return { state, events: [] };
      if ((action.type === "FLOG_DECISION" || action.type === "RESOLVE_FLOGGING") && (ship.movementRemaining > 0 || isInFrenzy(ship)))
        return { state, events: [] };
    }
  }
  if ([
    "DECLARE_ATTACK",
    "PASS_ATTACK",
    "RESOLVE_COMBAT",
    "END_TURN"
  ].includes(action.type) && state.phase !== "combat")
    return { state, events: [] };
  const result = "crewId" in action ? resolveCrewAction(state, action, rng) : reduceAction(state, action, rng);
  result.state = rescueWreckedCrews(result.state, result.events);
  if (result.state.phase === "combat" && state.phase !== "combat" && state.phase !== "crew") {
    result.state = beginCrewPhase(result.state);
    if (result.state.phase === "crew") {
      result.events = result.events.map(
        (event) => event.type === "PHASE_CHANGED" && event.to === "combat" ? { ...event, to: "crew" } : event
      );
    }
  }
  if (result.state.phase === "finished") return result;
  const alive = Object.values(result.state.ships).filter(
    (ship) => !ship.destroyed
  );
  if (alive.length === 0 || alive.length === 1 && Object.keys(result.state.displacedCrew).length === 0) {
    result.state = finishRace(
      result.state,
      alive[0]?.id ?? null,
      alive.length ? "last_ship" : "all_wrecked",
      result.events
    );
  } else if (result.state.activePlayerId && result.state.ships[result.state.activePlayerId].destroyed) {
    return advanceAfterMovement(
      result.state,
      result.state.activePlayerId,
      result.events
    );
  }
  return result;
}
function reduceAction(state, action, rng) {
  switch (action.type) {
    case "SUBMIT_TURN_INPUT":
      return submitTurnInput(state, action.playerId, action.input, rng);
    case "BEGIN_MOVEMENT_PHASE":
      return { state, events: [] };
    // Sequential play begins with SUBMIT_TURN_INPUT.
    case "CHOOSE_MOVE":
      return chooseMove(state, action.playerId, action.direction, rng);
    case "RESOLVE_CORNERING":
      return resolveCornering(state, action.playerId, rng);
    case "FLOG_DECISION":
      return flogDecision(state, action.playerId, action.flog, rng);
    case "RESOLVE_FLOGGING":
      return resolveFlogging(state, action.playerId, rng);
    case "PASS_ATTACK":
    case "DECLARE_ATTACK": {
      const targetId = action.type === "PASS_ATTACK" ? null : action.targetId;
      const next = queueAttack(state, action.attackerId, targetId);
      return {
        state: next,
        events: next === state ? [] : [
          {
            type: "ATTACK_DECLARED",
            attackerId: action.attackerId,
            targetId
          }
        ]
      };
    }
    case "RESOLVE_COMBAT":
      return endTurn(state, rng);
    case "END_TURN":
      return endTurn(state, rng);
    default:
      return { state, events: [] };
  }
}
function submitTurnInput(state, playerId, input, rng) {
  if (state.phase !== "input" || state.activePlayerId !== playerId) {
    return { state, events: [] };
  }
  const ship = state.ships[playerId];
  if (!ship || ship.destroyed) {
    return { state, events: [] };
  }
  const frenzyTurn = isInFrenzy(ship);
  const events = [];
  let clampedSpeed;
  if (frenzyTurn) {
    const rolled = frenzySpeed(ship.maxSpeed, rng);
    clampedSpeed = rolled.speed;
    events.push({
      type: "MUTINY_SPEED_ROLLED",
      playerId,
      roll: rolled.roll,
      speed: rolled.speed
    });
  } else {
    clampedSpeed = Math.max(
      0,
      Math.min(Math.floor(input.speed), ship.maxSpeed)
    );
  }
  let nextState = {
    ...state,
    phase: "movement",
    inputs: {
      ...state.inputs,
      [playerId]: {
        speed: clampedSpeed,
        moves: []
      }
    }
  };
  nextState = prepareShipForMovement(nextState, playerId);
  if (frenzyTurn) {
    const prepared = nextState.ships[playerId];
    if (prepared) {
      nextState = {
        ...nextState,
        ships: {
          ...nextState.ships,
          [playerId]: {
            ...prepared,
            flogAttemptsRemaining: 0
          }
        }
      };
    }
  }
  events.push(
    { type: "TURN_INPUT_RECEIVED", playerId, speed: clampedSpeed },
    { type: "PHASE_CHANGED", from: "input", to: "movement" }
  );
  return {
    state: { ...nextState, activePlayerId: playerId },
    events
  };
}
function chooseMove(state, playerId, direction, rng) {
  const shipBefore = state.ships[playerId];
  const { state: movedState, events } = applyMove(
    state,
    playerId,
    direction,
    defaultTrack,
    rng
  );
  const ship = movedState.ships[playerId];
  if (movedState.phase === "finished") return { state: movedState, events };
  if (ship?.destroyed)
    return advanceAfterMovement(movedState, playerId, events);
  if (!ship) {
    return { state: movedState, events };
  }
  if (events.length === 0 && shipBefore && isInFrenzy(shipBefore) && ship.movementRemaining > 0) {
    const stuckShip = { ...ship, movementRemaining: 0 };
    return advanceAfterMovement(
      {
        ...movedState,
        ships: { ...movedState.ships, [playerId]: stuckShip }
      },
      playerId,
      events
    );
  }
  if (ship.corneringChecksRemaining > 0) {
    return resolveCornering(movedState, playerId, rng, events);
  }
  if (ship.movementRemaining <= 0) {
    return advanceAfterMovement(movedState, playerId, events);
  }
  return { state: movedState, events };
}
function resolveCornering(state, playerId, rng, priorEvents = []) {
  const ship = state.ships[playerId];
  if (state.phase === "finished" || !ship || ship.destroyed || ship.corneringChecksRemaining <= 0) {
    return { state, events: priorEvents };
  }
  const outcome = drawCornering(rng);
  const events = [
    ...priorEvents,
    { type: "CORNERING_DRAWN", playerId, outcome }
  ];
  let nextShip = {
    ...ship,
    corneringChecksRemaining: ship.corneringChecksRemaining - 1
  };
  const nextState = {
    ...state,
    ships: { ...state.ships, [playerId]: nextShip }
  };
  if (outcome === "hold" && nextShip.corneringChecksRemaining > 0) {
    return resolveCornering(nextState, playerId, rng, events);
  }
  if (outcome.startsWith("drift") || outcome === "moveIn1") {
    const steps = outcome === "drift1" || outcome === "moveIn1" ? 1 : outcome === "drift2" ? 2 : 3;
    const driftDirection = outcome === "moveIn1" ? "laneIn" : "laneOut";
    nextShip = { ...nextShip, driftRemaining: steps };
    return resolveDrift(
      {
        ...nextState,
        ships: { ...nextState.ships, [playerId]: nextShip }
      },
      playerId,
      driftDirection,
      rng,
      events
    );
  }
  if (nextShip.corneringChecksRemaining > 0) {
    return resolveCornering(nextState, playerId, rng, events);
  }
  if (nextShip.movementRemaining <= 0) {
    return advanceAfterMovement(nextState, playerId, events);
  }
  return { state: nextState, events };
}
function resolveDrift(state, playerId, direction, rng, priorEvents = []) {
  const ship = state.ships[playerId];
  if (state.phase === "finished" || !ship || ship.destroyed || ship.driftRemaining <= 0) {
    return { state, events: priorEvents };
  }
  const target = defaultTrack.neighbor(ship.positionId, direction);
  if (defaultTrack.isWall(target)) {
    const side = direction === "laneIn" ? "left" : "right";
    const resolved = resolveWallCollisionForShip(
      state,
      playerId,
      side,
      rng
    );
    const events2 = [...priorEvents, ...resolved.events];
    const afterWall = resolved.state.ships[playerId];
    return afterWall.destroyed || afterWall.movementRemaining <= 0 ? advanceAfterMovement(resolved.state, playerId, events2) : { state: resolved.state, events: events2 };
  }
  const { state: movedState, events: moveEvents } = applyMove(
    state,
    playerId,
    direction,
    defaultTrack,
    rng,
    true
  );
  const movedShip = movedState.ships[playerId];
  if (movedState.phase === "finished")
    return { state: movedState, events: [...priorEvents, ...moveEvents] };
  if (movedShip?.destroyed)
    return advanceAfterMovement(movedState, playerId, [
      ...priorEvents,
      ...moveEvents
    ]);
  if (!movedShip) {
    return { state: movedState, events: [...priorEvents, ...moveEvents] };
  }
  const nextShip = {
    ...movedShip,
    driftRemaining: Math.max(0, movedShip.driftRemaining - 1)
  };
  const nextState = {
    ...movedState,
    ships: { ...movedState.ships, [playerId]: nextShip }
  };
  const events = [...priorEvents, ...moveEvents];
  if (nextShip.driftRemaining > 0) {
    return resolveDrift(nextState, playerId, direction, rng, events);
  }
  if (nextShip.corneringChecksRemaining > 0) {
    return resolveCornering(nextState, playerId, rng, events);
  }
  if (nextShip.movementRemaining <= 0) {
    return advanceAfterMovement(nextState, playerId, events);
  }
  return { state: nextState, events };
}
function flogDecision(state, playerId, flog, rng) {
  if (!flog) {
    const ship = state.ships[playerId];
    if (!ship) {
      return advanceAfterMovement(state, playerId);
    }
    const nextState = {
      ...state,
      ships: {
        ...state.ships,
        [playerId]: {
          ...ship,
          flogAttemptsRemaining: 0
        }
      }
    };
    return advanceAfterMovement(nextState, playerId);
  }
  return resolveFlogging(state, playerId, rng);
}
function resolveFlogging(state, playerId, rng) {
  const ship = state.ships[playerId];
  if (!ship || ship.flogAttemptsRemaining <= 0) {
    return advanceAfterMovement(state, playerId);
  }
  const outcome = drawFlogging(rng);
  const events = [{ type: "FLOGGING_DRAWN", playerId, outcome }];
  let nextShip = {
    ...ship,
    flogAttemptsRemaining: ship.flogAttemptsRemaining - 1
  };
  let flogDamage = 0;
  switch (outcome) {
    case "damage3Front1Mast":
      nextShip = applyHullDamage(nextShip, "front", 3).ship;
      nextShip = applyMastDamage(nextShip, 1);
      flogDamage = 4;
      break;
    case "damage3Front":
      nextShip = applyHullDamage(nextShip, "front", 3).ship;
      flogDamage = 3;
      break;
    case "damage2Front1Mast":
      nextShip = applyHullDamage(nextShip, "front", 2).ship;
      nextShip = applyMastDamage(nextShip, 1);
      flogDamage = 3;
      break;
    case "move1Damage1Mast":
      nextShip = applyMastDamage(nextShip, 1);
      nextShip = { ...nextShip, bonusMovement: 1 };
      flogDamage = 1;
      break;
    case "damage2Front":
      nextShip = applyHullDamage(nextShip, "front", 2).ship;
      flogDamage = 2;
      break;
    case "move1":
      nextShip = { ...nextShip, bonusMovement: 1 };
      break;
    case "damage1Front":
      nextShip = applyHullDamage(nextShip, "front", 1).ship;
      flogDamage = 1;
      break;
    case "move2EndTurn":
      nextShip = {
        ...nextShip,
        bonusMovement: 2,
        flogAttemptsRemaining: 0
      };
      break;
    case "move2":
      nextShip = { ...nextShip, bonusMovement: 2 };
      break;
    case "move1EndTurn":
      nextShip = {
        ...nextShip,
        bonusMovement: 1,
        flogAttemptsRemaining: 0
      };
      break;
    case "damage1Front1Mast":
      nextShip = applyHullDamage(nextShip, "front", 1).ship;
      nextShip = applyMastDamage(nextShip, 1);
      flogDamage = 2;
      break;
    case "mutiny":
      nextShip = markFrenzy({
        ...nextShip,
        movementRemaining: 0,
        bonusMovement: 0
      });
      events.push({ type: "MUTINY_STARTED", playerId, reason: "flog" });
      break;
  }
  nextShip = {
    ...nextShip,
    movementRemaining: nextShip.movementRemaining + nextShip.bonusMovement,
    bonusMovement: 0
  };
  let nextState = {
    ...state,
    ships: { ...state.ships, [playerId]: nextShip }
  };
  if (nextShip.destroyed) events.push({ type: "SHIP_DESTROYED", playerId });
  if (flogDamage > 0) {
    nextState = integratePostDamage(
      nextState,
      playerId,
      flogDamage,
      events
    );
  }
  const resolvedShip = nextState.ships[playerId];
  if (!resolvedShip.destroyed && (resolvedShip.movementRemaining > 0 || resolvedShip.flogAttemptsRemaining > 0 && !isInFrenzy(resolvedShip))) {
    return { state: nextState, events };
  }
  return advanceAfterMovement(nextState, playerId, events);
}
function advanceAfterMovement(state, playerId, priorEvents = []) {
  const ship = state.ships[playerId];
  if (ship && !ship.destroyed && ship.movementRemaining <= 0 && ship.flogAttemptsRemaining > 0 && !isInFrenzy(ship)) {
    return {
      state: { ...state, activePlayerId: playerId },
      events: priorEvents
    };
  }
  if (state.phase === "finished") return { state, events: priorEvents };
  const playerIds2 = Object.keys(state.ships);
  const currentIndex = playerIds2.indexOf(playerId);
  const nextPlayerId = playerIds2.slice(currentIndex + 1).find((id) => !state.ships[id].destroyed);
  if (!nextPlayerId) {
    return {
      state: beginCombat(state),
      events: [
        ...priorEvents,
        { type: "PHASE_CHANGED", from: "movement", to: "combat" }
      ]
    };
  }
  return {
    state: {
      ...state,
      phase: "input",
      activePlayerId: nextPlayerId
    },
    events: [
      ...priorEvents,
      { type: "PHASE_CHANGED", from: "movement", to: "input" }
    ]
  };
}
function endTurn(state, rng) {
  if (state.phase !== "combat" || nextCombatCaptain(state) !== null) {
    return { state, events: [] };
  }
  const combat = resolveCombatPhase(state);
  const cleanup = resolveCleanupPhase(combat.state, rng);
  const firstPlayerId = Object.values(cleanup.state.ships).find((ship) => !ship.destroyed)?.id ?? null;
  return {
    state: {
      ...cleanup.state,
      turn: state.turn + 1,
      phase: "input",
      inputs: {},
      movementOrder: [],
      movementIndex: 0,
      activePlayerId: firstPlayerId
    },
    events: [
      ...combat.events,
      { type: "PHASE_CHANGED", from: "combat", to: "cleanup" },
      ...cleanup.events,
      { type: "PHASE_CHANGED", from: "cleanup", to: "input" }
    ]
  };
}

// ../mbutler__pirate-cup/src/core/ai/Personality.ts
var PERSONALITIES = [
  "racer",
  "bruiser",
  "opportunist",
  "daredevil"
];
var PERSONALITY_LABELS = {
  racer: "Racer",
  bruiser: "Bruiser",
  opportunist: "Opportunist",
  daredevil: "Daredevil"
};
var STYLES = {
  racer: {
    attack: 0.45,
    caution: 1.35,
    corner: 3.5,
    overspeed: 0,
    pushes: 1,
    boarding: 0.15
  },
  bruiser: {
    attack: 1.5,
    caution: 1,
    corner: 3,
    overspeed: 0,
    pushes: 1,
    boarding: 0.4
  },
  opportunist: {
    attack: 0.85,
    caution: 1.4,
    corner: 3.5,
    overspeed: 0,
    pushes: 1,
    boarding: 1.4
  },
  daredevil: {
    attack: 1,
    caution: 0.8,
    corner: 1.8,
    overspeed: 1,
    pushes: 3,
    boarding: 0.25
  }
};
function assignPersonalities(seed, captains, choices = {}) {
  const rng = createRng(`${seed}:personalities`);
  const pool = [...PERSONALITIES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return Object.fromEntries(
    captains.map((id, index) => [
      id,
      choices[id] ?? pool[index % pool.length]
    ])
  );
}

// ../mbutler__pirate-cup/src/core/ai/Captain.ts
var directions = ["forward", "laneIn", "laneOut"];
var LOOKAHEAD_DEPTH = 2;
var LOOKAHEAD_DISCOUNT = 0.55;
function resolveStyle(owner, personalities = {}, styles = {}) {
  return styles[owner] ?? STYLES[personalities[owner] ?? "racer"];
}
function styleInContext(base, state, ship) {
  const alive = raceStandings(state).filter((other) => !other.destroyed);
  const rank = alive.findIndex((other) => other.id === ship.id);
  const leader = alive[0];
  const leading = rank === 0 && alive.length > 1;
  const chasing = rank > 0 && leader !== void 0 && raceScore(leader) - raceScore(ship) > 0.02;
  const hurt = ship.hull.structure < 15 || ship.rowers.hp < 25;
  const sprint = state.config.lapsToWin - ship.lapsCompleted <= 1;
  let attack = base.attack;
  let caution = base.caution;
  let corner = base.corner;
  let overspeed = base.overspeed;
  let pushes = base.pushes;
  const boarding = base.boarding;
  if (leading) {
    attack *= 0.75;
    caution *= 1.12;
    corner *= 1.08;
    pushes -= 1;
  } else if (chasing) {
    attack *= 1.12;
    caution *= 0.92;
    corner *= 0.88;
    pushes += 1;
  }
  if (sprint && !hurt) {
    corner *= 0.92;
    pushes += 1;
  }
  if (hurt) {
    attack *= 0.4;
    caution *= 1.35;
    corner *= 1.25;
    overspeed = 0;
    pushes = 0;
  }
  return {
    attack,
    caution,
    corner,
    overspeed: clampInt(overspeed, 0, 3),
    pushes: clampInt(pushes, 0, 4),
    boarding
  };
}
function chooseComputerAction(state, personalities = {}, styles = {}) {
  if (state.phase === "finished") return null;
  const id = state.activePlayerId;
  const ship = id ? state.ships[id] : void 0;
  const owner = state.activeCrewId ?? ship?.ownerId ?? "";
  const base = resolveStyle(owner, personalities, styles);
  const style = ship ? styleInContext(base, state, ship) : base;
  if (state.phase === "crew" && state.activeCrewId) {
    const crewId = state.activeCrewId;
    const crew = state.displacedCrew[crewId];
    const targets = hijackTargets(state, crewId).sort(
      (a, b) => hijackChance(crew, state.ships[b].crew) - hijackChance(crew, state.ships[a].crew)
    );
    if (targets.length)
      return { type: "HIJACK", crewId, targetId: targets[0] };
    const incoming = /* @__PURE__ */ new Map();
    for (const node of defaultTrack.nodes.values())
      for (const neighbor of Object.values(node.neighbors)) {
        if (neighbor === "wall") continue;
        incoming.set(neighbor, [
          ...incoming.get(neighbor) ?? [],
          node.id
        ]);
      }
    const distance = /* @__PURE__ */ new Map();
    const queue = Object.values(state.ships).filter((s) => !s.destroyed).map((s) => s.positionId);
    queue.forEach((position) => distance.set(position, 0));
    for (let i = 0; i < queue.length; i++) {
      const position = queue[i];
      for (const neighbor of incoming.get(position) ?? []) {
        if (neighbor === "wall" || distance.has(neighbor)) continue;
        distance.set(neighbor, distance.get(position) + 1);
        queue.push(neighbor);
      }
    }
    const destination = crewDestinations(state, crewId).sort(
      (a, b) => (distance.get(a) ?? Infinity) - (distance.get(b) ?? Infinity)
    )[0];
    return destination ? { type: "CREW_MOVE", crewId, destinationId: destination } : { type: "CREW_WAIT", crewId };
  }
  if (state.phase === "combat") {
    if (!ship) return { type: "END_TURN" };
    const targets = boardingTargets(state, ship.id).sort(
      (a, b) => state.ships[a].crew.boarderHp - state.ships[b].crew.boarderHp - (raceScore(state.ships[a]) - raceScore(state.ships[b])) * 4
    );
    return targets.length ? {
      type: "DECLARE_ATTACK",
      attackerId: ship.id,
      targetId: targets[0]
    } : { type: "PASS_ATTACK", attackerId: ship.id };
  }
  if (!ship || ship.destroyed) return null;
  if (state.phase === "input") {
    return {
      type: "SUBMIT_TURN_INPUT",
      playerId: ship.id,
      input: { speed: planSpeed(state, ship, style), moves: [] }
    };
  }
  if (state.phase !== "movement") return null;
  if (ship.movementRemaining <= 0) {
    return {
      type: "FLOG_DECISION",
      playerId: ship.id,
      flog: shouldFlog(state, ship, style)
    };
  }
  if (ship.rowers.temperament === "mutiny")
    return { type: "CHOOSE_MOVE", playerId: ship.id, direction: "forward" };
  const rivals = livingRivals(state, ship.id);
  const choices = directions.filter(
    (direction) => defaultTrack.neighbor(ship.positionId, direction) !== "wall"
  );
  choices.sort(
    (a, b) => scoreLine(
      ship,
      ship.positionId,
      b,
      ship.movementRemaining,
      style,
      rivals,
      LOOKAHEAD_DEPTH
    ) - scoreLine(
      ship,
      ship.positionId,
      a,
      ship.movementRemaining,
      style,
      rivals,
      LOOKAHEAD_DEPTH
    )
  );
  return {
    type: "CHOOSE_MOVE",
    playerId: ship.id,
    direction: choices[0] ?? "forward"
  };
}
function evaluateRam(ship, rival, personality) {
  const style = typeof personality === "string" ? STYLES[personality] : personality;
  const side = resolveFrontHitBounce(
    inferRamHitSideFromApproach(ship.positionId, rival.positionId),
    rival.positionId
  );
  const hit = resolveRamming(side);
  const defender = applyHullDamage(
    rival,
    hit.rammedSide,
    hit.rammedDamage
  ).ship;
  let attacker = hit.rammerSide ? applyHullDamage(ship, hit.rammerSide, hit.rammerDamage ?? 0).ship : ship;
  attacker = applyMastDamage(attacker, hit.rammerMastDamage ?? 0);
  if (attacker.destroyed) return -1e3;
  const damageValue = (before, after) => (before.hull.structure - after.hull.structure) * 1.2 + (before.maxSpeed - after.maxSpeed) * 2 + (before.rowers.hp - after.rowers.hp) * 0.2;
  const threat = raceScore(rival) >= raceScore(ship) ? 1.25 : 0.8;
  const reward = (hit.rammedDamage * 0.25 + damageValue(rival, defender) + (defender.destroyed ? 10 : 0)) * threat;
  const cost = (hit.rammerDamage ?? 0) * 0.25 + damageValue(ship, attacker);
  return reward * style.attack - cost * style.caution - 0.5;
}
function planSpeed(state, ship, style) {
  const rivals = livingRivals(state, ship.id);
  const greedy = spineSpeed(ship, style);
  if (ship.hull.structure < 10) return Math.min(4, greedy);
  const hot = Math.min(ship.maxSpeed, greedy + style.overspeed);
  let best = greedy;
  let bestScore = speedScore(ship, greedy, style, rivals);
  if (hot !== greedy) {
    const hotScore = speedScore(ship, hot, style, rivals);
    if (hotScore > bestScore) best = hot;
  }
  return best;
}
function spineSpeed(ship, style) {
  let speed = ship.maxSpeed;
  let position = ship.positionId;
  const healthy = ship.hull.structure > 20 && ship.rowers.hp > 35;
  for (let step = 1; step <= speed; step++) {
    const next = defaultTrack.neighbor(position, "forward");
    if (next === "wall") {
      speed = Math.min(speed, step);
      break;
    }
    const limit = defaultTrack.safeSpeedAt(next);
    const safe = limit === void 0 ? void 0 : limit + (healthy ? style.overspeed : 0);
    if (safe !== void 0 && speed > safe) speed = Math.max(step - 1, safe);
    position = next;
  }
  return speed;
}
function speedScore(ship, speed, style, rivals) {
  const depth = Math.min(LOOKAHEAD_DEPTH, Math.max(1, speed));
  const probe = {
    ...ship,
    chosenSpeed: speed,
    movementRemaining: speed
  };
  let best = -Infinity;
  for (const direction of directions) {
    if (defaultTrack.neighbor(ship.positionId, direction) === "wall")
      continue;
    best = Math.max(
      best,
      scoreLine(
        probe,
        ship.positionId,
        direction,
        depth,
        style,
        rivals,
        depth
      )
    );
  }
  return speed * 8 + (best === -Infinity ? 0 : best);
}
function shouldFlog(state, ship, style) {
  const ahead = defaultTrack.neighbor(ship.positionId, "forward");
  const clear = ahead !== "wall" && !Object.values(state.ships).some(
    (other) => !other.destroyed && other.positionId === ahead
  );
  const safe = ahead !== "wall" && defaultTrack.corneringChecksOwed(ship.chosenSpeed, ahead) === 0;
  const beyond = ahead === "wall" ? "wall" : defaultTrack.neighbor(ahead, "forward");
  const nextCorner = beyond !== "wall" && defaultTrack.corneringChecksOwed(ship.chosenSpeed, beyond) > 0;
  return clear && safe && !nextCorner && ship.hull.front > 12 && ship.hull.structure > 15 && ship.rowers.hp > 30 && ship.flogAttemptsRemaining > state.config.flogAttemptsPerTurn - style.pushes;
}
function scoreLine(ship, from, direction, remaining, style, rivals, depth) {
  const target = defaultTrack.neighbor(from, direction);
  if (target === "wall" || remaining <= 0 || depth <= 0) return -1e3;
  const here = hexScore(ship, from, target, remaining, style, rivals);
  if (remaining === 1 || depth === 1) return here;
  let best = 0;
  for (const next of directions) {
    const hex = defaultTrack.neighbor(target, next);
    if (hex === "wall") continue;
    best = Math.max(
      best,
      scoreLine(
        ship,
        target,
        next,
        remaining - 1,
        style,
        rivals,
        depth - 1
      )
    );
  }
  return here + LOOKAHEAD_DISCOUNT * best;
}
function hexScore(ship, from, target, remaining, style, rivals) {
  const fromProgress = defaultTrack.raceProgressFromStart(from);
  let progress = defaultTrack.raceProgressFromStart(target) - fromProgress;
  if (progress < -0.5) progress += 1;
  const rival = rivals.find((other) => other.positionId === target);
  const ramValue = rival ? evaluateRam(ship, rival, style) : 0;
  const neighbors = Object.values(defaultTrack.getNode(target).neighbors);
  const boardingValue = remaining === 1 && ship.crew.boarderHp > 0 ? rivals.filter(
    (other) => other.crew.boarderHp > 0 && neighbors.includes(other.positionId)
  ).reduce(
    (value, other) => value + (other.crew.boarderHp <= 4 ? 2 * style.boarding : -0.3 * style.caution),
    0
  ) : 0;
  return progress * 100 - defaultTrack.corneringChecksOwed(ship.chosenSpeed, target) * style.corner + ramValue + boardingValue + (defaultTrack.neighbor(from, "forward") === target ? 0.2 : 0) - (target.startsWith("x") ? 20 : 0);
}
function livingRivals(state, exceptId) {
  return Object.values(state.ships).filter(
    (other) => !other.destroyed && other.id !== exceptId
  );
}
function clampInt(value, min, max) {
  return Math.min(max, Math.max(min, Math.round(value)));
}

// ../mbutler__pirate-cup/src/core/ai/simulate.ts
var SIM_ACTION_CAP = 12e3;
function playerIds(playerCount) {
  return Array.from({ length: playerCount }, (_, i) => `player-${i + 1}`);
}
function runComputerRace(spec) {
  const personalities = spec.personalities ?? assignPersonalities(`${spec.seed}:field`, playerIds(spec.playerCount));
  const styles = spec.styles ?? {};
  const cap = spec.cap ?? SIM_ACTION_CAP;
  let state = createInitialState(spec.seed, {
    playerCount: spec.playerCount,
    lapsToWin: spec.lapsToWin
  });
  const rng = createRng(spec.seed);
  let wrecks = 0;
  let actions = 0;
  for (; actions < cap && state.phase !== "finished"; actions++) {
    const action = chooseComputerAction(state, personalities, styles);
    if (!action)
      throw new Error(
        `no computer action for ${spec.seed} phase ${state.phase} turn ${state.turn}`
      );
    const next = reduce(state, action, rng);
    if (next.state === state)
      throw new Error(
        `stuck on ${action.type} for ${spec.seed} turn ${state.turn}`
      );
    wrecks += next.events.filter((event) => event.type === "SHIP_DESTROYED").length;
    state = next.state;
  }
  const winnerId = state.winnerId;
  const winner = winnerId ? state.ships[winnerId] : void 0;
  const winnerOwnerId = winner?.ownerId ?? null;
  return {
    seed: spec.seed,
    playerCount: spec.playerCount,
    lapsToWin: spec.lapsToWin,
    personalities,
    winnerId,
    winnerOwnerId,
    winnerPersonality: winnerOwnerId ? personalities[winnerOwnerId] ?? null : null,
    winnerSeat: winnerId ? Number(winnerId.slice("player-".length)) : null,
    finishReason: state.finishReason,
    truncated: state.phase !== "finished",
    turns: state.turn,
    wrecks
  };
}
export {
  CORNERING_DECK,
  DEFAULT_SHIP_COLORS,
  DEFAULT_STARTING_POSITIONS,
  FINISH_LINE,
  FLOGGING_DECK,
  MOVE,
  PERSONALITIES,
  PERSONALITY_LABELS,
  STYLES,
  TrackGraph,
  WALL,
  WALL_COLLISION_DECK,
  allInputsSubmitted,
  applyHullDamage,
  applyMastDamage,
  assignPersonalities,
  boardingTargets,
  checkpointAfterMove,
  chooseComputerAction,
  computeMovementOrder,
  createGameConfig,
  createInitialState,
  createRng,
  createShipState,
  crewDestinations,
  defaultTrack,
  evaluateRam,
  hijackChance,
  hijackTargets,
  hullPoints,
  inferRamHitSideFromApproach,
  isInFrenzy,
  maxSpeedFromRowers,
  playerIds,
  raceScore,
  raceStandings,
  reduce,
  resolveFrontHitBounce,
  resolveRamming,
  resolveStyle,
  runComputerRace,
  styleInContext
};
