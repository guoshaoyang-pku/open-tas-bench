/*
 * Headless unity-build driver shim for TheTrustedComputer/Four-The-Win
 * (commit cf11cba968a3, MIT).
 *
 * Includes upstream C sources directly without modifying upstream files.
 * Fixes GCC sequence-point order in ConnectFour_normal_undrop via a local
 * macro override before including alphabeta.c so the upstream bitboard
 * negamax solver runs accurately on Linux/GCC 11.4.0.
 */

#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <stdbool.h>
#include <string.h>
#include <time.h>
#include <float.h>
#include <math.h>
#include <limits.h>
#include <assert.h>
#include <wchar.h>
#include <errno.h>
#include <pthread.h>

#ifdef __unix__
#include <sys/resource.h>
#include <sys/sysinfo.h>
#include <unistd.h>
#include <signal.h>
#endif

/* Unity build includes matching upstream main.c */
#include "mt19937-64.h"
#include "largeboard.c"
#include "connectfour.c"
#include "transpositiontable.c"
#include "result.c"

/*
 * Upstream connectfour.c line 527 has an unsequenced modification/read on
 * cf->plyNumber inside ConnectFour_normal_undrop(). Under GCC 11.4.0 it
 * indexes cf->board[old_ply & 1u] instead of cf->board[(old_ply - 1) & 1u].
 * Define a strictly sequenced wrapper before alphabeta.c without editing
 * any upstream source file.
 */
static inline void ftw_safe_normal_undrop(ConnectFour *cf) {
    unsigned idx = --cf->plyNumber;
    cf->board[idx & 1u] ^= (Position)1ull << --cf->height[cf->moves[idx]];
}
#define ConnectFour_normal_undrop ftw_safe_normal_undrop

#include "alphabeta.c"
#include "book.c"

typedef struct OpeningSpec {
    const char *id;
    const char *desc;
    const char *seq; /* 1-indexed columns '1'..'7' */
} OpeningSpec;

static const OpeningSpec OPENINGS[] = {
    {"pos01_center_stack_draw",  "Balanced center stack midgame",       "4433554226635174"},
    {"pos02_center_stack_win",   "Center tactical tension midgame",     "4433554226613547"},
    {"pos03_right_wing_defense", "Right-wing pressure defense",         "4455664356473524"},
    {"pos04_diag_weave_a",       "Diagonal weave opening A",            "433454253264"},
    {"pos05_diag_weave_b",       "Diagonal weave opening B",            "455434635624"},
    {"pos06_flat_midgame",       "Flat broad-board midgame",            "123456723456"},
    {"pos07_low_tactic",         "Low-row tactical setup",              "3445253642"},
    {"pos08_endgame_fork",       "Sharper double-threat setup",         "4435435624355426"},
};
static const size_t NUM_OPENINGS = sizeof(OPENINGS) / sizeof(OPENINGS[0]);

static const int TT_PRIME_SIZE = 1048573; /* prime < 2^20, fast deterministic reset */

static int is_col_legal(const ConnectFour *cf, int col) {
    Position dropper = (Position)1ull << cf->height[col];
    return !(dropper & TOP);
}

static int is_immediate_win(ConnectFour *cf, int col) {
    unsigned turn = cf->plyNumber & 1u;
    if (!ConnectFour_normal_drop(cf, col)) {
        return 0;
    }
    int won = (ConnectFour_connection(cf->board[turn]) != 0);
    ConnectFour_normal_undrop(cf);
    return won;
}

static int opp_has_immediate_win_after(ConnectFour *cf, int col) {
    if (!ConnectFour_normal_drop(cf, col)) {
        return 1;
    }
    unsigned opp = cf->plyNumber & 1u;
    int opp_win = 0;
    for (unsigned c = 0; c < COLUMNS; ++c) {
        if (ConnectFour_normal_drop(cf, (int)c)) {
            if (ConnectFour_connection(cf->board[opp]) != 0) {
                opp_win = 1;
            }
            ConnectFour_normal_undrop(cf);
            if (opp_win) break;
        }
    }
    ConnectFour_normal_undrop(cf);
    return opp_win;
}

