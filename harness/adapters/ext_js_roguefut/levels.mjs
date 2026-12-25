export const UPSTREAM_META = {
  repo: 'niicoalpe/RogueFut',
  commitShort: '6627ab9647',
  commitFull: '6627ab9647ecef3eedddb4a1fe8f4b6563f56231',
  license: 'MIT',
  shim:
    'Bundled pure src/core/* (excluding src/core/tests.ts which imports @supabase/supabase-js via src/services/backend.ts and src/core/archetypeBalanceSim.ts) via esbuild into self-contained core_bundle.mjs (zero runtime deps, 199 exports).',
};

export const SCENARIOS = [
  {
    id: 'seed_101_442',
    name: 'Career Seed 101 (4-4-2 Balanced)',
    runSeed: 'ROGUEFUT-TAS-101',
    rngSeed: 101,
    formation: '4-4-2',
    description: 'Full 4-division career run starting with balanced 4-4-2 formation.',
  },
  {
    id: 'seed_202_433',
    name: 'Career Seed 202 (4-3-3 Attacking)',
    runSeed: 'ROGUEFUT-TAS-202',
    rngSeed: 202,
    formation: '4-3-3',
    description: 'Full 4-division career run starting with attacking 4-3-3 formation.',
  },
  {
    id: 'seed_303_352',
    name: 'Career Seed 303 (3-5-2 Midfield)',
    runSeed: 'ROGUEFUT-TAS-303',
    rngSeed: 303,
    formation: '3-5-2',
    description: 'Full 4-division career run starting with midfield-control 3-5-2 formation.',
  },
  {
    id: 'seed_404_532',
    name: 'Career Seed 404 (5-3-2 Defensive)',
    runSeed: 'ROGUEFUT-TAS-404',
    rngSeed: 404,
    formation: '5-3-2',
    description: 'Full 4-division career run starting with defensive 5-3-2 formation (+bonus).',
  },
  {
    id: 'seed_505_442',
    name: 'Career Seed 505 (4-4-2 Hard Draw)',
    runSeed: 'ROGUEFUT-TAS-505',
    rngSeed: 505,
    formation: '4-4-2',
    description: 'Full 4-division career run on seed 505 with default 4-4-2 formation.',
  },
  {
    id: 'seed_606_433',
    name: 'Career Seed 606 (4-3-3 High Tempo)',
    runSeed: 'ROGUEFUT-TAS-606',
    rngSeed: 606,
    formation: '4-3-3',
    description: 'Full 4-division career run on seed 606 with attacking 4-3-3 formation.',
  },
];
