# Reading movement in the anatomy lab

## Compare two structures

The [phase studies](../src/lib/phaseAnatomy.ts) pair two named structures for each of the four phases of all ten lifts. Scrub between phases, use the same camera angle and follow the landmarks. Left and right always refer to the model’s body. The right side represents either side of a symmetric lift. The highlighted pair illustrates a comparison. Many other structures contribute to the movement.

| Exercise | What to compare |
| --- | --- |
| Swing | The hands start to descend before the hips fold in this example. Compare **Float** and the beginning of **Return** from the side. |
| Goblet squat | Watch the shin tilt forward over the planted foot. Soleus can resist that motion even though it can also point the foot down. |
| Deadlift | Compare the upper arm and forearm as the hips rise. A hand can move up with little change at the elbow. |
| Single-arm row | Compare the latissimus dorsi attachment on the upper arm with brachialis crossing the elbow. The shoulder and elbow move together. |
| Strict press | Watch the socket of the shoulder blade turn as the arm goes overhead. The rig estimates this motion from arm position. |
| Split squat | Compare the front and back heel positions and the angle of each shin. The right foot leads in this example. |
| Romanian deadlift | Compare the hip and knee excursions. The long head of biceps femoris spans both joints. The short head crosses just the knee. |
| Two-hand curl | Watch the elbow open as the bell descends. Elbow flexors can slow the descent while lengthening. This is called eccentric action. |
| Push press | The knees start to straighten before the pressing elbow opens. Compare that timing with the strict press. |
| Suitcase march | When the left thigh rises, locate iliacus on that side and gluteus medius on the supporting right side. The roles switch on the next step. |

The timing checks in the [tests](../src/lib/__tests__/anatomyNotes.test.ts) compare visible model landmarks. They do not validate human movement. The examples do not assume that a muscle shortens, lengthens or contracts simply because the corresponding joint moves in a particular direction.

## Swing example

KB FORM illustrates one variation, a two-hand, shoulder-height swing with a hip hinge. **The atlas explains what a structure can do. The chart estimates how a joint angle changes. Neither tells you how hard a particular muscle worked.**

### Try a comparison

1. Open **Swing lab**, choose **Side** and pause at **Find deepest hinge**. In **Skeleton**, locate the femur, the long bone between hip and knee. Watch the angle between the thigh and torso open during the drive.
2. In **Muscles**, compare the long and short heads of biceps femoris. Both can bend the knee. Only the long head crosses the hip and can help extend it. Hip and knee motion can affect the length of the long head in opposite directions. A deeper hinge alone cannot establish hamstring strain.
3. Compare the example reps at the bottom of the backswing. They have the same illustrated hip bend and different knee bend. That difference is part of the animation design. It carries no pass mark or injury threshold.
4. Follow the arms as the hands rise. An upward wrist path can occur with little change in elbow angle. The view cannot separate momentum from the work done by the shoulders, elbows or hands.

