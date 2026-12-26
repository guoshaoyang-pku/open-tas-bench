// Deterministic Pentomino exact-tiling benchmark harness for open-tas-bench
// Uses exact piece orientations extracted from upstream benhoyt/python-pentomino
// (MIT License, commit af1e78b5b6c5bd39ed84d716700bb47688ae28b3).

#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define NUM_PIECES 12
#define MAX_ORIENTS 80
#define MAX_CELLS 64
#define MAX_DIM 24
#define MAX_PLACEMENTS 4096

typedef struct {
    char letter;
    int piece_idx;
    int dx[5];
    int dy[5];
} Orient;

typedef struct {
    uint64_t mask;
    int piece_idx;
    int orient_idx;
    char letter;
    int cells[5];
} Placement;

static int g_num_orients = 0;
static Orient g_orients[MAX_ORIENTS];

static int g_width = 0;
static int g_height = 0;
static int g_num_cells = 0;
static int g_cell_x[MAX_CELLS];
static int g_cell_y[MAX_CELLS];
static int g_cell_id[MAX_DIM][MAX_DIM];
static uint64_t g_adj[MAX_CELLS];

static char g_board_fixed[MAX_DIM][MAX_DIM]; // '.' empty, '#' hole, or piece letter
static uint64_t g_fixed_used_mask = 0;
static int g_fixed_count = 0;

static int g_num_placements = 0;
static Placement g_placements[MAX_PLACEMENTS];
static int g_cell_pl_count[MAX_CELLS];
static int g_cell_pl[MAX_CELLS][MAX_PLACEMENTS];

static uint64_t g_nodes = 0;
static uint64_t g_max_nodes = 0;
static int g_budget_exceeded = 0;
static int g_solved = 0;

static int g_sol_len = 0;
static int g_sol_pl[NUM_PIECES];
static int g_piece_used[NUM_PIECES];

static int piece_index_of(char c) {
    const char *letters = "filnptuvwxyz";
    for (int i = 0; i < NUM_PIECES; i++) {
        if (letters[i] == c) return i;
    }
    return -1;
}

static void build_placements(void) {
    g_num_cells = 0;
    for (int y = 0; y < g_height; y++) {
        for (int x = 0; x < g_width; x++) {
            g_cell_id[y][x] = -1;
            if (g_board_fixed[y][x] == '.') {
                int id = g_num_cells++;
                g_cell_x[id] = x;
                g_cell_y[id] = y;
                g_cell_id[y][x] = id;
            }
        }
    }

    for (int id = 0; id < g_num_cells; id++) {
        int x = g_cell_x[id];
        int y = g_cell_y[id];
        uint64_t a = 0;
        const int dxs[4] = {1, -1, 0, 0};
        const int dys[4] = {0, 0, 1, -1};
        for (int d = 0; d < 4; d++) {
            int nx = x + dxs[d];
            int ny = y + dys[d];
            if (nx >= 0 && nx < g_width && ny >= 0 && ny < g_height) {
                int nid = g_cell_id[ny][nx];
                if (nid >= 0) a |= (1ULL << nid);
            }
        }
        g_adj[id] = a;
        g_cell_pl_count[id] = 0;
    }

    g_num_placements = 0;
    // Iterate in row-major anchor order and upstream ORIENTATIONS order
    for (int y = 0; y < g_height; y++) {
        for (int x = 0; x < g_width; x++) {
            if (g_board_fixed[y][x] != '.') continue;
            for (int o = 0; o < g_num_orients; o++) {
                Orient *ori = &g_orients[o];
                if (g_fixed_used_mask & (1ULL << ori->piece_idx)) continue;
                int ok = 1;
                uint64_t mask = 0;
                int cells[5];
                for (int k = 0; k < 5; k++) {
                    int nx = x + ori->dx[k];
                    int ny = y + ori->dy[k];
                    if (nx < 0 || nx >= g_width || ny < 0 || ny >= g_height) {
                        ok = 0;
                        break;
                    }
                    int nid = g_cell_id[ny][nx];
                    if (nid < 0) {
                        ok = 0;
                        break;
                    }
                    mask |= (1ULL << nid);
                    cells[k] = nid;
                }
                if (!ok) continue;
                int pid = g_num_placements++;
                if (pid >= MAX_PLACEMENTS) {
                    fprintf(stderr, "MAX_PLACEMENTS exceeded\n");
                    exit(2);
                }
                g_placements[pid].mask = mask;
                g_placements[pid].piece_idx = ori->piece_idx;
                g_placements[pid].orient_idx = o;
                g_placements[pid].letter = ori->letter;
                for (int k = 0; k < 5; k++) g_placements[pid].cells[k] = cells[k];
                for (int k = 0; k < 5; k++) {
                    int cid = cells[k];
                    g_cell_pl[cid][g_cell_pl_count[cid]++] = pid;
                }
            }
        }
    }
}

