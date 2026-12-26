#include "tengine.h"

#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Deterministic xorshift64* PRNG linked against unmodified upstream tengine.c
 * compiled with -Drand=te_det_rand -Dsrand=te_det_srand. */
static uint64_t g_rng_state = 1;
static uint32_t g_scenario_seed = 420;

void te_det_srand(unsigned int seed) {
  (void)seed;
  g_rng_state = ((uint64_t)g_scenario_seed ^ 0x9E3779B97F4A7C15ULL);
  if (g_rng_state == 0) {
    g_rng_state = 0x123456789ABCDEFULL;
  }
}

int te_det_rand(void) {
  uint64_t x = g_rng_state;
  x ^= x >> 12;
  x ^= x << 25;
  x ^= x >> 27;
  g_rng_state = x;
  return (int)(((x * 2685821657736338717ULL) >> 33) & 0x7fffffffULL);
}

static PieceOrientation ori_from_idx(int idx) {
  switch (idx & 3) {
    case 0: return PO_ZERO;
    case 1: return PO_RIGHT;
    case 2: return PO_TWO;
    default: return PO_LEFT;
  }
}

static char piece_char(PieceType t) {
  switch (t) {
    case PT_I: return 'I';
    case PT_O: return 'O';
    case PT_T: return 'T';
    case PT_S: return 'S';
    case PT_Z: return 'Z';
    case PT_J: return 'J';
    case PT_L: return 'L';
    default: return '?';
  }
}

static int board_filled(const int b[WIDTH * HEIGHT], int x, int y) {
  if (x < 0 || x >= WIDTH || y >= HEIGHT) return 1;
  if (y < 0) return 0;
  return b[WIDTH * y + x] != -1;
}

static int piece_collides(const int b[WIDTH * HEIGHT], PieceType t,
                          PieceOrientation o, int px, int py) {
  PieceOffsets off = te_get_piece_offsets(t, o);
  return board_filled(b, px, py) ||
         board_filled(b, px + off.ox_1, py + off.oy_1) ||
         board_filled(b, px + off.ox_2, py + off.oy_2) ||
         board_filled(b, px + off.ox_3, py + off.oy_3);
}

static int piece_in_top_bounds(PieceType t, PieceOrientation o, int px, int py) {
  PieceOffsets off = te_get_piece_offsets(t, o);
  return py >= 0 && (py + off.oy_1) >= 0 &&
         (py + off.oy_2) >= 0 && (py + off.oy_3) >= 0 &&
         px >= 0 && px < WIDTH &&
         (px + off.ox_1) >= 0 && (px + off.ox_1) < WIDTH &&
         (px + off.ox_2) >= 0 && (px + off.ox_2) < WIDTH &&
         (px + off.ox_3) >= 0 && (px + off.ox_3) < WIDTH;
}

/* Simulate dropping piece at (px, rot_idx) on board `src`, writing result to `dst`.
 * Returns 1 if valid & within bounds, 0 otherwise. */
static int simulate_drop(const int src[WIDTH * HEIGHT], PieceType t, int rot_idx,
                         int px, int dst[WIDTH * HEIGHT], int *out_y,
                         int *out_cleared, double *out_landing_height,
                         int *out_eroded_cells) {
  PieceOrientation o = ori_from_idx(rot_idx);
  PieceOffsets off = te_get_piece_offsets(t, o);

  /* Ensure all x coords are strictly inside [0, WIDTH). */
  if (px < 0 || px >= WIDTH ||
      px + off.ox_1 < 0 || px + off.ox_1 >= WIDTH ||
      px + off.ox_2 < 0 || px + off.ox_2 >= WIDTH ||
      px + off.ox_3 < 0 || px + off.ox_3 >= WIDTH) {
    return 0;
  }

  /* Start at y=0 and drop down until collision. */
  int py = 0;
  if (piece_collides(src, t, o, px, py)) {
    return 0;
  }
  while (!piece_collides(src, t, o, px, py + 1)) {
    py++;
  }

  if (!piece_in_top_bounds(t, o, px, py)) {
    return 0;
  }

  int xs[4] = { px, px + off.ox_1, px + off.ox_2, px + off.ox_3 };
  int ys[4] = { py, py + off.oy_1, py + off.oy_2, py + off.oy_3 };

  int min_y = ys[0], max_y = ys[0];
  for (int i = 1; i < 4; i++) {
    if (ys[i] < min_y) min_y = ys[i];
    if (ys[i] > max_y) max_y = ys[i];
  }
  /* Height measured from bottom (1..20). */
  double lh = 0.5 * ((double)(HEIGHT - min_y) + (double)(HEIGHT - max_y));

  memcpy(dst, src, sizeof(int) * WIDTH * HEIGHT);
  for (int i = 0; i < 4; i++) {
    dst[WIDTH * ys[i] + xs[i]] = (int)t;
  }

  int cleared = 0;
  int piece_cells_cleared = 0;
  int write_row = HEIGHT - 1;
  for (int r = HEIGHT - 1; r >= 0; r--) {
    int full = 1;
    for (int c = 0; c < WIDTH; c++) {
      if (dst[WIDTH * r + c] == -1) {
        full = 0;
        break;
      }
    }
    if (full) {
      cleared++;
      for (int i = 0; i < 4; i++) {
        if (ys[i] == r) piece_cells_cleared++;
      }
    } else {
      if (write_row != r) {
        memcpy(&dst[WIDTH * write_row], &dst[WIDTH * r], sizeof(int) * WIDTH);
      }
      write_row--;
    }
  }
  for (int r = write_row; r >= 0; r--) {
    for (int c = 0; c < WIDTH; c++) {
      dst[WIDTH * r + c] = -1;
    }
  }

  *out_y = py;
  *out_cleared = cleared;
  *out_landing_height = lh;
  *out_eroded_cells = cleared * piece_cells_cleared;
  return 1;
}

