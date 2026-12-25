#ifndef SHEEP_SNAKE_NCURSES_SHIM_H
#define SHEEP_SNAKE_NCURSES_SHIM_H

/* Headless ncurses + time/sleep shim for Sheep42/ncurses-snake (MIT).
 * Included by unmodified snake.c via -I"$ADAPTER_DIR/shim".
 */
#include <stdbool.h>
#include <stdarg.h>
#include <time.h>
#include <unistd.h>

typedef struct _shim_win {
    int dummy;
} WINDOW;

extern WINDOW *stdscr;

#ifndef TRUE
#define TRUE 1
#endif
#ifndef FALSE
#define FALSE 0
#endif
#ifndef ERR
#define ERR (-1)
#endif

#define KEY_DOWN  0x102
#define KEY_UP    0x103
#define KEY_LEFT  0x104
#define KEY_RIGHT 0x105

int shim_max_y(void);
int shim_max_x(void);
int shim_getch(void);
int shim_refresh(void);
time_t shim_time(time_t *t);
int shim_usleep(unsigned int usec);
unsigned int shim_sleep(unsigned int seconds);

static inline WINDOW *initscr(void) { return stdscr; }
static inline int noecho(void) { return 0; }
static inline int keypad(WINDOW *win, bool bf) { (void)win; (void)bf; return 0; }
static inline int cbreak(void) { return 0; }
static inline int nocbreak(void) { return 0; }
static inline void timeout(int delay) { (void)delay; }
static inline int curs_set(int visibility) { (void)visibility; return 0; }
static inline int clear(void) { return 0; }
static inline int mvprintw(int y, int x, const char *fmt, ...) {
    (void)y; (void)x; (void)fmt;
    return 0;
}
static inline int endwin(void) { return 0; }

#define getmaxyx(win, y, x) do { (void)(win); (y) = shim_max_y(); (x) = shim_max_x(); } while (0)
#define getch()   shim_getch()
#define refresh() shim_refresh()

/* Redirect time(), usleep(), and sleep() inside snake.c cleanly. */
#define time(t)   shim_time(t)
#define usleep(u) shim_usleep(u)
#define sleep(s)  shim_sleep(s)

#endif
