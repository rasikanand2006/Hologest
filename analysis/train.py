"""Objective O1 (accuracy): rule-based baseline vs a small MLP, tested leave-one-subject-out (LOSO).

Input : data/gestures/gestures_*.csv  (Record data tab)
Output: results/classifier_*.csv, results/figures/confusion_*.png, results/figures/f1_*.png,
        web/public/models/gesture_mlp.json (the model the app loads), results/summary.json["O1"]

How samples are made from 1.5 s clips (the same features the app computes live):
  raw landmarks -> 1€ filter (default settings) -> features of every frame (with 12-frame history).
  Hold gestures: frames after the first 10 (the hand is still getting into the pose before that).
  Swipes: only frames where the hand moves at least half as fast as its peak in that clip.
LOSO: train on all people but one, test on the one left out, repeat for every person.
So every reported number comes from a person the model has never seen.
"""
from __future__ import annotations

import json
import sys
from datetime import date

import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score
from sklearn.model_selection import GroupKFold, LeaveOneGroupOut
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from common import (COLORS, DATA, GESTURE_NAMES, GESTURES, MODEL_OUT, RESULTS, classify_rules, landmark_array,
                    load_csvs, plot_style, save_figure, sequence_features, to_vector, update_summary)

SKIP_START = 10
TARGET_F1 = 0.95
HIDDEN = (64, 32)


def build_dataset(df: pd.DataFrame):
    X, y, groups, light, rules, clip_ids = [], [], [], [], [], []
    for (subj, lig, clip, src), d in df.groupby(["subject", "lighting", "clip", "source_file"]):
        d = d.sort_values("t")
        if len(d) < SKIP_START + 5:
            continue
        label = d.label.iloc[0]
        t = d.t.to_numpy() / 1000
        feats = sequence_features(t, landmark_array(d), d.width.iloc[0] / d.height.iloc[0])
        if label.startswith("swipe"):
            speed = np.array([abs(f["vx"]) for f in feats])
            keep = [k for k in range(len(feats)) if k >= 6 and speed[k] >= 0.5 * speed.max() and speed.max() > 0]
        else:
            keep = list(range(SKIP_START, len(feats)))
        for k in keep:
            X.append(to_vector(feats[k]))
            y.append(label)
            groups.append(subj)
            light.append(lig)
            rules.append(classify_rules(feats[k]))
            clip_ids.append(f"{src}:{clip}")
    return (np.array(X), np.array(y), np.array(groups), np.array(light), np.array(rules), np.array(clip_ids))


def make_model(seed=0):
    return make_pipeline(
        StandardScaler(),
        MLPClassifier(hidden_layer_sizes=HIDDEN, alpha=1e-3, max_iter=600, early_stopping=True,
                      validation_fraction=0.15, n_iter_no_change=20, random_state=seed),
    )


def export_model(model, meta: dict) -> None:
    sc, mlp = model[0], model[-1]
    out = {
        "classes": [GESTURES[int(c)] for c in mlp.classes_],
        "mean": sc.mean_.tolist(),
        "scale": sc.scale_.tolist(),
        "layers": [{"W": W.tolist(), "b": b.tolist()} for W, b in zip(mlp.coefs_, mlp.intercepts_)],
        "meta": meta,
    }
    MODEL_OUT.parent.mkdir(parents=True, exist_ok=True)
    MODEL_OUT.write_text(json.dumps(out))


def macro_f1(y, p):
    return float(f1_score(y, p, labels=GESTURES, average="macro", zero_division=0))


