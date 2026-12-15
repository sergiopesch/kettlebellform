export const muscles = {
  glutes: ["Gluteus maximus", "Gluteus maximus muscle"],
  hamstrings: ["Hamstrings", "Long head of biceps femoris"],
  quads: ["Quadriceps", "Vastus lateralis muscle"],
  trunk: ["Obliques", "External abdominal oblique muscle"],
  lats: ["Lats", "Latissimus dorsi muscle"],
  biceps: ["Biceps", "Long head of biceps brachii"],
  deltoids: ["Deltoid", "Acromial part of deltoid muscle"],
  triceps: ["Triceps", "Long head of triceps brachii"],
  hip: ["Hip flexors", "Iliacus muscle"],
  balance: ["Gluteus medius", "Gluteus medius muscle"],
  back: ["Trapezius", "Transverse part of trapezius muscle"],
  arm: ["Brachialis", "Brachialis muscle"]
} as const;

type Muscle = keyof typeof muscles;
export type Lesson = {
  id: string;
  title: string;
  family: string;
  seconds: number;
  cover: number;
  frames: readonly [number, number, number, number];
  focus: readonly Muscle[];
  steps: readonly (readonly [number, string, string])[];
};

export const lessons = [
  {
    id: "swing",
    frames: [0.19, 0.37, 0.61, 0.82],
    title: "Kettlebell swing",
    family: "Ballistic hinge",
    seconds: 1.8,
    cover: 0.57,
    focus: ["glutes", "hamstrings", "trunk"],
    steps: [
      [0, "Backswing", "Send the hips back. Keep the bell high between the legs."],
      [0.21, "Drive", "Push through the floor and snap the hips forward."],
      [0.48, "Float", "Stand tall. Let the bell rise without a shrug."],
      [0.67, "Return", "Wait for the arms to fall before hinging again."]
    ]
  },
  {
    id: "squat",
    frames: [0, 0.29, 0.48, 0.79],
    title: "Goblet squat",
    family: "Squat",
    seconds: 3.6,
    cover: 0.48,
    focus: ["quads", "glutes", "trunk"],
    steps: [
      [0, "Brace", "Hold the horns close to your chest. Plant the whole foot."],
      [0.12, "Lower", "Let hips and knees bend together. Track knees over toes."],
      [0.45, "Pause", "Keep the heels down. Use a comfortable depth."],
      [0.56, "Stand", "Push the floor away. Bring hips and shoulders up together."]
    ]
  },
  {
    id: "deadlift",
    frames: [0, 0.27, 0.51, 0.8],
    title: "Deadlift",
    family: "Hinge",
    seconds: 3.5,
    cover: 0,
    focus: ["glutes", "quads", "hamstrings"],
    steps: [
      [0, "Set", "Place the bell between your feet. Hinge to reach the handle."],
      [0.1, "Lift", "Push through both feet. Keep your arms long."],
      [0.44, "Stand", "Finish tall with the bell below the shoulders."],
      [0.59, "Lower", "Send hips back, then bend the knees to park the bell."]
    ]
  },
  {
    id: "row",
    frames: [0, 0.28, 0.49, 0.78],
    title: "Single-arm row",
    family: "Pull",
    seconds: 3,
    cover: 0.49,
    focus: ["lats", "biceps", "back"],
    steps: [
      [0, "Hinge", "Right hand on the bell. Brace the free hand on the thigh."],
      [0.1, "Pull", "Drive your elbow toward your hip. Keep your chest square."],
      [0.44, "Hold", "Pause at the top without shrugging."],
      [0.56, "Lower", "Extend your elbow slowly. Repeat on both sides."]
    ]
  },
  {
    id: "press",
    frames: [0, 0.31, 0.51, 0.8],
    title: "Strict press",
    family: "Vertical push",
    seconds: 3.3,
    cover: 0.36,
    focus: ["deltoids", "triceps", "trunk"],
    steps: [
      [0, "Rack", "Rest the bell against the right forearm. Stack wrist over elbow."],
      [0.12, "Press", "Reach up without dipping the knees or leaning back."],
      [0.47, "Stack", "Reach tall through the shoulder. Keep ribs over pelvis."],
      [0.6, "Return", "Guide the bell back to the rack. Train both sides."]
    ]
  },
  {
    id: "split",
    frames: [0, 0.29, 0.5, 0.78],
    title: "Split squat",
    family: "Single leg",
    seconds: 3.6,
    cover: 0.5,
    focus: ["quads", "glutes", "balance"],
    steps: [
      [0, "Set", "Right foot forward, rear heel raised. Hold the bell at chest height."],
      [0.12, "Lower", "Bend both knees. Keep the front heel planted."],
      [0.45, "Pause", "Stop before the back knee touches the ground."],
      [0.56, "Rise", "Press through the front foot. Switch legs between sets."]
    ]
  },
  {
    id: "rdl",
    frames: [0, 0.28, 0.48, 0.78],
    title: "Romanian deadlift",
    family: "Hinge",
    seconds: 4,
    cover: 0.48,
    focus: ["hamstrings", "glutes", "lats"],
    steps: [
      [0, "Set", "Stand tall. Keep a soft bend in both knees."],
      [0.1, "Hinge", "Reach the hips back. Keep the bell close."],
      [0.46, "Pause", "Stop at a comfortable stretch before the back rounds."],
      [0.56, "Extend", "Drive the hips forward. Finish without leaning back."]
    ]
  },
  {
    id: "curl",
    frames: [0, 0.27, 0.5, 0.78],
    title: "Two-hand curl",
    family: "Elbow flexion",
    seconds: 3.2,
    cover: 0.34,
    focus: ["biceps", "arm", "trunk"],
    steps: [
      [0, "Set", "Grasp the handle with both hands. Stand tall."],
      [0.1, "Curl", "Bend the elbows. Keep them close to your sides."],
      [0.44, "Hold", "Pause near the chest without rocking back."],
      [0.56, "Lower", "Lower the bell smoothly until your arms are long."]
    ]
  },
  {
    id: "push",
    frames: [0.18, 0.34, 0.52, 0.8],
    title: "Push press",
    family: "Leg drive",
    seconds: 2.5,
    cover: 0.31,
    focus: ["quads", "deltoids", "triceps"],
    steps: [
      [0, "Dip", "Rack on the right. Make a short, upright knee dip."],
      [0.22, "Drive", "Extend the legs to start the bell upward."],
      [0.47, "Press", "Finish through the arm. Stack wrist over shoulder."],
      [0.63, "Return", "Control the descent. Reset and practice both sides."]
    ]
  },
  {
    id: "march",
    frames: [0, 0.25, 0.5, 0.75],
    title: "Suitcase march",
    family: "Loaded carry",
    seconds: 3.2,
    cover: 0.25,
    focus: ["hip", "balance", "trunk"],
    steps: [
      [0, "Brace", "Hold the bell at your right side. Stand upright."],
      [0.12, "Lift left", "Balance on the right foot. Keep shoulders level."],
      [0.38, "Plant", "Set the foot down softly before changing legs."],
      [0.62, "Lift right", "Lift the right knee without leaning. Switch hands next set."]
    ]
  }
] as const satisfies readonly Lesson[];