/* Fixed deterministic opponent: immediate win, else block immediate threat, else safe center-out */
static int pick_opp_tactical_1ply(ConnectFour *cf, unsigned long long *nodes_out) {
    unsigned long long local_nodes = 0;
    int best_col = -1;

    /* 1. Immediate win */
    for (unsigned i = 0; i < COLUMNS; ++i) {
        int c = moveOrder[i];
        local_nodes++;
        if (is_immediate_win(cf, c)) {
            *nodes_out = local_nodes;
            return c;
        }
    }

    /* 2. Block opponent's immediate win */
    for (unsigned i = 0; i < COLUMNS; ++i) {
        int c = moveOrder[i];
        local_nodes++;
        if (!is_col_legal(cf, c)) continue;
        unsigned opp = (cf->plyNumber + 1u) & 1u;
        Position bit = ((Position)1ull << cf->height[c]) & ALL;
        if (ConnectFour_connection(cf->board[opp] | bit) != 0) {
            *nodes_out = local_nodes;
            return c;
        }
    }

    /* 3. Avoid moves that hand opponent an immediate win, prefer center-out */
    for (unsigned i = 0; i < COLUMNS; ++i) {
        int c = moveOrder[i];
        local_nodes++;
        if (!is_col_legal(cf, c)) continue;
        if (!opp_has_immediate_win_after(cf, c)) {
            best_col = c;
            break;
        }
    }

    /* 4. Fallback: first legal move in center-out order */
    if (best_col < 0) {
        for (unsigned i = 0; i < COLUMNS; ++i) {
            int c = moveOrder[i];
            if (is_col_legal(cf, c)) {
                best_col = c;
                break;
            }
        }
    }

    *nodes_out = local_nodes;
    return best_col;
}

/* Shallow depth-1 baseline using upstream AlphaBeta_negamax_normal(depth=1), left-to-right tiebreak */
static int pick_baseline_depth1(ConnectFour *cf, unsigned long long *nodes_out, int *score_out) {
    unsigned long long total_nodes = 0;
    int best_col = -1;
    int best_score = -100000;

    for (unsigned c = 0; c < COLUMNS; ++c) {
        if (!is_col_legal(cf, (int)c)) continue;
        if (is_immediate_win(cf, (int)c)) {
            total_nodes++;
            *nodes_out = total_nodes;
            *score_out = 100;
            return (int)c;
        }
        if (!ConnectFour_normal_drop(cf, (int)c)) continue;
        TranspositionTable_reset(&table);
        nodes = 0;
        int val = -AlphaBeta_negamax_normal(cf, 1, -PLAYER_WIN, PLAYER_WIN);
        total_nodes += nodes;
        ConnectFour_normal_undrop(cf);
        if (val > best_score) {
            best_score = val;
            best_col = (int)c;
        }
    }

    *nodes_out = total_nodes;
    *score_out = best_score;
    return best_col;
}

