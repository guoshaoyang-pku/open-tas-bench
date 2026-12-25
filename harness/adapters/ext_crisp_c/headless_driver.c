#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "cglp.h"
#include "machineDependent.h"

#ifndef ADD_GAME_FN
#error "ADD_GAME_FN must be defined at compile time"
#endif

extern void ADD_GAME_FN(void);

/* Minimal self-contained SHA-256 (FIPS 180-4) */
typedef struct {
  uint8_t data[64];
  uint32_t datalen;
  uint64_t bitlen;
  uint32_t state[8];
} Sha256Ctx;

static const uint32_t K256[64] = {
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2};

static inline uint32_t ror32(uint32_t x, uint32_t n) {
  return (x >> n) | (x << (32 - n));
}

static void sha256_transform(Sha256Ctx *ctx, const uint8_t data[64]) {
  uint32_t m[64], a, b, c, d, e, f, g, h;
  for (int i = 0; i < 16; i++) {
    m[i] = ((uint32_t)data[i * 4] << 24) | ((uint32_t)data[i * 4 + 1] << 16) |
           ((uint32_t)data[i * 4 + 2] << 8) | ((uint32_t)data[i * 4 + 3]);
  }
  for (int i = 16; i < 64; i++) {
    uint32_t s0 = ror32(m[i - 15], 7) ^ ror32(m[i - 15], 18) ^ (m[i - 15] >> 3);
    uint32_t s1 = ror32(m[i - 2], 17) ^ ror32(m[i - 2], 19) ^ (m[i - 2] >> 10);
    m[i] = m[i - 16] + s0 + m[i - 7] + s1;
  }
  a = ctx->state[0]; b = ctx->state[1]; c = ctx->state[2]; d = ctx->state[3];
  e = ctx->state[4]; f = ctx->state[5]; g = ctx->state[6]; h = ctx->state[7];
  for (int i = 0; i < 64; i++) {
    uint32_t S1 = ror32(e, 6) ^ ror32(e, 11) ^ ror32(e, 25);
    uint32_t ch = (e & f) ^ ((~e) & g);
    uint32_t t1 = h + S1 + ch + K256[i] + m[i];
    uint32_t S0 = ror32(a, 2) ^ ror32(a, 13) ^ ror32(a, 22);
    uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
    uint32_t t2 = S0 + maj;
    h = g; g = f; f = e; e = d + t1; d = c; c = b; b = a; a = t1 + t2;
  }
  ctx->state[0] += a; ctx->state[1] += b; ctx->state[2] += c; ctx->state[3] += d;
  ctx->state[4] += e; ctx->state[5] += f; ctx->state[6] += g; ctx->state[7] += h;
}

static void sha256_init(Sha256Ctx *ctx) {
  ctx->datalen = 0;
  ctx->bitlen = 0;
  ctx->state[0] = 0x6a09e667; ctx->state[1] = 0xbb67ae85;
  ctx->state[2] = 0x3c6ef372; ctx->state[3] = 0xa54ff53a;
  ctx->state[4] = 0x510e527f; ctx->state[5] = 0x9b05688c;
  ctx->state[6] = 0x1f83d9ab; ctx->state[7] = 0x5be0cd19;
}

static void sha256_update(Sha256Ctx *ctx, const void *ptr, size_t len) {
  const uint8_t *data = (const uint8_t *)ptr;
  for (size_t i = 0; i < len; i++) {
    ctx->data[ctx->datalen++] = data[i];
    if (ctx->datalen == 64) {
      sha256_transform(ctx, ctx->data);
      ctx->bitlen += 512;
      ctx->datalen = 0;
    }
  }
}

static void sha256_final(Sha256Ctx *ctx, uint8_t hash[32]) {
  uint32_t i = ctx->datalen;
  if (ctx->datalen < 56) {
    ctx->data[i++] = 0x80;
    while (i < 56) ctx->data[i++] = 0x00;
  } else {
    ctx->data[i++] = 0x80;
    while (i < 64) ctx->data[i++] = 0x00;
    sha256_transform(ctx, ctx->data);
    memset(ctx->data, 0, 56);
  }
  ctx->bitlen += (uint64_t)ctx->datalen * 8;
  for (int j = 0; j < 8; j++) {
    ctx->data[63 - j] = (uint8_t)(ctx->bitlen >> (j * 8));
  }
  sha256_transform(ctx, ctx->data);
  for (int j = 0; j < 8; j++) {
    hash[j * 4 + 0] = (uint8_t)(ctx->state[j] >> 24);
    hash[j * 4 + 1] = (uint8_t)(ctx->state[j] >> 16);
    hash[j * 4 + 2] = (uint8_t)(ctx->state[j] >> 8);
    hash[j * 4 + 3] = (uint8_t)(ctx->state[j]);
  }
}

/* Global headless state */
static Sha256Ctx g_hash;
static uint32_t g_fixed_seed = 42;
static int g_frame = 0;
static int g_game_over = 0;
static int g_game_over_frame = -1;
static float g_game_over_score = 0.0f;
static uint64_t g_draw_calls = 0;
static int g_view_w = 0, g_view_h = 0;

static void hash_u8(uint8_t v) { sha256_update(&g_hash, &v, 1); }
static void hash_i32(int32_t v) { sha256_update(&g_hash, &v, 4); }
static void hash_f32(float v) {
  int32_t bits;
  if (v == 0.0f) v = 0.0f; /* normalize -0.0f */
  memcpy(&bits, &v, 4);
  sha256_update(&g_hash, &bits, 4);
}

