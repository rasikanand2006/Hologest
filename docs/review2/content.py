"""Text shared by the Review 2 deck and report, so both always say the same thing.
Measured numbers are NOT written here: they are read from results/ by results.py."""

TITLE = "HoloGest: Vision-Based Touchless 3D Interaction System"
SUBTITLE = "Real-time, webcam-only hand-gesture control of a browser-based 3D interface"
PROJECT_ID = "13720IDP01"
COURSE = "BACSE291 – Innovative Design Project"
REVIEW = "Second Review"
SEMESTER = "Fall Semester 2026"
REPO_URL = "https://github.com/rasikanand2006/Hologest"
TEAM = [("M A RASIKA", "25BDS0233", "CSE (Data Science)"),
        ("P POOJITHA", "25BCE0184", "CSE (Core)"),
        ("Y VENKATA SRAVYA", "25BAI0151", "CSE (AIML)")]
GUIDE = ("Sharief Basha", "Associate Professor Sr.", "SCOPE")

GESTURE_TABLE = [
    ("Pinch", "Thumb and index tips touch", "Grab and move the object; select a menu item"),
    ("Swipe left / right", "Open hand moves quickly sideways", "Rotate the object 90°"),
    ("Two hands", "One hand pinches, the other moves or twists", "Turn to any angle about X, Y or Z"),
    ("Spread", "Open hand, fingers wide apart, held", "Zoom in while held"),
    ("Fist", "Closed hand, held", "Zoom out while held"),
    ("Open palm", "Flat hand, fingers together", "Release; hold 1.5 s to reset"),
]

OBJECTIVES = [
    ("O1", "Accuracy", "≥95% macro-F1 on 6 gestures, unseen users (leave-one-subject-out)", "Rule-based classifier"),
    ("O2", "Speed", "≥30 FPS; median pipeline delay ≤50 ms, p95 ≤80 ms", "Unoptimised pipeline (CPU, 720p, 2 hands)"),
    ("O3", "Steadiness", "≥50% less jitter, ≤1 frame of added lag", "Raw MediaPipe landmarks"),
    ("O4", "Usability", "SUS ≥70, ≥90% task success, 15+ users, time within 2× mouse", "Mouse"),
]

GAPS = [
    ("G1", "No test of RGB hand tracking on a laptop webcam in a browser"),
    ("G2", "Gesture models report accuracy offline, with no delay"),
    ("G3", "No jitter-versus-lag study for webcam hand landmarks"),
    ("G4", "3D touchless control needs special hardware; no webcam-only user tests"),
    ("G5", "Gesture sets not checked across users, lighting or comfort"),
]

FUNCTIONAL = [
    ("FR1", "Capture webcam video in the browser at 30 FPS", "capture.js"),
    ("FR2", "Find one hand and its 21 3D points in every frame", "tracker.js"),
    ("FR3", "Smooth the points with a 1€ filter (on/off, tunable)", "oneEuro.js"),
    ("FR4", "Recognise 6 gestures (rules or trained MLP)", "features.js, rules.js, mlp.js"),
    ("FR5", "Stop false triggers (hold frames, swipe cooldown)", "stateMachine.js"),
    ("FR6", "Grab, rotate, zoom, reset a 3D object; pinch a menu", "actions.js, scene.js, menu.js"),
    ("FR7", "Log the time of every stage; export CSV", "logger.js, Measure tab"),
    ("FR8", "Record labelled gesture clips with consent", "Record data tab"),
    ("FR9", "Run the docking task (gesture vs mouse) and SUS", "User study tab"),
    ("FR10", "Turn the object to any angle with two hands (one holds, one turns)", "hands.js, rotation.js"),
    ("FR11", "Open the user's own 3D / CAD files (STL, OBJ, GLTF, STEP, IGES…)", "models/loadModel.js"),
]

NON_FUNCTIONAL = [
    ("Speed", "≥30 FPS, median ≤50 ms frame-to-screen (O2)"),
    ("Steadiness", "≥50% less jitter, ≤1 frame lag (O3)"),
    ("Accuracy", "≥95% macro-F1 on unseen users (O1)"),
    ("Hardware", "Ordinary laptop + built-in webcam; no GPU card, no sensor"),
    ("Privacy", "Video never leaves the laptop; only hand points saved, with consent"),
    ("Portability", "Runs in Chrome/Edge; no install, no server"),
]

HW_SW = [
    ("Laptop used", "Intel Core i5-1335U, integrated graphics, 720p webcam, Windows 11"),
    ("Browser", "Chrome (WebGL 2, WebAssembly)"),
    ("Web code", "JavaScript, Vite, Three.js 0.187, MediaPipe Tasks Vision 1.4"),
    ("Analysis", "Python 3.13, NumPy, pandas, scikit-learn, SciPy, Matplotlib"),
    ("Testing", "Vitest (JS), pytest (Python), headless Chrome smoke test"),
    ("Version control", "Git + GitHub (rasikanand2006/Hologest)"),
]

