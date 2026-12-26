# Upstream Provenance — `alvaro0x404/mancala-league`

- **Repository**: https://github.com/alvaro0x404/mancala-league
- **Commit SHA**: `6dba39b409eebd4c1aa231663044699d8b806370`
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Upstream engine used**: `compilation_enviroment/GameState.h` and `compilation_enviroment/GameState.cpp` (unmodified)
- **Shim notes**: `compilation_enviroment/main.cpp` fails to compile due to missing `TaskStruct.h`, and the Python web server under `app/` depends on Flask/BeautifulSoup/NumPy/Pandas/schedule. The pure C++ `GameState` simulator compiles standalone with zero external dependencies. `driver.cpp` declares `class SimulatorLink` (already a `friend class` in `GameState.h`) to construct valid deterministic 48-seed initial states, then plays:
  - `baseline`: 1-ply greedy policy maximizing immediate store differential (tie-break lowest pit `1..6`)
  - `tas_solver`: depth-8 alpha-beta search with extra-turn/gain move ordering against a fixed deterministic opponent (`opp_ab_d2`, depth-2 alpha-beta).
- **Double-run verification host**: `pro5kvrdma2` (`/dev/shm/mancala_league_tas`, `nice -n 10`, zero GPU).
