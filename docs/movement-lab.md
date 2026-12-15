# Movement lab

Open `/` and choose a lift from the sidebar or **Exercises** on a phone. **Sequence** shows four moments side by side. Tap a pose or press **1** through **4** to jump to it. Slow playback to ¼ speed or use **Loop phase** to move forward and back through a segment. Drag to orbit, pinch or scroll to zoom around a point, and pan with two fingers or Shift-drag. With the model focused, use arrow keys to rotate, **Shift** and arrows to pan, **+** and **−** to zoom, **Home** to reset and **Space** to play or pause.

On the hosted app, **Copy exercise link** saves the pose, layer, camera view, selected structure or group, visibility of the surrounding anatomy, labels, path, cut and spread where applicable. It shares only the example. No recording or tracking data goes into the link.

## Explore the anatomy

1. Choose **Goblet squat** and **Pause**, then **Dissect**. Select **Side**. Compare the patella and femur while scrubbing the knee bend. Use the magnifier beside the menu to follow the pair. **Isolate pair** hides surrounding structures and the bell. Both landmarks remain in their original positions.
2. Select **Quadriceps** from the menu. The other quadriceps muscles provide context for the highlighted vastus lateralis and rectus femoris. Select a label, toggle the bone icon and compare the opposite side. Close the card to return to the same view.
3. Try **Strict press** with **Rotator cuff**. Orbit from back to front to see the infraspinatus and subscapularis on opposite faces of the shoulder blade. Select **Phase anatomy** to resume the comparison for each phase.

The nine **Joint close-ups** keep a small region in view as the model moves. The **R** or **L** button shows the current side. Tap it to switch sides and mirror the view. Use **Isolate pair** to remove the surrounding structures, then tap either label for the individual structure. The link button saves side, framing, pose and isolation.

| Try this movement | Choose in Dissect | Watch |
| --- | --- | --- |
| Goblet squat | Inner thigh, Front of hip | The long hamstring and inner thigh pass one another. Rectus femoris lies in front of the thigh bone. |
| Split squat | Kneecap, Knee menisci | Compare the two legs at depth. The menisci view removes the femur to expose the cartilage pads. |
| Strict press | Shoulder cap, Biceps origins | Follow the middle deltoid and the two different origins on the shoulder blade. |
| Two-hand curl | Elbow flexors, Back of elbow | Follow brachialis and brachioradialis toward different forearm bones, then rotate behind the elbow. |

All nine close-ups and the 12 muscle groups keep their highlighted pair through the lift. The lime and blue colours link names to surfaces. They convey no information about muscle activation or force. Left and right refer to the model. **Find structure** also supports everyday names and filters by body region, layer and side. Some parts span multiple regions.

### Slice through a pose

Choose **Slice** beside the structure finder. Pick a landmark, point to a structure on the map and change planes to see the same point from another direction. Use **3D** and **Map** on a phone. The [section guide](section-study.md) explains orientation, depth and the limits of the model.

In **Find structure**, try `left ACL` for a [knee ligament study](cruciates.md) or `quadriceps_femoris_left` for the four muscles in a [named anatomical group](segment-families.md). With Slice open, a search result centres the map on the selected structure.

### Reading the graph

The curve follows the example through one complete movement. Tap it or **Movement path** to trace the handle and see the joint on the model. Hip and knee bend use a side projection of the shoulder–hip–knee or hip–knee–ankle segments. This keeps stance width and shoulder breadth from adding apparent bend to an upright posture. Elbow bend uses the 3D shoulder–elbow–wrist angle because the arm can move out of the side plane. Straight is zero. The suitcase march traces the right knee and reports the lifting side's hip bend. Orbiting changes the view while the angle stays constant. These values describe the animated example and are independent of the camera checks.

For a joint close-up the graph follows the selected region and side. Tap the graph to keep the close-up and see the angle guide without the handle path. **Arm lift** is the 3D angle between the upper arm and a downward line parallel to the torso at the shoulder. It measures the overall elevation of the upper arm relative to the trunk. It cannot separate scapular motion from rotation at the glenohumeral joint. The other angles use the main joint centres, independent of the small surface glides in the atlas.

Switch between **Body**, **Muscles**, **Bones**, **Dissect**, **Peel** and **Explode** without resetting the playhead, orientation, zoom or pan. If you focused on a joint, pair or individual structure, its unseparated position remains the camera target even when the selected layer hides it. Choose **Reset view** to return to the full pose. Drag the divider in Peel to expose the skeleton beneath the muscles. Use arrow keys for finer adjustments. The divider follows the camera as you orbit. Labels on Muscles and Bones lead to a representative structure. Tap a mesh or search in **Find structure** to inspect one. Switch sides on paired structures, choose **Isolate** for a close-up or **In context** to see its neighbours. Each note links to anatomy background. See [atlas construction and license](atlas.md) and [anatomical references](science.md). Fibre shading follows estimated mesh axes. The simplified rig can have surface intersections around deep bends, fingers and the bell.

## Exploded view and motion checks

