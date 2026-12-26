/* Headless FreeCell driver & TAS solver for nielssp/csol (MIT).
 * Uses unmodified upstream src/card.c and src/game.c to construct rules,
 * deal cards, verify every emitted action via legal_move_stack(), and
 * determine final win/loss via check_win_condition().
 *
 * Usage:
 *   ./csol_driver <deal_number> <policy> [max_nodes]
 *   policy: baseline_greedy | tas_best_first
 */

#include "card.h"
#include "game.h"

#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Card encoding for fast internal search:
 * suit: 0=H (red), 1=D (red), 2=S (black), 3=C (black)
 * rank: 1..13 (Ace..King)
 * card byte: (suit << 4) | rank   (0 = empty)
 */
#define MK_CARD(s, r) ((uint8_t)(((s) << 4) | (r)))
#define C_SUIT(c) (((c) >> 4) & 3)
#define C_RANK(c) ((c) & 0x0F)
#define C_RED(c) (C_SUIT(c) < 2)
#define C_COLOR(c) (C_SUIT(c) >> 1) /* 0=red, 1=black */

static const char *SUIT_CHAR = "HDSC";
static const char *RANK_CHAR = "?A23456789TJQK";

static char csol_suit_from_idx(int s) {
  switch (s) {
    case 0: return HEART;
    case 1: return DIAMOND;
    case 2: return SPADE;
    default: return CLUB;
  }
}

static int idx_from_csol_suit(char s) {
  if (s == HEART) return 0;
  if (s == DIAMOND) return 1;
  if (s == SPADE) return 2;
  return 3;
}

/* Move encoding:
 * src: 0..3 = free cells, 4..11 = tableau cols 0..7
 * dst: 0..3 = free cells, 4..11 = tableau cols 0..7, 12 = foundation
 * count: number of cards moved (1 for single card / free cell / foundation)
 */
typedef struct {
  uint8_t src;
  uint8_t dst;
  uint8_t count;
} Move;

typedef struct {
  uint8_t fc[4];
  uint8_t fnd[4]; /* top rank placed in each suit foundation (0..13) */
  uint8_t col[8][20];
  uint8_t len[8];
} State;

static uint32_t ms_seed = 0;
static int ms_rand(void) {
  ms_seed = ms_seed * 214013u + 2531011u;
  return (int)((ms_seed >> 16) & 0x7FFFu);
}

/* Standard Microsoft FreeCell deal order (0..51 -> 8 columns round-robin).
 * Matches upstream csol FreeCell rule: cols 0..3 get 7 cards, cols 4..7 get 6 cards.
 * Note: csol's deal_pile deals sequentially into each pile, so we fill the
 * deck linked list in the exact pile order (col0[0..6], col1[0..6], ...).
 */
static void make_deal(int deal_num, State *out_state, uint8_t deal_order[52]) {
  int deck[52];
  /* Microsoft FreeCell canonical suit order: C, D, H, S for each rank A..K */
  static const int ms_suit[4] = {3, 1, 0, 2};
  for (int i = 0; i < 52; i++) {
    int rank = (i / 4) + 1;
    int suit = ms_suit[i % 4];
    deck[i] = MK_CARD(suit, rank);
  }
  ms_seed = (uint32_t)deal_num;
  uint8_t round_robin[52];
  int rem = 52;
  for (int i = 0; i < 52; i++) {
    int idx = ms_rand() % rem;
    round_robin[i] = (uint8_t)deck[idx];
    deck[idx] = deck[rem - 1];
    rem--;
  }

  memset(out_state, 0, sizeof(*out_state));
  for (int i = 0; i < 52; i++) {
    int col = i % 8;
    out_state->col[col][out_state->len[col]++] = round_robin[i];
  }

  int pos = 0;
  for (int c = 0; c < 8; c++) {
    for (int j = 0; j < out_state->len[c]; j++) {
      deal_order[pos++] = out_state->col[c][j];
    }
  }
}

static int fnd_total(const State *s) {
  return s->fnd[0] + s->fnd[1] + s->fnd[2] + s->fnd[3];
}

static int free_cell_count(const State *s) {
  int n = 0;
  for (int i = 0; i < 4; i++) if (s->fc[i] == 0) n++;
  return n;
}

static int empty_col_count(const State *s) {
  int n = 0;
  for (int i = 0; i < 8; i++) if (s->len[i] == 0) n++;
  return n;
}

