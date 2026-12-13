"""Synthetic hands and fake recordings in the exact CSV formats the app writes.
Used ONLY by the tests (in a temporary folder) to check that the analysis scripts run end to end.
These numbers are never results."""
from __future__ import annotations

import math

import numpy as np
import pandas as pd

MCP = [(0.45, 0.62), (0.49, 0.62), (0.53, 0.625), (0.57, 0.635)]


def hand(curled=(), spread_deg=4.0, pinch=False, scale=1.0, dx=0.0, dy=0.0):
    p = np.zeros((21, 3))
    p[0] = [0.5, 0.8, 0]
    p[1:5] = [[0.44, 0.76, -0.01], [0.40, 0.72, -0.02], [0.37, 0.68, -0.025], [0.34, 0.64, -0.03]]
    for i, (mx, my) in enumerate(MCP):
        b = 5 + i * 4
        ang = math.radians((i - 1.5) * spread_deg)
        ux, uy = math.sin(ang), -math.cos(ang)
        p[b] = [mx, my, 0]
        if i in curled:
            p[b + 1] = [mx + ux * 0.05, my + uy * 0.05, -0.02]
            p[b + 2] = [mx + ux * 0.04, my, -0.03]
            p[b + 3] = [mx, my + 0.03, -0.02]
        else:
            for k, L in enumerate([0.07, 0.115, 0.15]):
                p[b + 1 + k] = [mx + ux * L, my + uy * L, -0.005 * (k + 1)]
    if len(curled) == 4:
        p[3] = [0.43, 0.70, -0.03]
        p[4] = [0.47, 0.67, -0.035]
    if pinch:
        p[4] = p[8] + [0.01, 0.01, 0]
        p[3] = p[8] + [-0.02, 0.05, -0.02]
    c = p[0].copy()
    p = (p - c) * scale + c
    p[:, 0] += dx
    p[:, 1] += dy
    return p


POSES = {
    "pinch": dict(pinch=True),
    "spread": dict(spread_deg=18),
    "fist": dict(curled=(0, 1, 2, 3)),
    "open_palm": dict(spread_deg=3),
    "swipe_left": dict(spread_deg=4),
    "swipe_right": dict(spread_deg=4),
}


def gesture_csv(subject: str, lighting: str, rng, reps=4, fps=30, w=640, h=480) -> pd.DataFrame:
    rows, clip, t0 = [], 0, 0.0
    scale = rng.uniform(0.85, 1.15)
    for _ in range(reps):
        for label, opts in POSES.items():
            opts = dict(opts)
            if "spread_deg" in opts:
                opts["spread_deg"] += rng.normal(0, 1.5)
            vx = {"swipe_left": 1.0, "swipe_right": -1.0}.get(label, 0.0) * rng.uniform(0.8, 1.3)
            for k in range(45):
                t = t0 + k / fps
                move = vx * max(0.0, min(k - 10, 15)) / fps if vx else 0.0
                p = hand(scale=scale, dx=move, **opts) + rng.normal(0, 0.002, (21, 3))
                r = {"subject": subject, "lighting": lighting, "label": label, "clip": clip, "frame": k,
                     "t": t * 1000, "width": w, "height": h, "handedness": "Right"}
                for i in range(21):
                    r[f"x{i}"], r[f"y{i}"], r[f"z{i}"] = p[i]
                rows.append(r)
            clip += 1
            t0 += 3
    return pd.DataFrame(rows)


def jitter_csv(kind: str, rng, fps=30, w=640, h=480) -> pd.DataFrame:
    rows = []
    for k in range(300):
        dx = 0.08 * math.sin(2 * math.pi * 0.5 * k / fps) if kind == "move" else 0.0
        p = hand(dx=dx) + rng.normal(0, 0.0015, (21, 3))
        r = {"kind": kind, "distance": "mid", "frame": k, "t": k * 1000 / fps, "width": w, "height": h,
             "delegate": "GPU", "min_cutoff": 1.2, "beta": 8.0, "d_cutoff": 1.0, "filter_on": 0}
        for i in range(21):
            for a, v in zip("xyz", p[i]):
                r[f"raw_{a}{i}"] = v
                r[f"flt_{a}{i}"] = v
        rows.append(r)
    return pd.DataFrame(rows)


def latency_csv(config: str, rng, n=600) -> pd.DataFrame:
    base = {"baseline": 45.0, "optimised": 18.0}[config]
    t = np.cumsum(rng.normal(33.3, 2, n)) + 1000
    det = np.abs(rng.normal(base * 0.6, 3, n))
    rows = pd.DataFrame({
        "config": config, "delegate": "GPU" if config == "optimised" else "CPU", "width": 640, "height": 480,
        "num_hands": 1, "filter": 1, "classifier": "rules", "user_agent": "test",
        "frame": np.arange(n), "hand": 1, "label": "open_palm", "state": "open_palm", "action": "release",
        "t_capture": t - 10, "t_callback": t, "t_detect_end": t + det, "t_filter_end": t + det + 0.05,
        "t_classify_end": t + det + 0.15, "t_apply_end": t + det + 0.3,
    })
    rows["t_render"] = rows.t_apply_end + rng.uniform(0, 16.7, n)
    return rows


def study_csvs(rng, n_users=6):
    trials, sus = [], []
    for u in range(n_users):
        pid = f"U{u + 1:02d}"
        for cond, mean in [("gesture", 14.0), ("mouse", 8.0)]:
            for i in range(5):
                trials.append({"participant": pid, "condition": cond, "trial": i + 1, "success": int(rng.random() > 0.05),
                               "time_ms": int(rng.normal(mean, 2) * 1000), "target_x": 0, "target_y": 0,
                               "target_rot": 1.57, "target_scale": 1.6, "classifier": "rules"})
        ans = [int(v) for v in rng.integers(3, 6, 10)]
        ans = [a if i % 2 == 0 else 6 - a for i, a in enumerate(ans)]
        sus.append({"participant": pid, **{f"q{i + 1}": a for i, a in enumerate(ans)}, "sus": 0})
    return pd.DataFrame(trials), pd.DataFrame(sus)
