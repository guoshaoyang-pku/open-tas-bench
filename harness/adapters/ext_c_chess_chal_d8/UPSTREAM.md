# namanthanki/chal — High-Depth Sweep d7–d10 (`ext_c_chess_chal_d8`)

- **Upstream**: https://github.com/namanthanki/chal
- **License**: MIT
- **Pinned commit**: `dcf634b00a8dfd9baea1495fa04d679117a98bdc` (`dcf634b00a8d`)
- **Engine ID**: `Chal 2.0.0` by Naman Thanki (embedded NNUE single-file C UCI engine)
- **Binary reused (read-only)**: `harness/adapters/ext_c_chess_chal/bin/chal` (no rebuild, no writes to `ext_c_chess_chal/`)
- **Benchmark suite**: `hard-tactical-endgame-v1` (same 10 canonical tactical/endgame FENs as `ext_c_chess_chal`)
- **Settings**: `Hash=32 MB`, fixed depths `[7, 8, 9, 10]`, per-FEN safety cap `15.0s`, fresh subprocess per FEN
- **Determinism**: `time <n>` and `nps <n>` stripped from all `info ` lines before canonical JSON double-run SHA-256 verification

## Results Summary (d7–d10)

| Depth | Solved | Timeouts | Total Nodes | Double-Run Match | SHA-256 |
|---:|---:|---:|---:|---|---|
| 7 | 4/10 | 0 | 16,160 | `true` | `sha256:9db29228727a284fd7d4909ae819422145ba0da70a8432f0233c4133cac04830` |
| 8 | 4/10 | 0 | 23,030 | `true` | `sha256:9ff23a1048b6027dd878ce82ab324a156f9b55b03882c5dca908e4c89a3b2af3` |
| 9 | 4/10 | 0 | 36,722 | `true` | `sha256:e338a50cc794d9a3ff9bb9df4bf7afffaf43295d8538ef2c69a5741b12d5f0a7` |
| 10 | 4/10 | 0 | 47,364 | `true` | `sha256:f1977a4d15f7d20533fce67f3b19e18a25cc8fbb750e402421fbee0bf7f97150` |

Baseline reference from `ext_c_chess_chal` at d6: `4/10` solved, `12,222` nodes. Across d7–d10, node counts grow gently (`16,160` -> `47,364`) with zero timeouts, and the solved set stays identical:

- **Solved (4/10 at all depths d7–d10)**: `discovered_mate_m3` (`f6a6`, M3), `wac004_qxh7` (`h6h7`, M2), `bk05_qc4` (`c6c4`, M2), `reti_1921_endgame` (`h8g7`, 0 cp)
- **Missed (6/10 at all depths d7–d10)**: `wac018_q_sac_m4` (`d3e2`), `qh8_sac_m3` (`e7f6`), `qd1_sac_m3` (`d6d4`), `wac001_qg6` (`f6h5`), `wac002_hard_rook_sac` (`f6e6`), `lucena_endgame` (`c1d1`)

## Artifacts
- `harness/adapters/ext_c_chess_chal_d8/run_and_verify.py`
- `harness/adapters/ext_c_chess_chal_d8/summary.json`
- `submissions/runs/ext_c_chess_chal_d8_depth{7,8,9,10}_seed42.json`

## Verify
```bash
python3 harness/adapters/ext_c_chess_chal_d8/run_and_verify.py
python3 scripts/validate_submission.py
```
