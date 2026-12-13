"""Builds the Review 2 report (PDF) with PyMuPDF's HTML layout engine.

    python build_report.py [--out output/HoloGest_Review2_Report.pdf]

Same rule as the deck: every measured number comes from results/; anything not measured says 'pending'.
"""
from __future__ import annotations

import argparse
import html
import sys
from pathlib import Path

import pymupdf

import content as C
import results as R

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(R.ROOT / "analysis"))
from common import FILTER_DEFAULTS, RULES  # noqa: E402

A4 = pymupdf.paper_rect("a4")
BODY = A4 + (62, 70, -62, -64)
NAVY = (0.078, 0.157, 0.369)

CSS = """
body { font-family: sans-serif; font-size: 10.5pt; line-height: 1.45; color: #1f2937; }
h1 { font-family: serif; font-size: 22pt; color: #14285E; margin: 0 0 10pt 0; }
h2 { font-family: serif; font-size: 14pt; color: #14285E; margin: 14pt 0 4pt 0; }
h3 { font-size: 11pt; color: #14285E; margin: 10pt 0 3pt 0; }
p { margin: 0 0 6pt 0; text-align: justify; }
table { border-collapse: collapse; width: 100%; margin: 2pt 0 4pt 0; font-size: 9pt; }
th { color: #14285E; text-align: left; padding: 3pt 4pt; border-bottom: 1.2pt solid #14285E; border-top: 1.2pt solid #14285E; }
td { padding: 3pt 4pt; border-bottom: 0.5pt solid #d0d6e2; vertical-align: top; }
.cap { font-size: 9pt; color: #5b6472; font-style: italic; margin: 2pt 0 8pt 0; text-align: center; }
.tcap { font-size: 9pt; color: #5b6472; font-style: italic; margin: 6pt 0 2pt 0; }
.box { background-color: #eef1f8; padding: 6pt 8pt; margin: 4pt 0 8pt 0; }
.eq { font-family: monospace; font-size: 10pt; background-color: #eef1f8; padding: 5pt 8pt; margin: 4pt 0 8pt 0; }
.pending { color: #9b1b30; font-weight: bold; }
.met { color: #1e7b4a; font-weight: bold; }
.center { text-align: center; }
li { margin-bottom: 2pt; }
"""

e = html.escape
FIG_N = [0]
TAB_N = [0]


def table(head, rows, widths=None, cap=None):
    TAB_N[0] += 1
    out = f'<p class="tcap">Table {TAB_N[0]}. {e(cap)}</p>' if cap else ""
    out += "<table><tr>" + "".join(
        f'<th{f" width={w}%" if widths else ""}>{e(h)}</th>' for h, w in zip(head, widths or [None] * len(head))) + "</tr>"
    for r in rows:
        cells = []
        for v in r:
            v = str(v)
            cls = ' class="pending"' if v.startswith(("pending", "needs", "not yet", "after")) else (' class="met"' if v.startswith("met") else "")
            cells.append(f"<td{cls}>{e(v)}</td>")
        out += "<tr>" + "".join(cells) + "</tr>"
    return out + "</table>"


def fig(path: Path | None, cap: str, width: int = 100):
    if not path or not Path(path).exists():
        return ""
    FIG_N[0] += 1
    w = int(BODY.width * width / 100)
    return f'<p class="center"><img src="{Path(path).name}" width="{w}"/></p><p class="cap">Figure {FIG_N[0]}. {e(cap)}</p>'


def ul(items):
    return "<ul>" + "".join(f"<li>{e(i)}</li>" for i in items) + "</ul>"


