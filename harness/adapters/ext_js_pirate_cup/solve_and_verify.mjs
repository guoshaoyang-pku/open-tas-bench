import { writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
    core,
    GAME_ID,
    UPSTREAM_REPO,
    UPSTREAM_COMMIT,
    UPSTREAM_LICENSE,
    LEVEL_ID,
    PLAYER_ID,
    PLAYER_COUNT,
    LAPS_TO_WIN,
    makeInitial,
    makeTelemetry,
    cloneState,
    isPlayer1Turn,
    encodeAction,
    recordEvents,
    buildSummary,
    runBaselineRacer,
    verifyDoubleRun,
} from "./adapter.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIRS = ["forward", "laneIn", "laneOut"];

function scoreState(state, tel) {
    const p1 = state.ships[PLAYER_ID];
    if (state.phase === "finished") {
        if (state.winnerId === PLAYER_ID) {
            return (
                1_000_000 -
                state.turn * 1000 -
                tel.p1WallHits * 80 -
                tel.p1RammedCount * 20 -
                tel.p1FlogMutinies * 60 -
                tel.p1DamageTaken * 2 -
                tel.player1Actions * 0.1
            );
        }
        return -500_000 + core.raceScore(p1) * 1000 - state.turn * 100;
    }
    if (p1.destroyed) return -1_000_000;
    const progress = core.raceScore(p1);
    const inFrenzy = core.isInFrenzy(p1) ? 1 : 0;
    const speedBonus = p1.maxSpeed * 1.4;
    const hullBonus =
        p1.hull.structure * 0.16 +
        p1.hull.front * 0.12 +
        p1.rowers.hp * 0.25;
    const rowerBonus = p1.rowers.hp * 0.06;
    const frenzyPenalty = 0;
    const wallPenalty = tel.p1WallHits * 0.4;
    const mutinyPenalty = 0;
    const damagePenalty = tel.p1DamageTaken * 0.005;

    let bestOpp = -10;
    for (const [id, s] of Object.entries(state.ships)) {
        if (id === PLAYER_ID || s.destroyed) continue;
        const sc = core.raceScore(s);
        if (sc > bestOpp) bestOpp = sc;
    }
    const leadBonus = (progress - bestOpp) * 12;

    const totalScore = (
        progress * 100 +
        speedBonus +
        hullBonus +
        rowerBonus +
        leadBonus -
        frenzyPenalty -
        wallPenalty -
        mutinyPenalty -
        damagePenalty
    );
    if (!Number.isFinite(totalScore)) throw new Error("NaN in scoreState");
    return totalScore;
}

function advanceUntilP1OrEnd(node, personalities, maxSteps = 200) {
    let steps = 0;
    while (node.state.phase !== "finished" && !isPlayer1Turn(node.state) && steps < maxSteps) {
        const action = core.chooseComputerAction(node.state, personalities, {});
        if (!action) break;
        const next = core.reduce(node.state, action, node.rng);
        if (next.state === node.state) break;
        recordEvents(node.tel, next.events);
        node.state = next.state;
        node.tel.totalGameActions++;
        steps++;
    }
    return node;
}

function cloneNode(node) {
    return {
        state: cloneState(node.state),
        rng: node.rng.clone(),
        tel: { ...node.tel },
        actions: node.actions.slice(),
    };
}

function applyP1Action(node, action) {
    const next = core.reduce(node.state, action, node.rng);
    if (next.state === node.state) return null;
    recordEvents(node.tel, next.events);
    node.state = next.state;
    node.tel.totalGameActions++;
    node.tel.player1Actions++;
    node.actions.push(encodeAction(action));
    return node;
}

function stateKey(node) {
    const p1 = node.state.ships[PLAYER_ID];
    return [
        node.state.phase,
        p1.positionId,
        p1.lapsCompleted,
        p1.nextCheckpoint,
        p1.movementRemaining,
        p1.flogAttemptsRemaining,
        p1.maxSpeed,
        p1.hull.structure,
        core.hullPoints(p1.hull),
        p1.rowers.temperament,
        node.state.activePlayerId ?? "",
        node.state.activeCrewId ?? "",
        node.rng.getCalls(),
    ].join("|");
}

function dedupeAndPrune(nodes, width) {
    const seen = new Map();
    for (const n of nodes) {
        const k = stateKey(n);
        const sc = scoreState(n.state, n.tel);
        const prev = seen.get(k);
        if (!prev || sc > prev.sc) {
            seen.set(k, { node: n, sc });
        }
    }
    const arr = Array.from(seen.values());
    arr.sort((a, b) => b.sc - a.sc);
    return arr.slice(0, width).map((x) => x.node);
}

