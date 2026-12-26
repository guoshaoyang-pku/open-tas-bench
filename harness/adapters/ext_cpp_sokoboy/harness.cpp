#include "StdAfx.h"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <iostream>
#include <queue>
#include <sstream>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

// Expose Sokoban's private state cleanly to the harness without editing upstream headers.
#define private public
#define class struct
#include "Sokoban.h"
#undef class
#undef private
#include "StageQueue.h"

namespace {

static const int DR[4] = {-1, 0, 1, 0};
static const int DC[4] = {0, -1, 0, 1};
static const char DCH[4] = {'U', 'L', 'D', 'R'};

std::wstring utf8_to_wide(const std::string& s) {
    return std::filesystem::path(s).wstring();
}

std::string json_escape(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 8);
    for (char c : s) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default: out += c; break;
        }
    }
    return out;
}

std::string board_to_xsb(const Sokoban& sb, const Stage& st) {
    std::string out;
    for (int r = 0; r < sb.m_dim.nRows; ++r) {
        if (r > 0) out += '\n';
        for (int c = 0; c < sb.m_dim.nCols; ++c) {
            out += sb.GetCode(st, r, c);
        }
    }
    return out;
}

// Deterministic BFS walk from (sr, sc) to (tr, tc) avoiding walls and boxes in `st`.
bool bfs_walk(const Sokoban& sb, const Stage& st, Point from, Point to, std::string& out_moves) {
    if (from.nRow == to.nRow && from.nCol == to.nCol) return true;
    int R = sb.m_dim.nRows;
    int C = sb.m_dim.nCols;
    std::vector<int> prev(R * C, -1);
    std::vector<char> pdir(R * C, 0);
    std::queue<Point> q;
    int start = from.nRow * C + from.nCol;
    int goal = to.nRow * C + to.nCol;
    prev[start] = start;
    q.push(from);
    while (!q.empty()) {
        Point cur = q.front();
        q.pop();
        if (cur.nRow == to.nRow && cur.nCol == to.nCol) break;
        for (int d = 0; d < 4; ++d) {
            int nr = cur.nRow + DR[d];
            int nc = cur.nCol + DC[d];
            if (nr < 0 || nr >= R || nc < 0 || nc >= C) continue;
            int idx = nr * C + nc;
            if (prev[idx] != -1) continue;
            if (sb.NotSpace(st, nr, nc)) continue;
            prev[idx] = cur.nRow * C + cur.nCol;
            pdir[idx] = DCH[d];
            q.push(Point{(uint8_t)nr, (uint8_t)nc});
        }
    }
    if (prev[goal] == -1) return false;
    std::string rev;
    int cur = goal;
    while (cur != start) {
        rev.push_back(pdir[cur]);
        cur = prev[cur];
    }
    std::reverse(rev.begin(), rev.end());
    out_moves += rev;
    return true;
}

// Expand a sequence of Stage push states into exact single-step U/L/D/R moves.
bool expand_stages_to_actions(
    const Sokoban& sb,
    const std::vector<Stage>& path,
    std::string& actions,
    int& push_count,
    Stage& final_stage_out,
    std::string& err_msg
) {
    actions.clear();
    push_count = 0;
    if (path.empty()) {
        err_msg = "empty_path";
        return false;
    }
    Stage sim = path.front();
    for (size_t i = 1; i < path.size(); ++i) {
        const Stage& next = path[i];
        int64_t diff = sim.llBoxPos ^ next.llBoxPos;
        int64_t removed_mask = diff & sim.llBoxPos;
        int64_t added_mask = diff & next.llBoxPos;

        if (diff == 0) {
            if (!bfs_walk(sb, sim, sim.ptR, next.ptR, actions)) {
                err_msg = "walk_failed_no_box_diff";
                return false;
            }
            sim.ptR = next.ptR;
            continue;
        }

        std::vector<Point> rem_pts, add_pts;
        sb.Pos2Points(removed_mask, rem_pts);
        sb.Pos2Points(added_mask, add_pts);
        if (rem_pts.size() != 1 || add_pts.size() != 1) {
            std::ostringstream oss;
            oss << "multi_box_transition_step_" << i << "_rem" << rem_pts.size() << "_add" << add_pts.size();
            err_msg = oss.str();
            return false;
        }
        Point p_old = rem_pts[0];
        Point p_new = add_pts[0];
        int dr = (int)p_new.nRow - (int)p_old.nRow;
        int dc = (int)p_new.nCol - (int)p_old.nCol;
        if ((dr != 0 && dc != 0) || (dr == 0 && dc == 0)) {
            err_msg = "non_collinear_box_move";
            return false;
        }
        int step_r = (dr == 0) ? 0 : (dr > 0 ? 1 : -1);
        int step_c = (dc == 0) ? 0 : (dc > 0 ? 1 : -1);
        int dist = std::abs(dr) + std::abs(dc);
        char dir_ch = (step_r == -1) ? 'U' : (step_r == 1) ? 'D' : (step_c == -1) ? 'L' : 'R';

        Point stand{(uint8_t)((int)p_old.nRow - step_r), (uint8_t)((int)p_old.nCol - step_c)};
        if (sb.NotSpace(sim, stand.nRow, stand.nCol)) {
            err_msg = "stand_cell_blocked";
            return false;
        }
        if (!bfs_walk(sb, sim, sim.ptR, stand, actions)) {
            err_msg = "walk_to_stand_failed";
            return false;
        }
        sim.ptR = stand;

        // Execute `dist` pushes one step at a time and verify every step is legal.
        for (int s = 0; s < dist; ++s) {
            int nr = (int)sim.ptR.nRow + step_r;
            int nc = (int)sim.ptR.nCol + step_c;
            int br = nr + step_r;
            int bc = nc + step_c;
            if (!sb.HasBox(sim, nr, nc) || sb.NotSpace(sim, br, bc)) {
                err_msg = "illegal_push_step";
                return false;
            }
            sb.SetBox(nr, nc, false, sim);
            sb.SetBox(br, bc, true, sim);
            sim.ptR = Point{(uint8_t)nr, (uint8_t)nc};
            actions.push_back(dir_ch);
            push_count++;
        }
    }
    final_stage_out = sim;
    return true;
}

