/*
 * Headless deterministic TAS driver for mevdschee/2048.c
 *
 * Includes upstream 2048.c verbatim (renaming main/addRandom via preprocessor)
 * and injects a deterministic SplitMix64 spawn PRNG preserving upstream spawn
 * coordinates (x=0..3, y=0..3) and 90%/10% (2/4) tile distribution.
 */

#define _XOPEN_SOURCE 500
#define main upstream_2048_main
#define addRandom upstream_addRandom
#include "2048.c"
#undef main
#undef addRandom

#include <inttypes.h>

/* ------------------------------------------------------------------ */
/* Deterministic SplitMix64 PRNG (platform-independent)               */
/* ------------------------------------------------------------------ */
typedef struct {
    uint64_t state;
} DetRng;

static uint64_t det_rng_next(DetRng *rng) {
    uint64_t z = (rng->state += UINT64_C(0x9e3779b97f4a7c15));
    z = (z ^ (z >> 30)) * UINT64_C(0xbf58476d1ce4e5b9);
    z = (z ^ (z >> 27)) * UINT64_C(0x94d049bb133111eb);
    return z ^ (z >> 31);
}

static void det_add_random(uint8_t board[SIZE][SIZE], DetRng *rng) {
    uint8_t list[SIZE * SIZE][2];
    uint8_t len = 0;
    for (uint8_t x = 0; x < SIZE; x++) {
        for (uint8_t y = 0; y < SIZE; y++) {
            if (board[x][y] == 0) {
                list[len][0] = x;
                list[len][1] = y;
                len++;
            }
        }
    }
    if (len > 0) {
        uint8_t r = (uint8_t)(det_rng_next(rng) % len);
        uint8_t x = list[r][0];
        uint8_t y = list[r][1];
        uint8_t n = (uint8_t)((det_rng_next(rng) % 10) / 9 + 1);
        board[x][y] = n;
    }
}

static void det_init_board(uint8_t board[SIZE][SIZE], uint64_t seed, DetRng *rng) {
    rng->state = seed ^ UINT64_C(0x517cc1b727220a95);
    for (uint8_t x = 0; x < SIZE; x++) {
        for (uint8_t y = 0; y < SIZE; y++) {
            board[x][y] = 0;
        }
    }
    det_add_random(board, rng);
    det_add_random(board, rng);
}

/* ------------------------------------------------------------------ */
/* Board helpers                                                      */
/* ------------------------------------------------------------------ */
static void copy_board(uint8_t dst[SIZE][SIZE], const uint8_t src[SIZE][SIZE]) {
    memcpy(dst, src, SIZE * SIZE);
}

static bool apply_move(uint8_t board[SIZE][SIZE], uint32_t *score, int dir) {
    switch (dir) {
        case 0: return moveUp(board, score);
        case 1: return moveLeft(board, score);
        case 2: return moveRight(board, score);
        case 3: return moveDown(board, score);
        default: return false;
    }
}

static char dir_char(int dir) {
    static const char map[4] = {'U', 'L', 'R', 'D'};
    return map[dir & 3];
}

static uint32_t max_tile_value(const uint8_t board[SIZE][SIZE]) {
    uint8_t m = 0;
    for (uint8_t x = 0; x < SIZE; x++) {
        for (uint8_t y = 0; y < SIZE; y++) {
            if (board[x][y] > m) m = board[x][y];
        }
    }
    return m ? (1u << m) : 0u;
}

static uint8_t max_tile_exp(const uint8_t board[SIZE][SIZE]) {
    uint8_t m = 0;
    for (uint8_t x = 0; x < SIZE; x++) {
        for (uint8_t y = 0; y < SIZE; y++) {
            if (board[x][y] > m) m = board[x][y];
        }
    }
    return m;
}

/* ------------------------------------------------------------------ */
/* Pure-integer heuristic for Expectimax (top-left snake + mono)      */
/* ------------------------------------------------------------------ */
static uint64_t g_nodes_expanded = 0;

/* Snake weight matrix indexed by [x][y], anchored at (0,0) top-left. */
static const int64_t SNAKE_W[SIZE][SIZE] = {
    { 32768, 16384,  8192,  4096 },
    {   256,   512,  1024,  2048 },
    {   128,    64,    32,    16 },
    {     1,     2,     4,     8 }
};

