#!/usr/bin/env python3
"""Run, TAS-optimize, and double-run verify Bharath2/fx2d-physics-engine C++20 adapter."""
from __future__ import annotations

import hashlib
import json
import os
import random
import subprocess
import tempfile
import time
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path('/tmp/open-tas-build-fx2d')
BIN = ROOT / 'ext_cpp_fx2d_physics'
OUT_RUNS = ROOT / 'runs'
OUT_RUNS.mkdir(parents=True, exist_ok=True)

COMMIT_SHA = '5aa472d9'
GAME_ID = 'ext_cpp_fx2d_physics'
SCENARIOS = ['rover_sprint', 'pendulum_knockdown', 'ramp_jump']
HORIZONS = {'rover_sprint': 420, 'pendulum_knockdown': 300, 'ramp_jump': 360}
SEEDS = [42, 99]


def eval_actions(scenario: str, seed: int, actions: list[int]) -> dict:
    astr = ''.join(str(int(a)) for a in actions)
    proc = subprocess.run(
        [str(BIN), '--scenario', scenario, '--seed', str(seed), '--actions', astr],
        capture_output=True, text=True, check=True,
    )
    return json.loads(proc.stdout)


def eval_actions_file(scenario: str, seed: int, actions: list[int]) -> dict:
    astr = ''.join(str(int(a)) for a in actions)
    with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False) as tf:
        tf.write(astr)
        tf_path = tf.name
    try:
        proc = subprocess.run(
            [str(BIN), '--scenario', scenario, '--seed', str(seed), '--actions-file', tf_path],
            capture_output=True, text=True, check=True,
        )
        return json.loads(proc.stdout)
    finally:
        os.unlink(tf_path)


def optimize_rover_sprint(seed: int) -> tuple[list[int], dict]:
    h = HORIZONS['rover_sprint']
    rng = random.Random(seed * 1009 + 7)
    # Candidate pool: full throttle, gentle nose-down, alternating pump, pitch pulses
    best_a = [1] * h
    best_r = eval_actions('rover_sprint', seed, best_a)

    seeds_pol = [
        [4] * h,
        [3] * h,
        [4 if (t % 30) < 18 else 1 for t in range(h)],
        [4 if (t % 40) < 25 else 3 for t in range(h)],
        [1 if t < 60 else (4 if (t % 24) < 16 else 1) for t in range(h)],
        [4 if (t % 20) < 14 else 1 for t in range(h)],
    ]
    for cand in seeds_pol:
        r = eval_actions('rover_sprint', seed, cand)
        if r['final_score'] > best_r['final_score']:
            best_a, best_r = cand[:], r

    # Segment-level randomized hill climb (chunk sizes 30 -> 15 -> 8)
    for chunk, iters in [(30, 80), (15, 90), (8, 80)]:
        max_len = min(h, best_r['frames_or_moves'] + 10)
        for _ in range(iters):
            cand = best_a[:]
            start = rng.randrange(0, max(1, max_len - chunk + 1))
            act = rng.choice([0, 1, 3, 4])
            if rng.random() < 0.15:
                act = 2
            end = min(h, start + chunk)
            for i in range(start, end):
                cand[i] = act
            r = eval_actions('rover_sprint', seed, cand)
            if r['final_score'] > best_r['final_score']:
                best_a, best_r = cand, r
                max_len = min(h, best_r['frames_or_moves'] + 10)

    return best_a[:best_r['frames_or_moves']], best_r


