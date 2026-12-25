#include "shim/ncurses.h"

#include <setjmp.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define SCREEN_WIDTH   153
#define SCREEN_HEIGHT   38
#define PACMAN_WIDTH    14
#define PACMAN_HEIGHT    7
#define VELOCITY         4
#define MAX_ACTIONS   4096
#define MAX_SUBWINS     64

extern int pacman_upstream_main(void);

typedef enum {
    MODE_NOOP = 0,
    MODE_SCRIPTED = 1,
    MODE_REPLAY = 2
} RunMode;

static WINDOW g_stdscr = { .id = 0, .nlines = SCREEN_HEIGHT, .ncols = SCREEN_WIDTH, .begy = 0, .begx = 0 };
WINDOW *stdscr = &g_stdscr;

static WINDOW g_subwins[MAX_SUBWINS];
static int g_subwin_idx = 0;

static RunMode g_mode = MODE_NOOP;
static uint64_t g_seed = 42;
static uint64_t g_time_calls = 0;
static int g_max_ticks = 2000;

/* Observed from upstream subwin() / wprintw() calls */
static int g_food_x = SCREEN_WIDTH / 2 + 5;
static int g_food_y = SCREEN_HEIGHT / 2 + 2;
static int g_score_good = 0;
static int g_score_bad = 0;
static int g_finished = 0;
static char g_outcome[16] = "timeout";

/* Tracked player position synced with upstream move_good_pacman & keep_inside_screen */
static int g_px = 0;
static int g_py = 0;

/* Action log & replay buffer */
static char g_actions[MAX_ACTIONS + 1];
static int g_action_len = 0;
static const char *g_replay_actions = NULL;
static int g_replay_len = 0;
static int g_replay_pos = 0;
static int g_food_spawns = 0;

/* Trace hash state (simple FNV-1a 64-bit for internal sanity; full SHA-256 computed in Python) */
static uint64_t g_trace_hash = 14695981039346656037ULL;
static jmp_buf g_abort_jmp;

static void trace_mix_int(int v) {
    uint32_t u = (uint32_t)v;
    for (int i = 0; i < 4; i++) {
        g_trace_hash ^= (uint64_t)((u >> (i * 8)) & 0xFFu);
        g_trace_hash *= 1099511628211ULL;
    }
}

static uint64_t splitmix64(uint64_t x) {
    x += 0x9e3779b97f4a7c15ULL;
    x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ULL;
    x = (x ^ (x >> 27)) * 0x94d049bb133111ebULL;
    return x ^ (x >> 31);
}

/* Deterministic seeded time() shim for upstream generate_food(): srand(time(NULL)) */
time_t headless_time(time_t *tloc) {
    uint64_t mixed = splitmix64(g_seed ^ (g_time_calls * 0x517cc1b727220a95ULL));
    time_t val = (time_t)(mixed & 0x7fffffffULL);
    g_time_calls++;
    g_food_spawns++;
    trace_mix_int((int)val);
    if (tloc) *tloc = val;
    return val;
}

WINDOW *initscr(void) { return stdscr; }
int start_color(void) { return 0; }
int init_pair(short pair, short f, short b) { (void)pair; (void)f; (void)b; return 0; }
int raw(void) { return 0; }
int curs_set(int visibility) { (void)visibility; return 0; }
int noecho(void) { return 0; }
int keypad(WINDOW *win, int bf) { (void)win; (void)bf; return 0; }
int bkgd(int ch) { (void)ch; return 0; }
int wbkgd(WINDOW *win, int ch) { (void)win; (void)ch; return 0; }
int refresh(void) { return 0; }
int wrefresh(WINDOW *win) { (void)win; return 0; }
int endwin(void) { return 0; }

WINDOW *subwin(WINDOW *orig, int nlines, int ncols, int begin_y, int begin_x) {
    (void)orig;
    WINDOW *w = &g_subwins[g_subwin_idx];
    g_subwin_idx = (g_subwin_idx + 1) % MAX_SUBWINS;
    w->id = 1;
    w->nlines = nlines;
    w->ncols = ncols;
    w->begy = begin_y;
    w->begx = begin_x;

    /* Upstream food window is uniquely subwin(stdscr, 2, 4, y_food, x_food) */
    if (nlines == 2 && ncols == 4) {
        g_food_y = begin_y;
        g_food_x = begin_x;
    }
    return w;
}

int wprintw(WINDOW *win, const char *fmt, ...) {
    (void)win;
    char buf[256];
    va_list ap;
    va_start(ap, fmt);
    vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);

    int val = 0;
    if (sscanf(buf, "         YOUR SCORE: %d", &val) == 1) {
        g_score_good = val;
    } else if (sscanf(buf, "        ENEMY SCORE: %d", &val) == 1) {
        g_score_bad = val;
    } else if (strstr(buf, "YOU WIN!") != NULL) {
        g_finished = 1;
        strcpy(g_outcome, "win");
    } else if (strstr(buf, "YOU LOSE!") != NULL) {
        g_finished = 1;
        strcpy(g_outcome, "lose");
    }
    return 0;
}

