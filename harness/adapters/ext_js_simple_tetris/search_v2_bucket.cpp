#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <unordered_map>
#include <vector>
#include "game_data.hpp"

static const uint16_t FULL_ROW = (1 << W) - 1;

struct RowMask { int dy; uint16_t mask; };
struct Placement { int r, x, maxDy, nMasks; RowMask masks[4]; char path[16]; uint8_t pathLen; };
struct RotInfo { int minC, maxC, minR, maxR, nMasks; RowMask rawMasks[4]; };

static RotInfo ROT_INFO[7][4];
static std::vector<Placement> EMPTY_PLAC[7];
static uint8_t POP[1024];
static uint8_t RTRANS[1024];

static void initTables() {
  for (int m = 0; m < 1024; m++) {
    int c = 0, t = 0, prev = 1;
    for (int x = 0; x < 10; x++) {
      int b = (m >> x) & 1;
      c += b;
      if (b != prev) t++;
      prev = b;
    }
    if (prev != 1) t++;
    POP[m] = (uint8_t)c;
    RTRANS[m] = (uint8_t)t;
  }
  for (int p = 0; p < 7; p++) {
    for (int r = 0; r < 4; r++) {
      RotInfo &info = ROT_INFO[p][r];
      info.minC = 4; info.maxC = -1; info.minR = 4; info.maxR = -1; info.nMasks = 0;
      for (int y = 0; y < 4; y++) {
        uint16_t bits = 0;
        for (int x = 0; x < 4; x++) {
          if (SHAPES[p][r][y * 4 + x]) {
            if (x < info.minC) info.minC = x;
            if (x > info.maxC) info.maxC = x;
            if (y < info.minR) info.minR = y;
            if (y > info.maxR) info.maxR = y;
            bits |= (1u << x);
          }
        }
        if (bits) info.rawMasks[info.nMasks++] = {y, bits};
      }
    }
    struct Node { int r, x; char path[16]; uint8_t len; };
    std::vector<Node> q;
    bool vis[4][32]; std::memset(vis, 0, sizeof(vis));
    vis[0][SPAWN_X + 8] = true; q.push_back({0, SPAWN_X, "", 0});
    auto fits = [&](int r, int x) { return x + ROT_INFO[p][r].minC >= 0 && x + ROT_INFO[p][r].maxC < W; };
    for (size_t head = 0; head < q.size(); head++) {
      Node cur = q[head];
      if (fits(cur.r, cur.x - 1) && !vis[cur.r][cur.x - 1 + 8]) {
        vis[cur.r][cur.x - 1 + 8] = true;
        Node nxt = cur; nxt.x--; nxt.path[nxt.len++] = 'L'; nxt.path[nxt.len] = 0; q.push_back(nxt);
      }
      if (fits(cur.r, cur.x + 1) && !vis[cur.r][cur.x + 1 + 8]) {
        vis[cur.r][cur.x + 1 + 8] = true;
        Node nxt = cur; nxt.x++; nxt.path[nxt.len++] = 'R'; nxt.path[nxt.len] = 0; q.push_back(nxt);
      }
      int nr = (cur.r + 1) % 4;
      if (fits(nr, cur.x) && !vis[nr][cur.x + 8]) {
        vis[nr][cur.x + 8] = true;
        Node nxt = cur; nxt.r = nr; nxt.path[nxt.len++] = 'U'; nxt.path[nxt.len] = 0; q.push_back(nxt);
      }
    }
    std::unordered_map<uint64_t, bool> seenShape;
    for (const auto &n : q) {
      const RotInfo &info = ROT_INFO[p][n.r];
      Placement pl; pl.r = n.r; pl.x = n.x; pl.maxDy = info.maxR; pl.nMasks = info.nMasks; pl.pathLen = n.len;
      std::memcpy(pl.path, n.path, 16);
      uint64_t sig = 0;
      for (int i = 0; i < info.nMasks; i++) {
        uint16_t m = n.x >= 0 ? (info.rawMasks[i].mask << n.x) : (info.rawMasks[i].mask >> (-n.x));
        pl.masks[i] = {info.rawMasks[i].dy, m};
        sig = sig * 1315423911ULL ^ ((uint64_t)(info.rawMasks[i].dy + 1) << 12 | m);
      }
      if (!seenShape.count(sig)) { seenShape[sig] = true; EMPTY_PLAC[p].push_back(pl); }
    }
  }
}

