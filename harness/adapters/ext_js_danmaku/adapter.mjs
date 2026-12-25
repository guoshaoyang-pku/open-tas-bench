import { registerHooks } from 'node:module';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

export const GAME_ID = 'ext_js_danmaku';
export const UPSTREAM_REPO = 'https://github.com/aaajiao/Danmaku';
export const COMMIT_SHA = 'b875178e749ad289fc1b09343ace8738e2cf83c9';
export const UPSTREAM_LICENSE = 'MIT';
export const LOCAL_CHECKOUT = '/tmp/open-tas-ext-danmaku/Danmaku';

export const STAGE_ID = 'stage-1';
export const BOSS_ID = 'sentinel';
export const CHARACTER_ID = 'scout';
export const DIFFICULTY = 'normal';
export const LEVEL_ID = 'stage1_sentinel_clear_0hit_0death';
export const TICK_RATE_HZ = 60;
export const MAX_TICKS = 9000; // 150.0s @ 60 Hz

const ASSET_RE = /\.(png|jpg|jpeg|webp|svg|wav|ogg|mp3|glsl|frag|vert)$/i;
let _loaded = null;

/**
 * Install in-memory Node 26 ESM hooks so upstream TypeScript modules from
 * aaajiao/Danmaku run unmodified (no files edited in the upstream checkout).
 * - Resolves extensionless TS imports and JSON imports.
 * - Stubs `three` (imported by render/background during manifest validation)
 *   and static binary assets (.png/.wav/etc.) that never touch simulation state.
 * - Desugars the single TS parameter-property constructor in
 *   src/content/pattern-registry.ts in memory for Node strip-only TS mode.
 */
export async function loadUpstream() {
  if (_loaded) return _loaded;

  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'three') return { url: 'virtual:three', shortCircuit: true };
      if (
        (specifier.startsWith('./') || specifier.startsWith('../')) &&
        context.parentURL &&
        context.parentURL.startsWith('file:')
      ) {
        const parentDir = path.dirname(fileURLToPath(context.parentURL));
        const base = path.resolve(parentDir, specifier);
        if (existsSync(base) && statSync(base).isFile()) {
          if (specifier.endsWith('.json')) {
            return {
              url: pathToFileURL(base).href,
              shortCircuit: true,
              importAttributes: { type: 'json' },
            };
          }
          return { url: pathToFileURL(base).href, shortCircuit: true };
        }
        if (existsSync(base + '.ts')) {
          return { url: pathToFileURL(base + '.ts').href, shortCircuit: true };
        }
        if (existsSync(path.join(base, 'index.ts'))) {
          return { url: pathToFileURL(path.join(base, 'index.ts')).href, shortCircuit: true };
        }
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === 'virtual:three') {
        const stub = [
          'class Dummy { constructor() {} set() { return this; } }',
          'export const ShaderMaterial = Dummy, Vector2 = Dummy, Vector3 = Dummy, Vector4 = Dummy,',
          'Color = Dummy, PlaneGeometry = Dummy, Mesh = Dummy, Scene = Dummy, OrthographicCamera = Dummy,',
          'Texture = Dummy, DataTexture = Dummy, CanvasTexture = Dummy, WebGLRenderer = Dummy,',
          'BufferGeometry = Dummy, BufferAttribute = Dummy, RawShaderMaterial = Dummy,',
          'DoubleSide = 0, LinearFilter = 0, NearestFilter = 0, RepeatWrapping = 0,',
          'ClampToEdgeWrapping = 0, RGBAFormat = 0, UnsignedByteType = 0;',
        ].join('\n');
        return { format: 'module', source: stub, shortCircuit: true };
      }
      if (ASSET_RE.test(url)) {
        return {
          format: 'module',
          source: 'export default ' + JSON.stringify(url) + ';',
          shortCircuit: true,
        };
      }
      if (url.endsWith('.json')) {
        return {
          format: 'json',
          source: readFileSync(fileURLToPath(url), 'utf8'),
          shortCircuit: true,
        };
      }
      if (url.endsWith('/content/pattern-registry.ts')) {
        let src = readFileSync(fileURLToPath(url), 'utf8');
        src = src
          .replace(
            /public x: number,\s*public y: number,\s*public faction: Faction = 'enemy',/,
            "x: number,\n    y: number,\n    faction: Faction = 'enemy',",
          )
          .replace(
            /this\.#pattern = typeof pattern === 'string'/,
            "this.x = x; this.y = y; this.faction = faction;\n    this.#pattern = typeof pattern === 'string'",
          )
          .replace(
            /alive = true;/,
            'alive = true;\n  x: number;\n  y: number;\n  faction: Faction;',
          );
        return { format: 'module-typescript', source: src, shortCircuit: true };
      }
      return nextLoad(url, context);
    },
  });

  const contentUrl = pathToFileURL(path.join(LOCAL_CHECKOUT, 'src/v4/content/index.ts')).href;
  const runUrl = pathToFileURL(path.join(LOCAL_CHECKOUT, 'src/game/run.ts')).href;
  const inputUrl = pathToFileURL(path.join(LOCAL_CHECKOUT, 'src/core/input.ts')).href;

  const contentMod = await import(contentUrl);
  const { Run } = await import(runUrl);
  const { Button } = await import(inputUrl);

  _loaded = {
    Run,
    Button,
    CONTENT_FINGERPRINT: contentMod.CONTENT_FINGERPRINT,
  };
  return _loaded;
}

