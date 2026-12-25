import { g, parseLayout } from './util.mjs';
const layout = `
..............xx....xxxx
S###########........xxxx
...........#.........xxx
.....BBBBB.#.BBBB....xxx
xx..###############.....
xx..#.............#.....
..B.#....BBBBB....#.B...
..B.#.BB..xxx..BB.#.B...
..B.#.BB..xxx..BB.#.B...
..B.#....BBBBB....#.B...
....#.............#.....
....###############.....
.....BBBBB.#........BBB.
xxx........#.BBBBB......
xxx........############C
xxx...xxx.......xx......
`;
const whiteoutRelayWaves = [
    {
        boss: null,
        groups: [
            g('spindle_drone', 6, 0.4, 0, 0),
            g('skitterling', 6, 0.4, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 16, 0.3, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('spindle_drone', 8, 0.4, 0, 0),
            g('husk_crawler', 2, 0.9, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('rivet_walker', 2, 0.9, 0, 0),
            g('skitterling', 12, 0.4, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('husk_crawler', 3, 0.9, 0, 1),
            g('spindle_drone', 6, 0.4, 0, 0),
            g('skitterling', 4, 0.4, 4.8, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('rivet_walker', 4, 0.9, 0, 0),
            g('spindle_drone', 8, 0.4, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('mender_unit', 1, 0.9, 0, 0),
            g('rivet_walker', 3, 0.9, 3, 0),
            g('husk_crawler', 3, 0.9, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 14, 0.4, 0, 0),
            g('skitterling', 14, 0.4, 0, 1),
            g('rivet_walker', 2, 0.9, 8.2, 1)
        ]
    },
    {
        boss: 'mid',
        groups: [
            g('spindle_drone', 6, 0.4, 0, 0),
            g('skitterling', 8, 0.4, 0, 1),
            g('foundry_colossus', 1, 0, 5, 0),
            g('rivet_walker', 2, 0.9, 8, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('husk_crawler', 5, 0.9, 0, 0),
            g('spindle_drone', 14, 0.4, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('brood_carrier', 1, 1.8, 0, 1),
            g('rivet_walker', 4, 0.9, 0, 0),
            g('mender_unit', 1, 0.9, 5.7, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('rivet_walker', 4, 0.9, 0, 0),
            g('rivet_walker', 4, 0.9, 0, 1),
            g('spindle_drone', 8, 0.4, 5.7, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('anvil_tread', 1, 1.8, 0, 0),
            g('spindle_drone', 8, 0.4, 0, 1),
            g('husk_crawler', 4, 0.9, 5.8, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 20, 0.3, 0, 0),
            g('husk_crawler', 6, 0.9, 0, 1),
            g('mender_unit', 1, 0.9, 7.5, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('anvil_tread', 1, 1.8, 0, 1),
            g('brood_carrier', 1, 1.8, 0, 0),
            g('spindle_drone', 12, 0.4, 3, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('rivet_walker', 6, 0.9, 0, 0),
            g('mender_unit', 1, 0.9, 7.5, 0),
            g('husk_crawler', 6, 0.9, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('anvil_tread', 1, 1.8, 0, 0),
            g('anvil_tread', 1, 1.8, 0, 1),
            g('spindle_drone', 10, 0.4, 3, 0),
            g('mender_unit', 1, 0.9, 3, 1),
            g('rivet_walker', 3, 0.9, 6, 1)
        ]
    },
    {
        boss: 'final',
        groups: [
            g('spindle_drone', 8, 0.4, 0, 0),
            g('rivet_walker', 3, 0.9, 0, 1),
            g('choir_mother', 1, 0, 5.8, 0),
            g('rivet_walker', 3, 0.9, 4.8, 1),
            g('husk_crawler', 4, 0.9, 8.8, 0)
        ]
    }
];
export const whiteoutRelay = {
    id: 'whiteout-relay',
    name: 'Whiteout Relay',
    biome: 'frost',
    tier: 2,
    briefing: 'The relay on the ice shelf is the last voice this sector has, and a machine column is marching on it through the storm. The road splits around the old antenna field. Cover both lanes or lose the uplink.',
    palette: {
        ground: '#6E7A86',
        groundAlt: '#5F6C78',
        path: '#605649',
        buildPad: '#46525E',
        decor: '#2C3842',
        accent: '#9EEBFF',
        core: '#FFB347',
        cliff: '#5B6D7A',
        keyLight: '#EEF4FF',
        hemiSky: '#C2D2E0',
        hemiGround: '#2B333B',
        void: '#0B0F13'
    },
    cols: 24,
    rows: 16,
    layout,
    tiles: parseLayout(layout),
    paths: [
        [
            [
                0,
                1
            ],
            [
                11,
                1
            ],
            [
                11,
                4
            ],
            [
                4,
                4
            ],
            [
                4,
                11
            ],
            [
                11,
                11
            ],
            [
                11,
                14
            ],
            [
                23,
                14
            ]
        ],
        [
            [
                0,
                1
            ],
            [
                11,
                1
            ],
            [
                11,
                4
            ],
            [
                18,
                4
            ],
            [
                18,
                11
            ],
            [
                11,
                11
            ],
            [
                11,
                14
            ],
            [
                23,
                14
            ]
        ]
    ],
    waves: whiteoutRelayWaves,
    hpGrowth: 1.0725,
    startingCash: 650
};
