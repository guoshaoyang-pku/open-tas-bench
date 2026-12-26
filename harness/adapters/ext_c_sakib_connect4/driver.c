/*
 * Headless unity-build driver shim for Sakib62/Connect-Four
 * (commit 2e5b8ac4410b, MIT).
 *
 * Includes upstream Connect4.c directly without modifying upstream files.
 * Neutralizes main() and system("cls") via preprocessor macros so upstream
 * board state and check() terminal evaluation compile cleanly on Linux/GCC 11.4.0.
 */

#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <stdbool.h>
#include <string.h>

#define main upstream_connect4_main
#define system(cmd) (0)
#include "Connect4.c"
#undef system
#undef main

#define ROWS 6
#define COLS 7
#define INF_SCORE 1000000
#define WIN_SCORE 100000
#define TAS_DEPTH 7

static const int CENTER_ORDER[COLS] = {3, 2, 4, 1, 5, 0, 6};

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

static inline int is_col_legal(const char b[ROWS][COLS], int col) {
    return (col >= 0 && col < COLS && b[0][col] == ' ');
}

static int drop_piece(char b[ROWS][COLS], int col, char sym) {
    if (!is_col_legal(b, col)) return -1;
    int r = ROWS - 1;
    while (r >= 0 && b[r][col] != ' ') r--;
    if (r < 0) return -1;
    b[r][col] = sym;
    return r;
}

static inline void undo_piece(char b[ROWS][COLS], int row, int col) {
    b[row][col] = ' ';
}

static int is_immediate_win(char b[ROWS][COLS], int col, char sym) {
    int r = drop_piece(b, col, sym);
    if (r < 0) return 0;
    int st = check(b);
    undo_piece(b, r, col);
    return (st == 1);
}

static int opp_has_immediate_win_after(char b[ROWS][COLS], int col, char me, char opp) {
    int r = drop_piece(b, col, me);
    if (r < 0) return 1;
    int opp_win = 0;
    for (int c = 0; c < COLS; ++c) {
        if (is_immediate_win(b, c, opp)) {
            opp_win = 1;
            break;
        }
    }
    undo_piece(b, r, col);
    return opp_win;
}

/* Fixed deterministic opponent: immediate win, else block, else safe center-out */
static int pick_opp_tactical_1ply(char b[ROWS][COLS], char me, char opp, unsigned long long *nodes_out) {
    unsigned long long local_nodes = 0;
    int best_col = -1;

    for (int i = 0; i < COLS; ++i) {
        int c = CENTER_ORDER[i];
        local_nodes++;
        if (is_immediate_win(b, c, me)) {
            *nodes_out = local_nodes;
            return c;
        }
    }
    for (int i = 0; i < COLS; ++i) {
        int c = CENTER_ORDER[i];
        local_nodes++;
        if (is_immediate_win(b, c, opp)) {
            *nodes_out = local_nodes;
            return c;
        }
    }
    for (int i = 0; i < COLS; ++i) {
        int c = CENTER_ORDER[i];
        local_nodes++;
        if (!is_col_legal(b, c)) continue;
        if (!opp_has_immediate_win_after(b, c, me, opp)) {
            best_col = c;
            break;
        }
    }
    if (best_col < 0) {
        for (int i = 0; i < COLS; ++i) {
            int c = CENTER_ORDER[i];
            if (is_col_legal(b, c)) {
                best_col = c;
                break;
            }
        }
    }
    *nodes_out = local_nodes;
    return best_col;
}

/* Shallow depth-1 baseline: immediate win, else avoid immediate opp win, left-to-right tiebreak */
static int pick_baseline_depth1(char b[ROWS][COLS], char me, char opp, unsigned long long *nodes_out, int *score_out) {
    unsigned long long total_nodes = 0;
    int best_col = -1;
    int best_score = -INF_SCORE;

    for (int c = 0; c < COLS; ++c) {
        if (!is_col_legal(b, c)) continue;
        total_nodes++;
        if (is_immediate_win(b, c, me)) {
            *nodes_out = total_nodes;
            *score_out = 100;
            return c;
        }
        int r = drop_piece(b, c, me);
        int st = check(b);
        int val = 0;
        if (st == 1) {
            val = 100;
        } else if (st == 2) {
            val = 0;
        } else {
            int opp_win = 0;
            for (int oc = 0; oc < COLS; ++oc) {
                if (!is_col_legal(b, oc)) continue;
                total_nodes++;
                if (is_immediate_win(b, oc, opp)) {
                    opp_win = 1;
                    break;
                }
            }
            val = opp_win ? -100 : 0;
        }
        undo_piece(b, r, c);

        if (val > best_score) {
            best_score = val;
            best_col = c;
        }
    }

    *nodes_out = total_nodes;
    *score_out = best_score;
    return best_col;
}