// Wrapper around upstream SQPQueue adding a clean deterministic node-expansion cap.
class CappedPQueue : public IStageQueue {
    SQPQueue m_inner;
    uint32_t m_cap;
public:
    uint32_t popped{0};
    uint32_t pushed{0};
    bool hit_cap{false};

    CappedPQueue(const Sokoban& sb, uint32_t cap) : m_inner(sb), m_cap(cap) {}
    bool IsEmpty() const override {
        if (m_cap > 0 && popped >= m_cap) {
            const_cast<CappedPQueue*>(this)->hit_cap = true;
            return true;
        }
        return m_inner.IsEmpty();
    }
    uint32_t Size() const override { return m_inner.Size(); }
    bool HasStage(const Stage& st) const override { return m_inner.HasStage(st); }
    void Clear() override { m_inner.Clear(); popped = 0; pushed = 0; hit_cap = false; }
    const Stage& Top() const override { return m_inner.Top(); }
    Stage Pop() override {
        ++popped;
        return m_inner.Pop();
    }
    void Push(const Stage& st) override {
        ++pushed;
        m_inner.Push(st);
    }
    const Stage* Parent(const Stage& st) const override { return m_inner.Parent(st); }
};

int manhattan_sum_heuristic(const Sokoban& sb, const Stage& st) {
    std::vector<Point> boxes;
    sb.Pos2Points(st.llBoxPos, boxes);
    int total = 0;
    for (const Point& b : boxes) {
        int best = 1000000;
        for (const Storage& g : sb.m_vStg) {
            int d = std::abs((int)b.nRow - (int)g.pt.nRow) + std::abs((int)b.nCol - (int)g.pt.nCol);
            if (d < best) best = d;
        }
        total += best;
    }
    return total;
}

// Canonical key for greedy baseline: (boxes bitmask, min reachable player cell bitpos).
struct GreedyKey {
    int64_t boxes;
    int min_r;
    int min_c;
    bool operator==(const GreedyKey& o) const {
        return boxes == o.boxes && min_r == o.min_r && min_c == o.min_c;
    }
};
struct GreedyKeyHash {
    size_t operator()(const GreedyKey& k) const {
        size_t h = std::hash<int64_t>{}(k.boxes);
        h ^= (std::hash<int>{}(k.min_r * 31 + k.min_c) + 0x9e3779b9 + (h << 6) + (h >> 2));
        return h;
    }
};

GreedyKey make_greedy_key(const Sokoban& sb, const Stage& st, const std::vector<Point>& reach) {
    int mr = 255, mc = 255;
    for (const Point& p : reach) {
        if (p.nRow < mr || (p.nRow == mr && p.nCol < mc)) {
            mr = p.nRow;
            mc = p.nCol;
        }
    }
    return GreedyKey{st.llBoxPos, mr, mc};
}