struct Board {
  uint16_t r[20];
  bool operator==(const Board &o) const { return std::memcmp(r, o.r, sizeof(r)) == 0; }
};
struct BoardHash {
  size_t operator()(const Board &b) const {
    uint64_t h = 1469598103934665603ULL;
    const uint64_t *p = reinterpret_cast<const uint64_t*>(b.r);
    for (int i = 0; i < 5; i++) {
      h ^= p[i] + 0x9e3779b97f4a7c15ULL + (h << 6) + (h >> 2);
      h *= 1099511628211ULL;
    }
    return (size_t)h;
  }
};

static inline bool isColliding(const Board &b, int p, int r, int x, int py) {
  const RotInfo &info = ROT_INFO[p][r];
  if (x + info.minC < 0 || x + info.maxC >= W) return true;
  if (py + info.minR < 0 || py + info.maxR >= H) return true;
  for (int i = 0; i < info.nMasks; i++) {
    uint16_t m = x >= 0 ? (info.rawMasks[i].mask << x) : (info.rawMasks[i].mask >> (-x));
    if (b.r[py + info.rawMasks[i].dy] & m) return true;
  }
  return false;
}

static inline bool dropAndStamp(const Board &src, const Placement &pl, Board &dst, int &cleared) {
  int y = 0;
  while (y + 1 + pl.maxDy < H) {
    int ny = y + 1;
    bool hit = false;
    for (int i = 0; i < pl.nMasks; i++) if (src.r[ny + pl.masks[i].dy] & pl.masks[i].mask) { hit = true; break; }
    if (hit) break;
    y = ny;
  }
  for (int i = 0; i < pl.nMasks; i++) if (src.r[y + pl.masks[i].dy] & pl.masks[i].mask) return false;
  dst = src;
  for (int i = 0; i < pl.nMasks; i++) dst.r[y + pl.masks[i].dy] |= pl.masks[i].mask;
  cleared = 0; int wy = H - 1;
  for (int ry = H - 1; ry >= 0; ry--) {
    if (dst.r[ry] == FULL_ROW) cleared++;
    else { if (wy != ry) dst.r[wy] = dst.r[ry]; wy--; }
  }
  while (wy >= 0) dst.r[wy--] = 0;
  return true;
}

static int enumeratePlacements(const Board &b, int p, Placement out[64]) {
  if ((b.r[0] | b.r[1] | b.r[2] | b.r[3]) == 0) {
    const auto &v = EMPTY_PLAC[p]; int n = (int)v.size();
    for (int i = 0; i < n; i++) out[i] = v[i];
    return n;
  }
  if (isColliding(b, p, 0, SPAWN_X, 0)) return 0;
  struct Node { int r, x; char path[16]; uint8_t len; };
  Node q[64]; int head = 0, tail = 0;
  bool vis[4][32]; std::memset(vis, 0, sizeof(vis));
  vis[0][SPAWN_X + 8] = true; q[tail++] = {0, SPAWN_X, "", 0};
  while (head < tail) {
    Node cur = q[head++];
    if (!isColliding(b, p, cur.r, cur.x - 1, 0) && !vis[cur.r][cur.x - 1 + 8]) {
      vis[cur.r][cur.x - 1 + 8] = true;
      Node nxt = cur; nxt.x--; nxt.path[nxt.len++] = 'L'; nxt.path[nxt.len] = 0; if (tail < 64) q[tail++] = nxt;
    }
    if (!isColliding(b, p, cur.r, cur.x + 1, 0) && !vis[cur.r][cur.x + 1 + 8]) {
      vis[cur.r][cur.x + 1 + 8] = true;
      Node nxt = cur; nxt.x++; nxt.path[nxt.len++] = 'R'; nxt.path[nxt.len] = 0; if (tail < 64) q[tail++] = nxt;
    }
    int nr = (cur.r + 1) % 4;
    if (!isColliding(b, p, nr, cur.x, 0) && !vis[nr][cur.x + 8]) {
      vis[nr][cur.x + 8] = true;
      Node nxt = cur; nxt.r = nr; nxt.path[nxt.len++] = 'U'; nxt.path[nxt.len] = 0; if (tail < 64) q[tail++] = nxt;
    }
  }
  for (int i = 0; i < tail; i++) {
    const RotInfo &info = ROT_INFO[p][q[i].r];
    Placement &pl = out[i];
    pl.r = q[i].r; pl.x = q[i].x; pl.maxDy = info.maxR; pl.nMasks = info.nMasks; pl.pathLen = q[i].len;
    std::memcpy(pl.path, q[i].path, 16);
    for (int j = 0; j < info.nMasks; j++) {
      uint16_t m = q[i].x >= 0 ? (info.rawMasks[j].mask << q[i].x) : (info.rawMasks[j].mask >> (-q[i].x));
      pl.masks[j] = {info.rawMasks[j].dy, m};
    }
  }
  return tail;
}

