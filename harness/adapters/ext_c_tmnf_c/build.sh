#!/usr/bin/env bash
set -euo pipefail

TMNF_DIR="${TMNF_DIR:-/tmp/open-tas-ext-batch33/adonis-singh__TMNF-C}"
SRC_DIR="${TMNF_DIR}/src"
OUT_DIR="$(cd "$(dirname "$0")" && pwd)"
OBJ_DIR="${OUT_DIR}/build_obj"
BIN_DIR="${OUT_DIR}/bin"
mkdir -p "${OBJ_DIR}" "${BIN_DIR}"

# Exact upstream bit-exact FP flags from TMNF-C CMakeLists.txt
CFLAGS=(-std=c11 -O2 -Wall -Wextra -ffp-contract=off -fno-fast-math -fno-math-errno -fno-tree-slp-vectorize -I"${SRC_DIR}")

OBJS=()
for cfile in "${SRC_DIR}"/*.c; do
    base="$(basename "${cfile}" .c)"
    obj="${OBJ_DIR}/${base}.o"
    if [[ ! -f "${obj}" ]]; then
        nice -n 10 gcc "${CFLAGS[@]}" -c "${cfile}" -o "${obj}"
    fi
    OBJS+=("${obj}")
done

nice -n 10 gcc "${CFLAGS[@]}" -c "${OUT_DIR}/ext_c_tmnf_c.c" -o "${OBJ_DIR}/ext_c_tmnf_c.o"
nice -n 10 gcc -O2 -ffp-contract=off -fno-fast-math -fno-math-errno -fno-tree-slp-vectorize \
    "${OBJ_DIR}/ext_c_tmnf_c.o" "${OBJS[@]}" -lm -lpthread -o "${BIN_DIR}/ext_c_tmnf_c"

echo "Built ${BIN_DIR}/ext_c_tmnf_c with ${#OBJS[@]} upstream TMNF-C objects"
