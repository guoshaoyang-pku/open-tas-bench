import { bit, quantize, type Action, type InputFrame } from '@core/input/actions';
import { mem, type Entity } from '@core/actors/entity';
import type { Sim } from '@core/sim/sim';
import { createScenarioSim, encodeRle, computeHashes, TICK_RATE_HZ, type RunResult } from './adapter';
import type { BossScenario } from './scenarios';

export type SolverMode = 'baseline' | 'tas';

interface CtrlParams {
  /** Minimum ticks between sword swings. */
  swordGap: number;
  /** Desired distance when rushing a vulnerable boss. */
  strikeDist: number;
  /** Whether to roll to close distance faster / dodge. */
  useRoll: boolean;
  /** Whether to pre-place bomb on bubbling mound before rear / pre-aim arrow on frame 1 of lower. */
  predictive: boolean;
  /** Whether to steer around hazards / root spikes / projectiles. */
  dodge: boolean;
  /** Desired standoff distance from King when baiting `lower`. */
  kingBaitDist: number;
  /** Bulb stun order for Rótvættr (indices of left, right, bottom). */
  bulbOrder: readonly number[];
  /** Whether to slash biters/archers or ignore them to race boss. */
  killAdds: boolean;
  /** Extra ticks to hold aim before shooting arrow / throwing boomerang. */
  aimDelay: number;
  /** Offset distance from Lindormr mound when dropping bomb. */
  bombDist: number;
}

export const BASELINE_PARAMS: Readonly<Record<string, CtrlParams>> = {
  d1_rotvaettr: {
    swordGap: 20,
    strikeDist: 28,
    useRoll: false,
    predictive: false,
    dodge: false,
    kingBaitDist: 90,
    bulbOrder: [0, 1, 2],
    killAdds: true,
    aimDelay: 12,
    bombDist: 24,
  },
  d2_lindormr: {
    swordGap: 20,
    strikeDist: 28,
    useRoll: false,
    predictive: false,
    dodge: false,
    kingBaitDist: 90,
    bulbOrder: [0, 1, 2],
    killAdds: false,
    aimDelay: 12,
    bombDist: 28,
  },
  d3_haugkonungr: {
    swordGap: 20,
    strikeDist: 30,
    useRoll: false,
    predictive: false,
    dodge: false,
    kingBaitDist: 96,
    bulbOrder: [0, 1, 2],
    killAdds: true,
    aimDelay: 10,
    bombDist: 24,
  },
};

export interface SolverCandidate {
  readonly label: string;
  readonly params: CtrlParams;
}

export function getTasCandidates(scenarioId: string): SolverCandidate[] {
  if (scenarioId === 'd1_rotvaettr') {
    const out: SolverCandidate[] = [];
    for (const bulbOrder of [
      [2, 0, 1],
      [2, 1, 0],
      [0, 2, 1],
      [1, 2, 0],
    ]) {
      for (const useRoll of [true, false]) {
        for (const strikeDist of [20, 26, 32]) {
          for (const swordGap of [8, 10, 12, 14]) {
            out.push({
              label: `ord=${bulbOrder.join('')}_roll=${useRoll}_d=${strikeDist}_sg=${swordGap}`,
              params: {
                swordGap,
                strikeDist,
                useRoll,
                predictive: true,
                dodge: true,
                kingBaitDist: 70,
                bulbOrder,
                killAdds: false,
                aimDelay: 0,
                bombDist: 24,
              },
            });
          }
        }
      }
    }
    return out;
  }
  if (scenarioId === 'd2_lindormr') {
    const out: SolverCandidate[] = [];
    for (const bombDist of [18, 22, 26, 30]) {
      for (const useRoll of [true, false]) {
        for (const strikeDist of [20, 26, 32]) {
          for (const swordGap of [8, 10, 12, 14]) {
            out.push({
              label: `bd=${bombDist}_roll=${useRoll}_d=${strikeDist}_sg=${swordGap}`,
              params: {
                swordGap,
                strikeDist,
                useRoll,
                predictive: true,
                dodge: true,
                kingBaitDist: 70,
                bulbOrder: [0, 1, 2],
                killAdds: false,
                aimDelay: 0,
                bombDist,
              },
            });
          }
        }
      }
    }
    return out;
  }
  // d3_haugkonungr
  const out: SolverCandidate[] = [];
  for (const kingBaitDist of [60, 74, 88, 102]) {
    for (const useRoll of [true, false]) {
      for (const strikeDist of [20, 26, 32]) {
        for (const swordGap of [8, 10, 12, 14]) {
          out.push({
            label: `bait=${kingBaitDist}_roll=${useRoll}_d=${strikeDist}_sg=${swordGap}`,
            params: {
              swordGap,
              strikeDist,
              useRoll,
              predictive: true,
              dodge: true,
              kingBaitDist,
              bulbOrder: [0, 1, 2],
              killAdds: false,
              aimDelay: 0,
              bombDist: 24,
            },
          });
        }
      }
    }
  }
  return out;
}

