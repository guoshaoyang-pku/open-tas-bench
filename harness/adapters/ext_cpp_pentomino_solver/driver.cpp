// open-tas-bench adapter driver for mlepage/pentomino-solver (MIT, commit 9780fa05c565)
// Reuses the verbatim upstream piece encoding tables (upstream_pieces.h).
// Compiles cleanly with: g++ -std=c++11 -O2 -Wall -Wextra driver.cpp -o pentomino_driver

#include "upstream_pieces.h"

#include <algorithm>
#include <chrono>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <string>
#include <vector>

struct Placement {
    int piece_id;   // 1..12
    int orient;     // 0..orientMax[piece_id]-1
    int row;        // top-left anchor row
    int col;        // top-left anchor col
    uint64_t mask;  // 64-bit occupancy mask over (r * W + c)
};

struct LevelSpec {
    std::string id;
    std::string tier;
    std::string description;
    int height;
    int width;
    uint64_t hole_mask;
    int symmetry_group; // 0=none, 1=diag/quarter, 2=rect 180/flip
};

static inline uint64_t bit_at(int r, int c, int W) {
    return uint64_t(1) << (r * W + c);
}

static std::vector<LevelSpec> make_levels() {
    std::vector<LevelSpec> out;

    {
        uint64_t h = bit_at(3, 3, 8) | bit_at(3, 4, 8) | bit_at(4, 3, 8) | bit_at(4, 4, 8);
        out.push_back({"8x8_center_hole", "tier1_classic_8x8",
                       "8x8 checkerboard with center 2x2 hole at (3,3)-(4,4) (Dana Scott 1958)", 8, 8, h, 1});
    }
    {
        uint64_t h = bit_at(0, 0, 8) | bit_at(0, 1, 8) | bit_at(1, 0, 8) | bit_at(1, 1, 8);
        out.push_back({"8x8_corner_hole", "tier2_hole_8x8",
                       "8x8 checkerboard with corner 2x2 hole at (0,0)-(1,1)", 8, 8, h, 0});
    }
    {
        uint64_t h = bit_at(2, 2, 8) | bit_at(2, 3, 8) | bit_at(3, 2, 8) | bit_at(3, 3, 8);
        out.push_back({"8x8_offset_hole", "tier2_hole_8x8",
                       "8x8 checkerboard with offset 2x2 hole at (2,2)-(3,3)", 8, 8, h, 0});
    }
    {
        uint64_t h = bit_at(0, 0, 8) | bit_at(0, 7, 8) | bit_at(7, 0, 8) | bit_at(7, 7, 8);
        out.push_back({"8x8_four_corner_holes", "tier3_sym_holes_8x8",
                       "8x8 checkerboard with 1x1 holes at all four corners", 8, 8, h, 1});
    }
    {
        uint64_t h = bit_at(2, 2, 8) | bit_at(2, 5, 8) | bit_at(5, 2, 8) | bit_at(5, 5, 8);
        out.push_back({"8x8_checker_holes", "tier3_sym_holes_8x8",
                       "8x8 checkerboard with four symmetric interior holes at (2,2),(2,5),(5,2),(5,5)", 8, 8, h, 1});
    }
    {
        out.push_back({"6x10_rect", "tier4_rect",
                       "Standard 6x10 pentomino rectangle (2,339 unique solutions)", 6, 10, 0, 2});
    }
    {
        out.push_back({"5x12_rect", "tier4_rect",
                       "Standard 5x12 pentomino rectangle (1,010 unique solutions)", 5, 12, 0, 2});
    }
    {
        out.push_back({"4x15_rect", "tier4_rect",
                       "Standard 4x15 pentomino rectangle (368 unique solutions)", 4, 15, 0, 2});
    }
    return out;
}

static bool build_piece_placement(int pid, int orient, int row, int col, int H, int W,
                                  uint64_t hole_mask, Placement &out) {
    int pmax = pieceMax[pid];
    int idx = pieceIdx[pid] + orient;
    uint64_t mask = 0;
    int cells = 0;
    for (int r = 0; r < pmax; ++r) {
        for (int c = 0; c < pmax; ++c) {
            if (piece[idx][r][c] != -1) {
                int br = row + r;
                int bc = col + c;
                if (br < 0 || br >= H || bc < 0 || bc >= W) return false;
                uint64_t b = bit_at(br, bc, W);
                if (hole_mask & b) return false;
                mask |= b;
                ++cells;
            }
        }
    }
    if (cells != 5) return false;
    out = {pid, orient, row, col, mask};
    return true;
}

