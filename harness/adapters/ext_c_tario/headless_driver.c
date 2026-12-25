/*
 * Headless deterministic TRUE-TAS driver & frame-exact speedrun solver
 * for jcaldwell-labs/tario (commit 391cdd616ff295a63a64883bc42790a25ecfd235, MIT).
 *
 * Links directly against unmodified upstream src/player.c and src/level.c.
 * Replicates exact check_collisions() and respawn_player() logic from src/game.c
 * at fixed 60 Hz (dt = 1.0f / 60.0f) with zero terminal, clock, or RNG calls.
 */
#include "level.h"
#include "player.h"

#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define FIXED_DT (1.0f / 60.0f)
#define SPAWN_X 5.0f
#define SPAWN_Y (LEVEL_HEIGHT - 10.0f)
#define MAX_TICKS 4096

/* Action bitmask */
#define ACT_LEFT  1
#define ACT_RIGHT 2
#define ACT_JUMP  4

/* 6-action discrete alphabet */
static const uint8_t ACTIONS[6] = {
    0,                     /* 0: N  */
    ACT_LEFT,              /* 1: L  */
    ACT_RIGHT,             /* 2: R  */
    ACT_JUMP,              /* 3: J  */
    ACT_LEFT | ACT_JUMP,   /* 4: LJ */
    ACT_RIGHT | ACT_JUMP   /* 5: RJ */
};

static const char *ACTION_NAMES[6] = {"N", "L", "R", "J", "LJ", "RJ"};

typedef struct {
    Player player;
    Level level;
    float spawn_x;
    float spawn_y;
    bool victory;
    int ticks;
    int deaths;
    int first_death_tick;
    int total_coins;
    bool prev_jump_held;
} Sim;

static int count_coins(const Level *level) {
    int c = 0;
    for (int y = 0; y < LEVEL_HEIGHT; y++) {
        for (int x = 0; x < LEVEL_WIDTH; x++) {
            if (level->tiles[y][x] == TILE_COIN) c++;
        }
    }
    return c;
}

static void sim_init(Sim *s) {
    memset(s, 0, sizeof(*s));
    level_init(&s->level);
    s->spawn_x = SPAWN_X;
    s->spawn_y = SPAWN_Y;
    player_init(&s->player, s->spawn_x, s->spawn_y);
    s->victory = false;
    s->ticks = 0;
    s->deaths = 0;
    s->first_death_tick = -1;
    s->total_coins = count_coins(&s->level);
    s->prev_jump_held = false;
}

static void sim_respawn(Sim *s) {
    int saved_lives = s->player.lives;
    int saved_coins = s->player.coins_collected;
    player_init(&s->player, s->spawn_x, s->spawn_y);
    s->player.lives = saved_lives;
    s->player.coins_collected = saved_coins;
}