class FrameBuilder {
  private held = 0;
  private pressed = 0;
  mx = 0;
  my = 0;
  press(a: Action): void {
    const b = bit(a);
    this.held |= b;
    this.pressed |= b;
  }
  hold(a: Action): void {
    this.held |= bit(a);
  }
  moveDir(dx: number, dy: number): void {
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) {
      this.mx = 0;
      this.my = 0;
      return;
    }
    this.mx = quantize(dx / len);
    this.my = quantize(dy / len);
    // Also set cardinal bits for straightDir consistency
    if (Math.abs(dx) >= Math.abs(dy)) {
      if (dx > 0) this.hold('right');
      else if (dx < 0) this.hold('left');
    } else {
      if (dy > 0) this.hold('down');
      else if (dy < 0) this.hold('up');
    }
  }
  moveCardinal(dx: number, dy: number): void {
    if (Math.abs(dx) >= Math.abs(dy)) {
      const s = dx >= 0 ? 1 : -1;
      this.mx = s;
      this.my = 0;
      this.hold(s > 0 ? 'right' : 'left');
    } else {
      const s = dy >= 0 ? 1 : -1;
      this.mx = 0;
      this.my = s;
      this.hold(s > 0 ? 'down' : 'up');
    }
  }
  build(prevHeld: number): InputFrame {
    const released = prevHeld & ~this.held;
    return {
      held: this.held,
      pressed: this.pressed,
      released,
      mx: this.mx,
      my: this.my,
    };
  }
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function stepRotvaettr(
  sim: Sim,
  boss: Entity,
  p: CtrlParams,
  tick: number,
  memState: Record<string, number>,
): FrameBuilder {
  const fb = new FrameBuilder();
  const hx = sim.hero.pos.x;
  const hy = sim.hero.pos.y;
  const bx = boss.pos.x;
  const by = boss.pos.y;

  // Dodge erupting root spikes in phase 2
  if (p.dodge) {
    const spike = sim.enemies.find(
      (e) => e.def === 'root_spike' && (e.fsm.s === 'tell' || e.fsm.s === 'erupt') && dist(hx, hy, e.pos.x, e.pos.y) < 30,
    );
    if (spike) {
      const sx = hx - spike.pos.x;
      const sy = hy - spike.pos.y;
      fb.moveDir(sx || 1, sy || 0);
      if (p.useRoll) fb.press('roll');
      return fb;
    }
  }

  // Optionally clear root_biters for baseline
  if (p.killAdds) {
    const biter = sim.enemies.find((e) => e.def === 'root_biter');
    if (biter && dist(hx, hy, biter.pos.x, biter.pos.y) < 90) {
      const dx = biter.pos.x - hx;
      const dy = biter.pos.y - hy;
      const d = Math.hypot(dx, dy);
      if (d > p.strikeDist) {
        fb.moveDir(dx, dy);
      } else {
        fb.moveCardinal(dx, dy);
        if (tick - (memState.lastSword ?? -999) >= p.swordGap) {
          fb.press('sword');
          memState.lastSword = tick;
        }
      }
      return fb;
    }
  }

  // When boss core is open, rush in and slash!
  if (boss.fsm.s === 'open') {
    const dx = bx - hx;
    const dy = (by + 10) - hy;
    const d = Math.hypot(dx, dy);
    if (d > p.strikeDist) {
      fb.moveDir(dx, dy);
      if (p.useRoll && d > 52 && tick - (memState.lastRoll ?? -999) >= 26) {
        fb.press('roll');
        memState.lastRoll = tick;
      }
    } else {
      fb.moveCardinal(dx, dy);
      if (tick - (memState.lastSword ?? -999) >= p.swordGap) {
        fb.press('sword');
        memState.lastSword = tick;
      }
    }
    return fb;
  }

  // Otherwise stun unstunned rot_bulbs with boomerang (slot 0 = item1)
  const bulbs = sim.enemies.filter((e) => e.def === 'rot_bulb');
  // Sort bulbs by bulbOrder (left, right, bottom relative to boss)
  const sortedBulbs = [...bulbs].sort((a, b) => {
    const idx = (e: Entity) => (e.pos.x < bx - 40 ? 0 : e.pos.x > bx + 40 ? 1 : 2);
    return p.bulbOrder.indexOf(idx(a)) - p.bulbOrder.indexOf(idx(b));
  });
  // After a phase roar, mem.armed is 0 until at least one bulb wakes up — never keep all 3 perma-stunned!
  const armed = mem(boss, 'armed') === 1;
  const unstunned = sortedBulbs.filter((b) => mem(b, 'stun') <= 0);
  const target = armed
    ? unstunned[0]
    : unstunned[0];
  // If unarmed and all bulbs are still stunned, pre-position beside the soonest-to-wake bulb so we re-stun on frame 1!
  if (!armed && unstunned.length === 0) {
    const soonest = [...sortedBulbs].sort((a, b) => mem(a, 'stun') - mem(b, 'stun'))[0];
    if (soonest) {
      const dx = soonest.pos.x - hx;
      const dy = soonest.pos.y - hy;
      const d = Math.hypot(dx, dy);
      if (d > 48) {
        fb.moveDir(dx, dy);
        if (p.useRoll && d > 80 && tick - (memState.lastRoll ?? -999) >= 26) {
          fb.press('roll');
          memState.lastRoll = tick;
        }
      } else {
        fb.moveCardinal(dx, dy);
      }
    }
    return fb;
  }

  if (target) {
    const dx = target.pos.x - hx;
    const dy = target.pos.y - hy;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    const d = Math.hypot(dx, dy);
    const boomOut = sim.actors.some((a) => a.def === 'boomerang');
    const aligned = adx < 14 || ady < 14;
    const range = p.predictive ? 170 : 120;

    if (aligned && d <= range && !boomOut) {
      fb.moveCardinal(dx, dy);
      if (tick - (memState.lastBoom ?? -999) >= 12 + p.aimDelay) {
        fb.press('item1');
        memState.lastBoom = tick;
      }
    } else {
      // Move to align on whichever axis is closer to zero (or into range)
      if (d > range - 10) {
        fb.moveDir(dx, dy);
        if (p.useRoll && d > 85 && tick - (memState.lastRoll ?? -999) >= 28) {
          fb.press('roll');
          memState.lastRoll = tick;
        }
      } else if (adx < ady) {
        fb.moveDir(dx, 0);
      } else {
        fb.moveDir(0, dy);
      }
    }
    return fb;
  }

  // All bulbs stunned -> pre-position right below boss core!
  const dx = bx - hx;
  const dy = (by + 20) - hy;
  if (Math.hypot(dx, dy) > 8) {
    fb.moveDir(dx, dy);
    if (p.useRoll && Math.hypot(dx, dy) > 55 && tick - (memState.lastRoll ?? -999) >= 28) {
      fb.press('roll');
      memState.lastRoll = tick;
    }
  }
  return fb;
}

