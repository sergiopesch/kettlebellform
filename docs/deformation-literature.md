# Anatomy at extreme joint angles

The most useful order of work is to check the joint path, preserve muscle attachments, correct deformation locally, then measure residual overlap. A camera projection can be exact even when the geometry behind it is impossible.

## Why a muscle can collapse

The [libigl tutorial][igl] explains a failure of linear blend skinning. Two rotations averaged as matrices can lose scale. For a point with fixed weights `w` and `1−w` and relative bone rotation `θ`, the squared scale perpendicular to the relative rotation axis is

```text
s² = 1 − 4w(1−w) sin²(θ/2)
```

This follows by taking the squared length of the weighted sum of two unit vectors separated by θ. At a 50/50 blend and 140° separation, only 34% of that transverse length remains. The angle here is between **transforms**, which may differ from the exercise’s displayed bend. Spatial variation of weights and translations also affects triangles. This calculation diagnoses a risk and cannot measure tissue compression.

- [Bounded biharmonic weights][bbw] can distribute influence smoothly between known attachment regions. Check nonnegativity and normalize after pruning. The linked implementation solves bounded fields independently.
- [Dual quaternion skinning][dqs] blends rigid transforms and addresses this particular shrinkage. It still allows one muscle to pass through another. Consistent quaternion signs matter when twisting through extreme poses.
- [Keller et al., SKEL][skel], sections 4.2 and 5, model scapular sliding on a thoracic ellipsoid and separate forearm rotation from elbow flexion. Equation 5 adds pose-dependent corrections before skinning, as illustrated in the [SMPL-X implementation][smpl]. The authors specifically report artifacts at extreme poses when transferring correctives between rigs. Any correction needs a test on its destination anatomy.

## Preserving shape around an obstacle

An offline solve suits repeatable exercise examples. Keep the bones rigid, anchor the two ends of each spanning muscle, and let the belly slide around the bone. Store residuals relative to a moving anatomical frame so that an unrelated whole-body rotation carries the correction with it. Check intermediate poses after compression and interpolation.

| Question | Evidence and design implication |
| --- | --- |
| How can the surface keep its detail? | [Sorkine and Alexa, 2007][arap], section 3, alternate fitting local rotations and solving for positions that best reproduce the rotated edges. This as-rigid-as-possible objective can resist local collapse. It needs separate constraints for contact and attachments. |
| How can a correction avoid flattening tissue? | [Müller et al., 2006][pbd], section 4.4, give a closed-mesh volume constraint and its gradient. For consistent face winding, sum the signed tetrahedron volumes `a · (b × c) / 6` over faces. Apply a soft penalty only to suitable closed components. Open boundaries and self-intersections undermine the interpretation. Opposing local errors can cancel even in a plausible total volume. |
| Is the result mechanically realistic? | [Strain Based Dynamics][strain] distinguishes directional stretching and shear. [Macklin and Müller, 2021][neo] separate distortion from volume preservation on tetrahedral elements. Surface regularization alone supplies no material properties, activation, force or stress measurements. |
| Would a live physics solver fix overlap? | [XPBD][xpbd] introduces compliance and [Small Steps][steps] studies shorter substeps. [Benchekroun et al., 2023][fast] reduce the cost of secondary motion but explicitly leave general collision handling open. A history-dependent solver would also need reproducible state when scrubbing backwards or jumping to a phase. |

## What constitutes evidence of contact?

1. **Inspect the input first.** Distinguish shared insertions and intentional contact from pre-existing mesh intersections and newly introduced penetrations. [Incremental Potential Contact][ipc] uses barriers and continuous checks starting from strictly separated geometry. The [Injective Deformation Processing paper][idp] explicitly limits its guarantee to suitable initial geometry. These methods cannot certify an atlas simply by penalizing overlap at a few poses.
2. **Test the surfaces and the motion.** A vertex sample can miss crossing triangles. [Wang et al., 2021][ccd], section 3, consider vertex–face and edge–edge events along linear trajectories. A rotating bone follows an arc. [Ferguson et al., 2021][rigid] bound curved rigid trajectories before linear queries. Blended muscles require bounds on their own deformation. Subframe sampling can expose faults between keyframes, but a clean sample sweep cannot certify uninterrupted clearance.
3. **Check for traded errors.** Report the tested pairs, times, penetration depths, attachment drift, local area and edge distortion, and volume change where valid. Include the lift and return, both sides, poses between fitted samples and angles near reversal. Check tissue against neighbouring structures after pushing it out of one obstacle. [Codimensional IPC][cipc] explains why any shell thickness needs an explicit geometric definition. A universal clearance would separate anatomical contacts that should remain adjacent.

## Pixel precision and human anatomy

Compare contour and landmark displacement using the same pose, orthographic camera, viewport and export framing. For example, at a vertical span of two metres, one of 2,160 pixel rows spans 0.93 mm in the view plane. At sixfold magnification it spans 0.15 mm. Neither figure bounds depth error. Check from more than one direction and separate projection error from occlusion, shading and antialiasing.

