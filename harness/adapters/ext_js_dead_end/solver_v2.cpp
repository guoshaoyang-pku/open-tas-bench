#include <algorithm>
#include <array>
#include <chrono>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <iostream>
#include <queue>
#include <random>
#include <string>
#include <vector>

using namespace std;

// Directions matching engine/constants.mjs: 0=up, 1=right, 2=down, 3=left
static const int DY[4] = {-1, 0, 1, 0};
static const int DX[4] = {0, 1, 0, -1};
static const char* DNAME[4] = {"up", "right", "down", "left"};
static const uint8_t DARROW[4] = {5, 6, 7, 8};

static constexpr int H = 20;
static constexpr int W = 32;

struct Solver {
  int level_id = 0;
  int by0 = 0, bx0 = 0, ey0 = 0, ex0 = 0;
  int board[H][W];

  int N = 0;
  int B = 0;
  int cell_id[H][W];
  vector<int> cell_y, cell_x;
  vector<array<int, 4>> nbr;
  vector<array<int, 4>> back_id;
  vector<int> h_empty;
  int start_u = -1, exit_u = -1;

  vector<uint64_t> z_ball;
  vector<array<uint64_t, 9>> z_stone;

  inline uint8_t get_cell(const uint8_t* p, int u) const {
    return (p[u >> 1] >> ((u & 1) << 2)) & 0xF;
  }
  inline void set_cell(uint8_t* p, int u, uint8_t v) const {
    int byte = u >> 1;
    int shift = (u & 1) << 2;
    p[byte] = (uint8_t)((p[byte] & ~(0xFu << shift)) | ((v & 0xFu) << shift));
  }

  void load(const string& path) {
    ifstream fin(path);
    if (!fin) {
      cerr << "Failed to open " << path << "\n";
      exit(1);
    }
    fin >> level_id >> by0 >> bx0 >> ey0 >> ex0;
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++)
        fin >> board[y][x];

    memset(cell_id, -1, sizeof(cell_id));
    queue<pair<int, int>> q;
    cell_id[by0][bx0] = N++;
    cell_y.push_back(by0);
    cell_x.push_back(bx0);
    q.push({by0, bx0});
    while (!q.empty()) {
      auto [y, x] = q.front();
      q.pop();
      for (int d = 0; d < 4; d++) {
        int ny = y + DY[d], nx = x + DX[d];
        if (ny < 0 || ny >= H || nx < 0 || nx >= W) continue;
        if (board[ny][nx] == 3) continue;
        if (cell_id[ny][nx] == -1) {
          cell_id[ny][nx] = N++;
          cell_y.push_back(ny);
          cell_x.push_back(nx);
          q.push({ny, nx});
        }
      }
    }
    start_u = cell_id[by0][bx0];
    exit_u = cell_id[ey0][ex0];
    if (exit_u < 0) {
      cerr << "Exit unreachable!\n";
      exit(1);
    }
    B = (N + 1) / 2;

    nbr.assign(N, {-1, -1, -1, -1});
    back_id.assign(N, {-1, -1, -1, -1});
    for (int u = 0; u < N; u++) {
      int y = cell_y[u], x = cell_x[u];
      for (int d = 0; d < 4; d++) {
        int ny = y + DY[d], nx = x + DX[d];
        if (ny >= 0 && ny < H && nx >= 0 && nx < W && cell_id[ny][nx] >= 0)
          nbr[u][d] = cell_id[ny][nx];
        int py = y - DY[d], px = x - DX[d];
        if (py >= 0 && py < H && px >= 0 && px < W && cell_id[py][px] >= 0)
          back_id[u][d] = cell_id[py][px];
      }
    }

    h_empty.assign(N, 1000000000);
    queue<int> bq;
    h_empty[exit_u] = 0;
    bq.push(exit_u);
    while (!bq.empty()) {
      int u = bq.front();
      bq.pop();
      for (int d = 0; d < 4; d++) {
        int v = nbr[u][d];
        if (v >= 0 && h_empty[v] > h_empty[u] + 1) {
          h_empty[v] = h_empty[u] + 1;
          bq.push(v);
        }
      }
    }

