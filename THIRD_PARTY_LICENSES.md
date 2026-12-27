# Third-Party Licenses

TASBench's own benchmark harness, Harbor v1.0 runtime, scripts, site templates, documentation, and original technical report sources are licensed under the **Apache License, Version 2.0** (see [`LICENSE`](LICENSE)).

Vendored third-party game engines, solvers, and reference sources located under `harness/adapters/` and `harbor/runtime/vendor/` remain under their respective upstream licenses. Verbatim upstream license texts are preserved directly inside each adapter or vendor directory (e.g., `UPSTREAM_LICENSE`, `LICENSE`, `LICENSE.md`, `COPYING`).

## Summary of Vendored License Files

Across `harness/adapters/` and `harbor/runtime/vendor/`, there are **184** preserved upstream license files:

| Detected License Family | Count | Notes |
| --- | ---: | --- |
| MIT | 178 | Permissive; original copyright notices retained in-place |
| Apache-2.0 | 2 | Permissive; original license notices retained in-place |
| BSD | 1 | Permissive; original license notices retained in-place |
| GPL (v2/v3) | 2 | Copyleft; see list below |
| AGPL | 1 | Copyleft; see list below |

## Copyleft Adapters (Separate Upstream Terms)

The following three vendored adapters carry copyleft upstream licenses and are **not** relicensed under Apache-2.0:

1. **AGPL:** [`harness/adapters/ext_cpp_pascalpons_connect4/UPSTREAM_LICENSE`](harness/adapters/ext_cpp_pascalpons_connect4/UPSTREAM_LICENSE)
2. **GPL:** [`harness/adapters/ext_py_slitherlink_pinkston/UPSTREAM_LICENSE`](harness/adapters/ext_py_slitherlink_pinkston/UPSTREAM_LICENSE)
3. **GPL:** [`harness/adapters/ext_py_sunfish/upstream/LICENSE.md`](harness/adapters/ext_py_sunfish/upstream/LICENSE.md)

## Catalog Licensing Policy

The metadata catalog (`data/`) also tracks open-source games that are **not** vendored into this repository (tagged with `license_tier`: `permissive`, `copyleft`, `asset_restricted`, or `unlicensed`). Commercial closed-source game assets and proprietary SDK forks are never vendored into TASBench.
