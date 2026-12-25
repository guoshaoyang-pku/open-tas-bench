export const GAME_ID = "ext_js_towerclaudefence";
export const REPO_URL = "https://github.com/petsto/towerclaudefence";
export const COMMIT_SHA = "c023de1196ed0670d6b1b1b92bf42c91eb8d3848";
export const TICK_RATE_HZ = 60;
export const MAX_TICKS = 60 * 60 * 30; // 30 minutes sim time cap

export const LEVELS = [
  {
    level_id: "dust_ridge_outpost_brutal",
    mapId: "dust-ridge-outpost",
    difficultyId: "brutal",
    rng_seed: "dust-ridge-outpost:brutal",
    description: "Tier 1 Dust Ridge Outpost (24x16, 1 path, 15 waves, Brutal difficulty, 10 lives)",
  },
  {
    level_id: "cinder_forge_normal",
    mapId: "cinder-forge",
    difficultyId: "normal",
    rng_seed: "cinder-forge:normal",
    description: "Tier 2 Cinder Forge (22x14, 2 paths, 18 waves, Normal difficulty, 20 lives)",
  },
];