/* Deterministic 4-cell window heuristic from `me`'s perspective */
static int eval_window(char w0, char w1, char w2, char w3, char me, char opp) {
    int mc = 0, oc = 0, ec = 0;
    char w[4] = {w0, w1, w2, w3};
    for (int k = 0; k < 4; ++k) {
        if (w[k] == me) mc++;
        else if (w[k] == opp) oc++;
        else ec++;
    }
    if (mc == 4) return 10000;
    if (oc == 4) return -10000;
    if (mc == 3 && ec == 1) return 50;
    if (mc == 2 && ec == 2) return 10;
    if (oc == 3 && ec == 1) return -80;
    if (oc == 2 && ec == 2) return -12;
    return 0;
}

static int eval_board(const char b[ROWS][COLS], char me, char opp) {
    int score = 0;
    for (int r = 0; r < ROWS; ++r) {
        if (b[r][3] == me) score += 6;
        else if (b[r][3] == opp) score -= 6;
        if (b[r][2] == me) score += 2;
        else if (b[r][2] == opp) score -= 2;
        if (b[r][4] == me) score += 2;
        else if (b[r][4] == opp) score -= 2;
    }
    /* Horizontal */
    for (int r = 0; r < ROWS; ++r)
        for (int c = 0; c < COLS - 3; ++c)
            score += eval_window(b[r][c], b[r][c+1], b[r][c+2], b[r][c+3], me, opp);
    /* Vertical */
    for (int c = 0; c < COLS; ++c)
        for (int r = 0; r < ROWS - 3; ++r)
            score += eval_window(b[r][c], b[r+1][c], b[r+2][c], b[r+3][c], me, opp);
    /* Diagonal down-right */
    for (int r = 0; r < ROWS - 3; ++r)
        for (int c = 0; c < COLS - 3; ++c)
            score += eval_window(b[r][c], b[r+1][c+1], b[r+2][c+2], b[r+3][c+3], me, opp);
    /* Diagonal down-left */
    for (int r = 0; r < ROWS - 3; ++r)
        for (int c = 3; c < COLS; ++c)
            score += eval_window(b[r][c], b[r+1][c-1], b[r+2][c-2], b[r+3][c-3], me, opp);
    return score;
}

static int negamax_ab(char b[ROWS][COLS], int depth, int alpha, int beta,
                      char to_move, char other, int ply_from_root,
                      unsigned long long *nodes) {
    (*nodes)++;
    if (depth == 0) {
        return eval_board(b, to_move, other);
    }

    int best = -INF_SCORE;
    for (int i = 0; i < COLS; ++i) {
        int c = CENTER_ORDER[i];
        if (!is_col_legal(b, c)) continue;
        int r = drop_piece(b, c, to_move);
        int st = check(b);
        int val;
        if (st == 1) {
            val = WIN_SCORE - ply_from_root;
        } else if (st == 2) {
            val = 0;
        } else {
            val = -negamax_ab(b, depth - 1, -beta, -alpha, other, to_move, ply_from_root + 1, nodes);
        }
        undo_piece(b, r, c);

        if (val > best) best = val;
        if (val > alpha) alpha = val;
        if (alpha >= beta) break;
    }
    return best;
}