static int can_stack_on(uint8_t card, uint8_t target) {
  return C_COLOR(card) != C_COLOR(target) && C_RANK(card) + 1 == C_RANK(target);
}

static int is_safe_fnd(const State *s, uint8_t card) {
  int r = C_RANK(card);
  int color = C_COLOR(card);
  if (r <= 2) return 1;
  int opp0 = color == 0 ? 2 : 0;
  int opp1 = opp0 + 1;
  int min_opp = s->fnd[opp0] < s->fnd[opp1] ? s->fnd[opp0] : s->fnd[opp1];
  return min_opp >= r - 1;
}

static void apply_move_fast(State *s, Move m) {
  if (m.dst == 12) {
    uint8_t card;
    if (m.src < 4) {
      card = s->fc[m.src];
      s->fc[m.src] = 0;
    } else {
      int c = m.src - 4;
      card = s->col[c][--s->len[c]];
    }
    s->fnd[C_SUIT(card)] = (uint8_t)C_RANK(card);
    return;
  }

  if (m.src < 4) {
    uint8_t card = s->fc[m.src];
    s->fc[m.src] = 0;
    if (m.dst < 4) {
      s->fc[m.dst] = card;
    } else {
      int dc = m.dst - 4;
      s->col[dc][s->len[dc]++] = card;
    }
    return;
  }

  int sc = m.src - 4;
  if (m.dst < 4) {
    s->fc[m.dst] = s->col[sc][--s->len[sc]];
  } else {
    int dc = m.dst - 4;
    int start = s->len[sc] - m.count;
    for (int i = 0; i < m.count; i++) {
      s->col[dc][s->len[dc]++] = s->col[sc][start + i];
    }
    s->len[sc] = (uint8_t)start;
  }
}

/* Auto-move strictly safe foundation cards, appending to out_moves if requested. */
static int auto_safe(State *s, Move *out_moves, int *move_len, int max_moves) {
  int moved = 0;
  for (;;) {
    int progress = 0;
    for (int i = 0; i < 4; i++) {
      uint8_t c = s->fc[i];
      if (c && C_RANK(c) == s->fnd[C_SUIT(c)] + 1 && is_safe_fnd(s, c)) {
        Move m = {(uint8_t)i, 12, 1};
        apply_move_fast(s, m);
        if (out_moves && *move_len < max_moves) out_moves[(*move_len)++] = m;
        moved++;
        progress = 1;
      }
    }
    for (int c = 0; c < 8; c++) {
      if (s->len[c] > 0) {
        uint8_t card = s->col[c][s->len[c] - 1];
        if (C_RANK(card) == s->fnd[C_SUIT(card)] + 1 && is_safe_fnd(s, card)) {
          Move m = {(uint8_t)(4 + c), 12, 1};
          apply_move_fast(s, m);
          if (out_moves && *move_len < max_moves) out_moves[(*move_len)++] = m;
          moved++;
          progress = 1;
        }
      }
    }
    if (!progress) break;
  }
  return moved;
}

static uint64_t hash_state(const State *s) {
  /* Canonical FNV-1a 64-bit hash with sorted free cells and sorted columns */
  uint8_t fc_s[4];
  memcpy(fc_s, s->fc, 4);
  for (int i = 0; i < 4; i++) {
    for (int j = i + 1; j < 4; j++) {
      if (fc_s[j] < fc_s[i]) {
        uint8_t t = fc_s[i]; fc_s[i] = fc_s[j]; fc_s[j] = t;
      }
    }
  }
  int ord[8] = {0,1,2,3,4,5,6,7};
  for (int i = 0; i < 8; i++) {
    for (int j = i + 1; j < 8; j++) {
      int a = ord[i], b = ord[j];
      int cmp = (int)s->len[b] - (int)s->len[a];
      if (cmp == 0) cmp = memcmp(s->col[b], s->col[a], s->len[a]);
      if (cmp < 0) {
        int t = ord[i]; ord[i] = ord[j]; ord[j] = t;
      }
    }
  }
  uint64_t h = 14695981039346656037ULL;
  for (int i = 0; i < 4; i++) { h ^= s->fnd[i]; h *= 1099511628211ULL; }
  for (int i = 0; i < 4; i++) { h ^= fc_s[i]; h *= 1099511628211ULL; }
  for (int i = 0; i < 8; i++) {
    int c = ord[i];
    h ^= (uint64_t)(s->len[c] + 0xA0); h *= 1099511628211ULL;
    for (int j = 0; j < s->len[c]; j++) {
      h ^= s->col[c][j]; h *= 1099511628211ULL;
    }
  }
  return h;
}