Two-dimensional agreement has limits. [OSSO][osso] evaluated projected silhouettes against DXA images in lying poses. [HIT][hit] used MRI to model tissue classes and identified limits on validating internal deformation. [Dakri, Arora et al., 2024][bone], section 3.2, compared inferred long bones with MRI-derived data from 36 held-out subjects. In a separate four-person pilot in a new supine pose, all methods placed shoulders too low. The pilot illustrates pose dependence. It gives no accuracy estimate for a kettlebell exercise.

## Source scope

The paper links point to the full manuscripts consulted, hosted by authors, research projects or a university graphics course. For skinning weights, dual quaternions and SMPL-X, the sources reviewed were the linked technical documentation and code. The proposed checks are engineering recommendations. See the [atlas description](atlas.md) and [measurement limits](science.md) for the scope of the model.

[igl]: https://github.com/libigl/libigl.github.io/blob/b28ee67423bd1a31420c2f1eda4ca87d2ef93881/docs/tutorial.md#bounded-biharmonic-weights
[bbw]: https://github.com/libigl/libigl/blob/fef4d6da6a192c91eed6b269c3e9c420c495907a/include/igl/bbw.cpp
[dqs]: https://github.com/libigl/libigl/blob/fef4d6da6a192c91eed6b269c3e9c420c495907a/include/igl/dqs.cpp
[skel]: https://raw.githubusercontent.com/MarilynKeller/marilynkeller.github.io/fd3f97a49268b16d91c52d17623638f0dc001346/papers/2023_SiggraphAsia_SKEL.pdf
[smpl]: https://github.com/vchoutas/smplx/blob/1265df7ba545e8b00f72e7c557c766e15c71632f/smplx/lbs.py#L205-L249
[arap]: https://raw.githubusercontent.com/alecjacobson/geometry-processing-deformation/d7eb5d136d8a400782506df47b1ef10b26ae644f/papers/arap_web.pdf
[pbd]: https://raw.githubusercontent.com/matthias-research/pages/bfc4b63667c7e3ef683a7d6491c26f13c7e0d831/publications/posBasedDyn.pdf
[strain]: https://raw.githubusercontent.com/matthias-research/pages/bfc4b63667c7e3ef683a7d6491c26f13c7e0d831/publications/strainBasedDynamics.pdf
[neo]: https://raw.githubusercontent.com/matthias-research/pages/bfc4b63667c7e3ef683a7d6491c26f13c7e0d831/publications/neohookean.pdf
[xpbd]: https://raw.githubusercontent.com/matthias-research/pages/bfc4b63667c7e3ef683a7d6491c26f13c7e0d831/publications/XPBD.pdf
[steps]: https://raw.githubusercontent.com/matthias-research/pages/bfc4b63667c7e3ef683a7d6491c26f13c7e0d831/publications/smallsteps.pdf
[fast]: https://raw.githubusercontent.com/otmanon/fast_complementary_dynamics_site/2e36a118331dd0468392eaea7795ed72e03bf18f/Fast_Complementary_Dynamics_Low_res.pdf
[ipc]: https://raw.githubusercontent.com/ipc-sim/ipc-sim.github.io/9886fba76793215b86d62297f5d1f54ae527fa1c/file/IPC-paper-350ppi.pdf
[idp]: https://raw.githubusercontent.com/ipc-sim/ipc-sim.github.io/9886fba76793215b86d62297f5d1f54ae527fa1c/IDP/file/paper_small.pdf
[ccd]: https://raw.githubusercontent.com/Continuous-Collision-Detection/Continuous-Collision-Detection.github.io/5ee3ab70c6a9f87029d66e8c50075044ddd1648a/docs/tight_inclusion/CCD-benchmark-paper-350ppi.pdf
[rigid]: https://raw.githubusercontent.com/ipc-sim/ipc-sim.github.io/9886fba76793215b86d62297f5d1f54ae527fa1c/rigid-ipc/assets/rigid_ipc_paper_350ppi.pdf
[cipc]: https://raw.githubusercontent.com/ipc-sim/ipc-sim.github.io/9886fba76793215b86d62297f5d1f54ae527fa1c/C-IPC/file/paper_small.pdf
[osso]: https://raw.githubusercontent.com/MarilynKeller/marilynkeller.github.io/fd3f97a49268b16d91c52d17623638f0dc001346/papers/2022_CVPR_OSSO_paper.pdf
[hit]: https://raw.githubusercontent.com/MarilynKeller/marilynkeller.github.io/fd3f97a49268b16d91c52d17623638f0dc001346/papers/2024_CVPR_HIT_paper.pdf
[bone]: https://raw.githubusercontent.com/MarilynKeller/marilynkeller.github.io/fd3f97a49268b16d91c52d17623638f0dc001346/papers/2024_MICCAI_3D_bones/MICCAI_2024___On_3D_Bone_locations_main.pdf
