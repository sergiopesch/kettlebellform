# Testing muscle contact through a lift

Check the way up from a squat and the return from a push press. In [the 3b99288 study][study], the deepest sampled overlap between hip muscles occurred after the bottom of the squat. The deepest overlap between arm muscles appeared between illustrated frames.

The measurements below describe that baseline. The proposed tests follow from the methods and limitations of the 20 papers linked here. Page numbers count from the first page of each linked PDF.

## Four checks to repeat

| Lift, side, fraction of cycle | Source vertex inside target surface | Peak depth |
| --- | --- | ---: |
| Goblet squat, left, 0.790 | Adductor magnus inside long head of biceps femoris | 14.61 mm |
| Goblet squat, left, 0.713 | Rectus femoris inside femur | 13.71 mm |
| Swing, left, 0.610 | Short head of biceps brachii inside humerus | 11.54 mm |
| Push press, right, 0.713 | Lateral head of triceps inside long head | 6.05 mm |

These are directed [mesh samples][audit]. To locate a pair, retain the source name when combining vertices, test each target separately and keep the deepest point with winding number above 0.5. Reversing the triceps test gives **4.26 mm** at the same instant. Test both directions. Compare the same vertex and target in the resting atlas and flag new or deeper intersections separately. Near an attachment, inspect the surface before treating an overlap as an error.

A useful companion to the raw count is the fraction of the source surface affected. Assign each vertex one third of the area of each incident triangle at rest. Sum the weights of vertices exceeding the depth threshold and divide by total source area. This approximates affected area while reducing the influence of densely tessellated patches. It can still miss a triangle crossing with no enclosed vertex.

## Which points should move?

**Anchor a patch and let the muscle slide between attachments.** [Klein Breteler et al., §2.2, pp. 2–3][bret] divided muscles into elements and marked attachment centroids on muscle and bone. [Modenese and Kohout, pp. 4–6, 8][mk] assigned the first and last fibre points to their respective bones. Their intermediate weights could cause artificial adhesion in high hip flexion. Their flexion sweep ended at 60° and used a simplified psoas origin. [Van Arkel et al., Appendix A.1, pp. 6–7][van] routed upper and lower gluteal bundles over different obstacles. These examples support testing separate paths for adjacent bundles. They give no measured trajectory for an adductor during a loaded squat.

**Measure attachment drift in the bone frame.** For a proposed attachment patch, keep its vertex IDs fixed. Transform each posed vertex back by the inverse of its attachment bone’s rigid motion from rest. Report median, 95th percentile and maximum distance to its original position in millimetres. Also compare corrected and uncorrected positions at the same pose to isolate drift introduced by the correction. A nearest point on the bone can slide and conceal tangential drift. [Müller et al., §3.6, p. 5][pbd] describe fixing vertices to a moving object. Reserve hard constraints for verified anchors. Estimated mesh tips deserve a sensitivity check with wider and narrower patches.

**Check both ends of a two-joint muscle.** [Asadi Nikooyan et al., §2.1 and Tables 1–3][dsem] give landmarks, six forearm wrapping cylinders and distinct flexion and pronation axes from one specimen. [SKEL, §4.2, Fig. 9c and p. 8][skel] separates forearm twist from elbow bend and reports artifacts when transferring corrective shapes. Compare poses with similar elbow angles and different shoulder elevations, and similar hip angles with different knee bends. If the same control orientation requires different shapes, include the second joint in the fit for that region. Verify wrist and hand alignment after changing the forearm.

## Can a plausible volume hide a fold?

Yes. The [closed-shell volume constraint, §4.4, Eq. 14][pbd] sums signed contributions. Folds can cancel, and 58 of the 64 fitted meshes in the baseline have nonmanifold edges. [Macklin and Müller, §§3.2.1–3.2.2][neo] separate volume change from distortion in solid elements. The atlas represents surfaces, so use local shape measurements alongside the volume estimate.

