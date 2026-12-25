#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define TT_BITS 22
#define TT_SIZE (1U << TT_BITS)
#define TT_MASK (TT_SIZE - 1U)

static const double SCORE_LOST_PENALTY = 200000.0;
static const double SCORE_MONOTONICITY_POWER = 4.0;
static const double SCORE_MONOTONICITY_WEIGHT = 47.0;
static const double SCORE_SUM_POWER = 3.5;
static const double SCORE_SUM_WEIGHT = 11.0;
static const double SCORE_MERGES_WEIGHT = 700.0;
static const double SCORE_EMPTY_WEIGHT = 270.0;
static const double SCORE_CORNER_WEIGHT = 50.0;

static uint16_t MOVE_LEFT[65536];
static uint16_t MOVE_RIGHT[65536];
static double ROW_HEUR[65536];
static uint8_t ROW_EMPTY[65536];

static uint64_t TT_KEY[TT_SIZE];
static double TT_VAL[TT_SIZE];
static uint8_t TT_DEPTH[TT_SIZE];
static uint16_t TT_GEN[TT_SIZE];
static uint16_t current_gen = 0;

static uint64_t nodes_evaluated = 0;
static uint64_t tt_hits = 0;
static uint64_t pruned_branches = 0;

static inline uint16_t reverse_row(uint16_t row) {
    return (uint16_t)(((row & 0x000fU) << 12) |
                      ((row & 0x00f0U) << 4) |
                      ((row & 0x0f00U) >> 4) |
                      ((row & 0xf000U) >> 12));
}

static void init_tables(void) {
    for (uint32_t row = 0; row < 65536U; row++) {
        uint8_t line[4] = {
            (uint8_t)(row & 0xfU),
            (uint8_t)((row >> 4) & 0xfU),
            (uint8_t)((row >> 8) & 0xfU),
            (uint8_t)((row >> 12) & 0xfU),
        };

        double sum = 0.0;
        uint8_t empty = 0;
        int merges = 0;
        int prev = 0;
        int counter = 0;

        for (int i = 0; i < 4; i++) {
            int rank = line[i];
            sum += pow((double)rank, SCORE_SUM_POWER);
            if (rank == 0) {
                empty++;
            } else {
                if (prev == rank) {
                    counter++;
                } else if (counter > 0) {
                    merges += 1 + counter;
                    counter = 0;
                }
                prev = rank;
            }
        }
        if (counter > 0) {
            merges += 1 + counter;
        }

        double mono_left = 0.0;
        double mono_right = 0.0;
        for (int i = 1; i < 4; i++) {
            if (line[i - 1] > line[i]) {
                mono_left += pow((double)line[i - 1], SCORE_MONOTONICITY_POWER) -
                             pow((double)line[i], SCORE_MONOTONICITY_POWER);
            } else {
                mono_right += pow((double)line[i], SCORE_MONOTONICITY_POWER) -
                              pow((double)line[i - 1], SCORE_MONOTONICITY_POWER);
            }
        }

        ROW_EMPTY[row] = empty;
        ROW_HEUR[row] =
            SCORE_LOST_PENALTY +
            SCORE_EMPTY_WEIGHT * (double)empty +
            SCORE_MERGES_WEIGHT * (double)merges -
            SCORE_MONOTONICITY_WEIGHT * (mono_left < mono_right ? mono_left : mono_right) -
            SCORE_SUM_WEIGHT * sum;

        for (int i = 0; i < 3; i++) {
            int j = i + 1;
            while (j < 4 && line[j] == 0) j++;
            if (j == 4) break;
            if (line[i] == 0) {
                line[i] = line[j];
                line[j] = 0;
                i--;
            } else if (line[i] == line[j] && line[i] < 15) {
                line[i]++;
                line[j] = 0;
            }
        }
        uint16_t left_result = (uint16_t)(
            (uint32_t)line[0] |
            ((uint32_t)line[1] << 4) |
            ((uint32_t)line[2] << 8) |
            ((uint32_t)line[3] << 12));
        MOVE_LEFT[row] = left_result;
        MOVE_RIGHT[reverse_row((uint16_t)row)] = reverse_row(left_result);
    }
}

static inline uint64_t transpose64(uint64_t x) {
    uint64_t a1 = x & 0xF0F00F0FF0F00F0FULL;
    uint64_t a2 = x & 0x0000F0F00000F0F0ULL;
    uint64_t a3 = x & 0x0F0F00000F0F0000ULL;
    uint64_t a = a1 | (a2 << 12) | (a3 >> 12);
    uint64_t b1 = a & 0xFF00FF0000FF00FFULL;
    uint64_t b2 = a & 0x00FF00FF00000000ULL;
    uint64_t b3 = a & 0x00000000FF00FF00ULL;
    return b1 | (b2 >> 24) | (b3 << 24);
}

