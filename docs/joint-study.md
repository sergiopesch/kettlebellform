# Joint motion and tissue contact in KB FORM

The strongest visual change is at the top of a press. The original shoulder folded inward where the upper arm turned away from the shoulder blade. The revised deltoid curves around the upper arm. A few points still pass inside the humerus. This study compares the geometry to the [previous release](https://github.com/sergiopesch/kettlebellform/tree/ec79742157f35ee4ed098cdefe0ed72c855cc754) using the same anatomy, lessons, sample times and units.

## What changed

| Area | Problem | Approach |
| --- | --- | --- |
| Shoulder | Linear blending between nearly opposing rotations collapsed tissue. The back of the arm stretched sharply. | [Separate paths](../src/lib/shoulderWrap.ts) for the three deltoid heads, cuff, long triceps and broad sheets. Two intermediate rotations per path, moving centres for broad sheets and a continuous angular branch through overhead reach. A medial offset of up to 8 mm guides the long triceps head past the lateral head as the elbow moves inward. |
| Hip | Thigh muscles collapsed near the pelvis while the long hamstrings gained volume. | Fit shape corrections for 16 tissues per side, including the adductor magnus as a moving contact partner. Preserve the rigid pelvis and thigh transforms. |
| Elbow | The forearm clipped the upper arm at the curl and rack. A fit to bent arms also distorted a relaxed arm. | Fit 16 tissues per side against the humerus, radius, ulna and nearby tissues. Include the relaxed left arm in a march and the near-straight swing in the calibration. |
| Knee | The tibia crossed into the femur as the knees tracked outward. The kneecap pulled away from the insertion below it. | [Rotate about the shin axis](../src/lib/kneeTracking.ts) while preserving ankle and knee positions. Fit separate curves for patellar translation and tilt. Route tissues over and behind the condyles. |
| Camera replay | Independent bounds on individual segment directions allowed a knee or elbow to fold backwards in a noisy frame. | [Project the two segment pitches](../src/lib/athleteRig.ts) together, sharing the excess equally. Carry the forearm with the upper arm during a shoulder adjustment. Only the display pose changes. |

The shoulder calibration considers [biplane X-ray and bone-pin observations](biomechanics-literature.md#overhead-reach). The observed change in scapular upward rotation between 30° and 120° of arm elevation varied by over 16° among the 20 biplane traces. The rig uses a fixed shoulder centre and cannot reproduce independent scapular translation. The [knee model](biomechanics-literature.md#knee-flexion-and-the-kneecap) borrows the idea of separating patellar travel and tilt from OpenSim. The offsets and timing are fitted to these meshes. None of the data measures an individual user under load.

The swing replay uses 0–140° of projected knee and elbow bend, approximately −20–140° at the hip and −60–180° of forward upper arm travel relative to the trunk. These are rendering guardrails chosen to prevent reversals and complete folds. They have no role in scoring, prescribing exercise range or editing the video. The [rig tests](../src/lib/__tests__/athleteRig.test.ts) cover bad inputs. A comparison at 0.001 intervals over all ten lessons plus the two bundled example swings produced identical primary pose transforms on both models before and after these guards.

## How the shape fit works

1. [Export the Three.js skeleton](../scripts/contact-samples.mjs) before applying muscle corrections. Work in millimetres. The same animation can be replayed, reversed or scrubbed with no simulation history.
2. [Fit each region offline](../scripts/bake-contact.py). Start from linear blend skinning. Alternate proper local rotations obtained by singular value decomposition with a sparse global fit of the rotated rest edges. Use positive, bounded inverse edge lengths and increase fidelity near estimated longitudinal tips. This adapts the [as-rigid-as-possible method](deformation-literature.md#preserving-shape-around-an-obstacle). The tips are geometric approximations to attachments.
3. Nudge each named shell toward its original signed volume using the volume gradient, limiting a step to 2 mm. Estimate contact from the nearest triangle, retaining inward hits supported by a winding number over 0.5. Share the displacement with the opposite triangle according to its barycentric coordinates when both tissues can move. Protect shallow pre-existing bone contact up to 0.75 mm. The thresholds are numerical tolerances.
4. Alternate nine local/global fits with volume and contact updates, then four contact passes. Taper the displacement outside the affected region. Relax overlong edges for up to 16 passes to reduce spikes when nearest points land on opposite sides of a bone. This last step can reintroduce some contact.
5. Transform offsets back into bind space. Cap their length at 50 mm and quantize each coordinate in 0.4 mm steps. Pack only nonzero vertex rows. The four fields contain offsets for 17,724 of the 173,615 muscle vertices. The [atlas description](atlas.md) gives the format, build instructions, attribution and license.
6. [At playback](../src/lib/poseCorrectives.ts), evaluate a Gaussian kernel on the relative orientation of the two segments. For unit quaternions `q` and `c` the kernel is `exp(((q · c)² − 1) / 0.075)`. Squaring the dot product gives the same result for both quaternion signs. Subtract the product of their kernels against identity to preserve the bind pose. Solve the regularized system offline with diagonal term 0.005. There are 11 controls per hip and 7 left and 10 right elbow controls. The right arm has additional controls for unilateral lifts.
7. Apply the sparse field to the original positions plus any exploded-view translation. Refresh affected surface normals. The unlit comparison pose owns its own position buffer. Picking, dissection, playback and Blender export all read the corrected positions.

The fit is a surface approximation. It supplies no measured fibres, force, pressure, material law, or continuous collision guarantee. In the 64 fitted bind meshes, 104,337 distinct edges have two incident triangles, 426 have four and 14 have six. The two directions balance at each edge, but 58 of the meshes contain a nonmanifold edge. A signed volume ratio helps detect collapse. Folded or overlapping sheets can cancel in this sum.

## Measurements

The independent [contact audit](../scripts/measure-contact.py) samples the full-resolution posed triangle meshes returned by Three.js. Each lift contributes its four illustrated poses and a fifth sample at 71.3% of the cycle, a time omitted from the fit. A pose at a new time can still have a familiar joint orientation. Both sides are tested separately. All 100 side-and-pose observations describe a single template.

Each number counts directed vertex-to-surface tests with a winding number above 0.5 and a nearest-triangle distance beyond the stated threshold. A vertex can count against multiple targets. The audit uses 24 tissues around each hip, 22 around each elbow, the three deltoid heads, and the named bones. Groups around the elbow include the proximal portions of two-joint muscles. Repeated poses count repeatedly. More densely sampled surfaces contribute more points. Existing attachment intersections count too. The totals cannot be interpreted as distinct injuries, collision volumes or percentages of anatomy that are correct.

The columns compare the earlier and revised releases. The last column reports the deepest sampled point, in millimetres.

| Directed tests | Over 1 mm | Over 4 mm | Maximum depth (mm) |
| --- | ---: | ---: | ---: |
| Hip tissues against one another | 44,777 → 20,458 | 16,389 → 4,056 | 21.75 → 14.61 |
| Hip tissues against pelvis and femur | 26,103 → 14,896 | 6,526 → 2,090 | 17.03 → 13.71 |
| Arm and forearm tissues against one another | 12,759 → 6,373 | 334 → 74 | 6.03 → 6.05 |
| Arm and forearm tissues against humerus, radius and ulna | 23,096 → 9,743 | 5,432 → 1,524 | 14.07 → 11.54 |
| Deltoid against humerus | 3,784 → 1,390 | 1,501 → 4 | 16.47 → 4.52 |
| Tibia against femur | 97 → 5 | 0 → 0 | 3.60 → 1.83 |
| Femur against tibia | 37 → 1 | 2 → 0 | 4.13 → 1.05 |
| Patella against femur | 0 → 0 | 0 → 0 | 0.13 → 0.00 |
| Femur against patella | 0 → 0 | 0 → 0 | 0.00 → 0.00 |

| Lift | Over 1 mm | Over 4 mm |
| --- | ---: | ---: |
| Swing | 10,280 → 4,695 | 2,663 → 792 |
| Goblet squat | 15,446 → 7,009 | 4,882 → 1,254 |
| Deadlift | 12,817 → 6,661 | 4,411 → 1,355 |
| Row | 14,338 → 7,043 | 5,064 → 1,169 |
| Strict press | 8,094 → 3,795 | 1,415 → 182 |
| Split squat | 13,623 → 6,031 | 3,573 → 973 |
| Romanian deadlift | 12,511 → 6,441 | 4,308 → 1,186 |
| Curl | 6,757 → 3,344 | 567 → 245 |
| Push press | 8,579 → 3,693 | 1,679 → 200 |
| March | 8,208 → 4,154 | 1,622 → 392 |
| **All 50 poses** | 110,653 → 52,866 | 30,184 → 7,748 |
| Subset at the 10 additional times | 22,229 → 11,648 | 5,981 → 1,685 |

**Counting all tested pairs together, both counts fell in every matched side-and-pose observation.** There are still local regressions. Peak depth between the arm tissues rose from 6.03 to 6.05 mm, even though their count over 4 mm fell from 334 to 74. The deepest muscle-to-muscle sample was 14.61 mm at the left hip on the way up from a squat, between adductor magnus and the long head of biceps femoris. Some calf and meniscus overlaps remain outside this audit.

### Shape checks

Across 7,137,200 edge samples of at least 1 mm at rest, the count below half of rest length changed from 30,158 to 9,008 and the count above double changed from 12,137 to 6,862. The maximum stretch ratio increased for some individual edges. These checks measure triangulation distortion and cannot establish tissue strain.

- Adductor brevis at the bottom of the squat on the right retained 30.8% of bind signed volume before and 82.4% after.
- Tensor fasciae latae at the bottom of the squat on the right retained 29.2% of bind signed volume before and 82.3% after.
- The separate [knee test](../src/lib/__tests__/kneeTracking.test.ts) samples the first 48% of the squat at 2% intervals. The deepest sampled proximal tibia vertex inside the femur changed from 3.56 to 0.60 mm on the right and from 3.18 to 0.90 mm on the left. These peak values can occur at different frames.

### Pixel checks

The [orthographic visibility test](../scripts/measure-visibility.mjs) examines 17 joint and pose combinations from −45°, −90° and −135°. It rasterizes a 720 × 720 centre crop of a 3840 × 2160 projection at 3 pixels/mm, filtering to a 120 mm radius around the joint. This is a triangle depth test, independent of lighting, playback mesh simplification and the kettlebell. The following are sums of the visible right-side bone pixels across the three angles.

| View | Target | Original | Revised |
| --- | --- | ---: | ---: |
| press 0 · shoulder | Humerus | 70 | 70 |
| press 0.31 · shoulder | Humerus | 1,273 | 425 |
| press 0.51 · shoulder | Humerus | 4,053 | 503 |
| push 0.34 · shoulder | Humerus | 132 | 67 |
| push 0.52 · shoulder | Humerus | 4,053 | 503 |
| row 0.49 · shoulder | Humerus | 92 | 92 |
| swing 0.61 · shoulder | Humerus | 2,234 | 75 |
| curl 0.5 · elbow | Humerus | 4,001 | 3,881 |
| squat 0.48 · elbow | Humerus | 4,549 | 4,792 |
| swing 0.19 · hip | Femur | 2,616 | 1,918 |
| deadlift 0 · hip | Femur | 352 | 848 |
| rdl 0.48 · hip | Femur | 966 | 368 |
| squat 0.48 · hip | Femur | 1,727 | 2,121 |
| squat 0 · knee | Femur | 5,370 | 5,414 |
| squat 0.48 · knee | Femur | 10,232 | 6,544 |
| split 0.5 · knee | Femur | 8,473 | 6,181 |
| march 0.75 · knee | Femur | 6,296 | 5,518 |

Some views show more exposed bone. A landmark visible through a gap between two muscles is different from a point embedded inside a bone. A clean silhouette can also hide an internal fold. Pixel counts cannot certify geometric clearance.

## How to reproduce the checks

Use the dependencies and environment in [the atlas build](atlas.md#source-and-rebuild). Ordinary builds use the committed binaries.

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
/tmp/kb-atlas/venv/bin/python -m doctest scripts/measure-contact.py
/tmp/kb-atlas/venv/bin/python scripts/measure-contact.py > /tmp/contact.json
node scripts/measure-visibility.mjs --out /tmp/visibility
npm test -- atlas shoulderWrap kneeTracking poseCorrectives motionLod athleteRig measure-visibility
```

For the original measurements, use a clean checkout of `ec79742` with the same Node dependencies as the working directory and call these same measurement scripts by absolute path. The Vite study loader reads the rig and binary from the working directory. To inspect one exercise add `--lift squat` to either measurement command. The JSON includes the bind reference and per-pose counts, maxima, edge statistics and signed volume ratios. The [graphics review](deformation-literature.md) explains the differences between sampled penetration, edge crossings and continuous collision detection.
