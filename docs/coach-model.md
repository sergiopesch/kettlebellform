# Coach Model

This document describes the current analyzer. The [Evidence and Safety Specification](./EVIDENCE_AND_SAFETY.md) defines the evidence needed before making effectiveness or safety claims. The thresholds below are implementation choices awaiting validation.

## Supported movement

> **One person performing a two-hand, shoulder-height, hip-hinge kettlebell swing from a side view.**

The analyzer looks for hip flexion, subsequent extension and a raised wrist midpoint at the finish. It cannot identify a kettlebell or verify the swing style. Other movements can produce similar landmarks.

Overhead, squat-style, double-knee-extension, one-hand, hand-to-hand, sport and other swings fall outside this mode. Its cues do not establish that another style is faulty or unsafe.

## Inputs and measurement boundary

| Input | Calculation | Main limitation |
| --- | --- | --- |
| Normalized image positions | Multiply horizontal displacements by image width divided by height before measuring torso lean, shoulder span relative to body height and live subject continuity. Use the live video dimensions or the cropped inference bitmap dimensions for clips. | This corrects unequal axis units. It cannot correct lens distortion, camera tilt or perspective. |
| MediaPipe world landmarks | Compute the included shoulder–hip–knee and hip–knee–ankle angles separately on each side, then average each pair. Subtract each mean from its upright reference and floor the change at zero. | These are model estimates. The hip angle includes torso motion and does not isolate pelvic or lumbar movement. Extension past the reference reads as zero bend. |
| Source timestamps | Divide change in hip bend by elapsed media time in seconds. The signed derivative helps recognize the drive. `repVelocity` stores the absolute value in degrees per second. | Two samples give a finite difference, sensitive to noise. It cannot measure bell speed, force or power. |
| Settings | Experience and goal adjust phase gates. Side-view enforcement changes the view heuristic. Height affects an internal depth diagnostic. Entered bell mass does not affect cue severity. | None of these inputs establishes appropriate loading or individual capacity. |

The estimated body span is the vertical distance from the higher ear to the ankle midpoint in the image. Wrist height uses the vertical difference between hip and wrist midpoints divided by that span. Body span changes during a hinge. Treat these ratios as image cues, never as physical distances.

## Calibration gates

Calibration is optional. The defaults are 168° at the hip, 174° at the knee and 4° of image-plane torso lean. Clip analysis always uses these defaults. A live reference belongs to the tracked subject in one camera session. A short pause may retain it if geometric continuity is reacquired. Ambiguity, identity discontinuity, camera switching, a change in camera aspect ratio, demo mode, model failure or session end discards it.

The live feed also has a wall-clock deadline that works even if media timestamps freeze. After 500 ms without a fresh pose result, the app clears previous guidance, the reference and replay history. Coaching resumes only after three continuous single-person frames. An eight-second stall ends capture. Hiding the page also ends capture, including during setup or pause. Returning to the page requires a new camera start.

Live capture waits for at least **48 frames** and **2,000 ms** before attempting to save a reference. The profile validator requires all of the following.

- At least 30 qualifying samples span at least 1,500 ms.
- At least 80% of submitted samples qualify.
- Both shoulders, hips, knees and ankles have finite coordinates, fall inside the image and have individual visibility of at least 0.30. Mean visibility across those landmarks reaches 0.70.
- Both hips measure at least 150°, both knees at least 155° and image-plane torso lean at most 20°.
- Submitted and qualifying timestamps increase strictly, with at most 350 ms between successive samples in either sequence.
- Standard deviation is at most 4° at each hip and each knee and 3.5° for torso lean. Checking each side separately prevents opposite fluctuations from canceling in the average.

These values are capture-quality heuristics. A rejected reference produces no partial profile. The UI asks the user to stand tall, side-on, still and fully in view.

An accepted profile stores medians for upright hip angle, knee angle and gross torso lean, plus reference proportions, average visibility and the larger hip standard deviation. Calibration frames cannot produce a rep or trigger review. Saving or clearing a reference resets the analyzer. A change to the goal, experience level or side-view requirement interrupts the current attempt so a single rep cannot use two sets of thresholds.

## Framing coach

Framing guidance is separate from swing assessment and never changes rep metrics. It reads the rate-limited normalized landmark output, transforms horizontal coordinates to match the displayed preview, and uses a visible head plus bilateral shoulder, hip, knee, wrist, ankle, and toe anchors. Current setup heuristics ask the user to:

- step into view when a stable core is unavailable;
- use a neutral “show your full body” cue when any required bilateral shoulder, hip, knee, wrist, ankle, or toe evidence is missing, because distance and readiness are ambiguous;
- step away when the observed landmark envelope touches an edge, or visible body height exceeds 80% of the frame;
- move closer when visible body height is below 55% of the frame;
- move left/right in the displayed frame when torso centre leaves the 37–63% horizontal region;
- turn side-on when aspect-corrected shoulder width relative to visible body height exceeds the side-view gate, or shoulder evidence is too uncertain to verify orientation;
- hold position only after the full framing sequence is satisfied.

These are presentation heuristics, not camera-distance measurements. A “position looks good” state means only that the tracked body occupies the intended image region; it cannot establish clear floor space, bell visibility, safe loading, or correct technique.

Visual state is always present. Optional speech requires correction states to remain stable for 800 ms and ready/finding states for 1,200 ms, enforces at least three seconds between different announcements, and repeats an unresolved correction no more than once every seven seconds. Automatic speech is disabled during active swing phases, for four seconds after recent movement or a tracking dropout, and during calibration, demo, pause, hidden-page, and ended-session states.

After explicit opt-in, the primary speech path uses the static `maritime-command-v2` candidate. It contains two original fictional Qwen-designed profiles: **Harbour**, a clean mid-low British baritone, and **Crown**, a clean mid-low British mezzo/alto. Both were designed locally from the same semantic contemporary-British leadership brief and exact reference transcript, with matched brisk pace, attack, confidence, disciplined warmth, and forward drive. Neither profile is a human coach recording, an imitation of a named person, or affiliated with a real military unit. Both are disclosed as AI-generated character voices, and neither is approved for release until blind human listening accepts its accent, energy, naturalness, and intelligibility.

The policy contains 11 exact messages. Every profile/message combination is committed as a mastered 24 kHz mono MP3, producing 22 files totalling 323,166 bytes. Harbour's phrases total 19,300 ms and Crown's total 19,133 ms (0.87% delta), and mean integrated loudness differs by 0.036 LU. Source code statically enumerates every asset URL, Vite emits hashed production assets, and the browser fetches only the selected profile's 11 same-origin files after opt-in. Each response is streamed under a fixed 15-second deadline into an exact manifest-sized buffer, with declared/actual overflow, short body, MIME, and SHA-256 checks before Web Audio decoding. Playback accepts only the exact typed message object; analyzer-generated or browser-supplied free text is never eligible. One source is owned at a time. Replacement and profile switching cancel stale playback; disabling, page hiding, session end, timeout, failure, and unmount also abort unfinished pack requests and release response readers. The context is suspended while inactive and closed on unmount.

The branded voice path has no runtime model or speech-provider request, server function, credential, WebRTC peer, WebSocket, microphone track, data channel, arbitrary URL, camera frame, video, or landmark transfer. If pack loading, integrity verification, decoding, or playback fails, visual guidance remains available and the app may use a browser-reported local English system voice for the same fixed message. That fallback voice's availability, accent, identity, quality, timing, and platform privacy behaviour vary by browser and operating system; it must not be described as Harbour or Crown. Speech recognition never participates. Generation provenance, mastering limits, release checks, and private-material handling are defined in [British Maritime Command voice pack](./VOICE_PACK.md).

## Assessability and abstention

The analyzer requires all of these conditions before using a sample in an attempt.

- Both ears, shoulders, hips, knees, ankles and wrists have finite coordinates in both outputs and lie inside the input image. Collapsed vectors cannot supply an angle.
- Each wrist has visibility of at least 0.55. Each other required point reaches 0.30. Mean visibility across all twelve points reaches 0.58.
- The ear-to-ankle vertical span exceeds 34% of image height. The side-view and framing heuristic reaches 0.45.
- Combined confidence reaches 0.62. This is a weighted sum of mean visibility (58%) and the view heuristic (42%). It is neither a calibrated probability nor a measure of technique.
- Source timestamps are finite, nonnegative and strictly increasing. A gap over 350 ms starts a new observation window. A stale frame cannot seed a new attempt.

