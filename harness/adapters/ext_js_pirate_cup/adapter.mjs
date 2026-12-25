import { createHash } from "node:crypto";
import * as core from "./core/pirate_cup_core.mjs";

export const GAME_ID = "ext_js_pirate_cup";
export const UPSTREAM_REPO = "https://github.com/mbutler/pirate-cup";
export const UPSTREAM_COMMIT = "989fb7bbd40c";
export const UPSTREAM_LICENSE = "MIT";
export const LEVEL_ID = "pirate_cup_4p_3lap";
export const PLAYER_ID = "player-1";
export const PLAYER_COUNT = 4;
export const LAPS_TO_WIN = 3;
export const MAX_TOTAL_ACTIONS = 12000;

export function sha256(str) {
    return "sha256:" + createHash("sha256").update(str).digest("hex");
}

export function createTrackedRng(seedStr, skipCalls = 0) {
    const inner = core.createRng(seedStr);
    let calls = 0;
    for (let i = 0; i < skipCalls; i++) {
        inner.next();
        calls++;
    }
    return {
        int(min, max) {
            calls++;
            return inner.int(min, max);
        },
        next() {
            calls++;
            return inner.next();
        },
        fork(label) {
            calls++;
            return inner.fork(label);
        },
        getCalls() {
            return calls;
        },
        clone() {
            return createTrackedRng(seedStr, calls);
        },
    };
}

export function cloneState(state) {
    return structuredClone(state);
}

export function isPlayer1Turn(state) {
    if (state.phase === "finished") return false;
    if (state.phase === "crew") {
        if (!state.activeCrewId) return false;
        const crew = state.displacedCrew[state.activeCrewId];
        return crew ? crew.ownerId === PLAYER_ID || crew.id === PLAYER_ID : false;
    }
    return state.activePlayerId === PLAYER_ID;
}

export function encodeAction(action) {
    switch (action.type) {
        case "SUBMIT_TURN_INPUT":
            return `SUBMIT:${Math.floor(action.input.speed)}`;
        case "CHOOSE_MOVE":
            return `MOVE:${action.direction}`;
        case "FLOG_DECISION":
            return `FLOG:${action.flog ? 1 : 0}`;
        case "DECLARE_ATTACK":
            return `ATTACK:${action.targetId}`;
        case "PASS_ATTACK":
            return "PASS";
        case "CREW_MOVE":
            return `CREW_MOVE:${action.destinationId}`;
        case "HIJACK":
            return `HIJACK:${action.targetId}`;
        case "CREW_WAIT":
            return "CREW_WAIT";
        case "CREW_RETIRE":
            return "CREW_RETIRE";
        case "END_TURN":
            return "END_TURN";
        default:
            throw new Error(`Unsupported player-1 action type: ${action.type}`);
    }
}

export function decodeAction(code, state) {
    if (code.startsWith("SUBMIT:")) {
        const speed = Number(code.slice(7));
        return {
            type: "SUBMIT_TURN_INPUT",
            playerId: PLAYER_ID,
            input: { speed, moves: [] },
        };
    }
    if (code.startsWith("MOVE:")) {
        return {
            type: "CHOOSE_MOVE",
            playerId: PLAYER_ID,
            direction: code.slice(5),
        };
    }
    if (code === "FLOG:1") return { type: "FLOG_DECISION", playerId: PLAYER_ID, flog: true };
    if (code === "FLOG:0") return { type: "FLOG_DECISION", playerId: PLAYER_ID, flog: false };
    if (code.startsWith("ATTACK:")) {
        return { type: "DECLARE_ATTACK", attackerId: PLAYER_ID, targetId: code.slice(7) };
    }
    if (code === "PASS") return { type: "PASS_ATTACK", attackerId: PLAYER_ID };
    if (code.startsWith("CREW_MOVE:")) {
        return { type: "CREW_MOVE", crewId: state.activeCrewId, destinationId: code.slice(10) };
    }
    if (code.startsWith("HIJACK:")) {
        return { type: "HIJACK", crewId: state.activeCrewId, targetId: code.slice(7) };
    }
    if (code === "CREW_WAIT") return { type: "CREW_WAIT", crewId: state.activeCrewId };
    if (code === "CREW_RETIRE") return { type: "CREW_RETIRE", crewId: state.activeCrewId };
    if (code === "END_TURN") return { type: "END_TURN" };
    throw new Error(`Unknown action code: ${code}`);
}

