# Upstream Metadata: relsqui/protocards

- **Adapter ID**: `ext_py_relsqui_protocards`
- **Upstream Repository**: `relsqui/protocards`
- **Upstream URL**: https://github.com/relsqui/protocards
- **Upstream Commit**: `846be5204825cfe832fa06eecdba66cbd621c2e3`
- **License**: MIT (verbatim copy in `UPSTREAM_LICENSE`)
- **Language**: Python 3 (stdlib only)
- **Genre**: Cribbage scoring, discard optimization & exact minimax pegging built on `protocards` primitives
- **Batch 66 Smoke Status**: `PASS_CORE`

## Vendored Files (`upstream/protocards/`)

- `__init__.py` — unmodified upstream package entry point.
- `base.py` — unmodified upstream `Card`, `CardProperty`, `Hand` primitives.
- `standard.py` — unmodified upstream 52-card deck (`StandardCard`, `StandardHand`, `make_deck`).
- `cribbage.py` — unmodified upstream Cribbage scoring (`value`, `score_pairs`, `score_fifteens`, `score_runs`, `check_flush`, `score_hand`).

## Benchmark Design

8 deterministic 2-player Cribbage deals alternating dealer and pone roles (`seed` 101 to 808):
- `deal_s101_d` (dealer, easy)
- `deal_s202_p` (pone, easy)
- `deal_s303_d` (dealer, normal)
- `deal_s404_p` (pone, normal)
- `deal_s505_d` (dealer, normal)
- `deal_s606_p` (pone, hard)
- `deal_s707_d` (dealer, hard)
- `deal_s808_p` (pone, hard)

Policies compared:
- `baseline` (`baseline_greedy`): Greedy unturned 4-card discard (`score_hand(keep)`) + canonical first-legal-card pegging.
- `tas_solver` (`tas_ev_minimax`): Exact 46-cut expected-value + crib-aware discard optimizer + exact minimax pegging solver.

## Notes

- Zero shims or modifications to upstream code required.
- All runs double-run verified on `pro5kvrdma2` with `nice -n 10` and zero GPU.