Failed checks interrupt the current attempt and clear its history. Valid frames without an observed phase can still supply framing or motion history. Both cases return `assessmentStatus: "unassessed"`, `phase: "waiting"`, no feedback or correction markers and a zero internal score. The analyzer keeps already counted reps. The live session separately clears its history if it loses the tracked subject.

These choices trade coverage for fewer false cues. Side views can obscure the far wrist or ear. A deep hinge can shorten the apparent body span. In either case a real swing can go uncounted. A missed rep says nothing about its quality.

## Ordered phase and rep model

Transitions require at least 4° of observed hip-bend range in the last 750 ms. A fast change of less than 4° cannot establish motion on its own. Source-time sampling can miss a short phase entirely.

| Phase | Required evidence |
| --- | --- |
| `waiting` | No current assessable phase |
| `backswing` | Hip bend exceeds the bottom threshold and the rate of change is above −20°/s |
| `drive` | During a recorded attempt, hip bend remains above the top threshold, has fallen at least 4° from the observed peak and is decreasing faster than 24°/s |
| `float` | Hip bend has returned to the top range and the wrist midpoint is more than 44% of the body span above the hips |
| `lockout` | The same hip condition with wrist height above 20% and at most 44% |

The internal state follows this sequence.

```text
idle -> backswing -> drive -> float|lockout -> counted rep
```

A top position reached without a recorded drive does not count. A new finish requires at least 650 ms since the previous counted rep. An attempt expires after 3,500 ms or when recent motion disappears. Only contiguous finish samples within 450 ms of that count may still carry the completed attempt's timestamp and feedback.

The bottom threshold is 36° of hip-flexion change for technique or conditioning and 42° for power, adjusted by −2° for a new user and +3° for an advanced user. The top threshold is 14°, or 10° for an advanced user. These settings organize the state machine and have no validated clinical meaning.

## Observable feedback

- **View quality** takes priority. If an otherwise assessable frame has view quality below 0.62, the only feedback asks for a clearer side view.
- **Hip versus knee bend** compares bend changes from upright during the backswing. The hip-to-knee ratio uses a minimum denominator of 6° to limit division noise near extension. A correction requires the aggregate ratio and each side’s ratio to fall below 1.45, or 1.65 for the advanced setting. Both sides use the same upright reference.
- **Hand height** requires each wrist to appear above its corresponding shoulder and the wrist midpoint to exceed the shoulder midpoint by more than 5.5% of body span at the finish. A difference over 10% raises the cue priority. This cannot identify a shoulder pull or locate the kettlebell.
- **Finish posture** compares the estimated head-to-torso angle and unsigned image-plane torso lean. Only lean is adjusted by the standing reference. The cue asks for a side-view check because the calculation cannot establish a backward lean, neck posture or spinal alignment.
- **Sequence status** reports progress or a completed rep when the observation supports no further cue. Absence of a cue does not establish correct or safe technique.

The live panel maps cue IDs to **Hinge vs knees**, **Hand height** and **Finish posture**. The joint attached to a cue tells the overlay where to place a marker. A knee marker can represent the relationship between hip and knee bend. **No cue this frame** makes no judgment about an unobserved movement.

Feedback thresholds vary with declared experience and focus. They are currently heuristic and require cue-by-cue validation against held-out kettlebell video and qualified-coach labels before effectiveness claims.

## Internal score contract

`AnalysisFrame.assessmentStatus` is the authoritative `"assessed" | "unassessed"` domain state used by the UI. `AnalysisFrame.score` remains numeric only for compatibility and internal regression work; unassessed frames currently also carry `0`, but consumers must not use that number to infer assessability.

The live UI intentionally does **not** display a universal form score. It displays view confidence, phase, rep count, observable signals, and an actionable cue. The internal nonzero calculation is not a validated measure of correctness, safety, injury risk, or coaching effectiveness and must not be exposed or marketed as one.

## Visual layers and replay evidence

The analyzer produces estimates before the renderer poses either model. Changing the viewing angle, selecting a structure or switching models has no effect on the estimates or coaching cues.

| View | What the display represents |
| --- | --- |
| Camera and clip overlays | Landmarks and wrist positions in source image coordinates, adjusted for the displayed frame |
| Live **3D movement detail** | A lightweight [standard athlete](ATHLETE.md) with a joint guide. **Regions** and **Trail** start off. |
| Swing lab | **Muscles** and **Skeleton** use a [musculoskeletal atlas](atlas.md). **Athlete** shows the surface model. The wrist path starts visible and follows the posed model. |

