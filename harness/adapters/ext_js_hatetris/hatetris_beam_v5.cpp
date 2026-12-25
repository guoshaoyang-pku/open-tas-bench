#include <algorithm>
#include <array>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <limits>
#include <random>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>
#include <omp.h>

static constexpr int WELL_WIDTH = 10;
static constexpr int WELL_DEPTH = 20;
static constexpr int BAR = 4;
static constexpr uint16_t FULL_ROW = (1u << WELL_WIDTH) - 1u;

// Piece IDs in WORST_PIECES order: S=0, Z=1, O=2, I=3, L=4, J=5, T=6
static constexpr char PIECE_CHARS[7] = {"S"[0], "Z"[0], "O"[0], "I"[0], "L"[0], "J"[0], "T"[0]};

struct Orient {
    int8_t xMin, yMin, xDim, yDim;
    uint8_t rows[4];
};

// Placeholder replaced directly from engine.mjs via Node script
static const Orient ROT[7][4] = {
    // 0: S
    {
        {1, 1, 3, 2, {6, 3, 0, 0}},
        {1, 1, 2, 3, {1, 3, 2, 0}},
        {0, 1, 3, 2, {6, 3, 0, 0}},
        {1, 0, 2, 3, {1, 3, 2, 0}},
    },
    // 1: Z
    {
        {1, 1, 3, 2, {3, 6, 0, 0}},
        {1, 1, 2, 3, {2, 3, 1, 0}},
        {0, 1, 3, 2, {3, 6, 0, 0}},
        {1, 0, 2, 3, {2, 3, 1, 0}},
    },
    // 2: O
    {
        {1, 1, 2, 2, {3, 3, 0, 0}},
        {1, 1, 2, 2, {3, 3, 0, 0}},
        {1, 1, 2, 2, {3, 3, 0, 0}},
        {1, 1, 2, 2, {3, 3, 0, 0}},
    },
    // 3: I
    {
        {0, 1, 4, 1, {15, 0, 0, 0}},
        {2, 0, 1, 4, {1, 1, 1, 1}},
        {0, 2, 4, 1, {15, 0, 0, 0}},
        {1, 0, 1, 4, {1, 1, 1, 1}},
    },
    // 4: L
    {
        {1, 1, 3, 2, {7, 1, 0, 0}},
        {1, 1, 2, 3, {3, 2, 2, 0}},
        {0, 1, 3, 2, {4, 7, 0, 0}},
        {1, 0, 2, 3, {1, 1, 3, 0}},
    },
    // 5: J
    {
        {1, 1, 2, 3, {3, 1, 1, 0}},
        {0, 1, 3, 2, {7, 4, 0, 0}},
        {1, 0, 2, 3, {2, 2, 3, 0}},
        {1, 1, 3, 2, {1, 7, 0, 0}},
    },
    // 6: T
    {
        {1, 1, 3, 2, {7, 2, 0, 0}},
        {1, 1, 2, 3, {2, 3, 2, 0}},
        {0, 1, 3, 2, {2, 7, 0, 0}},
        {1, 0, 2, 3, {1, 3, 1, 0}},
    },
};

struct Well {
    uint16_t r[WELL_DEPTH];

    bool operator==(const Well& o) const {
        return std::memcmp(r, o.r, sizeof(r)) == 0;
    }

    inline uint64_t hash64() const {
        uint64_t h = 14695981039346656037ULL;
        const uint64_t* p = reinterpret_cast<const uint64_t*>(r);
        for (int i = 0; i < 5; i++) {
            uint64_t x = p[i];
            x ^= x >> 30;
            x *= 0xbf58476d1ce4e5b9ULL;
            x ^= x >> 27;
            x *= 0x94d049bb133111ebULL;
            x ^= x >> 31;
            h ^= x + 0x9e3779b97f4a7c15ULL + (h << 6) + (h >> 2);
        }
        return h;
    }

    inline int firstNonZero() const {
        for (int i = 0; i < WELL_DEPTH; i++) {
            if (r[i] != 0) return i;
        }
        return WELL_DEPTH;
    }

    inline uint64_t topSig(int rows = 4) const {
        int f = firstNonZero();
        uint64_t sig = (uint64_t)f;
        for (int i = 0; i < rows; i++) {
            int idx = f + i;
            uint16_t v = (idx < WELL_DEPTH) ? r[idx] : 0;
            sig = (sig << 10) | (v & FULL_ROW);
        }
        return sig;
    }
};

struct Placement {
    Well well;
    uint64_t h;
    int8_t cleared;
    bool alive;
};

static inline bool isObstructed(const Well& w, int pieceId, int x, int y, int o) {
    const Orient& ori = ROT[pieceId][o];
    int xa = x + ori.xMin;
    int ya = y + ori.yMin;
    if (xa < 0 || xa + ori.xDim > WELL_WIDTH || ya < 0 || ya + ori.yDim > WELL_DEPTH) {
        return true;
    }
    for (int row = 0; row < ori.yDim; row++) {
        if (w.r[ya + row] & (uint16_t(ori.rows[row]) << xa)) return true;
    }
    return false;
}

static inline void lockPieceAndClear(const Well& w, int pieceId, int x, int y, int o, Well& out, int8_t& cleared) {
    const Orient& ori = ROT[pieceId][o];
    int lx = x + ori.xMin;
    int ly = y + ori.yMin;
    out = w;
    for (int row = 0; row < ori.yDim; row++) {
        out.r[ly + row] |= uint16_t(ori.rows[row]) << lx;
    }
    cleared = 0;
    for (int row = 0; row < ori.yDim; row++) {
        if (ly >= BAR && out.r[ly + row] == FULL_ROW) {
            for (int k = ly + row; k > 1; k--) {
                out.r[k] = out.r[k - 1];
            }
            out.r[0] = 0;
            cleared++;
        }
    }
}

