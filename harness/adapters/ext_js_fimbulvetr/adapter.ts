import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DB } from '@content/index';
import { SCREEN_IDS } from '@content/world/screens';
import { EMPTY_FRAME, quantize, type InputFrame } from '@core/input/actions';
import { Sim } from '@core/sim/sim';
import { dungeonOf } from '@core/state/dungeons';
import { loadSave } from '@core/state/save';
import type { BossScenario } from './scenarios';

export const UPSTREAM_REPO = 'https://github.com/ErikHellman/Fimbulvetr';
export const UPSTREAM_COMMIT = '6e2b2d46';
export const TICK_RATE_HZ = 60;
export const GAME_ID = 'ext_js_fimbulvetr';

export interface RleInput {
  readonly dt: number;
  readonly h: number;
  readonly p: number;
  readonly r: number;
  readonly x: number;
  readonly y: number;
}

export interface RunResult {
  readonly cleared: boolean;
  readonly deaths: number;
  readonly ticks: number;
  readonly simSeconds: number;
  readonly hpStart: number;
  readonly hpEnd: number;
  readonly maxHp: number;
  readonly bossHpEnd: number;
  readonly bossMaxHp: number;
  readonly damageTaken: number;
  readonly simHashHex: string;
  readonly actions: readonly RleInput[];
  readonly actionsSha256: string;
  readonly determinismHash: string;
}

const VALID_SCREENS = new Set<string>(SCREEN_IDS);

export function createScenarioSim(repoRoot: string, sc: BossScenario, seedOverride?: number): Sim {
  const savePath = resolve(repoRoot, 'tests/fixtures/saves', sc.saveFile);
  const raw: unknown = JSON.parse(readFileSync(savePath, 'utf8'));
  const loaded = loadSave(raw, VALID_SCREENS);
  if (!loaded.ok) throw new Error(`Failed loading ${sc.saveFile}: ${loaded.error.detail}`);
  const st = loaded.state;
  st.seed = seedOverride ?? sc.seed;
  st.flags[sc.bossFlag] = false;
  dungeonOf(st, sc.dungeon).bossDead = false;
  st.hero.screen = sc.screen;
  st.hero.x = sc.spawn.x;
  st.hero.y = sc.spawn.y;
  st.hero.facing = 'n';
  st.hero.hp = st.hero.maxHp;
  st.inv.slots = [sc.slots[0], sc.slots[1]];
  // Ensure authentic boss encounter starts cleanly with boss spawned.
  return new Sim(DB, st, { longDay: false, rolled: false });
}

export function frameKey(f: InputFrame): string {
  return `${f.held}|${f.pressed}|${f.released}|${quantize(f.mx)}|${quantize(f.my)}`;
}

export function encodeRle(frames: readonly InputFrame[]): RleInput[] {
  const out: RleInput[] = [];
  for (const f of frames) {
    const h = f.held;
    const p = f.pressed;
    const r = f.released;
    const x = quantize(f.mx);
    const y = quantize(f.my);
    const last = out[out.length - 1];
    if (last && last.h === h && last.p === p && last.r === r && last.x === x && last.y === y) {
      out[out.length - 1] = { ...last, dt: last.dt + 1 };
    } else {
      out.push({ dt: 1, h, p, r, x, y });
    }
  }
  return out;
}

export function sha256Hex(s: string): string {
  return 'sha256:' + createHash('sha256').update(s).digest('hex');
}

export function computeHashes(
  sim: Sim,
  actions: readonly RleInput[],
  cleared: boolean,
  deaths: number,
  ticks: number,
): { simHashHex: string; actionsSha256: string; determinismHash: string } {
  const simHashHex = '0x' + (sim.hash() >>> 0).toString(16).padStart(8, '0');
  const actionsSha256 = sha256Hex(JSON.stringify(actions));
  const payload = JSON.stringify({
    game_id: GAME_ID,
    commit: UPSTREAM_COMMIT,
    screen: sim.screen.id,
    sim_hash: simHashHex,
    cleared,
    deaths,
    ticks,
    hp: sim.hero.hp,
    actions_sha256: actionsSha256,
  });
  return { simHashHex, actionsSha256, determinismHash: sha256Hex(payload) };
}

export function replayActions(
  repoRoot: string,
  sc: BossScenario,
  actions: readonly RleInput[],
  seedOverride?: number,
): RunResult {
  const sim = createScenarioSim(repoRoot, sc, seedOverride);
  const hpStart = sim.hero.hp;
  const maxHp = sim.hero.maxHp;
  let bossMaxHp = 24;
  let bossHpEnd = 24;
  let minHp = hpStart;
  let prevHp = hpStart;
  let damageTaken = 0;
  let deaths = 0;
  let cleared = false;
  let ticks = 0;

  for (const run of actions) {
    const f: InputFrame = {
      held: run.h,
      pressed: run.p,
      released: run.r,
      mx: run.x,
      my: run.y,
    };
    for (let i = 0; i < run.dt; i++) {
      sim.step(f);
      ticks += 1;
      if (sim.hero.hp < prevHp) damageTaken += prevHp - sim.hero.hp;
      prevHp = sim.hero.hp;
      if (sim.hero.hp < minHp) minHp = sim.hero.hp;
      const b = sim.enemies.find((e) => e.def === sc.bossId);
      if (b) {
        bossMaxHp = b.maxHp;
        bossHpEnd = b.hp;
      } else if (sim.state.flags[sc.bossFlag] === true) {
        bossHpEnd = 0;
        cleared = true;
      }
      if (sim.mode === 'over' || sim.hero.hp <= 0) {
        deaths += 1;
        break;
      }
      if (cleared) break;
    }
    if (deaths > 0 || cleared) break;
  }

  // Final check if cleared on last tick
  if (!cleared && sim.state.flags[sc.bossFlag] === true) {
    cleared = true;
    bossHpEnd = 0;
  }
  const { simHashHex, actionsSha256, determinismHash } = computeHashes(sim, actions, cleared, deaths, ticks);
  return {
    cleared,
    deaths,
    ticks,
    simSeconds: Number((ticks / TICK_RATE_HZ).toFixed(4)),
    hpStart,
    hpEnd: sim.hero.hp,
    maxHp,
    bossHpEnd,
    bossMaxHp,
    damageTaken,
    simHashHex,
    actions,
    actionsSha256,
    determinismHash,
  };
}

export { EMPTY_FRAME };