struct GreedyNode {
    int h;
    int depth;
    uint32_t seq;
    uint32_t closed_idx;
    bool operator>(const GreedyNode& o) const {
        if (h != o.h) return h > o.h;
        if (depth != o.depth) return depth > o.depth;
        return seq > o.seq;
    }
};

bool run_baseline_greedy(
    const Sokoban& sb,
    uint32_t node_cap,
    std::vector<Stage>& out_path,
    uint32_t& expanded,
    std::string& term_reason
) {
    out_path.clear();
    expanded = 0;

    std::vector<Stage> closed;
    std::vector<int> parent_idx;
    std::unordered_set<GreedyKey, GreedyKeyHash> visited;
    std::priority_queue<GreedyNode, std::vector<GreedyNode>, std::greater<GreedyNode>> pq;

    Stage init = sb.InitStage();
    std::vector<Point> reach;
    sb.GetReachableCells(init, reach);
    visited.insert(make_greedy_key(sb, init, reach));
    closed.push_back(init);
    parent_idx.push_back(-1);
    uint32_t seq = 0;
    pq.push(GreedyNode{manhattan_sum_heuristic(sb, init), 0, seq++, 0});

    while (!pq.empty()) {
        if (node_cap > 0 && expanded >= node_cap) {
            term_reason = "node_cap_exceeded";
            return false;
        }
        GreedyNode cur_node = pq.top();
        pq.pop();
        ++expanded;

        Stage cur = closed[cur_node.closed_idx];
        if (cur.llBoxPos == sb.FinalBoxPos()) {
            int idx = (int)cur_node.closed_idx;
            while (idx != -1) {
                out_path.push_back(closed[idx]);
                idx = parent_idx[idx];
            }
            std::reverse(out_path.begin(), out_path.end());
            term_reason = "solved";
            return true;
        }

        std::vector<Point> cur_reach;
        sb.GetReachableCells(cur, cur_reach);
        // Sort deterministically by (row, col).
        std::sort(cur_reach.begin(), cur_reach.end(), [](const Point& a, const Point& b) {
            return (a.nRow != b.nRow) ? (a.nRow < b.nRow) : (a.nCol < b.nCol);
        });

        for (const Point& rp : cur_reach) {
            Stage probe = cur;
            probe.ptR = rp;
            for (int d = 0; d < 4; ++d) {
                bool can_push = false;
                Stage nxt;
                if (d == 0 && sb.CanPushUp(probe)) { can_push = true; nxt = sb.PushUp(probe); }
                else if (d == 1 && sb.CanPushLeft(probe)) { can_push = true; nxt = sb.PushLeft(probe); }
                else if (d == 2 && sb.CanPushDown(probe)) { can_push = true; nxt = sb.PushDown(probe); }
                else if (d == 3 && sb.CanPushRight(probe)) { can_push = true; nxt = sb.PushRight(probe); }
                if (!can_push) continue;

                std::vector<Point> nxt_reach;
                sb.GetReachableCells(nxt, nxt_reach);
                GreedyKey key = make_greedy_key(sb, nxt, nxt_reach);
                if (visited.count(key)) continue;
                visited.insert(key);

                uint32_t new_idx = (uint32_t)closed.size();
                closed.push_back(nxt);
                parent_idx.push_back((int)cur_node.closed_idx);
                pq.push(GreedyNode{manhattan_sum_heuristic(sb, nxt), cur_node.depth + 1, seq++, new_idx});
            }
        }
    }
    term_reason = "exhausted";
    return false;
}

} // namespace

