#!/usr/bin/env python3
"""
Minimal pure-Python build-header generator shim for shlomif/fc-solve.
Replaces cmake + perl (Path::Tiny/Moo/Template) when compiling libfreecell-solver
directly with gcc on pro5kvrdma2 (FCS_FREECELL_ONLY, no patsolve, no cmd_line).
"""
from __future__ import annotations

import sys
from pathlib import Path

MAX_RANK = 13
NUM_SUITS = 4
MAX_NUM_DECKS = 1
FCS_POS_BY_RANK_WIDTH = MAX_NUM_DECKS << 3
NUM_CHILD_CARDS = 64


def make_card(rank: int, suit: int) -> int:
    return (rank << 2) | suit


def write(path: Path, text: str) -> None:
    path.write_text(text, encoding="utf-8")


def gen_config_h(out: Path) -> None:
    write(out / "fcs_back_compat.h", """#pragma once
#ifdef __cplusplus
extern "C" {
#endif
#define FC_SOLVE__PASS_T(arg) , arg
#define FC_SOLVE__PASS_PARSABLE(arg) , arg
#define FCS_WITH_ERROR_STRS
#define FCS__DECL_ERR_BUF(var) char var[120];
#define FCS__DECL_ERR_PTR(var) char *var;
#define FCS__PASS_ERR_STR(arg) , arg
typedef double fc_solve_weighting_float;
#ifdef __cplusplus
}
#endif
""")

    write(out / "prefix.h", """#pragma once
#define FCS_PRESETS_PREFIX "/dev/null"
""")

    write(out / "config.h", """#pragma once
#ifdef __cplusplus
extern "C" {
#endif

#include "fcs_back_compat.h"

#define INDIRECT_STACK_STATES 1
#define FCS_IA_PACK_SIZE 64
#ifndef FCS_FREECELL_ONLY
#define FCS_FREECELL_ONLY 1
#endif
#define FCS_DISABLE_SIMPLE_SIMON 1
#ifndef FCS_DISABLE_PATSOLVE
#define FCS_DISABLE_PATSOLVE 1
#endif
#define FCS_DISABLE_MULTI_FLARES 1
#define FCS_WITHOUT_FC_PRO_MOVES_COUNT 1
#define FCS_WITHOUT_CMD_LINE_HELP 1
#define FCS_USE_PRECOMPILED_CMD_LINE_THEME 1
#define FCS_WITHOUT_TRIM_MAX_STORED_STATES 1
#define FCS_MAX_IDENT_LEN 20
#define FCS_HARD_CODED_NUM_FCS_FOR_FREECELL_ONLY 4
#define FCS_SIZEOF_VOID_P 8
#define FCS_INT_BIT_SIZE_LOG2 6
#define FCS_INLINED_HASH_COMPARISON 1

#define HARD_CODED_NUM_FREECELLS FCS_HARD_CODED_NUM_FCS_FOR_FREECELL_ONLY
#define HARD_CODED_NUM_STACKS 8
#define HARD_CODED_NUM_DECKS 1

#define MAX_NUM_FREECELLS HARD_CODED_NUM_FREECELLS
#define MAX_NUM_STACKS HARD_CODED_NUM_STACKS
#define MAX_NUM_DECKS HARD_CODED_NUM_DECKS
#define MAX_NUM_INITIAL_CARDS_IN_A_STACK 52

#define FCS_STATE_STORAGE_INDIRECT 0
#define FCS_STATE_STORAGE_INTERNAL_HASH 1
#define FCS_STATE_STORAGE_LIBAVL2_TREE 2
#define FCS_STATE_STORAGE_LIBREDBLACK_TREE 3
#define FCS_STATE_STORAGE_GLIB_TREE 4
#define FCS_STATE_STORAGE_GLIB_HASH 5
#define FCS_STATE_STORAGE_DB_FILE 6
#define FCS_STATE_STORAGE_JUDY 7
#define FCS_STATE_STORAGE_GOOGLE_DENSE_HASH 8
#define FCS_STATE_STORAGE_KAZ_TREE 9

#define FCS_STACK_STORAGE_NULL (-1)
#define FCS_STACK_STORAGE_INTERNAL_HASH 0
#define FCS_STACK_STORAGE_LIBAVL2_TREE 1
#define FCS_STACK_STORAGE_LIBREDBLACK_TREE 2
#define FCS_STACK_STORAGE_GLIB_TREE 3
#define FCS_STACK_STORAGE_GLIB_HASH 4
#define FCS_STACK_STORAGE_JUDY 5
#define FCS_STACK_STORAGE_GOOGLE_DENSE_HASH 6

#define FCS_STATE_STORAGE FCS_STATE_STORAGE_INTERNAL_HASH
#define FCS_STACK_STORAGE FCS_STACK_STORAGE_INTERNAL_HASH

#define FCS_RCS_CACHE_STORAGE_JUDY 0
#define FCS_RCS_CACHE_STORAGE_KAZ_TREE 1
#define FCS_RCS_CACHE_STORAGE FCS_RCS_CACHE_STORAGE_KAZ_TREE

#define HAVE_STRNCASECMP 1
#define HAVE_STRNDUP 1
#define HAVE_VASPRINTF 1
#define FCS_CMD_LINE_ENABLE_INCREMENTAL_SOLVING 0
#define VERSION "6.14.0"

#define FCS_WHICH_STATES_GOOGLE_HASH__DENSE  0
#define FCS_WHICH_STATES_GOOGLE_HASH__SPARSE 1
#define FCS_WHICH_COLUMNS_GOOGLE_HASH__DENSE  0
#define FCS_WHICH_COLUMNS_GOOGLE_HASH__SPARSE 1

#ifdef __cplusplus
}
#endif
""")


