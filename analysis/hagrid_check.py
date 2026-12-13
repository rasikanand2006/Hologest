"""Cross-check on HaGRID [21] (outside data): does the classifier work on photos of other people?

HaGRID classes used -> our gestures:  stop -> open_palm,  palm -> spread,  fist -> fist.
Put a few hundred images per class in data/hagrid/<class>/*.jpg (the HaGRID 512 px sample is enough).
Needs the MediaPipe Python package:  pip install mediapipe
Output: results/summary.json["hagrid"]

Images are single frames, so motion features are zero (static gestures only).
"""
from __future__ import annotations

import json
import sys

import numpy as np

from common import (DATA, MODEL_OUT, ROOT, classify_rules, compute_features, to_hand_space, to_vector,
                    update_summary)

MAP = {"stop": "open_palm", "palm": "spread", "fist": "fist"}
TARGET = 0.90


def mlp_predict(model, x):
    a = (x - np.array(model["mean"])) / np.array(model["scale"])
    for i, L in enumerate(model["layers"]):
        a = a @ np.array(L["W"]) + np.array(L["b"])
        if i < len(model["layers"]) - 1:
            a = np.maximum(a, 0)
    return model["classes"][int(np.argmax(a))]


def main() -> int:
    try:
        import mediapipe as mp
        from mediapipe.tasks.python import vision
        from mediapipe.tasks.python.core.base_options import BaseOptions
    except ImportError:
        print("MediaPipe for Python is not installed: pip install mediapipe")
        return 1
    folder = DATA / "hagrid"
    if not folder.exists():
        print("Put HaGRID images in data/hagrid/stop, data/hagrid/palm, data/hagrid/fist")
        return 1
    model = json.loads(MODEL_OUT.read_text()) if MODEL_OUT.exists() else None
    det = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(ROOT / "web/public/models/hand_landmarker.task")),
        running_mode=vision.RunningMode.IMAGE, num_hands=1))
    y, p_rules, p_mlp, missed = [], [], [], 0
    for cls, ours in MAP.items():
        for img_path in sorted((folder / cls).glob("*.jpg")):
            img = mp.Image.create_from_file(str(img_path))
            r = det.detect(img)
            if not r.hand_landmarks:
                missed += 1
                continue
            lms = np.array([[q.x, q.y, q.z] for q in r.hand_landmarks[0]])
            hs = to_hand_space(lms, img.width / img.height)
            f = compute_features([0.0], [hs])
            y.append(ours)
            p_rules.append(classify_rules(f))
            if model:
                p_mlp.append(mlp_predict(model, to_vector(f)))
    if not y:
        print("No hands found in the images.")
        return 1
    from sklearn.metrics import f1_score

    labels = list(MAP.values())
    res = {"images": len(y) + missed, "hand_not_found": missed,
           "rules_macro_f1": float(f1_score(y, p_rules, labels=labels, average="macro", zero_division=0))}
    if model:
        res["mlp_macro_f1"] = float(f1_score(y, p_mlp, labels=labels, average="macro", zero_division=0))
    res["meets_target"] = bool(res.get("mlp_macro_f1", res["rules_macro_f1"]) >= TARGET)
    update_summary("hagrid", res)
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