Try [Goblet squat with the legs separated](/?exercise=squat&at=0.48&layer=explode&area=legs&spread=0.8) on a running copy of the app. Press **Play** at ¼ speed. Compare the two marked muscles as the knee extends. The hollow dots follow their original locations and the solid dots follow the displaced tissue. A visible dotted segment connects the two positions when they are far enough apart on screen.

Use the region menu to spread the whole body, shoulders, arms, torso, hips or legs. Drag the slider directly or tap the arrows to reassemble and restore the last distance. Automatic transitions respect reduced motion settings. Changing regions passes through the assembled pose. The percentages describe the illustration. They have no physical meaning for muscle strain or activation. Use the assembled view to study approximate attachments.

### Shape during separation

[Explode](../src/lib/explode.ts) applies one translation to each structure after the rig and corrective shapes have posed it. The direction rotates with a nearby segment. Adjacent groups have different paths, with short travel for tissue extending into the grip. The skeleton, feet and small facial structures stay together. The full shader, playback shader, shadow pass, picking and export all use the same offsets. Muscle positions in a spread view can still obscure one another from a given angle.

We compared full spread with zero spread at the four illustrated times in all ten lifts. Across 513,077 distinct indexed muscle edges per pose, **20,523,080 comparisons** in total, the previous version changed 2,075,292 lengths by more than 1 mm. The new version changed zero by more than 0.01 mm. This checks distortion introduced by separating an already posed surface. It cannot verify the underlying deformation, tissue clearance or human anatomy.

### Motion through holds and reversals

The [rig](../src/lib/movementRig.ts) joins movement to holds with fifth-degree curves that match position, speed and acceleration. The dip and drive of the push press share a reversal acceleration. The swing and march retain their existing timing. [Phase playback](../src/lib/playback.ts) reverses at zero speed, preserving direction on pause and resume. Full reps continue forward.

We measured the largest rate of change in handle acceleration (jerk, in m/s³) over one nominal rep at 60 samples per second. These finite differences include the loop boundary. Frame rate, clinical outcomes and the quality of a person's technique are separate questions.

| Exercise | Previous | Revised |
| --- | ---: | ---: |
| Kettlebell swing | 119.28 | 119.28 |
| Goblet squat | 120.05 | 36.57 |
| Deadlift | 96.19 | 40.88 |
| Single-arm row | 75.63 | 30.14 |
| Strict press | 119.80 | 43.36 |
| Split squat | 63.54 | 19.35 |
| Romanian deadlift | 74.42 | 20.10 |
| Two-hand curl | 119.83 | 41.69 |
| Push press | 1,028.42 | 519.82 |
| Suitcase march | 4.53 | 4.53 |

