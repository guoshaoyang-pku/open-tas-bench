#!/usr/bin/env bash
set -euo pipefail

ADAPTER_DIR="$(cd "$(dirname "$0")" && pwd)"
UPSTREAM_DIR="${SNAKE_SRC_DIR:-/tmp/open-tas-ext-batch7/snake}"
BIN_DIR="$ADAPTER_DIR/bin"
CC="${CC:-clang}"

mkdir -p "$BIN_DIR"

"$CC" -O2 -std=c11 -I"$UPSTREAM_DIR/src" \
  "$ADAPTER_DIR/headless_driver.c" \
  "$UPSTREAM_DIR/src/backend.c" \
  -o "$BIN_DIR/snake_headless"

echo "Built $BIN_DIR/snake_headless (no ncurses)"
