// Runs TAS v4 grenade-cluster + NavGrid sprint-kite continuation from verified v3 Tier-II prefixes
// on seed42 and seed99, verifies exact double-run SHA-256 determinism from tick 0,
// and writes strictly new canonical submission JSONs (*_v4*).
import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID, UPSTREAM_REPO, UPSTREAM_COMMIT, UPSTREAM_LICENSE, LEVEL_ID, TICK_RATE_HZ,
  HeadlessGame, BIT, NavGrid, verifyDoubleRun, hashState,
} from "./adapter.mjs";

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function quantizeLook(player, targetYaw, targetPitch, maxStep = 900) {
  const k = 0.0022 * (1 - player.adsT * 0.35);
  const dyaw = wrapAngle(targetYaw - player.yaw);
  const dpitch = Math.max(-1.5, Math.min(1.5, targetPitch - player.pitch));
  let dx = Math.round(-dyaw / k);
  let dy = Math.round(-dpitch / k);
  if (dx > maxStep) dx = maxStep;
  if (dx < -maxStep) dx = -maxStep;
  if (dy > maxStep) dy = maxStep;
  if (dy < -maxStep) dy = -maxStep;
  return [dx, dy];
}

function moveMaskToward(playerYaw, wx, wz, sprint = false) {
  const len = Math.hypot(wx, wz);
  if (len < 1e-4) return 0;
  const nx = wx / len, nz = wz / len;
  const sin = Math.sin(playerYaw), cos = Math.cos(playerYaw);
  const fwd = -sin * nx - cos * nz;
  const right = cos * nx - sin * nz;
  let mask = 0;
  if (fwd > 0.25) mask |= BIT.FORWARD;
  else if (fwd < -0.25) mask |= BIT.BACK;
  if (right > 0.25) mask |= BIT.RIGHT;
  else if (right < -0.25) mask |= BIT.LEFT;
  if (sprint && (mask & BIT.FORWARD) && !(mask & BIT.BACK)) mask |= BIT.SPRINT;
  return mask;
}

function buildRingWaypoints(nav, cx, cz, radii, count = 16) {
  const pts = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    for (const r of radii) {
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (nav.isWalkable(x, z)) { pts.push({ x, z, a }); break; }
    }
  }
  return pts;
}

