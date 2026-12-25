#!/usr/bin/env python3
"""v2 bitmask beam-search + local-window splicing TAS optimizer for ext_py_pacman_arena.

Preserves v1 adapter.py/cli.py unchanged and verifies every generated replay with
exact double-run determinism checks against unmodified pacman_arena.game.Game.
"""
from __future__ import annotations

import argparse
import heapq
import json
import random
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any

from adapter import (
    GAME_ID,
    LEVEL_ID,
    build_replay_record,
    ensure_pacman_arena,
    replay_actions,
    verify_double_run,
)


class FastMaze:
    """Bitmask representation of pacman-arena for fast exact state simulation."""

    def __init__(self, repo_path: str | Path) -> None:
        ensure_pacman_arena(repo_path)
        from pacman_arena.game import (
            DIRS,
            GHOST_CHASE_PROB,
            GHOST_STARTS,
            OPEN,
            PAC_START,
            PELLETS_START,
            distance_map,
            legal,
            step,
        )

        self.dir_names = list(DIRS.keys())
        self.dir_idx = {d: i for i, d in enumerate(self.dir_names)}
        self.ghost_chase_prob = GHOST_CHASE_PROB
        self.open_list = sorted(OPEN)
        self.cell_id = {c: i for i, c in enumerate(self.open_list)}
        self.n = len(self.open_list)
        self.pac_start = self.cell_id[PAC_START]
        self.g0_start = self.cell_id[GHOST_STARTS[0]]
        self.g1_start = self.cell_id[GHOST_STARTS[1]]
        all_mask = 0
        for p in PELLETS_START:
            all_mask |= 1 << self.cell_id[p]
        self.all_pellets_mask = all_mask
        self.pellet_count = len(PELLETS_START)

        legal_id: list[tuple[tuple[int, int], ...]] = []
        legal_mask: list[int] = []
        for c in self.open_list:
            lst = []
            m = 0
            for d in legal(c):
                nid = self.cell_id[step(c, d)]
                lst.append((self.dir_idx[d], nid))
                m |= 1 << nid
            legal_id.append(tuple(lst))
            legal_mask.append(m)
        self.legal_id = legal_id
        self.legal_mask = legal_mask
        self.legal_map = [dict(lst) for lst in legal_id]

        dist = [[0] * self.n for _ in range(self.n)]
        for u, c in enumerate(self.open_list):
            dm = distance_map(c)
            row = dist[u]
            for v, c2 in enumerate(self.open_list):
                row[v] = dm[c2]
        self.dist = dist

        opt_next = [tuple(nid for _, nid in legal_id[g]) for g in range(self.n)]
        chase_next = [[0] * self.n for _ in range(self.n)]
        for p in range(self.n):
            dp = dist[p]
            row = chase_next[p]
            for g in range(self.n):
                opts = opt_next[g]
                best_nid = opts[0]
                best_d = dp[best_nid]
                for nid in opts[1:]:
                    nd = dp[nid]
                    if nd < best_d:
                        best_d = nd
                        best_nid = nid
                row[g] = best_nid
        self.opt_next = opt_next
        self.chase_next = chase_next

    def heuristic(
        self,
        pac: int,
        mask: int,
        g0: int,
        g1: int,
        tick: int,
        weights: tuple[float, float, float, float, float, float, float],
    ) -> float:
        w_e, w_n, w_a, w_f, w_iso, w_leaf, w_dng = weights
        rem = mask.bit_count()
        eaten = self.pellet_count - rem
        dp = self.dist[pac]
        nearest = 999
        farthest = 0
        s_dist = 0
        iso = 0
        leaf = 0
        lm = self.legal_mask
        m = mask
        while m:
            lsb = m & -m
            pid = lsb.bit_length() - 1
            d = dp[pid]
            if d < nearest:
                nearest = d
            if d > farthest:
                farthest = d
            s_dist += d
            nb_cnt = (lm[pid] & mask).bit_count()
            if nb_cnt == 0:
                iso += 1
            elif nb_cnt == 1:
                leaf += 1
            m ^= lsb
        danger = 0.0
        if w_dng > 0.0:
            dg0 = dp[g0]
            dg1 = dp[g1]
            mg = dg0 if dg0 < dg1 else dg1
            if mg <= 1:
                danger = 5.0 if (tick & 1) == 1 else 2.0
            elif mg == 2:
                danger = 1.0 if (tick & 1) == 1 else 0.2
        avg_d = s_dist / rem if rem else 0.0
        return (
            w_e * eaten
            - w_n * nearest
            - w_a * avg_d
            - w_f * farthest
            - w_iso * iso
            - w_leaf * leaf
            - w_dng * danger
        )

    def beam_search(
        self,
        seed: int,
        beam_width: int,
        per_pac_cap: int,
        max_steps: int,
        weights: tuple[float, float, float, float, float, float, float],
        init_prefix: tuple[str, ...] = (),
    ) -> list[str] | None:
        rng = random.Random(seed)
        pac = self.pac_start
        g0, g1 = self.g0_start, self.g1_start
        mask = self.all_pellets_mask
        tick = 0
        acts0 = b""
        for dname in init_prefix:
            didx = self.dir_idx[dname]
            pac = self.legal_map[pac][didx]
            mask &= ~(1 << pac)
            tick += 1
            if pac == g0 or pac == g1:
                return None
            if (tick & 1) == 0:
                g0 = (
                    self.chase_next[pac][g0]
                    if rng.random() < self.ghost_chase_prob
                    else rng.choice(self.opt_next[g0])
                )
                g1 = (
                    self.chase_next[pac][g1]
                    if rng.random() < self.ghost_chase_prob
                    else rng.choice(self.opt_next[g1])
                )
                if pac == g0 or pac == g1:
                    return None
            acts0 += bytes((didx,))

        beam: list[tuple[float, int, int, int, int, Any, bytes]] = [
            (0.0, pac, mask, g0, g1, rng.getstate(), acts0)
        ]
        local_rng = random.Random()
        for depth in range(len(init_prefix), max_steps):
            tick = depth + 1
            ghost_moves = (tick & 1) == 0
            nxt_map: dict[tuple[int, int, int, int], tuple[float, int, int, int, int, Any, bytes]] = {}
            for _, p, m, ga, gb, rstate, acts in beam:
                for didx, npac in self.legal_id[p]:
                    if npac == ga or npac == gb:
                        continue
                    nmask = m & ~(1 << npac)
                    if nmask == 0:
                        return [self.dir_names[b] for b in (acts + bytes((didx,)))]
                    if ghost_moves:
                        local_rng.setstate(rstate)
                        nga = (
                            self.chase_next[npac][ga]
                            if local_rng.random() < self.ghost_chase_prob
                            else local_rng.choice(self.opt_next[ga])
                        )
                        if nga == npac:
                            continue
                        ngb = (
                            self.chase_next[npac][gb]
                            if local_rng.random() < self.ghost_chase_prob
                            else local_rng.choice(self.opt_next[gb])
                        )
                        if ngb == npac:
                            continue
                        nrstate = local_rng.getstate()
                    else:
                        nga, ngb = ga, gb
                        nrstate = rstate
                    key = (npac, nmask, nga, ngb)
                    if key in nxt_map:
                        continue
                    h = self.heuristic(npac, nmask, nga, ngb, tick, weights)
                    nxt_map[key] = (h, npac, nmask, nga, ngb, nrstate, acts + bytes((didx,)))
            if not nxt_map:
                break
            vals = list(nxt_map.values())
            if per_pac_cap > 0 and len(vals) > beam_width:
                vals.sort(key=lambda x: x[0], reverse=True)
                picked = []
                pac_cnt: dict[int, int] = {}
                overflow = []
                for item in vals:
                    p = item[1]
                    c = pac_cnt.get(p, 0)
                    if c < per_pac_cap:
                        picked.append(item)
                        pac_cnt[p] = c + 1
                        if len(picked) >= beam_width:
                            break
                    else:
                        overflow.append(item)
                if len(picked) < beam_width:
                    picked.extend(overflow[: beam_width - len(picked)])
                beam = picked
            elif len(vals) > beam_width:
                beam = heapq.nlargest(beam_width, vals, key=lambda x: x[0])
            else:
                beam = sorted(vals, key=lambda x: x[0], reverse=True)
        return None


