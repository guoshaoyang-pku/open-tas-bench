# UPSTREAM: 1liale/BitboardChess

- **Upstream Repository**: https://github.com/1liale/BitboardChess
- **License**: MIT (`LICENSE`)
- **Pinned Commit**: `145848ebd4e5934c34826d43f681aba425e50560` (`145848ebd4e5`)
- **Language / Standard**: C++17 (upstream Makefile uses `-std=c++14`; compiled unmodified with `clang++ -std=c++17 -O2 -Isrc`)
- **Source Checkout Reused**: `/tmp/open-tas-ext-batch16/BitboardChess` (includes `nn-04cf2b4ed1da.nnue`, 21 MB Stockfish NNUE weights)
- **Built Binary**: `harness/adapters/ext_cpp_bitboardchess/bin/bitboardchess` (181 KB, unmodified upstream source)

## Build Command

```bash
cd /tmp/open-tas-ext-batch16/BitboardChess
clang++ -std=c++17 -O2 -Isrc \
  src/main.cpp src/player.cpp src/human.cpp src/computer.cpp \
  src/subject.cc src/textObserver.cpp src/engine.cpp \
  src/basicEngine.cpp src/seqEngine.cpp src/parallelEngine.cpp \
  src/board.cpp src/util.cpp src/move.cpp \
  src/nnue/misc.cpp src/nnue/nnue.cpp \
  -o <repo>/harness/adapters/ext_cpp_bitboardchess/bin/bitboardchess
```

## Runtime Notes & Upstream Limitations

1. **NNUE Weights Path**: Both `SequentialEng` and `BasicEng` constructors call `nnue_init("nn-04cf2b4ed1da.nnue")` relative to the current working directory. The adapter executes the binary with `cwd=/tmp/open-tas-ext-batch16/BitboardChess` to avoid copying the 21 MB weights file into the repo.
2. **Broken `load` (FEN) Command (SIGSEGV / exit 139)**: In unmodified `src/main.cpp` (`Controller::handleSetup`), the `load` branch calls `setupPlayers(ss)` *before* `chessBoard = new Board(fenString);`. As a result, `Computer` receives `chessBoard == nullptr` and immediately segfaults (exit code 139) on `move`. Additionally, `main.cpp` only reads the first whitespace-delimited token of the FEN (piece placement), and `Board::initializeBoard()` hardcodes `ply = 0` (White to move) and `castlingRight = 15`. Therefore, the 10 canonical tactical/endgame FENs (`wac001`, `wac002`, `wac004`, `wac018`, `bk05`, `lucena`, `reti_1921`, `discovered_mate_m3`, `qh8_sac_m3`, `qd1_sac_m3`) cannot be run on unmodified upstream via `load`.
3. **Fallback Evaluation Suite**: As specified, this adapter benchmarks the unmodified engine via `game human sequential` (fixed `prefDepth = 6`, NNUE evaluation, alpha-beta search without move ordering) and `game human basic` (fixed depth 4, PST + material evaluation) on 10 canonical opening and tactical move sequences reachable from the standard starting position.
4. **PRNG Tie-Breaking**: Both `seqEngine.cpp` and `basicEngine.cpp` call `srand(time(&t));` inside search nodes to pick an initial random `bestMove`. When all moves return strictly better than `INT_MIN` (for max) or strictly worse than `INT_MAX` (for min), the first-seen best move overwrites it deterministically; however, equal/losing forced-mate positions can expose wall-clock tie-breaking. Double-run SHA-256 verification checks exact move determinism across two independent runs.
5. **No UCI / No Node Counter / No Score Output**: The binary uses a custom text CLI and prints only `engine move found: (<src>, <dst>, <type>)` (and `Checkmate! <Side> won!` / `Draw!` on terminal states).
