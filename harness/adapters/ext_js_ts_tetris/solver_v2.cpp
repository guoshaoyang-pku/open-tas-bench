#include <algorithm>
#include <array>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

static constexpr int COLS = 10;
static constexpr int VISIBLE_ROWS = 20;
static constexpr int TOTAL_ROWS = 22;
static constexpr int SPAWN_X = 4;
static constexpr int SPAWN_Y = 18;
static constexpr uint16_t FULL_ROW = (1u << COLS) - 1u;

struct Cell { int8_t x, y; };

// 0=I, 1=O, 2=T, 3=S, 4=Z, 5=J, 6=L
static const char KIND_CHARS[8] = "IOTSZJL";
static int charToKind(char c) {
    switch (c) {
        case 'I': return 0; case 'O': return 1; case 'T': return 2;
        case 'S': return 3; case 'Z': return 4; case 'J': return 5;
        case 'L': return 6; default: return -1;
    }
}

static Cell ROT_CELLS[7][4][4];
static Cell JLSTZ_KICKS[4][4][5];
static Cell I_KICKS[4][4][5];

static void initTables() {
    const Cell base[7][4] = {
        {{-1,0},{0,0},{1,0},{2,0}},   // I
        {{0,0},{1,0},{0,1},{1,1}},    // O
        {{-1,0},{0,0},{1,0},{0,1}},   // T
        {{0,0},{1,0},{-1,1},{0,1}},   // S
        {{-1,0},{0,0},{0,1},{1,1}},   // Z
        {{-1,0},{0,0},{1,0},{-1,1}},  // J
        {{-1,0},{0,0},{1,0},{1,1}},   // L
    };
    for (int k = 0; k < 7; ++k) {
        for (int i = 0; i < 4; ++i) ROT_CELLS[k][0][i] = base[k][i];
        if (k == 1) {
            for (int r = 1; r < 4; ++r)
                for (int i = 0; i < 4; ++i) ROT_CELLS[k][r][i] = base[k][i];
        } else {
            for (int r = 1; r < 4; ++r)
                for (int i = 0; i < 4; ++i) {
                    Cell prev = ROT_CELLS[k][r-1][i];
                    ROT_CELLS[k][r][i] = {prev.y, (int8_t)(-prev.x)};
                }
        }
    }
    auto setK = [](Cell tbl[4][4][5], int f, int t, std::array<Cell,5> arr) {
        for (int i = 0; i < 5; ++i) tbl[f][t][i] = arr[i];
    };
    setK(JLSTZ_KICKS,0,1,{{{0,0},{-1,0},{-1,1},{0,-2},{-1,-2}}});
    setK(JLSTZ_KICKS,1,0,{{{0,0},{1,0},{1,-1},{0,2},{1,2}}});
    setK(JLSTZ_KICKS,1,2,{{{0,0},{1,0},{1,-1},{0,2},{1,2}}});
    setK(JLSTZ_KICKS,2,1,{{{0,0},{-1,0},{-1,1},{0,-2},{-1,-2}}});
    setK(JLSTZ_KICKS,2,3,{{{0,0},{1,0},{1,1},{0,-2},{1,-2}}});
    setK(JLSTZ_KICKS,3,2,{{{0,0},{-1,0},{-1,-1},{0,2},{-1,2}}});
    setK(JLSTZ_KICKS,3,0,{{{0,0},{-1,0},{-1,-1},{0,2},{-1,2}}});
    setK(JLSTZ_KICKS,0,3,{{{0,0},{1,0},{1,1},{0,-2},{1,-2}}});

    setK(I_KICKS,0,1,{{{0,0},{-2,0},{1,0},{-2,-1},{1,2}}});
    setK(I_KICKS,1,0,{{{0,0},{2,0},{-1,0},{2,1},{-1,-2}}});
    setK(I_KICKS,1,2,{{{0,0},{-1,0},{2,0},{-1,2},{2,-1}}});
    setK(I_KICKS,2,1,{{{0,0},{1,0},{-2,0},{1,-2},{-2,1}}});
    setK(I_KICKS,2,3,{{{0,0},{2,0},{-1,0},{2,1},{-1,-2}}});
    setK(I_KICKS,3,2,{{{0,0},{-2,0},{1,0},{-2,-1},{1,2}}});
    setK(I_KICKS,3,0,{{{0,0},{1,0},{-2,0},{1,-2},{-2,1}}});
    setK(I_KICKS,0,3,{{{0,0},{-1,0},{2,0},{-1,2},{2,-1}}});
}

