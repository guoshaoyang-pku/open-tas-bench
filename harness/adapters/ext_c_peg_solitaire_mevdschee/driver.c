#define _XOPEN_SOURCE 500
#define main upstream_peg_solitaire_main
#include "upstream/peg-solitaire.c"
#undef main

#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <stdbool.h>
#include <string.h>

#define MAX_CELLS 45
#define MAX_MOVES 256
#define MAX_DEPTH 48
#define TT_BITS 21
#define TT_SIZE (1u << TT_BITS)
#define TT_MASK (TT_SIZE - 1u)

typedef struct {
    int8_t fx, fy, mx, my, tx, ty;
    char dir; /* 'U', 'D', 'L', 'R' */
} move_t;

typedef struct {
    int8_t from, over, to;
    char dir;
} bmove_t;

static int g_ncells = 0;
static int8_t g_cell_x[MAX_CELLS];
static int8_t g_cell_y[MAX_CELLS];
static int8_t g_xy_to_cell[SIZE][SIZE];
static int8_t g_win_cell = -1;

static int g_nbmoves = 0;
static bmove_t g_bmoves[MAX_MOVES];

static uint64_t g_tt[TT_SIZE];
static uint8_t  g_tt_used[TT_SIZE];

static uint64_t g_nodes = 0;
static uint64_t g_node_limit = 8000000ULL;
static bool g_solved = false;
static int g_best_pegs = 99;
static int g_best_len = 0;
static int g_best_path[MAX_DEPTH];
static int g_cur_path[MAX_DEPTH];
static int g_cur_depth = 0;

/* Fast deterministic xorshift64* */
static uint64_t xorshift64s(uint64_t *state) {
    uint64_t x = *state;
    x ^= x >> 12;
    x ^= x << 25;
    x ^= x >> 27;
    *state = x;
    return x * 2685821657736338717ULL;
}

static uint64_t hash_u64(uint64_t x) {
    x ^= x >> 30;
    x *= 0xbf58476d1ce4e5b9ULL;
    x ^= x >> 27;
    x *= 0x94d049bb133111ebULL;
    x ^= x >> 31;
    return x;
}

static int count_pegs(const board_s *b) {
    int c = 0;
    for (int y = 0; y < b->size; y++)
        for (int x = 0; x < b->size; x++)
            if (b->field[x][y] == 'o') c++;
    return c;
}

static uint64_t fnv1a_board(const board_s *b) {
    uint64_t h = 14695981039346656037ULL;
    for (int y = 0; y < b->size; y++) {
        for (int x = 0; x < b->size; x++) {
            h ^= (uint8_t)b->field[x][y];
            h *= 1099511628211ULL;
        }
    }
    return h;
}

static int gen_board_moves(const board_s *b, move_t *out) {
    static const int dx[4] = {0, 0, -1, 1};
    static const int dy[4] = {-1, 1, 0, 0};
    static const char dc[4] = {'U', 'D', 'L', 'R'};
    int n = 0;
    for (int y = 0; y < b->size; y++) {
        for (int x = 0; x < b->size; x++) {
            if (b->field[x][y] != 'o') continue;
            for (int d = 0; d < 4; d++) {
                int mx = x + dx[d], my = y + dy[d];
                int tx = x + 2*dx[d], ty = y + 2*dy[d];
                if (tx < 0 || tx >= b->size || ty < 0 || ty >= b->size) continue;
                if (b->field[mx][my] == 'o' && b->field[tx][ty] == '.') {
                    out[n].fx = (int8_t)x;
                    out[n].fy = (int8_t)y;
                    out[n].mx = (int8_t)mx;
                    out[n].my = (int8_t)my;
                    out[n].tx = (int8_t)tx;
                    out[n].ty = (int8_t)ty;
                    out[n].dir = dc[d];
                    n++;
                }
            }
        }
    }
    return n;
}

/* Apply a move using unmodified upstream select() + moveUp/Down/Left/Right() */
static bool apply_upstream_move(board_s *b, const move_t *m) {
    b->cursor.x = m->fx;
    b->cursor.y = m->fy;
    b->selected = false;
    if (!select(b)) return false;
    switch (m->dir) {
        case 'U': return moveUp(b);
        case 'D': return moveDown(b);
        case 'L': return moveLeft(b);
        case 'R': return moveRight(b);
        default: return false;
    }
}

