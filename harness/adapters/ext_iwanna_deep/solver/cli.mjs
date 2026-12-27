#!/usr/bin/env node
// Portable CLI for the ext_iwanna_deep cold-start 794-frame solver.
// Default mode writes JSON to stdout only. Pass --out <new_dir> to write artifacts.
import fs from 'node:fs';
import path from 'node:path';
import { loadDeepEnvironment, sha256Hex } from './load.mjs';
import { solveCold, verifySolution } from './solve.mjs';

const USAGE = `Usage: node harness/adapters/ext_iwanna_deep/solver/cli.mjs [options]

Options:
  --upstream <path>  Path to pinned upstream aiwana.html (or env AIWANA_UPSTREAM_PATH)
  --driver <path>    Path to pinned run_and_verify.mjs (or env DEEP_DRIVER_PATH; default: ../run_and_verify.mjs)
  --adapter <path>   Path to pinned aiwana_adapter.mjs (or env AIWANA_ADAPTER_PATH; default: ../../ext_iwanna/aiwana_adapter.mjs)
  --budget <int>     Max stepState calls (default: 50000, max: 50000)
  --out <new_dir>    Write replay.json, search.json, frames.json, receipt.json into a new directory (default: stdout only)
  -h, --help         Show this help message
`;

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
      continue;
    }
    if (arg === '--upstream' || arg === '--driver' || arg === '--adapter' || arg === '--out' || arg === '--budget') {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) {
        throw new Error(`Missing value for ${arg}`);
      }
      const key = arg.slice(2);
      opts[key] = argv[++i];
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  if (opts.budget !== undefined) {
    const parsed = Number(opts.budget);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new Error(`Invalid --budget value "${opts.budget}": expected a positive integer`);
    }
    opts.budget = parsed;
  }
  return opts;
}

function writeNewDirArtifacts(outDir, { env, solved, verified }) {
  const resolvedOut = path.resolve(outDir);
  if (fs.existsSync(resolvedOut)) {
    throw new Error(`Output directory already exists (pass a new directory): "${resolvedOut}"`);
  }
  fs.mkdirSync(resolvedOut, { recursive: true });

  const writeExclusive = (name, data) => {
    const target = path.join(resolvedOut, name);
    fs.writeFileSync(target, data, { flag: 'wx', encoding: 'utf8' });
    return target;
  };

  const replayRecord = env.deep.buildReplayRecord({
    agentId: 'platform_transfer_50k',
    levelId: 'level-1-full-gauntlet',
    actions: solved.actions,
    verification: {
      ...verified.round,
      determinism_hash: verified.round.hash,
      verified_double_run: true,
    },
    notes:
      'Cold-start offline search from initialState(). Call budget includes failed branches and full final replay. Excludes independent post-search verification and separate development tuning runs.',
    extra: {
      search_budget_ticks: solved.stats.budget,
      search_ticks_used: solved.stats.count,
      budget_exhausted: solved.stats.budget_exhausted,
      dead_expansions_pruned: solved.stats.dead,
      search_parameters: {
        version: solved.version,
        records: solved.records,
      },
    },
  });

  const searchPayload = {
    actions: solved.actions,
    c: { version: solved.version, records: solved.records },
    stats: {
      ticks: solved.stats.ticks,
      count: solved.stats.count,
      dead: solved.stats.dead,
    },
  };

  const replayText = JSON.stringify(replayRecord, null, 2) + '\n';
  const searchText = JSON.stringify(searchPayload, null, 2) + '\n';
  const framesText = JSON.stringify(verified.frames);

  const receiptPayload = {
    solver: solved.version,
    provenance: env.provenance,
    replay_sha256: sha256Hex(replayText),
    search_sha256: sha256Hex(searchText),
    actions_sha256: verified.summary.actions_sha256,
    frames_sha256: verified.summary.frames_sha256,
    determinism_hash: verified.summary.determinism_hash,
    search: {
      budget_ticks: solved.stats.budget,
      ticks_used: solved.stats.count,
      budget_exhausted: solved.stats.budget_exhausted,
      dead_expansions_pruned: solved.stats.dead,
      stages: solved.records,
    },
    verification: verified.summary,
    round: verified.round,
  };
  const receiptText = JSON.stringify(receiptPayload, null, 2) + '\n';

  writeExclusive('replay.json', replayText);
  writeExclusive('search.json', searchText);
  writeExclusive('frames.json', framesText);
  writeExclusive('receipt.json', receiptText);

  return {
    out_dir: resolvedOut,
    files: ['replay.json', 'search.json', 'frames.json', 'receipt.json'],
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write(USAGE);
    return;
  }

  // Validate --out before spending compute if the target already exists.
  if (opts.out !== undefined) {
    const resolvedOut = path.resolve(opts.out);
    if (fs.existsSync(resolvedOut)) {
      throw new Error(`Output directory already exists (pass a new directory): "${resolvedOut}"`);
    }
  }

  const env = await loadDeepEnvironment({
    upstream: opts.upstream,
    driver: opts.driver,
    adapter: opts.adapter,
  });

  const solved = solveCold(env, {
    budget: opts.budget ?? env.deep.SEARCH_BUDGET_TICKS,
  });
  const verified = verifySolution(env, solved.actions, { seed: 42 });

  const output = {
    solver: solved.version,
    game_id: 'ext_iwanna_deep',
    level_id: 'level-1-full-gauntlet',
    commit_sha: env.UPSTREAM_COMMIT_SHA,
    rng_seed: 42,
    provenance: env.provenance,
    search: {
      budget_ticks: solved.stats.budget,
      ticks_used: solved.stats.count,
      budget_exhausted: solved.stats.budget_exhausted,
      dead_expansions_pruned: solved.stats.dead,
      stages: solved.records,
    },
    verification: verified.summary,
    actions: solved.actions,
  };

  if (opts.out !== undefined) {
    output.output = writeNewDirArtifacts(opts.out, { env, solved, verified });
  }

  process.stdout.write(JSON.stringify(output, null, 2) + '\n');
}

main().catch(err => {
  process.stderr.write(`Error: ${err.message}\n`);
  process.exit(1);
});
