#ifndef HEADLESS_NCURSES_SHIM_H
#define HEADLESS_NCURSES_SHIM_H

#include <stdarg.h>
#include <time.h>

typedef struct {
    int id;
    int nlines;
    int ncols;
    int begy;
    int begx;
} WINDOW;

extern WINDOW *stdscr;

#ifndef TRUE
#define TRUE 1
#endif
#ifndef FALSE
#define FALSE 0
#endif

#define COLOR_BLACK   0
#define COLOR_RED     1
#define COLOR_GREEN   2
#define COLOR_YELLOW  3
#define COLOR_BLUE    4
#define COLOR_MAGENTA 5
#define COLOR_CYAN    6
#define COLOR_WHITE   7

#define COLOR_PAIR(n) (n)

#define KEY_DOWN  0402
#define KEY_UP    0403
#define KEY_LEFT  0404
#define KEY_RIGHT 0405

WINDOW *initscr(void);
int start_color(void);
int init_pair(short pair, short f, short b);
int raw(void);
int curs_set(int visibility);
int noecho(void);
int keypad(WINDOW *win, int bf);
int bkgd(int ch);
int wbkgd(WINDOW *win, int ch);
WINDOW *subwin(WINDOW *orig, int nlines, int ncols, int begin_y, int begin_x);
int refresh(void);
int wrefresh(WINDOW *win);
int wprintw(WINDOW *win, const char *fmt, ...);
int getch(void);
int endwin(void);

time_t headless_time(time_t *tloc);

#ifdef PACMAN_UPSTREAM_UNIT
#define time(p) headless_time(p)
#define main pacman_upstream_main
#endif

#endif /* HEADLESS_NCURSES_SHIM_H */