def _trace_full(fm: FastMaze, seed: int, acts: list[str]) -> list[tuple[int, int, int, int, int, Any]]:
    rng = random.Random(seed)
    pac, g0, g1, mask, tick = fm.pac_start, fm.g0_start, fm.g1_start, fm.all_pellets_mask, 0
    states = [(pac, mask, g0, g1, tick, rng.getstate())]
    for dname in acts:
        didx = fm.dir_idx[dname]
        pac = fm.legal_map[pac][didx]
        mask &= ~(1 << pac)
        tick += 1
        assert pac != g0 and pac != g1
        if (tick & 1) == 0:
            g0 = fm.chase_next[pac][g0] if rng.random() < fm.ghost_chase_prob else rng.choice(fm.opt_next[g0])
            g1 = fm.chase_next[pac][g1] if rng.random() < fm.ghost_chase_prob else rng.choice(fm.opt_next[g1])
            assert pac != g0 and pac != g1
        states.append((pac, mask, g0, g1, tick, rng.getstate()))
    return states


def _test_tail(
    fm: FastMaze,
    pac: int,
    mask: int,
    g0: int,
    g1: int,
    tick: int,
    rstate: Any,
    tail: list[str],
) -> bool:
    rng = random.Random()
    rng.setstate(rstate)
    for dname in tail:
        didx = fm.dir_idx[dname]
        nxt = fm.legal_map[pac].get(didx)
        if nxt is None:
            return False
        pac = nxt
        mask &= ~(1 << pac)
        tick += 1
        if pac == g0 or pac == g1:
            return False
        if (tick & 1) == 0:
            g0 = fm.chase_next[pac][g0] if rng.random() < fm.ghost_chase_prob else rng.choice(fm.opt_next[g0])
            g1 = fm.chase_next[pac][g1] if rng.random() < fm.ghost_chase_prob else rng.choice(fm.opt_next[g1])
            if pac == g0 or pac == g1:
                return False
        if mask == 0:
            return True
    return mask == 0


