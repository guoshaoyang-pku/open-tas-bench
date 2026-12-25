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

export interface TPolicyConfig {
  name: string;
  buyMode: 'none' | 'pistol_armor' | 'full_eco' | 'force_rifle' | 'smart_tas';
  siteStrategy: 'A' | 'B' | 'split_AB';
  stopToShoot: boolean;
  /** Only fire when enemy is closer than this distance (px). */
  maxFireDist: number;
  /** Reload when magazine ratio is at or below this and no enemy is visible. */
  reloadThreshold: number;
  /** Stop moving (counter-strafe) while firing if bloom is above this. */
  maxBloomToMoveFire: number;
  /** Walk-peek near sites to keep spread low. */
  walkNearSiteDist: number;
  /** Prioritize bomb plant immediately once inside site. */
  aggressivePlant: boolean;
  /** Engage with knife only at point blank. */
  knifeRange: number;
  /** Use smoke/flash grenades when entering site if owned. */
  useUtility: boolean;
  /** Minimum burst gap (ticks) to let bloom decay when far. */
  farTapInterval: number;
  /** Distance threshold (px) for tap-firing instead of spraying. */
  farTapDist: number;
}

export const BASELINE_T_POLICY: TPolicyConfig = {
  name: 'baseline_pistol_rush',
  buyMode: 'none',
  siteStrategy: 'B',
  stopToShoot: false,
  maxFireDist: 1600,
  reloadThreshold: 0.0,
  maxBloomToMoveFire: 99,
  walkNearSiteDist: 0,
  aggressivePlant: false,
  knifeRange: 0,
  useUtility: false,
  farTapInterval: 1,
  farTapDist: 9999,
};

export interface PlayerBrain {
  seq: number;
  path: Vec2[];
  pathGoalKey: string;
  lastPathTick: number;
  boughtRound: number;
  thrownThisRound: boolean;
}