    mt19937_64 rng(0xDEADBEEFCAFEBABEULL ^ (uint64_t)level_id);
    z_ball.resize(N);
    z_stone.resize(N);
    for (int u = 0; u < N; u++) {
      z_ball[u] = rng();
      for (int c = 0; c < 9; c++) z_stone[u][c] = (c >= 4 ? rng() : 0ULL);
    }
  }

  struct HashEntry {
    uint64_t h;
    uint32_t id;
  };

  struct Meta {
    uint32_t parent;
    uint16_t ball;
    uint16_t g;
    uint8_t dir;
    uint8_t closed;
  };

  vector<uint8_t> board_slab;
  vector<Meta> metas;
  vector<uint64_t> hashes;
  vector<HashEntry> table;
  uint64_t mask = 0;

  void init_table(size_t pow2_size) {
    table.assign(pow2_size, {0, UINT32_MAX});
    mask = pow2_size - 1;
  }

  inline uint32_t find_slot(uint64_t h, uint16_t ball, const uint8_t* p, bool& found) const {
    uint64_t idx = h & mask;
    while (true) {
      const auto& e = table[idx];
      if (e.id == UINT32_MAX) {
        found = false;
        return (uint32_t)idx;
      }
      if (e.h == h && metas[e.id].ball == ball) {
        const uint8_t* q = board_slab.data() + (size_t)e.id * B;
        if (memcmp(p, q, B) == 0) {
          found = true;
          return (uint32_t)idx;
        }
      }
      idx = (idx + 1) & mask;
    }
  }

  void rehash() {
    size_t new_sz = table.size() * 2;
    vector<HashEntry> nt(new_sz, {0, UINT32_MAX});
    uint64_t nmask = new_sz - 1;
    for (const auto& e : table) {
      if (e.id == UINT32_MAX) continue;
      uint64_t idx = e.h & nmask;
      while (nt[idx].id != UINT32_MAX) idx = (idx + 1) & nmask;
      nt[idx] = e;
    }
    table.swap(nt);
    mask = nmask;
  }

  void solve(uint64_t max_expanded, int weight, uint64_t max_states) {
    auto t0 = chrono::steady_clock::now();

    size_t init_cap = 1ULL << 22;
    init_table(init_cap);
    size_t rsv = (size_t)min<uint64_t>(max_states, 2000000);
    metas.reserve(rsv);
    hashes.reserve(rsv);
    board_slab.reserve(rsv * B);

    vector<uint8_t> init_b(B, 0);
    uint64_t h0 = z_ball[start_u];
    for (int u = 0; u < N; u++) {
      int c = board[cell_y[u]][cell_x[u]];
      if (c == 0 || c == 1) continue;
      set_cell(init_b.data(), u, (uint8_t)c);
      if (c >= 4) h0 ^= z_stone[u][c];
    }

    auto add_state = [&](uint16_t ball, const uint8_t* p, uint64_t h, uint16_t g, uint32_t parent, uint8_t dir) -> pair<uint32_t, bool> {
      bool found = false;
      uint32_t slot = find_slot(h, ball, p, found);
      if (found) {
        uint32_t id = table[slot].id;
        if (g < metas[id].g) {
          metas[id].g = g;
          metas[id].parent = parent;
          metas[id].dir = dir;
          metas[id].closed = 0;
          return {id, true};
        }
        return {id, false};
      }
      if ((metas.size() + 1) * 10 >= table.size() * 7) {
        rehash();
        slot = find_slot(h, ball, p, found);
      }
      if (metas.size() >= max_states) return {UINT32_MAX, false};
      uint32_t id = (uint32_t)metas.size();
      metas.push_back({parent, ball, g, dir, 0});
      hashes.push_back(h);
      board_slab.insert(board_slab.end(), p, p + B);
      table[slot] = {h, id};
      return {id, true};
    };

    static constexpr int MAX_F = 1024;
    vector<vector<uint32_t>> buckets(MAX_F);
    int cur_f = weight * h_empty[start_u];
    add_state((uint16_t)start_u, init_b.data(), h0, 0, UINT32_MAX, 255);
    buckets[cur_f].push_back(0);

    uint64_t expanded = 0;
    uint32_t goal_id = UINT32_MAX;
    int best_h = h_empty[start_u];
    uint32_t best_id = 0;

    vector<uint8_t> cur_b(B);
    vector<uint8_t> tmp(B);

    while (cur_f < MAX_F) {
      while (cur_f < MAX_F && buckets[cur_f].empty()) cur_f++;
      if (cur_f >= MAX_F) break;

      uint32_t id = buckets[cur_f].back();
      buckets[cur_f].pop_back();

      Meta m = metas[id];
      int expected_f = (int)m.g + weight * h_empty[m.ball];
      if (m.closed || expected_f != cur_f) continue;
      metas[id].closed = 1;

      expanded++;
      int ch = h_empty[m.ball];
      if (ch < best_h) {
        best_h = ch;
        best_id = id;
      }
      if (m.ball == exit_u) {
        goal_id = id;
        break;
      }
      if (expanded >= max_expanded) break;

      memcpy(cur_b.data(), board_slab.data() + (size_t)id * B, B);
      uint64_t h_noball = hashes[id] ^ z_ball[m.ball];

      uint16_t ng = (uint16_t)(m.g + 1);
      for (int d = 0; d < 4; d++) {
        int nu = nbr[m.ball][d];
        if (nu < 0) continue;
        uint8_t nc = get_cell(cur_b.data(), nu);
        if (nc == 0 || nc == 2) {
          uint64_t nh_hash = h_noball ^ z_ball[nu];
          auto [nid, pushed] = add_state((uint16_t)nu, cur_b.data(), nh_hash, ng, id, (uint8_t)d);
          if (pushed && nid != UINT32_MAX) {
            int nf = (int)ng + weight * h_empty[nu];
            if (nf < MAX_F) {
              buckets[nf].push_back(nid);
              if (nf < cur_f) cur_f = nf;
            }
          }
        } else {
          int pu = back_id[m.ball][d];
          if (pu < 0) continue;
          if (get_cell(cur_b.data(), pu) != 0) continue;
          if (nc != 4 && nc != DARROW[d]) continue;
          int nnu = nbr[nu][d];
          if (nnu < 0 || nnu == exit_u) continue;
          if (get_cell(cur_b.data(), nnu) != 0) continue;

          memcpy(tmp.data(), cur_b.data(), B);
          set_cell(tmp.data(), nu, 0);
          set_cell(tmp.data(), nnu, nc);
          uint64_t nh_hash = h_noball ^ z_stone[nu][nc] ^ z_stone[nnu][nc] ^ z_ball[nu];
          auto [nid, pushed] = add_state((uint16_t)nu, tmp.data(), nh_hash, ng, id, (uint8_t)d);
          if (pushed && nid != UINT32_MAX) {
            int nf = (int)ng + weight * h_empty[nu];
            if (nf < MAX_F) {
              buckets[nf].push_back(nid);
              if (nf < cur_f) cur_f = nf;
            }
          }
        }
      }
      if ((expanded & 0xFFFFF) == 0) {
        auto now = chrono::steady_clock::now();
        double sec = chrono::duration<double>(now - t0).count();
        cerr << "level=" << level_id << " exp=" << expanded << " states=" << metas.size()
             << " cur_f=" << cur_f << " best_h=" << best_h << " t=" << sec << "s\n";
      }
    }

    auto t1 = chrono::steady_clock::now();
    double ms = chrono::duration<double, milli>(t1 - t0).count();
    uint32_t end_id = (goal_id != UINT32_MAX ? goal_id : best_id);
    vector<uint8_t> path;
    for (uint32_t p = end_id; metas[p].parent != UINT32_MAX; p = metas[p].parent) {
      path.push_back(metas[p].dir);
    }
    reverse(path.begin(), path.end());

    cout << "LEVEL=" << level_id
         << " SOLVED=" << (goal_id != UINT32_MAX ? 1 : 0)
         << " OPTIMAL=" << (goal_id != UINT32_MAX && weight == 1 ? 1 : 0)
         << " WEIGHT=" << weight
         << " MOVES=" << path.size()
         << " EXPANDED=" << expanded
         << " STATES=" << metas.size()
         << " BEST_H=" << best_h
         << " ACTIVE_CELLS=" << N
         << " MS=" << (long long)ms
         << "\nACTIONS=";
    for (size_t i = 0; i < path.size(); i++) {
      if (i) cout << ",";
      cout << DNAME[path[i]];
    }
    cout << "\n";
  }
};

int main(int argc, char** argv) {
  if (argc < 2) {
    cerr << "Usage: " << argv[0] << " level.txt [max_expanded] [weight] [max_states]\n";
    return 1;
  }
  uint64_t max_exp = (argc >= 3 ? strtoull(argv[2], nullptr, 10) : 20000000ULL);
  int weight = (argc >= 4 ? atoi(argv[3]) : 1);
  uint64_t max_states = (argc >= 5 ? strtoull(argv[4], nullptr, 10) : 40000000ULL);
  Solver s;
  s.load(argv[1]);
  s.solve(max_exp, weight, max_states);
  return 0;
}
