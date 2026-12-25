# 5-Engine Native C Chess Cross-Comparison Report

Generated: `2026-12-25T10:55:58Z` (read-only extraction from `submissions/runs/ext_c_chess_*.json` and `harness/adapters/ext_c_chess_*/`).
FEN consistency check: **0 mismatches** across all overlapping runs.
Double-run determinism: **100% verified** across all 29 inspected run files.

## Engine Metadata & Coverage

| Engine | Upstream Repo | Commit SHA | License | Tested Depths | Coverage (of 10 FENs) | Double-Run Verified |
| --- | --- | --- | --- | --- | --- | --- |
| `ext_c_chess_baislicka` | `https://github.com/kz04px/Baislicka` | `2dae4e5bc384` | MIT | d1, d2, d5, d6 (Hash=32MB) | 6 / 10 | Yes (4/4 runs) |
| `ext_c_chess_misterqueen` | `https://github.com/fogleman/MisterQueen` | `24c402a8cb31` | MIT | per-FEN (d2–d10) | 5 / 10 (12 runs w/ 4 non-overlap) | Yes (12/12 runs) |
| `ext_c_chess_ssehc` | `https://github.com/SMANahian/ssehC` | `4576dd02ab2c` | MIT | d2, d3, d4, d5, d6 (Hash=32MB, Book=False) | 10 / 10 | Yes (5/5 runs) |
| `ext_c_chess_chal` | `https://github.com/namanthanki/chal` | `dcf634b00a8d` | MIT | d2, d4, d5, d6 (Hash=32MB) | 10 / 10 | Yes (4/4 runs) |
| `ext_c_chess_jonicho` | `https://github.com/jonicho/chess` | `0ddc7a2a4c16` | MIT | d2, d4, d5, d6 | 10 / 10 | Yes (4/4 runs) |

## Solve Rates by Depth (`d2`, `d4`, `d5`, `d6`)

| Depth | `baislicka` (6 FENs) | `misterqueen` (partial*) | `ssehc` (10 FENs) | `chal` (10 FENs) | `jonicho` (10 FENs) |
| --- | --- | --- | --- | --- | --- |
| `d2` | 0/6 (0%) · 1,815n | — | 1/10 (10%) · 7,028n | 0/10 (0%) · 1,653n | 0/10 (0%) · 1,145n |
| `d4` | — | 2/2 (100%)* · 13,164n | 7/10 (70%) · 129,992n | 4/10 (40%) · 7,945n | 3/10 (30%) · 43,268n |
| `d5` | 5/6 (83%) · 18,931n | 0/1 (0%)* · 29,914n | 8/10 (80%) · 460,102n | 4/10 (40%) · 9,965n | 3/10 (30%) · 324,363n |
| `d6` | 5/6 (83%) · 22,695n | 1/1 (100%)* · 270,791n | 8/10 (80%) · 1,832,054n | 4/10 (40%) · 12,222n | 5/10 (50%) · 1,041,037n |

> `*` MisterQueen runs are per-FEN rather than a full 10-FEN sweep (e.g. `d4`: `wac004`, `bk05`; `d6`: `wac001` only among canonical FENs).

## Per-FEN Solve Matrix (10 Canonical FENs)

