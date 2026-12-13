"""Objective O3 (steadiness): jitter of a still hand, raw vs 1 euro filtered, and the lag the filter adds.

Input : data/bench/jitter_still_*.csv and jitter_move_*.csv  (Measure tab -> Jitter test)
Output: results/jitter_summary.csv, results/filter_sweep.csv, results/filter_recommended.json,
        results/figures/jitter_*.png, results/summary.json["O3"]

Jitter = RMS frame-to-frame movement of the 21 landmarks while the hand is held still, in pixels
         (the size of the small jumps people see as shaking).
Lag    = the time shift that best lines up the filtered moving-hand track with the raw one, in ms.
The filter is applied offline to the raw landmarks with the same code as the app, so every
parameter pair can be tested on the same recording (the parameter sweep).
"""
from __future__ import annotations

import json
import sys

import numpy as np
import pandas as pd

from common import (COLORS, DATA, FILTER_DEFAULTS, RESULTS, landmark_array, load_csvs, one_euro,
                    plot_style, save_figure, update_summary)

TARGET_REDUCTION = 50.0  # percent
MIN_CUTOFFS = [0.1, 0.2, 0.3, 0.5, 0.7, 1.0, 1.2, 1.5, 2.0, 3.0, 4.0, 5.0]
BETAS = [0, 0.5, 1, 2, 4, 6, 8, 12, 16, 24, 32, 40]


def clips(df: pd.DataFrame):
    """Yield (meta, t_seconds, landmarks in pixels (T,21,2), raw normalised (T,21,3))."""
    for src, d in df.groupby("source_file"):
        d = d.sort_values("t")
        lms = landmark_array(d, "raw_")
        px = lms[..., :2] * np.array([d.width.iloc[0], d.height.iloc[0]])
        yield {"file": src, "kind": d.kind.iloc[0], "distance": d.distance.iloc[0]}, d.t.to_numpy() / 1000, px, lms, d


def jitter_px(px: np.ndarray) -> float:
    step = np.diff(px, axis=0)  # (T-1, 21, 2)
    return float(np.sqrt(np.mean(np.sum(step ** 2, axis=-1))))


def filtered_px(lms, t, w, h, p) -> np.ndarray:
    x = one_euro(lms.reshape(len(lms), -1), t, p["min_cutoff"], p["beta"], p["d_cutoff"]).reshape(-1, 21, 3)
    return x[..., :2] * np.array([w, h])


def lag_ms(t: np.ndarray, raw: np.ndarray, flt: np.ndarray, max_ms: int = 200) -> float:
    """Shift (ms) that minimises the squared difference between filtered(t) and raw(t - shift)."""
    tt = t - t[0]
    tq = np.arange(0.3, tt[-1] - 0.05, 0.005)  # skip the start-up of the filter
    sig_r = raw.mean(axis=1)  # hand centre (x, y) per frame
    sig_f = flt.mean(axis=1)
    f_q = np.stack([np.interp(tq, tt, sig_f[:, j]) for j in range(sig_f.shape[1])], axis=1)
    def err(s):
        r_q = np.stack([np.interp(tq - s / 1000, tt, sig_r[:, j]) for j in range(sig_r.shape[1])], axis=1)
        return np.mean((f_q - r_q) ** 2)

    coarse = min(range(0, max_ms + 1, 5), key=err)  # 5 ms steps, then 1 ms around the best
    return float(min(range(max(0, coarse - 5), min(max_ms, coarse + 5) + 1), key=err))