def chapters():
    git = R.git_stats()
    tests = R.test_counts()
    impl, evaluation, steps = R.progress()
    micro = R.MICRO
    D = R.DIAG
    S = R.ROOT / "results" / "screenshots"
    ch = []

    ch.append(("Abstract", f"""
<h1>Abstract</h1>
<p>Three-dimensional content is common in classrooms, design reviews and public displays, but it is still controlled
with a mouse, a keyboard or a touch screen. Touchless systems that work well need extra hardware such as depth cameras,
Leap Motion or headsets. In Review 1 we surveyed 25 papers, found five research gaps and set four measurable objectives.</p>
<p>This report covers the Second Review. We have built HoloGest, a browser application that uses only a laptop webcam.
MediaPipe HandLandmarker finds 21 hand points in every frame, a 1€ filter removes shake, a rule-based classifier (baseline)
or a small trained neural network (MLP) names one of six gestures, a state machine stops accidental triggers, and a
Three.js holographic scene responds: pinch to grab, swipe to rotate, spread and fist to zoom, open palm to release.
A logger times every stage of every frame. The app also contains the tools to record gesture data with consent, to run
speed and jitter tests, and to run a user study against a mouse, and Python scripts turn those recordings into results
against each baseline.</p>
<p>All modules are built and covered by {tests['js'] + tests['py']} automated tests, including a test that the Python
training code and the live JavaScript code compute identical features. The code is on GitHub with {git['commits']} commits.
Our own per-frame code takes {micro.get('total_median_us', float('nan')) / 1000:.2f} ms on the test laptop, under 1% of the
33 ms frame time at 30 FPS. The speed, jitter, accuracy and usability measurements with people are the next step;
this report marks them as pending and explains exactly how each will be measured.</p>
<p><b>Keywords:</b> touchless interaction, hand tracking, gesture recognition, MediaPipe, 1€ filter, latency, usability.</p>
"""))

    ch.append(("1. Introduction", f"""
<h1>1. Introduction</h1>
<h2>1.1 Problem</h2>
<p>To turn or enlarge a 3D object with a mouse, we drag a flat pointer to do what our hands do naturally. Touchless
gesture control is a natural alternative, but the accurate systems in our survey need a depth camera [16], a Leap Motion
sensor, worn muscle sensors or a headset, and the most accurate camera-only hand models need a large GPU [2][4].</p>
<h2>1.2 Gaps and objectives from Review 1</h2>
{table(["Gap", "Statement"], C.GAPS, [10, 90], "Research gaps found in Review 1.")}
{table(["No.", "Objective", "Target", "Baseline"], C.OBJECTIVES, [7, 15, 48, 30], "Objectives set in Review 1, each with a target and a baseline.")}
<h2>1.3 What this report covers</h2>
<p>The course asks the Second Review to cover the project plan, analysis and requirements, system design and proposed
methodology, with running code, partial results and at least one measured metric. Chapters 2 to 5 cover those four parts.
Chapter 6 describes the implementation and its tests, Chapter 7 the results measured so far, Chapter 8 the reason for
every design decision, and Chapter 9 the remaining work.</p>
"""))

    ch.append(("2. Project Plan", f"""
<h1>2. Project Plan</h1>
{fig(D / 'gantt.png', 'Work plan from Review 1 to the final review. Dark: done; blue: before Review 2 (11 January 2027); grey: after Review 2.')}
<h2>2.1 Progress</h2>
<p>All ten modules of the system are built and tested (implementation {impl:.0f}%). Evaluation with real data is
{evaluation:.0f}% done; the steps are listed in Table {TAB_N[0] + 2}.</p>
{table(["Module", "Status"], [(m, "built + tested") for m, _ in R.MODULES], [75, 25], "Implementation status of each module.")}
{table(["Evaluation step", "Status"], [(n, "done" if ok else "pending") for n, ok in steps], [75, 25], "Evaluation steps with real data.")}
<h2>2.2 Version control</h2>
<p>The code is kept in a Git repository on GitHub ({e(C.REPO_URL)}), with {git['commits']} commits from {git['first']}
to {git['last']}. Each commit is one working step (for example "Add 1 euro filter for landmark smoothing, with unit tests"),
so the history shows how the system was built.</p>
"""))

    ch.append(("3. Requirements Analysis", f"""
<h1>3. Requirements Analysis</h1>
<h2>3.1 Functional requirements</h2>
{table(["ID", "The system must…", "Where in the code"], C.FUNCTIONAL, [8, 57, 35], "Functional requirements and the code that meets them.")}
<h2>3.2 Non-functional requirements</h2>
{table(["Quality", "Target"], C.NON_FUNCTIONAL, [20, 80], "Non-functional requirements (quality targets).")}
<h2>3.3 Hardware and software</h2>
{table(["Item", "Used"], C.HW_SW, [22, 78], "Hardware and software used to build and test HoloGest.")}
<h2>3.4 Users and use cases</h2>
<p>The users are students and teachers looking at 3D models in class, designers reviewing a model, and anyone using a
shared screen where touching is unwelcome. The main use case is: the user stands about 40 to 90 cm from a laptop, raises
one hand, grabs the object with a pinch, moves it, rotates it with a swipe, zooms it with spread or fist, and releases it
with an open palm. A second use case is picking a shape from the floating menu by hovering and pinching.</p>
<h2>3.5 Risks and constraints</h2>
{table(["Risk", "Effect", "What we do"], C.RISKS, [28, 27, 45], "Risks, their effect and how the design handles them.")}
"""))

    feature_rows = [("21 points relative to the wrist, divided by palm size", "63"),
                    ("Wrist speed (x, y) in palm sizes per second, over 6 frames", "2"),
                    ("Finger extended or not (thumb to little finger)", "5"),
                    ("Thumb–index distance (palm sizes); spread angle ÷ 45°", "2"), ("Total", "72")]
    mod_rows = [("capture.js, tracker.js", "Webcam capture; MediaPipe HandLandmarker in VIDEO mode (GPU, CPU fallback)"),
                ("oneEuro.js", "1€ filter for each of the 63 coordinates"),
                ("features.js, rules.js", "72 hand features; rule-based baseline classifier"),
                ("mlp.js", "Runs the MLP exported by analysis/train.py"),
                ("stateMachine.js", "Hysteresis and swipe cooldown"),
                ("actions.js, menu.js, scene.js", "Gesture to action mapping; hover-pinch menu; Three.js hologram"),
                ("pipeline.js, logger.js", "Per-frame loop; timestamps of every stage; CSV export"),
                ("modes/*.js", "Play, Measure, Record data and User study tabs"),
                ("analysis/*.py", "latency.py, jitter.py, train.py, study.py, hagrid_check.py, motion_to_photon.py")]
    micro_tab = table(["Stage (our code)", "Median (µs)", "95th percentile (µs)"], R.micro_rows(), [60, 20, 20],
                      f"Measured time of our per-frame code, {micro['machine']['cpu']}, Node.js {micro['machine']['node']}, "
                      "20,000 runs per stage.") if micro else ""
    ch.append(("4. System Design", f"""
<h1>4. System Design</h1>
<h2>4.1 Architecture</h2>
<p>The live system runs entirely in the browser; there is no server and the video never leaves the laptop (Figure
{FIG_N[0] + 1}). Each new webcam frame goes through hand tracking, smoothing, feature extraction, classification and the
state machine, and the result changes the 3D scene. A logger records the time of every stage. Offline, Python scripts
read the recorded CSV files, produce the results and train the MLP, whose weights the app loads as a JSON file.</p>
{fig(D / 'architecture.png', 'HoloGest architecture: the live pipeline in the browser (top) and offline analysis in Python (bottom).')}
<h2>4.2 Gestures and the state machine</h2>
{table(["Gesture", "How it looks", "Action"], C.GESTURE_TABLE, [20, 38, 42], "The six gestures (swipe left and right counted separately) and the two-hand rotation.")}
{fig(D / 'state_machine.png', 'Gesture state machine: hold gestures start after 3 matching frames and end after 4 missing frames; swipes are one-shot events with a 700 ms cooldown.', 85)}
<h2>4.3 Code modules</h2>
{table(["File", "Job"], mod_rows, [32, 68], "Code modules and their jobs.")}
<h2>4.4 Time budget</h2>
<p>At 30 FPS a new frame arrives every 33.3 ms, so every stage must fit in that time. We measured our own per-frame code
(Table {TAB_N[0] + 1}); MediaPipe and rendering are measured in the browser by the speed test.</p>
{micro_tab}
{fig(D / 'time_budget.png', 'Share of the 33.3 ms frame used by the measured stages.')}
<h2>4.5 Data formats</h2>
<p>All recordings are CSV files with one row per video frame. Gesture clips store participant ID (no names), lighting,
label, clip number, time, frame size and the 63 raw landmark values. Jitter recordings store raw and filtered landmarks
and the filter settings. Latency recordings store the time of every stage. No video or images are stored.</p>
"""))

    rules_rows = [("Pinch", f"thumb–index distance < {RULES['pinch_dist']} palm sizes and index tip > {RULES['pinch_min_reach']} palm sizes from the wrist"),
                  ("Swipe", f"≥3 fingers extended, |speed x| > {RULES['swipe_speed']} palm sizes/s and > {RULES['swipe_dominance']}× |speed y|"),
                  ("Fist", "no finger extended (index to little finger)"),
                  ("Spread / open palm", f"all 4 fingers extended; spread angle > {RULES['spread_angle']}° → spread, else open palm"),
                  ("Finger extended", f"tip-to-wrist distance > {RULES['extend_ratio']} × middle-joint-to-wrist distance")]
    ch.append(("5. Proposed Methodology", f"""
<h1>5. Proposed Methodology</h1>
<h2>5.1 Smoothing with the 1€ filter</h2>
<p>MediaPipe gives a new estimate in every frame, and the points shake slightly even when the hand is still. The 1€
filter [20] is a low-pass filter whose cutoff frequency rises with speed. For each coordinate x at time t:</p>
<p class="eq">speed  = smoothed (x_t − x̂_(t−1)) / Δt<br/>cutoff = min_cutoff + beta × |speed|<br/>
α      = 1 / (1 + τ/Δt),  τ = 1 / (2π × cutoff)<br/>x̂_t    = x̂_(t−1) + α × (x_t − x̂_(t−1))</p>
<p>A still hand gets a low cutoff and its shake is removed; a fast hand gets a high cutoff so the object does not lag
behind. We use one filter per coordinate (63 filters). The default settings are min_cutoff = {FILTER_DEFAULTS['min_cutoff']} Hz
and beta = {FILTER_DEFAULTS['beta']}; the final settings come from a sweep of 12 × 12 pairs on recorded data (5.4).</p>
<h2>5.2 Features</h2>
{table(["Feature group", "Numbers"], feature_rows, [85, 15], "The 72 numbers computed for each frame.")}
<p>Moving the wrist to the origin and dividing by the palm size makes the features the same for any hand size, distance
from the camera and position in the image. The x axis is mirrored so that "right" is the user's right.</p>
<h2>5.3 Classifiers</h2>
<p><b>Baseline.</b> Fixed rules (Table {TAB_N[0] + 1}) with no training. They are easy to explain and set the bar the trained
model must beat.</p>
{table(["Gesture", "Rule"], rules_rows, [22, 78], "Rule-based baseline classifier.")}
<p><b>MLP.</b> A small neural network with 72 inputs, two hidden layers of 64 and 32 ReLU units and 6 outputs (softmax),
trained with scikit-learn (Adam, L2 = 0.001, early stopping). Inputs are standardised. The trained weights are exported to
JSON and run in the browser. In the app a prediction below 60% confidence is treated as "no gesture".</p>
<p><b>Training samples.</b> Each recorded clip is 1.5 s. The raw points are filtered and turned into features exactly as in
the app. For hold gestures we drop the first 10 frames (the hand is still forming the pose); for swipes we keep the frames
where the hand moves at least half as fast as its peak.</p>
<h2>5.4 Evaluation</h2>
<p><b>Accuracy (O1).</b> Leave-one-subject-out: train on all people but one, test on the one left out, repeat for every
person, so every score is on an unseen person. We report macro-F1 (the mean F1 over the six gestures, so each gesture counts
equally), per gesture, per person and per lighting level, for the rules and the MLP.</p>
<p><b>Speed (O2).</b> For 30 s runs we log, for every frame, the time from the new-frame callback to the render that shows
the update. We report FPS, median and 95th percentile, for the baseline configuration (CPU, 1280×720, 2 hands) and the
optimised one (GPU, 640×480, 1 hand). Motion-to-photon delay is measured separately with a 240 fps phone video.</p>
<p><b>Steadiness (O3).</b> Jitter is the RMS frame-to-frame movement of the 21 points while the hand is held still for 10 s,
in pixels. Lag is the time shift that best lines up the filtered and raw hand-centre tracks of a moving hand. For every
filter setting we compute both and keep the setting with the largest jitter reduction whose lag is at most one frame.</p>
<p><b>Usability (O4).</b> Each participant matches the position, rotation and size of a target object in 5 trials with
gestures and 5 with a mouse (order swapped for every second person), then fills in the System Usability Scale [26].</p>
"""))

    ch.append(("6. Implementation", f"""
<h1>6. Implementation</h1>
<h2>6.1 The application</h2>
{fig(S / 'app_play.png', 'HoloGest in Chrome (Play tab): holographic object, hover-pinch menu, status panel with gesture, FPS and delay, and camera preview with the hand skeleton. Captured by the automatic smoke test with a fake camera, so no hand is visible.')}
<p>The app has four tabs. <b>Play</b> is normal use, with live settings for the filter and the classifier. <b>Measure</b>
runs the speed test for both configurations and records still-hand and moving-hand clips for the jitter test. <b>Record
data</b> guides a participant through the six gestures in random order, in three lighting levels, after a consent tick.
<b>User study</b> runs the docking task with gestures or a mouse and the SUS questionnaire. Every tab saves CSV files.</p>
{fig(S / 'app_record.png', 'Record data tab: participant ID, lighting, repeats and consent.', 70)}
<h2>6.2 How to run</h2>
<p class="eq">cd web &amp;&amp; npm install &amp;&amp; npm run dev      (open the localhost link in Chrome)<br/>
npm test                               (JavaScript tests)<br/>
python -m pytest analysis              (Python tests)<br/>
python analysis/run_all.py             (all results from the recorded data)</p>
<h2>6.3 Free rotation and CAD models</h2>
<p>Two features were added on top of the Review 1 plan. <b>Two-hand rotation:</b> the app tracks both hands, each with its
own 1€ filter and pinch check. When one hand pinches (holds), the movement of the other hand turns the object: sideways
about the vertical axis, up and down about the horizontal axis, and a wrist twist about the depth axis. The first clear
movement picks the axis, which stays fixed until the user lets go; half the camera width equals 360°, and grabbing again
continues from the current angle, so any angle can be reached. The rotation is stored as a quaternion. Exact angles can also
be typed in, and the mouse follows the same rules. <b>CAD models:</b> the app opens STL, OBJ, GLTF/GLB, PLY, 3MF and FBX
with the three.js loaders, and STEP, IGES and BREP with OpenCascade compiled to WebAssembly (occt-import-js), running in a
web worker. Every model is centred, scaled to fit and shown in hologram or solid style with its CAD colours. Files are read
locally and never uploaded. The objectives and their measurement setups are unchanged; the user study allows rotation
about the vertical axis only, as planned.</p>
{fig(S / 'model_rotate.png', 'A STEP part being turned about the vertical axis (green ring), in solid style with its CAD colour.', 85)}
<h2>6.4 Testing</h2>
{ul([f"{tests['js']} JavaScript unit tests: 1€ filter, features, rules on synthetic hands with known poses, state machine, MLP forward pass, SUS score.",
     f"{tests['py']} Python tests: metrics (jitter, lag, SUS), and every analysis script run end to end on synthetic files in a temporary folder.",
     "Parity test: the Python filter, features and rule labels match the JavaScript ones to within 1e-9, so the model trained offline sees the same inputs as the live app.",
     "Smoke test: headless Chrome with a fake camera opens the built app, loads MediaPipe, runs the frame loop, opens the sample STL and STEP models, sets exact angles, rotates with the mouse and saves screenshots."])}
"""))

    rows = R.objective_rows()
    res_figs = ""
    for names, intro in [(["latency_boxplot", "latency_stages", "latency_fps"], "Speed (O2)"),
                         (["jitter_bar", "jitter_tradeoff"], "Steadiness (O3)"),
                         (["confusion_matrices", "f1_per_gesture", "f1_per_subject"], "Accuracy (O1)"),
                         (["study_sus", "study_time"], "Usability (O4)")]:
        figs = [R.figure(n) for n in names]
        figs = [f for f in figs if f[0]]
        if figs:
            res_figs += f"<h2>{e(intro)}</h2>" + "".join(fig(p, c, 85) for p, c in figs)
    ch.append(("7. Results So Far", f"""
<h1>7. Results So Far</h1>
<p>Every number in this chapter is read from the result files in the repository. Where a measurement with people has not
been done yet, the table says "pending"; the tool for it is built and tested (Chapter 6).</p>
{table(["Objective", "Target", "Baseline", "HoloGest", "Status"], rows, [16, 20, 20, 28, 16], "Results against each objective and its baseline.")}
<h2>Measured: cost of our per-frame code</h2>
<p>Our own code for one frame (filter, features, rules, MLP and state machine) takes
{micro.get('total_median_us', float('nan')) / 1000:.3f} ms (median) on the test laptop, which is
{micro.get('total_median_us', float('nan')) / 333.3:.2f}% of the 33.3 ms frame at 30 FPS. The MLP, the most expensive part,
takes {next((s['median_us'] for s in micro.get('stages', []) if s['stage'].startswith('MLP')), float('nan')):.1f} µs, so using
it instead of the rules costs no visible speed. The rest of the frame is left for MediaPipe and rendering.</p>
{res_figs}
"""))

    dec_rows = [(a, b, c_, d_) for a, b, c_, d_ in C.DECISIONS]
    ch.append(("8. Design Decisions", f"""
<h1>8. Design Decisions</h1>
<p>The course asks us to justify every design decision. Table {TAB_N[0] + 1} gives each choice, the reason, and what we did
not choose.</p>
{table(["Decision", "Choice", "Why", "Not chosen"], dec_rows, [15, 20, 38, 27], "Design decisions and their reasons.")}
"""))

    ch.append(("9. Remaining Work", f"""
<h1>9. Remaining Work</h1>
{ul(["Before Review 2: run the speed test (both configurations) and the jitter test on the laptop; set the filter to the recommended settings.",
     "Before Review 2: record at least 10 people, 6 gestures, 3 lighting levels (about 1,800 clips); train and test the MLP with leave-one-subject-out.",
     "After Review 2: user study with at least 15 people, gestures against a mouse, with SUS.",
     "Extra checks: motion-to-photon delay with a 240 fps phone video; classifier on HaGRID photos (stop, palm, fist).",
     "Final review: report every result against its baseline, with tables and graphs."])}
<h1>References</h1>
{ul(C.REFERENCES)}
"""))
    return ch


