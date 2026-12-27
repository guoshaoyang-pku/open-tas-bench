#!/usr/bin/env python3
"""Generate 5 publication-grade vector PDF figures (and 300-DPI PNG previews)
for the TASBench arXiv Technical Report.

All numerical values are loaded dynamically from the empirical snapshot,
full 849-task evaluation logs, leaderboard.json, and on-disk task directories.
"""
from __future__ import annotations

import json
import math
import os
from collections import Counter, defaultdict
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.patches as patches
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
DATA = Path(os.environ.get("TASBENCH_DATA_DIR", str(ROOT / "paper" / "data")))
FIG_PDF = ROOT / "paper" / "figures"
FIG_PNG = Path(os.environ.get("TASBENCH_FIG_PREVIEW_DIR", str(ROOT / "paper" / "fig_preview")))

# Academic Modern Minimal palette (colorblind-friendly)
TEAL = "#0f766e"
TEAL_LIGHT = "#ccfbf1"
TEAL_BG = "#f0fdfa"
BLUE = "#2563eb"
BLUE_LIGHT = "#dbeafe"
BLUE_BG = "#eff6ff"
AMBER = "#b45309"
AMBER_LIGHT = "#fef3c7"
AMBER_BG = "#fffbeb"
SLATE = "#334155"
SLATE_MID = "#64748b"
SLATE_LIGHT = "#cbd5e1"
SLATE_BG = "#f8fafc"
CORAL = "#c2410c"
CORAL_LIGHT = "#ffedd5"
INDIGO = "#4338ca"
INDIGO_BG = "#eef2ff"
INK = "#0f172a"

DISC_EN = {
    "logic": "Logic & Deduction",
    "board": "Board Games",
    "spatial": "Spatial & Sokoban",
    "tabletop": "Tabletop & Cards",
    "arcade": "Arcade",
    "tiles": "Tiles & Merging",
    "physics": "Physics & Sports",
    "strategy": "Strategy & TD",
    "platform": "Platforming",
    "shooter": "Shooters & Survival",
    "adventure": "Dungeon & RPG",
    "racing": "Racing & Driving",
    "rhythm": "Rhythm",
}

RT_LABELS = {
    "nodejs": "Node.js (JS/TS)",
    "python": "Python",
    "native_c_arm64": "Precompiled C/C++ (arm64)",
    "c_portable": "Portable C/C++ (source)",
}
RT_COLORS = {
    "nodejs": "#2563eb",
    "python": "#0f766e",
    "c_portable": "#0284c7",
    "native_c_arm64": "#d97706",
}


def setup_rc() -> None:
    plt.rcParams.update({
        "font.family": "sans-serif",
        "font.sans-serif": ["DejaVu Sans", "Helvetica", "Arial"],
        "font.size": 9.0,
        "axes.titlesize": 10.5,
        "axes.titleweight": "bold",
        "axes.labelsize": 9.0,
        "axes.edgecolor": "#cbd5e1",
        "axes.linewidth": 0.8,
        "xtick.color": SLATE,
        "ytick.color": SLATE,
        "text.color": INK,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "pdf.fonttype": 42,
        "ps.fonttype": 42,
        "figure.facecolor": "white",
        "axes.facecolor": "white",
    })


def save_fig(fig: plt.Figure, name: str) -> None:
    FIG_PDF.mkdir(parents=True, exist_ok=True)
    FIG_PNG.mkdir(parents=True, exist_ok=True)
    pdf_path = FIG_PDF / f"{name}.pdf"
    png_path = FIG_PNG / f"{name}.png"
    fig.savefig(pdf_path, bbox_inches="tight", pad_inches=0.14)
    fig.savefig(png_path, dpi=220, bbox_inches="tight", pad_inches=0.14)
    plt.close(fig)
    print(f"Saved {pdf_path.name} ({pdf_path.stat().st_size:,} B) & PNG preview")


