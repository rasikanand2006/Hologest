"""Run every analysis that has data, then print what is still missing.

    python analysis/run_all.py
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
STEPS = ["latency.py", "jitter.py", "train.py", "study.py", "motion_to_photon.py", "hagrid_check.py"]


def main() -> int:
    status = {}
    for s in STEPS:
        print(f"\n=== {s} ===")
        r = subprocess.run([sys.executable, str(HERE / s)], cwd=HERE)
        status[s] = "done" if r.returncode == 0 else "no data / skipped"
    print("\n=== Summary ===")
    for s, v in status.items():
        print(f"{s:24s} {v}")
    summ = HERE.parent / "results" / "summary.json"
    if summ.exists():
        data = json.loads(summ.read_text())
        for k in ["O1", "O2", "O3", "O4"]:
            if k in data:
                print(f"{k}: meets target = {data[k].get('meets_target')}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