static void board_stats(const int b[WIDTH * HEIGHT], int *out_max_h,
                        int *out_holes, int *out_row_trans,
                        int *out_col_trans, int *out_well_sums) {
  int col_h[WIDTH];
  int max_h = 0;
  int holes = 0;
  for (int c = 0; c < WIDTH; c++) {
    int h = 0;
    int seen = 0;
    for (int r = 0; r < HEIGHT; r++) {
      int filled = (b[WIDTH * r + c] != -1);
      if (filled && !seen) {
        seen = 1;
        h = HEIGHT - r;
      } else if (!filled && seen) {
        holes++;
      }
    }
    col_h[c] = h;
    if (h > max_h) max_h = h;
  }

  int row_trans = 0;
  for (int r = 0; r < HEIGHT; r++) {
    int prev = 1; /* left wall filled */
    for (int c = 0; c < WIDTH; c++) {
      int cur = (b[WIDTH * r + c] != -1);
      if (cur != prev) row_trans++;
      prev = cur;
    }
    if (prev == 0) row_trans++; /* right wall filled */
  }

  int col_trans = 0;
  for (int c = 0; c < WIDTH; c++) {
    int prev = 1; /* floor filled */
    for (int r = HEIGHT - 1; r >= 0; r--) {
      int cur = (b[WIDTH * r + c] != -1);
      if (cur != prev) col_trans++;
      prev = cur;
    }
    if (prev == 1) col_trans++; /* top is open */
  }

  int well_sums = 0;
  for (int c = 0; c < WIDTH; c++) {
    int depth = 0;
    for (int r = 0; r < HEIGHT; r++) {
      if (b[WIDTH * r + c] != -1) break;
      int left_f = (c == 0) ? 1 : (b[WIDTH * r + (c - 1)] != -1);
      int right_f = (c == WIDTH - 1) ? 1 : (b[WIDTH * r + (c + 1)] != -1);
      if (left_f && right_f) {
        depth++;
        well_sums += depth;
      } else {
        depth = 0;
      }
    }
  }

  *out_max_h = max_h;
  *out_holes = holes;
  *out_row_trans = row_trans;
  *out_col_trans = col_trans;
  *out_well_sums = well_sums;
}

static double eval_baseline(const int b[WIDTH * HEIGHT], int cleared) {
  int max_h, holes, rt, ct, ws;
  board_stats(b, &max_h, &holes, &rt, &ct, &ws);
  return -1.0 * (double)max_h - 1.5 * (double)holes + 0.5 * (double)cleared;
}

static double eval_dellacherie(const int b[WIDTH * HEIGHT],
                               double landing_height, int eroded_cells) {
  int max_h, holes, rt, ct, ws;
  board_stats(b, &max_h, &holes, &rt, &ct, &ws);
  double score =
      -4.500158825082766 * landing_height +
       3.4181268101392694 * (double)eroded_cells -
       3.2178882868487753 * (double)rt -
       9.348695305445199 * (double)ct -
       7.899265427351652 * (double)holes -
       3.3855972247263626 * (double)ws;
  if (max_h >= 17) {
    score -= 100.0 * (double)(max_h - 16);
  }
  return score;
}

typedef struct Cand {
  int rot;
  int x;
  int y;
  int cleared;
  double score;
  int board[WIDTH * HEIGHT];
} Cand;

