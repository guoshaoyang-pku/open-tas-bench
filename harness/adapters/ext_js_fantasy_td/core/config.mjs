export const SW = 1100;
export const SH = 700;
export const FPS = 60;
export const STEP = 1 / 60;
export const HEADER_H = 50;
export const PANEL_X = 880;
export const PANEL_W = SW - PANEL_X;
export const COLS = 20;
export const ROWS = 15;
export const ISO_HW = 24;
export const ISO_HH = 12;
export const TILE_H = 14;
export const ISO_X0 = 380;
export const ISO_Y0 = 115;
export const PATH_WAYPOINTS = [
    [
        -1,
        7
    ],
    [
        4,
        7
    ],
    [
        4,
        2
    ],
    [
        9,
        2
    ],
    [
        9,
        7
    ],
    [
        11,
        7
    ],
    [
        11,
        12
    ],
    [
        16,
        12
    ],
    [
        16,
        7
    ],
    [
        20,
        7
    ]
];
export const C = {
    black: [
        0,
        0,
        0
    ],
    white: [
        255,
        255,
        255
    ],
    darkBg: [
        18,
        18,
        38
    ],
    panelBg: [
        24,
        24,
        50
    ],
    gold: [
        255,
        215,
        0
    ],
    lives: [
        255,
        80,
        80
    ],
    red: [
        220,
        40,
        40
    ],
    green: [
        40,
        200,
        40
    ],
    orange: [
        255,
        150,
        0
    ],
    cyan: [
        0,
        215,
        215
    ],
    brown: [
        160,
        100,
        40
    ],
    gray: [
        120,
        120,
        120
    ],
    lightGray: [
        190,
        190,
        190
    ],
    goblin: [
        55,
        175,
        55
    ],
    goblinDk: [
        28,
        110,
        28
    ],
    goblinEye: [
        255,
        50,
        50
    ],
    laser: [
        45,
        145,
        115
    ],
    laserDk: [
        22,
        85,
        70
    ],
    flyer: [
        170,
        50,
        200
    ],
    flyerDk: [
        100,
        20,
        130
    ],
    bomber: [
        255,
        80,
        110
    ],
    bomberDk: [
        185,
        25,
        60
    ],
    grassTop: [
        82,
        130,
        38
    ],
    grassLeft: [
        55,
        95,
        22
    ],
    grassRight: [
        45,
        80,
        18
    ],
    pathTop: [
        190,
        155,
        100
    ],
    pathLeft: [
        140,
        110,
        65
    ],
    pathRight: [
        115,
        90,
        50
    ],
    stone: [
        148,
        136,
        118
    ]
};
export const BOMBER_BLAST_RADIUS = 95;
export const TOWER_DEFS = {
    machine_gun: {
        name: "Machine Gun",
        cost: 50,
        fireRate: 0.18,
        damage: 8,
        range: 75,
        color: [
            100,
            120,
            220
        ],
        projColor: [
            180,
            200,
            255
        ],
        projSpeed: 350,
        splash: 0,
        pierce: false,
        key: "1",
        desc: "Fast, weak shots",
        blockH: 18
    },
    elf_archer: {
        name: "Elf Archer",
        cost: 75,
        fireRate: 1.4,
        damage: 50,
        range: 155,
        color: [
            50,
            200,
            80
        ],
        projColor: [
            130,
            255,
            90
        ],
        projSpeed: 420,
        splash: 0,
        pierce: false,
        key: "2",
        desc: "Long-range sniper",
        blockH: 32
    },
    crossbow: {
        name: "Crossbow",
        cost: 60,
        fireRate: 0.9,
        damage: 25,
        range: 105,
        color: [
            185,
            130,
            55
        ],
        projColor: [
            230,
            185,
            80
        ],
        projSpeed: 500,
        splash: 0,
        pierce: true,
        key: "3",
        desc: "Pierces through goblins",
        blockH: 22
    },
    rifleman: {
        name: "Rifleman",
        cost: 55,
        fireRate: 0.65,
        damage: 22,
        range: 97,
        color: [
            80,
            90,
            210
        ],
        projColor: [
            170,
            175,
            255
        ],
        projSpeed: 370,
        splash: 0,
        pierce: false,
        key: "4",
        desc: "Balanced all-rounder",
        blockH: 24
    },
    artillery: {
        name: "Artillery",
        cost: 100,
        fireRate: 2.8,
        damage: 120,
        range: 80,
        color: [
            200,
            55,
            55
        ],
        projColor: [
            255,
            110,
            60
        ],
        projSpeed: 200,
        splash: 73,
        pierce: false,
        key: "5",
        desc: "Slow AoE explosion",
        blockH: 16
    },
    airship: {
        name: "Airship",
        cost: 175,
        fireRate: 0.9,
        damage: 38,
        range: 130,
        color: [
            210,
            175,
            50
        ],
        projColor: [
            255,
            230,
            90
        ],
        projSpeed: 270,
        splash: 0,
        pierce: false,
        key: "6",
        desc: "Flies & shoots all. Explodes on touch!",
        blockH: 0
    }
};
export const TOWER_KEYS = [
    "machine_gun",
    "elf_archer",
    "crossbow",
    "rifleman",
    "artillery",
    "airship"
];
export const STARTING_GOLD = 200;
export const STARTING_LIVES = 20;
export const TOTAL_WAVES = 10;
export const SPAWN_INTERVAL = 1.2;
export const PACE = {
    goblinSpeed: 3,
    spawnInterval: SPAWN_INTERVAL,
    towerRate: 1.4
};
export const BOMBER_EVERY = 6;
export function waveConfig(n) {
    const flyerRatio = Math.min(0.35, Math.max(0, (n - 2) * 0.07));
    const laserRatio = Math.min(0.12, Math.max(0, (n - 3) * 0.025));
    const scale = 1.2 ** (n - 1);
    return {
        count: 5 + n * 3,
        hp: Math.trunc(50 + n * 22),
        speed: Math.trunc(40 + n * 3),
        reward: 5 + n,
        flyerRatio,
        laserRatio,
        flyerSpeedMult: 1.3 * scale,
        walkerSpeedMult: scale,
        walkerJumpMult: scale
    };
}
export function waveNews(n) {
    if (n === 1) return "Pink goblins blow up a tower next to them when they fall!";
    if (n === 3) return "Flying goblins from now on!";
    if (n === 4) return "Laser goblins can zap your towers!";
    return null;
}
