import { buildGreyboxDoc } from "./core/engine/greybox.mjs";
import {
  FORMAT_VERSION,
  MARKER_GOAL,
  MARKER_START,
  MIN_READER_VERSION,
  makeCell,
} from "./core/format/level.mjs";

const GROUND = 1;
const HARD = 2;
const BRICK = 3;
const ICE = 4;
const SEMISOLID = 5;
const SLOPE_R = 6;
const SLOPE_L = 7;
const SPIKE = 8;
const PIPE = 9;

function makeGridBuilder(w, h) {
  const tiles = new Array(w * h).fill(0);
  const objects = [];
  let nextObjId = 1;

  const set = (tx, ty, part) => {
    if (tx < 0 || tx >= w || ty < 0 || ty >= h) return;
    tiles[ty * w + tx] = makeCell(part);
  };
  const fill = (tx0, ty0, tx1, ty1, part) => {
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) set(tx, ty, part);
    }
  };
  const clear = (tx0, ty0, tx1, ty1) => {
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (tx >= 0 && tx < w && ty >= 0 && ty < h) tiles[ty * w + tx] = 0;
      }
    }
  };
  const obj = (part, tx, ty) => {
    objects.push({ id: nextObjId++, part, tx, ty });
  };
  return { w, h, tiles, objects, set, fill, clear, obj };
}

export function buildGauntletEntitiesDoc() {
  const w = 96;
  const h = 27;
  const floorTop = 22;
  const g = makeGridBuilder(w, h);

  g.fill(0, floorTop, w - 1, h - 1, GROUND);
  g.fill(0, floorTop - 8, 0, floorTop - 1, GROUND);
  g.fill(w - 1, floorTop - 8, w - 1, floorTop - 1, GROUND);

  // Start + Power gem + first coin arc
  g.obj(MARKER_START, 3, floorTop - 2);
  g.obj("growCap", 9, floorTop - 1);
  g.obj("coin", 12, floorTop - 3);
  g.obj("coin", 13, floorTop - 3);
  g.obj("coin", 14, floorTop - 3);

  // Pit 1 + walker patrol before pit
  g.obj("walker", 19, floorTop - 1);
  g.clear(22, floorTop, 25, h - 1);
  g.obj("coin", 23, floorTop - 3);
  g.obj("coin", 24, floorTop - 3);

  // Spike garden with elevated semisolid bypass
  g.fill(31, floorTop - 1, 34, floorTop - 1, SPIKE);
  g.fill(29, floorTop - 4, 36, floorTop - 4, SEMISOLID);
  g.obj("coin", 32, floorTop - 5);
  g.obj("coin", 33, floorTop - 5);

  // Double walker + shellWalker stomp chain zone
  g.obj("walker", 43, floorTop - 1);
  g.obj("walker", 47, floorTop - 1);
  g.obj("shellWalker", 52, floorTop - 1);

  // Gap 2 (5 tiles) requiring running jump
  g.clear(57, floorTop, 61, h - 1);
  g.fill(62, floorTop - 2, 65, floorTop - 1, HARD);

  // Brick/semisolid staircase over spikes
  g.fill(66, floorTop - 1, 74, floorTop - 1, SPIKE);
  g.fill(68, floorTop - 4, 72, floorTop - 4, SEMISOLID);
  g.fill(75, floorTop - 3, 77, floorTop - 1, BRICK);

  // Final gap + goal
  g.clear(81, floorTop, 84, h - 1);
  g.obj("walker", 88, floorTop - 1);
  g.obj(MARKER_GOAL, 92, floorTop - 1);

  return {
    format: FORMAT_VERSION,
    minReader: MIN_READER_VERSION,
    id: "gauntlet-entities",
    title: "Entity gauntlet (stomps, spikes, semisolids)",
    timeLimit: 0,
    areas: [{ w, h, tiles: g.tiles, objects: g.objects }],
  };
}

