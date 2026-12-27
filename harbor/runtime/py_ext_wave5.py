#!/usr/bin/env python3
"""Shared zero-duplication Python external-adapter replay dispatcher for Wave 5 Harbor v1.0 tasks.

Replays candidate action tapes directly against self-contained, in-repo pure-Python
vendored adapters under `<repo_root>/harness/adapters/ext_py_*/` without duplicating
any game kernels or requiring external network / temp-directory paths.
"""
from __future__ import annotations

import contextlib
import importlib.util
import io
import random
import sys
from pathlib import Path
from typing import Any


_MOD_CACHE: dict[tuple[str, str], Any] = {}


def _load_py_module(
    module_key: str,
    file_path: Path,
    extra_sys_paths: list[Path] | None = None,
    evict_modules: tuple[str, ...] = (),
) -> Any:
    cache_key = (module_key, str(file_path.resolve()))
    if cache_key in _MOD_CACHE:
        return _MOD_CACHE[cache_key]

    saved_path = list(sys.path)
    for mod_name in evict_modules:
        for k in [k for k in list(sys.modules) if k == mod_name or k.startswith(mod_name + ".")]:
            sys.modules.pop(k, None)
    for p in reversed(extra_sys_paths or []):
        ps = str(p.resolve())
        if ps in sys.path:
            sys.path.remove(ps)
        sys.path.insert(0, ps)
    try:
        spec = importlib.util.spec_from_file_location(module_key, str(file_path))
        if spec is None or spec.loader is None:
            raise RuntimeError(f"Failed to load module spec from {file_path}")
        mod = importlib.util.module_from_spec(spec)
        sys.modules[module_key] = mod
        spec.loader.exec_module(mod)
        _MOD_CACHE[cache_key] = mod
        return mod
    finally:
        sys.path[:] = saved_path


def _is_int(val: Any) -> bool:
    return isinstance(val, int) and not isinstance(val, bool)


def _strip_policy_suffix(level_id: str) -> tuple[str, str]:
    for suf in ("_tas_solver", "_tas_opt", "_tas", "_baseline"):
        if level_id.endswith(suf):
            return level_id[: -len(suf)], suf[1:]
    return level_id, "tas"


def _require_non_empty_list(actions: Any, label: str) -> None:
    if not isinstance(actions, list) or not actions:
        raise ValueError(f"{label} actions must be a non-empty JSON list")