function stepLindormr(
  sim: Sim,
  boss: Entity,
  p: CtrlParams,
  tick: number,
  memState: Record<string, number>,
): FrameBuilder {
  const fb = new FrameBuilder();
  const hx = sim.hero.pos.x;
  const hy = sim.hero.pos.y;
  const bx = boss.pos.x;
  const by = boss.pos.y;
  const bs = boss.fsm.s;

  // Dodge charge in phase 2
  if (p.dodge && (bs === 'coil' || bs === 'charge')) {
    const dx = hx - bx;
    const dy = hy - by;
    // Strafe perpendicular to boss-hero line
    fb.moveDir(-dy || 1, dx || 0);
    if (p.useRoll && dist(hx, hy, bx, by) < 70 && tick - (memState.lastRoll ?? -999) >= 24) {
      fb.press('roll');
      memState.lastRoll = tick;
    }
    return fb;
  }

  // Flush/dazed -> rush in and slash!
  if (bs === 'flushed' || bs === 'dazed') {
    const dx = bx - hx;
    const dy = by - hy;
    const d = Math.hypot(dx, dy);
    if (d > p.strikeDist) {
      fb.moveDir(dx, dy);
      if (p.useRoll && d > 48 && tick - (memState.lastRoll ?? -999) >= 24) {
        fb.press('roll');
        memState.lastRoll = tick;
      }
    } else {
      fb.moveCardinal(dx, dy);
      if (tick - (memState.lastSword ?? -999) >= p.swordGap) {
        fb.press('sword');
        memState.lastSword = tick;
      }
    }
    return fb;
  }

  // Hidden/rear/ripple -> move to Lindormr's actual mound & drop bomb (slot 0 = item1)
  const inIdx = mem(boss, 'in');
  const targetMound = sim.enemies.find((e) => e.def === 'lind_mound' && mem(e, 'spot') === inIdx);
  const tx = targetMound ? targetMound.pos.x : bx;
  const ty = targetMound ? targetMound.pos.y : by;
  const dx = tx - hx;
  const dy = ty - hy;
  const d = Math.hypot(dx, dy);
  const activeBomb = sim.actors.find((a) => a.def === 'bomb' && dist(a.pos.x, a.pos.y, tx, ty) < 42);
  const hasBombs = (sim.state.inv.items.bombs ?? 0) > 0;

  if (activeBomb) {
    // Stay safe outside blast radius (38px) but close enough to rush in!
    const bd = dist(hx, hy, activeBomb.pos.x, activeBomb.pos.y);
    if (bd < 46 && p.dodge) {
      fb.moveDir(hx - activeBomb.pos.x, hy - activeBomb.pos.y);
    } else if (bd > 64) {
      fb.moveDir(tx - hx, ty - hy);
    }
    return fb;
  }

  if (hasBombs && (bs === 'hidden' || bs === 'rear' || (p.predictive && bs === 'ripple'))) {
    if (d <= p.bombDist) {
      fb.moveCardinal(dx, dy);
      if (tick - (memState.lastBomb ?? -999) >= (p.predictive ? 16 : 40)) {
        fb.press('item1');
        memState.lastBomb = tick;
      }
    } else {
      fb.moveDir(dx, dy);
      if (p.useRoll && d > 70 && tick - (memState.lastRoll ?? -999) >= 26) {
        fb.press('roll');
        memState.lastRoll = tick;
      }
    }
    return fb;
  }

  // Fallback: drift toward arena center or smash bomb_pot if out of bombs
  if (!hasBombs) {
    const pot = sim.actors.find((a) => a.def === 'bomb_pot');
    if (pot) {
      const pdx = pot.pos.x - hx;
      const pdy = pot.pos.y - hy;
      if (Math.hypot(pdx, pdy) > 22) fb.moveDir(pdx, pdy);
      else {
        fb.moveCardinal(pdx, pdy);
        fb.press('sword');
      }
      return fb;
    }
  }
  if (dist(hx, hy, 320, 180) > 24) fb.moveDir(320 - hx, 180 - hy);
  return fb;
}

