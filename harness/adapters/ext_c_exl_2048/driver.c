#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include <math.h>
#include <time.h>

#include "2048.h"

#define KEY_ESC   1
#define KEY_LEFT  2
#define KEY_RIGHT 3
#define KEY_UP    4
#define KEY_DOWN  5

/* Deterministic xorshift32 PRNG replacing libc rand/srand/time in 2048.c */
static uint32_t g_rng_state = 0x9E3779B9u;
static uint32_t g_scenario_seed = 1u;

void exl_det_srand(unsigned int seed) {
    if (seed == 0u) seed = 0x6D2B79F5u;
    g_rng_state = (uint32_t)seed;
}

int exl_det_rand(void) {
    uint32_t x = g_rng_state;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    g_rng_state = x ? x : 0xA5A5A5A5u;
    return (int)(g_rng_state & 0x7FFFFFFFu);
}

time_t exl_det_time(time_t *tloc) {
    time_t t = (time_t)g_scenario_seed;
    if (tloc) *tloc = t;
    return t;
}

static void exl_seed_for_scenario(uint32_t seed) {
    /* Mix seed via splitmix32 so adjacent seeds decorrelate cleanly */
    uint32_t z = seed + 0x9E3779B9u;
    z = (z ^ (z >> 16)) * 0x85EBCA6Bu;
    z = (z ^ (z >> 13)) * 0xC2B2AE35u;
    z = z ^ (z >> 16);
    g_scenario_seed = z ? z : 1u;
    exl_det_srand(g_scenario_seed);
}

static int board_max_tile(const int b[BOARD_SIZE]) {
    int m = 0;
    for (int i = 0; i < BOARD_SIZE; ++i) {
        if (b[i] > m) m = b[i];
    }
    return m;
}

static int board_empty_count(const int b[BOARD_SIZE]) {
    int c = 0;
    for (int i = 0; i < BOARD_SIZE; ++i) {
        if (b[i] == 0) ++c;
    }
    return c;
}

/* Pure simulation of moves matching upstream 2048.c logic */
static void sim_rotate(int b[BOARD_SIZE], int a) {
    for (; a >= 90; a -= 90) {
        int r[BOARD_SIZE];
        for (int x = 0; x < LINE_SIZE; ++x) {
            for (int y = 0; y < LINE_SIZE; ++y) {
                r[x * LINE_SIZE + y] = b[(LINE_SIZE - y - 1) * LINE_SIZE + x];
            }
        }
        memcpy(b, r, sizeof(r));
    }
}

static int sim_left_inplace(int b[BOARD_SIZE], int *score_gain) {
    int changed = 0;
    int gain = 0;
    for (int row = 0; row < LINE_SIZE; ++row) {
        int orig[LINE_SIZE];
        int compact[LINE_SIZE] = {0, 0, 0, 0};
        int merged[LINE_SIZE] = {0, 0, 0, 0};
        int sz = 0;
        for (int c = 0; c < LINE_SIZE; ++c) {
            orig[c] = b[row * LINE_SIZE + c];
            if (orig[c]) compact[sz++] = orig[c];
        }
        int out_sz = 0;
        for (int i = 0; i < LINE_SIZE && compact[i]; ++i) {
            int val = compact[i];
            if (i < LINE_SIZE - 1 && compact[i] == compact[i + 1]) {
                val *= 2;
                gain += val;
                ++i;
            }
            merged[out_sz++] = val;
        }
        for (int c = 0; c < LINE_SIZE; ++c) {
            if (orig[c] != merged[c]) changed = 1;
            b[row * LINE_SIZE + c] = merged[c];
        }
    }
    if (score_gain) *score_gain = gain;
    return changed;
}

/* dir: 0=L, 1=R, 2=U, 3=D */
static int sim_move(const int src[BOARD_SIZE], int dst[BOARD_SIZE], int dir, int *score_gain) {
    memcpy(dst, src, BOARD_SIZE * sizeof(int));
    int changed = 0;
    if (dir == 0) {
        changed = sim_left_inplace(dst, score_gain);
    } else if (dir == 1) {
        sim_rotate(dst, 180);
        changed = sim_left_inplace(dst, score_gain);
        sim_rotate(dst, 180);
    } else if (dir == 2) {
        sim_rotate(dst, 270);
        changed = sim_left_inplace(dst, score_gain);
        sim_rotate(dst, 90);
    } else {
        sim_rotate(dst, 90);
        changed = sim_left_inplace(dst, score_gain);
        sim_rotate(dst, 270);
    }
    return changed;
}

