/*
 * Open-TAS-Bench deterministic C driver for GamerZero9512/connect-bot (MIT).
 *
 * Includes unmodified upstream/connect-bot.c via compile-time shims for
 * scanf (non-interactive buffered input), srand/rand (deterministic LCG),
 * and main (renamed to upstream_main).
 *
 * Usage:
 *   connect_bot_driver <opening_csv_or_dash> <p1_depth> <opp_depth> <seed>
 */

#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdarg.h>

/* ---- Deterministic PRNG shim for init_zobrist() ---- */
static uint32_t g_rng_state = 1u;

static void shim_srand(unsigned int seed) {
    g_rng_state = seed ? (uint32_t)seed : 1u;
}

static int shim_rand(void) {
    g_rng_state = g_rng_state * 1103515245u + 12345u;
    return (int)((g_rng_state >> 16) & 0x7fffu);
}

/* ---- Non-interactive scanf shim ---- */
static int g_scanf_queue[128];
static int g_scanf_len = 0;
static int g_scanf_pos = 0;

static int shim_scanf(const char *fmt, ...) {
    if (strcmp(fmt, "%d") != 0 || g_scanf_pos >= g_scanf_len) {
        return EOF;
    }
    va_list ap;
    va_start(ap, fmt);
    int *out = va_arg(ap, int *);
    *out = g_scanf_queue[g_scanf_pos++];
    va_end(ap);
    return 1;
}

/* Redirect upstream symbols without editing upstream/connect-bot.c */
#define srand shim_srand
#define rand  shim_rand
#define scanf shim_scanf
#define main  upstream_main
#include "upstream/connect-bot.c"
#undef main
#undef scanf
#undef rand
#undef srand

static int parse_opening(const char *spec, int *cols, int max_cols) {
    if (!spec || strcmp(spec, "-") == 0 || spec[0] == '\0') {
        return 0;
    }
    int n = 0;
    const char *p = spec;
    while (*p && n < max_cols) {
        while (*p == ',' || *p == ' ') p++;
        if (!*p) break;
        int c = atoi(p);
        if (c < 1 || c > 7) return -1;
        cols[n++] = c - 1;
        while (*p && *p != ',') p++;
    }
    return n;
}

static int count_bits(uint64_t x) {
    int c = 0;
    while (x) {
        x &= (x - 1);
        c++;
    }
    return c;
}

static void print_board_rows_json(const Board *b) {
    printf("[");
    for (int y = 5; y >= 0; y--) {
        printf("\"");
        for (int x = 0; x < 7; x++) {
            int i = x + y * 7;
            if ((b->red >> i) & 1ULL) putchar('R');
            else if ((b->yellow >> i) & 1ULL) putchar('Y');
            else putchar('.');
        }
        printf("\"%s", (y > 0) ? "," : "");
    }
    printf("]");
}

int main(int argc, char *argv[]) {
    if (argc != 5) {
        fprintf(stderr, "usage: %s <opening_csv_or_dash> <p1_depth> <opp_depth> <seed>\n", argv[0]);
        return 2;
    }

    const char *opening_spec = argv[1];
    int p1_depth = atoi(argv[2]);
    int opp_depth = atoi(argv[3]);
    unsigned int seed = (unsigned int)strtoul(argv[4], NULL, 10);

    if (p1_depth < 1 || opp_depth < 1) {
        fprintf(stderr, "depths must be >= 1\n");
        return 2;
    }

    /* Seed deterministic Zobrist table */
    shim_srand(seed);
    init_zobrist();
    memset(tt, 0, sizeof(tt));

    Board board = {0};
    Turn turn = TURN_RED;
    int opening_cols[42];
    int opening_len = parse_opening(opening_spec, opening_cols, 42);
    if (opening_len < 0) {
        fprintf(stderr, "invalid opening spec: %s\n", opening_spec);
        return 2;
    }

    int actions[42];
    int action_count = 0;
    char game_code[43] = {0};
    int code_idx = 0;

    for (int i = 0; i < opening_len; i++) {
        Column col = (Column)opening_cols[i];
        if (!is_legal_move(&board, col)) {
            fprintf(stderr, "illegal opening move %d\n", col + 1);
            return 2;
        }
        do_move(&board, col, turn);
        actions[action_count++] = (int)col + 1;
        game_code[code_idx++] = (char)('1' + (int)col);
        turn = (turn == TURN_RED) ? TURN_YELLOW : TURN_RED;
    }

    int p1_turns = 0;
    int p2_turns = 0;
    int p1_eval_last = 0;
    const char *winner = "draw";
    const char *outcome = "draw";

    while (1) {
        WinState ws = check_won(&board);
        if (ws == WIN_RED) {
            winner = "red";
            outcome = "win";
            break;
        }
        if (ws == WIN_YELLOW) {
            winner = "yellow";
            outcome = "loss";
            break;
        }
        Moves legal;
        get_moves(&board, &legal);
        if (legal.count == 0) {
            winner = "draw";
            outcome = "draw";
            break;
        }

        /* Clear TT before every decision for strict history-independent determinism */
        memset(tt, 0, sizeof(tt));
        int depth = (turn == TURN_RED) ? p1_depth : opp_depth;
        Column chosen = get_best_move(board, turn, depth, 0);

        if (turn == TURN_RED) {
            p1_turns++;
            /* Record static evaluation after P1 move for diagnostics */
            Board tmp = board;
            do_move(&tmp, chosen, turn);
            p1_eval_last = -evaluate(&tmp, TURN_YELLOW);
        } else {
            p2_turns++;
        }

        do_move(&board, chosen, turn);
        actions[action_count++] = (int)chosen + 1;
        game_code[code_idx++] = (char)('1' + (int)chosen);
        turn = (turn == TURN_RED) ? TURN_YELLOW : TURN_RED;
    }

    int red_count = count_bits(board.red);
    int yellow_count = count_bits(board.yellow);
    uint64_t zhash = get_hash(&board, turn);

    printf("{\n");
    printf("  \"outcome\": \"%s\",\n", outcome);
    printf("  \"winner\": \"%s\",\n", winner);
    printf("  \"plies\": %d,\n", action_count);
    printf("  \"p1_turns\": %d,\n", p1_turns);
    printf("  \"p2_turns\": %d,\n", p2_turns);
    printf("  \"p1_eval_last\": %d,\n", p1_eval_last);
    printf("  \"game_code\": \"%s\",\n", game_code);
    printf("  \"actions\": [");
    for (int i = 0; i < action_count; i++) {
        printf("%d%s", actions[i], (i + 1 < action_count) ? "," : "");
    }
    printf("],\n");
    printf("  \"final_state\": {\n");
    printf("    \"red_count\": %d,\n", red_count);
    printf("    \"yellow_count\": %d,\n", yellow_count);
    printf("    \"red_bitboard\": \"%llu\",\n", (unsigned long long)board.red);
    printf("    \"yellow_bitboard\": \"%llu\",\n", (unsigned long long)board.yellow);
    printf("    \"zobrist_hash\": \"%llu\",\n", (unsigned long long)zhash);
    printf("    \"turn_to_move\": \"%s\",\n", (turn == TURN_RED) ? "red" : "yellow");
    printf("    \"rows\": ");
    print_board_rows_json(&board);
    printf("\n  }\n");
    printf("}\n");

    return 0;
}