/* Generate legal moves strictly compliant with upstream csol FreeCell MOVE_ONE rule:
 * moving k cards (k >= 1) requires (k - 1) <= free_cells(piles) and valid alternating sequence.
 */
static int gen_moves(const State *s, Move *out, int max_out) {
  int n = 0;
  int fc = free_cell_count(s);

  /* 1. Moves to foundation */
  for (int i = 0; i < 4; i++) {
    uint8_t c = s->fc[i];
    if (c && C_RANK(c) == s->fnd[C_SUIT(c)] + 1) {
      if (n < max_out) out[n++] = (Move){(uint8_t)i, 12, 1};
    }
  }
  for (int sc = 0; sc < 8; sc++) {
    if (s->len[sc] > 0) {
      uint8_t card = s->col[sc][s->len[sc] - 1];
      if (C_RANK(card) == s->fnd[C_SUIT(card)] + 1) {
        if (n < max_out) out[n++] = (Move){(uint8_t)(4 + sc), 12, 1};
      }
    }
  }

  int first_empty_col = -1;
  for (int dc = 0; dc < 8; dc++) {
    if (s->len[dc] == 0) { first_empty_col = dc; break; }
  }
  int first_empty_fc = -1;
  for (int i = 0; i < 4; i++) {
    if (s->fc[i] == 0) { first_empty_fc = i; break; }
  }

  /* 2. Free cell to tableau */
  for (int i = 0; i < 4; i++) {
    uint8_t c = s->fc[i];
    if (!c) continue;
    for (int dc = 0; dc < 8; dc++) {
      if (s->len[dc] == 0) {
        if (dc == first_empty_col && n < max_out)
          out[n++] = (Move){(uint8_t)i, (uint8_t)(4 + dc), 1};
      } else if (can_stack_on(c, s->col[dc][s->len[dc] - 1])) {
        if (n < max_out) out[n++] = (Move){(uint8_t)i, (uint8_t)(4 + dc), 1};
      }
    }
  }

  /* 3. Tableau to tableau (single or legal csol supermove: k-1 <= free_cells) */
  for (int sc = 0; sc < 8; sc++) {
    int L = s->len[sc];
    if (L == 0) continue;
    int max_k = fc + 1;
    if (max_k > L) max_k = L;
    int run = 1;
    while (run < max_k && can_stack_on(s->col[sc][L - run], s->col[sc][L - run - 1])) {
      run++;
    }
    for (int k = run; k >= 1; k--) {
      uint8_t lead = s->col[sc][L - k];
      for (int dc = 0; dc < 8; dc++) {
        if (dc == sc) continue;
        if (s->len[dc] == 0) {
          /* Skip moving an entire column to an empty column (no-op symmetry) */
          if (dc == first_empty_col && k < L) {
            if (n < max_out) out[n++] = (Move){(uint8_t)(4 + sc), (uint8_t)(4 + dc), (uint8_t)k};
          }
        } else if (can_stack_on(lead, s->col[dc][s->len[dc] - 1])) {
          if (n < max_out) out[n++] = (Move){(uint8_t)(4 + sc), (uint8_t)(4 + dc), (uint8_t)k};
        }
      }
    }
  }

  /* 4. Tableau to first empty free cell */
  if (first_empty_fc >= 0) {
    for (int sc = 0; sc < 8; sc++) {
      if (s->len[sc] > 0) {
        if (n < max_out) out[n++] = (Move){(uint8_t)(4 + sc), (uint8_t)first_empty_fc, 1};
      }
    }
  }

  return n;
}

/* Simple greedy baseline: no backtracking, capped at 250 moves.
 * Prefers: foundation > tableau build (non-empty) > empty col > free cell.
 * Avoids revisiting hashes to prevent immediate 2-cycles.
 */