static int64_t eval_board(uint8_t board[SIZE][SIZE]) {
    int64_t snake = 0;
    int64_t empty = 0;
    int64_t smoothness = 0;
    int64_t merges = 0;
    int64_t mono_lr[2] = {0, 0};
    int64_t mono_ud[2] = {0, 0};
    uint8_t max_exp = 0;
    uint8_t max_x = 0, max_y = 0;

    for (uint8_t x = 0; x < SIZE; x++) {
        for (uint8_t y = 0; y < SIZE; y++) {
            uint8_t v = board[x][y];
            if (v == 0) {
                empty++;
                continue;
            }
            if (v > max_exp) {
                max_exp = v;
                max_x = x;
                max_y = y;
            }
            int64_t val = (int64_t)1 << v;
            snake += val * SNAKE_W[x][y];

            if (x + 1 < SIZE && board[x + 1][y] != 0) {
                int diff = (int)v - (int)board[x + 1][y];
                smoothness -= (diff >= 0 ? diff : -diff);
                if (diff == 0) merges++;
            }
            if (y + 1 < SIZE && board[x][y + 1] != 0) {
                int diff = (int)v - (int)board[x][y + 1];
                smoothness -= (diff >= 0 ? diff : -diff);
                if (diff == 0) merges++;
            }
        }
    }

    /* Monotonicity along rows (y fixed) and columns (x fixed) */
    for (uint8_t y = 0; y < SIZE; y++) {
        for (uint8_t x = 0; x < SIZE - 1; x++) {
            int64_t a = board[x][y] ? ((int64_t)board[x][y] * board[x][y] * board[x][y]) : 0;
            int64_t b = board[x + 1][y] ? ((int64_t)board[x + 1][y] * board[x + 1][y] * board[x + 1][y]) : 0;
            if (a > b) mono_lr[0] += (a - b);
            else mono_lr[1] += (b - a);
        }
    }
    for (uint8_t x = 0; x < SIZE; x++) {
        for (uint8_t y = 0; y < SIZE - 1; y++) {
            int64_t a = board[x][y] ? ((int64_t)board[x][y] * board[x][y] * board[x][y]) : 0;
            int64_t b = board[x][y + 1] ? ((int64_t)board[x][y + 1] * board[x][y + 1] * board[x][y + 1]) : 0;
            if (a > b) mono_ud[0] += (a - b);
            else mono_ud[1] += (b - a);
        }
    }
    int64_t mono_pen = (mono_lr[0] < mono_lr[1] ? mono_lr[0] : mono_lr[1])
                     + (mono_ud[0] < mono_ud[1] ? mono_ud[0] : mono_ud[1]);

    int64_t corner_bonus = (max_x == 0 && max_y == 0) ? ((int64_t)1 << max_exp) * 4096 : 0;

    return snake
         + empty * 40960
         + merges * 8192
         + smoothness * 1024
         - mono_pen * 64
         + corner_bonus;
}

static int64_t expectimax_node(uint8_t board[SIZE][SIZE], int depth, bool is_player);

static int64_t expectimax_chance(uint8_t board[SIZE][SIZE], int depth) {
    uint8_t ex[SIZE * SIZE], ey[SIZE * SIZE];
    int len = 0;
    for (uint8_t x = 0; x < SIZE; x++) {
        for (uint8_t y = 0; y < SIZE; y++) {
            if (board[x][y] == 0) {
                ex[len] = x;
                ey[len] = y;
                len++;
            }
        }
    }
    if (len == 0) {
        return expectimax_node(board, depth - 1, true);
    }

    int64_t total = 0;
    for (int i = 0; i < len; i++) {
        board[ex[i]][ey[i]] = 1; /* tile 2, prob 0.9 */
        int64_t v2 = expectimax_node(board, depth - 1, true);
        board[ex[i]][ey[i]] = 2; /* tile 4, prob 0.1 */
        int64_t v4 = expectimax_node(board, depth - 1, true);
        board[ex[i]][ey[i]] = 0;
        total += (9 * v2 + 1 * v4);
    }
    /* Scale down by (10 * len) to keep expected value comparable across depths */
    return total / (10 * (int64_t)len);
}

static int64_t expectimax_node(uint8_t board[SIZE][SIZE], int depth, bool is_player) {
    g_nodes_expanded++;
    if (depth <= 0) {
        return eval_board(board);
    }
    if (!is_player) {
        return expectimax_chance(board, depth);
    }

    int64_t best = INT64_MIN / 4;
    bool any = false;
    uint8_t next[SIZE][SIZE];
    for (int d = 0; d < 4; d++) {
        copy_board(next, board);
        uint32_t dummy_score = 0;
        if (apply_move(next, &dummy_score, d)) {
            any = true;
            int64_t val = expectimax_node(next, depth, false);
            if (val > best) best = val;
        }
    }
    if (!any) {
        /* Terminal loss penalty */
        return eval_board(board) - ((int64_t)1 << 28);
    }
    return best;
}

static int choose_baseline_greedy(uint8_t board[SIZE][SIZE]) {
    int best_dir = -1;
    int64_t best_val = INT64_MIN;
    uint8_t next[SIZE][SIZE];
    for (int d = 0; d < 4; d++) {
        copy_board(next, board);
        uint32_t gain = 0;
        g_nodes_expanded++;
        if (apply_move(next, &gain, d)) {
            int64_t val = (int64_t)gain * 10 + (int64_t)countEmpty(next);
            if (val > best_val) {
                best_val = val;
                best_dir = d;
            }
        }
    }
    return best_dir;
}