static inline uint64_t move_left_b(uint64_t b) {
    return (uint64_t)MOVE_LEFT[b & 0xFFFFU] |
           ((uint64_t)MOVE_LEFT[(b >> 16) & 0xFFFFU] << 16) |
           ((uint64_t)MOVE_LEFT[(b >> 32) & 0xFFFFU] << 32) |
           ((uint64_t)MOVE_LEFT[(b >> 48) & 0xFFFFU] << 48);
}

static inline uint64_t move_right_b(uint64_t b) {
    return (uint64_t)MOVE_RIGHT[b & 0xFFFFU] |
           ((uint64_t)MOVE_RIGHT[(b >> 16) & 0xFFFFU] << 16) |
           ((uint64_t)MOVE_RIGHT[(b >> 32) & 0xFFFFU] << 32) |
           ((uint64_t)MOVE_RIGHT[(b >> 48) & 0xFFFFU] << 48);
}

static inline int count_empty(uint64_t b) {
    return ROW_EMPTY[b & 0xFFFFU] +
           ROW_EMPTY[(b >> 16) & 0xFFFFU] +
           ROW_EMPTY[(b >> 32) & 0xFFFFU] +
           ROW_EMPTY[(b >> 48) & 0xFFFFU];
}

static inline double eval_board(uint64_t b) {
    nodes_evaluated++;
    uint64_t t = transpose64(b);
    uint16_t r0 = (uint16_t)(b & 0xFFFFU);
    uint16_t r1 = (uint16_t)((b >> 16) & 0xFFFFU);
    uint16_t r2 = (uint16_t)((b >> 32) & 0xFFFFU);
    uint16_t r3 = (uint16_t)((b >> 48) & 0xFFFFU);
    uint16_t c0 = (uint16_t)(t & 0xFFFFU);
    uint16_t c1 = (uint16_t)((t >> 16) & 0xFFFFU);
    uint16_t c2 = (uint16_t)((t >> 32) & 0xFFFFU);
    uint16_t c3 = (uint16_t)((t >> 48) & 0xFFFFU);

    double score = ROW_HEUR[r0] + ROW_HEUR[r1] + ROW_HEUR[r2] + ROW_HEUR[r3] +
                   ROW_HEUR[c0] + ROW_HEUR[c1] + ROW_HEUR[c2] + ROW_HEUR[c3];

    int max_rank = 0;
    int max_at_corner = 0;
    for (int i = 0; i < 4; i++) {
        int shift = i * 4;
        int is_corner_col = (i == 0 || i == 3);
        int a = (r0 >> shift) & 0xf;
        int b1 = (r1 >> shift) & 0xf;
        int c = (r2 >> shift) & 0xf;
        int d = (r3 >> shift) & 0xf;
        if (a > max_rank) { max_rank = a; max_at_corner = is_corner_col; }
        else if (a == max_rank && is_corner_col) { max_at_corner = 1; }
        if (b1 > max_rank) { max_rank = b1; max_at_corner = 0; }
        if (c > max_rank) { max_rank = c; max_at_corner = 0; }
        if (d > max_rank) { max_rank = d; max_at_corner = is_corner_col; }
        else if (d == max_rank && is_corner_col) { max_at_corner = 1; }
    }
    if (max_at_corner) {
        score += SCORE_CORNER_WEIGHT * (double)(max_rank * max_rank);
    }
    return score;
}

static inline uint32_t tt_hash(uint64_t b) {
    uint64_t h = b ^ (b >> 30);
    h *= 0xbf58476d1ce4e5b9ULL;
    h ^= h >> 27;
    h *= 0x94d049bb133111ebULL;
    h ^= h >> 31;
    return (uint32_t)(h & TT_MASK);
}

static double expectimax_max(uint64_t b, int depth, double cprob, double cprob_thresh);