static int gen_candidates(const int src[WIDTH * HEIGHT], PieceType t,
                          int use_dellacherie, Cand out[40]) {
  int n = 0;
  int max_rot = (t == PT_O) ? 1 : 4;
  for (int rot = 0; rot < max_rot; rot++) {
    for (int x = 0; x < WIDTH; x++) {
      int y = 0, cleared = 0, eroded = 0;
      double lh = 0.0;
      Cand *c = &out[n];
      if (!simulate_drop(src, t, rot, x, c->board, &y, &cleared, &lh, &eroded)) {
        continue;
      }
      c->rot = rot;
      c->x = x;
      c->y = y;
      c->cleared = cleared;
      c->score = use_dellacherie
                     ? eval_dellacherie(c->board, lh, eroded)
                     : eval_baseline(c->board, cleared);
      n++;
    }
  }
  return n;
}

static int cmp_cand_desc(const void *a, const void *b) {
  const Cand *ca = (const Cand *)a;
  const Cand *cb = (const Cand *)b;
  if (cb->score > ca->score) return 1;
  if (cb->score < ca->score) return -1;
  if (ca->rot != cb->rot) return ca->rot - cb->rot;
  return ca->x - cb->x;
}

static int choose_move_baseline(const int board[WIDTH * HEIGHT], PieceType cur,
                                int *out_rot, int *out_x) {
  Cand cands[40];
  int n = gen_candidates(board, cur, 0, cands);
  if (n == 0) return 0;
  qsort(cands, (size_t)n, sizeof(Cand), cmp_cand_desc);
  *out_rot = cands[0].rot;
  *out_x = cands[0].x;
  return 1;
}

static int choose_move_tas(const int board[WIDTH * HEIGHT], PieceType cur,
                           PieceType next_p, int lines_so_far, int target_lines,
                           int *out_rot, int *out_x) {
  Cand cands1[40];
  int n1 = gen_candidates(board, cur, 1, cands1);
  if (n1 == 0) return 0;
  qsort(cands1, (size_t)n1, sizeof(Cand), cmp_cand_desc);

  int beam = n1 < 12 ? n1 : 12;
  double best_total = -1e30;
  int best_rot = cands1[0].rot;
  int best_x = cands1[0].x;

  for (int i = 0; i < beam; i++) {
    double total;
    if (lines_so_far + cands1[i].cleared >= target_lines) {
      total = 1e6 + cands1[i].score;
    } else {
      Cand cands2[40];
      int n2 = gen_candidates(cands1[i].board, next_p, 1, cands2);
      if (n2 == 0) {
        total = -1e9 + cands1[i].score;
      } else {
        double best2 = -1e30;
        for (int j = 0; j < n2; j++) {
          double v = cands2[j].score;
          if (lines_so_far + cands1[i].cleared + cands2[j].cleared >= target_lines) {
            v = 5e5 + v;
          }
          if (v > best2) best2 = v;
        }
        total = best2 + 0.05 * cands1[i].score;
      }
    }
    if (total > best_total) {
      best_total = total;
      best_rot = cands1[i].rot;
      best_x = cands1[i].x;
    }
  }

  *out_rot = best_rot;
  *out_x = best_x;
  return 1;
}

static void build_scenario_board(const char *scenario, int data[220]) {
  for (int i = 0; i < 220; i++) data[i] = -1;

  if (strcmp(scenario, "empty_clean_s101") == 0 ||
      strcmp(scenario, "empty_clean_s202") == 0) {
    return;
  }

  if (strcmp(scenario, "well_tetris_s303") == 0) {
    for (int r = 16; r < 20; r++) {
      for (int c = 0; c < 9; c++) {
        data[WIDTH * r + c] = PT_J;
      }
    }
    return;
  }

  if (strcmp(scenario, "checker_cheese_s404") == 0) {
    for (int r = 15; r < 20; r++) {
      for (int c = 0; c < WIDTH; c++) {
        if ((c + r * 3) % 5 != 0) {
          data[WIDTH * r + c] = PT_L;
        }
      }
    }
    return;
  }

  if (strcmp(scenario, "high_stack_s505") == 0) {
    for (int r = 11; r < 20; r++) {
      for (int c = 0; c < WIDTH; c++) {
        if (c == (r * 2 + 1) % WIDTH || (r % 3 == 0 && c == 9)) continue;
        data[WIDTH * r + c] = PT_T;
      }
    }
    return;
  }

  if (strcmp(scenario, "center_gap_s606") == 0) {
    for (int r = 14; r < 20; r++) {
      for (int c = 0; c < WIDTH; c++) {
        if (c == 4 || c == 5) continue;
        if ((r == 14 && (c == 0 || c == 9))) continue;
        data[WIDTH * r + c] = PT_S;
      }
    }
    return;
  }

  if (strcmp(scenario, "slope_left_s707") == 0) {
    for (int c = 0; c < WIDTH; c++) {
      int h = (c < 7) ? (7 - c) : 0;
      for (int r = HEIGHT - h; r < HEIGHT; r++) {
        if (r == HEIGHT - 1 && c == 2) continue;
        data[WIDTH * r + c] = PT_Z;
      }
    }
    return;
  }

  if (strcmp(scenario, "tight_garbage_s808") == 0) {
    for (int r = 9; r < 20; r++) {
      int hole1 = (r * 3 + 2) % WIDTH;
      int hole2 = (r * 7 + 1) % WIDTH;
      for (int c = 0; c < WIDTH; c++) {
        if (c == hole1 || c == hole2) continue;
        data[WIDTH * r + c] = PT_I;
      }
    }
    return;
  }
}

