"""Builds the Review 2 deck from the Review 1 deck (same look: masters, title slide, guide approval).

    python build_deck.py [--template private/HoloGest_Review1.pptx] [--out output/HoloGest_Review2.pptx]

Every measured number comes from results/ (via results.py). Anything not measured yet says 'pending'.
Style rules from Review 1: plain English, at most 5 bullets per slide, body 18 pt, tables 14 pt,
speaker notes on every slide.
"""
from __future__ import annotations

import argparse
import copy
from pathlib import Path

from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

import content as C
import results as R

HERE = Path(__file__).resolve().parent
NAVY, RED, LIGHT, GOLD = RGBColor(0x14, 0x28, 0x5E), RGBColor(0x9B, 0x1B, 0x30), RGBColor(0xEE, 0xF1, 0xF8), RGBColor(0xF2, 0xC4, 0x6D)
TEXT, GREY, WHITE, GREEN = RGBColor(0x1F, 0x29, 0x37), RGBColor(0x5B, 0x64, 0x72), RGBColor(0xFF, 0xFF, 0xFF), RGBColor(0x1E, 0x7B, 0x4A)
FOOTER = f"{C.COURSE}  |  {C.REVIEW}  |  {C.SEMESTER}"
SPEAKER = "Speaker: Rasika. "
WARN = []


class Deck:
    def __init__(self, template: Path):
        self.prs = Presentation(str(template))
        # keep the title slide and the guide-approval slide from Review 1, drop the rest
        ids = self.prs.slides._sldIdLst
        for sld in list(ids)[2:]:
            self.prs.part.drop_rel(sld.rId)
            ids.remove(sld)
        global NOTES_BODY
        body = self.prs.slides[0].notes_slide.notes_placeholder
        NOTES_BODY = copy.deepcopy(body._element) if body is not None else None
        self.layout = self.prs.slide_layouts[0]
        self.n = 2
        self._fix_title_slide()

    def _fix_title_slide(self):
        s0 = self.prs.slides[0]
        for sh in s0.shapes:
            if not sh.has_text_frame:
                continue
            for p in sh.text_frame.paragraphs:
                for r in p.runs:
                    if "First Review" in r.text:
                        r.text = r.text.replace("First Review", C.REVIEW)
                    if "[to be filled]" in r.text:
                        r.text = r.text.replace("[to be filled]", C.PROJECT_ID)
        notes(s0, "Good morning. We are presenting HoloGest for the Second Review: a browser app that lets you grab, "
                  "rotate and zoom a 3D object with your bare hand, using only a laptop webcam. In Review 1 we surveyed "
                  "25 papers, found five gaps and set four measurable objectives. Today we show the plan, the requirements, "
                  "the design, the method, the working system and what we have measured so far.")
        notes(self.prs.slides[1], "This is our guide's approval mail and our project ID 13720IDP01, the same as in Review 1.")

    def new(self, title: str, section: str = ""):
        s = self.prs.slides.add_slide(self.layout)
        self.n += 1
        text(s, 0.6, 0.18, 10.6 if section else 12.13, 0.75, [title], 32, bold=True, color=NAVY, font="Cambria")
        if section:
            tag = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(11.0), Inches(0.33), Inches(1.73), Inches(0.42))
            fill(tag, GOLD)
            tf = tag.text_frame
            tf.text = section.upper()
            style_run(tf.paragraphs[0].runs[0], 11, True, NAVY)
            tf.paragraphs[0].alignment = PP_ALIGN.CENTER
        text(s, 0.6, 7.0, 9.0, 0.3, [FOOTER], 10, color=GREY)
        text(s, 11.73, 7.0, 1.0, 0.3, [str(self.n)], 10, color=GREY, align=PP_ALIGN.RIGHT)
        return s

    def save(self, out: Path):
        out.parent.mkdir(parents=True, exist_ok=True)
        self.prs.save(str(out))


# ---------------------------------------------------------------- drawing helpers
def fill(shape, color):
    shape.fill.solid()
    shape.fill.fore_color.rgb = color
    shape.line.fill.background()


def style_run(r, size, bold=False, color=TEXT, font="Calibri"):
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.color.rgb = color
    r.font.name = font


