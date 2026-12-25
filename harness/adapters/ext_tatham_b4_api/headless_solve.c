/*
 * headless_solve.c: Minimal pure-C headless deterministic API solver driver
 * for Simon Tatham's Portable Puzzle Collection (ghewgill/puzzles) puzzles
 * that lack an upstream STANDALONE_SOLVER CLI target.
 *
 * Calls thegame.new_desc(), thegame.new_game(), thegame.solve(),
 * thegame.execute_move(), and asserts thegame.status(solved) == +1.
 *
 * Upstream quirk handling (zero upstream source modification):
 *   - undead: execute_move() only sets state->solved = TRUE when 'S' is absent
 *     (cheated/solver flag), so replay the solve move without the leading 'S'.
 *   - rect: execute_move() returns early on 'S' without updating completed,
 *     so replay each '1' bit in the 'S' payload as V<x>,<y> / H<x>,<y> moves.
 *
 * Usage: headless_solve <seed> [encoded_params]
 */
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "puzzles.h"

static game_state *replay_rect_edges(const game_state *orig,
                                     const char *encoded_params,
                                     const char *solve_move)
{
    int w = 0, h = 0, x, y;
    const char *ptr = solve_move + 1;
    game_state *cur = thegame.execute_move(orig, solve_move);
    char mv[64];

    if (cur && thegame.status(cur) == +1)
        return cur;
    if (cur)
        thegame.free_game(cur);

    if (sscanf(encoded_params, "%dx%d", &w, &h) != 2 || w <= 0 || h <= 0)
        return NULL;

    cur = thegame.dup_game(orig);
    for (y = 0; y < h && *ptr; y++) {
        for (x = 1; x < w && *ptr; x++, ptr++) {
            if (*ptr == '1') {
                game_state *next;
                snprintf(mv, sizeof(mv), "V%d,%d", x, y);
                next = thegame.execute_move(cur, mv);
                thegame.free_game(cur);
                if (!next)
                    return NULL;
                cur = next;
            }
        }
    }
    for (y = 1; y < h && *ptr; y++) {
        for (x = 0; x < w && *ptr; x++, ptr++) {
            if (*ptr == '1') {
                game_state *next;
                snprintf(mv, sizeof(mv), "H%d,%d", x, y);
                next = thegame.execute_move(cur, mv);
                thegame.free_game(cur);
                if (!next)
                    return NULL;
                cur = next;
            }
        }
    }
    return cur;
}

int main(int argc, char **argv)
{
    const char *seed;
    const char *param_str = NULL;
    game_params *p;
    char *encoded_params;
    random_state *rs;
    char *aux = NULL;
    char *desc;
    char *err = NULL;
    game_state *orig, *solved;
    char *solve_move;
    const char *applied_move;
    int status_orig, status_solved;

    if (argc < 2 || argc > 3) {
        fprintf(stderr, "usage: %s <seed> [encoded_params]\n", argv[0]);
        return 1;
    }

    seed = argv[1];
    if (argc == 3 && argv[2][0] != '\0') {
        param_str = argv[2];
    }

    p = thegame.default_params();
    if (param_str) {
        thegame.decode_params(p, param_str);
        err = thegame.validate_params(p, TRUE);
        if (err) {
            fprintf(stderr, "invalid params '%s': %s\n", param_str, err);
            thegame.free_params(p);
            return 1;
        }
    }

    encoded_params = thegame.encode_params(p, FALSE);
    rs = random_new(seed, (int)strlen(seed));
    desc = thegame.new_desc(p, rs, &aux, FALSE);
    random_free(rs);

    err = thegame.validate_desc(p, desc);
    if (err) {
        fprintf(stderr, "generated invalid desc: %s\n", err);
        sfree(desc);
        if (aux) sfree(aux);
        sfree(encoded_params);
        thegame.free_params(p);
        return 1;
    }

    orig = thegame.new_game(NULL, p, desc);
    status_orig = thegame.status(orig);

    solve_move = thegame.solve(orig, orig, aux, &err);
    if (!solve_move) {
        fprintf(stderr, "solve failed: %s\n", err ? err : "unknown error");
        thegame.free_game(orig);
        sfree(desc);
        if (aux) sfree(aux);
        sfree(encoded_params);
        thegame.free_params(p);
        return 1;
    }

    applied_move = solve_move;
    if (strcmp(thegame.htmlhelp_topic, "undead") == 0 &&
        solve_move[0] == 'S' && solve_move[1] == ';') {
        applied_move = solve_move + 2;
        solved = thegame.execute_move(orig, applied_move);
    } else if (strcmp(thegame.htmlhelp_topic, "rectangles") == 0 &&
               solve_move[0] == 'S') {
        solved = replay_rect_edges(orig, encoded_params, solve_move);
    } else {
        solved = thegame.execute_move(orig, applied_move);
    }

    if (!solved) {
        fprintf(stderr, "execute_move(solve_move) returned NULL\n");
        sfree(solve_move);
        thegame.free_game(orig);
        sfree(desc);
        if (aux) sfree(aux);
        sfree(encoded_params);
        thegame.free_params(p);
        return 1;
    }
    status_solved = thegame.status(solved);
    assert(status_solved == +1);

    printf("GAME=%s\n", thegame.htmlhelp_topic);
    printf("SEED=%s\n", seed);
    printf("PARAMS=%s\n", encoded_params);
    printf("DESC=%s\n", desc);
    printf("GAME_ID=%s:%s\n", encoded_params, desc);
    printf("STATUS_ORIG=%d\n", status_orig);
    printf("STATUS_SOLVED=%d\n", status_solved);
    printf("SOLVE_MOVE=%s\n", applied_move);
    if (thegame.can_format_as_text_ever &&
        thegame.can_format_as_text_now(p) &&
        thegame.text_format) {
        char *txt = thegame.text_format(solved);
        if (txt) {
            printf("TEXT_BEGIN\n%sTEXT_END\n", txt);
            sfree(txt);
        }
    }

    sfree(solve_move);
    thegame.free_game(solved);
    thegame.free_game(orig);
    sfree(desc);
    if (aux) sfree(aux);
    sfree(encoded_params);
    thegame.free_params(p);
    return status_solved == +1 ? 0 : 2;
}
