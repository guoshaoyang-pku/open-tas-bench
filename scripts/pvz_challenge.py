"""Recompute two unranked pool routes and compare them with the archived search."""
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path

from harness.envs.pvz_rhythm_micro import PvZRhythmMicroEnv, TICK_HZ
from scripts.pvz_timing import GAME, INPUT_SHA256, ROOT, _Trace

# The game digest omits the order of events. Check both the original input
# bytes and every intermediate state against an independently captured trace.
CANDIDATES = {
    "pe_p6_cycle": ("p6-013.json", "f043cf74598d0187ab77d0ab59ae6e1a731e7f50586f4c329cebcb2a1117bf38",
                    "8dc19a5bddf88634cd8451cf6a4fc8114d1b83236379bb09937661ac5f902851",
                    "719fdadcb1e2e9cd6f6ae2ce17b5d691d283634a435eaa31414b59c746f91772"),
    "no_cob_ch6_ice": ("ch6-003.json", "fd5c48b3aeded346fb7a03ca72cde574a15b867e6bc6bf137f0515eebb92ead2",
                       "9ec36c588bb6c874fb081bd80152d371864ebf1ded512da17efe1ecafdb961bf",
                       "fc9f87f4eeca4df1718822c0088868c675038de858efce04bd3fc83c7dfb7503"),
}


def canonical(data):
    return json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


class _Detail(_Trace):
    def issue_action(self, action):
        kind = action["action"]
        slot = action.get("slot", self.next_free_cob()) if kind == "cob" else None
        ready = self.cob_ready_at[slot] if slot is not None else self.instant_ready_at[kind]
        sun = self.sun
        accepted = super().issue_action(action)
        rec = self.actions[-1]
        rec.update(ready_cs=ready, slack_cs=self.tick - ready, sun_before=sun, sun_after=self.sun)
        if slot is not None:
            rec["actual_slot"] = slot
        return accepted

    def _apply_event(self, event):
        rec = self._issued[id(event)]
        old_hp = [z.hp for z in self.zombies]
        super()._apply_event(event)
        # Several cobs can land in the same tick. Attribute the damage only
        # to units still alive immediately before this individual impact.
        targets = [dict(wave_index=z.wave_index, row=z.row, kind=z.kind, x=round(z.x, 6),
                        hp_before=round(hp, 6), hp_after=round(z.hp, 6))
                   for z, hp in zip(self.zombies, old_hp) if hp > 0 and z.hp < hp]
        rec.update(live_targets=targets, live_affected=len(targets),
                   hit_rows=sorted({z["row"] for z in targets}),
                   hit_waves=sorted({z["wave_index"] for z in targets}),
                   impact_offset_cs=self.tick - self.scenario.waves[event.wave_index].spawn_tick)


def replay(env, actions):
    todo = defaultdict(list)
    for a in actions:
        todo[a["tick_cs"]].append(a)
    digest, last = sha256(), {}
    step = env.advance if isinstance(env, _Detail) else env.step
    while not env.done:
        step(todo.pop(env.tick, None))
        state = [env.tick, env.sun, env.sun_spent, env.wave_idx, env.kills, env.total_spawned,
                 env.window_hits, env.plants_lost, env.lawnmowers_lost, env.cob_shots, env.ice_activations,
                 env.instant_uses, env.won, env.done, env.cob_ready_at, env.instant_ready_at,
                 [vars(e) for e in env.pending], [vars(z) for z in env.zombies]]
        digest.update(canonical(state) + b"\n")
        for z in env.zombies:
            last[str(z.wave_index)] = env.tick
    if todo or env.pending or len(actions) != env.cob_shots + env.instant_uses:
        raise ValueError("Incomplete pool input")
    return dict(summary=env.summary(), observed_hash="sha256:" + env.state_digest(),
                trajectory_sha256="sha256:" + digest.hexdigest()), last


def verified(level, raw, name, candidate):
    _, expected, new_trace, old_trace = CANDIDATES[level]
    if sha256(raw).hexdigest() != (expected if candidate else INPUT_SHA256[level, "timing_search"]):
        raise ValueError(f"Pool input mismatch for {name}")
    run = json.loads(raw)
    if (run["game_id"] != GAME or run["level_id"] != level or run["rng_seed"] != 42
            or run["tick_rate_hz"] != TICK_HZ or run["verified_double_run"] is not True
            or (candidate and run.get("ranked") is not False)):
        raise ValueError("Invalid pool run identity")
    env = _Detail(level, 42)
    observed, last = replay(env, run["actions"])
    if (observed["trajectory_sha256"] != "sha256:" + (new_trace if candidate else old_trace)
            or observed["observed_hash"] != run["determinism_hash"] or env._issued
            or observed["summary"]["score"] != run["final_score"]):
        raise ValueError("Pool result or per-tick state drift")
    plain, _ = replay(PvZRhythmMicroEnv(level, 42), run["actions"])
    if plain != observed:
        raise ValueError("Event observation changed pool state")
    return dict(agent_id=run["agent_id"], run_file=name, run_sha256="sha256:" + sha256(raw).hexdigest(),
                action_sha256="sha256:" + sha256(canonical(run["actions"])).hexdigest(),
                determinism_hash=run["determinism_hash"], actions=env.actions, losses=env.losses,
                last_seen_alive_after_step_cs=last, ranked=not candidate,
                entry_type="offline_candidate" if candidate else "archived_reference",
                verification=dict(uninstrumented=plain, traced=observed, identical=True), **observed)


def build(levels, folder: Path):
    if [x["level_id"] for x in levels] != list(CANDIDATES):
        raise ValueError("Pool levels did not match the archived pair")
    pairs, exports = [], {}
    for original in levels:
        level = original["level_id"]
        filename = CANDIDATES[level][0]
        baseline = next(r for r in original["runs"] if r["agent_id"] == "timing_search")
        raw = (ROOT / "data/pvz_challenge" / filename).read_bytes()
        name = "experiments/pool/" + filename
        after = verified(level, raw, name, True)
        old = ROOT / baseline["run_file"]
        old_name = "experiments/pool/" + old.name
        prior = verified(level, old.read_bytes(), old_name, False)
        prior["source_run_file"] = baseline["run_file"]
        if (prior["run_sha256"] != baseline["run_sha256"] or prior["summary"] != baseline["summary"]
                or original["rng_seed"] != 42 or after["losses"] or not after["summary"]["zero_loss"]):
            raise ValueError("Unexpected pool comparison")
        pairs.append({**original, "runs": [after, prior]})
        exports[name] = raw
        exports[old_name] = old.read_bytes()
    for name, raw in exports.items():
        path = folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
    runs = [run for pair in pairs for run in pair["runs"]]
    summary = dict(game_id=GAME, levels=len(pairs), runs=len(runs), verified=len(runs),
                   actions=sum(len(r["actions"]) for r in runs),
                   window_hits=sum(r["summary"]["window_hits"] for r in runs),
                   plants_lost=sum(len(r["losses"]) for r in runs))
    return dict(scope="仓内 pvz_rhythm_micro 微环境，固定 seed 42。新候选仅离线复验，未入榜。时间单位为厘秒，波次和行号从 0 起。",
                candidates_ranked=False, summary=summary, tick_rate_hz=TICK_HZ, levels=pairs)