static inline bool collidesAt(const uint16_t rows[TOTAL_ROWS], int kind, int rot, int px, int py) {
    const Cell* c = ROT_CELLS[kind][rot];
    for (int i = 0; i < 4; ++i) {
        int x = px + c[i].x;
        int y = py + c[i].y;
        if ((unsigned)x >= COLS || (unsigned)y >= TOTAL_ROWS) return true;
        if (rows[y] & (1u << x)) return true;
    }
    return false;
}

static inline int hardDropY(const uint16_t rows[TOTAL_ROWS], int kind, int rot, int x, int startY) {
    int y = startY;
    while (!collidesAt(rows, kind, rot, x, y - 1)) --y;
    return y;
}

static inline bool occCorner(const uint16_t rows[TOTAL_ROWS], int x, int y) {
    if (x < 0 || x >= COLS || y < 0) return true;
    if (y >= TOTAL_ROWS) return false;
    return (rows[y] & (1u << x)) != 0;
}

// 0=none, 1=mini, 2=full
static inline uint8_t classifyTSpin(const uint16_t rows[TOTAL_ROWS], int kind, int rot, int x, int y, bool lastWasRot, uint8_t lastKick) {
    if (kind != 2 || !lastWasRot) return 0;
    bool c0 = occCorner(rows, x - 1, y + 1); // NW
    bool c1 = occCorner(rows, x + 1, y + 1); // NE
    bool c2 = occCorner(rows, x - 1, y - 1); // SW
    bool c3 = occCorner(rows, x + 1, y - 1); // SE
    int occ = c0 + c1 + c2 + c3;
    if (occ < 3) return 0;
    int front = 0;
    if (rot == 0) front = c0 + c1;
    else if (rot == 1) front = c1 + c3;
    else if (rot == 2) front = c2 + c3;
    else front = c0 + c2;
    if (front == 2) return 2;
    return (lastKick == 4) ? 2 : 1;
}

static inline int comboBonusFor(int combo, int level) {
    if (combo <= 0) return 0;
    int base = 50 * combo * level;
    int extra = 0;
    if (combo >= 10) extra = 100 * level;
    else if (combo >= 5) extra = 50 * level;
    else if (combo >= 2) extra = 25 * level;
    return base + extra;
}

static inline int scoreClearPoints(int lines, uint8_t tSpin, bool b2bActive, int level, int combo, bool pc) {
    static const int LINE_PTS[5] = {0, 100, 300, 500, 800};
    static const int TYPE_BON[5] = {0, 0, 50, 150, 400};
    static const int TSPIN_MINI[3] = {0, 200, 400};
    static const int TSPIN_FULL[4] = {0, 800, 1200, 1600};
    static const int TSPIN_ZERO[3] = {0, 100, 400};
    static const int PC_PTS[5] = {0, 800, 1200, 1800, 2000};

    int basePts = 0;
    if (lines > 0) {
        if (tSpin == 0) basePts = LINE_PTS[lines] + TYPE_BON[lines];
        else if (tSpin == 1) basePts = TSPIN_MINI[std::min(lines, 2)];
        else basePts = TSPIN_FULL[std::min(lines, 3)];
    } else if (tSpin != 0) {
        basePts = TSPIN_ZERO[tSpin];
    }
    int base = basePts * level;
    bool difficult = (lines > 0) && (tSpin != 0 || lines == 4);
    int b2bBon = (difficult && b2bActive) ? (base / 2) : 0;
    int combBon = (lines > 0 && combo > 0) ? comboBonusFor(combo, level) : 0;
    int pcBon = (lines > 0 && pc) ? PC_PTS[lines] * level : 0;
    return base + b2bBon + combBon + pcBon;
}

struct Params {
    int beamWidth = 2000;
    int maxNodesT = 1200;
    int maxNodesOther = 600;
    double wScore = 1.0;
    double wHole = 180.0;
    double wCovered = 22.0;
    double wRowTrans = 14.0;
    double wColTrans = 18.0;
    double wBump = 18.0;
    double wMaxH = 10.0;
    double wAggH = 4.0;
    double wTSlot = 600.0;
    double wHoldT = 800.0;
    double wHoldI = 400.0;
    double wWell = 60.0;
    double wB2B = 500.0;
    double wBadClearPen = 0.0;
};