static int getPlacements(const Well& w, int pieceId, Placement* out, int maxOut) {
    int px = (WELL_WIDTH - 4) / 2;
    int py = 0;
    int po = 0;
    while (py + 4 < WELL_DEPTH && w.r[py + 4] == 0) py++;

    uint64_t vis[WELL_DEPTH + 1] = {0};
    struct State { int8_t x, y, o; };
    static constexpr int MAX_Q = 2048;
    State q[MAX_Q];
    int head = 0, tail = 0;

    auto mark = [&](int x, int y, int o) -> bool {
        if (y < 0 || y >= WELL_DEPTH) return false;
        int bit = ((x + 3) << 2) | o;
        if (bit < 0 || bit >= 64) return false;
        uint64_t mask = 1ULL << bit;
        if (vis[y] & mask) return false;
        vis[y] |= mask;
        return true;
    };

    mark(px, py, po);
    q[tail++] = {(int8_t)px, (int8_t)py, (int8_t)po};

    static constexpr int8_t DX[4] = {-1, 1, 0, 0};
    static constexpr int8_t DY[4] = {0, 0, 1, 0};
    static constexpr int8_t DO[4] = {0, 0, 0, 1};

    int count = 0;
    while (head < tail) {
        State cur = q[head++];
        for (int m = 0; m < 4; m++) {
            int nx = cur.x + DX[m];
            int ny = cur.y + DY[m];
            int no = (cur.o + DO[m]) & 3;
            if (isObstructed(w, pieceId, nx, ny, no)) {
                if (m == 2) {
                    Well locked;
                    int8_t cl = 0;
                    lockPieceAndClear(w, pieceId, cur.x, cur.y, cur.o, locked, cl);
                    uint64_t h = locked.hash64();
                    bool dup = false;
                    for (int i = 0; i < count; i++) {
                        if (out[i].h == h && out[i].well == locked) {
                            dup = true;
                            break;
                        }
                    }
                    if (!dup && count < maxOut) {
                        out[count].well = locked;
                        out[count].h = h;
                        out[count].cleared = cl;
                        out[count].alive = (locked.r[BAR - 1] == 0);
                        count++;
                    }
                }
            } else {
                if (tail < MAX_Q && mark(nx, ny, no)) {
                    q[tail++] = {(int8_t)nx, (int8_t)ny, (int8_t)no};
                }
            }
        }
    }
    return count;
}

static std::string findMovesForTransition(const Well& w, int pieceId, const Well& target) {
    int px = (WELL_WIDTH - 4) / 2;
    int py = 0;
    int po = 0;
    int prefixDrops = 0;
    while (py + 4 < WELL_DEPTH && w.r[py + 4] == 0) {
        py++;
        prefixDrops++;
    }

    uint64_t vis[WELL_DEPTH + 1] = {0};
    struct State { int8_t x, y, o; int16_t prev; char move; };
    static constexpr int MAX_Q = 2048;
    State q[MAX_Q];
    int head = 0, tail = 0;

    auto mark = [&](int x, int y, int o) -> bool {
        if (y < 0 || y >= WELL_DEPTH) return false;
        int bit = ((x + 3) << 2) | o;
        if (bit < 0 || bit >= 64) return false;
        uint64_t mask = 1ULL << bit;
        if (vis[y] & mask) return false;
        vis[y] |= mask;
        return true;
    };

    mark(px, py, po);
    q[tail++] = {(int8_t)px, (int8_t)py, (int8_t)po, -1, 0};

    static constexpr int8_t DX[4] = {-1, 1, 0, 0};
    static constexpr int8_t DY[4] = {0, 0, 1, 0};
    static constexpr int8_t DO[4] = {0, 0, 0, 1};
    static constexpr char MC[4] = {"L"[0], "R"[0], "D"[0], "U"[0]};

    while (head < tail) {
        State cur = q[head];
        for (int m = 0; m < 4; m++) {
            int nx = cur.x + DX[m];
            int ny = cur.y + DY[m];
            int no = (cur.o + DO[m]) & 3;
            if (isObstructed(w, pieceId, nx, ny, no)) {
                if (m == 2) {
                    Well locked;
                    int8_t cl = 0;
                    lockPieceAndClear(w, pieceId, cur.x, cur.y, cur.o, locked, cl);
                    if (locked == target) {
                        std::string rev;
                        rev.push_back("D"[0]);
                        int idx = head;
                        while (idx > 0) {
                            rev.push_back(q[idx].move);
                            idx = q[idx].prev;
                        }
                        for (int d = 0; d < prefixDrops; d++) rev.push_back("D"[0]);
                        std::reverse(rev.begin(), rev.end());
                        return rev;
                    }
                }
            } else {
                if (tail < MAX_Q && mark(nx, ny, no)) {
                    q[tail++] = {(int8_t)nx, (int8_t)ny, (int8_t)no, (int16_t)head, MC[m]};
                }
            }
        }
        head++;
    }
    return "";
}

struct Weights {
    double holeW;
    double buriedHoleW;
    double holeRowsW;     // unique rows containing holes
    double maxHeightW;
    double dangerHeightW;
    int dangerThreshold;
    double aggHeightW;
    double bumpW;
    double rowTransW;
    double colTransW;
    double wellW;
    double nearFull9W;
    double nearFull8W;
    double loopBonus;
    double pieceBonus[7]; // S, Z, O, I, L, J, T
    double ply2Alpha;
    double scoreW;
    double zeroHoleBonus;
    double jitterAmp;
    int maxPerSig;
    int sigRows;
    double szAntiWellW;   // reward having flat 2-wide ledges for S/Z
    double pitW;          // penalize 3+ deep wells
};

