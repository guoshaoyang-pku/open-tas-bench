#!/usr/bin/env bash
set -euo pipefail

ADAPTER_DIR="$(cd "$(dirname "$0")" && pwd)"
DRIVER_SRC="${CRISP_DRIVER_SRC:-$ADAPTER_DIR/../ext_crisp_c/headless_driver.c}"
UPSTREAM_DIR="${CRISP_SRC_DIR:-/tmp/open-tas-ext-batch6/crisp-game-lib-portable}"
LIB_DIR="$UPSTREAM_DIR/src/lib"
GAME_DIR="$UPSTREAM_DIR/src/games"
BIN_DIR="$ADAPTER_DIR/bin"
OBJ_DIR="$ADAPTER_DIR/.obj"

mkdir -p "$BIN_DIR" "$OBJ_DIR"

CC="${CC:-clang}"
CFLAGS="-O2 -std=c11 -I$LIB_DIR -Wno-unused-function -Wno-deprecated-declarations"

# Compile shared library sources once (with fixed time() for random.c)
"$CC" $CFLAGS -c "$LIB_DIR/cglp.c" -o "$OBJ_DIR/cglp.o"
"$CC" $CFLAGS -c "$LIB_DIR/menu.c" -o "$OBJ_DIR/menu.o"
"$CC" $CFLAGS -c "$LIB_DIR/particle.c" -o "$OBJ_DIR/particle.o"
"$CC" $CFLAGS -c "$LIB_DIR/sound.c" -o "$OBJ_DIR/sound.o"
"$CC" $CFLAGS -c "$LIB_DIR/textPattern.c" -o "$OBJ_DIR/textPattern.o"
"$CC" $CFLAGS -c "$LIB_DIR/vector.c" -o "$OBJ_DIR/vector.o"
"$CC" $CFLAGS -Dtime=cglp_fixed_time -c "$LIB_DIR/random.c" -o "$OBJ_DIR/random.o"

SHARED_OBJS="$OBJ_DIR/cglp.o $OBJ_DIR/menu.o $OBJ_DIR/particle.o $OBJ_DIR/sound.o $OBJ_DIR/textPattern.o $OBJ_DIR/vector.o $OBJ_DIR/random.o"

build_game() {
  local id="$1"
  local src="$2"
  local fn="$3"
  echo "Building $id ($src -> $fn)..."
  "$CC" $CFLAGS -DgameOver=driver_game_over -c "$GAME_DIR/$src" -o "$OBJ_DIR/$id.o"
  "$CC" $CFLAGS -DADD_GAME_FN="$fn" \
    "$DRIVER_SRC" "$OBJ_DIR/$id.o" $SHARED_OBJS \
    -lm -o "$BIN_DIR/$id"
}

build_game castn      gameCastN.c      addGameCastN
build_game colorroll  gameColorRoll.c  addGameColorRoll
build_game fracave    gameFracave.c    addGameFracave
build_game froooog    gameFroooog.c    addGameFroooog
build_game grapplingh gameGrapplingH.c addGameGrapplingH
build_game hexmin     gameHexmin.c     addGameHexmin

rm -rf "$OBJ_DIR"
echo "Built 6 headless crisp-game-lib-portable batch-2 binaries in $BIN_DIR"