static int run_baseline_greedy(const State *init, Move *out_moves, int max_moves, int *nodes_out) {
  State cur = *init;
  int move_len = 0;
  uint64_t seen[512];
  int n_seen = 0;
  seen[n_seen++] = hash_state(&cur);

  while (move_len < max_moves && fnd_total(&cur) < 52) {
    Move cand[128];
    int nc = gen_moves(&cur, cand, 128);
    int best_i = -1;
    int best_prio = -1000000;

    for (int i = 0; i < nc; i++) {
      Move m = cand[i];
      State nxt = cur;
      apply_move_fast(&nxt, m);
      uint64_t h = hash_state(&nxt);
      int dup = 0;
      for (int k = 0; k < n_seen; k++) {
        if (seen[k] == h) { dup = 1; break; }
      }
      if (dup) continue;

      int prio = 0;
      if (m.dst == 12) {
        prio = 10000 - C_RANK(m.src < 4 ? cur.fc[m.src] : cur.col[m.src - 4][cur.len[m.src - 4] - 1]);
      } else if (m.dst >= 4 && m.dst < 12) {
        int dc = m.dst - 4;
        if (cur.len[dc] > 0) {
          prio = 500 + m.count * 20;
          if (m.src < 4) prio += 100; /* freeing a cell is good */
        } else {
          prio = 100 + m.count * 5;
        }
      } else {
        prio = -50;
      }
      if (prio > best_prio) {
        best_prio = prio;
        best_i = i;
      }
    }

    if (best_i < 0) break;
    apply_move_fast(&cur, cand[best_i]);
    out_moves[move_len++] = cand[best_i];
    if (n_seen < 512) seen[n_seen++] = hash_state(&cur);
  }
  *nodes_out = move_len;
  return move_len;
}

/* --- Best-First Search with Transposition Table & Safe-Move Pruning --- */
#define HT_SIZE (1 << 20) /* 1M slots */
#define HT_MASK (HT_SIZE - 1)
#define MAX_NODES 450000
#define MAX_SEQ_OUT 1024

typedef struct {
  State s;
  int parent;
  Move move;      /* move from parent to this state (before auto-safe moves) */
  uint16_t depth; /* number of explicit search moves */
  int score;      /* lower is better */
} Node;

typedef struct {
  int node_idx;
  int score;
  uint32_t tie;
} HeapItem;

static Node *nodes = NULL;
static int n_nodes = 0;
static uint64_t *ht_keys = NULL;
static uint8_t *ht_used = NULL;
static HeapItem *heap = NULL;
static int heap_sz = 0;

static int ht_insert(uint64_t key) {
  uint32_t idx = (uint32_t)(key & HT_MASK);
  while (ht_used[idx]) {
    if (ht_keys[idx] == key) return 0; /* already present */
    idx = (idx + 1) & HT_MASK;
  }
  ht_used[idx] = 1;
  ht_keys[idx] = key;
  return 1;
}

static void heap_push(HeapItem item) {
  int i = heap_sz++;
  heap[i] = item;
  while (i > 0) {
    int p = (i - 1) >> 1;
    if (heap[p].score < heap[i].score ||
        (heap[p].score == heap[i].score && heap[p].tie <= heap[i].tie)) break;
    HeapItem t = heap[p]; heap[p] = heap[i]; heap[i] = t;
    i = p;
  }
}

static HeapItem heap_pop(void) {
  HeapItem top = heap[0];
  heap[0] = heap[--heap_sz];
  int i = 0;
  for (;;) {
    int l = 2 * i + 1, r = 2 * i + 2, best = i;
    if (l < heap_sz && (heap[l].score < heap[best].score ||
        (heap[l].score == heap[best].score && heap[l].tie < heap[best].tie))) best = l;
    if (r < heap_sz && (heap[r].score < heap[best].score ||
        (heap[r].score == heap[best].score && heap[r].tie < heap[best].tie))) best = r;
    if (best == i) break;
    HeapItem t = heap[i]; heap[i] = heap[best]; heap[best] = t;
    i = best;
  }
  return top;
}

/* Heuristic: lower is better.
 * Strongly rewards foundations cleared, free cells, empty columns, and
 * ordered runs; penalizes buried low cards (cards needed soon by foundations).
 */
