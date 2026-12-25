#!/usr/bin/env python3
"""
Thin ctypes bridge around upstream yahiaetman/sokosolve (libsokosolve.so).
MIT License, Copyright (c) 2021 Yahia Zakaria.
Commit: b931d58eb8ad7579dd370831912f87afa28424f7
"""
import argparse
import ctypes
import json
import sys
import time


class ResultT(ctypes.Structure):
    _fields_ = [
        ("solved", ctypes.c_bool),
        ("actions", ctypes.c_void_p),
        ("iterations", ctypes.c_size_t),
        ("limit_exceeded", ctypes.c_bool),
    ]


def load_lib(lib_path: str):
    lib = ctypes.CDLL(lib_path)
    lib.create_context.argtypes = [ctypes.c_ubyte, ctypes.c_ubyte, ctypes.c_size_t]
    lib.create_context.restype = ctypes.c_void_p
    lib.free_context.argtypes = [ctypes.c_void_p]
    lib.free_context.restype = None

    lib.allocate_problem.argtypes = [ctypes.c_void_p]
    lib.allocate_problem.restype = ctypes.c_void_p
    lib.free_problem.argtypes = [ctypes.c_void_p]
    lib.free_problem.restype = None

    lib.parse_problem.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_char_p]
    lib.parse_problem.restype = ctypes.c_bool

    lib.solve_bfs.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t]
    lib.solve_bfs.restype = ResultT

    lib.solve_astar.argtypes = [
        ctypes.c_void_p,
        ctypes.c_void_p,
        ctypes.c_float,
        ctypes.c_float,
        ctypes.c_size_t,
    ]
    lib.solve_astar.restype = ResultT

    lib.free_result.argtypes = [ResultT]
    lib.free_result.restype = None
    return lib


def solve_one(lib, width: int, height: int, level_str: str, algo: str, h_factor: float, g_factor: float, max_iterations: int, capacity: int):
    ctx = lib.create_context(width, height, capacity)
    if not ctx:
        raise RuntimeError("create_context failed")
    prob = lib.allocate_problem(ctx)
    if not prob:
        lib.free_context(ctx)
        raise RuntimeError("allocate_problem failed")
    try:
        valid = bool(lib.parse_problem(ctx, prob, level_str.encode("ascii")))
        if not valid:
            return {
                "valid": False,
                "solved": False,
                "actions": "",
                "iterations": 0,
                "limit_exceeded": False,
                "elapsed_sec": 0.0,
            }
        t0 = time.perf_counter()
        if algo == "bfs":
            res = lib.solve_bfs(ctx, prob, max_iterations)
        elif algo == "astar":
            res = lib.solve_astar(ctx, prob, ctypes.c_float(h_factor), ctypes.c_float(g_factor), max_iterations)
        else:
            raise ValueError(f"Unknown algo: {algo}")
        elapsed = time.perf_counter() - t0
        try:
            actions_str = ""
            if res.solved and res.actions:
                actions_str = ctypes.string_at(res.actions).decode("ascii")
            return {
                "valid": True,
                "solved": bool(res.solved),
                "actions": actions_str,
                "iterations": int(res.iterations),
                "limit_exceeded": bool(res.limit_exceeded),
                "elapsed_sec": round(elapsed, 6),
            }
        finally:
            lib.free_result(res)
    finally:
        lib.free_problem(prob)
        lib.free_context(ctx)


def main():
    p = argparse.ArgumentParser(description="Bridge to yahiaetman/sokosolve libsokosolve.so")
    p.add_argument("--lib", required=True, help="Path to libsokosolve.so")
    p.add_argument("--width", type=int, required=True)
    p.add_argument("--height", type=int, required=True)
    p.add_argument("--level", required=True, help="Flat row-major level string")
    p.add_argument("--algo", choices=["bfs", "astar"], default="astar")
    p.add_argument("--h-factor", type=float, default=1.0)
    p.add_argument("--g-factor", type=float, default=1.0)
    p.add_argument("--max-iterations", type=int, default=2000000)
    p.add_argument("--capacity", type=int, default=4000000)
    args = p.parse_args()

    lib = load_lib(args.lib)
    out = solve_one(
        lib,
        width=args.width,
        height=args.height,
        level_str=args.level,
        algo=args.algo,
        h_factor=args.h_factor,
        g_factor=args.g_factor,
        max_iterations=args.max_iterations,
        capacity=args.capacity,
    )
    print(json.dumps(out))


if __name__ == "__main__":
    sys.exit(main())