int main(int argc, char** argv) {
    std::string puzzle_path;
    std::string solver = "astar";
    uint32_t node_cap = 50000;
    uint16_t rsm_depth = 1;

    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        if (a == "--puzzle" && i + 1 < argc) puzzle_path = argv[++i];
        else if (a == "--solver" && i + 1 < argc) solver = argv[++i];
        else if (a == "--node-cap" && i + 1 < argc) node_cap = (uint32_t)std::stoul(argv[++i]);
        else if (a == "--rsm-depth" && i + 1 < argc) rsm_depth = (uint16_t)std::stoul(argv[++i]);
        else {
            std::cerr << "Unknown arg: " << a << "\n";
            return 2;
        }
    }
    if (puzzle_path.empty()) {
        std::cerr << "Usage: --puzzle <file.xsb> [--solver astar|baseline_greedy] [--node-cap N] [--rsm-depth D]\n";
        return 2;
    }

    // Redirect std::cout & std::wcout to suppress noisy upstream init logs during JSON output.
    std::ostringstream null_out;
    std::wostringstream wnull_out;
    std::streambuf* orig_cout = std::cout.rdbuf(null_out.rdbuf());
    std::wstreambuf* orig_wcout = std::wcout.rdbuf(wnull_out.rdbuf());

    Sokoban sb;
    sb.m_Cfg.nRpt_SQInc = 0;
    sb.m_Cfg.nRpt_Sol = 0;
    sb.m_Cfg.nRSM_Depth = rsm_depth;
    sb.m_Cfg.nRSM_GBRelax = 1;
    sb.m_Cfg.wsSearch = (solver == "astar") ? L"AStar" : L"BFS";

    std::wstring wpath = utf8_to_wide(puzzle_path);
    auto t0 = std::chrono::steady_clock::now();
    bool init_ok = sb.Initialize(wpath.c_str());

    if (!init_ok) {
        std::cout.rdbuf(orig_cout);
        std::wcout.rdbuf(orig_wcout);
        std::cout << "{\"solved\":false,\"termination_reason\":\"init_failed\",\"error\":\"Sokoban::Initialize failed\"}\n";
        return 1;
    }

    bool solved = false;
    std::string term_reason = "unsolved";
    uint32_t expanded = 0;
    std::vector<Stage> stage_path;

    if (solver == "astar") {
        Stage cur = sb.InitStage();
        CappedPQueue pq(sb, node_cap);
        solved = sb.Search(&pq, cur);
        expanded = pq.popped;
        if (solved) {
            term_reason = "solved";
            const Stage* p = &cur;
            while (p) {
                stage_path.push_back(*p);
                p = sb.m_pClosedStgs->Parent(*p);
            }
            std::reverse(stage_path.begin(), stage_path.end());
        } else {
            term_reason = pq.hit_cap ? "node_cap_exceeded" : "exhausted";
        }
    } else if (solver == "baseline_greedy") {
        solved = run_baseline_greedy(sb, node_cap, stage_path, expanded, term_reason);
    } else {
        std::cout.rdbuf(orig_cout);
        std::wcout.rdbuf(orig_wcout);
        std::cerr << "Unknown solver: " << solver << "\n";
        return 2;
    }

    auto t1 = std::chrono::steady_clock::now();
    double solve_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();

    std::string actions_str;
    int push_count = 0;
    Stage final_stage = sb.InitStage();
    bool actions_ok = false;
    std::string expand_err;

    if (solved) {
        actions_ok = expand_stages_to_actions(sb, stage_path, actions_str, push_count, final_stage, expand_err);
        if (!actions_ok) {
            solved = false;
            term_reason = "path_expand_failed:" + expand_err;
            actions_str.clear();
            push_count = 0;
            final_stage = sb.InitStage();
        } else if (final_stage.llBoxPos != sb.FinalBoxPos()) {
            solved = false;
            term_reason = "final_box_mismatch";
            actions_str.clear();
            push_count = 0;
            final_stage = sb.InitStage();
        }
    }

    std::string init_board = board_to_xsb(sb, sb.InitStage());
    std::string final_board = board_to_xsb(sb, final_stage);

    std::cout.rdbuf(orig_cout);
    std::wcout.rdbuf(orig_wcout);

    std::cout << "{";
    std::cout << "\"solved\":" << (solved ? "true" : "false") << ",";
    std::cout << "\"termination_reason\":\"" << json_escape(term_reason) << "\",";
    std::cout << "\"solver\":\"" << json_escape(solver) << "\",";
    std::cout << "\"pushes\":" << push_count << ",";
    std::cout << "\"moves\":" << actions_str.size() << ",";
    std::cout << "\"expanded_nodes\":" << expanded << ",";
    std::cout << "\"solve_ms\":" << solve_ms << ",";
    std::cout << "\"width\":" << (int)sb.m_dim.nCols << ",";
    std::cout << "\"height\":" << (int)sb.m_dim.nRows << ",";
    std::cout << "\"boxes\":" << (int)sb.m_nBoxes << ",";
    std::cout << "\"free_cells\":" << (int)sb.m_nSpaces << ",";
    std::cout << "\"stages_in_path\":" << stage_path.size() << ",";
    std::cout << "\"init_board\":\"" << json_escape(init_board) << "\",";
    std::cout << "\"final_board\":\"" << json_escape(final_board) << "\",";
    std::cout << "\"actions\":[";
    for (size_t i = 0; i < actions_str.size(); ++i) {
        if (i > 0) std::cout << ",";
        std::cout << "\"" << actions_str[i] << "\"";
    }
    std::cout << "]}\n";
    return 0;
}
