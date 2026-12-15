# Looking up an anatomical group

In **Find structure**, try `posterior cuff` to compare infraspinatus and teres minor. Search for `infraspinatus` to narrow the list to that muscle. Use the side filter to choose the athlete’s left or right.

KB FORM also recognises selected [TotalSegmentator class names][labels]. An underscore requests an exact class lookup, ignoring case. With filters cleared, these examples return the following [atlas](atlas.md) structures.

| Search                              | Results                                                                |
| ----------------------------------- | ---------------------------------------------------------------------- |
| `quadriceps_femoris_left`           | Rectus femoris and the three vasti on the left                         |
| `thigh_posterior_compartment_right` | Both heads of right biceps femoris, semitendinosus and semimembranosus |
| `iliopsoas_left`                    | Left iliacus and psoas major                                           |
| `psoas_major_left`                  | Left psoas major alone                                                 |
| `rib_left_1`                        | First left rib                                                         |
| `vertebrae_T1`                      | First thoracic vertebra                                                |

## How to interpret a match

The [mapping](../src/lib/segmentFamilies.ts) connects **158 class names in 10 tasks to 364 distinct atlas structures**. It records the source task, the class name and the side of each atlas structure. A `named` match links one structure by name. A `member` belongs to a group that can include several parts or both sides. Some structures belong to multiple groups. Task totals therefore overlap. Unmapped structures remain searchable by their atlas names.

- Class numbers [changed between versions][order]. We use names and select one reference task per key. For example, `trapezius_left` refers to the abdominal task and `trapezius` to the combined shoulder task.
- The [shoulder class map][shoulder] explicitly includes teres minor within the class called `infraspinatus`. The group uses the search term “posterior cuff” to keep the two anatomical names distinct.
- The [abdominal task][abdomen] covers T4–L4. KB FORM displays whole meshes and makes no claim that mesh boundaries match a segmentation mask. The atlas has a single sacrum, so the separate S1 and remaining sacrum labels are omitted.
- Results describe a teaching model. They cannot determine a person’s muscle activity, tissue volume or injury risk. The upstream [Dice and surface Dice evaluation][evaluation] measures agreement with reference scans. Those scores do not validate a moving mesh or a camera assessment.

## Checking the mapping

Run `npm test -- segmentFamilies AtlasFinder` to check exact names, sides, group membership and search behaviour against the shipped atlas. For an independent vocabulary check, download the pinned class map once. The offline check uses Node 24 and Python 3’s standard library. It checks the SHA-256 digest, reads the dictionary as data without executing it and prints counts by task.

```bash
rev=88060518cc3d556fbcf1894d05f1d1e65de52277
gh api -H 'Accept: application/vnd.github.raw+json' \
  "repos/wasserth/TotalSegmentator/contents/totalsegmentator/map_to_binary.py?ref=$rev" \
  > /tmp/map_to_binary.py
node scripts/check-segment-families.mjs /tmp/map_to_binary.py
```

TotalSegmentator’s [source license][license] is Apache 2.0. Its [task documentation][tasks] lists separate model terms, including for `thigh_shoulder_muscles` and `appendicular_bones`. KB FORM uses public vocabulary only. It bundles no TotalSegmentator code, weights, scans or masks and performs no CT or MR inference. For the original methods and datasets see the TotalSegmentator papers on [CT](https://doi.org/10.1148/ryai.230024) and [MRI](https://doi.org/10.1148/radiol.241613).

[labels]: https://github.com/wasserth/TotalSegmentator/blob/88060518cc3d556fbcf1894d05f1d1e65de52277/totalsegmentator/map_to_binary.py
[order]: https://github.com/wasserth/TotalSegmentator/blob/88060518cc3d556fbcf1894d05f1d1e65de52277/resources/improvements_in_v2.md#breaking-changes-from-v1-to-v2
[shoulder]: https://github.com/wasserth/TotalSegmentator/blob/88060518cc3d556fbcf1894d05f1d1e65de52277/totalsegmentator/map_to_binary.py#L594-L613
[abdomen]: https://github.com/wasserth/TotalSegmentator/blob/88060518cc3d556fbcf1894d05f1d1e65de52277/totalsegmentator/map_tasks_config.py#L314-L325
[evaluation]: https://github.com/wasserth/TotalSegmentator/blob/88060518cc3d556fbcf1894d05f1d1e65de52277/resources/evaluate.py#L18-L46
[license]: https://github.com/wasserth/TotalSegmentator/blob/88060518cc3d556fbcf1894d05f1d1e65de52277/LICENSE
[tasks]: https://github.com/wasserth/TotalSegmentator/blob/88060518cc3d556fbcf1894d05f1d1e65de52277/README.md#subtasks
