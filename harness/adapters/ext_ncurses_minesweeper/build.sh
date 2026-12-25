#!/usr/bin/env bash
set -euo pipefail

ADAPTER_DIR="$(cd "$(dirname "$0")" && pwd)"
UPSTREAM_DIR="${MINESWEEPER_SRC_DIR:-/tmp/open-tas-ext-batch7/ncurses-minesweeper}"
BIN_DIR="$ADAPTER_DIR/bin"
CC="${CC:-clang}"

mkdir -p "$BIN_DIR"

"$CC" -O2 -std=c11 \
  -I"$ADAPTER_DIR/shim" \
  -I"$UPSTREAM_DIR/src" \
  "$ADAPTER_DIR/headless_driver.c" \
  "$UPSTREAM_DIR/src/game/constrain_movement.c" \
  "$UPSTREAM_DIR/src/game/done.c" \
  "$UPSTREAM_DIR/src/game/flag.c" \
  "$UPSTREAM_DIR/src/game/game.c" \
  "$UPSTREAM_DIR/src/game/kaboom.c" \
  "$UPSTREAM_DIR/src/game/nearest_cells.c" \
  "$UPSTREAM_DIR/src/game/new.c" \
  "$UPSTREAM_DIR/src/game/open.c" \
  "$UPSTREAM_DIR/src/game/reset.c" \
  -o "$BIN_DIR/minesweeper_headless"

echo "Built $BIN_DIR/minesweeper_headless (no ncurses)"
