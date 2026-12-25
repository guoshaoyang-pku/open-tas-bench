// Baseline and TAS-optimized combat/courier policies for joaoh82/coffee-under-fire.
import {
  ActionRecorder,
  DIFFICULTY,
  MAP_ID,
  MISSION_MODE,
  Simulation,
  clear,
  distance,
  findPath,
  idleInput,
  quantizeInput,
  sight,
} from "./adapter.ts";

export interface TasParams {
  name: string;
  decisionInterval: number;
  evadeWeight: number;
  enemyRepulseDist: number;
  enemyRepulseWeight: number;
  dodgeBulletDist: number;
  dodgeHpThreshold: number;
  gemDetourDist: number;
  healHpThreshold: number;
  fireRange: number;
  leadFactor: number;
  tankPriorityBonus: number;
  upgradeOrder: string[];
  allowCoffeeDodge: boolean;
  proactiveReload: number;
}

export const BASELINE_NAME = "baseline_courier";

export function runBaselineCourier(rngSeed: number) {
  const s = new Simulation(rngSeed, MAP_ID);
  s.start("local", `tas_${rngSeed}`, MISSION_MODE, DIFFICULTY);
  const rec = new ActionRecorder();

  let route: { x: number; z: number }[] = [];
  let dest = "";
  let cachedInput = quantizeInput(idleInput());

  while (s.status === "running" || s.status === "upgrading") {
    if (s.status === "upgrading") {
      const choice = s.upgradeChoices[0];
      if (!choice) break;
      s.chooseUpgrade(choice);
      rec.pushUpgrade(choice);
      continue;
    }

    if (s.tick % 6 === 0) {
      const inp = idleInput();
      const target = s.cup ? s.tent : s.arena.kitchen;
      const nextDest = s.cup ? "tent" : "kitchen";
      if (dest !== nextDest || route.length === 0) {
        dest = nextDest;
        route = findPath(s.player.pos, target);
      }

      if (distance(s.player.pos, target) < 1.75) {
        inp.interact = true;
      } else {
        while (route.length > 0 && distance(s.player.pos, route[0]) < 0.25) {
          route.shift();
        }
        const wp = route[0] || target;
        const d = distance(s.player.pos, wp);
        if (d > 0.05) {
          inp.x = (wp.x - s.player.pos.x) / d;
          inp.z = (wp.z - s.player.pos.z) / d;
        }
      }

      let bestEnemy: any = null;
      let bestDist = 14;
      for (const n of s.npcs) {
        if (n.hp <= 0 || n.role === "general") continue;
        const d = distance(s.player.pos, n.pos);
        if (d < bestDist && sight(s.player.pos, n.pos, s.arena)) {
          bestDist = d;
          bestEnemy = n;
        }
      }
      if (bestEnemy) {
        inp.aim = { x: bestEnemy.pos.x, z: bestEnemy.pos.z };
        if (s.player.ammo > 0) inp.fire = true;
        else inp.reload = true;
      } else if (s.player.ammo === 0) {
        inp.reload = true;
      }
      cachedInput = quantizeInput(inp);
    }

    rec.pushInput(cachedInput);
    s.step(cachedInput);
  }

  return {
    actions: rec.finish(),
    status: s.status,
    solved: s.status === "won",
    score: s.score,
    deliveries: s.deliveries,
    kills: s.kills,
    hp: s.player.hp,
    tick: s.tick,
    time: s.time,
    level: s.level,
    reason: s.reason,
  };
}

function chooseSmartUpgrade(s: any, p: TasParams): string {
  const choices: string[] = s.upgradeChoices;
  if (s.player.hp <= p.healHpThreshold && choices.includes("heal")) {
    return "heal";
  }
  for (const key of p.upgradeOrder) {
    if (choices.includes(key)) return key;
  }
  return choices[0];
}

