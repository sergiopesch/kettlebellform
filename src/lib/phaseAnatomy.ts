import type { Movement, MovementId } from "./movements";

type Structure = Readonly<{ name: string; label: string }>;
type Study = Readonly<{ explanation: string; structures: readonly [Structure, Structure] }>;

function target(name: string, label: string, side: "Right" | "Left" = "Right"): Structure {
  return { name: name + " · " + side, label };
}

const glute = target("Gluteus maximus muscle", "Gluteus maximus");
const longHamstring = target("Long head of biceps femoris", "Long head");
const shortHamstring = target("Short head of biceps femoris", "Short head");
const outerQuad = target("Vastus lateralis muscle", "Vastus lateralis");
const innerQuad = target("Vastus medialis muscle", "Vastus medialis");
const biceps = target("Long head of biceps brachii", "Biceps long head");
const brachialis = target("Brachialis muscle", "Brachialis");
const triceps = target("Lateral head of triceps brachii", "Lateral triceps");
const lat = target("Latissimus dorsi muscle", "Latissimus dorsi");
const deltoid = target("Clavicular part of deltoid muscle", "Front deltoid");
const hip = target("Hip bone", "Hip bone");
const femur = target("Femur", "Femur");
const tibia = target("Tibia", "Tibia");
const humerus = target("Humerus", "Humerus");
const scapula = target("Scapula", "Scapula");
const radius = target("Radius", "Radius");
const ulna = target("Ulna", "Ulna");

// These are visual comparisons in the lesson, independent of pose tracking.
// The right side represents either side of a symmetric lift. For the march
// and split squat use the model's anatomical side, even in the front view.
function study(explanation: string, a: Structure, b: Structure): Study {
  return { explanation, structures: [a, b] };
}