# ---------------------------------------------------------------------------
# 1. ext_py_gabriel_peg_solitaire (in-memory board load, zero temp-dir)
# ---------------------------------------------------------------------------
def _replay_gabriel_peg_solitaire(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_gabriel_peg_solitaire"
    mod = _load_py_module("_tasbench_w5_gabriel_peg", ad_dir / "adapter.py", [ad_dir])
    up = mod.load_upstream(ad_dir / "upstream")
    puzzles = mod.build_puzzles(ad_dir / "upstream")

    level_id = task["level_id"]
    base_id, _ = _strip_policy_suffix(level_id)
    pz = next((p for p in puzzles if p["puzzle_id"] == base_id), None)
    if pz is None:
        raise ValueError(f"Unknown ext_py_gabriel_peg_solitaire level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_gabriel_peg_solitaire")

    lines = pz["board"].strip().splitlines()
    height = len(lines)
    width = max(len(ln) for ln in lines)
    state = [list(ln) for ln in lines]
    start_pegs = sum(row.count("o") for row in state)
    pegs = start_pegs
    _ = up["Game"]

    for idx, act in enumerate(actions):
        if not isinstance(act, dict):
            raise ValueError(f"Invalid peg action at index {idx}: {act!r}")
        for k in ("from", "over", "to"):
            v = act.get(k)
            if not isinstance(v, list) or len(v) != 2 or not (_is_int(v[0]) and _is_int(v[1])):
                raise ValueError(f"Invalid {k} coord at index {idx}: {act!r}")
        fr, fc = act["from"]
        mr, mc = act["over"]
        tr, tc = act["to"]
        if not (0 <= fr < height and 0 <= fc < width and 0 <= tr < height and 0 <= tc < width):
            raise ValueError(f"Out-of-bounds jump at index {idx}: {act!r}")
        if (mr, mc) != ((fr + tr) // 2, (fc + tc) // 2) or (abs(fr - tr), abs(fc - tc)) not in ((2, 0), (0, 2)):
            raise ValueError(f"Non-orthogonal jump geometry at index {idx}: {act!r}")
        if state[fr][fc] != "o" or state[mr][mc] != "o" or state[tr][tc] != "x":
            raise ValueError(f"Illegal peg jump at index {idx}: {act!r}")
        state[fr][fc] = "x"
        state[mr][mc] = "x"
        state[tr][tc] = "o"
        pegs -= 1

    final_grid = ["".join(row) for row in state]
    pegs_removed = start_pegs - pegs
    solved = pegs == 1
    final_score = (1000 if solved else 0) + pegs_removed
    actions_sha = mod.sha256_json(actions)
    state_sha = mod.sha256_json({"final_grid": final_grid, "remaining_pegs": pegs, "solved": solved})
    det_sha = mod.sha256_json({
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": final_score,
        "frames_or_moves": len(actions),
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": len(actions),
        "determinism_hash": str(det_sha),
        "done": True,
        "solved": solved,
        "info": {"remaining_pegs": pegs, "pegs_removed": pegs_removed},
    }



# ---------------------------------------------------------------------------
# 3. ext_py_hitori
# ---------------------------------------------------------------------------
def _replay_hitori(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_hitori"
    mod = _load_py_module("_tasbench_w5_hitori", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, _ = _strip_policy_suffix(level_id)
    spec = next((s for s in mod.PUZZLE_SPECS if s["puzzle_id"] == base_id), None)
    if spec is None:
        raise ValueError(f"Unknown ext_py_hitori level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_hitori")
    for idx, a in enumerate(actions):
        if not isinstance(a, dict) or not all(_is_int(a.get(k)) for k in ("r", "c", "val")) or a.get("action") != "shade":
            raise ValueError(f"Invalid hitori action at index {idx}: {a!r}")

    grid, _meta = mod.generate_puzzle(spec)
    n = spec["n"]
    solved, msg, _shade = mod.replay_and_verify(grid, actions)
    if not solved and ("out of bounds" in msg or "duplicate" in msg or "value mismatch" in msg):
        raise ValueError(f"Illegal hitori action: {msg}")

    status = "solved" if solved else "unsolved"
    shaded_count = len(actions)
    final_score = shaded_count if solved else n * n
    det_hash = mod.sha256_json({
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": spec["seed"],
        "grid": grid,
        "actions": actions,
        "final_score": final_score,
        "frames_or_moves": shaded_count,
        "solved": solved,
        "status": status,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": shaded_count,
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": bool(solved),
        "info": {"status": status, "message": msg},
    }


# ---------------------------------------------------------------------------
# 4. ext_py_ljiang_bridges
# ---------------------------------------------------------------------------
def _replay_ljiang_bridges(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_ljiang_bridges"
    mod = _load_py_module("_tasbench_w5_ljiang_bridges", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, policy = _strip_policy_suffix(level_id)
    spec = next((p for p in mod.PUZZLE_SUITE if p["id"] == base_id), None)
    if spec is None:
        raise ValueError(f"Unknown ext_py_ljiang_bridges level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_ljiang_bridges")

    islands, numbers, edges, size = mod._build_puzzle(spec)
    assign = [0] * len(edges)
    seen_edges: set[int] = set()
    for idx, a in enumerate(actions):
        if not isinstance(a, dict) or not _is_int(a.get("edge")) or not _is_int(a.get("bridges")):
            raise ValueError(f"Invalid bridges action at index {idx}: {a!r}")
        e = int(a["edge"])
        b = int(a["bridges"])
        if not (0 <= e < len(edges)) or b not in (1, 2) or e in seen_edges:
            raise ValueError(f"Illegal bridges edge/count at index {idx}: {a!r}")
        seen_edges.add(e)
        assign[e] = b

    check = mod._verify_assignment(islands, numbers, edges, assign)
    final_score = mod._compute_score(check)
    state_payload = {
        "puzzle_id": spec["id"],
        "size": size,
        "islands": [list(p) for p in islands],
        "numbers": numbers,
        "assign": assign,
        "solved": check["solved"],
        "satisfied_islands": check["satisfied_islands"],
        "degree_deficit": check["degree_deficit"],
        "crossings": check["crossings"],
        "connected": check["connected"],
        "bridges_placed": check["bridges_placed"],
    }
    agent_id = "baseline_greedy" if policy == "baseline" else "tas_exact_solver"
    actions_sha = mod._sha256_prefixed(actions)
    state_sha = mod._sha256_prefixed(state_payload)
    det_sha = mod._sha256_prefixed({
        "game_id": mod.ADAPTER_ID,
        "commit_sha": mod.UPSTREAM_COMMIT,
        "puzzle_id": spec["id"],
        "policy": policy,
        "agent_id": agent_id,
        "rng_seed": spec["seed"],
        "final_score": final_score,
        "solved": check["solved"],
        "frames_or_moves": len(actions),
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": len(actions),
        "determinism_hash": str(det_sha),
        "done": True,
        "solved": bool(check["solved"]),
        "info": check,
    }


# ---------------------------------------------------------------------------
# 5. ext_py_wordlesmith
# ---------------------------------------------------------------------------
def _replay_wordlesmith(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_wordlesmith"
    mod = _load_py_module("_tasbench_w5_wordlesmith", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, policy = _strip_policy_suffix(level_id)
    sc = next((s for s in mod.SCENARIOS if s["scenario_id"] == base_id), None)
    if sc is None:
        raise ValueError(f"Unknown ext_py_wordlesmith level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_wordlesmith")

    answers = mod.load_curated_answers()
    answer_set = set(answers)
    target = sc["target_word"]
    state = mod.GameState.new(answers=answers, allowed_guesses=answers)

    states: list[dict[str, Any]] = []
    solved = False
    turns_taken = mod.FAILED

    for idx, a in enumerate(actions):
        if not isinstance(a, dict) or not isinstance(a.get("guess"), str):
            raise ValueError(f"Invalid wordlesmith action at index {idx}: {a!r}")
        guess = a["guess"]
        if guess not in answer_set:
            raise ValueError(f"Illegal wordlesmith guess at index {idx}: {guess!r}")
        if idx >= mod.MAX_TURNS:
            raise ValueError(f"Too many turns (> {mod.MAX_TURNS})")
        turn = idx + 1
        pattern_code = mod.feedback(guess, target)
        state.record(guess, pattern_code)
        candidates_after = len(state.candidates)
        states.append({
            "turn": turn,
            "guess": guess,
            "pattern_code": pattern_code,
            "candidates_after": candidates_after,
            "solved": pattern_code == mod.ALL_GREEN,
        })
        if pattern_code == mod.ALL_GREEN:
            solved = True
            turns_taken = turn
            if idx != len(actions) - 1:
                raise ValueError("Extra actions after solving Wordle")
            break

    strategy_name = str(
        task.get("replay_params", {}).get(
            "strategy_name",
            "entropy_minimax" if policy != "baseline" else "first_consistent",
        )
    )
    actions_sha256 = mod.sha256_json(actions)
    state_sha256 = mod.sha256_json(states)
    det_hash = mod.sha256_json({
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "target": target,
        "strategy": strategy_name,
        "solved": solved,
        "turns_taken": turns_taken,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
    })
    return {
        "final_score": float(turns_taken),
        "frames_or_moves": len(actions),
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": solved,
        "info": {"turns_taken": turns_taken},
    }


# ---------------------------------------------------------------------------
# 6. ext_py_ctkano_tictactoe
# ---------------------------------------------------------------------------
def _replay_ctkano_tictactoe(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_ctkano_tictactoe"
    mod = _load_py_module("_tasbench_w5_ctkano_ttt", ad_dir / "adapter.py", [ad_dir], evict_modules=("src",))

    level_id = task["level_id"]
    base_id, policy_name = _strip_policy_suffix(level_id)
    opening = next((o for o in mod.OPENINGS if o["id"] == base_id), None)
    if opening is None:
        raise ValueError(f"Unknown ext_py_ctkano_tictactoe level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_ctkano_tictactoe")

    board = [[1, 2, 3], [4, 5, 6], [7, 8, 9]]
    victory = None
    for idx, a in enumerate(actions):
        if not isinstance(a, dict) or not (_is_int(a.get("row")) and _is_int(a.get("col"))):
            raise ValueError(f"Invalid tictactoe action at index {idx}: {a!r}")
        r, c = int(a["row"]), int(a["col"])
        free = mod.FREE_FIELDS.make_list_of_free_fields(board)
        if (r, c) not in free:
            raise ValueError(f"Illegal tictactoe move ({r}, {c}) at index {idx}")
        player_label = a.get("player")
        if player_label not in ("X", "O"):
            raise ValueError(f"Invalid player {player_label!r} at index {idx}")
        mark = mod.AGENT_MARK if player_label == "X" else mod.OPP_MARK
        if idx < len(opening["prefix"]):
            exp_m, exp_r, exp_c = opening["prefix"][idx]
            if (r, c, mark) != (exp_r, exp_c, exp_m):
                raise ValueError(f"Opening prefix mismatch at index {idx}")
        elif player_label == "O":
            opp_r, opp_c = mod.choose_opponent_move(board, {"nodes": 0})
            if (r, c) != (opp_r, opp_c):
                raise ValueError(f"Opponent move mismatch at index {idx}: got {(r, c)}, expected {(opp_r, opp_c)}")
        board[r][c] = mark
        victory = mod.WIN_CRITERIA.check_victory_for(board, mark)
        if victory is not None:
            if idx != len(actions) - 1:
                raise ValueError("Extra actions after game ended")
            break

    moves = len(actions)
    if victory == "me":
        final_score = 1000 + max(0, 9 - moves)
        solved = True
    elif victory is None:
        if mod.FREE_FIELDS.make_list_of_free_fields(board):
            raise ValueError("Incomplete tictactoe action tape")
        final_score = 500
        solved = False
    else:
        final_score = max(0, 100 + moves)
        solved = False

    final_state = [[str(cell) for cell in row] for row in board]
    actions_sha = mod._sha256_json(actions)
    state_sha = mod._sha256_json(final_state)
    det_sha = mod._sha256_json({
        "game_id": mod.GAME_ID,
        "commit": mod.UPSTREAM_COMMIT,
        "opening": opening["id"],
        "policy": policy_name,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": final_score,
        "moves": moves,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": moves,
        "determinism_hash": str(det_sha),
        "done": True,
        "solved": solved,
        "info": {"victory": victory},
    }


# ---------------------------------------------------------------------------
# 7. ext_py_ultimate_tictactoe
# ---------------------------------------------------------------------------
def _replay_ultimate_tictactoe(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_ultimate_tictactoe"
    mod = _load_py_module("_tasbench_w5_uttt", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, policy_name = _strip_policy_suffix(level_id)
    opening = next((o for o in mod.OPENINGS if o["id"] == base_id), None)
    if opening is None:
        raise ValueError(f"Unknown ext_py_ultimate_tictactoe level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_ultimate_tictactoe")

    board = mod.Board()
    state = board.starting_state()
    history = [state]
    for mv in opening["prefix"]:
        state = board.next_state(history, mv)
        history.append(state)

    for idx, a in enumerate(actions):
        if board.is_ended(state):
            raise ValueError(f"Extra action at index {idx} after game ended")
        if not isinstance(a, dict) or not all(_is_int(a.get(k)) for k in ("R", "C", "r", "c")):
            raise ValueError(f"Invalid UTTT action at index {idx}: {a!r}")
        move = (int(a["R"]), int(a["C"]), int(a["r"]), int(a["c"]))
        if not board.is_legal(state, move):
            raise ValueError(f"Illegal UTTT move {move} at index {idx}")
        state = board.next_state(history, move)
        history.append(state)

    if not board.is_ended(state):
        raise ValueError("UTTT episode did not terminate after action tape")

    wv = board.win_values(state)
    p1_val = wv[1]
    moves = len(actions)
    if p1_val == 1:
        final_score = 1000 + max(0, 81 - moves)
        solved = True
    elif p1_val == 0.5:
        final_score = 500
        solved = False
    else:
        final_score = max(0, 100 + moves)
        solved = False

    actions_sha = mod._sha256_json(actions)
    state_sha = mod._sha256_json(list(state))
    det_sha = mod._sha256_json({
        "game_id": mod.GAME_ID,
        "commit": mod.UPSTREAM_COMMIT,
        "opening": opening["id"],
        "policy": policy_name,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": final_score,
        "moves": moves,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": moves,
        "determinism_hash": str(det_sha),
        "done": True,
        "solved": solved,
        "info": {"p1_val": p1_val},
    }


# ---------------------------------------------------------------------------
# 8. ext_py_esgrove_othello
# ---------------------------------------------------------------------------
def _replay_esgrove_othello(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_esgrove_othello"
    mod = _load_py_module("_tasbench_w5_othello", ad_dir / "adapter.py", [ad_dir])

    level_id = task["level_id"]
    base_id, policy_name = _strip_policy_suffix(level_id)
    opening = next((o for o in mod.OPENINGS if o["id"] == base_id), None)
    if opening is None:
        raise ValueError(f"Unknown ext_py_esgrove_othello level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_esgrove_othello")

    board = mod.Board(size=8)
    turn = mod.Disk.BLACK
    for x, y in opening["prefix"]:
        legal = board.possible_moves(turn)
        target = mod.Square(x, y)
        chosen = next((m for m in legal if m.square == target), None)
        if chosen is None:
            raise ValueError(f"Illegal opening move ({x},{y})")
        board.place_disk(chosen)
        turn = turn.opponent()

    for idx, a in enumerate(actions):
        if not isinstance(a, dict):
            raise ValueError(f"Invalid othello action at index {idx}: {a!r}")
        legal = board.possible_moves(turn)
        if a.get("pass") is True:
            if legal:
                raise ValueError(f"Illegal pass at index {idx} when legal moves exist")
        else:
            if not (_is_int(a.get("x")) and _is_int(a.get("y"))):
                raise ValueError(f"Invalid othello coords at index {idx}: {a!r}")
            target = mod.Square(int(a["x"]), int(a["y"]))
            chosen = next((m for m in legal if m.square == target), None)
            if chosen is None:
                raise ValueError(f"Illegal othello move ({a['x']},{a['y']}) at index {idx}")
            board.place_disk(chosen)
        turn = turn.opponent()

    black_count, white_count = board._player_scores()
    disk_diff = black_count - white_count
    winner = board.result()
    moves = sum(1 for a in actions if not a.get("pass"))
    if winner == mod.Disk.BLACK:
        final_score = 1000 + disk_diff
        solved = True
    elif winner == mod.Disk.EMPTY:
        final_score = 500
        solved = False
    else:
        final_score = max(0, 100 + disk_diff)
        solved = False

    actions_sha = mod._sha256_json(actions)
    state_sha = mod._sha256_json({
        "board": board.log_entry(),
        "black": black_count,
        "white": white_count,
        "winner": winner.name,
    })
    det_sha = mod._sha256_json({
        "game_id": mod.GAME_ID,
        "commit": mod.UPSTREAM_COMMIT,
        "opening": opening["id"],
        "policy": policy_name,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": final_score,
        "moves": moves,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": moves,
        "determinism_hash": str(det_sha),
        "done": True,
        "solved": solved,
        "info": {"black": black_count, "white": white_count},
    }


# ---------------------------------------------------------------------------
# 9. ext_py_connect4
# ---------------------------------------------------------------------------
def _replay_connect4(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_connect4"
    mod = _load_py_module("_tasbench_w5_connect4", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream" / "src"], evict_modules=("src",))

    level_id = task["level_id"]
    base_id, policy = _strip_policy_suffix(level_id)
    opening = next((o for o in mod.OPENINGS if o.opening_id == base_id), None)
    if opening is None:
        raise ValueError(f"Unknown ext_py_connect4 level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_connect4")

    init_state = mod.c4_history.parse_history(opening.starter, opening.history_str, mod.ROWS, mod.COLS, mod.WIN_LEN)
    agent_player = init_state.next_player
    history_str = opening.history_str

    for idx, a in enumerate(actions):
        if not isinstance(a, dict) or not _is_int(a.get("column")):
            raise ValueError(f"Invalid connect4 action at index {idx}: {a!r}")
        col = int(a["column"])
        if not (0 <= col < mod.COLS):
            raise ValueError(f"Out-of-bounds connect4 column {col} at index {idx}")
        st = mod.c4_history.parse_history(opening.starter, history_str, mod.ROWS, mod.COLS, mod.WIN_LEN)
        if st.winner or st.is_draw:
            raise ValueError(f"Extra action at index {idx} after terminal state")
        history_str += str(col)
        mod.c4_history.parse_history(opening.starter, history_str, mod.ROWS, mod.COLS, mod.WIN_LEN)

    final_state = mod.c4_history.parse_history(opening.starter, history_str, mod.ROWS, mod.COLS, mod.WIN_LEN)
    plies_from_opening = len(actions)
    if final_state.is_draw:
        outcome = "draw"
    elif final_state.winner == agent_player:
        outcome = "win"
    else:
        outcome = "loss"

    solved = outcome == "win"
    final_score = mod._win_speed_score(outcome, plies_from_opening)
    actions_sha = mod._sha256_json(actions)
    state_sha = mod._sha256_json({
        "opening_id": opening.opening_id,
        "initial_history": opening.history_str,
        "final_history": history_str,
        "final_board": mod._board_snapshot(final_state.board),
        "winner": final_state.winner,
        "is_draw": final_state.is_draw,
        "agent_player": agent_player,
        "outcome": outcome,
    })
    det_hash = mod._sha256_json({
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "level_id": f"{opening.opening_id}_{policy}",
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": final_score,
        "frames_or_moves": plies_from_opening,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": plies_from_opening,
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": solved,
        "info": {"outcome": outcome},
    }


# ---------------------------------------------------------------------------
# 10. ext_py_checkers
# ---------------------------------------------------------------------------
def _replay_checkers(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_checkers"
    mod = _load_py_module("_tasbench_w5_checkers", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"], evict_modules=("engine",))

    level_id = task["level_id"]
    base_id, policy = _strip_policy_suffix(level_id)
    pos = next((p for p in mod.POSITIONS if p["id"] == base_id), None)
    if pos is None:
        raise ValueError(f"Unknown ext_py_checkers level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_checkers")

    game = mod._build_game(pos)
    agent_color = pos["agent_color"]
    opp_color = mod.OPP_COLOR[agent_color]
    seen_states: dict[str, int] = {f"{game.turn}:{mod.board_signature(game.board)}": 1}
    draw_reason = None
    winner_color = None

    for idx, a in enumerate(actions):
        if not isinstance(a, dict) or not isinstance(a.get("move"), str):
            raise ValueError(f"Invalid checkers action at index {idx}: {a!r}")
        legal = game.legal_moves
        if not legal:
            raise ValueError(f"Extra action at index {idx} with no legal moves")
        mv_str = a["move"]
        chosen = next((m for m in legal if mod.format_move(m) == mv_str), None)
        if chosen is None:
            raise ValueError(f"Illegal checkers move {mv_str!r} at index {idx}")
        game.make_move(chosen)
        sig = f"{game.turn}:{mod.board_signature(game.board)}"
        seen_states[sig] = seen_states.get(sig, 0) + 1
        if not game.legal_moves:
            winner_color = mod.OPP_COLOR[game.turn]
            if idx != len(actions) - 1:
                raise ValueError("Extra actions after checkers win")
            break
        if seen_states[sig] >= 3:
            draw_reason = "threefold_repetition"
            break
    else:
        if winner_color is None and draw_reason is None and len(actions) >= mod.MAX_PLIES:
            draw_reason = "max_plies"

    final_counts = mod.count_pieces(game.board)
    plies = len(actions)
    if winner_color is None:
        outcome, solved = "draw", False
    elif winner_color == agent_color:
        outcome, solved = "win", True
    else:
        outcome, solved = "loss", False

    margin = final_counts[mod.COLOR_NAME[agent_color]] - final_counts[mod.COLOR_NAME[opp_color]]
    final_score = mod.compute_score(outcome, margin, plies)
    agent_id = "baseline_greedy_d1" if policy == "baseline" else "tas_id_alphabeta"
    actions_sha = mod.sha256_hex(actions)
    state_sha = mod.sha256_hex({
        "final_board": mod.board_signature(game.board),
        "turn": mod.COLOR_NAME[game.turn],
        "plies": plies,
        "outcome": outcome,
        "draw_reason": draw_reason,
    })
    det_hash = mod.sha256_hex({
        "game_id": mod.GAME_ID,
        "level_id": level_id,
        "agent_id": agent_id,
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": final_score,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": plies,
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": solved,
        "info": {"outcome": outcome, "draw_reason": draw_reason},
    }



# ---------------------------------------------------------------------------
# 12. ext_py_bao
# ---------------------------------------------------------------------------
def _replay_bao(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_bao"
    mod = _load_py_module("_tasbench_w5_bao", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, policy = _strip_policy_suffix(level_id)
    positions = mod.build_positions()
    pos = next((p for p in positions if p["id"] == base_id), None)
    if pos is None:
        raise ValueError(f"Unknown ext_py_bao level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_bao")

    state = pos["state"].clone()
    agent_player = pos["agent_player"]
    opp_player = mod.OPPONENT[agent_player]
    winner = None

    for idx, a in enumerate(actions):
        if not isinstance(a, dict) or not isinstance(a.get("move"), str):
            raise ValueError(f"Invalid bao action at index {idx}: {a!r}")
        legal = mod.get_valid_moves(state, state.turn)
        chosen = next((m for m in legal if mod.move_notation(m) == a["move"]), None)
        if chosen is None:
            raise ValueError(f"Illegal bao move {a['move']!r} at index {idx}")
        mod.execute_move(state, chosen)
        winner = mod.check_game_over(state)
        if winner is not None:
            break

    plies = len(actions)
    final_seeds = {mod.SOUTH: mod.count_seeds(state, mod.SOUTH), mod.NORTH: mod.count_seeds(state, mod.NORTH)}
    seed_margin = final_seeds[agent_player] - final_seeds[opp_player]
    if winner == agent_player:
        outcome, solved = "win", True
    elif winner == opp_player:
        outcome, solved = "loss", False
    else:
        outcome, solved = "draw", False

    final_score = mod.score_outcome(outcome, seed_margin, plies)
    actions_sha256 = mod.sha256_json(actions)
    state_sha256 = mod.sha256_json(mod.state_snapshot(state))
    det_hash = mod.sha256_json({
        "game_id": mod.GAME_ID,
        "level_id": f"{pos['id']}_{policy}",
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "final_score": final_score,
        "outcome": outcome,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": plies,
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": solved,
        "info": {"outcome": outcome, "seed_margin": seed_margin},
    }


# ---------------------------------------------------------------------------
# 13. ext_py_baronet2_backgammon
# ---------------------------------------------------------------------------
def _replay_baronet2_backgammon(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_baronet2_backgammon"
    mod = _load_py_module("_tasbench_w5_baronet2_bg", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"], evict_modules=("board", "dice", "game"))

    rng_seed = int(task["rng_seed"])
    _require_non_empty_list(actions, "ext_py_baronet2_backgammon")

    replayed_actions: list[dict[str, Any]] = []
    winner: str | None = None

    with mod.DeterministicEnvShim(rng_seed) as shim:
        while True:
            w_init = mod.up_dice.roll_die()
            b_init = mod.up_dice.roll_die()
            if w_init != b_init:
                white_to_move = w_init > b_init
                break

        g = mod.up_board.Backgammon(list(mod.up_board.Backgammon.START_BOARD), white_to_move)
        for idx, entry in enumerate(actions):
            if not isinstance(entry, dict) or not isinstance(entry.get("moves"), list):
                raise ValueError(f"Invalid backgammon action at index {idx}: {entry!r}")
            d1, d2 = mod.up_dice.roll_dice()
            expected_side = "WHITE" if g.white_to_move else "BLACK"
            if entry.get("player") != expected_side or entry.get("dice") != [d1, d2]:
                raise ValueError(f"Backgammon turn/dice mismatch at index {idx}")

            moves: list[tuple[int, int]] = []
            for m in entry["moves"]:
                if not isinstance(m, list) or len(m) != 2 or not (_is_int(m[0]) and _is_int(m[1])):
                    raise ValueError(f"Invalid move pair at index {idx}: {m!r}")
                moves.append((int(m[0]), int(m[1])))

            queue: list[str] = []
            for s, e in moves:
                queue.extend([str(s), str(e)])
            shim.input_queue = queue

            for s, e in moves:
                picked_s = int(mod.up_game.prompt_for_input_from_list({s}))
                picked_e = int(mod.up_game.prompt_for_input_from_list({e}))
                if not g.valid_move(picked_s, picked_e):
                    raise ValueError(f"Illegal backgammon move {(picked_s, picked_e)} at turn {idx}")
                g.move(picked_s, picked_e)

            replayed_actions.append({
                "turn": entry.get("turn", idx + 1),
                "player": expected_side,
                "dice": [d1, d2],
                "moves": [[s, e] for s, e in moves],
            })
            if g.white_won:
                winner = "WHITE"
                break
            if g.black_won:
                winner = "BLACK"
                break
            g.white_to_move = not g.white_to_move

    w_left, k_left = mod.count_checkers(g.board)
    wp, bp = mod.pip_counts(g.board)
    turn_idx = len(replayed_actions)
    if winner == "WHITE":
        final_score = 200 + 10 * k_left - turn_idx
        solved = True
    elif winner == "BLACK":
        final_score = -200 - 10 * w_left + turn_idx
        solved = False
    else:
        final_score = bp - wp
        solved = False

    actions_sha256 = mod._sha256_json(replayed_actions)
    state_sha256 = mod._sha256_json({
        "final_board": g.board,
        "winner": winner,
        "turn_count": turn_idx,
        "w_left": w_left,
        "k_left": k_left,
        "w_pip": wp,
        "b_pip": bp,
    })
    det_hash = mod._sha256_json({
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "rng_seed": rng_seed,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": turn_idx,
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": solved,
        "info": {"winner": winner, "w_left": w_left, "k_left": k_left},
    }


# ---------------------------------------------------------------------------
# 14. ext_py_pygammon
# ---------------------------------------------------------------------------
def _replay_pygammon(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_pygammon"
    mod = _load_py_module("_tasbench_w5_pygammon", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, policy = _strip_policy_suffix(level_id)
    scenarios = mod.build_scenarios()
    scenario = next((s for s in scenarios if s.scenario_id == base_id), None)
    if scenario is None:
        raise ValueError(f"Unknown ext_py_pygammon level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_pygammon")

    rng = random.Random(scenario.seed)
    game = mod.create_game(scenario)
    winner = None
    turns = 0

    for idx, entry in enumerate(actions):
        if not isinstance(entry, dict) or not isinstance(entry.get("moves"), list):
            raise ValueError(f"Invalid pygammon action at index {idx}: {entry!r}")
        turns = idx + 1
        d1 = rng.randint(1, 6)
        d2 = rng.randint(1, 6)
        dice = (d1, d2, d1, d2) if d1 == d2 else (d1, d2)
        game.dice = dice
        game.dice_played = set()
        side = game.side
        if entry.get("player") != side.name or entry.get("dice") != [d1, d2]:
            raise ValueError(f"Pygammon turn/dice mismatch at turn {turns}")

        won = False
        for mv in entry["moves"]:
            if not isinstance(mv, list) or len(mv) != 2 or not _is_int(mv[0]):
                raise ValueError(f"Invalid pygammon move at turn {turns}: {mv!r}")
            die_index, source = int(mv[0]), mv[1]
            try:
                game.move(die_index, source)
            except mod.GameWon:
                winner = side
                won = True
                break
            except mod.InvalidMove as exc:
                raise ValueError(f"Illegal pygammon move at turn {turns}: {exc}") from exc

        if won:
            break
        game.side = mod.Side(not game.side)
        game.dice_played = set()

    final_state = mod.game_to_state(game)
    left_first, left_second = mod.checkers_left(final_state)
    pip_first, pip_second = mod.pip_counts(final_state)
    if winner is mod.Side.FIRST:
        solved, final_score = True, 200 + 10 * left_second - turns
    elif winner is mod.Side.SECOND:
        solved, final_score = False, -200 - 10 * left_first + turns
    else:
        solved, final_score = False, pip_second - pip_first

    actions_sha256 = mod.sha256_json(actions)
    state_sha256 = mod.sha256_json({
        "final_board": mod.state_to_compact_list(final_state),
        "winner": winner.name if winner is not None else None,
        "turns": turns,
        "final_score": final_score,
        "solved": solved,
    })
    det_hash = mod.sha256_json({
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "scenario_id": scenario.scenario_id,
        "policy": policy,
        "rng_seed": scenario.seed,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": turns,
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": solved,
        "info": {"winner": winner.name if winner is not None else None},
    }


# ---------------------------------------------------------------------------
# 15. ext_py_nine_mens_morris
# ---------------------------------------------------------------------------
def _replay_nine_mens_morris(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_nine_mens_morris"
    mod = _load_py_module("_tasbench_w5_nmm", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, _ = _strip_policy_suffix(level_id)
    pos = next((p for p in mod.POSITIONS if p["position_id"] == base_id), None)
    if pos is None:
        raise ValueError(f"Unknown ext_py_nine_mens_morris level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_nine_mens_morris")

    board = mod.make_board(pos["black"], pos["white"])
    placed_b = int(pos["placed_b"])
    placed_w = int(pos["placed_w"])
    black_to_move = True
    outcome = "draw"

    for idx, a in enumerate(actions):
        if not isinstance(a, dict) or not isinstance(a.get("move"), list):
            raise ValueError(f"Invalid nine_mens_morris action at index {idx}: {a!r}")
        legal = mod.generate_turn_actions(board, black_to_move, placed_b, placed_w)
        target_mv = tuple(a["move"])
        target_rem = a.get("remove")
        matched = next((x for x in legal if tuple(x[0]) == target_mv and x[1] == target_rem), None)
        if matched is None:
            raise ValueError(f"Illegal nine_mens_morris action at index {idx}: {a!r}")
        _mv, _rem, board, placed_b, placed_w, _phase = matched
        black_to_move = not black_to_move

    winner = mod.terminal_winner(board, black_to_move, placed_b, placed_w)
    if winner is not None:
        outcome = "win" if winner == "B" else "loss"

    final_b = mod.count_pieces(board, "B")
    final_w = mod.count_pieces(board, "W")
    mat_diff = final_b - final_w
    plies = len(actions)
    solved = outcome == "win"
    if outcome == "win":
        final_score = 1000 + 10 * mat_diff + max(0, mod.MAX_PLIES - plies)
    elif outcome == "draw":
        final_score = 500 + 10 * mat_diff
    else:
        final_score = max(0, 100 + 10 * mat_diff)

    actions_sha = mod.sha256_hex(mod.canonical_json(actions))
    state_sha = mod.sha256_hex(mod.canonical_json({
        "board": board,
        "phase": mod.get_phase(board, black_to_move, placed_b, placed_w),
        "placed_b": placed_b,
        "placed_w": placed_w,
        "black_to_move": black_to_move,
        "pieces_b": final_b,
        "pieces_w": final_w,
        "outcome": outcome,
        "plies": plies,
    }))
    det_hash = mod.sha256_hex(mod.canonical_json({
        "game_id": mod.GAME_ID,
        "level_id": level_id,
        "commit_sha": mod.UPSTREAM_COMMIT,
        "rng_seed": pos["rng_seed"],
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
        "final_score": final_score,
        "solved": solved,
    }))
    return {
        "final_score": float(final_score),
        "frames_or_moves": plies,
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": solved,
        "info": {"outcome": outcome},
    }


# ---------------------------------------------------------------------------
# 16. ext_py_pydraughts
# ---------------------------------------------------------------------------
def _replay_pydraughts(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_pydraughts"
    mod = _load_py_module("_tasbench_w5_pydraughts", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, _ = _strip_policy_suffix(level_id)
    scenario = next((s for s in mod.SCENARIOS if s["name"] == base_id), None)
    if scenario is None:
        raise ValueError(f"Unknown ext_py_pydraughts level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_pydraughts")

    board = mod._make_board(scenario["variant"], scenario["fen"])
    agent_color = board.turn
    max_plies = scenario["max_plies"]
    seen_fens: dict[str, int] = {board.fen: 1}
    outcome = "draw"
    termination_reason = "ply_limit"

    for idx, a in enumerate(actions):
        if not isinstance(a, dict) or not isinstance(a.get("move"), str):
            raise ValueError(f"Invalid pydraughts action at index {idx}: {a!r}")
        if board.is_over():
            raise ValueError(f"Extra pydraughts action at index {idx} after game over")
        legal = board.legal_moves()
        chosen = next((m for m in legal if m.pdn_move == a["move"]), None)
        if chosen is None:
            raise ValueError(f"Illegal pydraughts move {a['move']!r} at index {idx}")
        board.push(chosen)
        fen_now = board.fen
        seen_fens[fen_now] = seen_fens.get(fen_now, 0) + 1
        if seen_fens[fen_now] >= 3:
            outcome = "draw"
            termination_reason = "threefold_repetition"
            break

    if termination_reason != "threefold_repetition":
        if board.is_over():
            w = board.winner()
            if w is None:
                outcome, termination_reason = "draw", "engine_draw"
            elif w == agent_color:
                outcome, termination_reason = "win", "elimination_or_stalemate"
            else:
                outcome, termination_reason = "loss", "elimination_or_stalemate"
        elif not board.legal_moves():
            outcome = "loss" if board.turn == agent_color else "win"
            termination_reason = "no_legal_moves"

    plies = len(actions)
    wm, wk, bm, bk = mod._piece_counts(board)
    agent_men, agent_kings = (wm, wk) if agent_color == mod.WHITE else (bm, bk)
    opp_men, opp_kings = (bm, bk) if agent_color == mod.WHITE else (wm, wk)
    mat_diff = (agent_men + 3 * agent_kings) - (opp_men + 3 * opp_kings)
    speed_bonus = max(0, max_plies - plies) if outcome == "win" else 0
    if outcome == "win":
        final_score = 1000 + 10 * mat_diff + speed_bonus
    elif outcome == "draw":
        final_score = 500 + 10 * mat_diff
    else:
        final_score = max(0, 100 + 10 * mat_diff)

    actions_sha256 = mod._sha256_prefixed(mod._canonical_json(actions))
    state_sha256 = mod._sha256_prefixed(mod._canonical_json({
        "final_fen": board.fen,
        "outcome": outcome,
        "termination_reason": termination_reason,
        "plies": plies,
        "agent_men": agent_men,
        "agent_kings": agent_kings,
        "opp_men": opp_men,
        "opp_kings": opp_kings,
        "final_score": final_score,
    }))
    det_hash = mod._sha256_prefixed(mod._canonical_json({
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": scenario["rng_seed"],
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
    }))
    return {
        "final_score": float(final_score),
        "frames_or_moves": plies,
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": outcome == "win",
        "info": {"outcome": outcome, "termination_reason": termination_reason},
    }


# ---------------------------------------------------------------------------
# 17. ext_py_qqpann_mancala
# ---------------------------------------------------------------------------
def _replay_qqpann_mancala(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_qqpann_mancala"
    mod = _load_py_module("_tasbench_w5_mancala", ad_dir / "adapter.py", [ad_dir], evict_modules=("gym", "mancala"))
    mod._install_shims(ad_dir / "upstream")
    from mancala.mancala import MancalaState  # type: ignore[import-not-found]

    level_id = task["level_id"]
    base_id, policy_name = _strip_policy_suffix(level_id)
    scenario = next((s for s in mod.SCENARIOS if s["id"] == base_id), None)
    if scenario is None:
        raise ValueError(f"Unknown ext_py_qqpann_mancala level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_qqpann_mancala")

    seed = scenario["rng_seed"]
    agent_player = scenario["agent_player"]
    state, _ = mod._build_initial_state(MancalaState, scenario)

    for idx, a in enumerate(actions):
        if state._done:
            raise ValueError(f"Extra mancala action at index {idx} after game over")
        if not isinstance(a, dict) or "action" not in a:
            raise ValueError(f"Invalid mancala action at index {idx}: {a!r}")
        turn = int(state.turn)
        if a.get("player") != turn:
            raise ValueError(f"Mancala player mismatch at index {idx}: got {a.get('player')}, expected {turn}")
        legal = state.legal_actions(turn)
        act = a["action"]
        if legal is None:
            if act is not None:
                raise ValueError(f"Expected skip (None) at index {idx}, got {act!r}")
        else:
            if not _is_int(act) or int(act) not in legal:
                raise ValueError(f"Illegal mancala pit {act!r} at index {idx} (legal={legal})")
            act = int(act)
        state.proceed_action(act)

    ply = len(actions)
    if state._done:
        termination_reason = "game_over"
        p0_final, p1_final = mod._final_stone_scores(state)
        agent_final = p0_final if agent_player == 0 else p1_final
        opp_final = p1_final if agent_player == 0 else p0_final
        outcome = "win" if agent_final > opp_final else ("loss" if agent_final < opp_final else "draw")
    else:
        termination_reason = "budget_exceeded"
        p0_final, p1_final = [int(x) for x in state.scores]
        agent_final = p0_final if agent_player == 0 else p1_final
        opp_final = p1_final if agent_player == 0 else p0_final
        outcome = "budget_exceeded"

    margin = int(agent_final - opp_final)
    actions_sha256 = mod._sha256_json(actions)
    state_sha256 = mod._sha256_json({
        "final_board": [int(x) for x in state.board],
        "p0_final": p0_final,
        "p1_final": p1_final,
        "outcome": outcome,
        "termination_reason": termination_reason,
        "plies": ply,
    })
    det_hash = mod._sha256_json({
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "level_id": f"{scenario['id']}_{policy_name}",
        "rng_seed": seed,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
    })
    return {
        "final_score": float(margin),
        "frames_or_moves": ply,
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": outcome == "win",
        "info": {"outcome": outcome, "p0_final": p0_final, "p1_final": p1_final},
    }


# ---------------------------------------------------------------------------
# 18. ext_py_stuartsul_omok
# ---------------------------------------------------------------------------
def _replay_stuartsul_omok(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_stuartsul_omok"
    mod = _load_py_module("_tasbench_w5_omok", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, _ = _strip_policy_suffix(level_id)
    scenario = next((s for s in mod.SCENARIOS if s["name"] == base_id), None)
    if scenario is None:
        raise ValueError(f"Unknown ext_py_stuartsul_omok level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_stuartsul_omok")

    size = scenario["size"]
    max_plies = scenario["max_plies"]
    board = mod._make_board(size, scenario["initial_moves"])
    outcome = "draw"
    termination_reason = "ply_limit"

    for idx, a in enumerate(actions):
        if not isinstance(a, dict) or not (_is_int(a.get("row")) and _is_int(a.get("col"))):
            raise ValueError(f"Invalid omok action at index {idx}: {a!r}")
        r, c = int(a["row"]), int(a["col"])
        if not (0 <= r < size and 0 <= c < size):
            raise ValueError(f"Out-of-bounds omok coord ({r},{c}) at index {idx}")
        status = board.place(r, c)
        if status == mod.Board.INVALID_CALL:
            raise ValueError(f"Illegal omok placement ({r},{c}) at index {idx}")
        if status == mod.Board.BLACK_WIN:
            outcome, termination_reason = "win", "exact_five_in_a_row"
            break
        if status == mod.Board.WHITE_WIN:
            outcome, termination_reason = "loss", "exact_five_in_a_row"
            break
        if status == mod.Board.DRAW:
            outcome, termination_reason = "draw", "board_full"
            break

    plies = len(actions)
    if outcome == "win":
        final_score = 1000 + max(0, max_plies - plies)
    elif outcome == "draw":
        final_score = 500
    else:
        final_score = max(0, 100 + plies)

    actions_sha256 = mod._sha256_prefixed(mod._canonical_json(actions))
    state_sha256 = mod._sha256_prefixed(mod._canonical_json({
        "board_size": size,
        "final_status": int(board.status),
        "final_board": mod._board_snapshot(board),
        "outcome": outcome,
        "termination_reason": termination_reason,
        "plies": plies,
        "final_score": final_score,
    }))
    det_hash = mod._sha256_prefixed(mod._canonical_json({
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "level_id": level_id,
        "rng_seed": scenario["rng_seed"],
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
    }))
    return {
        "final_score": float(final_score),
        "frames_or_moves": plies,
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": outcome == "win",
        "info": {"outcome": outcome},
    }


# ---------------------------------------------------------------------------
# 19. ext_py_sunfish
# ---------------------------------------------------------------------------
def _replay_sunfish(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_sunfish"
    mod = _load_py_module("_tasbench_w5_sunfish", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, policy = _strip_policy_suffix(level_id)
    seed = next((s for s in mod.SEEDS if s["id"] == base_id), None)
    if seed is None:
        raise ValueError(f"Unknown ext_py_sunfish level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_sunfish")

    history, is_black = mod.build_seed_history(seed)
    pos = history[-1]
    rep_counts: dict[Any, int] = {mod.rep_key(pos, is_black): 1}
    halfmove_clock = 0
    outcome = "draw"
    draw_reason: str | None = None

    for idx, a in enumerate(actions):
        if not isinstance(a, dict) or not isinstance(a.get("move"), str):
            raise ValueError(f"Invalid sunfish action at index {idx}: {a!r}")
        legal = mod.legal_moves(pos)
        if not legal:
            raise ValueError(f"Extra sunfish action at index {idx} with no legal moves")
        mv = mod.uci_to_move(a["move"], is_black)
        if mv not in legal:
            raise ValueError(f"Illegal sunfish move {a['move']!r} at index {idx}")
        piece_moved = pos.board[mv.i]
        captured_sq = pos.board[mv.j]
        is_ep = piece_moved == "P" and mv.j == pos.ep and captured_sq == "."
        is_capture = (captured_sq in "pnbrqk") or is_ep
        halfmove_clock = 0 if (piece_moved == "P" or is_capture) else (halfmove_clock + 1)

        pos = pos.move(mv)
        history.append(pos)
        is_black = not is_black
        rk = mod.rep_key(pos, is_black)
        rep_counts[rk] = rep_counts.get(rk, 0) + 1
        if rep_counts[rk] >= 3:
            outcome, draw_reason = "draw", "threefold_repetition"
            break
        if halfmove_clock >= 100:
            outcome, draw_reason = "draw", "fifty_move_rule"
            break

    if draw_reason is None:
        legal_after = mod.legal_moves(pos)
        if not legal_after:
            if mod.is_in_check(pos):
                outcome = "win" if is_black else "loss"
            else:
                outcome, draw_reason = "draw", "stalemate"
        elif len(actions) >= mod.MAX_PLIES:
            outcome, draw_reason = "draw", "budget_exceeded"

    plies = len(actions)
    final_w_cp, final_b_cp = mod.material_cp(pos, is_black)
    mat_margin = final_w_cp - final_b_cp
    if outcome == "win":
        final_score, solved = 10000 + mat_margin - plies, True
    elif outcome == "loss":
        final_score, solved = -10000 + mat_margin + plies, False
    else:
        final_score, solved = mat_margin, False

    agent_id = f"baseline_mtd_d{mod.BASELINE_DEPTH}" if policy == "baseline" else f"tas_mtd_d{mod.TAS_DEPTH}"
    actions_hash = mod.sha256_json(actions)
    state_hash = mod.sha256_json({
        "board": pos.board,
        "wc": list(pos.wc),
        "bc": list(pos.bc),
        "ep": pos.ep,
        "is_black": is_black,
        "outcome": outcome,
        "draw_reason": draw_reason,
    })
    det_hash = mod.sha256_json({
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "seed_id": seed["id"],
        "policy": policy,
        "agent_id": agent_id,
        "actions_sha256": actions_hash,
        "state_sha256": state_hash,
        "final_score": final_score,
        "frames_or_moves": plies,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": plies,
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": solved,
        "info": {"outcome": outcome, "draw_reason": draw_reason},
    }


# ---------------------------------------------------------------------------
# 20. ext_py_splendor
# ---------------------------------------------------------------------------
def _replay_splendor(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_splendor"
    mod = _load_py_module("_tasbench_w5_splendor", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, policy = _strip_policy_suffix(level_id)
    scenario = next((s for s in mod.SCENARIOS if s["id"] == base_id), None)
    if scenario is None:
        raise ValueError(f"Unknown ext_py_splendor level_id: {level_id!r}")
    _require_non_empty_list(actions, "ext_py_splendor")

    game = mod.build_scenario(scenario)
    agent_seat = scenario["agent_seat"]
    max_plies = scenario["max_plies"]
    num_players = scenario["player_count"]
    start_state_hash = mod.sha256_json(game.as_serializable_data())

    for idx, a in enumerate(actions):
        if mod.is_game_over(game, max_plies):
            raise ValueError(f"Extra splendor action at index {idx} after game over")
        if not isinstance(a, dict) or not isinstance(a.get("type"), str):
            raise ValueError(f"Invalid splendor action at index {idx}: {a!r}")
        seat = game.active_index
        player = game.players[seat]
        atype_name = a["type"]
        try:
            atype = mod.Action_Type[atype_name]
        except KeyError as exc:
            raise ValueError(f"Unknown splendor action type {atype_name!r} at index {idx}") from exc

        if atype in (mod.Action_Type.TAKE_THREE_UNIQUE, mod.Action_Type.TAKE_TWO):
            toks = a.get("tokens")
            if not isinstance(toks, list) or len(toks) != 5 or not all(_is_int(x) for x in toks):
                raise ValueError(f"Invalid splendor tokens at index {idx}: {toks!r}")
            res_des = [int(x) for x in toks]
            turn = mod.Turn(atype, resources_desired=res_des, discard_preference_levels=mod.make_discard_prefs(player, res_des))
        elif atype in (mod.Action_Type.BUY_CARD, mod.Action_Type.RESERVE_CARD):
            cidx = a.get("card_index")
            if not _is_int(cidx):
                raise ValueError(f"Invalid splendor card_index at index {idx}: {cidx!r}")
            base = game.config.total_available_card_indexes()
            c_obj = player.get_reserved_card(int(cidx) - base) if int(cidx) >= base else game.get_card_by_index(int(cidx))
            npref = mod.best_noble_preference(game, player, c_obj) if (atype == mod.Action_Type.BUY_CARD and c_obj is not None) else None
            turn = mod.Turn(atype, card_index=int(cidx), noble_preference=npref, discard_preference_levels=mod.make_discard_prefs(player))
        elif atype == mod.Action_Type.NOOP:
            turn = mod.Turn(mod.Action_Type.NOOP)
        else:
            raise ValueError(f"Unsupported splendor action type {atype_name!r}")

        err = mod.step_game(game, turn)
        if err is not None:
            raise ValueError(f"Illegal splendor turn at index {idx}: {err}")

    winner, is_draw, _ranks = mod.compute_standings(game)
    plies = len(actions)
    rounds = max(1, (plies + num_players - 1) // num_players)
    vps = [p.sum_points for p in game.players]
    vp_margin = vps[agent_seat] - max(vps[i] for i in range(num_players) if i != agent_seat)
    if winner == agent_seat:
        solved, final_score = True, 200 + 15 * vp_margin - rounds
    elif is_draw:
        solved, final_score = False, 15 * vp_margin
    else:
        solved, final_score = False, -200 + 15 * vp_margin + rounds

    actions_sha256 = mod.sha256_json(actions)
    state_sha256 = mod.sha256_json(game.as_serializable_data())
    det_hash = mod.sha256_json({
        "game_id": mod.GAME_ID,
        "scenario_id": scenario["id"],
        "policy": policy,
        "start_state_hash": start_state_hash,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "final_score": final_score,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": plies,
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": solved,
        "info": {"vps": vps, "vp_margin": vp_margin},
    }



# ---------------------------------------------------------------------------
# 22. ext_py_cribbage
# ---------------------------------------------------------------------------
def _replay_cribbage(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_cribbage"
    mod = _load_py_module("_tasbench_w5_cribbage", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    _base_id, policy = _strip_policy_suffix(level_id)
    rng_seed = int(task["rng_seed"])
    _require_non_empty_list(actions, "ext_py_cribbage")

    cursor = [0]

    class _ReplaySeat(mod.CribbagePlayer):
        def __init__(self, seat_label: str) -> None:
            super().__init__()
            self.seat_label = seat_label

        def discard(self, view: Any) -> tuple[Any, Any]:
            idx = cursor[0]
            if idx >= len(actions):
                raise ValueError("Truncated cribbage actions at discard")
            a = actions[idx]
            cursor[0] += 1
            if not isinstance(a, dict) or a.get("type") != "discard" or a.get("player") != self.seat_label:
                raise ValueError(f"Cribbage discard mismatch at index {idx}: {a!r}")
            cards_s = a.get("cards")
            if not isinstance(cards_s, list) or len(cards_s) != 2:
                raise ValueError(f"Invalid cribbage discard cards at index {idx}: {cards_s!r}")
            hand_map = {mod.card_tostring(c): c for c in view.hand}
            if cards_s[0] not in hand_map or cards_s[1] not in hand_map or cards_s[0] == cards_s[1]:
                raise ValueError(f"Illegal cribbage discard {cards_s!r} at index {idx}")
            return hand_map[cards_s[0]], hand_map[cards_s[1]]

        def play_card(self, view: Any) -> Any:
            idx = cursor[0]
            if idx >= len(actions):
                raise ValueError("Truncated cribbage actions at play")
            a = actions[idx]
            cursor[0] += 1
            if not isinstance(a, dict) or a.get("type") != "play" or a.get("player") != self.seat_label:
                raise ValueError(f"Cribbage play mismatch at index {idx}: {a!r}")
            cs = a.get("card")
            legal_map = {mod.card_tostring(c): c for c in view.legal}
            if cs not in legal_map:
                raise ValueError(f"Illegal cribbage card {cs!r} at index {idx}")
            return legal_map[cs]

    rng = random.Random(rng_seed)
    game = mod.Game([_ReplaySeat("AGENT"), _ReplaySeat("OPP")], rng=rng)
    game.play(verbose=False)
    if cursor[0] != len(actions):
        raise ValueError(f"Extra cribbage actions: consumed={cursor[0]}/{len(actions)}")

    own_score, opp_score = game.scores[0], game.scores[1]
    margin = own_score - opp_score
    won = game.winner == 0
    round_summaries = [
        {
            "round": i,
            "dealer": "AGENT" if r.dealer_idx == 0 else "OPP",
            "starter": mod.card_tostring(r.cards.starter) if r.cards else None,
        }
        for i, r in enumerate(game.rounds, start=1)
    ]
    final_state = {
        "scores": {"AGENT": own_score, "OPP": opp_score},
        "winner": "AGENT" if won else "OPP",
        "rounds_played": len(game.rounds),
        "rounds": round_summaries,
        "total_actions": len(actions),
    }
    actions_sha256 = mod.sha256_json(actions)
    state_sha256 = mod.sha256_json(final_state)
    det_hash = mod.sha256_json({
        "game_id": mod.GAME_ID,
        "commit_sha": mod.COMMIT_SHA,
        "rng_seed": rng_seed,
        "policy": policy,
        "actions_sha256": actions_sha256,
        "state_sha256": state_sha256,
        "final_score": margin,
    })
    return {
        "final_score": float(margin),
        "frames_or_moves": len(actions),
        "determinism_hash": str(det_hash),
        "done": True,
        "solved": bool(won),
        "info": {"own_score": own_score, "opp_score": opp_score},
    }


# ---------------------------------------------------------------------------
# 23. ext_py_relsqui_protocards
# ---------------------------------------------------------------------------
def _replay_relsqui_protocards(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    ad_dir = repo_root / "harness" / "adapters" / "ext_py_relsqui_protocards"
    mod = _load_py_module("_tasbench_w5_protocards", ad_dir / "adapter.py", [ad_dir, ad_dir / "upstream"])

    level_id = task["level_id"]
    base_id, policy = _strip_policy_suffix(level_id)
    spec = next((d for d in mod.DEAL_SUITE if d["id"] == base_id), None)
    if spec is None:
        raise ValueError(f"Unknown ext_py_relsqui_protocards level_id: {level_id!r}")
    if not isinstance(actions, list) or len(actions) < 3:
        raise ValueError("ext_py_relsqui_protocards actions must contain discards + pegging events")

    player_six, opp_six, starter, _rest = mod._deal_cards(spec["seed"])
    is_dealer = bool(spec["dealer"])
    first_turn = 1 if is_dealer else 0

    p_map = {mod._card_str(c): c for c in player_six}
    a0, a1 = actions[0], actions[1]
    if not (isinstance(a0, dict) and a0.get("phase") == "discard" and a0.get("actor") == "player"):
        raise ValueError(f"Invalid player discard action: {a0!r}")
    if not (isinstance(a1, dict) and a1.get("phase") == "discard" and a1.get("actor") == "opponent"):
        raise ValueError(f"Invalid opponent discard action: {a1!r}")

    p_keep_s, p_disc_s = a0.get("keep"), a0.get("discard")
    if not isinstance(p_keep_s, list) or not isinstance(p_disc_s, list) or len(p_keep_s) != 4 or len(p_disc_s) != 2:
        raise ValueError("Invalid player keep/discard lengths")
    if set(p_keep_s) | set(p_disc_s) != set(p_map.keys()) or len(set(p_keep_s) & set(p_disc_s)) != 0:
        raise ValueError("Player keep/discard does not partition dealt hand")
    p_keep = sorted([p_map[s] for s in p_keep_s], key=mod._card_key)
    p_disc = sorted([p_map[s] for s in p_disc_s], key=mod._card_key)

    opp_keep, opp_disc = mod._opp_discard_deterministic(opp_six)
    if a1.get("keep") != [mod._card_str(c) for c in opp_keep] or a1.get("discard") != [mod._card_str(c) for c in opp_disc]:
        raise ValueError("Opponent discard mismatch")

    p_used = [False] * 4
    o_used = [False] * 4
    p_vals = [mod.cribbage.value(c) for c in p_keep]
    o_vals = [mod.cribbage.value(c) for c in opp_keep]
    p_ranks = [mod.RANK_ORDER[c.rank.short] for c in p_keep]
    o_ranks = [mod.RANK_ORDER[c.rank.short] for c in opp_keep]
    p_strs = [mod._card_str(c) for c in p_keep]
    o_strs = [mod._card_str(c) for c in opp_keep]

    count = 0
    seq: tuple[int, ...] = ()
    last_player = -1
    p_peg = 0
    o_peg = 0

    for idx, ev in enumerate(actions[2:], start=2):
        if not isinstance(ev, dict) or ev.get("phase") != "peg":
            raise ValueError(f"Invalid peg event at index {idx}: {ev!r}")
        card_s = ev.get("card")
        actor = ev.get("actor")
        if card_s in ("GO", "LAST"):
            if card_s == "GO":
                if last_player == 0:
                    p_peg += 1
                elif last_player == 1:
                    o_peg += 1
                else:
                    raise ValueError(f"Unexpected GO at index {idx}")
                count, seq, last_player = 0, (), -1
            else:
                if count <= 0 or count >= 31 or last_player == -1:
                    raise ValueError(f"Unexpected LAST at index {idx}")
                if last_player == 0:
                    p_peg += 1
                else:
                    o_peg += 1
                count, seq, last_player = 0, (), -1
            continue

        if actor == "player":
            c_idx = next((i for i in range(4) if not p_used[i] and p_strs[i] == card_s and count + p_vals[i] <= 31), None)
            if c_idx is None:
                raise ValueError(f"Illegal player peg card {card_s!r} at index {idx}")
            nc = count + p_vals[c_idx]
            nseq = seq + (p_ranks[c_idx],)
            pts, _ = mod._pegging_play_points(nseq, nc)
            p_peg += pts
            p_used[c_idx] = True
            last_player = 0
            count, seq, last_player = (0, (), -1) if nc == 31 else (nc, nseq, 0)
        elif actor == "opponent":
            c_idx = next((i for i in range(4) if not o_used[i] and o_strs[i] == card_s and count + o_vals[i] <= 31), None)
            if c_idx is None:
                raise ValueError(f"Illegal opponent peg card {card_s!r} at index {idx}")
            nc = count + o_vals[c_idx]
            nseq = seq + (o_ranks[c_idx],)
            pts, _ = mod._pegging_play_points(nseq, nc)
            o_peg += pts
            o_used[c_idx] = True
            last_player = 1
            count, seq, last_player = (0, (), -1) if nc == 31 else (nc, nseq, 1)
        else:
            raise ValueError(f"Unknown peg actor {actor!r} at index {idx}")

    if not (all(p_used) and all(o_used)):
        raise ValueError("Incomplete pegging tape: not all 8 cards played")

    crib_cards = sorted(p_disc + opp_disc, key=mod._card_key)
    p_hand_pts, _ = mod._hand_total(p_keep, turned=starter, crib=False, dealer=is_dealer)
    o_hand_pts, _ = mod._hand_total(opp_keep, turned=starter, crib=False, dealer=not is_dealer)
    crib_pts, _ = mod._hand_total(crib_cards, turned=starter, crib=True, dealer=is_dealer)

    player_total = p_peg + p_hand_pts + (crib_pts if is_dealer else 0)
    opp_total = o_peg + o_hand_pts + (0 if is_dealer else crib_pts)
    net_score = player_total - opp_total
    solved = player_total > opp_total
    final_score = (100000 if solved else 0) + 1000 * player_total + (net_score + 100)

    state_payload = {
        "deal_id": spec["id"],
        "seed": spec["seed"],
        "is_dealer": is_dealer,
        "player_six": [mod._card_str(c) for c in player_six],
        "opp_six": [mod._card_str(c) for c in opp_six],
        "starter": mod._card_str(starter),
        "player_keep": [mod._card_str(c) for c in p_keep],
        "player_disc": [mod._card_str(c) for c in p_disc],
        "opp_keep": [mod._card_str(c) for c in opp_keep],
        "opp_disc": [mod._card_str(c) for c in opp_disc],
        "crib": [mod._card_str(c) for c in crib_cards],
        "player_peg": p_peg,
        "opp_peg": o_peg,
        "player_hand_pts": p_hand_pts,
        "opp_hand_pts": o_hand_pts,
        "crib_pts": crib_pts,
        "player_total": player_total,
        "opp_total": opp_total,
        "net_score": net_score,
        "solved": solved,
    }
    agent_id = "baseline_greedy" if policy == "baseline" else "tas_ev_minimax"
    actions_sha = mod._sha256_prefixed(actions)
    state_sha = mod._sha256_prefixed(state_payload)
    det_sha = mod._sha256_prefixed({
        "game_id": mod.ADAPTER_ID,
        "commit_sha": mod.UPSTREAM_COMMIT,
        "deal_id": spec["id"],
        "policy": policy,
        "agent_id": agent_id,
        "rng_seed": spec["seed"],
        "final_score": final_score,
        "solved": solved,
        "frames_or_moves": len(actions),
        "actions_sha256": actions_sha,
        "state_sha256": state_sha,
    })
    return {
        "final_score": float(final_score),
        "frames_or_moves": len(actions),
        "determinism_hash": str(det_sha),
        "done": True,
        "solved": solved,
        "info": {"player_total": player_total, "opp_total": opp_total},
    }


_HANDLERS = {
    "ext_py_gabriel_peg_solitaire": _replay_gabriel_peg_solitaire,
    "ext_py_hitori": _replay_hitori,
    "ext_py_ljiang_bridges": _replay_ljiang_bridges,
    "ext_py_wordlesmith": _replay_wordlesmith,
    "ext_py_ctkano_tictactoe": _replay_ctkano_tictactoe,
    "ext_py_ultimate_tictactoe": _replay_ultimate_tictactoe,
    "ext_py_esgrove_othello": _replay_esgrove_othello,
    "ext_py_connect4": _replay_connect4,
    "ext_py_checkers": _replay_checkers,
    "ext_py_bao": _replay_bao,
    "ext_py_baronet2_backgammon": _replay_baronet2_backgammon,
    "ext_py_pygammon": _replay_pygammon,
    "ext_py_nine_mens_morris": _replay_nine_mens_morris,
    "ext_py_pydraughts": _replay_pydraughts,
    "ext_py_qqpann_mancala": _replay_qqpann_mancala,
    "ext_py_stuartsul_omok": _replay_stuartsul_omok,
    "ext_py_sunfish": _replay_sunfish,
    "ext_py_splendor": _replay_splendor,
    "ext_py_cribbage": _replay_cribbage,
    "ext_py_relsqui_protocards": _replay_relsqui_protocards,
}


def replay_python_ext_wave5(task: dict[str, Any], actions: list[Any], repo_root: Path) -> dict[str, Any]:
    """Dispatch one deterministic replay against a Wave 5 pure-Python external adapter."""
    py_adapter = task["py_adapter"]
    handler = _HANDLERS.get(py_adapter)
    if handler is None:
        raise ValueError(f"Unsupported wave5 python_ext adapter: {py_adapter!r}")
    return handler(task, actions, repo_root)
