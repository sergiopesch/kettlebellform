// A vocabulary crosswalk, independent of image segmentation. The same
// integer class ID has different meanings across tasks and versions.
// Source revision and limits of these associations are in docs/segment-families.md.
type Task =
  | "total"
  | "appendicular_bones"
  | "vertebrae_body"
  | "thigh_shoulder_muscles"
  | "abdominal_muscles"
  | "headneck_muscles"
  | "head_muscles"
  | "headneck_bones_vessels"
  | "craniofacial_structures"
  | "oculomotor_muscles";

const sides = ["Left", "Right"] as const;
export type SegmentFamily = Readonly<{
  task: Task;
  key: string;
  label: string;
  // Side of the actual mesh. A single source label can cover both sides.
  side: (typeof sides)[number] | null;
  relation: "named" | "member";
}>;

const byName = new Map<string, SegmentFamily[]>();
const byKey = new Map<string, string[]>();

export function segmentFamilies(name: string): readonly SegmentFamily[] {
  return byName.get(name) ?? [];
}

export function segmentMembers(key: string): readonly string[] {
  return byKey.get(key.trim().toLowerCase()) ?? [];
}

export function segmentTerms(name: string): string {
  return segmentFamilies(name)
    .map(({ key, label }) => {
      // The combined imaging class also covers teres minor. Keep ordinary
      // searches for “infraspinatus” specific to the named muscle.
      if (key === "infraspinatus") return label;
      return label + " " + key.replaceAll("_", " ");
    })
    .join(" ")
    .toLowerCase();
}

// Enumerate actual identifiers once. Guessing from a fragment such as
// "tibial" or "T1" would include unrelated tissue or neighboring levels.
function register(
  task: Task,
  key: string,
  label: string,
  scope: "paired" | "combined" | "midline",
  ...parts: string[]
) {
  const relation = scope === "combined" || parts.length > 1 ? "member" : "named";
  // Paired labels normally end in the side. Ribs place it before the number.
  const pattern = scope === "paired" && !key.includes("$") ? key + "_$" : key;
  for (const side of scope === "midline" ? [null] : sides) {
    const id = side ? pattern.replace("$", side.toLowerCase()) : key;
    const family = { task, key: id, label, side, relation } as const;
    const lookup = id.toLowerCase();
    const members = byKey.get(lookup) ?? [];
    for (const part of parts) {
      const name = side ? part + " · " + side : part;
      byName.set(name, [...segmentFamilies(name), family]);
      members.push(name);
    }
    byKey.set(lookup, members);
  }
}

for (const bone of ["Humerus", "Scapula", "Femur"]) {
  register("total", bone.toLowerCase(), bone, "paired", bone);
}
register("total", "clavicula", "Clavicle", "paired", "Clavicle");
register("total", "hip", "Hip bone", "paired", "Hip bone");
register(
  "total",
  "sternum",
  "Sternum",
  "midline",
  "Body of sternum",
  "Manubrium of sternum",
  "Xiphoid process"
);

const ordinals = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
  "eleventh",
  "twelfth"
];
const title = (s: string) => s[0].toUpperCase() + s.slice(1);
ordinals.forEach((n, i) =>
  register("total", "rib_$_" + (i + 1), "Rib " + (i + 1), "paired", title(n) + " rib")
);
register(
  "total",
  "costal_cartilages",
  "Costal cartilages",
  "combined",
  ...ordinals.slice(0, 10).map((n) => "Costal cartilage of " + n + " rib")
);

// C1 and C2 have named atlas entries. The single sacral mesh cannot be
// split into separate S1 and residual sacrum labels.
const levels: string[] = [];
for (const [region, count] of [
  ["Cervical", 7],
  ["Thoracic", 12],
  ["Lumbar", 5]
] as const) {
  for (let i = 1; i <= count; i++) {
    const level = region[0] + i;
    const name = level === "C1" ? "Atlas C1" : level === "C2" ? "Axis C2" : "Vertebra " + level;
    register("total", "vertebrae_" + level, region + " spine · " + level, "midline", name);
    levels.push(level);
  }
}
levels.push("S1");
register(
  "vertebrae_body",
  "intervertebral_discs",
  "Intervertebral discs",
  "midline",
  ...levels.slice(1, -1).map((level, i) => "Intervertebral disc " + level + "-" + levels[i + 2])
);