def optimize_pendulum(seed: int) -> tuple[list[int], dict]:
    h = HORIZONS['pendulum_knockdown']
    best_a = [1] * h
    best_r = eval_actions('pendulum_knockdown', seed, best_a)

    # Structured wind-up duration + release torque sweep
    for wind in range(0, 125, 10):
        for release_act in [1, 3]:
            for hold in [120, 200, h]:
                cand = [2] * wind + [release_act] * (min(h, wind + hold) - wind)
                if len(cand) < h:
                    cand += [0] * (h - len(cand))
                r = eval_actions('pendulum_knockdown', seed, cand)
                if (r['final_score'], r['extra']['max_ball_speed']) > (
                    best_r['final_score'], best_r['extra']['max_ball_speed']
                ):
                    best_a, best_r = cand, r

    # Fine-tune wind-up & release with a second pulse
    rng = random.Random(seed * 1009 + 13)
    for _ in range(120):
        cand = best_a[:]
        start = rng.randrange(0, 180)
        ln = rng.choice([5, 10, 20, 30])
        act = rng.choice([0, 1, 2, 3, 4])
        for i in range(start, min(h, start + ln)):
            cand[i] = act
        r = eval_actions('pendulum_knockdown', seed, cand)
        if (r['final_score'], r['extra']['max_ball_speed']) > (
            best_r['final_score'], best_r['extra']['max_ball_speed']
        ):
            best_a, best_r = cand, r

    return best_a[:best_r['frames_or_moves']], best_r


def optimize_ramp_jump(seed: int) -> tuple[list[int], dict]:
    h = HORIZONS['ramp_jump']
    rng = random.Random(seed * 1009 + 29)
    best_a = [1] * h
    best_r = eval_actions('ramp_jump', seed, best_a)

    # Structured takeoff + pitch control grid
    for accel_end in range(80, 230, 15):
        for pitch_act in [0, 3, 4]:
            for air_pitch in [0, 3, 4]:
                cand = [0] * h
                for t in range(h):
                    if t < accel_end:
                        cand[t] = 4 if (t > 60 and pitch_act == 4 and t % 2 == 0) else (
                            3 if (t > 60 and pitch_act == 3 and t % 2 == 0) else 1
                        )
                    elif t < accel_end + 35:
                        cand[t] = air_pitch
                    else:
                        cand[t] = 2 if t > accel_end + 70 else 0
                r = eval_actions('ramp_jump', seed, cand)
                if r['final_score'] > best_r['final_score']:
                    best_a, best_r = cand, r

    # Segment-level randomized hill climb (chunk sizes 24 -> 12 -> 6)
    for chunk, iters in [(24, 140), (12, 160), (6, 120)]:
        for _ in range(iters):
            cand = best_a[:]
            start = rng.randrange(0, h - chunk + 1)
            act = rng.choice([0, 1, 2, 3, 4])
            for i in range(start, start + chunk):
                cand[i] = act
            r = eval_actions('ramp_jump', seed, cand)
            if r['final_score'] > best_r['final_score']:
                best_a, best_r = cand, r

    return best_a[:best_r['frames_or_moves']], best_r


def compute_hashes(r: dict, actions: list[int]) -> tuple[str, str]:
    actions_bytes = json.dumps(actions, separators=(',', ':')).encode('utf-8')
    actions_sha = 'sha256:' + hashlib.sha256(actions_bytes).hexdigest()
    state_payload = json.dumps({
        'game_id': GAME_ID,
        'commit_sha': COMMIT_SHA,
        'scenario': r['scenario'],
        'seed': r['seed'],
        'frames_or_moves': r['frames_or_moves'],
        'final_score': r['final_score'],
        'state_digest_u64': r['state_digest_u64'],
        'actions_sha256': actions_sha,
    }, sort_keys=True, separators=(',', ':')).encode('utf-8')
    det_hash = 'sha256:' + hashlib.sha256(state_payload).hexdigest()
    return det_hash, actions_sha


