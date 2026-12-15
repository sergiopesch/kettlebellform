# Musculoskeletal atlas

KB FORM uses selected bone and muscle meshes from [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy) to illustrate [ten kettlebell exercises](movement-lab.md). The geometry is simplified and posed on a standard rig. It can help you follow how the thigh and torso move relative to one another. It cannot reveal an individual lifter’s anatomy, muscle activation, tissue loading or injury risk. The atlas is an educational illustration and has no clinical validation.

In **Movement lab**, choose **Dissect**. The lime and blue labels identify two named meshes in the current phase. Tap the magnifier to follow them through the motion. **Isolate pair** removes everything else without moving either structure. Selecting a muscle group or joint close-up keeps the same comparison across all four phases. Joint close-ups follow a moving joint or short segment. Tap **R** or **L** to switch sides while preserving time and magnification. For a detailed view, select either label. The bone icon toggles the surrounding skeleton for an isolated muscle.

In **Swing lab**, choose **Find deepest hinge**, then **Side**. Switch between **Skeleton**, **Muscles** and **Athlete** to compare the same instant. Tap a structure in **Muscles** or **Skeleton** to see its name. Use **Find structure** to locate deeper anatomy, and **Inspect** to follow the selected surface during movement. See [geometry checks and 4K rendering](rendering.md). The **Credits** section below those views lists the original models.

Movement lab adds [four cruciate ligament meshes](cruciates.md) to the 775 structures in the base atlas. [Slice](section-study.md) intersects the posed surfaces. [Search groups](segment-families.md) connect individual structures with anatomical regions while preserving the original names and sides.

## Model credits and license

