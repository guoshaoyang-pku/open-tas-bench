/* Minimal headless driver for jvns/snake (pinned 7b900e73).
 * Links src/backend.c standalone without ncurses.
 *
 * NOTE: src/backend.h declares:
 *   Board* create_board(PointList* foods, PointList* snake, int xmax, int ymax);
 * while src/backend.c defines:
 *   Board* create_board(PointList* snake, PointList* foods, int xmax, int ymax);
 * We pass (snake, foods, xmax, ymax) to match src/backend.c and src/main.c.
 */
#include "backend.h"
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int list_len(PointList* p) {
  int n = 0;
  while (p) {
    n++;
    p = p->next;
  }
  return n;
}

static char dir_to_char(enum Direction d) {
  switch (d) {
    case UP: return 'U';
    case DOWN: return 'D';
    case LEFT: return 'L';
    case RIGHT: return 'R';
  }
  return 'R';
}

static bool char_to_dir(char c, enum Direction* out) {
  switch (c) {
    case 'U': case 'u': *out = UP; return true;
    case 'D': case 'd': *out = DOWN; return true;
    case 'L': case 'l': *out = LEFT; return true;
    case 'R': case 'r': *out = RIGHT; return true;
    default: return false;
  }
}

static bool is_reverse(Board* board, int nx, int ny) {
  return board->snake && board->snake->next &&
         board->snake->next->x == nx && board->snake->next->y == ny;
}

static bool is_safe_cell(Board* board, int nx, int ny) {
  if (nx < 0 || ny < 0 || nx >= board->xmax || ny >= board->ymax) return false;
  if (is_reverse(board, nx, ny)) return false;
  PointList probe = { nx, ny, NULL };
  /* Note: backend.c checks list_contains(beginning, board->snake) including tail. */
  if (list_contains(&probe, board->snake)) return false;
  return true;
}

static enum Direction choose_food_seeker(Board* board, enum Direction cur) {
  int hx = board->snake->x;
  int hy = board->snake->y;

  /* Find nearest food by Manhattan distance. */
  PointList* best_food = board->foods;
  int best_fdist = 1000000;
  for (PointList* f = board->foods; f; f = f->next) {
    int d = abs(f->x - hx) + abs(f->y - hy);
    if (d < best_fdist) {
      best_fdist = d;
      best_food = f;
    }
  }

  enum Direction dirs[4] = { RIGHT, DOWN, LEFT, UP };
  enum Direction best_dir = cur;
  int best_score = 1000000;
  bool found_safe = false;

  for (int i = 0; i < 4; i++) {
    enum Direction d = dirs[i];
    int nx = hx + (d == RIGHT ? 1 : d == LEFT ? -1 : 0);
    int ny = hy + (d == DOWN ? 1 : d == UP ? -1 : 0);
    if (!is_safe_cell(board, nx, ny)) continue;
    int score = best_food ? (abs(best_food->x - nx) + abs(best_food->y - ny)) : 0;
    if (!found_safe || score < best_score) {
      found_safe = true;
      best_score = score;
      best_dir = d;
    }
  }
  return best_dir;
}

static void free_list(PointList* p) {
  while (p) {
    PointList* nxt = p->next;
    free(p);
    p = nxt;
  }
}

static void print_points(FILE* out, PointList* p) {
  for (PointList* cur = p; cur; cur = cur->next) {
    fprintf(out, "%d,%d;", cur->x, cur->y);
  }
}

