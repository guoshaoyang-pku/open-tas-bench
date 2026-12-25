import { FORMAT_VERSION, MARKER_GOAL, MARKER_START, MIN_READER_VERSION, makeCell } from "../format/level.mjs";
const GROUND = 1;
const BRICK = 3;
const ICE = 4;
const SEMISOLID = 5;
const SLOPE_R = 6;
const SLOPE_L = 7;
const SPIKE = 8;
export const GREYBOX_W = 120;
export const GREYBOX_H = 27;
export const GREYBOX_MARKERS = [
    {
        tx: 2,
        text: "run + skid"
    },
    {
        tx: 18,
        text: "steps 1-3"
    },
    {
        tx: 30,
        text: "gaps 3/4/5"
    },
    {
        tx: 58,
        text: "steep slopes"
    },
    {
        tx: 73,
        text: "gentle climb"
    },
    {
        tx: 85,
        text: "low overhang"
    },
    {
        tx: 94,
        text: "platforms"
    },
    {
        tx: 104,
        text: "ice"
    }
];
export function buildGreyboxDoc() {
    const w = GREYBOX_W;
    const h = GREYBOX_H;
    const tiles = new Array(w * h).fill(0);
    const floorTop = 22;
    const set = (tx, ty, part)=>{
        if (tx < 0 || tx >= w || ty < 0 || ty >= h) return;
        tiles[ty * w + tx] = makeCell(part);
    };
    const fill = (tx0, ty0, tx1, ty1, part)=>{
        for(let ty = ty0; ty <= ty1; ty++)for(let tx = tx0; tx <= tx1; tx++)set(tx, ty, part);
    };
    const clear = (tx0, ty0, tx1, ty1)=>{
        for(let ty = ty0; ty <= ty1; ty++){
            for(let tx = tx0; tx <= tx1; tx++){
                if (tx >= 0 && tx < w && ty >= 0 && ty < h) tiles[ty * w + tx] = 0;
            }
        }
    };
    fill(0, floorTop, w - 1, h - 1, GROUND);
    fill(0, floorTop - 6, 0, floorTop - 1, GROUND);
    fill(18, floorTop - 1, 19, floorTop - 1, GROUND);
    fill(21, floorTop - 2, 22, floorTop - 1, GROUND);
    fill(24, floorTop - 3, 25, floorTop - 1, GROUND);
    clear(30, floorTop, 32, h - 1);
    clear(38, floorTop, 41, h - 1);
    clear(47, floorTop, 51, h - 1);
    for(let i = 0; i < 4; i++){
        const tx = 58 + i;
        const ty = floorTop - 1 - i;
        set(tx, ty, SLOPE_R);
        fill(tx, ty + 1, tx, h - 1, GROUND);
    }
    fill(62, floorTop - 4, 65, h - 1, GROUND);
    for(let i = 0; i < 4; i++){
        const tx = 66 + i;
        const ty = floorTop - 4 + i;
        set(tx, ty, SLOPE_L);
        fill(tx, ty + 1, tx, h - 1, GROUND);
    }
    for(let i = 0; i < 3; i++){
        const tx = 73 + i * 2;
        const ty = floorTop - 1 - i;
        set(tx, ty, SLOPE_R);
        fill(tx, ty + 1, tx, h - 1, GROUND);
        fill(tx + 1, ty, tx + 1, h - 1, GROUND);
    }
    fill(79, floorTop - 3, 82, h - 1, GROUND);
    set(86, floorTop - 1, SLOPE_R);
    fill(86, floorTop, 86, h - 1, GROUND);
    set(87, floorTop - 2, SLOPE_R);
    fill(87, floorTop - 1, 87, h - 1, GROUND);
    fill(85, floorTop - 3, 90, floorTop - 3, BRICK);
    fill(94, floorTop - 4, 99, floorTop - 4, SEMISOLID);
    fill(96, floorTop - 8, 101, floorTop - 8, SEMISOLID);
    fill(102, floorTop - 1, 103, floorTop - 1, SPIKE);
    fill(104, floorTop, 114, floorTop, ICE);
    fill(w - 1, floorTop - 8, w - 1, floorTop - 1, GROUND);
    return {
        format: FORMAT_VERSION,
        minReader: MIN_READER_VERSION,
        id: "builtin-greybox",
        title: "Physics test room",
        timeLimit: 0,
        areas: [
            {
                w,
                h,
                tiles,
                objects: [
                    {
                        id: 1,
                        part: MARKER_START,
                        tx: 3,
                        ty: floorTop - 2
                    },
                    {
                        id: 2,
                        part: MARKER_GOAL,
                        tx: 117,
                        ty: floorTop - 1
                    }
                ]
            }
        ]
    };
}
