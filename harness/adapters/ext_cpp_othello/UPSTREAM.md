# UPSTREAM: arakan94/othello

- **Upstream Repository**: https://github.com/arakan94/othello
- **License**: MIT (`LICENSE`)
- **Pinned Commit**: `ada654e337cbee5928185d4fcf8bd45da9b4d63b` (`ada654e337cb`)
- **Language / Standard**: C++11 (`hra2016-cli`, FIT VUT ICP16 project)
- **Source Checkout Reused**: `/tmp/open-tas-ext-batch17/othello`
- **Built Binary**: `harness/adapters/ext_cpp_othello/bin/othello_cli` (107 KB, unmodified upstream source)

## Build Command

```bash
mkdir -p harness/adapters/ext_cpp_othello/bin
cd /tmp/open-tas-ext-batch17/othello/src
g++ -std=c++11 -O2 \
  othelier.cc field.cc history.cc ai_simple.cc ai_easy.cc \
  command.cc action.cc game.cc player.cc hra2016-cli.cc ui_cli.cc \
  -o <repo>/harness/adapters/ext_cpp_othello/bin/othello_cli
```

Built cleanly with 0 errors (only minor C++11/libc++ deprecation warnings such as `ptr_fun` and unqualified `move` on macOS Command Line Tools SDK 15.0). No upstream source files were modified.

## Runtime Notes & Upstream Findings

1. **Interactive CLI Protocol**: `othello_cli` presents a text menu (`load`, `size`, `style`, `diffs`, `start`, `exit`), supporting even board sizes `6`, `8`, `10`, and `12`. In `Single-player` mode, the human plays **Black** (`●`) and the AI plays **White** (`○`). AI turns are confirmed with an empty line (`\n`); forced passes are entered with `pass`.
2. **Difficulty Names (`std::map` order)**: `TGame::ai_algols` stores `"easy"` (`TAiEasy`, index 1, default) and `"simple"` (`TAiSimple`, index 2).
3. **`TAiEasy` Upstream Bug (Deterministic First-Valid-Scan)**: In `src/ai_easy.cc` (`TAiEasy::pick_field`), the loop computes `othelier->get_flipped(&flipped, x, y, color);` instead of passing `tmp[i].x, tmp[i].y`. Because `max_i` never updates from `0`, `TAiEasy` deterministically selects the first valid move in `(i, j)` scan order (column-major: `A1..A8, B1..B8, ...`) rather than the maximum-flip greedy move. This makes `easy` 100% deterministic for double-run SHA-256 verification.
4. **`TAiSimple` Non-Determinism**: In `src/ai_simple.cc` (`TAiSimple::pick_field`), every AI move calls `srand(time(NULL));` followed by `rand() % tmp.size();`, making it wall-clock dependent and unsuitable for repeatable double-run SHA-256 verification without modifying upstream source.
5. **No Seed Flag / No Save Examples**: `examples/` in the pinned commit contains only `.gitignore`. All benchmarks start from standard initial Othello setups (4 center discs) and run full games to termination through the unmodified CLI binary.
