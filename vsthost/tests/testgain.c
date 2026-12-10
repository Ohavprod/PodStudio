/* A tiny VST2 plugin for testing the VST host (vsthost.py): gain x4 of parameter 0 (default 0.25 = unity),
   64 samples of delay (reported as initialDelay), settings as a chunk, and on Windows an editor window.
   Linux:   gcc -O2 -shared -fPIC -o testgain.so testgain.c
   Windows: clang -O2 -shared -o testgain.dll testgain.c -luser32 */
#include <stdint.h>
#include <string.h>
#include <stdlib.h>
#ifdef _WIN32
#include <windows.h>
#define EXPORT __declspec(dllexport)
#else
#define EXPORT __attribute__((visibility("default")))
#endif
typedef intptr_t (*Disp)(void*, int32_t, int32_t, intptr_t, void*, float);
typedef void (*Proc)(void*, float**, float**, int32_t);
typedef void (*SetP)(void*, int32_t, float);
typedef float (*GetP)(void*, int32_t);
typedef intptr_t (*Master)(void*, int32_t, int32_t, intptr_t, void*, float);
typedef struct { int32_t magic; Disp dispatcher; Proc process; SetP setParameter; GetP getParameter;
  int32_t numPrograms, numParams, numInputs, numOutputs, flags; intptr_t r1, r2;
  int32_t initialDelay, rq, oq; float ioRatio; void* object; void* user; int32_t uid, version;
  Proc processReplacing; void* pdr; char future[56]; } AEffect;
typedef struct { int16_t top, left, bottom, right; } ERect;
#define DELAY 64
typedef struct { AEffect e; float gain; float buf[2][DELAY]; int pos; char chunk[16]; ERect rect; void* child; int idles; } Me;
static intptr_t disp(void* p, int32_t op, int32_t idx, intptr_t v, void* ptr, float opt) {
  Me* me = (Me*)p;
  switch (op) {
    case 1: free(me); return 0;
    case 12: if (v) { memset(me->buf, 0, sizeof me->buf); me->pos = 0; } return 0;
    case 13: me->rect.top = 0; me->rect.left = 0; me->rect.bottom = 200; me->rect.right = 320; *(ERect**)ptr = &me->rect; return 1;
#ifdef _WIN32
    case 14: me->child = CreateWindowExA(0, "STATIC", "PodStudio test plugin", WS_CHILD | WS_VISIBLE, 10, 10, 300, 40, (HWND)ptr, 0, 0, 0); return 1;
    case 15: if (me->child) DestroyWindow((HWND)me->child); me->child = 0; return 0;
#endif
    case 19: me->idles++; return 0;
    case 45: strcpy((char*)ptr, "TestGain"); return 1;
    case 47: strcpy((char*)ptr, "PodTest"); return 1;
    case 23: memcpy(me->chunk, "GAIN", 4); memcpy(me->chunk + 4, &me->gain, 4); *(void**)ptr = me->chunk; return 8;
    case 24: if (v == 8 && !memcmp(ptr, "GAIN", 4)) memcpy(&me->gain, (char*)ptr + 4, 4); return 0;
  }
  return 0;
}
static void pr(void* p, float** in, float** out, int32_t n) {
  Me* me = (Me*)p;
  for (int i = 0; i < n; i++) {
    for (int c = 0; c < 2; c++) { float x = in[c][i]; out[c][i] = me->buf[c][me->pos] * me->gain * 4; me->buf[c][me->pos] = x; }
    me->pos = (me->pos + 1) % DELAY;
  }
}
static void sp(void* p, int32_t i, float v) { ((Me*)p)->gain = v; }
static float gp(void* p, int32_t i) { return ((Me*)p)->gain; }
EXPORT AEffect* VSTPluginMain(Master m) {
  if (!m(0, 1, 0, 0, 0, 0)) return 0;   /* audioMasterVersion */
  Me* me = calloc(1, sizeof(Me)); me->gain = 0.25f;
  me->e.magic = 0x56737450; me->e.dispatcher = disp; me->e.setParameter = sp; me->e.getParameter = gp;
  me->e.numParams = 1; me->e.numInputs = 2; me->e.numOutputs = 2;
  me->e.flags = (1 << 4) | (1 << 5)
#ifdef _WIN32
    | 1
#endif
    ;
  me->e.initialDelay = DELAY; me->e.processReplacing = pr; me->e.process = pr; return &me->e;
}