const bones = "appendicular_bones";
for (const bone of ["Patella", "Tibia", "Fibula", "Ulna", "Radius"]) {
  register(bones, bone.toLowerCase(), bone, "combined", bone);
}
register(
  bones,
  "carpal",
  "Carpal bones",
  "combined",
  ...["Scaphoid", "Lunate", "Triquetrum", "Pisiform", "Trapezium", "Trapezoid", "Capitate", "Hamate"].map(
    (n) => n + " bone"
  )
);
register(
  bones,
  "tarsal",
  "Tarsal bones",
  "combined",
  "Talus",
  "Calcaneus",
  "Navicular bone",
  "Cuboid bone",
  "Medial cuneiform bone",
  "Intermediate cuneiform bone",
  "Lateral cuneiform bone"
);
const digits = ordinals.slice(0, 5);
for (const key of ["metacarpal", "metatarsal"]) {
  register(
    bones,
    key,
    title(key) + " bones",
    "combined",
    ...digits.map((digit) => title(digit) + " " + key + " bone")
  );
}
for (const limb of ["foot", "hand"]) {
  const name = limb === "foot" ? "feet" : "hand";
  register(
    bones,
    "phalanges_" + name,
    title(limb) + " phalanges",
    "combined",
    ...digits.flatMap((digit, i) =>
      (i ? ["Proximal", "Middle", "Distal"] : ["Proximal", "Distal"]).map(
        (level) => level + " phalanx of " + digit + " finger of " + limb
      )
    )
  );
}

const thigh = "thigh_shoulder_muscles";
register(
  thigh,
  "quadriceps_femoris",
  "Quadriceps",
  "paired",
  "Rectus femoris muscle",
  "Vastus lateralis muscle",
  "Vastus medialis muscle",
  "Vastus intermedius muscle"
);
register(
  thigh,
  "thigh_posterior_compartment",
  "Posterior thigh",
  "paired",
  "Long head of biceps femoris",
  "Short head of biceps femoris",
  "Semitendinosus muscle",
  "Semimembranosus muscle"
);
register(
  thigh,
  "thigh_medial_compartment",
  "Medial thigh",
  "paired",
  "Adductor brevis",
  "Adductor longus",
  "Adductor magnus",
  "Adductor minimus",
  "Gracilis muscle"
);
register(thigh, "sartorius", "Sartorius", "paired", "Sartorius muscle");
register(
  thigh,
  "deltoid",
  "Deltoid",
  "combined",
  "Acromial part of deltoid muscle",
  "Clavicular part of deltoid muscle",
  "Scapular spinal part of deltoid muscle"
);
register(thigh, "supraspinatus", "Supraspinatus", "combined", "Supraspinatus muscle");
register(thigh, "infraspinatus", "Posterior cuff", "combined", "Infraspinatus muscle", "Teres minor muscle");
register(thigh, "subscapularis", "Subscapularis", "combined", "Subscapularis muscle");
register(thigh, "coracobrachial", "Coracobrachialis", "combined", "Coracobrachialis muscle");
register(thigh, "pectoralis_minor", "Pectoralis minor", "combined", "Pectoralis minor muscle");
register(thigh, "teres_major", "Teres major", "combined", "Teres major muscle");
register(
  thigh,
  "triceps_brachii",
  "Triceps brachii",
  "combined",
  ...["Long", "Lateral", "Medial"].map((head) => head + " head of triceps brachii")
);

for (const suffix of ["maximus", "medius", "minimus"]) {
  const name = "Gluteus " + suffix;
  register("total", "gluteus_" + suffix, name, "paired", name + " muscle");
}

