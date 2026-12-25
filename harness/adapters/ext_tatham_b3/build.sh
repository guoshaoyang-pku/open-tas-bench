#!/usr/bin/env bash
set -euo pipefail

ADAPTER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="${TATHAM_PUZZLES_SRC:-/tmp/open-tas-ext-batch4/puzzles}"
OUT="$ADAPTER_DIR/bin"
CC="${CC:-clang}"
CFLAGS=(-O2)

if [[ ! -f "$SRC/puzzles.h" ]]; then
    echo "error: ghewgill/puzzles source not found at $SRC" >&2
    exit 1
fi

ACTUAL_SHA="$(git -C "$SRC" rev-parse HEAD 2>/dev/null || echo unknown)"
echo "Using ghewgill/puzzles at $SRC (HEAD=$ACTUAL_SHA)"

mkdir -p "$OUT"
COMMON=("$SRC/nullfe.c" "$SRC/random.c" "$SRC/misc.c" "$SRC/malloc.c")

build_puzzle() {
    local name="$1"
    shift
    local extras=()
    for f in "$@"; do
        extras+=("$SRC/$f")
    done

    echo "Building ${name}solver (-DSTANDALONE_SOLVER)..."
    "$CC" "${CFLAGS[@]}" -DSTANDALONE_SOLVER -I"$SRC" \
        -o "$OUT/${name}solver" \
        "$SRC/${name}.c" ${extras[@]+"${extras[@]}"} "${COMMON[@]}" -lm

    echo "Building ${name}_gen (headless_gen.c)..."
    "$CC" "${CFLAGS[@]}" -I"$SRC" \
        -o "$OUT/${name}_gen" \
        "$ADAPTER_DIR/headless_gen.c" "$SRC/${name}.c" ${extras[@]+"${extras[@]}"} "${COMMON[@]}" -lm
}

build_puzzle keen latin.c tree234.c maxflow.c dsf.c
build_puzzle magnets laydomino.c
build_puzzle signpost dsf.c
build_puzzle singles dsf.c latin.c maxflow.c tree234.c
build_puzzle towers latin.c tree234.c maxflow.c
build_puzzle unequal latin.c tree234.c maxflow.c

ls -lh "$OUT"