static char choose_scripted_action(void) {
    /*
     * Upstream eat_food(gx, gy, fx, fy) requires:
     *   gx < fx && gx + (PACMAN_WIDTH - 2) >= fx   (i.e. fx - 12 <= gx <= fx - 1)
     *   gy < fy && gy + (PACMAN_HEIGHT - 2) >= fy  (i.e. fy - 5 <= gy <= fy - 1)
     * Since player moves in steps of VELOCITY=4, aim at the hitbox interior.
     */
    int min_x = g_food_x - (PACMAN_WIDTH - 2);
    int max_x = g_food_x - 1;
    int min_y = g_food_y - (PACMAN_HEIGHT - 2);
    int max_y = g_food_y - 1;

    if (min_x < 0) min_x = 0;
    if (max_x > SCREEN_WIDTH - PACMAN_WIDTH) max_x = SCREEN_WIDTH - PACMAN_WIDTH;
    if (min_y < 0) min_y = 0;
    if (max_y > SCREEN_HEIGHT - PACMAN_HEIGHT) max_y = SCREEN_HEIGHT - PACMAN_HEIGHT;

    int dx = 0;
    if (g_px < min_x) dx = min_x - g_px;
    else if (g_px > max_x) dx = g_px - max_x;

    int dy = 0;
    if (g_py < min_y) dy = min_y - g_py;
    else if (g_py > max_y) dy = g_py - max_y;

    if (dx >= dy && dx > 0) {
        return (g_px < min_x) ? 'R' : 'L';
    }
    if (dy > 0) {
        return (g_py < min_y) ? 'D' : 'U';
    }
    return 'N';
}

static void clamp_local_player(void) {
    if (g_px < 0) g_px = 0;
    else if (g_px > SCREEN_WIDTH - PACMAN_WIDTH) g_px = SCREEN_WIDTH - PACMAN_WIDTH;
    if (g_py < 0) g_py = 0;
    else if (g_py > SCREEN_HEIGHT - PACMAN_HEIGHT) g_py = SCREEN_HEIGHT - PACMAN_HEIGHT;
}

int getch(void) {
    if (g_finished) {
        return 0;
    }

    if (g_action_len >= g_max_ticks || g_action_len >= MAX_ACTIONS) {
        strcpy(g_outcome, "timeout");
        longjmp(g_abort_jmp, 1);
    }

    /* Record pre-action state into trace hash */
    trace_mix_int(g_food_x);
    trace_mix_int(g_food_y);
    trace_mix_int(g_score_good);
    trace_mix_int(g_score_bad);
    trace_mix_int(g_px);
    trace_mix_int(g_py);

    char act = 'N';
    if (g_mode == MODE_NOOP) {
        act = 'N';
    } else if (g_mode == MODE_SCRIPTED) {
        act = choose_scripted_action();
    } else if (g_mode == MODE_REPLAY) {
        if (g_replay_pos < g_replay_len) {
            act = g_replay_actions[g_replay_pos++];
        } else {
            act = 'N';
        }
    }

    g_actions[g_action_len++] = act;
    g_actions[g_action_len] = '\0';
    trace_mix_int((int)act);

    int key = 0;
    switch (act) {
        case 'U': key = KEY_UP;    g_py -= VELOCITY; break;
        case 'D': key = KEY_DOWN;  g_py += VELOCITY; break;
        case 'L': key = KEY_LEFT;  g_px -= VELOCITY; break;
        case 'R': key = KEY_RIGHT; g_px += VELOCITY; break;
        default:  key = 0;         break;
    }
    /* Match upstream's next-iteration keep_inside_screen clamp */
    clamp_local_player();
    return key;
}

int main(int argc, char **argv) {
    const char *mode_str = "noop";
    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--mode") == 0 && i + 1 < argc) {
            mode_str = argv[++i];
        } else if (strcmp(argv[i], "--seed") == 0 && i + 1 < argc) {
            g_seed = strtoull(argv[++i], NULL, 10);
        } else if (strcmp(argv[i], "--max-ticks") == 0 && i + 1 < argc) {
            g_max_ticks = atoi(argv[++i]);
        } else if (strcmp(argv[i], "--actions") == 0 && i + 1 < argc) {
            g_replay_actions = argv[++i];
            g_replay_len = (int)strlen(g_replay_actions);
        }
    }

    if (strcmp(mode_str, "baseline") == 0 || strcmp(mode_str, "noop") == 0) {
        g_mode = MODE_NOOP;
    } else if (strcmp(mode_str, "scripted") == 0) {
        g_mode = MODE_SCRIPTED;
    } else if (strcmp(mode_str, "replay") == 0) {
        g_mode = MODE_REPLAY;
    } else {
        fprintf(stderr, "Unknown mode: %s\n", mode_str);
        return 2;
    }

    if (setjmp(g_abort_jmp) == 0) {
        pacman_upstream_main();
    }

    int won = (strcmp(g_outcome, "win") == 0) ? 1 : 0;
    printf("{\"seed\":%llu,\"mode\":\"%s\",\"outcome\":\"%s\",\"won\":%s,"
           "\"score_good\":%d,\"score_bad\":%d,\"score\":%d,\"food_spawns\":%d,"
           "\"ticks\":%d,\"final_px\":%d,\"final_py\":%d,\"final_food_x\":%d,"
           "\"final_food_y\":%d,\"trace_fnv1a64\":\"%016llx\",\"actions\":\"%s\"}\n",
           (unsigned long long)g_seed,
           mode_str,
           g_outcome,
           won ? "true" : "false",
           g_score_good,
           g_score_bad,
           g_score_good,
           g_food_spawns,
           g_action_len,
           g_px,
           g_py,
           g_food_x,
           g_food_y,
           (unsigned long long)g_trace_hash,
           g_actions);

    return 0;
}