def run_job(args: tuple[str, int]) -> list[dict]:
    scenario, seed = args
    h = HORIZONS[scenario]
    base_actions = [1] * h
    tas_opt = {
        'rover_sprint': optimize_rover_sprint,
        'pendulum_knockdown': optimize_pendulum,
        'ramp_jump': optimize_ramp_jump,
    }[scenario]

    t0 = time.time()
    tas_actions, _ = tas_opt(seed)
    opt_sec = round(time.time() - t0, 2)

    records = []
    verified_at = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

    for agent_id, acts in [('baseline_const_drive', base_actions), ('tas_segment_hillclimb', tas_actions)]:
        # Double-run independent verification via --actions-file
        r1 = eval_actions_file(scenario, seed, acts)
        r2 = eval_actions_file(scenario, seed, acts)
        a_used = r1['actions']
        det1, act_sha1 = compute_hashes(r1, a_used)
        det2, act_sha2 = compute_hashes(r2, r2['actions'])
        assert det1 == det2, f'Non-determinism detected for {scenario} s{seed} {agent_id}'
        assert act_sha1 == act_sha2, f'Actions SHA mismatch for {scenario} s{seed} {agent_id}'
        assert r1['final_score'] == r2['final_score'], 'Score mismatch'
        assert r1['frames_or_moves'] == r2['frames_or_moves'], 'Frame count mismatch'

        run_name = f'{GAME_ID}_{scenario}_s{seed}_{agent_id}.json'
        replay = {
            'schema_version': '1.0',
            'game_id': GAME_ID,
            'commit_sha': COMMIT_SHA,
            'level_id': scenario,
            'rng_seed': seed,
            'tick_rate_hz': 60,
            'actions': a_used,
            'final_score': round(float(r1['final_score']), 6),
            'frames_or_moves': int(r1['frames_or_moves']),
            'metric_label': r1['metric_label'],
            'higher_is_better': bool(r1['higher_is_better']),
            'determinism_hash': det1,
            'actions_sha256': act_sha1,
            'agent_id': agent_id,
            'verified_at': verified_at,
            'verified_double_run': True,
            'notes': f'Bharath2/fx2d-physics-engine ({COMMIT_SHA}, BSD-3-Clause) C++20 headless SAT/XPBD/CCD harness; double-run bit-identical.',
            'extra': {
                **r1['extra'],
                'solved': bool(r1['solved']),
                'state_digest_u64': r1['state_digest_u64'],
                'horizon': h,
                'opt_seconds': opt_sec if agent_id != 'baseline_const_drive' else 0.0,
            },
        }
        (OUT_RUNS / run_name).write_text(json.dumps(replay, indent=2) + '\n', encoding='utf-8')
        records.append({
            'file': run_name,
            'scenario': scenario,
            'seed': seed,
            'agent_id': agent_id,
            'final_score': replay['final_score'],
            'frames_or_moves': replay['frames_or_moves'],
            'solved': replay['extra']['solved'],
            'metric_label': replay['metric_label'],
            'determinism_hash': det1,
            'actions_sha256': act_sha1,
            'verified_double_run': True,
            'opt_seconds': replay['extra']['opt_seconds'],
            'extra': replay['extra'],
        })
    return records


def main() -> None:
    jobs = [(sc, sd) for sc in SCENARIOS for sd in SEEDS]
    all_records = []
    with ProcessPoolExecutor(max_workers=6) as ex:
        for batch in ex.map(run_job, jobs):
            all_records.extend(batch)

    summary = {
        'game_id': GAME_ID,
        'repo': 'https://github.com/Bharath2/fx2d-physics-engine',
        'commit_sha': COMMIT_SHA,
        'license': 'BSD-3-Clause',
        'generated_at': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'total_runs': len(all_records),
        'runs': all_records,
    }
    (ROOT / 'summary.json').write_text(json.dumps(summary, indent=2) + '\n', encoding='utf-8')
    for rec in all_records:
        print(
            f"{rec['scenario']:20s} s{rec['seed']:<2d} {rec['agent_id']:22s} "
            f"score={rec['final_score']:8.4f} frames={rec['frames_or_moves']:3d} "
            f"solved={str(rec['solved']):5s} det={rec['determinism_hash'][:18]}..."
        )


if __name__ == '__main__':
    main()