export type MovementId = (typeof lessons)[number]["id"];
export type Movement = (typeof lessons)[number];
export function stepAt(lesson: Lesson, time: number) {
  return lesson.steps.filter(([start]) => start <= time).at(-1) ?? lesson.steps[0];
}

// Examples placed on the moving anatomical surface. The label can name
// a group, but the inspector always opens one exact atlas structure.
const boneExamples: Record<MovementId, readonly [string, string]> = {
  swing: ["Hip bone", "Femur"],
  squat: ["Femur", "Tibia"],
  deadlift: ["Femur", "Hip bone"],
  row: ["Scapula", "Humerus"],
  press: ["Humerus", "Ulna"],
  split: ["Patella", "Femur"],
  rdl: ["Hip bone", "Femur"],
  curl: ["Humerus", "Radius"],
  push: ["Humerus", "Clavicle"],
  march: ["Hip bone", "Femur"]
};

export function teachingPins(m: Movement, phaseIndex: number, bones: boolean) {
  if (bones)
    return boneExamples[m.id].map((label, i) => ({
      label,
      name: label + (m.id === "march" && phaseIndex === 1 && i === 1 ? " · Left" : " · Right")
    }));
  const second = m.focus[phaseIndex === 0 || phaseIndex === 3 ? 1 : 2];
  return [m.focus[0], second].map((key) => {
    const [label, name] = muscles[key];
    const left =
      m.id === "march" && ((key === "hip" && phaseIndex === 1) || (key === "balance" && phaseIndex === 3));
    return { label, name: name + (left ? " · Left" : " · Right") };
  });
}
