import {
  BTN,
  dist,
  raycastGrid,
  TILE_SIZE,
  WEAPONS,
  type CompiledMap,
  type Vec2,
} from '@cs2d/shared';
import type { Room } from '../packages/server/src/room.js';
import type { PlayerConn } from '../packages/server/src/room/types.js';
import { findPath, smoothPath } from '../packages/server/src/bots/pathfinding.js';
import { decideBotBuys } from '../packages/server/src/bots/buy.js';

export interface TPolicyV2Config {
  name: string;
  buyMode: 'smart_tas' | 'force_rifle' | 'mac10_to_rifle' | 'mac10_rush' | 'eco_rifle' | 'deagle_to_rifle';
  buyKitCT: boolean;
  siteStrategy: 'A' | 'B' | 'split_AB' | 'nearest_site' | 'hunt_all' | 'carrier_plant_4hunt' | 'carrier_nearest_4hunt';
  ctStrategy: 'hold_AB' | 'hunt_all';
  knifeRunDist: number;
  stopToShoot: boolean;
  stopMinDist: number;
  maxFireDist: number;
  reloadThreshold: number;
  maxBloomToMoveFire: number;
  walkNearSiteDist: number;
  aggressivePlant: boolean;
  plantWhenEnemyDist: number;
  knifeRange: number;
  useUtility: boolean;
  farTapInterval: number;
  farTapDist: number;
  repathInterval: number;
  directChaseVis: boolean;
  dodgeOnReload: boolean;
  waitForPlantMarginPx: number;
  defuseDist: number;
  buyHE: boolean;
  spreadHunters: boolean;
}

export interface PlayerBrainV2 {
  seq: number;
  path: Vec2[];
  pathGoalKey: string;
  lastPathTick: number;
  boughtRound: number;
  thrownThisRound: boolean;
}

export function createBrainV2(): PlayerBrainV2 {
  return {
    seq: 1,
    path: [],
    pathGoalKey: '',
    lastPathTick: -999,
    boughtRound: -1,
    thrownThisRound: false,
  };
}

function siteCenter(map: CompiledMap, site: 'A' | 'B'): Vec2 | null {
  return map.siteCenters[site] ?? null;
}

function inAnySite(map: CompiledMap, pos: Vec2): boolean {
  return map.siteAt(pos.x, pos.y) !== null;
}

function inSite(map: CompiledMap, site: 'A' | 'B', pos: Vec2): boolean {
  return map.siteAt(pos.x, pos.y) === site;
}