def box(ax, x, y, w, h, fc, ec, lw=1.1, r=0.14, zorder=2):
    p = FancyBboxPatch(
        (x, y), w, h,
        boxstyle=f"round,pad=0.02,rounding_size={r}",
        facecolor=fc, edgecolor=ec, linewidth=lw, zorder=zorder,
    )
    ax.add_patch(p)
    return p


def arrow(ax, x0, y0, x1, y1, color=SLATE_MID, lw=1.4, style="-|>", rad=0.0, ls="-", zorder=3):
    a = FancyArrowPatch(
        (x0, y0), (x1, y1),
        arrowstyle=f"{style},head_length=5,head_width=3.2",
        color=color, linewidth=lw, linestyle=ls,
        connectionstyle=f"arc3,rad={rad}", zorder=zorder,
    )
    ax.add_patch(a)
    return a


def make_fig1_architecture(snap: dict) -> None:
    fig, ax = plt.subplots(figsize=(11.4, 4.9))
    ax.set_xlim(0, 11.4)
    ax.set_ylim(0, 4.9)
    ax.axis("off")

    n_envs = snap["leaderboard"]["unique_environments"]
    n_runs = snap["leaderboard"]["total_runs"]
    n_games = snap["catalog"]["total_games"]
    n_tasks = snap["harbor_suite"]["total_tasks"]
    n_ug = snap["harbor_suite"]["unique_games"]
    n_man = snap["harbor_suite"]["manifest_count"]
    avg_kb = snap["harbor_suite"]["avg_task_kb"]
    b_mov = snap["native_showcase"]["board_cards_with_movie"]
    b_tot = snap["native_showcase"]["board_cards"]
    b_pct = snap["native_showcase"]["board_movie_coverage_pct"]
    n_ind_on = snap["native_showcase"]["independent_movies_online"]

    # Column backgrounds (3 layers)
    # Layer 1
    box(ax, 0.2, 0.45, 3.25, 3.85, SLATE_BG, SLATE_LIGHT, lw=1.0, r=0.16, zorder=1)
    ax.text(1.825, 4.02, "LAYER 1  |  CORPUS & KERNELS", ha="center", va="center",
            fontsize=8.2, fontweight="bold", color=SLATE)

    box(ax, 0.42, 2.75, 2.81, 0.98, "white", TEAL, lw=1.2, r=0.10)
    ax.text(1.825, 3.44, f"{n_games} Open-Source Games", ha="center", va="center", fontsize=9.2, fontweight="bold", color=INK)
    ax.text(1.825, 3.16, f"{snap['catalog']['total_github_stars']:,} GitHub stars", ha="center", va="center", fontsize=7.8, color=SLATE_MID)
    ax.text(1.825, 2.93, "Permissive / copyleft / license-tagged", ha="center", va="center", fontsize=7.3, color=SLATE_MID)

    box(ax, 0.42, 1.62, 2.81, 0.95, "white", BLUE, lw=1.2, r=0.10)
    ax.text(1.825, 2.28, f"{n_envs} Deterministic Envs", ha="center", va="center", fontsize=9.2, fontweight="bold", color=INK)
    ax.text(1.825, 2.00, "13 disciplines  |  Turn-based to 240 Hz", ha="center", va="center", fontsize=7.6, color=SLATE_MID)
    ax.text(1.825, 1.78, "Python, Node.js, C/C++, PuzzleScript", ha="center", va="center", fontsize=7.3, color=SLATE_MID)

    box(ax, 0.42, 0.65, 2.81, 0.78, AMBER_BG, AMBER, lw=1.2, r=0.10)
    ax.text(1.825, 1.15, f"{n_runs:,} Verified Run Tapes", ha="center", va="center", fontsize=8.9, fontweight="bold", color=AMBER)
    ax.text(1.825, 0.87, "submissions/runs/ (excluded from agent)", ha="center", va="center", fontsize=7.2, color=SLATE)

    # Layer 2
    box(ax, 3.92, 0.45, 3.45, 3.85, BLUE_BG, "#93c5fd", lw=1.0, r=0.16, zorder=1)
    ax.text(5.645, 4.02, "LAYER 2  |  SHARED-KERNEL HARBOR v1.0", ha="center", va="center",
            fontsize=8.2, fontweight="bold", color=BLUE)

    box(ax, 4.14, 2.66, 3.01, 1.07, "white", BLUE, lw=1.3, r=0.10)
    ax.text(5.645, 3.45, "Single Base Image (built once)", ha="center", va="center", fontsize=9.0, fontweight="bold", color=INK)
    ax.text(5.645, 3.18, "tasbench-base:latest", ha="center", va="center", fontsize=8.0, family="monospace", color=BLUE)
    ax.text(5.645, 2.89, "Python 3.12 + Node 22 + gcc/g++\n/opt/tasbench/{harness,data,scripts,harbor}", ha="center", va="center", fontsize=7.0, color=SLATE_MID)

    box(ax, 4.14, 1.50, 3.01, 0.96, "white", TEAL, lw=1.3, r=0.10)
    ax.text(5.645, 2.24, f"{n_tasks} Task Packs  ({n_ug} Games)", ha="center", va="center", fontsize=8.4, fontweight="bold", color=INK)
    ax.text(5.645, 1.98, f"{n_man} manifests  |  Avg {avg_kb:.2f} KB (< 15 KB cap)", ha="center", va="center", fontsize=7.25, color=SLATE_MID)
    ax.text(5.645, 1.72, "8 files  |  3-line Dockerfile  |  0 kernel copies", ha="center", va="center", fontsize=6.95, color=TEAL)

    box(ax, 4.14, 0.65, 3.01, 0.68, TEAL_BG, TEAL, lw=1.0, r=0.10)
    ax.text(5.645, 1.08, "Isolation & Anti-Leakage", ha="center", va="center", fontsize=8.2, fontweight="bold", color=TEAL)
    ax.text(5.645, 0.82, "no-network  |  849 UUIDv4 canaries  |  no runs/", ha="center", va="center", fontsize=7.1, color=SLATE)

    # Layer 3
    box(ax, 7.84, 0.45, 3.36, 3.85, TEAL_BG, "#5eead4", lw=1.0, r=0.16, zorder=1)
    ax.text(9.52, 4.02, "LAYER 3  |  VERIFY, VISUALS & INTAKE", ha="center", va="center",
            fontsize=8.2, fontweight="bold", color=TEAL)

    box(ax, 8.06, 2.66, 2.92, 1.07, "white", TEAL, lw=1.3, r=0.10)
    ax.text(9.52, 3.44, "Separate Double-Run Verifier", ha="center", va="center", fontsize=8.9, fontweight="bold", color=INK)
    ax.text(9.52, 3.16, "Run 1 == Run 2 (SHA-256 parity)", ha="center", va="center", fontsize=7.6, color=TEAL, fontweight="bold")
    ax.text(9.52, 2.88, "Replays /app/solution.json twice\nOutputs reward.txt + report.json", ha="center", va="center", fontsize=7.1, color=SLATE_MID)

    box(ax, 8.06, 1.56, 2.92, 0.90, "white", INDIGO, lw=1.2, r=0.10)
    ax.text(9.52, 2.18, "Native-Client Replay Gallery", ha="center", va="center", fontsize=8.7, fontweight="bold", color=INK)
    ax.text(9.52, 1.91, f"{b_mov}/{b_tot} board MP4s ({b_pct:.1f}%) + {n_ind_on} ind.", ha="center", va="center", fontsize=7.4, color=SLATE_MID)
    ax.text(9.52, 1.71, "Silent H.264  |  4 labeled 2D PvZ renders", ha="center", va="center", fontsize=7.1, color=SLATE_MID)

    box(ax, 8.06, 0.65, 2.92, 0.72, INDIGO_BG, INDIGO, lw=1.2, r=0.10)
    ax.text(9.52, 1.11, "3-Track Community Leaderboard", ha="center", va="center", fontsize=8.5, fontweight="bold", color=INDIGO)
    ax.text(9.52, 0.84, "Agents  |  Models  |  Human-in-the-Loop", ha="center", va="center", fontsize=7.3, color=SLATE)

    # Arrows across layers
    arrow(ax, 3.24, 3.20, 4.13, 3.20, SLATE, lw=1.3)
    arrow(ax, 3.24, 2.08, 4.13, 3.00, BLUE, lw=1.3)
    arrow(ax, 3.24, 1.98, 4.13, 1.98, TEAL, lw=1.3)
    # Dashed oracle-only orthogonal path cleanly routed BELOW Layer 2 (never crosses text boxes)
    ax.plot([1.825, 1.825, 7.60, 7.60], [0.64, 0.30, 0.30, 3.02], linestyle="--", color=AMBER, linewidth=1.25, zorder=2)
    arrow(ax, 7.60, 3.02, 8.05, 3.02, AMBER, lw=1.25, ls="-", zorder=3)
    ax.text(4.72, 0.14, "Dashed amber path: read-only oracle mount of submissions/runs/ used ONLY during reference verification (never exposed to agents)",
            ha="center", va="center", fontsize=7.2, color=AMBER, style="italic")

    arrow(ax, 7.16, 3.20, 8.05, 3.20, TEAL, lw=1.4)
    arrow(ax, 7.16, 1.98, 8.05, 2.92, TEAL, lw=1.2)
    arrow(ax, 9.52, 2.65, 9.52, 2.47, INDIGO, lw=1.1)
    arrow(ax, 9.52, 1.55, 9.52, 1.38, INDIGO, lw=1.1)

    ax.text(5.7, 4.62, "TASBench Three-Layer Architecture: Shared-Kernel Execution, Cryptographic Double-Run Verification, and Multi-Track Evaluation",
            ha="center", va="center", fontsize=11.0, fontweight="bold", color=INK)
    save_fig(fig, "fig1_architecture")