export function round2(n) {
  return Math.round(n * 100) / 100;
}

function sha256Prefixed(data) {
  return 'sha256:' + createHash('sha256').update(data).digest('hex');
}

export function stateFingerprint(run) {
  const b = run.boss.boss;
  const parts = [
    run.tickCount,
    run.outcome,
    round2(run.player.x),
    round2(run.player.y),
    run.player.score,
    run.player.graze,
    run.player.lives,
    run.player.bombs,
    run.player.power,
    run.player.invuln,
    run.player.deathCount,
    run.enemies.count,
    run.bullets.count,
    run.items.count,
    run.boss.active ? 1 : 0,
  ];
  for (const bl of run.bullets.bullets) {
    parts.push(round2(bl.x), round2(bl.y), bl.faction === 'enemy' ? 1 : 0);
  }
  for (const e of run.enemies.enemies) {
    parts.push(e.name, round2(e.x), round2(e.y), e.hp);
  }
  if (b !== undefined) {
    parts.push(b.name, round2(b.x), round2(b.y), b.hp, b.phaseIndex, b.phaseTicks);
  }
  return parts.join('|');
}

export async function runEpisode(policyFn, options = {}) {
  const { Run, Button, CONTENT_FINGERPRINT } = await loadUpstream();
  const seed = options.seed ?? 42;
  const stage = options.stage ?? STAGE_ID;
  const character = options.character ?? CHARACTER_ID;
  const difficulty = options.difficulty ?? DIFFICULTY;
  const maxTicks = options.maxTicks ?? MAX_TICKS;
  const recordedActions = options.replayActions ?? null;

  const t0 = Date.now();
  const run = new Run({
    seed,
    stage,
    character,
    difficulty,
    contentFingerprint: CONTENT_FINGERPRINT,
  });

  const actions = [];
  const traceSamples = [];
  let firstDeathTick = null;
  let prevDeathCount = 0;
  let bossReached = false;
  let bossName = null;
  let maxBossPhase = -1;
  let lastBossHp = null;
  let maxBulletsOnScreen = 0;
  let shotsTicks = 0;

  for (let tick = 0; tick < maxTicks && !run.finished; tick++) {
    const mask = recordedActions !== null
      ? (recordedActions[tick] ?? 0)
      : (policyFn ? policyFn(run, tick, Button) : 0);

    if ((mask & Button.Shot) !== 0) shotsTicks++;
    actions.push(mask);
    run.tick(mask);

    if (run.player.deathCount > prevDeathCount) {
      if (firstDeathTick === null) firstDeathTick = run.tickCount;
      prevDeathCount = run.player.deathCount;
    }
    if (run.boss.active && run.boss.boss !== undefined) {
      bossReached = true;
      bossName = run.boss.boss.name;
      if (run.boss.boss.phaseIndex > maxBossPhase) maxBossPhase = run.boss.boss.phaseIndex;
      lastBossHp = run.boss.boss.hp;
    }
    if (run.bullets.count > maxBulletsOnScreen) maxBulletsOnScreen = run.bullets.count;

    if (tick % 30 === 0 || run.finished || tick === maxTicks - 1) {
      traceSamples.push(stateFingerprint(run));
    }
  }

  const finalFp = stateFingerprint(run);
  traceSamples.push('FINAL:' + finalFp);

  const cleared = run.outcome === 'cleared';
  const deaths = run.player.deathCount;
  const strictSolved = cleared && deaths === 0;
  const endReason = cleared
    ? (deaths === 0 ? 'cleared_0death' : 'cleared_with_deaths')
    : (run.outcome === 'failed' ? 'game_over' : 'timeout');

  return {
    seed,
    stage,
    character,
    difficulty,
    content_fingerprint: CONTENT_FINGERPRINT,
    actions,
    frames_or_moves: run.tickCount,
    final_score: run.player.score,
    outcome: run.outcome,
    end_reason: endReason,
    solved: strictSolved,
    cleared,
    deaths,
    first_death_tick: firstDeathTick,
    lives_remaining: run.player.lives,
    bombs_remaining: run.player.bombs,
    graze: run.player.graze,
    power: run.player.power,
    boss_reached: bossReached,
    boss_name: bossName,
    max_boss_phase_reached: maxBossPhase >= 0 ? maxBossPhase : null,
    boss_hp_at_end: lastBossHp,
    max_bullets_on_screen: maxBulletsOnScreen,
    shots_held_ticks: shotsTicks,
    actions_sha256: sha256Prefixed(JSON.stringify(actions)),
    determinism_hash: sha256Prefixed(traceSamples.join('\n')),
    elapsed_sec: Math.round((Date.now() - t0)) / 1000,
  };
}