static int eval_state(const State *s, int depth) {
  int placed = fnd_total(s);
  int rem = 52 - placed;
  int buried = 0;
  int ordered = 0;

  for (int c = 0; c < 8; c++) {
    int L = s->len[c];
    for (int j = 0; j < L; j++) {
      uint8_t card = s->col[c][j];
      int suit = C_SUIT(card);
      int rank = C_RANK(card);
      int above = L - 1 - j;
      if (rank == s->fnd[suit] + 1) buried += above * 3;
      else if (rank == s->fnd[suit] + 2) buried += above;
      if (j > 0 && can_stack_on(card, s->col[c][j - 1])) ordered++;
    }
  }

  int fc_used = 4 - free_cell_count(s);
  int ec = empty_col_count(s);
  /* Weighted greedy A*: emphasizes progress toward 52 foundations */
  return rem * 18 + buried * 2 + fc_used * 7 - ec * 9 - ordered * 2 + depth;
}

static int reconstruct_moves(int node_idx, Move *out_moves, int max_moves) {
  int stack[MAX_SEQ_OUT];
  int sp = 0;
  int cur = node_idx;
  while (cur > 0 && sp < MAX_SEQ_OUT) {
    stack[sp++] = cur;
    cur = nodes[cur].parent;
  }
  State sim = nodes[0].s;
  int move_len = 0;
  /* Re-emit initial safe moves from start if any were applied to root */
  for (int i = sp - 1; i >= 0; i--) {
    Move m = nodes[stack[i]].move;
    apply_move_fast(&sim, m);
    if (move_len < max_moves) out_moves[move_len++] = m;
    auto_safe(&sim, out_moves, &move_len, max_moves);
  }
  return move_len;
}

static int run_tas_best_first(const State *init, int max_nodes, Move *out_moves, int max_moves, int *nodes_out) {
  if (max_nodes > MAX_NODES) max_nodes = MAX_NODES;
  nodes = malloc((size_t)max_nodes * sizeof(Node));
  ht_keys = calloc(HT_SIZE, sizeof(uint64_t));
  ht_used = calloc(HT_SIZE, sizeof(uint8_t));
  heap = malloc((size_t)max_nodes * sizeof(HeapItem));
  if (!nodes || !ht_keys || !ht_used || !heap) {
    fprintf(stderr, "OOM in search\n");
    exit(2);
  }

  n_nodes = 0;
  heap_sz = 0;
  uint32_t tie_seq = 0;

  /* Apply safe foundation moves from the initial deal first */
  State root_s = *init;
  Move init_safe[64];
  int n_init_safe = 0;
  auto_safe(&root_s, init_safe, &n_init_safe, 64);

  nodes[n_nodes].s = root_s;
  nodes[n_nodes].parent = -1;
  nodes[n_nodes].move = (Move){0, 0, 0};
  nodes[n_nodes].depth = 0;
  nodes[n_nodes].score = eval_state(&root_s, 0);
  ht_insert(hash_state(&root_s));
  heap_push((HeapItem){0, nodes[0].score, tie_seq++});
  n_nodes++;

  int best_node = 0;
  int best_fnd = fnd_total(&root_s);
  int best_depth = 0;
  int expanded = 0;

  while (heap_sz > 0 && n_nodes < max_nodes) {
    HeapItem cur_item = heap_pop();
    int ci = cur_item.node_idx;
    State cur = nodes[ci].s;
    expanded++;

    int cf = fnd_total(&cur);
    if (cf > best_fnd || (cf == best_fnd && nodes[ci].depth < best_depth)) {
      best_fnd = cf;
      best_depth = nodes[ci].depth;
      best_node = ci;
    }
    if (cf == 52) break;

    Move cand[128];
    int nc = gen_moves(&cur, cand, 128);
    for (int i = 0; i < nc && n_nodes < max_nodes; i++) {
      State nxt = cur;
      apply_move_fast(&nxt, cand[i]);
      auto_safe(&nxt, NULL, NULL, 0);
      uint64_t h = hash_state(&nxt);
      if (!ht_insert(h)) continue;

      int ni = n_nodes++;
      nodes[ni].s = nxt;
      nodes[ni].parent = ci;
      nodes[ni].move = cand[i];
      nodes[ni].depth = (uint16_t)(nodes[ci].depth + 1);
      nodes[ni].score = eval_state(&nxt, nodes[ni].depth);
      heap_push((HeapItem){ni, nodes[ni].score, tie_seq++});
    }
  }

  /* Copy initial safe moves + reconstructed moves */
  int move_len = 0;
  for (int i = 0; i < n_init_safe && move_len < max_moves; i++) {
    out_moves[move_len++] = init_safe[i];
  }
  move_len += reconstruct_moves(best_node, out_moves + move_len, max_moves - move_len);
  *nodes_out = expanded;

  free(nodes);
  free(ht_keys);
  free(ht_used);
  free(heap);
  return move_len;
}

