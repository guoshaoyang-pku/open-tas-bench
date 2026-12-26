/*
 * driver.c — Deterministic open-tas-bench harness for unmodified totte174/minesolve.
 *
 * Links directly against upstream/src/lib/*.c without modifying any upstream file.
 * Plays 1 specified board configuration with either:
 *   - baseline_local_rules : local single-cell rules + lowest-index guess
 *   - minesolve_csp_d2     : upstream ms_solve(depth=2) CSP/probability solver
 *
 * Outputs a single JSON object to stdout with full action trace and final board state.
 */

#include <stdint.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "minesolve.h"
#include "board.h"

/* Deterministic SplitMix64 PRNG (zero libc rand() usage) */
static uint64_t rng_state = 0;

static uint64_t splitmix64_next(void) {
    uint64_t z = (rng_state += 0x9e3779b97f4a7c15ULL);
    z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
    z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
    return z ^ (z >> 31);
}

static void generate_seeded_board(
    MsBoard* truth,
    int32_t w,
    int32_t h,
    int32_t mines,
    bool wrapping,
    uint64_t seed,
    int32_t start_r,
    int32_t start_c
) {
    board_init(truth, w, h, mines, wrapping);
    rng_state = seed;

    int32_t total = w * h;
    int32_t candidates[MS_MAX_SQUARES];
    int32_t cand_count = 0;

    for (int32_t r = 0; r < h; r++) {
        for (int32_t c = 0; c < w; c++) {
            int32_t idx = r * w + c;
            int32_t dr = abs(r - start_r);
            int32_t dc = abs(c - start_c);
            if (wrapping) {
                if (dr > h / 2) dr = h - dr;
                if (dc > w / 2) dc = w - dc;
            }
            /* Keep 3x3 opening safe around first click */
            if (dr <= 1 && dc <= 1) continue;
            candidates[cand_count++] = idx;
        }
    }

    if (mines > cand_count) {
        fprintf(stderr, "ERROR: too many mines (%d) for candidate count (%d)\n", mines, cand_count);
        exit(2);
    }

    /* Partial Fisher-Yates shuffle */
    for (int32_t i = 0; i < mines; i++) {
        int32_t j = i + (int32_t)(splitmix64_next() % (uint64_t)(cand_count - i));
        int32_t tmp = candidates[i];
        candidates[i] = candidates[j];
        candidates[j] = tmp;
        truth->mines[candidates[i]] = true;
    }

    truth->mine_count = mines;
    truth->unrevealed_c = total;

    for (int32_t i = 0; i < total; i++) {
        truth->hint[i] = 0;
        truth->revealed[i] = false;
        int32_t adj[8];
        int32_t adj_c = get_adjacent(truth, i, adj);
        for (int32_t j = 0; j < adj_c; j++) {
            if (truth->mines[adj[j]]) truth->hint[i]++;
        }
    }
}

/* Flood-fill reveal on truth board; returns false if idx is a mine */
static bool reveal_cell(MsBoard* truth, MsBoard* view, int32_t idx) {
    if (truth->revealed[idx]) return true;
    if (truth->mines[idx]) {
        return false;
    }

    int32_t queue[MS_MAX_SQUARES];
    int32_t qhead = 0, qtail = 0;
    queue[qtail++] = idx;
    truth->revealed[idx] = true;
    truth->unrevealed_c--;
    view->revealed[idx] = true;
    view->hint[idx] = truth->hint[idx];
    view->unrevealed_c--;

    while (qhead < qtail) {
        int32_t cur = queue[qhead++];
        if (truth->hint[cur] == 0) {
            int32_t adj[8];
            int32_t adj_c = get_adjacent(truth, cur, adj);
            for (int32_t j = 0; j < adj_c; j++) {
                int32_t nb = adj[j];
                if (!truth->revealed[nb] && !truth->mines[nb]) {
                    truth->revealed[nb] = true;
                    truth->unrevealed_c--;
                    view->revealed[nb] = true;
                    view->hint[nb] = truth->hint[nb];
                    view->unrevealed_c--;
                    queue[qtail++] = nb;
                }
            }
        }
    }
    return true;
}

