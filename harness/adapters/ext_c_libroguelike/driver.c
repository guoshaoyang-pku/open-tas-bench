/*
 * Headless deterministic driver for MichaelMackus/libroguelike (C, MIT).
 * Compiled with -Drand=rl_det_rand -Dsrand=rl_det_srand -lm.
 * Usage: libroguelike_driver <scenario> <seed> <policy> <max_steps>
 */
#include <float.h>
#include <limits.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Portable deterministic xorshift64* PRNG replacing libc rand()/srand(). */
static uint64_t g_rng_state = 0x9e3779b97f4a7c15ULL;

void rl_det_srand(unsigned int seed) {
    uint64_t s = (uint64_t)seed;
    g_rng_state = s ? s : 0x9e3779b97f4a7c15ULL;
    /* Warm up state */
    for (int i = 0; i < 4; ++i) {
        uint64_t x = g_rng_state;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        g_rng_state = x;
    }
}

int rl_det_rand(void) {
    uint64_t x = g_rng_state;
    x ^= x >> 12;
    x ^= x << 25;
    x ^= x >> 27;
    g_rng_state = x;
    uint64_t out = x * 0x2545f4914f6cdd1dULL;
    return (int)((out >> 33) & 0x7fffffffULL);
}

#define RL_IMPLEMENTATION
#include "roguelike.h"

static uint64_t fnv1a_hash_map(const RL_Map map) {
    uint64_t h = 14695981039346656037ULL;
    size_t total = (size_t)map.width * (size_t)map.height;
    for (size_t i = 0; i < total; ++i) {
        h ^= (uint64_t)map.tiles[i];
        h *= 1099511628211ULL;
    }
    return h;
}

static unsigned int manhattan_dist(unsigned int x0, unsigned int y0,
                                   unsigned int x1, unsigned int y1) {
    unsigned int dx = (x0 > x1) ? (x0 - x1) : (x1 - x0);
    unsigned int dy = (y0 > y1) ? (y0 - y1) : (y1 - y0);
    return dx + dy;
}

static int find_farthest_reachable(const RL_Graph graph, const RL_Map map,
                                   unsigned int *out_x, unsigned int *out_y,
                                   float *out_score) {
    float best = -1.0f;
    unsigned int bx = 0, by = 0;
    int found = 0;
    for (unsigned int y = 0; y < map.height; ++y) {
        for (unsigned int x = 0; x < map.width; ++x) {
            if (!rl_map_is_passable(map, x, y)) continue;
            float s = graph.nodes[y * map.width + x].score;
            if (s < FLT_MAX && s > best) {
                best = s;
                bx = x;
                by = y;
                found = 1;
            }
        }
    }
    if (found) {
        *out_x = bx;
        *out_y = by;
        *out_score = best;
    }
    return found;
}

static const char *dir_name(int dx, int dy) {
    if (dx == 0 && dy == -1) return "N";
    if (dx == 1 && dy == 0) return "E";
    if (dx == 0 && dy == 1) return "S";
    if (dx == -1 && dy == 0) return "W";
    return "?";
}

static RL_Status generate_scenario_map(const char *scenario, unsigned int seed,
                                       RL_Map *out_map, const char **out_gen_type) {
    rl_det_srand(seed);

    if (strcmp(scenario, "bsp_small_s101") == 0) {
        RL_Map map = rl_map_create(48, 24);
        RL_MapgenConfigBSP cfg = {
            .room_min_width = 4, .room_max_width = 6,
            .room_min_height = 4, .room_max_height = 6,
            .room_padding = 1, .draw_corridors = RL_ConnectBSP,
            .draw_doors = false, .max_splits = 3,
        };
        *out_map = map;
        *out_gen_type = "bsp";
        return rl_mapgen_bsp(map, cfg);
    } else if (strcmp(scenario, "bsp_medium_s202") == 0) {
        RL_Map map = rl_map_create(64, 28);
        RL_MapgenConfigBSP cfg = {
            .room_min_width = 4, .room_max_width = 8,
            .room_min_height = 4, .room_max_height = 7,
            .room_padding = 1, .draw_corridors = RL_ConnectBSP,
            .draw_doors = false, .max_splits = 4,
        };
        *out_map = map;
        *out_gen_type = "bsp";
        return rl_mapgen_bsp(map, cfg);
    } else if (strcmp(scenario, "bsp_doors_s303") == 0) {
        RL_Map map = rl_map_create(80, 32);
        RL_MapgenConfigBSP cfg = {
            .room_min_width = 4, .room_max_width = 8,
            .room_min_height = 4, .room_max_height = 8,
            .room_padding = 2, .draw_corridors = RL_ConnectRandomly,
            .draw_doors = true, .max_splits = 4,
        };
        *out_map = map;
        *out_gen_type = "bsp_doors";
        return rl_mapgen_bsp(map, cfg);
    } else if (strcmp(scenario, "bsp_corridors_s404") == 0) {
        RL_Map map = rl_map_create(72, 30);
        RL_MapgenConfigBSP cfg = {
            .room_min_width = 3, .room_max_width = 6,
            .room_min_height = 3, .room_max_height = 5,
            .room_padding = 2, .draw_corridors = RL_ConnectRandomly,
            .draw_doors = false, .max_splits = 5,
        };
        *out_map = map;
        *out_gen_type = "bsp";
        return rl_mapgen_bsp(map, cfg);
    } else if (strcmp(scenario, "cave_automata_s505") == 0) {
        RL_Map map = rl_map_create(60, 28);
        *out_map = map;
        *out_gen_type = "automata";
        return rl_mapgen_automata(map, RL_MAPGEN_AUTOMATA_DEFAULTS);
    } else if (strcmp(scenario, "cave_dense_s606") == 0) {
        RL_Map map = rl_map_create(80, 30);
        RL_MapgenConfigAutomata cfg = {
            .chance_cell_initialized = 50,
            .birth_threshold = 5,
            .survival_threshold = 4,
            .max_iterations = 4,
            .draw_corridors = true,
            .cull_unconnected = true,
            .fill_border = true,
        };
        *out_map = map;
        *out_gen_type = "automata";
        return rl_mapgen_automata(map, cfg);
    } else if (strcmp(scenario, "maze_medium_s707") == 0) {
        RL_Map map = rl_map_create(49, 25);
        *out_map = map;
        *out_gen_type = "maze";
        return rl_mapgen_maze(map);
    } else if (strcmp(scenario, "maze_large_s808") == 0) {
        RL_Map map = rl_map_create(79, 31);
        *out_map = map;
        *out_gen_type = "maze";
        return rl_mapgen_maze(map);
    }

    return RL_ErrorInvalidParameter;
}

