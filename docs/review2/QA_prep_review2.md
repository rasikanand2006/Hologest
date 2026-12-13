# HoloGest – Review 2 viva / Q&A prep

Short answers for the panel. Say them in your own words. Numbers marked *(from results/)* must be read from
`results/summary.json` on the day. Never quote a number that is not in that file.

---

## A. The project in general

**1. What is HoloGest in one sentence?**
A browser app that lets you grab, rotate and zoom a 3D object with your bare hand, using only a normal laptop webcam.

**2. What is new about it? MediaPipe already exists.**
MediaPipe only gives 21 points per hand. The new parts are: (a) a full pipeline from those points to stable 3D actions,
(b) measuring it properly. That means speed per stage, jitter against lag, accuracy on unseen people and usability against a mouse.
Our survey found that papers usually report one of these, offline, on special hardware (gaps G1–G5).

**3. Why is it called "holographic"? It is not a real hologram.**
Correct, it is a holographic *style*: a glowing, see-through object over a projector ring, drawn in WebGL. We use the
word for the look, as in Review 1. A real holographic display (like the Pepper's ghost pyramid in [16]) could show the
same scene, because the output is just a 3D view.

**4. Who did what?**
I (Rasika) built the code, the tests and the analysis, as the commit history shows. The literature survey and
the objectives were team work in Review 1.

**5. How much is done? The course asks for 60%.**
All ten modules are built and tested, so the implementation is complete. What remains is measuring with people:
the speed and jitter tests, gesture recordings from 10+ people, and then the user study. The Project Plan slide
shows each step.

## B. Requirements and design

**6. How did you get the requirements?**
From the objectives. Every objective needs a function (FR1–FR6 for interaction) and a tool to measure it (FR7–FR9).
Each requirement points to the file that meets it.

**7. Why run everything in the browser?**
Nothing to install, it works on any laptop with Chrome, and the video never leaves the computer (privacy). WebGL and
WebAssembly are fast enough: MediaPipe runs on the GPU through WebGL.

**8. Why MediaPipe and not a better 3D hand model like WiLoR or HaMeR?**
Those need a large GPU and are far from real time on a laptop [2][4]. MediaPipe was built for phones [1], runs at
30 FPS in a browser, and gives 21 points, which is all our gestures need.

**9. Why Three.js?**
It is the standard WebGL library: small, well documented, and runs in every browser. Unity WebGL would mean a heavy
download and slower start for the same simple scene.

**10. Walk me through one frame.**
The webcam gives a frame. MediaPipe finds 21 points. The 1€ filter smooths them. We compute 72 features. The rules or
the MLP name a gesture. The state machine checks that it is stable. The action moves the object, and the next render
shows it. The logger stores the time of each step.

**11. What is the time budget?**
At 30 FPS there are 33.3 ms per frame. Our own code (filter, features, rules, MLP, state machine) measured at about
0.06 ms on the test laptop *(from results/microbench.json)*. So nearly all the time is left for MediaPipe and drawing.

**12. Why do you need a state machine?**
The classifier labels every frame, and single frames can be wrong. Without the state machine the object would jump.
A gesture must appear in 3 frames in a row to start and be missing for 4 to end (hysteresis). Swipes fire once and then
wait 700 ms. Swipes are blocked during a pinch, because dragging also looks like a fast sideways movement.

**13. Why these gestures?**
They match common touch-screen habits (pinch, spread, swipe), they look clearly different to the tracker, and three of
them (palm, fist and a pinch-like pose) are also in HaGRID [21], so we can check on other people's photos.

**14. How do you tell spread from open palm?**
Both have all fingers out. Spread has the fingers wide apart: we measure the mean angle between neighbouring fingers;
above 10° is spread, below is palm.

## C. Methodology

**15. Explain the 1€ filter.**
It is a low-pass filter whose cutoff frequency rises with speed: cutoff = min_cutoff + beta × |speed|. When the hand is
still the cutoff is low, so shake is removed. When it moves fast the cutoff rises, so there is little lag [20].

**16. Why not a Kalman filter or a moving average?**
A moving average has a fixed lag: smooth enough for a still hand means slow for a moving one. A Kalman filter needs a
motion model and noise settings for each point. The 1€ filter has two settings, is cheap, and was designed for exactly
this jitter-versus-lag trade-off.

**17. How did you choose min_cutoff and beta?**
We don't guess them. We record a still hand and a moving hand once, run 12 × 12 = 144 settings offline on the same
recording, and keep the one with the most jitter cut whose lag is at most one frame (`jitter.py`).

**18. How is jitter measured?**
With the hand held still for 10 s, we take the movement of each of the 21 points from one frame to the next, in
pixels, and take the root-mean-square. Raw against filtered gives the reduction.

**19. How is lag measured?**
On a moving hand we take the centre of the hand, raw and filtered, and find the time shift that best lines the two
tracks up (smallest difference). That shift is the lag the filter adds.

**20. What are the 72 features?**
63 = 21 points × (x, y, z), moved so the wrist is at zero and divided by palm size. 2 = wrist speed. 5 = whether each
finger is extended. 2 = pinch distance and spread angle.

**21. Why divide by palm size?**
So the numbers don't change with hand size or distance from the camera. A child's hand close to the camera and an adult's
hand far away give the same features for the same pose.

**22. Why a rule-based baseline?**
A claim that the MLP is good means nothing without something to compare with. Rules need no training data and are easy
to explain, so they are the natural first version and baseline.

**23. Why an MLP and not an LSTM or Transformer?**
We will have about 1,800 clips, which is small. A big sequence model would overfit, and it must run in every frame in the
browser. The MLP is 72-64-32-6, runs in about 0.04 ms *(microbench)*, and speed is already in the features, so it does
not need a sequence model for swipes.

**24. What is leave-one-subject-out?**
Train on all people except one, test on that one, repeat for everyone. Every score is on a person the model has never
seen. A random split would put frames of the same person in training and testing and make the score look better than it is.

**25. Why macro-F1 and not accuracy?**
Macro-F1 averages F1 over the gestures, so a rare gesture counts as much as a common one. Accuracy can look high if the
model is only good at the most common class.

**26. How is the MLP used in the browser?**
Python trains it with scikit-learn and exports the weights and the input scaling to a JSON file. `mlp.js` does the same
maths (matrix multiply, ReLU, softmax). A test checks that both versions give the same features.

**27. How do you know the Python and JS code compute the same thing?**
A parity test. The JS tests write synthetic hands and their filtered points, features and labels to a file; the Python
test recomputes them and checks they match to 1e-9.

**28. How will you measure latency?**
`performance.now()` at every stage of every frame: frame callback, end of detection, filter, classifier, action, and the
render that shows it. We report the median and 95th percentile over 30-second runs. The end-to-end delay including the
camera and the screen is measured with a 240 fps phone video (motion-to-photon).

**29. What is the baseline for speed?**
An unoptimised setup: CPU, 1280×720, up to 2 hands. The optimised one uses the GPU, 640×480 and 1 hand. Both are run on
the same laptop, so the difference is due to our choices.

**30. What is SUS?**
The System Usability Scale [26]: 10 questions on a 1–5 scale, turned into a score from 0 to 100. 68 is average, so our
target of 70 means "above average".

**31. Describe the user study.**
Each person moves, rotates and resizes the object to match a ghost target, 5 times with gestures and 5 with a mouse.
Half start with gestures, half with the mouse, to cancel the learning effect. We record success, time and SUS.

## D. Results and honesty

**32. What have you measured so far?**
The cost of our own code per frame on the test laptop *(microbench)*, and the automated tests. The speed, jitter and
accuracy numbers come from the next step; the table shows "pending" until they are measured.

**33. Why not just show expected numbers?**
They would not be results. Every number in our slides is read from the result files produced by the scripts.

**34. What if the MLP does not reach 95%?**
We report what it reaches, per gesture and per person, and say where it fails, for example spread against palm. The
target is a goal, not a promise. The rules are still there as a fall-back.

**35. What if the laptop cannot reach 30 FPS?**
The speed test shows which stage is slow. The options are a smaller input, one hand only, or the GPU delegate, and we
can measure each one.

## E. Implementation and testing

**36. How did you test it?**
Unit tests for every module with synthetic hands whose correct answer we know; Python tests for the metrics and for every
analysis script; the parity test; and a smoke test that opens the real app in headless Chrome with a fake camera.

**37. Can you show the code history?**
Yes, github.com/rasikanand2006/Hologest. Every commit is one working step with its tests.

**38. What about privacy in data collection?**
Each participant ticks consent first. We save only the 21 points per frame with an ID like P01, never video or names.
Recording happens on the laptop.

**39. What are the limitations?**
One webcam gives poor depth, so z is rough. Lighting and skin tone can affect tracking [16][24]. Holding the arm up is
tiring [23]. The gesture set is small. We will measure the first three and report them.

**40. What is next after Review 2?**
The user study with 15+ people against the mouse, the motion-to-photon and HaGRID checks, and the final report with
every result against its baseline.

---

### Demo checklist (before the review)
- `cd web && npm run dev`, open the link in Chrome, allow the camera.
- Good front light, plain background, sit 50–70 cm away.
- Show: pinch to grab and move → swipe left and right → spread and fist → open palm (hold 1.5 s to reset) → menu shape change.
- Have the GitHub page and `results/summary.json` open in tabs.

## F. Extensions since Review 1: free rotation and CAD models

**41. How does the two-hand rotation work?**
Both hands are tracked, each with its own 1€ filter. When one hand pinches steadily (3 frames), it "holds" the object.
The other hand then turns it: sideways about the vertical axis, up and down about the horizontal axis, and a wrist twist
about the depth axis. The angle comes from how far the hand moved since the grab, so it doesn't drift. Half the camera
width is 360°. Let go and grab again to keep turning.

**42. Why lock to one axis?**
A hand never moves in a perfectly straight line. Without the lock, turning about Y would also tilt the object a little.
The first clear movement picks the axis and the rest is ignored until you let go. Free mode is still available.

**43. Why a quaternion instead of three angles?**
Turning about several axes one after another with Euler angles can hit gimbal lock and gives order-dependent results.
A quaternion stores any rotation, and we turn about the fixed screen axes, so "sideways" always means the same thing
however the object is already turned.

**44. How do you open STEP files in a browser?**
STEP and IGES describe exact surfaces, not triangles. We use OpenCascade, the open-source CAD kernel, compiled to
WebAssembly (occt-import-js). It runs in a web worker, turns the surfaces into triangles and keeps the colours. The
7 MB WASM file is loaded only when a CAD file is opened. Nothing is uploaded.

**45. Does this change your objectives or measurements?**
No. The six gestures, the classifier, the data and the speed test setups are unchanged. The two-hand setting is used
only in Play mode, and the user study allows rotation about the vertical axis only, as planned.

**46. What about very large CAD models?**
The status panel shows the triangle count, and models over 2 million triangles get a warning. Edge lines are skipped
above 300,000 triangles. Tracking and drawing share the browser's main thread, so a very heavy model can lower both;
the HUD shows the FPS, and the Measure tab can time it if needed.
