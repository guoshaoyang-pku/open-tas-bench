/* Headless deterministic driver for JoshuaS3/ncurses-minesweeper (MIT).
 * Compiles upstream src/game/*.c unmodified with a minimal ncurses shim.
 */
#include <ncurses.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "state.h"
#include "time.h"
#include "game/game.h"
#include "game/nearest_cells.h"
#include "game/reset.h"

static uint64_t g_seed = 42;

uint64_t time_us(void) {
    return g_seed;
}

typedef struct ActionLog {
    char *items;
    size_t len;
    size_t cap;
} ActionLog;

static void log_push(ActionLog *log, char c) {
    if (log->len == log->cap) {
        size_t ncap = log->cap ? log->cap * 2 : 256;
        char *buf = (char *)realloc(log->items, ncap);
        if (!buf) abort();
        log->items = buf;
        log->cap = ncap;
    }
    log->items[log->len++] = c;
}

static void apply_action(game_state *state, ActionLog *log, char act) {
    int ch = 0;
    switch (act) {
        case 'U': ch = KEY_UP; break;
        case 'D': ch = KEY_DOWN; break;
        case 'L': ch = KEY_LEFT; break;
        case 'R': ch = KEY_RIGHT; break;
        case 'F': ch = 'f'; break;
        case 'O': ch = KEY_ENTER; break;
        default: return;
    }
    game(state, ch);
    log_push(log, act);
}

static void move_cursor_to(game_state *state, ActionLog *log, uint16_t target) {
    game_board *b = state->board;
    int tx = target % b->width;
    int ty = target / b->width;
    int cx = b->current_cell % b->width;
    int cy = b->current_cell / b->width;
    while (cx < tx) { apply_action(state, log, 'R'); cx++; }
    while (cx > tx) { apply_action(state, log, 'L'); cx--; }
    while (cy < ty) { apply_action(state, log, 'D'); cy++; }
    while (cy > ty) { apply_action(state, log, 'U'); cy--; }
}

static int collect_neighbors(game_board *b, uint16_t cell, uint16_t out[8]) {
    int16_t *near = list_nearby_cells(b, cell);
    int n = 0;
    for (int i = 0; i < 9; i++) {
        uint16_t c = (uint16_t)near[i];
        if (c == cell) continue;
        bool dup = false;
        for (int j = 0; j < n; j++) {
            if (out[j] == c) { dup = true; break; }
        }
        if (!dup && n < 8) out[n++] = c;
    }
    free(near);
    return n;
}

static int collect_unflagged_hidden(game_board *b, uint16_t cell, uint16_t out[8], int *flagged_out) {
    uint16_t nb[8];
    int nn = collect_neighbors(b, cell, nb);
    int u = 0;
    int f = 0;
    for (int i = 0; i < nn; i++) {
        game_board_cell *x = &b->cells[nb[i]];
        if (!x->opened && x->flagged) f++;
        else if (!x->opened && !x->flagged) out[u++] = nb[i];
    }
    if (flagged_out) *flagged_out = f;
    return u;
}

static bool is_subset(const uint16_t *a, int na, const uint16_t *b, int nb) {
    if (na <= 0 || na >= nb) return false;
    for (int i = 0; i < na; i++) {
        bool found = false;
        for (int j = 0; j < nb; j++) {
            if (a[i] == b[j]) { found = true; break; }
        }
        if (!found) return false;
    }
    return true;
}

static void run_baseline(game_state *state, ActionLog *log) {
    game_board *b = state->board;
    uint16_t total = (uint16_t)(b->width * b->height);
    uint16_t start = (uint16_t)((b->height / 2) * b->width + (b->width / 2));
    move_cursor_to(state, log, start);
    apply_action(state, log, 'O');

    while (b->status == Playing) {
        int next = -1;
        for (int i = 0; i < total; i++) {
            if (!b->cells[i].opened && !b->cells[i].flagged) {
                next = i;
                break;
            }
        }
        if (next < 0) break;
        move_cursor_to(state, log, (uint16_t)next);
        apply_action(state, log, 'O');
    }
}

