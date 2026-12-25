import { g, parseLayout } from './util.mjs';
const layout = `
xBBBBBBBBBBBBBBBBBBB.xxx
......................BB
S####################.BB
....................#.BB
xB..xBBBBBBxBBBBBBx.#.BB
BB..................#.BB
BB.##################.BB
BB.#..................BB
BB.#.xBBBBBBxBBBBBx.....
BB.#....................
...##################...
xx..................#...
.BBBBBBBBBBBBBBBBB..#...
....................###C
..xxx.....xxx...x.......
..xxx.....xxx......xx.BB
`;
const dustRidgeWaves = [
    {
        boss: null,
        groups: [
            g('skitterling', 10, 0.4, 0, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 12, 0.4, 0, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 6, 0.4, 0, 0),
            g('husk_crawler', 2, 0.9, 5, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 10, 0.4, 0, 0),
            g('spindle_drone', 6, 0.4, 6.6, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 6, 0.4, 0, 0),
            g('husk_crawler', 3, 0.9, 5, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 6, 0.4, 0, 0),
            g('brood_carrier', 1, 1.8, 5, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 16, 0.4, 0, 0),
            g('husk_crawler', 2, 0.9, 9, 0)
        ]
    },
    {
        boss: 'mid',
        groups: [
            g('skitterling', 10, 0.4, 0, 0),
            g('choir_mother', 1, 0, 6.6, 0),
            g('spindle_drone', 6, 0.4, 9.6, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('husk_crawler', 4, 0.9, 0, 0),
            g('spindle_drone', 8, 0.4, 5.7, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 12, 0.4, 0, 0),
            g('rivet_walker', 3, 0.9, 7.4, 0),
            g('husk_crawler', 1, 0.9, 12.2, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('husk_crawler', 3, 0.9, 0, 0),
            g('brood_carrier', 1, 1.8, 4.8, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 24, 0.3, 0, 0),
            g('spindle_drone', 4, 0.4, 9.9, 0),
            g('rivet_walker', 2, 0.9, 14.1, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('husk_crawler', 6, 1.5, 0, 0),
            g('skitterling', 10, 0.4, 10.5, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('brood_carrier', 2, 1.8, 0, 0),
            g('skitterling', 6, 0.4, 4.8, 0),
            g('husk_crawler', 3, 0.9, 9, 0)
        ]
    },
    {
        boss: 'final',
        groups: [
            g('skitterling', 12, 0.4, 0, 0),
            g('husk_crawler', 3, 0.9, 7.4, 0),
            g('choir_mother', 1, 0, 12.2, 0)
        ]
    }
];
export const dustRidgeOutpost = {
    id: 'dust-ridge-outpost',
    name: 'Dust Ridge Outpost',
    biome: 'badlands',
    tier: 1,
    briefing: 'Commander, the mining outpost on Dust Ridge has gone dark and hostile signatures are crossing the eastern flats. Hold the switchback road until the evacuation shuttles clear the core.',
    palette: {
        ground: '#8A5A2B',
        groundAlt: '#A86E36',
        path: '#C9A56B',
        buildPad: '#5F6B73',
        decor: '#4A3420',
        accent: '#E0B04A',
        core: '#4FC3F7',
        cliff: '#5c4330',
        keyLight: '#ffe2b8',
        hemiSky: '#c9b08a',
        hemiGround: '#3a2a1c',
        void: '#140e09'
    },
    cols: 24,
    rows: 16,
    layout,
    tiles: parseLayout(layout),
    paths: [
        [
            [
                0,
                2
            ],
            [
                20,
                2
            ],
            [
                20,
                6
            ],
            [
                3,
                6
            ],
            [
                3,
                10
            ],
            [
                20,
                10
            ],
            [
                20,
                13
            ],
            [
                23,
                13
            ]
        ]
    ],
    waves: dustRidgeWaves,
    roster: [
        'skitterling',
        'husk_crawler',
        'spindle_drone',
        'brood_carrier',
        'choir_mother',
        'rivet_walker',
        'anvil_tread'
    ],
    hpGrowth: 1.06,
    startingCash: 600
};
