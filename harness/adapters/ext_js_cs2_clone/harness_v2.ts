import { createHash } from 'node:crypto';
import { TICK_RATE, type TeamId } from '@cs2d/shared';
import { Room } from '../packages/server/src/room.js';
import {
  createBrainV2,
  decideOppBuysV2,
  decideTeamBuysV2,
  stepControlledPlayerV2,
  stepOppPlayerV2,
  type PlayerBrainV2,
  type TPolicyV2Config,
} from './policy_v2.js';

export interface SimV2Options {
  mapName: string;
  seed: number;
  teamSize: number;
  maxTicks: number;
  tPolicy: TPolicyV2Config;
  recordActions?: boolean;
}

export interface CompactAction {
  t: number;
  p: number;
  b?: number;
  a?: number;
  w?: number;
  buy?: string;
}

export interface SimV2Result {
  mapName: string;
  seed: number;
  policyName: string;
  ticks: number;
  roundsPlayed: number;
  tRounds: number;
  ctRounds: number;
  tKills: number;
  tDeaths: number;
  tPlants: number;
  tExplodes: number;
  ctDefuses: number;
  wonMatch: boolean;
  winner: TeamId | 'timeout';
  finalScore: number;
  determinismHash: string;
  actionsSha256: string;
  actionCount: number;
  actions: CompactAction[];
  finalSnapshot: Record<string, unknown>;
}

const MATCH_TIMINGS = {
  freeze: 2,
  round: 55,
  bomb: 20,
  plant: 3.2,
  defuse: 10,
  defuseKit: 5,
  roundEnd: 1,
  reconnectGrace: 60,
};

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function sha256Prefixed(data: string): string {
  return 'sha256:' + createHash('sha256').update(data).digest('hex');
}

