# 3-Engine Chess Cross-Comparison Report

Generated: `2026-12-25T10:02:34Z` (read-only extraction from existing `summary.json` and `submissions/runs/*.json`).
FEN consistency check: **0 mismatches** across all overlapping runs.

## Engine Metadata & Coverage

| Engine | Upstream Repo | Commit SHA | License | Tested Depths | Coverage (of 10 FENs) | Double-Run Verified |
| --- | --- | --- | --- | --- | --- | --- |
| `ext_c_chess_baislicka` | `https://github.com/kz04px/Baislicka` | `2dae4e5bc384` | MIT | d1, d2, d5, d6 (Hash=32MB) | 6 / 10 | Yes (4/4 runs) |
| `ext_c_chess_misterqueen` | `https://github.com/fogleman/MisterQueen` | `24c402a8cb31` | MIT | per-FEN (d2–d10) | 5 / 10 (8 total w/ non-overlap) | Yes (12/12 runs) |
| `ext_c_chess_ssehc` | `https://github.com/SMANahian/ssehC` | `4576dd02ab2c` | MIT | d2, d3, d4, d5, d6 (Hash=32MB, Book=False) | 10 / 10 | Yes (5/5 runs) |

## Overlap Matrix (Solved / Depth Flip / First Solved or Highest Missed Nodes)

| FEN Key | Target(s) | `baislicka` | `misterqueen` | `ssehc` | Overlap |
| --- | --- | --- | --- | --- | --- |
| `wac001` | `g3g6` | — | OK d6 `g3g6` (270,791n) · flip d5->d6 | OK d4 `g3g6` (38,976n) · flip d3->d4 | 2/3 |
| `wac002` | `b3b2` | MISS d6 `h7h5` (5,799n) · missed (≤d6) | MISS d9 `f6g7` (97,664n) · missed (≤d9) | MISS d6 `c4c3` (6,116n) · missed (≤d6) | 3/3 |
| `wac004` | `h6h7` | — | OK d4 `h6h7` (7,968n) · flip d3->d4 | OK d3 `h6h7` (3,005n) · flip d2->d3 | 2/3 |
| `wac018` | `d3h7` | OK d5 `d3h7` (11,025n) · flip d2->d5 | — | OK d5 `d3h7` (61,137n) · flip d4->d5 | 2/3 |
| `bk05` | `c6c4` | — | OK d4 `c6c4` (5,196n) · flip d3->d4 | OK d3 `c6c4` (1,724n) · flip d2->d3 | 2/3 |
| `lucena` | `c1c4` | — | MISS d10 `c1c8` (45,822n) · missed (≤d10) | MISS d6 `c1c7` (6,150n) · missed (≤d6) | 2/3 |
| `reti_1921` | `h8g7` | OK d5 `h8g7` (551n) · flip d2->d5 | — | OK d2 `h8g7` (18n) · solved ≤d2 | 2/3 |
| `discovered_mate_m3` | `f6a6`, `f6g6` | OK d5 `f6a6` (1,102n) · flip d2->d5 | — | OK d4 `f6a6` (8,417n) · flip d3->d4 | 2/3 |
| `qh8_sac_m3` | `c3h8` | OK d5 `c3h8` (1,495n) · flip d2->d5 | — | OK d4 `c3h8` (21,690n) · flip d3->d4 | 2/3 |
| `qd1_sac_m3` | `d6d1` | OK d5 `d6d1` (2,408n) · flip d2->d5 | — | OK d4 `d6d1` (16,417n) · flip d3->d4 | 2/3 |

## Key Findings