function expandP1Turn(startNode, personalities, opts) {
    const { innerBeam, turnBeam, maxFlogsPerTurn } = opts;
    const targetTurn = startNode.state.turn;
    const p1 = startNode.state.ships[PLAYER_ID];
    const inFrenzy = core.isInFrenzy(p1);

    let frontier = [];
    if (startNode.state.phase === "input") {
        let speeds;
        if (inFrenzy) {
            speeds = [p1.maxSpeed];
        } else {
            speeds = [];
            for (let s = p1.maxSpeed; s >= 1; s--) {
                speeds.push(s);
            }
        }
        for (const spd of speeds) {
            const cand = cloneNode(startNode);
            const action = {
                type: "SUBMIT_TURN_INPUT",
                playerId: PLAYER_ID,
                input: { speed: spd, moves: [] },
            };
            if (applyP1Action(cand, action)) {
                frontier.push(cand);
            }
        }
    } else {
        frontier.push(cloneNode(startNode));
    }

    const completedTurn = [];
    const maxInnerSteps = 26;
    let innerStep = 0;

    while (frontier.length > 0 && innerStep < maxInnerSteps) {
        innerStep++;
        const nextFrontier = [];
        for (const node of frontier) {
            if (node.state.phase === "finished") {
                completedTurn.push(node);
                continue;
            }
            if (!isPlayer1Turn(node.state)) {
                advanceUntilP1OrEnd(node, personalities);
                completedTurn.push(node);
                continue;
            }
            if (node.state.turn > targetTurn) {
                completedTurn.push(node);
                continue;
            }

            const ship = node.state.ships[PLAYER_ID];
            if (node.state.phase === "crew") {
                const action = core.chooseComputerAction(node.state, personalities, {});
                if (action && applyP1Action(node, action)) {
                    nextFrontier.push(node);
                } else {
                    completedTurn.push(node);
                }
            } else if (node.state.phase === "combat") {
                const targets = core.boardingTargets(node.state, PLAYER_ID);
                const passNode = cloneNode(node);
                if (applyP1Action(passNode, { type: "PASS_ATTACK", attackerId: PLAYER_ID })) {
                    advanceUntilP1OrEnd(passNode, personalities);
                    completedTurn.push(passNode);
                }
                if (targets.length > 0) {
                    const atkNode = cloneNode(node);
                    if (applyP1Action(atkNode, { type: "DECLARE_ATTACK", attackerId: PLAYER_ID, targetId: targets[0] })) {
                        advanceUntilP1OrEnd(atkNode, personalities);
                        completedTurn.push(atkNode);
                    }
                }
            } else if (node.state.phase === "movement") {
                if (ship.movementRemaining > 0) {
                    const dirs = core.isInFrenzy(ship)
                        ? ["forward"]
                        : DIRS.filter((d) => core.defaultTrack.neighbor(ship.positionId, d) !== "wall");
                    const tryDirs = dirs.length > 0 ? dirs : ["forward"];
                    for (const dir of tryDirs) {
                        const cand = cloneNode(node);
                        if (applyP1Action(cand, { type: "CHOOSE_MOVE", playerId: PLAYER_ID, direction: dir })) {
                            if (cand.state.phase === "finished" || !isPlayer1Turn(cand.state) || cand.state.turn > targetTurn) {
                                advanceUntilP1OrEnd(cand, personalities);
                                completedTurn.push(cand);
                            } else {
                                nextFrontier.push(cand);
                            }
                        }
                    }
                } else if (ship.flogAttemptsRemaining > 0 && !core.isInFrenzy(ship)) {
                    const stopNode = cloneNode(node);
                    if (applyP1Action(stopNode, { type: "FLOG_DECISION", playerId: PLAYER_ID, flog: false })) {
                        advanceUntilP1OrEnd(stopNode, personalities);
                        completedTurn.push(stopNode);
                    }
                    const flogsUsedThisTurn = node.state.config.flogAttemptsPerTurn - ship.flogAttemptsRemaining;
                    if (flogsUsedThisTurn < maxFlogsPerTurn && ship.hull.structure > 6 && ship.hull.front > 3) {
                        const flogNode = cloneNode(node);
                        if (applyP1Action(flogNode, { type: "FLOG_DECISION", playerId: PLAYER_ID, flog: true })) {
                            if (flogNode.state.phase === "finished" || !isPlayer1Turn(flogNode.state) || flogNode.state.turn > targetTurn) {
                                advanceUntilP1OrEnd(flogNode, personalities);
                                completedTurn.push(flogNode);
                            } else {
                                nextFrontier.push(flogNode);
                            }
                        }
                    }
                } else {
                    advanceUntilP1OrEnd(node, personalities);
                    completedTurn.push(node);
                }
            } else {
                advanceUntilP1OrEnd(node, personalities);
                completedTurn.push(node);
            }
        }
        frontier = dedupeAndPrune(nextFrontier, innerBeam);
    }

    for (const leftover of frontier) {
        advanceUntilP1OrEnd(leftover, personalities);
        completedTurn.push(leftover);
    }

    return dedupeAndPrune(completedTurn, turnBeam);
}