For each triangle, flatten its rest edges into an orthonormal tangent frame as columns of a 2 × 2 matrix `Q`. Let `P` contain the corresponding posed edges in 3D. Compute the singular values of `P Q⁻¹`. The larger measures maximum directional stretch, the smaller detects local collapse and their product is the area ratio. Report distributions weighted by rest area, list the worst triangles and count ill-conditioned rest faces separately. A rigid rotation gives two ones. A twofold stretch paired with a halving in the perpendicular direction preserves area. Reflections can also preserve both values. Check folds and triangle intersections separately.

This diagnostic adapts [Strain Based Dynamics, §§3.3–3.7, Eqs. 11 and 15][strain] and [C-IPC, §4.1, pp. 7–8][cipc]. Neither paper supplies a physiological cutoff for human tissue.

## What can happen between controls?

- **During fitting**, compare solutions initialized from the skinned pose and from a nearby fitted pose. [Sorkine and Alexa, §4, p. 6][arap] discuss distinct local minima. [Fang et al., §§4.3 and 5.6][idp] advance boundary targets incrementally and explain why existing intersections can persist. Recheck contacts after smoothing edges, limiting displacement, quantization and runtime interpolation.
- **During playback**, sample the actual pose halfway between evaluated frames and compare each vertex with the midpoint of the endpoint chord. Subdivide around large deviations, contact changes and reversals. Check forward playback against a direct seek to the same time. [Wang et al., §3, Eqs. 1–2][ccd] test vertex–face and edge–edge events under linear motion. [Ferguson et al., p. 7, Eq. 20][rigid] bound curved rigid motion over an entire interval. A midpoint sample supplies no such bound. [Li et al., §4.4][ipc] also check the path of each optimization step because even a lower-energy endpoint can lie beyond an intersection.
- **For a dynamic solver**, [XPBD, Eqs. 5–7 and 18][xpbd] tracks accumulated multipliers and divides compliance by the squared time step. [Small Steps, §4.2][steps] warns that reusing contact candidates can miss changing trajectories. [Benchekroun et al., §11][fast] leave general collision handling open. Iteration counts in an offline surface fit provide no physical stiffness estimate.

## What a rendered image establishes

[OSSO, §5.3][osso] used one-way projected coverage because its DXA masks were incomplete. [Dakri, Arora et al., §3.2, pp. 6–7][bone] distinguish distances to a named bone from distances to the entire skeleton. [HIT, §6, p. 8][hit] could not validate internal tissue decompression from surface observations. Keep projected exposure, named 3D contact and anatomical validation separate. A sharper export improves inspection. It cannot resolve the missing internal measurements.

[study]: https://github.com/sergiopesch/kettlebellform/blob/3b9928831c76a98684fc8380eeb1fab703182ac6/docs/joint-study.md#measurements
[audit]: https://github.com/sergiopesch/kettlebellform/blob/3b9928831c76a98684fc8380eeb1fab703182ac6/scripts/measure-contact.py
[skel]: https://raw.githubusercontent.com/MarilynKeller/marilynkeller.github.io/fd3f97a49268b16d91c52d17623638f0dc001346/papers/2023_SiggraphAsia_SKEL.pdf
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
[bret]: https://raw.githubusercontent.com/jorandevet/OpenSim-DSEM/3acc7fdaf87e299958aacac04a8156aee14fa163/Breteler1999.pdf
[dsem]: https://raw.githubusercontent.com/jorandevet/OpenSim-DSEM/3acc7fdaf87e299958aacac04a8156aee14fa163/Nikooyan2011.pdf
[mk]: https://raw.githubusercontent.com/modenaxe/3d-muscles/6e1eee2e2734be9d58034f80db5b772fd90c4411/docs/Modenese-Kohout-AnnBiomEng-2020.pdf
[van]: https://raw.githubusercontent.com/modenaxe/MuscleForceDirection/c37ee178e04eb34684878997ae1722d3a536d65d/doc/papers/van%20Arkel%20et%20al.%20J%20Orthop%20Res%202013.pdf
