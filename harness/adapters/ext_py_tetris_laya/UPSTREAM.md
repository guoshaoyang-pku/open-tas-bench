# Upstream Metadata: fchange/tetris_for_laya

- **Adapter ID**: `ext_py_tetris_laya`
- **Upstream Repository**: `fchange/tetris_for_laya`
- **Upstream URL**: https://github.com/fchange/tetris_for_laya
- **Upstream Commit**: `700826f410805e65087e0fa713d8ef28ed40a7bb` (`700826f41080`)
- **License**: MIT (verbatim copy in `UPSTREAM_LICENSE`)
- **Language**: Python 3 (core `game.py` is stdlib only)
- **Genre**: Headless deterministic Tetris arcade (40-line Sprint)
- **Batch 66 Smoke Status**: `PASS_CORE`

## Upstream Entrypoint

- `src/tetris_for_laya/game.py` — unmodified deterministic 10x20 Tetris engine (`TetrisGame`, `legal_landings()`, `evaluate_landing()`, `apply_placement()`).

## Benchmark Design

8 deterministic seeds (`101, 202, 303, 404, 505, 606, 707, 808`) with level IDs `tetris_s101`..`tetris_s808`.
- **Target**: Clear `40` lines within `140` pieces (mathematical minimum: 100 pieces).
- **Primary metric**: `final_score` (`Score (Tetris arcade, 40-line Sprint target, max 140 pieces)`), `higher_is_better: true`.
- **Solved condition**: `lines >= 40` (`extra.solved == solved`).

Policies compared:
- `baseline`: 1-ply greedy height/hole placement (no line-clear bonus, no bumpiness penalty, no `next_kind` lookahead).
- `tas_solver`: 2-ply beam lookahead placement solver (`beam_width=10`) using visible `next_kind` and tuned Dellacherie/Pierre-style board features (lines cleared, aggregate height, holes, bumpiness, max height, row/column transitions, wells).

## Notes

- Zero shims or modifications to upstream code required.
- Runs directly on Python 3.10.12 (compatible despite `pyproject.toml` listing `>=3.11`).
- All 16 runs double-run verified via independent replay on `pro5kvrdma2` with `nice -n 10` and zero GPU.
- Temporary remote workspace `/dev/shm/tetris_laya_tas` and Mac clone cleaned up after verification.
