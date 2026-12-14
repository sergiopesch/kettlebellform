# Movement lab

Open `/`, pick a thumbnail and press Play. Slow playback to ¼ speed or tap one of four phases. Drag to orbit. The **Movement path** button traces the handle and shows how far a pair of model segments bends from straight. The suitcase march traces the right knee and shows the lifting side's hip bend. Different camera angles change the projection while the model's 3D angle stays constant. These angles describe the example and are independent of the camera checks.

Switch between **Body**, **Muscles**, **Bones** and **Explode** without changing the time. **Spread** displaces intact muscles away from nearby skeletal segments in the rest pose. The moving rig then deforms them. Return to Muscles to see the approximate attachments in context. Labels lead to an example structure in each group. Tap a mesh or search in **Find structure** to inspect one. See [atlas construction and license](atlas.md) and [anatomical references](science.md). Fibre shading follows estimated mesh axes. The simplified rig can have surface intersections around deep bends, fingers and the bell.

## Camera practice

Use **Record form** on the chosen lesson. A fixed, level camera at a distance that includes hands at the top and both feet at the bottom works best. Stand alone with your right side toward the camera. Use the right arm for one-arm work and the right foot forward for a split squat. Face the camera for the march. Once the preview shows tracking, record one full movement including the return. A phone or browser may require HTTPS or localhost.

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

[Review logic](../src/lib/movementReview.ts) evaluates the selected variation. It cannot identify the exercise, equipment, grip, load or actual muscle use. The app converts normalized landmarks to image pixels before computing projected angles. Camera tilt, occlusion, perspective, side swaps and keypoint noise can change the result. The two coaching prompts describe a sampled effort, not every rep. Tap a prompt to revisit its time in the clip.

One person must be visible. Low-confidence or missing required joints, time reversals and gaps over 450 ms split the observations. A candidate needs at least nine samples spanning 950 ms. The selected motion signal must show an excursion and return with consecutive samples near the extremes. Marching requires both signs of a relative ankle-height difference. Thresholds are illustrative engineering choices without validation against human raters or motion capture. See [evidence limits](EVIDENCE_AND_SAFETY.md).

The camera opens only on request. The in-browser MediaRecorder captures up to 20 seconds of silent video in memory. A local worker samples frames for MediaPipe. Video-only recording is available if tracking fails. Closing or retaking discards the in-app clip. **Save clip** creates a separate local download. The dedicated **Live coach** and **Clip review** routes retain the original swing-specific analysis. No camera or analysis worker runs in the offline viewer.

## Reproducing the thumbnails

Use the [Blender Python environment](rendering.md). Each square WebP uses the lesson's cover time and the same posed meshes as the Three.js scene. The rendered thumbnails also serve as static studies on devices without WebGL 2.

```bash
mkdir -p /tmp/kb-moves
node scripts/export-study.mjs /tmp/kb-moves library
for pair in swing:60 squat:52 deadlift:59 row:73 press:34 split:69 rdl:89 curl:55 push:52 march:33
do
  name=${pair%:*}
  python scripts/render-study.py "/tmp/kb-moves/$name.kbs" "src/assets/moves/$name.webp" \
    --cover "${pair#*:}" --width 768 --samples 8 --threads 4
done
```

The 4K button renders the current Three.js pose and caption at 3840 × 2160. Live playback adapts to the device. The title, pins and joint readout belong to the interface and stay outside the exported scene.