static void init_mini_reverse(board_s *b, int target_pegs, uint64_t seed) {
    static const int dx[4] = {0, 0, -1, 1};
    static const int dy[4] = {-1, 1, 0, 0};
    initialize(b, 3); /* English 33-cell cross mask */
    for (int y = 0; y < b->size; y++)
        for (int x = 0; x < b->size; x++)
            if (b->field[x][y] == 'o') b->field[x][y] = '.';
    b->field[b->win.x][b->win.y] = 'o';

    uint64_t rng = seed ? seed : 1ULL;
    for (int step = 1; step < target_pegs; step++) {
        typedef struct { int x, y, mx, my, tx, ty; } rm_t;
        rm_t rms[MAX_MOVES];
        int nr = 0;
        for (int y = 0; y < b->size; y++) {
            for (int x = 0; x < b->size; x++) {
                if (b->field[x][y] != 'o') continue;
                for (int d = 0; d < 4; d++) {
                    int mx = x + dx[d], my = y + dy[d];
                    int tx = x + 2*dx[d], ty = y + 2*dy[d];
                    if (tx < 0 || tx >= b->size || ty < 0 || ty >= b->size) continue;
                    if (b->field[mx][my] == '.' && b->field[tx][ty] == '.') {
                        rms[nr++] = (rm_t){x, y, mx, my, tx, ty};
                    }
                }
            }
        }
        if (nr == 0) break;
        /* Bias slightly toward keeping pegs compact near center */
        int best_idx = (int)(xorshift64s(&rng) % (uint64_t)nr);
        uint64_t r2 = xorshift64s(&rng) % 100ULL;
        if (r2 < 60ULL) {
            int best_d = 999;
            int start = (int)(xorshift64s(&rng) % (uint64_t)nr);
            for (int k = 0; k < nr; k++) {
                int i = (start + k) % nr;
                int dist = abs(rms[i].tx - b->win.x) + abs(rms[i].ty - b->win.y);
                if (dist < best_d) { best_d = dist; best_idx = i; }
            }
        }
        rm_t chosen = rms[best_idx];
        b->field[chosen.x][chosen.y] = '.';
        b->field[chosen.mx][chosen.my] = 'o';
        b->field[chosen.tx][chosen.ty] = 'o';
    }
    b->cursor.x = b->win.x;
    b->cursor.y = b->win.y;
    b->selected = false;
}

static bool init_scenario(board_s *b, const char *scenario, uint64_t seed) {
    if (strcmp(scenario, "mini_8_easy") == 0) {
        init_mini_reverse(b, 8, seed);
        return true;
    } else if (strcmp(scenario, "mini_12_med") == 0) {
        init_mini_reverse(b, 12, seed);
        return true;
    } else if (strcmp(scenario, "mini_18_hard") == 0) {
        init_mini_reverse(b, 18, seed);
        return true;
    } else if (strcmp(scenario, "english") == 0) {
        initialize(b, 3);
        return true;
    } else if (strcmp(scenario, "french") == 0) {
        initialize(b, 0);
        return true;
    } else if (strcmp(scenario, "asymmetric") == 0) {
        initialize(b, 2);
        return true;
    } else if (strcmp(scenario, "diamond") == 0) {
        initialize(b, 4);
        return true;
    } else if (strcmp(scenario, "german") == 0) {
        initialize(b, 1);
        return true;
    }
    return false;
}

static uint64_t build_bitboard_tables(const board_s *b) {
    g_ncells = 0;
    memset(g_xy_to_cell, -1, sizeof(g_xy_to_cell));
    for (int y = 0; y < b->size; y++) {
        for (int x = 0; x < b->size; x++) {
            if (b->field[x][y] == 'o' || b->field[x][y] == '.') {
                int id = g_ncells++;
                g_cell_x[id] = (int8_t)x;
                g_cell_y[id] = (int8_t)y;
                g_xy_to_cell[x][y] = (int8_t)id;
            }
        }
    }
    g_win_cell = g_xy_to_cell[b->win.x][b->win.y];

    static const int dx[4] = {0, 0, -1, 1};
    static const int dy[4] = {-1, 1, 0, 0};
    static const char dc[4] = {'U', 'D', 'L', 'R'};
    g_nbmoves = 0;
    for (int i = 0; i < g_ncells; i++) {
        int x = g_cell_x[i], y = g_cell_y[i];
        for (int d = 0; d < 4; d++) {
            int mx = x + dx[d], my = y + dy[d];
            int tx = x + 2*dx[d], ty = y + 2*dy[d];
            if (tx < 0 || tx >= b->size || ty < 0 || ty >= b->size) continue;
            int mid = g_xy_to_cell[mx][my];
            int tid = g_xy_to_cell[tx][ty];
            if (mid >= 0 && tid >= 0) {
                g_bmoves[g_nbmoves++] = (bmove_t){(int8_t)i, (int8_t)mid, (int8_t)tid, dc[d]};
            }
        }
    }

    uint64_t bb = 0;
    for (int i = 0; i < g_ncells; i++) {
        if (b->field[g_cell_x[i]][g_cell_y[i]] == 'o') {
            bb |= (1ULL << i);
        }
    }
    return bb;
}