int main(int argc, char** argv) {
  unsigned int seed = 42;
  int width = 20;
  int height = 15;
  int max_steps = 200;
  int num_foods = 6;
  const char* mode = "baseline";
  const char* tape_path = NULL;
  bool dump_trace = false;

  for (int i = 1; i < argc; i++) {
    if (strcmp(argv[i], "--seed") == 0 && i + 1 < argc) {
      seed = (unsigned int)strtoul(argv[++i], NULL, 10);
    } else if (strcmp(argv[i], "--width") == 0 && i + 1 < argc) {
      width = atoi(argv[++i]);
    } else if (strcmp(argv[i], "--height") == 0 && i + 1 < argc) {
      height = atoi(argv[++i]);
    } else if (strcmp(argv[i], "--max-steps") == 0 && i + 1 < argc) {
      max_steps = atoi(argv[++i]);
    } else if (strcmp(argv[i], "--foods") == 0 && i + 1 < argc) {
      num_foods = atoi(argv[++i]);
    } else if (strcmp(argv[i], "--mode") == 0 && i + 1 < argc) {
      mode = argv[++i];
    } else if (strcmp(argv[i], "--tape") == 0 && i + 1 < argc) {
      tape_path = argv[++i];
    } else if (strcmp(argv[i], "--dump-trace") == 0) {
      dump_trace = true;
    } else {
      fprintf(stderr, "Unknown arg: %s\n", argv[i]);
      return 2;
    }
  }

  srand(seed);
  /* Parameter order matches src/backend.c: (snake, foods, xmax, ymax). */
  Board* board = create_board(create_snake(), NULL, width, height);
  for (int i = 0; i < num_foods; i++) {
    if (list_len(board->snake) + list_len(board->foods) >= width * height) break;
    add_new_food(board);
  }

  char* tape_buf = NULL;
  int tape_len = 0;
  if (tape_path) {
    FILE* tf = fopen(tape_path, "r");
    if (!tf) {
      fprintf(stderr, "Failed to open tape: %s\n", tape_path);
      return 2;
    }
    fseek(tf, 0, SEEK_END);
    long sz = ftell(tf);
    fseek(tf, 0, SEEK_SET);
    tape_buf = malloc((size_t)sz + 1);
    int c;
    while ((c = fgetc(tf)) != EOF) {
      enum Direction tmp;
      if (char_to_dir((char)c, &tmp)) {
        tape_buf[tape_len++] = dir_to_char(tmp);
      }
    }
    tape_buf[tape_len] = '\0';
    fclose(tf);
  }

  char* actions = malloc((size_t)max_steps + 1);
  int steps = 0;
  bool game_over = false;
  enum Direction dir = RIGHT;

  if (dump_trace) {
    printf("INIT|s=");
    print_points(stdout, board->snake);
    printf("|f=");
    print_points(stdout, board->foods);
    printf("\n");
  }

  for (int t = 0; t < max_steps; t++) {
    if (tape_buf) {
      if (t >= tape_len) break;
      char_to_dir(tape_buf[t], &dir);
    } else if (strcmp(mode, "scripted") == 0) {
      dir = choose_food_seeker(board, dir);
    } else {
      dir = RIGHT; /* baseline: straight-line right until wall death */
    }

    actions[steps++] = dir_to_char(dir);
    enum Status st = move_snake(board, dir);
    if (dump_trace) {
      printf("T%d|d=%c|st=%d|s=", t, dir_to_char(dir), st == SUCCESS ? 1 : 0);
      print_points(stdout, board->snake);
      printf("|f=");
      print_points(stdout, board->foods);
      printf("\n");
    }
    if (st == FAILURE) {
      game_over = true;
      break;
    }
    if (list_len(board->snake) + list_len(board->foods) >= width * height) {
      break;
    }
  }
  actions[steps] = '\0';

  int snake_len = list_len(board->snake);
  int score = snake_len - 2; /* initial snake length is 2 */
  if (!dump_trace) {
    printf("{\"seed\":%u,\"width\":%d,\"height\":%d,\"mode\":\"%s\","
           "\"steps\":%d,\"game_over\":%s,\"snake_length\":%d,"
           "\"score\":%d,\"actions\":\"%s\"}\n",
           seed, width, height, tape_path ? "tape" : mode,
           steps, game_over ? "true" : "false", snake_len, score, actions);
  }

  free(actions);
  free(tape_buf);
  free_list(board->snake);
  free_list(board->foods);
  free(board);
  return 0;
}
