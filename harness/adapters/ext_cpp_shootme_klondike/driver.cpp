// open-tas-bench driver for ShootMe/Klondike-Solver (MIT, commit 40c8bf93c0a6)
// Links directly against unmodified upstream: Card.cpp Move.cpp Pile.cpp Random.cpp Solitaire.cpp
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>
#include "Solitaire.h"

using namespace std;

static string json_escape(const string &s) {
    string out;
    out.reserve(s.size() + 16);
    for (unsigned char c : s) {
        if (c == '"') out += "\\\"";
        else if (c == '\\') out += "\\\\";
        else if (c == '\n') out += "\\n";
        else if (c == '\r') out += "\\r";
        else if (c == '\t') out += "\\t";
        else if (c >= 32) out += static_cast<char>(c);
    }
    return out;
}

static vector<string> split_ws(const string &s) {
    vector<string> tokens;
    istringstream iss(s);
    string tok;
    while (iss >> tok) tokens.push_back(tok);
    return tokens;
}

static const char* result_name(SolveResult r) {
    switch (r) {
        case SolvedMinimal: return "SolvedMinimal";
        case SolvedMayNotBeMinimal: return "SolvedMayNotBeMinimal";
        case Impossible: return "Impossible";
        case CouldNotComplete: return "CouldNotComplete";
        default: return "Unknown";
    }
}

int main(int argc, char *argv[]) {
    string deal_id = "";
    string deal_type = "game"; // "game" or "deck"
    int seed = 1;
    string deck_str = "";
    int draw_count = 1;
    string mode = "tas"; // "baseline" or "tas"
    int max_states = 0;

    for (int i = 1; i < argc; i++) {
        string a = argv[i];
        if (a == "--deal-id" && i + 1 < argc) deal_id = argv[++i];
        else if (a == "--game" && i + 1 < argc) { deal_type = "game"; seed = atoi(argv[++i]); }
        else if (a == "--deck" && i + 1 < argc) { deal_type = "deck"; deck_str = argv[++i]; }
        else if (a == "--draw" && i + 1 < argc) draw_count = atoi(argv[++i]);
        else if (a == "--mode" && i + 1 < argc) mode = argv[++i];
        else if (a == "--states" && i + 1 < argc) max_states = atoi(argv[++i]);
        else {
            cerr << "Unknown arg: " << a << "\n";
            return 2;
        }
    }

    if (draw_count < 1 || draw_count > 12) {
        cerr << "Invalid draw count: " << draw_count << "\n";
        return 2;
    }

    Solitaire s;
    s.Initialize();
    s.SetDrawCount(draw_count);
    if (deal_type == "deck") {
        if (!s.LoadSolitaire(deck_str)) {
            cerr << "Invalid deck string\n";
            return 3;
        }
    } else {
        s.Shuffle1(seed);
    }
    s.ResetGame();

    string initial_diagram = s.GameDiagram();
    string canonical_deck = s.GetSolitaire();

    SolveResult result = CouldNotComplete;
    int passes_run = 0;

    if (mode == "baseline") {
        int cap = (max_states > 0) ? max_states : 150;
        result = s.SolveFast(cap, 0, 0);
        passes_run = 1;
    } else if (mode == "tas") {
        int cap = (max_states > 0) ? max_states : 200000;
        // Exact upstream 3-pass /FAST strategy from KlondikeSolver.cpp
        int bestCount = 512;
        int bestFoundation = 0;
        result = s.SolveFast(cap, 0, 0);
        passes_run = 1;
        if (result == SolvedMinimal || result == SolvedMayNotBeMinimal) {
            bestCount = s.MovesMadeNormalizedCount();
        }
        bestFoundation = s.FoundationCount();
        Solitaire best = s;
        SolveResult bestResult = result;

        s.ResetGame();
        SolveResult r2 = s.SolveFast(cap, 0, 4);
        passes_run = 2;
        if ((r2 == SolvedMinimal || r2 == SolvedMayNotBeMinimal) && s.MovesMadeNormalizedCount() < bestCount) {
            best = s; bestResult = r2; bestCount = s.MovesMadeNormalizedCount(); bestFoundation = s.FoundationCount();
        } else if (s.FoundationCount() > bestFoundation) {
            best = s; bestResult = r2; bestFoundation = s.FoundationCount();
        }

        s.ResetGame();
        SolveResult r3 = s.SolveFast(cap, 1, 4);
        passes_run = 3;
        if ((r3 == SolvedMinimal || r3 == SolvedMayNotBeMinimal) && s.MovesMadeNormalizedCount() < bestCount) {
            best = s; bestResult = r3; bestCount = s.MovesMadeNormalizedCount(); bestFoundation = s.FoundationCount();
        } else if (s.FoundationCount() > bestFoundation) {
            best = s; bestResult = r3; bestFoundation = s.FoundationCount();
        }

        s = best;
        result = bestResult;
        if (bestFoundation == 52) result = SolvedMayNotBeMinimal;
    } else {
        cerr << "Invalid mode: " << mode << "\n";
        return 2;
    }

    int foundation = s.FoundationCount();
    int norm_moves = s.MovesMadeNormalizedCount();
    int raw_moves = s.MovesMadeCount();
    string moves_str = s.MovesMade();
    vector<string> actions = split_ws(moves_str);
    bool solved = (foundation == 52);

    // Deterministic replay verification from initial state
    int replay_foundation = -1;
    bool replay_ok = false;
    string final_diagram;
    {
        Solitaire r;
        r.Initialize();
        r.SetDrawCount(draw_count);
        if (deal_type == "deck") r.LoadSolitaire(deck_str);
        else r.Shuffle1(seed);
        r.ResetGame();
        for (int i = 0; i < raw_moves; i++) {
            r.MakeMove(s[i]);
        }
        replay_foundation = r.FoundationCount();
        replay_ok = (replay_foundation == foundation);
        final_diagram = r.GameDiagram();
    }

    cout << "{";
    cout << "\"deal_id\":\"" << json_escape(deal_id) << "\",";
    cout << "\"deal_type\":\"" << json_escape(deal_type) << "\",";
    cout << "\"seed\":" << seed << ",";
    cout << "\"draw_count\":" << draw_count << ",";
    cout << "\"mode\":\"" << json_escape(mode) << "\",";
    cout << "\"max_states\":" << ((max_states > 0) ? max_states : (mode == "baseline" ? 150 : 200000)) << ",";
    cout << "\"passes_run\":" << passes_run << ",";
    cout << "\"status\":\"" << result_name(result) << "\",";
    cout << "\"solved\":" << (solved ? "true" : "false") << ",";
    cout << "\"foundation_cards\":" << foundation << ",";
    cout << "\"replay_foundation_cards\":" << replay_foundation << ",";
    cout << "\"replay_ok\":" << (replay_ok ? "true" : "false") << ",";
    cout << "\"moves_normalized\":" << norm_moves << ",";
    cout << "\"moves_raw\":" << raw_moves << ",";
    cout << "\"canonical_deck\":\"" << json_escape(canonical_deck) << "\",";
    cout << "\"initial_diagram\":\"" << json_escape(initial_diagram) << "\",";
    cout << "\"final_diagram\":\"" << json_escape(final_diagram) << "\",";
    cout << "\"actions\":[";
    for (size_t i = 0; i < actions.size(); i++) {
        if (i) cout << ",";
        cout << "\"" << json_escape(actions[i]) << "\"";
    }
    cout << "]}\n";
    return 0;
}
