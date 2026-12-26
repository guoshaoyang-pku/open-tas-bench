#ifndef __KEYBOARD_H__
#define __KEYBOARD_H__

/* Headless shim replacing upstream lib/keyboard.h termios I/O. */
enum Keys {
  CTRL_C          = 3,
  KEY_ESC         = 27,
  KEY_ENTER       = 13,
  KEY_ARROW_UP    = 65,
  KEY_ARROW_DOWN  = 66,
  KEY_ARROW_LEFT  = 68,
  KEY_ARROW_RIGHT = 67,
  KEY_R_U         = 82,
  KEY_H_U         = 72,
  KEY_H_L         = 104,
  KEY_R_L         = 114
};

static inline void init_keyboard(void) {}
static inline void close_keyboard(void) {}
static inline int kbhit(void) { return 0; }
static inline int readch(void) { return 0; }

#endif /* __KEYBOARD_H__ */
