#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <limits>
#include <sstream>
#include <string>
#include <vector>

#include "Bag.h"
#include "Board.h"
#include "Direction.h"
#include "Position.h"
#include "Tetromino.h"

std::uint64_t g_tetris_cpp_rng_seed = 42;

static constexpr int W = Board::DEFAULT_WIDTH;   // 10
static constexpr int H = Board::DEFAULT_HEIGHT;  // 20
static constexpr uint16_t FULL_ROW = (1u << W) - 1u;

struct BitBoard {
    std::array<uint16_t, H> rows{};

    static BitBoard from_board(const Board& b) {
        BitBoard bb;
        const auto occ = b.getOccupied();
        for (int y = 0; y < H; ++y) {
            uint16_t mask = 0;
            for (int x = 0; x < W; ++x) {
                if (occ[y][x]) mask |= static_cast<uint16_t>(1u << x);
            }
            bb.rows[y] = mask;
        }
        return bb;
    }

    static BitBoard from_board_without_active(const Board& b) {
        BitBoard bb = from_board(b);
        const Position ref = b.getRefPosition();
        for (const auto& c : b.getActiveTetromino().get_relative_cells()) {
            int x = ref.get_x() + c.get_x();
            int y = ref.get_y() + c.get_y();
            if (x >= 0 && x < W && y >= 0 && y < H) {
                bb.rows[y] &= static_cast<uint16_t>(~(1u << x));
            }
        }
        return bb;
    }

    inline bool collides(const std::array<std::pair<int, int>, 4>& cells, int dx, int dy) const {
        for (const auto& c : cells) {
            int x = c.first + dx;
            int y = c.second + dy;
            if (y < 0 || y >= H || x < 0 || x >= W) return true;
            if (((rows[y] >> x) & 1u) != 0) return true;
        }
        return false;
    }

    int clear_complete_lines() {
        int cleared = 0;
        for (int y = 0; y < H; ++y) {
            if (rows[y] == FULL_ROW) {
                for (int r = y; r > 0; --r) {
                    rows[r] = rows[r - 1];
                }
                cleared++;
            }
        }
        return cleared;
    }

    std::string to_compact_hex() const {
        static const char* hex = "0123456789abcdef";
        std::string out;
        out.reserve(H * 3);
        for (int y = 0; y < H; ++y) {
            uint16_t v = rows[y];
            out.push_back(hex[(v >> 8) & 0xf]);
            out.push_back(hex[(v >> 4) & 0xf]);
            out.push_back(hex[v & 0xf]);
        }
        return out;
    }
};

struct Action {
    int down_pre = 0;
    int rot_cw = 0;
    int dx = 0;

    std::string to_string() const {
        std::ostringstream oss;
        oss << "D" << down_pre << "R" << rot_cw << "X" << (dx >= 0 ? "+" : "") << dx;
        return oss.str();
    }

    static bool parse(const std::string& s, Action& out) {
        size_t pD = s.find("D");
        size_t pR = s.find("R");
        size_t pX = s.find("X");
        if (pD != 0 || pR == std::string::npos || pX == std::string::npos || !(pD < pR && pR < pX)) {
            return false;
        }
        out.down_pre = std::stoi(s.substr(pD + 1, pR - pD - 1));
        out.rot_cw = std::stoi(s.substr(pR + 1, pX - pR - 1));
        out.dx = std::stoi(s.substr(pX + 1));
        return true;
    }
};

struct Weights {
    double w_agg_height = -0.51;
    double w_holes = -3.8;
    double w_bumpiness = -0.22;
    double w_row_trans = -0.18;
    double w_col_trans = -0.28;
    double w_max_height = -0.08;
    double w_well_bonus = 0.0;
    double w_well_pen = -0.25;
    double w_line_1 = 0.76;
    double w_line_2 = 2.0;
    double w_line_3 = 5.0;
    double w_line_4 = 18.0;
    double w_score_pts = 0.0;
    double w_landing = -0.05;
    double w_covered = -0.6;
    double w_well_height_diff = 0.0;
    int well_col = 9;
    int danger_height = 14;
    int use_2ply = 1;
};

static inline int upstream_get_points(int lines, int drop_distance, int level) {
    if (lines <= 1) {
        return (40 * lines + drop_distance) * level;
    }
    switch (lines) {
        case 2:
            return (100 * lines + drop_distance) * level;
        case 3:
            return (300 * lines + drop_distance) * level;
        default:
            return (1200 + lines + drop_distance) * level;
    }
}