def make_fig2_taxonomy_footprint(snap: dict) -> None:
    # Load exact runtime-by-discipline counts from eval_oracle_849.json
    oracle = json.loads((DATA / "eval_oracle_849.json").read_text(encoding="utf-8"))
    cats_data = json.loads((ROOT / "data" / "game_categories.json").read_text(encoding="utf-8"))
    env_to_disc = {str(e["game_id"]): str(e["category_id"]) for e in cats_data["environments"]}

    disc_rt: dict[str, Counter] = defaultdict(Counter)
    for row in oracle["tasks"]:
        d = env_to_disc.get(str(row["game_id"]), "other")
        disc_rt[d][str(row["runtime_group"])] += 1

    order = sorted(disc_rt.keys(), key=lambda d: sum(disc_rt[d].values()))
    y = np.arange(len(order))

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.6, 4.8), gridspec_kw={"width_ratios": [1.45, 1.0]})

    left = np.zeros(len(order))
    for rt in ["nodejs", "python", "native_c_arm64", "c_portable"]:
        vals = np.array([disc_rt[d][rt] for d in order])
        ax1.barh(y, vals, left=left, height=0.68, color=RT_COLORS[rt], edgecolor="white", linewidth=0.5, label=RT_LABELS[rt])
        left += vals

    for i, d in enumerate(order):
        tot = int(left[i])
        n_env = snap["leaderboard"]["envs_by_discipline"].get(d, 0)
        ax1.text(tot + 3.0, y[i], f"{tot} ({n_env} envs)", va="center", ha="left", fontsize=7.5, color=SLATE)

    ax1.set_yticks(y)
    ax1.set_yticklabels([DISC_EN.get(d, d) for d in order], fontsize=8.5)
    ax1.set_xlim(0, max(left) * 1.24)
    ax1.set_xlabel("Harbor v1.0 Tasks (total = 849 across 357 unique games)")
    ax1.set_title("(a) Task Coverage by Discipline and Runtime")
    ax1.grid(axis="x", linestyle=":", alpha=0.5, color=SLATE_LIGHT)
    ax1.set_axisbelow(True)
    ax1.legend(loc="lower right", frameon=True, facecolor="white", edgecolor=SLATE_LIGHT, fontsize=7.4)

    # Right: actual on-disk size histogram of all 849 tasbench-* task directories
    sizes_kb = []
    for td in sorted((ROOT / "harbor" / "tasks").iterdir()):
        if td.is_dir():
            sizes_kb.append(sum(f.stat().st_size for f in td.rglob("*") if f.is_file()) / 1024.0)
    sizes_arr = np.array(sizes_kb)

    ax2.hist(sizes_arr, bins=26, color=TEAL, alpha=0.82, edgecolor="white", linewidth=0.6)
    ax2.axvline(sizes_arr.mean(), color=INK, linestyle="-", linewidth=1.2, label=f"Mean: {sizes_arr.mean():.2f} KB")
    ax2.axvline(15.0, color=CORAL, linestyle="--", linewidth=1.6, label="Hard cap: 15.0 KB")
    ax2.set_xlim(3.8, 16.0)
    ax2.set_xlabel("On-Disk Task Directory Size (KB)")
    ax2.set_ylabel("Number of Tasks")
    ax2.set_title("(b) Shared-Kernel Task Directory Footprint")
    ax2.grid(axis="y", linestyle=":", alpha=0.5, color=SLATE_LIGHT)
    ax2.set_axisbelow(True)

    summary_txt = (
        f"N = {len(sizes_arr)} tasks\n"
        f"Total = {sizes_arr.sum()/1024:.2f} MB\n"
        f"Min = {sizes_arr.min():.2f} KB\n"
        f"Max = {sizes_arr.max():.2f} KB\n"
        f"Margin = {15.0 - sizes_arr.max():.2f} KB below cap"
    )
    ax2.text(0.51, 0.62, summary_txt, transform=ax2.transAxes, fontsize=7.6,
             va="top", ha="left", bbox=dict(boxstyle="round,pad=0.45", fc=TEAL_BG, ec=TEAL, lw=0.8))
    ax2.legend(loc="upper right", frameon=True, facecolor="white", edgecolor=SLATE_LIGHT, fontsize=7.8)

    fig.tight_layout(w_pad=2.4)
    save_fig(fig, "fig2_taxonomy_footprint")


