#include <inttypes.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "reversi/bitboard.h"
#include "reversi/board.h"
#include "reversi/eval.h"
#include "reversi/movegen.h"
#include "reversi/player.h"
#include "reversi/search.h"

typedef struct action_rec {
    int player; /* 1 = Black (agent), 2 = White (opponent) */
    char sq[8];
    int flips;
    int depth;
    int eval;
    uint64_t nodes;
} action_rec;

static bool apply_opening(rv_board *b, const char *csv) {
    if (!csv || strcmp(csv, "-") == 0 || csv[0] == '\0') {
        return true;
    }
    char buf[512];
    strncpy(buf, csv, sizeof(buf) - 1);
    buf[sizeof(buf) - 1] = '\0';

    char *tok = strtok(buf, ",");
    while (tok) {
        int sq = rv_sq_from_str(tok);
        if (sq < 0 || sq >= RV_SQUARES) {
            fprintf(stderr, "invalid opening square: %s\n", tok);
            return false;
        }
        if (!rv_board_play(b, sq)) {
            fprintf(stderr, "illegal opening move: %s\n", tok);
            return false;
        }
        tok = strtok(NULL, ",");
    }
    return true;
}

int main(int argc, char **argv) {
    if (argc != 4) {
        fprintf(stderr, "usage: %s <opening_csv|-> <p1_depth:0=greedy,>0=ab> <opp_depth>\n",
                argv[0]);
        return 2;
    }
    const char *opening = argv[1];
    int p1_depth = atoi(argv[2]);
    int opp_depth = atoi(argv[3]);

    rv_board b;
    rv_board_init(&b);
    if (!apply_opening(&b, opening)) {
        return 3;
    }

    action_rec actions[128];
    int n_actions = 0;
    int passes = 0;
    int p1_turns = 0;
    int p2_turns = 0;
    uint64_t p1_nodes = 0;
    uint64_t p2_nodes = 0;
    int p1_eval_last = 0;

    while (!rv_board_is_over(&b) && n_actions < 128) {
        int player = (b.side == RV_BLACK) ? 1 : 2;
        int depth = (player == 1) ? p1_depth : opp_depth;
        rv_bb moves = rv_board_moves(&b);

        action_rec rec;
        memset(&rec, 0, sizeof(rec));
        rec.player = player;
        rec.depth = depth;

        if (moves == 0) {
            strcpy(rec.sq, "pass");
            rec.flips = 0;
            rec.eval = 0;
            rec.nodes = 1;
            rv_board_pass(&b);
            passes++;
        } else {
            int chosen = RV_PASS;
            if (depth == 0) {
                chosen = rv_pick_greedy(&b);
                rec.nodes = (uint64_t)rv_popcount(moves);
                rec.eval = rv_popcount(rv_flips(b.own, b.opp, chosen));
            } else {
                rv_search_result sr;
                rv_search_clear_tt();
                rv_search(&b, depth, &sr);
                chosen = sr.move;
                rec.nodes = sr.nodes;
                rec.eval = sr.score;
            }
            if (chosen == RV_PASS) {
                strcpy(rec.sq, "pass");
                rec.flips = 0;
                rv_board_pass(&b);
                passes++;
            } else {
                int flips = rv_popcount(rv_flips(b.own, b.opp, chosen));
                rv_sq_to_str(chosen, rec.sq);
                rec.flips = flips;
                if (!rv_board_play(&b, chosen)) {
                    fprintf(stderr, "engine produced illegal move: %s\n", rec.sq);
                    return 4;
                }
            }
        }

        if (player == 1) {
            p1_turns++;
            p1_nodes += rec.nodes;
            p1_eval_last = rec.eval;
        } else {
            p2_turns++;
            p2_nodes += rec.nodes;
        }
        actions[n_actions++] = rec;
    }

    int black_count = rv_board_count(&b, RV_BLACK);
    int white_count = rv_board_count(&b, RV_WHITE);
    int empties = rv_board_empties(&b);
    rv_bb black_bb = rv_board_bits(&b, RV_BLACK);
    rv_bb white_bb = rv_board_bits(&b, RV_WHITE);

    const char *outcome = (black_count > white_count)   ? "win"
                          : (black_count < white_count) ? "loss"
                                                        : "draw";
    int winner = (black_count > white_count) ? 1 : (black_count < white_count) ? 2 : 0;

    printf("{\"actions\":[");
    for (int i = 0; i < n_actions; i++) {
        if (i > 0) {
            putchar(',');
        }
        printf("{\"p\":%d,\"sq\":\"%s\",\"flips\":%d,\"d\":%d,\"eval\":%d,\"nodes\":%" PRIu64 "}",
               actions[i].player, actions[i].sq, actions[i].flips, actions[i].depth,
               actions[i].eval, actions[i].nodes);
    }
    printf("],\"outcome\":\"%s\",\"winner\":%d,\"plies\":%d,\"passes\":%d,"
           "\"p1_turns\":%d,\"p2_turns\":%d,\"p1_nodes\":%" PRIu64 ",\"p2_nodes\":%" PRIu64 ","
           "\"total_nodes\":%" PRIu64 ",\"p1_eval_last\":%d,"
           "\"final_state\":{\"black\":\"0x%016" PRIx64 "\",\"white\":\"0x%016" PRIx64 "\","
           "\"side\":%d,\"black_count\":%d,\"white_count\":%d,\"empties\":%d}}\n",
           outcome, winner, n_actions, passes, p1_turns, p2_turns, p1_nodes, p2_nodes,
           p1_nodes + p2_nodes, p1_eval_last, (uint64_t)black_bb, (uint64_t)white_bb, (int)b.side,
           black_count, white_count, empties);
    return 0;
}
