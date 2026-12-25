# kz04px/Baislicka — Win At Chess Hard 10 at Depths 10–12 (ext_c_chess_baislicka_wac_d12)

- **Upstream**: https://github.com/kz04px/Baislicka
- **License**: MIT
- **Pinned commit**: `2dae4e5bc3845303ece38c98f5f5e4d13a05fd19` (`2dae4e5bc384`)
- **Binary reuse (read-only)**: `harness/adapters/ext_c_chess_baislicka/bin/baislicka` (compiled unmodified from upstream C source)
- **Suite**: `wac-hard-10-v1` (same 10 disjoint Win At Chess tactical FENs from `ext_c_chess_baislicka_wac_hard`)
- **Protocol**: Fixed-depth UCI (`Hash=32`, per-FEN timeout `20.0s`, fresh subprocess per position, `time`/`nps` stripped before canonical SHA-256 verification). Double-run verified at depths `10`, `11`, and `12`.

## Benchmark Positions (10 WAC Hard FENs)
1. `wac230_rb4_quiet_sac` (`WAC.230`, quiet sacrifice): `2b5/1r6/2kBp1p1/p2pP1P1/2pP4/1pP3K1/1R3P2/8 b - - 0 1` — target `b7b4` (`Rb4`)
2. `wac141_qxf4_deep_tac` (`WAC.141`, long sacrifice): `4r1k1/p1qr1p2/2pb1Bp1/1p5p/3P1n1R/1B3P2/PP3PK1/2Q4R w - - 0 1` — target `c1f4` (`Qxf4`)
3. `wac163_qg2_sac` (`WAC.163`, long sacrifice): `5rk1/2p4p/2p4r/3P4/4p1b1/1Q2NqPp/PP3P1K/R4R2 b - - 0 1` — target `f3g2` (`Qg2+`)
4. `wac146_bishop_endgame` (`WAC.146`, quiet endgame): `8/8/2Kp4/3P1B2/2P2k2/5p2/8/8 w - - 0 1` — targets `f5c8`, `f5d3`, `f5h3` (`Bc8`/`Bd3`/`Bh3`)
5. `wac200_ra7_deflect` (`WAC.200`, quiet deflection): `2b2r1k/4q2p/3p2pQ/2pBp3/8/6P1/1PP2P1P/R5K1 w - - 0 1` — target `a1a7` (`Ra7`)
6. `wac291_h3_quiet_luft` (`WAC.291`, deep defense): `5r1k/3b2p1/p6p/1pRpR3/1P1P2q1/P4pP1/5QnP/1B4K1 w - - 0 1` — target `h2h3` (`h3`)
7. `wac248_qc5_check` (`WAC.248`, deep defense): `5r1k/1p4pp/3q4/3Pp1R1/8/8/PP4PP/4Q1K1 b - - 0 1` — target `d6c5` (`Qc5+`)
8. `wac164_rxc4_exchange_sac` (`WAC.164`, long sacrifice): `8/6pp/4p3/1p1n4/1NbkN1P1/P4P1P/1PR3K1/r7 w - - 0 1` — target `c2c4` (`Rxc4+`)
9. `wac142_re8_or_f6` (`WAC.142`, long sacrifice): `r2q3n/ppp2pk1/3p4/5Pr1/2NP1Qp1/2P2pP1/PP3K2/4R2R w - - 0 1` — targets `e1e8`, `f5f6` (`Re8`/`f6+`)
10. `wac266_rxh2_deep_sac` (`WAC.266`, long sacrifice): `r3q2r/2p1k1p1/p5p1/1p2Nb2/1P2nB2/P7/2PNQbPP/R2R3K b - - 0 1` — target `h8h2` (`Rxh2+`)

## Depth Comparison Results (Double-Run Verified)
Previously recorded: `ext_c_chess_baislicka_wac_hard` (d2 = `1/10`, d5 = `4/10`, d7 = `4/10`), `ext_c_chess_baislicka_wac_d9` (d8 = `6/10`, d9 = `6/10`).

| Depth | Solved | Timeouts | Total Nodes | Double-Run Match | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| 10 | 6/10 | 0 | 13,387,012 | `true` | `sha256:8f9e65fd8097ca75f7986992bdd9c738af9ec1055d574ec3cc599b0d7edd5697` |
| 11 | 8/10 | 0 | 21,920,914 | `true` | `sha256:9e9759aa1106cb1ebeb0d287e3e1c39f7b88811cbc0ac95d1cfd3abfb7c6449e` |
| 12 | 8/10 | 0 | 40,000,967 | `true` | `sha256:eff4766769dc0b04b18722aa0668da202cdfdfd99b48187b5e4e7c6ee0774a06` |

Notable behavior:
- Depth 10 holds `6/10` with zero timeouts; `WAC.141` (`c1f4`) upgrades to `mate 12` (`4,669,378` nodes).
- Depth 11 jumps to `8/10` with zero timeouts, breaking through on both `WAC.291` (`h2h3`, `+474 cp`) and `WAC.248` (`d6c5`, `+72 cp`).
- Depth 12 holds `8/10` with zero timeouts (`40,000,967` nodes total; slowest position `WAC.248` at `3.804s`).
- Mate-capped positions stop cleanly once proven: `WAC.141` at `d=10` (`mate 12`), `WAC.200` at `d=9` (`mate 12`), and `WAC.266` at `d=8` (`mate 12`).
- Two positions remain unsolved through depth 12: `WAC.230` (`b7h7`, `+160 cp` at d12) and `WAC.163` (`c6d5`, `+50 cp` at d12).

## Verify
```bash
python3 harness/adapters/ext_c_chess_baislicka_wac_d12/run_and_verify.py
python3 scripts/validate_submission.py
```