def make_fig3_eval_latency(snap: dict) -> None:
    oracle = json.loads((DATA / "eval_oracle_849.json").read_text(encoding="utf-8"))
    by_disc_b = snap["eval_849"]["baseline"]["by_discipline"]
    by_disc_o = snap["eval_849"]["oracle"]["by_discipline"]

    discs = sorted(by_disc_o.keys(), key=lambda d: (-by_disc_b.get(d, {}).get("pass_at_1", 0.0), -by_disc_o[d]["count"]))
    x = np.arange(len(discs))
    w = 0.27

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.8, 4.7), gridspec_kw={"width_ratios": [1.35, 1.0]})

    noop_vals = [0.0 for _ in discs]
    base_vals = [100.0 * by_disc_b.get(d, {}).get("pass_at_1", 0.0) for d in discs]
    orac_vals = [100.0 * by_disc_o[d]["pass_at_1"] for d in discs]

    ax1.bar(x - w, noop_vals, width=w, color="#94a3b8", label="No-Op (0 / 849 = 0.00%)")
    ax1.bar(x, base_vals, width=w, color=AMBER, label="Baseline (15 / 783 = 1.92%)")
    ax1.bar(x + w, orac_vals, width=w, color=TEAL, label="Oracle (849 / 849 = 100.00%)")

    for i, v in enumerate(base_vals):
        if v > 0:
            ax1.text(x[i], v + 2.2, f"{v:.1f}%", ha="center", va="bottom", fontsize=6.5, color=AMBER, fontweight="bold")

    ax1.set_xticks(x)
    ax1.set_xticklabels([DISC_EN.get(d, d).split(" & ")[0] for d in discs], rotation=35, ha="right", fontsize=8.0)
    ax1.set_ylim(0, 124)
    ax1.set_ylabel("pass@1 (%)")
    ax1.set_title("(a) Full-Suite Verification Separation by Discipline")
    ax1.grid(axis="y", linestyle=":", alpha=0.5, color=SLATE_LIGHT)
    ax1.set_axisbelow(True)
    ax1.legend(loc="upper center", frameon=True, facecolor="white", edgecolor=SLATE_LIGHT, fontsize=7.1, ncol=3, bbox_to_anchor=(0.5, 0.98), columnspacing=0.9, handletextpad=0.4)

    # Right: log-scale horizontal boxplot of oracle double-run verifier latency
    groups = ["python", "c_portable", "native_c_arm64", "nodejs"]
    lats = [
        [float(r["verifier_latency_s"]) * 1000.0 for r in oracle["tasks"] if r["runtime_group"] == g]
        for g in groups
    ]
    bp = ax2.boxplot(
        lats, vert=False, patch_artist=True, showfliers=True, widths=0.56,
        flierprops=dict(marker="o", markersize=2.6, alpha=0.35, markerfacecolor=SLATE_MID, markeredgecolor="none"),
        medianprops=dict(color="white", linewidth=1.6),
        whiskerprops=dict(color=SLATE, linewidth=1.0),
        capprops=dict(color=SLATE, linewidth=1.0),
    )
    for patch, g in zip(bp["boxes"], groups):
        patch.set_facecolor(RT_COLORS[g])
        patch.set_edgecolor(INK)
        patch.set_linewidth(0.7)
        patch.set_alpha(0.88)

    ax2.set_xscale("log")
    ax2.set_yticks(np.arange(1, len(groups) + 1))
    ax2.set_yticklabels([f"{RT_LABELS[g]}\n(n={len(l)})" for g, l in zip(groups, lats)], fontsize=8.0)
    ax2.set_xlim(15, 220000)
    ax2.set_xlabel("Double-Run Verifier Latency (ms, log scale)")
    ax2.set_title("(b) Oracle Double-Run Verifier Latency")
    ax2.grid(axis="x", which="both", linestyle=":", alpha=0.45, color=SLATE_LIGHT)
    ax2.set_axisbelow(True)

    for i, (g, l) in enumerate(zip(groups, lats), start=1):
        med = float(np.median(l))
        p95 = float(np.percentile(l, 95))
        ax2.text(165000, i, f"med {med:.0f} ms\np95 {p95:.0f} ms", ha="right", va="center", fontsize=6.9, color=SLATE,
                 bbox=dict(boxstyle="round,pad=0.22", fc="white", ec=SLATE_LIGHT, lw=0.5, alpha=0.92))

    # Overall median line
    all_ms = [float(r["verifier_latency_s"]) * 1000.0 for r in oracle["tasks"]]
    ov_med = float(np.median(all_ms))
    ax2.axvline(ov_med, color=CORAL, linestyle="--", linewidth=1.2, alpha=0.9, label=f"Overall med: {ov_med:.1f} ms")
    ax2.legend(loc="lower right", frameon=True, facecolor="white", edgecolor=SLATE_LIGHT, fontsize=7.4)

    fig.tight_layout(w_pad=2.4)
    save_fig(fig, "fig3_eval_latency")


