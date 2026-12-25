export const GAME_ID = "ext_js_everdeep";
export const UPSTREAM_REPO = "https://github.com/KeigoShimadaCC/generative-gaming";
export const COMMIT_SHA = "450a486aabef70c2aa4831db5f1454bd1530deef";
export const LICENSE = "MIT";
export const MAX_TURNS = 900;
export const FINAL_FLOOR = 12;

export const SCENARIOS = [
  {
    level_id: "everdeep_01_gauntlet",
    seed_str: "everdeep-1",
    rng_seed: 101,
    description: "Tough descent where reactive balanced bot dies on Floor 11."
  },
  {
    level_id: "everdeep_02_standard",
    seed_str: "everdeep-2",
    rng_seed: 202,
    description: "Standard clearable 12-floor seed suited for turn-count speedrunning."
  },
  {
    level_id: "everdeep_03_skirmish",
    seed_str: "everdeep-3",
    rng_seed: 303,
    description: "Mid-hard seed where aggressive rushing fails on Floor 10."
  },
  {
    level_id: "everdeep_04_early_snag",
    seed_str: "everdeep-4",
    rng_seed: 404,
    description: "Early-floor bottleneck seed where built-in bots abort on Floor 2."
  },
  {
    level_id: "everdeep_05_mid_wall",
    seed_str: "everdeep-5",
    rng_seed: 505,
    description: "Mid-dungeon wall seed where built-in bots abort on Floor 7."
  },
  {
    level_id: "everdeep_06_sprint",
    seed_str: "everdeep-6",
    rng_seed: 606,
    description: "Fast 12-floor run with combat pressure in the lower floors."
  }
];