static Weights getProfile(int profile) {
    // holeW, buriedW, holeRowsW, maxHW, dangerHW, dangerT, aggHW, bumpW, rowTW, colTW, wellW, nf9, nf8, loopB, pieceBonus[7], ply2A, scoreW, zeroHole, jitter, maxPerSig, sigRows, szAntiWell, pitW
    switch (profile) {
        case 0: // Pure board-cleanliness stratified (strong hole/trans + S/Z ledges)
            return {34.0, 4.0, 12.0, 5.5, 22.0, 12, 0.8, 2.8, 4.6, 6.4, 3.0, 6.0, 2.0, 18.0,
                    {-10, -5, 6, 22, 8, 8, 10}, 0.0, 0.0, 20.0, 0.0, 3, 4, 1.5, 4.0};
        case 1: // El-Tetris exact ratios stratified
            return {40.0, 2.0, 8.0, 6.6, 24.0, 12, 0.5, 1.8, 3.2, 9.3, 3.4, 4.0, 1.0, 16.0,
                    {-8, -4, 6, 20, 8, 8, 10}, 0.0, 0.0, 15.0, 0.0, 3, 4, 0.5, 3.0};
        case 2: // Hatetris loop & I-piece hunter stratified
            return {30.0, 3.5, 10.0, 4.5, 20.0, 13, 0.6, 2.5, 4.4, 6.0, 2.6, 9.0, 3.0, 40.0,
                    {-14, -7, 8, 28, 10, 10, 12}, 0.0, 0.0, 18.0, 0.0, 2, 4, 1.0, 2.5};
        case 3: // Ultra-flat low stack stratified (keeps top below row 12)
            return {38.0, 5.0, 14.0, 10.0, 35.0, 11, 1.2, 3.6, 5.2, 7.2, 4.0, 5.0, 1.5, 15.0,
                    {-10, -4, 6, 20, 8, 8, 10}, 0.0, 0.0, 25.0, 0.0, 3, 4, 2.0, 6.0};
        case 4: // 2-ply stratified balanced
            return {32.0, 3.5, 10.0, 6.0, 22.0, 12, 0.7, 2.8, 4.6, 6.2, 3.0, 7.0, 2.2, 18.0,
                    {-10, -5, 6, 22, 8, 8, 10}, 0.45, 0.0, 18.0, 0.0, 3, 4, 1.0, 3.0};
        case 5: // v2 exact weights stratified (no scoreW distortion!)
            return {30.0, 3.5, 0.0, 6.0, 22.0, 12, 0.55, 3.0, 4.5, 6.0, 3.0, 7.5, 2.5, 12.0,
                    {-8, -4, 6, 18, 8, 8, 10}, 0.0, 0.0, 0.0, 0.0, 4, 4, 0.0, 0.0};
        case 6: // High-diversity randomized El-Tetris (explores far-off basins)
            return {35.0, 3.5, 8.0, 5.5, 24.0, 12, 0.75, 2.6, 4.5, 6.5, 3.0, 6.5, 2.0, 20.0,
                    {-10, -5, 6, 22, 8, 8, 10}, 0.0, 0.0, 12.0, 2.5, 2, 5, 1.0, 3.0};
        case 7: // Classic Hatetris WR-style: minimize total occupied cells + holes + trans (ignores maxH until bar!)
            return {28.0, 3.0, 8.0, 2.0, 30.0, 14, 1.8, 2.2, 4.8, 6.8, 3.2, 10.0, 3.5, 24.0,
                    {-12, -6, 6, 24, 9, 9, 11}, 0.0, 0.0, 16.0, 0.0, 2, 4, 0.5, 2.0};
        case 8: // 2-ply aggressive clean + piece farming
            return {34.0, 4.0, 10.0, 5.0, 26.0, 13, 0.7, 2.4, 4.8, 6.6, 2.8, 9.0, 3.0, 32.0,
                    {-12, -6, 8, 26, 10, 10, 12}, 0.50, 0.0, 15.0, 0.0, 3, 4, 1.0, 3.0};
        case 9: // High-diversity 2-ply low-height
            return {36.0, 4.2, 12.0, 7.5, 30.0, 11, 1.0, 3.0, 5.0, 7.0, 3.5, 6.0, 2.0, 18.0,
                    {-10, -5, 6, 20, 8, 8, 10}, 0.40, 0.0, 20.0, 0.0, 2, 5, 1.5, 4.5};
        default:
            return getProfile(0);
    }
}

