// Headless deterministic driver for paulpekkarinen/Agduria (92c20b10724d).
// Reuses upstream Game, World, Level, Player, Command, Gui, and Keybindings verbatim.
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <iostream>
#include <set>
#include <string>
#include <utility>
#include <vector>

#include "chart.h"
#include "command.h"
#include "coords.h"
#include "game.h"
#include "gui.h"
#include "keybinds.h"
#include "keyboard.h"
#include "level.h"
#include "player.h"
#include "resource.h"
#include "rng.h"
#include "terrain.h"
#include "world.h"

extern "C" void agduria_set_seed(uint32_t seed);

// Global subsystem instances expected by upstream Agduria headers.
Game *gameplay = nullptr;
Gui *gui = nullptr;
Random_Generator *rng = nullptr;
Keybindings *keybinds = nullptr;
Keyboard *keyboard = nullptr;

namespace {

// Deterministic cardinal ordering: N, E, S, W.
struct DirSpec {
	const char *name;
	int cmd_id;
	int dx;
	int dy;
};

const DirSpec DIRS[4] = {
	{"N", Command::Move_North, 0, -1},
	{"E", Command::Move_East, 1, 0},
	{"S", Command::Move_South, 0, 1},
	{"W", Command::Move_West, -1, 0},
};

bool is_passable(Level *lvl, int x, int y)
{
	if (!lvl || lvl->Is_Outside(x, y)) return false;
	int mask = lvl->Get_Mask_Type(x, y);
	return mask == Mask::Floor || mask == Mask::Corridor || mask == Mask::Object;
}

bool is_floor_or_corridor(Level *lvl, int x, int y)
{
	if (!lvl || lvl->Is_Outside(x, y)) return false;
	int mask = lvl->Get_Mask_Type(x, y);
	return mask == Mask::Floor || mask == Mask::Corridor;
}

// Compute the first step direction toward the nearest unvisited passable tile using BFS.
// Returns index in DIRS[0..3], or -1 if no reachable unvisited tile exists.
int bfs_next_dir(Level *lvl, int sx, int sy, const std::vector<uint8_t> &visited)
{
	const int w = lvl->Get_Width();
	const int h = lvl->Get_Height();
	std::vector<int> parent(w * h, -1);
	std::vector<int> first_dir(w * h, -1);
	std::deque<std::pair<int, int>> q;

	const int start_idx = sy * w + sx;
	parent[start_idx] = start_idx;
	q.emplace_back(sx, sy);

	while (!q.empty()) {
		auto [x, y] = q.front();
		q.pop_front();
		const int cur_idx = y * w + x;

		for (int d = 0; d < 4; ++d) {
			const int nx = x + DIRS[d].dx;
			const int ny = y + DIRS[d].dy;
			if (!is_passable(lvl, nx, ny)) continue;
			const int nidx = ny * w + nx;
			if (parent[nidx] != -1) continue;
			parent[nidx] = cur_idx;
			first_dir[nidx] = (cur_idx == start_idx) ? d : first_dir[cur_idx];
			if (!visited[nidx]) {
				return first_dir[nidx];
			}
			q.emplace_back(nx, ny);
		}
	}
	return -1;
}

// Simple deterministic FNV-1a 64-bit digest over map layout for fast sanity checks
// (canonical SHA-256 is computed over the full trace JSON in run_adapter.py).
uint64_t map_fnv1a(Level *lvl)
{
	uint64_t h = 14695981039346656037ULL;
	const int w = lvl->Get_Width();
	const int ht = lvl->Get_Height();
	for (int y = 0; y < ht; ++y) {
		for (int x = 0; x < w; ++x) {
			int t = lvl->Get_Terrain_Type(x, y);
			h ^= static_cast<uint64_t>(t & 0xff);
			h *= 1099511628211ULL;
		}
	}
	return h;
}

} // namespace