struct BeamState {
    uint16_t rows[TOTAL_ROWS];
    int32_t score;
    int16_t lines;
    int16_t linesAtLevelStart;
    int8_t level;
    int8_t combo;
    int8_t b2bChain;
    int8_t holdKind;
    int16_t tetrises;
    int16_t tspinsFull;
    int16_t tspinsMini;
    int16_t perfectClears;
    int16_t maxB2b;
    int16_t maxCombo;
    int32_t parentHistIdx;
    double rank;
};

struct HistNode {
    int32_t prev;
    uint8_t useHold;
    uint8_t kind;
    int8_t x, y;
    uint8_t rot;
    uint8_t tSpin;
    uint32_t cellKey;
};

struct Landing {
    uint32_t cellKey;
    int8_t x, y;
    uint8_t rot;
    uint8_t tSpin;
    int16_t dropBonus;
    int16_t nodeIdx;
};

struct BFSNode {
    int8_t x, y;
    uint8_t rot;
    uint8_t lastWasRot;
    uint8_t lastKick;
    uint8_t softDrops;
    int16_t parent;
    char action;
};

static inline uint32_t packCellKey(int kind, int rot, int x, int ly) {
    const Cell* c = ROT_CELLS[kind][rot];
    uint8_t p[4];
    for (int i = 0; i < 4; ++i) {
        p[i] = (uint8_t)((ly + c[i].y) * 10 + (x + c[i].x));
    }
    if (p[0] > p[1]) std::swap(p[0], p[1]);
    if (p[2] > p[3]) std::swap(p[2], p[3]);
    if (p[0] > p[2]) std::swap(p[0], p[2]);
    if (p[1] > p[3]) std::swap(p[1], p[3]);
    if (p[1] > p[2]) std::swap(p[1], p[2]);
    return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24);
}