static bool tt_has(uint64_t bb) {
    uint64_t h = hash_u64(bb);
    uint32_t idx = (uint32_t)(h & TT_MASK);
    for (int p = 0; p < 8; p++) {
        uint32_t slot = (idx + (uint32_t)p) & TT_MASK;
        if (!g_tt_used[slot]) return false;
        if (g_tt[slot] == bb) return true;
    }
    return false;
}

static void tt_put(uint64_t bb) {
    uint64_t h = hash_u64(bb);
    uint32_t idx = (uint32_t)(h & TT_MASK);
    for (int p = 0; p < 8; p++) {
        uint32_t slot = (idx + (uint32_t)p) & TT_MASK;
        if (!g_tt_used[slot] || g_tt[slot] == bb) {
            g_tt[slot] = bb;
            g_tt_used[slot] = 1;
            return;
        }
    }
    g_tt[idx] = bb;
    g_tt_used[idx] = 1;
}

static int g_win_x = 4, g_win_y = 4;

static int score_bmove(uint64_t bb, int m_idx) {
    const bmove_t *m = &g_bmoves[m_idx];
    int tx = g_cell_x[m->to], ty = g_cell_y[m->to];
    int fx = g_cell_x[m->from], fy = g_cell_y[m->from];
    int d_to = abs(tx - g_win_x) + abs(ty - g_win_y);
    int d_from = abs(fx - g_win_x) + abs(fy - g_win_y);
    /* Prefer moves pulling outer pegs inward toward the win target */
    return (d_from - d_to) * 4 - d_to;
}

static void dfs_solve(uint64_t bb, int pegs) {
    if (g_solved) return;
    if (pegs < g_best_pegs) {
        g_best_pegs = pegs;
        g_best_len = g_cur_depth;
        memcpy(g_best_path, g_cur_path, (size_t)g_cur_depth * sizeof(int));
    }
    if (pegs == 1) {
        if (bb == (1ULL << g_win_cell)) {
            g_solved = true;
            g_best_pegs = 1;
            g_best_len = g_cur_depth;
            memcpy(g_best_path, g_cur_path, (size_t)g_cur_depth * sizeof(int));
        }
        return;
    }
    if (g_nodes >= g_node_limit) return;
    g_nodes++;

    if (tt_has(bb)) return;

    int cand[MAX_MOVES];
    int cscore[MAX_MOVES];
    int nc = 0;
    for (int i = 0; i < g_nbmoves; i++) {
        uint64_t mf = 1ULL << g_bmoves[i].from;
        uint64_t mo = 1ULL << g_bmoves[i].over;
        uint64_t mt = 1ULL << g_bmoves[i].to;
        if ((bb & mf) && (bb & mo) && !(bb & mt)) {
            cand[nc] = i;
            cscore[nc] = score_bmove(bb, i);
            nc++;
        }
    }

    /* Simple insertion sort descending by heuristic score */
    for (int i = 1; i < nc; i++) {
        int key = cand[i], ks = cscore[i];
        int j = i - 1;
        while (j >= 0 && cscore[j] < ks) {
            cand[j+1] = cand[j];
            cscore[j+1] = cscore[j];
            j--;
        }
        cand[j+1] = key;
        cscore[j+1] = ks;
    }

    for (int i = 0; i < nc; i++) {
        int mi = cand[i];
        uint64_t flip = (1ULL << g_bmoves[mi].from) |
                        (1ULL << g_bmoves[mi].over) |
                        (1ULL << g_bmoves[mi].to);
        g_cur_path[g_cur_depth++] = mi;
        dfs_solve(bb ^ flip, pegs - 1);
        g_cur_depth--;
        if (g_solved || g_nodes >= g_node_limit) return;
    }

    tt_put(bb);
}

static void print_json_actions(const move_t *actions, int n) {
    printf("[");
    for (int i = 0; i < n; i++) {
        if (i) printf(",");
        printf("\"%d,%d%c\"", actions[i].fx, actions[i].fy, actions[i].dir);
    }
    printf("]");
}

