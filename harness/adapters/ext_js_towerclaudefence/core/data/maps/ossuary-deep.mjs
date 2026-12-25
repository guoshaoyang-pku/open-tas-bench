import { g, parseLayout } from './util.mjs';
const layout = `
xxxx........xxxxxxxx
....................
S#################..
....BB.........BB#xx
....BB.........BB#xx
..#############..#xx
xx#xx...BBBxx.#..#xx
xx#xx...BBBxx.#..#..
xx#...C############S
xx#...xx.........#..
..#...xx..BB...BB#xx
..################xx
xxxxx....xxxxxxxxxxx
xxxxx....xxxxxxxxxxx
`;
const ossuaryDeepWaves = [
    {
        boss: null,
        groups: [
            g('skitterling', 10, 0.4, 0, 0),
            g('husk_crawler', 1, 0.9, 6.6, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 12, 0.4, 0, 0),
            g('spindle_drone', 6, 0.4, 7.4, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('husk_crawler', 3, 0.9, 0, 0),
            g('skitterling', 8, 0.4, 4.8, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 16, 0.3, 0, 0),
            g('spindle_drone', 8, 0.4, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('husk_crawler', 4, 0.9, 0, 0),
            g('spindle_drone', 9, 0.4, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('rivet_walker', 4, 0.9, 0, 0),
            g('skitterling', 14, 0.4, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('brood_carrier', 1, 1.8, 0, 0),
            g('spindle_drone', 8, 0.4, 0, 1),
            g('husk_crawler', 2, 0.9, 3, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('husk_crawler', 4, 0.9, 0, 0),
            g('rivet_walker', 2, 0.9, 0, 1),
            g('skitterling', 12, 0.4, 5.7, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('mender_unit', 1, 0.9, 0, 0),
            g('rivet_walker', 5, 0.9, 3, 0),
            g('spindle_drone', 14, 0.4, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 20, 0.3, 0, 0),
            g('husk_crawler', 3, 0.9, 8.7, 0),
            g('skitterling', 12, 0.4, 0, 1)
        ]
    },
    {
        boss: 'mid',
        groups: [
            g('skitterling', 10, 0.4, 0, 0),
            g('choir_mother', 1, 0, 6.6, 0),
            g('husk_crawler', 3, 0.9, 9.6, 0),
            g('spindle_drone', 10, 0.4, 0, 1),
            g('rivet_walker', 4, 0.9, 6.6, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('brood_carrier', 2, 1.8, 0, 0),
            g('spindle_drone', 14, 0.4, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('anvil_tread', 1, 1.8, 0, 0),
            g('mender_unit', 1, 0.9, 3, 0),
            g('husk_crawler', 3, 0.9, 6, 0),
            g('rivet_walker', 3, 0.9, 0, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('husk_crawler', 8, 0.9, 0, 0),
            g('skitterling', 20, 0.3, 0, 1),
            g('mender_unit', 1, 0.9, 8.7, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('brood_carrier', 2, 1.8, 0, 0),
            g('rivet_walker', 4, 0.9, 0, 1),
            g('spindle_drone', 8, 0.4, 5.7, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('anvil_tread', 2, 1.8, 0, 0),
            g('spindle_drone', 12, 0.4, 0, 1),
            g('rivet_walker', 2, 0.9, 7.4, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('husk_crawler', 6, 0.9, 0, 0),
            g('rivet_walker', 6, 0.9, 0, 1),
            g('mender_unit', 1, 0.9, 7.5, 1),
            g('skitterling', 12, 0.4, 7.5, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('anvil_tread', 1, 1.8, 0, 0),
            g('brood_carrier', 1, 1.8, 3, 0),
            g('spindle_drone', 16, 0.3, 0, 1),
            g('husk_crawler', 4, 0.9, 6, 0)
        ]
    },
    {
        boss: null,
        groups: [
            g('skitterling', 24, 0.3, 0, 0),
            g('skitterling', 24, 0.3, 0, 1),
            g('rivet_walker', 6, 0.9, 9.9, 1),
            g('mender_unit', 1, 0.9, 17.4, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('brood_carrier', 2, 1.8, 0, 0),
            g('anvil_tread', 1, 1.8, 4.8, 0),
            g('rivet_walker', 4, 0.9, 0, 1),
            g('mender_unit', 1, 0.9, 5.7, 1)
        ]
    },
    {
        boss: null,
        groups: [
            g('anvil_tread', 2, 1.8, 0, 0),
            g('mender_unit', 1, 0.9, 4.8, 0),
            g('brood_carrier', 1, 1.8, 7.8, 0),
            g('rivet_walker', 6, 0.9, 0, 1),
            g('spindle_drone', 8, 0.4, 7.5, 1)
        ]
    },
    {
        boss: 'final',
        groups: [
            g('skitterling', 12, 0.4, 0, 0),
            g('choir_mother', 1, 0, 7.4, 0),
            g('foundry_colossus', 1, 0, 15.4, 0),
            g('spindle_drone', 10, 0.4, 7.4, 1),
            g('rivet_walker', 3, 0.9, 14, 1)
        ]
    }
];
export const ossuaryDeep = {
    id: 'ossuary-deep',
    name: 'Ossuary Deep',
    biome: 'crystal',
    tier: 4,
    briefing: 'The hive dug its nest into the bone pits under the old mine. One tunnel winds down to the heart and another breaches straight in from the east. Hold the heart, Commander. There is nowhere left to fall back.',
    palette: {
        ground: '#2B1518',
        groundAlt: '#52202C',
        path: '#74424A',
        buildPad: '#3E5566',
        decor: '#D4C4A8',
        accent: '#E0405A',
        core: '#38E0D0',
        cliff: '#3E2026',
        keyLight: '#FFE0D6',
        hemiSky: '#A87878',
        hemiGround: '#1C0A0D',
        void: '#090304'
    },
    cols: 20,
    rows: 14,
    layout,
    tiles: parseLayout(layout),
    paths: [
        [
            [
                0,
                2
            ],
            [
                17,
                2
            ],
            [
                17,
                11
            ],
            [
                2,
                11
            ],
            [
                2,
                5
            ],
            [
                14,
                5
            ],
            [
                14,
                8
            ],
            [
                6,
                8
            ]
        ],
        [
            [
                19,
                8
            ],
            [
                6,
                8
            ]
        ]
    ],
    waves: ossuaryDeepWaves,
    heavyPaths: [
        0
    ],
    hpGrowth: 1.095,
    startingCash: 750
};