int main(int argc, char **argv) {
    if (argc != 5) {
        fprintf(stderr, "Usage: %s <scenario> <seed> <policy> <max_steps>\n", argv[0]);
        return 2;
    }

    const char *scenario = argv[1];
    unsigned int seed = (unsigned int)strtoul(argv[2], NULL, 10);
    const char *policy = argv[3];
    int max_steps = atoi(argv[4]);
    if (max_steps <= 0) max_steps = 1000;

    RL_Map map = {0};
    const char *gen_type = "unknown";
    RL_Status st = generate_scenario_map(scenario, seed, &map, &gen_type);
    if (st != RL_OK) {
        fprintf(stderr, "Map generation failed for %s: %d\n", scenario, (int)st);
        return 1;
    }

    size_t total_cells = (size_t)map.width * (size_t)map.height;
    unsigned int passable_count = 0;
    for (unsigned int y = 0; y < map.height; ++y) {
        for (unsigned int x = 0; x < map.width; ++x) {
            if (rl_map_is_passable(map, x, y)) passable_count++;
        }
    }

    /* Upstream floodfill to locate the largest connected passable component. */
    RL_Graph ff = rl_graph_floodfill_largest_area(map);
    unsigned int anchor_x = 0, anchor_y = 0;
    int anchor_found = 0;
    for (unsigned int y = 0; y < map.height && !anchor_found; ++y) {
        for (unsigned int x = 0; x < map.width && !anchor_found; ++x) {
            if (rl_map_is_passable(map, x, y) && ff.nodes[y * map.width + x].score < FLT_MAX) {
                anchor_x = x;
                anchor_y = y;
                anchor_found = 1;
            }
        }
    }
    rl_graph_destroy(ff);
    if (!anchor_found) {
        fprintf(stderr, "No passable tile found for %s\n", scenario);
        rl_map_destroy(map);
        return 1;
    }

    /* Double-sweep Dijkstra diameter using upstream rl_graph_create_scored. */
    RL_Graph g_sweep = rl_graph_create_scored(
        map, rl_point(anchor_x, anchor_y),
        rl_graph_score_manhattan, rl_graph_neighbors_cardinal_passable);
    unsigned int goal_x = anchor_x, goal_y = anchor_y;
    float tmp_score = 0.0f;
    find_farthest_reachable(g_sweep, map, &goal_x, &goal_y, &tmp_score);
    rl_graph_destroy(g_sweep);

    RL_Graph dijkstra_goal = rl_graph_create_scored(
        map, rl_point(goal_x, goal_y),
        rl_graph_score_manhattan, rl_graph_neighbors_cardinal_passable);
    unsigned int start_x = goal_x, start_y = goal_y;
    float opt_score = 0.0f;
    find_farthest_reachable(dijkstra_goal, map, &start_x, &start_y, &opt_score);
    int optimal_steps = (int)(opt_score + 0.5f);

    uint64_t map_hash = fnv1a_hash_map(map);

    /* Run navigation policy */
    const int dxs[4] = {0, 1, 0, -1};
    const int dys[4] = {-1, 0, 1, 0};

    unsigned int cx = start_x, cy = start_y;
    int steps = 0;
    int solved = 0;
    const char *stop_reason = "max_steps";

    char *actions = (char *)malloc((size_t)max_steps + 1);
    unsigned char *visited = (unsigned char *)calloc(total_cells, 1);
    if (!actions || !visited) {
        fprintf(stderr, "Out of memory\n");
        free(actions);
        free(visited);
        rl_graph_destroy(dijkstra_goal);
        rl_map_destroy(map);
        return 1;
    }

    visited[cy * map.width + cx] = 1;

    while (steps < max_steps) {
        if (cx == goal_x && cy == goal_y) {
            solved = 1;
            stop_reason = "reached_goal";
            break;
        }

        if (strcmp(policy, "baseline_greedy_manhattan") == 0) {
            unsigned int cur_dist = manhattan_dist(cx, cy, goal_x, goal_y);
            int best_d = -1;
            unsigned int best_dist = cur_dist;
            for (int d = 0; d < 4; ++d) {
                int nx = (int)cx + dxs[d];
                int ny = (int)cy + dys[d];
                if (nx < 0 || ny < 0 || nx >= (int)map.width || ny >= (int)map.height) continue;
                if (!rl_map_is_passable(map, (unsigned int)nx, (unsigned int)ny)) continue;
                if (visited[(unsigned int)ny * map.width + (unsigned int)nx]) continue;
                unsigned int nd = manhattan_dist((unsigned int)nx, (unsigned int)ny, goal_x, goal_y);
                if (nd < best_dist) {
                    best_dist = nd;
                    best_d = d;
                }
            }
            if (best_d < 0) {
                stop_reason = "local_minimum";
                break;
            }
            cx = (unsigned int)((int)cx + dxs[best_d]);
            cy = (unsigned int)((int)cy + dys[best_d]);
            visited[cy * map.width + cx] = 1;
            actions[steps++] = dir_name(dxs[best_d], dys[best_d])[0];
        } else if (strcmp(policy, "tas_dijkstra_optimal") == 0) {
            RL_GraphNode *cur = rl_graph_node(dijkstra_goal, rl_point(cx, cy));
            if (!cur || cur->score >= FLT_MAX) {
                stop_reason = "unreachable";
                break;
            }
            RL_GraphNode *next = rl_graph_node_lowest_neighbor(dijkstra_goal, map, cur);
            if (!next || next->score >= cur->score) {
                stop_reason = "no_gradient";
                break;
            }
            int dx = (int)next->point.x - (int)cx;
            int dy = (int)next->point.y - (int)cy;
            const char *dn = dir_name(dx, dy);
            if (dn[0] == '?') {
                stop_reason = "invalid_step";
                break;
            }
            cx = (unsigned int)next->point.x;
            cy = (unsigned int)next->point.y;
            visited[cy * map.width + cx] = 1;
            actions[steps++] = dn[0];
        } else {
            fprintf(stderr, "Unknown policy: %s\n", policy);
            free(actions);
            free(visited);
            rl_graph_destroy(dijkstra_goal);
            rl_map_destroy(map);
            return 2;
        }
    }

    if (cx == goal_x && cy == goal_y && !solved) {
        solved = 1;
        stop_reason = "reached_goal";
    }

    unsigned int remaining_manhattan = manhattan_dist(cx, cy, goal_x, goal_y);
    RL_GraphNode *end_node = rl_graph_node(dijkstra_goal, rl_point(cx, cy));
    int remaining_dijkstra = (end_node && end_node->score < FLT_MAX)
        ? (int)(end_node->score + 0.5f) : -1;

    /* Emit JSON */
    printf("{");
    printf("\"scenario\":\"%s\",", scenario);
    printf("\"gen_type\":\"%s\",", gen_type);
    printf("\"seed\":%u,", seed);
    printf("\"policy\":\"%s\",", policy);
    printf("\"width\":%u,\"height\":%u,", map.width, map.height);
    printf("\"passable_cells\":%u,", passable_count);
    printf("\"map_fnv1a64\":\"%016llx\",", (unsigned long long)map_hash);
    printf("\"start\":[%u,%u],", start_x, start_y);
    printf("\"goal\":[%u,%u],", goal_x, goal_y);
    printf("\"end\":[%u,%u],", cx, cy);
    printf("\"optimal_steps\":%d,", optimal_steps);
    printf("\"steps\":%d,", steps);
    printf("\"max_steps\":%d,", max_steps);
    printf("\"remaining_manhattan\":%u,", remaining_manhattan);
    printf("\"remaining_dijkstra\":%d,", remaining_dijkstra);
    printf("\"solved\":%s,", solved ? "true" : "false");
    printf("\"stop_reason\":\"%s\",", stop_reason);
    printf("\"actions\":[");
    for (int i = 0; i < steps; ++i) {
        if (i > 0) printf(",");
        printf("\"%c\"", actions[i]);
    }
    printf("]}\n");

    free(actions);
    free(visited);
    rl_graph_destroy(dijkstra_goal);
    rl_map_destroy(map);
    return 0;
}
