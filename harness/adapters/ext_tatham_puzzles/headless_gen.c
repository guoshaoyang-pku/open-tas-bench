/*
 * headless_gen.c: Minimal pure-C headless deterministic generator & solver
 * verifier for Simon Tatham's Portable Puzzle Collection (ghewgill/puzzles).
 *
 * Links against a single puzzle .c file + its *_EXTRA objects + STANDALONE
 * (nullfe.c, random.c, misc.c, malloc.c) with zero GUI dependencies.
 *
 * Usage: headless_gen <seed> [encoded_params]
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "puzzles.h"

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

    solved = thegame.execute_move(orig, solve_move);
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

    printf("GAME=%s\n", thegame.htmlhelp_topic);
    printf("SEED=%s\n", seed);
    printf("PARAMS=%s\n", encoded_params);
    printf("DESC=%s\n", desc);
    printf("GAME_ID=%s:%s\n", encoded_params, desc);
    printf("STATUS_ORIG=%d\n", status_orig);
    printf("STATUS_SOLVED=%d\n", status_solved);
    printf("SOLVE_MOVE=%s\n", solve_move);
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