def splice_local_windows(
    fm: FastMaze,
    seed: int,
    actions: list[str],
    max_window: int = 12,
    max_nodes: int = 1200,
) -> list[str]:
    cur = list(actions)
    improved = True
    rng = random.Random()
    while improved:
        improved = False
        states = _trace_full(fm, seed, cur)
        length = len(cur)
        for i in range(length - 3):
            sp, sm, sg0, sg1, stick, srstate = states[i]
            for w in range(4, min(max_window + 1, length - i + 1)):
                j = i + w
                tp, tm, _, _, _, _ = states[j]
                max_k = w - 1
                if fm.dist[sp][tp] > max_k:
                    continue
                target_eaten_mask = sm & ~tm
                frontier: list[tuple[int, int, int, int, Any, bytes]] = [(sp, sm, sg0, sg1, srstate, b"")]
                for step_k in range(1, max_k + 1):
                    tick = stick + step_k
                    ghost_moves = (tick & 1) == 0
                    nxt_f: list[tuple[int, int, int, int, Any, bytes]] = []
                    seen: set[tuple[int, int, int, int]] = set()
                    rem_steps = max_k - step_k
                    for pac, mask, g0, g1, rstate, path in frontier:
                        for didx, npac in fm.legal_id[pac]:
                            if npac == g0 or npac == g1 or fm.dist[npac][tp] > rem_steps:
                                continue
                            nmask = mask & ~(1 << npac)
                            if ghost_moves:
                                rng.setstate(rstate)
                                ng0 = (
                                    fm.chase_next[npac][g0]
                                    if rng.random() < fm.ghost_chase_prob
                                    else rng.choice(fm.opt_next[g0])
                                )
                                if ng0 == npac:
                                    continue
                                ng1 = (
                                    fm.chase_next[npac][g1]
                                    if rng.random() < fm.ghost_chase_prob
                                    else rng.choice(fm.opt_next[g1])
                                )
                                if ng1 == npac:
                                    continue
                                nrstate = rng.getstate()
                            else:
                                ng0, ng1 = g0, g1
                                nrstate = rstate
                            if nmask == 0:
                                cur = cur[:i] + [fm.dir_names[b] for b in (path + bytes((didx,)))]
                                improved = True
                                break
                            if npac == tp and (nmask & target_eaten_mask) == 0:
                                tail = cur[j:]
                                if _test_tail(fm, npac, nmask, ng0, ng1, tick, nrstate, tail):
                                    cur = cur[:i] + [fm.dir_names[b] for b in (path + bytes((didx,)))] + tail
                                    improved = True
                                    break
                            key = (npac, nmask, ng0, ng1)
                            if key not in seen:
                                seen.add(key)
                                nxt_f.append((npac, nmask, ng0, ng1, nrstate, path + bytes((didx,))))
                        if improved:
                            break
                    if improved or not nxt_f:
                        break
                    if len(nxt_f) > max_nodes:
                        nxt_f.sort(key=lambda x: ((x[1] & target_eaten_mask).bit_count(), fm.dist[x[0]][tp]))
                        nxt_f = nxt_f[:max_nodes]
                    frontier = nxt_f
                if improved:
                    break
            if improved:
                break
    return cur


def _worker(args: tuple[Any, ...]) -> tuple[str, int, list[str] | None, float]:
    repo_path, seed, name, bw, cap, max_steps, weights, pref = args
    t0 = time.perf_counter()
    fm = FastMaze(repo_path)
    acts = fm.beam_search(seed, bw, cap, max_steps, weights, pref)
    if acts is not None:
        acts = splice_local_windows(fm, seed, acts, max_window=12, max_nodes=1200)
    return name, seed, acts, time.perf_counter() - t0


