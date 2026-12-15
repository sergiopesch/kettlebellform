# Rendering the KB FORM anatomy studies

Both [Hip hinge](../src/assets/hinge-chart.webp) and [Full swing](../src/assets/swing-atlas.webp) are 3840 × 2160 Blender Cycles renders. The app ships the finished WebPs, so opening either guide works without WebGL. In the built-in example, **Open in replay** takes you to the corresponding instant in rep 1, clears the comparison and leaves playback paused. This shortcut stays out of personal reviews.

| View | Example sample | Time | Illustrated hip and knee bend | Visible anatomy |
| --- | ---: | ---: | --- | --- |
| Backswing | 20 | 360 ms | 85° and 43° | Full muscle layer |
| Drive | 36 | 648 ms | 28° and 14° | Skeleton |
| Finish | 64 | 1,152 ms | 0° and 0° | Full muscle layer |

Hip hinge shows the backswing twice. The right figure exposes gluteus maximus, semimembranosus, semitendinosus and the long head of biceps femoris on both sides. The short head of biceps femoris crosses only the knee. These are selected structures, not a list of every hip extensor. See the [anatomical references and measurement limits](science.md).

## How the images are generated

1. [Export the example](../scripts/export-study.mjs) from the actual Three.js rig. The exporter evaluates the same joint rotations, vertex weights and handle transform as Swing lab, then writes the deformed meshes to a local intermediate file. It accepts only built-in samples.
2. [Render with Cycles](../scripts/render-study.py). Blender maps the model’s vertical axis to Z, sets up an orthographic camera, four area lights and a ground plane, then traces the scene at the output resolution with denoising and AgX colour management. Material roughness, fibre textures and surface colour are artistic approximations.
3. [Add the annotations](../scripts/label-study.mjs). Blender projects the rig’s joint centres through the same camera used to render each figure. The script places leader lines at these coordinates. Angle labels come from the original side-view inputs rounded to whole degrees. The apparent angle in an oblique view can differ.
4. The interactive [4K PNG export](../src/lib/poseExport.ts) uses Three.js directly. It renders at the final pixel density in tiles and restores the interactive camera and canvas before encoding. Playback uses adaptive resolution. **Inspect** and close-ups in **Dissect** preserve the magnification of the selected structures. Full views fit the visible subjects to the image. Dissect adds a matching two-colour key with anatomical side labels.

## Check the geometry

Run `node scripts/measure-rig.mjs` to measure the largest deviations over both sides of 101 frames in each of the two synthetic reps, on each shipped rig. The [script](../scripts/measure-rig.mjs) compares the original hip and knee angles to the sagittal projection of the solved joint centres. It also measures the full 3D knee angle, ankle displacement and the distance from the assumed grip point in each hand to the bar. The [motion tests](../src/lib/__tests__/rigMotion.ts) check these constraints during development.

| Maximum across both examples | Atlas | Athlete |
| --- | ---: | ---: |
| Side-view hip or knee angle error | < 0.00001° | < 0.00001° |
| Residual 3D knee bend at full extension | < 0.00001° | < 0.00001° |
| Difference between 3D and side-view knee bend | 0.785° | 1.517° |
| Ankle movement or grip point drift | < 0.001 mm | < 0.001 mm |

The 3D knee angle includes the lateral displacement introduced by the stance model. The small side-view residuals reflect mathematical constraints imposed on a known input. They say nothing about camera accuracy, the fit of skin and muscles, or whether this model matches an individual. Assessing tracking accuracy would require an independent reference such as synchronised motion capture. See [measurement limits](science.md).

## Rebuild from the project root

Use the committed [atlas](atlas.md), the project Node dependencies, Python 3.13.5 and Blender's Python package. The sample indices below refer to the first [example cycle](../src/lib/swingExample.ts). The layouts and annotations are composed for these exact frames.

```bash
set -eu
npm ci
out=$(mktemp -d)
python3.13 -m venv "$out/venv"
"$out/venv/bin/python" -m pip install bpy==5.1.2 numpy==2.5.5
npx playwright install chromium

node scripts/export-study.mjs "$out/hinge.kbs" 20
node scripts/export-study.mjs "$out/drive.kbs" 36
node scripts/export-study.mjs "$out/finish.kbs" 64
export OPENBLAS_NUM_THREADS=1
"$out/venv/bin/python" scripts/render-study.py "$out/hinge.kbs" "$out/pair.png" \
  --width 3840 --samples 6 --threads 3
"$out/venv/bin/python" scripts/render-study.py "$out/hinge.kbs" "$out/series.png" \
  --swing "$out/drive.kbs" "$out/finish.kbs" --width 3840 --samples 6 --threads 3
node scripts/label-study.mjs "$out/pair.png" "$out/hinge-chart"
node scripts/label-study.mjs "$out/series.png" "$out/swing-atlas"
cp "$out/hinge-chart.webp" "$out/swing-atlas.webp" src/assets/
npm run build:verify
```

Set `CHROMIUM_PATH` to an existing Chromium executable to use that browser instead of the Playwright download. Keep the JSON files generated alongside the raw PNGs until the labelling step has finished. The labelled outputs are a full-size PNG, a WebP of the same dimensions and a smaller JPEG preview. Rebuild the [offline viewer](ATHLETE.md) to include changed assets.

## Attribution

The rendered atlas images and model data are adaptations of Z-Anatomy by Gauthier Kervyn and BodyParts3D by Kousaku Okubo at the Database Center for Life Science. The adaptations are distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Preserve the [original credits, source links and changes](atlas.md#model-credits-and-license) with redistributed images, including unlabelled renders.
