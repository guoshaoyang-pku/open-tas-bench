"""
Bao la Kiswahili — HTML/SVG board renderer.

Provides HTMLRenderer for web-friendly board visualization:

    - render_board_html(state): returns self-contained HTML string
      with inline CSS (dark theme, gold accents) and SVG board.
    - render_move_animation(state, move): returns animated SVG string
      showing the move path with seed motion.

All methods are static; no server or external dependencies required.
Uses only stdlib + bao imports.
"""

from __future__ import annotations

from typing import List, Optional, Tuple
import html

from bao.config import (
    ROWS, COLS, SOUTH, NORTH, NAMUA, MTAJI, CCW, CW,
    NORTH_BACK, NORTH_INNER, SOUTH_INNER, SOUTH_BACK,
    PLAYER_INNER_ROW, PLAYER_BACK_ROW,
    PLAYER_NYUMBA_COL, PLAYER_RIGHT_KICHWA, PLAYER_LEFT_KICHWA,
    PLAYER_RIGHT_KIMBI, PLAYER_LEFT_KIMBI,
)
from bao.board import GameState, Move


# ── CSS theme ────────────────────────────────────────────────────────

_BAO_CSS = """
<style>
.bao-board-container {
    background: #1a1a2e;
    color: #e0c060;
    font-family: 'Georgia', serif;
    padding: 24px;
    border-radius: 12px;
    display: inline-block;
    box-shadow: 0 4px 20px rgba(0,0,0,0.5);
}
.bao-board-container h3 {
    color: #ffd700;
    margin: 0 0 12px 0;
    font-size: 18px;
    text-align: center;
    letter-spacing: 2px;
}
.bao-player-info {
    display: flex;
    justify-content: space-between;
    margin: 8px 0;
    font-size: 13px;
    color: #b0a050;
}
.bao-player-info .south { color: #e0c060; }
.bao-player-info .north { color: #c0a040; }
.bao-svg { display: block; margin: 0 auto; }
.bao-pit-bg { fill: #2a2a3e; stroke: #4a4a6e; stroke-width: 1.5; }
.bao-pit-inner { fill: #3a3a5e; stroke: #6a5a30; stroke-width: 1.5; }
.bao-pit-nyumba { fill: #4a3a20; stroke: #ffd700; stroke-width: 2.5; }
.bao-seed-text { fill: #ffd700; font-size: 14px; text-anchor: middle;
    font-weight: bold; dominant-baseline: central; }
.bao-kichwa-label { fill: #ffd700; font-size: 9px; text-anchor: middle;
    font-weight: bold; }
.bao-row-label { fill: #8a8a6e; font-size: 9px; text-anchor: end;
    dominant-baseline: central; }
.bao-status { text-align: center; margin-top: 10px;
    color: #a0a070; font-size: 12px; }
.bao-legend { font-size: 10px; color: #8a8a6e; margin-top: 8px;
    text-align: center; }
.bao-animation-path { fill: #ffd700; opacity: 0.3;
    animation: bao-pulse 1.5s ease-in-out infinite; }
@keyframes bao-pulse {
    0%, 100% { opacity: 0.2; r: 4; }
    50% { opacity: 0.6; r: 6; }
}
.bao-seed-moving { fill: #ffd700; opacity: 0.8; }
</style>
""".strip()