static int dir_to_key(int dir) {
    static const int keys[4] = {KEY_LEFT, KEY_RIGHT, KEY_UP, KEY_DOWN};
    return keys[dir];
}

static const char *dir_to_name(int dir) {
    static const char *names[4] = {"L", "R", "U", "D"};
    return names[dir];
}

static double tile_log2(int v) {
    if (v <= 0) return 0.0;
    int r = 0;
    while ((v >> 1) > 0) {
        v >>= 1;
        ++r;
    }
    return (double)r;
}

/* Policy 1: clean baseline greedy score + fixed top-left corner bias */
static int choose_baseline_greedy_corner(const int b[BOARD_SIZE]) {
    static const int order[4] = {0, 2, 1, 3}; /* L, U, R, D */
    int best_dir = -1;
    double best_val = -1e18;
    for (int k = 0; k < 4; ++k) {
        int d = order[k];
        int nb[BOARD_SIZE];
        int gain = 0;
        if (!sim_move(b, nb, d, &gain)) continue;
        int empty = board_empty_count(nb);
        int max_t = board_max_tile(nb);
        double corner_bonus = (nb[0] == max_t) ? 500.0 : 0.0;
        /* Fixed slight preference for keeping larger tiles near top-left */
        double pos_bias = 0.0;
        for (int r = 0; r < LINE_SIZE; ++r) {
            for (int c = 0; c < LINE_SIZE; ++c) {
                int w = (LINE_SIZE - r) + (LINE_SIZE - c);
                pos_bias += (double)nb[r * LINE_SIZE + c] * 0.02 * (double)w;
            }
        }
        double val = (double)gain * 2.0 + (double)empty * 12.0 + corner_bonus + pos_bias;
        if (val > best_val) {
            best_val = val;
            best_dir = d;
        }
    }
    return best_dir;
}

/* Strong evaluation for Expectimax TAS policy */
static double eval_board_tas(const int b[BOARD_SIZE]) {
    static const double snake[BOARD_SIZE] = {
        32768.0, 16384.0,  8192.0,  4096.0,
          256.0,   512.0,  1024.0,  2048.0,
          128.0,    64.0,    32.0,    16.0,
            1.0,     2.0,     4.0,     8.0
    };

    double lg[BOARD_SIZE];
    int empty = 0;
    int max_t = 0;
    double grad = 0.0;

    for (int i = 0; i < BOARD_SIZE; ++i) {
        int v = b[i];
        if (v == 0) {
            lg[i] = 0.0;
            ++empty;
        } else {
            lg[i] = tile_log2(v);
            grad += (double)v * snake[i];
            if (v > max_t) max_t = v;
        }
    }

    double smooth = 0.0;
    double merges = 0.0;
    for (int r = 0; r < LINE_SIZE; ++r) {
        for (int c = 0; c < LINE_SIZE; ++c) {
            int idx = r * LINE_SIZE + c;
            if (b[idx] == 0) continue;
            if (c + 1 < LINE_SIZE) {
                int ridx = idx + 1;
                if (b[ridx] > 0) {
                    smooth -= fabs(lg[idx] - lg[ridx]);
                    if (b[idx] == b[ridx]) merges += lg[idx];
                }
            }
            if (r + 1 < LINE_SIZE) {
                int didx = idx + LINE_SIZE;
                if (b[didx] > 0) {
                    smooth -= fabs(lg[idx] - lg[didx]);
                    if (b[idx] == b[didx]) merges += lg[idx];
                }
            }
        }
    }

    /* Monotonicity in log2 space */
    double mono_l = 0.0, mono_r = 0.0, mono_u = 0.0, mono_d = 0.0;
    for (int r = 0; r < LINE_SIZE; ++r) {
        for (int c = 0; c < LINE_SIZE - 1; ++c) {
            double cur = lg[r * LINE_SIZE + c];
            double nxt = lg[r * LINE_SIZE + c + 1];
            if (cur > nxt) mono_r += (nxt - cur);
            else mono_l += (cur - nxt);
        }
    }
    for (int c = 0; c < LINE_SIZE; ++c) {
        for (int r = 0; r < LINE_SIZE - 1; ++r) {
            double cur = lg[r * LINE_SIZE + c];
            double nxt = lg[(r + 1) * LINE_SIZE + c];
            if (cur > nxt) mono_d += (nxt - cur);
            else mono_u += (cur - nxt);
        }
    }
    double mono = fmax(mono_l, mono_r) + fmax(mono_u, mono_d);

    double corner = (b[0] == max_t) ? (double)max_t * 2500.0 : -(double)max_t * 500.0;
    double empty_bonus = (empty > 0) ? (log((double)empty) * 3200.0 + (double)empty * 1400.0) : -1e7;

    return grad * 1.0 + empty_bonus + smooth * 900.0 + mono * 1200.0 + merges * 1600.0 + corner;
}