static void run_scripted(game_state *state, ActionLog *log) {
    game_board *b = state->board;
    uint16_t total = (uint16_t)(b->width * b->height);
    uint16_t start = (uint16_t)((b->height / 2) * b->width + (b->width / 2));
    move_cursor_to(state, log, start);
    apply_action(state, log, 'O');

    while (b->status == Playing) {
        bool progressed = false;

        /* Rule 1: Single-cell mine deduction -> flag */
        for (int i = 0; i < total && b->status == Playing; i++) {
            game_board_cell *c = &b->cells[i];
            if (!c->opened || c->surrounding_bomb_count == 0) continue;
            uint16_t ulist[8];
            int f = 0;
            int u = collect_unflagged_hidden(b, (uint16_t)i, ulist, &f);
            if (u > 0 && f + u == c->surrounding_bomb_count) {
                for (int k = 0; k < u; k++) {
                    if (!b->cells[ulist[k]].flagged && b->mines_left > 0) {
                        move_cursor_to(state, log, ulist[k]);
                        apply_action(state, log, 'F');
                        progressed = true;
                    }
                }
            }
        }
        if (progressed) continue;

        /* Rule 2: Single-cell safe deduction -> open */
        for (int i = 0; i < total && b->status == Playing; i++) {
            game_board_cell *c = &b->cells[i];
            if (!c->opened || c->surrounding_bomb_count == 0) continue;
            uint16_t ulist[8];
            int f = 0;
            int u = collect_unflagged_hidden(b, (uint16_t)i, ulist, &f);
            if (u > 0 && f == c->surrounding_bomb_count) {
                move_cursor_to(state, log, ulist[0]);
                apply_action(state, log, 'O');
                progressed = true;
                break;
            }
        }
        if (progressed) continue;

        /* Rule 3: Pairwise subset constraint deduction */
        for (int i = 0; i < total && b->status == Playing && !progressed; i++) {
            game_board_cell *ca = &b->cells[i];
            if (!ca->opened || ca->surrounding_bomb_count == 0) continue;
            uint16_t ua[8];
            int fa = 0;
            int na = collect_unflagged_hidden(b, (uint16_t)i, ua, &fa);
            int ra = (int)ca->surrounding_bomb_count - fa;
            if (na == 0) continue;

            for (int j = 0; j < total && b->status == Playing && !progressed; j++) {
                if (i == j) continue;
                game_board_cell *cb = &b->cells[j];
                if (!cb->opened || cb->surrounding_bomb_count == 0) continue;
                uint16_t ub[8];
                int fb = 0;
                int nb = collect_unflagged_hidden(b, (uint16_t)j, ub, &fb);
                int rb = (int)cb->surrounding_bomb_count - fb;
                if (!is_subset(ua, na, ub, nb)) continue;

                uint16_t diff[8];
                int nd = 0;
                for (int x = 0; x < nb; x++) {
                    bool in_a = false;
                    for (int y = 0; y < na; y++) {
                        if (ub[x] == ua[y]) { in_a = true; break; }
                    }
                    if (!in_a) diff[nd++] = ub[x];
                }
                int rd = rb - ra;
                if (nd > 0 && rd == 0) {
                    move_cursor_to(state, log, diff[0]);
                    apply_action(state, log, 'O');
                    progressed = true;
                } else if (nd > 0 && rd == nd) {
                    for (int k = 0; k < nd; k++) {
                        if (!b->cells[diff[k]].flagged && b->mines_left > 0) {
                            move_cursor_to(state, log, diff[k]);
                            apply_action(state, log, 'F');
                            progressed = true;
                        }
                    }
                }
            }
        }
        if (progressed) continue;

        /* Rule 4: Deterministic lowest-risk fallback guess */
        int best = -1;
        double best_risk = 2.0;
        for (int i = 0; i < total; i++) {
            if (b->cells[i].opened || b->cells[i].flagged) continue;
            uint16_t nb[8];
            int nn = collect_neighbors(b, (uint16_t)i, nb);
            double max_r = 0.0;
            bool has_clue = false;
            for (int k = 0; k < nn; k++) {
                game_board_cell *cn = &b->cells[nb[k]];
                if (!cn->opened || cn->surrounding_bomb_count == 0) continue;
                uint16_t un[8];
                int fn = 0;
                int nu = collect_unflagged_hidden(b, nb[k], un, &fn);
                if (nu > 0) {
                    double r = (double)(cn->surrounding_bomb_count - fn) / (double)nu;
                    if (!has_clue || r > max_r) max_r = r;
                    has_clue = true;
                }
            }
            double risk = has_clue ? max_r : 0.5;
            if (best < 0 || risk < best_risk - 1e-12) {
                best = i;
                best_risk = risk;
            }
        }
        if (best < 0) break;
        move_cursor_to(state, log, (uint16_t)best);
        apply_action(state, log, 'O');
    }
}

