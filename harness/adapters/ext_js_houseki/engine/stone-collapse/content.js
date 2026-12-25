import { contentData } from "./content.data.js";
import { createChallenge } from "./engine.js";
function deepFreeze(value) {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const child of Object.values(value))
            deepFreeze(child);
    }
    return value;
}
/** The frozen native campaign manifest with its ordering, revisions, checksum and measured levels.
 *
 * @example
 * ```ts
 * import { campaignManifest } from "@johnmorrisdotca/houseki/stone-collapse";
 *
 * console.log(campaignManifest.count);
 * ```
 */
export const campaignManifest = deepFreeze(contentData.campaign);
/** The frozen ordered native levels; array indices start at zero and display numbers start at one.
 *
 * @example
 * ```ts
 * import { levelManifest } from "@johnmorrisdotca/houseki/stone-collapse";
 *
 * console.log(levelManifest.length);
 * ```
 */
export const levelManifest = campaignManifest.levels;
/** The frozen native bilingual lessons and their authored teaching steps.
 *
 * @example
 * ```ts
 * import { tutorialManifest } from "@johnmorrisdotca/houseki/stone-collapse";
 *
 * console.log(tutorialManifest.length);
 * ```
 */
export const tutorialManifest = deepFreeze(contentData.tutorials);
/** Find a challenge by its persistent content ID or current one-based display number.
 *
 * @param id - A stable content id, or the one-based display number when numbers are accepted.
 * @returns Find a challenge by its persistent content ID or current one-based display number. Returns undefined when the id or display number is absent.
 * @example
 * ```ts
 * import { getLevel } from "@johnmorrisdotca/houseki/stone-collapse";
 *
 * console.log(getLevel(1)?.id);
 * ```
 */
export function getLevel(id) {
    if (typeof id === "number")
        return Number.isInteger(id) ? levelManifest.find((level) => level.number === id) : undefined;
    return levelManifest.find((level) => level.id === id);
}
/** Construct a fresh engine-validated challenge from a content ID or display number.
 *
 * @param id - A stable content id, or the one-based display number when numbers are accepted.
 * @returns Construct a fresh engine-validated challenge from a content ID or display number.
 * @example
 * ```ts
 * import { createLevel } from "@johnmorrisdotca/houseki/stone-collapse";
 *
 * console.log(createLevel(1).phase);
 * ```
 */
export function createLevel(id) {
    const level = getLevel(id);
    if (!level)
        throw new RangeError(`Unknown Stone Collapse level: ${String(id)}`);
    return createChallenge({
        id: level.id,
        seed: level.seed,
        width: level.width,
        height: level.height,
        colourCount: level.colourCount,
        ...(level.mask ? { mask: level.mask } : {}),
        initialBoard: level.board,
        goal: level.goal,
        moveLimit: level.moveLimit,
        witness: level.witness,
    });
}
/** Find a persistent interactive lesson by its stable ID.
 *
 * @param id - A stable content id, or the one-based display number when numbers are accepted.
 * @returns Find a persistent interactive lesson by its stable ID. Returns undefined when the id or display number is absent.
 * @example
 * ```ts
 * import { getTutorial, tutorialManifest } from "@johnmorrisdotca/houseki/stone-collapse";
 *
 * console.log(getTutorial(tutorialManifest[0].id)?.id);
 * ```
 */
export function getTutorial(id) {
    return tutorialManifest.find((tutorial) => tutorial.id === id);
}
