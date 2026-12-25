import fs from "node:fs";
import path from "node:path";
import { stripTypeScriptTypes } from "node:module";

const SRC = "/tmp/open-tas-ext-batch23/src/BenjaminWFox__unicorn-drift-js13kgames-2026/src";
const OUT = "/tmp/open-tas-ext-batch23/unicorn_work/core";
fs.mkdirSync(OUT, { recursive: true });

function stripFile(rel) {
  const raw = fs.readFileSync(path.join(SRC, rel), "utf8");
  return stripTypeScriptTypes(raw, { mode: "strip" });
}

// 1. constants.mjs (exact upstream stripped)
fs.writeFileSync(path.join(OUT, "constants.mjs"), stripFile("constants.ts"));

// 2. input.mjs (headless deterministic stub)
fs.writeFileSync(path.join(OUT, "input.mjs"), `
const down = new Set();
const pressed = new Set();
let prevSpace = false;

export function setInputFromAction(action) {
  down.clear();
  pressed.clear();
  if (action.includes("W")) down.add("KeyW");
  if (action.includes("S")) down.add("KeyS");
  if (action.includes("L")) down.add("KeyA");
  if (action.includes("R")) down.add("KeyD");
  const hasD = action.includes("D");
  if (hasD) {
    down.add("Space");
    if (!prevSpace) pressed.add("Space");
  }
  prevSpace = hasD;
}

export function resetInput() {
  down.clear();
  pressed.clear();
  prevSpace = false;
}

export function getPrevSpace() {
  return prevSpace;
}

export function setPrevSpace(v) {
  prevSpace = !!v;
}

export function held(code) {
  return down.has(code);
}

export function wasPressed(code) {
  return pressed.has(code);
}
`);

// 3. sparks.mjs (deterministic no-op stub — removes Math.random visual particles)
fs.writeFileSync(path.join(OUT, "sparks.mjs"), `
export function burstPad() {}
export function burstSparks() {}
export function clearSparks() {}
export function emitFlames() {}
export function updateSparks() {}
`);

// 4. path.mjs (exact upstream stripped, import rewritten + export loops)
let pathCode = stripFile("path.ts");
pathCode = pathCode.replace(/from ['"]\.\/constants['"]/g, "from './constants.mjs'");
pathCode = pathCode.replace("const loops", "export const loops");
fs.writeFileSync(path.join(OUT, "path.mjs"), pathCode);

// 5. road.mjs (pure boost-pad collision extracted verbatim from upstream road.ts)
const roadRaw = fs.readFileSync(path.join(SRC, "road.ts"), "utf8");
const m = roadRaw.match(/export function onBoostPad[\s\S]*?\n\}/);
if (!m) throw new Error("Failed to extract onBoostPad from road.ts");
const onBoostPadStripped = stripTypeScriptTypes(m[0], { mode: "strip" });
fs.writeFileSync(path.join(OUT, "road.mjs"), `
import { PAD_HALF, PAD_LEN } from './constants.mjs';
import { pads, wrapS } from './path.mjs';

${onBoostPadStripped}
`);

// 6. player.mjs (exact upstream stripped, imports rewritten + snapshot/restore hooks)
let playerCode = stripFile("player.ts");
playerCode = playerCode
  .replace(/from ['"]\.\/constants['"]/g, "from './constants.mjs'")
  .replace(/from ['"]\.\/input['"]/g, "from './input.mjs'")
  .replace(/from ['"]\.\/path['"]/g, "from './path.mjs'")
  .replace(/from ['"]\.\/road['"]/g, "from './road.mjs'")
  .replace(/from ['"]\.\/sparks['"]/g, "from './sparks.mjs'");

playerCode += `
export function getExitBoost() { return exitBoost; }
export function getPadBoost() { return padBoost; }
export function getSlideAge() { return slideAge; }
export function getPadAt() { return padAt; }
export function getCling() { return cling; }

export function snapshotPlayer() {
  return {
    s, x, heading, travel, slip, speed, hop, hopV, slide, slideCharge,
    slideAge, exitBoost, padBoost, padAt, cling, fallSteep, glued,
    falling, fallY, countdown, raceTime, dist, finished, lastTime,
    wheel, boosting,
    fallPos: [fallPos[0], fallPos[1], fallPos[2]],
    fallVel: [fallVel[0], fallVel[1], fallVel[2]],
  };
}

export function restorePlayer(st) {
  s = st.s; x = st.x; heading = st.heading; travel = st.travel;
  slip = st.slip; speed = st.speed; hop = st.hop; hopV = st.hopV;
  slide = st.slide; slideCharge = st.slideCharge; slideAge = st.slideAge;
  exitBoost = st.exitBoost; padBoost = st.padBoost; padAt = st.padAt;
  cling = st.cling; fallSteep = st.fallSteep; glued = st.glued;
  falling = st.falling; fallY = st.fallY; countdown = st.countdown;
  raceTime = st.raceTime; dist = st.dist; finished = st.finished;
  lastTime = st.lastTime; wheel = st.wheel; boosting = st.boosting;
  fallPos[0] = st.fallPos[0]; fallPos[1] = st.fallPos[1]; fallPos[2] = st.fallPos[2];
  fallVel[0] = st.fallVel[0]; fallVel[1] = st.fallVel[1]; fallVel[2] = st.fallVel[2];
  syncPose();
}
`;
fs.writeFileSync(path.join(OUT, "player.mjs"), playerCode);
console.log("Built headless core in", OUT);
