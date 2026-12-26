#include <picross/picross.h>
#include <utils/picross_file_io.h>

#include <chrono>
#include <cstdint>
#include <cstdlib>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

namespace {

std::string json_escape(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 16);
    for (char c : s) {
        switch (c) {
            case '"':  out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (static_cast<unsigned char>(c) < 0x20) {
                    char buf[8];
                    std::snprintf(buf, sizeof(buf), "\\u%04x", static_cast<unsigned char>(c));
                    out += buf;
                } else {
                    out += c;
                }
        }
    }
    return out;
}

std::string format_grid(const picross::OutputGrid& grid) {
    std::ostringstream oss;
    const std::size_t h = grid.height();
    const std::size_t w = grid.width();
    for (std::size_t r = 0; r < h; ++r) {
        if (r > 0) oss << '\n';
        for (std::size_t c = 0; c < w; ++c) {
            const picross::Tile t = grid.get_tile(c, r);
            if (t == picross::Tile::FILLED) oss << '#';
            else if (t == picross::Tile::EMPTY) oss << '.';
            else oss << '?';
        }
    }
    return oss.str();
}

const char* status_to_str(picross::Solver::Status s) {
    switch (s) {
        case picross::Solver::Status::OK: return "OK";
        case picross::Solver::Status::ABORTED: return "ABORTED";
        case picross::Solver::Status::CONTRADICTORY_GRID: return "CONTRADICTORY_GRID";
        case picross::Solver::Status::NOT_LINE_SOLVABLE: return "NOT_LINE_SOLVABLE";
    }
    return "UNKNOWN";
}

} // namespace