export function buildSlopeIcePipesDoc() {
  const w = 96;
  const h = 27;
  const floorTop = 22;
  const g = makeGridBuilder(w, h);

  g.fill(0, floorTop, w - 1, h - 1, GROUND);
  g.fill(0, floorTop - 9, 0, floorTop - 1, GROUND);
  g.fill(w - 1, floorTop - 9, w - 1, floorTop - 1, GROUND);

  g.obj(MARKER_START, 3, floorTop - 2);

  // Steep slope climb up and down into ice stretch
  for (let i = 0; i < 4; i++) {
    const tx = 10 + i;
    const ty = floorTop - 1 - i;
    g.set(tx, ty, SLOPE_R);
    g.fill(tx, ty + 1, tx, h - 1, GROUND);
  }
  g.fill(14, floorTop - 4, 18, h - 1, GROUND);
  for (let i = 0; i < 4; i++) {
    const tx = 19 + i;
    const ty = floorTop - 4 + i;
    g.set(tx, ty, SLOPE_L);
    g.fill(tx, ty + 1, tx, h - 1, GROUND);
  }

  // Ice floor with gap and overhead spike wall shortcut
  g.fill(23, floorTop, 39, floorTop, ICE);
  g.clear(30, floorTop, 33, h - 1);
  g.obj("coin", 31, floorTop - 3);
  g.obj("coin", 32, floorTop - 3);

  // Paired blue warp pipe shortcut:
  // Entrance mouth at tx=42 (on top of PIPE tile) -> exits at tx=72!
  // Surface route between 43..71 has spikes, gaps, and a tall wall.
  g.set(42, floorTop - 1, PIPE);
  g.obj("pipeBlue", 42, floorTop - 2);

  // Obstacle course for non-pipe route
  g.fill(46, floorTop - 1, 49, floorTop - 1, SPIKE);
  g.fill(52, floorTop - 5, 55, floorTop - 1, HARD);
  g.fill(57, floorTop - 1, 61, floorTop - 1, SPIKE);
  g.fill(56, floorTop - 4, 62, floorTop - 4, SEMISOLID);
  g.clear(64, floorTop, 68, h - 1);

  // Exit pipe at tx=72
  g.set(72, floorTop - 1, PIPE);
  g.obj("pipeBlue", 72, floorTop - 2);

  // Final ice sprint over spikes to goal
  g.fill(75, floorTop, 88, floorTop, ICE);
  g.fill(81, floorTop - 1, 82, floorTop - 1, SPIKE);
  g.obj("walker", 86, floorTop - 1);
  g.obj(MARKER_GOAL, 92, floorTop - 1);

  return {
    format: FORMAT_VERSION,
    minReader: MIN_READER_VERSION,
    id: "slope-ice-pipes",
    title: "Slopes, ice momentum, and blue warp pipe shortcut",
    timeLimit: 0,
    areas: [{ w, h, tiles: g.tiles, objects: g.objects }],
  };
}

export const LEVELS = {
  builtin_greybox: {
    id: "builtin_greybox",
    upstream_source: "src/engine/greybox.ts:buildGreyboxDoc",
    buildDoc: buildGreyboxDoc,
    description: "Upstream physics test room (120x27): steps, gaps 3/4/5, steep/gentle slopes, low lid, semisolids, spikes, ice.",
  },
  gauntlet_entities: {
    id: "gauntlet_entities",
    upstream_source: "adapter LevelDoc (standard engine format)",
    buildDoc: buildGauntletEntitiesDoc,
    description: "Entity gauntlet (96x27): power gem, coins, walkers, shellWalker, spikes, gaps, semisolids.",
  },
  slope_ice_pipes: {
    id: "slope_ice_pipes",
    upstream_source: "adapter LevelDoc (standard engine format)",
    buildDoc: buildSlopeIcePipesDoc,
    description: "Slopes, ice, and paired blue warp pipe shortcut (96x27).",
  },
};

export function getLevelDoc(levelId) {
  const entry = LEVELS[levelId];
  if (!entry) throw new Error(`Unknown levelId: ${levelId}`);
  return entry.buildDoc();
}