static inline void enumerateLandings(
    const uint16_t rows[TOTAL_ROWS], int kind, int maxNodes, bool allowSoftDrop,
    std::vector<Landing>& out, std::vector<BFSNode>& nodes,
    uint8_t visited[TOTAL_ROWS * COLS * 4],
    std::unordered_map<uint64_t, int>& landingMap
) {
    out.clear();
    nodes.clear();
    landingMap.clear();
    if (collidesAt(rows, kind, 0, SPAWN_X, SPAWN_Y)) return;

    memset(visited, 0, TOTAL_ROWS * COLS * 4);
    auto vIdx = [](int x, int y, int r) { return (y * COLS + x) * 4 + r; };

    visited[vIdx(SPAWN_X, SPAWN_Y, 0)] = 1;
    nodes.push_back({SPAWN_X, SPAWN_Y, 0, 0, 0, 0, -1, 0});

    bool isT = (kind == 2);
    bool isO = (kind == 1);
    const auto& kicksTbl = (kind == 0) ? I_KICKS : JLSTZ_KICKS;

    int head = 0;
    while (head < (int)nodes.size()) {
        BFSNode cur = nodes[head];
        int curIdx = head++;

        int ly = hardDropY(rows, kind, cur.rot, cur.x, cur.y);
        uint8_t ts = isT ? classifyTSpin(rows, kind, cur.rot, cur.x, ly, cur.lastWasRot != 0, cur.lastKick) : 0;
        uint32_t ckey = packCellKey(kind, cur.rot, cur.x, ly);
        int16_t dropBon = (int16_t)(cur.softDrops + (cur.y - ly) * 2);
        uint64_t mkey = ((uint64_t)ckey << 2) | ts;
        auto it = landingMap.find(mkey);
        if (it == landingMap.end()) {
            landingMap[mkey] = (int)out.size();
            out.push_back({ckey, cur.x, (int8_t)ly, cur.rot, ts, dropBon, (int16_t)curIdx});
        } else if (dropBon > out[it->second].dropBonus) {
            out[it->second].dropBonus = dropBon;
            out[it->second].nodeIdx = (int16_t)curIdx;
            out[it->second].x = cur.x;
            out[it->second].y = (int8_t)ly;
            out[it->second].rot = cur.rot;
        }

        if ((int)nodes.size() >= maxNodes) continue;

        auto pushNode = [&](int nx, int ny, int nr, uint8_t lwr, uint8_t lk, uint8_t sd, char act) {
            if ((int)nodes.size() >= maxNodes) return;
            uint8_t bit = 1;
            if (isT) bit = lwr ? (lk == 4 ? 4 : 2) : 1;
            uint8_t& v = visited[vIdx(nx, ny, nr)];
            if (v & bit) return;
            v |= bit;
            nodes.push_back({(int8_t)nx, (int8_t)ny, (uint8_t)nr, lwr, lk, sd, (int16_t)curIdx, act});
        };

        if (!collidesAt(rows, kind, cur.rot, cur.x - 1, cur.y))
            pushNode(cur.x - 1, cur.y, cur.rot, 0, 0, cur.softDrops, 'L');
        if (!collidesAt(rows, kind, cur.rot, cur.x + 1, cur.y))
            pushNode(cur.x + 1, cur.y, cur.rot, 0, 0, cur.softDrops, 'R');
        if (!isO) {
            int nr = (cur.rot + 1) & 3;
            for (int k = 0; k < 5; ++k) {
                int tx = cur.x + kicksTbl[cur.rot][nr][k].x;
                int ty = cur.y + kicksTbl[cur.rot][nr][k].y;
                if (!collidesAt(rows, kind, nr, tx, ty)) {
                    pushNode(tx, ty, nr, 1, (uint8_t)k, cur.softDrops, 'W');
                    break;
                }
            }
            int nl = (cur.rot + 3) & 3;
            for (int k = 0; k < 5; ++k) {
                int tx = cur.x + kicksTbl[cur.rot][nl][k].x;
                int ty = cur.y + kicksTbl[cur.rot][nl][k].y;
                if (!collidesAt(rows, kind, nl, tx, ty)) {
                    pushNode(tx, ty, nl, 1, (uint8_t)k, cur.softDrops, 'C');
                    break;
                }
            }
        }
        if (allowSoftDrop && !collidesAt(rows, kind, cur.rot, cur.x, cur.y - 1))
            pushNode(cur.x, cur.y - 1, cur.rot, 0, 0, (uint8_t)std::min(255, cur.softDrops + 1), 'D');
    }
}

static inline uint64_t hashBoard(const uint16_t rows[TOTAL_ROWS], int8_t holdKind, int8_t b2bActive, int8_t combo, int16_t lines) {
    uint64_t h = 1469598103934665603ULL;
    auto mix = [&](uint64_t v) { h ^= v; h *= 1099511628211ULL; };
    for (int y = 0; y < TOTAL_ROWS; ++y) {
        if (rows[y] != 0) mix(((uint64_t)y << 16) | rows[y]);
    }
    mix((uint64_t)(holdKind + 1) | ((uint64_t)(b2bActive > 0 ? 1 : 0) << 4) | ((uint64_t)(combo > 0 ? combo : 0) << 6) | ((uint64_t)(lines / 10) << 12));
    return h;
}