- **3-way overlap (`wac002`)**: All three engines missed `b3b2` at every tested depth (`baislicka` d6: `h7h5`, 5,799 nodes; `ssehc` d6: `c4c3`, 6,116 nodes; `misterqueen` d9: `f6g7`, 97,664 nodes).
- **Baislicka vs ssehC node efficiency on shared mate tactics**: On the 5 solved positions shared by both engines (`wac018`, `discovered_mate_m3`, `qh8_sac_m3`, `qd1_sac_m3`, `reti_1921`), Baislicka at d6 used **16,896 nodes** total (22,695 across all 6) vs ssehC at d6 using **778,366 nodes** on those same 5 positions (1,832,054 across all 10) — roughly **46× fewer nodes** for Baislicka on those 5 positions.
- **MisterQueen vs ssehC depth flips**:
  - `wac001`: ssehC flipped `d3->d4` (38,976 nodes at d4); MisterQueen flipped `d5->d6` (270,791 nodes at d6).
  - `wac004`: ssehC flipped `d2->d3` (3,005 nodes at d3); MisterQueen flipped `d3->d4` (7,968 nodes at d4).
  - `bk05`: ssehC flipped `d2->d3` (1,724 nodes at d3); MisterQueen flipped `d3->d4` (5,196 nodes at d4).
  - `lucena`: missed by both ssehC (d6: `c1c7`, 6,150 nodes) and MisterQueen (d10: `c1c8`, 45,822 nodes).
- **Baislicka vs ssehC depth flips on `hard-tactical-endgame-v1`**:
  - `wac018`: Baislicka flipped `d2->d5` (11,025n); ssehC flipped `d4->d5` (61,137n).
  - `discovered_mate_m3`, `qh8_sac_m3`, `qd1_sac_m3`: Baislicka flipped `d2->d5` (1,102n / 1,495n / 2,408n); ssehC flipped `d3->d4` (8,417n / 21,690n / 16,417n).
  - `reti_1921`: Baislicka flipped `d2->d5` (551n); ssehC solved at `d2` (18n).

## Suite-Level Determinism Hashes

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

### `ext_c_chess_misterqueen` (Overlapping per-FEN Runs)

| Level ID | Depth | Solved | Bestmove | Score (cp) | Nodes | Determinism Hash | Double-Run |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `wac001-tactical-qg6-d5` | d5 | False | `f6e8` | -20 | 29,914 | `sha256:38db60096294e695e03108f1ad2d3a0f17f282cd99478716f6e69d9d098ad58b` | True |
| `wac001-tactical-qg6-d6` | d6 | True | `g3g6` | 99997 | 270,791 | `sha256:4bee0497b40453fc655f349cc29108c5c30a2391cb384a427cc2757a8b19e30d` | True |
| `wac002-endgame-rxb2-d9` | d9 | False | `f6g7` | 50 | 97,664 | `sha256:1404e6c9d4c06ee7cc3907f8a81ed3c5c8a91cf3ffd97b2ba2ced8208a0a92bb` | True |
| `wac004-mate-qxh7-d3` | d3 | False | `h6e3` | 40 | 3,588 | `sha256:7055cf1de1bc0e2c27b47d69a773d46ad5f37f75fa7f8cb8df6e928ef97e2e3a` | True |
| `wac004-mate-qxh7-d4` | d4 | True | `h6h7` | 99997 | 7,968 | `sha256:87981126efe5c4b9e6f6c67bbb63b856050c0d2cb86147b9b578cac69618c97a` | True |
| `bk05-tactical-qc4-d3` | d3 | False | `c6d6` | 55 | 1,486 | `sha256:c007f8799f1111b4f6a66a26e1cf2f6574ca372a616923ff3b7181e98cb6ef8e` | True |
| `bk05-tactical-qc4-d4` | d4 | True | `c6c4` | 99997 | 5,196 | `sha256:8da3f14bb423192a66897b8fa7fa3a3d52aaafd670e7760bff4b65b369bda78d` | True |
| `lucena-rook-endgame-d10` | d10 | False | `c1c8` | 115 | 45,822 | `sha256:0d436d1f6df6fa742da93f871a93c2160dac664664f5e1a7003da5ad9605fdc0` | True |

## Scope Notes

- Excluded non-overlapping MisterQueen runs: `wac005-mate-bc5-d5`, `wac005-mate-bc5-d6`, `morphy-opera-m2-d2`, `kiwipete-perft-tactical-d6`.
- `ext_c_chess_baislicka_wac_hard` (`wac-hard-10-v1`, depths 2/5/7) reuses the `baislicka` binary on a disjoint 10-FEN WAC-hard set and is excluded from the 10-FEN overlap matrix.
- No existing adapters, runs, `data/`, or `site/` files were modified.