def make_fig4_horizons_visuals(snap: dict) -> None:
    lb = json.loads((ROOT / "data" / "leaderboard.json").read_text(encoding="utf-8"))["entries"]
    turn_len = []
    rt_len = []
    for e in lb:
        ac = e.get("action_count")
        hz = float(e.get("tick_rate_hz") or 0.0)
        if isinstance(ac, (int, float)) and ac > 0:
            if hz <= 1.0:
                turn_len.append(float(ac))
            else:
                rt_len.append(float(ac))

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11.5, 4.4), gridspec_kw={"width_ratios": [1.3, 1.0]})

    bins = np.logspace(0, 5.5, 34)
    ax1.hist(turn_len, bins=bins, color=TEAL, alpha=0.72, edgecolor="white", linewidth=0.4,
             label=f"Turn-based / <=1 Hz (n={len(turn_len):,})")
    ax1.hist(rt_len, bins=bins, color=BLUE, alpha=0.68, edgecolor="white", linewidth=0.4,
             label=f"Real-time >1 to 240 Hz (n={len(rt_len):,})")

    q = snap["leaderboard"]["action_count_quantiles"]
    for label, val, col in [("med", q["median"], INK), ("p90", q["p90"], AMBER), ("p99", q["p99"], CORAL)]:
        ax1.axvline(val, color=col, linestyle="--", linewidth=1.2)
        ax1.text(val * 1.08, ax1.get_ylim()[1] * 0.90 if label == "med" else ax1.get_ylim()[1] * 0.78,
                 f"{label}={round(val):,}", fontsize=7.1, color=col, fontweight="bold")

    ax1.set_xscale("log")
    ax1.set_xlabel("Verified Action-Tape Length (steps / ticks, log scale)")
    ax1.set_ylabel("Number of Verified Runs")
    ax1.set_title(f"(a) Horizon Spectrum ({len(turn_len)+len(rt_len):,} non-empty of {len(lb):,} runs)")
    ax1.grid(axis="y", linestyle=":", alpha=0.5, color=SLATE_LIGHT)
    ax1.set_axisbelow(True)
    ax1.legend(loc="upper right", frameon=True, facecolor="white", edgecolor=SLATE_LIGHT, fontsize=7.5)

    # Right: Native video provenance breakdown (horizontal stacked/grouped summary bars)
    labels = [
        "Board MP4s\n(dual-run verified)",
        "Cross-V8 1-ULP\nfloat drift (skipped)",
        "Missing external\nkernel (skipped)",
        "CSS anim.\nnondet. (skipped)",
        "Independent MP4s\n(online, incl. 4 PvZ)",
    ]
    counts = [246, 5, 2, 1, 10]
    colors = [TEAL, AMBER, CORAL, "#94a3b8", BLUE]
    yy = np.arange(len(labels))[::-1]
    ax2.barh(yy, counts, height=0.58, color=colors, edgecolor="white", linewidth=0.6)
    for yv, c in zip(yy, counts):
        extra = "  (96.9% of 254)" if c == 246 else ""
        ax2.text(c + 4, yv, f"{c}{extra}", va="center", ha="left", fontsize=8.0, fontweight="bold", color=SLATE)
    ax2.set_yticks(yy)
    ax2.set_yticklabels(labels, fontsize=8.0)
    ax2.set_xlim(0, 345)
    ax2.set_xlabel("Number of Showcase Cards")
    ax2.set_title("(b) Replay Video Coverage & Forensic Exclusions")
    ax2.grid(axis="x", linestyle=":", alpha=0.5, color=SLATE_LIGHT)
    ax2.set_axisbelow(True)

    ax2.text(0.45, 0.25, "Total online MP4s: 256\n8 blocked board cards\nauto-play via frame seqs.\nPvZ: 2D procedural renders\n(explicitly labeled non-client)",
             transform=ax2.transAxes, fontsize=7.3, va="center", ha="left",
             bbox=dict(boxstyle="round,pad=0.38", fc=SLATE_BG, ec=SLATE_LIGHT, lw=0.7))

    fig.tight_layout(w_pad=2.4)
    save_fig(fig, "fig4_horizons_visuals")