static std::vector<Placement> generate_all_placements(const LevelSpec &lvl, bool symmetry_break) {
    std::vector<Placement> all;
    int H = lvl.height, W = lvl.width;
    for (int pid = 1; pid <= 12; ++pid) {
        for (int orient = 0; orient < orientMax[pid]; ++orient) {
            for (int r = 0; r < H; ++r) {
                for (int c = 0; c < W; ++c) {
                    Placement pl;
                    if (!build_piece_placement(pid, orient, r, c, H, W, lvl.hole_mask, pl)) continue;
                    // Symmetry breaking on piece 1 (X pentomino, centered cross)
                    if (symmetry_break && pid == 1) {
                        int cr = r + 1, cc = c + 1; // center of X
                        if (lvl.symmetry_group == 1) {
                            // 8-fold square symmetry: restrict center to upper-left octant
                            if (cr > (H - 1) / 2 || cc > (W - 1) / 2 || cc > cr) continue;
                        } else if (lvl.symmetry_group == 2) {
                            // 4-fold rectangle symmetry: restrict center to upper-left quadrant
                            if (cr > (H - 1) / 2 || cc > (W - 1) / 2) continue;
                        }
                    }
                    all.push_back(pl);
                }
            }
        }
    }
    return all;
}

// Flood-fill mod-5 connected-component pruning (mirrors upstream mark()/prune())
static bool has_bad_component(uint64_t occ, int H, int W) {
    uint64_t visited = occ;
    uint64_t full = (H * W == 64) ? ~uint64_t(0) : ((uint64_t(1) << (H * W)) - 1);
    int stack[64];
    while (visited != full) {
        uint64_t rem = (~visited) & full;
        int start = __builtin_ctzll(rem);
        int top = 0;
        stack[top++] = start;
        visited |= (uint64_t(1) << start);
        int count = 0;
        while (top > 0) {
            int cur = stack[--top];
            ++count;
            int r = cur / W, c = cur % W;
            if (r > 0) {
                int nxt = cur - W;
                uint64_t nb = uint64_t(1) << nxt;
                if (!(visited & nb)) { visited |= nb; stack[top++] = nxt; }
            }
            if (r + 1 < H) {
                int nxt = cur + W;
                uint64_t nb = uint64_t(1) << nxt;
                if (!(visited & nb)) { visited |= nb; stack[top++] = nxt; }
            }
            if (c > 0) {
                int nxt = cur - 1;
                uint64_t nb = uint64_t(1) << nxt;
                if (!(visited & nb)) { visited |= nb; stack[top++] = nxt; }
            }
            if (c + 1 < W) {
                int nxt = cur + 1;
                uint64_t nb = uint64_t(1) << nxt;
                if (!(visited & nb)) { visited |= nb; stack[top++] = nxt; }
            }
        }
        if (count % 5 != 0) return true;
    }
    return false;
}

struct SolverResult {
    bool solved = false;
    bool budget_exceeded = false;
    uint64_t nodes_expanded = 0;
    uint64_t pruned_mod5 = 0;
    uint64_t backtracks = 0;
    int best_pieces = 0;
    std::vector<Placement> best_placements;
};

// Baseline: bounded naive piece-order backtracking (NO mod-5 pruning, NO MRV)
struct BaselineSolver {
    const LevelSpec &lvl;
    std::vector<std::vector<Placement>> by_piece;
    uint64_t budget;
    SolverResult res;
    std::vector<Placement> cur;

    BaselineSolver(const LevelSpec &l, const std::vector<Placement> &all, uint64_t b)
        : lvl(l), by_piece(13), budget(b) {
        for (const auto &pl : all) {
            by_piece[pl.piece_id].push_back(pl);
        }
    }

    bool dfs(int pid, uint64_t occ) {
        if (pid > 12) {
            res.solved = true;
            res.best_pieces = 12;
            res.best_placements = cur;
            return true;
        }
        for (const auto &pl : by_piece[pid]) {
            if (res.nodes_expanded >= budget) {
                res.budget_exceeded = true;
                return false;
            }
            if (occ & pl.mask) continue;
            ++res.nodes_expanded;
            cur.push_back(pl);
            if ((int)cur.size() > res.best_pieces) {
                res.best_pieces = (int)cur.size();
                res.best_placements = cur;
            }
            if (dfs(pid + 1, occ | pl.mask)) return true;
            cur.pop_back();
            if (res.budget_exceeded) return false;
        }
        ++res.backtracks;
        return false;
    }