export function createBrain(): PlayerBrain {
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

function nearestAliveEnemy(room: Room, p: PlayerConn): PlayerConn | null {
  let best: PlayerConn | null = null;
  let bestD = Infinity;
  for (const other of room.players.values()) {
    if (!other.alive || other.team === p.team) continue;
    const d = dist(p.pos, other.pos);
    if (d < bestD) {
      bestD = d;
      best = other;
    }
  }
  return best;
}

function moveButtonsToward(pos: Vec2, target: Vec2, walk: boolean): number {
  const dx = target.x - pos.x;
  const dy = target.y - pos.y;
  let b = 0;
  if (dx > 6) b |= BTN.RIGHT;
  else if (dx < -6) b |= BTN.LEFT;
  if (dy > 6) b |= BTN.DOWN;
  else if (dy < -6) b |= BTN.UP;
  if (walk && b !== 0) b |= BTN.WALK;
  return b;
}

function followPath(
  room: Room,
  p: PlayerConn,
  brain: PlayerBrain,
  goal: Vec2,
  goalKey: string,
  walk: boolean,
): number {
  if (brain.pathGoalKey !== goalKey || room.tick - brain.lastPathTick >= 35 || brain.path.length === 0) {
    const raw = findPath(room.map, p.pos, goal);
    brain.path = smoothPath(room.map, p.pos, raw);
    brain.pathGoalKey = goalKey;
    brain.lastPathTick = room.tick;
  }
  while (brain.path.length > 0 && dist(p.pos, brain.path[0]) < TILE_SIZE * 0.55) {
    brain.path.shift();
  }
  const wp = brain.path[0] ?? goal;
  return moveButtonsToward(p.pos, wp, walk);
}

export function decideTeamBuys(p: PlayerConn, cfg: TPolicyConfig, roundNumber: number): string[] {
  if (cfg.buyMode === 'none') return [];
  const isT = p.team === 'T';
  const rifle = isT ? 'ak47' : 'm4a4';
  const riflePrice = isT ? 2700 : 3100;
  const ecoRifle = isT ? 'galil' : 'famas';
  const ecoPrice = isT ? 1800 : 2050;
  const smg = isT ? 'mac10' : 'mp9';
  const smgPrice = isT ? 1050 : 1250;
  const defaultPistol = isT ? 'glock' : 'usp';

  if (cfg.buyMode === 'pistol_armor') {
    const items: string[] = [];
    if (p.money >= 650 && p.armor < 100) items.push('kevlar');
    if (p.money >= 700 && (!p.secondary || p.secondary.id === defaultPistol)) items.push('deagle');
    return items;
  }
  if (cfg.buyMode === 'force_rifle') {
    const items: string[] = [];
    if (!p.primary) {
      if (p.money >= riflePrice) items.push(rifle);
      else if (p.money >= ecoPrice) items.push(ecoRifle);
      else if (p.money >= smgPrice) items.push(smg);
      else if (p.money >= 700 && (!p.secondary || p.secondary.id === defaultPistol)) items.push('deagle');
    }
    items.push('kevlar', 'helmet');
    if (!isT && !p.hasKit) items.push('kit');
    if (cfg.useUtility) items.push('smoke', 'flash');
    return items;
  }
  if (cfg.buyMode === 'full_eco') {
    if (roundNumber === 1 || roundNumber === 13) return ['kevlar'];
    if (p.money >= riflePrice + 1000) {
      return [rifle, 'kevlar', 'helmet', ...(!isT && !p.hasKit ? ['kit'] : []), ...(cfg.useUtility ? ['smoke', 'flash'] : [])];
    }
    if (p.money >= ecoPrice + 1000 && !p.primary) return [ecoRifle, 'kevlar', 'helmet'];
    return [];
  }
  // smart_tas
  const items: string[] = [];
  if (roundNumber === 1 || roundNumber === 13) {
    if (p.id % 2 === 0 && p.money >= 700) items.push('deagle');
    else if (p.money >= 650) items.push('kevlar');
    return items;
  }
  const heldPrimary = p.primary?.id ?? null;
  if (!heldPrimary || heldPrimary === 'mac10' || heldPrimary === 'mp9') {
    if (p.money >= riflePrice) items.push(rifle);
    else if (!heldPrimary && p.money >= ecoPrice) items.push(ecoRifle);
    else if (!heldPrimary && p.money >= smgPrice) items.push(smg);
    else if (!heldPrimary && p.money >= 700 && (!p.secondary || p.secondary.id === defaultPistol)) items.push('deagle');
  }
  items.push('kevlar', 'helmet');
  if (!isT && !p.hasKit) items.push('kit');
  if (cfg.useUtility) items.push('flash', 'smoke');
  return items;
}

export interface AgentDecision {
  b: number;
  a: number;
  w?: number;
}

export function stepControlledPlayer(
  room: Room,
  p: PlayerConn,
  brain: PlayerBrain,
  cfg: TPolicyConfig,
  playerIndex: number,
): AgentDecision {
  if (!p.alive) return { b: 0, a: p.aim };

  let targetSite: 'A' | 'B' = 'A';
  if (cfg.siteStrategy === 'B') targetSite = 'B';
  else if (cfg.siteStrategy === 'split_AB') targetSite = playerIndex % 2 === 0 ? 'A' : 'B';

  const sitePos = siteCenter(room.map, targetSite) ?? p.pos;
  const vis = nearestVisibleEnemy(room, p);
  let b = 0;
  let a = p.aim;
  let w: number | undefined;

  if (p.primary && p.activeSlot !== 1) w = 1;
  else if (!p.primary && p.secondary && p.activeSlot !== 2) w = 2;

  if (p.team === 'T') {
    // T-side objective logic
    if (room.bomb.mode === 'dropped' && (!vis || vis.d > 220)) {
      b |= followPath(room, p, brain, room.bomb.pos, 'bomb_drop', false);
    } else if (room.bomb.mode === 'planted') {
      if (dist(p.pos, room.bomb.pos) > 95) {
        b |= followPath(room, p, brain, room.bomb.pos, 'guard_bomb', false);
      }
    } else if (p.hasBomb && (cfg.aggressivePlant || !vis || vis.d > 260) && inSite(room.map, targetSite, p.pos)) {
      b = BTN.USE;
      return { b, a, w };
    } else {
      const walk =
        cfg.walkNearSiteDist > 0 &&
        dist(p.pos, sitePos) < cfg.walkNearSiteDist &&
        (!vis || vis.d > 140);
      if (dist(p.pos, sitePos) > 48) {
        b |= followPath(room, p, brain, sitePos, `site_${targetSite}`, walk);
      } else if (!p.hasBomb && !vis) {
        const e = nearestAliveEnemy(room, p);
        if (e) b |= followPath(room, p, brain, e.pos, `hunt_${e.id}`, false);
      }
    }
  } else {
    // CT-side objective logic (after halftime side swap)
    if (room.bomb.mode === 'planted') {
      const bd = dist(p.pos, room.bomb.pos);
      if (bd <= 42 && (!vis || vis.d > 170)) {
        b = BTN.USE;
        a = Math.atan2(room.bomb.pos.y - p.pos.y, room.bomb.pos.x - p.pos.x);
        return { b, a, w };
      }
      b |= followPath(room, p, brain, room.bomb.pos, 'tas_defuse', false);
    } else if (dist(p.pos, sitePos) > 60) {
      const walk =
        cfg.walkNearSiteDist > 0 &&
        dist(p.pos, sitePos) < cfg.walkNearSiteDist &&
        (!vis || vis.d > 140);
      b |= followPath(room, p, brain, sitePos, `tas_hold_${targetSite}`, walk);
    } else if (!vis) {
      const e = nearestAliveEnemy(room, p);
      if (e) b |= followPath(room, p, brain, e.pos, `tas_hunt_${e.id}`, false);
    }
  }

  // Combat
  if (vis) {
    a = Math.atan2(vis.enemy.pos.y - p.pos.y, vis.enemy.pos.x - p.pos.x);
    if (cfg.useUtility && !brain.thrownThisRound && p.nades.length > 0 && vis.d > 180 && vis.d < 520) {
      brain.thrownThisRound = true;
      return { b, a, w: 4 };
    }
    if (p.activeSlot === 4 && p.nades.length > 0 && brain.thrownThisRound) {
      return { b, a, w: undefined };
    }
    if (cfg.stopToShoot && vis.d <= cfg.maxFireDist) {
      if (p.bloom > cfg.maxBloomToMoveFire || vis.d > 120) {
        b = 0; // stop moving to eliminate spreadMove inaccuracy
      }
    }
    if (vis.d <= cfg.maxFireDist) {
      const shouldTap = vis.d >= cfg.farTapDist && cfg.farTapInterval > 1;
      const fireTickOk = !shouldTap || room.tick % cfg.farTapInterval === 0;
      if (fireTickOk) {
        if (cfg.knifeRange > 0 && vis.d <= cfg.knifeRange) {
          w = 3;
          b |= BTN.ATTACK;
        } else {
          const wid = p.activeSlot === 1 && p.primary ? p.primary.id : p.secondary?.id ?? (p.team === 'T' ? 'glock' : 'usp');
          const isAuto = WEAPONS[wid]?.auto ?? false;
          if (isAuto || (p.prevButtons & BTN.ATTACK) === 0) {
            b |= BTN.ATTACK;
          }
        }
      }
    }
  } else {
    const slot = p.activeSlot === 1 ? p.primary : p.activeSlot === 2 ? p.secondary : null;
    if (slot && cfg.reloadThreshold > 0 && p.reloadEndTick === 0 && slot.reserve > 0) {
      const maxMag = WEAPONS[slot.id]?.magazine ?? 20;
      if (slot.ammo / maxMag <= cfg.reloadThreshold) {
        b |= BTN.RELOAD;
      }
    }
    if (brain.path.length > 0) {
      a = Math.atan2(brain.path[0].y - p.pos.y, brain.path[0].x - p.pos.x);
    }
  }

  return { b, a, w };
}

/** Deterministic opponent AI (fixed across baseline and TAS runs for fair comparison). */
export function decideOppBuys(p: PlayerConn): string[] {
  return decideBotBuys(p.money, p.team, p.hasKit, p.primary?.id ?? null);
}

export function stepOppPlayer(
  room: Room,
  p: PlayerConn,
  brain: PlayerBrain,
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
      b |= followPath(room, p, brain, room.bomb.pos, 'opp_defuse', false);
    } else {
      const sitePos = siteCenter(room.map, assignSite) ?? p.pos;
      if (dist(p.pos, sitePos) > 70) {
        b |= followPath(room, p, brain, sitePos, `opp_hold_${assignSite}`, false);
      }
    }
  } else {
    // Opponent on T side after halftime
    const sitePos = siteCenter(room.map, assignSite) ?? p.pos;
    if (room.bomb.mode === 'dropped' && (!vis || vis.d > 220)) {
      b |= followPath(room, p, brain, room.bomb.pos, 'opp_bomb_drop', false);
    } else if (room.bomb.mode === 'planted') {
      if (dist(p.pos, room.bomb.pos) > 95) {
        b |= followPath(room, p, brain, room.bomb.pos, 'opp_guard', false);
      }
    } else if (p.hasBomb && inSite(room.map, assignSite, p.pos)) {
      b = BTN.USE;
      return { b, a, w };
    } else if (dist(p.pos, sitePos) > 55) {
      b |= followPath(room, p, brain, sitePos, `opp_push_${assignSite}`, false);
    }
  }

  if (vis) {
    // Fair deterministic competitive opponent aim (minimal micro-sway, full cadence)
    const jitter = Math.sin(room.tick * 0.37 + p.id * 1.9) * 0.018;
    a = Math.atan2(vis.enemy.pos.y - p.pos.y, vis.enemy.pos.x - p.pos.x) + jitter;
    if (vis.d < 780) {
      const wid = p.activeSlot === 1 && p.primary ? p.primary.id : p.secondary?.id ?? (p.team === 'T' ? 'glock' : 'usp');
      const isAuto = WEAPONS[wid]?.auto ?? false;
      if (isAuto || (p.prevButtons & BTN.ATTACK) === 0) {
        b |= BTN.ATTACK;
      }
    }
  } else {
    const slot = p.activeSlot === 1 ? p.primary : p.activeSlot === 2 ? p.secondary : null;
    if (slot && p.reloadEndTick === 0 && slot.reserve > 0 && slot.ammo <= 3) {
      b |= BTN.RELOAD;
    }
    if (brain.path.length > 0) {
      a = Math.atan2(brain.path[0].y - p.pos.y, brain.path[0].x - p.pos.x);
    }
  }

  return { b, a, w };
}
