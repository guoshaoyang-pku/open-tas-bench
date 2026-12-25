// Feasibility & headless smoke-harness for phoboslab/q1k3 (MIT; Sonant-X audio zlib).
// Upstream commit: 8ee934856c3f5de3c584724b9dd554314a911694
// Does NOT fake a gameplay pass: verifies syntax, pure-logic coupling, host dependencies,
// and real map packing (gcc pack_map.c -> m1.plb/m2.plb in /tmp).

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPSTREAM_REPO = 'phoboslab/q1k3';
export const UPSTREAM_COMMIT = '8ee934856c3f5de3c584724b9dd554314a911694';
const DEFAULT_Q1K3_DIR = process.env.Q1K3_REPO_DIR || '/tmp/open-tas-external-check/q1k3';

function checkCmd(cmd) {
  try {
    const out = execFileSync('which', [cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return { available: Boolean(out), path: out || null };
  } catch {
    return { available: false, path: null };
  }
}

function checkNodeModule(mod) {
  try {
    execFileSync(process.execPath, ['-e', `require.resolve(${JSON.stringify(mod)})`], {
      stdio: ['ignore', 'ignore', 'ignore']
    });
    return true;
  } catch {
    return false;
  }
}

function scanCoupling(sourceDir, files) {
  const patterns = {
    webgl_calls: /\bgl\.\w+|\bgetContext\s*\(\s*['"]webgl/g,
    raf_calls: /\brequestAnimationFrame\b/g,
    dom_refs: /\b(document|window|navigator|localStorage|fullscreenElement|requestPointerLock|requestFullscreen)\b/g,
    audio_calls: /\b(AudioContext|webkitAudioContext|audio_init|audio_create_sound|audio_create_song|audio_play)\b/g,
    math_random: /\bMath\.random\b/g,
    timers: /\b(setTimeout|setInterval|clearTimeout|clearInterval)\b/g,
    fetch_calls: /\bfetch\s*\(/g,
    renderer_calls: /\br_(init|prepare_frame|end_frame|draw|push_light|push_quad|create_texture|submit_buffer)\b/g
  };

  const hits = {};
  for (const k of Object.keys(patterns)) hits[k] = [];

  for (const f of files) {
    const text = fs.readFileSync(path.join(sourceDir, f), 'utf8');
    for (const [k, re] of Object.entries(patterns)) {
      const m = text.match(re);
      if (m && m.length) {
        hits[k].push({ file: f, count: m.length });
      }
    }
  }
  return hits;
}

function probeSyntaxAndBundle(sourceDir) {
  const allJs = fs
    .readdirSync(sourceDir)
    .filter((f) => f.endsWith('.js') && f !== 'wrap_pre.js' && f !== 'wrap_post.js')
    .sort();

  const perFileErrors = [];
  for (const f of allJs) {
    const code = fs.readFileSync(path.join(sourceDir, f), 'utf8');
    try {
      new vm.Script(code, { filename: `q1k3/source/${f}` });
    } catch (e) {
      perFileErrors.push({ file: f, error: String(e.message || e) });
    }
  }

  // Exact concatenation order from upstream build.sh (excluding wrap_pre/wrap_post)
  const buildOrder = [
    'document.js',
    'textures.js',
    'music.js',
    'audio.js',
    'input.js',
    'ttt.js',
    'math_utils.js',
    'renderer.js',
    'model.js',
    'map.js',
    'entity.js',
    'entity_player.js',
    'entity_door.js',
    'entity_light.js',
    'entity_torch.js',
    'entity_barrel.js',
    'entity_particle.js',
    'entity_projectile_grenade.js',
    'entity_projectile_nail.js',
    'entity_projectile_plasma.js',
    'entity_projectile_gib.js',
    'entity_projectile_shell.js',
    'entity_enemy.js',
    'entity_enemy_grunt.js',
    'entity_enemy_enforcer.js',
    'entity_enemy_ogre.js',
    'entity_enemy_zombie.js',
    'entity_enemy_hound.js',
    'entity_pickup.js',
    'entity_pickup_key.js',
    'entity_pickup_nailgun.js',
    'entity_pickup_grenadelauncher.js',
    'entity_pickup_health.js',
    'entity_pickup_nails.js',
    'entity_pickup_grenades.js',
    'entity_trigger_level.js',
    'weapons.js',
    'game.js',
    'main.js'
  ];

  const bundleText = buildOrder
    .map((f) => fs.readFileSync(path.join(sourceDir, f), 'utf8'))
    .join('\n;\n');

  let bundleParseOk = true;
  let bundleParseError = null;
  try {
    new vm.Script(bundleText, { filename: 'q1k3/build/game_unwrapped.js' });
  } catch (e) {
    bundleParseOk = false;
    bundleParseError = String(e.message || e);
  }

  return {
    js_files_checked: allJs.length,
    per_file_syntax_errors: perFileErrors,
    concatenated_bundle_parse_ok: bundleParseOk,
    concatenated_bundle_parse_error: bundleParseError,
    coupling: scanCoupling(sourceDir, allJs)
  };
}

function testPackMap(repoDir) {
  const gcc = checkCmd('gcc');
  if (!gcc.available) {
    return { ran: false, ok: false, reason: 'gcc not available' };
  }
  const tmpDir = '/tmp/q1k3-ext-smoke-build';
  fs.mkdirSync(tmpDir, { recursive: true });
  const binPath = path.join(tmpDir, 'pack_map');
  const m1Out = path.join(tmpDir, 'm1.plb');
  const m2Out = path.join(tmpDir, 'm2.plb');
  try {
    execFileSync('gcc', ['-std=c99', path.join(repoDir, 'pack_map.c'), '-lm', '-o', binPath], {
      stdio: ['ignore', 'pipe', 'pipe']
    });
    execFileSync(binPath, [path.join(repoDir, 'assets/maps/m1.map'), m1Out], {
      stdio: ['ignore', 'pipe', 'pipe']
    });
    execFileSync(binPath, [path.join(repoDir, 'assets/maps/m2.map'), m2Out], {
      stdio: ['ignore', 'pipe', 'pipe']
    });

    const m1Buf = fs.readFileSync(m1Out);
    const m2Buf = fs.readFileSync(m2Out);
    const m1Hash = 'sha256:' + crypto.createHash('sha256').update(m1Buf).digest('hex');
    const m2Hash = 'sha256:' + crypto.createHash('sha256').update(m2Buf).digest('hex');

    return {
      ran: true,
      ok: true,
      m1_plb_bytes: m1Buf.length,
      m1_plb_sha256: m1Hash,
      m2_plb_bytes: m2Buf.length,
      m2_plb_sha256: m2Hash
    };
  } catch (e) {
    return { ran: true, ok: false, error: String(e.stderr || e.message || e) };
  }
}

function main() {
  const repoDir = DEFAULT_Q1K3_DIR;
  if (!fs.existsSync(path.join(repoDir, 'source', 'game.js'))) {
    console.error(`q1k3 checkout not found at ${repoDir}`);
    process.exit(1);
  }

  let actualCommit = null;
  try {
    actualCommit = execFileSync('git', ['-C', repoDir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    actualCommit = 'unknown';
  }

  const hostTools = {
    node: process.version,
    gcc: checkCmd('gcc'),
    php: checkCmd('php'),
    uglify_js: checkCmd('uglifyjs'),
    roadroller: checkCmd('roadroller'),
    playwright_npm: checkNodeModule('playwright'),
    puppeteer_npm: checkNodeModule('puppeteer')
  };

  const sourceProbe = probeSyntaxAndBundle(path.join(repoDir, 'source'));
  const packMapResult = testPackMap(repoDir);

  const report = {
    schema: 'open-tas-bench/ext-web-feasibility/1.0',
    checked_at: new Date().toISOString(),
    upstream_repo: UPSTREAM_REPO,
    upstream_license: 'MIT (README notes modified Sonant-X audio is zlib-licensed)',
    expected_commit: UPSTREAM_COMMIT,
    actual_commit: actualCommit,
    commit_match: actualCommit === UPSTREAM_COMMIT,
    repo_dir: repoDir,
    gameplay_pass: false,
    status: 'feasibility_verified_blocked_on_php_and_webgl_headless_runner',
    host_tools: hostTools,
    pack_map_smoke: packMapResult,
    source_probe: sourceProbe,
    blockers_for_full_headless_tas: [
      'pack_model.php requires php (not installed on host) or a JS/Python port of pack_model.php to build build/m.',
      'source/game.js couples simulation updates directly with WebGL calls (r_prepare_frame, map_draw, r_end_frame) and AudioContext init on click.',
      'Multiple source/*.js files call Math.random() without a seeded PRNG; deterministic TAS requires overriding Math.random in the harness.',
      'Full execution requires either Playwright/Chromium with SwiftShader WebGL + virtualized requestAnimationFrame/performance.now, OR a dedicated headless stub separating entity._update() from r_* rendering calls.'
    ],
    replay_json_emitted: false,
    replay_json_note: 'Intentionally NOT emitting submissions/runs/ext_q1k3_*.json to avoid faking a pass; scripts/validate_submission.py validates all *.json files in submissions/runs/ as verified replays.'
  };

  const outPath = path.join(__dirname, 'q1k3_feasibility.json');
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}

main();
