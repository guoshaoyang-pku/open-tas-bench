#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
UPSTREAM="${TARIO_SRC:-$DIR/../../tario}"
if [ ! -f "$UPSTREAM/src/player.c" ]; then
  UPSTREAM="/tmp/otb_tario/tario"
fi
mkdir -p "$DIR/bin"
gcc -O3 -std=c99 -D_POSIX_C_SOURCE=200809L -Wall -Wextra -Werror \
  -I"$UPSTREAM/include" \
  "$DIR/headless_driver.c" \
  "$UPSTREAM/src/player.c" \
  "$UPSTREAM/src/level.c" \
  -o "$DIR/bin/tario_headless" -lm
echo "Built $DIR/bin/tario_headless"
