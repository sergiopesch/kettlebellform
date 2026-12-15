# Knee ligaments

In **Movement lab → Dissect**, choose **Cruciate ligaments**. The femur is hidden so you can look down between the menisci. Follow the lime anterior cruciate ligament (ACL) and blue posterior cruciate ligament (PCL) as the knee bends. Compare the two ends at the tibia. The ACL helps limit forward movement of the tibia relative to the femur. The PCL helps limit backward movement. See [OpenStax, Anatomy and Physiology 2e, section 9.6](https://openstax.org/books/anatomy-and-physiology-2e/pages/9-6-anatomy-of-selected-synovial-joints).

## Source and license

The [data file](../src/data/cruciates.json) adapts four meshes from the joint collection in [Z-Anatomy, revision bed2eb03](https://github.com/Z-Anatomy/Models-of-human-anatomy/tree/bed2eb03d00fa3b99a115c00557ac08033b76b85). The source names are `Anterior cruciate ligament` and `Posterior cruciate ligament` with `.l` and `.r` suffixes. The meshes supplement the [packed atlas](atlas.md).

- **BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan**. Kousaku Okubo created [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html) under [CC BY-SA 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/).
- **Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0**. Gauthier Kervyn adapted the models and designed the atlas. See the [upstream credits](https://github.com/Z-Anatomy/Models-of-human-anatomy/blob/bed2eb03d00fa3b99a115c00557ac08033b76b85/Readme.md#models).

KB FORM distributes the adapted ligament data under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Retain the credits, source and license links, describe further changes and share adapted data under the same license.

## From Blender to the moving knee

The [builder](../scripts/build-cruciates.py) welds duplicate vertices and removes coincident triangle copies. It keeps all 788 unique triangles per ligament. The two sides are exact reflections in the source. The builder verifies that correspondence, including winding, before storing only the left side. Coordinates are relative to the atlas knee pivot. The 0.01 mm quantization step describes storage resolution only.

Each surface has 33 rings of 12 vertices. Following the edges from the tibial end identifies the rings even where the ligament curves back. [The renderer](../src/lib/kneeLigaments.ts) creates the meshes on first use, reflects the right side and reverses its winding. It fixes the end rings to the tibia and femur transforms. The middle rings rotate as units using their position along the resting path. The ACL follows the knee arc. The PCL follows the changing line between attachments.

The original surfaces overlap where they cross and the ACL folds into its tibial end cap. For readability, the renderer separates the middle paths by up to 4.5 mm each in extension and lifts the first interior ACL rings by up to 1.8 mm. The surfaces still extend into the bones around their attachments. These paths illustrate joint motion. They cannot measure tension, predict tissue loading or indicate ligament health from a camera recording.

## Rebuild and checks

Follow [Source and rebuild](atlas.md#source-and-rebuild) through Blender extraction of `raw.npz`. Use that unfiltered intermediate and Python with NumPy. The packed atlas and movement indices remain unchanged.

```sh
python3 scripts/build-cruciates.py /tmp/kb-atlas/raw.npz src/data/cruciates.json
npm test -- kneeLigaments cruciateStudy
```

Tests check attachment positions and cross-section shape on both sides at all 40 teaching poses. They also exercise isolation, picking, clipping and cleanup.

An optional [triangle intersection check](../scripts/check-cruciates.mjs) runs on the posed Three.js geometry from the shipped assets. With project dependencies installed, run it from the repository root.

```sh
python3 -m venv /tmp/kb-cruciates
/tmp/kb-cruciates/bin/python3 -m pip install libigl==2.6.3 numpy==2.3.5
PATH="/tmp/kb-cruciates/bin:$PATH" node scripts/check-cruciates.mjs
```

The check samples 51 instants per exercise and side. The initial run found no self-intersections or intersections between ligaments across 1,020 sampled knees. It excludes surrounding tissues and makes no guarantee about the intervals between samples.