static inline double evalHeuristic(const uint16_t rows[TOTAL_ROWS], int8_t holdKind, int8_t b2bChain, int8_t level, int remPieces, const Params& P) {
    int heights[COLS];
    int holes = 0, covered = 0, maxH = 0, aggH = 0;
    for (int x = 0; x < COLS; ++x) {
        bool seen = false;
        int blocks = 0;
        heights[x] = 0;
        for (int y = TOTAL_ROWS - 1; y >= 0; --y) {
            if (rows[y] & (1u << x)) {
                if (!seen) { heights[x] = y + 1; seen = true; }
                blocks++;
            } else if (seen) {
                holes++;
                covered += blocks;
            }
        }
        aggH += heights[x];
        if (heights[x] > maxH) maxH = heights[x];
    }

    int bump = 0;
    for (int x = 0; x < COLS - 1; ++x) bump += std::abs(heights[x] - heights[x+1]);

    int rowTrans = 0, colTrans = 0;
    for (int y = 0; y < maxH; ++y) {
        uint16_t r = rows[y];
        uint16_t padded = (r << 1) | 1u | (1u << (COLS + 1));
        rowTrans += __builtin_popcount(padded ^ (padded >> 1));
    }
    for (int x = 0; x < COLS; ++x) {
        int prev = 1;
        for (int y = 0; y < maxH; ++y) {
            int occ = (rows[y] >> x) & 1;
            if (occ != prev) colTrans++;
            prev = occ;
        }
        if (prev != 0) colTrans++;
    }

    double tSlotScore = 0.0;
    if (P.wTSlot > 0 && maxH >= 2 && remPieces >= 2) {
        for (int y = 1; y < std::min(maxH, 16); ++y) {
            int cntY = __builtin_popcount(rows[y]);
            int cntYm1 = __builtin_popcount(rows[y-1]);
            if (cntY < 6 && cntYm1 < 7) continue;
            for (int x = 1; x < COLS - 1; ++x) {
                if (rows[y] & (1u << x)) continue;
                if (rows[y-1] & (1u << x)) continue;
                if (!(rows[y] & (1u << (x-1))) && !(rows[y] & (1u << (x+1)))) {
                    bool cNW = (rows[y+1] & (1u << (x-1))) != 0;
                    bool cNE = (rows[y+1] & (1u << (x+1))) != 0;
                    bool cSW = (rows[y-1] & (1u << (x-1))) != 0;
                    bool cSE = (rows[y-1] & (1u << (x+1))) != 0;
                    int corners = cNW + cNE + cSW + cSE;
                    if (corners >= 3 && (cNW ^ cNE) && !(rows[y+1] & (1u << x))) {
                        if (cntYm1 == 9 && cntY == 7) tSlotScore += 2.2;
                        else if (cntYm1 >= 8 && cntY >= 6) tSlotScore += 1.0;
                        else tSlotScore += 0.35;
                    }
                }
            }
        }
    }

    int wellRows = 0;
    if (P.wWell > 0) {
        int wr0 = 0, wr9 = 0;
        for (int y = heights[0]; y < VISIBLE_ROWS; ++y) {
            if ((rows[y] & 0x3FEu) == 0x3FEu) wr0++; else break;
        }
        for (int y = heights[9]; y < VISIBLE_ROWS; ++y) {
            if ((rows[y] & 0x1FFu) == 0x1FFu) wr9++; else break;
        }
        wellRows = std::min(6, std::max(wr0, wr9));
    }

    double h = 0.0;
    double danger = 1.0;
    if (maxH >= 17) danger = 6.0;
    else if (maxH >= 15) danger = 2.8;
    else if (maxH >= 13) danger = 1.5;

    h -= holes * P.wHole * danger;
    h -= covered * P.wCovered * danger;
    h -= rowTrans * P.wRowTrans;
    h -= colTrans * P.wColTrans;
    h -= bump * P.wBump;
    h -= aggH * P.wAggH * (maxH >= 13 ? 2.5 : 1.0);
    if (maxH > 12) h -= (maxH - 12) * (maxH - 12) * P.wMaxH * 3.0;
    else h -= maxH * P.wMaxH;

    if (remPieces > 0) {
        h += tSlotScore * P.wTSlot * (level >= 4 ? 1.0 + 0.08 * (level - 4) : 0.7);
        h += wellRows * P.wWell;
        if (holdKind == 2) h += P.wHoldT;
        else if (holdKind == 0) h += P.wHoldI;
        if (b2bChain > 0) h += P.wB2B;
    }
    return h;
}

static std::string reconstructAction(const uint16_t rows[TOTAL_ROWS], int kind, uint32_t targetKey, uint8_t targetTSpin, bool useHold, int maxNodes) {
    static std::vector<Landing> landings;
    static std::vector<BFSNode> nodes;
    static uint8_t visited[TOTAL_ROWS * COLS * 4];
    static std::unordered_map<uint64_t, int> lmap;

    enumerateLandings(rows, kind, maxNodes, true, landings, nodes, visited, lmap);
    int bestIdx = -1;
    int bestDrop = -10000;
    for (const auto& l : landings) {
        if (l.cellKey == targetKey && l.tSpin == targetTSpin) {
            if (l.dropBonus > bestDrop) {
                bestDrop = l.dropBonus;
                bestIdx = l.nodeIdx;
            }
        }
    }
    if (bestIdx < 0) {
        enumerateLandings(rows, kind, 4000, true, landings, nodes, visited, lmap);
        for (const auto& l : landings) {
            if (l.cellKey == targetKey && l.tSpin == targetTSpin) {
                if (l.dropBonus > bestDrop) {
                    bestDrop = l.dropBonus;
                    bestIdx = l.nodeIdx;
                }
            }
        }
    }
    if (bestIdx < 0) return "";
    std::string seq;
    int idx = bestIdx;
    while (idx > 0) {
        seq.push_back(nodes[idx].action);
        idx = nodes[idx].parent;
    }
    std::reverse(seq.begin(), seq.end());
    seq.push_back('H');
    if (useHold) seq = "K" + seq;
    return seq;
}

