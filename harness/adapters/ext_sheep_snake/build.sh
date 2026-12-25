#!/usr/bin/env bash
set -euo pipefail

ADAPTER_DIR="$(cd "$(dirname "$0")" && pwd)"
UPSTREAM_DIR="${SHEEP_SNAKE_SRC_DIR:-/tmp/open-tas-ext-batch8/ncurses-snake}"
BIN_DIR="$ADAPTER_DIR/bin"
CC="${CC:-clang}"

mkdir -p "$BIN_DIR"

"$CC" -O2 -std=c99 -D_DEFAULT_SOURCE -Dmain=snake_upstream_main \
  -I"$ADAPTER_DIR/shim" \
  -c "$UPSTREAM_DIR/snake.c" \
  -o "$BIN_DIR/snake_upstream.o"

"$CC" -O2 -std=c11 \
  -I"$ADAPTER_DIR/shim" \
  -c "$ADAPTER_DIR/headless_driver.c" \
  -o "$BIN_DIR/headless_driver.o"

"$CC" -O2 \
  "$BIN_DIR/snake_upstream.o" \
  "$BIN_DIR/headless_driver.o" \
  -o "$BIN_DIR/sheep_snake_headless"

rm -f "$BIN_DIR/snake_upstream.o" "$BIN_DIR/headless_driver.o"

echo "Built $BIN_DIR/sheep_snake_headless (unmodified snake.c + headless ncurses/time shim)"
