import type { Movement } from "./movements";
import { phaseAnatomy } from "./phaseAnatomy";

// These are comparative specimens, not recruitment estimates. Include both
// sides for the named sets; the two callouts are specific anatomical parts.
type Target = { name: string; label: string };
export type Dissection = {
  title: string;
  pairOnly?: boolean;
  explanation: string;
  structures: readonly [Target, Target];
  visible: readonly string[];
};
type Entry = readonly [string, string];

function pair([name, label]: Entry) {
  return { name: name + " · Right", label };
}
function group(title: string, explanation: string, a: Entry, b: Entry, ...others: string[]): Dissection {
  return {
    title,
    explanation,
    structures: [pair(a), pair(b)],
    visible: [a[0], b[0], ...others].flatMap((n) => [n + " · Right", n + " · Left"])
  };
}

export const specimens = {
  glutes: group(
    "Gluteal muscles",
    "Rotate to the back. Gluteus medius sits partly under maximus, with minimus deeper still.",
    ["Gluteus maximus muscle", "Gluteus maximus"],
    ["Gluteus medius muscle", "Gluteus medius"],
    "Gluteus minimus muscle"
  ),
  hip: group(
    "Hip flexors",
    "Psoas major descends from the lower spine and iliacus from the pelvis. Both reach the upper femur.",
    ["Psoas major", "Psoas major"],
    ["Iliacus muscle", "Iliacus"]
  ),
  rotators: group(
    "Deep hip rotators",
    "Look behind the pelvis. Follow the short muscles from the pelvis toward the top of the femur.",
    ["Piriformis muscle", "Piriformis"],
    ["Quadratus femoris muscle", "Quadratus femoris"],
    "Obturator internus",
    "Obturator externus",
    "Superior gemellus muscle",
    "Inferior gemellus muscle"
  ),
  thigh: group(
    "Posterior thigh",
    "From behind, compare the outer biceps tendon with the inner hamstrings on the other side of the knee.",
    ["Long head of biceps femoris", "Biceps femoris"],
    ["Semitendinosus muscle", "Semitendinosus"],
    "Short head of biceps femoris",
    "Semimembranosus muscle"
  ),
  quads: group(
    "Quadriceps",
    "Follow the four muscles to the kneecap. Only rectus femoris continues above the hip joint.",
    ["Vastus lateralis muscle", "Vastus lateralis"],
    ["Rectus femoris muscle", "Rectus femoris"],
    "Vastus medialis muscle",
    "Vastus intermedius muscle"
  ),
  calf: group(
    "Calf and Achilles",
    "Gastrocnemius crosses the back of the knee. Soleus starts below it. Both pull on the heel via the Achilles.",
    ["Medial head of gastrocnemius", "Gastrocnemius"],
    ["Calcaneal tendon", "Achilles tendon"],
    "Lateral head of gastrocnemius",
    "Soleus muscle"
  ),
  abdomen: group(
    "Abdominal wall",
    "Compare the outer and inner obliques along the side. Their fibres generally run in different directions.",
    ["External abdominal oblique muscle", "External oblique"],
    ["Internal abdominal oblique muscle", "Internal oblique"],
    "Rectus abdominis muscle",
    "Transversus abdominis muscle"
  ),
  back: group(
    "Deep back",
    "View from behind. Compare the short spans of multifidus with the longer tracks of erector spinae.",
    ["Multifidus lumborum muscle", "Multifidus"],
    ["Longissimus thoracis muscle", "Longissimus"],
    "Multifidus thoracis muscle",
    "Iliocostalis lumborum muscle",
    "Iliocostalis thoracis muscle",
    "Spinalis thoracis muscle"
  ),
  scapula: group(
    "Shoulder blade",
    "Trapezius and serratus anterior work together to rotate the shoulder blade upward as the arm rises.",
    ["Serratus anterior muscle", "Serratus anterior"],
    ["Ascending part of trapezius muscle", "Lower trapezius"],
    "Transverse part of trapezius muscle",
    "Descending part of trapezius muscle"
  ),
  cuff: group(
    "Rotator cuff",
    "Circle the shoulder. One cuff muscle covers the front of the shoulder blade and three lie behind it.",
    ["Infraspinatus muscle", "Infraspinatus"],
    ["Subscapularis muscle", "Subscapularis"],
    "Supraspinatus muscle",
    "Teres minor muscle"
  ),
  arm: group(
    "Elbow muscles",
    "Compare biceps at the front of the arm and triceps at the back as the elbow bends and straightens.",
    ["Long head of biceps brachii", "Biceps"],
    ["Long head of triceps brachii", "Triceps"],
    "Short head of biceps brachii",
    "Medial head of triceps brachii",
    "Lateral head of triceps brachii",
    "Brachialis muscle",
    "Brachioradialis muscle"
  ),
  hand: group(
    "Finger flexors",
    "Trace the tendons across the wrist. The deep finger flexor reaches the last bones of fingers two to five.",
    ["Flexor digitorum profundus", "Finger flexor"],
    ["Flexor pollicis longus", "Thumb flexor"],
    "Humero-ulnar head of flexor digitorum superficialis",
    "Radial head of flexor digitorum superficialis"
  )
};

export type Specimen = keyof typeof specimens | "phase";
export function specimenKey(key: string | null): Specimen {
  return key && Object.hasOwn(specimens, key) ? (key as keyof typeof specimens) : "phase";
}
export function dissectionAt(movement: Movement, index: number, key: Specimen): Dissection {
  if (key !== "phase") return specimens[key];
  const phase = phaseAnatomy(movement, index);
  return { ...phase, title: "Phase anatomy", visible: phase.structures.map((p) => p.name) };
}

// Approach the selected side from an anterior or posterior oblique view.
// Subscapularis covers the costal face of the scapula.
export function specimenYaw(name: string) {
  const posterior =
    /glute|biceps femoris|semitendinosus|semimembranosus|piriformis|gemellus|quadratus femoris|latissimus|trapezius|triceps|^scapula|spinatus|teres (minor|major)|multifidus|iliocostalis|longissimus|spinalis|soleus|calcaneal tendon|gastrocnemius|vertebra|sacrum|coccyx/i.test(
      name
    );
  return (name.endsWith(" · Left") ? 1 : -1) * (posterior ? 2.44 : 0.79);
}
