# Joint motion and tissue contact in KB FORM

At the top of the swing, the previous atlas placed part of the short head of the left biceps deep inside the humerus. At 61% of the rep, 57 of its 502 vertices were more than 1 mm inside the bone. On the revised surface, the count is zero. The greatest sampled depth fell from 11.54 to 0.47 mm. Some shallower overlaps remain.

Try **Kettlebell swing → Dissect → Biceps origins**. Tap **R** to follow the left shoulder. Pause at **Float**, then scrub back toward the backswing. Follow the two tendons toward their different origins. [Eight joint close-ups](movement-lab.md#explore-the-anatomy) follow the same joint on either side through all ten exercises.

## What changed

| Region | Motion problem | Change to this atlas |
| --- | --- | --- |
| Hip | The adductors crossed the hamstrings and the front of rectus femoris folded into the femur. | [Separate guides](../src/lib/hipTracking.ts) carry the inner, posterior and anterior compartments in the thigh frame. The long hamstrings come back to a pelvic anchor. The upper rectus follows a guide near the anterior inferior iliac spine. |
| Shoulder | Upper biceps and cuff fibres ran into the humerus. | [Separate wrap paths](../src/lib/shoulderWrap.ts) for the short biceps head and supraspinatus. Shoulder position relative to the upper arm affects the path during inward and outward travel. |
| Elbow | Correcting one side of a contact left the neighboring tissue fixed. | The [offline fit](../scripts/bake-contact.py) adjusts 22 tissues per arm, including extensors and deep finger flexors. The same method adjusts 24 tissues per hip. Each side has its own calibration. |
| Knee | Turning the shin in place still allowed its upper surface to intersect the femur. | The [rig](../src/lib/kneeTracking.ts) couples axial rotation to a small glide, using a rotation about the ankle. The menisci move separately. Each gastrocnemius head wraps around a different condyle. |

The [review of 20 papers](contact-evidence.md) led to separate checks for three issues. A low count of enclosed vertices can miss two edges crossing. A good total volume can hide a folded surface. A good fit at a control orientation can miss a collision between controls. The results below include triangle crossings at the knee, local distortion around three joints and a separate test between the illustrated poses.

The [shoulder data](biomechanics-literature.md#overhead-reach) show substantial variation in scapular rotation. The model retains a fixed shoulder centre and cannot represent independent scapular translation. The [OpenSim knee model](biomechanics-literature.md#knee-flexion-and-the-kneecap) and the [Smith model in OpenSim-JAM](https://github.com/opensim-jam-org/jam-resources/blob/73306a0f8dce2e31fea2095a27dd449bcd14d9b7/models/knee_healthy/smith2019/smith2019.osim#L4974) informed the separation of bone, meniscus and muscle paths. The coefficients here come from fitting the atlas. They do not describe any individual's movement, tissue forces or joint pressure.

The primary exercise poses, camera recordings and movement scoring are unchanged. The existing [display limits](../src/lib/athleteRig.ts) still guard against backward or folded joints in noisy swing replays. Only the anatomical illustration uses the new secondary transforms and surface offsets.

## How the shape fit works

1. [Export the Three.js skeleton](../scripts/contact-samples.mjs) before applying the offsets. Use the same two skinning influences as the renderer. Work in millimetres.
2. Fit each region offline. Alternate proper rotations from singular value decomposition with a sparse global fit of the rotated rest edges. This adapts the [as-rigid-as-possible method](deformation-literature.md#preserving-shape-around-an-obstacle). Increase fidelity near the tips of each shell's longest principal axis. These tips approximate attachments.
3. Use a second linear solve to spread each local correction through neighboring vertices on the same shell. Take steps of at most 2 mm along the smoothed signed-volume gradient. Estimate contacts from the nearest triangle, requiring a winding number over 0.5 for inward projections. Allow up to 0.25 mm of existing bone penetration. Share the correction between a muscle vertex and its opposing muscle triangle using barycentric coordinates and mobility weights.
4. Run ten local and global fit iterations. Taper the displacement outside each region. Alternate nine contact passes with bounds on both long and short edges. Finish with four edge passes. This limits spikes but can reintroduce contact. The thresholds are model parameters, with no clinical interpretation.
5. Transform each offset back to bind space and limit its length to 50 mm. For each vertex, use the smallest multiple of 0.05 mm up to 0.4 mm that fits every coordinate over all poses in a signed byte. The four fields cover 35,829 of 173,615 muscle vertices. The [atlas documentation](atlas.md) gives the format, license and build steps.
6. Interpolate in relative joint orientation. For unit quaternions `q` and `c`, use `exp(((q · c)² − 1) / 0.052) × g(q) × g(c)`, where `g(q) = 1 − exp((q.w² − 1) / 0.001)`. The sign of a quaternion has no effect. The narrow gate fades to zero at identity independently of the width of the interpolation. The inverse is computed offline with 0.001 diagonal regularization. There are 16 control poses per hip and 9 left and 14 right elbow controls.
7. [At playback](../src/lib/poseCorrectives.ts), evaluate the sparse field from the current pose and recompute affected surface normals. Direct seeks, loop playback, comparison, isolation, ray picking, 4K export and Blender use the same corrected positions. Lower-detail playback can use a subset of triangles. No time integration is needed.

The atlas has open and nonmanifold regions. Signed volume and edge lengths are geometric diagnostics. They cannot establish physical conservation, material properties, muscle activation or tissue strain.

## Measurements

The [previous release](https://github.com/sergiopesch/kettlebellform/blob/3b9928831c76a98684fc8380eeb1fab703182ac6/docs/joint-study.md) and the revised atlas use identical source topology. Arrows compare the two releases at matching poses. The [contact audit](../scripts/measure-contact.py) reads the full-resolution meshes after Three.js skinning. All measurements are from one anatomical template.

| Sample set, both sides | Over 1 mm | Over 4 mm | Reduction over 4 mm |
| --- | ---: | ---: | ---: |
| 50 poses | 52,866 → 6,694 | 7,748 → 296 | 96.18% |
| 40 midpoints | 43,555 → 7,955 | 6,655 → 643 | 90.34% |

Each lift contributes its four illustrated poses and one at 71.3% of the cycle. The second set tests halfway between consecutive illustrations, including the interval that wraps through the end of each cycle. The midpoint times are separate from the fitting schedule. A new time can still produce a familiar orientation. The samples are correlated and the thresholds are inspection choices.

One count is a vertex inside a named target shell, with a winding number over 0.5 and nearest-triangle distance above the stated threshold. A vertex can count against multiple targets. Repeated poses and existing overlaps at attachments count. Dense meshes carry more weight. The numbers do not measure distinct collisions, overlap volume or exercise safety.

### All ten lifts

| Lift | 50 poses, over 1 mm | 50 poses, over 4 mm | Midpoints, over 1 mm | Midpoints, over 4 mm |
| --- | ---: | ---: | ---: | ---: |
| Kettlebell swing | 4,695 → 340 | 792 → 0 | 4,807 → 593 | 1,016 → 28 |
| Goblet squat | 7,009 → 1,036 | 1,254 → 39 | 4,806 → 1,078 | 683 → 94 |
| Deadlift | 6,661 → 886 | 1,355 → 36 | 5,368 → 1,545 | 1,213 → 253 |
| Single-arm row | 7,043 → 554 | 1,169 → 26 | 5,915 → 504 | 963 → 23 |
| Strict press | 3,795 → 491 | 182 → 19 | 3,137 → 364 | 160 → 1 |
| Split squat | 6,031 → 877 | 973 → 53 | 5,331 → 1,011 | 1,014 → 42 |
| Romanian deadlift | 6,441 → 823 | 1,186 → 53 | 4,795 → 1,274 | 897 → 168 |
| Two-hand curl | 3,344 → 536 | 245 → 26 | 2,960 → 500 | 208 → 10 |
| Push press | 3,693 → 636 | 200 → 32 | 3,082 → 374 | 175 → 2 |
| Suitcase march | 4,154 → 515 | 392 → 12 | 3,354 → 712 | 326 → 22 |

The count over 1 mm decreased in all 180 comparisons of one side at one pose. The count over 4 mm decreased in 174. The six increases were all on the right.

| Lift | Cycle | Samples over 4 mm |
| --- | ---: | ---: |
| Romanian deadlift | 0.0% | 24 → 26 |
| Goblet squat | 14.5% | 16 → 19 |
| Goblet squat | 89.5% | 17 → 40 |
| Deadlift | 39.0% | 24 → 33 |
| Deadlift | 65.5% | 24 → 36 |
| Romanian deadlift | 14.0% | 25 → 44 |

The deepest remaining sample in the first set was **8.91 mm** at 71.3% of the squat. The midpoint tests revealed **11.46 mm** at 38% of the Romanian deadlift. Both involved the left adductor minimus inside the long head of biceps femoris. In the right hip, tensor fasciae latae can still cross rectus femoris. Other muscle pairs outside the tested sets may also intersect.

### Which surfaces improved?

The table uses the 50 poses. Coverage estimates the fraction of a source group's resting area deeper than 4 mm. Each source vertex receives one third of each incident rest triangle's area. It contributes at most once per group per observation. The elbow group includes the upper ends of two-joint muscles. The patella and femur had zero enclosed vertices beyond either threshold in both versions. The denser triangle test below still found crossings in the previous release.

| Directed tests | Over 1 mm | Over 4 mm | Maximum depth (mm) | Rest area over 4 mm |
| --- | ---: | ---: | ---: | ---: |
| Hip tissue → other hip tissue | 20,458 → 3,084 | 4,056 → 189 | 14.61 → 8.91 | 0.4390% → 0.0208% |
| Hip tissue → pelvis or femur | 14,896 → 411 | 2,090 → 27 | 13.71 → 6.72 | 0.1234% → 0.0025% |
| Arm tissue → other arm tissue | 6,373 → 884 | 74 → 23 | 6.05 → 5.36 | 0.0081% → 0.0020% |
| Arm tissue → humerus, radius or ulna | 9,743 → 1,298 | 1,524 → 57 | 11.54 → 7.15 | 0.0964% → 0.0088% |
| Deltoid → humerus | 1,390 → 1,017 | 4 → 0 | 4.52 → 3.76 | 0.0022% → 0.0000% |
| Tibia → femur | 5 → 0 | 0 → 0 | 1.83 → 0.00 | 0.0000% → 0.0000% |
| Femur → tibia | 1 → 0 | 0 → 0 | 1.05 → 0.00 | 0.0000% → 0.0000% |

### Bone crossings, menisci and calf

The [knee audit](../scripts/measure-knee.py) tests both sides at 101 instants per exercise including both loop endpoints. One frame counts once for a bone pair if CGAL detects any triangle intersection. Pseudonormal signed distances supply the depth estimates here. The calf test uses 18 observations from nine selected poses. It includes only vertices within 95 mm vertically of the knee at rest and faces with all three vertices in that band.

| Check | Original → revised |
| --- | ---: |
| Femur / Tibia frames with a crossing out of 2,020 | 326 → 0 |
| Femur / Patella frames with a crossing out of 2,020 | 4 → 0 |
| Tibia / Patella frames with a crossing out of 2,020 | 0 → 0 |
| Meniscus into femur or tibia, peak depth (mm) | 5.444 → 0.963 |
| Gastrocnemius into femur or tibia, peak depth (mm) | 6.243 → 1.802 |
| Intersecting triangle pairs within individual gastrocnemius heads | 1,600 → 139 |

The samples do not cover every instant. The simplified surfaces omit a full cartilage contact model. A small gap can also be an error. A reduction in peak depth can hide increases at other points.

### Surface distortion and attachment drift

On each rest triangle, the [local stretch test](contact-evidence.md#can-a-plausible-volume-hide-a-fold) measures the largest and smallest changes in length across directions. We count a triangle once if either exceeds twice or falls below half its rest length. A separate check counts individual edges of at least 1 mm at rest outside the same range. Both tables below cover the first 50 poses.

| Muscle group | Fraction of rest area outside range | Edges outside range |
| --- | ---: | ---: |
| Hip | 2.751% → 1.462% | 11,593 → 373 |
| Arm | 1.157% → 0.889% | 3,386 → 883 |
| Deltoid | 1.394% → 1.152% | 891 → 531 |

Some local extremes increased. The largest deltoid edge ratio went from 2.42 to 2.43. Signed volume ratios also remain imperfect. The smallest adductor brevis ratio moved from 0.688 to 0.984, while the smallest clavicular deltoid ratio barely changed from 0.792 to 0.793.

The [attachment check](../scripts/measure-attachments.mjs) tracks vertices in the uppermost 2, 5 or 10 mm of each named muscle at rest, relative to the pelvis. Measure Euclidean distance to their rest positions in that frame. The table shows the 95th percentile displacement in millimetres, pooling vertices and poses from both sides. Each column uses a different patch width.

| Muscle | 2 mm patch | 5 mm patch | 10 mm patch |
| --- | ---: | ---: | ---: |
| Rectus femoris muscle | 3.42 → 2.75 | 3.80 → 2.64 | 4.61 → 3.90 |
| Long head of biceps femoris | 0.00 → 0.00 | 0.00 → 0.00 | 0.00 → 0.01 |
| Semitendinosus muscle | 0.07 → 0.04 | 0.35 → 0.48 | 1.25 → 2.07 |
| Adductor magnus | 0.88 → 0.16 | 1.59 → 1.17 | 1.67 → 4.87 |
| Adductor brevis | 0.89 → 1.08 | 1.43 → 3.08 | 1.63 → 3.00 |
| Adductor longus | 1.20 → 2.55 | 1.00 → 2.84 | 1.64 → 3.32 |

Adductor magnus shows less displacement in the smaller patches but more when the patch extends to 10 mm. Adductor longus and brevis move farther at every width. These are approximate attachment regions. A wider patch may include tissue that should be free to move.

### Motion between poses

These continuity measurements describe the timing in [61d5375](https://github.com/sergiopesch/kettlebellform/commit/61d53750beebed6b951b420db66991d0a0b322af). With the [revised timing](movement-lab.md#motion-through-holds-and-reversals), the 120-interval push press peak edge-length change is 9.55 mm. The other rounded entries in the table below were unchanged.

The [motion audit](../scripts/measure-continuity.mjs) tracks 39,726 vertex samples within 80 mm of the shoulders, elbows, hips and knees at rest. Each point is expressed in the moving joint frame with the proximal segment rotation removed. At 120 intervals per cycle, every sampled loop returned to its initial state. The largest frame-to-frame step rose from 12.95 to 13.23 mm. The largest edge-length change rose from 5.27 to 9.53 mm.

The largest sampled change in velocity occurs at the right medial triceps during the push press. The second difference measures how far two consecutive displacement vectors differ. Its peak rose from 2.51 to 5.79 mm across the library. We resampled that lift to check for a jump.

| Intervals per push press | Peak elbow step (mm) | Peak second difference (mm) | Peak edge-length change (mm) |
| --- | ---: | ---: | ---: |
| 120 | 13.23 | 5.79 | 9.53 |
| 240 | 6.62 | 1.57 | 5.16 |
| 480 | 3.31 | 0.41 | 2.59 |

Each doubling roughly halves the step and quarters the second difference, consistent with fast, smooth motion at this location. The right arm still changes shape quickly. The measurements do not establish a realistic rate of tissue deformation or exclude collisions between samples.

### Pixel checks

For each of 17 poses and regions, [rasterize](../scripts/measure-visibility.mjs) the full atlas from −45°, −90° and −135° with orthographic projection at three pixels per millimetre. Count visible pixels of a named right-side bone within a 120 mm radius of the joint, summing the three views. The field of view at 3840 × 2160 spans 1.28 × 0.72 m. Lighting, the kettlebell and interface elements are excluded.

| Lift and cycle fraction | Region | Bone | Visible pixels |
| --- | --- | --- | ---: |
| Strict press 0 | shoulder | Humerus | 70 → 70 |
| Strict press 0.31 | shoulder | Humerus | 425 → 102 |
| Strict press 0.51 | shoulder | Humerus | 503 → 271 |
| Push press 0.34 | shoulder | Humerus | 67 → 67 |
| Push press 0.52 | shoulder | Humerus | 503 → 271 |
| Single-arm row 0.49 | shoulder | Humerus | 92 → 91 |
| Kettlebell swing 0.61 | shoulder | Humerus | 75 → 75 |
| Two-hand curl 0.5 | elbow | Humerus | 3,881 → 5,285 |
| Goblet squat 0.48 | elbow | Humerus | 4,792 → 5,284 |
| Kettlebell swing 0.19 | hip | Femur | 1,918 → 2,993 |
| Deadlift 0 | hip | Femur | 848 → 2,145 |
| Romanian deadlift 0.48 | hip | Femur | 368 → 2,198 |
| Goblet squat 0.48 | hip | Femur | 2,121 → 651 |
| Goblet squat 0 | knee | Femur | 5,414 → 5,463 |
| Goblet squat 0.48 | knee | Femur | 6,544 → 6,050 |
| Split squat 0.5 | knee | Femur | 6,181 → 5,309 |
| Suitcase march 0.75 | knee | Femur | 5,518 → 4,590 |

More bone is visible in some views, particularly at the hip in a Romanian deadlift. A gap between muscles can reveal a landmark. An internal fold can be hidden by another shell. Pixel counts alone cannot verify clearance.

## How to reproduce the checks

Use the [atlas build environment](atlas.md#source-and-rebuild) with Node dependencies, Python 3.12, NumPy and libigl 2.6.3. The checks read the shipped binaries. No Blender rebuild is required.

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
source /tmp/kb-atlas/venv/bin/activate
python -m doctest scripts/measure-contact.py
python scripts/measure-contact.py > /tmp/contact.json
python scripts/measure-contact.py --midpoints > /tmp/midpoints.json
node scripts/measure-knee.mjs | python scripts/measure-knee.py > /tmp/knee.json
node scripts/measure-attachments.mjs > /tmp/attachments.json
node scripts/measure-continuity.mjs --json > /tmp/motion.json
node scripts/measure-continuity.mjs --lift push --steps 480
node scripts/measure-visibility.mjs --out /tmp/visibility
npm test -- atlas shoulderWrap kneeTracking poseCorrectives motionLod athleteRig measure-visibility
```

For the original measurements, run the same revised scripts by absolute path from a clean checkout of `3b9928831c76a98684fc8380eeb1fab703182ac6` with the same dependencies. Give each output a separate path. The Vite loader reads the rig and atlas from the working directory. Use `--lift squat` for a focused contact, motion or visibility check. The [literature review](contact-evidence.md) explains why these samples cannot establish continuous collision avoidance or anatomical accuracy in an individual.
