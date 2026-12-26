# Upstream Attribution — `ext_js_lightsoff_solver`

- **Repository**: https://github.com/ssp5zone/lightsoff-solver
- **Commit**: `e1a66e2c56225ab11e56f98b83ddd85e2e168f29`
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Language**: JavaScript (browser app using jQuery 1.7.2)
- **Bundled file**: `app.js` (copied verbatim, unmodified)

## Headless Shim

`run_and_verify.mjs` loads verbatim `app.js` inside a Node.js `vm` context with a minimal in-memory jQuery (`$`) and DOM element stub implementing only the methods invoked by `app.js` (`appendTo`, `css`, `html`, `height`, `width`, `append`, `attr`, `change`, `click`, `val`, `toggleClass`, `removeClass`, `trigger`).

Upstream functions exercised directly:
- `generateNPattern(n)` — builds the $n^2 \times n^2$ orthogonal Lights Out toggle matrix over $\text{GF}(2)$.
- `generateIdentity(n)` — identity matrix generator.
- `binaryRowOperation(rowArr1, rowArr2)` — XOR row elimination step.
- `pivotRotate(arr, columnNum, iMatrix)` — partial pivoting over $\text{GF}(2)$.
- `binaryMatrixInverse(arr)` — $\text{GF}(2)$ Gauss-Jordan matrix inversion.
- `binaryMultiplyMatrix(mat1, mat2)` — $\text{GF}(2)$ matrix-vector multiply yielding toggle solution vector.

## Benchmark Comparison

- **Baseline** (`baseline_chase_lights`): Deterministic single-pass greedy "chase the lights" (rows `0..n-2`; press `(r+1, c)` whenever `(r, c)` is ON).
- **TAS / Solver** (`tas_upstream_gf2_gauss`): Verbatim upstream GF(2) Gauss-Jordan solver, replayed step-by-step on the exact orthogonal Lights Out toggle board. Note that $4\times 4$ and $5\times 5$ toggle matrices are rank-deficient over $\text{GF}(2)$ (nullity 4 and 2 respectively), and upstream does not perform nullspace projection — honest `solved: true/false` outcomes are recorded directly from board verification.