function stepKing(
  sim: Sim,
  boss: Entity,
  p: CtrlParams,
  tick: number,
  memState: Record<string, number>,
): FrameBuilder {
  const fb = new FrameBuilder();
  const hx = sim.hero.pos.x;
  const hy = sim.hero.pos.y;
  const bx = boss.pos.x;
  const by = boss.pos.y;
  const dx = bx - hx;
  const dy = by - hy;
  const d = Math.hypot(dx, dy);
  const bs = boss.fsm.s;

  // Wake him immediately
  if (bs === 'throne') {
    fb.moveDir(dx, dy);
    if (p.useRoll && d > 64 && tick - (memState.lastRoll ?? -999) >= 26) {
      fb.press('roll');
      memState.lastRoll = tick;
    }
    return fb;
  }

  // Fallen -> rush in and unleash sword!
  if (bs === 'fallen') {
    if (d > p.strikeDist) {
      fb.moveDir(dx, dy);
      if (p.useRoll && d > 48 && tick - (memState.lastRoll ?? -999) >= 22) {
        fb.press('roll');
        memState.lastRoll = tick;
      }
    } else {
      fb.moveCardinal(dx, dy);
      if (tick - (memState.lastSword ?? -999) >= p.swordGap) {
        fb.press('sword');
        memState.lastSword = tick;
      }
    }
    return fb;
  }

  // Crown exposed during `lower` or `charge` -> shoot arrow straight at him!
  if ((bs === 'lower' || bs === 'charge') && (sim.state.inv.items.arrows ?? 0) > 0) {
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    const aligned = adx < 16 || ady < 16;
    if (aligned) {
      fb.moveCardinal(dx, dy);
      if (tick - (memState.lastArrow ?? -999) >= 12 + p.aimDelay) {
        fb.press('item1');
        memState.lastArrow = tick;
      }
      return fb;
    }
    // Sidestep to align cleanly before firing
    if (adx < ady) fb.moveDir(dx, 0);
    else fb.moveDir(0, dy);
    return fb;
  }

  // Optionally fight archers (baseline)
  if (p.killAdds) {
    const add = sim.enemies.find((e) => e.def === 'bogdraugr');
    if (add && dist(hx, hy, add.pos.x, add.pos.y) < 100) {
      const ax = add.pos.x - hx;
      const ay = add.pos.y - hy;
      if (Math.hypot(ax, ay) > p.strikeDist) fb.moveDir(ax, ay);
      else {
        fb.moveCardinal(ax, ay);
        if (tick - (memState.lastSword ?? -999) >= p.swordGap) {
          fb.press('sword');
          memState.lastSword = tick;
        }
      }
      return fb;
    }
  }

  // Dodge axe hurl/sweep when close
  if (p.dodge && (bs === 'tell' || bs === 'sweep' || bs === 'aim' || bs === 'hurl')) {
    fb.moveDir(-dy || 1, dx || 0);
    if (p.useRoll && d < 64 && tick - (memState.lastRoll ?? -999) >= 26) {
      fb.press('roll');
      memState.lastRoll = tick;
    }
    return fb;
  }

  // Stay aligned on an axis at `kingBaitDist` so arrow hits frame 1 of `lower`!
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  if (d < p.kingBaitDist - 14) {
    fb.moveDir(-dx, -dy);
  } else if (d > p.kingBaitDist + 24) {
    fb.moveDir(dx, dy);
  } else if (p.predictive && adx > 10 && ady > 10) {
    if (adx < ady) fb.moveDir(dx, 0);
    else fb.moveDir(0, dy);
  } else {
    // Keep facing him
    fb.moveCardinal(dx, dy);
  }
  return fb;
}