function runV4FromPrefix(seed, prefixActions, opts = {}) {
  const cfg = {
    buyFirst: opts.buyFirst ?? true,
    rebuyDuringDef: opts.rebuyDuringDef ?? false,
    defInnerR: opts.defInnerR ?? 7.8,
    lureDist: opts.lureDist ?? 22,
    lureAngle: opts.lureAngle ?? 2.35,
    lureTriggerDist: opts.lureTriggerDist ?? 3.6,
    lureTriggerClose: opts.lureTriggerClose ?? 4,
    lureDurationTicks: opts.lureDurationTicks ?? 240,
    lzRingR: opts.lzRingR ?? 14.0,
    dodgeR: opts.dodgeR ?? 6.2,
    dodgeW: opts.dodgeW ?? 0.9,
    defDodgeW: opts.defDodgeW ?? 0.55,
    minClusterN: opts.minClusterN ?? 3,
    grenadeMinD: opts.grenadeMinD ?? 5.5,
    grenadeMaxD: opts.grenadeMaxD ?? 19.0,
    grenadeCdTicks: opts.grenadeCdTicks ?? 110,
    staminaLow: opts.staminaLow ?? 22,
    staminaHigh: opts.staminaHigh ?? 50,
    maxExtraTicks: opts.maxExtraTicks ?? 40000,
    holdCenterWhenSafe: opts.holdCenterWhenSafe ?? false,
  };

  const g = new HeadlessGame(seed);
  const actions = [];
  for (const a of prefixActions) {
    g.step(a[0] | 0, a[1] | 0, a[2] | 0);
    actions.push([a[0] | 0, a[1] | 0, a[2] | 0]);
    if (g.state !== "playing") return { actions, summary: g.getSummary() };
  }

  const nav = new NavGrid(-70, -110, 70, 100);
  nav.build(g.level.world);
  let flowKey = "", flowAge = 999;
  const dirOut = { x: 0, z: 0 };
  function navDir(tx, tz, maxAge = 24) {
    const key = `${Math.round(tx)},${Math.round(tz)}`;
    if (key !== flowKey || flowAge >= maxAge) {
      nav.computeFlow(tx, tz);
      flowKey = key;
      flowAge = 0;
    } else flowAge++;
    if (nav.flowDir(g.player.pos.x, g.player.pos.z, dirOut)) return { x: dirOut.x, z: dirOut.z };
    const dx = tx - g.player.pos.x, dz = tz - g.player.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    return { x: dx / l, z: dz / l };
  }

  const poi = g.level.poi;
  const fBuy = poi.stations.find((s) => s.kind === "buy" && s.z < 50);
  const defPts = buildRingWaypoints(nav, poi.transmitter.x, poi.transmitter.z, [cfg.defInnerR, 6.8, 5.5], 16);
  const lzPts = buildRingWaypoints(nav, poi.lzPad.x, poi.lzPad.z, [cfg.lzRingR, 11.0, 17.0], 16);
  const lureX = Math.max(-50, Math.min(50, poi.transmitter.x + Math.cos(cfg.lureAngle) * cfg.lureDist));
  const lureZ = Math.max(-60, Math.min(75, poi.transmitter.z + Math.sin(cfg.lureAngle) * cfg.lureDist));

  let buyDone = !cfg.buyFirst;
  let lureTimer = 0, wpIdx = 0, wpDir = 1, flipCd = 0, plateCd = 0, interactCd = 0, grenadeCd = 0;
  let recoveringStamina = false, stuckCount = 0;
  let lastX = g.player.pos.x, lastZ = g.player.pos.z;

  for (let t = 0; t < cfg.maxExtraTicks && g.state === "playing"; t++) {
    const p = g.player, v = p.vitals, m = g.mission;
    if (lureTimer > 0) lureTimer--;
    if (flipCd > 0) flipCd--;
    if (plateCd > 0) plateCd--;
    if (interactCd > 0) interactCd--;
    if (grenadeCd > 0) grenadeCd--;

    if (t % 20 === 0) {
      const moved = Math.hypot(p.pos.x - lastX, p.pos.z - lastZ);
      lastX = p.pos.x; lastZ = p.pos.z;
      if (moved < 0.25) stuckCount++; else stuckCount = 0;
    }

    let nearestD = Infinity, nearestRunnerD = Infinity, closeN = 0;
    let dodgeX = 0, dodgeZ = 0;
    let bestCluster = null, bestClusterN = 0;
    const canSearchNade = grenadeCd <= 0 && g.loadout.grenades > 0 && v.plateT <= 0;

    for (const z of g.enemies.zombies) {
      if (!z.alive) continue;
      const dx = p.pos.x - z.pos.x, dz = p.pos.z - z.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < nearestD) nearestD = d;
      if (z.type === "runner" && d < nearestRunnerD) nearestRunnerD = d;
      if (d < 8.5) closeN++;
      if (d > 0.05 && d < cfg.dodgeR) {
        const w = (cfg.dodgeR - d) / cfg.dodgeR;
        dodgeX += (dx / d) * w * (z.type === "runner" ? 1.5 : 1.0);
        dodgeZ += (dz / d) * w * (z.type === "runner" ? 1.5 : 1.0);
      }
      if (canSearchNade && d >= cfg.grenadeMinD && d <= cfg.grenadeMaxD) {
        let cn = 0;
        for (const o of g.enemies.zombies) {
          if (o.alive && Math.hypot(o.pos.x - z.pos.x, o.pos.z - z.pos.z) < 6.8) cn++;
        }
        if (cn >= cfg.minClusterN && cn > bestClusterN) { bestClusterN = cn; bestCluster = z; }
      }
    }
    if (p.pos.x < -56) dodgeX += 2.0;
    if (p.pos.x > 56) dodgeX -= 2.0;
    if (p.pos.z < -85) dodgeZ += 2.0;
    if (p.pos.z > 85) dodgeZ -= 2.0;

    if (!buyDone && fBuy) {
      if ((v.plates >= 5 && g.loadout.grenades >= 4) || g.loadout.cash < 250) buyDone = true;
    }

    let phase = "defense_go";
    let tx = poi.transmitter.x, tz = poi.transmitter.z;
    if (m.extraction.state === "landed") { phase = "board"; tx = poi.boardPoint.x; tz = poi.boardPoint.z; }
    else if (m.extraction.state === "called") { phase = "lz_hold"; }
    else if (m.extraction.state === "unlocked") { phase = "radio_go"; tx = poi.radio.x; tz = poi.radio.z; }
    else if (m.defense.status === "active") {
      const distTx = Math.hypot(p.pos.x - poi.transmitter.x, p.pos.z - poi.transmitter.z);
      if (cfg.rebuyDuringDef && fBuy && v.plates <= 0 && g.loadout.cash >= 500) {
        buyDone = false; phase = "buy_go"; tx = fBuy.x; tz = fBuy.z;
      } else {
        if (lureTimer <= 0 && ((nearestRunnerD < cfg.lureTriggerDist) || (closeN >= cfg.lureTriggerClose && distTx < 11) || (v.armor <= 0 && nearestD < 6.0))) {
          lureTimer = cfg.lureDurationTicks;
        }
        if (lureTimer > 0) { phase = "def_lure"; tx = lureX; tz = lureZ; }
        else phase = "def_hold";
      }
    } else if (!buyDone && fBuy) { phase = "buy_go"; tx = fBuy.x; tz = fBuy.z; }

    let mvX = 0, mvZ = 0;
    if (phase === "def_hold") {
      const distTx = Math.hypot(p.pos.x - poi.transmitter.x, p.pos.z - poi.transmitter.z);
      if (cfg.holdCenterWhenSafe && nearestD > 11.0 && distTx < 8.0) { mvX = 0; mvZ = 0; }
      else if (distTx > 10.5) { const d = navDir(poi.transmitter.x, poi.transmitter.z, 18); mvX = d.x; mvZ = d.z; }
      else {
        const cur = defPts[wpIdx % defPts.length];
        if (cur && Math.hypot(cur.x - p.pos.x, cur.z - p.pos.z) < 2.6) wpIdx = (wpIdx + wpDir + defPts.length) % defPts.length;
        if (flipCd <= 0 && nearestD < 4.2) { wpDir = -wpDir; wpIdx = (wpIdx + wpDir + defPts.length) % defPts.length; flipCd = 45; }
        const nxt = defPts[wpIdx % defPts.length] || poi.transmitter;
        const d = navDir(nxt.x, nxt.z, 18); mvX = d.x; mvZ = d.z;
      }
    } else if (phase === "lz_hold") {
      const cur = lzPts[wpIdx % lzPts.length];
      if (cur && Math.hypot(cur.x - p.pos.x, cur.z - p.pos.z) < 3.0) wpIdx = (wpIdx + wpDir + lzPts.length) % lzPts.length;
      if (flipCd <= 0 && nearestD < 5.0) { wpDir = -wpDir; wpIdx = (wpIdx + wpDir + lzPts.length) % lzPts.length; flipCd = 45; }
      const nxt = lzPts[wpIdx % lzPts.length] || poi.lzPad;
      const d = navDir(nxt.x, nxt.z, 18); mvX = d.x; mvZ = d.z;
    } else {
      const d = navDir(tx, tz, 24); mvX = d.x; mvZ = d.z;
    }

    const dScale = (phase === "board" && Math.hypot(tx - p.pos.x, tz - p.pos.z) < 9) ? 0
      : (phase === "def_hold" ? cfg.defDodgeW : cfg.dodgeW);
    let finalX = mvX + dodgeX * dScale, finalZ = mvZ + dodgeZ * dScale;
    let extraMask = 0;

    const needBuy = g.station === "buy" && !buyDone && ((v.plates < 5 && g.loadout.cash >= 250) || (g.loadout.grenades < 4 && g.loadout.cash >= 250));
    if (needBuy) {
      finalX = 0; finalZ = 0;
      if (t % 2 === 0) extraMask |= (g.loadout.grenades < 4 && v.plates >= 3) ? BIT.BUY5 : (v.plates < 5 ? BIT.BUY4 : BIT.BUY5);
    } else if (stuckCount > 1) {
      const a = Math.atan2(finalZ, finalX) + (stuckCount % 2 === 0 ? 1.57 : -1.57);
      finalX = Math.cos(a); finalZ = Math.sin(a);
      if (t % 20 === 0) extraMask |= BIT.JUMP;
    }

    if (v.stamina < cfg.staminaLow) recoveringStamina = true;
    else if (v.stamina > cfg.staminaHigh) recoveringStamina = false;
    let wantSprint = !recoveringStamina || nearestRunnerD < 6.5 || phase === "board";
    if (needBuy) wantSprint = false;

    if (plateCd <= 0 && v.plates > 0 && v.plateT <= 0 && v.armor < 150 && nearestD > (v.armor <= 0 ? 3.2 : 5.2)) {
      extraMask |= BIT.PLATE; plateCd = 82;
    }

    if (interactCd <= 0) {
      const it = g.findInteraction();
      if (it && ((it.kind === "transmitter" && phase === "defense_go") || (it.kind === "radio" && phase === "radio_go") || (it.kind === "board" && phase === "board"))) {
        extraMask |= BIT.INTERACT; interactCd = 8;
      } else if (it && it.kind === "station" && it.station === "buy" && !buyDone && g.station !== "buy" && g.loadout.cash >= 250) {
        extraMask |= BIT.INTERACT; interactCd = 14;
      }
    }

    let dx = 0, dy = 0;
    if (bestCluster && grenadeCd <= 0 && v.plateT <= 0 && nearestD > 5.0 && phase !== "board") {
      const gx = bestCluster.pos.x - p.pos.x, gz = bestCluster.pos.z - p.pos.z;
      const gy = (bestCluster.pos.y + 0.6) - p.eyeY;
      const tyaw = Math.atan2(-gx, -gz), tpitch = Math.atan2(gy, Math.hypot(gx, gz));
      [dx, dy] = quantizeLook(p, tyaw, tpitch, 900);
      if (Math.abs(wrapAngle(tyaw - p.yaw)) < 0.30) { extraMask |= BIT.GRENADE; grenadeCd = cfg.grenadeCdTicks; }
    } else if (Math.hypot(finalX, finalZ) > 1e-3) {
      const travelYaw = Math.atan2(-finalX, -finalZ);
      [dx, dy] = quantizeLook(p, travelYaw, 0, 500);
    }

    const mask = moveMaskToward(p.yaw, finalX, finalZ, wantSprint) | extraMask;
    g.step(mask, dx, dy);
    actions.push([mask, dx, dy]);
  }
  return { actions, summary: g.getSummary() };
}

