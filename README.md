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
| **Two hands** | one hand pinches (holds), the other moves or twists | turn to any angle about X, Y or Z |

### Free 360° rotation with two hands

Pinch with one hand to hold the object, then move the other hand:

- sideways → turn about the vertical axis (Y)
- up / down → tilt about the horizontal axis (X)
- twist the wrist → roll about the depth axis (Z)

The first clear movement picks the axis (a coloured ring shows it), and the turn stays on that axis until you let go.
Half the camera width is 360°. Let go and pinch again to keep turning. In the Play panel you can switch to free
rotation (all axes at once), change the speed, snap to 15°, type exact X/Y/Z angles, or drag with the mouse.

### Open your own 3D / CAD model

Play tab → **Open model…** (or drop files on the stage). Files are read on your computer, never uploaded.

| Kind | Formats |
|---|---|
| CAD (exact solids, with colours) | STEP / STP, IGES / IGS, BREP, read by OpenCascade ([occt-import-js](https://github.com/kovacsv/occt-import-js), LGPL-2.1, WebAssembly) |
| Meshes | STL, OBJ (+MTL), GLB / GLTF (+BIN, textures, Draco), PLY, 3MF, FBX |

- SolidWorks, CATIA, Fusion 360 and Inventor files can't be opened in a browser. Export them to **STEP** (keeps exact shapes and colours) or STL.
- For a GLTF or OBJ that comes with extra files, select all of them together.
- Every model is centred and scaled to fit. **Up axis** (Y or Z) and **Style** (hologram or solid colours) can be changed.
- Two sample models are included (`web/public/samples`, made by `web/scripts/make-samples.mjs`).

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

## Setup

Needs Node.js 18+, Python 3.11+ and Chrome.

```
cd web
npm install                 # also copies the MediaPipe files and downloads the hand model
cd ..
pip install -r analysis/requirements.txt
```

## Use the app

```
cd web
npm run dev                 # open the printed localhost link in Chrome and allow the camera
```

| Tab | What it is for | Files it saves | Put them in |
|---|---|---|---|
| Play | normal use; live settings for filter and classifier | – | – |
| Measure | speed test (baseline and optimised, 30 s each); still-hand and moving-hand jitter clips (10 s each) | `latency_*.csv`, `jitter_*.csv` | `data/bench/` |
| Record data | guided gesture clips for one participant (consent first; ID like P01; 3 lighting levels) | `gestures_P01_*.csv` | `data/gestures/` |
| User study | docking task with gestures and with a mouse, then the SUS form | `study_P01_*.csv`, `sus_P01_*.csv` | `data/study/` |

Only landmark numbers are saved, never video or names.

## Get the results

```
python analysis/run_all.py          # runs every analysis script that has data; writes results/
cd docs/review2
python diagrams.py                  # design figures
python build_deck.py                # output/HoloGest_Review2.pptx  (needs private/HoloGest_Review1.pptx)
python build_report.py              # output/HoloGest_Review2_Report.pdf
```

The deck and report read every number from `results/summary.json`. Anything not measured yet is shown as "pending".
`analysis/train.py` also writes `web/public/models/gesture_mlp.json`, which the app loads for the MLP classifier.

| Script | Objective | Input |
|---|---|---|
| `latency.py` | O2 speed | `data/bench/latency_*.csv` |
| `jitter.py` | O3 steadiness + filter sweep | `data/bench/jitter_*.csv` |
| `train.py` | O1 accuracy (leave-one-subject-out) | `data/gestures/*.csv` |
| `study.py` | O4 usability | `data/study/*.csv` |
| `motion_to_photon.py` | end-to-end delay | frame numbers read from a 240 fps phone video |
| `hagrid_check.py` | rules on HaGRID photos | a folder of HaGRID images |

## Tests

```
cd web && npm test                  # JavaScript unit tests
npm run smoke                       # headless Chrome with a fake camera; saves results/screenshots
cd .. && python -m pytest analysis  # Python tests, incl. JS/Python parity
```
