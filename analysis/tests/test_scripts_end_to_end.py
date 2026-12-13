"""Runs every analysis script on synthetic files in a temporary folder (never the real data/ or results/)."""
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np

from tests.synth import gesture_csv, jitter_csv, latency_csv, study_csvs

HERE = Path(__file__).resolve().parents[1]


def run(script, tmp):
    env = dict(os.environ, HOLOGEST_DATA=str(tmp / "data"), HOLOGEST_RESULTS=str(tmp / "results"),
               HOLOGEST_MODEL=str(tmp / "model.json"), MPLBACKEND="Agg")
    r = subprocess.run([sys.executable, str(HERE / script)], cwd=HERE, env=env, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    return r.stdout


def test_all_scripts(tmp_path):
    rng = np.random.default_rng(1)
    (tmp_path / "data/bench").mkdir(parents=True)
    (tmp_path / "data/gestures").mkdir(parents=True)
    (tmp_path / "data/study").mkdir(parents=True)
    for cfg in ["baseline", "optimised"]:
        latency_csv(cfg, rng).to_csv(tmp_path / f"data/bench/latency_{cfg}_x.csv", index=False)
    for kind in ["still", "move"]:
        jitter_csv(kind, rng).to_csv(tmp_path / f"data/bench/jitter_{kind}_mid_x.csv", index=False)
    for s in ["P01", "P02", "P03"]:
        gesture_csv(s, "normal", rng, reps=3).to_csv(tmp_path / f"data/gestures/gestures_{s}_normal_x.csv", index=False)
    trials, sus = study_csvs(rng)
    trials.to_csv(tmp_path / "data/study/study_all_x.csv", index=False)
    sus.to_csv(tmp_path / "data/study/sus_all_x.csv", index=False)

    for s in ["latency.py", "jitter.py", "train.py", "study.py"]:
        run(s, tmp_path)

    summary = json.loads((tmp_path / "results/summary.json").read_text())
    assert summary["O2"]["optimised"]["median_ms"] < summary["O2"]["baseline"]["median_ms"]
    assert summary["O3"]["recommended"]["reduction_pct"] > 0
    assert summary["O1"]["protocol"] == "leave-one-subject-out"
    assert 0 <= summary["O1"]["mlp"]["macro_f1"] <= 1
    assert summary["O4"]["sus"]["n"] == 6
    model = json.loads((tmp_path / "model.json").read_text())
    assert len(model["layers"]) == 3 and len(model["mean"]) == 72
    figs = {p.stem for p in (tmp_path / "results/figures").glob("*.png")}
    assert {"latency_boxplot", "jitter_bar", "jitter_tradeoff", "confusion_matrices", "study_sus"} <= figs