int main(int argc, char** argv) {
    if (argc < 3) {
        std::cerr << "Usage: driver <puzzle_file> <baseline_line_solver|tas_ref_solver> [timeout_ms]\n";
        return 2;
    }
    const std::string filepath = argv[1];
    const std::string mode = argv[2];
    const int timeout_ms = (argc >= 4) ? std::atoi(argv[3]) : 15000;

    if (mode != "baseline_line_solver" && mode != "tas_ref_solver") {
        std::cerr << "Invalid mode: " << mode << "\n";
        return 2;
    }

    std::string parse_err;
    auto err_handler = [&](int code, std::string_view msg) {
        std::ostringstream oss;
        oss << "[" << code << "] " << msg;
        parse_err = oss.str();
    };

    const auto fmt = picross::io::picross_file_format_from_file_extension(filepath);
    auto io_grids = picross::io::parse_picross_file(filepath, fmt, err_handler);
    if (io_grids.empty()) {
        std::cerr << "Failed to parse puzzle file: " << filepath << " err=" << parse_err << "\n";
        return 3;
    }

    const auto& io_grid = io_grids[0];
    const auto& input_grid = io_grid.m_input_grid;
    const std::size_t width = input_grid.width();
    const std::size_t height = input_grid.height();
    const std::size_t total_cells = width * height;

    std::size_t row_clues_count = 0;
    std::size_t col_clues_count = 0;
    std::size_t filled_target = 0;
    for (const auto& c : input_grid.rows()) {
        row_clues_count += c.size();
        for (auto v : c) filled_target += v;
    }
    for (const auto& c : input_grid.cols()) {
        col_clues_count += c.size();
    }

    std::unique_ptr<picross::Solver> solver;
    if (mode == "baseline_line_solver") {
        solver = picross::get_line_solver();
    } else {
        solver = picross::get_ref_solver();
    }

    picross::GridStats stats;
    solver->set_stats(stats);

    std::vector<std::string> actions;
    std::vector<bool> recorded(total_cells, false);
    std::size_t delta_events = 0;
    std::size_t known_line_events = 0;
    std::size_t branching_node_events = 0;
    std::size_t branching_edge_events = 0;
    std::size_t max_depth_seen = 0;

    solver->set_observer([&](picross::ObserverEvent ev, const picross::Line* line, const picross::ObserverData& data) {
        if (data.m_depth > max_depth_seen) max_depth_seen = data.m_depth;
        if (ev == picross::ObserverEvent::KNOWN_LINE) {
            ++known_line_events;
        } else if (ev == picross::ObserverEvent::DELTA_LINE && line != nullptr) {
            ++delta_events;
            if (data.m_depth == 0) {
                const bool is_row = (line->type() == picross::Line::ROW);
                const auto line_idx = line->index();
                for (std::size_t i = 0; i < line->size(); ++i) {
                    const picross::Tile t = (*line)[i];
                    if (t == picross::Tile::UNKNOWN) continue;
                    const std::size_t r = is_row ? line_idx : i;
                    const std::size_t c = is_row ? i : line_idx;
                    const std::size_t flat = r * width + c;
                    if (flat < total_cells && !recorded[flat]) {
                        recorded[flat] = true;
                        const char ch = (t == picross::Tile::FILLED) ? 'F' : 'E';
                        std::ostringstream act;
                        act << ch << '(' << r << ',' << c << ')';
                        actions.push_back(act.str());
                    }
                }
            }
        } else if (ev == picross::ObserverEvent::BRANCHING) {
            if (line != nullptr) ++branching_node_events;
            else ++branching_edge_events;
        }
    });

    const auto t0 = std::chrono::steady_clock::now();
    bool timed_out = false;
    solver->set_abort_function([&]() {
        if (timeout_ms <= 0) return false;
        const auto now = std::chrono::steady_clock::now();
        const auto ms = std::chrono::duration_cast<std::chrono::milliseconds>(now - t0).count();
        if (ms >= timeout_ms) {
            timed_out = true;
            return true;
        }
        return false;
    });

    picross::Solver::Result result = solver->solve(input_grid, 1u);
    const auto t1 = std::chrono::steady_clock::now();
    const auto elapsed_us = std::chrono::duration_cast<std::chrono::microseconds>(t1 - t0).count();

    bool has_grid = !result.solutions.empty();
    bool solved = false;
    bool verified_solution = false;
    std::size_t known_cells = 0;
    unsigned int solution_branching_depth = 0;
    std::string final_grid_str;

    if (has_grid) {
        const auto& sol = result.solutions[0];
        solution_branching_depth = sol.branching_depth;
        final_grid_str = format_grid(sol.grid);
        for (std::size_t r = 0; r < height; ++r) {
            for (std::size_t c = 0; c < width; ++c) {
                const picross::Tile t = sol.grid.get_tile(c, r);
                if (t != picross::Tile::UNKNOWN) {
                    ++known_cells;
                    // Ensure any cell decided only inside a deep branch is still present in canonical action trace
                    const std::size_t flat = r * width + c;
                    if (flat < total_cells && !recorded[flat]) {
                        recorded[flat] = true;
                        const char ch = (t == picross::Tile::FILLED) ? 'F' : 'E';
                        std::ostringstream act;
                        act << ch << '(' << r << ',' << c << ')';
                        actions.push_back(act.str());
                    }
                }
            }
        }
        if (result.status == picross::Solver::Status::OK && !sol.partial && known_cells == total_cells) {
            verified_solution = picross::is_solution(input_grid, sol.grid);
            solved = verified_solution;
        }
    }

    const double solved_pct = (total_cells > 0) ? (100.0 * static_cast<double>(known_cells) / static_cast<double>(total_cells)) : 0.0;
    const std::uint64_t steps_expanded =
        static_cast<std::uint64_t>(known_line_events) +
        static_cast<std::uint64_t>(branching_edge_events);

    std::cout << "{\n";
    std::cout << "  \"mode\": \"" << json_escape(mode) << "\",\n";
    std::cout << "  \"status\": \"" << status_to_str(result.status) << "\",\n";
    std::cout << "  \"budget_exceeded\": " << (timed_out ? "true" : "false") << ",\n";
    std::cout << "  \"solved\": " << (solved ? "true" : "false") << ",\n";
    std::cout << "  \"verified_solution\": " << (verified_solution ? "true" : "false") << ",\n";
    std::cout << "  \"width\": " << width << ",\n";
    std::cout << "  \"height\": " << height << ",\n";
    std::cout << "  \"total_cells\": " << total_cells << ",\n";
    std::cout << "  \"known_cells\": " << known_cells << ",\n";
    std::cout << "  \"solved_pct\": " << solved_pct << ",\n";
    std::cout << "  \"filled_target\": " << filled_target << ",\n";
    std::cout << "  \"row_clues_count\": " << row_clues_count << ",\n";
    std::cout << "  \"col_clues_count\": " << col_clues_count << ",\n";
    std::cout << "  \"puzzle_name\": \"" << json_escape(std::string(input_grid.name())) << "\",\n";
    std::cout << "  \"solution_branching_depth\": " << solution_branching_depth << ",\n";
    std::cout << "  \"elapsed_us\": " << elapsed_us << ",\n";
    std::cout << "  \"stats\": {\n";
    std::cout << "    \"nb_solutions\": " << stats.nb_solutions << ",\n";
    std::cout << "    \"max_k\": " << stats.max_k << ",\n";
    std::cout << "    \"max_branching_depth\": " << stats.max_branching_depth << ",\n";
    std::cout << "    \"nb_branching_calls\": " << stats.nb_branching_calls << ",\n";
    std::cout << "    \"total_nb_branching_alternatives\": " << stats.total_nb_branching_alternatives << ",\n";
    std::cout << "    \"nb_probing_calls\": " << stats.nb_probing_calls << ",\n";
    std::cout << "    \"total_nb_probing_alternatives\": " << stats.total_nb_probing_alternatives << ",\n";
    std::cout << "    \"nb_full_grid_pass\": " << stats.nb_full_grid_pass << ",\n";
    std::cout << "    \"delta_events\": " << delta_events << ",\n";
    std::cout << "    \"known_line_events\": " << known_line_events << ",\n";
    std::cout << "    \"branching_node_events\": " << branching_node_events << ",\n";
    std::cout << "    \"branching_edge_events\": " << branching_edge_events << ",\n";
    std::cout << "    \"max_depth_seen\": " << max_depth_seen << ",\n";
    std::cout << "    \"steps_expanded\": " << steps_expanded << "\n";
    std::cout << "  },\n";
    std::cout << "  \"final_grid\": \"" << json_escape(final_grid_str) << "\",\n";
    std::cout << "  \"actions\": [";
    for (std::size_t i = 0; i < actions.size(); ++i) {
        if (i > 0) std::cout << ',';
        std::cout << "\"" << json_escape(actions[i]) << "\"";
    }
    std::cout << "]\n";
    std::cout << "}\n";
    return 0;
}