def gen_lookups(out: Path) -> None:
    num_parent_cards = make_card(MAX_RANK, NUM_SUITS - 1) + 1
    is_king = [False] * num_parent_cards
    lookup: set[tuple[int, int]] = set()
    ss_false: set[tuple[int, int]] = set()
    ss_true: set[tuple[int, int]] = set()
    pos_by_rank: list[tuple[int, int]] = [(0, 0)] * num_parent_cards

    for ps in range(NUM_SUITS):
        for pr in range(1, MAX_RANK + 1):
            p = make_card(pr, ps)
            is_king[p] = (pr == MAX_RANK)
            start = FCS_POS_BY_RANK_WIDTH * pr
            end = start + FCS_POS_BY_RANK_WIDTH
            offset_s = start + (((ps & 1) ^ 1) << 1)
            pos_by_rank[p] = (offset_s, end)
            if pr > 1:
                cr = pr - 1
                cs_start = (ps ^ 1) & (~2)
                for cs in (cs_start, cs_start + 2):
                    lookup.add((p, make_card(cr, cs)))
                ss_true.add((p, make_card(cr, ps)))
                for cs in range(NUM_SUITS):
                    ss_false.add((p, make_card(cr, cs)))

    # is_king
    vals = ",".join("true" if v else "false" for v in is_king)
    write(out / "is_king.h", f"#pragma once\n#include <stdbool.h>\n#include <stddef.h>\nextern const bool fc_solve_is_king_buf[{num_parent_cards}];\n")
    write(out / "is_king.c", f'#include "is_king.h"\n\nconst bool fc_solve_is_king_buf[{num_parent_cards}] = {{{vals}}};\n')

    # is_parent
    def emit_bool_2d(base: str, name: str, s: set[tuple[int, int]]) -> None:
        rows = []
        for p in range(num_parent_cards):
            row = ",".join("true" if (p, c) in s else "false" for c in range(NUM_CHILD_CARDS))
            rows.append("{" + row + "}")
        write(out / f"{base}.h", f"#pragma once\n#include <stdbool.h>\nextern const bool {name}[{num_parent_cards}][{NUM_CHILD_CARDS}];\n")
        write(out / f"{base}.c", f'#include "{base}.h"\n\nconst bool {name}[{num_parent_cards}][{NUM_CHILD_CARDS}] = {{{",".join(rows)}}};\n')

    emit_bool_2d("is_parent", "fc_solve_is_parent_buf", lookup)
    emit_bool_2d("fcs_is_ss_false_parent", "fc_solve_is_ss_false_parent", ss_false)
    emit_bool_2d("fcs_is_ss_true_parent", "fc_solve_is_ss_true_parent", ss_true)

    # pos_by_rank__freecell
    pbr_vals = ",".join(f"{{.start = {a}, .end = {b}}}" for a, b in pos_by_rank)
    write(out / "pos_by_rank__freecell.h",
          "#pragma once\n#include <stddef.h>\n"
          "typedef struct { size_t start, end; } pos_by_rank__freecell_t;\n"
          f"extern const pos_by_rank__freecell_t pos_by_rank__freecell[{num_parent_cards}];\n")
    write(out / "pos_by_rank__freecell.c",
          '#include "pos_by_rank__freecell.h"\n\n'
          f"const pos_by_rank__freecell_t pos_by_rank__freecell[{num_parent_cards}] = {{{pbr_vals}}};\n")

    # rate_state
    top = 2 * MAX_RANK * 4 + 1
    rvals = ",".join(repr(float(i) ** 1.3) for i in range(top))
    write(out / "rate_state.h",
          "#pragma once\n#include <stddef.h>\n"
          "typedef double fcs_seq_cards_power_type;\n"
          "#define FCS_SEQS_OVER_RENEGADE_POWER(n) fc_solve_seqs_over_cards_lookup[(n)]\n"
          f"extern const fcs_seq_cards_power_type fc_solve_seqs_over_cards_lookup[{top}];\n")
    write(out / "rate_state.c",
          '#include "rate_state.h"\n\n'
          f"const fcs_seq_cards_power_type fc_solve_seqs_over_cards_lookup[{top}] = {{{rvals}}};\n")

    # board_gen_lookup1
    bvals = ",".join(
        str(3 * ((i & 7) * 7 - ((i & 7) - 4 if (i & 7) > 4 else 0) + (i >> 3)))
        for i in range(52)
    )
    write(out / "board_gen_lookup1.h",
          "#pragma once\n#include <stddef.h>\n"
          f"static const size_t offset_by_i[52] = {{{bvals}}};\n")


