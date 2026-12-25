import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = process.env.CS2D_REPO ?? '/tmp/open-tas-ext-batch39/soham2008xyz__cs2-clone';
const tsxBin = join(repoRoot, 'node_modules', '.bin', 'tsx');
const solverPath = join(here, 'solver.ts');

const res = spawnSync(tsxBin, [solverPath], {
  cwd: repoRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    OUT_DIR: process.env.OUT_DIR ?? join(here, 'out'),
  },
});
process.exit(res.status ?? 1);