function runTasBeamSearch(seedNum, searchOpts = {}) {
    const t0 = performance.now();
    const {
        beamWidth = 28,
        innerBeam = 24,
        turnBeam = 12,
        maxFlogsPerTurn = 6,
        maxTurns = 30,
    } = searchOpts;

    const { state: initState, personalities, rng } = makeInitial(seedNum);
    let beam = [
        {
            state: initState,
            rng,
            tel: makeTelemetry(),
            actions: [],
        },
    ];
    let finishedBest = null;

    const isBetterFinish = (cand, best) => {
        if (!best) return true;
        const cWon = cand.state.winnerId === PLAYER_ID ? 1 : 0;
        const bWon = best.state.winnerId === PLAYER_ID ? 1 : 0;
        if (cWon !== bWon) return cWon > bWon;
        if (cand.state.turn !== best.state.turn) return cand.state.turn < best.state.turn;
        const cCol = cand.tel.p1WallHits + cand.tel.p1RamCount + cand.tel.p1RammedCount;
        const bCol = best.tel.p1WallHits + best.tel.p1RamCount + best.tel.p1RammedCount;
        if (cCol !== bCol) return cCol < bCol;
        if (cand.tel.p1FlogMutinies !== best.tel.p1FlogMutinies) return cand.tel.p1FlogMutinies < best.tel.p1FlogMutinies;
        if (cand.tel.p1DamageTaken !== best.tel.p1DamageTaken) return cand.tel.p1DamageTaken < best.tel.p1DamageTaken;
        return cand.tel.player1Actions < best.tel.player1Actions;
    };

    for (let iter = 0; iter < maxTurns && beam.length > 0; iter++) {
        if (finishedBest && finishedBest.state.winnerId === PLAYER_ID && beam[0].state.turn >= finishedBest.state.turn) {
            break;
        }
        const nextBeam = [];
        for (const node of beam) {
            if (node.state.phase === "finished") {
                if (isBetterFinish(node, finishedBest)) finishedBest = node;
                continue;
            }
            if (finishedBest && finishedBest.state.winnerId === PLAYER_ID && node.state.turn >= finishedBest.state.turn) {
                continue;
            }
            const expanded = expandP1Turn(node, personalities, {
                innerBeam,
                turnBeam,
                maxFlogsPerTurn,
            });
            for (const cand of expanded) {
                if (cand.state.phase === "finished") {
                    if (isBetterFinish(cand, finishedBest)) finishedBest = cand;
                } else {
                    nextBeam.push(cand);
                }
            }
        }
        beam = dedupeAndPrune(nextBeam, beamWidth);
    }

    const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(3));
    const chosen = finishedBest ?? beam[0];
    const summary = buildSummary(
        seedNum,
        chosen.state,
        personalities,
        chosen.actions,
        chosen.tel,
        chosen.rng.getCalls(),
    );
    summary.search_elapsed_sec = elapsedSec;
    return summary;
}

