#include <dlfcn.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>

time_t time(time_t *tloc) {
    const char *s = getenv("ROGUE_SEED");
    if (s) {
        time_t val = (time_t)strtoll(s, NULL, 10);
        if (tloc) *tloc = val;
        return val;
    }
    typedef time_t (*time_fn)(time_t *);
    static time_fn real_time = NULL;
    if (!real_time) real_time = (time_fn)dlsym(RTLD_NEXT, "time");
    return real_time(tloc);
}

pid_t getpid(void) {
    const char *s = getenv("ROGUE_SEED");
    if (s) return 0;
    typedef pid_t (*getpid_fn)(void);
    static getpid_fn real_getpid = NULL;
    if (!real_getpid) real_getpid = (getpid_fn)dlsym(RTLD_NEXT, "getpid");
    return real_getpid();
}
