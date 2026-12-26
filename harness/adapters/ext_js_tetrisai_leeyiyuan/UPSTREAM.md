# Upstream Metadata — `ext_js_tetrisai_leeyiyuan`

- **Repository**: https://github.com/LeeYiyuan/tetrisai
- **Commit SHA**: `960350ea90d1b4007cfed47c96746c96603e864c`
- **Language**: JavaScript (ES5 browser engine shimmed into Node.js `vm` context)
- **Genre**: Tetris AI and engine (`Grid(22, 10)`, `Piece`, `AI`)
- **License**: MIT (copied verbatim from upstream `License.md` to `UPSTREAM_LICENSE`)
- **Batch 63 Smoke Status**: `PASS_WITH_SHIM`

## Vendored Upstream Files (`upstream/`)

- `upstream/grid.js` — Unmodified `Grid` class (`22x10` board, `clearLines`, `exceeded`, `aggregateHeight`, `lines`, `holes`, `bumpiness`, `addPiece`, `valid`).
- `upstream/piece.js` — Unmodified `Piece` class (`O=0, J=1, L=2, Z=3, S=4, T=5, I=6`, `rotate` with wall/floor kicks, `moveLeft`, `moveRight`, `moveDown`).
- `upstream/ai.js` — Unmodified `AI` class (recursive n-ply lookahead minimizing weighted height, holes, bumpiness and maximizing completed lines).

## Upstream AI Weights (from `js/game_manager.js`)

```json
{
  "heightWeight": 0.510066,
  "linesWeight": 0.760666,
  "holesWeight": 0.35663,
  "bumpinessWeight": 0.184483
}
```

## Shim Summary

Upstream browser UI (`index.html`, `js/game_manager.js`, `js/random_piece_generator.js`) references DOM/canvas APIs, `Math.random()`, and `Date.now()`. This adapter loads `upstream/grid.js`, `upstream/piece.js`, and `upstream/ai.js` untouched inside an isolated Node.js `vm` context and drives them with a deterministic `mulberry32` piece generator and pure action-list replay verification (`ROT`, `L`, `R`, `DROP`).