def fit_check(lines, w_in, h_in, size, where):
    """Rough overflow check: Calibri averages ~0.5 em per character."""
    per_line = max(1, int(w_in * 72 / (size * 0.5)))
    n = sum(max(1, -(-len(l) // per_line)) for l in lines)
    need = n * size * 1.25 / 72 + 0.1
    if need > h_in + 0.05:
        WARN.append(f"{where}: text may overflow ({need:.2f} in needed, {h_in:.2f} in available)")


def text(s, x, y, w, h, lines, size=18, bold=False, color=TEXT, font="Calibri", bullets=False, align=None, anchor=None):
    tb = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = Inches(0.05)
    if anchor:
        tf.vertical_anchor = anchor
    for i, line in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        if isinstance(line, tuple):  # (text, bold, color)
            t, b, c = line
        else:
            t, b, c = line, bold, color
        r = p.add_run()
        r.text = (f"•  {t}" if bullets else t)
        style_run(r, size, b, c, font)
        if align is not None:
            p.alignment = align
        p.space_after = Pt(6 if bullets else 2)
    if bullets and len(lines) > 5:
        WARN.append(f"slide text '{lines[0][:30]}…' has {len(lines)} bullets (max 5)")
    fit_check([l if isinstance(l, str) else l[0] for l in lines], w, h, size, f"text '{str(lines[0])[:30]}'")
    return tb


def card(s, x, y, w, h, color=LIGHT):
    sh = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    sh.adjustments[0] = 0.06
    fill(sh, color)
    return sh


def badge(s, x, y, label, color=NAVY, size=0.6):
    sh = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x), Inches(y), Inches(size), Inches(size))
    fill(sh, color)
    tf = sh.text_frame
    tf.margin_left = tf.margin_right = 0
    tf.text = label
    style_run(tf.paragraphs[0].runs[0], 16 if len(label) <= 2 else 13, True, WHITE)
    tf.paragraphs[0].alignment = PP_ALIGN.CENTER
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE


def card_with_title(s, x, y, w, h, num, title, lines, color=NAVY, size=18):
    card(s, x, y, w, h)
    badge(s, x + 0.25, y + 0.25, num, color)
    text(s, x + 1.0, y + 0.25, w - 1.2, 0.6, [title], 20, bold=True, color=NAVY, font="Cambria", anchor=MSO_ANCHOR.MIDDLE)
    text(s, x + 0.25, y + 1.0, w - 0.45, h - 1.1, lines, size, bullets=True)


def table(s, x, y, w, rows, col_w, size=14, header=True, row_h=0.4, bold_first_col=False, status_col=None):
    shape = s.shapes.add_table(len(rows), len(rows[0]), Inches(x), Inches(y), Inches(w), Inches(row_h * len(rows)))
    tbl = shape.table
    tot = sum(col_w)
    for j, cw in enumerate(col_w):
        tbl.columns[j].width = Inches(w * cw / tot)
    for i, row in enumerate(rows):
        tbl.rows[i].height = Inches(row_h)
        for j, val in enumerate(row):
            cell = tbl.cell(i, j)
            cell.margin_left = cell.margin_right = Inches(0.06)
            cell.margin_top = cell.margin_bottom = Inches(0.03)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            tf = cell.text_frame
            tf.word_wrap = True
            tf.text = str(val)
            r = tf.paragraphs[0].runs[0] if tf.paragraphs[0].runs else tf.paragraphs[0].add_run()
            is_head = header and i == 0
            col = WHITE if is_head else TEXT
            if status_col is not None and j == status_col and not is_head:
                col = GREEN if str(val).startswith(("met", "built", "✓")) else (RED if str(val).startswith(("not", "pending", "needs")) else GREY)
            style_run(r, size, is_head or (bold_first_col and j == 0), col)
            cell.fill.solid()
            cell.fill.fore_color.rgb = NAVY if is_head else (LIGHT if i % 2 else WHITE)
            # rough check: does the text fit the cell width in at most 2 lines?
            cw_in = w * col_w[j] / tot
            per_line = max(1, int(cw_in * 72 / (size * 0.52)))
            if len(str(val)) > 2 * per_line and row_h < 0.6:
                WARN.append(f"table cell may wrap to 3+ lines: '{str(val)[:40]}'")
    return tbl


def image(s, path: Path, x, y, w, h):
    """Place an image inside the box (x, y, w, h), keeping its shape, centred."""
    with Image.open(path) as im:
        iw, ih = im.size
    scale = min(w / iw, h / ih)
    pw, ph = iw * scale, ih * scale
    return s.shapes.add_picture(str(path), Inches(x + (w - pw) / 2), Inches(y + (h - ph) / 2), Inches(pw), Inches(ph))


NOTES_BODY = None  # notes text placeholder copied from a Review 1 slide (the template's notes master has none)


def notes(s, t):
    ns = s.notes_slide
    if ns.notes_text_frame is None and NOTES_BODY is not None:
        ns.shapes._spTree.append(copy.deepcopy(NOTES_BODY))
    ns.notes_text_frame.text = t


def caption(s, t, y=6.55):
    text(s, 0.6, y, 12.13, 0.4, [t], 14, color=GREY, align=PP_ALIGN.CENTER)


# ---------------------------------------------------------------- slides
def build(template: Path, out: Path):
    d = Deck(template)
    git = R.git_stats()
    tests = R.test_counts()
    impl, evaluation, steps = R.progress()
    micro = R.MICRO

    # 3 — recap
    s = d.new("Where We Left Off: Review 1 in One Slide")
    card_with_title(s, 0.6, 1.2, 3.9, 5.5, "P", "Problem", [
        "3D content is still steered with mouse, keyboard or touch",
        "Gesture systems need depth cameras, gloves or headsets",
        "Can a laptop webcam alone do the job?"], size=17)
    card_with_title(s, 4.72, 1.2, 3.9, 5.5, "G", "Gaps (25 papers)", [g[1] for g in C.GAPS], color=RED, size=15)
    card_with_title(s, 8.84, 1.2, 3.9, 5.5, "O", "Objectives", [
        "O1  ≥95% macro-F1, unseen users", "O2  ≥30 FPS, ≤50 ms median delay",
        "O3  −50% jitter, ≤1 frame lag", "O4  SUS ≥70 with 15+ users"], size=17)
    notes(s, SPEAKER + "Quick recap. The problem: 3D content is controlled with 2D tools, and the touchless systems that work "
          "well need extra hardware. From 25 papers we found five gaps, G1 to G5, and set four objectives, each with a number "
          "and a baseline. Everything in this review is built to measure those four objectives.")

    # 4 — plan: timeline
    s = d.new("Project Plan: Timeline", "Project plan")
    image(s, HERE / "figures" / "gantt.png", 0.6, 1.1, 12.13, 5.2)
    caption(s, "Figure 1. Work plan to the final review. Dark: done. Blue: before Review 2 (11 Jan). Grey: after Review 2.")
    notes(s, SPEAKER + "This is our plan. The literature work finished with Review 1. On 13 December we built the full system: "
          "the app, the measuring tools, the analysis scripts and the tests. Before Review 2 we run the speed and jitter tests and "
          "record gestures from at least ten people, then train and test the classifier. The user study with 15 people needs "
          "volunteers and time, so it is planned after Review 2, followed by the final report.")

    # 5 — plan: progress
    s = d.new("Project Plan: Progress", "Project plan")
    table(s, 0.6, 1.15, 7.4, [("Module", "Status")] + [(m, "built + tested") for m, _ in R.MODULES], [5.2, 2.2],
          size=14, row_h=0.47, status_col=1)
    card(s, 8.3, 1.15, 4.43, 5.6)
    text(s, 8.5, 1.25, 4.1, 0.5, ["Implementation"], 18, bold=True, color=NAVY, font="Cambria")
    text(s, 8.5, 1.7, 4.1, 0.8, [f"{impl:.0f}%"], 40, bold=True, color=NAVY)
    text(s, 8.5, 2.55, 4.1, 0.5, ["Evaluation with real data"], 18, bold=True, color=NAVY, font="Cambria")
    text(s, 8.5, 2.95, 4.1, 0.7, [f"{evaluation:.0f}%"], 30, bold=True, color=RED)
    text(s, 8.5, 3.6, 4.1, 1.9, [(("✓ " if ok else "○ ") + name, False, GREEN if ok else GREY) for name, ok in steps], 14)
    text(s, 8.5, 5.55, 4.1, 1.1, [f"GitHub: {git['commits']} commits", C.REPO_URL.replace("https://", "")], 14, color=NAVY)
    notes(s, SPEAKER + f"Every module of the system is built and has tests, so implementation is complete. What remains is "
          f"evaluation with real people: the right card shows which experiments are done. The code is on GitHub with "
          f"{git['commits']} commits, each one a working step, so the panel can follow how it was built.")

    # 6 — requirements: functional
    s = d.new("Analysis: Functional Requirements", "Requirements")
    table(s, 0.6, 1.15, 12.13, [("ID", "The system must…", "Where in the code")] + C.FUNCTIONAL, [0.8, 7.2, 4.1], size=14, row_h=0.44)
    notes(s, SPEAKER + "These are the functional requirements: what the system must do. Each one maps to a file in the "
          "repository, so every requirement can be traced to code. FR1 to FR6 are the interaction itself; FR7 to FR9 are the "
          "tools we need to measure our four objectives; FR10 and FR11 are the two-hand rotation and CAD import added since Review 1.")

    # 7 — requirements: non-functional + HW/SW
    s = d.new("Analysis: Quality Targets and Setup", "Requirements")
    text(s, 0.6, 1.05, 6.0, 0.45, ["Non-functional requirements"], 18, bold=True, color=NAVY, font="Cambria")
    table(s, 0.6, 1.5, 6.0, [("Quality", "Target")] + C.NON_FUNCTIONAL, [1.6, 4.4], size=14, row_h=0.62)
    text(s, 6.9, 1.05, 5.83, 0.45, ["Hardware and software"], 18, bold=True, color=NAVY, font="Cambria")
    table(s, 6.9, 1.5, 5.83, [("Item", "Used")] + C.HW_SW, [1.7, 4.1], size=14, row_h=0.62)
    notes(s, SPEAKER + "Non-functional requirements are the quality targets, which are our objectives O1 to O3, plus three "
          "rules we set ourselves: ordinary hardware only, privacy (video never leaves the laptop) and nothing to install. "
          "On the right is the exact setup we use, including the laptop, so the numbers can be repeated.")

    # 8 — risks
    s = d.new("Analysis: Risks and How We Handle Them", "Requirements")
    table(s, 0.6, 1.15, 12.13, [("Risk", "Effect", "What we do")] + C.RISKS, [3.4, 3.2, 5.5], size=14, row_h=0.8)
    notes(s, SPEAKER + "These risks come from our papers: lighting, slow hardware, and hand size and skin tone [16][24]. "
          "Each has a counter-measure that is built into the tools: three lighting levels in the recordings, two pipeline "
          "configurations in the speed test, and results reported per person and per lighting level.")

    # 9 — architecture
    s = d.new("System Design: Architecture", "System design")
    image(s, HERE / "figures" / "architecture.png", 0.6, 1.1, 12.13, 5.3)
    caption(s, "Figure 2. HoloGest architecture. Top: the live pipeline in the browser. Bottom: offline analysis and training in Python.")
    notes(s, SPEAKER + "The top row is the live pipeline, all inside the browser: webcam, MediaPipe hand tracking, the 1 euro "
          "filter, features, the classifier, the state machine, and the 3D scene. A logger timestamps every stage. The bottom "
          "row is offline: recorded CSV files go to Python scripts that make the results and train the MLP, and the trained "
          "model file is loaded back into the app. No server is needed.")

    # 10 — gestures + state machine
    s = d.new("System Design: Gestures and State Machine", "System design")
    table(s, 0.6, 1.15, 5.9, [("Gesture", "Action")] + [(g, a) for g, _, a in C.GESTURE_TABLE], [2.2, 3.7], size=14, row_h=0.5)
    image(s, HERE / "figures" / "state_machine.png", 6.7, 1.15, 6.03, 4.2)
    text(s, 0.6, 5.2, 12.13, 1.4, [
        "A gesture starts only after 3 frames in a row and ends after 4 missing frames (hysteresis)",
        "Swipes fire once, then wait 700 ms; no swipes while pinching, so dragging never rotates"], 16, bullets=True)
    notes(s, SPEAKER + "These are the six gestures and what they do. The classifier gives a label for every frame, and single "
          "frames can be wrong. The state machine fixes that: a gesture must be seen in three frames in a row to start and "
          "must be missing for four frames to end. Swipes are one-shot events with a cooldown, and they are blocked during a "
          "pinch, because moving a grabbed object is a fast sideways movement too.")

    # 11 — code structure
    s = d.new("System Design: Code Modules", "System design")
    mods = [
        ("capture.js / tracker.js", "Webcam at 30 FPS; MediaPipe HandLandmarker (GPU, CPU fallback)"),
        ("oneEuro.js", "1€ filter on all 63 coordinates"),
        ("features.js / rules.js", "72 hand features; rule-based baseline"),
        ("mlp.js", "Runs the MLP trained in Python"),
        ("stateMachine.js / actions.js", "Stable gestures → grab, rotate, zoom, reset, menu"),
        ("scene.js", "Three.js hologram: glow shader, projector ring, particles"),
        ("pipeline.js / logger.js", "Per-frame loop; time of every stage → CSV"),
        ("modes/*.js", "Play, Measure, Record data, User study tabs"),
        ("analysis/*.py", "latency, jitter, train, study, HaGRID check"),
    ]
    table(s, 0.6, 1.15, 12.13, [("File", "Job")] + mods, [4.0, 8.1], size=14, row_h=0.5)
    notes(s, SPEAKER + "Each file has one job, which made it easy to test them one at a time. The same filter, features and "
          "rules exist in JavaScript for the app and in Python for the analysis; a test checks that both give exactly the "
          "same numbers, so what we train offline is what runs live.")

    # 12 — time budget
    s = d.new("System Design: Time Budget per Frame", "System design")
    image(s, HERE / "figures" / "time_budget.png", 0.6, 1.1, 12.13, 2.6)
    if micro:
        rows = [("Stage (our code)", "Median (µs)", "95th percentile (µs)")] + R.micro_rows()
        table(s, 0.6, 3.85, 7.6, rows, [4.2, 1.7, 1.7], size=14, row_h=0.42)
        text(s, 8.5, 3.85, 4.23, 2.6, [
            f"Our code: {micro['total_median_us'] / 1000:.2f} ms per frame",
            "That is under 1% of the 33 ms frame at 30 FPS",
            "Measured on " + micro["machine"]["cpu"].replace("13th Gen Intel(R) Core(TM) ", "Intel ")], 16, bullets=True)
    caption(s, "Figure 3 and Table. Measured time of our own per-frame code (Node.js micro-benchmark, 20,000 runs per stage).", y=6.55)
    notes(s, SPEAKER + "At 30 frames per second every frame has 33 milliseconds. We measured our own code: the filter, the "
          "features, the rules, the MLP and the state machine together take well under a tenth of a millisecond. So almost "
          "the whole budget is left for MediaPipe and drawing. The full in-browser numbers come from the speed test.")

    # 13 — methodology: smoothing
    s = d.new("Methodology: Smoothing with the 1€ Filter", "Methodology")
    card(s, 0.6, 1.15, 12.13, 1.25, NAVY)
    text(s, 0.85, 1.25, 11.6, 1.1, ["cutoff = min_cutoff + beta × |speed|",
                                    "Still hand → low cutoff → less shake.   Fast hand → high cutoff → less lag.   [20]"],
         18, bold=True, color=WHITE)
    text(s, 0.6, 2.65, 12.13, 3.6, [
        "One filter per coordinate: 21 points × (x, y, z) = 63 filters",
        "Jitter = RMS frame-to-frame movement of the 21 points while the hand is still (pixels)",
        "Lag = time shift that best lines up filtered and raw tracks of a moving hand (ms)",
        "Sweep 12 × 12 settings on the same recordings; keep the most jitter cut with lag ≤ 1 frame",
        "Baseline: raw MediaPipe points (filter off)"], 18, bullets=True)
    notes(s, SPEAKER + "The 1 euro filter is a low-pass filter whose cutoff rises with speed. When the hand is still, the "
          "cutoff is low and the shake is removed. When the hand moves fast, the cutoff rises so the object does not lag "
          "behind. It has two settings. Instead of guessing them, we record a still hand and a moving hand once, then try "
          "144 settings offline on the same recordings, and keep the one with the largest jitter reduction whose added lag is "
          "at most one frame. This directly answers gap G3.")

    # 14 — methodology: recognition
    s = d.new("Methodology: Recognising Gestures", "Methodology")
    table(s, 0.6, 1.15, 5.6, [("Feature group", "Numbers")] + [
        ("21 points, wrist-centred, ÷ palm size", "63"), ("Wrist speed (x, y), palm sizes/s", "2"),
        ("Finger extended? (5 fingers)", "5"), ("Pinch distance, finger spread angle", "2"), ("Total", "72")],
        [4.2, 1.4], size=14, row_h=0.55)
    text(s, 6.5, 1.15, 6.23, 5.2, [
        "Baseline: fixed rules on distances, angles and speed",
        "MLP: 72 → 64 → 32 → 6, ReLU, trained in scikit-learn",
        "Same features in the app and in training (tested)",
        "Leave-one-subject-out: each score is on an unseen person",
        "Score: macro-F1, so every gesture counts the same"], 18, bullets=True)
    notes(s, SPEAKER + "Each frame becomes 72 numbers. The points are moved so the wrist is at zero and divided by the palm size, "
          "so the numbers do not change with hand size, distance or position on screen. The baseline is a set of fixed rules. "
          "The MLP is small on purpose: about 1,800 samples are enough for it, and it runs in well under a millisecond. We test "
          "with leave-one-subject-out: train on everyone except one person, test on that person, and repeat. That is gap G2 and G5.")

    # 15 — evaluation plan
    s = d.new("Methodology: How Each Objective Is Measured", "Methodology")
    table(s, 0.6, 1.15, 12.13, [("Objective", "Measure", "Data", "Baseline", "Tool")] + [
        ("O1 Accuracy", "Macro-F1, LOSO", "10+ people, 6 gestures, 3 lights", "Rules", "Record data → train.py"),
        ("O2 Speed", "FPS, median/p95 delay", "30 s runs, live", "CPU, 720p, 2 hands", "Measure → latency.py"),
        ("O3 Steadiness", "Jitter (px), lag (ms)", "10 s still + moving", "Raw points", "Measure → jitter.py"),
        ("O4 Usability", "SUS, success, time", "15+ people, docking task", "Mouse", "User study → study.py"),
        ("Extra", "Motion-to-photon (ms)", "240 fps phone video", "—", "motion_to_photon.py"),
        ("Extra", "Macro-F1 on photos", "HaGRID stop/palm/fist [21]", "Rules", "hagrid_check.py"),
    ], [1.7, 2.3, 3.2, 2.1, 2.8], size=14, row_h=0.62)
    notes(s, SPEAKER + "This table is the evaluation plan. Every objective has a measure, data, a baseline and a tool that is "
          "already built: a tab in the app that records the data and a script that turns it into tables and graphs. Two extra "
          "checks: motion-to-photon delay with a slow-motion phone video, and our classifier on HaGRID photos of other people.")

    # 16 — running system
    s = d.new("Implementation: The Running System", "Implementation")
    shots = R.ROOT / "results" / "screenshots"
    image(s, shots / "app_play.png", 0.6, 1.1, 7.9, 5.0)
    for i, (n, lab) in enumerate([("app_measure", "Measure tab"), ("app_record", "Record data tab"), ("app_study", "User study tab")]):
        image(s, shots / f"{n}.png", 8.75, 1.1 + i * 1.75, 3.98, 1.45)
        text(s, 8.75, 2.52 + i * 1.75, 3.98, 0.3, [lab], 12, color=GREY, align=PP_ALIGN.CENTER)
    caption(s, "Figure 4. HoloGest in Chrome: hologram, hover-pinch menu, live status panel and camera preview with the 21 points.", y=6.2)
    notes(s, SPEAKER + "This is the running app. Live demo here if possible. The big screenshot is Play mode: the holographic "
          "object, the menu you select by hovering and pinching, the status panel with the current gesture, FPS and delay, and "
          "the camera preview with the hand skeleton. The other tabs are the tools behind our results: Measure, Record data and "
          "User study. These screenshots come from our automatic test with Chrome's fake camera, so no hand is visible.")

    # 16b — extension: free rotation and CAD models
    s = d.new("Implementation: Free Rotation and CAD Models", "Implementation")
    image(s, shots / "model_rotate.png", 0.6, 1.1, 6.0, 3.7)
    image(s, shots / "model_stl.png", 6.73, 1.1, 6.0, 3.7)
    text(s, 0.6, 4.95, 12.13, 1.5, [
        "Two hands: one hand pinches to hold, the other moves to turn 360° about X, Y or Z",
        "Opens STL, OBJ, GLTF, PLY, 3MF, FBX and real CAD files: STEP, IGES (OpenCascade in the browser)",
        "Exact angles can be typed in; the mouse works the same way as the hands"], 16, bullets=True)
    caption(s, "Figure 5. Left: a STEP part turned about the vertical axis (green ring). Right: an STL plate in hologram style.", y=6.5)
    notes(s, SPEAKER + "After Review 1 we added two features. First, free rotation with two hands: one hand pinches to hold the "
          "object, and the other hand turns it. Moving sideways turns it about the vertical axis, up and down tilts it, and "
          "twisting the wrist rolls it. The first clear movement picks the axis, so the turn is clean, and you can let go and "
          "grab again to keep turning past 360 degrees. Second, the app opens real CAD files. STEP and IGES are read by "
          "OpenCascade compiled to WebAssembly, so the file never leaves the laptop. These are extensions: the four "
          "objectives and their measurement setups are unchanged.")

    # 17 — testing
    s = d.new("Implementation: Testing", "Implementation")
    text(s, 0.6, 1.15, 12.13, 5.2, [
        f"{tests['js']} JavaScript unit tests: filter, features, rules, state machine, MLP, SUS",
        f"{tests['py']} Python tests: metrics, and every analysis script run end to end",
        "Parity test: Python filter, features and labels equal the app's to 1e-9",
        "Smoke test (headless Chrome, fake camera): app runs, STL + STEP open, angles and mouse rotation work",
        f"All tests pass; code on GitHub with {git['commits']} commits ({git['first']} to {git['last']})"], 18, bullets=True)
    notes(s, SPEAKER + "We test each part on its own. The unit tests use synthetic hands with known poses, so we know the right "
          "answer. The parity test is important: the Python code that trains the model and the JavaScript code that runs live "
          "must compute exactly the same features, otherwise the offline accuracy would not hold in the app. The smoke test opens "
          "the real app in Chrome with a fake camera to check that it starts and runs.")

    # 18 — results so far
    s = d.new("Results So Far", "Results")
    rows = [("Objective", "Target", "Baseline", "HoloGest", "Status")] + R.objective_rows()
    table(s, 0.6, 1.15, 12.13, rows, [2.0, 2.6, 2.6, 3.3, 1.6], size=14, row_h=0.6, status_col=4)
    lines = []
    if micro:
        lines.append(f"Measured: our per-frame code takes {micro['total_median_us'] / 1000:.2f} ms (median) on the test laptop")
    lines.append("'Pending' = tool built, measurement with people still to run (see Project Plan)")
    text(s, 0.6, 4.55, 12.13, 1.9, lines, 16, bullets=True)
    notes(s, SPEAKER + "This table is filled automatically from our results files, so it only shows what has really been "
          "measured. Rows marked pending have the tool ready; they need recordings with people, which are scheduled before "
          "Review 2 for O1 to O3, and after it for the user study.")

    # 19.. — result figures, only if they exist
    for title, names, note in [
        ("Results: Speed (O2)", ["latency_boxplot", "latency_stages"],
         "Pipeline delay per frame for the baseline and the optimised pipeline, and where the time goes."),
        ("Results: Steadiness (O3)", ["jitter_bar", "jitter_tradeoff"],
         "Jitter of a still hand, raw against filtered, and the jitter-versus-lag trade-off over all filter settings."),
        ("Results: Accuracy (O1)", ["confusion_matrices"],
         "Confusion matrices for the rule-based baseline and the MLP, tested on people left out of training."),
        ("Results: Usability (O4)", ["study_sus", "study_time"],
         "SUS score per participant and task time with gestures against the mouse."),
    ]:
        figs = [R.figure(n) for n in names]
        figs = [(p, c) for p, c in figs if p]
        if not figs:
            continue
        s = d.new(title, "Results")
        w = 12.13 / len(figs)
        for i, (p, c) in enumerate(figs):
            image(s, p, 0.6 + i * w, 1.15, w - 0.15, 5.0)
        caption(s, "  ".join(f"Figure {6 + i}. {c}" for i, (_, c) in enumerate(figs))[:220], y=6.3)
        notes(s, SPEAKER + note)

    # design decisions (2 slides)
    for part, rows_ in [(1, C.DECISIONS[:5]), (2, C.DECISIONS[5:])]:
        s = d.new(f"Why We Chose What We Chose ({part}/2)", "Design decisions")
        table(s, 0.6, 1.15, 12.13, [("Decision", "Choice", "Why", "Not chosen")] + [r for r in rows_],
              [1.7, 2.3, 4.7, 3.4], size=14, row_h=0.82 if part == 1 else 0.88, bold_first_col=True)
        notes(s, SPEAKER + "Every design choice has a reason tied to our papers or our objectives. "
              + ("MediaPipe because the best 3D hand models need a large GPU [2][4]. The 1 euro filter because it adapts to "
                 "speed, which is exactly the jitter-versus-lag problem of gap G3. Rules first, because a baseline must exist "
                 "before we can claim the MLP is better. A small MLP because our dataset is small and it must run in every frame."
                 if part == 1 else
                 "Three.js because it runs in every browser with no download. The browser as the platform because nothing has to "
                 "be installed and the video stays on the laptop. Leave-one-subject-out because a random split would put the same "
                 "person in training and testing and make the score look better than it is."))

    # remaining work
    s = d.new("What Comes Next", "Plan")
    text(s, 0.6, 1.15, 12.13, 5.2, [
        "Before Review 2: speed and jitter tests on the laptop; tune the filter",
        "Before Review 2: record 10+ people, 3 lighting levels; train and test the MLP",
        "After Review 2: user study with 15+ people, gestures vs mouse, SUS",
        "Extra checks: motion-to-photon delay (240 fps video) and HaGRID photos",
        "Final review: report with every result against its baseline"], 18, bullets=True)
    notes(s, SPEAKER + "The system is complete, so the remaining work is measurement. The speed and jitter tests need only one "
          "person and the laptop. The gesture recordings need volunteers. The user study is the biggest task and is planned "
          "after Review 2. Every result will be shown against its baseline in the final report.")

    # references
    s = d.new("References")
    text(s, 0.6, 1.1, 12.13, 5.7, C.REFERENCES, 12, color=TEXT)
    notes(s, SPEAKER + "Numbers match our Review 1 list; [26] Brooke is the standard reference for the SUS questionnaire.")

    # thank you
    s = d.new("Thank You")
    card(s, 0.6, 2.0, 12.13, 2.6, NAVY)
    text(s, 0.9, 2.2, 11.5, 2.3, ["Questions and live demo", C.REPO_URL], 28, bold=True, color=WHITE, align=PP_ALIGN.CENTER,
         anchor=MSO_ANCHOR.MIDDLE)
    notes(s, SPEAKER + "Thank you. We can now show the live demo: grab with a pinch, rotate with a swipe, zoom with spread and fist, "
          "and reset with an open palm.")

    d.save(out)
    print(f"Saved {out} ({d.n} slides)")
    for w in WARN:
        print("WARNING:", w)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--template", default=str(HERE / "private" / "HoloGest_Review1.pptx"))
    ap.add_argument("--out", default=str(HERE / "output" / "HoloGest_Review2.pptx"))
    a = ap.parse_args()
    build(Path(a.template), Path(a.out))