/* Verbatim port of check_collisions() from src/game.c */
static void sim_check_collisions(Sim *s) {
    Player *p = &s->player;
    Level *level = &s->level;

    if (p->is_dead)
        return;

    bool was_on_ground = p->on_ground;
    p->on_ground = false;

    int player_bottom = (int)(p->y + 1);
    int player_x = (int)p->x;

    if (player_bottom >= 0 && player_bottom < LEVEL_HEIGHT) {
        if (level_is_solid(level, player_x, player_bottom) && p->vel_y >= 0) {
            p->y = (float)(player_bottom - 1);
            p->vel_y = 0;
            p->on_ground = true;
        }
    }

    if (!p->on_ground && p->vel_y >= 0) {
        int check_y = (int)(p->y + 0.5f);
        if (level_is_platform(level, player_x, check_y + 1) && p->y < check_y + 1) {
            p->y = (float)check_y;
            p->vel_y = 0;
            p->on_ground = true;
        }
    }

    if (p->on_ground && !was_on_ground) {
        p->coyote_timer = 0.0f;
        if (p->jump_buffer_timer > 0.0f) {
            player_jump_press(p);
        }
    }

    if (was_on_ground && !p->on_ground) {
        p->coyote_timer = 0.0f;
    }

    if (player_bottom >= LEVEL_HEIGHT) {
        player_kill(p);
        return;
    }

    int player_top = (int)p->y;
    if (player_top >= 0 && level_is_solid(level, player_x, player_top) &&
        p->vel_y < 0) {
        p->vel_y = 0;
        p->y = (float)(player_top + 1);
    }

    int player_y = (int)p->y;
    int player_left = (int)(p->x - 0.5f);
    int player_right = (int)(p->x + 0.5f);

    if (level_is_solid(level, player_left, player_y) && p->vel_x < 0) {
        p->vel_x = 0;
        p->x = player_left + 1.5f;
    }
    if (level_is_solid(level, player_right, player_y) && p->vel_x > 0) {
        p->vel_x = 0;
        p->x = player_right - 0.5f;
    }

    if (level_is_deadly(level, player_x, player_y) ||
        level_is_deadly(level, player_x, player_bottom)) {
        player_kill(p);
        return;
    }

    if (level_is_goal(level, player_x, player_y) ||
        level_is_goal(level, player_x, player_top)) {
        s->victory = true;
    }

    if (level_is_coin(level, player_x, player_y)) {
        level_collect_coin(level, player_x, player_y);
        p->coins_collected++;
    }
    if (level_is_coin(level, player_x, player_top)) {
        level_collect_coin(level, player_x, player_top);
        p->coins_collected++;
    }
}

static void sim_step(Sim *s, uint8_t mask) {
    bool was_dead = s->player.is_dead;

    /* Apply input before update */
    if ((mask & ACT_LEFT) && !(mask & ACT_RIGHT)) {
        player_move_left(&s->player);
    } else if ((mask & ACT_RIGHT) && !(mask & ACT_LEFT)) {
        player_move_right(&s->player);
    }

    bool jump_now = (mask & ACT_JUMP) != 0;
    if (jump_now && !s->prev_jump_held) {
        player_jump_press(&s->player);
    } else if (!jump_now && s->prev_jump_held) {
        player_jump_release(&s->player);
    }
    s->prev_jump_held = jump_now;

    /* Replicate game_update() */
    if (player_can_respawn(&s->player)) {
        if (s->player.lives > 0) {
            sim_respawn(s);
        }
    }

    player_update(&s->player, FIXED_DT);
    sim_check_collisions(s);
    s->ticks++;

    if (!was_dead && s->player.is_dead) {
        s->deaths++;
        if (s->first_death_tick < 0) s->first_death_tick = s->ticks;
    }
}

static uint32_t f2u(float v) {
    uint32_t u;
    memcpy(&u, &v, sizeof(u));
    return u;
}

static int parse_action(const char *tok) {
    for (int i = 0; i < 6; i++) {
        if (strcmp(tok, ACTION_NAMES[i]) == 0) return i;
    }
    return -1;
}

/* Mode: replay [trace] */
static int mode_replay(bool emit_trace) {
    Sim sim;
    sim_init(&sim);

    char tok[16];
    while (scanf("%15s", tok) == 1) {
        int a = parse_action(tok);
        if (a < 0) {
            fprintf(stderr, "invalid action token: %s\n", tok);
            return 2;
        }
        sim_step(&sim, ACTIONS[a]);
        if (emit_trace) {
            printf("T %d %08x %08x %08x %08x %08x %08x %d %d %d %d %d %d\n",
                   sim.ticks,
                   f2u(sim.player.x), f2u(sim.player.y),
                   f2u(sim.player.vel_x), f2u(sim.player.vel_y),
                   f2u(sim.player.coyote_timer), f2u(sim.player.jump_buffer_timer),
                   sim.player.on_ground ? 1 : 0,
                   sim.player.is_dead ? 1 : 0,
                   sim.victory ? 1 : 0,
                   sim.player.coins_collected,
                   sim.deaths,
                   (int)sim.player.anim_state);
        }
        if (sim.victory) break;
    }

    int score = (sim.victory ? 100000 : 0) - sim.ticks + sim.player.coins_collected * 100 - sim.deaths * 10000;
    printf("SUMMARY victory=%d ticks=%d deaths=%d first_death_tick=%d coins=%d total_coins=%d x=%.6f y=%.6f vx=%.6f vy=%.6f on_ground=%d coyote=%.6f jbuf=%.6f lives=%d score=%d\n",
           sim.victory ? 1 : 0,
           sim.ticks,
           sim.deaths,
           sim.first_death_tick,
           sim.player.coins_collected,
           sim.total_coins,
           sim.player.x, sim.player.y,
           sim.player.vel_x, sim.player.vel_y,
           sim.player.on_ground ? 1 : 0,
           sim.player.coyote_timer,
           sim.player.jump_buffer_timer,
           sim.player.lives,
           score);
    return 0;
}

