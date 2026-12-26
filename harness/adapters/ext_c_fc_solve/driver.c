/*
 * open-tas-bench C driver for shlomif/fc-solve (MIT, commit 26aaa1238851).
 * Links directly against unmodified libfreecell-solver C sources and calls
 * only the public freecell_solver_user_* API.
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>

#include "freecell-solver/fcs_user.h"
#include "freecell-solver/fcs_enums.h"

/* Exact Microsoft FreeCell LCG deal generator (matches pi_make_microsoft_freecell_board.c) */
static void generate_ms_deal(int32_t deal_num, char *out_buf, size_t out_size) {
    const char ranks[] = "A23456789TJQK";
    const char suits[] = "CDHS";
    int deck[52];
    for (int i = 0; i < 52; ++i) deck[i] = i;

    uint32_t state = (uint32_t)deal_num;
    int wLeft = 52;
    int dealt[8][8];
    int col_len[8] = {0};

    for (int i = 0; i < 52; ++i) {
        state = state * 214013U + 2531011U;
        uint32_t r = (state >> 16) & 0x7FFFU;
        int j = (int)(r % (uint32_t)wLeft);
        int col = i % 8;
        dealt[col][col_len[col]++] = deck[j];
        deck[j] = deck[--wLeft];
    }

    size_t pos = 0;
    for (int col = 0; col < 8; ++col) {
        for (int k = 0; k < col_len[col]; ++k) {
            int card = dealt[col][k];
            char rk = ranks[card / 4];
            char st = suits[card % 4];
            if (k > 0 && pos + 1 < out_size) out_buf[pos++] = ' ';
            if (pos + 2 < out_size) {
                out_buf[pos++] = rk;
                out_buf[pos++] = st;
            }
        }
        if (pos + 1 < out_size) out_buf[pos++] = '\n';
    }
    out_buf[pos] = '\0';
}

static void json_escape(const char *s, FILE *fp) {
    fputc('"', fp);
    for (; *s; ++s) {
        unsigned char c = (unsigned char)*s;
        if (c == '"') fputs("\\\"", fp);
        else if (c == '\\') fputs("\\\\", fp);
        else if (c == '\n') fputs("\\n", fp);
        else if (c == '\r') fputs("\\r", fp);
        else if (c == '\t') fputs("\\t", fp);
        else if (c < 0x20) fprintf(fp, "\\u%04x", c);
        else fputc(c, fp);
    }
    fputc('"', fp);
}

static int parse_foundations_cleared(const char *state_str) {
    /* Look for "Foundations: H-X C-Y D-Z S-W" */
    const char *p = strstr(state_str, "Foundations:");
    if (!p) return 0;
    int total = 0;
    const char *end = strchr(p, '\n');
    if (!end) end = p + strlen(p);
    while (p < end) {
        if (*p == '-' && (p + 1) < end) {
            char c = p[1];
            if (c == 'A') total += 1;
            else if (c >= '2' && c <= '9') total += (c - '0');
            else if (c == 'T') total += 10;
            else if (c == 'J') total += 11;
            else if (c == 'Q') total += 12;
            else if (c == 'K') total += 13;
        }
        ++p;
    }
    return total;
}

