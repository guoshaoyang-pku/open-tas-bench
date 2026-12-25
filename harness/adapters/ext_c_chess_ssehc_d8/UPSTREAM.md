# SMANahian/ssehC Depth 7–8 Extension (`ext_c_chess_ssehc_d8`)

- **Upstream**: https://github.com/SMANahian/ssehC
- **License**: MIT
- **Pinned commit**: `4576dd02ab2c34cf8db61ea73c147e8baaff2a37` (`4576dd02ab2c`)
- **Reused binary (read-only)**: `harness/adapters/ext_c_chess_ssehc/bin/ssehc`
- **Adapter isolation**: Does not modify `data/`, `site/`, or `harness/adapters/ext_c_chess_ssehc/`.

## Purpose
Extend the canonical 10-position tactical/endgame benchmark (`hard-tactical-endgame-v1`) for `ssehC` (previously 8/10 at depth 6) to fixed depths `7` and `8` with a safe 25s per-FEN timeout, specifically testing whether it cracks globally unsolved `wac002_hard_rook_sac` (`b3b2`) and `lucena_endgame` (`c1c4`).

## Engine Behavior & Determinism Strategy
- **Opening book disabled**: Sends `setoption name Book value false` before `isready`.
- **Fresh deterministic subprocess per FEN**: Sets `Hash=32` MB (`setoption name Hash value 32`).
- **Wait for `bestmove` before `quit`**: Reads stdout via a reader thread with a `25.0s` deadline per FEN; kills the subprocess if it times out (never hangs).
- **Timing strip before SHA-256**: Excludes volatile `time`/`nps` tokens from all `info ` lines (and ignores non-`info`/non-`bestmove` lines) before canonical JSON double-run SHA-256 verification. Timed-out FENs omit partial info lines and record `timeout: true` deterministically.

## Results Summary (`hard-tactical-endgame-v1`)

| Depth | Solved | Timeouts | Total Nodes | Double-Run Match | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| 7 | 8/10 | 0 | 7,603,813 | `true` | `sha256:f254a1ac6bc8e8fd8bc85aad1967c773d531281473a953c861fa7a44f7039a1c` |
| 8 | 8/10 | 0 | 32,011,434 | `true` | `sha256:b1067fe367c3dd48dc110d6161364ca13439fff3206437ab50b4bc8d3b9f7ff4` |

Both globally unsolved positions remain unsolved at depths 7 and 8:
- **`wac002_hard_rook_sac`** (target `b3b2`): d7 chose `c4c3` (+115 cp, 11,949 nodes); d8 chose `h7h5` (+40 cp, 174,271 nodes).
- **`lucena_endgame`** (target `c1c4`): d7 chose `c1c7` (+205 cp, 11,742 nodes); d8 chose `c1c7` (+210 cp, 18,134 nodes).

## Verify
```bash
python3 harness/adapters/ext_c_chess_ssehc_d8/run_and_verify.py
python3 scripts/validate_submission.py
```