static void solve_naive(uint64_t filled, uint64_t used_mask, int depth) {
    if (g_solved || g_budget_exceeded) return;
    uint64_t full = (g_num_cells == 64) ? ~0ULL : ((1ULL << g_num_cells) - 1ULL);
    if (filled == full) {
        g_solved = 1;
        g_sol_len = depth;
        return;
    }

    // Pick first empty cell in row-major order (matches upstream while board[pos]: pos++)
    int first = __builtin_ctzll(full & ~filled);
    int cnt = g_cell_pl_count[first];
    for (int i = 0; i < cnt; i++) {
        int pid = g_cell_pl[first][i];
        Placement *p = &g_placements[pid];
        if (used_mask & (1ULL << p->piece_idx)) continue;
        if (filled & p->mask) continue;

        g_nodes++;
        if (g_max_nodes > 0 && g_nodes > g_max_nodes) {
            g_budget_exceeded = 1;
            return;
        }
        g_sol_pl[depth] = pid;
        solve_naive(filled | p->mask, used_mask | (1ULL << p->piece_idx), depth + 1);
        if (g_solved || g_budget_exceeded) return;
    }
}

static int has_bad_hole(uint64_t filled, uint64_t full) {
    uint64_t rem = full & ~filled;
    while (rem) {
        int start = __builtin_ctzll(rem);
        uint64_t comp = 0;
        uint64_t frontier = 1ULL << start;
        rem &= ~frontier;
        int sz = 0;
        while (frontier) {
            int u = __builtin_ctzll(frontier);
            frontier &= frontier - 1;
            comp |= (1ULL << u);
            sz++;
            uint64_t nbrs = g_adj[u] & rem;
            frontier |= nbrs;
            rem &= ~nbrs;
        }
        if ((sz % 5) != 0) return 1;
    }
    return 0;
}

static void solve_mrv(uint64_t filled, uint64_t used_mask, int depth) {
    if (g_solved || g_budget_exceeded) return;
    uint64_t full = (g_num_cells == 64) ? ~0ULL : ((1ULL << g_num_cells) - 1ULL);
    if (filled == full) {
        g_solved = 1;
        g_sol_len = depth;
        return;
    }

    if (depth > 0 && has_bad_hole(filled, full)) {
        return;
    }

    // MRV: pick uncovered cell with fewest valid placements
    uint64_t rem = full & ~filled;
    int best_cell = -1;
    int best_count = 1 << 30;
    while (rem) {
        int cid = __builtin_ctzll(rem);
        rem &= rem - 1;
        int cnt = g_cell_pl_count[cid];
        int valid = 0;
        for (int i = 0; i < cnt; i++) {
            Placement *p = &g_placements[g_cell_pl[cid][i]];
            if (used_mask & (1ULL << p->piece_idx)) continue;
            if (filled & p->mask) continue;
            valid++;
            if (valid >= best_count) break;
        }
        if (valid == 0) return;
        if (valid < best_count) {
            best_count = valid;
            best_cell = cid;
            if (best_count == 1) break;
        }
    }

    int cnt = g_cell_pl_count[best_cell];
    for (int i = 0; i < cnt; i++) {
        int pid = g_cell_pl[best_cell][i];
        Placement *p = &g_placements[pid];
        if (used_mask & (1ULL << p->piece_idx)) continue;
        if (filled & p->mask) continue;

        g_nodes++;
        if (g_max_nodes > 0 && g_nodes > g_max_nodes) {
            g_budget_exceeded = 1;
            return;
        }
        g_sol_pl[depth] = pid;
        solve_mrv(filled | p->mask, used_mask | (1ULL << p->piece_idx), depth + 1);
        if (g_solved || g_budget_exceeded) return;
    }
}