/* Beam search solver */
typedef struct {
    Sim sim;
    int parent;
    uint8_t action_idx;
    float score;
} Node;

#define MAX_BEAM 2000
#define MAX_STEPS 1600
#define HASH_BUCKETS 16384

static uint8_t action_history[MAX_STEPS][MAX_BEAM];
static int parent_history[MAX_STEPS][MAX_BEAM];

static uint32_t state_key(const Sim *s, bool want_coins) {
    int qx = (int)floorf(s->player.x * 4.0f);
    int qy = (int)floorf(s->player.y * 4.0f);
    int qvy = (int)floorf(s->player.vel_y * 0.5f);
    int qvx = (int)floorf(s->player.vel_x * 0.5f);
    uint32_t h = 2166136261u;
    h = (h ^ (uint32_t)qx) * 16777619u;
    h = (h ^ (uint32_t)qy) * 16777619u;
    h = (h ^ (uint32_t)qvy) * 16777619u;
    h = (h ^ (uint32_t)qvx) * 16777619u;
    h = (h ^ (uint32_t)(s->player.on_ground ? 1 : 0)) * 16777619u;
    h = (h ^ (uint32_t)(s->prev_jump_held ? 2 : 0)) * 16777619u;
    if (want_coins) {
        h = (h ^ (uint32_t)s->player.coins_collected) * 16777619u;
    }
    return h;
}

static int cmp_node_desc(const void *a, const void *b) {
    const Node *na = (const Node *)a;
    const Node *nb = (const Node *)b;
    if (nb->score > na->score) return 1;
    if (nb->score < na->score) return -1;
    return 0;
}

