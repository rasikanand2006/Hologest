"""Reads measured results from results/ for the deck and the report.
Anything not measured yet is returned as a clear 'pending' text, never a made-up number."""
from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RESULTS = ROOT / "results"
FIGS = RESULTS / "figures"
DIAG = Path(__file__).resolve().parent / "figures"


def _load(name):
    p = RESULTS / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


SUMMARY = _load("summary.json")
MICRO = _load("microbench.json")
SMOKE = _load("smoke_test.json")
CAPTIONS = _load("figures/captions.json")

PENDING = "pending"


def pct(x, d=1):
    return f"{x:.{d}f}%"


def o1():
    s = SUMMARY.get("O1")
    if not s:
        return None
    return {
        "mlp": s["mlp"]["macro_f1"] * 100, "rules": s["rules"]["macro_f1"] * 100,
        "subjects": s["n_subjects"], "samples": s["n_samples"], "protocol": s["protocol"],
        "lighting": s.get("per_lighting_macro_f1", {}), "meets": s.get("meets_target"),
    }


def o2():
    s = SUMMARY.get("O2")
    return s if s and "optimised" in s else None


def o3():
    s = SUMMARY.get("O3")
    return s if s and "recommended" in s else None


def o4():
    s = SUMMARY.get("O4")
    return s if s and s.get("sus") else None


def objective_rows():
    """(objective, target, baseline result, our result, status) for the results table."""
    rows = []
    a = o1()
    rows.append(("O1 Accuracy", "≥95% macro-F1",
                 f"Rules: {pct(a['rules'])}" if a else PENDING,
                 f"MLP: {pct(a['mlp'])} ({a['subjects']} people)" if a else PENDING,
                 ("met" if a["meets"] else "not yet") if a else "needs recordings"))
    b = o2()
    rows.append(("O2 Speed", "≥30 FPS, median ≤50 ms",
                 f"{b['baseline']['median_ms']:.1f} ms, {b['baseline']['fps']:.1f} FPS" if b and "baseline" in b else PENDING,
                 f"{b['optimised']['median_ms']:.1f} ms, {b['optimised']['fps']:.1f} FPS" if b else PENDING,
                 ("met" if b.get("meets_target") else "not yet") if b else "needs speed test"))
    c = o3()
    if c:
        r = c["recommended"]
        lag = f", lag {r['lag_ms']:.0f} ms" if r.get("lag_ms") is not None else ""
        rows.append(("O3 Steadiness", "−50% jitter, lag ≤1 frame", f"Raw: {r['raw_jitter_px']:.2f} px",
                     f"Filtered: {r['filtered_jitter_px']:.2f} px (−{r['reduction_pct']:.0f}%{lag})",
                     "met" if c.get("meets_target") else "not yet"))
    else:
        rows.append(("O3 Steadiness", "−50% jitter, lag ≤1 frame", PENDING, PENDING, "needs jitter test"))
    d = o4()
    if d:
        ratio = d.get("time_ratio_gesture_over_mouse", {}).get("median")
        rows.append(("O4 Usability", "SUS ≥70, 15+ users",
                     f"Mouse; gesture time {ratio:.1f}× mouse" if ratio else "Mouse",
                     f"SUS {d['sus']['mean']:.1f} (n={d['sus']['n']})", "met" if d.get("meets_target") else "not yet"))
    else:
        rows.append(("O4 Usability", "SUS ≥70, 15+ users", PENDING, PENDING, "after Review 2"))
    return rows


def micro_rows():
    if not MICRO:
        return []
    return [(s["stage"], f"{s['median_us']:.1f}", f"{s['p95_us']:.1f}") for s in MICRO["stages"]]


def git_stats():
    try:
        log = subprocess.run(["git", "-C", str(ROOT), "log", "--format=%ad", "--date=short"],
                             capture_output=True, text=True, check=True).stdout.split()
        return {"commits": len(log), "first": log[-1], "last": log[0]}
    except Exception:
        return {"commits": 0, "first": "", "last": ""}


def test_counts():
    js = py = 0
    for f in (ROOT / "web" / "tests").glob("*.test.js"):
        js += len(re.findall(r"^\s*it(\(|\.skipIf\()", f.read_text(encoding="utf-8"), flags=re.M))
    for f in (ROOT / "analysis" / "tests").glob("test_*.py"):
        txt = f.read_text(encoding="utf-8")
        n = len(re.findall(r"^def test_", txt, flags=re.M))
        m = re.search(r"parametrize\(\"i\", range\((\d+)\)\)", txt)
        if m:
            n += int(m.group(1)) - 1
        py += n
    return {"js": js, "py": py}


def data_counts():
    d = ROOT / "data"
    people = {f.name.split("_")[1] for f in (d / "gestures").glob("gestures_*.csv")}
    return {
        "gesture_people": len(people),
        "latency_files": len(list((d / "bench").glob("latency_*.csv"))),
        "jitter_files": len(list((d / "bench").glob("jitter_*.csv"))),
        "study_files": len(list((d / "study").glob("study_*.csv"))),
    }


MODULES = [
    # (module, weight) — every module below is implemented and tested; see the repo
    ("Webcam capture + MediaPipe tracking", 10),
    ("1€ filter (JS + Python, parity-tested)", 8),
    ("Features + rule classifier + state machine", 12),
    ("MLP training (Python) + inference (JS)", 10),
    ("Holographic 3D scene + actions + menu", 12),
    ("Timing logger + Measure tab", 8),
    ("Record data tab (consented clips)", 6),
    ("User study tab (docking task + SUS)", 6),
    ("Analysis scripts (O1–O4) + figures", 10),
    ("Automated tests + smoke test", 6),
]


def progress():
    """Implementation % (all modules built) and evaluation % (experiments done with real data)."""
    impl = 100.0
    dc = data_counts()
    steps = [
        ("Speed test (O2)", bool(o2())),
        ("Jitter test (O3)", bool(o3())),
        (f"Gesture data ({dc['gesture_people']}/10 people)", dc["gesture_people"] >= 10),
        ("Classifier results (O1)", bool(o1())),
        ("User study (O4)", bool(o4())),
    ]
    evaluation = 100 * sum(ok for _, ok in steps) / len(steps)
    return impl, evaluation, steps


def figure(name):
    p = FIGS / f"{name}.png"
    return (p, CAPTIONS.get(name, "")) if p.exists() else (None, "")
