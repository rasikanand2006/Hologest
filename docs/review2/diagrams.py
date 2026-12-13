"""Draws the design diagrams used in the deck and report: architecture, timeline (Gantt),
gesture state machine and the per-frame time budget. Output: docs/review2/figures/*.png"""
from __future__ import annotations

from datetime import date

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

import content as C
import results as R

NAVY, RED, LIGHT, GOLD, GREY = "#14285E", "#9B1B30", "#EEF1F8", "#F2C46D", "#5B6472"
OUT = R.DIAG
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 11})


def box(ax, x, y, w, h, title, sub="", fc=LIGHT, ec=NAVY, tc=NAVY):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.02,rounding_size=0.08", fc=fc, ec=ec, lw=1.5))
    ax.text(x + w / 2, y + h * (0.62 if sub else 0.5), title, ha="center", va="center", fontsize=10.5, weight="bold", color=tc)
    if sub:
        ax.text(x + w / 2, y + h * 0.3, sub, ha="center", va="center", fontsize=8.5, color=GREY if fc == LIGHT else "white")


def arrow(ax, x1, y1, x2, y2, color=RED, style="-|>", ls="-"):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle=style, mutation_scale=14, color=color, lw=1.6, ls=ls))


def architecture():
    fig, ax = plt.subplots(figsize=(13, 5.2))
    ax.set_xlim(0, 13)
    ax.set_ylim(0, 5.2)
    ax.axis("off")
    ax.add_patch(FancyBboxPatch((0.1, 1.75), 12.8, 3.3, boxstyle="round,pad=0.02,rounding_size=0.1", fc="white", ec=GREY, ls="--"))
    ax.text(0.25, 4.85, "Browser (Chrome) — everything runs on the laptop, nothing is uploaded", fontsize=10, color=GREY)
    stages = [
        ("Webcam", "getUserMedia\n640×480 @ 30 FPS"),
        ("MediaPipe", "HandLandmarker\n21 points (x, y, z)"),
        ("1€ filter", "63 filters\nless jitter"),
        ("Features", "palm-scaled pose,\nfingers, speed"),
        ("Classifier", "rules (baseline)\nor MLP 72-64-32-6"),
        ("State\nmachine", "hold 3 frames,\nswipe cooldown"),
        ("Actions +\nscene", "Three.js hologram\ngrab/rotate/zoom"),
    ]
    w, h, y, gap = 1.62, 1.25, 3.2, 0.2
    for i, (t, s) in enumerate(stages):
        x = 0.3 + i * (w + gap)
        box(ax, x, y, w, h, t, s)
        if i:
            arrow(ax, x - gap, y + h / 2, x, y + h / 2)
    box(ax, 0.9, 1.95, 5.6, 0.85, "Stage-timing logger", "performance.now() at every stage → CSV", fc=NAVY, tc="white")
    for i in [1, 2, 3, 4]:
        x = 0.3 + i * (w + gap) + w / 2
        arrow(ax, x, y, min(max(x, 1.2), 6.3), 2.8, color=GREY, style="-|>", ls=":")
    ax.add_patch(FancyBboxPatch((0.1, 0.1), 12.8, 1.4, boxstyle="round,pad=0.02,rounding_size=0.1", fc="white", ec=GREY, ls="--"))
    ax.text(0.25, 1.3, "Offline — Python (analysis/)", fontsize=10, color=GREY)
    for i, (t, s) in enumerate([("Recorded CSVs", "latency, jitter,\ngesture clips, study"),
                                ("Analysis", "latency.py, jitter.py,\ntrain.py, study.py"),
                                ("Results", "tables + figures\nvs baselines"),
                                ("Trained MLP", "gesture_mlp.json\nloaded by the app")]):
        box(ax, 0.6 + i * 3.1, 0.2, 2.6, 0.95, t, s)
        if i:
            arrow(ax, 0.6 + i * 3.1 - 0.5, 0.67, 0.6 + i * 3.1, 0.67)
    arrow(ax, 11.0, 1.15, 0.3 + 4 * 1.82 + 0.81, 3.2, color=NAVY, ls="--")
    ax.text(11.75, 2.3, "trained model\nloaded by the app", fontsize=9, color=NAVY, ha="center")
    fig.savefig(OUT / "architecture.png", dpi=200, bbox_inches="tight")
    plt.close(fig)