/* Baseline policy: local single-cell deduction + lowest-index fallback guess */
static int32_t pick_baseline_move(MsBoard* view, bool* flagged, bool* is_guess) {
    int32_t total = view->w * view->h;
    bool progress = true;
    while (progress) {
        progress = false;
        for (int32_t i = 0; i < total; i++) {
            if (!view->revealed[i]) continue;
            int32_t adj[8];
            int32_t adj_c = get_adjacent(view, i, adj);
            int32_t flag_c = 0;
            int32_t unk_c = 0;
            for (int32_t j = 0; j < adj_c; j++) {
                int32_t nb = adj[j];
                if (!view->revealed[nb]) {
                    if (flagged[nb]) flag_c++;
                    else unk_c++;
                }
            }
            if (unk_c > 0 && view->hint[i] == flag_c + unk_c) {
                for (int32_t j = 0; j < adj_c; j++) {
                    int32_t nb = adj[j];
                    if (!view->revealed[nb] && !flagged[nb]) {
                        flagged[nb] = true;
                        progress = true;
                    }
                }
            }
        }
    }

    /* Rule 1: reveal lowest-index safe neighbor where hint == flagged */
    for (int32_t i = 0; i < total; i++) {
        if (!view->revealed[i]) continue;
        int32_t adj[8];
        int32_t adj_c = get_adjacent(view, i, adj);
        int32_t flag_c = 0;
        for (int32_t j = 0; j < adj_c; j++) {
            if (!view->revealed[adj[j]] && flagged[adj[j]]) flag_c++;
        }
        if (view->hint[i] == flag_c) {
            int32_t best = -1;
            for (int32_t j = 0; j < adj_c; j++) {
                int32_t nb = adj[j];
                if (!view->revealed[nb] && !flagged[nb]) {
                    if (best < 0 || nb < best) best = nb;
                }
            }
            if (best >= 0) {
                *is_guess = false;
                return best;
            }
        }
    }

    /* Fallback: pick lowest-index unrevealed, unflagged square */
    for (int32_t i = 0; i < total; i++) {
        if (!view->revealed[i] && !flagged[i]) {
            *is_guess = true;
            return i;
        }
    }
    /* Last resort if over-flagged (impossible in sound single-cell rules) */
    for (int32_t i = 0; i < total; i++) {
        if (!view->revealed[i]) {
            *is_guess = true;
            return i;
        }
    }
    return -1;
}