| FEN Key | Target(s) | `baislicka` | `misterqueen` | `ssehc` | `chal` | `jonicho` | Tested |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `wac001` | `g3g6` | — | OK d6 `g3g6` (270,791n) · flip d5->d6 | OK d4 `g3g6` (38,976n) · flip d3->d4 | MISS d6 `f6h5` (2,707n) · missed (≤d6) | OK d4 `g3g6` (11,302n) · flip d2->d4 | 4/5 |
| `wac002` | `b3b2` | MISS d6 `h7h5` (5,799n) · missed (≤d6) | MISS d9 `f6g7` (97,664n) · missed (≤d9) | MISS d6 `c4c3` (6,116n) · missed (≤d6) | MISS d6 `f6e6` (795n) · missed (≤d6) | MISS d6 `c4c3` (28,794n) · missed (≤d6) | 5/5 |
| `wac004` | `h6h7` | — | OK d4 `h6h7` (7,968n) · flip d3->d4 | OK d3 `h6h7` (3,005n) · flip d2->d3 | OK d4 `h6h7` (534n) · flip d2->d4 | OK d4 `h6h7` (3,318n) · flip d2->d4 | 4/5 |
| `wac018` | `d3h7` | OK d5 `d3h7` (11,025n) · flip d2->d5 | — | OK d5 `d3h7` (61,137n) · flip d4->d5 | MISS d6 `d3e2` (3,575n) · missed (≤d6) | MISS d6 `d3e2` (404,061n) · missed (≤d6) | 4/5 |
| `bk05` | `c6c4` | — | OK d4 `c6c4` (5,196n) · flip d3->d4 | OK d3 `c6c4` (1,724n) · flip d2->d3 | OK d4 `c6c4` (321n) · flip d2->d4 | OK d4 `c6c4` (3,787n) · flip d2->d4 | 4/5 |
| `lucena` | `c1c4` | — | MISS d10 `c1c8` (45,822n) · missed (≤d10) | MISS d6 `c1c7` (6,150n) · missed (≤d6) | MISS d6 `c1d1` (916n) · missed (≤d6) | MISS d6 `c1c3` (12,272n) · missed (≤d6) | 4/5 |
| `reti_1921` | `h8g7` | OK d5 `h8g7` (551n) · flip d2->d5 | — | OK d2 `h8g7` (18n) · solved ≤d2 | OK d4 `h8g7` (150n) · flip d2->d4 | MISS d6 `h8h7` (1,329n) · missed (≤d6) | 4/5 |
| `discovered_mate_m3` | `f6a6`, `f6g6` | OK d5 `f6a6` (1,102n) · flip d2->d5 | — | OK d4 `f6a6` (8,417n) · flip d3->d4 | OK d4 `f6a6` (407n) · flip d2->d4 | OK d6 `f6a6` (30,930n) · flip d5->d6 | 4/5 |
| `qh8_sac_m3` | `c3h8` | OK d5 `c3h8` (1,495n) · flip d2->d5 | — | OK d4 `c3h8` (21,690n) · flip d3->d4 | MISS d6 `e7f6` (1,366n) · missed (≤d6) | MISS d6 `` (6n) · missed (≤d6) | 4/5 |
| `qd1_sac_m3` | `d6d1` | OK d5 `d6d1` (2,408n) · flip d2->d5 | — | OK d4 `d6d1` (16,417n) · flip d3->d4 | MISS d6 `d6d4` (1,348n) · missed (≤d6) | OK d6 `d6d1` (129,833n) · flip d5->d6 | 4/5 |

## Node Counts & Efficiency on Shared Solved Positions (at d6)

### 1. Shared Solved Across All 3 Full-Suite Engines (`ssehc`, `chal`, `jonicho` — 3 FENs)

| FEN Key | `ssehc` (d6) | `chal` (d6) | `jonicho` (d6) |
| --- | --- | --- | --- |
| `wac004` | 288,040 | 534 | 54,350 |
| `bk05` | 111,272 | 321 | 48,924 |
| `discovered_mate_m3` | 78,960 | 407 | 30,930 |
| **Total** | **478,272** | **1,262** | **134,204** |

### 2. Shared Solved Across All 4 Fixed-Depth Suite Engines (`baislicka`, `ssehc`, `chal`, `jonicho` — 1 FENs)

| FEN Key | `baislicka` (d6) | `ssehc` (d6) | `chal` (d6) | `jonicho` (d6) |
| --- | --- | --- | --- | --- |
| `discovered_mate_m3` | 1,102 | 78,960 | 407 | 30,930 |
| **Total** | **1,102** | **78,960** | **407** | **30,930** |

### 3. Pairwise d6 Node Efficiency vs `ssehc`