static double evalBoardQuality(const Board &b, int h4, int wellCol, int nextIDist, int rem, int lines) {
  int heights[10] = {0}, colAbove[10] = {0};
  int holes = 0, covered = 0, rTrans = 0, cTrans = 0, maxH = 0, aggH = 0;
  uint16_t seen = 0, prev = 0;
  for (int y = 0; y < H; y++) {
    uint16_t r = b.r[y];
    if (r == 0 && seen == 0) { prev = 0; continue; }
    rTrans += RTRANS[r];
    cTrans += POP[prev ^ r];
    prev = r;
    uint16_t newTops = r & ~seen;
    if (newTops) {
      int h = H - y;
      for (int x = 0; x < 10; x++) if ((newTops >> x) & 1) { heights[x] = h; aggH += h; if (h > maxH) maxH = h; }
      seen |= r;
    }
    uint16_t hm = seen & ~r;
    if (hm) {
      holes += POP[hm];
      for (int x = 0; x < 10; x++) if ((hm >> x) & 1) covered += colAbove[x];
    }
    if (r) for (int x = 0; x < 10; x++) if ((r >> x) & 1) colAbove[x]++;
  }
  cTrans += POP[prev ^ FULL_ROW];
  int bumpAll = 0;
  for (int x = 0; x < 9; x++) bumpAll += std::abs(heights[x] - heights[x + 1]);

  uint16_t wellBit = (uint16_t)(1u << wellCol);
  uint16_t otherMask = (uint16_t)(FULL_ROW ^ wellBit);
  bool wellClean = (heights[wellCol] == 0);
  int wellBlocks = 0;
  if (!wellClean) for (int y = H - 1; y >= 0; y--) if (b.r[y] & wellBit) wellBlocks++;
  int wellDepth = 0;
  for (int y = H - 1; y >= 0; y--) {
    uint16_t r = b.r[y];
    if ((r & wellBit) == 0 && (r & otherMask) == otherMask) wellDepth++;
    else if (r != 0) break;
  }
  int wellReadyRows = 0;
  for (int y = H - 1; y >= 0; y--) {
    uint16_t r = b.r[y];
    if ((r & wellBit) == 0 && (r & otherMask) == otherMask) wellReadyRows++;
  }
  int bumpNoWell = 0;
  if (wellCol == 9) for (int x = 0; x < 8; x++) bumpNoWell += std::abs(heights[x] - heights[x + 1]);
  else for (int x = 1; x < 9; x++) bumpNoWell += std::abs(heights[x] - heights[x + 1]);

  double qual = -holes * 340.0 - covered * 22.0 - rTrans * 18.0 - cTrans * 28.0;
  bool highRisk = (maxH >= 16) || (nextIDist > 18 && maxH >= 14);
  if (!highRisk) {
    qual -= bumpNoWell * 20.0;
    if (wellClean) qual += 220.0; else qual -= wellBlocks * 105.0;
    qual += std::min(wellDepth, 8) * 185.0;
    qual += std::min(wellReadyRows, 10) * 60.0;
    if (wellDepth >= 4) qual += 240.0;
    qual -= aggH * 4.5;
  } else {
    qual -= maxH * 95.0 + aggH * 28.0 + bumpAll * 22.0;
    if (wellClean) qual += 60.0;
  }
  if (maxH >= 17) qual -= (maxH - 16) * 650.0;
  if (maxH >= 19) qual -= (maxH - 18) * 1600.0;
  // Reward actually firing Tetrises when board is clean (frees space for droughts!)
  qual += h4 * 60.0;
  if (rem <= 24) qual += lines * 35.0;
  return qual;
}

