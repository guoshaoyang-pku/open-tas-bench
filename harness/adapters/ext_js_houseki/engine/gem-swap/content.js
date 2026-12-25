import { gemSwapCampaignRows, gemSwapLessonRows } from "./content.data.js";
function freezeContent(value) {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const item of Object.values(value))
            freezeContent(item);
    }
    return value;
}
/** The stored Gem Swap campaign generation revision.
 *
 * @example
 * ```ts
 * import { GENERATION_REVISION } from "@johnmorrisdotca/houseki/gem-swap";
 *
 * console.log(GENERATION_REVISION);
 * ```
 */
export const GENERATION_REVISION = "gem-swap-campaign-1.3.0";
/** The measurement/normalization revision used to grade Gem Swap challenges.
 *
 * @example
 * ```ts
 * import { GRADING_VERSION } from "@johnmorrisdotca/houseki/gem-swap";
 *
 * console.log(GRADING_VERSION);
 * ```
 */
export const GRADING_VERSION = "swap-choice-forgiveness-1";
/** The fixed number of seeded playout samples used in the stored Gem Swap grading.
 *
 * @example
 * ```ts
 * import { SAMPLE_BUDGET } from "@johnmorrisdotca/houseki/gem-swap";
 *
 * console.log(SAMPLE_BUDGET);
 * ```
 */
export const SAMPLE_BUDGET = 24;
/** The bounded Gem Swap metric weights used in the recorded grading formula.
 *
 * @example
 * ```ts
 * import { GRADING_WEIGHTS } from "@johnmorrisdotca/houseki/gem-swap";
 *
 * console.log(Object.keys(GRADING_WEIGHTS));
 * ```
 */
export const GRADING_WEIGHTS = freezeContent({
    seededPlayoutDifficulty: 30,
    choiceDifficulty: 18,
    objectiveCoordination: 12,
    chainDepth: 10,
    witnessLength: 25,
    specialCombination: 5,
});
/** The stored Gem Swap campaign content fingerprint.
 *
 * @example
 * ```ts
 * import { CAMPAIGN_CHECKSUM } from "@johnmorrisdotca/houseki/gem-swap";
 *
 * console.log(CAMPAIGN_CHECKSUM);
 * ```
 */
export const CAMPAIGN_CHECKSUM = "eb7c54a583db428d596b8fbdab0d63a9ad39ad5b9e39948dc4ccab84ba1196aa";
/** The number of stored Gem Swap campaign challenges.
 *
 * @example
 * ```ts
 * import { CAMPAIGN_COUNT } from "@johnmorrisdotca/houseki/gem-swap";
 *
 * console.log(CAMPAIGN_COUNT);
 * ```
 */
export const CAMPAIGN_COUNT = 50;
/** The frozen measured Gem Swap challenges with stable ids, setups, witnesses and review status.
 *
 * @example
 * ```ts
 * import { GEM_SWAP_CAMPAIGN } from "@johnmorrisdotca/houseki/gem-swap";
 *
 * console.log(GEM_SWAP_CAMPAIGN.length);
 * ```
 */
export const GEM_SWAP_CAMPAIGN = freezeContent(gemSwapCampaignRows);
/** The frozen bilingual Gem Swap lessons with setup, teaching steps and witnesses.
 *
 * @example
 * ```ts
 * import { GEM_SWAP_LESSONS } from "@johnmorrisdotca/houseki/gem-swap";
 *
 * console.log(GEM_SWAP_LESSONS.length);
 * ```
 */
export const GEM_SWAP_LESSONS = freezeContent(gemSwapLessonRows);
