#!/usr/bin/env python3
"""Offline leaderboard-to-replay identity audit. No adapters or games are run.

python3 -B scripts/audit_replay_identity.py --output /tmp/replay-identity.json

The default output is JSON on stdout. Exit 0 for consistent bindings, 1 for
findings, 2 for an unreadable dataset or output. Entry indices are zero-based.
File SHA-256 pins the input bytes. determinism_hash is a producer's claim about
a trajectory or state. This audit compares recorded state and determinism
digests. Only action digests are recomputed where the tape is available.
The 1.0/ suffix describes the location of action/state hashes: top-level,
extra, both or none. A defaulted verification flag is not a replay receipt.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
BOARD = "data/leaderboard.json"
RUNS = "submissions/runs"
HASH = re.compile(r"sha256:[0-9a-f]{64}")
AUX_HASH = re.compile(r"(?:sha256:)?[0-9a-fA-F]{64}")
CORE = ("game_id", "level_id", "agent_id", "rng_seed", "tick_rate_hz", "final_score",
        "frames_or_moves", "metric_label", "higher_is_better", "verified_at", "determinism_hash")
AUX = ("actions_sha256", "state_sha256")
COMMUNITY = {"game", "commit_sha", "scenario", "rng_seed", "metric", "replay_ref", "verifier_command"}

# Non-JSON action encodings from the corresponding harness/adapters producers.
JOIN = {
    "": {"ext_cpp_vittorio_sokoban", "ext_js_vibez_surf", "ext_js_hatetris"},
    ",": {"ext_js_holmberd_invaders", "ext_ts_zoliqua_invaders", "ext_js_alvenze_sokoban",
          "ext_js_ch3cocooh_sokoban", "ext_js_sokobun", "ext_js_star_defender", "ext_js_gta7"},
    "\n": {"ext_ts_moku_puzzle", "ext_ts_quoridor_ai", "ext_ts_simple_catan",
           "ext_ts_take6", "ext_js_3d_shooting_game"},
}


def digest(data):
    return "sha256:" + sha256(data).hexdigest()


def unique_keys(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f"duplicate JSON key {key!r}")
        obj[key] = value
    return obj


def finite(value):
    number = float(value)
    if not math.isfinite(number):
        raise ValueError(f"non-finite JSON number {value}")
    return number


def decode(data):
    return json.loads(data.decode("utf-8"), object_pairs_hook=unique_keys,
                      parse_constant=finite, parse_float=finite)


def same(a, b):
    # Python equates True with 1. JSON numbers may legitimately appear as 1 or 1.0.
    return isinstance(a, bool) == isinstance(b, bool) and a == b


def extra(obj):
    return obj["extra"] if isinstance(obj.get("extra"), dict) else {}


def schema(run):
    if not isinstance(run, dict):
        return "invalid"
    if run.get("schema_version") != "1.0":
        return "community" if COMMUNITY <= run.keys() else "unsupported"
    top = any(k in run for k in AUX)
    nested = any(k in extra(run) for k in AUX)
    placement = "both" if top and nested else "top" if top else "extra" if nested else "none"
    return "1.0/" + placement


def compact(value, sort=False):
    return json.dumps(value, sort_keys=sort, separators=(",", ":"), ensure_ascii=False).encode()


def action_check(run, expected):
    """Return the matched encoding or a reason the producer digest is not reproducible."""
    game, actions, meta = run["game_id"], run["actions"], extra(run)
    for separator, games in JOIN.items():
        if game in games:
            payload = separator.join(map(str, actions)).encode()
            return "joined" if digest(payload) == expected else "mismatch"
    if game == "ext_js_bullethell":
        payload = "".join(f"{a}," for a in actions).encode()
        return "trailing_comma" if digest(payload) == expected else "mismatch"
    if game == "ext_js_apex_ascent":
        stages = meta.get("stage_actions")
        if (not isinstance(stages, list) or not all(isinstance(s, list) for s in stages)
                or [a for stage in stages for a in stage] != actions):
            return "mismatch"
        return "stages" if digest(compact(stages)) == expected else "mismatch"
    if game == "ext_js_ecsia":
        # The producer hashes the expanded byte stream, not the [dir,count] pairs.
        h = sha256()
        ticks = 0
        for pair in actions:
            if (not isinstance(pair, list) or len(pair) != 2 or not all(type(n) is int for n in pair)
                    or not 0 <= pair[0] <= 255 or pair[1] <= 0):
                return "mismatch"
            ticks += pair[1]
            if ticks > 5400:  # Echo Survivors' 90-second loop at 60 Hz
                return "mismatch"
            h.update(bytes([pair[0]]) * pair[1])
        match = ticks == run.get("frames_or_moves") and "sha256:" + h.hexdigest() == expected
        return "rle_bytes" if match else "mismatch"
    if digest(compact(actions, True)) == expected:
        return "json_sorted"
    if digest(compact(actions)) == expected:
        return "json_insertion_order"
    # Python adapters may escape non-ASCII strings with json.dumps defaults.
    for sort in (True, False):
        escaped = json.dumps(actions, sort_keys=sort, separators=(",", ":")).encode()
        if digest(escaped) == expected:
            return "json_ascii"
    # Drift Duel records only through finishTicks but hashes until both cars finish.
    ticks = meta.get("total_sim_ticks")
    if game == "ext_js_drift_duel" and type(ticks) is int and ticks > len(actions):
        return "partial_tape"
    return "mismatch"


def double_run_field(run):
    """Which field in this submission reports success? Never use the board default."""
    locations = [(run, "verified_double_run", ""), (extra(run), "double_run_hash_match", "extra."),
                 (extra(run), "double_run_verified", "extra.")]
    present = [(prefix + key, obj[key]) for obj, key, prefix in locations if key in obj]
    if present and all(value is True for _, value in present):
        return present[0][0]
    return None


def check_source(run, record, issue):
    """Validate source types once even when several rows point at the same file."""
    checks = {
        "tick_rate_hz": lambda x: type(x) in (int, float) and x >= 0,
        "final_score": lambda x: type(x) in (int, float),
        "frames_or_moves": lambda x: type(x) is int and x >= 0,
        "rng_seed": lambda x: type(x) in (int, str),
        "higher_is_better": lambda x: type(x) is bool,
        "actions": lambda x: isinstance(x, list),
        "extra": lambda x: "extra" not in run or isinstance(x, dict),
        "verified_double_run": lambda x: "verified_double_run" not in run or x is True,
        "determinism_hash": lambda x: isinstance(x, str) and HASH.fullmatch(x),
        "commit_sha": lambda x: isinstance(x, str) and len(x) >= 7,
        "verified_at": lambda x: isinstance(x, str) and len(x) >= 10,
    }
    for key in ("game_id", "agent_id", "level_id", "metric_label"):
        if not isinstance(run.get(key), str) or not run[key]:
            issue("invalid_source_field", field=key)
    for key, valid in checks.items():
        if not valid(run.get(key)):
            issue("invalid_source_field", field=key)
    record["explicit_double_run"] = "verified_double_run" in run
    record["double_run_source"] = double_run_field(run)
    record["determinism_hash"] = run.get("determinism_hash")
    record["action_check"] = "not_recorded"
    for key in ("determinism_hash", *AUX):
        values = []
        for obj in (run, extra(run)):
            if key in obj:
                value = obj[key]
                if isinstance(value, str) and AUX_HASH.fullmatch(value):
                    values.append("sha256:" + value.removeprefix("sha256:").lower())
                elif obj is not run or key in AUX:
                    issue("invalid_hash", field=key)
        if len(set(values)) > 1:
            issue("conflicting_source_hash", field=key)
        if (key == "actions_sha256" and values and isinstance(run.get("actions"), list)
                and isinstance(run.get("game_id"), str)):
            try:
                record["action_check"] = action_check(run, values[0])
            except (UnicodeError, RecursionError):
                record["action_check"] = "mismatch"
            if record["action_check"] == "mismatch":
                issue("action_hash_mismatch", field=key, recorded=values[0])


def compare(entry, run, record, board, issue):
    for key in CORE:
        if key not in entry:
            issue("missing_field", field=key)
        elif key in run and not same(entry[key], run[key]):
            issue("hash_mismatch" if key == "determinism_hash" else "field_mismatch",
                  field=key, leaderboard=entry[key], source=run[key])

    # integrate.py infers tier and defaults double-run to true. runner.py omits
    # action_count and puts a common commit on the leaderboard itself.
    if entry.get("verified_double_run") is not True:
        issue("invalid_verification", field="verified_double_run")
    if "action_count" in entry or "skipped_runs" in board:
        if isinstance(run.get("actions"), list):
            count = len(run["actions"])
            if type(entry.get("action_count")) is not int or entry["action_count"] != count:
                issue("action_count_mismatch", field="action_count", leaderboard=entry.get("action_count"), source=count)
    commit = entry.get("commit_sha", board.get("commit_sha"))
    if ("commit_sha" in entry or "commit_sha" in board) and commit != run.get("commit_sha"):
        issue("field_mismatch", field="commit_sha", leaderboard=commit, source=run.get("commit_sha"))
    if run.get("agent_tier") and entry.get("agent_tier") != run["agent_tier"]:
        issue("field_mismatch", field="agent_tier", leaderboard=entry.get("agent_tier"), source=run["agent_tier"])
    if "extra" in entry and not isinstance(entry["extra"], dict):
        issue("invalid_extra", field="extra")
    for key in (*AUX, "determinism_hash", "solved"):
        source = extra(run).get(key, run.get(key))
        # A few integrations promoted top-level fields into leaderboard.extra.
        if key in AUX and key in extra(run) and key not in entry and key not in extra(entry):
            issue("missing_field", field="extra." + key)
        for obj, prefix in ((entry, ""), (extra(entry), "extra.")):
            if key not in obj or (not prefix and key == "determinism_hash"):
                continue
            value = obj[key]
            if key == "solved":
                if not same(source, value):
                    issue("field_mismatch", field=prefix + key, leaderboard=value, source=source)
            elif not (isinstance(value, str) and AUX_HASH.fullmatch(value) and isinstance(source, str)
                      and value.removeprefix("sha256:").lower() == source.removeprefix("sha256:").lower()):
                issue("hash_mismatch", field=prefix + key, leaderboard=value, source=source)
    # Compare other copied adapter digests only against the same key. For
    # example, a map hash and a terminal-state hash have different meanings.
    for key, value in extra(run).items():
        if key not in (*AUX, "determinism_hash") and key.endswith(("_hash", "_sha256")):
            if key not in extra(entry) or not same(value, extra(entry)[key]):
                issue("hash_mismatch", field="extra." + key, leaderboard=extra(entry).get(key), source=value)
    if "run_sha256" in entry and entry["run_sha256"] != record["file_sha256"]:
        issue("hash_mismatch", field="run_sha256", leaderboard=entry["run_sha256"], source=record["file_sha256"])


def audit(root: Path) -> dict:
    root = root.resolve()
    directory = root / RUNS
    path = root / BOARD
    if directory.resolve() != directory or not directory.is_dir() or path.resolve() != path:
        raise ValueError("expected local data/leaderboard.json and submissions/runs")
    data = path.read_bytes()
    board = decode(data)
    if (not isinstance(board, dict) or board.get("schema_version", "1.0") != "1.0"
            or not isinstance(board.get("entries"), list)):
        raise ValueError("expected leaderboard schema 1.0 with an entries array")

    entries = board["entries"]
    issues, files = [], {}
    references = defaultdict(list)
    if "total_runs" in board and not same(board["total_runs"], len(entries)):
        issues.append(dict(code="total_runs_mismatch", actual=len(entries), declared=board["total_runs"]))
    for i, entry in enumerate(entries):
        ref = entry.get("run_file") if isinstance(entry, dict) else None
        if (not isinstance(ref, str) or not ref.startswith(RUNS + "/") or not ref.endswith(".json")
                or "\\" in ref or "\x00" in ref or any(p in (".", "..", "") for p in ref.split("/"))):
            issues.append(dict(code="invalid_run_file", index=i, run_file=ref))
            continue
        references[ref].append(i)

    # Drive the reads from the on-disk inventory, never from leaderboard strings.
    inventory = {p.relative_to(root).as_posix(): p for p in directory.rglob("*.json")}
    for ref in sorted(inventory.keys() | references.keys()):
        indices = references.get(ref, [])
        record = files[ref] = {"indices": indices}

        def issue(code, **details):
            issues.append(dict(code=code, run_file=ref, indices=indices, **details))

        if len(indices) > 1:
            issue("duplicate_binding")
        if ref not in inventory:
            issue("missing_file")
            continue
        source = inventory[ref]
        if not indices:
            issue("orphan")
        if source.is_symlink() or not source.is_file():
            issue("unsafe_file")
            continue
        try:
            raw = source.read_bytes()
            record["file_sha256"] = digest(raw)
            run = decode(raw)
        except (ValueError, OSError, RecursionError) as exc:
            issue("invalid_json", reason=str(exc))
            continue
        kind = record["schema"] = schema(run)
        if not kind.startswith("1.0/"):
            if indices:
                issue("unsupported_schema", schema=kind)
            continue
        check_source(run, record, issue)
        for i in indices:
            compare(entries[i], run, record, board,
                    lambda code, **details: issue(code, index=i, **details))

    hashes = Counter(r["determinism_hash"] for r in files.values()
                     if r["indices"] and isinstance(r.get("determinism_hash"), str))
    summary = dict(entries=len(entries), files=len(inventory), referenced_files=len(references),
                   shared_determinism_hash_groups=sum(n > 1 for n in hashes.values()),
                   orphan_files=len(inventory.keys() - references.keys()),
                   missing_files=len(references.keys() - inventory.keys()),
                   duplicate_bindings=sum(len(v) > 1 for v in references.values()),
                   schemas=Counter(r["schema"] for r in files.values() if "schema" in r),
                   action_checks=Counter(r["action_check"] for r in files.values() if "action_check" in r),
                   double_run_sources=Counter(r.get("double_run_source") or "unrecorded" for r in files.values()),
                   defaulted_double_run=sum(r.get("explicit_double_run") is False for r in files.values()),
                   issues=Counter(item["code"] for item in issues))
    return dict(ok=not issues, leaderboard_sha256=digest(data), summary=summary, issues=issues, files=files)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--root", type=Path, default=ROOT, help="repository root (defaults to script checkout)")
    parser.add_argument("--output", "-o", type=Path, help="write detailed JSON here and print only summary")
    args = parser.parse_args(argv)
    try:
        result = audit(args.root)
        output = json.dumps(result, indent=2, sort_keys=True, allow_nan=False) + "\n"
        if args.output:
            path = args.output.resolve()
            if (path == args.root.resolve() / BOARD or path.is_relative_to(args.root.resolve() / RUNS)
                    or (path.exists() and path.stat().st_nlink > 1)):
                raise ValueError("refusing to overwrite audit inputs")
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(output, encoding="utf-8")
            print(json.dumps(result["summary"], sort_keys=True))
        else:
            sys.stdout.write(output)
        return 0 if result["ok"] else 1
    except (OSError, ValueError, RecursionError) as exc:
        print(f"identity audit: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