def main() -> int:
    df = load_csvs(DATA / "bench", "jitter_*.csv")
    if df.empty:
        print("No data/bench/jitter_*.csv files yet. Record them in the app: Measure tab -> Jitter test.")
        return 1
    still = [c for c in clips(df) if c[0]["kind"] == "still"]
    move = [c for c in clips(df) if c[0]["kind"] == "move"]
    if not still:
        print("Need at least one still-hand recording.")
        return 1

    frame_ms = float(np.median(np.concatenate([np.diff(c[1]) for c in still])) * 1000)

    # --- parameter sweep: every (min_cutoff, beta) pair on every clip
    sweep = []
    for mc in MIN_CUTOFFS:
        for b in BETAS:
            p = {"min_cutoff": mc, "beta": b, "d_cutoff": 1.0}
            red = []
            for meta, t, px, lms, d in still:
                j0 = jitter_px(px)
                j1 = jitter_px(filtered_px(lms, t, d.width.iloc[0], d.height.iloc[0], p))
                red.append(100 * (1 - j1 / j0))
            lags = [lag_ms(t, px, filtered_px(lms, t, d.width.iloc[0], d.height.iloc[0], p)) for meta, t, px, lms, d in move]
            sweep.append({"min_cutoff": mc, "beta": b, "jitter_reduction_pct": float(np.mean(red)),
                          "lag_ms": float(np.mean(lags)) if lags else float("nan")})
    sweep = pd.DataFrame(sweep)
    RESULTS.mkdir(exist_ok=True)
    sweep.to_csv(RESULTS / "filter_sweep.csv", index=False)

    # recommended: biggest jitter reduction with lag of at most one frame
    ok = sweep[sweep.lag_ms <= frame_ms] if move else sweep
    best = (ok if len(ok) else sweep).sort_values("jitter_reduction_pct", ascending=False).iloc[0]
    rec = {"min_cutoff": float(best.min_cutoff), "beta": float(best.beta), "d_cutoff": 1.0,
           "jitter_reduction_pct": float(best.jitter_reduction_pct), "lag_ms": float(best.lag_ms),
           "frame_ms": frame_ms, "rule": "largest jitter reduction with lag <= 1 frame"}
    (RESULTS / "filter_recommended.json").write_text(json.dumps(rec, indent=2))

    # --- per-clip table at the default and the recommended parameters
    rows = []
    for name, p in [("default", FILTER_DEFAULTS), ("recommended", rec)]:
        for meta, t, px, lms, d in still:
            f = filtered_px(lms, t, d.width.iloc[0], d.height.iloc[0], p)
            j0, j1 = jitter_px(px), jitter_px(f)
            rows.append({**meta, "params": name, "min_cutoff": p["min_cutoff"], "beta": p["beta"], "frames": len(t),
                         "raw_jitter_px": j0, "filtered_jitter_px": j1, "reduction_pct": 100 * (1 - j1 / j0)})
        for meta, t, px, lms, d in move:
            f = filtered_px(lms, t, d.width.iloc[0], d.height.iloc[0], p)
            rows.append({**meta, "params": name, "min_cutoff": p["min_cutoff"], "beta": p["beta"], "frames": len(t),
                         "lag_ms": lag_ms(t, px, f)})
    table = pd.DataFrame(rows)
    table.to_csv(RESULTS / "jitter_summary.csv", index=False)

    # check: the app's live filtered points match the offline filter (same parameters, same code)
    parity = []
    for meta, t, px, lms, d in still + move:
        if d.filter_on.iloc[0] == 1:
            p = {"min_cutoff": d.min_cutoff.iloc[0], "beta": d.beta.iloc[0], "d_cutoff": d.d_cutoff.iloc[0]}
            live = landmark_array(d, "flt_")[..., :2] * np.array([d.width.iloc[0], d.height.iloc[0]])
            parity.append(float(np.max(np.abs(live - filtered_px(lms, t, d.width.iloc[0], d.height.iloc[0], p)))))

    figures(table, sweep, rec, frame_ms, bool(move))

    st = table[(table.kind == "still")]
    mv = table[(table.kind == "move")]
    summ = {"frame_ms": frame_ms, "recommended_params": rec, "still_clips": len(still), "move_clips": len(move)}
    for name in ["default", "recommended"]:
        s = st[st.params == name]
        summ[name] = {
            "raw_jitter_px": float(s.raw_jitter_px.mean()), "filtered_jitter_px": float(s.filtered_jitter_px.mean()),
            "reduction_pct": float(s.reduction_pct.mean()),
            "lag_ms": float(mv[mv.params == name].lag_ms.mean()) if len(mv) else None,
        }
    r = summ["recommended"]
    summ["meets_target"] = bool(r["reduction_pct"] >= TARGET_REDUCTION and (r["lag_ms"] is None or r["lag_ms"] <= frame_ms))
    summ["live_vs_offline_max_diff_px"] = max(parity) if parity else None
    update_summary("O3", summ)
    print(table.round(2).to_string(index=False))
    print(json.dumps(summ, indent=2))
    return 0


def figures(table, sweep, rec, frame_ms, have_move):
    plt = plot_style()
    st = table[(table.kind == "still") & (table.params == "recommended")]
    by = st.groupby("distance")[["raw_jitter_px", "filtered_jitter_px"]].mean()
    fig, ax = plt.subplots(figsize=(6, 3.8))
    x = np.arange(len(by))
    ax.bar(x - 0.18, by.raw_jitter_px, 0.36, color=COLORS["raw"], label="Raw MediaPipe landmarks (baseline)")
    ax.bar(x + 0.18, by.filtered_jitter_px, 0.36, color=COLORS["filtered"],
           label=f"1€ filter (min cutoff {rec['min_cutoff']}, beta {rec['beta']})")
    ax.set_xticks(x, by.index)
    ax.set_xlabel("Hand distance from camera")
    ax.set_ylabel("Jitter, RMS frame-to-frame movement (px)")
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.18), frameon=False)
    save_figure(fig, "jitter_bar", "Jitter of a still hand: RMS frame-to-frame movement of the 21 landmarks "
                "(pixels), raw vs 1€ filtered, per hand distance.")
    plt.close(fig)

    if have_move:
        fig, ax = plt.subplots(figsize=(6, 4))
        sc = ax.scatter(sweep.lag_ms, sweep.jitter_reduction_pct, c=np.log10(sweep.min_cutoff), cmap="viridis", s=22)
        ax.axvline(frame_ms, color="black", ls="--", lw=1, label=f"1 frame ({frame_ms:.0f} ms)")
        ax.axhline(TARGET_REDUCTION, color=COLORS["raw"], ls=":", lw=1.2, label="O3 target: 50% less jitter")
        ax.scatter([rec["lag_ms"]], [rec["jitter_reduction_pct"]], s=140, facecolors="none", edgecolors="red",
                   lw=2, label="chosen setting")
        cb = fig.colorbar(sc, ax=ax)
        cb.set_label("log10(min cutoff, Hz)")
        ax.set_xlabel("Added lag on a moving hand (ms)")
        ax.set_ylabel("Jitter reduction on a still hand (%)")
        ax.legend(loc="lower right", fontsize=9)
        save_figure(fig, "jitter_tradeoff", "Jitter-versus-lag trade-off of the 1€ filter on webcam hand landmarks: "
                    "each point is one (min cutoff, beta) pair. The circle is the chosen setting.")
        plt.close(fig)


if __name__ == "__main__":
    sys.exit(main())