int main(int argc, char *argv[])
{
	std::string policy = "baseline_noop";
	uint32_t seed = 42u;
	int max_steps = 400;

	for (int i = 1; i < argc; ++i) {
		if (std::strcmp(argv[i], "--policy") == 0 && i + 1 < argc) {
			policy = argv[++i];
		} else if (std::strcmp(argv[i], "--seed") == 0 && i + 1 < argc) {
			seed = static_cast<uint32_t>(std::strtoul(argv[++i], nullptr, 10));
		} else if (std::strcmp(argv[i], "--max-steps") == 0 && i + 1 < argc) {
			max_steps = std::atoi(argv[++i]);
		}
	}

	agduria_set_seed(seed);

	Resource rc;
	rc.Initialize_Colors();

	rng = new Random_Generator;
	gui = new Gui(80, 24);
	keyboard = new Keyboard;
	keybinds = new Keybindings;
	gameplay = new Game;

	world->Arrival();

	Level *lvl = world->Get_Current_Level();
	const int w = lvl->Get_Width();
	const int h = lvl->Get_Height();
	int total_floor = 0;
	int total_corridor = 0;
	int total_passable = 0;
	for (int y = 0; y < h; ++y) {
		for (int x = 0; x < w; ++x) {
			int m = lvl->Get_Mask_Type(x, y);
			if (m == Mask::Floor) {
				total_floor++;
				total_passable++;
			} else if (m == Mask::Corridor) {
				total_corridor++;
				total_passable++;
			} else if (m == Mask::Object) {
				total_passable++;
			}
		}
	}

	const uint64_t map_hash = map_fnv1a(lvl);
	std::vector<uint8_t> visited(w * h, 0);
	std::vector<std::string> actions;
	std::vector<std::string> trace_events;
	actions.reserve(max_steps);
	trace_events.reserve(max_steps);

	Coords spawn = player->Get_Location();
	int unique_floor = 0;
	int unique_passable = 0;
	auto mark_tile = [&](int x, int y) {
		if (lvl->Is_Outside(x, y)) return;
		int idx = y * w + x;
		if (!visited[idx]) {
			visited[idx] = 1;
			if (is_floor_or_corridor(lvl, x, y)) unique_floor++;
			if (is_passable(lvl, x, y)) unique_passable++;
		}
	};

	mark_tile(spawn.x, spawn.y);

	int steps_taken = 0;
	int blocked_attempts = 0;
	int pathed_moves = 0;

	for (int step = 0; step < max_steps; ++step) {
		int cmd_id = Command::Unknown;
		const char *act_name = "WAIT";

		if (policy == "baseline_noop") {
			cmd_id = Command::Unknown;
			act_name = "WAIT";
		} else if (policy == "deterministic_explorer") {
			Coords cur = player->Get_Location();
			int d = bfs_next_dir(lvl, cur.x, cur.y, visited);
			if (d >= 0) {
				cmd_id = DIRS[d].cmd_id;
				act_name = DIRS[d].name;
				pathed_moves++;
			} else {
				// All reachable passable tiles visited; wait cleanly.
				cmd_id = Command::Unknown;
				act_name = "WAIT";
			}
		} else {
			std::fprintf(stderr, "Unknown policy: %s\n", policy.c_str());
			return 2;
		}

		Command cmd(cmd_id);
		player->Run_Command(cmd);
		Coords after = player->Get_Location();
		mark_tile(after.x, after.y);
		if (!is_passable(lvl, after.x, after.y)) blocked_attempts++;
		steps_taken++;

		actions.emplace_back(act_name);
		char buf[128];
		std::snprintf(buf, sizeof(buf), "%d:%s:%d,%d:%d:%d",
			step, act_name, after.x, after.y, lvl->Get_Terrain_Type(after.x, after.y), unique_floor);
		trace_events.emplace_back(buf);
	}

	Coords final_loc = player->Get_Location();
	const int denom = (total_floor + total_corridor) > 0 ? (total_floor + total_corridor) : 1;
	const double floor_cov_pct = (100.0 * static_cast<double>(unique_floor)) / static_cast<double>(denom);

	// Emit strict JSON on stdout.
	std::printf("{\n");
	std::printf("  \"policy\": \"%s\",\n", policy.c_str());
	std::printf("  \"seed\": %u,\n", seed);
	std::printf("  \"max_steps\": %d,\n", max_steps);
	std::printf("  \"steps_taken\": %d,\n", steps_taken);
	std::printf("  \"level_id\": %d,\n", lvl->Get_Level_Id());
	std::printf("  \"level_width\": %d,\n", w);
	std::printf("  \"level_height\": %d,\n", h);
	std::printf("  \"map_fnv1a\": \"0x%016llx\",\n", static_cast<unsigned long long>(map_hash));
	std::printf("  \"spawn\": [%d, %d],\n", spawn.x, spawn.y);
	std::printf("  \"final_pos\": [%d, %d],\n", final_loc.x, final_loc.y);
	std::printf("  \"total_floor_tiles\": %d,\n", total_floor);
	std::printf("  \"total_corridor_tiles\": %d,\n", total_corridor);
	std::printf("  \"total_passable_tiles\": %d,\n", total_passable);
	std::printf("  \"unique_floor_visited\": %d,\n", unique_floor);
	std::printf("  \"unique_passable_visited\": %d,\n", unique_passable);
	std::printf("  \"floor_coverage_pct\": %.4f,\n", floor_cov_pct);
	std::printf("  \"pathed_moves\": %d,\n", pathed_moves);
	std::printf("  \"blocked_attempts\": %d,\n", blocked_attempts);
	std::printf("  \"kills\": 0,\n");
	std::printf("  \"max_floor_reached\": 1,\n");
	std::printf("  \"solved\": false,\n");
	std::printf("  \"actions\": [");
	for (size_t i = 0; i < actions.size(); ++i) {
		std::printf("%s\"%s\"", (i == 0 ? "" : ", "), actions[i].c_str());
	}
	std::printf("],\n");
	std::printf("  \"trace\": [");
	for (size_t i = 0; i < trace_events.size(); ++i) {
		std::printf("%s\"%s\"", (i == 0 ? "" : ", "), trace_events[i].c_str());
	}
	std::printf("]\n");
	std::printf("}\n");

	delete gameplay;
	delete keybinds;
	delete keyboard;
	delete gui;
	delete rng;
	return 0;
}
