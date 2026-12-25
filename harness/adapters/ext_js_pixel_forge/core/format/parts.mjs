import { TileFlags, combine } from "../engine/core/flags.mjs";
import { Shape } from "../engine/collision/tileShapes.mjs";
const SOLID = combine(TileFlags.SOLID, TileFlags.SCROLL_STOP);
const tile = (id, key, label, category, shape, flags, color, topColor)=>({
        id,
        key,
        label,
        category,
        plane: "tile",
        shape,
        flags,
        color,
        topColor
    });
const object = (id, key, label, category, color)=>({
        id,
        key,
        label,
        category,
        plane: "object",
        shape: Shape.EMPTY,
        flags: TileFlags.NONE,
        color
    });
export const PARTS = [
    tile(1, "ground", "Ground", "terrain", Shape.FULL, SOLID, "#6b7f4a", "#8fae5f"),
    {
        ...tile(2, "hardBlock", "Hard block", "terrain", Shape.FULL, SOLID, "#7a6a58", "#9c8a74"),
        short: "Hard"
    },
    tile(3, "brickBlock", "Brick", "terrain", Shape.FULL, combine(TileFlags.SOLID, TileFlags.BREAKABLE, TileFlags.SCROLL_STOP), "#a4643a", "#c07a48"),
    tile(4, "iceBlock", "Ice", "terrain", Shape.FULL, combine(TileFlags.SOLID, TileFlags.ICE), "#7fc7e8", "#a9dcf2"),
    tile(5, "semisolid", "Platform", "terrain", Shape.EMPTY, TileFlags.ONE_WAY, "#c08a4a"),
    tile(6, "slopeUpRight", "Slope /", "terrain", Shape.SLOPE_STEEP_R, SOLID, "#7d9455"),
    tile(7, "slopeUpLeft", "Slope \\", "terrain", Shape.SLOPE_STEEP_L, SOLID, "#7d9455"),
    tile(8, "spike", "Spikes", "hazard", Shape.FULL, combine(TileFlags.SOLID, TileFlags.HAZARD), "#8a8f9a", "#c9ced8"),
    tile(9, "pipe", "Pipe", "terrain", Shape.FULL, SOLID, "#2a9450", "#4fd47a"),
    object(100, "coin", "Coin", "item", "#ffd166"),
    {
        ...object(101, "growCap", "Power gem", "item", "#e05c4a"),
        short: "Gem"
    },
    {
        ...object(102, "oneUp", "Extra life", "item", "#4fa35c"),
        short: "Life"
    },
    object(110, "walker", "Walker", "enemy", "#b1653a"),
    {
        ...object(111, "shellWalker", "Shell walker", "enemy", "#4fa35c"),
        short: "Shell"
    },
    object(120, "pipeBlue", "Blue warp", "marker", "#4aa8ff"),
    object(121, "pipeOrange", "Orange warp", "marker", "#ff9e3d"),
    object(122, "pipePink", "Pink warp", "marker", "#ff7ad9"),
    object(123, "pipeWhite", "White warp", "marker", "#e8eef8")
];
export const PIPE_MOUTH_IDS = [
    120,
    121,
    122,
    123
];
export function isPipeMouth(id) {
    return PIPE_MOUTH_IDS.includes(id);
}
export const PART_EMPTY = 0;
const BY_ID = new Map(PARTS.map((p)=>[
        p.id,
        p
    ]));
const BY_KEY = new Map(PARTS.map((p)=>[
        p.key,
        p
    ]));
export function partById(id) {
    return BY_ID.get(id);
}
export function partByKey(key) {
    return BY_KEY.get(key);
}
export function palettableParts() {
    return PARTS.filter((p)=>!p.retired);
}
export function tileParts() {
    return palettableParts().filter((p)=>p.plane === "tile");
}
export function objectParts() {
    return palettableParts().filter((p)=>p.plane === "object");
}
