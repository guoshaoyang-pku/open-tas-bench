/* Headless deterministic driver for Sheep42/ncurses-snake (MIT).
 * Compiles upstream snake.c unmodified with -Dmain=snake_upstream_main
 * against shim/ncurses.h and a seeded time() shim.
 */
#include <ncurses.h>
#include <setjmp.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Must match types and globals in unmodified snake.c */
typedef enum {
    LEFT,
    RIGHT,
    UP,
    DOWN
} direction_type;

typedef struct point {
    int x;
    int y;
} point;

extern int x, y, maxY, maxX, nextX, nextY, tailLength, score;
extern bool gameOver;
extern direction_type currentDir;
extern point snakeParts[255];
extern point food;
extern int snake_upstream_main(int argc, char *argv[]);

static WINDOW g_stdscr_obj = {0};
WINDOW *stdscr = &g_stdscr_obj;

static jmp_buf g_exit_env;
static uint64_t g_seed = 42;
static int g_width = 30;
static int g_height = 16;
static int g_max_steps = 5000;
static int g_target_length = 240; /* 50% of 30x16 = 480 cells */
static const char *g_mode = "baseline";

static int g_steps = 0;
static bool g_in_tick = false;
static bool g_done_cleared = false;
static bool g_done_timeout = false;
static bool g_done_gameover = false;

typedef struct ActionLog {
    char *items;
    size_t len;
    size_t cap;
} ActionLog;

static ActionLog g_log = {NULL, 0, 0};

static void log_push(char c) {
    if (g_log.len == g_log.cap) {
        size_t ncap = g_log.cap ? g_log.cap * 2 : 512;
        char *buf = (char *)realloc(g_log.items, ncap);
        if (!buf) abort();
        g_log.items = buf;
        g_log.cap = ncap;
    }
    g_log.items[g_log.len++] = c;
}

static bool is_occupied(int px, int py) {
    for (int i = 0; i < tailLength; i++) {
        if (snakeParts[i].x == px && snakeParts[i].y == py) return true;
    }
    return false;
}

static bool in_bounds(int px, int py) {
    return px >= 0 && px < g_width && py >= 0 && py < g_height;
}

static int dir_dx(direction_type d) {
    if (d == RIGHT) return 1;
    if (d == LEFT) return -1;
    return 0;
}

static int dir_dy(direction_type d) {
    if (d == DOWN) return 1;
    if (d == UP) return -1;
    return 0;
}

static bool is_opposite(direction_type a, direction_type b) {
    return (a == LEFT && b == RIGHT) || (a == RIGHT && b == LEFT) ||
           (a == UP && b == DOWN) || (a == DOWN && b == UP);
}

static char dir_char(direction_type d) {
    switch (d) {
        case RIGHT: return 'R';
        case LEFT:  return 'L';
        case DOWN:  return 'D';
        case UP:    return 'U';
    }
    return 'N';
}

static int dir_key(char c) {
    switch (c) {
        case 'R': return 'l';
        case 'L': return 'h';
        case 'D': return 'j';
        case 'U': return 'k';
        default:  return ERR;
    }
}

static int count_safe_exits(int px, int py, direction_type d) {
    direction_type order[4] = {RIGHT, DOWN, LEFT, UP};
    int exits = 0;
    for (int i = 0; i < 4; i++) {
        direction_type nd = order[i];
        if (is_opposite(d, nd)) continue;
        int nx = px + dir_dx(nd);
        int ny = py + dir_dy(nd);
        if (in_bounds(nx, ny) && !is_occupied(nx, ny)) exits++;
    }
    return exits;
}

static char choose_scripted_action(void) {
    int hx = snakeParts[0].x;
    int hy = snakeParts[0].y;
    direction_type order[4] = {RIGHT, DOWN, LEFT, UP};

    bool found_good = false;
    bool found_safe = false;
    direction_type best_good = currentDir;
    direction_type best_safe = currentDir;
    int best_good_dist = 1 << 30;
    int best_safe_dist = 1 << 30;
    int best_good_exits = -1;
    int best_safe_exits = -1;

    for (int i = 0; i < 4; i++) {
        direction_type d = order[i];
        if (is_opposite(currentDir, d)) continue;
        int nx = hx + dir_dx(d);
        int ny = hy + dir_dy(d);
        if (!in_bounds(nx, ny) || is_occupied(nx, ny)) continue;

        int dist = abs(food.x - nx) + abs(food.y - ny);
        int exits = count_safe_exits(nx, ny, d);

        if (!found_safe || exits > best_safe_exits ||
            (exits == best_safe_exits && dist < best_safe_dist)) {
            found_safe = true;
            best_safe = d;
            best_safe_dist = dist;
            best_safe_exits = exits;
        }

        if (exits > 0) {
            if (!found_good || dist < best_good_dist ||
                (dist == best_good_dist && exits > best_good_exits)) {
                found_good = true;
                best_good = d;
                best_good_dist = dist;
                best_good_exits = exits;
            }
        }
    }

    direction_type pick = found_good ? best_good : (found_safe ? best_safe : currentDir);
    if (pick == currentDir) return 'N';
    return dir_char(pick);
}

static char next_replay_action(void) {
    int c;
    while ((c = fgetc(stdin)) != EOF) {
        if (c == 'R' || c == 'L' || c == 'D' || c == 'U' || c == 'N') {
            return (char)c;
        }
    }
    return 0; /* EOF */
}

int shim_max_y(void) { return g_height; }
int shim_max_x(void) { return g_width; }

time_t shim_time(time_t *t) {
    time_t val = (time_t)g_seed;
    if (t) *t = val;
    return val;
}

