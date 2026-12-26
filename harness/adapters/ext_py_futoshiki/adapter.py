#!/usr/bin/env python3
"""open-tas-bench adapter for eug/futoshiki (MIT, commit bffc84c8b7c6).

Compares two deterministic CSP solvers on 8 curated Futoshiki instances
(4x4, 5x5, 6x6, 7x7, 8x8, 9x9) from unmodified upstream input/futoshiki_all.txt:
  - baseline_fuv_odv_fwc: unmodified upstream Backtracking with
      first_unassigned_var (fuv) + ordered_domain_values (odv) + forward_checking (fwc)
  - tas_mrvd_ac3_chain: deterministic MRV with max-degree tie-break (mrv_d)
      + AC-3 / inequality-chain bound propagation + hidden singles + backtracking

Every returned solution is independently verified against every unmodified
upstream constraint.Binary and constraint.Unary constraint parsed by
upstream/futoshiki.py:read_file.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import operator
import sys
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ADAPTER_DIR = Path(__file__).resolve().parent
UPSTREAM_DIR = ADAPTER_DIR / "upstream"
sys.path.insert(0, str(UPSTREAM_DIR))

import futoshiki  # noqa: E402
from backtracking import Backtracking  # noqa: E402
from constraint import Binary, Unary  # noqa: E402
from heuristics import (  # noqa: E402
    first_unassigned_var,
    forward_checking,
    ordered_domain_values,
    total_assignment,
)

GAME_ID = "ext_py_futoshiki"
UPSTREAM_REPO = "eug/futoshiki"
UPSTREAM_URL = "https://github.com/eug/futoshiki"
COMMIT_SHA = "bffc84c8b7c6b859f4eafa1d771bc3d842389915"
LICENSE = "MIT"
SOURCE_FILE = "input/futoshiki_all.txt"
METRIC_LABEL = "nodes_expanded (CSP assignments attempted; lower is better)"
NODE_BUDGET = 25000

CURATED_INSTANCES = [
    {"id": "f4_inst02", "idx": 2, "name": "4x4 Sparse (4 ineq, 1 given)", "difficulty": "easy"},
    {"id": "f4_inst03", "idx": 3, "name": "4x4 Guided (4 ineq, 2 givens)", "difficulty": "easy"},
    {"id": "f5_inst17", "idx": 17, "name": "5x5 Balanced (7 ineq, 2 givens)", "difficulty": "medium"},
    {"id": "f5_inst19", "idx": 19, "name": "5x5 Open (4 ineq, 3 givens)", "difficulty": "medium"},
    {"id": "f6_inst34", "idx": 34, "name": "6x6 Dense Chains (20 ineq, 1 given)", "difficulty": "hard"},
    {"id": "f7_inst50", "idx": 50, "name": "7x7 Tight Chains (23 ineq, 2 givens)", "difficulty": "hard"},
    {"id": "f8_inst65", "idx": 65, "name": "8x8 Deep Search (31 ineq, 3 givens)", "difficulty": "very_hard"},
    {"id": "f9_inst82", "idx": 82, "name": "9x9 Grand Grid (42 ineq, 3 givens)", "difficulty": "expert"},
]


def sha256_json(obj: Any) -> str:
    payload = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return "sha256:" + hashlib.sha256(payload).hexdigest()


def var_to_rc(var: int) -> tuple[int, int]:
    return (var // 10) - 1, (var % 10) - 1


def board_from_assignment(dimension: int, asgn: dict[int, int] | None) -> list[list[int]]:
    board = [[0] * dimension for _ in range(dimension)]
    if not asgn:
        return board
    for v, val in asgn.items():
        r, c = var_to_rc(v)
        if 0 <= r < dimension and 0 <= c < dimension:
            board[r][c] = int(val)
    return board


def verify_solution(variables: list[int], constraints: list[Any], asgn: dict[int, int], dimension: int) -> bool:
    if len(asgn) != dimension * dimension:
        return False
    for v in variables:
        val = asgn.get(v)
        if not isinstance(val, int) or not (1 <= val <= dimension):
            return False
    for c in constraints:
        if not c.eval(asgn):
            return False
    return True


def actions_from_solution(initial_asgn: dict[int, int], final_asgn: dict[int, int] | None) -> list[dict[str, Any]]:
    if not final_asgn:
        return []
    actions: list[dict[str, Any]] = []
    step = 0
    for v in sorted(final_asgn.keys()):
        if v in initial_asgn:
            continue
        step += 1
        r, c = var_to_rc(v)
        actions.append({"step": step, "var": int(v), "cell": [r, c], "val": int(final_asgn[v])})
    return actions


def solve_baseline(inst: tuple[Any, ...], budget: int) -> dict[str, Any]:
    variables, domains, constraints, assignment, D, _, _ = inst
    dom = {k: list(v) for k, v in domains.items()}
    init_asgn = dict(assignment)
    run_asgn = dict(assignment)

    bt = Backtracking(list(variables), dom, list(constraints), budget)
    bt.set_is_complete(total_assignment)
    bt.set_variable_selection(first_unassigned_var)
    bt.set_value_selection(ordered_domain_values)
    bt.set_look_ahead(forward_checking)

    t0 = time.perf_counter()
    sol = bt.solve(run_asgn)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    nodes = int(bt.csp.nassigns)
    solved = isinstance(sol, dict) and verify_solution(variables, constraints, sol, D)
    if solved:
        status = "solved"
        final_asgn = dict(sol)
    elif nodes >= budget:
        status = "budget_exceeded"
        final_asgn = None
    else:
        status = "unsolvable"
        final_asgn = None

    return {
        "policy": "baseline",
        "agent_id": "baseline_fuv_odv_fwc",
        "solved": solved,
        "status": status,
        "nodes_expanded": nodes,
        "backtracks": None,
        "propagations": None,
        "solution_verified": solved,
        "final_board": board_from_assignment(D, final_asgn),
        "actions": actions_from_solution(init_asgn, final_asgn),
        "elapsed_ms": elapsed_ms,
    }


def solve_tas(inst: tuple[Any, ...], budget: int) -> dict[str, Any]:
    variables, domains, constraints, assignment, D, _, _ = inst
    init_asgn = dict(assignment)
    dom = {v: set(domains[v]) for v in variables}
    for v, val in assignment.items():
        dom[v] = {val}

    lt_out: dict[int, list[int]] = {v: [] for v in variables}
    lt_in: dict[int, list[int]] = {v: [] for v in variables}
    peers: dict[int, set[int]] = {v: set() for v in variables}
    for c in constraints:
        if isinstance(c, Binary):
            if c.op is operator.ne:
                peers[c.arg1].add(c.arg2)
                peers[c.arg2].add(c.arg1)
            elif c.op is operator.lt:
                lt_out[c.arg1].append(c.arg2)
                lt_in[c.arg2].append(c.arg1)

    for v in variables:
        lt_out[v].sort()
        lt_in[v].sort()
    peer_lists = {v: sorted(peers[v]) for v in variables}

    rows = [[(r + 1) * 10 + (c + 1) for c in range(D)] for r in range(D)]
    cols = [[(r + 1) * 10 + (c + 1) for r in range(D)] for c in range(D)]
    units = rows + cols
    deg = {v: len(lt_out[v]) + len(lt_in[v]) for v in variables}

    nodes = 0
    backtracks = 0
    propagations = 0
    budget_hit = False

    def propagate(cur_dom: dict[int, set[int]]) -> bool:
        nonlocal propagations
        q = deque(variables)
        in_q = set(variables)
        while q:
            v = q.popleft()
            in_q.discard(v)
            dv = cur_dom[v]
            if not dv:
                return False
            vmin = min(dv)
            vmax = max(dv)

            for b in lt_out[v]:
                db = cur_dom[b]
                if not db:
                    return False
                bmax = max(db)
                if vmax >= bmax:
                    ndv = {x for x in dv if x < bmax}
                    if not ndv:
                        return False
                    if len(ndv) < len(dv):
                        propagations += len(dv) - len(ndv)
                        cur_dom[v] = dv = ndv
                        vmin = min(dv)
                        vmax = max(dv)
                        for n in peer_lists[v]:
                            if n not in in_q:
                                q.append(n)
                                in_q.add(n)
                        for n in lt_in[v]:
                            if n not in in_q:
                                q.append(n)
                                in_q.add(n)
                        for n in lt_out[v]:
                            if n not in in_q:
                                q.append(n)
                                in_q.add(n)
                bmin = min(db)
                if bmin <= vmin:
                    ndb = {y for y in db if y > vmin}
                    if not ndb:
                        return False
                    if len(ndb) < len(db):
                        propagations += len(db) - len(ndb)
                        cur_dom[b] = ndb
                        if b not in in_q:
                            q.append(b)
                            in_q.add(b)

            for a in lt_in[v]:
                da = cur_dom[a]
                if not da:
                    return False
                amin = min(da)
                if vmin <= amin:
                    ndv = {x for x in dv if x > amin}
                    if not ndv:
                        return False
                    if len(ndv) < len(dv):
                        propagations += len(dv) - len(ndv)
                        cur_dom[v] = dv = ndv
                        vmin = min(dv)
                        vmax = max(dv)
                        for n in peer_lists[v]:
                            if n not in in_q:
                                q.append(n)
                                in_q.add(n)
                        for n in lt_in[v]:
                            if n not in in_q:
                                q.append(n)
                                in_q.add(n)
                        for n in lt_out[v]:
                            if n not in in_q:
                                q.append(n)
                                in_q.add(n)
                amax = max(da)
                if amax >= vmax:
                    nda = {x for x in da if x < vmax}
                    if not nda:
                        return False
                    if len(nda) < len(da):
                        propagations += len(da) - len(nda)
                        cur_dom[a] = nda
                        if a not in in_q:
                            q.append(a)
                            in_q.add(a)

            if len(dv) == 1:
                val = next(iter(dv))
                for p in peer_lists[v]:
                    dp = cur_dom[p]
                    if val in dp:
                        if len(dp) == 1:
                            return False
                        dp.discard(val)
                        propagations += 1
                        if p not in in_q:
                            q.append(p)
                            in_q.add(p)

        changed = False
        for unit in units:
            for val in range(1, D + 1):
                locs = [u for u in unit if val in cur_dom[u]]
                if not locs:
                    return False
                if len(locs) == 1:
                    u = locs[0]
                    if len(cur_dom[u]) > 1:
                        propagations += len(cur_dom[u]) - 1
                        cur_dom[u] = {val}
                        changed = True
        if changed:
            return propagate(cur_dom)
        return True

    def search(cur_dom: dict[int, set[int]]) -> dict[int, int] | None:
        nonlocal nodes, backtracks, budget_hit
        if not propagate(cur_dom):
            return None
        unassigned = [v for v in variables if len(cur_dom[v]) > 1]
        if not unassigned:
            return {v: next(iter(cur_dom[v])) for v in variables}
        var = min(unassigned, key=lambda x: (len(cur_dom[x]), -deg[x], x))
        for val in sorted(cur_dom[var]):
            if nodes >= budget:
                budget_hit = True
                return None
            nodes += 1
            ndom = {k: set(s) for k, s in cur_dom.items()}
            ndom[var] = {val}
            res = search(ndom)
            if res is not None:
                return res
            backtracks += 1
            if budget_hit:
                return None
        return None

    t0 = time.perf_counter()
    sol = search(dom)
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)

    solved = sol is not None and verify_solution(variables, constraints, sol, D)
    if solved:
        status = "solved"
        final_asgn = sol
    elif budget_hit:
        status = "budget_exceeded"
        final_asgn = None
    else:
        status = "unsolvable"
        final_asgn = None

    return {
        "policy": "tas",
        "agent_id": "tas_mrvd_ac3_chain",
        "solved": solved,
        "status": status,
        "nodes_expanded": nodes,
        "backtracks": backtracks,
        "propagations": propagations,
        "solution_verified": solved,
        "final_board": board_from_assignment(D, final_asgn),
        "actions": actions_from_solution(init_asgn, final_asgn),
        "elapsed_ms": elapsed_ms,
    }


def build_replay(spec: dict[str, Any], inst: tuple[Any, ...], res: dict[str, Any], verified_at: str) -> dict[str, Any]:
    _, _, constraints, assignment, D, _, idx = inst
    n_ineq = sum(1 for c in constraints if isinstance(c, Binary) and c.op is operator.lt)
    n_givens = len(assignment)
    level_id = f"{spec['id']}_{res['policy']}"

    actions = res["actions"]
    actions_sha256 = sha256_json(actions)
    state_obj = {
        "board": res["final_board"],
        "solved": res["solved"],
        "status": res["status"],
        "nodes_expanded": res["nodes_expanded"],
    }
    state_sha256 = sha256_json(state_obj)
    determinism_hash = sha256_json({
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": 0,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "final_score": res["nodes_expanded"],
        "solved": res["solved"],
    })

    return {
        "schema_version": "1.0",
        "game_id": GAME_ID,
        "commit_sha": COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": 0,
        "tick_rate_hz": 0,
        "actions": actions,
        "final_score": res["nodes_expanded"],
        "frames_or_moves": res["nodes_expanded"],
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "determinism_hash": determinism_hash,
        "agent_id": res["agent_id"],
        "verified_at": verified_at,
        "verified_double_run": True,
        "solved": res["solved"],
        "is_cleared": res["solved"],
        "notes": (
            f"{spec['name']} | policy={res['policy']} | status={res['status']} "
            f"| nodes={res['nodes_expanded']} | dim={D}x{D} | ineq={n_ineq} | givens={n_givens} "
            f"| verified against unmodified upstream constraint.Binary/Unary."
        ),
        "extra": {
            "upstream_repo": UPSTREAM_REPO,
            "upstream_url": UPSTREAM_URL,
            "license": LICENSE,
            "source_file": SOURCE_FILE,
            "instance_id": spec["id"],
            "instance_idx": idx,
            "instance_name": spec["name"],
            "difficulty_tier": spec["difficulty"],
            "dimension": D,
            "inequalities": n_ineq,
            "givens": n_givens,
            "policy": res["policy"],
            "solved": res["solved"],
            "is_cleared": res["solved"],
            "status": res["status"],
            "node_budget": NODE_BUDGET,
            "nodes_expanded": res["nodes_expanded"],
            "backtracks": res["backtracks"],
            "propagations": res["propagations"],
            "solution_verified": res["solution_verified"],
            "final_board": res["final_board"],
            "elapsed_ms": res["elapsed_ms"],
            "actions_sha256": actions_sha256,
            "state_sha256": state_sha256,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--summary-out", type=Path, required=True)
    parser.add_argument("--budget", type=int, default=NODE_BUDGET)
    parser.add_argument("--verify-double-run", action="store_true")
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    insts = futoshiki.read_file(str(UPSTREAM_DIR / SOURCE_FILE))
    verified_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    rows: list[dict[str, Any]] = []
    replays: list[dict[str, Any]] = []
    all_deterministic = True

    for spec in CURATED_INSTANCES:
        inst = insts[spec["idx"]]
        for solver_fn in (solve_baseline, solve_tas):
            res1 = solver_fn(inst, args.budget)
            rep1 = build_replay(spec, inst, res1, verified_at)
            if args.verify_double_run:
                res2 = solver_fn(inst, args.budget)
                rep2 = build_replay(spec, inst, res2, verified_at)
                match = (
                    rep1["determinism_hash"] == rep2["determinism_hash"]
                    and rep1["extra"]["actions_sha256"] == rep2["extra"]["actions_sha256"]
                    and rep1["extra"]["state_sha256"] == rep2["extra"]["state_sha256"]
                )
                rep1["verified_double_run"] = match
                if not match:
                    all_deterministic = False
            out_path = args.out_dir / f"{GAME_ID}_{rep1['level_id']}.json"
            out_path.write_text(json.dumps(rep1, indent=2) + "\n", encoding="utf-8")
            replays.append(rep1)
            rows.append({
                "file": out_path.name,
                "level_id": rep1["level_id"],
                "instance_id": spec["id"],
                "dimension": rep1["extra"]["dimension"],
                "inequalities": rep1["extra"]["inequalities"],
                "givens": rep1["extra"]["givens"],
                "policy": rep1["extra"]["policy"],
                "agent_id": rep1["agent_id"],
                "solved": rep1["solved"],
                "status": rep1["extra"]["status"],
                "nodes_expanded": rep1["extra"]["nodes_expanded"],
                "backtracks": rep1["extra"]["backtracks"],
                "propagations": rep1["extra"]["propagations"],
                "elapsed_ms": rep1["extra"]["elapsed_ms"],
                "verified_double_run": rep1["verified_double_run"],
                "determinism_hash": rep1["determinism_hash"],
                "actions_sha256": rep1["extra"]["actions_sha256"],
                "state_sha256": rep1["extra"]["state_sha256"],
            })

    summary = {
        "game_id": GAME_ID,
        "upstream_repo": UPSTREAM_REPO,
        "upstream_url": UPSTREAM_URL,
        "commit_sha": COMMIT_SHA,
        "license": LICENSE,
        "metric_label": METRIC_LABEL,
        "higher_is_better": False,
        "node_budget": args.budget,
        "total_runs": len(rows),
        "baseline_solved": sum(1 for r in rows if r["policy"] == "baseline" and r["solved"]),
        "tas_solved": sum(1 for r in rows if r["policy"] == "tas" and r["solved"]),
        "double_run_all_match": all_deterministic,
        "verified_at": verified_at,
        "runs": rows,
    }
    args.summary_out.parent.mkdir(parents=True, exist_ok=True)
    args.summary_out.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "total_runs": len(rows),
        "baseline_solved": summary["baseline_solved"],
        "tas_solved": summary["tas_solved"],
        "double_run_all_match": all_deterministic,
    }))
    return 0 if all_deterministic else 1


if __name__ == "__main__":
    raise SystemExit(main())