def optimize_v2_portfolio(
    seed: int,
    repo_path: str | Path,
    max_steps: int = 180,
    workers: int = 6,
) -> tuple[list[str], str, float]:
    t0 = time.perf_counter()
    configs: list[tuple[str, int, int, tuple[float, float, float, float, float, float, float], tuple[str, ...]]] = [
        ("v2_iso_div_b5000", 5000, 120, (100.0, 2.2, 0.3, 0.1, 45.0, 12.0, 1.0), ()),
        ("v2_iso_b8000_e120", 8000, 160, (120.0, 1.8, 0.0, 0.0, 50.0, 12.0, 0.5), ()),
        ("v2_iso_b8000_w0", 8000, 150, (100.0, 0.0, 0.0, 0.0, 50.0, 12.0, 0.0), ()),
        ("v2_iso_b8000_L", 8000, 160, (100.0, 2.0, 0.0, 0.0, 50.0, 12.0, 0.5), ("left",)),
        ("v2_iso_b8000_R", 8000, 160, (100.0, 2.0, 0.0, 0.0, 50.0, 12.0, 0.5), ("right",)),
        ("v2_iso_b16k_c250", 16000, 250, (120.0, 1.8, 0.0, 0.0, 50.0, 12.0, 0.5), ()),
    ]
    tasks = [(str(repo_path), seed, n, bw, cap, max_steps, w, p) for n, bw, cap, w, p in configs]
    best_rank = (-1, -1, -10**9, -10**9)
    best_actions: list[str] = []
    best_name = ""
    with ProcessPoolExecutor(max_workers=workers) as ex:
        for name, _, acts, elapsed in ex.map(_worker, tasks):
            if acts is None:
                print(f"  [seed={seed}] {name}: no clear within {max_steps} steps ({elapsed:.1f}s)")
                continue
            res = replay_actions(seed, acts, repo_path)
            rank = (1 if res["cleared"] else 0, res["score"], -res["lives_lost"], -res["actions_executed"])
            print(
                f"  [seed={seed}] {name}: score={res['score']} steps={res['actions_executed']} "
                f"deaths={res['lives_lost']} cleared={res['cleared']} ({elapsed:.1f}s)"
            )
            if rank > best_rank:
                best_rank = rank
                best_actions = acts
                best_name = name
    return best_actions, best_name, time.perf_counter() - t0


def main() -> int:
    ap = argparse.ArgumentParser(description="v2 TAS optimizer for ext_py_pacman_arena")
    ap.add_argument("--pacman-arena-path", default="/tmp/open-tas-ext-batch38/hakan-gecili__pacman-arena")
    ap.add_argument("--seeds", type=int, nargs="+", default=[42, 99])
    ap.add_argument("--out-dir", default="/tmp/open-tas-ext-batch38/runs_v2")
    ap.add_argument("--max-steps", type=int, default=180)
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--verify-files", nargs="*", default=[])
    args = ap.parse_args()

    if args.verify_files:
        ok_all = True
        for fp in args.verify_files:
            data = json.loads(Path(fp).read_text(encoding="utf-8"))
            ok, r1, r2 = verify_double_run(int(data["rng_seed"]), data["actions"], args.pacman_arena_path)
            match = (
                r1["determinism_hash"] == data["determinism_hash"] == r2["determinism_hash"]
                and r1["actions_sha256"] == data["actions_sha256"] == r2["actions_sha256"]
            )
            print(
                f"{'PASS' if (ok and match) else 'FAIL'} {fp}: score={r1['score']} "
                f"steps={r1['actions_executed']} deaths={r1['lives_lost']} cleared={r1['cleared']} "
                f"det={r1['determinism_hash']} act={r1['actions_sha256']}"
            )
            if not (ok and match):
                ok_all = False
        return 0 if ok_all else 1

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for seed in args.seeds:
        acts, winner, elapsed = optimize_v2_portfolio(seed, args.pacman_arena_path, args.max_steps, args.workers)
        rec = build_replay_record(
            seed=seed,
            actions=acts,
            agent_id="tas_beam_iso_v2",
            repo_path=args.pacman_arena_path,
            opt_seconds=elapsed,
            extra_notes=f"v2 bitmask isolated/leaf diversity beam + local-window splice (winner: {winner}).",
            selected_solver=winner,
        )
        out_path = out_dir / f"{GAME_ID}_{LEVEL_ID}_s{seed}_tas_beam_iso_v2.json"
        out_path.write_text(json.dumps(rec, indent=2) + "\n", encoding="utf-8")
        print(
            f"WROTE {out_path}: score={rec['final_score']} steps={rec['frames_or_moves']} "
            f"deaths={rec['extra']['deaths']} cleared={rec['extra']['cleared']} "
            f"det={rec['determinism_hash']} act={rec['actions_sha256']}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