/* Deterministic time() replacement for random.c */
time_t cglp_fixed_time(time_t *t) {
  time_t val = (time_t)g_fixed_seed;
  if (t) *t = val;
  return val;
}

/* Intercept gameOver() from game .c compiled with -DgameOver=driver_game_over */
void driver_game_over(void) {
  if (!g_game_over) {
    g_game_over = 1;
    g_game_over_frame = g_frame;
    g_game_over_score = score;
  }
  gameOver();
}

/* Single-game registration replacing menuGameList.c */
void addGames(void) { ADD_GAME_FN(); }

/* machineDependent.h headless stubs */
void md_drawRect(float x, float y, float w, float h, unsigned char r,
                 unsigned char g, unsigned char b) {
  g_draw_calls++;
  hash_u8('R');
  hash_f32(x); hash_f32(y); hash_f32(w); hash_f32(h);
  hash_u8(r); hash_u8(g); hash_u8(b);
}

void md_drawCharacter(unsigned char grid[CHARACTER_HEIGHT][CHARACTER_WIDTH][3],
                      float x, float y, int hash) {
  g_draw_calls++;
  hash_u8('C');
  hash_f32(x); hash_f32(y); hash_i32(hash);
  sha256_update(&g_hash, grid, CHARACTER_HEIGHT * CHARACTER_WIDTH * 3);
}

void md_clearView(unsigned char r, unsigned char g, unsigned char b) {
  hash_u8('V'); hash_u8(r); hash_u8(g); hash_u8(b);
}

void md_clearScreen(unsigned char r, unsigned char g, unsigned char b) {
  hash_u8('S'); hash_u8(r); hash_u8(g); hash_u8(b);
}

void md_playTone(float freq, float duration, float when) {
  (void)freq; (void)duration; (void)when;
}

void md_stopTone(void) {}

float md_getAudioTime(void) { return (float)g_frame / 60.0f; }

void md_initView(int w, int h) {
  g_view_w = w;
  g_view_h = h;
  hash_u8('I'); hash_i32(w); hash_i32(h);
}

void md_consoleLog(char *msg) { (void)msg; }

static uint8_t *load_tape(const char *path, int *out_len) {
  *out_len = 0;
  if (!path) return NULL;
  FILE *fp = fopen(path, "r");
  if (!fp) {
    fprintf(stderr, "error: cannot open tape file %s\n", path);
    exit(2);
  }
  int cap = 1024, len = 0;
  uint8_t *buf = (uint8_t *)malloc((size_t)cap);
  int val;
  while (fscanf(fp, " %d", &val) == 1) {
    if (len >= cap) {
      cap *= 2;
      buf = (uint8_t *)realloc(buf, (size_t)cap);
    }
    buf[len++] = (uint8_t)(val & 0x3f);
  }
  fclose(fp);
  *out_len = len;
  return buf;
}

int main(int argc, char **argv) {
  uint32_t seed = 42;
  int max_frames = 600;
  const char *tape_path = NULL;
  for (int i = 1; i < argc; i++) {
    if (strcmp(argv[i], "--seed") == 0 && i + 1 < argc) {
      seed = (uint32_t)strtoul(argv[++i], NULL, 10);
    } else if (strcmp(argv[i], "--max-frames") == 0 && i + 1 < argc) {
      max_frames = atoi(argv[++i]);
    } else if (strcmp(argv[i], "--tape") == 0 && i + 1 < argc) {
      tape_path = argv[++i];
    }
  }

  int tape_len = 0;
  uint8_t *tape = load_tape(tape_path, &tape_len);

  g_fixed_seed = seed;
  sha256_init(&g_hash);
  hash_u8('H');
  hash_i32((int32_t)seed);

  initGame();
  /* Start game from title screen with A press */
  setButtonState(false, false, false, false, false, true);
  updateFrame();

  for (g_frame = 0; g_frame < max_frames; g_frame++) {
    uint8_t mask = (tape && g_frame < tape_len) ? tape[g_frame] : 0;
    setButtonState((mask & 0x20) != 0, (mask & 0x10) != 0, (mask & 0x08) != 0,
                   (mask & 0x04) != 0, (mask & 0x02) != 0, (mask & 0x01) != 0);
    updateFrame();
    hash_u8('F');
    hash_i32(g_frame);
    hash_i32(ticks);
    hash_f32(score);
    hash_u8((uint8_t)g_game_over);
    if (g_game_over) {
      break;
    }
  }

  int frames_run = g_game_over ? (g_game_over_frame + 1) : max_frames;
  float final_score = g_game_over ? g_game_over_score : score;

  uint8_t digest[32];
  sha256_final(&g_hash, digest);
  char hex[65];
  for (int i = 0; i < 32; i++) {
    snprintf(hex + i * 2, 3, "%02x", digest[i]);
  }
  hex[64] = '\0';

  printf("{\"seed\":%u,\"frames\":%d,\"final_score\":%.4f,\"game_over\":%s,"
         "\"view\":[%d,%d],\"draw_calls\":%llu,\"sha256\":\"%s\"}\n",
         seed, frames_run, final_score, g_game_over ? "true" : "false",
         g_view_w, g_view_h, (unsigned long long)g_draw_calls, hex);

  free(tape);
  return 0;
}
