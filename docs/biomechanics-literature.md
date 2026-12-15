# Joint motion and overlap in the anatomy lab

This review gives reference motions and geometry checks for the educational atlas. The numbers below describe particular experiments and models. They cannot establish safe ranges for an individual, validate a loaded kettlebell lift, or set thresholds for camera coaching.

## Overhead reach

**Check shoulder blade motion against the rib cage as well as arm elevation.** The [SPARTACUS metadata](https://github.com/Spartacus-shoulder-kinematics-dataset/shoulder-kinematics/blob/ec0677cf0b8b7522dd64e44f6e20a0127e412544/spartacus/dataset/dataset_of_datasets.csv) and [joint definitions](https://github.com/Spartacus-shoulder-kinematics-dataset/shoulder-kinematics/blob/ec0677cf0b8b7522dd64e44f6e20a0127e412544/spartacus/dataset/dataset_clean_of_joint_data.csv) distinguish scapulothoracic (ST) and sternoclavicular (SC) rotations. In the [Ludewig series](https://github.com/Spartacus-shoulder-kinematics-dataset/shoulder-kinematics/tree/ec0677cf0b8b7522dd64e44f6e20a0127e412544/spartacus/data/%2311_Ludewig_et_al) (12 shoulders, standing, bone pins), subtracting the mean at 30° of arm elevation relative to the thorax from the mean at 120° gives the following changes.

| Elevation plane | ST medial rotation | ST tilt | SC elevation |
| --- | ---: | ---: | ---: |
| Scapular | −28.0° | +13.9° | −5.4° |
| Sagittal | −28.2° | +15.8° | −4.4° |
| Frontal | −30.8° | +14.0° | −5.2° |

These are signed changes in the source YX′Z″ Euler angles. Decreasing medial rotation corresponds to upward rotation. The CSV prefixes are `ST_medRotation`, `ST_tilt` and `SC_elevation`, each followed by `_elevation` and the plane name.

Individual motion varies. In the [Henninger series, 6a](https://github.com/Spartacus-shoulder-kinematics-dataset/shoulder-kinematics/tree/ec0677cf0b8b7522dd64e44f6e20a0127e412544/spartacus/data/%236_Henninger_et_al/6a_PA) (20 shoulders, seated, biplane X-ray), the median upward change over the same interval in the scapular plane was **30.8°**, with an interquartile range of **28.6–32.7°** and a full range of **23.6–40.0°**. For each `ST_medRotation_elevationScapular_1.csv` through `_20.csv`, linearly interpolate at each target on its first ascending crossing in file order. Subtract the 120° value from the 30° value and take linear sample quantiles across the 20 differences.

Both summaries are calculations for this review from the deposited data. The series use different scapular landmarks. Compare changes within each frame and avoid extrapolating a fixed ratio to lockout.

For a right scapula comparison with series 6a, mark the inferior angle (AI), root of the scapular spine (TS) and acromial angle (AA) on the mesh. Build three unit axes from the metadata, normalizing each result.

```text
z = AA − TS
x = (TS − AI) × (AA − AI)
y = z × x
```

Express this frame relative to the thorax at each pose, then extract YX′Z″ angles before subtracting. Series 11 uses the acromioclavicular landmark in place of AA. Shifting the lateral landmark changes the angles even for identical motion. Reading a single component of an axis-angle vector would bypass this coordinate conversion.

[OpenSim’s scapulothoracic joint](https://github.com/opensim-org/opensim-core/blob/7e60ab548bd77562a78d1fdac1447a7bec64c17f/OpenSim/Simulation/SimbodyEngine/ScapulothoracicJoint.h#L34-L54) allows the scapula to travel on an ellipsoid, rotate upward and wing. [Klein Breteler et al. (1999), §2.5 and Table 4](https://github.com/jorandevet/OpenSim-DSEM/blob/3acc7fdaf87e299958aacac04a8156aee14fa163/Breteler1999.pdf) fitted separate surfaces for the humeral head, tubercles, shaft and thorax. [Asadi Nikooyan et al. (2011), §2](https://github.com/jorandevet/OpenSim-DSEM/blob/3acc7fdaf87e299958aacac04a8156aee14fa163/Nikooyan2011.pdf) explain why differences in clavicle length and scapular geometry require fitting measured positions to the model. In an atlas, check that the clavicle stays connected and the humeral head tracks the moving socket throughout elevation.

## Knee flexion and the kneecap

Use articular landmarks to establish the local frame. The [GIBOC algorithm supplement](https://github.com/modenaxe/msk-STAPLE/blob/eec7db1c1a54363b23b344956f972d8c4ede198f/docs/GIBOC_algorithms_explained.pdf) illustrates how to use the posterior femoral condyles and the patellar ridge. The [Rajagopal 2016 model](https://github.com/opensim-org/opensim-models/blob/d9b05d470b1a481c222372c85b75772faf8f7792/Models/Rajagopal/Rajagopal2016.osim#L3375-L3616) [couples](https://github.com/opensim-org/opensim-models/blob/d9b05d470b1a481c222372c85b75772faf8f7792/Models/Rajagopal/Rajagopal2016.osim#L5239-L5254) the patella spline input to knee flexion one-to-one. Actual patella rotation and translation follow different curves.

| Knee flexion | 0° | 30° | 60° | 90° | 120° |
| --- | ---: | ---: | ---: | ---: | ---: |
| Patella rotation 1 (°) | +0.1 | −14.5 | −42.8 | −72.4 | −102.3 |
| Translation 1 (mm) | 52.4 | 37.1 | 13.6 | −8.8 | −22.7 |
| Translation 2 (mm) | −10.8 | −32.2 | −40.8 | −34.9 | −18.7 |

These are selected right patellofemoral spline knots converted from radians and metres. Translations locate the model frame origin relative to its femoral offset frame. Fit the trajectory to the atlas groove and check clearance through the turn near 60°. The model supplies no knots beyond 120°.

A data quality check excluded the [OpenSim-JAM dynamic MRI transforms](https://github.com/opensim-jam-org/jam-resources/tree/73306a0f8dce2e31fea2095a27dd449bcd14d9b7/models/knee_healthy/experimental_data/dynamic_mri) from calibration. The elastic, inertia and passive body transformation files declare 48 rows and contain 60. In the elastic file, rows 13 and 14 (one-based) differ by about 42° in patella orientation relative to the femur. This comes from the rotation block of `inverse(femur) × patella` at each sample and the angle of their relative rotation. Frame conventions and ordering need clarification before interpreting that jump.

## Hip flexion and muscle clearance

[Modenese and Kohout (2020), Fibre Kinematics and Results](https://github.com/modenaxe/3d-muscles/blob/6e1eee2e2734be9d58034f80db5b772fd90c4411/docs/Modenese-Kohout-AnnBiomEng-2020.pdf) modelled four hip muscles with 100 fibres each. Even with fixed attachments and weighted deformation, some fibres, especially in psoas, crossed the pelvic brim beyond about 40° of flexion. The 40° threshold describes a model artefact. Gluteus maximus fibres could enter the ischium in deep flexion or the sacrum in adduction.

[Van Arkel et al. (2013), Appendix A.1](https://github.com/modenaxe/MuscleForceDirection/blob/c37ee178e04eb34684878997ae1722d3a536d65d/doc/papers/van%20Arkel%20et%20al.%20J%20Orthop%20Res%202013.pdf) used a spherical obstacle near the hip and an ellipsoid for upper gluteus maximus and a separate surface at the ischial tuberosity for its lower bundles. Only the geometry is relevant here. The study investigated hip replacements. [OpenSim wrap objects](https://github.com/opensim-org/opensim-models/blob/d9b05d470b1a481c222372c85b75772faf8f7792/Models/Rajagopal/RajagopalLaiUhlrich2023.osim#L100-L505) and its [cylinder solver](https://github.com/opensim-org/opensim-core/blob/7e60ab548bd77562a78d1fdac1447a7bec64c17f/OpenSim/Simulation/Wrap/WrapCylinder.cpp#L248-L331) illustrate path routing. A clear centreline can still leave the muscle surface inside bone.

## Checks for rendered movement

- Preserve attachment regions and compare new penetration with the rest pose. Test both sides of a contact pair. Use signed inside/outside tests only where the surface defines a volume.
- Inspect triangle intersections as well as vertices. Sample adjacent frames around peak flexion, reversals and loop boundaries to catch jumps.
- Track world-space gaps separately from screen-space overlap. A camera can hide a gap or project two separated structures onto the same pixel. Estimating pressure would require additional assumptions such as those in [OpenSim-JAM’s contact model](https://github.com/opensim-jam-org/jam-resources/blob/73306a0f8dce2e31fea2095a27dd449bcd14d9b7/documentation/doxygen/Smith2018ArticularContactForce_doxygen.pdf).

**Review scope.** The four linked journal PDFs were inspected for the relevant methods and results. The shoulder measurements, knee curves and contact details were checked in data files, supplements, model definitions and code. The associated journal articles for those resources were not independently read. These checks are recommendations for visualization, with no claim of clinical validation.
