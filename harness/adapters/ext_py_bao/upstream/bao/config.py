"""
Bao la Kiswahili — Configuration constants.

Board layout (row indices):
    Row 0: North back/outer row
    Row 1: North inner/front row  (captures happen here)
    Row 2: South inner/front row  (captures happen here)
    Row 3: South back/outer row

Column indices 0-7, left to right from South's perspective.

Player perspectives:
    South sits at the bottom, faces up.  South's right = low columns (0,1,2...)
    North sits at the top, faces down.   North's right = high columns (7,6,5...)

Initial seed placement (Bao la Kiswahili):
    Nyumba (house): 4th pit from the right in the inner row.
        South nyumba = col 3   (right for South = cols 0,1,2,3...)
        North nyumba = col 4   (right for North = cols 7,6,5,4...)

    6 seeds in nyumba, 2 seeds in each of the two pits immediately RIGHT of nyumba.
        South: cols 1,2 get 2 seeds each  (right of nyumba col 3 = lower cols)
        North: cols 5,6 get 2 seeds each  (right of nyumba col 4 = higher cols)

    Remaining 22 seeds per player are kept "in hand" (nemo).
"""

# Board dimensions
ROWS = 4
COLS = 8
TOTAL_PITS = ROWS * COLS  # 32

# Row indices
NORTH_BACK = 0
NORTH_INNER = 1
SOUTH_INNER = 2
SOUTH_BACK = 3

# Player constants
SOUTH = "south"
NORTH = "north"

# Phases
NAMUA = "namua"   # seeds-in-hand phase
MTAJI = "mtaji"   # no seeds in hand, board-only phase

# Seed counts
TOTAL_SEEDS_PER_PLAYER = 32
INITIAL_HAND_SEEDS = 22  # 32 - 6 (nyumba) - 2 - 2 (neighbors) = 22

# Nyumba column positions (4th from the right in inner row)
SOUTH_NYUMBA_COL = 3
NORTH_NYUMBA_COL = 4
NYUMBA_MIN_SEEDS = 6  # nyumba is "functional" only with >= 6 seeds

# Kichwa (head) pits — ends of each player's inner row
# South: right kichwa = col 0 (CCW), left kichwa = col 7 (CW)
# North: right kichwa = col 7 (CCW), left kichwa = col 0 (CW)
SOUTH_RIGHT_KICHWA = 0   # CCW start
SOUTH_LEFT_KICHWA = 7    # CW start
NORTH_RIGHT_KICHWA = 7   # CCW start
NORTH_LEFT_KICHWA = 0    # CW start

# Kimbi = kichwa + adjacent pit on each side
# South: right kimbi = {0, 1}, left kimbi = {6, 7}
# North: right kimbi = {6, 7}, left kimbi = {0, 1}
SOUTH_RIGHT_KIMBI = {0, 1}
SOUTH_LEFT_KIMBI = {6, 7}
NORTH_RIGHT_KIMBI = {6, 7}
NORTH_LEFT_KIMBI = {0, 1}

# Central pits (not kimbi) — player can choose kichwa direction
SOUTH_CENTRAL = {2, 3, 4, 5}
NORTH_CENTRAL = {2, 3, 4, 5}

# Sowing directions
CCW = "ccw"  # counterclockwise (from right kichwa)
CW = "cw"    # clockwise (from left kichwa)

# Capture threshold: if >15 seeds in first lap of mtaji, always takata
MTAJI_CAPTURE_LIMIT = 15

# Player row mapping
PLAYER_INNER_ROW = {SOUTH: SOUTH_INNER, NORTH: NORTH_INNER}
PLAYER_BACK_ROW = {SOUTH: SOUTH_BACK, NORTH: NORTH_BACK}
PLAYER_NYUMBA_COL = {SOUTH: SOUTH_NYUMBA_COL, NORTH: NORTH_NYUMBA_COL}
PLAYER_RIGHT_KICHWA = {SOUTH: SOUTH_RIGHT_KICHWA, NORTH: NORTH_RIGHT_KICHWA}
PLAYER_LEFT_KICHWA = {SOUTH: SOUTH_LEFT_KICHWA, NORTH: NORTH_LEFT_KICHWA}
PLAYER_RIGHT_KIMBI = {SOUTH: SOUTH_RIGHT_KIMBI, NORTH: NORTH_RIGHT_KIMBI}
PLAYER_LEFT_KIMBI = {SOUTH: SOUTH_LEFT_KIMBI, NORTH: NORTH_LEFT_KIMBI}
PLAYER_KIMBI = {
    SOUTH: SOUTH_RIGHT_KIMBI | SOUTH_LEFT_KIMBI,
    NORTH: NORTH_RIGHT_KIMBI | NORTH_LEFT_KIMBI,
}

# Opponent mapping
OPPONENT = {SOUTH: NORTH, NORTH: SOUTH}


def opponent_inner_row(player):
    """Get the inner row index of the opponent of `player`."""
    return PLAYER_INNER_ROW[OPPONENT[player]]


def nyumba_col(player):
    """Get the nyumba column for `player`."""
    return PLAYER_NYUMBA_COL[player]