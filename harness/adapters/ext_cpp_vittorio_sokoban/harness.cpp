#include <algorithm>
#include <chrono>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <iomanip>
#include <iostream>
#include <queue>
#include <string>
#include <unordered_map>
#include <vector>

// Shim out upstream interactive loop, clear-screen syscall, and private fields
#define system(cmd) ((void)0)
#define private public
#define main upstream_sokoban_main
#include "upstream/cpp/sokoban.cpp"
#undef main
#undef private
#undef system

namespace {

struct StateKey {
    uint64_t boxes;
    uint8_t player;
    bool operator==(const StateKey& o) const noexcept {
        return boxes == o.boxes && player == o.player;
    }
};

struct StateKeyHash {
    size_t operator()(const StateKey& k) const noexcept {
        uint64_t x = k.boxes ^ (static_cast<uint64_t>(k.player) * 0x9e3779b97f4a7c15ULL);
        x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ULL;
        x = (x ^ (x >> 27)) * 0x94d049bb133111ebULL;
        return static_cast<size_t>(x ^ (x >> 31));
    }
};

Board boardFromUpstreamDefault() {
    return Board{tileLayer, objectLayer};
}

Board parseBoard(const std::vector<std::string>& lines) {
    Board b{};
    b.d_tiles.fill(Tile::None);
    b.d_objects.fill(Obj::None);
    for (size_t y = 0; y < boardHeight && y < lines.size(); ++y) {
        const auto& ln = lines[y];
        for (size_t x = 0; x < boardWidth && x < ln.size(); ++x) {
            const Index idx = toIndex({x, y});
            const char c = ln[x];
            switch (c) {
                case '#': b.d_tiles[idx] = Tile::Wall; break;
                case '.': b.d_tiles[idx] = Tile::Goal; break;
                case '$': b.d_objects[idx] = Obj::Box; break;
                case '@': b.d_objects[idx] = Obj::Player; break;
                case '*': b.d_tiles[idx] = Tile::Goal; b.d_objects[idx] = Obj::Box; break;
                case '+': b.d_tiles[idx] = Tile::Goal; b.d_objects[idx] = Obj::Player; break;
                default: break;
            }
        }
    }
    return b;
}

std::string serializeBoard(const Board& b) {
    std::string out;
    out.reserve(boardWidth * boardHeight + boardHeight);
    for (size_t y = 0; y < boardHeight; ++y) {
        for (size_t x = 0; x < boardWidth; ++x) {
            const Index i = toIndex({x, y});
            if (b.d_tiles[i] == Tile::Wall) out.push_back('#');
            else if (b.d_objects[i] == Obj::Player) out.push_back(b.d_tiles[i] == Tile::Goal ? '+' : '@');
            else if (b.d_objects[i] == Obj::Box) out.push_back(b.d_tiles[i] == Tile::Goal ? '*' : '$');
            else if (b.d_tiles[i] == Tile::Goal) out.push_back('.');
            else out.push_back(' ');
        }
        if (y + 1 < boardHeight) out.push_back('\n');
    }
    return out;
}

std::string jsonEscape(const std::string& s) {
    std::string o;
    o.reserve(s.size() + 8);
    for (char c : s) {
        if (c == '\\') o += "\\\\";
        else if (c == '"') o += "\\\"";
        else if (c == '\n') o += "\\n";
        else o.push_back(c);
    }
    return o;
}

std::vector<std::string> readLinesStdin() {
    std::vector<std::string> lines;
    std::string ln;
    while (lines.size() < boardHeight && std::getline(std::cin, ln)) {
        if (!ln.empty() && ln.back() == '\r') ln.pop_back();
        lines.push_back(ln);
    }
    return lines;
}

Vec2D dirOffset(char c) {
    switch (c) {
        case 'u': case 'U': return {0, static_cast<Coord>(-1)};
        case 'd': case 'D': return {0, 1};
        case 'l': case 'L': return {static_cast<Coord>(-1), 0};
        case 'r': case 'R': return {1, 0};
        default: return {0, 0};
    }
}

char dirLower(int d) {
    constexpr char k[4] = {'u', 'd', 'l', 'r'};
    return k[d];
}

char dirUpper(int d) {
    constexpr char k[4] = {'U', 'D', 'L', 'R'};
    return k[d];
}

// Replay actions strictly through upstream Game::movePlayer
void cmdVerify(const Board& initBoard, const std::string& actions) {
    Game g{initBoard};
    size_t totalBoxes = 0;
    for (size_t i = 0; i < boardWidth * boardHeight; ++i) {
        if (initBoard.d_objects[i] == Obj::Box) ++totalBoxes;
    }

    size_t moves = 0;
    size_t pushes = 0;
    size_t invalid = 0;
    std::string canon;
    canon.reserve(actions.size());

    for (char ch : actions) {
        if (ch == ' ' || ch == '\n' || ch == '\r' || ch == ',') continue;
        const Vec2D off = dirOffset(ch);
        if (std::get<0>(off) == 0 && std::get<1>(off) == 0) {
            ++invalid;
            continue;
        }
        const auto [px, py] = toVec2D(g.d_playerIndex);
        const auto [ox, oy] = off;
        const Index target = toIndex({px + ox, py + oy});
        const bool wasBox = (g.d_board.d_objects[target] == Obj::Box);
        const bool ok = g.movePlayer(off);
        if (!ok) {
            ++invalid;
            continue;
        }
        ++moves;
        char lc = (ch >= 'A' && ch <= 'Z') ? static_cast<char>(ch - 'A' + 'a') : ch;
        if (wasBox) {
            ++pushes;
            canon.push_back(static_cast<char>(lc - 'a' + 'A'));
        } else {
            canon.push_back(lc);
        }
    }

    size_t boxesOnGoal = 0;
    for (size_t i = 0; i < boardWidth * boardHeight; ++i) {
        if (g.d_board.d_objects[i] == Obj::Box && g.d_board.d_tiles[i] == Tile::Goal) {
            ++boxesOnGoal;
        }
    }
    const bool solved = (boxesOnGoal == totalBoxes && g.d_goalsLeft == 0);

    std::cout << "{"
              << "\"solved\":" << (solved ? "true" : "false") << ","
              << "\"moves\":" << moves << ","
              << "\"pushes\":" << pushes << ","
              << "\"invalid_moves\":" << invalid << ","
              << "\"boxes_on_goal\":" << boxesOnGoal << ","
              << "\"total_boxes\":" << totalBoxes << ","
              << "\"goals_left\":" << g.d_goalsLeft << ","
              << "\"canonical_actions\":\"" << canon << "\","
              << "\"final_board\":\"" << jsonEscape(serializeBoard(g.d_board)) << "\""
              << "}\n";
}

struct FastMap {
    uint64_t walls = 0;
    uint64_t goals = 0;
    uint64_t dead = 0;
    std::vector<int> goalCells;