export function makeInitial(seedNum, opts = {}) {
    const seedStr = String(seedNum);
    const playerCount = opts.playerCount ?? PLAYER_COUNT;
    const lapsToWin = opts.lapsToWin ?? LAPS_TO_WIN;
    const state = core.createInitialState(seedStr, { playerCount, lapsToWin });
    const personalities = core.assignPersonalities(`${seedStr}:field`, core.playerIds(playerCount));
    const rng = createTrackedRng(seedStr);
    return { seedStr, state, personalities, rng };
}

export function makeTelemetry() {
    return {
        totalGameActions: 0,
        player1Actions: 0,
        p1Moves: 0,
        p1WallHits: 0,
        p1RamCount: 0,
        p1RammedCount: 0,
        p1CorneringChecks: 0,
        p1DriftDraws: 0,
        p1FlogAttempts: 0,
        p1FlogMovesGained: 0,
        p1FlogMutinies: 0,
        p1DamageTaken: 0,
        p1AttacksDeclared: 0,
        totalWallHits: 0,
        totalRams: 0,
        totalWrecks: 0,
        totalCorneringChecks: 0,
        totalFlogAttempts: 0,
        totalEvents: 0,
    };
}

export function recordEvents(tel, events) {
    tel.totalEvents += events.length;
    for (const ev of events) {
        if (ev.type === "SHIP_MOVED" && ev.playerId === PLAYER_ID) {
            tel.p1Moves++;
        } else if (ev.type === "WALL_COLLISION") {
            tel.totalWallHits++;
            if (ev.playerId === PLAYER_ID) tel.p1WallHits++;
        } else if (ev.type === "RAMMING") {
            tel.totalRams++;
            if (ev.rammerId === PLAYER_ID) tel.p1RamCount++;
            if (ev.rammedId === PLAYER_ID) tel.p1RammedCount++;
        } else if (ev.type === "CORNERING_DRAWN") {
            tel.totalCorneringChecks++;
            if (ev.playerId === PLAYER_ID) {
                tel.p1CorneringChecks++;
                if (ev.outcome !== "hold") tel.p1DriftDraws++;
            }
        } else if (ev.type === "FLOGGING_DRAWN") {
            tel.totalFlogAttempts++;
            if (ev.playerId === PLAYER_ID) {
                tel.p1FlogAttempts++;
                if (ev.outcome === "move1" || ev.outcome === "move1EndTurn" || ev.outcome === "move1Damage1Mast") {
                    tel.p1FlogMovesGained += 1;
                } else if (ev.outcome === "move2" || ev.outcome === "move2EndTurn") {
                    tel.p1FlogMovesGained += 2;
                }
            }
        } else if (ev.type === "MUTINY_STARTED" && ev.playerId === PLAYER_ID) {
            tel.p1FlogMutinies++;
        } else if (ev.type === "DAMAGE_APPLIED" && ev.playerId === PLAYER_ID) {
            tel.p1DamageTaken += ev.amount;
        } else if (ev.type === "ATTACK_DECLARED" && ev.attackerId === PLAYER_ID && ev.targetId !== null) {
            tel.p1AttacksDeclared++;
        } else if (ev.type === "SHIP_DESTROYED") {
            tel.totalWrecks++;
        }
    }
}

export function buildSummary(seedNum, state, personalities, actions, tel, rngCalls) {
    const p1 = state.ships[PLAYER_ID];
    const shipsSnapshot = {};
    for (const id of Object.keys(state.ships).sort()) {
        const s = state.ships[id];
        shipsSnapshot[id] = {
            positionId: s.positionId,
            lapsCompleted: s.lapsCompleted,
            nextCheckpoint: s.nextCheckpoint,
            hasStarted: s.hasStarted,
            destroyed: s.destroyed,
            maxSpeed: s.maxSpeed,
            hull: s.hull,
            crew: s.crew,
            rowers: s.rowers,
        };
    }
    const canonicalState = {
        phase: state.phase,
        turn: state.turn,
        winnerId: state.winnerId,
        finishReason: state.finishReason,
        ships: shipsSnapshot,
        rngCalls,
        totalEvents: tel.totalEvents,
        totalGameActions: tel.totalGameActions,
    };
    const determinismHash = sha256(JSON.stringify(canonicalState));
    const actionsSha256 = sha256(JSON.stringify(actions));
    const standings = core.raceStandings(state).map((s) => s.id);
    const p1Rank = standings.indexOf(PLAYER_ID) + 1;
    const p1Collisions = tel.p1WallHits + tel.p1RamCount + tel.p1RammedCount;

    return {
        seed: seedNum,
        finished: state.phase === "finished",
        winner_id: state.winnerId,
        player1_won: state.winnerId === PLAYER_ID,
        player1_rank: p1Rank,
        finish_reason: state.finishReason,
        turns: state.turn,
        total_game_actions: tel.totalGameActions,
        player1_actions: tel.player1Actions,
        p1_moves: tel.p1Moves,
        p1_collisions: p1Collisions,
        p1_wall_hits: tel.p1WallHits,
        p1_ram_count: tel.p1RamCount,
        p1_rammed_count: tel.p1RammedCount,
        p1_cornering_checks: tel.p1CorneringChecks,
        p1_drift_draws: tel.p1DriftDraws,
        p1_flog_attempts: tel.p1FlogAttempts,
        p1_flog_moves_gained: tel.p1FlogMovesGained,
        p1_flog_mutinies: tel.p1FlogMutinies,
        p1_damage_taken: tel.p1DamageTaken,
        p1_attacks_declared: tel.p1AttacksDeclared,
        p1_destroyed: p1.destroyed,
        p1_hull_structure: p1.hull.structure,
        p1_hull_front: p1.hull.front,
        p1_hull_points: core.hullPoints(p1.hull),
        p1_rowers_hp: p1.rowers.hp,
        p1_max_speed: p1.maxSpeed,
        p1_laps_completed: p1.lapsCompleted,
        p1_race_score: Number(core.raceScore(p1).toFixed(6)),
        total_wall_hits: tel.totalWallHits,
        total_rams: tel.totalRams,
        total_wrecks: tel.totalWrecks,
        total_cornering_checks: tel.totalCorneringChecks,
        total_flog_attempts: tel.totalFlogAttempts,
        total_events: tel.totalEvents,
        rng_calls: rngCalls,
        standings,
        personalities,
        determinism_hash: determinismHash,
        actions_sha256: actionsSha256,
        actions,
    };
}

