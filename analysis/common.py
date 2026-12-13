"""Shared code for the HoloGest analysis scripts.

The 1 euro filter, the hand features and the rule classifier here are the same as in
web/src/oneEuro.js, web/src/features.js and web/src/rules.js. tests/test_parity.py checks that
Python and JavaScript give the same numbers, so offline results match what the app does live.
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import pandas as pd

import os

ROOT = Path(__file__).resolve().parents[1]
# The tests point these at a temporary folder so synthetic test data never mixes with real results.
DATA = Path(os.environ.get("HOLOGEST_DATA", ROOT / "data"))
RESULTS = Path(os.environ.get("HOLOGEST_RESULTS", ROOT / "results"))
FIGURES = RESULTS / "figures"
SUMMARY = RESULTS / "summary.json"
MODEL_OUT = Path(os.environ.get("HOLOGEST_MODEL", ROOT / "web" / "public" / "models" / "gesture_mlp.json"))

GESTURES = ["pinch", "swipe_left", "swipe_right", "spread", "fist", "open_palm"]
GESTURE_NAMES = {
    "pinch": "Pinch", "swipe_left": "Swipe left", "swipe_right": "Swipe right",
    "spread": "Spread", "fist": "Fist", "open_palm": "Open palm", "none": "None",
}

# --- must match web/src/config.js ---
FILTER_DEFAULTS = {"min_cutoff": 1.2, "beta": 8.0, "d_cutoff": 1.0}
VELOCITY_LOOKBACK = 6
HISTORY_LENGTH = 12
RULES = {
    "pinch_dist": 0.35,
    "pinch_min_reach": 1.0,
    "extend_ratio": 1.15,
    "swipe_speed": 4.0,
    "swipe_dominance": 2.0,
    "spread_angle": 10.0,
}

# landmark indices
WRIST, THUMB_MCP, THUMB_TIP = 0, 2, 4
INDEX_TIP, MIDDLE_MCP, PINKY_MCP = 8, 9, 17
FINGERS = [(5, 6, 8), (9, 10, 12), (13, 14, 16), (17, 18, 20)]  # (mcp, pip, tip)


# ---------------------------------------------------------------- 1 euro filter
def _alpha(cutoff, dt):
    tau = 1.0 / (2.0 * math.pi * cutoff)
    return 1.0 / (1.0 + tau / dt)


def one_euro(x: np.ndarray, t: np.ndarray, min_cutoff=1.0, beta=0.0, d_cutoff=1.0) -> np.ndarray:
    """Filter a signal x of shape (T, ...) sampled at times t (seconds), like OneEuroFilter in JS."""
    x = np.asarray(x, dtype=float)
    out = np.empty_like(x)
    out[0] = x[0]
    x_prev = x[0].copy()
    dx_prev = np.zeros_like(x[0])
    t_prev = t[0]
    for k in range(1, len(x)):
        dt = t[k] - t_prev
        if dt <= 0:
            out[k] = x_prev
            continue
        dx = (x[k] - x_prev) / dt
        dx_hat = dx_prev + _alpha(d_cutoff, dt) * (dx - dx_prev)
        cutoff = min_cutoff + beta * np.abs(dx_hat)
        tau = 1.0 / (2.0 * math.pi * cutoff)
        a = 1.0 / (1.0 + tau / dt)
        x_hat = x_prev + a * (x[k] - x_prev)
        out[k] = x_hat
        x_prev, dx_prev, t_prev = x_hat, dx_hat, t[k]
    return out


# ---------------------------------------------------------------- features
def landmark_array(df: pd.DataFrame, prefix: str = "") -> np.ndarray:
    """(N, 21, 3) array from columns {prefix}x0..{prefix}z20."""
    cols = [f"{prefix}{a}{i}" for i in range(21) for a in "xyz"]
    return df[cols].to_numpy(dtype=float).reshape(-1, 21, 3)


def to_hand_space(lms: np.ndarray, aspect: float) -> np.ndarray:
    """Mirror x and scale x, z by the aspect ratio (same as toHandSpace in JS). Works on (...,21,3)."""
    out = np.array(lms, dtype=float, copy=True)
    out[..., 0] = (1.0 - out[..., 0]) * aspect
    out[..., 2] = out[..., 2] * aspect
    return out


def palm_size(p: np.ndarray) -> float:
    s = math.hypot(p[MIDDLE_MCP, 0] - p[WRIST, 0], p[MIDDLE_MCP, 1] - p[WRIST, 1])
    return s or 1e-6


def _dist(a, b):
    return float(np.sqrt(np.sum((a - b) ** 2)))


def _angle_deg(a, b):
    n = math.hypot(*a) * math.hypot(*b) or 1e-9
    c = max(-1.0, min(1.0, (a[0] * b[0] + a[1] * b[1]) / n))
    return math.degrees(math.acos(c))


def pose_features(p: np.ndarray, extend_ratio: float = RULES["extend_ratio"]) -> dict:
    s = palm_size(p)
    w = p[WRIST]
    pose = ((p - w) / s).reshape(-1)
    ext = [0, 0, 0, 0, 0]
    ext[0] = int(_dist(p[THUMB_TIP], p[PINKY_MCP]) > extend_ratio * _dist(p[THUMB_MCP], p[PINKY_MCP]))
    for i, (_, pip, tip) in enumerate(FINGERS):
        ext[i + 1] = int(_dist(p[tip], w) > extend_ratio * _dist(p[pip], w))
    pinch = _dist(p[THUMB_TIP], p[INDEX_TIP]) / s
    reach = _dist(p[INDEX_TIP], w) / s
    dirs = [(p[tip, 0] - p[mcp, 0], p[tip, 1] - p[mcp, 1]) for mcp, _, tip in FINGERS]
    spread = sum(_angle_deg(dirs[i], dirs[i + 1]) for i in range(3)) / 3
    return {"s": s, "pose": pose, "ext": ext, "pinch": pinch, "reach": reach, "spread": spread}


def compute_features(ts, ps, lookback: int = VELOCITY_LOOKBACK) -> dict:
    """Features of the last frame. ts: times (s), ps: hand-space landmarks, oldest first."""
    f = pose_features(ps[-1])
    vx = vy = 0.0
    j = len(ps) - 1 - lookback
    if j >= 0:
        dt = ts[-1] - ts[j]
        if dt > 0:
            s_mean = (f["s"] + palm_size(ps[j])) / 2
            vx = (ps[-1][WRIST, 0] - ps[j][WRIST, 0]) / dt / s_mean
            vy = (ps[-1][WRIST, 1] - ps[j][WRIST, 1]) / dt / s_mean
    f["vx"], f["vy"] = vx, vy
    return f


def to_vector(f: dict) -> np.ndarray:
    return np.concatenate([f["pose"], [f["vx"], f["vy"]], f["ext"], [f["pinch"], f["spread"] / 45]])


FEATURE_LENGTH = 63 + 2 + 5 + 2


def classify_rules(f: dict, r: dict = RULES) -> str:
    fingers = sum(f["ext"][1:])
    if f["pinch"] < r["pinch_dist"] and f["reach"] > r["pinch_min_reach"]:
        return "pinch"
    if fingers >= 3 and abs(f["vx"]) > r["swipe_speed"] and abs(f["vx"]) > r["swipe_dominance"] * abs(f["vy"]):
        return "swipe_right" if f["vx"] > 0 else "swipe_left"
    if fingers == 0:
        return "fist"
    if fingers == 4:
        return "spread" if f["spread"] > r["spread_angle"] else "open_palm"
    return "none"


def sequence_features(t_s: np.ndarray, lms: np.ndarray, aspect: float, filt: dict | None = FILTER_DEFAULTS):
    """Features for every frame of one clip, as the live app computes them (filter -> history -> features)."""
    x = lms.reshape(len(lms), -1)
    if filt is not None:
        x = one_euro(x, t_s, filt["min_cutoff"], filt["beta"], filt["d_cutoff"])
    hs = to_hand_space(x.reshape(-1, 21, 3), aspect)
    feats = []
    for k in range(len(hs)):
        a = max(0, k - HISTORY_LENGTH + 1)
        feats.append(compute_features(t_s[a : k + 1], hs[a : k + 1]))
    return feats


# ---------------------------------------------------------------- results helpers
def load_csvs(folder: Path, pattern: str) -> pd.DataFrame:
    files = sorted(folder.glob(pattern))
    if not files:
        return pd.DataFrame()
    frames = []
    for f in files:
        d = pd.read_csv(f)
        d["source_file"] = f.name
        frames.append(d)
    return pd.concat(frames, ignore_index=True)


def update_summary(key: str, value) -> None:
    RESULTS.mkdir(parents=True, exist_ok=True)
    data = json.loads(SUMMARY.read_text()) if SUMMARY.exists() else {}
    data[key] = value
    SUMMARY.write_text(json.dumps(data, indent=2, default=float))


def save_figure(fig, name: str, caption: str) -> Path:
    FIGURES.mkdir(parents=True, exist_ok=True)
    path = FIGURES / f"{name}.png"
    fig.savefig(path, dpi=200, bbox_inches="tight")
    cap_file = FIGURES / "captions.json"
    caps = json.loads(cap_file.read_text()) if cap_file.exists() else {}
    caps[name] = caption
    cap_file.write_text(json.dumps(caps, indent=2))
    return path


def plot_style():
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    plt.rcParams.update({
        "font.size": 11, "axes.titlesize": 12, "axes.labelsize": 11, "legend.fontsize": 10,
        "axes.spines.top": False, "axes.spines.right": False, "figure.dpi": 100,
    })
    return plt


COLORS = {"baseline": "#9a1b30", "optimised": "#16295c", "raw": "#9a1b30", "filtered": "#16295c",
          "rules": "#9a1b30", "mlp": "#16295c", "gesture": "#16295c", "mouse": "#9a1b30"}
