import fs from 'node:fs';
import { AKARI_WHITE, akariSight, validAkari, solveAkari, generateAkari } from './upstream/src/akari.ts';
import { Random, adjacent } from './upstream/src/puzzles.ts';

interface Spec {
  level_id: string;
  size: number;
  rng_seed: number;
  difficulty: string;
  source: string;
  description: string;
  minWalls?: number;
  maxWalls?: number;
  maxAttempts?: number;
}

const specs: Spec[] = [
  { level_id: 'akari_5x5_easy_s101', size: 5, rng_seed: 101, difficulty: 'easy', source: 'upstream_generateAkari', description: '5x5 easy seeded Akari via upstream generateAkari' },
  { level_id: 'akari_6x6_easy_s202', size: 6, rng_seed: 202, difficulty: 'easy', source: 'upstream_generateAkari', description: '6x6 easy seeded Akari via upstream generateAkari' },
  { level_id: 'akari_7x7_med_s303', size: 7, rng_seed: 303, difficulty: 'medium', source: 'upstream_generateAkari', description: '7x7 medium seeded Akari via upstream generateAkari' },
  { level_id: 'akari_8x8_med_s404', size: 8, rng_seed: 404, difficulty: 'medium', source: 'upstream_generateAkari', description: '8x8 medium seeded Akari via upstream generateAkari' },
  { level_id: 'akari_9x9_hard_s505', size: 9, rng_seed: 505, difficulty: 'hard', source: 'scaled_wall_upstream_solver', description: '9x9 hard seeded Akari verified unique via upstream solveAkari', minWalls: 17, maxWalls: 23, maxAttempts: 400 },
  { level_id: 'akari_10x10_hard_s606', size: 10, rng_seed: 606, difficulty: 'hard', source: 'scaled_wall_upstream_solver', description: '10x10 hard seeded Akari verified unique via upstream solveAkari', minWalls: 22, maxWalls: 28, maxAttempts: 400 },
  { level_id: 'akari_12x12_xh_s707', size: 12, rng_seed: 707, difficulty: 'extra-hard', source: 'scaled_wall_upstream_solver', description: '12x12 extra-hard seeded Akari verified unique via upstream solveAkari', minWalls: 34, maxWalls: 42, maxAttempts: 500 },
  { level_id: 'akari_14x14_exp_s808', size: 14, rng_seed: 808, difficulty: 'expert', source: 'scaled_wall_upstream_solver', description: '14x14 expert seeded Akari verified unique via upstream solveAkari', minWalls: 48, maxWalls: 58, maxAttempts: 600 },
];

function generateScaled(spec: Spec) {
  const n = spec.size;
  const cells = Array.from({ length: n * n }, (_, i) => i);
  const rng = new Random('daybook-akari-' + spec.rng_seed);
  const minW = spec.minWalls!;
  const maxW = spec.maxWalls!;
  const maxAttempts = spec.maxAttempts || 400;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const wallCount = minW + rng.int(maxW - minW + 1);
    const walls = new Set(rng.shuffle([...cells]).slice(0, wallCount));
    const clues = cells.map((i) => walls.has(i) ? -1 : AKARI_WHITE);
    const sight = akariSight(clues, n);
    const values = cells.map((i) => walls.has(i) ? -1 : 0);
    for (const i of rng.shuffle([...cells])) {
      if (!walls.has(i) && !sight[i].some((j) => values[j] === 1)) values[i] = 1;
    }
    const bulbs = values.filter((v) => v === 1).length;
    if (bulbs < n) continue;
    walls.forEach((i) => {
      clues[i] = adjacent(i, n).filter((j) => values[j] === 1).length;
    });
    const solved = solveAkari(clues, n, 2, 30000);
    if (solved.exhausted || solved.count !== 1) continue;
    let numbered = walls.size;
    const minNumbered = Math.max(4, Math.floor(walls.size * 0.45));
    for (const i of rng.shuffle([...walls])) {
      if (numbered <= minNumbered) break;
      const before = clues[i];
      clues[i] = -1;
      const check = solveAkari(clues, n, 2, 30000);
      if (check.exhausted || check.count !== 1) clues[i] = before;
      else numbered--;
    }
    return { clues, solution: values, attempt, unique: true };
  }
  throw new Error('Failed to generate unique puzzle for ' + spec.level_id);
}

const out: any[] = [];
for (const spec of specs) {
  const n = spec.size;
  let clues: number[], solution: number[];
  if (spec.source === 'upstream_generateAkari') {
    const p: any = { kind: 'akari', size: n, clues: [], solution: [], initial: [] };
    const rng = new Random('daybook-akari-' + spec.rng_seed);
    generateAkari(p, rng, 160);
    clues = p.clues;
    solution = p.solution;
  } else {
    const g = generateScaled(spec);
    clues = g.clues;
    solution = g.solution;
  }
  const ok = validAkari(clues, solution, n);
  const check = solveAkari(clues, n, 2, 50000);
  if (!ok || check.exhausted || check.count !== 1) {
    throw new Error(`Invalid or non-unique puzzle ${spec.level_id}: ok=${ok} count=${check.count} exhausted=${check.exhausted}`);
  }
  const walls = clues.filter((c) => c !== AKARI_WHITE).length;
  const numbered = clues.filter((c) => c >= 0).length;
  const bulbs = solution.filter((v) => v === 1).length;
  out.push({
    level_id: spec.level_id,
    size: n,
    rng_seed: spec.rng_seed,
    difficulty: spec.difficulty,
    source: spec.source,
    description: spec.description,
    walls,
    numbered_walls: numbered,
    white_cells: n * n - walls,
    target_bulbs: bulbs,
    upstream_solve_nodes: check.nodes,
    upstream_unique_verified: true,
    clues,
    expected_solution: solution,
  });
  console.log(`OK ${spec.level_id}: ${n}x${n} walls=${walls} (num=${numbered}) bulbs=${bulbs} up_nodes=${check.nodes}`);
}
fs.writeFileSync('/dev/shm/daybook_akari_work/puzzles.json', JSON.stringify(out, null, 2) + '\n', 'utf8');
