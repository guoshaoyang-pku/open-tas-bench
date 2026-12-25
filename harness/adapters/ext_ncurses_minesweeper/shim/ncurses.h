#ifndef NCURSES_SHIM_H
#define NCURSES_SHIM_H

/* Minimal headless shim for ncurses-minesweeper core game logic (no GUI). */
#define KEY_DOWN  0x102
#define KEY_UP    0x103
#define KEY_LEFT  0x104
#define KEY_RIGHT 0x105
#define KEY_ENTER 0x157

static inline int beep(void) { return 0; }
static inline int flash(void) { return 0; }

#endif