These are observation exercises. The [NSCA two-arm technique guide](https://www.nsca.com/education/articles/kinetic-select/two-arm-kettlebell-swing/) describes a coaching approach to this swing. Different intended styles can have different timing, depth and trajectories.

## What the anatomy links mean

The [structure notes](../src/lib/anatomyNotes.ts) use exact names from the [adapted Z-Anatomy atlas](atlas.md). The [display labels](../src/lib/anatomyLabels.ts) correct the spelling of buccinator and name the fingers and toes. Original identifiers remain available for shared links and matching against the atlas. All 775 named meshes have an anatomical action or landmark note. Paired structures and related segments may share a note. Swing lab also shows an observation prompt for the animation. Regional colours identify groups of structures, and a tap highlights a selected surface. Neither colour intensity nor apparent fibre shortening encodes a measurement.

The reference link on a note leads to the relevant section of OpenStax, *Anatomy and Physiology 2e*. These sections provide general anatomy background. A chapter may describe a muscle group without listing every head, accessory structure or variant modelled in the atlas. The observation prompts are original to KB FORM. These are the corresponding teaching sections and publisher source modules.

| Structures | OpenStax sections | Publisher source |
| --- | --- | --- |
| Skull, vertebrae, discs, thorax | [7.2](https://openstax.org/books/anatomy-and-physiology-2e/pages/7-2-the-skull), [7.3](https://openstax.org/books/anatomy-and-physiology-2e/pages/7-3-the-vertebral-column), [7.4](https://openstax.org/books/anatomy-and-physiology-2e/pages/7-4-the-thoracic-cage) | [m46355][skull], [m46352][spine], [m46350][ribs] |
| Shoulder girdle, arm and hand | [8.1](https://openstax.org/books/anatomy-and-physiology-2e/pages/8-1-the-pectoral-girdle), [8.2](https://openstax.org/books/anatomy-and-physiology-2e/pages/8-2-bones-of-the-upper-limb) | [m46374][shoulder], [m46368][arm] |
| Pelvis, lower limb and knee joint | [8.3](https://openstax.org/books/anatomy-and-physiology-2e/pages/8-3-the-pelvic-girdle-and-pelvis), [8.4](https://openstax.org/books/anatomy-and-physiology-2e/pages/8-4-bones-of-the-lower-limb), [9.6](https://openstax.org/books/anatomy-and-physiology-2e/pages/9-6-anatomy-of-selected-synovial-joints) | [m46375][pelvis], [m46364][leg], [m46377][joints] |
| Controlling a descent and coordinating muscles | [10.4](https://openstax.org/books/anatomy-and-physiology-2e/pages/10-4-nervous-system-control-of-muscle-tension), [11.1](https://openstax.org/books/anatomy-and-physiology-2e/pages/11-1-interactions-of-skeletal-muscles-their-fascicle-arrangement-and-their-lever-systems) | [m46470][tension], [m46487][coordination] |
| Neck, back, abdominal wall and breathing | [11.3](https://openstax.org/books/anatomy-and-physiology-2e/pages/11-3-axial-muscles-of-the-head-neck-and-back), [11.4](https://openstax.org/books/anatomy-and-physiology-2e/pages/11-4-axial-muscles-of-the-abdominal-wall-and-thorax) | [m46484][back], [m46485][abdomen] |
| Muscles of the shoulder, elbow, forearm and grip | [11.5](https://openstax.org/books/anatomy-and-physiology-2e/pages/11-5-muscles-of-the-pectoral-girdle-and-upper-limbs) | [m46495][upper] |
| Muscles of the hip, thigh, lower leg and foot | [11.6](https://openstax.org/books/anatomy-and-physiology-2e/pages/11-6-appendicular-muscles-of-the-pelvic-girdle-and-lower-limbs) | [m46482][lower] |
| Eye, airways, larynx and teeth | [14.1](https://openstax.org/books/anatomy-and-physiology-2e/pages/14-1-sensory-perception), [22.1](https://openstax.org/books/anatomy-and-physiology-2e/pages/22-1-organs-and-structures-of-the-respiratory-system), [23.3](https://openstax.org/books/anatomy-and-physiology-2e/pages/23-3-the-mouth-pharynx-and-esophagus) | [m46577][vision], [m46548][airway], [m46511][teeth] |

## What swing research measured

The following studies address different questions. None evaluated KB FORM or established a universal target angle for the viewer.

| Research | Evidence and limits |
| --- | --- |
| [McGill & Marshall, 2012](https://pubmed.ncbi.nlm.nih.gov/21997449/) · Back and hip muscle activation, movement and low-back loading during kettlebell exercises | The investigators combined muscle electrical activity and movement data with biomechanical modelling. Estimated spinal loads depend on the model and inputs. A video landmark trace lacks the electrical measurements and cannot recover those loads. |
| [Lake & Lauder, 2012](https://pubmed.ncbi.nlm.nih.gov/22207261/) · Mechanical demands of kettlebell swings | Laboratory comparisons across bell masses examined force and power. The same visible path can involve different mechanical demands. Entering a bell weight in the app does not measure force or power. |
| [Del Monte et al., 2020](https://pubmed.ncbi.nlm.nih.gov/28930870/) · Hamstring activity in three swing styles | Surface electromyography showed that hamstring activity can differ across styles. Group differences cannot identify an individual’s activation from a single camera angle. |
| [Meigh et al., 2019](https://pubmed.ncbi.nlm.nih.gov/31497302/) · Scoping review of kettlebell training in clinical practice | Small studies and varied methods limit certainty about outcomes. This evidence does not support predicting an individual’s injury risk from swing appearance. |

## What the replay preserves

The examples are synthetic. For a camera or clip, the chart uses estimated hip and knee bend relative to an upright reference. The renderer takes paired side-view landmarks and poses a standard body. Stance width, depth, grip, finger positions and hidden structures rely on assumptions. Rotating the viewer gives another view of the same reconstruction, with no additional camera evidence.

The wrist arc follows the model wrists. The illustrated bell in the examples has no measured trajectory. In the swing replay, the rig estimates shoulder blade rotation from arm elevation and the collarbone follows the blade. Multiple vertebrae move together and the feet stay planted. Kneecap travel follows an approximate path around the knee. These choices prevent conclusions about scapular mechanics, segmental spinal alignment, balance, foot pressure, bracing, breathing, tissue strain or pain. In clip review, use **Show in video** to inspect the original frame.

The [analyzer contract](coach-model.md) describes tracking gates and estimates. The [evidence and safety specification](EVIDENCE_AND_SAFETY.md) covers unsupported movements, validation needs and limits on health claims.

[skull]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46355/index.cnxml
[spine]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46352/index.cnxml
[ribs]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46350/index.cnxml
[shoulder]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46374/index.cnxml
[arm]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46368/index.cnxml
[pelvis]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46375/index.cnxml
[leg]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46364/index.cnxml
[joints]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46377/index.cnxml
[back]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46484/index.cnxml
[abdomen]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46485/index.cnxml
[upper]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46495/index.cnxml
[lower]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46482/index.cnxml
[tension]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46470/index.cnxml
[coordination]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46487/index.cnxml
[vision]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46577/index.cnxml
[airway]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46548/index.cnxml
[teeth]: https://github.com/openstax/osbooks-anatomy-physiology/blob/main/modules/m46511/index.cnxml