const outDir = "/tmp/open-tas-build-dead-signal-zombies/runs_v4";
fs.mkdirSync(outDir, { recursive: true });

const specs = [
  {
    name: "tas_v4_seed42",
    seed: 42,
    agentId: "tas_v4_grenade_kite",
    opts: { buyFirst: false, minClusterN: 4, defInnerR: 8.4, defDodgeW: 0.35, lureTriggerDist: 0, lureTriggerClose: 99 },
    notes: "TAS v4: verified v3 Tier-II prefix (201.0s, WARDEN-9 killed) -> grenade-cluster clearing + NavGrid sprint-kiting around transmitter (40,6). Unmodified headless_entry.ts omits enemies.animate(), leaving respawned zombies with headPos=(0,0,0) (bullet-immune in raycast); grenades bypass raycast and clear clusters (+2,464 pts vs v3).",
  },
  {
    name: "tas_v4_seed99",
    seed: 99,
    agentId: "tas_v4_grenade_kite",
    opts: { buyFirst: true, minClusterN: 3, defInnerR: 7.8, defDodgeW: 0.45, lureTriggerDist: 3.5, lureDurationTicks: 220 },
    notes: "TAS v4: verified v3 Tier-II prefix (379.9s, WARDEN-9 killed) -> freight buy resupply -> grenade-cluster clearing + NavGrid sprint-kiting around transmitter (40,6). Unmodified headless_entry.ts omits enemies.animate(), leaving respawned zombies with headPos=(0,0,0) (bullet-immune in raycast); grenades bypass raycast and clear clusters (+1,186 pts vs v3).",
  },
];

