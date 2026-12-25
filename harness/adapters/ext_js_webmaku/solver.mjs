import {
  BIT_LEFT,
  BIT_RIGHT,
  BIT_UP,
  BIT_DOWN,
  BIT_SHOOT,
  BIT_FOCUS,
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
} from "./adapter.mjs";

const MOVE_DIRS = [
  0,
  BIT_LEFT,
  BIT_RIGHT,
  BIT_UP,
  BIT_DOWN,
  BIT_LEFT | BIT_UP,
  BIT_RIGHT | BIT_UP,
  BIT_LEFT | BIT_DOWN,
  BIT_RIGHT | BIT_DOWN,
];

export function createIdleShootPolicy() {
  return () => BIT_SHOOT;
}

export function createScriptedSweepPolicy() {
  return (state) => {
    const t = Math.floor(state.frame / 70) % 2;
    return (t === 0 ? BIT_LEFT : BIT_RIGHT) | BIT_SHOOT;
  };
}

/**
 * Fast rolling-horizon beam search + potential-field bullet-dodging TAS solver.
 * Projects all active enemy bullets linearly (exact for oensed/webmaku ballistic bullets)
 * with zero per-node bullet-array allocations, allowing deep lookahead (horizon 16-20).
 */
export function createTasSolver(userOpts = {}) {
  const opts = {
    horizon: userOpts.horizon ?? 16,
    beamWidth: userOpts.beamWidth ?? 16,
    shootAlways: userOpts.shootAlways ?? true,
    useFocus: userOpts.useFocus ?? true,
    alignWeightX: userOpts.alignWeightX ?? 0.45,
    alignWeightY: userOpts.alignWeightY ?? 0.14,
    targetY: userOpts.targetY ?? 640,
    potWeight: userOpts.potWeight ?? 22.0,
    grazeWeight: userOpts.grazeWeight ?? 8.0,
    grazeMagnet: userOpts.grazeMagnet ?? 0.0,
    safePad: userOpts.safePad ?? 20,
    dangerPad: userOpts.dangerPad ?? 64,
    wallMarginX: userOpts.wallMarginX ?? 48,
    wallMarginTop: userOpts.wallMarginTop ?? 250,
    wallMarginBot: userOpts.wallMarginBot ?? 52,
  };

  function chooseAction(rootState, cfg) {
    const px0 = rootState.player.x;
    const py0 = rootState.player.y;
    const pHalf = rootState.player.halfHitbox;
    const margin = rootState.player.halfSprite;
    const gBox = rootState.player.grazeBox;
    const bxCenter = rootState.boss.x + rootState.boss.w * 0.5;
    const normalSpd = cfg.player.speed;
    const focusSpd = cfg.player.focusSpeed;
    const H = opts.horizon;
    const baseMask = opts.shootAlways ? BIT_SHOOT : 0;

    // Collect only bullets that could possibly interact with player within horizon H
    const maxReach = H * normalSpd + gBox + 24;
    const localBullets = [];
    const src = rootState.enemyBullets;
    for (let i = 0; i < src.length; i++) {
      const b = src[i];
      const cx0 = b.x + b.w * 0.5;
      const cy0 = b.y + b.h * 0.5;
      // Bounding check over [0, H]
      const endX = cx0 + b.vx * H;
      const endY = cy0 + b.vy * H;
      const minX = Math.min(cx0, endX) - b.w * 0.5;
      const maxX = Math.max(cx0, endX) + b.w * 0.5;
      const minY = Math.min(cy0, endY) - b.h * 0.5;
      const maxY = Math.max(cy0, endY) + b.h * 0.5;
      if (maxX < px0 - maxReach || minX > px0 + maxReach || maxY < py0 - maxReach || minY > py0 + maxReach) {
        continue;
      }
      localBullets.push({
        x: b.x, y: b.y, w: b.w, h: b.h,
        vx: b.vx, vy: b.vy, grazed: b.grazed,
      });
    }

    const numB = localBullets.length;
    const palette = (opts.useFocus && numB > 0)
      ? [
          ...MOVE_DIRS.map((m) => m | baseMask),
          ...MOVE_DIRS.map((m) => m | baseMask | BIT_FOCUS),
        ]
      : MOVE_DIRS.map((m) => m | baseMask);

    // Precompute bullet positions at each depth d=1..H into flat arrays
    const stepD = opts.beamWidth > 1 ? H : 1;
    let beam = [{ x: px0, y: py0, firstAction: -1, grazeGain: 0, val: 0 }];

    for (let d = 1; d <= stepD; d++) {
      const next = [];
      const acts = d === 1 ? palette : MOVE_DIRS.map((m) => m | baseMask);
      for (let bi = 0; bi < beam.length; bi++) {
        const node = beam[bi];
        for (let ai = 0; ai < acts.length; ai++) {
          const a = acts[ai];
          const spd = (a & BIT_FOCUS) ? focusSpd : normalSpd;
          let nx = node.x;
          let ny = node.y;
          if ((a & BIT_LEFT) && nx - margin > 0) nx -= spd;
          if ((a & BIT_RIGHT) && nx + margin < CANVAS_WIDTH) nx += spd;
          if ((a & BIT_UP) && ny - margin > 0) ny += -spd;
          if ((a & BIT_DOWN) && ny + margin < CANVAS_HEIGHT) ny += spd;

          const pHx = nx - pHalf;
          const pHy = ny - pHalf;
          const pHx2 = nx + pHalf;
          const pHy2 = ny + pHalf;
          const gX = nx - gBox;
          const gY = ny - gBox;
          const gX2 = nx + gBox;
          const gY2 = ny + gBox;

          let dead = false;
          let potPen = 0;
          let minClear = 1e9;
          let gTick = 0;
          let gMagnetBonus = 0;

          for (let j = 0; j < numB; j++) {
            const b = localBullets[j];
            const bx = b.x + b.vx * d;
            const by = b.y + b.vy * d;
            const bx2 = bx + b.w;
            const by2 = by + b.h;

            if (pHx < bx2 && pHx2 > bx && pHy < by2 && pHy2 > by) {
              dead = true;
              break;
            }
            if (!b.grazed && gX < bx2 && gX2 > bx && gY < by2 && gY2 > by) {
              gTick++;
            }

            const dx = Math.max(bx - pHx2, pHx - bx2, 0);
            const dy = Math.max(by - pHy2, pHy - by2, 0);
            const dist = Math.hypot(dx, dy);
            if (dist < minClear) minClear = dist;
            if (dist < opts.dangerPad) {
              const pen = (opts.dangerPad - dist) / opts.dangerPad;
              potPen += pen * pen * (dist < opts.safePad ? 7.0 : 1.0);
            }
            if (opts.grazeMagnet > 0 && !b.grazed && dist >= opts.safePad * 0.5 && dist <= 32) {
              gMagnetBonus += opts.grazeMagnet;
            }
          }
          if (dead) continue;

          const grazeGain = node.grazeGain + gTick;
          let val = grazeGain * opts.grazeWeight + gMagnetBonus;

          // Boss alignment & preferred Y band
          val -= Math.abs(nx - bxCenter) * opts.alignWeightX;
          val -= Math.abs(ny - opts.targetY) * opts.alignWeightY;

          // Wall penalties
          if (nx < opts.wallMarginX) val -= (opts.wallMarginX - nx) * 2.5;
          if (nx > CANVAS_WIDTH - opts.wallMarginX) val -= (nx - (CANVAS_WIDTH - opts.wallMarginX)) * 2.5;
          if (ny < opts.wallMarginTop) val -= (opts.wallMarginTop - ny) * 2.0;
          if (ny > CANVAS_HEIGHT - opts.wallMarginBot) val -= (ny - (CANVAS_HEIGHT - opts.wallMarginBot)) * 2.5;

          val -= potPen * opts.potWeight;
          if (minClear < 10) val -= (10 - minClear) * 30.0;

          next.push({
            x: nx,
            y: ny,
            firstAction: d === 1 ? a : node.firstAction,
            grazeGain,
            val,
          });
        }
      }

      if (next.length === 0) {
        // Fallback: immediate move with largest clearance
        let bestA = baseMask;
        let bestClear = -1;
        for (const a of palette) {
          const spd = (a & BIT_FOCUS) ? focusSpd : normalSpd;
          let nx = px0;
          let ny = py0;
          if ((a & BIT_LEFT) && nx - margin > 0) nx -= spd;
          if ((a & BIT_RIGHT) && nx + margin < CANVAS_WIDTH) nx += spd;
          if ((a & BIT_UP) && ny - margin > 0) ny -= spd;
          if ((a & BIT_DOWN) && ny + margin < CANVAS_HEIGHT) ny += spd;
          let minC = 1e9;
          for (let j = 0; j < numB; j++) {
            const b = localBullets[j];
            const bx = b.x + b.vx;
            const by = b.y + b.vy;
            const dx = Math.max(bx - (nx + pHalf), (nx - pHalf) - (bx + b.w), 0);
            const dy = Math.max(by - (ny + pHalf), (ny - pHalf) - (by + b.h), 0);
            const dist = Math.hypot(dx, dy);
            if (dist < minC) minC = dist;
          }
          if (minC > bestClear) {
            bestClear = minC;
            bestA = a;
          }
        }
        return bestA;
      }

      next.sort((a, b) => b.val - a.val);
      // Deduplicate roughly by (quantized x, y) so beam covers diverse escape lanes
      const pruned = [];
      const seen = new Set();
      for (let i = 0; i < next.length && pruned.length < opts.beamWidth; i++) {
        const n = next[i];
        const key = `${Math.round(n.x / 4)},${Math.round(n.y / 4)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        pruned.push(n);
      }
      beam = pruned.length > 0 ? pruned : next.slice(0, opts.beamWidth);
    }

    return beam[0].firstAction >= 0 ? beam[0].firstAction : baseMask;
  }

  return chooseAction;
}
