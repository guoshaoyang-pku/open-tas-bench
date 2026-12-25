#include <stdlib.h>
#include <time.h>
#include <unistd.h>

static time_t det_time(time_t *tloc) {
    const char *s = getenv("ROGUE_SEED");
    time_t val = s ? (time_t)strtoll(s, NULL, 10) : time(NULL);
    if (tloc) {
        *tloc = val;
    }
    return val;
}

static pid_t det_getpid(void) {
    const char *s = getenv("ROGUE_SEED");
    if (s) {
        return 0;
    }
    return getpid();
}

typedef struct {
    const void *replacement;
    const void *replacee;
} interpose_t;

__attribute__((used))
static const interpose_t interposers[] __attribute__((section("__DATA,__interpose"))) = {
    { (const void *)det_time, (const void *)time },
    { (const void *)det_getpid, (const void *)getpid },
};