    void run() {
        dfs(1, lvl.hole_mask);
    }
};

// TAS solver: exact-cover / symmetry-broken MRV solver + upstream mod-5 flood-fill pruning
struct ExactCoverSolver {
    const LevelSpec &lvl;
    std::vector<Placement> all;
    std::vector<std::vector<int>> cell_options;
    uint64_t full_mask;
    uint64_t budget;
    SolverResult res;
    std::vector<Placement> cur;

    ExactCoverSolver(const LevelSpec &l, const std::vector<Placement> &placements, uint64_t b)
        : lvl(l), all(placements), cell_options(l.height * l.width), budget(b) {
        int N = l.height * l.width;
        full_mask = (N == 64) ? ~uint64_t(0) : ((uint64_t(1) << N) - 1);
        for (int i = 0; i < (int)all.size(); ++i) {
            uint64_t m = all[i].mask;
            while (m) {
                int bit = __builtin_ctzll(m);
                cell_options[bit].push_back(i);
                m &= m - 1;
            }
        }
    }

    bool dfs(uint64_t occ, int used_pieces) {
        if (occ == full_mask && used_pieces == ((1 << 13) - 2)) {
            res.solved = true;
            res.best_pieces = 12;
            res.best_placements = cur;
            return true;
        }

        // MRV: pick the empty cell with the fewest valid candidate placements
        uint64_t empty = (~occ) & full_mask;
        int best_cell = -1;
        int best_count = 1000000000;
        uint64_t scan = empty;
        while (scan) {
            int cell = __builtin_ctzll(scan);
            scan &= scan - 1;
            int cnt = 0;
            for (int idx : cell_options[cell]) {
                const auto &pl = all[idx];
                if ((used_pieces & (1 << pl.piece_id)) != 0) continue;
                if ((occ & pl.mask) != 0) continue;
                ++cnt;
                if (cnt >= best_count) break;
            }
            if (cnt == 0) {
                ++res.backtracks;
                return false;
            }
            if (cnt < best_count) {
                best_count = cnt;
                best_cell = cell;
                if (best_count == 1) break;
            }
        }

        for (int idx : cell_options[best_cell]) {
            const auto &pl = all[idx];
            if ((used_pieces & (1 << pl.piece_id)) != 0) continue;
            if ((occ & pl.mask) != 0) continue;
            if (res.nodes_expanded >= budget) {
                res.budget_exceeded = true;
                return false;
            }
            ++res.nodes_expanded;
            uint64_t next_occ = occ | pl.mask;
            if (next_occ != full_mask && has_bad_component(next_occ, lvl.height, lvl.width)) {
                ++res.pruned_mod5;
                continue;
            }
            cur.push_back(pl);
            if ((int)cur.size() > res.best_pieces) {
                res.best_pieces = (int)cur.size();
                res.best_placements = cur;
            }
            if (dfs(next_occ, used_pieces | (1 << pl.piece_id))) return true;
            cur.pop_back();
            if (res.budget_exceeded) return false;
        }
        ++res.backtracks;
        return false;
    }

    void run() {
        dfs(lvl.hole_mask, 0);
    }
};

static std::string render_board(const LevelSpec &lvl, const std::vector<Placement> &placements) {
    static const char kChars[] = ".XIZLFTUVWYNP";
    std::vector<std::string> grid(lvl.height, std::string(lvl.width, '.'));
    for (int r = 0; r < lvl.height; ++r) {
        for (int c = 0; c < lvl.width; ++c) {
            if (lvl.hole_mask & bit_at(r, c, lvl.width)) {
                grid[r][c] = '#';
            }
        }
    }
    for (const auto &pl : placements) {
        char ch = (pl.piece_id >= 1 && pl.piece_id <= 12) ? kChars[pl.piece_id] : '?';
        uint64_t m = pl.mask;
        while (m) {
            int bit = __builtin_ctzll(m);
            m &= m - 1;
            int r = bit / lvl.width;
            int c = bit % lvl.width;
            grid[r][c] = ch;
        }
    }
    std::string out;
    for (int r = 0; r < lvl.height; ++r) {
        if (r) out += "\\n";
        out += grid[r];
    }
    return out;
}