static inline double evalBoard(const Well& w, int loopsCount, const Weights& wt) {
    int firstRow = WELL_DEPTH;
    int rowTrans = 0;
    int nearFull9 = 0, nearFull8 = 0;
    uint32_t holeRowMask = 0;

    for (int r = 0; r < WELL_DEPTH; r++) {
        uint16_t row = w.r[r];
        if (row != 0 && firstRow == WELL_DEPTH) firstRow = r;
        if (r >= firstRow) {
            int pop = __builtin_popcount(row);
            if (pop == 9) nearFull9++;
            else if (pop == 8) nearFull8++;
            uint16_t x = row | (1u << WELL_WIDTH);
            uint16_t shifted = (row << 1) | 1u;
            rowTrans += __builtin_popcount((x ^ shifted) & ((1u << (WELL_WIDTH + 1)) - 1u));
        }
    }

    int maxHeight = WELL_DEPTH - firstRow;
    int colTrans = 0;
    int aggHeight = 0;
    int holes = 0;
    int buriedHoles = 0;
    int colH[WELL_WIDTH];

    for (int c = 0; c < WELL_WIDTH; c++) {
        uint16_t bit = 1u << c;
        bool foundTop = false;
        int h = 0;
        int blocksAbove = 0;
        int prev = 0;
        for (int r = firstRow; r < WELL_DEPTH; r++) {
            int cur = (w.r[r] & bit) ? 1 : 0;
            if (r > firstRow && cur != prev) colTrans++;
            if (cur) {
                if (!foundTop) {
                    foundTop = true;
                    h = WELL_DEPTH - r;
                }
                blocksAbove++;
            } else if (foundTop) {
                holes++;
                buriedHoles += blocksAbove;
                holeRowMask |= (1u << r);
            }
            prev = cur;
        }
        if (foundTop && prev == 0) colTrans++;
        colH[c] = h;
        aggHeight += h;
    }

    int holeRows = __builtin_popcount(holeRowMask);
    int bump = 0;
    int wells = 0;
    int pits = 0;
    int flatPairs = 0;
    for (int c = 0; c < WELL_WIDTH; c++) {
        if (c + 1 < WELL_WIDTH) {
            int d = std::abs(colH[c] - colH[c + 1]);
            bump += d;
            if (d == 0) flatPairs++;
        }
        int left = (c == 0) ? WELL_DEPTH : colH[c - 1];
        int right = (c == WELL_WIDTH - 1) ? WELL_DEPTH : colH[c + 1];
        int diff = std::min(left, right) - colH[c];
        if (diff > 0) {
            wells += (diff * (diff + 1)) / 2;
            if (diff >= 3) pits += (diff - 2);
        }
    }

    double danger = (maxHeight > wt.dangerThreshold)
                        ? (maxHeight - wt.dangerThreshold) * wt.dangerHeightW
                        : 0.0;

    return (holes == 0 ? wt.zeroHoleBonus : 0.0)
         - holes * wt.holeW
         - buriedHoles * wt.buriedHoleW
         - holeRows * wt.holeRowsW
         - maxHeight * wt.maxHeightW
         - danger
         - aggHeight * wt.aggHeightW
         - bump * wt.bumpW
         - rowTrans * wt.rowTransW
         - colTrans * wt.colTransW
         - wells * wt.wellW
         - pits * wt.pitW
         + nearFull9 * wt.nearFull9W
         + nearFull8 * wt.nearFull8W
         + flatPairs * wt.szAntiWellW
         + (loopsCount > 0 ? wt.loopBonus : 0.0);
}

struct HistNode {
    Well well;
    uint64_t h;
    int32_t parent;
    int8_t pieceUsed;
};

static inline int countSeenInChain(const std::vector<HistNode>& pool, int32_t nodeIdx, uint64_t targetH, const Well& targetW) {
    int cnt = 0;
    int32_t cur = nodeIdx;
    while (cur >= 0) {
        const HistNode& n = pool[cur];
        if (n.h == targetH && n.well == targetW) cnt++;
        cur = n.parent;
    }
    return cnt;
}

struct AiResult {
    int8_t pieceId;
    int bestLoops;
    double bestNextEval;
    bool hasAlivePlacement;
};

static AiResult predictWorstPieceAnd2Ply(
    const Well& w,
    uint64_t wh,
    const std::vector<HistNode>& pool,
    int32_t parentHistIdx,
    const Weights& wt,
    bool do2Ply
) {
    uint64_t ancH[1024];
    int32_t ancIdx[1024];
    int ancN = 0;
    ancH[ancN] = wh;
    ancIdx[ancN] = -1;
    ancN++;
    int32_t cur = parentHistIdx;
    while (cur >= 0 && ancN < 1024) {
        ancH[ancN] = pool[cur].h;
        ancIdx[ancN] = cur;
        ancN++;
        cur = pool[cur].parent;
    }

    int bestPiece = 0;
    int bestLoops = std::numeric_limits<int>::max();
    int bestPeak = std::numeric_limits<int>::max();
    Placement bestPiecePlacements[128];
    int bestPiecePCount = 0;

    Placement pls[128];
    for (int p = 0; p < 7; p++) {
        int pc = getPlacements(w, p, pls, 128);
        int maxLoops = -1;
        int highestPeak = -1;
        for (int i = 0; i < pc; i++) {
            int loops = 0;
            uint64_t ph = pls[i].h;
            for (int k = 0; k < ancN; k++) {
                if (ancH[k] == ph) {
                    if (ancIdx[k] == -1) {
                        if (pls[i].well == w) loops++;
                    } else if (pls[i].well == pool[ancIdx[k]].well) {
                        loops++;
                    }
                }
            }
            if (loops > maxLoops) maxLoops = loops;
            int rating = pls[i].well.firstNonZero();
            if (rating > highestPeak) highestPeak = rating;
        }
        if (maxLoops < bestLoops || (maxLoops == bestLoops && highestPeak < bestPeak)) {
            bestLoops = maxLoops;
            bestPeak = highestPeak;
            bestPiece = p;
            if (do2Ply) {
                bestPiecePCount = pc;
                for (int i = 0; i < pc; i++) bestPiecePlacements[i] = pls[i];
            }
        }
    }

    double bestNextEv = -1e9;
    bool hasAlive = false;
    if (do2Ply && bestPiecePCount > 0) {
        for (int i = 0; i < bestPiecePCount; i++) {
            if (!bestPiecePlacements[i].alive) continue;
            hasAlive = true;
            double ev = evalBoard(bestPiecePlacements[i].well, 0, wt) + bestPiecePlacements[i].cleared * 35.0;
            if (ev > bestNextEv) bestNextEv = ev;
        }
        if (!hasAlive) bestNextEv = -100000.0;
    } else {
        hasAlive = true;
        bestNextEv = 0.0;
    }

    return {(int8_t)bestPiece, bestLoops, bestNextEv, hasAlive};
}

struct BeamNode {
    int32_t histIdx;
    int16_t score;
    int8_t pieceId;
    double eval;
};