Run `node scripts/measure-explosion.mjs` and `node scripts/measure-timing.mjs --hz 60`. For the previous values, run copies of those same two scripts in a checkout of [61d5375](https://github.com/sergiopesch/kettlebellform/commit/61d53750beebed6b951b420db66991d0a0b322af) with its own dependencies. The [browser tests](../e2e/explore.spec.ts) separately compare camera parameters across six layers, projected joint coordinates across the atlas layers, and touch gestures in a phone viewport. The clothed model uses a different bind pose.

## Camera practice

Use **Record form** on the chosen lesson. A fixed, level camera at a distance that includes hands at the top and both feet at the bottom works best. Stand alone. Select the side closest to the camera. Work with the near arm on one-arm lifts and the near foot forward on split squats. Face the camera for the march. Choose a front or rear camera and the optional five-second timer before enabling the camera. The browser may substitute an available lens. Wait for tracking, then record one or more full movements including the return. A phone or browser may require HTTPS or localhost.

| Exercise link | Observations used for feedback |
| --- | --- |
| `/?exercise=swing` | Hip bend relative to knee bend during the backswing and stance as hands rise |
| `/?exercise=squat` | Trunk inclination at depth and knee extension on rising |
| `/?exercise=deadlift` | Standing extension and elbow position near the bottom |
| `/?exercise=row` | Trunk movement during a hinged pull and arm length on the return |
| `/?exercise=press` | Knee movement before the reach and overhead elbow extension |
| `/?exercise=split` | Trunk inclination and front knee extension to a staggered stance |
| `/?exercise=rdl` | Knee bend at the hinge and return to upright |
| `/?exercise=curl` | Trunk movement during elbow flexion and arm length on the return |
| `/?exercise=push` | Knee dip before the reach, standing extension and overhead elbow extension |
| `/?exercise=march` | Alternating ankle heights and shoulder tilt |

[Review logic](../src/lib/movementReview.ts) evaluates the selected variation. It cannot identify the exercise, equipment, grip, load or actual muscle use. The app converts normalized landmarks to image pixels before computing projected angles. Camera tilt, occlusion, perspective, side swaps and keypoint noise can change the result. Each detected effort has two time-stamped prompts. Tap a prompt or scrub the chart to inspect the corresponding video and joint overlay. Use ½× for slower replay. Loop a single effort, or focus the timeline and use the arrow keys to step between tracked samples. **Compare** pauses your clip and lets you choose any of the four example poses. This manual comparison works even with video alone. Choose **Review** to return to the same rep. Select another rep (or pair of steps) to change the highlighted interval and prompts. The chart shows a projected joint bend from straight, or the signed ankle height difference divided by torso length for the march. A missing trace indicates that tracking was absent or too far from the playback time.

One person must be visible. Low-confidence or missing required joints, time reversals and gaps over 450 ms split the observations. A candidate needs at least nine samples spanning 950 ms. The selected motion signal must show an excursion and return with consecutive samples near the extremes. Marching requires both signs of a relative ankle-height difference. Thresholds are illustrative engineering choices without validation against human raters or motion capture. See [evidence limits](EVIDENCE_AND_SAFETY.md).

The camera opens only on request. The in-browser MediaRecorder captures up to 20 seconds of silent video in memory. A local worker samples frames for MediaPipe. Video-only recording is available if tracking fails. Closing or retaking discards the in-app clip. A retake keeps the framing and timer choices. **Save clip** creates a separate local download. The dedicated **Live coach** and **Clip review** routes retain the original swing-specific analysis. Direct visits to Clip review defer the pose engine until a usable clip is selected. No camera or analysis worker runs in the offline viewer.

## Reproducing the thumbnails

The latest images use Python 3.13.5, bpy 5.1.2 and NumPy 2.5.5. See the [Blender workflow](rendering.md). Each square WebP uses the lesson’s cover time or one of four phase times and the same posed meshes as the Three.js scene. Devices without WebGL 2 play a sequence of these four stills.

```bash
export OPENBLAS_NUM_THREADS=1
mkdir -p /tmp/kb-moves
node scripts/export-study.mjs /tmp/kb-moves library
node scripts/export-study.mjs /tmp/kb-moves phases
for pair in swing:60 squat:52 deadlift:59 row:73 press:34 split:69 rdl:89 curl:55 push:52 march:33
do
  name=${pair%:*}
  for i in 0 1 2 3
  do
    python scripts/render-study.py "/tmp/kb-moves/$name-$i.kbs" "src/assets/phases/$name-$i.webp" \
      --cover "${pair#*:}" --width 384 --samples 3 --threads 3
  done
  python scripts/render-study.py "/tmp/kb-moves/$name.kbs" "src/assets/moves/$name.webp" \
    --cover "${pair#*:}" --width 768 --samples 6 --threads 3
done
```

The 4K button renders the current Three.js pose and caption at 3840 × 2160. Live playback adapts to the device. Dissect exports include the paired structures, side, colour key and teaching cue. Close-ups preserve magnification. The floating interface stays outside the exported scene.

## Review findings and remaining limits

| Finding | Change and verification |
| --- | --- |
| A fixed bell rotation let the weight move through the forearm as the elbow moved out during presses. The row and some low holds also left too little clearance. | The bell now follows a frame defined by the working forearm in both presses. The row uses a narrower stance with the wrist farther out. A separate test checks wrist travel and elbow position because clearance alone allowed the row to look almost stationary. Arm angles changed on the deadlifts and curl. [Rig tests](../src/lib/__tests__/rigMotion.ts) sample 101 instants per movement on each body model and check limb lengths and approximate clearance. They use a spherical bell and simplified limb radii. The [grip checks](../src/lib/__tests__/exerciseGrip.test.ts) also compare the grip point with the handle on all ten lifts, then sample hand and abdominal surfaces against simplified bell geometry on six lifts. They cannot rule out intersections between samples or measure grip pressure. |
| A student comparing muscle and bone had to remember the previous view. | The divider holds both layers at one instant. [Picking tests](../src/lib/__tests__/atlas.test.ts) check that a ray through a thigh selects the exposed femur and returns to the original surface when the muscle layer is restored. |
| A static fallback could leave a student looking at the same pose while the instruction changed. | Each phase has a matching Blender study. The build verifies every cover and study by content. Two feet-down frames in the march share one image in production. |
| One result could hide variation between attempts. A raised thigh could also appear too short during front-facing marching. | The recorder separates observed efforts and uses a march-specific visibility check. [Projection tests](../src/lib/__tests__/movementReview.test.ts) cover all ten movements at 12 samples per second, a mixed push and strict press, sparse observations, a transient spike and lost tracking. The examples and the checks share movement assumptions. Agreement verifies implementation consistency only. |
| A replay overlay can imply a measurement where tracking failed. | The clip keeps missing samples and breaks the plot at gaps. The nearest pose must be within 100 ms of playback. [Browser tests](../e2e/movement-lab.spec.ts) exercise a real browser recorder with a canvas stream, actual tracker rejection of an empty scene, and artificial landmarks for successful rep detection and seeking. |

For human validation, record consenting participants at different distances, speeds and viewing angles on several devices. Have independent coaches mark rep boundaries and the visible evidence for each cue before seeing the software results. Report missed reps, incorrect cues, disagreement and withheld assessments separately for each movement and working side. Keep those results separate from the synthetic checks above.