const now = new Date().toISOString();
const results = [];

for (const spec of specs) {
  const v3j = JSON.parse(fs.readFileSync(`runs_v3/ext_js_dead_signal_zombies_tas_v3_seed${spec.seed}.json`, "utf8"));
  const gTmp = new HeadlessGame(spec.seed);
  let t2Tick = -1;
  for (let i = 0; i < v3j.actions.length; i++) {
    gTmp.step(v3j.actions[i][0], v3j.actions[i][1], v3j.actions[i][2]);
    if (gTmp.loadout.slots[0]?.tier === 2) { t2Tick = i; break; }
  }
  const prefix = v3j.actions.slice(0, t2Tick + 1);
  const t0 = process.hrtime.bigint();
  const { actions, summary: solverSummary } = runV4FromPrefix(spec.seed, prefix, spec.opts);
  const elapsedMs = Number((process.hrtime.bigint() - t0) / 1000000n);
  const expectedHash = hashState(solverSummary);
  const v = verifyDoubleRun(spec.seed, actions, expectedHash);
  if (!v.ok) {
    console.error(`DOUBLE-RUN MISMATCH for ${spec.name}!`, { hashMatch: v.hashMatch, actionsMatch: v.actionsMatch });
    process.exit(1);
  }
  const s = v.run1.summary;
  const record = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    level_id: LEVEL_ID,
    rng_seed: spec.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: v.run1.score,
    frames_or_moves: s.ticks,
    metric_label: "score",
    higher_is_better: true,
    determinism_hash: v.run1.determinism_hash,
    agent_id: spec.agentId,
    verified_at: now,
    verified_double_run: true,
    notes: spec.notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      agent_tier: "tas",
      solver_version: "v4",
      solved: s.outcome === "victory",
      victory: s.outcome === "victory",
      outcome: s.outcome,
      sim_time_s: s.sim_time,
      kills: s.kills,
      headshots: s.headshots,
      crates_looted: s.crates_looted,
      salvage_earned: s.salvage_earned,
      contracts_done: s.contracts_done,
      defense_status: s.defense_status,
      defense_progress: s.defense_progress,
      hunt_status: s.hunt_status,
      extraction_state: s.extraction_state,
      hp_end: s.hp,
      armor_end: s.armor,
      plates_used: s.plates_used,
      damage_taken: s.damage_taken,
      hits_received: s.hits_received,
      shots: s.shots,
      hits: s.hits,
      elite_alive: s.elite_alive,
      elite_hp_end: s.elite_hp,
      rifle_tier: s.rifle_tier,
      solve_wall_ms: elapsedMs,
      actions_sha256: v.run1.actions_sha256,
      known_adapter_issue: "headless_entry.ts omits enemies.animate(), so respawned zombies retain headPos=(0,0,0), causing raycast() body AABB top=-0.12 < pos.y (bullet-immune). Only grenades bypass this.",
    },
  };
  const outPath = path.join(outDir, `${GAME_ID}_${spec.name}.json`);
  fs.writeFileSync(outPath, JSON.stringify(record));
  console.log(
    `[${spec.name}] ok=${v.ok} outcome=${s.outcome} score=${record.final_score} T${s.rifle_tier} ticks=${s.ticks} (${s.sim_time}s) ` +
    `kills=${s.kills} hs=${s.headshots} crates=${s.crates_looted} salvage=${s.salvage_earned} contracts=${s.contracts_done}/2 ` +
    `plates=${s.plates_used} acc=${s.hits}/${s.shots} def=${s.defense_status}(${s.defense_progress}) hunt=${s.hunt_status} ` +
    `ex=${s.extraction_state} wall=${elapsedMs}ms hash=${record.determinism_hash}`
  );
  results.push({ name: spec.name, seed: spec.seed, score: record.final_score, summary: s, hash: record.determinism_hash, actions_sha256: v.run1.actions_sha256, file: path.basename(outPath), wall_ms: elapsedMs });
}

fs.writeFileSync(path.join(outDir, "summary_v4.json"), JSON.stringify({ game_id: GAME_ID, commit_sha: UPSTREAM_COMMIT, verified_at: now, results }, null, 2));
console.log(`Wrote ${results.length} verified v4 runs to ${outDir}`);