int shim_usleep(unsigned int usec) {
    (void)usec;
    return 0;
}

unsigned int shim_sleep(unsigned int seconds) {
    (void)seconds;
    g_done_gameover = true;
    longjmp(g_exit_env, 1);
    return 0;
}

int shim_getch(void) {
    if (gameOver) {
        g_done_gameover = true;
        longjmp(g_exit_env, 1);
    }
    if (tailLength >= g_target_length) {
        g_done_cleared = true;
        longjmp(g_exit_env, 1);
    }
    if (g_steps >= g_max_steps) {
        g_done_timeout = true;
        longjmp(g_exit_env, 1);
    }

    char act = 'N';
    if (strcmp(g_mode, "baseline") == 0) {
        act = 'N';
    } else if (strcmp(g_mode, "scripted") == 0) {
        act = choose_scripted_action();
    } else if (strcmp(g_mode, "replay") == 0) {
        char r = next_replay_action();
        if (r == 0) {
            g_done_timeout = true;
            longjmp(g_exit_env, 1);
        }
        act = r;
    }

    g_in_tick = true;
    g_steps++;
    log_push(act);
    return dir_key(act);
}

int shim_refresh(void) {
    if (!g_in_tick) return 0; /* skip initial init() refresh */
    g_in_tick = false;

    if (gameOver) {
        g_done_gameover = true;
        longjmp(g_exit_env, 1);
    }
    if (tailLength >= g_target_length) {
        g_done_cleared = true;
        longjmp(g_exit_env, 1);
    }
    if (g_steps >= g_max_steps) {
        g_done_timeout = true;
        longjmp(g_exit_env, 1);
    }
    return 0;
}

int main(int argc, char **argv) {
    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--seed") == 0 && i + 1 < argc) {
            g_seed = strtoull(argv[++i], NULL, 10);
        } else if (strcmp(argv[i], "--mode") == 0 && i + 1 < argc) {
            g_mode = argv[++i];
        } else if (strcmp(argv[i], "--width") == 0 && i + 1 < argc) {
            g_width = atoi(argv[++i]);
        } else if (strcmp(argv[i], "--height") == 0 && i + 1 < argc) {
            g_height = atoi(argv[++i]);
        } else if (strcmp(argv[i], "--max-steps") == 0 && i + 1 < argc) {
            g_max_steps = atoi(argv[++i]);
        } else if (strcmp(argv[i], "--target-length") == 0 && i + 1 < argc) {
            g_target_length = atoi(argv[++i]);
        } else {
            fprintf(stderr, "Unknown arg: %s\n", argv[i]);
            return 2;
        }
    }

    if (g_width <= 20 || g_height <= 10 || g_max_steps <= 0 || g_target_length < 6 || g_target_length > 254) {
        fprintf(stderr, "Invalid parameters (require width>20, height>10, 6<=target_length<=254)\n");
        return 2;
    }

    if (strcmp(g_mode, "baseline") != 0 && strcmp(g_mode, "scripted") != 0 && strcmp(g_mode, "replay") != 0) {
        fprintf(stderr, "Unknown mode: %s\n", g_mode);
        return 2;
    }

    if (setjmp(g_exit_env) == 0) {
        char *fake_argv[] = {"snake", NULL};
        snake_upstream_main(1, fake_argv);
    }

    int area = g_width * g_height;
    bool solved = g_done_cleared && !gameOver;
    const char *status = solved ? "cleared" : (g_done_gameover ? "game_over" : "timeout");
    double fill_pct = (100.0 * (double)tailLength) / (double)area;
    double target_fill_pct = (100.0 * (double)g_target_length) / (double)area;
    int foods_eaten = score / 5;

    printf("{\n");
    printf("  \"seed\": %llu,\n", (unsigned long long)g_seed);
    printf("  \"width\": %d,\n", g_width);
    printf("  \"height\": %d,\n", g_height);
    printf("  \"board_area\": %d,\n", area);
    printf("  \"target_length\": %d,\n", g_target_length);
    printf("  \"target_fill_pct\": %.2f,\n", target_fill_pct);
    printf("  \"max_steps\": %d,\n", g_max_steps);
    printf("  \"mode\": \"%s\",\n", g_mode);
    printf("  \"status\": \"%s\",\n", status);
    printf("  \"solved\": %s,\n", solved ? "true" : "false");
    printf("  \"game_over\": %s,\n", gameOver ? "true" : "false");
    printf("  \"score\": %d,\n", score);
    printf("  \"final_length\": %d,\n", tailLength);
    printf("  \"foods_eaten\": %d,\n", foods_eaten);
    printf("  \"fill_pct\": %.2f,\n", fill_pct);
    printf("  \"steps\": %d,\n", g_steps);
    printf("  \"head_x\": %d,\n", snakeParts[0].x);
    printf("  \"head_y\": %d,\n", snakeParts[0].y);
    printf("  \"food_x\": %d,\n", food.x);
    printf("  \"food_y\": %d,\n", food.y);
    printf("  \"dir\": \"%c\",\n", dir_char(currentDir));
    printf("  \"final_state_summary\": \"len=%d,score=%d,head=(%d,%d),food=(%d,%d),dir=%c,go=%d\",\n",
           tailLength, score, snakeParts[0].x, snakeParts[0].y, food.x, food.y, dir_char(currentDir), gameOver ? 1 : 0);
    printf("  \"actions\": [");
    for (size_t i = 0; i < g_log.len; i++) {
        if (i > 0) printf(",");
        printf("\"%c\"", g_log.items[i]);
    }
    printf("]\n");
    printf("}\n");

    free(g_log.items);
    return 0;
}