    static FastMap fromBoard(const Board& b) {
        FastMap m;
        for (size_t y = 0; y < boardHeight; ++y) {
            for (size_t x = 0; x < boardWidth; ++x) {
                const Index i = toIndex({x, y});
                const uint64_t bit = 1ULL << i;
                if (b.d_tiles[i] == Tile::Wall) m.walls |= bit;
                if (b.d_tiles[i] == Tile::Goal) {
                    m.goals |= bit;
                    m.goalCells.push_back(static_cast<int>(i));
                }
            }
        }
        auto isWall = [&](int x, int y) {
            if (x < 0 || y < 0 || x >= (int)boardWidth || y >= (int)boardHeight) return true;
            return ((m.walls >> (y * boardWidth + x)) & 1ULL) != 0ULL;
        };
        for (int y = 0; y < (int)boardHeight; ++y) {
            for (int x = 0; x < (int)boardWidth; ++x) {
                int i = y * boardWidth + x;
                uint64_t bit = 1ULL << i;
                if ((m.walls & bit) || (m.goals & bit)) continue;
                bool up = isWall(x, y - 1), dn = isWall(x, y + 1);
                bool lt = isWall(x - 1, y), rt = isWall(x + 1, y);
                if ((up || dn) && (lt || rt)) m.dead |= bit;
            }
        }
        return m;
    }