int main(int argc, char** argv) {
    if (argc < 4) {
        fprintf(stderr, "Usage: %s <queues.txt> <seed> <out_actions.txt> [beamWidth] [wTSlot] [wHole] [wCovered] [wHoldT] [wHoldI] [wWell] [wB2B] [wBadClearPen] [wRowTrans] [wColTrans] [wBump] [wMaxH] [wAggH]\n", argv[0]);
        return 1;
    }
    initTables();
    std::string qfile = argv[1];
    int targetSeed = atoi(argv[2]);
    std::string outFile = argv[3];

    Params P;
    if (argc > 4) P.beamWidth = atoi(argv[4]);
    if (argc > 5) P.wTSlot = atof(argv[5]);
    if (argc > 6) P.wHole = atof(argv[6]);
    if (argc > 7) P.wCovered = atof(argv[7]);
    if (argc > 8) P.wHoldT = atof(argv[8]);
    if (argc > 9) P.wHoldI = atof(argv[9]);
    if (argc > 10) P.wWell = atof(argv[10]);
    if (argc > 11) P.wB2B = atof(argv[11]);
    if (argc > 12) P.wBadClearPen = atof(argv[12]);
    if (argc > 13) P.wRowTrans = atof(argv[13]);
    if (argc > 14) P.wColTrans = atof(argv[14]);
    if (argc > 15) P.wBump = atof(argv[15]);
    if (argc > 16) P.wMaxH = atof(argv[16]);
    if (argc > 17) P.wAggH = atof(argv[17]);

    std::ifstream fin(qfile);
    int seed;
    std::string qstr;
    std::vector<int> queue;
    while (fin >> seed >> qstr) {
        if (seed == targetSeed) {
            for (char c : qstr) queue.push_back(charToKind(c));
            break;
        }
    }
    if (queue.size() < 305) {
        fprintf(stderr, "Seed %d not found or queue too short!\n", targetSeed);
        return 1;
    }

    auto t0 = std::chrono::steady_clock::now();
    constexpr int HORIZON = 300;

    std::vector<HistNode> hist;
    hist.reserve((size_t)HORIZON * 16000);

    std::vector<BeamState> beam, nextBeam;
    beam.reserve(P.beamWidth);
    nextBeam.reserve(P.beamWidth * 40);

    BeamState init{};
    init.level = 1;
    init.combo = -1;
    init.holdKind = -1;
    init.parentHistIdx = -1;
    beam.push_back(init);

    std::vector<Landing> landings;
    landings.reserve(256);
    std::vector<BFSNode> nodes;
    nodes.reserve(1500);
    uint8_t visited[TOTAL_ROWS * COLS * 4];
    std::unordered_map<uint64_t, int> landingMap;
    landingMap.reserve(512);
    std::unordered_map<uint64_t, int> dedup;
    dedup.reserve(P.beamWidth * 16);

    for (int t = 0; t < HORIZON; ++t) {
        nextBeam.clear();
        dedup.clear();
        int remPieces = HORIZON - (t + 1);

        for (int bi = 0; bi < (int)beam.size(); ++bi) {
            const BeamState& st = beam[bi];
            int curKind = (st.holdKind == -1) ? queue[t] : queue[t + 1];
            int holdPiece = st.holdKind;

            if (collidesAt(st.rows, curKind, 0, SPAWN_X, SPAWN_Y)) continue;

            for (int useHold = 0; useHold <= 1; ++useHold) {
                int playKind = curKind;
                int newHold = holdPiece;
                if (useHold == 1) {
                    if (holdPiece == -1) {
                        playKind = queue[t + 1];
                        newHold = queue[t];
                    } else {
                        playKind = holdPiece;
                        newHold = curKind;
                    }
                    if (playKind == curKind) continue;
                    if (collidesAt(st.rows, playKind, 0, SPAWN_X, SPAWN_Y)) continue;
                }

                int maxN = (playKind == 2) ? P.maxNodesT : P.maxNodesOther;
                enumerateLandings(st.rows, playKind, maxN, true, landings, nodes, visited, landingMap);

                for (const auto& l : landings) {
                    uint16_t nr[TOTAL_ROWS];
                    memcpy(nr, st.rows, sizeof(nr));
                    const Cell* c = ROT_CELLS[playKind][l.rot];
                    for (int i = 0; i < 4; ++i) {
                        int ax = l.x + c[i].x;
                        int ay = l.y + c[i].y;
                        nr[ay] |= (uint16_t)(1u << ax);
                    }
                    int cleared = 0;
                    int writeY = 0;
                    for (int y = 0; y < TOTAL_ROWS; ++y) {
                        if (nr[y] == FULL_ROW) cleared++;
                        else nr[writeY++] = nr[y];
                    }
                    while (writeY < TOTAL_ROWS) nr[writeY++] = 0;

                    int32_t scoreGained = l.dropBonus;
                    int8_t b2bChain = st.b2bChain;
                    int8_t combo = st.combo;
                    int8_t level = st.level;
                    int16_t lines = st.lines;
                    int16_t lStart = st.linesAtLevelStart;
                    bool pc = false;
                    int16_t tet = st.tetrises, tf = st.tspinsFull, tm = st.tspinsMini, pcs = st.perfectClears;
                    int16_t mb2b = st.maxB2b, mcmb = st.maxCombo;

                    if (cleared > 0) {
                        int n = std::min(4, cleared);
                        pc = true;
                        for (int y = 0; y < TOTAL_ROWS; ++y) if (nr[y]) { pc = false; break; }
                        bool difficult = (l.tSpin != 0) || (n == 4);
                        bool b2bActive = difficult && (b2bChain > 0);
                        combo = combo + 1;
                        scoreGained += scoreClearPoints(n, l.tSpin, b2bActive, level, combo, pc);
                        b2bChain = difficult ? (b2bChain + 1) : 0;
                        lines += cleared;
                        if (n == 4) tet++;
                        if (l.tSpin == 2) tf++;
                        else if (l.tSpin == 1) tm++;
                        if (pc) pcs++;
                        if (b2bChain > mb2b) mb2b = b2bChain;
                        if (combo > mcmb) mcmb = combo;
                        int lg = (lines - lStart) / 10;
                        int app = std::max(0, std::min(lg, 20 - (int)level));
                        if (app > 0) { level += app; lStart += app * 10; }
                    } else {
                        combo = -1;
                        b2bChain = 0;
                        if (l.tSpin != 0) {
                            scoreGained += scoreClearPoints(0, l.tSpin, false, level, 0, false);
                            if (l.tSpin == 2) tf++;
                            else if (l.tSpin == 1) tm++;
                        }
                    }

                    int32_t newScore = st.score + scoreGained;

                    uint64_t bhash = hashBoard(nr, (int8_t)newHold, b2bChain, combo, lines);
                    auto dit = dedup.find(bhash);
                    if (dit != dedup.end()) {
                        BeamState& ex = nextBeam[dit->second];
                        if (newScore > ex.score) {
                            ex.score = newScore;
                            ex.parentHistIdx = (int32_t)hist.size();
                            hist.push_back({st.parentHistIdx, (uint8_t)useHold, (uint8_t)playKind, l.x, l.y, l.rot, l.tSpin, l.cellKey});
                            ex.rank = newScore * P.wScore + evalHeuristic(nr, (int8_t)newHold, b2bChain, level, remPieces, P);
                            ex.tetrises = tet; ex.tspinsFull = tf; ex.tspinsMini = tm; ex.perfectClears = pcs;
                            ex.maxB2b = mb2b; ex.maxCombo = mcmb;
                            ex.b2bChain = b2bChain; ex.combo = combo; ex.lines = lines; ex.level = level; ex.linesAtLevelStart = lStart;
                        }
                        continue;
                    }

                    double rank = newScore * P.wScore + evalHeuristic(nr, (int8_t)newHold, b2bChain, level, remPieces, P);
                    if (P.wBadClearPen > 0 && cleared > 0 && cleared < 4 && l.tSpin == 0 && remPieces > 20) {
                        rank -= P.wBadClearPen * cleared;
                    }

                    BeamState ns;
                    memcpy(ns.rows, nr, sizeof(nr));
                    ns.score = newScore;
                    ns.lines = lines;
                    ns.linesAtLevelStart = lStart;
                    ns.level = level;
                    ns.combo = combo;
                    ns.b2bChain = b2bChain;
                    ns.holdKind = (int8_t)newHold;
                    ns.tetrises = tet;
                    ns.tspinsFull = tf;
                    ns.tspinsMini = tm;
                    ns.perfectClears = pcs;
                    ns.maxB2b = mb2b;
                    ns.maxCombo = mcmb;
                    ns.parentHistIdx = (int32_t)hist.size();
                    ns.rank = rank;

                    dedup[bhash] = (int)nextBeam.size();
                    nextBeam.push_back(ns);
                    hist.push_back({st.parentHistIdx, (uint8_t)useHold, (uint8_t)playKind, l.x, l.y, l.rot, l.tSpin, l.cellKey});
                }
            }
        }

        if (nextBeam.empty()) {
            fprintf(stderr, "Beam emptied at piece %d!\n", t);
            break;
        }
        if ((int)nextBeam.size() > P.beamWidth) {
            std::nth_element(nextBeam.begin(), nextBeam.begin() + P.beamWidth, nextBeam.end(),
                [](const BeamState& a, const BeamState& b) { return a.rank > b.rank; });
            nextBeam.resize(P.beamWidth);
        }
        if (t == HORIZON - 1) {
            std::sort(nextBeam.begin(), nextBeam.end(),
                [](const BeamState& a, const BeamState& b) { return a.score > b.score; });
        }
        beam.swap(nextBeam);
    }

    auto t1 = std::chrono::steady_clock::now();
    double sec = std::chrono::duration<double>(t1 - t0).count();

    if (beam.empty()) return 1;
    const BeamState& best = beam[0];

    std::vector<HistNode> path;
    int32_t hi = best.parentHistIdx;
    while (hi >= 0) {
        path.push_back(hist[hi]);
        hi = hist[hi].prev;
    }
    std::reverse(path.begin(), path.end());

    uint16_t curRows[TOTAL_ROWS];
    memset(curRows, 0, sizeof(curRows));
    std::string allActions;
    for (int t = 0; t < (int)path.size(); ++t) {
        const HistNode& hn = path[t];
        int maxN = (hn.kind == 2) ? P.maxNodesT : P.maxNodesOther;
        std::string seq = reconstructAction(curRows, hn.kind, hn.cellKey, hn.tSpin, hn.useHold != 0, maxN);
        if (seq.empty()) {
            fprintf(stderr, "RECONSTRUCT FAILED at t=%d kind=%c\n", t, KIND_CHARS[hn.kind]);
            return 2;
        }
        allActions += seq;
        const Cell* c = ROT_CELLS[hn.kind][hn.rot];
        for (int i = 0; i < 4; ++i) {
            int ax = hn.x + c[i].x;
            int ay = hn.y + c[i].y;
            curRows[ay] |= (uint16_t)(1u << ax);
        }
        int writeY = 0;
        for (int y = 0; y < TOTAL_ROWS; ++y) {
            if (curRows[y] != FULL_ROW) curRows[writeY++] = curRows[y];
        }
        while (writeY < TOTAL_ROWS) curRows[writeY++] = 0;
    }

    std::ofstream fout(outFile);
    fout << allActions << "\n";
    fout.close();

    printf("SEED=%d SCORE=%d PIECES=%zu LINES=%d LVL=%d TET=%d TSF=%d TSM=%d PC=%d MAXB2B=%d MAXCMB=%d ACTS=%zu TIME=%.2fs\n",
        targetSeed, best.score, path.size(), best.lines, best.level, best.tetrises, best.tspinsFull, best.tspinsMini,
        best.perfectClears, best.maxB2b, best.maxCombo, allActions.size(), sec);
    return 0;
}
