import { g, parseLayout } from './util.mjs';
const layout = `
xxxx....S......xxxx...xx
........#.BB...xxxx...xx
........#.BB............
........#...........###C
S########...xxx.....#...
.....BB.#BB.xxx.....#.B.
xxx..BB.#BB.xxx.BBB.#.B.
xxx.....#.......BBB.#.B.
xxx.....#...........#.B.
xxx.....#############...
...............#........
...BBBB...BBBB.#.BB.....
...............#.BB..xxx
S###############.....xxx
.....xxx...xxx.......xxx
.....xxx...xxx.......xxx
`;
const blackwaterSluiceWaves = [
    {
        boss: null,
        groups: [
            g('skitterling', 12, 0.4, 0, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 15, 0.4, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 8, 0.4, 0, 2),
            g('husk_crawler', 2, 0.9, 5.8, 2)
        ]
    },
    {
        boss: null,
        groups: [
            g('husk_crawler', 2, 1.5, 0, 0),
            g('skitterling', 11, 0.4, 3.9, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('spindle_drone', 8, 0.4, 0, 1),
            g('husk_crawler', 3, 0.9, 5.8, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('brood_carrier', 1, 1.8, 0, 2),
            g('skitterling', 6, 0.4, 3, 2)
        ]
    },
    {
        boss: null,
        groups: [
            g('husk_crawler', 3, 1.5, 0, 0),
            g('skitterling', 16, 0.3, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 8, 0.4, 0, 0),
            g('rivet_walker', 2, 0.9, 0, 1),
            g('husk_crawler', 3, 1.5, 0, 2)
        ]
    },
    {
        boss: null,
        groups: [
            g('mender_unit', 1, 0.9, 0, 0),
            g('husk_crawler', 3, 1.5, 3, 0),
            g('skitterling', 16, 0.3, 0, 2)
        ]
    },
    {
        boss: 'mid',
        groups: [
            g('skitterling', 10, 0.4, 0, 1),
            g('skitterling', 10, 0.4, 0, 2),
            g('foundry_colossus', 1, 0, 0, 0),
            g('spindle_drone', 6, 0.4, 3, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('brood_carrier', 1, 1.8, 0, 2),
            g('husk_crawler', 1, 0.9, 0, 0),
            g('brood_carrier', 1, 1.8, 3, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('husk_crawler', 4, 0.9, 0, 1),
            g('rivet_walker', 4, 0.9, 0, 0),
            g('mender_unit', 1, 0.9, 5.7, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 16, 0.3, 0, 0),
            g('skitterling', 16, 0.3, 0, 1),
            g('skitterling', 16, 0.3, 0, 2)
        ]
    },
    {
        boss: null,
        groups: [
            g('anvil_tread', 1, 1.8, 0, 0),
            g('husk_crawler', 2, 0.9, 0, 1),
            g('brood_carrier', 1, 1.8, 0, 2)
        ]
    },
    {
        boss: null,
        groups: [
            g('husk_crawler', 7, 0.9, 0, 2),
            g('mender_unit', 1, 0.9, 8.4, 2),
            g('spindle_drone', 14, 0.4, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('brood_carrier', 1, 1.8, 0, 0),
            g('rivet_walker', 4, 0.9, 0, 1),
            g('skitterling', 16, 0.3, 0, 2)
        ]
    },
    {
        boss: null,
        groups: [
            g('anvil_tread', 1, 1.8, 0, 2),
            g('husk_crawler', 4, 0.9, 0, 0),
            g('mender_unit', 1, 0.9, 5.7, 0),
            g('spindle_drone', 12, 0.4, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('brood_carrier', 1, 1.8, 0, 1),
            g('rivet_walker', 4, 0.9, 0, 2),
            g('skitterling', 24, 0.3, 0, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('anvil_tread', 2, 1.8, 0, 0),
            g('brood_carrier', 1, 1.8, 0, 2),
            g('husk_crawler', 4, 0.9, 0, 1),
            g('mender_unit', 1, 0.9, 5.7, 1)
        ]
    },
    {
        boss: 'final',
        groups: [
            g('skitterling', 12, 0.4, 0, 0),
            g('husk_crawler', 3, 0.9, 0, 1),
            g('choir_mother', 1, 0, 0, 2),
            g('brood_carrier', 1, 1.8, 3, 2),
            g('anvil_tread', 1, 1.8, 7.4, 0),
            g('spindle_drone', 6, 0.4, 4.8, 1)
        ]
    }
];
export const blackwaterSluice = {
    id: 'blackwater-sluice',
    name: 'Blackwater Sluice',
    biome: 'marsh',
    tier: 3,
    briefing: "The refinery's sluice gates are the last dry ground between the hive and the pumping core. Three channels feed the basin, and the brood is coming down all of them.",
    palette: {
        ground: '#242C1E',
        groundAlt: '#3A4426',
        path: '#7A7056',
        buildPad: '#4D5A66',
        decor: '#1A2016',
        accent: '#A6E23A',
        core: '#FF8A3D',
        cliff: '#3C4334',
        keyLight: '#E4EDC4',
        hemiSky: '#8A9876',
        hemiGround: '#12170E',
        void: '#060904'
    },
    cols: 24,
    rows: 16,
    layout,
    tiles: parseLayout(layout),
    paths: [
        [
            [
                0,
                4
            ],
            [
                8,
                4
            ],
            [
                8,
                9
            ],
            [
                20,
                9
            ],
            [
                20,
                3
            ],
            [
                23,
                3
            ]
        ],
        [
            [
                8,
                0
            ],
            [
                8,
                4
            ],
            [
                8,
                9
            ],
            [
                20,
                9
            ],
            [
                20,
                3
            ],
            [
                23,
                3
            ]
        ],
        [
            [
                0,
                13
            ],
            [
                15,
                13
            ],
            [
                15,
                9
            ],
            [
                20,
                9
            ],
            [
                20,
                3
            ],
            [
                23,
                3
            ]
        ]
    ],
    waves: blackwaterSluiceWaves,
    hpGrowth: 1.08,
    startingCash: 750
};