static int mode_solve(int beam_width, bool want_coins, int max_steps) {
    if (beam_width > MAX_BEAM) beam_width = MAX_BEAM;
    if (max_steps > MAX_STEPS) max_steps = MAX_STEPS;

    Node *curr = malloc(sizeof(Node) * MAX_BEAM);
    Node *cand = malloc(sizeof(Node) * MAX_BEAM * 6);
    int *bucket = malloc(sizeof(int) * HASH_BUCKETS);
    if (!curr || !cand || !bucket) {
        fprintf(stderr, "oom\n");
        free(curr); free(cand); free(bucket);
        return 1;
    }

    sim_init(&curr[0].sim);
    curr[0].parent = -1;
    curr[0].action_idx = 0;
    curr[0].score = curr[0].sim.player.x;
    int curr_n = 1;

    int win_step = -1;
    int win_idx = -1;

    for (int t = 0; t < max_steps; t++) {
        int cand_n = 0;
        memset(bucket, -1, sizeof(int) * HASH_BUCKETS);

        for (int i = 0; i < curr_n; i++) {
            /* Action subset: for any% speedrun, R/RJ/N/J cover everything needed */
            for (int a = 0; a < 6; a++) {
                if (!want_coins && (a == 1 || a == 4)) continue; /* no left needed for any% */
                Sim ns = curr[i].sim;
                sim_step(&ns, ACTIONS[a]);
                if (ns.deaths > 0 || ns.player.is_dead) continue;

                float sc = ns.player.x * 10.0f;
                /* Slight preference for staying higher near goal platform (y~44) */
                if (ns.player.x > 175.0f && ns.player.y < 44.5f) {
                    sc += (46.0f - ns.player.y) * 2.5f;
                }
                if (want_coins) {
                    sc += (float)ns.player.coins_collected * 65.0f;
                    /* Gentle guide to early elevated coin rows */
                    if (ns.player.x >= 9.0f && ns.player.x <= 32.0f && ns.player.y < 44.5f) {
                        sc += (45.0f - ns.player.y) * 4.0f;
                    }
                }
                if (ns.victory) {
                    sc += 1000000.0f;
                }

                uint32_t bk = state_key(&ns, want_coins) & (HASH_BUCKETS - 1);
                int prev_ci = bucket[bk];
                if (prev_ci >= 0) {
                    if (sc > cand[prev_ci].score) {
                        cand[prev_ci].sim = ns;
                        cand[prev_ci].parent = i;
                        cand[prev_ci].action_idx = (uint8_t)a;
                        cand[prev_ci].score = sc;
                    }
                } else {
                    cand[cand_n].sim = ns;
                    cand[cand_n].parent = i;
                    cand[cand_n].action_idx = (uint8_t)a;
                    cand[cand_n].score = sc;
                    bucket[bk] = cand_n;
                    cand_n++;
                }
            }
        }

        if (cand_n == 0) {
            fprintf(stderr, "beam died at tick %d\n", t);
            break;
        }

        qsort(cand, (size_t)cand_n, sizeof(Node), cmp_node_desc);

        /* Record best beam states */
        int keep = cand_n < beam_width ? cand_n : beam_width;
        for (int i = 0; i < keep; i++) {
            curr[i] = cand[i];
            action_history[t][i] = cand[i].action_idx;
            parent_history[t][i] = cand[i].parent;
            if (cand[i].sim.victory && win_step < 0) {
                win_step = t;
                win_idx = i;
            }
        }
        curr_n = keep;

        if (win_step >= 0) break;
    }

    if (win_step < 0) {
        fprintf(stderr, "NO VICTORY FOUND within %d steps (best x=%.3f y=%.3f coins=%d)\n",
                max_steps, curr[0].sim.player.x, curr[0].sim.player.y, curr[0].sim.player.coins_collected);
        free(curr); free(cand); free(bucket);
        return 3;
    }

    /* Reconstruct actions */
    uint8_t seq[MAX_STEPS];
    int len = win_step + 1;
    int idx = win_idx;
    for (int t = win_step; t >= 0; t--) {
        seq[t] = action_history[t][idx];
        idx = parent_history[t][idx];
    }

    printf("ACTIONS ");
    for (int t = 0; t < len; t++) {
        printf("%s%s", t > 0 ? " " : "", ACTION_NAMES[seq[t]]);
    }
    printf("\n");

    const Sim *ws = &curr[win_idx].sim;
    int score = 100000 - ws->ticks + ws->player.coins_collected * 100 - ws->deaths * 10000;
    printf("SUMMARY victory=1 ticks=%d deaths=%d coins=%d total_coins=%d x=%.6f y=%.6f score=%d\n",
           ws->ticks, ws->deaths, ws->player.coins_collected, ws->total_coins, ws->player.x, ws->player.y, score);

    free(curr); free(cand); free(bucket);
    return 0;
}

int main(int argc, char **argv) {
    if (argc < 2) {
        fprintf(stderr, "usage: %s replay [trace] | solve <beam_width> <want_coins:0|1> <max_steps>\n", argv[0]);
        return 1;
    }
    if (strcmp(argv[1], "replay") == 0) {
        bool trace = (argc >= 3 && strcmp(argv[2], "trace") == 0);
        return mode_replay(trace);
    } else if (strcmp(argv[1], "solve") == 0) {
        int bw = (argc >= 3) ? atoi(argv[2]) : 800;
        bool wc = (argc >= 4) ? (atoi(argv[3]) != 0) : false;
        int ms = (argc >= 5) ? atoi(argv[4]) : 1200;
        return mode_solve(bw, wc, ms);
    }
    fprintf(stderr, "unknown mode: %s\n", argv[1]);
    return 1;
}
