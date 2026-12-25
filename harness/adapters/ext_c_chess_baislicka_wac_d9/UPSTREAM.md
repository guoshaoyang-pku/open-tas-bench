# kz04px/Baislicka — Win At Chess Hard 10 at Depths 8–9 (ext_c_chess_baislicka_wac_d9)

- **Upstream**: https://github.com/kz04px/Baislicka
- **License**: MIT
- **Pinned commit**: `2dae4e5bc3845303ece38c98f5f5e4d13a05fd19` (`2dae4e5bc384`)
- **Binary reuse (read-only)**: `harness/adapters/ext_c_chess_baislicka/bin/baislicka` (compiled unmodified from upstream C source)
- **Suite**: `wac-hard-10-v1` (same 10 disjoint Win At Chess tactical FENs from `ext_c_chess_baislicka_wac_hard`)
- **Protocol**: Fixed-depth UCI (`Hash=32`, per-FEN timeout `20.0s`, fresh subprocess per position, `time`/`nps` stripped before canonical SHA-256 verification). Double-run verified at depths `8` and `9`.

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
Previously recorded in `ext_c_chess_baislicka_wac_hard`: d2 = `1/10`, d5 = `4/10`, d7 = `4/10`.

| Depth | Solved | Timeouts | Total Nodes | Double-Run Match | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| 8 | 6/10 | 0 | 2,634,670 | `true` | `sha256:a32efc288553e608736b788f3c26bc4825af68798cf5fbec0cde53aa07251a64` |
| 9 | 6/10 | 0 | 5,451,538 | `true` | `sha256:0cc1a54dfd8723d6439c98b6b98a0406107897173003ba0361f02de48f26715f` |

Notable behavior:
- Depth 8 breaks through on two positions unsolved at d2/d5/d7: `WAC.141` (`c1f4`, `+287 cp`) and `WAC.266` (`h8h2`, `mate 12`).
- Depth 9 holds `6/10` with zero timeouts: `WAC.141` rises to `+612 cp`, `WAC.200` finds `mate 12`, and `WAC.142` switches from `f5f6` (`+275 cp`) to `e1e8` (`+400 cp`, also a target). `WAC.266` finishes cleanly at `d=8` after proving `mate 12` (`303,652` nodes).
- Four positions remain unsolved through depth 9: `WAC.230` (`b7h7`), `WAC.163` (`c6d5`), `WAC.291` (`e5e7`), and `WAC.248` (`d6d5`).

## Verify
```bash
python3 harness/adapters/ext_c_chess_baislicka_wac_d9/run_and_verify.py
python3 scripts/validate_submission.py
```