int main(int argc, char **argv) {
  if (argc < 6) {
    fprintf(stderr, "Usage: %s <scenario> <seed> <policy> <target_lines> <max_pieces>\n", argv[0]);
    return 1;
  }
  const char *scenario = argv[1];
  uint32_t seed = (uint32_t)strtoul(argv[2], NULL, 10);
  const char *policy = argv[3];
  int target_lines = atoi(argv[4]);
  int max_pieces = atoi(argv[5]);
  int use_tas = (strcmp(policy, "tas_dellacherie_beam2") == 0);

  g_scenario_seed = seed;
  te_init_system();

  int init_board[220];
  build_scenario_board(scenario, init_board);
  te_load_board(init_board);

  TState *st = te_get_state();
  int pieces_placed = 0;
  int topped_out = 0;

  printf("{\"scenario\":\"%s\",\"seed\":%u,\"policy\":\"%s\",\"target_lines\":%d,\"max_pieces\":%d,\"actions\":[",
         scenario, seed, policy, target_lines, max_pieces);

  int first_action = 1;
  while (!te_is_game_over() && pieces_placed < max_pieces &&
         (int)st->num_lines_cleared < target_lines) {
    Board *cb = te_get_committed_board();
    Piece cur = te_get_current_piece();
    int next_len = 0;
    PieceType *next_buf = te_get_next_piece_buf(&next_len);
    PieceType next_p = (next_len > 0) ? next_buf[0] : cur.type;

    int target_rot = 0, target_x = cur.x;
    int ok = 0;
    if (use_tas) {
      ok = choose_move_tas(cb->data, cur.type, next_p,
                           (int)st->num_lines_cleared, target_lines,
                           &target_rot, &target_x);
    } else {
      ok = choose_move_baseline(cb->data, cur.type, &target_rot, &target_x);
    }

    if (!ok) {
      topped_out = 1;
      break;
    }

    /* Execute real tengine API actions */
    for (int r = 0; r < target_rot; r++) {
      te_rotate_right();
    }
    int guard = 0;
    while (te_get_current_piece().x > target_x && guard++ < 15) {
      int prev_x = te_get_current_piece().x;
      te_move_left();
      if (te_get_current_piece().x == prev_x) break;
    }
    guard = 0;
    while (te_get_current_piece().x < target_x && guard++ < 15) {
      int prev_x = te_get_current_piece().x;
      te_move_right();
      if (te_get_current_piece().x == prev_x) break;
    }

    te_get_ghost();
    Piece gp = st->ghost_piece;
    /* Guard against negative y OOB write inside upstream te_commit() */
    if (!piece_in_top_bounds(gp.type, gp.orientation, gp.x, gp.y)) {
      topped_out = 1;
      break;
    }

    uint32_t lines_before = st->num_lines_cleared;
    char pc = piece_char(cur.type);
    int actual_rot = target_rot;
    int actual_x = gp.x;
    int actual_y = gp.y;

    te_hard_drop();
    pieces_placed++;
    int cleared = (int)(st->num_lines_cleared - lines_before);

    if (!first_action) printf(",");
    first_action = 0;
    printf("{\"i\":%d,\"piece\":\"%c\",\"rot\":%d,\"x\":%d,\"y\":%d,\"cleared\":%d,\"score\":%d,\"lines\":%u}",
           pieces_placed - 1, pc, actual_rot, actual_x, actual_y, cleared,
           st->score, st->num_lines_cleared);
  }

  if (te_is_game_over()) topped_out = 1;
  int solved = (!topped_out && (int)st->num_lines_cleared >= target_lines) ? 1 : 0;

  Board *fb = te_get_committed_board();
  printf("],\"lines_cleared\":%u,\"score\":%d,\"level\":%u,\"pieces_placed\":%d,\"game_over\":%s,\"solved\":%s,\"final_board\":[",
         st->num_lines_cleared, st->score, st->level, pieces_placed,
         topped_out ? "true" : "false", solved ? "true" : "false");
  for (int i = 0; i < WIDTH * HEIGHT; i++) {
    if (i > 0) printf(",");
    printf("%d", fb->data[i] != -1 ? 1 : 0);
  }
  printf("]}\n");

  te_destroy_system();
  return 0;
}
