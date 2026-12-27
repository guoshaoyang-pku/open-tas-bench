// Strict path and SHA-256 validation for the pinned upstream HTML,
// Aiwana adapter, and Deep driver. Zero embedded game assets or user paths.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const UPSTREAM_COMMIT_SHA = '50de84f318a2b137cb4b4c75445b36d9fa49cb68';

export const PINNED_SHA256 = Object.freeze({
  upstream: 'ab9315958e7963cc468b41358bbb4dd08569366376a2f22dafba8d1a5e86a53b',
  adapter: 'b9c54ffbb4610e30611bb721962c98fe1d3002792723ba85797054fe68fa0036',
  driver: '1aeecdfd21e53e9242abb2a8e9645784d651ddee68d6668d084d7f6f1df0ef15',
});

export function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function readPinnedFile(label, rawPath, expectedHash) {
  if (!rawPath || typeof rawPath !== 'string' || !rawPath.trim()) {
    throw new Error(
      `Missing ${label} path: provide via CLI flag or environment variable.`
    );
  }
  const resolved = path.resolve(rawPath);
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch (err) {
    throw new Error(
      `Missing or unreadable ${label} file at "${resolved}": ${err.code || err.message}`
    );
  }
  if (!stat.isFile()) {
    throw new Error(`Invalid ${label} path (expected a regular file): "${resolved}"`);
  }
  const bytes = fs.readFileSync(resolved);
  const actualHash = sha256Hex(bytes);
  if (actualHash !== expectedHash) {
    throw new Error(
      `SHA-256 mismatch for ${label} ("${resolved}"): expected ${expectedHash}, got ${actualHash}`
    );
  }
  return { path: resolved, bytes, sha256: actualHash };
}

export function resolvePaths(options = {}, env = process.env) {
  const upstream = options.upstream || env.AIWANA_UPSTREAM_PATH || '';
  if (!upstream) {
    throw new Error(
      'Missing upstream aiwana.html path: pass --upstream <path> or set AIWANA_UPSTREAM_PATH.'
    );
  }
  const driver =
    options.driver ||
    env.DEEP_DRIVER_PATH ||
    path.resolve(__dirname, '../run_and_verify.mjs');
  const adapter =
    options.adapter ||
    env.AIWANA_ADAPTER_PATH ||
    path.resolve(__dirname, '../../ext_iwanna/aiwana_adapter.mjs');
  return {
    upstream: path.resolve(upstream),
    driver: path.resolve(driver),
    adapter: path.resolve(adapter),
  };
}

export async function loadDeepEnvironment(options = {}, env = process.env) {
  const paths = resolvePaths(options, env);
  const upstreamFile = readPinnedFile('upstream aiwana.html', paths.upstream, PINNED_SHA256.upstream);
  const adapterFile = readPinnedFile('aiwana_adapter.mjs', paths.adapter, PINNED_SHA256.adapter);
  const driverFile = readPinnedFile('Deep driver run_and_verify.mjs', paths.driver, PINNED_SHA256.driver);

  const adapterUrl = pathToFileURL(adapterFile.path).href;
  const driverUrl = pathToFileURL(driverFile.path).href;
  const adapterMod = await import(adapterUrl);

  if (adapterMod.UPSTREAM_COMMIT_SHA !== UPSTREAM_COMMIT_SHA) {
    throw new Error(
      `Unexpected adapter UPSTREAM_COMMIT_SHA: expected ${UPSTREAM_COMMIT_SHA}, got ${adapterMod.UPSTREAM_COMMIT_SHA}`
    );
  }

  // Expose the pinned driver's private physics and scoring helpers in memory
  // without executing its file-writing main() entry point.
  const driverSrc = driverFile.bytes.toString('utf8');
  if (!/\nmain\(\);\s*$/.test(driverSrc)) {
    throw new Error(`Unexpected Deep driver entrypoint shape in "${driverFile.path}"`);
  }
  const exportedSrc = driverSrc
    .replaceAll('import.meta.url', JSON.stringify(driverUrl))
    .replaceAll('../ext_iwanna/aiwana_adapter.mjs', adapterUrl)
    .replace(
      /\nmain\(\);\s*$/,
      '\nexport { inspectUpstreamLevels, makeFastWorld, executeAndCollectStats, doubleRunVerify, buildReplayRecord, spikeHitcheck, intersectRect, classifySector, sectorRank, SEARCH_BUDGET_TICKS, ACTIONS };\n'
    );

  const deep = await import(
    'data:text/javascript;base64,' + Buffer.from(exportedSrc, 'utf8').toString('base64')
  );

  const inspection = deep.inspectUpstreamLevels(upstreamFile.path);

  return Object.freeze({
    paths,
    provenance: Object.freeze({
      'aiwana.html': upstreamFile.sha256,
      'aiwana_adapter.mjs': adapterFile.sha256,
      'run_and_verify.mjs': driverFile.sha256,
    }),
    upstreamPath: upstreamFile.path,
    AiwanaAdapter: adapterMod.AiwanaAdapter,
    UPSTREAM_COMMIT_SHA: adapterMod.UPSTREAM_COMMIT_SHA,
    TICK_RATE_HZ: adapterMod.TICK_RATE_HZ,
    deep,
    inspection,
    map: inspection.level1,
  });
}