static int choose_tas_expectimax(uint8_t board[SIZE][SIZE]) {
    uint8_t empty = countEmpty(board);
    int depth = (empty <= 4) ? 3 : 2;
    int best_dir = -1;
    int64_t best_val = INT64_MIN / 2;
    uint8_t next[SIZE][SIZE];
    for (int d = 0; d < 4; d++) {
        copy_board(next, board);
        uint32_t gain = 0;
        if (apply_move(next, &gain, d)) {
            int64_t val = expectimax_node(next, depth, false);
            if (val > best_val) {
                best_val = val;
                best_dir = d;
            }
        }
    }
    return best_dir;
}

static void format_board_state(const uint8_t board[SIZE][SIZE], char *buf, size_t cap) {
    size_t pos = 0;
    for (uint8_t y = 0; y < SIZE; y++) {
        if (y > 0 && pos + 1 < cap) buf[pos++] = '|';
        for (uint8_t x = 0; x < SIZE; x++) {
            if (x > 0 && pos + 1 < cap) buf[pos++] = ',';
            uint32_t val = board[x][y] ? (1u << board[x][y]) : 0u;
            int n = snprintf(buf + pos, cap - pos, "%u", val);
            if (n > 0) pos += (size_t)n;
        }
    }
    if (pos < cap) buf[pos] = '\0';
}

int main(int argc, char *argv[]) {
    if (argc == 2 && strcmp(argv[1], "--test") == 0) {
        return testSucceed() ? EXIT_SUCCESS : EXIT_FAILURE;
    }

    uint64_t seed = 1;
    const char *policy = "tas_expectimax";
    uint8_t target_exp = 11; /* 2048 */
    int max_moves = 5000;

    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--seed") == 0 && i + 1 < argc) {
            seed = strtoull(argv[++i], NULL, 10);
        } else if (strcmp(argv[i], "--policy") == 0 && i + 1 < argc) {
            policy = argv[++i];
        } else if (strcmp(argv[i], "--target-exp") == 0 && i + 1 < argc) {
            target_exp = (uint8_t)atoi(argv[++i]);
        } else if (strcmp(argv[i], "--max-moves") == 0 && i + 1 < argc) {
            max_moves = atoi(argv[++i]);
        } else {
            fprintf(stderr, "Usage: %s [--test] | --seed N --policy baseline_greedy|tas_expectimax [--target-exp E] [--max-moves M]\n", argv[0]);
            return EXIT_FAILURE;
        }
    }

    bool use_expectimax = (strcmp(policy, "tas_expectimax") == 0);
    if (!use_expectimax && strcmp(policy, "baseline_greedy") != 0) {
        fprintf(stderr, "Unknown policy: %s\n", policy);
        return EXIT_FAILURE;
    }

    uint8_t board[SIZE][SIZE];
    DetRng rng;
    uint32_t score = 0;
    g_nodes_expanded = 0;

    det_init_board(board, seed, &rng);

    char *actions = (char *)malloc((size_t)(max_moves + 1));
    if (!actions) {
        fprintf(stderr, "Out of memory\n");
        return EXIT_FAILURE;
    }

    int moves = 0;
    bool solved = false;
    while (moves < max_moves && !gameEnded(board)) {
        if (max_tile_exp(board) >= target_exp) {
            solved = true;
            break;
        }
        int dir = use_expectimax ? choose_tas_expectimax(board) : choose_baseline_greedy(board);
        if (dir < 0) break;
        bool ok = apply_move(board, &score, dir);
        if (!ok) break;
        actions[moves++] = dir_char(dir);
        det_add_random(board, &rng);
        if (max_tile_exp(board) >= target_exp) {
            solved = true;
            break;
        }
    }
    actions[moves] = '\0';

    char state_buf[256];
    format_board_state(board, state_buf, sizeof(state_buf));

    printf("{\"seed\":%" PRIu64 ",\"policy\":\"%s\",\"target_tile\":%u,\"score\":%u,\"max_tile\":%u,\"moves\":%d,\"solved\":%s,\"nodes_expanded\":%" PRIu64 ",\"final_state\":\"%s\",\"actions\":[",
           seed, policy, 1u << target_exp, score, max_tile_value(board), moves,
           solved ? "true" : "false", g_nodes_expanded, state_buf);
    for (int i = 0; i < moves; i++) {
        if (i > 0) putchar(',');
        printf("\"%c\"", actions[i]);
    }
    puts("]}");

    free(actions);
    return EXIT_SUCCESS;
}
