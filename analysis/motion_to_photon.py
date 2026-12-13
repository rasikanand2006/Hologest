"""Motion-to-photon delay (real hand -> pixels on screen), measured with a slow-motion phone video.

How: film the hand and the laptop screen together at 240 fps. Do 20 quick pinches or swipes.
For each one, note the video frame where the hand starts the gesture and the frame where the
screen first changes, in data/bench/motion_to_photon.csv with columns:
    trial,hand_frame,screen_frame,video_fps
Output: results/summary.json["motion_to_photon"]  (target: 100 ms or less)
"""
from __future__ import annotations

import json
import sys

import numpy as np
import pandas as pd

from common import DATA, update_summary

TARGET_MS = 100.0


def main() -> int:
    f = DATA / "bench" / "motion_to_photon.csv"
    if not f.exists():
        print(f"No {f.relative_to(DATA.parent)} yet. See the instructions at the top of this script.")
        return 1
    d = pd.read_csv(f)
    ms = (d.screen_frame - d.hand_frame) / d.video_fps * 1000
    res = {"trials": int(len(ms)), "median_ms": float(np.median(ms)), "p95_ms": float(np.percentile(ms, 95)),
           "resolution_ms": float(1000 / d.video_fps.iloc[0])}
    res["meets_target"] = bool(res["median_ms"] <= TARGET_MS)
    update_summary("motion_to_photon", res)
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