The [upstream model credits](https://github.com/Z-Anatomy/Models-of-human-anatomy/blob/bed2eb03d00fa3b99a115c00557ac08033b76b85/Readme.md#models) apply to this adaptation.

- **BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan**
  Kousaku Okubo created the [original BodyParts3D model](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html). See the [original license](https://creativecommons.org/licenses/by-sa/2.1/jp/).
- **Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0**
  Gauthier Kervyn adapted the models and designed the atlas. See the [source release license](https://github.com/Z-Anatomy/Models-of-human-anatomy/blob/bb293be456f6d2245191f37752d14ec76894740d/License.txt).

The adapted atlas data in [`src/assets/atlas.bin`](../src/assets/atlas.bin) and [`src/assets/motion.bin`](../src/assets/motion.bin) is distributed under [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/). When sharing the atlas or adaptations, retain both credits and the source and license links, describe any further changes and distribute adapted data under the same license. The [MakeHuman surface model](ATHLETE.md) has separate CC0 provenance.

## What changed in KB FORM

The simplified meshes follow 15 primary joints. The atlas derives 40 additional transforms per side to move the shoulder girdle, hamstrings, kneecap and spanning tissues. Spheres fitted to the articular surfaces of the femoral and humeral heads place the hip and shoulder pivots. A circle fitted to a side view of the femoral condyles places the knee axis. Long bones remain rigid.

During a squat the shin can rotate around its long axis. A second small rotation about the fixed ankle lets the top of the shin glide along the end of the thigh bone. The two menisci have separate paths relative to the tibia. The kneecap travels along a curved path and tilts separately. Intermediate frames guide the distal quadriceps and tissues behind the knee around the condyles. During a press the scapula rotates upward and tilts, and the clavicle pivots near the sternum to follow the acromion. The shoulder centre remains fixed relative to the trunk. The model cannot reproduce independent scapular glide along the ribs.

The deltoid heads follow different paths from the collarbone and shoulder blade to the upper arm. The long hamstrings follow the pelvis near their upper attachments and follow the thigh farther down. Separate guides carry the adductor muscles down the inner thigh and rectus femoris around the front. The two heads of gastrocnemius move around different femoral condyles. Around the hip and elbow, the viewer blends precomputed muscle shapes using the relative orientation of the adjacent segments. The [joint study](joint-study.md) describes the fitting, tests, residual overlaps and limitations. Camera tracking supplies no independent measurements of these [derived transforms](../src/lib/atlasJoints.ts) or tissue shapes.

The model includes the hip and shoulder labra, knee menisci and interpubic disc.

Each digit follows its own chain of joints around a 34 mm handle, with the thumbs opposed to the fingers. The hand retains a closed grip while the wrist and bell change orientation together. A free hand also retains a finger curl. The app cannot measure the lifter’s finger positions or grip pressure.

We added vertices along long edges near the shoulders, forearms and hips to make the surfaces bend more smoothly. Each vertex can blend between two joints. The medial fibres of the gluteus maximus follow the pelvis while the lateral fibres follow the thigh. The vasti and short head of the biceps femoris originate on the femur. Some tissues can overlap in deep flexion or fold during an overhead reach. Ambient occlusion is baked into each surface to show depth. Muscle shading varies across bundles and finer strands. Their directions follow estimated mesh axes, with opposing diagonal directions for the two abdominal oblique layers. A tile mapped to the resting mesh supplies colour and relief at different scales. Tendon shading uses the connective tissue fraction. Bone and cartilage have different grain and tint. The app does not measure fibre directions.

The **Skeleton** layer includes cartilage and discs. The **Muscles** layer includes connective tissue. Part counts refer to named meshes, and several meshes can represent one anatomical structure.

| Layer | Parts | Vertices | Triangles |
| --- | ---: | ---: | ---: |
| Skeleton | 301 | 102,754 | 204,607 |
| Muscles | 474 | 173,615 | 344,046 |

After gzip decompression, a four-byte unsigned little-endian integer gives the byte length of the UTF-8 JSON header. That header contains the model credits, license URL, joint positions and ordered part names and counts. The surface streams encode positions, texture coordinates, skin weights, tissue and focus labels, ambient occlusion and triangle indices.

With `wordLayout` set to `split`, the low bytes of each 16-bit stream come first, followed by the high bytes in the same order. The packed and interleaved formats decode to identical arrays. The build uses [lossless packing](../scripts/pack-atlas.py) before hashing the atlas for playback.

The optional `correctives` header records a byte offset from the end of the header and one group per joint and side. After the surfaces each group stores a sorted list of unsigned little-endian 32-bit muscle vertex indices. When `relativeIndices` is true, each word is the difference from the preceding index, starting at zero. With `adaptive` enabled, the next byte per vertex is an integer precision multiplier from 1 to 8. Signed 8-bit XYZ offsets follow in target-major order. The group supplies the base step in metres, joint names, quaternion control orientations, kernel width, optional bind fade and regularized inverse matrix. These data are part of the adapted atlas under the same license. A rebuild without this step yields the uncorrected surface streams.

## Playback and inspection

The software WebGL path loads an optional, smaller set of triangle indices for movement. Other devices request it if six consecutive eligible playback intervals exceed 42 ms. Stationary views retain full geometry. The movement mesh keeps the same vertices, weights and names across 775 meshes and draws 34,363 triangles with simplified lighting and filtered fibre detail. Pausing, isolating a structure, inspecting a local joint or exporting a 4K image uses full geometry. See [motion and Explode](movement-lab.md#exploded-view-and-motion-checks) for the separation model and checks. Dissect builds a filtered index buffer on demand, sharing the original vertex data for rendering, picking and export. For this atlas the two extra index arrays together reserve 638,652 bytes, sized for the largest named group or any two parts. Duplicating both full index arrays would take 6,583,836 bytes. The software playback path retains the exact selected muscles and colours. An isolated pair uses full geometry for both parts. The 548,653 triangles in the table above include both layers. If the optional index file cannot load, the full mesh remains available. A browser without WebGL 2 can step through four Blender studies per exercise.

After rebuilding the atlas, run `node scripts/build-motion-lod.mjs` to regenerate the playback indices. The script uses the Meshoptimizer simplifier supplied with Three.js. Run `npm test -- motionLod` to check the source hash, part boundaries and coverage.

## Source and rebuild

The [pinned source revision](https://github.com/Z-Anatomy/Models-of-human-anatomy/tree/bed2eb03d00fa3b99a115c00557ac08033b76b85) contains the same `Z-Anatomy.zip` as the original June 2024 release. Its Git blob ID is `f43cabc6f366b2a6058dd2ed4a2b3c7b9b2492cb`. Only the `Z-Anatomy/Startup.blend` member is needed. The app does not bundle the upstream Blender add-on, Unity application or definition text.

The app uses the committed binary directly. To rebuild it on Linux, run the following commands from the project root with Blender 4.3.2 and Python 3.12. The first step verifies both the archive and the extracted Blender file before any processing.

```bash
set -eu
mkdir -p /tmp/kb-atlas
curl --fail --location \
  https://raw.githubusercontent.com/Z-Anatomy/Models-of-human-anatomy/bed2eb03d00fa3b99a115c00557ac08033b76b85/Z-Anatomy.zip \
  --output /tmp/kb-atlas/Z-Anatomy.zip
echo 'e029688545627bd0214b269e1063143abb580aad72b2c2445d6d8a9a0d9da736  /tmp/kb-atlas/Z-Anatomy.zip' | sha256sum --check
unzip -p /tmp/kb-atlas/Z-Anatomy.zip Z-Anatomy/Startup.blend > /tmp/kb-atlas/anatomy.blend
echo '9f08a17ea0115fed80b2a73ecdf0a1bc2ab2f6956f37c593ce23d513ea35afcd  /tmp/kb-atlas/anatomy.blend' | sha256sum --check
```

The [Blender extractor](../scripts/extract-atlas.py) reads the skeletal, joint and muscular collections. It applies parent transforms, changes the up axis from Z to Y, triangulates faces and records the fraction of connective tissue around each vertex. The pinned input yields 1,310 intermediate meshes with 2,895,820 triangles. Keep `raw.npz` local.

The [atlas builder](../scripts/build-atlas.py) filters and simplifies the geometry and packs it for Three.js. The Python build command replaces the existing atlas. The final check compares the result with the reference build on Linux. Different numeric libraries or processors can produce different output bytes.

```bash
blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
  --python scripts/extract-atlas.py -- /tmp/kb-atlas/anatomy.blend /tmp/kb-atlas/raw.npz
python3 -m venv /tmp/kb-atlas/venv
/tmp/kb-atlas/venv/bin/python -m pip install \
  numpy==2.3.5 scipy==1.17.0 fast-simplification==0.2.0 embreex==4.4.0.post1 libigl==2.6.3
OPENBLAS_NUM_THREADS=1 /tmp/kb-atlas/venv/bin/python scripts/build-atlas.py /tmp/kb-atlas/raw.npz src/assets/atlas.bin
echo '3dc709df10634bd603fd3b2a45ae70f5fd58d82d2621ecca394c3575e8a4cc89  src/assets/atlas.bin' | sha256sum --check
/tmp/kb-atlas/venv/bin/python scripts/test_atlas.py
# Fit muscle corrections from the current rig. Node dependencies must be installed.
node scripts/contact-samples.mjs /tmp/kb-atlas/samples.json
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 /tmp/kb-atlas/venv/bin/python scripts/bake-contact.py /tmp/kb-atlas/samples.json src/assets/atlas.bin --jobs 4
python3 scripts/pack-atlas.py src/assets/atlas.bin
node scripts/build-motion-lod.mjs
npm test -- atlas motionLod poseCorrectives kneeTracking shoulderWrap
```
