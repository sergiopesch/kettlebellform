# Movement lab

Open `/`, pick a thumbnail and press Play. Slow playback to ¼ speed or tap one of the four rendered studies to jump to that pose. **Loop phase** repeats just that part of the movement. **Copy exercise link** preserves the exercise, layer and time. Drag to orbit. The **Movement path** button traces the handle and shows how far a pair of model segments bends from straight. The suitcase march traces the right knee and shows the lifting side's hip bend. Different camera angles change the projection while the model's 3D angle stays constant. These angles describe the example and are independent of the camera checks.

Switch between **Body**, **Muscles**, **Bones**, **Peel** and **Explode** without changing the time. Drag the divider in Peel to expose the skeleton beneath the muscles. Use arrow keys for finer adjustments. The divider follows the camera as you orbit. **Spread** displaces intact muscles away from nearby skeletal segments in the rest pose. The moving rig then deforms them. Return to Muscles to see the approximate attachments in context. Labels lead to an example structure in each group. Tap a mesh or search in **Find structure** to inspect one. See [atlas construction and license](atlas.md) and [anatomical references](science.md). Fibre shading follows estimated mesh axes. The simplified rig can have surface intersections around deep bends, fingers and the bell.

## Camera practice

Use **Record form** on the chosen lesson. A fixed, level camera at a distance that includes hands at the top and both feet at the bottom works best. Stand alone. Select the side closest to the camera. Work with the near arm on one-arm lifts and the near foot forward on split squats. Face the camera for the march. Choose the optional five-second timer before enabling the camera. Wait for tracking, then record one or more full movements including the return. A phone or browser may require HTTPS or localhost.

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

[Review logic](../src/lib/movementReview.ts) evaluates the selected variation. It cannot identify the exercise, equipment, grip, load or actual muscle use. The app converts normalized landmarks to image pixels before computing projected angles. Camera tilt, occlusion, perspective, side swaps and keypoint noise can change the result. Each detected effort has two time-stamped prompts. Tap a prompt or scrub the chart to inspect the corresponding video and joint overlay. Use ½× for slower replay. Select another rep (or pair of steps) to change the highlighted interval and prompts. The chart shows a projected joint bend from straight, or the signed ankle height difference divided by torso length for the march. A missing trace indicates that tracking was absent or too far from the playback time.

One person must be visible. Low-confidence or missing required joints, time reversals and gaps over 450 ms split the observations. A candidate needs at least nine samples spanning 950 ms. The selected motion signal must show an excursion and return with consecutive samples near the extremes. Marching requires both signs of a relative ankle-height difference. Thresholds are illustrative engineering choices without validation against human raters or motion capture. See [evidence limits](EVIDENCE_AND_SAFETY.md).

The camera opens only on request. The in-browser MediaRecorder captures up to 20 seconds of silent video in memory. A local worker samples frames for MediaPipe. Video-only recording is available if tracking fails. Closing or retaking discards the in-app clip. **Save clip** creates a separate local download. The dedicated **Live coach** and **Clip review** routes retain the original swing-specific analysis. No camera or analysis worker runs in the offline viewer.

## Reproducing the thumbnails

Use the [Blender Python environment](rendering.md). Each square WebP uses the lesson’s cover time or one of four phase times and the same posed meshes as the Three.js scene. Devices without WebGL 2 play a sequence of these four stills.

```bash
mkdir -p /tmp/kb-moves
node scripts/export-study.mjs /tmp/kb-moves library
node scripts/export-study.mjs /tmp/kb-moves phases
for pair in swing:60 squat:52 deadlift:59 row:73 press:34 split:69 rdl:89 curl:55 push:52 march:33
do
  name=${pair%:*}
  for i in 0 1 2 3
  do
    python scripts/render-study.py "/tmp/kb-moves/$name-$i.kbs" "src/assets/phases/$name-$i.webp" \
      --cover "${pair#*:}" --width 384 --samples 3 --threads 4
  done
  python scripts/render-study.py "/tmp/kb-moves/$name.kbs" "src/assets/moves/$name.webp" \
    --cover "${pair#*:}" --width 768 --samples 8 --threads 4
done
```

The 4K button renders the current Three.js pose and caption at 3840 × 2160. Live playback adapts to the device. The title, pins and joint readout belong to the interface and stay outside the exported scene.

## Review findings and remaining limits

| Finding | Change and verification |
| --- | --- |
| A fixed bell rotation let the weight move through the forearm as the elbow moved out during presses. The row and some low holds also left too little clearance. | The bell now follows a frame defined by the working forearm in both presses. The row uses a narrower stance with the wrist farther out. A separate test checks wrist travel and elbow position because clearance alone allowed the row to look almost stationary. Arm angles changed on the deadlifts and curl. [Rig tests](../src/lib/__tests__/rigMotion.ts) sample 101 instants per movement on each body model and check limb lengths and approximate clearance. They use a spherical bell and simplified limb radii. Finger contact and full surface collisions remain unverified. |
| A student comparing muscle and bone had to remember the previous view. | The divider holds both layers at one instant. [Picking tests](../src/lib/__tests__/atlas.test.ts) check that a ray through a thigh selects the exposed femur and returns to the original surface when the muscle layer is restored. |
| A static fallback could leave a student looking at the same pose while the instruction changed. | Each phase has a matching Blender study. The build verifies every cover and study by content. Two feet-down frames in the march share one image in production. |
| One result could hide variation between attempts. A raised thigh could also appear too short during front-facing marching. | The recorder separates observed efforts and uses a march-specific visibility check. [Projection tests](../src/lib/__tests__/movementReview.test.ts) cover all ten movements at 12 samples per second, a mixed push and strict press, sparse observations, a transient spike and lost tracking. The examples and the checks share movement assumptions. Agreement verifies implementation consistency only. |
| A replay overlay can imply a measurement where tracking failed. | The clip keeps missing samples and breaks the plot at gaps. The nearest pose must be within 100 ms of playback. [Browser tests](../e2e/movement-lab.spec.ts) exercise a real browser recorder with a canvas stream, actual tracker rejection of an empty scene, and artificial landmarks for successful rep detection and seeking. |

For human validation, record consenting participants at different distances, speeds and viewing angles on several devices. Have independent coaches mark rep boundaries and the visible evidence for each cue before seeing the software results. Report missed reps, incorrect cues, disagreement and withheld assessments separately for each movement and working side. Keep those results separate from the synthetic checks above.