int main(int argc, char **argv) {
    if (argc < 3) {
        fprintf(stderr, "Usage: %s <naive|mrv> <max_nodes>\n", argv[0]);
        return 2;
    }
    const char *policy = argv[1];
    g_max_nodes = strtoull(argv[2], NULL, 10);

    // Input format on stdin:
    // Line 1: num_orients
    // Next num_orients lines: letter dx0 dy0 dx1 dy1 dx2 dy2 dx3 dy3 dx4 dy4
    // Next line: width height
    // Next height lines: width chars each ('.' empty, '#' hole, or fixed piece letter)
    if (scanf("%d", &g_num_orients) != 1 || g_num_orients <= 0 || g_num_orients > MAX_ORIENTS) {
        fprintf(stderr, "Invalid num_orients\n");
        return 2;
    }
    for (int i = 0; i < g_num_orients; i++) {
        char buf[8];
        if (scanf("%7s", buf) != 1) return 2;
        g_orients[i].letter = buf[0];
        g_orients[i].piece_idx = piece_index_of(buf[0]);
        for (int k = 0; k < 5; k++) {
            if (scanf("%d %d", &g_orients[i].dx[k], &g_orients[i].dy[k]) != 2) return 2;
        }
    }
    if (scanf("%d %d", &g_width, &g_height) != 2) return 2;
    if (g_width <= 0 || g_height <= 0 || g_width > MAX_DIM || g_height > MAX_DIM) return 2;

    g_fixed_used_mask = 0;
    g_fixed_count = 0;
    memset(g_piece_used, 0, sizeof(g_piece_used));
    for (int y = 0; y < g_height; y++) {
        char row[MAX_DIM + 4];
        if (scanf("%s", row) != 1) return 2;
        for (int x = 0; x < g_width; x++) {
            char c = row[x];
            g_board_fixed[y][x] = c;
            int pi = piece_index_of(c);
            if (pi >= 0 && !g_piece_used[pi]) {
                g_piece_used[pi] = 1;
                g_fixed_used_mask |= (1ULL << pi);
                g_fixed_count++;
            }
        }
    }

    build_placements();
    g_nodes = 0;
    g_budget_exceeded = 0;
    g_solved = 0;
    g_sol_len = 0;

    if (strcmp(policy, "naive") == 0) {
        solve_naive(0ULL, g_fixed_used_mask, 0);
    } else if (strcmp(policy, "mrv") == 0) {
        solve_mrv(0ULL, g_fixed_used_mask, 0);
    } else {
        fprintf(stderr, "Unknown policy: %s\n", policy);
        return 2;
    }

    if (g_solved) {
        printf("STATUS solved\n");
    } else if (g_budget_exceeded) {
        printf("STATUS budget_exceeded\n");
    } else {
        printf("STATUS unsolved\n");
    }
    printf("NODES %llu\n", (unsigned long long)(g_budget_exceeded ? g_max_nodes : g_nodes));
    printf("PLACEMENTS %d\n", g_num_placements);
    printf("EMPTY_CELLS %d\n", g_num_cells);

    if (g_solved) {
        char grid[MAX_DIM][MAX_DIM];
        for (int y = 0; y < g_height; y++) {
            for (int x = 0; x < g_width; x++) {
                grid[y][x] = g_board_fixed[y][x];
            }
        }
        printf("ACTIONS %d\n", g_sol_len);
        for (int i = 0; i < g_sol_len; i++) {
            Placement *p = &g_placements[g_sol_pl[i]];
            printf("ACT %c", p->letter);
            for (int k = 0; k < 5; k++) {
                int cx = g_cell_x[p->cells[k]];
                int cy = g_cell_y[p->cells[k]];
                grid[cy][cx] = p->letter;
                printf(" %d,%d", cx, cy);
            }
            printf("\n");
        }
        printf("BOARD %d %d\n", g_width, g_height);
        for (int y = 0; y < g_height; y++) {
            for (int x = 0; x < g_width; x++) {
                putchar(grid[y][x]);
            }
            putchar('\n');
        }
    } else {
        printf("ACTIONS 0\n");
    }
    return 0;
}