export function runWithParams(
  repoRoot: string,
  sc: BossScenario,
  params: CtrlParams,
  seedOverride?: number,
): RunResult {
  const sim = createScenarioSim(repoRoot, sc, seedOverride);
  const hpStart = sim.hero.hp;
  const maxHp = sim.hero.maxHp;
  let bossMaxHp = 24;
  let bossHpEnd = 24;
  let prevHp = hpStart;
  let damageTaken = 0;
  let deaths = 0;
  let cleared = false;
  let prevHeld = 0;
  const frames: InputFrame[] = [];
  const memState: Record<string, number> = {};

  for (let tick = 0; tick < sc.maxTicks; tick++) {
    const boss = sim.enemies.find((e) => e.def === sc.bossId);
    let fb = new FrameBuilder();
    if (boss) {
      bossMaxHp = boss.maxHp;
      bossHpEnd = boss.hp;
      if (sc.bossId === 'rotvaettr') fb = stepRotvaettr(sim, boss, params, tick, memState);
      else if (sc.bossId === 'lindormr') fb = stepLindormr(sim, boss, params, tick, memState);
      else if (sc.bossId === 'haugkonungr') fb = stepKing(sim, boss, params, tick, memState);
    }
    const f = fb.build(prevHeld);
    prevHeld = f.held;
    frames.push(f);
    sim.step(f);
    if (sim.hero.hp < prevHp) damageTaken += prevHp - sim.hero.hp;
    prevHp = sim.hero.hp;
    if (sim.state.flags[sc.bossFlag] === true) {
      bossHpEnd = 0;
      cleared = true;
      break;
    }
    if (sim.mode === 'over' || sim.hero.hp <= 0) {
      deaths += 1;
      break;
    }
  }

  const actions = encodeRle(frames);
  const ticks = frames.length;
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
