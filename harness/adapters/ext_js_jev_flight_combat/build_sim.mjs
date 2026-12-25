import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoDir = process.argv[2] || path.resolve(__dirname, '../jev-flight-combat');
const require = createRequire(import.meta.url);
const esbuild = require(path.join(repoDir, 'node_modules/esbuild/lib/main.js'));

const entry = path.join(repoDir, 'src/simulation.ts');
const outfile = path.join(__dirname, 'sim_bundle.mjs');

await esbuild.build({
  entryPoints: [entry],
  outfile,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: ['node22'],
  legalComments: 'none',
});

console.log(`Bundled ${entry} -> ${outfile}`);
