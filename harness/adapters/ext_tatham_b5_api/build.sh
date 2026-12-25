#!/usr/bin/env bash
set -euo pipefail

ADAPTER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="${TATHAM_PUZZLES_SRC:-/tmp/open-tas-ext-batch4/puzzles}"
DRIVER="${TATHAM_HEADLESS_DRIVER:-$ADAPTER_DIR/../ext_tatham_b4_api/headless_solve.c}"
OUT="$ADAPTER_DIR/bin"
CC="${CC:-clang}"
CFLAGS=(-O2)

if [[ ! -f "$SRC/puzzles.h" ]]; then
    echo "error: ghewgill/puzzles source not found at $SRC" >&2
    exit 1
fi
if [[ ! -f "$DRIVER" ]]; then
    echo "error: headless_solve.c not found at $DRIVER" >&2
    exit 1
fi

ACTUAL_SHA="$(git -C "$SRC" rev-parse HEAD 2>/dev/null || echo unknown)"
echo "Using ghewgill/puzzles at $SRC (HEAD=$ACTUAL_SHA)"
echo "Reusing read-only driver: $DRIVER"

mkdir -p "$OUT"
COMMON=("$SRC/nullfe.c" "$SRC/random.c" "$SRC/misc.c" "$SRC/malloc.c")

build_puzzle() {
    local name="$1"
    shift
    local extras=()
    for f in "$@"; do
        if [[ "$f" == /* ]]; then
            extras+=("$f")
        else
            extras+=("$SRC/$f")
        fi
    done

    echo "Building ${name}_solve (reusing b4 headless_solve.c)..."
    "$CC" "${CFLAGS[@]}" -I"$SRC" \
        -o "$OUT/${name}_solve" \
        "$DRIVER" "$SRC/${name}.c" ${extras[@]+"${extras[@]}"} "${COMMON[@]}" -lm
}

build_puzzle fifteen
build_puzzle netslide tree234.c
build_puzzle untangle tree234.c
build_puzzle twiddle
build_puzzle sixteen
build_puzzle net tree234.c dsf.c "$ADAPTER_DIR/net_stub.c"

ls -lh "$OUT"