/* Build exact FreeCell Game struct matching games/freecell via upstream csol API */
static void add_rule(Game *g, GameRule *r) {
  if (!g->first_rule) {
    g->first_rule = g->last_rule = r;
  } else {
    g->last_rule->next = r;
    g->last_rule = r;
  }
}

static Game *build_csol_freecell(void) {
  Game *g = new_game();
  g->name = "freecell";
  g->title = "Freecell";
  /* 4 free cells */
  for (int i = 0; i < 4; i++) {
    GameRule *r = new_game_rule(RULE_CELL);
    r->x = (short)i;
    add_rule(g, r);
  }
  /* 4 foundations */
  for (int i = 0; i < 4; i++) {
    GameRule *r = new_game_rule(RULE_FOUNDATION);
    r->x = (short)(4 + i);
    r->first_rank = RANK_ACE;
    r->next_suit = SUIT_SAME;
    r->next_rank = RANK_UP;
    r->win_rank = RANK_KING;
    add_rule(g, r);
  }
  /* 4 tableau cols dealing 7 cards, 4 dealing 6 cards */
  for (int i = 0; i < 8; i++) {
    GameRule *r = new_game_rule(RULE_TABLEAU);
    r->x = (short)i;
    r->y = 1;
    r->deal = (short)(i < 4 ? 7 : 6);
    r->first_rank = RANK_ANY;
    r->next_suit = SUIT_DIFF_COLOR;
    r->next_rank = RANK_DOWN;
    r->move_group = MOVE_ONE;
    add_rule(g, r);
  }
  return g;
}

static Pile *pile_at(Pile *piles, int idx) {
  Pile *p = piles;
  for (int i = 0; i < idx && p; i++) p = p->next;
  return p;
}

static Card *card_k_from_top(Pile *p, int k) {
  Card *c = get_top(p->stack);
  for (int i = 1; i < k && c && !IS_BOTTOM(c); i++) {
    c = c->prev;
  }
  return c;
}

static int csol_fnd_count(Pile *piles) {
  int total = 0;
  for (int i = 4; i < 8; i++) {
    Pile *p = pile_at(piles, i);
    int n = count_stack(p->stack) - 1; /* exclude BOTTOM sentinel */
    if (n > 0) total += n;
  }
  return total;
}

static void format_state_csol(Pile *piles, char *buf, size_t cap) {
  size_t pos = 0;
  pos += (size_t)snprintf(buf + pos, cap - pos, "FC:");
  for (int i = 0; i < 4; i++) {
    Pile *p = pile_at(piles, i);
    Card *c = p->stack->next;
    if (c) {
      pos += (size_t)snprintf(buf + pos, cap - pos, "%c%c,",
                              RANK_CHAR[(int)c->rank], SUIT_CHAR[idx_from_csol_suit(c->suit)]);
    } else {
      pos += (size_t)snprintf(buf + pos, cap - pos, "--,");
    }
  }
  pos += (size_t)snprintf(buf + pos, cap - pos, "|FND:");
  for (int i = 4; i < 8; i++) {
    Pile *p = pile_at(piles, i);
    Card *top = get_top(p->stack);
    if (!IS_BOTTOM(top)) {
      pos += (size_t)snprintf(buf + pos, cap - pos, "%c%c,",
                              RANK_CHAR[(int)top->rank], SUIT_CHAR[idx_from_csol_suit(top->suit)]);
    } else {
      pos += (size_t)snprintf(buf + pos, cap - pos, "--,");
    }
  }
  pos += (size_t)snprintf(buf + pos, cap - pos, "|TAB:");
  for (int i = 8; i < 16; i++) {
    Pile *p = pile_at(piles, i);
    Card *c = p->stack->next;
    while (c && pos + 4 < cap) {
      pos += (size_t)snprintf(buf + pos, cap - pos, "%c%c",
                              RANK_CHAR[(int)c->rank], SUIT_CHAR[idx_from_csol_suit(c->suit)]);
      c = c->next;
    }
    if (i < 15 && pos + 2 < cap) buf[pos++] = '/';
  }
  buf[pos] = '\0';
}

