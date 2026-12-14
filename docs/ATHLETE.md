# The 3D viewer and athlete

[Movement lab](movement-lab.md) opens with ten interactive lessons and an optional local recorder. Swing lab and live coaching use Three.js to illustrate a swing on a standard body. They share a 15-joint pose solver.

| View | Geometry | What to look for |
| --- | --- | --- |
| Swing lab · **Muscles** | [Z-Anatomy and BodyParts3D atlas](atlas.md) | Named muscles, connective tissue and underlying bones |
| Swing lab · **Skeleton** | The skeletal part of the atlas | Bones, cartilage and discs |
| Swing lab · **Athlete** | [MakeHuman surface mesh](#asset-provenance) | The overall shape of the movement |
| Live · **3D movement detail** | The lightweight MakeHuman mesh alone | **Body**, **Regions**, **Skeleton** and **Trail** toggle the surface, colored guides, joint rig and wrist trace |

The live view loads the athlete on demand and skips the atlas download. Its **Skeleton** switch draws a joint guide. To see the detailed bones from your set, choose **End & review** after a replayable rep and switch to **Skeleton** in Swing lab. Clip results also open Swing lab when replayable samples are available.

## Reading the view

1. Open `/?view=anatomy` on the running app or choose **Swing lab**. The link opens the synthetic examples without asking for a camera. Choose **Find deepest hinge**, then **Side**.
2. Switch between **Muscles**, **Skeleton** and **Athlete** at the same sample. Drag to rotate, choose a camera preset or use **Reset view**. Full screen depends on browser support.
3. **Regions** highlights the **Hinge**, **Core** or **Shoulders** groups. Colors indicate locations, with no information about effort or activation. **Joints** overlays the rig and **Wrist path** toggles the dotted line.
4. Drag across the chart or use its arrow keys to step through samples. **Loop current phase** repeats a continuous section with at least two samples.
5. Choose **Compare with → Rep 2** and **Jump to largest difference**. Both examples reach 85° of hip bend. Rep 1 reaches 43° of knee bend at 360 ms and Rep 2 reaches 56° at 416 ms. The blue outline matches progress within each phase and may interpolate between comparison samples.

![Side view of the two illustrative movements at the bottom of the swing](screenshots/swing-comparison.jpg)

## Finding a structure

Tap a visible muscle or bone to pause and identify it. For a hidden structure, choose **Find structure**. Search by name and side, such as `left hamstring`, `right kneecap` or `shoulder blade`. Press Enter to select the first match or use the arrow keys to browse results. **Browse all** lists atlas entries in batches.

Search opens the corresponding model. A muscle search isolates the result over the skeleton. A bone search highlights it among the other bones. **Isolate** hides neighboring structures, keeping the skeleton for context when studying a muscle. **Show all** restores the layer. Select **Inspect** for a close-up, **Fit** to zoom back out or **×** to clear the selection. You can scrub or play while following a structure.

Where available, the selection panel gives an anatomical action, an observation prompt and an **Anatomy reference** link. The [science guide](science.md) explains why an action cannot be read as an individual’s muscle activity.

## Saving a pose or guide

Pause on a sample, choose the model and camera angle, then select **4K PNG** (accessible name **Download 4K PNG**). The [exporter](../src/lib/poseExport.ts) usually fits all visible geometry, including a comparison and wrist path, inside a 3840 × 2160 frame. **With a structure selected and zoomed in**, including via **Inspect**, it preserves the vertical field of view and adjusts the width to 16:9. Use **Fit** or **Reset view** before export to restore automatic framing.

The browser downloads `kb-form-pose-4k.png` with an opaque background and attribution. Swing lab adds the phase, elapsed rep time, hip and knee bend, and any selected structure’s name and available action. The file excludes the source footage, chart and controls.

An image made from a personal replay still illustrates that person’s movement. Treat it accordingly when sharing. Preserve the attribution and see the [atlas license and credits](atlas.md#model-credits-and-license) when reusing atlas material.

**4K anatomy guide** opens two fixed examples. **Hip hinge** pairs a Blender Cycles render of the muscle layers with selected hip extensors over bone at 0.36 s. **Full swing** shows three Cycles poses from backswing to finish. In example mode, use **Open in replay** to jump to that sample in rep 1. **See detail** enlarges the plate, **Fit guide** restores it and **Save 4K** downloads the selected 3840 × 2160 WebP. These [reference plates](rendering.md) are independent of your replay.

## Offline examples

With dependencies installed, run `npm run build:viewer` from the repository root. Open `dist-viewer/KB-FORM.html` directly in a modern browser. To choose the output location, use `npm run build:viewer -- --out /tmp/KB-FORM.html`. The [viewer build](../scripts/build-viewer.mjs) embeds the examples, models, guide plates, fonts, scripts, styles and license notices. No local server is needed. The viewer runs Movement lab and the example Swing lab and includes no personal replays, camera capture or clip import. External references and credit links require a connection.

The 3D lab needs WebGL 2 and `DecompressionStream("gzip")`. If either is unavailable or model loading fails, the anatomy guides, chart, playback controls and 2D trace remain available. Pose PNG export requires a working 3D view and enough graphics memory.

## Projection and its limits

The live and clip paths average the left and right landmarks for each recorded joint. The renderer corrects for the source aspect ratio and uses the directions of the projected body segments. The [rig solver](../src/lib/athleteRig.ts) builds a pose from the ground up using fixed segment lengths, planted feet and a two-hand grip. It assumes a symmetric swing viewed from the side. Turning the camera changes the viewing angle of that reconstruction. It cannot reveal occluded joints, asymmetry or the lifter's actual proportions. The on-screen wrist trail belongs to the posed model. Check the original clip and its video overlay for image-space evidence.

Open **How angles are measured** to compare the readings at one sample.

| Reading | Calculation |
| --- | --- |
| 2D arc | Turn from straight alignment in the side view, using shoulder–hip–knee or hip–knee–ankle midpoints. Straight is 0°. The diagram is withheld if a segment collapses in projection. |
| Personal replay chart | The analyzer averages each joint’s estimated left and right 3D angles, subtracts that average from the upright reference and floors the result at 0°. |
| Example chart | Simulated angles from the side-view motion curves. The values are inputs to the model. |

Perspective and the choice of baseline can make the readings differ. The shoulder-to-hip line can also change with back position. The rendered pose never feeds back into coaching. Only the examples include a procedural bell. **Show in video** seeks to the selected clip sample, subject to decoder precision.

## Asset provenance

The athlete's source geometry, morphs, skeleton and weights are [MakeHuman data](https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data) released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The source headers credit Data Collection AB, Joel Palmius and Jonas Hauquier, with original morph work by Manuel Bastioni. The build uses only the seven data files listed in [the converter](../scripts/build-athlete.py). No MakeHuman program code is embedded in the web application. The [musculoskeletal atlas](atlas.md) has separate attribution, licensing and Blender rebuild instructions.

The committed [athlete.glb](../src/assets/athlete.glb) has 13,380 vertices and 26,756 triangles. Its SHA-256 digest is `a053086e282eb85b37c1410ecc5e1d074e85f424871a4c3d0e38a7e67b113f9e`. The converter blends the adult body targets, normalizes height to 1.81 m, poses the fingers, computes normals, merges auxiliary bone influences and writes a single glTF skin. The app adds fabric details and region colors in the [Three.js material](../src/lib/athleteScene.ts).

### Optional athlete rebuild

Normal development and deployment use the committed asset. The following commands rebuild it from the project root. The converter was tested with NumPy 2.3.5 and SciPy 1.17.0. It verifies each source against a pinned SHA-256 digest before processing. If an upstream file changes, check its provenance and license before updating a digest.

```bash
python3 -m venv /tmp/kb-athlete-tools
/tmp/kb-athlete-tools/bin/python -m pip install numpy==2.3.5 scipy==1.17.0
/tmp/kb-athlete-tools/bin/python - <<'PY'
from pathlib import Path
from runpy import run_path
from urllib.request import urlretrieve

root = "https://raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data/"
folder = Path("/tmp/kb-athlete-source")
folder.mkdir(exist_ok=True)
for source in run_path("scripts/build-athlete.py")["SOURCES"]:
    urlretrieve(root + source, folder / Path(source).name)
PY
/tmp/kb-athlete-tools/bin/python scripts/build-athlete.py /tmp/kb-athlete-source
npm run test -- src/lib/__tests__/athleteRig.test.ts
npm run build:verify
```

The rig regression suite parses the actual GLB and checks limb endpoints, foot contacts, mirrored views, degenerate joint inputs and phase comparisons. Browser tests exercise rotation, layers, zoom, phase looping and the 2D fallback. A production check compares the emitted asset to the source file and caps it at 750 KiB.