static double expectimax_chance(const int b[BOARD_SIZE], int depth);

static double expectimax_player(const int b[BOARD_SIZE], int depth) {
    if (depth <= 0) return eval_board_tas(b);
    double best = -1e18;
    int any = 0;
    for (int d = 0; d < 4; ++d) {
        int nb[BOARD_SIZE];
        int gain = 0;
        if (!sim_move(b, nb, d, &gain)) continue;
        any = 1;
        double v = expectimax_chance(nb, depth - 1);
        if (v > best) best = v;
    }
    if (!any) return -1e12;
    return best;
}

static double expectimax_chance(const int b[BOARD_SIZE], int depth) {
    int empties[BOARD_SIZE];
    int ne = 0;
    for (int i = 0; i < BOARD_SIZE; ++i) {
        if (b[i] == 0) empties[ne++] = i;
    }
    if (ne == 0) return expectimax_player(b, depth);

    /* Match upstream spawn distribution: 89% tile 2, 11% tile 4 */
    const double p2 = 0.89;
    const double p4 = 0.11;

    double total = 0.0;
    int copy[BOARD_SIZE];
    memcpy(copy, b, sizeof(copy));

    /* If board is relatively open and deep, evaluate tile=2 + tile=4 with adaptive depth */
    int eval_4 = (ne <= 6 || depth <= 0);
    for (int k = 0; k < ne; ++k) {
        int idx = empties[k];
        copy[idx] = 2;
        double v2 = (depth <= 0) ? eval_board_tas(copy) : expectimax_player(copy, depth);
        if (eval_4) {
            copy[idx] = 4;
            double v4 = (depth <= 0) ? eval_board_tas(copy) : expectimax_player(copy, depth);
            total += p2 * v2 + p4 * v4;
        } else {
            total += v2;
        }
        copy[idx] = 0;
    }
    return total / (double)ne;
}

/* Policy 2: depth-2 expectimax (player -> chance -> player -> chance -> eval when tight) */
static int choose_tas_expectimax_d2(const int b[BOARD_SIZE]) {
    int empty = board_empty_count(b);
    int depth = (empty <= 4) ? 2 : 1;

    int best_dir = -1;
    double best_val = -1e18;
    for (int d = 0; d < 4; ++d) {
        int nb[BOARD_SIZE];
        int gain = 0;
        if (!sim_move(b, nb, d, &gain)) continue;
        double v = expectimax_chance(nb, depth);
        if (v > best_val) {
            best_val = v;
            best_dir = d;
        }
    }
    return best_dir;
}