const phases: Record<MovementId, readonly [Study, Study, Study, Study]> = {
  swing: [
    study(
      "Trace both heads of biceps femoris up from the outer knee. Only the long head crosses the hip.",
      longHamstring,
      shortHamstring
    ),
    study(
      "The hip and knee open together. Gluteus maximus extends the hip and vastus lateralis straightens the knee.",
      glute,
      outerQuad
    ),
    study(
      "As the bell rises, the upper arm swings forward at the shoulder with little change in elbow bend.",
      deltoid,
      humerus
    ),
    study(
      "Follow the upper arm back toward the ribs. The hands start dropping before the hips fold.",
      lat,
      hip
    )
  ],
  squat: [
    study(
      "Look under the biceps for brachialis. Both can keep the elbows bent as the bell stays near the chest.",
      biceps,
      brachialis
    ),
    study(
      "Watch the shin tilt forward over the foot. The soleus behind it can slow this motion as the heel stays down.",
      tibia,
      target("Soleus muscle", "Soleus")
    ),
    study(
      "From the side, find the kneecap in front of the bent knee. It gives the quadriceps leverage around the femur.",
      target("Patella", "Patella"),
      femur
    ),
    study(
      "Trace the inner quadriceps to the kneecap as the knee opens. The hip opens at the same time.",
      innerQuad,
      glute
    )
  ],
  deadlift: [
    study(
      "From the side, compare the thigh sloping back from the knee with the shin leaning forward from the ankle.",
      femur,
      tibia
    ),
    study(
      "As the bell leaves the floor, the hip and knee straighten together while the arms stay long.",
      glute,
      outerQuad
    ),
    study(
      "Follow the nearly straight arm from shoulder to wrist. Compare its elbow angle with the start of the lift.",
      humerus,
      ulna
    ),
    study(
      "Compare these two quadriceps muscles as the hips and knees bend. Only rectus femoris crosses the hip.",
      target("Rectus femoris muscle", "Rectus femoris"),
      innerQuad
    )
  ],
  row: [
    study(
      "View the hinge from the side. The trunk stays tilted over the thigh while the right arm moves.",
      target("Longissimus thoracis muscle", "Longissimus"),
      femur
    ),
    study(
      "Trace the lat to the upper arm moving back. Brachialis crosses the front of the bending elbow.",
      lat,
      brachialis
    ),
    study(
      "Locate the top of the upper arm in the shoulder socket. Compare the elbow’s height with the start.",
      humerus,
      scapula
    ),
    study(
      "The elbow opens. Triceps can straighten it, while the biceps can slow the descent as it lengthens.",
      biceps,
      triceps
    )
  ],
  press: [
    study(
      "Trace the radius and ulna up from the bent elbow to the wrist. The bell rests beside the forearm.",
      radius,
      ulna
    ),
    study(
      "The upper arm rises at the shoulder as the elbow straightens. Follow the front deltoid and lateral triceps.",
      deltoid,
      triceps
    ),
    study(
      "Trace the upper arm to its socket. From behind, compare how the shoulder blade turns upward from the rack.",
      humerus,
      scapula
    ),
    study(
      "As the elbow bends, compare brachialis in front with triceps behind. Triceps can slow the return.",
      brachialis,
      triceps
    )
  ],
  split: [
    study(
      "From the side, compare heel heights. The front heel stays planted while the back heel is raised.",
      target("Calcaneus", "Front heel"),
      target("Calcaneus", "Back heel", "Left")
    ),
    study(
      "Follow both thigh bones. The front thigh tips toward horizontal as the back knee drops.",
      target("Femur", "Front thigh"),
      target("Femur", "Back thigh", "Left")
    ),
    study(
      "Compare the two shins. The front knee sits ahead of its ankle. The back shin angles toward the trailing foot.",
      target("Tibia", "Front shin"),
      target("Tibia", "Back shin", "Left")
    ),
    study(
      "Follow the front leg. The knee opens as the hip rises, with the back heel still lifted.",
      innerQuad,
      glute
    )
  ],
  rdl: [
    study(
      "Compare the thigh and shin from the side. A little knee bend remains at the top of this hinge.",
      femur,
      tibia
    ),
    study(
      "The hips move back as the shins stay nearly vertical. Trace the long head of biceps femoris across both joints.",
      target("Long head of biceps femoris", "Biceps femoris"),
      tibia
    ),
    study(
      "Look behind the hip. Compare gluteus maximus with the deeper rear fibres of adductor magnus. Both can extend it.",
      glute,
      target("Adductor magnus", "Adductor magnus")
    ),
    study(
      "Watch the pelvis move forward over the thigh. The hip opens through a larger arc than the knee.",
      hip,
      femur
    )
  ],
  curl: [
    study(
      "Follow the finger flexors past the wrist to the curled fingertips. The wrist stays steady as the bell rises.",
      target("Flexor digitorum profundus", "Finger flexor"),
      radius
    ),
    study(
      "The biceps pulls on the radius and brachialis on the ulna. Follow both paths across the bending elbow.",
      biceps,
      brachialis
    ),
    study(
      "Compare the upper arm with the forearm. The forearm has turned through most of the arc toward the chest.",
      humerus,
      ulna
    ),
    study(
      "As the forearm drops, the elbow opens. The flexors at the front of the arm can slow this motion.",
      brachialis,
      biceps
    )
  ],
  push: [
    study(
      "Follow the knee moving forward over the foot as the thigh bends at the hip. The upper body stays nearly upright.",
      tibia,
      femur
    ),
    study(
      "Compare knee and elbow timing. The knee starts to straighten before the pressing arm extends.",
      outerQuad,
      triceps
    ),
    study(
      "Compare the long and lateral heads of triceps. Only the long head crosses the shoulder.",
      target("Long head of triceps brachii", "Long head"),
      triceps
    ),
    study(
      "Watch the elbow bend back toward the rack. The forearm stays close to vertical as the upper arm lowers.",
      radius,
      deltoid
    )
  ],
  march: [
    study(
      "From the front, compare shoulder heights. The bell hangs on the right while the rib cage stays over the pelvis.",
      target("Clavicle", "Right collarbone"),
      target("Clavicle", "Left collarbone", "Left")
    ),
    study(
      "The left thigh lifts. Find iliacus inside the left pelvis and gluteus medius over the supporting right hip.",
      target("Iliacus muscle", "Iliacus L", "Left"),
      target("Gluteus medius muscle", "Gluteus medius R")
    ),
    study(
      "Watch the left foot return. The pelvis moves back between the feet before the right knee lifts.",
      target("Calcaneus", "Left heel", "Left"),
      hip
    ),
    study(
      "The right thigh rises beside the bell. Left gluteus medius can help keep the pelvis level over the planted foot.",
      target("Iliacus muscle", "Iliacus R"),
      target("Gluteus medius muscle", "Gluteus medius L", "Left")
    )
  ]
};

export function phaseAnatomy(movement: Movement, phaseIndex: number): Study {
  return phases[movement.id][phaseIndex];
}