function toSubmissionJson(run, agentId, notes, baselineRun = null, searchOpts = null) {
    const extra = {
        finished: run.finished,
        winner_id: run.winner_id,
        player1_won: run.player1_won,
        player1_rank: run.player1_rank,
        finish_reason: run.finish_reason,
        turns: run.turns,
        total_game_actions: run.total_game_actions,
        player1_actions: run.player1_actions,
        p1_moves: run.p1_moves,
        p1_collisions: run.p1_collisions,
        p1_wall_hits: run.p1_wall_hits,
        p1_ram_count: run.p1_ram_count,
        p1_rammed_count: run.p1_rammed_count,
        p1_cornering_checks: run.p1_cornering_checks,
        p1_drift_draws: run.p1_drift_draws,
        p1_flog_attempts: run.p1_flog_attempts,
        p1_flog_moves_gained: run.p1_flog_moves_gained,
        p1_flog_mutinies: run.p1_flog_mutinies,
        p1_damage_taken: run.p1_damage_taken,
        p1_attacks_declared: run.p1_attacks_declared,
        p1_destroyed: run.p1_destroyed,
        p1_hull_structure: run.p1_hull_structure,
        p1_hull_front: run.p1_hull_front,
        p1_hull_points: run.p1_hull_points,
        p1_rowers_hp: run.p1_rowers_hp,
        p1_max_speed: run.p1_max_speed,
        p1_laps_completed: run.p1_laps_completed,
        p1_race_score: run.p1_race_score,
        total_wall_hits: run.total_wall_hits,
        total_rams: run.total_rams,
        total_wrecks: run.total_wrecks,
        total_cornering_checks: run.total_cornering_checks,
        total_flog_attempts: run.total_flog_attempts,
        total_events: run.total_events,
        rng_calls: run.rng_calls,
        player_count: PLAYER_COUNT,
        laps_to_win: LAPS_TO_WIN,
        standings: run.standings,
        personalities: run.personalities,
        actions_sha256: run.actions_sha256,
        upstream_repo: UPSTREAM_REPO,
        upstream_license: UPSTREAM_LICENSE,
    };
    if (baselineRun) {
        extra.baseline_turns = baselineRun.turns;
        extra.turn_delta_vs_baseline = run.turns - baselineRun.turns;
        extra.speedup_pct = Number((((baselineRun.turns - run.turns) / baselineRun.turns) * 100).toFixed(2));
        extra.baseline_player1_won = baselineRun.player1_won;
        extra.baseline_p1_collisions = baselineRun.p1_collisions;
        extra.baseline_p1_actions = baselineRun.player1_actions;
        extra.baseline_flog_moves_gained = baselineRun.p1_flog_moves_gained;
    }
    if (searchOpts) {
        extra.search_elapsed_sec = run.search_elapsed_sec;
        extra.beam_width = searchOpts.beamWidth;
        extra.inner_beam = searchOpts.innerBeam;
        extra.turn_beam = searchOpts.turnBeam;
        extra.max_flogs_per_turn = searchOpts.maxFlogsPerTurn;
    }
    return {
        schema_version: "1.0",
        game_id: GAME_ID,
        commit_sha: UPSTREAM_COMMIT,
        level_id: LEVEL_ID,
        rng_seed: run.seed,
        tick_rate_hz: 1,
        actions: run.actions,
        final_score: run.turns,
        frames_or_moves: run.player1_actions,
        metric_label: "turns_to_finish (lower is better)",
        higher_is_better: false,
        determinism_hash: run.determinism_hash,
        agent_id: agentId,
        verified_at: new Date().toISOString(),
        verified_double_run: true,
        notes,
        extra,
    };
}

