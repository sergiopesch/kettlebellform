import type { JointFocus } from "./movementRig";
import type { Movement } from "./movements";
import { phaseAnatomy } from "./phaseAnatomy";

// These are comparative specimens, not recruitment estimates. Include both
// sides for the named sets; the two callouts are specific anatomical parts.
type Target = { name: string; label: string };
export type Dissection = {
  joint?: JointFocus & { view: { yaw: number; pitch: number; zoom: number } };
  title: string;
  pairOnly?: boolean;
  local?: boolean;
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

export const muscleGroups = {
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

type Side = "Left" | "Right";

function closeUp(
  region: JointFocus["region"],
  title: string,
  explanation: string,
  view: [number, number, number],
  a: Entry,
  b: Entry,
  ...context: string[]
) {
  const [yaw, pitch, zoom] = view;
  return {
    ...group(title, explanation, a, b, ...context),
    joint: { region, side: "R" as const, view: { yaw, pitch, zoom } }
  };
}

// A named local window keeps the relevant bones and neighbouring tissues
// together. Keep both sides in the capacity calculation for tissueWindow.
export const jointStudies = {
  inner: closeUp(
    "hip",
    "Inner thigh",
    "Trace adductor magnus down the inner thigh. Beside it, the long head of biceps femoris continues past the knee.",
    [-2.68, 0.02, 3.85],
    ["Adductor magnus", "Adductor magnus"],
    ["Long head of biceps femoris", "Biceps femoris"],
    "Hip bone",
    "Femur",
    "Adductor brevis",
    "Semimembranosus muscle"
  ),
  front: closeUp(
    "hip",
    "Front of hip",
    "Follow rectus femoris from the pelvis over the front of the thigh. It crosses both the hip and knee.",
    [-0.81, 0.08, 4.2],
    ["Rectus femoris muscle", "Rectus femoris"],
    ["Femur", "Femur"],
    "Hip bone",
    "Iliacus muscle",
    "Tensor fasciae latae",
    "Sartorius muscle"
  ),
  patella: closeUp(
    "knee",
    "Kneecap",
    "Look from the side. The kneecap glides along the femoral groove and tilts as the knee bends.",
    [-1.19, 0.09, 7.3],
    ["Patella", "Patella"],
    ["Femur", "Femur"],
    "Tibia",
    "Rectus femoris muscle"
  ),
  menisci: closeUp(
    "knee",
    "Knee menisci",
    "With the femur hidden, compare the two cartilage pads on the shin. The medial meniscus sits on the inner side.",
    [-0.38, 1.04, 8],
    ["Medial meniscus", "Medial"],
    ["Lateral meniscus", "Lateral"],
    "Tibia",
    "Fibula"
  ),
  cruciate: closeUp(
    "knee",
    "Cruciate ligaments",
    "Look between the menisci. The ACL attaches near the front of the tibia and the PCL near the back.",
    [-1.4, 0.8, 13],
    ["Anterior cruciate ligament", "ACL"],
    ["Posterior cruciate ligament", "PCL"],
    "Tibia",
    "Fibula",
    "Medial meniscus",
    "Lateral meniscus"
  ),
  cap: closeUp(
    "shoulder",
    "Shoulder cap",
    "The middle part of the deltoid wraps over the upper arm. Follow its origin on the shoulder blade as the arm rises.",
    [-1.27, 0.14, 6.2],
    ["Acromial part of deltoid muscle", "Middle deltoid"],
    ["Scapula", "Scapula"],
    "Humerus",
    "Clavicle",
    "Clavicular part of deltoid muscle",
    "Scapular spinal part of deltoid muscle"
  ),
  biceps: closeUp(
    "shoulder",
    "Biceps origins",
    "Both heads start on the shoulder blade. The long tendon runs through a groove on the upper arm.",
    [-0.45, 0.05, 5.9],
    ["Short head of biceps brachii", "Short head"],
    ["Long head of biceps brachii", "Long head"],
    "Scapula",
    "Humerus",
    "Clavicle"
  ),
  flexors: closeUp(
    "elbow",
    "Elbow flexors",
    "Brachialis attaches to the ulna. Brachioradialis continues down the forearm toward the thumb side of the wrist.",
    [-1.17, 0.15, 5.8],
    ["Brachialis muscle", "Brachialis"],
    ["Brachioradialis muscle", "Brachioradialis"],
    "Humerus",
    "Ulna",
    "Radius"
  ),
  triceps: closeUp(
    "elbow",
    "Back of elbow",
    "Track the triceps toward the point of the elbow. All three heads transmit force to the ulna.",
    [-2.38, 0.1, 6.5],
    ["Long head of triceps brachii", "Long head"],
    ["Lateral head of triceps brachii", "Lateral head"],
    "Humerus",
    "Ulna",
    "Radius",
    "Medial head of triceps brachii"
  )
};
export const specimens = { ...jointStudies, ...muscleGroups };

export type Specimen = keyof typeof specimens | "phase";
export function specimenKey(key: string | null): Specimen {
  return key && Object.hasOwn(specimens, key) ? (key as keyof typeof specimens) : "phase";
}

function atSide(study: Dissection, side: Side, local: boolean): Dissection {
  if (!study.joint) return study;
  function targetAtSide(target: Target) {
    return { ...target, name: target.name.replace(/ · Right$/, " · " + side) };
  }
  const [a, b] = study.structures;
  return {
    ...study,
    joint: { ...study.joint, side: side === "Left" ? "L" : "R" },
    structures: [targetAtSide(a), targetAtSide(b)],
    visible: local ? study.visible.filter((n) => n.endsWith(" · " + side)) : study.visible,
    local
  };
}

// A search result needs the same unobstructed window as the knee study.
// Reuse each side's index selection while the user scrubs a movement.
export const cruciateWindows = {
  L: atSide(jointStudies.cruciate, "Left", true),
  R: atSide(jointStudies.cruciate, "Right", true)
};

export function dissectionAt(
  movement: Movement,
  index: number,
  key: Specimen,
  side: Side = "Right",
  local = false
): Dissection {
  if (key !== "phase") return atSide(specimens[key], side, local);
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
