import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const upstreamRoot = resolve(__dirname, "../mbutler__pirate-cup");
const outDir = resolve(__dirname, "core");
mkdirSync(outDir, { recursive: true });

const require = createRequire(resolve(upstreamRoot, "package.json"));
const esbuild = require("esbuild");

const entryContents = `
export {
    createGameConfig,
    DEFAULT_SHIP_COLORS,
    DEFAULT_STARTING_POSITIONS,
    createInitialState,
    createShipState,
    allInputsSubmitted,
    computeMovementOrder,
    createRng,
    reduce,
    defaultTrack,
    TrackGraph,
    MOVE,
    WALL,
    CORNERING_DECK,
    FLOGGING_DECK,
    WALL_COLLISION_DECK,
    resolveRamming,
    maxSpeedFromRowers,
    hullPoints,
    applyHullDamage,
    applyMastDamage,
} from "./src/core/index.ts";
export { raceScore, raceStandings, checkpointAfterMove, FINISH_LINE } from "./src/core/rules/race.ts";
export { chooseComputerAction, evaluateRam, resolveStyle, styleInContext } from "./src/core/ai/Captain.ts";
export { PERSONALITIES, PERSONALITY_LABELS, STYLES, assignPersonalities } from "./src/core/ai/Personality.ts";
export { playerIds, runComputerRace } from "./src/core/ai/simulate.ts";
export { boardingTargets } from "./src/core/rules/combat.ts";
export { crewDestinations, hijackTargets } from "./src/core/rules/crew.ts";
export { hijackChance } from "./src/core/rules/crewSkill.ts";
export { inferRamHitSideFromApproach, resolveFrontHitBounce } from "./src/core/rules/ramming.ts";
export { isInFrenzy } from "./src/core/rules/frenzy.ts";
`;

const result = await esbuild.build({
    stdin: {
        contents: entryContents,
        resolveDir: upstreamRoot,
        sourcefile: "pirate_cup_entry.ts",
        loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    target: ["node22"],
    outfile: resolve(outDir, "pirate_cup_core.mjs"),
    logLevel: "info",
    legalComments: "inline",
});

console.log("Built core/pirate_cup_core.mjs successfully.");