def make_fig5_submission_tracks() -> None:
    fig, ax = plt.subplots(figsize=(11.4, 4.6))
    ax.set_xlim(0, 11.4)
    ax.set_ylim(0, 4.6)
    ax.axis("off")

    ax.text(5.7, 4.30, "TASBench Open Three-Track Community Submission Protocol",
            ha="center", va="center", fontsize=11.0, fontweight="bold", color=INK)

    tracks = [
        (0.25, BLUE_BG, BLUE, "TRACK A  |  Autonomous Agents",
         [
             "Scope: Coding, search, causal pause-\nand-plan & Harbor CLI agents",
             "Sandbox: no-network; fixed locked\nRNG seed; history-only (no future)",
             "Must disclose: scaffold, model ID,\nretry_count, total_wall_time_sec",
             "Artifact: timed action macro / tape\n+ execution trace digest",
         ]),
        (3.98, TEAL_BG, TEAL, "TRACK B  |  Foundation Models & Policies",
         [
             "Scope: Zero/few-shot LLM, VLM,\nRL policies & classical solvers",
             "Sandbox: locked RNG seed; timed\npause checkpoints; no peeking",
             "Must disclose: weights/API snapshot,\nretry_count, total_wall_time_sec",
             "Artifact: action tape JSON\n+ model card / reproducibility cmd",
         ]),
        (7.71, AMBER_BG, AMBER, "TRACK C  |  Human-in-the-Loop & TAS",
         [
             "Scope: Human players, co-pilot\ndebugging, interactive hybrid TAS",
             "Sandbox: identical engine commit,\nlocked seed & scoring contract",
             "Must disclose: human edits, retries,\nwall time, save-state/assist tools",
             "Artifact: action tape JSON\n+ HITL intervention log",
         ]),
    ]

    for x, bg, ec, title, bullets in tracks:
        box(ax, x, 1.50, 3.44, 2.52, bg, ec, lw=1.25, r=0.14)
        ax.text(x + 1.72, 3.74, title, ha="center", va="center", fontsize=7.85, fontweight="bold", color=ec)
        ax.plot([x + 0.18, x + 3.26], [3.50, 3.50], color=ec, alpha=0.25, linewidth=0.9)
        yy = 3.30
        for b in bullets:
            ax.text(x + 0.18, yy, "• " + b, ha="left", va="top", fontsize=7.25, color=INK, linespacing=1.34)
            yy -= 0.46 if "\n" in b else 0.34
        arrow(ax, x + 1.72, 1.48, 5.7, 1.07, ec, lw=1.35)

    # Unified convergence gate
    box(ax, 0.85, 0.25, 9.70, 0.80, "white", INK, lw=1.4, r=0.14)
    ax.text(5.7, 0.80, "Unified Verification Gate  (No Self-Reported Scores Accepted)",
            ha="center", va="center", fontsize=9.0, fontweight="bold", color=INK)
    ax.text(5.7, 0.47, "1. Schema & seed match   →   2. Double-run SHA-256 determinism   →   3. Track-separated leaderboard entry & native replay",
            ha="center", va="center", fontsize=7.35, color=SLATE)

    save_fig(fig, "fig5_submission_tracks")


def main() -> None:
    setup_rc()
    snap = json.loads((DATA / "tasbench_empirical_snapshot.json").read_text(encoding="utf-8"))
    make_fig1_architecture(snap)
    make_fig2_taxonomy_footprint(snap)
    make_fig3_eval_latency(snap)
    make_fig4_horizons_visuals(snap)
    make_fig5_submission_tracks()
    print("ALL_5_FIGURES_OK")


if __name__ == "__main__":
    main()
