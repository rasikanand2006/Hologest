# HoloGest: Vision-Based Touchless 3D Interaction System

A browser app that uses only a laptop webcam to control a 3D scene with six hand gestures.
VIT BACSE291 Innovative Design Project, Fall 2026. Project ID 13720IDP01.

## Pipeline

```
Webcam (720p, 30 FPS) -> MediaPipe HandLandmarker (21 points) -> 1€ filter
  -> gesture classifier (rule baseline / small MLP) -> state machine -> Three.js scene
                     \-> timing logger (performance.now per stage) -> CSV
```

Everything runs in the browser. Python is used offline only, to analyse logs and train the classifier.

## Gestures

| Gesture | How it looks | Action |
|---|---|---|
| Pinch | thumb and index tips touch | grab and move the object |
| Swipe left / right | open hand moves fast sideways | rotate |
| Spread | fingers wide apart, held | zoom in |
| Fist | closed hand, held | zoom out |
| Open palm | flat hand, fingers together | release / reset |

## Objectives (from Review 1)

| | Target | Baseline |
|---|---|---|
| O1 Accuracy | ≥95% macro-F1, leave-one-subject-out | rule-based classifier |
| O2 Speed | ≥30 FPS, median pipeline delay ≤50 ms (p95 ≤80 ms) | unoptimised pipeline |
| O3 Steadiness | ≥50% less jitter, ≤1 frame added lag | raw landmarks |
| O4 Usability | SUS ≥70, ≥90% task success, 15+ users | mouse |

## Layout

```
web/        Vite + vanilla JS app (npm run dev, npm test)
analysis/   Python scripts: latency, jitter, classifier training
data/       recorded landmark sessions (CSV, no video)
results/    generated tables and figures
docs/       review decks, reports and Q&A notes
```

## Run

```
cd web
npm install
npm run dev     # open the printed localhost URL in Chrome, allow the camera
npm test
```