| Engine | Shared Solved FENs | Engine Nodes (d6) | `ssehc` Nodes (d6) | `ssehc / Engine` Ratio |
| --- | --- | --- | --- | --- |
| `ext_c_chess_baislicka` | 5 (`wac018`, `reti_1921`, `discovered_mate_m3`, `qh8_sac_m3`, `qd1_sac_m3`) | 16,896 | 778,366 | 46.07× |
| `ext_c_chess_chal` | 4 (`wac004`, `bk05`, `reti_1921`, `discovered_mate_m3`) | 1,515 | 479,120 | 316.25× |
| `ext_c_chess_jonicho` | 5 (`wac001`, `wac004`, `bk05`, `discovered_mate_m3`, `qd1_sac_m3`) | 594,575 | 1,222,916 | 2.06× |

## Key Findings

- **5-way overlap (`wac002`)**: All 5 engines missed `b3b2` at every tested depth (`baislicka` d6: `h7h5`, `misterqueen` d9: `f6g7`, `ssehc` d6: `c4c3`, `chal` d6, `jonicho` d6).
- **10-FEN peak solve rate (`d6`)**: `ssehc` leads at **8/10 (80%)**, followed by `jonicho` at **5/10 (50%)** and `chal` at **4/10 (40%)**. On its 6-FEN subset, `baislicka` hits **5/6 (83%)** at d5–d6.
- **Node-efficiency gap at `d6`**: On the shared solved subsets vs `ssehc`, both `chal` (NNUE single-file engine) and `baislicka` search dramatically fewer nodes than `ssehc` (exact ratios in table above).
- **Hard endgames**: `wac002` and `lucena` remain unsolved across every engine that tested them up to d6 (and up to d9/d10 for `misterqueen`).

## Determinism Hashes (SHA-256)

### `ext_c_chess_baislicka` (`hard-tactical-endgame-v1`, 6 FENs)

| Depth | Solved | Total Nodes | Determinism Hash | Double-Run |
| --- | --- | --- | --- | --- |
| d1 | 0/6 | 375 | `sha256:9826fdb17c8ac74722b768963959e1aa07f8966f21c3537ff280e0ca88a54021` | True |
| d2 | 0/6 | 1,815 | `sha256:0c177610ba679f09e6f818e4f1c24a0a53bc6d79d09896fcd24128e438636a1d` | True |
| d5 | 5/6 | 18,931 | `sha256:d014e9bf6db13598583b8d3956c8157819104380b74a676b5322fdc22188b91b` | True |
| d6 | 5/6 | 22,695 | `sha256:dd6374ee45b4e432e0c69b3a02a89a167611aad7beb5217bfabef205013bc61f` | True |

### `ext_c_chess_ssehc` (`hard-tactical-endgame-v1`, 10 FENs)

| Depth | Solved | Total Nodes | Determinism Hash | Double-Run |
| --- | --- | --- | --- | --- |
| d2 | 1/10 | 7,028 | `sha256:76fe562d4e71ec480c9743194a958ded52433a9dc8f431c5713f6a8d95015d45` | True |
| d3 | 3/10 | 30,561 | `sha256:b199f3dfd9311022a509528922c879c2374edbe38c2b255d4f1dac3ad69138a2` | True |
| d4 | 7/10 | 129,992 | `sha256:36d4891e010f82b7870a1278ecd677fc0a3e6677cbe8b24d079a218877408dc1` | True |
| d5 | 8/10 | 460,102 | `sha256:9eb24720d798e6fa9b46863d95099efb98f722c0eb21529c38bb00e38c96fb83` | True |
| d6 | 8/10 | 1,832,054 | `sha256:2e6135b2412969d4247213c02aaff93331f9e2bafbafc41cacd68870aef646ce` | True |

### `ext_c_chess_chal` (`hard-tactical-endgame-v1`, 10 FENs)

| Depth | Solved | Total Nodes | Determinism Hash | Double-Run |
| --- | --- | --- | --- | --- |
| d2 | 0/10 | 1,653 | `sha256:f30879bdc3501152afcdc5e33989a869d21e03fa2d43004914c5f225886c45ae` | True |
| d4 | 4/10 | 7,945 | `sha256:21e66cc7569539d6c04e863df59cf258419e38ef311c5ba2aabcbbd9fa2116f1` | True |
| d5 | 4/10 | 9,965 | `sha256:d69c11f8739e30ec240ea845ddff2e2e8257af968a8cf4259a9e97bcc3c9bbae` | True |
| d6 | 4/10 | 12,222 | `sha256:c1cb6e68c56428f59ac436f4a1bff326ec8de5538d765d41ad397ec897324986` | True |