    int heuristic(uint64_t boxes) const {
        int h = 0;
        uint64_t rem = boxes;
        while (rem) {
            int i = __builtin_ctzll(rem);
            rem &= rem - 1;
            if ((goals >> i) & 1ULL) continue;
            int bx = i % boardWidth, by = i / boardWidth;
            int best = 999;
            for (int g : goalCells) {
                int gx = g % boardWidth, gy = g / boardWidth;
                int d = std::abs(bx - gx) + std::abs(by - gy);
                if (d < best) best = d;
            }
            h += best;
        }
        return h;
    }
};

struct PQNode {
    int f;
    int g;
    int pushes;
    uint32_t id;
    bool operator>(const PQNode& o) const noexcept {
        if (f != o.f) return f > o.f;
        if (pushes != o.pushes) return pushes > o.pushes;
        return g > o.g;
    }
};

void cmdSolve(const Board& initBoard, const std::string& mode, size_t maxNodes) {
    auto t0 = std::chrono::steady_clock::now();
    FastMap fm = FastMap::fromBoard(initBoard);

    StateKey start{0, static_cast<uint8_t>(initBoard.findPlayer())};
    for (size_t i = 0; i < boardWidth * boardHeight; ++i) {
        if (initBoard.d_objects[i] == Obj::Box) start.boxes |= (1ULL << i);
    }

    if (start.boxes == fm.goals) {
        std::cout << "{\"solved\":true,\"actions\":\"\",\"moves\":0,\"pushes\":0,\"expanded\":0,\"solve_ms\":0.0}\n";
        return;
    }

    const bool useGreedy = (mode == "greedy");
    const bool useBFS = (mode == "bfs");
    const int dx[4] = {0, 0, -1, 1};
    const int dy[4] = {-1, 1, 0, 0};

    struct Rec {
        StateKey key;
        uint32_t parent;
        char act;
        int g;
        int pushes;
    };

    std::vector<Rec> recs;
    recs.reserve(std::min<size_t>(maxNodes, 200000));
    recs.push_back({start, UINT32_MAX, 0, 0, 0});

    std::unordered_map<StateKey, int, StateKeyHash> bestG;
    bestG.reserve(std::min<size_t>(maxNodes, 200000));
    bestG[start] = 0;

    std::priority_queue<PQNode, std::vector<PQNode>, std::greater<PQNode>> pq;
    std::queue<uint32_t> q;

    int h0 = fm.heuristic(start.boxes);
    if (useBFS) {
        q.push(0);
    } else if (useGreedy) {
        pq.push({h0 * 12, 0, 0, 0});
    } else {
        pq.push({h0, 0, 0, 0});
    }

    size_t expanded = 0;
    uint32_t goalId = UINT32_MAX;

    while ((useBFS ? !q.empty() : !pq.empty()) && expanded < maxNodes) {
        uint32_t curId;
        if (useBFS) {
            curId = q.front();
            q.pop();
        } else {
            PQNode top = pq.top();
            pq.pop();
            curId = top.id;
            auto it = bestG.find(recs[curId].key);
            if (it != bestG.end() && recs[curId].g > it->second) continue;
        }
        ++expanded;

        const StateKey ck = recs[curId].key;
        const int cg = recs[curId].g;
        const int cp = recs[curId].pushes;

        if (ck.boxes == fm.goals) {
            goalId = curId;
            break;
        }

        const int px = ck.player % boardWidth;
        const int py = ck.player / boardWidth;

        for (int d = 0; d < 4; ++d) {
            int nx = px + dx[d];
            int ny = py + dy[d];
            if (nx < 0 || ny < 0 || nx >= (int)boardWidth || ny >= (int)boardHeight) continue;
            int ni = ny * boardWidth + nx;
            uint64_t nbit = 1ULL << ni;
            if (fm.walls & nbit) continue;

            uint64_t nb = ck.boxes;
            bool isPush = false;
            if (ck.boxes & nbit) {
                int bx = nx + dx[d];
                int by = ny + dy[d];
                if (bx < 0 || by < 0 || bx >= (int)boardWidth || by >= (int)boardHeight) continue;
                int bi = by * boardWidth + bx;
                uint64_t bbit = 1ULL << bi;
                if ((fm.walls & bbit) || (ck.boxes & bbit)) continue;
                if (fm.dead & bbit) continue;
                nb = (ck.boxes ^ nbit) | bbit;
                isPush = true;
            }

            StateKey nk{nb, static_cast<uint8_t>(ni)};
            int ng = cg + 1;
            int np = cp + (isPush ? 1 : 0);

            auto it = bestG.find(nk);
            if (it != bestG.end() && it->second <= ng) continue;
            bestG[nk] = ng;

            uint32_t nid = static_cast<uint32_t>(recs.size());
            char act = isPush ? dirUpper(d) : dirLower(d);
            recs.push_back({nk, curId, act, ng, np});

            if (useBFS) {
                q.push(nid);
            } else if (useGreedy) {
                int h = fm.heuristic(nb);
                pq.push({ng + h * 12, ng, np, nid});
            } else {
                int h = fm.heuristic(nb);
                pq.push({ng + h, ng, np, nid});
            }
        }
    }

    auto t1 = std::chrono::steady_clock::now();
    double ms = std::chrono::duration<double, std::milli>(t1 - t0).count();

    if (goalId == UINT32_MAX) {
        std::cout << "{\"solved\":false,\"actions\":\"\",\"moves\":0,\"pushes\":0,\"expanded\":"
                  << expanded << ",\"solve_ms\":" << std::fixed << std::setprecision(2) << ms << "}\n";
        return;
    }

    std::string path;
    int pushes = recs[goalId].pushes;
    int moves = recs[goalId].g;
    for (uint32_t id = goalId; recs[id].parent != UINT32_MAX; id = recs[id].parent) {
        path.push_back(recs[id].act);
    }
    std::reverse(path.begin(), path.end());

    std::cout << "{\"solved\":true,\"actions\":\"" << path << "\",\"moves\":" << moves
              << ",\"pushes\":" << pushes << ",\"expanded\":" << expanded
              << ",\"solve_ms\":" << std::fixed << std::setprecision(2) << ms << "}\n";
}

} // namespace

int main(int argc, char** argv) {
    if (argc < 2) {
        std::cerr << "Usage: harness <dump-default|verify <actions>|solve-astar [max]|solve-bfs [max]|solve-greedy [max]>\n";
        return 2;
    }
    std::string cmd = argv[1];
    if (cmd == "dump-default") {
        std::cout << serializeBoard(boardFromUpstreamDefault()) << "\n";
        return 0;
    }
    Board b = parseBoard(readLinesStdin());
    if (cmd == "verify") {
        std::string actions = (argc >= 3) ? argv[2] : "";
        cmdVerify(b, actions);
        return 0;
    }
    size_t maxNodes = (argc >= 3) ? static_cast<size_t>(std::stoull(argv[2])) : 5000000ULL;
    if (cmd == "solve-astar") {
        cmdSolve(b, "astar", maxNodes);
        return 0;
    }
    if (cmd == "solve-bfs") {
        cmdSolve(b, "bfs", maxNodes);
        return 0;
    }
    if (cmd == "solve-greedy") {
        cmdSolve(b, "greedy", maxNodes);
        return 0;
    }
    std::cerr << "Unknown command: " << cmd << "\n";
    return 2;
}