/* Deeper alpha-beta search solver using upstream AlphaBeta_negamax_normal with iterative depths */
static int pick_tas_solver(ConnectFour *cf, unsigned long long *nodes_out, int *score_out) {
    static const int DEPTHS[] = {1, 3, 5, 7, 9};
    static const size_t NUM_DEPTHS = sizeof(DEPTHS) / sizeof(DEPTHS[0]);

    unsigned long long total_nodes = 0;
    int best_col = -1;
    int best_score = -100000;

    /* Immediate win check */
    for (unsigned i = 0; i < COLUMNS; ++i) {
        int c = moveOrder[i];
        total_nodes++;
        if (is_immediate_win(cf, c)) {
            *nodes_out = total_nodes;
            *score_out = 100;
            return c;
        }
    }

    int rem = (int)MOVESIZE - (int)cf->plyNumber;
    int col_score[16];
    bool col_legal[16];
    for (unsigned i = 0; i < COLUMNS; ++i) {
        int c = moveOrder[i];
        col_score[c] = 0;
        col_legal[c] = is_col_legal(cf, c);
    }

    for (size_t di = 0; di < NUM_DEPTHS; ++di) {
        int d = DEPTHS[di];
        if (d > rem - 1) d = rem - 1;
        if (d < 1) d = 1;

        for (unsigned i = 0; i < COLUMNS; ++i) {
            int c = moveOrder[i];
            if (!col_legal[c] || col_score[c] != 0) continue;

            if (!ConnectFour_normal_drop(cf, c)) continue;
            TranspositionTable_reset(&table);
            nodes = 0;
            int val = -AlphaBeta_negamax_normal(cf, d, -PLAYER_WIN, PLAYER_WIN);
            total_nodes += nodes;
            ConnectFour_normal_undrop(cf);

            if (val > 0) {
                col_score[c] = 50 - (int)di;
            } else if (val < 0) {
                col_score[c] = -50 + (int)di;
            }
        }
        if (d >= rem - 1) break;
    }

    for (unsigned i = 0; i < COLUMNS; ++i) {
        int c = moveOrder[i];
        if (!col_legal[c]) continue;
        if (col_score[c] > best_score) {
            best_score = col_score[c];
            best_col = c;
        }
    }

    *nodes_out = total_nodes;
    *score_out = best_score;
    return best_col;
}

static void format_board(const ConnectFour *cf, char *out, size_t out_sz) {
    size_t pos = 0;
    for (int r = (int)ROWS - 1; r >= 0; --r) {
        for (unsigned c = 0; c < COLUMNS; ++c) {
            unsigned bit_idx = c * ROWS_P1 + (unsigned)r;
            Position mask = (Position)1ull << bit_idx;
            char ch = '.';
            if (cf->board[0] & mask) ch = 'X';
            else if (cf->board[1] & mask) ch = 'O';
            if (pos + 1 < out_sz) out[pos++] = ch;
        }
        if (r > 0 && pos + 1 < out_sz) out[pos++] = '/';
    }
    if (pos < out_sz) out[pos] = '\0';
}