int main(int argc, char *argv[]) {
    if (argc < 4) {
        fprintf(stderr, "Usage: %s <scenario> <seed> <policy> [node_limit]\n", argv[0]);
        return 1;
    }
    const char *scenario = argv[1];
    uint64_t seed = strtoull(argv[2], NULL, 10);
    const char *policy = argv[3];
    if (argc >= 5) {
        g_node_limit = strtoull(argv[4], NULL, 10);
    }

    board_s b;
    if (!init_scenario(&b, scenario, seed)) {
        fprintf(stderr, "Unknown scenario: %s\n", scenario);
        return 2;
    }

    uint64_t init_hash = fnv1a_board(&b);
    int init_pegs = count_pegs(&b);
    int win_x = b.win.x, win_y = b.win.y;

    move_t actions[MAX_DEPTH];
    int n_actions = 0;
    const char *stop_reason = "no_moves";
    uint64_t nodes_visited = 0;

    if (strcmp(policy, "baseline_greedy_center") == 0) {
        while (!gameEnded(&b) && n_actions < MAX_DEPTH) {
            move_t ms[MAX_MOVES];
            int nm = gen_board_moves(&b, ms);
            if (nm == 0) break;
            int best = 0;
            int best_d = 9999;
            for (int i = 0; i < nm; i++) {
                int d_to = abs(ms[i].tx - b.win.x) + abs(ms[i].ty - b.win.y);
                if (d_to < best_d) {
                    best_d = d_to;
                    best = i;
                }
            }
            if (!apply_upstream_move(&b, &ms[best])) break;
            actions[n_actions++] = ms[best];
            nodes_visited++;
            if (won(&b)) {
                stop_reason = "won";
                break;
            }
        }
        if (strcmp(stop_reason, "won") != 0) {
            stop_reason = gameEnded(&b) ? "dead_end" : "step_limit";
        }
    } else if (strcmp(policy, "tas_backtrack_zobrist") == 0) {
        uint64_t bb = build_bitboard_tables(&b);
        g_win_x = b.win.x;
        g_win_y = b.win.y;
        memset(g_tt_used, 0, sizeof(g_tt_used));
        g_nodes = 0;
        g_solved = false;
        g_best_pegs = init_pegs;
        g_best_len = 0;
        g_cur_depth = 0;

        dfs_solve(bb, init_pegs);
        nodes_visited = g_nodes;

        /* Replay best path strictly through unmodified upstream board_s functions */
        board_s verify;
        init_scenario(&verify, scenario, seed);
        for (int i = 0; i < g_best_len; i++) {
            const bmove_t *bm = &g_bmoves[g_best_path[i]];
            move_t m;
            m.fx = g_cell_x[bm->from];
            m.fy = g_cell_y[bm->from];
            m.mx = g_cell_x[bm->over];
            m.my = g_cell_y[bm->over];
            m.tx = g_cell_x[bm->to];
            m.ty = g_cell_y[bm->to];
            m.dir = bm->dir;
            if (!apply_upstream_move(&verify, &m)) {
                fprintf(stderr, "INTERNAL ERROR: upstream rejected move %d\n", i);
                return 3;
            }
            actions[n_actions++] = m;
        }
        b = verify;
        if (won(&b)) {
            stop_reason = "won";
        } else if (g_nodes >= g_node_limit) {
            stop_reason = "node_limit";
        } else {
            stop_reason = "exhausted";
        }
    } else {
        fprintf(stderr, "Unknown policy: %s\n", policy);
        return 4;
    }

    int rem_pegs = count_pegs(&b);
    bool is_won = won(&b);
    uint64_t final_hash = fnv1a_board(&b);
    int pegs_cleared = init_pegs - rem_pegs;
    int final_score = pegs_cleared + (is_won ? 100 : 0);

    printf("{");
    printf("\"scenario\":\"%s\",", scenario);
    printf("\"seed\":%llu,", (unsigned long long)seed);
    printf("\"policy\":\"%s\",", policy);
    printf("\"init_pegs\":%d,", init_pegs);
    printf("\"remaining_pegs\":%d,", rem_pegs);
    printf("\"pegs_cleared\":%d,", pegs_cleared);
    printf("\"final_score\":%d,", final_score);
    printf("\"steps\":%d,", n_actions);
    printf("\"win_target\":[%d,%d],", win_x, win_y);
    printf("\"init_board_fnv1a64\":\"%016llx\",", (unsigned long long)init_hash);
    printf("\"final_board_fnv1a64\":\"%016llx\",", (unsigned long long)final_hash);
    printf("\"nodes_visited\":%llu,", (unsigned long long)nodes_visited);
    printf("\"solved\":%s,", is_won ? "true" : "false");
    printf("\"stop_reason\":\"%s\",", stop_reason);
    printf("\"actions\":");
    print_json_actions(actions, n_actions);
    printf("}\n");
    return 0;
}