struct Cand {
    Well well;
    uint64_t h;
    int32_t parentHistIdx;
    int16_t score;
    int8_t pieceUsed;
    int8_t loops;
    int8_t nextPiece;
    bool picked;
    double eval1;
    double evalFinal;
};

int main(int argc, char** argv) {
    int beamWidth = 80000;
    int maxPieces = 260;
    int maxSec = 180;
    int profile = 0;
    int threads = 64;
    int scoreBuckets = 8; // stratify across up to 8 active score levels!
    int seed = 42;
    int cliMaxPerSig = -1, cliSigRows = -1;
    double cliIBonus = -1, cliHoleW = -1, cliColTW = -1, cliRowTW = -1, cliAggHW = -1, cliMaxHW = -1, cliWellW = -1, cliLoopB = -1, cliPly2 = -1, cliBumpW = -1, cliBuriedW = -1, cliJitter = -1;
    std::string seedStatesFile = "", seedMovesFile = "";
    int startK = 0;
    std::string outMoves = "/dev/shm/hatetris_v5_work/best_moves.txt";

    for (int i = 1; i < argc; i++) {
        std::string a = argv[i];
        if (a == "--beam" && i + 1 < argc) beamWidth = std::atoi(argv[++i]);
        else if (a == "--max-pieces" && i + 1 < argc) maxPieces = std::atoi(argv[++i]);
        else if (a == "--max-sec" && i + 1 < argc) maxSec = std::atoi(argv[++i]);
        else if (a == "--profile" && i + 1 < argc) profile = std::atoi(argv[++i]);
        else if (a == "--threads" && i + 1 < argc) threads = std::atoi(argv[++i]);
        else if (a == "--buckets" && i + 1 < argc) scoreBuckets = std::atoi(argv[++i]);
        else if (a == "--seed" && i + 1 < argc) seed = std::atoi(argv[++i]);
        else if (a == "--out" && i + 1 < argc) outMoves = argv[++i];
        else if (a == "--max-per-sig" && i + 1 < argc) cliMaxPerSig = std::atoi(argv[++i]);
        else if (a == "--sig-rows" && i + 1 < argc) cliSigRows = std::atoi(argv[++i]);
        else if (a == "--i-bonus" && i + 1 < argc) cliIBonus = std::atof(argv[++i]);
        else if (a == "--hole-w" && i + 1 < argc) cliHoleW = std::atof(argv[++i]);
        else if (a == "--colt-w" && i + 1 < argc) cliColTW = std::atof(argv[++i]);
        else if (a == "--rowt-w" && i + 1 < argc) cliRowTW = std::atof(argv[++i]);
        else if (a == "--aggh-w" && i + 1 < argc) cliAggHW = std::atof(argv[++i]);
        else if (a == "--maxh-w" && i + 1 < argc) cliMaxHW = std::atof(argv[++i]);
        else if (a == "--well-w" && i + 1 < argc) cliWellW = std::atof(argv[++i]);
        else if (a == "--loop-bonus" && i + 1 < argc) cliLoopB = std::atof(argv[++i]);
        else if (a == "--ply2" && i + 1 < argc) cliPly2 = std::atof(argv[++i]);
        else if (a == "--bump-w" && i + 1 < argc) cliBumpW = std::atof(argv[++i]);
        else if (a == "--buried-w" && i + 1 < argc) cliBuriedW = std::atof(argv[++i]);
        else if (a == "--jitter" && i + 1 < argc) cliJitter = std::atof(argv[++i]);
        else if (a == "--seed-states" && i + 1 < argc) seedStatesFile = argv[++i];
        else if (a == "--seed-moves" && i + 1 < argc) seedMovesFile = argv[++i];
        else if (a == "--start-k" && i + 1 < argc) startK = std::atoi(argv[++i]);
    }

    omp_set_num_threads(threads);
    Weights wt = getProfile(profile);
    if (cliMaxPerSig > 0) wt.maxPerSig = cliMaxPerSig;
    if (cliSigRows > 0) wt.sigRows = cliSigRows;
    if (cliIBonus >= 0) { wt.pieceBonus[3] = cliIBonus; wt.pieceBonus[0] = -cliIBonus * 0.4; wt.pieceBonus[1] = -cliIBonus * 0.2; }
    if (cliHoleW >= 0) wt.holeW = cliHoleW;
    if (cliColTW >= 0) wt.colTransW = cliColTW;
    if (cliRowTW >= 0) wt.rowTransW = cliRowTW;
    if (cliAggHW >= 0) wt.aggHeightW = cliAggHW;
    if (cliMaxHW >= 0) wt.maxHeightW = cliMaxHW;
    if (cliWellW >= 0) wt.wellW = cliWellW;
    if (cliLoopB >= 0) wt.loopBonus = cliLoopB;
    if (cliPly2 >= 0) wt.ply2Alpha = cliPly2;
    if (cliBumpW >= 0) wt.bumpW = cliBumpW;
    if (cliBuriedW >= 0) wt.buriedHoleW = cliBuriedW;
    if (cliJitter >= 0) wt.jitterAmp = cliJitter;
    bool do2Ply = (wt.ply2Alpha > 0.0);
    std::mt19937 rng(seed);
    std::uniform_real_distribution<double> jit(-wt.jitterAmp, wt.jitterAmp);

    auto t0 = std::chrono::steady_clock::now();

    std::vector<HistNode> pool;
    pool.reserve((size_t)beamWidth * 4 + 10000);

    Well emptyWell;
    std::memset(&emptyWell, 0, sizeof(emptyWell));
    uint64_t emptyH = emptyWell.hash64();

    std::string prefixMoves;
    int32_t rootIdx = 0;
    int initScore = 0;
    int8_t initPiece = 0;
    if (!seedStatesFile.empty() && startK > 0) {
        std::ifstream ifs(seedStatesFile);
        std::string line;
        int prefixMoveLen = 0;
        while (std::getline(ifs, line)) {
            if (line.empty()) continue;
            int stepI, scI, pI, mLenI;
            char rest[256];
            if (std::sscanf(line.c_str(), "%d %d %d %d %255s", &stepI, &scI, &pI, &mLenI, rest) != 5) continue;
            Well w;
            std::memset(&w, 0, sizeof(w));
            char* tok = std::strtok(rest, ",");
            for (int r = 0; r < WELL_DEPTH && tok; r++) {
                w.r[r] = (uint16_t)std::atoi(tok);
                tok = std::strtok(nullptr, ",");
            }
            int32_t par = (stepI == 0) ? -1 : (int32_t)pool.size() - 1;
            pool.push_back({w, w.hash64(), par, -1});
            if (stepI == startK) {
                rootIdx = (int32_t)pool.size() - 1;
                initScore = scI;
                initPiece = (int8_t)pI;
                prefixMoveLen = mLenI;
                break;
            }
        }
        if (!seedMovesFile.empty() && prefixMoveLen > 0) {
            std::ifstream mfs(seedMovesFile);
            std::string allM;
            mfs >> allM;
            prefixMoves = allM.substr(0, prefixMoveLen);
        }
        std::fprintf(stderr, "[seed] loaded startK=%d rootIdx=%d initScore=%d initPiece=%c prefixMoves=%zu\n",
                     startK, rootIdx, initScore, PIECE_CHARS[initPiece], prefixMoves.size());
    } else {
        AiResult initAi = predictWorstPieceAnd2Ply(emptyWell, emptyH, pool, -1, wt, do2Ply);
        pool.push_back({emptyWell, emptyH, -1, -1});
        rootIdx = 0;
        initScore = 0;
        initPiece = initAi.pieceId;
    }

    std::vector<BeamNode> beam;
    beam.push_back({rootIdx, (int16_t)initScore, initPiece, evalBoard(pool[rootIdx].well, 0, wt)});

    int bestScore = initScore;
    int bestPieces = startK;
    int32_t bestHistIdx = rootIdx;
    int bestDeadScore = -1;
    int bestDeadPieces = 0;
    int32_t bestDeadHistIdx = -1;

    for (int step = 0; step < maxPieces; step++) {
        double elapsed = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
        if (elapsed > maxSec) {
            std::fprintf(stderr, "[v5-p%d] timeout at step %d (%.1fs)\n", profile, step, elapsed);
            break;
        }

        int nBeam = (int)beam.size();
        std::vector<std::vector<Cand>> threadCands(threads);
        std::vector<int> deadScoreT(threads, -1);
        std::vector<int> deadIdxT(threads, -1);
        std::vector<Well> deadWellT(threads);
        std::vector<uint64_t> deadHT(threads, 0);
        std::vector<int8_t> deadPieceT(threads, 0);

        #pragma omp parallel
        {
            int tid = omp_get_thread_num();
            auto& local = threadCands[tid];
            local.reserve((nBeam / threads + 1) * 28);
            Placement pls[128];

            #pragma omp for schedule(dynamic, 64)
            for (int i = 0; i < nBeam; i++) {
                const BeamNode& bn = beam[i];
                const HistNode& hn = pool[bn.histIdx];
                int pc = getPlacements(hn.well, bn.pieceId, pls, 128);
                for (int j = 0; j < pc; j++) {
                    const Placement& pl = pls[j];
                    int newScore = bn.score + pl.cleared;
                    if (!pl.alive) {
                        if (newScore > deadScoreT[tid]) {
                            deadScoreT[tid] = newScore;
                            deadIdxT[tid] = bn.histIdx;
                            deadWellT[tid] = pl.well;
                            deadHT[tid] = pl.h;
                            deadPieceT[tid] = bn.pieceId;
                        }
                        continue;
                    }
                    int loops = countSeenInChain(pool, bn.histIdx, pl.h, pl.well);
                    double ev1 = evalBoard(pl.well, loops, wt);
                    Cand c;
                    c.well = pl.well;
                    c.h = pl.h;
                    c.parentHistIdx = bn.histIdx;
                    c.score = (int16_t)newScore;
                    c.pieceUsed = bn.pieceId;
                    c.loops = (int8_t)std::min(loops, 127);
                    c.nextPiece = 0;
                    c.picked = false;
                    c.eval1 = ev1;
                    c.evalFinal = ev1;
                    local.push_back(c);
                }
            }
        }

        for (int t = 0; t < threads; t++) {
            if (deadScoreT[t] > bestDeadScore ||
                (deadScoreT[t] == bestDeadScore && step + 1 > bestDeadPieces)) {
                bestDeadScore = deadScoreT[t];
                bestDeadPieces = step + 1;
                int32_t idx = (int32_t)pool.size();
                pool.push_back({deadWellT[t], deadHT[t], deadIdxT[t], deadPieceT[t]});
                bestDeadHistIdx = idx;
            }
        }

        size_t totalRaw = 0;
        for (auto& v : threadCands) totalRaw += v.size();
        if (totalRaw == 0) {
            std::fprintf(stderr, "[v5-p%d] no alive candidates at step %d\n", profile, step);
            break;
        }

        // OpenMP parallel 64-shard deduplication by (hash, well), keeping highest score then eval1
        static constexpr int NSHARDS = 64;
        std::vector<std::vector<Cand>> shards(NSHARDS);
        {
            std::vector<std::vector<size_t>> shardSizes(threads, std::vector<size_t>(NSHARDS, 0));
            #pragma omp parallel for schedule(static)
            for (int t = 0; t < threads; t++) {
                auto& sz = shardSizes[t];
                for (const auto& c : threadCands[t]) sz[(c.h >> 58) & (NSHARDS - 1)]++;
            }
            std::vector<std::vector<size_t>> shardOff(threads, std::vector<size_t>(NSHARDS, 0));
            for (int s = 0; s < NSHARDS; s++) {
                size_t sum = 0;
                for (int t = 0; t < threads; t++) {
                    shardOff[t][s] = sum;
                    sum += shardSizes[t][s];
                }
                shards[s].resize(sum);
            }
            #pragma omp parallel for schedule(static)
            for (int t = 0; t < threads; t++) {
                auto& cursor = shardOff[t];
                for (const auto& c : threadCands[t]) {
                    int s = (c.h >> 58) & (NSHARDS - 1);
                    shards[s][cursor[s]++] = c;
                }
                std::vector<Cand>().swap(threadCands[t]);
            }
        }
        std::vector<std::vector<Cand>> uniqShards(NSHARDS);
        #pragma omp parallel for schedule(dynamic, 1)
        for (int s = 0; s < NSHARDS; s++) {
            auto& sh = shards[s];
            std::sort(sh.begin(), sh.end(), [](const Cand& a, const Cand& b) {
                if (a.h != b.h) return a.h < b.h;
                if (a.score != b.score) return a.score > b.score;
                return a.eval1 > b.eval1;
            });
            auto& u = uniqShards[s];
            u.reserve(sh.size());
            for (size_t i = 0; i < sh.size(); i++) {
                if (i > 0 && sh[i].h == sh[i - 1].h && sh[i].well == sh[i - 1].well) continue;
                bool dup = false;
                if (i > 0 && sh[i].h == sh[i - 1].h) {
                    for (int back = (int)u.size() - 1; back >= 0 && u[back].h == sh[i].h; back--) {
                        if (u[back].well == sh[i].well) { dup = true; break; }
                    }
                }
                if (!dup) u.push_back(sh[i]);
            }
            std::vector<Cand>().swap(sh);
        }
        size_t totalUniq = 0;
        for (auto& u : uniqShards) totalUniq += u.size();
        std::vector<Cand> uniq;
        uniq.reserve(totalUniq);
        for (auto& u : uniqShards) {
            uniq.insert(uniq.end(), u.begin(), u.end());
            std::vector<Cand>().swap(u);
        }

        // Apply optional jitter for exploration diversity
        if (wt.jitterAmp > 0.0) {
            for (auto& c : uniq) c.eval1 += jit(rng);
        }

        // GROUP BY SCORE BUCKET and pick top candidates across [maxS .. maxS - scoreBuckets + 1]!
        int maxS = 0, minS = 1000000;
        std::unordered_map<int, std::vector<int>> buckets;
        for (int i = 0; i < (int)uniq.size(); i++) {
            int s = uniq[i].score;
            if (s > maxS) maxS = s;
            if (s < minS) minS = s;
            buckets[s].push_back(i);
        }

        // Pre-select up to beamWidth * 2 candidates stratified across score buckets!
        std::vector<int> prePool;
        prePool.reserve((size_t)beamWidth * 2);
        std::vector<int> activeScores;
        for (auto& kv : buckets) activeScores.push_back(kv.first);
        std::sort(activeScores.begin(), activeScores.end(), std::greater<int>());

        int nActive = std::min((int)activeScores.size(), scoreBuckets);
        int targetPre = beamWidth * 2;
        int baseQuota = (nActive > 0) ? (targetPre / nActive) : targetPre;

        for (int b = 0; b < nActive; b++) {
            auto& idxs = buckets[activeScores[b]];
            std::sort(idxs.begin(), idxs.end(), [&](int a, int c) {
                return uniq[a].eval1 > uniq[c].eval1;
            });
            // Weighted slightly toward higher scores? Actually equal + overflow works great!
            int take = std::min((int)idxs.size(), (b == 0) ? (int)(baseQuota * 1.4) : baseQuota);
            for (int k = 0; k < take; k++) {
                prePool.push_back(idxs[k]);
            }
        }
        // Fill remaining prePool from best remaining across top buckets
        if ((int)prePool.size() < targetPre) {
            std::vector<int> rem;
            for (int b = 0; b < (int)activeScores.size(); b++) {
                auto& idxs = buckets[activeScores[b]];
                int start = (b < nActive) ? std::min((int)idxs.size(), (b == 0) ? (int)(baseQuota * 1.4) : baseQuota) : 0;
                for (int k = start; k < (int)idxs.size(); k++) rem.push_back(idxs[k]);
            }
            std::sort(rem.begin(), rem.end(), [&](int a, int c) {
                if (uniq[a].score != uniq[c].score) return uniq[a].score > uniq[c].score;
                return uniq[a].eval1 > uniq[c].eval1;
            });
            for (int idx : rem) {
                if ((int)prePool.size() >= targetPre) break;
                prePool.push_back(idx);
            }
        }

        // Parallel predictWorstPiece (+ optional 2-ply) on prePool
        #pragma omp parallel for schedule(dynamic, 64)
        for (size_t i = 0; i < prePool.size(); i++) {
            Cand& c = uniq[prePool[i]];
            AiResult ai = predictWorstPieceAnd2Ply(c.well, c.h, pool, c.parentHistIdx, wt, do2Ply);
            c.nextPiece = ai.pieceId;
            double bonus = wt.pieceBonus[ai.pieceId] + (ai.bestLoops > 0 ? 8.0 : 0.0);
            if (do2Ply) {
                if (!ai.hasAlivePlacement) c.evalFinal = -1e8;
                else c.evalFinal = (1.0 - wt.ply2Alpha) * c.eval1 + wt.ply2Alpha * ai.bestNextEval + bonus;
            } else {
                c.evalFinal = c.eval1 + bonus;
            }
        }

        // Stratified final selection into beam (max beamWidth), with topSig diversity per bucket!
        std::unordered_map<int, std::vector<int>> finalBuckets;
        for (int idx : prePool) {
            if (uniq[idx].evalFinal > -1e7) finalBuckets[uniq[idx].score].push_back(idx);
        }
        std::vector<int> fScores;
        for (auto& kv : finalBuckets) fScores.push_back(kv.first);
        std::sort(fScores.begin(), fScores.end(), std::greater<int>());

        std::vector<int> selected;
        selected.reserve(beamWidth);
        int fnActive = std::min((int)fScores.size(), scoreBuckets);
        int fQuota = (fnActive > 0) ? (beamWidth / fnActive) : beamWidth;
        std::unordered_map<uint64_t, int> sigCounts;
        sigCounts.reserve(beamWidth * 2);
        std::vector<int> overflow;

        for (int b = 0; b < fnActive; b++) {
            auto& idxs = finalBuckets[fScores[b]];
            std::sort(idxs.begin(), idxs.end(), [&](int a, int c) {
                return uniq[a].evalFinal > uniq[c].evalFinal;
            });
            int lim = (b == 0) ? (int)(fQuota * 1.4) : fQuota;
            int added = 0;
            for (int idx : idxs) {
                if (added >= lim || (int)selected.size() >= beamWidth) break;
                uint64_t sig = uniq[idx].well.topSig(wt.sigRows);
                int& cnt = sigCounts[sig];
                if (cnt < wt.maxPerSig) {
                    cnt++;
                    uniq[idx].picked = true;
                    selected.push_back(idx);
                    added++;
                } else {
                    overflow.push_back(idx);
                }
            }
            for (int idx : idxs) {
                if (!uniq[idx].picked) overflow.push_back(idx);
            }
        }
        // Fill remaining slots from overflow sorted by (evalFinal)
        if ((int)selected.size() < beamWidth && !overflow.empty()) {
            std::sort(overflow.begin(), overflow.end(), [&](int a, int c) {
                return uniq[a].evalFinal > uniq[c].evalFinal;
            });
            for (int idx : overflow) {
                if ((int)selected.size() >= beamWidth) break;
                if (!uniq[idx].picked) {
                    uniq[idx].picked = true;
                    selected.push_back(idx);
                }
            }
        }

        if (selected.empty()) break;

        beam.clear();
        beam.reserve(selected.size());
        int stepMaxScore = -1;
        int32_t stepBestIdx = 0;
        for (int idx : selected) {
            Cand& c = uniq[idx];
            int32_t pidx = (int32_t)pool.size();
            pool.push_back({c.well, c.h, c.parentHistIdx, c.pieceUsed});
            beam.push_back({pidx, c.score, c.nextPiece, c.evalFinal});
            if (c.score > stepMaxScore) {
                stepMaxScore = c.score;
                stepBestIdx = pidx;
            }
        }

        if (stepMaxScore > bestScore || (stepMaxScore == bestScore && step + 1 > bestPieces)) {
            bestScore = stepMaxScore;
            bestPieces = step + 1;
            bestHistIdx = stepBestIdx;
        }

        if ((step + 1) % 10 == 0 || stepMaxScore >= 34) {
            double dt = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
            std::fprintf(stderr, "[v5-p%d] step=%d beam=%zu maxS=%d minS=%d bkts=%d bestDead=%d uniq=%zu t=%.1fs\n",
                         profile, step + 1, beam.size(), stepMaxScore, (fScores.empty()?0:fScores.back()), fnActive, bestDeadScore, uniq.size(), dt);
            std::fflush(stderr);
        }
    }

    int32_t winIdx = (bestDeadScore >= bestScore && bestDeadHistIdx >= 0) ? bestDeadHistIdx : bestHistIdx;
    int winScore = (bestDeadScore >= bestScore && bestDeadHistIdx >= 0) ? bestDeadScore : bestScore;

    std::vector<int32_t> path;
    for (int32_t cur = winIdx; cur >= rootIdx; cur = pool[cur].parent) {
        path.push_back(cur);
        if (cur == rootIdx) break;
    }
    std::reverse(path.begin(), path.end());

    std::string moves = prefixMoves;
    for (size_t i = 1; i < path.size(); i++) {
        std::string seg = findMovesForTransition(pool[path[i - 1]].well, pool[path[i]].pieceUsed, pool[path[i]].well);
        if (seg.empty()) {
            std::fprintf(stderr, "ERROR: reconstruct failed at step %zu\n", i);
            return 2;
        }
        moves += seg;
    }

    std::ofstream ofs(outMoves);
    ofs << moves;
    ofs.close();

    double elapsed = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
    std::printf("{\"solver\":\"v5_omp_sharded_stratified\",\"profile\":%d,\"beam\":%d,\"buckets\":%d,\"seed\":%d,\"ply2\":%.2f,\"loop_bonus\":%.1f,\"hole_w\":%.1f,\"maxh_w\":%.1f,\"aggh_w\":%.1f,\"colt_w\":%.1f,\"rowt_w\":%.1f,\"jitter\":%.2f,\"do2ply\":%s,\"win_score\":%d,\"pieces\":%zu,\"moves\":%zu,\"elapsed\":%.2f,\"out\":\"%s\"}\n",
                profile, beamWidth, scoreBuckets, seed, wt.ply2Alpha, wt.loopBonus, wt.holeW, wt.maxHeightW, wt.aggHeightW, wt.colTransW, wt.rowTransW, wt.jitterAmp, do2Ply ? "true" : "false", winScore, path.size() - 1, moves.size(), elapsed, outMoves.c_str());
    return 0;
}