static inline std::array<std::pair<int, int>, 4> abs_cells(const Tetromino& t, const Position& ref) {
    std::array<std::pair<int, int>, 4> out{};
    const auto rel = t.get_relative_cells();
    for (size_t i = 0; i < 4 && i < rel.size(); ++i) {
        out[i] = {ref.get_x() + rel[i].get_x(), ref.get_y() + rel[i].get_y()};
    }
    return out;
}

static bool spawn_on_top(Tetromino& t, const Position& ref, const BitBoard& bb) {
    int dy = 0;
    while (true) {
        bool out = false;
        for (const auto& c : t.get_relative_cells()) {
            int x = ref.get_x() + c.get_x();
            int y = ref.get_y() + c.get_y();
            if (y < 0 || y >= H || x < 0 || x >= W) {
                out = true;
                break;
            }
        }
        if (!out) break;
        t.move(0, 1);
        dy++;
        if (dy >= H) return false;
    }
    auto cells = abs_cells(t, ref);
    return !bb.collides(cells, 0, 0);
}

struct Placement {
    Action action;
    BitBoard after_bb;
    int lines_cleared = 0;
    int drop_distance = 0;
    int landing_height = 0;
    int points = 0;
};

static std::vector<Placement> generate_placements(const BitBoard& bb, const Tetromino& spawn_tetro,
                                                  const Position& ref, int level,
                                                  bool is_already_placed_active) {
    std::vector<Placement> out;
    out.reserve(64);
    const int max_rot = spawn_tetro.canRotate() ? 4 : 1;
    std::vector<std::array<uint16_t, H>> seen_boards;
    seen_boards.reserve(48);

    // Check if piece is already active at spawn (no need to re-call spawn_on_top)
    Tetromino base = spawn_tetro;
    if (!is_already_placed_active) {
        if (!spawn_on_top(base, ref, bb)) {
            return out;
        }
    }

    for (int rot = 0; rot < max_rot; ++rot) {
        // Choose minimal down_pre in {0,1,2} such that rotating CW `rot` times succeeds step-by-step
        int chosen_down = -1;
        Tetromino rot_t = base;
        for (int dp = 0; dp <= 2; ++dp) {
            Tetromino trial = base;
            bool ok = true;
            for (int d = 0; d < dp; ++d) {
                auto c = abs_cells(trial, ref);
                if (bb.collides(c, 0, 1)) {
                    ok = false;
                    break;
                }
                trial.move(0, 1);
            }
            if (!ok) continue;
            for (int r = 0; r < rot; ++r) {
                trial.rotate(Rotation::CLOCKWISE);
                auto c = abs_cells(trial, ref);
                if (bb.collides(c, 0, 0)) {
                    ok = false;
                    break;
                }
            }
            if (ok) {
                chosen_down = dp;
                rot_t = trial;
                break;
            }
        }
        if (chosen_down < 0) continue;

        auto rcells = abs_cells(rot_t, ref);
        // Find reachable horizontal range [min_dx, max_dx]
        int min_dx = 0;
        while (!bb.collides(rcells, min_dx - 1, 0)) min_dx--;
        int max_dx = 0;
        while (!bb.collides(rcells, max_dx + 1, 0)) max_dx++;

        for (int dx = min_dx; dx <= max_dx; ++dx) {
            int drop = 0;
            while (!bb.collides(rcells, dx, drop + 1)) drop++;
            BitBoard after = bb;
            int min_y = H, max_y = 0;
            for (const auto& c : rcells) {
                int x = c.first + dx;
                int y = c.second + drop;
                after.rows[y] |= static_cast<uint16_t>(1u << x);
                if (y < min_y) min_y = y;
                if (y > max_y) max_y = y;
            }
            int lines = after.clear_complete_lines();
            // Deduplicate identical resulting boards (for symmetric pieces like I, S, Z)
            bool dup = false;
            for (const auto& sb : seen_boards) {
                if (sb == after.rows) {
                    dup = true;
                    break;
                }
            }
            if (dup) continue;
            seen_boards.push_back(after.rows);

            Placement p;
            p.action = {chosen_down, rot, dx};
            p.after_bb = after;
            p.lines_cleared = lines;
            p.drop_distance = drop;
            p.landing_height = H - ((min_y + max_y) / 2);
            p.points = upstream_get_points(lines, drop, level);
            out.push_back(p);
        }
    }
    return out;
}

