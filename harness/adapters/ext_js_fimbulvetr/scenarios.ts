import type { DungeonId, EnemyId, ItemId } from '@content/ids';
import type { ScreenId } from '@content/world/screens';

export interface BossScenario {
  readonly id: string;
  readonly name: string;
  readonly region: string;
  readonly dungeon: DungeonId;
  readonly dungeonName: string;
  readonly screen: ScreenId;
  readonly bossId: EnemyId;
  readonly bossFlag: string;
  readonly saveFile: string;
  readonly seed: number;
  readonly spawn: { readonly x: number; readonly y: number };
  readonly slots: readonly [ItemId | null, ItemId | null];
  readonly maxTicks: number;
  readonly notes: string;
}

export const SCENARIOS: readonly BossScenario[] = [
  {
    id: 'd1_rotvaettr',
    name: 'Rótvættr (Dungeon 1 Boss)',
    region: 'myrkvidr',
    dungeon: 'd1',
    dungeonName: 'Rótarhellir',
    screen: 'd1_r12',
    bossId: 'rotvaettr',
    bossFlag: 'st_d1_boss_dead',
    saveFile: 'v1-m2b.json',
    seed: 1001,
    spawn: { x: 20 * 16, y: 19 * 16 },
    slots: ['boomerang', 'lantern'],
    maxTicks: 4800,
    notes: 'Myrkviðr / Rótarhellir boss: stun all 3 rot_bulbs with boomerang to expose core, slash with sword, dodge root_biters & root_spikes.',
  },
  {
    id: 'd2_lindormr',
    name: 'Lindormr (Dungeon 2 Boss)',
    region: 'myrland',
    dungeon: 'd2',
    dungeonName: 'Sökkva Kvern',
    screen: 'd2_r15',
    bossId: 'lindormr',
    bossFlag: 'st_d2_boss_dead',
    saveFile: 'v1-m3b.json',
    seed: 2002,
    spawn: { x: 20 * 16, y: 19 * 16 },
    slots: ['bombs', 'boomerang'],
    maxTicks: 4800,
    notes: 'Mýrland / Sökkva Kvern boss: bomb bubbling mud mound to flush Lindormr (96-tick fuse), slash while stunned, dodge phase-2 charge into wall.',
  },
  {
    id: 'd3_haugkonungr',
    name: 'The Haugbúi King (Dungeon 3 Boss)',
    region: 'haugar',
    dungeon: 'd3',
    dungeonName: 'Konungshaugr',
    screen: 'd3_r19',
    bossId: 'haugkonungr',
    bossFlag: 'st_d3_boss_dead',
    saveFile: 'v1-m4b.json',
    seed: 3003,
    spawn: { x: 20 * 16, y: 18 * 16 },
    slots: ['bow', 'bombs'],
    maxTicks: 4800,
    notes: 'Haugar / Konungshaugr boss: shoot arrow into blazing crown during lower/charge tell to fell the King, slash while fallen, dodge sweeps/archers/axes.',
  },
];
