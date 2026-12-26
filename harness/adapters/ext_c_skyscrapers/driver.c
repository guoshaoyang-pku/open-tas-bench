#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "skyscrapers.h"

/*
 * Verify a complete candidate grid against Latin-square uniqueness,
 * optional givens, and all non-zero row/column visibility clues.
 */
static bool	verify_grid(const t_sky *sky, const uint8_t *givens, const uint8_t *grid)
{
	int		n = sky->n;
	uint8_t	line[MAX_N];

	for (int r = 0; r < n; r++)
	{
		unsigned int seen_mask = 0u;
		for (int c = 0; c < n; c++)
		{
			uint8_t h = grid[r * n + c];
			if (h < 1 || h > n)
				return false;
			if (givens[r * n + c] != 0 && h != givens[r * n + c])
				return false;
			if (seen_mask & (1u << h))
				return false;
			seen_mask |= (1u << h);
			line[c] = h;
		}
		if (sky->left[r] != 0 && visible_count(line, n, false) != sky->left[r])
			return false;
		if (sky->right[r] != 0 && visible_count(line, n, true) != sky->right[r])
			return false;
	}
	for (int c = 0; c < n; c++)
	{
		for (int r = 0; r < n; r++)
		{
			uint8_t h = grid[r * n + c];
			line[r] = h;
			for (int r2 = r + 1; r2 < n; r2++)
			{
				if (grid[r2 * n + c] == h)
					return false;
			}
		}
		if (sky->top[c] != 0 && visible_count(line, n, false) != sky->top[c])
			return false;
		if (sky->bottom[c] != 0 && visible_count(line, n, true) != sky->bottom[c])
			return false;
	}
	return true;
}

/* Parse optional givens string (digits 1..n, '.' or '0' for empty, spaces ignored). */
static bool	parse_givens_array(const char *str, int n, uint8_t *givens)
{
	int count = 0;

	memset(givens, 0, (size_t)(n * n));
	if (!str || str[0] == '\0')
		return true;
	for (size_t i = 0; str[i] != '\0'; i++)
	{
		char ch = str[i];
		if (ch == ' ' || ch == '\t' || ch == '\n')
			continue;
		if (count >= n * n)
			return false;
		if (ch == '.' || ch == '0')
			givens[count++] = 0;
		else if (ch >= '1' && ch <= (char)('0' + n))
			givens[count++] = (uint8_t)(ch - '0');
		else
			return false;
	}
	return (count == 0 || count == n * n);
}

/* --- Baseline solver: naive row-major backtracking + complete-line visibility --- */

typedef struct s_bt
{
	const t_sky		*sky;
	const uint8_t	*givens;
	uint8_t			grid[MAX_N * MAX_N];
	uint8_t			best_partial[MAX_N * MAX_N];
	int				best_filled;
	unsigned int	row_used[MAX_N];
	unsigned int	col_used[MAX_N];
	long			nodes_expanded;
	long			backtracks;
	long			budget;
	bool			budget_exceeded;
	bool			solved;
}	t_bt;

static bool	row_clues_ok(const t_sky *sky, const uint8_t *grid, int r)
{
	int		n = sky->n;
	uint8_t	line[MAX_N];

	for (int c = 0; c < n; c++)
		line[c] = grid[r * n + c];
	if (sky->left[r] != 0 && visible_count(line, n, false) != sky->left[r])
		return false;
	if (sky->right[r] != 0 && visible_count(line, n, true) != sky->right[r])
		return false;
	return true;
}

static bool	col_clues_ok(const t_sky *sky, const uint8_t *grid, int c)
{
	int		n = sky->n;
	uint8_t	line[MAX_N];

	for (int r = 0; r < n; r++)
		line[r] = grid[r * n + c];
	if (sky->top[c] != 0 && visible_count(line, n, false) != sky->top[c])
		return false;
	if (sky->bottom[c] != 0 && visible_count(line, n, true) != sky->bottom[c])
		return false;
	return true;
}

static bool	bt_search(t_bt *bt, int idx)
{
	int	n = bt->sky->n;
	int	ncells = n * n;

	if (idx == ncells)
	{
		bt->solved = true;
		bt->best_filled = ncells;
		memcpy(bt->best_partial, bt->grid, (size_t)ncells);
		return true;
	}
	if (bt->nodes_expanded >= bt->budget)
	{
		bt->budget_exceeded = true;
		return false;
	}
	bt->nodes_expanded++;
	if (idx > bt->best_filled)
	{
		bt->best_filled = idx;
		memcpy(bt->best_partial, bt->grid, (size_t)ncells);
	}
	int r = idx / n;
	int c = idx % n;
	uint8_t fixed = bt->givens[idx];
	if (fixed != 0)
	{
		unsigned int bit = 1u << fixed;
		if ((bt->row_used[r] & bit) || (bt->col_used[c] & bit))
		{
			bt->backtracks++;
			return false;
		}
		bt->grid[idx] = fixed;
		bt->row_used[r] |= bit;
		bt->col_used[c] |= bit;
		bool ok = true;
		if (c == n - 1 && !row_clues_ok(bt->sky, bt->grid, r))
			ok = false;
		if (ok && r == n - 1 && !col_clues_ok(bt->sky, bt->grid, c))
			ok = false;
		if (ok && bt_search(bt, idx + 1))
			return true;
		bt->row_used[r] &= ~bit;
		bt->col_used[c] &= ~bit;
		bt->grid[idx] = 0;
		bt->backtracks++;
		return false;
	}
	for (int h = 1; h <= n; h++)
	{
		unsigned int bit = 1u << h;
		if ((bt->row_used[r] & bit) || (bt->col_used[c] & bit))
			continue;
		bt->grid[idx] = (uint8_t)h;
		bt->row_used[r] |= bit;
		bt->col_used[c] |= bit;
		bool ok = true;
		if (c == n - 1 && !row_clues_ok(bt->sky, bt->grid, r))
			ok = false;
		if (ok && r == n - 1 && !col_clues_ok(bt->sky, bt->grid, c))
			ok = false;
		if (ok && bt_search(bt, idx + 1))
			return true;
		bt->row_used[r] &= ~bit;
		bt->col_used[c] &= ~bit;
		bt->grid[idx] = 0;
		if (bt->budget_exceeded)
			return false;
	}
	bt->backtracks++;
	return false;
}

