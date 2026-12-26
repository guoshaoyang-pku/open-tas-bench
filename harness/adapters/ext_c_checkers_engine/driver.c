#define _POSIX_C_SOURCE 200809L
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>

#include "upstream/src/engine/board_search.c"

typedef struct {
    unsigned long long p1;
    unsigned long long p2;
    unsigned long long p1k;
    unsigned long long p2k;
    int player;
    int forced_pos;
} PosState;

static int popcount64(unsigned long long x) {
    return __builtin_popcountll(x);
}

static int states_equal(const PosState* a, const PosState* b) {
    return a->p1 == b->p1 && a->p2 == b->p2 &&
           a->p1k == b->p1k && a->p2k == b->p2k &&
           a->player == b->player && a->forced_pos == b->forced_pos;
}

static int count_occurrences(const PosState* hist, int len, const PosState* cur) {
    int c = 0;
    for (int i = 0; i < len; i++) {
        if (states_equal(&hist[i], cur)) c++;
    }
    return c;
}

static void reset_engine_globals(void) {
    GAME_HISTORY_LEN = 0;
    LAST_TOTAL_PIECES = -1;
}

static void print_usage(const char* prog) {
    fprintf(stderr,
        "Usage: %s <p1_hex> <p2_hex> <p1k_hex> <p2k_hex> <player> <p1_depth> <p2_depth> <max_plies>\n",
        prog);
}

