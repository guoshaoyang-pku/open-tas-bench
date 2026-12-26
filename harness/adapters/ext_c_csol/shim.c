/* Minimal headless shim for nielssp/csol src/game.c.
 * Allows compiling and linking unmodified upstream src/card.c and src/game.c
 * without ncurses.h, rc.c, or util.c.
 * The Game rule structs are constructed directly via upstream new_game() / new_game_rule().
 */

#include <stdlib.h>
#include <string.h>

char *combine_paths(const char *p1, const char *p2) {
  size_t l1 = p1 ? strlen(p1) : 0;
  size_t l2 = p2 ? strlen(p2) : 0;
  char *out = malloc(l1 + l2 + 2);
  if (!out) return NULL;
  if (l1) memcpy(out, p1, l1);
  out[l1] = '/';
  if (l2) memcpy(out + l1 + 1, p2, l2);
  out[l1 + 1 + l2] = '\0';
  return out;
}

int file_exists(const char *path) {
  (void)path;
  return 0;
}

void execute_file(const char *path) {
  (void)path;
}

void execute_dir(const char *path) {
  (void)path;
}
