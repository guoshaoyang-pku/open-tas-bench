// Headless curses stub for Agduria deterministic integration.
// Replaces <curses.h> at compile time without modifying upstream sources.
#pragma once

typedef void WINDOW;
typedef unsigned int chtype;

static WINDOW *stdscr = nullptr;

#define TRUE 1
#define FALSE 0
#define ERR (-1)
#define OK 0

#define COLOR_BLACK 0
#define COLOR_RED 1
#define COLOR_GREEN 2
#define COLOR_YELLOW 3
#define COLOR_BLUE 4
#define COLOR_MAGENTA 5
#define COLOR_CYAN 6
#define COLOR_WHITE 7

#define KEY_DOWN 0402
#define KEY_UP 0403
#define KEY_LEFT 0404
#define KEY_RIGHT 0405
#define KEY_HOME 0406
#define KEY_BACKSPACE 0407
#define KEY_F0 0410
#define KEY_F(n) (KEY_F0 + (n))
#define KEY_DC 0512
#define KEY_IC 0513
#define KEY_NPAGE 0522
#define KEY_PPAGE 0523
#define KEY_ENTER 0527
#define KEY_END 0550

#define COLOR_PAIR(n) (n)

inline WINDOW *initscr() { return nullptr; }
inline int endwin() { return OK; }
inline int cbreak() { return OK; }
inline int noecho() { return OK; }
inline int keypad(WINDOW *, int) { return OK; }
inline int curs_set(int) { return OK; }
inline int has_colors() { return TRUE; }
inline int can_change_color() { return TRUE; }
inline int start_color() { return OK; }
inline int init_color(short, short, short, short) { return OK; }
inline int init_pair(short, short, short) { return OK; }
inline int attron(int) { return OK; }
inline int attroff(int) { return OK; }
inline int clear() { return OK; }
inline int refresh() { return OK; }
inline int move(int, int) { return OK; }
inline int addch(unsigned int) { return OK; }
inline int addstr(const char *) { return OK; }
inline int getch() { return 'q'; }

#define getyx(win, y, x) do { (y) = 0; (x) = 0; } while (0)
#define getmaxyx(win, y, x) do { (y) = 24; (x) = 80; } while (0)
inline const char *keyname(int) { return "key"; }