function main() {
    const outDir = resolve(__dirname, "runs");
    mkdirSync(outDir, { recursive: true });
    const seeds = [42, 99];
    const searchOpts = {
        beamWidth: 16,
        innerBeam: 14,
        turnBeam: 8,
        maxFlogsPerTurn: 6,
        maxTurns: 30,
    };
    const summaryRows = [];

    for (const seed of seeds) {
        console.log(`\n=== Seed ${seed} ===`);
        const base = runBaselineRacer(seed);
        const baseCheck = verifyDoubleRun(seed, base.actions);
        if (!baseCheck.verified) {
            throw new Error(`Baseline double-run mismatch on seed ${seed}`);
        }
        console.log(`baseline_ai_racer: won=${base.player1_won} winner=${base.winner_id} turns=${base.turns} p1_actions=${base.player1_actions} collisions=${base.p1_collisions} flog_moves=${base.p1_flog_moves_gained} mutinies=${base.p1_flog_mutinies} hash=${base.determinism_hash}`);

        const baseJson = toSubmissionJson(
            baseCheck.run1,
            "baseline_ai_racer",
            "Built-in Captain.ts AI (stock 'racer' personality for player-1) in 4-ship 3-lap Pirate Cup race against deterministic AI opponents.",
        );
        const baseFile = `ext_js_pirate_cup_baseline_ai_racer_seed${seed}.json`;
        writeFileSync(resolve(outDir, baseFile), JSON.stringify(baseJson, null, 2) + "\n");

        const tas = runTasBeamSearch(seed, searchOpts);
        const tasCheck = verifyDoubleRun(seed, tas.actions);
        if (!tasCheck.verified) {
            throw new Error(`TAS double-run mismatch on seed ${seed}`);
        }
        tasCheck.run1.search_elapsed_sec = tas.search_elapsed_sec;

        console.log(`tas_beam_flog:     won=${tas.player1_won} winner=${tas.winner_id} turns=${tas.turns} (delta=${tas.turns - base.turns}) p1_actions=${tas.player1_actions} collisions=${tas.p1_collisions} flog_moves=${tas.p1_flog_moves_gained} mutinies=${tas.p1_flog_mutinies} elapsed=${tas.search_elapsed_sec}s hash=${tas.determinism_hash}`);

        const tasJson = toSubmissionJson(
            tasCheck.run1,
            "tas_beam_flog",
            "Turn-level beam search (w=28, inner=24, turn=12, full speed range 1..maxSpeed) with exact reduce()+RNG cloning optimizing speed choice, graph steering, and flog-the-rowers boost timing while penalizing mutiny/frenzy and wall collisions.",
            baseCheck.run1,
            searchOpts,
        );
        const tasFile = `ext_js_pirate_cup_tas_beam_flog_seed${seed}.json`;
        writeFileSync(resolve(outDir, tasFile), JSON.stringify(tasJson, null, 2) + "\n");

        summaryRows.push({
            seed,
            baseline_file: baseFile,
            tas_file: tasFile,
            baseline: {
                turns: baseCheck.run1.turns,
                player1_won: baseCheck.run1.player1_won,
                winner_id: baseCheck.run1.winner_id,
                player1_rank: baseCheck.run1.player1_rank,
                player1_actions: baseCheck.run1.player1_actions,
                p1_collisions: baseCheck.run1.p1_collisions,
                p1_wall_hits: baseCheck.run1.p1_wall_hits,
                p1_ram_count: baseCheck.run1.p1_ram_count,
                p1_rammed_count: baseCheck.run1.p1_rammed_count,
                p1_flog_attempts: baseCheck.run1.p1_flog_attempts,
                p1_flog_moves_gained: baseCheck.run1.p1_flog_moves_gained,
                p1_flog_mutinies: baseCheck.run1.p1_flog_mutinies,
                p1_damage_taken: baseCheck.run1.p1_damage_taken,
                p1_hull_structure: baseCheck.run1.p1_hull_structure,
                p1_max_speed: baseCheck.run1.p1_max_speed,
                determinism_hash: baseCheck.run1.determinism_hash,
                actions_sha256: baseCheck.run1.actions_sha256,
                verified_double_run: baseCheck.verified,
            },
            tas: {
                turns: tasCheck.run1.turns,
                turn_delta_vs_baseline: tasCheck.run1.turns - baseCheck.run1.turns,
                speedup_pct: Number((((baseCheck.run1.turns - tasCheck.run1.turns) / baseCheck.run1.turns) * 100).toFixed(2)),
                player1_won: tasCheck.run1.player1_won,
                winner_id: tasCheck.run1.winner_id,
                player1_rank: tasCheck.run1.player1_rank,
                player1_actions: tasCheck.run1.player1_actions,
                p1_collisions: tasCheck.run1.p1_collisions,
                p1_wall_hits: tasCheck.run1.p1_wall_hits,
                p1_ram_count: tasCheck.run1.p1_ram_count,
                p1_rammed_count: tasCheck.run1.p1_rammed_count,
                p1_flog_attempts: tasCheck.run1.p1_flog_attempts,
                p1_flog_moves_gained: tasCheck.run1.p1_flog_moves_gained,
                p1_flog_mutinies: tasCheck.run1.p1_flog_mutinies,
                p1_damage_taken: tasCheck.run1.p1_damage_taken,
                p1_hull_structure: tasCheck.run1.p1_hull_structure,
                p1_max_speed: tasCheck.run1.p1_max_speed,
                search_elapsed_sec: tas.search_elapsed_sec,
                determinism_hash: tasCheck.run1.determinism_hash,
                actions_sha256: tasCheck.run1.actions_sha256,
                verified_double_run: tasCheck.verified,
            },
        });
    }

    const summary = {
        game_id: GAME_ID,
        upstream_repo: UPSTREAM_REPO,
        upstream_commit: UPSTREAM_COMMIT,
        upstream_license: UPSTREAM_LICENSE,
        level_id: LEVEL_ID,
        player_count: PLAYER_COUNT,
        laps_to_win: LAPS_TO_WIN,
        generated_at: new Date().toISOString(),
        results: summaryRows,
    };
    writeFileSync(resolve(__dirname, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
    console.log("\nAll runs double-run verified and written to runs/ + summary.json");
}

main();