export function runReplay(seedNum, actionStrings, opts = {}) {
    const { state: initState, personalities, rng } = makeInitial(seedNum, opts);
    let state = initState;
    const tel = makeTelemetry();
    let idx = 0;

    while (state.phase !== "finished" && tel.totalGameActions < MAX_TOTAL_ACTIONS) {
        let action;
        if (isPlayer1Turn(state)) {
            if (idx >= actionStrings.length) {
                throw new Error(`Replay exhausted player-1 actions at idx=${idx}, turn=${state.turn}, phase=${state.phase}`);
            }
            action = decodeAction(actionStrings[idx++], state);
            tel.player1Actions++;
        } else {
            action = core.chooseComputerAction(state, personalities, opts.opponentStyles ?? {});
            if (!action) {
                throw new Error(`No computer action at turn=${state.turn}, phase=${state.phase}`);
            }
        }
        const next = core.reduce(state, action, rng);
        if (next.state === state) {
            throw new Error(`Stuck on ${action.type} at turn=${state.turn}, phase=${state.phase}, p1=${isPlayer1Turn(state)}`);
        }
        recordEvents(tel, next.events);
        state = next.state;
        tel.totalGameActions++;
    }

    if (idx !== actionStrings.length) {
        throw new Error(`Replay had ${actionStrings.length - idx} trailing unused actions`);
    }

    return buildSummary(seedNum, state, personalities, actionStrings, tel, rng.getCalls());
}

export function runBaselineRacer(seedNum, opts = {}) {
    const { state: initState, personalities, rng } = makeInitial(seedNum, opts);
    const basePersonalities = { ...personalities, [PLAYER_ID]: "racer" };
    let state = initState;
    const tel = makeTelemetry();
    const actions = [];

    while (state.phase !== "finished" && tel.totalGameActions < MAX_TOTAL_ACTIONS) {
        const isP1 = isPlayer1Turn(state);
        const action = core.chooseComputerAction(state, basePersonalities, opts.opponentStyles ?? {});
        if (!action) {
            throw new Error(`No computer action at turn=${state.turn}, phase=${state.phase}`);
        }
        if (isP1) {
            actions.push(encodeAction(action));
            tel.player1Actions++;
        }
        const next = core.reduce(state, action, rng);
        if (next.state === state) {
            throw new Error(`Stuck on ${action.type} at turn=${state.turn}, phase=${state.phase}`);
        }
        recordEvents(tel, next.events);
        state = next.state;
        tel.totalGameActions++;
    }

    return buildSummary(seedNum, state, personalities, actions, tel, rng.getCalls());
}

export function verifyDoubleRun(seedNum, actions, opts = {}) {
    const r1 = runReplay(seedNum, actions, opts);
    const r2 = runReplay(seedNum, actions, opts);
    const match =
        r1.determinism_hash === r2.determinism_hash &&
        r1.actions_sha256 === r2.actions_sha256 &&
        r1.turns === r2.turns &&
        r1.winner_id === r2.winner_id;
    return { verified: match, run1: r1, run2: r2 };
}

export { core };