class HTMLRenderer:
    """Render the Bao board as self-contained HTML/SVG. Static methods."""

    # Board geometry (SVG coordinates)
    PIT_W = 48
    PIT_H = 48
    PIT_GAP = 4
    MARGIN = 30
    ROW_GAP = 6

    # ── Public API ───────────────────────────────────────────────────

    @staticmethod
    def render_board_html(state: GameState,
                          title: str = "Bao la Kiswahili") -> str:
        """Return a complete HTML string with CSS and SVG board."""
        svg = HTMLRenderer._board_svg(state)
        info = HTMLRenderer._player_info_html(state)
        status = HTMLRenderer._status_html(state)
        legend = HTMLRenderer._legend_html()
        return (
            f'<div class="bao-board-container">\n'
            f'  <h3>{html.escape(title)}</h3>\n'
            f'  {info}\n'
            f'  {svg}\n'
            f'  {status}\n'
            f'  {legend}\n'
            f'</div>\n'
            f'{_BAO_CSS}'
        )

    @staticmethod
    def render_move_animation(state: GameState, move: Move) -> str:
        """Return an animated SVG string showing the move path."""
        from bao.engine import build_sow_path
        svg_parts: List[str] = []
        svg_parts.append(
            f'<svg class="bao-svg" width="{HTMLRenderer._svg_width()}" '
            f'height="{HTMLRenderer._svg_height()}" '
            f'xmlns="http://www.w3.org/2000/svg">'
        )
        # Draw base board
        svg_parts.append(HTMLRenderer._pits_svg(state))

        # Compute path for sowing
        player = move.player
        if move.move_type == NAMUA and not move.is_capture:
            inner_row = PLAYER_INNER_ROW[player]
            seeds = state.board.get(inner_row, move.col) + 1
            if seeds > 0 and move.direction:
                path = build_sow_path(player, move.direction,
                                      inner_row, move.col, seeds)
            else:
                path = []
        elif move.move_type == MTAJI and not move.is_capture:
            seeds = state.board.get(move.row, move.col)
            if seeds > 0 and move.direction:
                path = build_sow_path(player, move.direction,
                                      move.row, move.col, seeds)
            else:
                path = []
        elif move.is_capture and move.move_type == MTAJI:
            seeds = state.board.get(move.row, move.col)
            if seeds > 0 and move.direction:
                path = build_sow_path(player, move.direction,
                                      move.row, move.col, seeds)
            else:
                path = []
        else:
            path = []

        # Draw animation path dots
        for i, (r, c) in enumerate(path):
            cx = HTMLRenderer._pit_cx(c)
            cy = HTMLRenderer._pit_cy(r)
            delay = i * 0.15
            svg_parts.append(
                f'<circle class="bao-animation-path" cx="{cx}" cy="{cy}" '
                f'r="5" style="animation-delay: {delay}s;"/>'
            )
            # Moving seed indicator
            svg_parts.append(
                f'<circle class="bao-seed-moving" cx="{cx}" cy="{cy}" r="3" '
                f'style="opacity: {0.3 + 0.4 * (i / max(len(path), 1)):.2f};"/>'
            )

        # Highlight source pit
        if move.move_type == NAMUA:
            src_row = PLAYER_INNER_ROW[player]
            src_col = move.col
        else:
            src_row = move.row
            src_col = move.col
        sx = HTMLRenderer._pit_cx(src_col)
        sy = HTMLRenderer._pit_cy(src_row)
        svg_parts.append(
            f'<rect x="{sx - 22}" y="{sy - 22}" width="44" height="44" '
            f'fill="none" stroke="#ff6600" stroke-width="3" rx="6">'
            f'<animate attributeName="stroke-opacity" values="1;0.3;1" '
            f'dur="1.5s" repeatCount="indefinite"/></rect>'
        )

        svg_parts.append("</svg>")
        return "\n".join(svg_parts)

    # ── SVG helpers ──────────────────────────────────────────────────

    @staticmethod
    def _svg_width() -> int:
        return HTMLRenderer.MARGIN * 2 + COLS * (HTMLRenderer.PIT_W +
                                                  HTMLRenderer.PIT_GAP) + 20

    @staticmethod
    def _svg_height() -> int:
        return (HTMLRenderer.MARGIN * 2 + ROWS *
                (HTMLRenderer.PIT_H + HTMLRenderer.PIT_GAP) +
                HTMLRenderer.ROW_GAP * 3 + 30)

    @staticmethod
    def _pit_cx(col: int) -> float:
        return (HTMLRenderer.MARGIN + 15 +
                col * (HTMLRenderer.PIT_W + HTMLRenderer.PIT_GAP))

    @staticmethod
    def _pit_cy(row: int) -> float:
        return (HTMLRenderer.MARGIN + 10 +
                row * (HTMLRenderer.PIT_H + HTMLRenderer.PIT_GAP +
                       HTMLRenderer.ROW_GAP // 2))

    @staticmethod
    def _board_svg(state: GameState) -> str:
        """Build the complete board SVG."""
        parts: List[str] = []
        parts.append(
            f'<svg class="bao-svg" width="{HTMLRenderer._svg_width()}" '
            f'height="{HTMLRenderer._svg_height()}" '
            f'xmlns="http://www.w3.org/2000/svg">'
        )
        parts.append(HTMLRenderer._pits_svg(state))
        parts.append("</svg>")
        return "\n".join(parts)

    @staticmethod
    def _pits_svg(state: GameState) -> str:
        """Draw all 32 pits with seed counts and labels."""
        parts: List[str] = []
        row_labels = ["Nb", "Ni", "Si", "Sb"]

        for r in range(ROWS):
            # Row label
            ly = HTMLRenderer._pit_cy(r)
            parts.append(
                f'<text class="bao-row-label" x="{HTMLRenderer.MARGIN - 5}" '
                f'y="{ly}">{row_labels[r]}</text>'
            )
            for c in range(COLS):
                cx = HTMLRenderer._pit_cx(c)
                cy = HTMLRenderer._pit_cy(r)
                seeds = state.board.get(r, c)

                # Determine pit class
                player = SOUTH if r in (SOUTH_INNER, SOUTH_BACK) else NORTH
                inner_row = PLAYER_INNER_ROW[player]
                nyumba_col = PLAYER_NYUMBA_COL[player]
                is_nyumba = (r == inner_row and c == nyumba_col
                             and state.nyumba_status[player] == "functional")
                is_inner = (r == PLAYER_INNER_ROW[SOUTH] or
                            r == PLAYER_INNER_ROW[NORTH])

                if is_nyumba:
                    pit_class = "bao-pit-nyumba"
                elif is_inner:
                    pit_class = "bao-pit-inner"
                else:
                    pit_class = "bao-pit-bg"

                parts.append(
                    f'<rect class="{pit_class}" x="{cx - 20}" y="{cy - 20}" '
                    f'width="40" height="40" rx="8"/>'
                )
                # Seed count
                if seeds > 0:
                    parts.append(
                        f'<text class="bao-seed-text" x="{cx}" y="{cy}">'
                        f'{seeds}</text>'
                    )
                # Nyumba marker
                if is_nyumba:
                    parts.append(
                        f'<text x="{cx}" y="{cy + 28}" '
                        f'fill="#ffd700" font-size="10" text-anchor="middle">'
                        f'■</text>'
                    )

        # Kichwa labels
        for player in (SOUTH, NORTH):
            rk = PLAYER_RIGHT_KICHWA[player]
            lk = PLAYER_LEFT_KICHWA[player]
            inner_r = PLAYER_INNER_ROW[player]
            rk_x = HTMLRenderer._pit_cx(rk)
            lk_x = HTMLRenderer._pit_cx(lk)
            ky = HTMLRenderer._pit_cy(inner_r) + 30
            parts.append(
                f'<text class="bao-kichwa-label" x="{rk_x}" y="{ky}">R</text>'
            )
            parts.append(
                f'<text class="bao-kichwa-label" x="{lk_x}" y="{ky}">L</text>'
            )

        return "\n".join(parts)

    @staticmethod
    def _player_info_html(state: GameState) -> str:
        s_seeds = state.board.player_seeds(SOUTH) + state.hands[SOUTH]
        n_seeds = state.board.player_seeds(NORTH) + state.hands[NORTH]
        return (
            f'<div class="bao-player-info">'
            f'<span class="north">North: {n_seeds} seeds '
            f'(hand {state.hands[NORTH]}, cap {state.captures[NORTH]})</span>'
            f'<span class="south">South: {s_seeds} seeds '
            f'(hand {state.hands[SOUTH]}, cap {state.captures[SOUTH]})</span>'
            f'</div>'
        )

    @staticmethod
    def _status_html(state: GameState) -> str:
        return (
            f'<div class="bao-status">Phase: <b>{state.phase}</b> '
            f'| Turn: <b>{state.turn}</b> '
            f"| Move #: <b>{state.move_count}</b></div>"
        )

    @staticmethod
    def _legend_html() -> str:
        return (
            '<div class="bao-legend">R = Right Kichwa (CCW) · '
            'L = Left Kichwa (CW) · '
            '■ = Nyumba (House)</div>'
        )


__all__ = ["HTMLRenderer"]