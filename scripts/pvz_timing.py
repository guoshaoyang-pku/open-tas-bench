"""Build the self-contained PvZ timing comparison from the four archived input logs."""
from __future__ import annotations

from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path

from harness.envs.pvz_rhythm_micro import PvZRhythmMicroEnv, TICK_HZ

ROOT = Path(__file__).resolve().parents[1]
GAME = "pvz_rhythm_micro"
LEVELS = ("pe_p6_cycle", "no_cob_ch6_ice")
AGENTS = ("timing_search", "baseline_reactive")
# The leaderboard hashes terminal state only. Pin the archived bytes separately so
# even an edit to an input that leaves the terminal counters unchanged is detected.
INPUT_SHA256 = {
    ("pe_p6_cycle", "timing_search"): "e10ca74b21994682f4a90225f6dbe5d2ad31d4865fb05fd84efec134e84b7d40",
    ("pe_p6_cycle", "baseline_reactive"): "6bd6efe350ab34e0f32a942c0ddcd7e094e06f7868d0507cf423a21c889a72ae",
    ("no_cob_ch6_ice", "timing_search"): "7aa662d6f417d28d0167c683c0c4ccf0f41acbb4847a89eeab557ef19377120e",
    ("no_cob_ch6_ice", "baseline_reactive"): "0550b179d36f6e03d64b0a6f83c39d3af56574af0579d15322b805a307dad1e2",
}


class _Trace(PvZRhythmMicroEnv):
    """Observe the environment's own acceptance, resolution and damage order."""

    def __init__(self, level_id, seed):
        super().__init__(level_id, seed)
        self.actions = []
        self.losses = []
        self._issued = {}

    def issue_action(self, action):
        if not super().issue_action(action):
            raise ValueError(f"Rejected {action} at {self.tick} cs")
        record = dict(action)
        self.actions.append(record)
        # Two simultaneous impacts can have identical timestamps.
        self._issued[id(self.pending[-1])] = record
        return True

    def _apply_event(self, ev):
        record = self._issued.pop(id(ev))
        wave = self.scenario.waves[ev.wave_index]
        before = self.window_hits
        health = [z.hp for z in self.zombies]
        super()._apply_event(ev)
        record.update(
            impact_cs=self.tick,
            affected=sum(z.hp < hp for z, hp in zip(self.zombies, health)),
            in_window=wave.window_start <= self.tick <= wave.window_end,
            window_hit=self.window_hits > before,
        )

    def advance(self, actions):
        # Keep references across step's reap. Only a breach pushes a zombie back
        # (towards higher x), and an explosion sets exploded even if it dies.
        positions = [(z, z.x) for z in self.zombies]
        tick = self.tick
        self.step(actions)
        if self.plants_lost != len(self.losses):
            for z, x in positions:
                if z.exploded or z.x > x:
                    self.losses.append(dict(tick_cs=tick, wave_index=z.wave_index, row=z.row,
                                            kind=z.kind, cause="explosion" if z.exploded else "breach"))
            if self.plants_lost != len(self.losses):
                raise ValueError(f"Unaccounted plant loss at {tick} cs")


def _replay(entry):
    level, agent, seed = entry["level_id"], entry["agent_id"], entry["rng_seed"]
    name = f"submissions/runs/pvz_rhythm_{level}__{agent}_seed{seed}.json"
    if entry["run_file"] != name or type(seed) is not int:
        raise ValueError("Unexpected PvZ input path or seed")
    raw = (ROOT / name).read_bytes()
    digest = sha256(raw).hexdigest()
    if digest != INPUT_SHA256[level, agent]:
        raise ValueError(f"Input SHA-256 mismatch for {name}")
    run = json.loads(raw)
    for key in ("game_id", "level_id", "agent_id", "rng_seed", "tick_rate_hz", "frames_or_moves",
                "final_score", "determinism_hash", "metric_label", "higher_is_better", "extra"):
        if entry.get(key) != run[key]:
            raise ValueError(f"Leaderboard {key} mismatch for {name}")
    if run["tick_rate_hz"] != TICK_HZ or len(run["actions"]) != entry["action_count"]:
        raise ValueError(f"Timing or action count mismatch for {name}")

    env = _Trace(level, seed)
    schedule = defaultdict(list)
    for action in run["actions"]:
        schedule[action["tick_cs"]].append(action)
    while not env.done:
        env.advance(schedule.pop(env.tick, None))

    summary = env.summary()
    observed = "sha256:" + env.state_digest()
    if observed != run["determinism_hash"]:
        raise ValueError(f"Terminal SHA-256 mismatch for {name}")
    if (summary["score"] != run["final_score"] or summary["tick_cs"] != run["frames_or_moves"]
            or any(run["extra"].get(k) != v for k, v in summary.items())):
        raise ValueError(f"Replay summary mismatch for {name}")
    if (schedule or env.pending or len(env.actions) != entry["action_count"]
            or sum(a["window_hit"] for a in env.actions) != summary["window_hits"]):
        raise ValueError(f"Incomplete timing trace for {name}")

    waves = [dict(spawn_cs=w.spawn_tick, start_cs=w.window_start, end_cs=w.window_end)
             for w in env.scenario.waves]
    trace = dict(agent_id=agent, run_file=name, run_sha256="sha256:" + digest,
                 determinism_hash=run["determinism_hash"], observed_hash=observed,
                 summary=summary, actions=env.actions, losses=env.losses)
    return waves, trace


def publish(folder: Path, entries: list, *, challenge=False) -> dict:
    """Replay and validate the entire pair of scenarios before writing either artifact."""
    rows = [e for e in entries if e["game_id"] == GAME]
    index = {(e["level_id"], e["agent_id"]): e for e in rows}
    if len(index) != len(rows) or index.keys() != INPUT_SHA256.keys():
        raise ValueError("Expected both PvZ agents exactly once in each scenario")
    levels = []
    for level in LEVELS:
        pair = [index[level, agent] for agent in AGENTS]
        waves, first = _replay(pair[0])
        other_waves, second = _replay(pair[1])
        if pair[0]["rng_seed"] != pair[1]["rng_seed"] or waves != other_waves:
            raise ValueError(f"Cannot align scenarios for {level}")
        levels.append(dict(level_id=level, rng_seed=pair[0]["rng_seed"], waves=waves, runs=[first, second]))

    runs = [run for level in levels for run in level["runs"]]
    summary = dict(game_id=GAME, levels=len(levels), runs=len(runs), verified=len(runs),
                   actions=sum(len(r["actions"]) for r in runs),
                   window_hits=sum(r["summary"]["window_hits"] for r in runs),
                   plants_lost=sum(len(r["losses"]) for r in runs))
    payload = dict(summary=summary, tick_rate_hz=TICK_HZ, levels=levels)
    if challenge:
        from scripts.pvz_challenge import build
        payload["best"] = build(levels, folder)
    template = (ROOT / "site/pvz-timing.template.html").read_text(encoding="utf-8")
    marker = "/*PVZ_TIMING*/null"
    if template.count(marker) != 1:
        raise ValueError("Missing or duplicate PvZ timing marker")
    embedded = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "pvz.html").write_text(template.replace(marker, embedded), encoding="utf-8")
    (folder / "pvz-timing.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return summary