int main(int argc, char** argv) {
    if (argc != 9) {
        print_usage(argv[0]);
        return 2;
    }

    unsigned long long p1  = strtoull(argv[1], NULL, 0);
    unsigned long long p2  = strtoull(argv[2], NULL, 0);
    unsigned long long p1k = strtoull(argv[3], NULL, 0);
    unsigned long long p2k = strtoull(argv[4], NULL, 0);
    int player    = atoi(argv[5]);
    int p1_depth  = atoi(argv[6]);
    int p2_depth  = atoi(argv[7]);
    int max_plies = atoi(argv[8]);

    if (player != 1 && player != 2) {
        fprintf(stderr, "Invalid player: %d\n", player);
        return 2;
    }

    reset_engine_globals();

    char* offsets = compute_offsets();
    int moves[96];
    int forced_pos = -1;
    int ply = 0;
    int quiet_plies = 0;
    int p1_captures = 0;
    int p2_captures = 0;
    int p1_promotions = 0;
    int p2_promotions = 0;
    unsigned long long p1_nodes = 0;
    unsigned long long p2_nodes = 0;
    unsigned long long total_nodes = 0;
    int p1_eval_last = 0;
    int p1_turns = 0;
    int p2_turns = 0;

    int hist_cap = max_plies + 16;
    PosState* hist = (PosState*)calloc((size_t)hist_cap, sizeof(PosState));
    int hist_len = 0;

    const char* outcome = "draw";
    const char* reason = "max_plies";
    int winner = 0;

    printf("{\"actions\":[");
    int first_action = 1;

    while (ply < max_plies) {
        if ((p1 | p1k) == 0ULL) {
            winner = 2;
            outcome = "loss";
            reason = "no_pieces";
            break;
        }
        if ((p2 | p2k) == 0ULL) {
            winner = 1;
            outcome = "win";
            reason = "no_pieces";
            break;
        }

        PosState cur = {p1, p2, p1k, p2k, player, forced_pos};
        if (forced_pos < 0 && count_occurrences(hist, hist_len, &cur) >= 2) {
            winner = 0;
            outcome = "draw";
            reason = "threefold_repetition";
            break;
        }
        if (forced_pos < 0 && hist_len < hist_cap) {
            hist[hist_len++] = cur;
        }

        struct set* piece_loc = get_piece_locations((long long)p1, (long long)p2, (long long)p1k, (long long)p2k);
        int jump = 0;
        int num_moves = (forced_pos >= 0)
            ? generate_moves((long long)p1, (long long)p2, (long long)p1k, (long long)p2k,
                             forced_pos, &moves[0], offsets, True)
            : generate_all_moves((long long)p1, (long long)p2, (long long)p1k, (long long)p2k,
                                 player, &moves[0], piece_loc, offsets, &jump);
        free(piece_loc);

        if (num_moves <= 0) {
            winner = (player == 1) ? 2 : 1;
            outcome = (winner == 1) ? "win" : "loss";
            reason = "no_legal_moves";
            break;
        }

        int depth = (player == 1) ? p1_depth : p2_depth;
        int from = moves[0];
        int to = moves[1];
        int eval_score = 0;
        unsigned long long nodes = 0;

        if (num_moves == 1) {
            /* Single forced move: deterministic without wasted search, still valid */
            from = moves[0];
            to = moves[1];
            nodes = 1;
        } else {
            struct search_info* si = start_board_search(
                (long long)p1, (long long)p2, (long long)p1k, (long long)p2k,
                player, 1000000.0f, depth, forced_pos
            );
            int packed = si->best_move;
            from = (packed >> 8) & 0xFF;
            to = packed & 0xFF;
            eval_score = si->eval;
            nodes = (unsigned long long)si->evaler->nodes;
            end_board_search(si->evaler);
            free(si);

            /* Verify returned move is in legal list; fallback only if invalid */
            int found = 0;
            for (int i = 0; i < num_moves; i++) {
                if (moves[2 * i] == from && moves[2 * i + 1] == to) {
                    found = 1;
                    break;
                }
            }
            if (!found) {
                fprintf(stderr, "ERROR: engine returned illegal move %d->%d at ply %d\n", from, to, ply);
                free(hist);
                free(offsets);
                return 3;
            }
        }

        total_nodes += nodes;
        if (player == 1) {
            p1_nodes += nodes;
            p1_eval_last = eval_score;
            p1_turns++;
        } else {
            p2_nodes += nodes;
            p2_turns++;
        }

        long long lp1 = (long long)p1, lp2 = (long long)p2;
        long long lp1k = (long long)p1k, lp2k = (long long)p2k;
        int piece_type = get_piece_at_location(lp1, lp2, lp1k, lp2k, from);
        int captured = update_board(&lp1, &lp2, &lp1k, &lp2k, from, to);
        int next_player = get_next_board_state(lp1, lp2, lp1k, lp2k, from, to, player, piece_type, offsets);

        p1 = (unsigned long long)lp1;
        p2 = (unsigned long long)lp2;
        p1k = (unsigned long long)lp1k;
        p2k = (unsigned long long)lp2k;

        int promoted = 0;
        if (piece_type == 1 && to < 8) {
            promoted = 1;
            p1_promotions++;
        } else if (piece_type == 2 && to > 55) {
            promoted = 1;
            p2_promotions++;
        }

        int is_jump = (captured != 0) ? 1 : 0;
        if (is_jump) {
            if (player == 1) p1_captures++;
            else p2_captures++;
            quiet_plies = 0;
        } else if (piece_type <= 2) {
            quiet_plies = 0;
        } else {
            quiet_plies++;
        }

        int next_forced = (next_player == player) ? to : -1;

        if (!first_action) printf(",");
        first_action = 0;
        printf("{\"p\":%d,\"from\":%d,\"to\":%d,\"cap\":%d,\"promo\":%d,\"cont\":%d,\"d\":%d,\"eval\":%d,\"nodes\":%llu}",
               player, from, to, is_jump, promoted, (next_forced >= 0) ? 1 : 0, depth, eval_score, nodes);

        player = next_player;
        forced_pos = next_forced;
        ply++;

        if (quiet_plies >= 40) {
            winner = 0;
            outcome = "draw";
            reason = "quiet_40_plies";
            break;
        }
    }

    int p1_men = popcount64(p1);
    int p1_kings = popcount64(p1k);
    int p2_men = popcount64(p2);
    int p2_kings = popcount64(p2k);

    printf("],");
    printf("\"outcome\":\"%s\",", outcome);
    printf("\"reason\":\"%s\",", reason);
    printf("\"winner\":%d,", winner);
    printf("\"plies\":%d,", ply);
    printf("\"p1_turns\":%d,\"p2_turns\":%d,", p1_turns, p2_turns);
    printf("\"p1_nodes\":%llu,\"p2_nodes\":%llu,\"total_nodes\":%llu,", p1_nodes, p2_nodes, total_nodes);
    printf("\"p1_captures\":%d,\"p2_captures\":%d,", p1_captures, p2_captures);
    printf("\"p1_promotions\":%d,\"p2_promotions\":%d,", p1_promotions, p2_promotions);
    printf("\"p1_eval_last\":%d,", p1_eval_last);
    printf("\"final_state\":{");
    printf("\"p1\":\"0x%016llx\",\"p2\":\"0x%016llx\",\"p1k\":\"0x%016llx\",\"p2k\":\"0x%016llx\",", p1, p2, p1k, p2k);
    printf("\"player\":%d,\"forced_pos\":%d,", player, forced_pos);
    printf("\"p1_men\":%d,\"p1_kings\":%d,\"p2_men\":%d,\"p2_kings\":%d", p1_men, p1_kings, p2_men, p2_kings);
    printf("}}\n");

    free(hist);
    free(offsets);
    return 0;
}
