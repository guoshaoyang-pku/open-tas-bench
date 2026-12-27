// node --test tests/deep-solver.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_UPSTREAM_PATH } from '../harness/adapters/ext_iwanna/aiwana_adapter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const CLI_PATH = path.join(REPO_ROOT, 'harness/adapters/ext_iwanna_deep/solver/cli.mjs');
const DRIVER_PATH = path.join(REPO_ROOT, 'harness/adapters/ext_iwanna_deep/run_and_verify.mjs');
const ADAPTER_PATH = path.join(REPO_ROOT, 'harness/adapters/ext_iwanna/aiwana_adapter.mjs');

const EXPECTED = Object.freeze({
  ticks: 794,
  seconds: 15.88,
  score: 10000,
  deaths: 0,
  sectors: 8,
  budget: 50000,
  steps: 32468,
  dead: 734,
  actions_sha256: '80096034ffc7ff0448f12d553c57e8f713bfc46894d2bf52dcf11a3c45509cab',
  frames_sha256: 'cd7aba62988d54a3e07a3809907e955a77da5f821657cc61c6482534d807a15c',
  determinism_hash: 'sha256:5c247478eb9f0d68fd9811900e0f61047231061a06cd8b561499ab0b55f124dc',
});

function resolveTestUpstream() {
  const candidate = process.env.AIWANA_UPSTREAM_PATH || DEFAULT_UPSTREAM_PATH;
  if (!fs.existsSync(candidate)) {
    throw new Error(
      `Pinned upstream aiwana.html not found at "${candidate}". Set AIWANA_UPSTREAM_PATH to run tests.`
    );
  }
  return candidate;
}

function runCli(args, envOverrides = {}) {
  const env = { ...process.env, UV_THREADPOOL_SIZE: '1', ...envOverrides };
  for (const [k, v] of Object.entries(envOverrides)) {
    if (v === undefined) delete env[k];
  }
  try {
    const stdout = execFileSync(process.execPath, ['--single-threaded', CLI_PATH, ...args], {
      cwd: REPO_ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
    });
    return { status: 0, stdout, stderr: '' };
  } catch (err) {
    return {
      status: err.status ?? 1,
      stdout: err.stdout ? String(err.stdout) : '',
      stderr: err.stderr ? String(err.stderr) : '',
    };
  }
}

test('two independent processes produce identical 794-frame zero-death cold solve on stdout', () => {
  const upstream = resolveTestUpstream();
  const r1 = runCli(['--upstream', upstream], { AIWANA_UPSTREAM_PATH: undefined });
  const r2 = runCli([], { AIWANA_UPSTREAM_PATH: upstream });
  assert.equal(r1.status, 0, r1.stderr);
  assert.equal(r2.status, 0, r2.stderr);

  const a = JSON.parse(r1.stdout);
  const b = JSON.parse(r2.stdout);

  assert.notEqual(a.verification.pid, b.verification.pid, 'Expected two distinct processes');
  assert.deepEqual(a.actions, b.actions, 'Actions differed between independent processes');
  assert.deepEqual(a.search, b.search, 'Search accounting differed between independent processes');
  assert.deepEqual(a.provenance, b.provenance);
  assert.equal(a.output, undefined, 'Default stdout mode must not write files');
  assert.equal(b.output, undefined, 'Default stdout mode must not write files');

  for (const run of [a, b]) {
    assert.equal(run.actions.length, EXPECTED.ticks);
    assert.equal(run.verification.ticks, EXPECTED.ticks);
    assert.equal(run.verification.seconds, EXPECTED.seconds);
    assert.equal(run.verification.score, EXPECTED.score);
    assert.equal(run.verification.deaths, EXPECTED.deaths);
    assert.equal(run.verification.cleared, true);
    assert.equal(run.verification.sectors_count, EXPECTED.sectors);
    assert.deepEqual(run.verification.alerts, ['clear']);
    assert.equal(run.verification.mirror_matches_every_tick, true);
    assert.equal(run.verification.actions_sha256, EXPECTED.actions_sha256);
    assert.equal(run.verification.frames_sha256, EXPECTED.frames_sha256);
    assert.equal(run.verification.determinism_hash, EXPECTED.determinism_hash);
    assert.equal(run.search.budget_ticks, EXPECTED.budget);
    assert.equal(run.search.ticks_used, EXPECTED.steps);
    assert.equal(run.search.dead_expansions_pruned, EXPECTED.dead);
    assert.equal(run.search.budget_exhausted, false);
  }
});

test('--out <new_dir> writes artifacts once and refuses to overwrite an existing directory', () => {
  const upstream = resolveTestUpstream();
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'deep-solver-out-'));
  const outDir = path.join(tmpBase, 'run1');
  try {
    const res = runCli(['--upstream', upstream, '--out', outDir], { AIWANA_UPSTREAM_PATH: undefined });
    assert.equal(res.status, 0, res.stderr);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.output.out_dir, outDir);

    const replay = JSON.parse(fs.readFileSync(path.join(outDir, 'replay.json'), 'utf8'));
    const search = JSON.parse(fs.readFileSync(path.join(outDir, 'search.json'), 'utf8'));
    const receipt = JSON.parse(fs.readFileSync(path.join(outDir, 'receipt.json'), 'utf8'));
    const frames = JSON.parse(fs.readFileSync(path.join(outDir, 'frames.json'), 'utf8'));

    assert.equal(replay.frames_or_moves, EXPECTED.ticks);
    assert.equal(replay.final_score, EXPECTED.score);
    assert.equal(replay.extra.deaths, EXPECTED.deaths);
    assert.equal(replay.extra.search_ticks_used, EXPECTED.steps);
    assert.equal(replay.extra.dead_expansions_pruned, EXPECTED.dead);
    assert.equal(replay.determinism_hash, EXPECTED.determinism_hash);
    assert.equal(search.stats.count, EXPECTED.steps);
    assert.equal(receipt.actions_sha256, EXPECTED.actions_sha256);
    assert.equal(receipt.frames_sha256, EXPECTED.frames_sha256);
    assert.equal(frames.length, EXPECTED.ticks);

    // Re-running with the same --out directory must fail cleanly.
    const dup = runCli(['--upstream', upstream, '--out', outDir], { AIWANA_UPSTREAM_PATH: undefined });
    assert.notEqual(dup.status, 0);
    assert.match(dup.stderr, /already exists/i);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});