def cover_html():
    team = "".join(f"<tr><td>{e(n)}</td><td>{e(r)}</td><td>{e(p)}</td></tr>" for n, r, p in C.TEAM)
    return f"""
<p class="center" style="margin-top:40pt">VIT, School of Computer Science and Engineering<br/>{e(C.COURSE)}, {e(C.SEMESTER)}<br/>{e(C.REVIEW)}: Implementation Progress</p>
<p class="center" style="font-family:serif; font-size:30pt; color:#14285E; font-weight:bold; margin-top:70pt">HoloGest</p>
<p class="center" style="font-family:serif; font-size:22pt; color:#14285E; font-weight:bold">Vision-Based Touchless 3D Interaction System</p>
<p class="center" style="font-size:12pt; color:#5b6472">{e(C.SUBTITLE)}</p>
<table style="margin-top:60pt"><tr><th>Team member</th><th>Register number</th><th>Programme</th></tr>{team}</table>
<p class="center" style="margin-top:20pt"><b>Guide:</b> {e(C.GUIDE[0])}, {e(C.GUIDE[1])}, {e(C.GUIDE[2])}<br/><b>Project ID:</b> {e(C.PROJECT_ID)}<br/>
<b>Code:</b> {e(C.REPO_URL)}</p>"""


def story_pages(html_text, archive):
    """Lay out one HTML chunk on as many A4 pages as needed; returns a PDF document."""
    import io
    out = io.BytesIO()
    writer = pymupdf.DocumentWriter(out)
    story = pymupdf.Story(html=html_text, user_css=CSS, archive=archive)
    more = 1
    while more:
        dev = writer.begin_page(A4)
        more, _ = story.place(BODY)
        story.draw(dev)
        writer.end_page()
    writer.close()
    return pymupdf.open("pdf", out.getvalue())


