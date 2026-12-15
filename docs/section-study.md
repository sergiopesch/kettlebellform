# A section through a moving lift

Try [Goblet squat at depth](/?exercise=squat&layer=slice&site=thigh&plane=y&at=0.48) on a running copy. **Slice** opens a model section at the current time. The map and 3D surface come from the same posed anatomy. The map is an illustration of selected meshes. It has no image intensities, skin envelope or inferred organs. Dark gaps can mean the atlas has no surface there.

1. Start in **Axial**. Tap a muscle beside the femur or choose it from the list under the map. Repeated taps cycle through overlapping contours. Drag to move the crosshair. Letter markers describe the subject in the standing reference frame.
2. Try **Sagittal** or **Coronal**. Each plane goes through the same point. The slider changes just the depth along that plane's normal. The signed number is the offset in model millimetres. Tap it to centre the cursor again.
3. Choose **Cut 3D** and remove either side of the plane. Orbit to see the exposed faces. The tissue menu filters the map and its list. The full cut surface stays in the 3D view for context.
4. Use the focus icon beside the selected structure to follow it through a rep. **Inspect** opens an isolated 3D view. Close the inspection to return to the section. On a phone, use **3D** and **Map** to switch views. The model keeps the same orientation, zoom and pan.
5. **Copy exercise link** records the current section, landmark, cursor, selection, camera and exercise phase. **4K** renders the posed view and a freshly drawn square section into a 3840 × 2160 PNG. A square crop can contain a different number of structures than the interactive rectangle. The count and selected label refer to that crop.

## What we took from the three projects

| Source reviewed | Decision in KB FORM |
| --- | --- |
| 3D Slicer [view controls](https://github.com/Slicer/Slicer/blob/68c53a076dd5e7c30555b45ec7a344290510be2c/Docs/user_guide/user_interface.md#L184-L200) and [slice matrices](https://github.com/Slicer/Slicer/blob/68c53a076dd5e7c30555b45ec7a344290510be2c/Libs/MRML/Core/vtkMRMLSliceNode.cxx#L523-L619) | Use a common 3D point for three orthogonal slice orientations. Separate view orientation, position and field of view. Keep a scale bar and edge markers visible. |
| Slicer [segmentation display manager](https://github.com/Slicer/Slicer/blob/68c53a076dd5e7c30555b45ec7a344290510be2c/Modules/Loadable/Segmentations/MRMLDM/vtkMRMLSegmentationsDisplayableManager2D.cxx#L136-L179) and [picking](https://github.com/Slicer/Slicer/blob/68c53a076dd5e7c30555b45ec7a344290510be2c/Modules/Loadable/Segmentations/MRMLDM/vtkMRMLSegmentationsDisplayableManager2D.cxx#L1727-L1765) | Keep outlines and fills separate. Preserve the source structure on every contour. Test the same projected paths that the learner sees. |
| TotalSegmentator [task dictionaries](https://github.com/wasserth/TotalSegmentator/blob/88060518cc3d556fbcf1894d05f1d1e65de52277/totalsegmentator/map_to_binary.py) and [ROI handling](https://github.com/wasserth/TotalSegmentator/blob/88060518cc3d556fbcf1894d05f1d1e65de52277/totalsegmentator/python_api.py) | Associate names with tasks and sides. A region such as the quadriceps can contain several selectable muscles. The [lookup table](segment-families.md) covers 158 class names in ten tasks across 364 meshes. No model weights, patient images, scan inference or tissue statistics are used. |
| Z-Anatomy [Blender project and credits](https://github.com/Z-Anatomy/Models-of-human-anatomy/blob/9a4ec0a5c449c1594404eb8cf37634cb29e43379/Readme.md) | Use the [pinned atlas build](atlas.md#source-and-rebuild) as the common source for skeleton and soft tissue. Add four [cruciate surfaces](cruciates.md) from that extraction with an explicit record of every geometry adjustment and test. |

## Coordinate checks

The atlas faces positive Z. Positive X runs towards the subject's left and positive Y runs up. In Slicer's right, anterior, superior convention, a model point in metres maps to 1000 × (−X, Z, Y) in millimetres. Offsets translate with the moving landmark. The axes remain fixed to the studio. During a hinge, an axial section may cut a thigh obliquely. The plane does not rotate with the femur.

| Plane | Horizontal direction | Top to bottom | Slider increases toward |
| --- | --- | --- | --- |
| Axial | R → L | A → P | Superior |
| Sagittal | A → P | S → I | Left |
| Coronal | R → L | S → I | Anterior |

[Projection and inverse picking](../src/lib/sectionStudy.ts) use one transform. The section depth is limited to ±350 model mm from the chosen landmark on each axis. The model scale and integer cursor steps describe navigation precision. Neither establishes the anatomical accuracy of a measurement.

## Geometry and performance

The [cutter](../src/lib/atlasSection.ts) rejects structures whose posed bounds cannot touch the plane. It caches projected vertices for fixed poses and intersects only candidate triangles. A consistent half-open classification handles vertices on the plane. Fully coplanar triangles contribute no segments. Coordinates rounded to a micrometre join coincident edge crossings within each named mesh. This tolerance is a numerical choice.

A walk between boundary and branch points recovers open chains before the remaining rings. Open chains receive outlines only. Closed rings use an even-odd fill on the [map](../src/lib/paintSection.ts) and nested holes in the [3D cut](../src/lib/slicePlane.ts). The cut keeps the original mesh positions and IDs. Separate meshes can intersect or have open seams. Their projected areas would double-count some regions, so the app does not sum areas, estimate volume or report load.

Only Slice creates the sampler and overlay. Orbit and resize change the projection without resampling tissue. Compact map mode skips the hidden WebGL draw. Playback can simplify the visible 3D surface on a slow device. Section geometry uses the full atlas in both playback and still frames. A still export uses full geometry.

Run the numerical checks with `npm test -- sectionStudy atlasSection slicePlane sectionExport kneeLigaments cruciateStudy segmentFamilies`. The [browser checks](../e2e/sections.spec.ts) also exercise picking, phone rotation, link restoration, 4K output and the return to Dissect.