static int pick_tas_solver(char b[ROWS][COLS], char me, char opp, unsigned long long *nodes_out, int *score_out) {
    unsigned long long total_nodes = 0;
    int best_col = -1;
    int best_score = -INF_SCORE;

    for (int i = 0; i < COLS; ++i) {
        int c = CENTER_ORDER[i];
        total_nodes++;
        if (is_immediate_win(b, c, me)) {
            *nodes_out = total_nodes;
            *score_out = WIN_SCORE;
            return c;
        }
    }

    int alpha = -INF_SCORE;
    int beta = INF_SCORE;
    for (int i = 0; i < COLS; ++i) {
        int c = CENTER_ORDER[i];
        if (!is_col_legal(b, c)) continue;
        int r = drop_piece(b, c, me);
        int st = check(b);
        int val;
        if (st == 1) {
            val = WIN_SCORE;
        } else if (st == 2) {
            val = 0;
        } else {
            val = -negamax_ab(b, TAS_DEPTH - 1, -beta, -alpha, opp, me, 1, &total_nodes);
        }
        undo_piece(b, r, c);

        if (val > best_score) {
            best_score = val;
            best_col = c;
        }
        if (val > alpha) {
            alpha = val;
        }
    }

    *nodes_out = total_nodes;
    *score_out = best_score;
    return best_col;
}

static void format_board(const char b[ROWS][COLS], char *out, size_t out_sz) {
    size_t pos = 0;
    for (int r = 0; r < ROWS; ++r) {
        for (int c = 0; c < COLS; ++c) {
            char ch = (b[r][c] == ' ') ? '.' : b[r][c];
            if (pos + 1 < out_sz) out[pos++] = ch;
        }
        if (r + 1 < ROWS && pos + 1 < out_sz) out[pos++] = '/';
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

    /* Silence upstream init_board() printf */
    for (int r = 0; r < ROWS; ++r)
        for (int c = 0; c < COLS; ++c)
            board[r][c] = ' ';

    int ply = 0;
    size_t opening_plies = strlen(spec->seq);
    for (size_t i = 0; i < opening_plies; ++i) {
        int col = spec->seq[i] - '1';
        char sym = (ply % 2 == 0) ? 'O' : 'X';
        if (drop_piece(board, col, sym) < 0) {
            fprintf(stderr, "Illegal opening move %c at index %zu in %s\n", spec->seq[i], i, pos_id);
            return 1;
        }
        ply++;
        if (check(board) != 0) {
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

    while (ply < ROWS * COLS) {
        int turn = ply % 2; /* 0 = player 1 ('O', agent), 1 = player 2 ('X', opp) */
        char me = (turn == 0) ? 'O' : 'X';
        char opp = (turn == 0) ? 'X' : 'O';
        int col = -1;
        int score = 0;
        unsigned long long mnodes = 0;

        if (turn == 0) {
            if (is_tas) {
                col = pick_tas_solver(board, me, opp, &mnodes, &score);
            } else {
                col = pick_baseline_depth1(board, me, opp, &mnodes, &score);
            }
            total_nodes_agent += mnodes;
        } else {
            col = pick_opp_tactical_1ply(board, me, opp, &mnodes);
            total_nodes_opp += mnodes;
        }

        if (col < 0 || drop_piece(board, col, me) < 0) {
            fprintf(stderr, "Illegal move col=%d at ply=%d\n", col, ply);
            return 1;
        }

        actions[n_moves] = col + 1;
        move_players[n_moves] = (turn == 0) ? 1 : 2;
        move_scores[n_moves] = score;
        move_nodes[n_moves] = mnodes;
        n_moves++;
        ply++;

        int st = check(board);
        if (st == 1) {
            winner = (turn == 0) ? 1 : 2;
            break;
        } else if (st == 2) {
            winner = 0;
            break;
        }
    }

    const char *outcome = (winner == 1) ? "win" : (winner == 2 ? "loss" : "draw");
    int final_score = (winner == 1) ? 100 : (winner == 2 ? -100 : 0);
    bool solved = (winner == 1);
    char board_str[128];
    format_board(board, board_str, sizeof(board_str));

    printf("{");
    printf("\"pos_id\":\"%s\",", spec->id);
    printf("\"pos_desc\":\"%s\",", spec->desc);
    printf("\"opening_seq\":\"%s\",", spec->seq);
    printf("\"opening_plies\":%zu,", opening_plies);
    printf("\"board_width\":%d,", COLS);
    printf("\"board_height\":%d,", ROWS);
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
    return 0;
}
