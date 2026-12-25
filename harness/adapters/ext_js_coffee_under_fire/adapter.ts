// Deterministic Node CLI harness & replay engine for joaoh82/coffee-under-fire (commit e2b571a2).
import crypto from "node:crypto";
import path from "node:path";

const UPSTREAM_ROOT =
  process.env.COFFEE_UNDER_FIRE_ROOT ||
  "/tmp/open-tas-ext-batch41/joaoh82__coffee-under-fire";

const simMod = await import(
  path.join(UPSTREAM_ROOT, "apps/web/src/game/simulation.ts")
);
const arenaMod = await import(
  path.join(UPSTREAM_ROOT, "apps/web/src/game/arena.ts")
);
const driverMod = await import(
  path.join(UPSTREAM_ROOT, "apps/web/src/game/driver.ts")
);

export const { Simulation, idleInput, DT } = simMod;
export const { distance, path: findPath, sight, clear } = arenaMod;
export const { replay: upstreamReplay } = driverMod;

export const GAME_ID = "ext_js_coffee_under_fire";
export const COMMIT_SHA = "e2b571a275c8";
export const FULL_COMMIT_SHA = "e2b571a275c8af50dd90e75235b9154c4a73c93f";
export const LEVEL_ID = "woodland_normal_mission";
export const MAP_ID = "woodland.v1";
export const DIFFICULTY = "normal.v1";
export const MISSION_MODE = "mission";
export const TICK_RATE_HZ = 60;
export const MAX_TICKS = 480 * 60;

export function sha256Hex(str: string): string {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function quantizeInput(raw: any) {
  return {
    x: round3(raw.x || 0),
    z: round3(raw.z || 0),
    aim: {
      x: round3(raw.aim?.x || 0),
      z: round3(raw.aim?.z || 0),
    },
    fire: Boolean(raw.fire),
    reload: Boolean(raw.reload),
    interact: Boolean(raw.interact),
    dodge: Boolean(raw.dodge),
  };
}

export function inputKey(inp: ReturnType<typeof quantizeInput>): string {
  const flags =
    (inp.fire ? "F" : "") +
    (inp.reload ? "L" : "") +
    (inp.interact ? "E" : "") +
    (inp.dodge ? "D" : "");
  return `${inp.x},${inp.z}:${inp.aim.x},${inp.aim.z}:${flags || "-"}`;
}

export class ActionRecorder {
  actions: string[] = [];
  private lastKey = "";
  private lastCount = 0;

  flush() {
    if (this.lastCount > 0) {
      this.actions.push(`R:${this.lastCount}:${this.lastKey}`);
      this.lastKey = "";
      this.lastCount = 0;
    }
  }

  pushInput(inp: ReturnType<typeof quantizeInput>) {
    const key = inputKey(inp);
    if (key === this.lastKey) {
      this.lastCount++;
    } else {
      this.flush();
      this.lastKey = key;
      this.lastCount = 1;
    }
  }

  pushUpgrade(choice: string) {
    this.flush();
    this.actions.push(`U:${choice}`);
  }

  finish(): string[] {
    this.flush();
    return this.actions;
  }
}

export function decodeActionToken(token: string) {
  if (token.startsWith("U:")) {
    return { kind: "upgrade" as const, choice: token.slice(2) };
  }
  if (token.startsWith("R:")) {
    const p1 = token.indexOf(":", 2);
    const p2 = token.indexOf(":", p1 + 1);
    const p3 = token.indexOf(":", p2 + 1);
    const count = parseInt(token.slice(2, p1), 10);
    const moveParts = token.slice(p1 + 1, p2).split(",");
    const aimParts = token.slice(p2 + 1, p3).split(",");
    const flags = token.slice(p3 + 1);
    return {
      kind: "input" as const,
      count,
      input: {
        x: parseFloat(moveParts[0]),
        z: parseFloat(moveParts[1]),
        aim: { x: parseFloat(aimParts[0]), z: parseFloat(aimParts[1]) },
        fire: flags.includes("F"),
        reload: flags.includes("L"),
        interact: flags.includes("E"),
        dodge: flags.includes("D"),
      },
    };
  }
  throw new Error(`Invalid action token: ${token}`);
}

export function replayActions(actions: string[], rngSeed: number, verifyUpstream = false) {
  const s = new Simulation(rngSeed, MAP_ID);
  s.start("local", `tas_${rngSeed}`, MISSION_MODE, DIFFICULTY);

  for (const token of actions) {
    const dec = decodeActionToken(token);
    if (dec.kind === "upgrade") {
      if (s.status === "upgrading") {
        s.chooseUpgrade(dec.choice);
      }
    } else {
      for (let i = 0; i < dec.count; i++) {
        if (s.status !== "running") break;
        s.step(dec.input);
      }
    }
  }

  let upstreamVerified = false;
  if (verifyUpstream) {
    const clone = upstreamReplay(s.recording);
    if (
      clone.status !== s.status ||
      clone.score !== s.score ||
      clone.deliveries !== s.deliveries ||
      clone.kills !== s.kills ||
      clone.tick !== s.tick ||
      clone.player.hp !== s.player.hp
    ) {
      throw new Error(
        `Upstream driver.replay() divergence at seed=${rngSeed}: live=(${s.status},${s.score},${s.tick}) vs replay=(${clone.status},${clone.score},${clone.tick})`,
      );
    }
    upstreamVerified = true;
  }

  const actionsSha256 = sha256Hex(JSON.stringify(actions));
  const summaryPayload = {
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    map_id: MAP_ID,
    difficulty: DIFFICULTY,
    mission_mode: MISSION_MODE,
    rng_seed: rngSeed,
    status: s.status,
    solved: s.status === "won",
    final_score: s.score,
    tick: s.tick,
    time_sec: round3(s.time),
    deliveries: s.deliveries,
    kills: s.kills,
    hp_remaining: round3(s.player.hp),
    level: s.level,
    xp: s.xp,
    wave: s.wave,
    ranks: s.ranks,
    decisions_recorded: s.recording.decisions.length,
    player_pos: { x: round3(s.player.pos.x), z: round3(s.player.pos.z) },
    actions_sha256: actionsSha256,
    upstream_replay_verified: upstreamVerified,
  };
  const determinismHash = sha256Hex(JSON.stringify(summaryPayload));
  return {
    ...summaryPayload,
    reason: s.reason,
    determinism_hash: determinismHash,
    action_segments: actions.length,
  };
}

// CLI mode: node --import tsx adapter.ts replay <run.json>
if (process.argv[1] && process.argv[1].endsWith("adapter.ts") && process.argv[2] === "replay") {
  const fs = await import("node:fs");
  const runPath = process.argv[3];
  const data = JSON.parse(fs.readFileSync(runPath, "utf8"));
  const result = replayActions(data.actions, data.rng_seed, true);
  console.log(JSON.stringify(result, null, 2));
}