RISKS = [
    ("Poor or changing light", "Tracking drops, labels wrong", "Record in 3 lighting levels; report F1 per lighting"),
    ("Slow laptop", "FPS below 30", "Optimised config: GPU, 640×480, 1 hand; measure both"),
    ("Small or dark-skinned hands [16][24]", "Worse tracking for some users", "Varied volunteers; report per person"),
    ("Accidental gestures", "Object jumps", "State machine: 3-frame entry, 4-frame exit, swipe cooldown"),
    ("Arm fatigue [23]", "Users tire in long sessions", "Short tasks; zoom by holding, not repeating"),
]

DECISIONS = [
    # (decision, choice, why, not chosen)
    ("Hand tracker", "MediaPipe HandLandmarker", "Pre-trained, runs in the browser on CPU/GPU, 21 3D points [1]",
     "WiLoR / HaMeR need a big GPU [2][4]"),
    ("Smoothing", "1€ filter", "Two settings, adapts to speed: low jitter when still, low lag when moving [20]",
     "Moving average or Kalman: fixed lag or needs a motion model"),
    ("Baseline classifier", "Geometric rules", "No training, easy to explain; the bar the MLP must beat",
     "—"),
    ("Learned classifier", "MLP 72-64-32-6", "~1,800 samples are enough; under 0.1 ms per frame in JS (measured)",
     "LSTM / Transformer [12]: more data, slower; GCN [9]-[11]: offline only"),
    ("Features", "Wrist-centred, palm-size scaled points + speed", "Same for any hand size, distance or position",
     "Raw pixels: changes with distance"),
    ("3D engine", "Three.js (WebGL)", "Runs in every browser; custom glow shader for the hologram look",
     "Unity WebGL: heavy download"),
    ("Platform", "Browser, no server", "Nothing to install; video stays on the laptop", "Python desktop app"),
    ("Test protocol", "Leave-one-subject-out", "Each score is on a person the model never saw (gap G2, G5)",
     "Random split: same person in train and test"),
    ("Data", "Own recordings + HaGRID check [21]", "Our 6 gestures incl. swipes; HaGRID has static gestures only",
     "IPN Hand [22]: video, heavy 3D CNNs"),
    ("CAD import", "OpenCascade (occt-import-js, WASM) + three.js loaders",
     "Reads exact STEP / IGES in the browser; the file never leaves the laptop", "Converting on a server: uploads the file"),
]

REFERENCES = [
    "[1] F. Zhang et al., “MediaPipe Hands: On-device Real-time Hand Tracking,” arXiv:2006.10214, 2020.",
    "[2] R. A. Potamias et al., “WiLoR: End-to-end 3D Hand Localization and Reconstruction in-the-wild,” CVPR 2025.",
    "[4] G. Pavlakos et al., “Reconstructing Hands in 3D with Transformers,” CVPR 2024.",
    "[9] S.-H. Peng and P.-H. Tsai, “An Efficient Graph Convolution Network for Skeleton-Based Dynamic Hand Gesture Recognition,” IEEE TCDS, 2023.",
    "[12] H.-H. Li and C.-C. Hsieh, “Dynamic Hand Gesture Recognition Using MediaPipe and Transformer,” Eng. Proc., vol. 108, 2025.",
    "[16] C. Lee et al., “Development of Real-Time Hand Gesture Recognition for Tabletop Holographic Display Interaction Using Azure Kinect,” Sensors, 2020.",
    "[20] G. Casiez, N. Roussel, and D. Vogel, “1 € filter,” Proc. ACM CHI, 2012, pp. 2527–2530.",
    "[21] A. Kapitanov et al., “HaGRID – HAnd Gesture Recognition Image Dataset,” WACV 2024.",
    "[22] G. Benitez-Garcia et al., “IPN Hand: A Video Dataset and Benchmark for Real-Time Continuous Hand Gesture Recognition,” ICPR 2021.",
    "[23] Y. Li et al., “NICER: … Muscle Fatigue of Mid-Air Interactions,” ACM TOG, 2024.",
    "[24] M. Emporio et al., “Meaningful and ergonomic hand poses for extended reality interaction,” Virtual Reality, 2026.",
    "[25] M. Coox et al., “Virtual reality rehabilitation using hand tracking: interaction system design and usability tests,” Virtual Reality, 2025.",
    "[26] J. Brooke, “SUS: A ‘quick and dirty’ usability scale,” in Usability Evaluation in Industry, Taylor & Francis, 1996.",
]

# Timeline: (task, start, end, status). Dates are ISO strings.
TIMELINE = [
    ("Literature review (Review 1)", "2026-09-07", "2026-10-14", "done"),
    ("Requirements and system design", "2026-12-13", "2026-12-13", "done"),
    ("Build app: tracking, filter, gestures, scene", "2026-12-13", "2026-12-13", "done"),
    ("Build logger, data tools, analysis, tests", "2026-12-13", "2026-12-13", "done"),
    ("Speed and jitter tests (O2, O3)", "2026-12-14", "2026-12-24", "next"),
    ("Gesture recordings, 10+ people", "2026-12-14", "2027-01-03", "next"),
    ("Train and test MLP (O1)", "2026-12-26", "2027-01-05", "next"),
    ("Review 2", "2027-01-11", "2027-01-11", "milestone"),
    ("User study, 15+ people (O4)", "2027-01-12", "2027-02-15", "later"),
    ("Final report and review", "2027-02-16", "2027-03-15", "later"),
]