export function runTasPolicy(rngSeed: number, p: TasParams) {
  const s = new Simulation(rngSeed, MAP_ID);
  s.start("local", `tas_${rngSeed}`, MISSION_MODE, DIFFICULTY);
  const rec = new ActionRecorder();

  let route: { x: number; z: number }[] = [];
  let destKey = "";
  let cachedInput = quantizeInput(idleInput());

  while (s.status === "running" || s.status === "upgrading") {
    if (s.status === "upgrading") {
      const choice = chooseSmartUpgrade(s, p);
      if (!choice) break;
      s.chooseUpgrade(choice);
      rec.pushUpgrade(choice);
      continue;
    }

    let dangerDist = Infinity;
    let evadeX = 0;
    let evadeZ = 0;
    let incomingThreat = false;

    for (const b of s.bullets) {
      if (b.owner === "player") continue;
      const rx = s.player.pos.x - b.pos.x;
      const rz = s.player.pos.z - b.pos.z;
      const dist = Math.hypot(rx, rz);
      const speed = Math.hypot(b.velocity.x, b.velocity.z);
      if (dist > 7.5 || speed < 0.01) continue;
      const vx = b.velocity.x / speed;
      const vz = b.velocity.z / speed;
      const proj = rx * vx + rz * vz;
      if (proj < -0.5) continue;
      const perpX = rx - proj * vx;
      const perpZ = rz - proj * vz;
      const perp = Math.hypot(perpX, perpZ);
      const hitRadius = b.shell ? 1.85 : 1.05;
      if (perp < hitRadius && dist < 6.0) {
        if (dist < dangerDist) dangerDist = dist;
        if (dist < p.dodgeBulletDist) incomingThreat = true;
        const px = perp > 0.01 ? perpX / perp : -vz;
        const pz = perp > 0.01 ? perpZ / perp : vx;
        const urgency = (1 / Math.max(0.4, dist)) * (b.shell ? 2.4 : 1.0);
        evadeX += px * urgency;
        evadeZ += pz * urgency;
      }
    }

    const shouldRecompute =
      s.tick % p.decisionInterval === 0 || (incomingThreat && s.tick % 2 === 0);

    if (shouldRecompute) {
      const inp = idleInput();
      const hasCup = s.cup !== null;

      let goalPos = hasCup ? s.tent : s.arena.kitchen;
      let goalKey = hasCup ? "tent" : "kitchen";

      if (p.gemDetourDist > 0 && s.gems.length > 0 && !hasCup) {
        let bestGem: any = null;
        let bestGemDist = p.gemDetourDist;
        for (const g of s.gems) {
          const d = distance(s.player.pos, g.pos);
          if (d < bestGemDist && sight(s.player.pos, g.pos, s.arena)) {
            bestGemDist = d;
            bestGem = g;
          }
        }
        if (bestGem) {
          goalPos = bestGem.pos;
          goalKey = `gem_${bestGem.id}`;
        }
      } else if (p.gemDetourDist > 0 && s.gems.length > 0 && hasCup && s.cup.warmth > 50) {
        let bestGem: any = null;
        let bestGemDist = Math.min(3.5, p.gemDetourDist);
        for (const g of s.gems) {
          const d = distance(s.player.pos, g.pos);
          if (d < bestGemDist && sight(s.player.pos, g.pos, s.arena)) {
            bestGemDist = d;
            bestGem = g;
          }
        }
        if (bestGem) {
          goalPos = bestGem.pos;
          goalKey = `gem_${bestGem.id}`;
        }
      }

      if (destKey !== goalKey || route.length === 0) {
        destKey = goalKey;
        route = findPath(s.player.pos, goalPos);
      }

      const distToStation = distance(s.player.pos, hasCup ? s.tent : s.arena.kitchen);
      const interacting =
        (goalKey === "tent" || goalKey === "kitchen") &&
        distToStation < 1.85 &&
        !(incomingThreat && dangerDist < 2.2);

      let moveX = 0;
      let moveZ = 0;

      if (interacting) {
        inp.interact = true;
      } else {
        while (route.length > 0 && distance(s.player.pos, route[0]) < 0.3) {
          route.shift();
        }
        const wp = route[0] || goalPos;
        const d = distance(s.player.pos, wp);
        if (d > 0.05) {
          moveX += (wp.x - s.player.pos.x) / d;
          moveZ += (wp.z - s.player.pos.z) / d;
        }
      }

      for (const n of s.npcs) {
        if (n.hp <= 0 || n.role === "general") continue;
        const d = distance(s.player.pos, n.pos);
        const repDist = n.role === "tank" ? p.enemyRepulseDist + 3.0 : p.enemyRepulseDist;
        if (d < repDist && d > 0.05) {
          const w = ((repDist - d) / repDist) * p.enemyRepulseWeight * (n.role === "tank" ? 1.5 : 1.0);
          moveX += ((s.player.pos.x - n.pos.x) / d) * w;
          moveZ += ((s.player.pos.z - n.pos.z) / d) * w;
        }
      }

      if (Math.hypot(evadeX, evadeZ) > 0.01) {
        const elen = Math.hypot(evadeX, evadeZ);
        moveX += (evadeX / elen) * p.evadeWeight;
        moveZ += (evadeZ / elen) * p.evadeWeight;
      }

      if (interacting && dangerDist >= 2.2) {
        inp.x = 0;
        inp.z = 0;
      } else {
        const mlen = Math.hypot(moveX, moveZ);
        if (mlen > 0.05) {
          let nx = moveX / mlen;
          let nz = moveZ / mlen;
          const probe = { x: s.player.pos.x + nx * 0.5, z: s.player.pos.z + nz * 0.5 };
          if (!clear(probe, 0.45, s.arena)) {
            const pX = { x: s.player.pos.x + nx * 0.5, z: s.player.pos.z };
            const pZ = { x: s.player.pos.x, z: s.player.pos.z + nz * 0.5 };
            if (clear(pX, 0.45, s.arena)) nz = 0;
            else if (clear(pZ, 0.45, s.arena)) nx = 0;
          }
          inp.x = nx;
          inp.z = nz;
        }
      }

      if (
        incomingThreat &&
        s.tick - s.dodgeAt >= 120 &&
        (s.player.hp <= p.dodgeHpThreshold || !hasCup || p.allowCoffeeDodge)
      ) {
        inp.dodge = true;
      }

      let bestTarget: any = null;
      let bestScore = -Infinity;
      for (const n of s.npcs) {
        if (n.hp <= 0 || n.role === "general") continue;
        const d = distance(s.player.pos, n.pos);
        if (d > p.fireRange) continue;
        if (!sight(s.player.pos, n.pos, s.arena)) continue;
        const hpRatio = n.hp / n.maxHp;
        const sc =
          -d +
          (1 - hpRatio) * 3.0 +
          (n.role === "tank" ? p.tankPriorityBonus : 0);
        if (sc > bestScore) {
          bestScore = sc;
          bestTarget = n;
        }
      }

      if (bestTarget) {
        const d = distance(s.player.pos, bestTarget.pos);
        const flightTime = (d / 26) * p.leadFactor;
        const vx = (bestTarget.pos.x - bestTarget.previous.x) * 60;
        const vz = (bestTarget.pos.z - bestTarget.previous.z) * 60;
        inp.aim = {
          x: bestTarget.pos.x + vx * flightTime,
          z: bestTarget.pos.z + vz * flightTime,
        };
        if (s.player.ammo > 0) inp.fire = true;
        else inp.reload = true;
      } else {
        if (
          s.player.ammo <= p.proactiveReload &&
          s.player.ammo < s.magazineSize &&
          !s.player.reloadUntil
        ) {
          inp.reload = true;
        }
      }

      cachedInput = quantizeInput(inp);
    }

    rec.pushInput(cachedInput);
    s.step(cachedInput);
  }

  return {
    actions: rec.finish(),
    status: s.status,
    solved: s.status === "won",
    score: s.score,
    deliveries: s.deliveries,
    kills: s.kills,
    hp: s.player.hp,
    tick: s.tick,
    time: s.time,
    level: s.level,
    reason: s.reason,
  };
}
