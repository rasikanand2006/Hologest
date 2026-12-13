"""Objective O4 (usability): SUS score, task success and task time, gestures vs mouse.

Input : data/study/study_*.csv and data/study/sus_*.csv  (User study tab)
Output: results/study_summary.csv, results/figures/study_*.png, results/summary.json["O4"]
"""
from __future__ import annotations

import json
import sys

import numpy as np
import pandas as pd
from scipy.stats import wilcoxon

from common import COLORS, DATA, RESULTS, load_csvs, plot_style, save_figure, update_summary

TARGET_SUS, TARGET_SUCCESS, TARGET_RATIO, TARGET_USERS = 70.0, 0.90, 2.0, 15


def sus_score(answers) -> float:
    return 2.5 * sum((a - 1) if i % 2 == 0 else (5 - a) for i, a in enumerate(answers))


def main() -> int:
    trials = load_csvs(DATA / "study", "study_*.csv")
    sus = load_csvs(DATA / "study", "sus_*.csv")
    if trials.empty and sus.empty:
        print("No data/study files yet. Run sessions in the app: User study tab.")
        return 1
    out = {}
    plt = plot_style()

    if not sus.empty:
        sus["sus_check"] = sus[[f"q{i}" for i in range(1, 11)]].apply(lambda r: sus_score(r.tolist()), axis=1)
        s = sus.groupby("participant").sus_check.last()
        out["sus"] = {"n": int(len(s)), "mean": float(s.mean()), "sd": float(s.std(ddof=1)) if len(s) > 1 else 0.0,
                      "min": float(s.min()), "max": float(s.max())}
        fig, ax = plt.subplots(figsize=(7, 3.6))
        ax.bar(s.index, s.values, color=COLORS["gesture"])
        ax.axhline(TARGET_SUS, color=COLORS["mouse"], ls="--", label="O4 target: SUS 70")
        ax.axhline(68, color="grey", ls=":", label="Average SUS (68)")
        ax.set_ylim(0, 100)
        ax.set_xlabel("Participant")
        ax.set_ylabel("SUS score (0-100)")
        ax.legend(loc="lower right")
        save_figure(fig, "study_sus", "System Usability Scale score per participant (0-100) after using HoloGest.")
        plt.close(fig)

    if not trials.empty:
        cond = trials.groupby("condition").agg(trials=("success", "size"), success_rate=("success", "mean"),
                                                median_time_s=("time_ms", lambda v: np.median(v) / 1000))
        out["conditions"] = cond.reset_index().to_dict(orient="records")
        ok = trials[trials.success == 1]
        per = ok.groupby(["participant", "condition"]).time_ms.median().unstack()
        if {"gesture", "mouse"} <= set(per.columns):
            per = per.dropna()
            ratio = per.gesture / per.mouse
            out["time_ratio_gesture_over_mouse"] = {"median": float(ratio.median()), "n_paired": int(len(per))}
            if len(per) >= 5:
                st = wilcoxon(per.gesture, per.mouse)
                out["wilcoxon_p"] = float(st.pvalue)
        fig, ax = plt.subplots(figsize=(5.5, 3.8))
        conds = [c for c in ["gesture", "mouse"] if c in set(ok.condition)]
        ax.boxplot([ok[ok.condition == c].time_ms / 1000 for c in conds], tick_labels=conds, showfliers=True,
                   widths=0.5, medianprops={"color": "black"})
        ax.set_xlabel("Input method")
        ax.set_ylabel("Task time for successful trials (s)")
        save_figure(fig, "study_time", "Docking task time (seconds, successful trials) with hand gestures vs a mouse.")
        plt.close(fig)
        cond.to_csv(RESULTS / "study_summary.csv")

    n_users = len(set(trials.participant)) if not trials.empty else 0
    g = next((c for c in out.get("conditions", []) if c["condition"] == "gesture"), None)
    out["n_users"] = n_users
    out["meets_target"] = bool(
        out.get("sus", {}).get("mean", 0) >= TARGET_SUS and g is not None and g["success_rate"] >= TARGET_SUCCESS
        and out.get("time_ratio_gesture_over_mouse", {}).get("median", 99) <= TARGET_RATIO and n_users >= TARGET_USERS)
    update_summary("O4", out)
    print(json.dumps(out, indent=2, default=float))
    return 0


if __name__ == "__main__":
    sys.exit(main())