static std::string json_escape(const std::string &s) {
    std::string out;
    for (char ch : s) {
        if (ch == '\\' || ch == '"') { out += '\\'; out += ch; }
        else if (ch == '\n') out += "\\n";
        else out += ch;
    }
    return out;
}

int main(int argc, char *argv[]) {
    std::string level_id;
    std::string mode;
    uint64_t budget = 200000;

    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        if (a == "--level" && i + 1 < argc) level_id = argv[++i];
        else if (a == "--mode" && i + 1 < argc) mode = argv[++i];
        else if (a == "--budget" && i + 1 < argc) budget = std::strtoull(argv[++i], nullptr, 10);
        else if (a == "--list") {
            for (const auto &l : make_levels()) {
                std::cout << l.id << " " << l.height << "x" << l.width << " " << l.tier << "\n";
            }
            return 0;
        }
    }

    auto levels = make_levels();
    const LevelSpec *lvl = nullptr;
    for (const auto &l : levels) {
        if (l.id == level_id) { lvl = &l; break; }
    }
    if (!lvl) {
        std::cerr << "Unknown level: " << level_id << "\n";
        return 2;
    }

    auto t0 = std::chrono::steady_clock::now();
    SolverResult res;
    if (mode == "baseline_naive_backtrack") {
        auto placements = generate_all_placements(*lvl, false);
        BaselineSolver solver(*lvl, placements, budget);
        solver.run();
        res = solver.res;
    } else if (mode == "tas_exact_cover_dlx") {
        auto placements = generate_all_placements(*lvl, true);
        ExactCoverSolver solver(*lvl, placements, budget);
        solver.run();
        res = solver.res;
    } else {
        std::cerr << "Unknown mode: " << mode << "\n";
        return 3;
    }
    auto t1 = std::chrono::steady_clock::now();
    long long elapsed_us = std::chrono::duration_cast<std::chrono::microseconds>(t1 - t0).count();

    // Canonicalize best_placements order by piece_id for stable action trace
    std::vector<Placement> sorted_pl = res.best_placements;
    std::sort(sorted_pl.begin(), sorted_pl.end(), [](const Placement &a, const Placement &b) {
        return a.piece_id < b.piece_id;
    });

    int cells_placed = (int)sorted_pl.size() * 5;
    double pct = (100.0 * cells_placed) / 60.0;

    std::cout << "{\n";
    std::cout << "  \"level_id\": \"" << json_escape(lvl->id) << "\",\n";
    std::cout << "  \"tier\": \"" << json_escape(lvl->tier) << "\",\n";
    std::cout << "  \"description\": \"" << json_escape(lvl->description) << "\",\n";
    std::cout << "  \"height\": " << lvl->height << ",\n";
    std::cout << "  \"width\": " << lvl->width << ",\n";
    std::cout << "  \"hole_mask\": \"" << lvl->hole_mask << "\",\n";
    std::cout << "  \"mode\": \"" << json_escape(mode) << "\",\n";
    std::cout << "  \"budget\": " << budget << ",\n";
    std::cout << "  \"solved\": " << (res.solved ? "true" : "false") << ",\n";
    std::cout << "  \"budget_exceeded\": " << (res.budget_exceeded ? "true" : "false") << ",\n";
    std::cout << "  \"pieces_placed\": " << sorted_pl.size() << ",\n";
    std::cout << "  \"cells_placed\": " << cells_placed << ",\n";
    std::cout << "  \"cells_placed_pct\": " << pct << ",\n";
    std::cout << "  \"nodes_expanded\": " << res.nodes_expanded << ",\n";
    std::cout << "  \"pruned_mod5\": " << res.pruned_mod5 << ",\n";
    std::cout << "  \"backtracks\": " << res.backtracks << ",\n";
    std::cout << "  \"elapsed_us\": " << elapsed_us << ",\n";
    std::cout << "  \"actions\": [";
    for (size_t i = 0; i < sorted_pl.size(); ++i) {
        if (i) std::cout << ", ";
        const auto &pl = sorted_pl[i];
        std::cout << "\"P" << pl.piece_id << ":o" << pl.orient << "@(" << pl.row << "," << pl.col << ")\"";
    }
    std::cout << "],\n";
    std::cout << "  \"board_str\": \"" << render_board(*lvl, sorted_pl) << "\"\n";
    std::cout << "}\n";
    return 0;
}