int main(int argc, char **argv) {
    if (argc != 3) {
        fprintf(stderr, "Usage: %s <pos_id> <baseline|tas_solver>\n", argv[0]);
        return 2;
    }

    const char *pos_id = argv[1];
    const char *agent_policy = argv[2];
    const OpeningSpec *spec = NULL;
    for (size_t i = 0; i < NUM_OPENINGS; ++i) {
        if (strcmp(OPENINGS[i].id, pos_id) == 0) {
            spec = &OPENINGS[i];
            break;
        }
    }
    if (!spec) {
        fprintf(stderr, "Unknown pos_id: %s\n", pos_id);
        return 2;
    }
    bool is_tas = (strcmp(agent_policy, "tas_solver") == 0);
    bool is_base = (strcmp(agent_policy, "baseline") == 0);
    if (!is_tas && !is_base) {
        fprintf(stderr, "Unknown policy: %s\n", agent_policy);
        return 2;
    }

    ConnectFour_setSizeAndVariant(7, 6, NORMAL_VARIANT);
    ConnectFour_setupBitmaps();
    moveOrder = (int *)malloc(sizeof(int) * COLUMNS);
    AlphaBeta_getColumnMoveOrder();
    if (!TranspositionTable_initialize(&table, TT_PRIME_SIZE)) {
        fprintf(stderr, "Failed to initialize transposition table\n");
        return 1;
    }

    ConnectFour cf;
    ConnectFour_initialize(&cf);
    ConnectFour_reset(&cf, true);

    size_t opening_plies = strlen(spec->seq);
    for (size_t i = 0; i < opening_plies; ++i) {
        int col = spec->seq[i] - '1';
        if (col < 0 || col >= (int)COLUMNS || !ConnectFour_normal_drop(&cf, col)) {
            fprintf(stderr, "Illegal opening move %c at index %zu in %s\n", spec->seq[i], i, pos_id);
            return 1;
        }
        unsigned just_moved = (cf.plyNumber - 1u) & 1u;
        if (ConnectFour_connection(cf.board[just_moved]) != 0) {
            fprintf(stderr, "Opening %s terminated early at ply %zu\n", pos_id, i + 1);
            return 1;
        }
    }

    int actions[64];
    int move_players[64];
    int move_scores[64];
    unsigned long long move_nodes[64];
    int n_moves = 0;
    int winner = 0;
    unsigned long long total_nodes_agent = 0;
    unsigned long long total_nodes_opp = 0;

    while (cf.plyNumber < MOVESIZE) {
        unsigned turn = cf.plyNumber & 1u;
        int col = -1;
        int score = 0;
        unsigned long long mnodes = 0;

        if (turn == 0) {
            if (is_tas) {
                col = pick_tas_solver(&cf, &mnodes, &score);
            } else {
                col = pick_baseline_depth1(&cf, &mnodes, &score);
            }
            total_nodes_agent += mnodes;
        } else {
            col = pick_opp_tactical_1ply(&cf, &mnodes);
            total_nodes_opp += mnodes;
        }

        if (col < 0 || !ConnectFour_normal_drop(&cf, col)) {
            fprintf(stderr, "Illegal move col=%d at ply=%u\n", col, cf.plyNumber);
            return 1;
        }

        actions[n_moves] = col + 1;
        move_players[n_moves] = (turn == 0) ? 1 : 2;
        move_scores[n_moves] = score;
        move_nodes[n_moves] = mnodes;
        n_moves++;

        if (ConnectFour_connection(cf.board[turn]) != 0) {
            winner = (turn == 0) ? 1 : 2;
            break;
        }
    }

    const char *outcome = (winner == 1) ? "win" : (winner == 2 ? "loss" : "draw");
    int final_score = (winner == 1) ? 100 : (winner == 2 ? -100 : 0);
    bool solved = (winner == 1);
    char board_str[128];
    format_board(&cf, board_str, sizeof(board_str));

    printf("{");
    printf("\"pos_id\":\"%s\",", spec->id);
    printf("\"pos_desc\":\"%s\",", spec->desc);
    printf("\"opening_seq\":\"%s\",", spec->seq);
    printf("\"opening_plies\":%zu,", opening_plies);
    printf("\"board_width\":%u,", COLUMNS);
    printf("\"board_height\":%u,", ROWS);
    printf("\"agent_policy\":\"%s\",", agent_policy);
    printf("\"winner\":%d,", winner);
    printf("\"outcome\":\"%s\",", outcome);
    printf("\"final_score\":%d,", final_score);
    printf("\"solved\":%s,", solved ? "true" : "false");
    printf("\"frames_or_moves\":%d,", n_moves);
    printf("\"total_nodes_agent\":%llu,", total_nodes_agent);
    printf("\"total_nodes_opp\":%llu,", total_nodes_opp);
    printf("\"final_board\":\"%s\",", board_str);

    printf("\"actions\":[");
    for (int i = 0; i < n_moves; ++i) printf("%s%d", i ? "," : "", actions[i]);
    printf("],");

    printf("\"move_players\":[");
    for (int i = 0; i < n_moves; ++i) printf("%s%d", i ? "," : "", move_players[i]);
    printf("],");

    printf("\"move_scores\":[");
    for (int i = 0; i < n_moves; ++i) printf("%s%d", i ? "," : "", move_scores[i]);
    printf("],");

    printf("\"move_nodes\":[");
    for (int i = 0; i < n_moves; ++i) printf("%s%llu", i ? "," : "", move_nodes[i]);
    printf("]");

    printf("}\n");

    ConnectFour_destroy(&cf);
    TranspositionTable_destroy(&table);
    free(moveOrder);
    return 0;
}