def gen_move_funcs(out: Path) -> None:
    move_funcs = [
        ("move_top_stack_cards_to_founds", ["0"]),
        ("move_freecell_cards_to_founds", ["1"]),
        ("move_freecell_cards_on_top_of_stacks", ["2"]),
        ("move_non_top_stack_cards_to_founds", ["3"]),
        ("move_stack_cards_to_different_stacks", ["4"]),
        ("move_stack_cards_to_a_parent_on_the_same_stack", ["5"]),
        ("move_sequences_to_free_stacks", ["6"]),
        ("move_freecell_cards_to_empty_stack", ["7"]),
        ("move_cards_to_a_different_parent", ["8"]),
        ("empty_stack_into_freecells", ["9"]),
        ("atomic_move_card_to_empty_stack", ["A"]),
        ("atomic_move_card_to_parent", ["B"]),
        ("atomic_move_card_to_freecell", ["C"]),
        ("atomic_move_freecell_card_to_parent", ["D"]),
        ("atomic_move_freecell_card_to_empty_stack", ["E"]),
        ("simple_simon_move_sequence_to_founds", ["a"]),
        ("simple_simon_move_sequence_to_true_parent", ["b"]),
        ("simple_simon_move_whole_stack_sequence_to_false_parent", ["c"]),
        ("simple_simon_move_sequence_to_true_parent_with_some_cards_above", ["d"]),
        ("simple_simon_move_sequence_with_some_cards_above_to_true_parent", ["e"]),
        ("simple_simon_move_sequence_with_junk_seq_above_to_true_parent_with_some_cards_above", ["f"]),
        ("simple_simon_move_whole_stack_sequence_to_false_parent_with_some_cards_above", ["g"]),
        ("simple_simon_move_sequence_to_parent_on_the_same_stack", ["h"]),
        ("simple_simon_move_sequence_to_false_parent", ["i"]),
        ("move_fc_to_empty_and_put_on_top", ["j"]),
    ]
    declared: dict[str, int] = {}
    aliases: dict[str, str] = {}
    for i, (fn, als) in enumerate(move_funcs):
        declared[fn] = i
        for a in als:
            aliases[a] = fn

    def wrap(fn: str) -> str:
        s = f"fc_solve_sfs_{fn}"
        if "simple_simon" in fn:
            return f"WRAP_SIMPSIM({s})"
        if "freecell" in fn or "_fc_" in fn:
            return f"WRAP_ZEROFC({s})"
        return s

    write(out / "move_funcs_maps.h", f"""// Generated by gen_headers.py (shim for gen-move-funcs.pl)
#pragma once
#include <stdint.h>
#define FCS_MOVE_FUNCS_NUM {len(move_funcs)}
#define FCS_MOVE_FUNCS_ALIASES_NUM {len(aliases)}
typedef uint8_t fcs_move_func_aliases_mapping;
extern fc_solve_solve_for_state_move_func fc_solve_sfs_move_funcs[FCS_MOVE_FUNCS_NUM];
extern fcs_move_func_aliases_mapping fc_solve_sfs_move_funcs_aliases[256];
""")

    mf_str = ",\n".join(f"    {wrap(fn)}" for fn, _ in move_funcs)
    al_str = ",".join(str(declared[aliases[chr(i)]]) if chr(i) in aliases else "0" for i in range(256))
    write(out / "move_funcs_maps.c", f"""// Generated by gen_headers.py (shim for gen-move-funcs.pl)
#include "freecell.h"
#include "simpsim.h"

#ifdef FCS_DISABLE_SIMPLE_SIMON
#define WRAP_SIMPSIM(f) fc_solve_sfs_move_top_stack_cards_to_founds
#else
#define WRAP_SIMPSIM(f) f
#endif

#if MAX_NUM_FREECELLS > 0
#define WRAP_ZEROFC(f) f
#else
#define WRAP_ZEROFC(f) fc_solve_sfs_null_move_func
#endif

fc_solve_solve_for_state_move_func fc_solve_sfs_move_funcs[FCS_MOVE_FUNCS_NUM] =
{{
{mf_str}
}};

fcs_move_func_aliases_mapping fc_solve_sfs_move_funcs_aliases[256] =
{{
{al_str}
}};
""")


def gen_shim_extras(out: Path) -> None:
    sub = out / "freecell-solver"
    sub.mkdir(parents=True, exist_ok=True)
    (sub / "config.h").write_text((out / "config.h").read_text(encoding="utf-8"), encoding="utf-8")
    (sub / "fcs_back_compat.h").write_text((out / "fcs_back_compat.h").read_text(encoding="utf-8"), encoding="utf-8")
    write(sub / "fcs_pats_xy_param.h", "#pragma once\n")
    write(out / "wrap_xxhash.h", """#pragma once
#include <stddef.h>
#include <stdint.h>
static inline uint64_t fcs_shim_fnv1a64(const void *data, size_t len) {
    const uint8_t *p = (const uint8_t *)data;
    uint64_t h = 14695981039346656037ULL;
    for (size_t i = 0; i < len; ++i) {
        h ^= (uint64_t)p[i];
        h *= 1099511628211ULL;
    }
    return h;
}
#define DO_XXH(ptr, len) fcs_shim_fnv1a64((ptr), (len))
""")


def main() -> int:
    out = Path(sys.argv[1]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    gen_config_h(out)
    gen_lookups(out)
    gen_move_funcs(out)
    gen_shim_extras(out)
    print(f"Generated headers & lookup tables in {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