const trunk = "abdominal_muscles";
const trapezius = ["Ascending", "Transverse", "Descending"].map((part) => part + " part of trapezius muscle");
register(trunk, "trapezius", "Trapezius", "paired", ...trapezius);
register(thigh, "trapezius", "Trapezius", "combined", ...trapezius);
register(trunk, "serratus_anterior", "Serratus anterior", "paired", "Serratus anterior muscle");
register(thigh, "serratus_anterior", "Serratus anterior", "combined", "Serratus anterior muscle");
register(
  trunk,
  "pectoralis_major",
  "Pectoralis major",
  "paired",
  "Clavicular head of pectoralis major muscle",
  "Sternocostal head of pectoralis major muscle",
  "Abdominal part of pectoralis major muscle"
);
register(trunk, "rectus_abdominis", "Rectus abdominis", "paired", "Rectus abdominis muscle");
register(trunk, "latissimus_dorsi", "Latissimus dorsi", "paired", "Latissimus dorsi muscle");
register(trunk, "external_oblique", "External oblique", "paired", "External abdominal oblique muscle");
register(trunk, "internal_oblique", "Internal oblique", "paired", "Internal abdominal oblique muscle");
register(trunk, "quadratus_lumborum", "Quadratus lumborum", "paired", "Quadratus lumborum muscle");
register(
  trunk,
  "erector_spinae",
  "Erector spinae",
  "paired",
  "Iliocostalis lumborum muscle",
  "Iliocostalis thoracis muscle",
  "Longissimus thoracis muscle",
  "Spinalis thoracis muscle"
);
register(
  trunk,
  "transversospinalis",
  "Transversospinalis",
  "paired",
  "Multifidus lumborum muscle",
  "Multifidus thoracis muscle",
  "Semispinalis thoracis muscle"
);
register(trunk, "psoas_major", "Psoas major", "paired", "Psoas major");
register("total", "iliopsoas", "Iliopsoas", "paired", "Psoas major", "Iliacus muscle");

const neck = "headneck_muscles";
register(neck, "sternocleidomastoid", "Sternocleidomastoid", "paired", "Sternocleidomastoid muscle");
register(neck, "platysma", "Platysma", "paired", "Platysma");
register(neck, "levator_scapulae", "Levator scapulae", "paired", "Levator scapulae");
register(neck, "anterior_scalene", "Anterior scalene", "paired", "Scalenus anterior muscle");
register(neck, "middle_scalene", "Middle scalene", "paired", "Scalenus medius muscle");
register(neck, "posterior_scalene", "Posterior scalene", "paired", "Scalenus posterior muscle");
register(neck, "sterno_thyroid", "Sternothyroid", "paired", "Sternothyroid muscle");
register(neck, "thyrohyoid", "Thyrohyoid", "paired", "Thyrohyoid muscle");
register("headneck_bones_vessels", "hyoid", "Hyoid", "midline", "Hyoid bone");
register("headneck_bones_vessels", "cricoid_cartilage", "Cricoid cartilage", "midline", "Cricoid cartilage");
register("headneck_bones_vessels", "thyroid_cartilage", "Thyroid cartilage", "midline", "Thyroid cartilage");
register("craniofacial_structures", "mandible", "Mandible", "midline", "Mandible");
register(
  "head_muscles",
  "masseter",
  "Masseter",
  "paired",
  "Deep part of masseter",
  "Superficial part of masseter"
);
register("head_muscles", "temporalis", "Temporalis", "paired", "Temporalis muscle");
register(
  "head_muscles",
  "digastric",
  "Digastric",
  "paired",
  "Anterior belly of digastric muscle",
  "Posterior belly of digastric muscle"
);
for (const muscle of [
  "superior rectus",
  "inferior rectus",
  "lateral rectus",
  "medial rectus",
  "superior oblique",
  "inferior oblique"
]) {
  register(
    "oculomotor_muscles",
    muscle.replace(" ", "_") + "_muscle",
    title(muscle),
    "paired",
    title(muscle) + " muscle"
  );
}