For personal replays the renderer averages paired image landmarks, corrects for the frame aspect ratio and maps segment directions onto a standard body with a symmetric grip and planted feet. Depth, stance and hidden joints are inferred. An apparent angle in a rotated view can differ from the hip or knee estimate on the chart. Use **Show in video** in clip review to check the source frame.

When only one wrist clears the visibility gate and the rest of the view is usable, the live model can illustrate a symmetric grip using the clearer wrist. A caption explains the substitution. This display-only copy cannot supply an assessment, count a rep or enter replay. The app asks the user to show both wrists. If both wrists are unclear, the preview waits for better evidence.

The atlas names the selected mesh. Region highlights group structures by location. Neither provides evidence about an individual's anatomy, muscle activation, force, pain, loading or injury risk. The 4K PNG contains a rendering of the pose and attribution. It excludes camera and clip pixels.

The [replay buffer](../src/lib/repReview.ts) keeps up to eight completed traces in memory. Each requires supported samples through backswing, drive and finish. The [comparison](../src/lib/replayInsights.ts) aligns relative time within shared, continuous phases. It may interpolate the comparison trace between observed samples. The selected source frame remains an observation. A phase with only one sample can be compared only with another single sample.

**Jump to largest difference** selects the largest absolute difference in hip or knee bend among comparable samples that differ by at least 0.5° and display different rounded values. This navigation aid has no clinical or quality threshold. The two built-in examples are synthetic and include a return phase and a kettlebell for illustration.

## Current limits

- Only the declared two-hand, shoulder-height, side-view hip-hinge mode is supported.
- The system assumes one visible user and does not classify alternate swing styles.
- There is no kettlebell detector; wrist midpoint stands in for hand/bell height.
- Monocular pose estimates are task-, device-, view-, clothing-, lighting-, body-, and occlusion-dependent.
- Gross head/torso and hip/knee proxies cannot measure segmental spinal position, balance, bracing, breathing, pain, exertion, muscle activity, internal loading, or injury risk.
- The clip analyzer requires three completed reps before returning a pointer. The live analyzer can still emit a provisional observable cue within one ordered cycle, so live technique output does not yet meet the three-repetition validated-release gate in the evidence specification and must not be presented as a validated assessment or repeatability result.
- A counted rep can lack enough supported samples for replay. **Recent reps** shows the count and offers review when a trace is available. Neither count measures consistency.
- Calibration and feedback thresholds are not yet validated across the intended population or device matrix.
- A live app cannot clear a user for exercise, select a safe bell mass, diagnose a problem, or replace a qualified coach or healthcare professional.

## Implementation references

- Analyzer: [`src/lib/swingAnalyzer.ts`](../src/lib/swingAnalyzer.ts)
- Capture and calibration lifecycle: [`src/hooks/usePoseCoach.ts`](../src/hooks/usePoseCoach.ts)
- UI abstention and cue presentation: [`src/App.tsx`](../src/App.tsx)
- Exact spoken-message policy: [`src/lib/coachVoicePolicy.ts`](../src/lib/coachVoicePolicy.ts)
- Branded profiles and disclosure: [`src/lib/coachVoiceProfiles.ts`](../src/lib/coachVoiceProfiles.ts)
- Explicit asset map and integrity metadata: [`src/lib/coachVoiceAssets.ts`](../src/lib/coachVoiceAssets.ts), [`src/data/coachVoiceManifest.v2.json`](../src/data/coachVoiceManifest.v2.json)
- Web Audio pack and device-fallback lifecycle: [`src/lib/coachVoicePackClient.ts`](../src/lib/coachVoicePackClient.ts), [`src/hooks/useSpokenFramingCoach.ts`](../src/hooks/useSpokenFramingCoach.ts)
- Tests for fail-closed calibration, ordered reps, gaps, and sentinel output: [`src/lib/__tests__/swingAnalyzer.test.ts`](../src/lib/__tests__/swingAnalyzer.test.ts)
- Evidence, claims, validation, privacy, and accessibility boundary: [Evidence and Safety Specification](./EVIDENCE_AND_SAFETY.md)