static double eval_board(const BitBoard& bb, const Weights& w, int lines_cleared, int landing_height, int points) {
    std::array<int, W> col_h{};
    int holes = 0;
    int covered = 0;
    int col_trans = 0;
    int row_trans = 0;

    for (int x = 0; x < W; ++x) {
        bool seen_block = false;
        int blocks_above = 0;
        bool prev_occ = false;
        for (int y = 0; y < H; ++y) {
            bool occ = ((bb.rows[y] >> x) & 1u) != 0;
            if (y > 0 && occ != prev_occ) col_trans++;
            prev_occ = occ;
            if (occ) {
                if (!seen_block) {
                    col_h[x] = H - y;
                    seen_block = true;
                }
                blocks_above++;
            } else if (seen_block) {
                holes++;
                covered += blocks_above;
            }
        }
        // bottom floor is solid
        if (!prev_occ) col_trans++;
    }

    for (int y = 0; y < H; ++y) {
        bool prev_occ = true; // left wall solid
        for (int x = 0; x < W; ++x) {
            bool occ = ((bb.rows[y] >> x) & 1u) != 0;
            if (occ != prev_occ) row_trans++;
            prev_occ = occ;
        }
        if (!prev_occ) row_trans++; // right wall solid
    }

    int agg_h = 0;
    int max_h = 0;
    int bump = 0;
    int non_well_min_h = H;
    for (int x = 0; x < W; ++x) {
        agg_h += col_h[x];
        if (col_h[x] > max_h) max_h = col_h[x];
        if (w.w_well_bonus != 0.0 && x == w.well_col) {
            continue;
        }
        if (col_h[x] < non_well_min_h) non_well_min_h = col_h[x];
    }

    if (w.w_well_bonus != 0.0) {
        for (int x = 0; x < W - 1; ++x) {
            if (x == w.well_col || x + 1 == w.well_col) continue;
            bump += std::abs(col_h[x] - col_h[x + 1]);
        }
    } else {
        for (int x = 0; x < W - 1; ++x) {
            bump += std::abs(col_h[x] - col_h[x + 1]);
        }
    }

    double line_score = 0.0;
    if (lines_cleared == 1) line_score = w.w_line_1;
    else if (lines_cleared == 2) line_score = w.w_line_2;
    else if (lines_cleared == 3) line_score = w.w_line_3;
    else if (lines_cleared >= 4) line_score = w.w_line_4;

    double well_term = 0.0;
    if (w.w_well_bonus != 0.0 && max_h < w.danger_height) {
        // Reward keeping well_col empty/low relative to the rest of the board (capped at 4 rows deep for Tetrises)
        int well_depth = non_well_min_h - col_h[w.well_col];
        if (well_depth > 0) {
            well_term += w.w_well_bonus * std::min(well_depth, 4);
        }
        if (col_h[w.well_col] == 0) {
            well_term += 0.5 * w.w_well_bonus;
        }
    }
    if (w.w_well_pen != 0.0) {
        // Penalize unintended wells (adjacent walls higher)
        int well_sum = 0;
        for (int x = 0; x < W; ++x) {
            if (w.w_well_bonus != 0.0 && max_h < w.danger_height && x == w.well_col) continue;
            int left = (x == 0) ? H : col_h[x - 1];
            int right = (x == W - 1) ? H : col_h[x + 1];
            int d = std::min(left, right) - col_h[x];
            if (d > 1) well_sum += d * (d + 1) / 2;
        }
        well_term += w.w_well_pen * well_sum;
    }

    double score = 0.0;
    score += w.w_agg_height * agg_h;
    score += w.w_holes * holes;
    score += w.w_bumpiness * bump;
    score += w.w_row_trans * row_trans;
    score += w.w_col_trans * col_trans;
    score += w.w_max_height * max_h;
    score += w.w_covered * covered;
    score += w.w_landing * landing_height;
    score += line_score;
    score += w.w_score_pts * points;
    score += well_term;
    return score;
}

static bool execute_action(Board& board, const Action& act, int& lines_out, int& drop_out) {
    // 1. Pre-drop
    for (int d = 0; d < act.down_pre; ++d) {
        try {
            board.moveActiveTetromino(Direction::DOWN);
        } catch (const std::exception&) {
            return false;
        }
    }
    // 2. Rotate CW
    for (int r = 0; r < act.rot_cw; ++r) {
        try {
            board.rotateActiveTetromino(Rotation::CLOCKWISE);
        } catch (const std::exception&) {
            return false;
        }
    }
    // 3. Horizontal shift
    Direction2D dir = (act.dx < 0) ? Direction::LEFT : Direction::RIGHT;
    int steps = std::abs(act.dx);
    for (int s = 0; s < steps; ++s) {
        try {
            board.moveActiveTetromino(dir);
        } catch (const std::exception&) {
            return false;
        }
    }
    // 4. Hard drop matching Game::dropActiveTetromino()
    int drop_distance = 0;
    try {
        while (!board.activeTetroIsBellow(H - 1)) {
            board.moveActiveTetromino(Direction::DOWN);
            drop_distance++;
        }
    } catch (const std::exception&) {
        // Expected on lock
    }
    drop_out = drop_distance;
    lines_out = board.removeCompleteLines();
    return true;
}

