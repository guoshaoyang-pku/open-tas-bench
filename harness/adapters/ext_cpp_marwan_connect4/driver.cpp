#define main upstream_main
#include "main.cpp"
#undef main

#include <cstdlib>
#include <iostream>
#include <string>
#include <vector>

namespace {

constexpr int CENTER_ORDER[COLS] = {3, 4, 2, 5, 1, 6, 0};

struct PosSpec {
  const char* id;
  const char* desc;
  const char* seq; // 1-based column digits, odd length -> 'O' (AI agent) to move
};

// 8 diverse deterministic Connect 4 openings (13-17 plies, odd length -> 'O' to move)
const std::vector<PosSpec> kPositions = {
    {"pos01_center_stack", "Balanced center-column battle with flanking tension", "4433554226635"},
    {"pos02_wing_attack", "Center-column attack with open wings", "4433554226613"},
    {"pos03_right_defense", "Right-wing pressure with staggered center heights", "4455664356473"},
    {"pos04_diag_weave_a", "Low-profile diagonal threat weaving across columns 2-6", "3454352463524"},
    {"pos05_diag_weave_b", "Mirror-shifted diagonal weave with edge tension", "3454352463521"},
    {"pos06_flat_midgame", "Broad flat base spanning all 7 columns", "1234567123456"},
    {"pos07_low_tactic", "Alternating-column low tactical structure", "1357246135724"},
    {"pos08_deep_fork", "Deep 17-ply center-heavy tactical structure", "44335542266354173"},
};

static std::string serializeBoard(char b[ROWS][COLS]) {
  std::string out;
  out.reserve(ROWS * (COLS + 1));
  for (int r = 0; r < ROWS; ++r) {
    for (int c = 0; c < COLS; ++c) {
      char ch = b[r][c];
      out.push_back(ch == ' ' ? '.' : ch);
    }
    if (r + 1 < ROWS) out.push_back('/');
  }
  return out;
}

static int findImmediateWin(char b[ROWS][COLS], char piece) {
  for (int i = 0; i < COLS; ++i) {
    int col = CENTER_ORDER[i];
    int row = getNextOpenRow(b, col);
    if (row == -1) continue;
    b[row][col] = piece;
    bool won = checkWin(b, piece);
    b[row][col] = ' ';
    if (won) return col;
  }
  return -1;
}

static bool createsImmediateWinFor(char b[ROWS][COLS], int col, char opp) {
  int row = getNextOpenRow(b, col);
  if (row == -1) return true;
  b[row][col] = opp;
  bool won = checkWin(b, opp);
  b[row][col] = ' ';
  return won;
}

static int chooseOpponentTactical(char b[ROWS][COLS]) {
  // Fixed deterministic opponent playing 'X':
  // 1) Take immediate win, 2) Block immediate 'O' win,
  // 3) Avoid gifting an immediate win above the played square + center preference.
  int winCol = findImmediateWin(b, 'X');
  if (winCol != -1) return winCol;

  int blockCol = findImmediateWin(b, 'O');
  if (blockCol != -1) return blockCol;

  int bestCol = -1;
  int bestScore = INT_MIN;
  for (int i = 0; i < COLS; ++i) {
    int col = CENTER_ORDER[i];
    int row = getNextOpenRow(b, col);
    if (row == -1) continue;

    b[row][col] = 'X';
    int oppThreats = countThreats(b, 'O');
    int selfThreats = countThreats(b, 'X');
    bool safeAbove = true;
    int aboveRow = getNextOpenRow(b, col);
    if (aboveRow != -1) {
      safeAbove = !createsImmediateWinFor(b, col, 'O');
    }
    b[row][col] = ' ';

    int score = (safeAbove ? 1000 : 0) - oppThreats * 120 + selfThreats * 25 + (3 - std::abs(col - 3)) * 5;
    if (score > bestScore) {
      bestScore = score;
      bestCol = col;
    }
  }
  if (bestCol != -1) return bestCol;
  for (int col = 0; col < COLS; ++col) {
    if (getNextOpenRow(b, col) != -1) return col;
  }
  return -1;
}

static int chooseBaseline(char b[ROWS][COLS], int& scoreOut, size_t& memoDeltaOut) {
  // Shallow baseline agent playing 'O': immediate win/block + upstream minimax at depth 1.
  size_t before = memo.size();
  int winCol = findImmediateWin(b, 'O');
  if (winCol != -1) {
    scoreOut = 1000000;
    memoDeltaOut = memo.size() >= before ? memo.size() - before : 0;
    return winCol;
  }
  int blockCol = findImmediateWin(b, 'X');
  if (blockCol != -1) {
    scoreOut = 0;
    memoDeltaOut = memo.size() >= before ? memo.size() - before : 0;
    return blockCol;
  }
  char boardCopy[ROWS][COLS];
  for (int r = 0; r < ROWS; ++r)
    for (int c = 0; c < COLS; ++c) boardCopy[r][c] = b[r][c];
  std::pair<int, int> res = minimax(boardCopy, 1, INT_MIN, INT_MAX, true, false, 1);
  scoreOut = res.second;
  memoDeltaOut = memo.size() >= before ? memo.size() - before : 0;
  if (res.first >= 0 && getNextOpenRow(b, res.first) != -1) return res.first;
  for (int c = 0; c < COLS; ++c) {
    if (getNextOpenRow(b, c) != -1) return c;
  }
  return -1;
}

static int chooseTasSolver(char b[ROWS][COLS], int baseDepth, int& scoreOut, size_t& memoDeltaOut, int& usedDepthOut) {
  // Upstream MarwanArafa/Connect-4 alpha-beta solver with adaptive depth + memoization.
  size_t before = memo.size();
  usedDepthOut = getAdaptiveDepth(b, baseDepth);

  int winCol = findImmediateWin(b, 'O');
  if (winCol != -1) {
    scoreOut = 1000000 + usedDepthOut;
    memoDeltaOut = memo.size() >= before ? memo.size() - before : 0;
    return winCol;
  }
  int blockCol = findImmediateWin(b, 'X');
  if (blockCol != -1) {
    scoreOut = 0;
    memoDeltaOut = memo.size() >= before ? memo.size() - before : 0;
    return blockCol;
  }

  char boardCopy[ROWS][COLS];
  for (int r = 0; r < ROWS; ++r)
    for (int c = 0; c < COLS; ++c) boardCopy[r][c] = b[r][c];

  std::pair<int, int> res = minimax(boardCopy, usedDepthOut, INT_MIN, INT_MAX, true, false, usedDepthOut);
  scoreOut = res.second;
  memoDeltaOut = memo.size() >= before ? memo.size() - before : 0;
  if (res.first >= 0 && getNextOpenRow(b, res.first) != -1) return res.first;
  for (int c = 0; c < COLS; ++c) {
    if (getNextOpenRow(b, c) != -1) return c;
  }
  return -1;
}

static std::string jsonEscape(const std::string& s) {
  std::string out;
  out.reserve(s.size());
  for (char ch : s) {
    if (ch == '\\' || ch == '"') {
      out.push_back('\\');
      out.push_back(ch);
    } else if (ch == '\n') {
      out += "\\n";
    } else {
      out.push_back(ch);
    }
  }
  return out;
}

static int runMatch(const PosSpec& spec, const std::string& policy, int tasDepth) {
  initBoard();
  memo.clear();

  std::string seq = spec.seq;
  for (size_t i = 0; i < seq.size(); ++i) {
    int col = seq[i] - '1';
    if (col < 0 || col >= COLS) {
      std::cerr << "Invalid column in opening " << spec.id << " at " << i << "\n";
      return 4;
    }
    char player = (i % 2 == 0) ? 'X' : 'O';
    if (!dropPiece(col, player)) {
      std::cerr << "Illegal drop in opening " << spec.id << " at " << i << "\n";
      return 4;
    }
    if (checkWin(board, player)) {
      std::cerr << "Opening already won before play: " << spec.id << " at " << i << "\n";
      return 4;
    }
  }

  std::vector<int> actions;
  std::vector<int> movePlayers; // 1 = agent ('O'), 2 = opponent ('X')
  std::vector<int> moveScores;
  std::vector<size_t> moveMemoDelta;
  std::vector<int> moveDepths;

  char current = (seq.size() % 2 == 0) ? 'X' : 'O';
  int winner = 0; // 0 = draw, 1 = agent ('O'), 2 = opp ('X')
  int movesPlayed = static_cast<int>(seq.size());
  int maxMoves = ROWS * COLS;

  while (movesPlayed < maxMoves) {
    int col = -1;
    int score = 0;
    size_t memoDelta = 0;
    int usedDepth = 0;

    if (current == 'O') {
      if (policy == "baseline") {
        usedDepth = 1;
        col = chooseBaseline(board, score, memoDelta);
      } else if (policy == "tas_solver") {
        col = chooseTasSolver(board, tasDepth, score, memoDelta, usedDepth);
      } else {
        std::cerr << "Unknown policy: " << policy << "\n";
        return 5;
      }
      movePlayers.push_back(1);
    } else {
      col = chooseOpponentTactical(board);
      movePlayers.push_back(2);
    }

    if (col < 0 || !dropPiece(col, current)) {
      break;
    }

    movesPlayed++;
    actions.push_back(col + 1); // 1-based column matching upstream UI
    moveScores.push_back(score);
    moveMemoDelta.push_back(memoDelta);
    moveDepths.push_back(usedDepth);

    if (checkWin(board, current)) {
      winner = (current == 'O') ? 1 : 2;
      break;
    }
    current = (current == 'X') ? 'O' : 'X';
  }

  std::string outcome = (winner == 1) ? "win" : ((winner == 2) ? "loss" : "draw");
  int finalScore = (winner == 1) ? 100 : ((winner == 2) ? -100 : 0);
  bool solved = (winner == 1);

  std::cout << "{";
  std::cout << "\"pos_id\":\"" << jsonEscape(spec.id) << "\",";
  std::cout << "\"pos_desc\":\"" << jsonEscape(spec.desc) << "\",";
  std::cout << "\"opening_seq\":\"" << jsonEscape(seq) << "\",";
  std::cout << "\"opening_plies\":" << seq.size() << ",";
  std::cout << "\"board_width\":" << COLS << ",";
  std::cout << "\"board_height\":" << ROWS << ",";
  std::cout << "\"tas_depth\":" << tasDepth << ",";
  std::cout << "\"winner\":" << winner << ",";
  std::cout << "\"outcome\":\"" << outcome << "\",";
  std::cout << "\"solved\":" << (solved ? "true" : "false") << ",";
  std::cout << "\"final_score\":" << finalScore << ",";
  std::cout << "\"frames_or_moves\":" << actions.size() << ",";
  std::cout << "\"memo_entries_end\":" << memo.size() << ",";
  std::cout << "\"final_board\":\"" << jsonEscape(serializeBoard(board)) << "\",";

  std::cout << "\"actions\":[";
  for (size_t i = 0; i < actions.size(); ++i) {
    if (i) std::cout << ",";
    std::cout << actions[i];
  }
  std::cout << "],";

  std::cout << "\"move_players\":[";
  for (size_t i = 0; i < movePlayers.size(); ++i) {
    if (i) std::cout << ",";
    std::cout << movePlayers[i];
  }
  std::cout << "],";

  std::cout << "\"move_scores\":[";
  for (size_t i = 0; i < moveScores.size(); ++i) {
    if (i) std::cout << ",";
    std::cout << moveScores[i];
  }
  std::cout << "],";

  std::cout << "\"move_memo_delta\":[";
  for (size_t i = 0; i < moveMemoDelta.size(); ++i) {
    if (i) std::cout << ",";
    std::cout << moveMemoDelta[i];
  }
  std::cout << "],";

  std::cout << "\"move_depths\":[";
  for (size_t i = 0; i < moveDepths.size(); ++i) {
    if (i) std::cout << ",";
    std::cout << moveDepths[i];
  }
  std::cout << "]}\n";
  return 0;
}

} // namespace

int main(int argc, char** argv) {
  if (argc < 3) {
    std::cerr << "Usage: " << argv[0] << " <pos_id|probe> <baseline|tas_solver> [tas_depth]\n";
    return 2;
  }
  std::string posId = argv[1];
  std::string policy = argv[2];
  int tasDepth = (argc >= 4) ? std::atoi(argv[3]) : 6;

  if (posId == "probe") {
    for (const auto& spec : kPositions) {
      int rc = runMatch(spec, policy, tasDepth);
      if (rc != 0) return rc;
    }
    return 0;
  }

  for (const auto& spec : kPositions) {
    if (posId == spec.id) {
      return runMatch(spec, policy, tasDepth);
    }
  }
  std::cerr << "Unknown pos_id: " << posId << "\n";
  return 3;
}