struct State {
  Board b;
  int score, lines, h1, h2, h3, h4;
  int parentIdx;
  uint8_t pathLen;
  char path[16];
  double qual;
};

int main(int argc, char **argv) {
  initTables();
  int seed = 42, perBucket = 256, maxBuckets = 16, wellCol = 9;
  int bucketMode = 0; // 0 = wastedLines (h1+2*h2+3*h3), 1 = loss = (lines*300 - score)/200
  std::string outActions = "";
  for (int i = 1; i < argc; i++) {
    std::string a = argv[i];
    if (a == "--seed" && i + 1 < argc) seed = std::atoi(argv[++i]);
    else if (a == "--perBucket" && i + 1 < argc) perBucket = std::atoi(argv[++i]);
    else if (a == "--maxBuckets" && i + 1 < argc) maxBuckets = std::atoi(argv[++i]);
    else if (a == "--well" && i + 1 < argc) wellCol = std::atoi(argv[++i]);
    else if (a == "--bucketMode" && i + 1 < argc) bucketMode = std::atoi(argv[++i]);
    else if (a == "--out" && i + 1 < argc) outActions = argv[++i];
  }

  const int *seq = (seed == 42) ? SEQ42 : SEQ99;
  int nextIDist[HORIZON];
  int lastI = 9999;
  for (int i = HORIZON - 1; i >= 0; i--) {
    if (seq[i] == 0) lastI = i;
    nextIDist[i] = (lastI == 9999) ? 999 : (lastI - i);
  }

  auto t0 = std::chrono::steady_clock::now();
  struct BackRef { int parentIdx; uint8_t pathLen; char path[16]; };
  std::vector<std::vector<BackRef>> history;
  history.reserve(HORIZON + 1);

  Board start; std::memcpy(start.r, DEV_ROWS, sizeof(DEV_ROWS));
  double q0 = evalBoardQuality(start, 0, wellCol, nextIDist[0], HORIZON, 0);
  std::vector<State> beam = {{start, 0, 0, 0, 0, 0, 0, -1, 0, "", q0}};
  history.push_back({{-1, 0, ""}});

  std::unordered_map<Board, int, BoardHash> nextIdxMap;
  std::vector<State> nextAll, nextBeam;
  Placement plBuf[64];

  int piecesPlaced = 0;
  for (int step = 0; step < HORIZON; step++) {
    int p = seq[step];
    int nDist = (step + 1 < HORIZON) ? nextIDist[step + 1] : 999;
    int rem = HORIZON - (step + 1);
    nextIdxMap.clear(); nextIdxMap.reserve(beam.size() * 20);
    nextAll.clear(); nextAll.reserve(beam.size() * 20);

    for (int bi = 0; bi < (int)beam.size(); bi++) {
      const State &st = beam[bi];
      int np = enumeratePlacements(st.b, p, plBuf);
      for (int pi = 0; pi < np; pi++) {
        Board nb; int cleared = 0;
        if (!dropAndStamp(st.b, plBuf[pi], nb, cleared)) continue;
        int ns = st.score + SCORE_TABLE[cleared];
        int nl = st.lines + cleared;
        auto it = nextIdxMap.find(nb);
        if (it != nextIdxMap.end()) {
          State &ex = nextAll[it->second];
          if (ns > ex.score) {
            ex.score = ns; ex.lines = nl;
            ex.h1 = st.h1 + (cleared == 1); ex.h2 = st.h2 + (cleared == 2);
            ex.h3 = st.h3 + (cleared == 3); ex.h4 = st.h4 + (cleared == 4);
            ex.parentIdx = bi; ex.pathLen = plBuf[pi].pathLen; std::memcpy(ex.path, plBuf[pi].path, 16);
            ex.qual = evalBoardQuality(nb, ex.h4, wellCol, nDist, rem, nl);
          }
        } else {
          int nh4 = st.h4 + (cleared == 4);
          State nst; nst.b = nb; nst.score = ns; nst.lines = nl;
          nst.h1 = st.h1 + (cleared == 1); nst.h2 = st.h2 + (cleared == 2);
          nst.h3 = st.h3 + (cleared == 3); nst.h4 = nh4;
          nst.parentIdx = bi; nst.pathLen = plBuf[pi].pathLen; std::memcpy(nst.path, plBuf[pi].path, 16);
          nst.qual = evalBoardQuality(nb, nh4, wellCol, nDist, rem, nl);
          nextIdxMap.emplace(nb, (int)nextAll.size());
          nextAll.push_back(nst);
        }
      }
    }
    if (nextAll.empty()) break;

    // Group by wasted lines (or opportunity-cost loss bucket)
    std::unordered_map<int, std::vector<int>> buckets;
    for (int i = 0; i < (int)nextAll.size(); i++) {
      const State &s = nextAll[i];
      int bk = (bucketMode == 0) ? (s.lines - 4 * s.h4) : ((s.lines * 300 - s.score) / 260);
      buckets[bk].push_back(i);
    }
    std::vector<int> keys;
    keys.reserve(buckets.size());
    for (auto &kv : buckets) keys.push_back(kv.first);
    std::sort(keys.begin(), keys.end());

    // Keep the lowest-waste buckets (up to maxBuckets), plus the best survival bucket if needed
    nextBeam.clear();
    int kept = 0;
    for (int k : keys) {
      if (kept >= maxBuckets) break;
      auto &vec = buckets[k];
      if ((int)vec.size() > perBucket) {
        std::nth_element(vec.begin(), vec.begin() + perBucket, vec.end(),
                         [&](int a, int b) { return nextAll[a].qual > nextAll[b].qual; });
        vec.resize(perBucket);
      }
      for (int i : vec) nextBeam.push_back(nextAll[i]);
      kept++;
    }
    // Always keep a safety reserve from the globally cleanest boards if buckets are tiny
    if (nextBeam.empty()) break;

    std::vector<BackRef> br(nextBeam.size());
    for (size_t i = 0; i < nextBeam.size(); i++) {
      br[i].parentIdx = nextBeam[i].parentIdx;
      br[i].pathLen = nextBeam[i].pathLen;
      std::memcpy(br[i].path, nextBeam[i].path, 16);
    }
    history.push_back(std::move(br));
    beam.swap(nextBeam);
    piecesPlaced = step + 1;
  }

  int winIdx = 0;
  for (int i = 1; i < (int)beam.size(); i++) {
    if (beam[i].score > beam[winIdx].score) winIdx = i;
  }
  const State &win = beam[winIdx];
  double sec = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();

  printf("{\"seed\":%d,\"perB\":%d,\"maxB\":%d,\"well\":%d,\"bMode\":%d,\"placed\":%d,\"score\":%d,\"lines\":%d,\"h1\":%d,\"h2\":%d,\"h3\":%d,\"h4\":%d,\"sec\":%.3f}\n",
         seed, perBucket, maxBuckets, wellCol, bucketMode, piecesPlaced, win.score, win.lines, win.h1, win.h2, win.h3, win.h4, sec);
  fflush(stdout);

  if (!outActions.empty()) {
    std::vector<std::string> segs;
    int cur = winIdx;
    for (int step = piecesPlaced; step >= 1; step--) {
      const BackRef &b = history[step][cur];
      segs.emplace_back(b.path, b.pathLen);
      cur = b.parentIdx;
    }
    std::reverse(segs.begin(), segs.end());
    FILE *f = std::fopen(outActions.c_str(), "w");
    for (const auto &s : segs) {
      std::fwrite(s.data(), 1, s.size(), f);
      std::fputc('H', f);
      for (int t = 0; t < AUTO_DOWN; t++) std::fputc('T', f);
    }
    std::fclose(f);
  }
  return 0;
}
