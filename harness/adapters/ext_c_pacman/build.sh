#!/usr/bin/env bash
set -euo pipefail

ADAPTER_DIR="$(cd "$(dirname "$0")" && pwd)"
UPSTREAM_DIR="${PACMAN_SRC_DIR:-/tmp/open-tas-ext-batch8/Pacman}"
BIN_DIR="$ADAPTER_DIR/bin"
CC="${CC:-clang}"

mkdir -p "$BIN_DIR"

"$CC" -O2 -std=c11 \
  -I"$ADAPTER_DIR/shim" \
  -I"$ADAPTER_DIR" \
  -DPACMAN_UPSTREAM_UNIT \
  -Wno-format-security \
  -c "$UPSTREAM_DIR/Pacman.c" \
  -o "$BIN_DIR/Pacman_upstream.o"

"$CC" -O2 -std=c11 \
  -I"$ADAPTER_DIR" \
  -c "$ADAPTER_DIR/headless_driver.c" \
  -o "$BIN_DIR/headless_driver.o"

"$CC" -O2 \
  "$BIN_DIR/headless_driver.o" \
  "$BIN_DIR/Pacman_upstream.o" \
  -o "$BIN_DIR/pacman_headless"

rm -f "$BIN_DIR/Pacman_upstream.o" "$BIN_DIR/headless_driver.o"

echo "Built $BIN_DIR/pacman_headless (unmodified Pacman.c + headless ncurses/time shims)"