export function runMatchV2(opts: SimV2Options): SimV2Result {
  const room = new Room(opts.mapName, MATCH_TIMINGS, undefined, undefined, 0, opts.seed);
  const brains = new Map<number, PlayerBrainV2>();
  const lastActionKey = new Map<number, string>();
  const isControlled = new Map<number, boolean>();

  for (let i = 0; i < opts.teamSize; i++) {
    const t = room.addPlayer(null, `TAS${i + 1}`, 'T');
    brains.set(t.id, createBrainV2());
    isControlled.set(t.id, true);

    const ct = room.addPlayer(null, `OPP${i + 1}`, 'CT');
    brains.set(ct.id, createBrainV2());
    isControlled.set(ct.id, false);
  }

  const actions: CompactAction[] = [];
  const record = opts.recordActions !== false;

  let tPlants = 0;
  let tExplodes = 0;
  let ctDefuses = 0;
  let winner: TeamId | 'timeout' = 'timeout';
  let finished = false;
  let finalTRounds = 0;
  let finalCTRounds = 0;

  const stepRoom = () => (room as unknown as { step: () => void }).step();

  for (let i = 0; i < opts.maxTicks && !finished; i++) {
    if (room.phase === 'freeze') {
      for (const p of room.players.values()) {
        const br = brains.get(p.id)!;
        if (br.boughtRound !== room.roundNumber) {
          br.boughtRound = room.roundNumber;
          br.thrownThisRound = false;
          br.path = [];
          br.pathGoalKey = '';
          if (isControlled.get(p.id)) {
            const items = decideTeamBuysV2(p, opts.tPolicy, room.roundNumber);
            for (const item of items) {
              const prevMoney = p.money;
              room.handleBuy(p.id, item);
              if (record && p.money < prevMoney) {
                actions.push({ t: room.tick, p: p.id, buy: item });
              }
            }
          } else {
            const items = decideOppBuysV2(p);
            for (const item of items) room.handleBuy(p.id, item);
          }
        }
      }
    }

    if (room.phase === 'live' || room.phase === 'planted') {
      let cIdx = 0;
      let oIdx = 0;
      for (const p of room.players.values()) {
        const br = brains.get(p.id)!;
        const ctrl = isControlled.get(p.id)!;
        const dec = ctrl
          ? stepControlledPlayerV2(room, p, br, opts.tPolicy, cIdx++)
          : stepOppPlayerV2(room, p, br, oIdx++);
        const aimQ = Math.round(dec.a * 1000) / 1000;
        room.handleInput(p.id, {
          t: 'i',
          s: br.seq++,
          b: dec.b,
          a: aimQ,
          ...(dec.w !== undefined ? { w: dec.w } : {}),
        });
        if (record && ctrl && p.alive) {
          const key = `${dec.b}:${aimQ}:${dec.w ?? ''}`;
          if (lastActionKey.get(p.id) !== key) {
            lastActionKey.set(p.id, key);
            const entry: CompactAction = { t: room.tick, p: p.id, b: dec.b, a: aimQ };
            if (dec.w !== undefined) entry.w = dec.w;
            actions.push(entry);
          }
        }
      }
    }

    stepRoom();

    if (room.events.length > 0) {
      for (const q of room.events) {
        const ev = q.ev;
        if (ev.e === 'planted') tPlants++;
        else if (ev.e === 'exploded') tExplodes++;
        else if (ev.e === 'defused') ctDefuses++;
        else if (ev.e === 'match_end') {
          const ctrlPlayer = [...room.players.values()].find((pl) => isControlled.get(pl.id));
          const ctrlTeam: TeamId = ctrlPlayer ? ctrlPlayer.team : 'T';
          const oppTeam: TeamId = ctrlTeam === 'T' ? 'CT' : 'T';
          winner = ev.winner === ctrlTeam ? 'T' : 'CT';
          finalTRounds = room.score[ctrlTeam];
          finalCTRounds = room.score[oppTeam];
          finished = true;
        }
      }
      room.events = [];
    }
  }

  if (!finished) {
    const ctrlPlayer = [...room.players.values()].find((pl) => isControlled.get(pl.id));
    const ctrlTeam: TeamId = ctrlPlayer ? ctrlPlayer.team : 'T';
    const oppTeam: TeamId = ctrlTeam === 'T' ? 'CT' : 'T';
    finalTRounds = room.score[ctrlTeam];
    finalCTRounds = room.score[oppTeam];
  }

  let tKills = 0;
  let tDeaths = 0;
  const playersSnap = [...room.players.values()].map((p) => {
    const ctrl = isControlled.get(p.id)!;
    if (ctrl) {
      tKills += p.kills;
      tDeaths += p.deaths;
    }
    return {
      id: p.id,
      controlled: ctrl,
      team: p.team,
      kills: p.kills,
      deaths: p.deaths,
      money: p.money,
      hp: p.hp,
      armor: p.armor,
      alive: p.alive,
      x: round4(p.pos.x),
      y: round4(p.pos.y),
      primary: p.primary?.id ?? null,
      secondary: p.secondary?.id ?? null,
    };
  });

  const wonMatch = winner === 'T';
  const finalScore =
    finalTRounds * 1000 +
    tKills * 100 +
    tPlants * 200 +
    tExplodes * 150 -
    finalCTRounds * 50;

  const finalSnapshot = {
    mapName: opts.mapName,
    seed: opts.seed,
    policyName: opts.tPolicy.name,
    tick: room.tick,
    roundNumber: room.roundNumber,
    phase: room.phase,
    winner,
    tRounds: finalTRounds,
    ctRounds: finalCTRounds,
    tKills,
    tDeaths,
    tPlants,
    tExplodes,
    ctDefuses,
    players: playersSnap,
  };

  const actionsSha256 = sha256Prefixed(JSON.stringify(actions));
  const determinismHash = sha256Prefixed(JSON.stringify(finalSnapshot));

  return {
    mapName: opts.mapName,
    seed: opts.seed,
    policyName: opts.tPolicy.name,
    ticks: room.tick,
    roundsPlayed: room.roundNumber,
    tRounds: finalTRounds,
    ctRounds: finalCTRounds,
    tKills,
    tDeaths,
    tPlants,
    tExplodes,
    ctDefuses,
    wonMatch,
    winner,
    finalScore,
    determinismHash,
    actionsSha256,
    actionCount: actions.length,
    actions,
    finalSnapshot,
  };
}

export { TICK_RATE };