static void run_replay(game_state *state, ActionLog *log) {
    int c;
    while ((c = fgetc(stdin)) != EOF && state->board->status != Done && state->board->status != Kaboom) {
        if (c == 'U' || c == 'D' || c == 'L' || c == 'R' || c == 'F' || c == 'O') {
            apply_action(state, log, (char)c);
        }
    }
}

static const char *status_name(GameStatus s) {
    switch (s) {
        case Waiting: return "Waiting";
        case Playing: return "Playing";
        case Done: return "Done";
        case Kaboom: return "Kaboom";
        default: return "Unknown";
    }
}

int main(int argc, char **argv) {
    uint64_t seed = 42;
    const char *mode = "baseline";
    int width = 9;
    int height = 9;
    int mines = 10;

    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--seed") == 0 && i + 1 < argc) {
            seed = strtoull(argv[++i], NULL, 10);
        } else if (strcmp(argv[i], "--mode") == 0 && i + 1 < argc) {
            mode = argv[++i];
        } else if (strcmp(argv[i], "--width") == 0 && i + 1 < argc) {
            width = atoi(argv[++i]);
        } else if (strcmp(argv[i], "--height") == 0 && i + 1 < argc) {
            height = atoi(argv[++i]);
        } else if (strcmp(argv[i], "--mines") == 0 && i + 1 < argc) {
            mines = atoi(argv[++i]);
        } else {
            fprintf(stderr, "Unknown arg: %s\n", argv[i]);
            return 2;
        }
    }

    if (width <= 0 || width > 255 || height <= 0 || height > 255 || mines < 0 || mines >= width * height) {
        fprintf(stderr, "Invalid board parameters\n");
        return 2;
    }

    g_seed = seed;

    game_board board;
    memset(&board, 0, sizeof(board));
    board.width = (uint8_t)width;
    board.height = (uint8_t)height;
    board.mine_count = (uint8_t)mines;
    board.mines_left = (uint8_t)mines;
    board.current_cell = 0;
    board.cells = NULL;
    reset_board(&board);

    game_state state;
    memset(&state, 0, sizeof(state));
    state.page = Game;
    state.last_page = Title;
    state.board = &board;

    ActionLog log = {NULL, 0, 0};

    if (strcmp(mode, "baseline") == 0) {
        run_baseline(&state, &log);
    } else if (strcmp(mode, "scripted") == 0) {
        run_scripted(&state, &log);
    } else if (strcmp(mode, "replay") == 0) {
        run_replay(&state, &log);
    } else {
        fprintf(stderr, "Unknown mode: %s\n", mode);
        free(board.cells);
        return 2;
    }

    int total = width * height;
    int safe_total = total - mines;
    int safe_opened = 0;
    int flags_placed = 0;
    for (int i = 0; i < total; i++) {
        if (board.cells[i].opened && !board.cells[i].is_bomb) safe_opened++;
        if (board.cells[i].flagged) flags_placed++;
    }

    printf("{\n");
    printf("  \"seed\": %llu,\n", (unsigned long long)seed);
    printf("  \"width\": %d,\n", width);
    printf("  \"height\": %d,\n", height);
    printf("  \"mines\": %d,\n", mines);
    printf("  \"mode\": \"%s\",\n", mode);
    printf("  \"status\": \"%s\",\n", status_name(board.status));
    printf("  \"won\": %s,\n", board.status == Done ? "true" : "false");
    printf("  \"safe_cells_total\": %d,\n", safe_total);
    printf("  \"safe_cells_opened\": %d,\n", safe_opened);
    printf("  \"flags_placed\": %d,\n", flags_placed);
    printf("  \"mines_left\": %d,\n", (int)board.mines_left);
    printf("  \"moves\": %zu,\n", log.len);
    printf("  \"score\": %d,\n", safe_opened);
    printf("  \"board_state\": \"");
    for (int i = 0; i < total; i++) {
        game_board_cell *c = &board.cells[i];
        char ch;
        if (c->opened) {
            if (c->is_bomb) ch = '*';
            else ch = (char)('0' + c->surrounding_bomb_count);
        } else if (c->flagged) {
            ch = 'F';
        } else {
            ch = c->is_bomb ? 'x' : '.';
        }
        putchar(ch);
    }
    printf("\",\n");
    printf("  \"actions\": [");
    for (size_t i = 0; i < log.len; i++) {
        if (i > 0) printf(",");
        printf("\"%c\"", log.items[i]);
    }
    printf("]\n");
    printf("}\n");

    free(log.items);
    free(board.cells);
    return 0;
}