### `ext_c_chess_jonicho` (`hard-tactical-endgame-v1`, 10 FENs)

| Depth | Solved | Total Nodes | Determinism Hash | Double-Run |
| --- | --- | --- | --- | --- |
| d2 | 0/10 | 1,145 | `sha256:bf3adc8df03c624792f82d297d43fe59ad9b51f6740ede2bc07e741cb6dd6bcc` | True |
| d4 | 3/10 | 43,268 | `sha256:e1dd1b4d9335fccb0d1ed6210687328fac30591d030ffb9b0b8a562598db79ae` | True |
| d5 | 3/10 | 324,363 | `sha256:0b68bac0166dc76a0d284d0220ac041be8e64faaecdf8e8ef46ee7df2e51132c` | True |
| d6 | 5/10 | 1,041,037 | `sha256:5b88a57ba9c1bd98a7b7df7423106e2b01f782b59b3b336396913cf611028341` | True |

### `ext_c_chess_misterqueen` (Overlapping per-FEN Runs)

| Level ID | Depth | Solved | Bestmove | Score (cp) | Nodes | Determinism Hash | Double-Run |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `bk05-tactical-qc4-d3` | d3 | False | `c6d6` | 55 | 1,486 | `sha256:c007f8799f1111b4f6a66a26e1cf2f6574ca372a616923ff3b7181e98cb6ef8e` | True |
| `bk05-tactical-qc4-d4` | d4 | True | `c6c4` | 99997 | 5,196 | `sha256:8da3f14bb423192a66897b8fa7fa3a3d52aaafd670e7760bff4b65b369bda78d` | True |
| `lucena-rook-endgame-d10` | d10 | False | `c1c8` | 115 | 45,822 | `sha256:0d436d1f6df6fa742da93f871a93c2160dac664664f5e1a7003da5ad9605fdc0` | True |
| `wac001-tactical-qg6-d5` | d5 | False | `f6e8` | -20 | 29,914 | `sha256:38db60096294e695e03108f1ad2d3a0f17f282cd99478716f6e69d9d098ad58b` | True |
| `wac001-tactical-qg6-d6` | d6 | True | `g3g6` | 99997 | 270,791 | `sha256:4bee0497b40453fc655f349cc29108c5c30a2391cb384a427cc2757a8b19e30d` | True |
| `wac002-endgame-rxb2-d9` | d9 | False | `f6g7` | 50 | 97,664 | `sha256:1404e6c9d4c06ee7cc3907f8a81ed3c5c8a91cf3ffd97b2ba2ced8208a0a92bb` | True |
| `wac004-mate-qxh7-d3` | d3 | False | `h6e3` | 40 | 3,588 | `sha256:7055cf1de1bc0e2c27b47d69a773d46ad5f37f75fa7f8cb8df6e928ef97e2e3a` | True |
| `wac004-mate-qxh7-d4` | d4 | True | `h6h7` | 99997 | 7,968 | `sha256:87981126efe5c4b9e6f6c67bbb63b856050c0d2cb86147b9b578cac69618c97a` | True |

## Scope Notes

- Excluded non-overlapping MisterQueen runs: `kiwipete-perft-tactical-d6`, `morphy-opera-m2-d2`, `wac005-mate-bc5-d5`, `wac005-mate-bc5-d6`.
- `ext_c_chess_baislicka_wac_hard` (`wac-hard-10-v1`, depths 2/5/7) reuses the `baislicka` binary on a disjoint 10-FEN WAC-hard set and is excluded from the 10-FEN overlap matrix.
- Strict read-only isolation: no existing adapters, runs, `chess_3engine_compare.*`, `data/`, or `site/` files were modified, and no git commit/push was performed.