def build(out: Path):
    archive = pymupdf.Archive()
    for folder in [R.DIAG, R.FIGS, R.ROOT / "results" / "screenshots"]:
        if folder.exists():
            archive.add(str(folder))

    def assemble(toc_rows):
        FIG_N[0] = TAB_N[0] = 0
        doc = pymupdf.open()
        doc.insert_pdf(story_pages(cover_html(), archive))
        toc = "<h1>Contents</h1><table>" + "".join(
            f"<tr><td>{e(t)}</td><td style='text-align:right'>{p}</td></tr>" for t, p in toc_rows) + "</table>"
        doc.insert_pdf(story_pages(toc, archive))
        starts = []
        for title, body in chapters():
            starts.append((title, doc.page_count + 1))
            doc.insert_pdf(story_pages(body, archive))
        return doc, starts

    doc, starts = assemble([("…", "")] * 10)
    doc, starts2 = assemble(starts)  # second pass: contents with real page numbers
    assert [s[1] for s in starts] == [s[1] for s in starts2], "page numbers moved between passes"

    for i, page in enumerate(doc):
        if i == 0:
            continue
        page.insert_text((62, 40), f"HoloGest: {C.REVIEW} Report", fontsize=8, color=(0.36, 0.39, 0.45))
        page.draw_line((62, 46), (A4.width - 62, 46), color=(0.8, 0.83, 0.88), width=0.5)
        page.insert_text((A4.width - 90, A4.height - 30), f"Page {i + 1}", fontsize=8, color=(0.36, 0.39, 0.45))
        page.insert_text((62, A4.height - 30), f"{C.COURSE}  |  Project ID {C.PROJECT_ID}", fontsize=8, color=(0.36, 0.39, 0.45))
    out.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(out), garbage=3, deflate=True)
    print(f"Saved {out} ({doc.page_count} pages)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(HERE / "output" / "HoloGest_Review2_Report.pdf"))
    build(Path(ap.parse_args().out))