int main(int argc, char** argv) {
    if (argc != 8) {
        fprintf(stderr, "Usage: %s <w> <h> <mines> <wrap:0|1> <seed> <start_r,start_c> <policy>\n", argv[0]);
        return 1;
    }

    int32_t w = atoi(argv[1]);
    int32_t h = atoi(argv[2]);
    int32_t mines = atoi(argv[3]);
    bool wrapping = (atoi(argv[4]) != 0);
    uint64_t seed = strtoull(argv[5], NULL, 10);
    int32_t start_r = 0, start_c = 0;
    if (sscanf(argv[6], "%d,%d", &start_r, &start_c) != 2) {
        fprintf(stderr, "Invalid start_r,start_c: %s\n", argv[6]);
        return 1;
    }
    const char* policy = argv[7];
    bool is_tas = (strcmp(policy, "minesolve_csp_d2") == 0);
    if (!is_tas && strcmp(policy, "baseline_local_rules") != 0) {
        fprintf(stderr, "Unknown policy: %s\n", policy);
        return 1;
    }

    static MsBoard truth;
    static MsBoard view;
    static bool flagged[MS_MAX_SQUARES];
    static double p_out[MS_MAX_SQUARES];
    static int32_t actions[MS_MAX_SQUARES];

    memset(flagged, 0, sizeof(flagged));
    generate_seeded_board(&truth, w, h, mines, wrapping, seed, start_r, start_c);
    ms_board_init(&view, w, h, mines, wrapping);

    int32_t total = w * h;
    int32_t safe_total = total - mines;
    int32_t action_count = 0;
    int32_t forced_safe_moves = 0;
    int32_t guesses = 0;
    int32_t solver_fallbacks = 0;
    int32_t mines_hit = 0;
    bool alive = true;
    double last_p_loss = 0.0;

    /* Shared opening click */
    int32_t first_idx = start_r * w + start_c;
    actions[action_count++] = first_idx;
    forced_safe_moves++;
    alive = reveal_cell(&truth, &view, first_idx);

    while (alive && view.unrevealed_c > mines) {
        int32_t move = -1;
        bool is_guess = false;

        if (!is_tas) {
            move = pick_baseline_move(&view, flagged, &is_guess);
            last_p_loss = is_guess ? -1.0 : 0.0;
        } else {
            MsResult res;
            MsStatus st = ms_solve(&view, 2, &res, p_out);
            if (st == MS_ERR_COMPUTATIONAL_LIMIT || st == MS_ERR_INTERNAL_LIMIT || st == MS_ERR_UNKNOWN) {
                solver_fallbacks++;
                st = ms_solve(&view, 1, &res, p_out);
            }
            if (st == MS_OK_FALLBACK) {
                solver_fallbacks++;
            }
            if (st != MS_OK && st != MS_OK_FALLBACK) {
                fprintf(stderr, "ms_solve failed with status=%d\n", (int)st);
                return 3;
            }
            move = res.move;
            last_p_loss = res.p_loss;
            if (res.p_loss > 0.0) {
                is_guess = true;
            }
        }

        if (move < 0 || move >= total || view.revealed[move]) {
            fprintf(stderr, "Invalid move chosen: %d\n", move);
            return 4;
        }

        actions[action_count++] = move;
        if (is_guess) guesses++;
        else forced_safe_moves++;

        if (!reveal_cell(&truth, &view, move)) {
            alive = false;
            mines_hit = 1;
            break;
        }
    }

    int32_t safe_revealed = total - view.unrevealed_c;
    bool solved = (alive && safe_revealed == safe_total);
    int32_t hit_r = -1, hit_c = -1;
    if (!alive && action_count > 0) {
        int32_t last_idx = actions[action_count - 1];
        hit_r = last_idx / w;
        hit_c = last_idx % w;
    }

    /* Emit JSON */
    printf("{\n");
    printf("  \"w\": %d,\n", w);
    printf("  \"h\": %d,\n", h);
    printf("  \"mines\": %d,\n", mines);
    printf("  \"wrapping\": %s,\n", wrapping ? "true" : "false");
    printf("  \"seed\": %llu,\n", (unsigned long long)seed);
    printf("  \"policy\": \"%s\",\n", policy);
    printf("  \"solved\": %s,\n", solved ? "true" : "false");
    printf("  \"mines_hit\": %d,\n", mines_hit);
    printf("  \"hit_cell\": [%d, %d],\n", hit_r, hit_c);
    printf("  \"safe_revealed\": %d,\n", safe_revealed);
    printf("  \"safe_total\": %d,\n", safe_total);
    printf("  \"steps\": %d,\n", action_count);
    printf("  \"forced_safe_moves\": %d,\n", forced_safe_moves);
    printf("  \"guesses\": %d,\n", guesses);
    printf("  \"solver_fallbacks\": %d,\n", solver_fallbacks);
    printf("  \"last_p_loss\": %.10f,\n", last_p_loss);
    printf("  \"actions\": [");
    for (int32_t i = 0; i < action_count; i++) {
        int32_t r = actions[i] / w;
        int32_t c = actions[i] % w;
        if (i > 0) printf(", ");
        printf("\"%d,%d\"", r, c);
    }
    printf("],\n");

    /* Final visible board state string (row-major, '.'=unrevealed, '0'-'8'=hint, 'X'=hit mine) */
    printf("  \"final_state\": \"");
    for (int32_t r = 0; r < h; r++) {
        if (r > 0) printf("\\n");
        for (int32_t c = 0; c < w; c++) {
            int32_t idx = r * w + c;
            if (!alive && r == hit_r && c == hit_c) {
                putchar('X');
            } else if (view.revealed[idx]) {
                putchar('0' + view.hint[idx]);
            } else {
                putchar('.');
            }
        }
    }
    printf("\"\n");
    printf("}\n");
    return 0;
}