def gantt():
    fig, ax = plt.subplots(figsize=(12, 4.6))
    colors = {"done": NAVY, "next": "#3d6fb6", "milestone": RED, "later": "#b9c4d8"}
    rows = list(reversed(C.TIMELINE))
    for i, (task, s, e, st) in enumerate(rows):
        d0, d1 = date.fromisoformat(s), date.fromisoformat(e)
        if st == "milestone":
            ax.plot([d0], [i], marker="D", color=RED, ms=11)
        else:
            ax.barh(i, max((d1 - d0).days, 1.5), left=d0, color=colors[st], height=0.55)
    ax.set_yticks(range(len(rows)), [r[0] for r in rows])
    ax.axvline(date(2026, 12, 13), color=GOLD, lw=2.5, label="Today (13 Dec 2026)")
    ax.xaxis.set_major_locator(mdates.MonthLocator())
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%b %Y"))
    ax.set_xlabel("Date")
    from matplotlib.patches import Patch
    ax.legend(handles=[Patch(color=NAVY, label="Done"), Patch(color="#3d6fb6", label="Next (before Review 2)"),
                       Patch(color="#b9c4d8", label="After Review 2"), plt.Line2D([], [], color=RED, marker="D", ls="", label="Review 2 (11 Jan)"),
                       plt.Line2D([], [], color=GOLD, lw=2.5, label="Today")], loc="lower left", fontsize=9, ncol=2)
    for s in ["top", "right"]:
        ax.spines[s].set_visible(False)
    fig.savefig(OUT / "gantt.png", dpi=200, bbox_inches="tight")
    plt.close(fig)


def state_machine():
    fig, ax = plt.subplots(figsize=(11, 5.0))
    ax.set_xlim(0, 11)
    ax.set_ylim(-0.3, 5.0)
    ax.axis("off")
    box(ax, 4.4, 1.9, 2.2, 0.9, "No gesture", "state = none", fc=NAVY, tc="white")
    holds = [("Pinch", "grab + move", 0.3, 3.4), ("Spread", "zoom in", 8.5, 3.4), ("Fist", "zoom out", 0.3, 0.3), ("Open palm", "release / reset", 8.5, 0.3)]
    for t, s, x, y in holds:
        box(ax, x, y, 2.2, 0.9, t, s)
        cx, cy = x + 1.1, y + 0.45
        arrow(ax, 5.5 + (-0.6 if x < 4 else 0.6), 2.35 + (0.45 if y > 2 else -0.45), cx + (0.9 if x < 4 else -0.9), cy - (0.45 if y > 2 else -0.45), color=NAVY)
    ax.text(5.5, 4.75, "Enter: same label 3 frames in a row  ·  Exit: label missing 4 frames in a row", ha="center", fontsize=10, color=NAVY)
    ax.text(5.5, -0.2, "Swipe left/right: one event after 2 frames, then 700 ms cooldown; no swipes while pinching",
            ha="center", fontsize=10, color=RED)
    fig.savefig(OUT / "state_machine.png", dpi=200, bbox_inches="tight")
    plt.close(fig)


def time_budget():
    """Frame budget at 30 FPS. Uses measured numbers where they exist; the rest is labelled 'not measured yet'."""
    fig, ax = plt.subplots(figsize=(11, 1.9))
    total = 33.3
    parts = []
    own = R.MICRO.get("total_median_us", None)
    o2 = R.o2()
    if o2 and "optimised" in o2:
        import pandas as pd
        t = pd.read_csv(R.RESULTS / "latency_summary.csv")
        t = t[t.config == "optimised"].mean(numeric_only=True)
        parts.append(("MediaPipe", t["Hand tracking (MediaPipe) median_ms"], NAVY))
        parts.append(("Filter + features + classifier", t["1€ filter median_ms"] + t["Features + classifier median_ms"], RED))
        parts.append(("Scene update", t["Scene update median_ms"], GOLD))
        label = "measured in Chrome on the laptop (optimised config)"
    else:
        if own is not None:
            parts.append(("Our code: filter + features + rules + MLP + state machine", own / 1000, RED))
        label = "only our own code is measured so far (Node micro-benchmark); MediaPipe and rendering: pending speed test"
    left = 0
    for name, v, c in parts:
        ax.barh(0, v, left=left, color=c, height=0.5, label=f"{name}: {v:.2f} ms")
        left += v
    ax.barh(0, total - left, left=left, color="#e5e9f2", height=0.5, label=f"Rest of the 33.3 ms frame: {total - left:.1f} ms")
    ax.set_xlim(0, total)
    ax.set_yticks([])
    ax.set_xlabel("Time within one frame at 30 FPS (ms)")
    ax.set_title(label, fontsize=10, color=GREY)
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.45), ncol=2, frameon=False, fontsize=9)
    for s in ["top", "right", "left"]:
        ax.spines[s].set_visible(False)
    fig.savefig(OUT / "time_budget.png", dpi=200, bbox_inches="tight")
    plt.close(fig)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    architecture()
    gantt()
    state_machine()
    time_budget()
    print("diagrams written to", OUT)


if __name__ == "__main__":
    main()