static void format_action_str(Move m, char *buf, size_t cap) {
  char src_s[16], dst_s[16];
  if (m.src < 4) snprintf(src_s, sizeof(src_s), "cell%d", m.src);
  else snprintf(src_s, sizeof(src_s), "tab%d", m.src - 4);
  if (m.dst == 12) snprintf(dst_s, sizeof(dst_s), "fnd");
  else if (m.dst < 4) snprintf(dst_s, sizeof(dst_s), "cell%d", m.dst);
  else snprintf(dst_s, sizeof(dst_s), "tab%d", m.dst - 4);
  snprintf(buf, cap, "%s->%s:%d", src_s, dst_s, m.count);
}

int main(int argc, char **argv) {
  if (argc < 3) {
    fprintf(stderr, "Usage: %s <deal_number> <baseline_greedy|tas_best_first> [max_nodes]\n", argv[0]);
    return 1;
  }
  int deal_num = atoi(argv[1]);
  const char *policy = argv[2];
  int max_nodes = (argc >= 4) ? atoi(argv[3]) : 350000;

  State init_s;
  uint8_t deal_order[52];
  make_deal(deal_num, &init_s, deal_order);

  Move moves[MAX_SEQ_OUT];
  int n_moves = 0;
  int nodes_expanded = 0;

  if (strcmp(policy, "baseline_greedy") == 0) {
    n_moves = run_baseline_greedy(&init_s, moves, 250, &nodes_expanded);
  } else if (strcmp(policy, "tas_best_first") == 0) {
    n_moves = run_tas_best_first(&init_s, max_nodes, moves, MAX_SEQ_OUT, &nodes_expanded);
  } else {
    fprintf(stderr, "Unknown policy: %s\n", policy);
    return 1;
  }

  /* Verify EVERY emitted move directly on a fresh unmodified upstream csol Pile state */
  Game *game = build_csol_freecell();
  Card *deck = new_card(BOTTOM, 0);
  Card *prev = deck;
  for (int i = 0; i < 52; i++) {
    Card *c = new_card(csol_suit_from_idx(C_SUIT(deal_order[i])), (char)C_RANK(deal_order[i]));
    prev->next = c;
    c->prev = prev;
    prev = c;
  }
  move_counter = 0;
  game_score = 0;
  Pile *piles = deal_cards(game, deck);
  delete_stack(deck);

  for (int i = 0; i < n_moves; i++) {
    Move m = moves[i];
    int src_pile_idx = (m.src < 4) ? m.src : (8 + (m.src - 4));
    Pile *src_p = pile_at(piles, src_pile_idx);
    Card *src_card = card_k_from_top(src_p, m.count);
    int ok = 0;
    if (m.dst == 12) {
      ok = move_to_foundation(src_card, src_p, piles);
    } else {
      int dst_pile_idx = (m.dst < 4) ? m.dst : (8 + (m.dst - 4));
      Pile *dst_p = pile_at(piles, dst_pile_idx);
      ok = legal_move_stack(dst_p, src_card, src_p, piles);
    }
    if (!ok) {
      char abuf[64];
      format_action_str(m, abuf, sizeof(abuf));
      fprintf(stderr, "UPSTREAM CSOL REJECTED MOVE %d (%s): %s\n", i, abuf, get_move_error());
      clear_undo_history();
      delete_piles(piles);
      return 3;
    }
  }

  int fnd_cleared = csol_fnd_count(piles);
  int solved = check_win_condition(piles) && (fnd_cleared == 52);
  char state_buf[512];
  format_state_csol(piles, state_buf, sizeof(state_buf));

  printf("{\"deal_number\":%d,\"policy\":\"%s\",\"moves\":%d,\"csol_move_counter\":%d,"
         "\"csol_score\":%d,\"foundations_cleared\":%d,\"solved\":%s,"
         "\"nodes_expanded\":%d,\"final_state\":\"%s\",\"actions\":[",
         deal_num, policy, n_moves, move_counter, (int)game_score,
         fnd_cleared, solved ? "true" : "false", nodes_expanded, state_buf);
  for (int i = 0; i < n_moves; i++) {
    char abuf[64];
    format_action_str(moves[i], abuf, sizeof(abuf));
    if (i > 0) putchar(',');
    printf("\"%s\"", abuf);
  }
  printf("]}\n");

  clear_undo_history();
  delete_piles(piles);
  /* free game and rules */
  GameRule *r = game->first_rule;
  while (r) { GameRule *nx = r->next; free(r); r = nx; }
  free(game);
  return 0;
}