static double expectimax_chance(uint64_t b, int depth, double cprob, double cprob_thresh) {
    int empty_count = count_empty(b);
    if (empty_count == 0) {
        return eval_board(b);
    }
    if (cprob < cprob_thresh) {
        pruned_branches++;
        return eval_board(b);
    }

    uint32_t idx = tt_hash(b);
    if (TT_GEN[idx] == current_gen && TT_KEY[idx] == b && TT_DEPTH[idx] == (uint8_t)depth) {
        tt_hits++;
        return TT_VAL[idx];
    }

    double total = 0.0;
    double inv_empty = 1.0 / (double)empty_count;
    int next_depth = depth - 1;
    double p2 = cprob * inv_empty * 0.9;
    double p4 = cprob * inv_empty * 0.1;

    uint64_t tmp = b;
    for (int i = 0; i < 16; i++) {
        if ((tmp & 0xfULL) == 0) {
            uint64_t shift = (uint64_t)(i * 4);
            total += 0.9 * expectimax_max(b | (1ULL << shift), next_depth, p2, cprob_thresh);
            total += 0.1 * expectimax_max(b | (2ULL << shift), next_depth, p4, cprob_thresh);
        }
        tmp >>= 4;
    }

    double res = total * inv_empty;
    TT_GEN[idx] = current_gen;
    TT_KEY[idx] = b;
    TT_DEPTH[idx] = (uint8_t)depth;
    TT_VAL[idx] = res;
    return res;
}

static double expectimax_max(uint64_t b, int depth, double cprob, double cprob_thresh) {
    if (depth <= 0) {
        return eval_board(b);
    }
    if (cprob < cprob_thresh) {
        pruned_branches++;
        return eval_board(b);
    }

    nodes_evaluated++;
    double best = 0.0;
    int any_move = 0;

    uint64_t nb = move_left_b(b);
    if (nb != b) {
        any_move = 1;
        double v = expectimax_chance(nb, depth, cprob, cprob_thresh);
        if (v > best) best = v;
    }

    nb = move_right_b(b);
    if (nb != b) {
        any_move = 1;
        double v = expectimax_chance(nb, depth, cprob, cprob_thresh);
        if (v > best) best = v;
    }

    uint64_t t = transpose64(b);
    uint64_t nt = move_left_b(t);
    if (nt != t) {
        any_move = 1;
        double v = expectimax_chance(transpose64(nt), depth, cprob, cprob_thresh);
        if (v > best) best = v;
    }

    nt = move_right_b(t);
    if (nt != t) {
        any_move = 1;
        double v = expectimax_chance(transpose64(nt), depth, cprob, cprob_thresh);
        if (v > best) best = v;
    }

    return any_move ? best : 0.0;
}

int main(int argc, char **argv) {
    int d5_empty_max = 5;
    double cprob_thresh = 0.0001;
    if (argc >= 2) d5_empty_max = atoi(argv[1]);
    if (argc >= 3) cprob_thresh = atof(argv[2]);

    init_tables();

    char buf[128];
    while (fgets(buf, sizeof(buf), stdin) != NULL) {
        if (buf[0] == 'R' || buf[0] == 'r') {
            memset(TT_GEN, 0, sizeof(TT_GEN));
            current_gen = 0;
            printf("OK\n");
            fflush(stdout);
            continue;
        }
        uint64_t b = strtoull(buf, NULL, 16);

        current_gen = (uint16_t)((current_gen + 1U) & 0xffffU);
        if (current_gen == 0) {
            memset(TT_GEN, 0, sizeof(TT_GEN));
            current_gen = 1;
        }

        nodes_evaluated = 0;
        tt_hits = 0;
        pruned_branches = 0;

        int empty_count = count_empty(b);
        int search_depth = (empty_count <= d5_empty_max) ? 5 : 4;

        int best_dir = -1;
        double best_val = -1e300;
        uint64_t t = transpose64(b);

        // 0: Up
        uint64_t nt = move_left_b(t);
        if (nt != t) {
            double v = expectimax_chance(transpose64(nt), search_depth, 1.0, cprob_thresh);
            if (v > best_val) { best_val = v; best_dir = 0; }
        }
        // 1: Right
        uint64_t nb = move_right_b(b);
        if (nb != b) {
            double v = expectimax_chance(nb, search_depth, 1.0, cprob_thresh);
            if (v > best_val) { best_val = v; best_dir = 1; }
        }
        // 2: Down
        nt = move_right_b(t);
        if (nt != t) {
            double v = expectimax_chance(transpose64(nt), search_depth, 1.0, cprob_thresh);
            if (v > best_val) { best_val = v; best_dir = 2; }
        }
        // 3: Left
        nb = move_left_b(b);
        if (nb != b) {
            double v = expectimax_chance(nb, search_depth, 1.0, cprob_thresh);
            if (v > best_val) { best_val = v; best_dir = 3; }
        }

        printf("%d %d %llu %llu %llu\n",
               best_dir, search_depth,
               (unsigned long long)nodes_evaluated,
               (unsigned long long)tt_hits,
               (unsigned long long)pruned_branches);
        fflush(stdout);
    }
    return 0;
}