static void	print_json_result(
	const char *policy,
	int n,
	bool solved,
	bool budget_exceeded,
	long nodes_expanded,
	long backtracks,
	long guesses,
	int solutions_found,
	int candidates_initial,
	int candidates_after_prop,
	bool verified,
	const uint8_t *grid)
{
	char grid_str[MAX_N * MAX_N + 1];

	for (int i = 0; i < n * n; i++)
		grid_str[i] = (char)('0' + grid[i]);
	grid_str[n * n] = '\0';
	printf("{\"policy\":\"%s\",\"n\":%d,\"solved\":%s,\"budget_exceeded\":%s,"
		"\"nodes_expanded\":%ld,\"backtracks\":%ld,\"guesses\":%ld,"
		"\"solutions_found\":%d,\"candidates_initial\":%d,"
		"\"candidates_after_prop\":%d,\"verified\":%s,\"final_grid\":\"%s\"}\n",
		policy, n,
		solved ? "true" : "false",
		budget_exceeded ? "true" : "false",
		nodes_expanded, backtracks, guesses,
		solutions_found, candidates_initial, candidates_after_prop,
		verified ? "true" : "false",
		grid_str);
}

int	main(int argc, char **argv)
{
	t_sky	sky;
	uint8_t	givens[MAX_N * MAX_N];
	uint8_t	out_grid[MAX_N * MAX_N];

	if (argc < 4 || argc > 5)
	{
		fprintf(stderr, "Usage: %s <baseline|tas> <budget> <clues> [givens]\n", argv[0]);
		return EXIT_FAILURE;
	}
	const char *policy = argv[1];
	long budget = strtol(argv[2], NULL, 10);
	const char *clues_str = argv[3];
	const char *givens_str = (argc == 5) ? argv[4] : "";

	if (budget <= 0)
		budget = 250000;
	if (!parse_clues(clues_str, &sky))
	{
		fprintf(stderr, "Error: invalid clues\n");
		return EXIT_FAILURE;
	}
	if (!parse_givens_array(givens_str, sky.n, givens))
	{
		fprintf(stderr, "Error: invalid givens\n");
		return EXIT_FAILURE;
	}
	memset(out_grid, 0, sizeof(out_grid));

	if (strcmp(policy, "baseline") == 0)
	{
		t_bt bt;
		memset(&bt, 0, sizeof(bt));
		bt.sky = &sky;
		bt.givens = givens;
		bt.budget = budget;
		bt_search(&bt, 0);
		if (bt.solved)
			memcpy(out_grid, bt.grid, (size_t)(sky.n * sky.n));
		else
			memcpy(out_grid, bt.best_partial, (size_t)(sky.n * sky.n));
		bool verified = bt.solved && verify_grid(&sky, givens, out_grid);
		print_json_result(
			"baseline", sky.n, bt.solved, bt.budget_exceeded,
			bt.nodes_expanded, bt.backtracks, 0,
			bt.solved ? 1 : 0, 0, 0, verified, out_grid);
		return EXIT_SUCCESS;
	}
	else if (strcmp(policy, "tas") == 0)
	{
		t_engine	e;
		t_solutions	s = {0};
		int			cand_init = 0;
		int			cand_after = 0;
		bool		ok;

		if (!engine_init(&e, sky.n * sky.n, BIT(sky.n + 1) - 2))
			return EXIT_FAILURE;
		apply_clue_limits(&sky, &e);
		if (givens_str[0] != '\0' && !apply_givens(givens_str, &sky, &e))
		{
			engine_free(&e);
			return EXIT_FAILURE;
		}
		ok = build_lines(&sky, &e);
		if (!ok)
		{
			engine_free(&e);
			return EXIT_FAILURE;
		}
		cand_init = engine_total_alive(&e);
		t_result pr = engine_propagate(&e, false);
		cand_after = engine_total_alive(&e);
		(void)pr;
		ok = engine_solve(&e, &s, 2);
		if (!ok)
		{
			solutions_free(&s);
			engine_free(&e);
			return EXIT_FAILURE;
		}
		bool solved = (s.found > 0);
		if (solved)
			memcpy(out_grid, s.grid, (size_t)(sky.n * sky.n));
		bool verified = solved && verify_grid(&sky, givens, out_grid);
		/* Honest node count: 1 root propagation step + actual guesses tried */
		long nodes = 1 + s.guesses;
		print_json_result(
			"tas", sky.n, solved, false,
			nodes, s.guesses, s.guesses,
			s.found, cand_init, cand_after, verified, out_grid);
		solutions_free(&s);
		engine_free(&e);
		return EXIT_SUCCESS;
	}
	fprintf(stderr, "Error: unknown policy '%s'\n", policy);
	return EXIT_FAILURE;
}
