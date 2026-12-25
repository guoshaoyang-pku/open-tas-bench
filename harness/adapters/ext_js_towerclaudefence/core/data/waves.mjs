import { ENEMIES } from './enemies.mjs';
export const CUSTOM_WAVES_MIN = 10;
export const CUSTOM_WAVES_MAX = 50;
export const HEAVY_ONLY_FROM = 41;
export const CUSTOM_GROWTH_TAIL = 0.5;
export const FINALE_BOSS_SPACING = 8;
export function hpExponent(waveIndex, authoredCount) {
    const last = authoredCount - 1;
    return waveIndex <= last ? waveIndex : last + (waveIndex - last) * CUSTOM_GROWTH_TAIL;
}
export function clampWaveCount(count) {
    if (Number.isNaN(count)) throw new RangeError('waveCount is NaN');
    return Math.min(CUSTOM_WAVES_MAX, Math.max(CUSTOM_WAVES_MIN, Math.round(count)));
}
const MILESTONE = 10;
const CLEARANCE = 2;
const ESCORT_SHARE = 0.5;
const GROUP_GAP = 3;
const SHAPES = [
    [
        [
            'light',
            0.6
        ],
        [
            'medium',
            0.4
        ]
    ],
    [
        [
            'medium',
            0.7
        ],
        [
            'light',
            0.3
        ]
    ],
    [
        [
            'heavy',
            0.5
        ],
        [
            'medium',
            0.3
        ],
        [
            'light',
            0.2
        ]
    ],
    [
        [
            'heavy',
            0.6
        ],
        [
            'medium',
            0.4
        ]
    ]
];
const HEAVY_SHAPE = [
    [
        'heavy',
        0.6
    ],
    [
        'heavy',
        0.4
    ]
];
const FALLBACK = {
    heavy: 'medium',
    medium: 'light',
    light: 'medium',
    boss: null
};
const clsOf = (id)=>{
    const d = ENEMIES[id];
    return d.isBoss ? 'boss' : d.size;
};
const pool = (id)=>{
    const d = ENEMIES[id];
    const a = d.ability;
    return d.hp + d.shield + (a?.kind === 'broodBurst' ? a.count * pool(a.spawn) : 0);
};
const interval = (id, count)=>({
        light: count >= 16 ? 0.3 : 0.4,
        medium: 0.9,
        heavy: 1.8,
        boss: 0
    })[clsOf(id)];
const round1 = (x)=>Math.round(x * 10) / 10;
function timed(specs, start = 0) {
    const free = new Map();
    return specs.map(({ id, count, path })=>{
        const delay = round1(free.get(path) ?? start);
        const iv = interval(id, count);
        free.set(path, delay + (count - 1) * iv + GROUP_GAP);
        return {
            enemyId: id,
            count,
            interval: iv,
            delay,
            pathIndex: path
        };
    });
}
function rosterOf(map) {
    return map.roster ?? [
        ...new Set(map.waves.flatMap((w)=>w.groups.map((g)=>g.enemyId)))
    ];
}
function generator(map) {
    const roster = rosterOf(map);
    const byCls = (c)=>roster.filter((id)=>clsOf(id) === c);
    const classes = {
        light: byCls('light'),
        medium: byCls('medium'),
        heavy: byCls('heavy'),
        boss: byCls('boss')
    };
    const bosses = classes.boss;
    if (bosses.length === 0) throw new Error(`buildWaves: ${map.id} roster has no boss`);
    const allPaths = map.paths.map((_, i)=>i);
    const heavyPaths = map.heavyPaths ?? allPaths;
    const w1 = map.waves[0].groups.reduce((a, g)=>a + g.count * pool(g.enemyId), 0);
    const budget = (w)=>w1 * (1 + 0.25 * (w - 1));
    const idsFor = (c)=>{
        let cur = c;
        for(let i = 0; cur && i < 3; i++, cur = FALLBACK[cur])if (classes[cur].length) return classes[cur];
        throw new Error(`buildWaves: ${map.id} roster has no ${c} fallback`);
    };
    const pathFor = (id, w, k)=>{
        const allowed = clsOf(id) === 'light' ? allPaths : heavyPaths;
        return allowed[(w + k) % allowed.length];
    };
    const shape = (w, fraction)=>(w >= HEAVY_ONLY_FROM ? HEAVY_SHAPE : SHAPES[w % 4]).map(([c, share], k)=>{
            const ids = idsFor(c);
            const id = ids[(w + k) % ids.length];
            return {
                id,
                count: Math.max(1, Math.round(share * fraction * budget(w) / pool(id))),
                path: pathFor(id, w, k)
            };
        });
    const wave = (w, n)=>{
        const bossWave = w <= n - 1 - CLEARANCE && (w >= HEAVY_ONLY_FROM ? w % 2 === 0 : w >= 2 * MILESTONE && w % MILESTONE === 0);
        if (!bossWave) return {
            boss: null,
            groups: timed(shape(w, 1))
        };
        const boss = bosses[Math.floor(w / 2) % bosses.length];
        return {
            boss: 'final',
            groups: timed([
                {
                    id: boss,
                    count: 1,
                    path: pathFor(boss, w, 0)
                },
                ...shape(w, ESCORT_SHARE)
            ])
        };
    };
    const finale = (n)=>{
        const k = n < HEAVY_ONLY_FROM ? bosses.length : n < CUSTOM_WAVES_MAX ? 2 : 3;
        const bySpeed = (a, b)=>ENEMIES[b].speed - ENEMIES[a].speed;
        const fastest = [
            ...bosses
        ].sort(bySpeed);
        const ids = Array.from({
            length: k
        }, (_, i)=>fastest[i % fastest.length]).sort(bySpeed);
        const bossGroups = ids.map((enemyId, i)=>({
                enemyId,
                count: 1,
                interval: 0,
                delay: i * FINALE_BOSS_SPACING,
                pathIndex: heavyPaths[i % heavyPaths.length]
            }));
        return {
            boss: 'final',
            groups: [
                ...bossGroups,
                ...timed(shape(n, ESCORT_SHARE), (k - 1) * FINALE_BOSS_SPACING + GROUP_GAP)
            ]
        };
    };
    return {
        wave,
        finale
    };
}
export function buildWaves(map, count) {
    if (count === undefined) return map.waves;
    const n = clampWaveCount(count);
    const authored = map.waves;
    const l = authored.length;
    if (n === l) return authored;
    const mid = authored.findIndex((w)=>w.boss === 'mid');
    if (n < l) {
        if (n <= mid + 1 + CLEARANCE) return [
            ...authored.filter((w)=>!w.boss).slice(0, n - 1),
            authored[mid]
        ];
        return [
            ...authored.slice(0, n - 1),
            authored[l - 1]
        ];
    }
    const gen = generator(map);
    const out = authored.slice(0, l - 1);
    for(let w = l; w < n; w++)out.push(w === l && l <= n - 1 - CLEARANCE ? authored[l - 1] : gen.wave(w, n));
    out.push(gen.finale(n));
    return out;
}
