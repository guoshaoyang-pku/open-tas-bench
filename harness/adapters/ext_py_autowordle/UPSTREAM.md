# Upstream Provenance — `NAU-OSS/AutoWordle`

- **Repository**: https://github.com/NAU-OSS/AutoWordle
- **Commit SHA**: `9f6454038955150cb471797e8fd832ced9d90bb7` (`9f6454038955`)
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Batch Status**: Batch 68 `PASS_WITH_SHIM`
- **Language**: Python 3
- **Dictionary**: `fiveLetterWords.txt` (5,758 unique 5-letter lowercase words)

## Shim Notes
1. **CRLF normalization**: `fiveLetterWords.txt` uses `\r\n` line endings; upstream `wordleMiscFunct.accessDictionary()` only strips `\n`. The adapter strips `\r\n` cleanly when loading via `accessDictionary()` in the upstream directory context.
2. **Non-interactive driver**: Upstream `wordleSolver.py` is an interactive CLI loop (`input()` + `os.system("cls")`). The adapter bypasses interactive I/O and calls upstream `wordleElimFunct.eliminateLettersInPlace`, `eliminateLettersOutPlace`, and `eliminateNoLetters` directly.
3. **Duplicate-letter consistency**: Upstream `eliminateNoLetters` removes any word containing a letter marked gray even when the same letter is green/yellow elsewhere in the same guess. The adapter only places letters absent from both green and yellow sets into `noLettersBank`, then applies exact two-pass Wordle feedback pattern filtering to preserve strict Wordle rules on repeat-letter targets.