static void load_scenario_board(const char *scenario, int seed) {
    exl_seed_for_scenario((uint32_t)seed);
    e_init(KEY_ESC, KEY_LEFT, KEY_RIGHT, KEY_UP, KEY_DOWN);

    if (strcmp(scenario, "midgame_512_s404") == 0) {
        const int init_b[BOARD_SIZE] = {
            512, 256, 128,  64,
              8,  16,  32,   8,
              4,   2,   4,   2,
              0,   0,   0,   0
        };
        memcpy(e_board, init_b, sizeof(init_b));
        e_score = 4200; e_win = 0; e_lose = 0;
    } else if (strcmp(scenario, "midgame_scattered_s505") == 0) {
        const int init_b[BOARD_SIZE] = {
             64, 256,  16,  32,
             32,   8, 128,   4,
              4,  64,  16,   8,
              2,   0,   0,   4
        };
        memcpy(e_board, init_b, sizeof(init_b));
        e_score = 2800; e_win = 0; e_lose = 0;
    } else if (strcmp(scenario, "tight_recovery_s606") == 0) {
        const int init_b[BOARD_SIZE] = {
            256, 128,  64,  16,
             32,  64,  16,   8,
             16,   8,   4,   2,
              4,   0,   0,   0
        };
        memcpy(e_board, init_b, sizeof(init_b));
        e_score = 3100; e_win = 0; e_lose = 0;
    } else if (strcmp(scenario, "dual_512_endgame_s707") == 0) {
        const int init_b[BOARD_SIZE] = {
            512, 128,  64,   2,
            256,  32,  16,   4,
              8,   4,  32, 512,
              2,   0,   0,   0
        };
        memcpy(e_board, init_b, sizeof(init_b));
        e_score = 9400; e_win = 0; e_lose = 0;
    }
    /* std_open_s101, std_open_s202, std_open_s303, classic_512_sprint_s808 keep seeded e_init() board */
}

int main(int argc, char **argv) {
    if (argc < 6) {
        fprintf(stderr, "Usage: %s <scenario> <seed> <policy> <target_tile> <max_moves>\n", argv[0]);
        return 2;
    }
    const char *scenario = argv[1];
    int seed = atoi(argv[2]);
    const char *policy = argv[3];
    int target_tile = atoi(argv[4]);
    int max_moves = atoi(argv[5]);

    load_scenario_board(scenario, seed);

    int initial_board[BOARD_SIZE];
    memcpy(initial_board, e_board, sizeof(initial_board));
    int initial_score = e_score;

    printf("{\"scenario\":\"%s\",\"seed\":%d,\"policy\":\"%s\",\"target_tile\":%d,\"max_moves\":%d,",
           scenario, seed, policy, target_tile, max_moves);
    printf("\"initial_score\":%d,\"initial_board\":[", initial_score);
    for (int i = 0; i < BOARD_SIZE; ++i) {
        if (i) putchar(',');
        printf("%d", initial_board[i]);
    }
    printf("],\"actions\":[");

    int moves = 0;
    int solved = (board_max_tile(e_board) >= target_tile) ? 1 : 0;

    while (!solved && !e_win && !e_lose && moves < max_moves) {
        int dir = -1;
        if (strcmp(policy, "baseline_greedy_corner") == 0) {
            dir = choose_baseline_greedy_corner(e_board);
        } else if (strcmp(policy, "tas_expectimax_d2") == 0) {
            dir = choose_tas_expectimax_d2(e_board);
        } else {
            fprintf(stderr, "Unknown policy: %s\n", policy);
            return 2;
        }
        if (dir < 0) {
            e_lose = 1;
            break;
        }

        int prev_board[BOARD_SIZE];
        memcpy(prev_board, e_board, sizeof(prev_board));
        e_key(dir_to_key(dir));

        int mt = board_max_tile(e_board);
        int emp = board_empty_count(e_board);
        if (moves > 0) putchar(',');
        printf("{\"i\":%d,\"d\":\"%s\",\"s\":%d,\"m\":%d,\"e\":%d}",
               moves, dir_to_name(dir), e_score, mt, emp);
        ++moves;
        if (mt >= target_tile) {
            solved = 1;
        }
        if (memcmp(prev_board, e_board, sizeof(prev_board)) == 0 && !e_lose && !e_win) {
            /* Safety break against impossible no-op loop */
            break;
        }
    }

    int final_max = board_max_tile(e_board);
    int final_empty = board_empty_count(e_board);
    if (final_max >= target_tile) solved = 1;

    printf("],\"final_score\":%d,\"max_tile\":%d,\"moves\":%d,\"empty_cells\":%d,",
           e_score, final_max, moves, final_empty);
    printf("\"e_win\":%s,\"e_lose\":%s,\"solved\":%s,\"final_board\":[",
           e_win ? "true" : "false",
           e_lose ? "true" : "false",
           solved ? "true" : "false");
    for (int i = 0; i < BOARD_SIZE; ++i) {
        if (i) putchar(',');
        printf("%d", e_board[i]);
    }
    printf("]}\n");
    return 0;
}