int main(int argc, char** argv) {
    std::string mode = "tas_2ply";
    std::uint64_t seed = 42;
    int max_pieces = 1000;
    std::string replay_file;
    std::string dump_actions_file;
    Weights w;

    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        auto need = [&](int idx) -> std::string {
            if (idx >= argc) {
                std::cerr << "Missing value for " << a << "\n";
                std::exit(2);
            }
            return argv[idx];
        };
        if (a == "--mode") mode = need(++i);
        else if (a == "--seed") seed = std::stoull(need(++i));
        else if (a == "--max-pieces") max_pieces = std::stoi(need(++i));
        else if (a == "--replay") { mode = "replay"; replay_file = need(++i); }
        else if (a == "--dump-actions") dump_actions_file = need(++i);
        else if (a == "--w-agg-height") w.w_agg_height = std::stod(need(++i));
        else if (a == "--w-holes") w.w_holes = std::stod(need(++i));
        else if (a == "--w-bumpiness") w.w_bumpiness = std::stod(need(++i));
        else if (a == "--w-row-trans") w.w_row_trans = std::stod(need(++i));
        else if (a == "--w-col-trans") w.w_col_trans = std::stod(need(++i));
        else if (a == "--w-max-height") w.w_max_height = std::stod(need(++i));
        else if (a == "--w-well-bonus") w.w_well_bonus = std::stod(need(++i));
        else if (a == "--w-well-pen") w.w_well_pen = std::stod(need(++i));
        else if (a == "--w-line-1") w.w_line_1 = std::stod(need(++i));
        else if (a == "--w-line-2") w.w_line_2 = std::stod(need(++i));
        else if (a == "--w-line-3") w.w_line_3 = std::stod(need(++i));
        else if (a == "--w-line-4") w.w_line_4 = std::stod(need(++i));
        else if (a == "--w-score-pts") w.w_score_pts = std::stod(need(++i));
        else if (a == "--w-landing") w.w_landing = std::stod(need(++i));
        else if (a == "--w-covered") w.w_covered = std::stod(need(++i));
        else if (a == "--danger-height") w.danger_height = std::stoi(need(++i));
        else if (a == "--well-col") w.well_col = std::stoi(need(++i));
        else if (a == "--use-2ply") w.use_2ply = std::stoi(need(++i));
    }

    if (mode == "baseline") {
        // Simple 1-ply greedy baseline (no lookahead, no well building, modest line weights)
        w.w_agg_height = -0.510066;
        w.w_holes = -0.35663;
        w.w_bumpiness = -0.184483;
        w.w_row_trans = 0.0;
        w.w_col_trans = 0.0;
        w.w_max_height = 0.0;
        w.w_well_bonus = 0.0;
        w.w_well_pen = 0.0;
        w.w_line_1 = 0.760666;
        w.w_line_2 = 1.52;
        w.w_line_3 = 2.28;
        w.w_line_4 = 3.04;
        w.w_score_pts = 0.0;
        w.w_landing = 0.0;
        w.w_covered = 0.0;
        w.use_2ply = 0;
    }

    std::vector<Action> replay_actions;
    if (mode == "replay") {
        std::ifstream fin(replay_file);
        if (!fin) {
            std::cerr << "Cannot open replay file: " << replay_file << "\n";
            return 2;
        }
        std::string tok;
        while (fin >> tok) {
            Action act;
            if (!Action::parse(tok, act)) {
                std::cerr << "Invalid action token: " << tok << "\n";
                return 2;
            }
            replay_actions.push_back(act);
        }
    }

    // Seed RNG before first Bag/Board construction
    g_tetris_cpp_rng_seed = seed;
    Bag& bag = Bag::getInstance();
    Board board(W, H, Board::DEFAULT_DIFFICULTY);
    const Position ref = board.getRefPosition();

    int start_level = 1;
    int current_level = start_level;
    int current_line = 0;
    int current_score = 0;
    int pieces_placed = 0;
    int singles = 0, doubles = 0, triples = 0, tetrises = 0;
    bool game_over = false;

    std::vector<std::string> recorded_actions;
    recorded_actions.reserve(max_pieces);

    // Spawn first piece
    try {
        board.addTetromino(bag.getNext());
    } catch (const std::out_of_range&) {
        game_over = true;
    }

    const int limit = (mode == "replay") ? static_cast<int>(replay_actions.size()) : max_pieces;

    while (!game_over && pieces_placed < limit) {
        Action chosen{};
        if (mode == "replay") {
            chosen = replay_actions[pieces_placed];
        } else {
            BitBoard bb = BitBoard::from_board_without_active(board);
            const Tetromino active = board.getActiveTetromino();
            auto p1_list = generate_placements(bb, active, ref, current_level, true);
            if (p1_list.empty()) {
                game_over = true;
                break;
            }

            const bool has_next = (bag.size() > 0);
            const Tetromino next_piece = has_next ? bag.peekNext() : active;

            double best_val = -std::numeric_limits<double>::infinity();
            for (const auto& p1 : p1_list) {
                double immediate_pts_term = w.w_score_pts * p1.points;
                if (!w.use_2ply || !has_next) {
                    double v = eval_board(p1.after_bb, w, p1.lines_cleared, p1.landing_height, p1.points);
                    if (v > best_val) {
                        best_val = v;
                        chosen = p1.action;
                    }
                } else {
                    auto p2_list = generate_placements(p1.after_bb, next_piece, ref, current_level, false);
                    double v;
                    if (p2_list.empty()) {
                        v = -1e9;
                    } else {
                        double best2 = -std::numeric_limits<double>::infinity();
                        for (const auto& p2 : p2_list) {
                            double v2 = eval_board(p2.after_bb, w, p2.lines_cleared, p2.landing_height, p2.points);
                            if (v2 > best2) best2 = v2;
                        }
                        // Include immediate ply-1 clear bonus + ply-1 points term
                        double line1_bonus = 0.0;
                        if (p1.lines_cleared == 1) line1_bonus = w.w_line_1;
                        else if (p1.lines_cleared == 2) line1_bonus = w.w_line_2;
                        else if (p1.lines_cleared == 3) line1_bonus = w.w_line_3;
                        else if (p1.lines_cleared >= 4) line1_bonus = w.w_line_4;
                        v = best2 + line1_bonus + immediate_pts_term;
                    }
                    if (v > best_val) {
                        best_val = v;
                        chosen = p1.action;
                    }
                }
            }
        }

        int lines_cleared = 0;
        int drop_distance = 0;
        if (!execute_action(board, chosen, lines_cleared, drop_distance)) {
            std::cerr << "Illegal action at piece " << pieces_placed << ": " << chosen.to_string() << "\n";
            return 3;
        }

        // Exact upstream Game::updateScore() logic
        if (current_level * 10 <= current_line + 10 * (start_level - 1)) {
            current_level++;
        }
        current_line += lines_cleared;
        current_score += upstream_get_points(lines_cleared, drop_distance, current_level);

        if (lines_cleared == 1) singles++;
        else if (lines_cleared == 2) doubles++;
        else if (lines_cleared == 3) triples++;
        else if (lines_cleared >= 4) tetrises++;

        recorded_actions.push_back(chosen.to_string());
        pieces_placed++;

        if (pieces_placed < limit) {
            try {
                board.addTetromino(bag.getNext());
            } catch (const std::out_of_range&) {
                game_over = true;
            }
        }
    }

    if (!dump_actions_file.empty()) {
        std::ofstream fout(dump_actions_file);
        for (const auto& s : recorded_actions) fout << s << "\n";
    }

    BitBoard final_bb = BitBoard::from_board(board);
    std::cout << "{";
    std::cout << "\"mode\":\"" << mode << "\",";
    std::cout << "\"seed\":" << seed << ",";
    std::cout << "\"max_pieces\":" << max_pieces << ",";
    std::cout << "\"pieces_placed\":" << pieces_placed << ",";
    std::cout << "\"final_score\":" << current_score << ",";
    std::cout << "\"lines_cleared\":" << current_line << ",";
    std::cout << "\"level\":" << current_level << ",";
    std::cout << "\"singles\":" << singles << ",";
    std::cout << "\"doubles\":" << doubles << ",";
    std::cout << "\"triples\":" << triples << ",";
    std::cout << "\"tetrises\":" << tetrises << ",";
    std::cout << "\"game_over\":" << (game_over ? "true" : "false") << ",";
    std::cout << "\"board_hex\":\"" << final_bb.to_compact_hex() << "\"";
    std::cout << "}\n";
    return 0;
}
