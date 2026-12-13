"""Objective O2 (speed): per-stage delay and FPS, baseline vs optimised pipeline.

Input : data/bench/latency_*.csv  (Measure tab -> Speed test)
Output: results/latency_summary.csv, results/figures/latency_*.png, results/summary.json["O2"]

Pipeline delay = time from the new-frame callback to the frame in which the scene shows the update
(t_render - t_callback). When Chrome gives the camera capture time, capture-to-render is also reported.
"""
from __future__ import annotations

import sys

import numpy as np
import pandas as pd

from common import COLORS, DATA, RESULTS, load_csvs, plot_style, save_figure, update_summary

STAGES = {
    "Hand tracking (MediaPipe)": ("t_callback", "t_detect_end"),
    "1€ filter": ("t_detect_end", "t_filter_end"),
    "Features + classifier": ("t_filter_end", "t_classify_end"),
    "Scene update": ("t_classify_end", "t_apply_end"),
    "Wait for next render": ("t_apply_end", "t_render"),
}
TARGET_MEDIAN_MS, TARGET_P95_MS, TARGET_FPS = 50.0, 80.0, 30.0


def analyse(df: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    rows = []
    detail = {}
    for (cfg, src), d in df.groupby(["config", "source_file"]):
        d = d.sort_values("t_callback")
        dur_s = (d.t_callback.iloc[-1] - d.t_callback.iloc[0]) / 1000
        fps = (len(d) - 1) / dur_s if dur_s > 0 else float("nan")
        pipe = (d.t_render - d.t_callback).to_numpy()
        r = {
            "config": cfg, "file": src, "frames": len(d), "seconds": round(dur_s, 1), "fps": fps,
            "hand_frames_pct": 100 * d.hand.mean(),
            "delegate": d.delegate.iloc[0], "resolution": f"{d.width.iloc[0]}x{d.height.iloc[0]}",
            "pipeline_median_ms": np.median(pipe), "pipeline_p95_ms": np.percentile(pipe, 95),
        }
        if "t_capture" in d and d.t_capture.notna().mean() > 0.9:
            c2r = (d.t_render - d.t_capture).dropna().to_numpy()
            r["capture_to_render_median_ms"] = np.median(c2r)
            r["capture_to_render_p95_ms"] = np.percentile(c2r, 95)
        for name, (a, b) in STAGES.items():
            r[f"{name} median_ms"] = np.median(d[b] - d[a])
        rows.append(r)
        detail.setdefault(cfg, []).append(pipe)
    table = pd.DataFrame(rows)
    return table, {k: np.concatenate(v) for k, v in detail.items()}


def figures(table: pd.DataFrame, pipes: dict) -> None:
    plt = plot_style()
    order = [c for c in ["baseline", "optimised"] if c in pipes] + [c for c in pipes if c not in ("baseline", "optimised")]

    fig, ax = plt.subplots(figsize=(6, 4))
    ax.boxplot([pipes[c] for c in order], tick_labels=order, showfliers=False, widths=0.5,
               medianprops={"color": "black"}, patch_artist=True,
               boxprops={"facecolor": "#dfe6f3"})
    ax.axhline(TARGET_MEDIAN_MS, color="#9a1b30", ls="--", lw=1.2, label="O2 target: median 50 ms")
    ax.set_ylabel("Pipeline delay (ms)")
    ax.set_xlabel("Pipeline configuration")
    ax.legend(loc="upper right")
    save_figure(fig, "latency_boxplot",
                "Pipeline delay per frame (new camera frame to updated scene), baseline vs optimised. "
                "Boxes show the middle 50% of frames, the line is the median, whiskers 1.5 IQR.")
    plt.close(fig)

    agg = table.groupby("config")[[f"{s} median_ms" for s in STAGES]].median().reindex(order)
    fig, ax = plt.subplots(figsize=(7, 3.6))
    left = np.zeros(len(agg))
    palette = ["#16295c", "#3d6fb6", "#7fa7dc", "#c4d5ee", "#bbbbbb"]
    for (name, col), colr in zip(zip(STAGES, agg.columns), palette):
        ax.barh(agg.index, agg[col], left=left, color=colr, label=name)
        left += agg[col].to_numpy()
    ax.set_xlabel("Median time per frame (ms)")
    ax.set_ylabel("Configuration")
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.22), ncol=3, frameon=False)
    save_figure(fig, "latency_stages",
                "Where the time goes: median duration of each pipeline stage per frame (ms).")
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(5, 3.6))
    fps = table.groupby("config").fps.mean().reindex(order)
    ax.bar(fps.index, fps.values, color=[COLORS.get(c, "#555") for c in fps.index], width=0.5)
    ax.axhline(TARGET_FPS, color="black", ls="--", lw=1.2, label="O2 target: 30 FPS")
    ax.set_ylabel("Processed frames per second (FPS)")
    ax.set_xlabel("Pipeline configuration")
    ax.legend(loc="lower right")
    save_figure(fig, "latency_fps", "Average processed frame rate per configuration (frames per second).")
    plt.close(fig)


def main() -> int:
    df = load_csvs(DATA / "bench", "latency_*.csv")
    if df.empty:
        print("No data/bench/latency_*.csv files yet. Record them in the app: Measure tab -> Speed test.")
        return 1
    table, pipes = analyse(df)
    RESULTS.mkdir(exist_ok=True)
    table.to_csv(RESULTS / "latency_summary.csv", index=False)
    figures(table, pipes)
    summary = {}
    for cfg, arr in pipes.items():
        t = table[table.config == cfg]
        summary[cfg] = {
            "frames": int(t.frames.sum()),
            "fps": float(t.fps.mean()),
            "median_ms": float(np.median(arr)),
            "p95_ms": float(np.percentile(arr, 95)),
            "delegate": t.delegate.iloc[0],
            "resolution": t.resolution.iloc[0],
        }
        if "capture_to_render_median_ms" in t:
            summary[cfg]["capture_to_render_median_ms"] = float(t.capture_to_render_median_ms.mean())
    if "optimised" in summary:
        o = summary["optimised"]
        summary["meets_target"] = bool(o["median_ms"] <= TARGET_MEDIAN_MS and o["p95_ms"] <= TARGET_P95_MS and o["fps"] >= TARGET_FPS - 1)
    if "optimised" in summary and "baseline" in summary:
        summary["median_reduction_pct"] = 100 * (1 - summary["optimised"]["median_ms"] / summary["baseline"]["median_ms"])
    update_summary("O2", summary)
    with pd.option_context("display.width", 200, "display.max_columns", 30):
        print(table.round(2).to_string(index=False))
    print({k: v for k, v in summary.items()})
    return 0


if __name__ == "__main__":
    sys.exit(main())