int main(int argc, char **argv) {
    if (argc < 3) {
        fprintf(stderr, "Usage: %s <deal_num> <policy>\n", argv[0]);
        return 1;
    }
    int deal_num = atoi(argv[1]);
    const char *policy = argv[2];

    char board[1024];
    generate_ms_deal(deal_num, board, sizeof(board));

    void *inst = freecell_solver_user_alloc();
    if (!inst) {
        fprintf(stderr, "freecell_solver_user_alloc failed\n");
        return 2;
    }

    char *err = NULL;
    long iter_limit = 500;
    int method = FCS_METHOD_SOFT_DFS;
    int optimize = 0;
    const char *tests_order = "[01][23456789]";

    if (strcmp(policy, "baseline_dfs_cap500") == 0) {
        method = FCS_METHOD_SOFT_DFS;
        iter_limit = 500;
        optimize = 0;
        tests_order = "0123456789";
    } else if (strcmp(policy, "tas_astar_opt") == 0) {
        method = FCS_METHOD_A_STAR;
        iter_limit = 500000;
        optimize = 1;
        tests_order = "0123467589";
        /* Upstream Presets/presets/video-editing.sh A* weights */
        freecell_solver_user_set_a_star_weight(inst, 0, 300.0);
        freecell_solver_user_set_a_star_weight(inst, 1, 1500.0);
        freecell_solver_user_set_a_star_weight(inst, 2, 0.0);
        freecell_solver_user_set_a_star_weight(inst, 3, 2.0);
        freecell_solver_user_set_a_star_weight(inst, 4, 60000.0);
        freecell_solver_user_set_a_star_weight(inst, 5, 0.0);
    } else {
        fprintf(stderr, "Unknown policy: %s\n", policy);
        freecell_solver_user_free(inst);
        return 3;
    }

    freecell_solver_user_set_solving_method(inst, method);
    freecell_solver_user_limit_iterations_long(inst, iter_limit);
    freecell_solver_user_set_solution_optimization(inst, optimize);
    freecell_solver_user_set_tests_order(inst, tests_order, &err);
    if (err) {
        fprintf(stderr, "tests_order error: %s\n", err);
        free(err);
        freecell_solver_user_free(inst);
        return 4;
    }

    int ret = freecell_solver_user_solve_board(inst, board);
    long iters = (long)freecell_solver_user_get_num_times_long(inst);
    int states_in_col = freecell_solver_user_get_num_states_in_collection(inst);

    int solved = (ret == FCS_STATE_WAS_SOLVED) ? 1 : 0;
    const char *status = "unknown";
    if (ret == FCS_STATE_WAS_SOLVED) status = "solved";
    else if (ret == FCS_STATE_EXCEEDS_MAX_NUM_TIMES || ret == FCS_STATE_SUSPEND_PROCESS || ret == FCS_STATE_SOFT_SUSPEND_PROCESS) status = "budget_exceeded";
    else if (ret == FCS_STATE_IS_NOT_SOLVEABLE || ret == FCS_STATE_ORIGINAL_STATE_IS_NOT_SOLVEABLE) status = "unsolvable";
    else if (ret == FCS_STATE_EXCEEDS_MAX_DEPTH) status = "max_depth_exceeded";
    else if (ret == FCS_STATE_INVALID_STATE) status = "invalid_state";

    fputs("{\"deal\":", stdout);
    fprintf(stdout, "%d", deal_num);
    fputs(",\"policy\":", stdout);
    json_escape(policy, stdout);
    fputs(",\"solved\":", stdout);
    fputs(solved ? "true" : "false", stdout);
    fputs(",\"status\":", stdout);
    json_escape(status, stdout);
    fputs(",\"ret_code\":", stdout);
    fprintf(stdout, "%d", ret);
    fputs(",\"iterations\":", stdout);
    fprintf(stdout, "%ld", iters);
    fputs(",\"iter_limit\":", stdout);
    fprintf(stdout, "%ld", iter_limit);
    fputs(",\"states_in_collection\":", stdout);
    fprintf(stdout, "%d", states_in_col);
    fputs(",\"board\":", stdout);
    json_escape(board, stdout);

    int moves_count = 0;
    fputs(",\"actions\":[", stdout);
    int final_founds = 0;
    char state_buf[4096];
    state_buf[0] = '\0';

    if (solved) {
        fcs_move_t move;
        char move_str[128];
        int first = 1;
        /* Replay moves starting from initial state */
        freecell_solver_user_current_state_stringify(inst, state_buf, 1, 0, 0);
        final_founds = parse_foundations_cleared(state_buf);
        while (freecell_solver_user_get_next_move(inst, &move) == 0) {
            freecell_solver_user_stringify_move_w_state(
                inst, move_str, move, FC_SOLVE__STANDARD_NOTATION_NO
            );
            if (!first) fputc(',', stdout);
            first = 0;
            json_escape(move_str, stdout);
            moves_count++;
        }
        freecell_solver_user_current_state_stringify(inst, state_buf, 1, 0, 0);
        final_founds = parse_foundations_cleared(state_buf);
    } else {
        /* Copy initial board as deterministic final state snapshot */
        strncpy(state_buf, board, sizeof(state_buf) - 1);
        state_buf[sizeof(state_buf) - 1] = '\0';
        final_founds = 0;
    }

    fputs("],\"moves\":", stdout);
    fprintf(stdout, "%d", moves_count);
    fputs(",\"foundations_cleared\":", stdout);
    fprintf(stdout, "%d", final_founds);
    fputs(",\"final_state\":", stdout);
    json_escape(state_buf, stdout);
    fputs("}\n", stdout);

    freecell_solver_user_free(inst);
    return 0;
}