test('fails cleanly on missing paths, bad paths, hash mismatches, and insufficient budget', () => {
  const upstream = resolveTestUpstream();
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'deep-solver-err-'));
  try {
    // 1. Missing upstream arg and env var.
    const noUpstream = runCli([], { AIWANA_UPSTREAM_PATH: undefined });
    assert.notEqual(noUpstream.status, 0);
    assert.match(noUpstream.stderr, /Missing upstream aiwana\.html path/);

    // 2. Non-existent upstream path.
    const missingUpstream = runCli(['--upstream', path.join(tmpBase, 'missing.html')], {
      AIWANA_UPSTREAM_PATH: undefined,
    });
    assert.notEqual(missingUpstream.status, 0);
    assert.match(missingUpstream.stderr, /Missing or unreadable upstream aiwana\.html/);

    // 3. Directory passed as upstream path.
    const dirUpstream = runCli(['--upstream', tmpBase], { AIWANA_UPSTREAM_PATH: undefined });
    assert.notEqual(dirUpstream.status, 0);
    assert.match(dirUpstream.stderr, /not a regular file|expected a regular file/i);

    // 4. Non-existent driver path.
    const missingDriver = runCli(
      ['--upstream', upstream, '--driver', path.join(tmpBase, 'missing_driver.mjs')],
      { AIWANA_UPSTREAM_PATH: undefined }
    );
    assert.notEqual(missingDriver.status, 0);
    assert.match(missingDriver.stderr, /Missing or unreadable Deep driver/);

    // 5. Tampered upstream HTML -> SHA-256 mismatch.
    const badUpstream = path.join(tmpBase, 'bad_aiwana.html');
    fs.writeFileSync(badUpstream, fs.readFileSync(upstream, 'utf8') + '\n<!-- tampered -->\n');
    const hashUpstream = runCli(['--upstream', badUpstream], { AIWANA_UPSTREAM_PATH: undefined });
    assert.notEqual(hashUpstream.status, 0);
    assert.match(hashUpstream.stderr, /SHA-256 mismatch for upstream aiwana\.html/);

    // 6. Tampered Deep driver -> SHA-256 mismatch.
    const badDriver = path.join(tmpBase, 'bad_driver.mjs');
    fs.writeFileSync(badDriver, fs.readFileSync(DRIVER_PATH, 'utf8') + '\n// tampered\n');
    const hashDriver = runCli(['--upstream', upstream, '--driver', badDriver], {
      AIWANA_UPSTREAM_PATH: undefined,
    });
    assert.notEqual(hashDriver.status, 0);
    assert.match(hashDriver.stderr, /SHA-256 mismatch for Deep driver/);

    // 7. Tampered adapter -> SHA-256 mismatch.
    const badAdapter = path.join(tmpBase, 'bad_adapter.mjs');
    fs.writeFileSync(badAdapter, fs.readFileSync(ADAPTER_PATH, 'utf8') + '\n// tampered\n');
    const hashAdapter = runCli(['--upstream', upstream, '--adapter', badAdapter], {
      AIWANA_UPSTREAM_PATH: undefined,
    });
    assert.notEqual(hashAdapter.status, 0);
    assert.match(hashAdapter.stderr, /SHA-256 mismatch for aiwana_adapter\.mjs/);

    // 8. Budget exhaustion stops cleanly before exceeding budget.
    const lowBudget = runCli(['--upstream', upstream, '--budget', '1000'], {
      AIWANA_UPSTREAM_PATH: undefined,
    });
    assert.notEqual(lowBudget.status, 0);
    assert.match(lowBudget.stderr, /budget exhausted/i);

    // 9. Env var overrides for driver/adapter also validate SHA-256 strictly.
    const envBadDriver = runCli([], {
      AIWANA_UPSTREAM_PATH: upstream,
      DEEP_DRIVER_PATH: badDriver,
    });
    assert.notEqual(envBadDriver.status, 0);
    assert.match(envBadDriver.stderr, /SHA-256 mismatch for Deep driver/);

    const envBadAdapter = runCli([], {
      AIWANA_UPSTREAM_PATH: upstream,
      AIWANA_ADAPTER_PATH: badAdapter,
    });
    assert.notEqual(envBadAdapter.status, 0);
    assert.match(envBadAdapter.stderr, /SHA-256 mismatch for aiwana_adapter\.mjs/);

    // 10. Unknown flag fails cleanly.
    const badFlag = runCli(['--unknown-flag'], { AIWANA_UPSTREAM_PATH: undefined });
    assert.notEqual(badFlag.status, 0);
    assert.match(badFlag.stderr, /Unknown argument/);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});