def main() -> int:
    df = load_csvs(DATA / "gestures", "gestures_*.csv")
    if df.empty:
        print("No data/gestures/gestures_*.csv files yet. Record them in the app: Record data tab.")
        return 1
    X, y, g, light, rules, clips = build_dataset(df)
    subjects = sorted(set(g))
    print(f"{len(X)} samples, {len(set(clips))} clips, {len(subjects)} people: {subjects}")

    if len(subjects) >= 2:
        splitter, protocol = LeaveOneGroupOut(), "leave-one-subject-out"
        split_groups = g
    else:
        splitter, protocol = GroupKFold(n_splits=5), "5-fold by clip (only one person recorded: NOT a test on unseen users)"
        split_groups = clips

    # integer labels (index into GESTURES); this scikit-learn version fails on text labels with early stopping
    yi = np.array([GESTURES.index(c) for c in y])
    pred = np.empty_like(y)
    folds = []
    for tr, te in splitter.split(X, y, split_groups):
        m = make_model().fit(X[tr], yi[tr])
        pred[te] = np.array(GESTURES)[m.predict(X[te])]
        folds.append({"held_out": ",".join(sorted(set(split_groups[te])))[:40], "n_test": len(te),
                      "mlp_macro_f1": macro_f1(y[te], pred[te]), "rules_macro_f1": macro_f1(y[te], rules[te])})
    folds = pd.DataFrame(folds)

    res = {
        "protocol": protocol, "n_samples": int(len(X)), "n_clips": int(len(set(clips))), "n_subjects": len(subjects),
        "mlp": {"macro_f1": macro_f1(y, pred), "accuracy": float(accuracy_score(y, pred)),
                "fold_mean": float(folds.mlp_macro_f1.mean()), "fold_sd": float(folds.mlp_macro_f1.std(ddof=0))},
        "rules": {"macro_f1": macro_f1(y, rules), "accuracy": float(accuracy_score(y, rules)),
                  "fold_mean": float(folds.rules_macro_f1.mean()), "fold_sd": float(folds.rules_macro_f1.std(ddof=0))},
        "per_class_f1": {
            "mlp": dict(zip(GESTURES, f1_score(y, pred, labels=GESTURES, average=None, zero_division=0).round(4).tolist())),
            "rules": dict(zip(GESTURES, f1_score(y, rules, labels=GESTURES, average=None, zero_division=0).round(4).tolist())),
        },
        "per_lighting_macro_f1": {
            lig: {"mlp": macro_f1(y[light == lig], pred[light == lig]), "rules": macro_f1(y[light == lig], rules[light == lig])}
            for lig in sorted(set(light))
        },
        "samples_per_class": {c: int((y == c).sum()) for c in GESTURES},
    }
    res["meets_target"] = bool(res["mlp"]["macro_f1"] >= TARGET_F1 and len(subjects) >= 2)

    RESULTS.mkdir(exist_ok=True)
    folds.to_csv(RESULTS / "classifier_folds.csv", index=False)
    pd.DataFrame({"true": y, "mlp": pred, "rules": rules, "subject": g, "lighting": light}).to_csv(
        RESULTS / "classifier_predictions.csv", index=False)
    figures(y, pred, rules, folds, res)

    final = make_model().fit(X, yi)
    export_model(final, {"trained_on": str(date.today()), "n_samples": int(len(X)), "n_subjects": len(subjects),
                         "loso_macro_f1": res["mlp"]["macro_f1"], "protocol": protocol, "hidden": list(HIDDEN)})
    res["model_file"] = MODEL_OUT.name
    update_summary("O1", res)
    print(folds.round(3).to_string(index=False))
    print(json.dumps({k: res[k] for k in ["protocol", "mlp", "rules", "per_lighting_macro_f1"]}, indent=2))
    return 0


def figures(y, pred, rules, folds, res):
    plt = plot_style()
    names = [GESTURE_NAMES[c] for c in GESTURES]
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.6))
    for ax, (title, p) in zip(axes, [("Rule-based baseline", rules), ("MLP", pred)]):
        labels = GESTURES + (["none"] if (p == "none").any() else [])
        cm = confusion_matrix(y, p, labels=labels)[: len(GESTURES)]
        cmn = cm / np.maximum(cm.sum(axis=1, keepdims=True), 1)
        im = ax.imshow(cmn, cmap="Blues", vmin=0, vmax=1)
        ax.set_xticks(range(len(labels)), [GESTURE_NAMES[c] for c in labels], rotation=40, ha="right")
        ax.set_yticks(range(len(GESTURES)), names)
        ax.set_xlabel("Predicted gesture")
        ax.set_ylabel("True gesture")
        ax.set_title(f"{title} (macro-F1 {macro_f1(y, p) * 100:.1f}%)")
        for i in range(cmn.shape[0]):
            for j in range(cmn.shape[1]):
                ax.text(j, i, f"{cmn[i, j] * 100:.0f}", ha="center", va="center", fontsize=8,
                        color="white" if cmn[i, j] > 0.5 else "black")
    fig.colorbar(im, ax=axes, fraction=0.025, label="Share of true class")
    save_figure(fig, "confusion_matrices", f"Confusion matrices (% of each true gesture), {res['protocol']}. "
                "Left: rule-based baseline. Right: MLP.")
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(7, 3.8))
    x = np.arange(len(GESTURES))
    ax.bar(x - 0.2, [res["per_class_f1"]["rules"][c] * 100 for c in GESTURES], 0.4, color=COLORS["rules"], label="Rule-based baseline")
    ax.bar(x + 0.2, [res["per_class_f1"]["mlp"][c] * 100 for c in GESTURES], 0.4, color=COLORS["mlp"], label="MLP")
    ax.axhline(95, color="black", ls="--", lw=1, label="O1 target: 95%")
    ax.set_xticks(x, names)
    ax.set_ylabel("F1 score (%)")
    ax.set_xlabel("Gesture")
    ax.set_ylim(0, 105)
    ax.legend(loc="lower right")
    save_figure(fig, "f1_per_gesture", f"F1 score per gesture, rule-based baseline vs MLP ({res['protocol']}).")
    plt.close(fig)

    if len(folds) > 1:
        fig, ax = plt.subplots(figsize=(7, 3.6))
        x = np.arange(len(folds))
        ax.bar(x - 0.2, folds.rules_macro_f1 * 100, 0.4, color=COLORS["rules"], label="Rule-based baseline")
        ax.bar(x + 0.2, folds.mlp_macro_f1 * 100, 0.4, color=COLORS["mlp"], label="MLP")
        ax.axhline(95, color="black", ls="--", lw=1, label="O1 target: 95%")
        ax.set_xticks(x, folds.held_out, rotation=30, ha="right")
        ax.set_xlabel("Person left out (tested on)")
        ax.set_ylabel("Macro-F1 (%)")
        ax.set_ylim(0, 105)
        ax.legend(loc="lower right")
        save_figure(fig, "f1_per_subject", "Macro-F1 on each person left out of training (leave-one-subject-out).")
        plt.close(fig)


if __name__ == "__main__":
    sys.exit(main())