function canSee(map: CompiledMap, a: Vec2, b: Vec2): boolean {
  const d = dist(a, b);
  if (d < 1) return true;
  const dir = { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
  return raycastGrid(a, dir, d, TILE_SIZE, map.isSolid) >= d - 2;
}

function nearestVisibleEnemy(room: Room, p: PlayerConn): { enemy: PlayerConn; d: number } | null {
  let best: { enemy: PlayerConn; d: number } | null = null;
  for (const other of room.players.values()) {
    if (!other.alive || other.team === p.team) continue;
    if (!canSee(room.map, p.pos, other.pos)) continue;
    const d = dist(p.pos, other.pos);
    if (!best || d < best.d) best = { enemy: other, d };
  }
  return best;
}

function aliveEnemies(room: Room, p: PlayerConn): PlayerConn[] {
  const list: PlayerConn[] = [];
  for (const other of room.players.values()) {
    if (other.alive && other.team !== p.team) list.push(other);
  }
  list.sort((a, b) => dist(p.pos, a.pos) - dist(p.pos, b.pos));
  return list;
}

function nearestSite(map: CompiledMap, pos: Vec2): 'A' | 'B' {
  const a = siteCenter(map, 'A');
  const b = siteCenter(map, 'B');
  if (!a) return 'B';
  if (!b) return 'A';
  return dist(pos, a) <= dist(pos, b) ? 'A' : 'B';
}

function moveButtonsToward(pos: Vec2, target: Vec2, walk: boolean, deadzone = 4): number {
  const dx = target.x - pos.x;
  const dy = target.y - pos.y;
  let b = 0;
  if (dx > deadzone) b |= BTN.RIGHT;
  else if (dx < -deadzone) b |= BTN.LEFT;
  if (dy > deadzone) b |= BTN.DOWN;
  else if (dy < -deadzone) b |= BTN.UP;
  if (walk && b !== 0) b |= BTN.WALK;
  return b;
}

function followPath(
  room: Room,
  p: PlayerConn,
  brain: PlayerBrainV2,
  goal: Vec2,
  goalKey: string,
  walk: boolean,
  repathInterval: number,
): number {
  if (
    brain.pathGoalKey !== goalKey ||
    room.tick - brain.lastPathTick >= repathInterval ||
    brain.path.length === 0
  ) {
    const raw = findPath(room.map, p.pos, goal);
    brain.path = smoothPath(room.map, p.pos, raw);
    brain.pathGoalKey = goalKey;
    brain.lastPathTick = room.tick;
  }
  while (brain.path.length > 0 && dist(p.pos, brain.path[0]) < TILE_SIZE * 0.5) {
    brain.path.shift();
  }
  const wp = brain.path[0] ?? goal;
  return moveButtonsToward(p.pos, wp, walk, 4);
}

export function decideTeamBuysV2(p: PlayerConn, cfg: TPolicyV2Config, roundNumber: number): string[] {
  const isT = p.team === 'T';
  const rifle = isT ? 'ak47' : 'm4a4';
  const riflePrice = isT ? 2700 : 3100;
  const ecoRifle = isT ? 'galil' : 'famas';
  const ecoPrice = isT ? 1800 : 2050;
  const smg = isT ? 'mac10' : 'mp9';
  const smgPrice = isT ? 1050 : 1250;
  const defaultPistol = isT ? 'glock' : 'usp';
  const items: string[] = [];

  if (roundNumber === 1 || roundNumber === 13) {
    if (!isT && cfg.buyKitCT && p.id % 5 === 0) items.push('kit');
    if (cfg.buyMode === 'deagle_to_rifle' || cfg.buyMode === 'smart_tas') {
      if (p.id % 2 === 0 && p.money >= 700) items.push('deagle');
      else if (p.money >= 650) items.push('kevlar');
    } else if (p.money >= 700) {
      items.push('deagle');
    } else if (p.money >= 650) {
      items.push('kevlar');
    }
    if (cfg.buyHE && p.money >= 300) items.push('he');
    return items;
  }

  const heldPrimary = p.primary?.id ?? null;

  if (cfg.buyMode === 'mac10_rush') {
    if (!heldPrimary && p.money >= smgPrice) items.push(smg);
    items.push('kevlar', 'helmet');
    if (!isT && cfg.buyKitCT && !p.hasKit) items.push('kit');
    if (cfg.buyHE) items.push('he');
    return items;
  }

  if (cfg.buyMode === 'mac10_to_rifle') {
    if (!heldPrimary || heldPrimary === smg) {
      if (p.money >= riflePrice) items.push(rifle);
      else if (!heldPrimary && p.money >= smgPrice) items.push(smg);
      else if (!heldPrimary && p.money >= 700 && (!p.secondary || p.secondary.id === defaultPistol)) items.push('deagle');
    }
    if (!isT && cfg.buyKitCT && !p.hasKit) items.push('kit');
    items.push('kevlar', 'helmet');
    if (cfg.buyHE) items.push('he');
    return items;
  }

  if (cfg.buyMode === 'eco_rifle') {
    if (!heldPrimary) {
      if (p.money >= riflePrice + 650) items.push(rifle);
      else if (p.money >= ecoPrice) items.push(ecoRifle);
      else if (p.money >= smgPrice) items.push(smg);
      else if (p.money >= 700 && (!p.secondary || p.secondary.id === defaultPistol)) items.push('deagle');
    }
    if (!isT && cfg.buyKitCT && !p.hasKit) items.push('kit');
    items.push('kevlar', 'helmet');
    if (cfg.buyHE) items.push('he');
    return items;
  }

  if (cfg.buyMode === 'force_rifle') {
    if (!heldPrimary) {
      if (p.money >= riflePrice) items.push(rifle);
      else if (p.money >= ecoPrice) items.push(ecoRifle);
      else if (p.money >= smgPrice) items.push(smg);
      else if (p.money >= 700 && (!p.secondary || p.secondary.id === defaultPistol)) items.push('deagle');
    }
    if (!isT && cfg.buyKitCT && !p.hasKit) items.push('kit');
    items.push('kevlar', 'helmet');
    if (cfg.buyHE) items.push('he');
    if (cfg.useUtility) items.push('smoke', 'flash');
    return items;
  }

  // smart_tas / deagle_to_rifle
  if (!heldPrimary || heldPrimary === 'mac10' || heldPrimary === 'mp9') {
    if (p.money >= riflePrice) items.push(rifle);
    else if (!heldPrimary && p.money >= ecoPrice) items.push(ecoRifle);
    else if (!heldPrimary && p.money >= smgPrice) items.push(smg);
    else if (!heldPrimary && p.money >= 700 && (!p.secondary || p.secondary.id === defaultPistol)) items.push('deagle');
  }
  if (!isT && cfg.buyKitCT && !p.hasKit) items.push('kit');
  items.push('kevlar', 'helmet');
  if (cfg.buyHE) items.push('he');
  if (cfg.useUtility) items.push('flash', 'smoke');
  return items;
}

export interface AgentDecision {
  b: number;
  a: number;
  w?: number;
}

export function stepControlledPlayerV2(
  room: Room,
  p: PlayerConn,
  brain: PlayerBrainV2,
  cfg: TPolicyV2Config,
  playerIndex: number,
): AgentDecision {
  if (!p.alive) return { b: 0, a: p.aim };

  const vis = nearestVisibleEnemy(room, p);
  const enemies = aliveEnemies(room, p);
  const nearestED = enemies.length > 0 ? dist(p.pos, enemies[0].pos) : Infinity;

  let b = 0;
  let a = p.aim;
  let w: number | undefined;

  const desiredCombatSlot = p.primary ? 1 : p.secondary ? 2 : 3;
  const shouldKnifeRun =
    cfg.knifeRunDist > 0 &&
    !vis &&
    nearestED > cfg.knifeRunDist &&
    !(p.team === 'T' && p.hasBomb && inAnySite(room.map, p.pos)) &&
    !(p.team === 'CT' && room.bomb.mode === 'planted' && dist(p.pos, room.bomb.pos) <= cfg.defuseDist);

  if (shouldKnifeRun) {
    if (p.activeSlot !== 3) w = 3;
  } else {
    if (p.activeSlot !== desiredCombatSlot) w = desiredCombatSlot;
  }

  let targetSite: 'A' | 'B' = 'A';
  if (cfg.siteStrategy === 'B') targetSite = 'B';
  else if (cfg.siteStrategy === 'split_AB') targetSite = playerIndex % 2 === 0 ? 'A' : 'B';
  else if (cfg.siteStrategy === 'nearest_site' || cfg.siteStrategy === 'carrier_nearest_4hunt') {
    targetSite = nearestSite(room.map, p.pos);
  }

  const pickHuntTarget = (): PlayerConn | null => {
    if (enemies.length === 0) return null;
    return cfg.spreadHunters ? enemies[playerIndex % enemies.length] : enemies[0];
  };

  let holdFireForPlant = false;
  if (
    p.team === 'T' &&
    !p.hasBomb &&
    cfg.waitForPlantMarginPx > 0 &&
    room.bomb.mode === 'carried' &&
    enemies.length === 1 &&
    p.hp > 60
  ) {
    const carrier = [...room.players.values()].find((x) => x.alive && x.hasBomb);
    if (carrier) {
      const cSite = siteCenter(room.map, nearestSite(room.map, carrier.pos));
      if (inAnySite(room.map, carrier.pos) || (cSite && dist(carrier.pos, cSite) < cfg.waitForPlantMarginPx)) {
        if (!vis || vis.d > 180) holdFireForPlant = true;
      }
    }
  }

  if (p.team === 'T') {
    const isCarrier = p.hasBomb;
    const carrierMode = cfg.siteStrategy === 'carrier_plant_4hunt' || cfg.siteStrategy === 'carrier_nearest_4hunt';

    if (room.bomb.mode === 'dropped' && (!vis || vis.d > 220)) {
      b |= followPath(room, p, brain, room.bomb.pos, 'bomb_drop', false, cfg.repathInterval);
    } else if (room.bomb.mode === 'planted') {
      const e = pickHuntTarget();
      if (e) b |= followPath(room, p, brain, e.pos, `hunt_${e.id}`, false, cfg.repathInterval);
      else if (dist(p.pos, room.bomb.pos) > 95) b |= followPath(room, p, brain, room.bomb.pos, 'guard_bomb', false, cfg.repathInterval);
    } else if (
      isCarrier &&
      (cfg.aggressivePlant || !vis || vis.d > cfg.plantWhenEnemyDist) &&
      (inAnySite(room.map, p.pos) || inSite(room.map, targetSite, p.pos))
    ) {
      b = BTN.USE;
      return { b, a, w: desiredCombatSlot === 1 ? 1 : w };
    } else if (cfg.siteStrategy === 'hunt_all') {
      const e = pickHuntTarget();
      if (e) b |= followPath(room, p, brain, e.pos, `hunt_${e.id}`, false, cfg.repathInterval);
    } else if (carrierMode && !isCarrier) {
      const e = pickHuntTarget();
      if (e) b |= followPath(room, p, brain, e.pos, `hunt_${e.id}`, false, cfg.repathInterval);
    } else {
      const sitePos = siteCenter(room.map, targetSite) ?? p.pos;
      const walk =
        cfg.walkNearSiteDist > 0 &&
        dist(p.pos, sitePos) < cfg.walkNearSiteDist &&
        (!vis || vis.d > 140);
      if (dist(p.pos, sitePos) > 40) {
        b |= followPath(room, p, brain, sitePos, `site_${targetSite}`, walk, cfg.repathInterval);
      } else if (!isCarrier && !vis) {
        const e = pickHuntTarget();
        if (e) b |= followPath(room, p, brain, e.pos, `hunt_${e.id}`, false, cfg.repathInterval);
      }
    }
  } else {
    if (room.bomb.mode === 'planted') {
      const cts = [...room.players.values()].filter((x) => x.alive && x.team === 'CT');
      cts.sort((x, y) => dist(x.pos, room.bomb.pos) - dist(y.pos, room.bomb.pos));
      const isDefuser = cts.length > 0 && cts[0].id === p.id;
      const bd = dist(p.pos, room.bomb.pos);
      if (isDefuser || enemies.length === 0) {
        if (bd <= cfg.defuseDist && (!vis || vis.d > 170)) {
          b = BTN.USE;
          a = Math.atan2(room.bomb.pos.y - p.pos.y, room.bomb.pos.x - p.pos.x);
          return { b, a, w: desiredCombatSlot };
        }
        b |= followPath(room, p, brain, room.bomb.pos, 'tas_defuse', false, 15);
      } else {
        const e = pickHuntTarget();
        if (e) b |= followPath(room, p, brain, e.pos, `tas_hunt_${e.id}`, false, cfg.repathInterval);
      }
    } else if (cfg.ctStrategy === 'hunt_all') {
      const e = pickHuntTarget();
      if (e) b |= followPath(room, p, brain, e.pos, `tas_hunt_${e.id}`, false, cfg.repathInterval);
    } else {
      const sitePos = siteCenter(room.map, targetSite) ?? p.pos;
      if (dist(p.pos, sitePos) > 55) {
        b |= followPath(room, p, brain, sitePos, `tas_hold_${targetSite}`, false, cfg.repathInterval);
      } else if (!vis) {
        const e = pickHuntTarget();
        if (e) b |= followPath(room, p, brain, e.pos, `tas_hunt_${e.id}`, false, cfg.repathInterval);
      }
    }
  }

  if (vis && !holdFireForPlant) {
    a = Math.atan2(vis.enemy.pos.y - p.pos.y, vis.enemy.pos.x - p.pos.x);
    if (cfg.directChaseVis && vis.d > 90 && (!cfg.stopToShoot || vis.d <= cfg.stopMinDist)) {
      b = moveButtonsToward(p.pos, vis.enemy.pos, false, 4);
    }
    if (cfg.useUtility && !brain.thrownThisRound && p.nades.length > 0 && vis.d > 160 && vis.d < 500) {
      brain.thrownThisRound = true;
      return { b, a, w: 4 };
    }
    if (p.activeSlot === 4 && p.nades.length > 0 && brain.thrownThisRound) {
      return { b, a, w: undefined };
    }
    if (cfg.stopToShoot && vis.d <= cfg.maxFireDist && vis.d > cfg.stopMinDist) {
      if (p.bloom > cfg.maxBloomToMoveFire || vis.d > 120) b = 0;
    }
    if (vis.d <= cfg.maxFireDist) {
      const shouldTap = vis.d >= cfg.farTapDist && cfg.farTapInterval > 1;
      const fireTickOk = !shouldTap || room.tick % cfg.farTapInterval === 0;
      if (fireTickOk) {
        if (cfg.knifeRange > 0 && vis.d <= cfg.knifeRange) {
          w = 3;
          b |= BTN.ATTACK;
        } else if (p.activeSlot === 3) {
          w = desiredCombatSlot;
        } else {
          const wid = p.activeSlot === 1 && p.primary ? p.primary.id : p.secondary?.id ?? (p.team === 'T' ? 'glock' : 'usp');
          const isAuto = WEAPONS[wid]?.auto ?? false;
          if (isAuto || (p.prevButtons & BTN.ATTACK) === 0) b |= BTN.ATTACK;
        }
      } else if (cfg.dodgeOnReload) {
        b = room.tick % 16 < 8 ? BTN.LEFT : BTN.RIGHT;
      }
    }
  } else {
    const slot = p.activeSlot === 1 ? p.primary : p.activeSlot === 2 ? p.secondary : null;
    if (slot && cfg.reloadThreshold > 0 && p.reloadEndTick === 0 && slot.reserve > 0) {
      const maxMag = WEAPONS[slot.id]?.magazine ?? 20;
      if (slot.ammo / maxMag <= cfg.reloadThreshold) b |= BTN.RELOAD;
    }
    if (brain.path.length > 0) {
      a = Math.atan2(brain.path[0].y - p.pos.y, brain.path[0].x - p.pos.x);
    }
  }

  return { b, a, w };
}

export function decideOppBuysV2(p: PlayerConn): string[] {
  return decideBotBuys(p.money, p.team, p.hasKit, p.primary?.id ?? null);
}

export function stepOppPlayerV2(
  room: Room,
  p: PlayerConn,
  brain: PlayerBrainV2,
  playerIndex: number,
): AgentDecision {
  if (!p.alive) return { b: 0, a: p.aim };
  let b = 0;
  let a = p.aim;
  let w: number | undefined;
  if (p.primary && p.activeSlot !== 1) w = 1;
  else if (!p.primary && p.secondary && p.activeSlot !== 2) w = 2;

  const vis = nearestVisibleEnemy(room, p);
  const assignSite: 'A' | 'B' = playerIndex % 2 === 0 ? 'A' : 'B';

  if (p.team === 'CT') {
    if (room.bomb.mode === 'planted') {
      const bd = dist(p.pos, room.bomb.pos);
      if (bd <= 42 && (!vis || vis.d > 170)) {
        b = BTN.USE;
        a = Math.atan2(room.bomb.pos.y - p.pos.y, room.bomb.pos.x - p.pos.x);
        return { b, a, w };
      }
      b |= followPath(room, p, brain, room.bomb.pos, 'opp_defuse', false, 35);
    } else {
      const sitePos = siteCenter(room.map, assignSite) ?? p.pos;
      if (dist(p.pos, sitePos) > 70) {
        b |= followPath(room, p, brain, sitePos, `opp_hold_${assignSite}`, false, 35);
      }
    }
  } else {
    const sitePos = siteCenter(room.map, assignSite) ?? p.pos;
    if (room.bomb.mode === 'dropped' && (!vis || vis.d > 220)) {
      b |= followPath(room, p, brain, room.bomb.pos, 'opp_bomb_drop', false, 35);
    } else if (room.bomb.mode === 'planted') {
      if (dist(p.pos, room.bomb.pos) > 95) {
        b |= followPath(room, p, brain, room.bomb.pos, 'opp_guard', false, 35);
      }
    } else if (p.hasBomb && inSite(room.map, assignSite, p.pos)) {
      b = BTN.USE;
      return { b, a, w };
    } else if (dist(p.pos, sitePos) > 55) {
      b |= followPath(room, p, brain, sitePos, `opp_push_${assignSite}`, false, 35);
    }
  }

  if (vis) {
    const jitter = Math.sin(room.tick * 0.37 + p.id * 1.9) * 0.018;
    a = Math.atan2(vis.enemy.pos.y - p.pos.y, vis.enemy.pos.x - p.pos.x) + jitter;
    if (vis.d < 780) {
      const wid = p.activeSlot === 1 && p.primary ? p.primary.id : p.secondary?.id ?? (p.team === 'T' ? 'glock' : 'usp');
      const isAuto = WEAPONS[wid]?.auto ?? false;
      if (isAuto || (p.prevButtons & BTN.ATTACK) === 0) b |= BTN.ATTACK;
    }
  } else {
    const slot = p.activeSlot === 1 ? p.primary : p.activeSlot === 2 ? p.secondary : null;
    if (slot && p.reloadEndTick === 0 && slot.reserve > 0 && slot.ammo <= 3) b |= BTN.RELOAD;
    if (brain.path.length > 0) a = Math.atan2(brain.path[0].y - p.pos.y, brain.path[0].x - p.pos.x);
  }

  return { b, a, w };
}
