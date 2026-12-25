/*
 * net_stub.c: Unreachable link-time stub for get_random_seed().
 *
 * net.c references get_random_seed() inside new_ui(), which is never called
 * by the headless deterministic driver (headless_solve.c passes ui=NULL).
 */
#include <stdio.h>
#include <stdlib.h>

void get_random_seed(void **randseed, int *randseedsize)
{
    (void)randseed;
    (void)randseedsize;
    fprintf(stderr, "unexpected call to get_random_seed in headless mode\n");
    abort();
}
