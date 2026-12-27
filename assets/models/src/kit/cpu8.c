/* montage-lead 27.12: программы видят 8 ядер вместо 256. Blender заводит поток на каждое видимое ядро, а процессов на машине 16 896 на всех. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <unistd.h>
#include <stdlib.h>
static long n(void){ const char *t = getenv("THREADS"); int k = t ? atoi(t) : 0; return k > 0 ? k : 8; }
int get_nprocs(void){ return n(); }
int get_nprocs_conf(void){ return n(); }
long sysconf(int k){ static long (*f)(int); if(!f) f = dlsym(RTLD_NEXT, "sysconf"); return k == _SC_NPROCESSORS_ONLN || k == _SC_NPROCESSORS_CONF ? n() : f(k); }
