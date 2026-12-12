// OpenStax, Anatomy and Physiology 2e. These references support the anatomy.
// The swing observations are prompts to explore a model, never EMG estimates.
const sections = {
  skull: "7-2-the-skull",
  spine: "7-3-the-vertebral-column",
  ribs: "7-4-the-thoracic-cage",
  shoulder: "8-1-the-pectoral-girdle",
  arm: "8-2-bones-of-the-upper-limb",
  pelvis: "8-3-the-pelvic-girdle-and-pelvis",
  leg: "8-4-bones-of-the-lower-limb",
  joints: "9-6-anatomy-of-selected-synovial-joints",
  back: "11-3-axial-muscles-of-the-head-neck-and-back",
  abdomen: "11-4-axial-muscles-of-the-abdominal-wall-and-thorax",
  upper: "11-5-muscles-of-the-pectoral-girdle-and-upper-limbs",
  lower: "11-6-appendicular-muscles-of-the-pelvic-girdle-and-lower-limbs"
} as const;

type AnatomyNote = Readonly<{ action: string; context: string; source: string }>;
const entries = new Map<string, AnatomyNote>();

// Use exact atlas names so a nearby muscle, a tendon or a different head
// cannot inherit an action just because it shares part of a name.
function note(section: keyof typeof sections, names: string | string[], action: string, context: string) {
  const source = "https://openstax.org/books/anatomy-and-physiology-2e/pages/" + sections[section];
  for (const name of typeof names === "string" ? [names] : names) {
    entries.set(name.toLowerCase(), { action, context, source });
  }
}

export function anatomyNote(name: string): AnatomyNote | undefined {
  const key = name
    .trim()
    .replace(/(?:\s*·\s*(?:left|right)|\.[lr])$/i, "")
    .replace(/[()]/g, "")
    .toLowerCase();
  return entries.get(key);
}

// Hip and thigh
note(
  "lower",
  "Gluteus maximus muscle",
  "Extends the hip, bringing the thigh and trunk back into line.",
  "Watch the angle between thigh and trunk open as the hips move forward in the drive."
);
note(
  "lower",
  "Gluteus medius muscle",
  "Moves the thigh out to the side and helps steady the pelvis.",
  "Turn to the back view to see its position above the hip. Stance width is built into the model."
);
note(
  "lower",
  "Gluteus minimus muscle",
  "Helps move the thigh away from the midline at the hip.",
  "This deeper muscle sits beneath gluteus medius at the side of the pelvis."
);
note(
  "lower",
  "Long head of biceps femoris",
  "Crosses the hip and knee. It helps extend the hip and bend the knee.",
  "In the backswing, hip flexion and knee flexion affect its length in opposite directions."
);
note(
  "lower",
  "Short head of biceps femoris",
  "Starts on the thigh bone and helps bend the knee. It does not cross the hip.",
  "Compare the two heads. Only the long head spans the joint that opens during the hip drive."
);
note(
  "lower",
  ["Semitendinosus muscle", "Semimembranosus muscle"],
  "This inner hamstring helps extend the hip and flex the knee.",
  "Follow the back of the thigh during the drive. Both joints straighten in this example."
);
note(
  "lower",
  "Rectus femoris muscle",
  "This quadriceps muscle straightens the knee and can flex the hip.",
  "Trace it from the pelvis to the kneecap. Both joints change angle during the drive."
);
note(
  "lower",
  ["Vastus lateralis muscle", "Vastus medialis muscle", "Vastus intermedius muscle"],
  "This part of the quadriceps extends the knee through the kneecap.",
  "Compare the knee bend of two reps at the deepest hinge. The hip angle can be similar."
);
note(
  "lower",
  "Adductor magnus",
  "Draws the thigh inward. Its posterior fibres also help extend the hip.",
  "From behind, look for its upper attachment near the hamstrings that also span the hip."
);
note(
  "lower",
  ["Adductor longus", "Adductor brevis", "Pectineus muscle"],
  "Draws the thigh inward and can assist hip flexion.",
  "Use the front view to locate it on the inner thigh beside the swing path."
);
note(
  "lower",
  "Gracilis muscle",
  "Draws the thigh inward and helps bend the knee.",
  "Trace its path down the inner thigh past the knee as the hips move back."
);
note(
  "lower",
  "Sartorius muscle",
  "Can bend both hip and knee and turn the thigh outward.",
  "Follow its diagonal path from the outer pelvis to the inner knee during the hinge."
);
note(
  "lower",
  ["Psoas major", "Iliacus muscle"],
  "Forms part of the iliopsoas, which flexes the hip.",
  "The hip folds as the hands swing back. That motion alone cannot show which muscles produced it."
);
note(
  "lower",
  "Tensor fasciae latae",
  "Helps flex and abduct the hip and tensions the iliotibial tract.",
  "Look for this short muscle where the long band on the outer thigh meets the pelvis."
);
note(
  "lower",
  "Iliotibial tract",
  "This band of connective tissue runs from the outer hip to the shin.",
  "Follow the band past the knee as it bends. The image gives no measure of tension."
);
note(
  "lower",
  [
    "Piriformis muscle",
    "Superior gemellus muscle",
    "Inferior gemellus muscle",
    "Obturator internus",
    "Obturator externus",
    "Quadratus femoris muscle"
  ],
  "Helps turn the thigh outward when the hip is extended.",
  "Look deep behind the hip socket at the finish. The side view cannot resolve thigh rotation."
);

// Lower leg and foot
note(
  "lower",
  ["Medial head of gastrocnemius", "Lateral head of gastrocnemius"],
  "Points the foot downward and helps bend the knee.",
  "Follow this calf muscle across two joints as the knee straightens over a planted foot."
);
note(
  "lower",
  "Soleus muscle",
  "Points the foot downward at the ankle and can check forward movement of the shin.",
  "In side view, compare the angle of the shin over the foot at the hinge and finish."
);
note(
  "lower",
  "Calcaneal tendon",
  "The Achilles tendon transmits calf muscle tension to the heel.",
  "Trace it to the back of the heel. A planted model foot tells you nothing about tendon load."
);
note(
  "lower",
  "Tibialis anterior muscle",
  "Raises the front of the foot toward the shin.",
  "Watch the same ankle angle close as the shin tips forward over a fixed foot."
);
note(
  "lower",
  "Tibialis posterior muscle",
  "Helps turn the sole inward and point the foot down.",
  "Its tendon passes behind the inner ankle. Foot pressure is outside this model."
);
note(
  "lower",
  ["Fibularis longus muscle", "Fibularis brevis muscle"],
  "Helps turn the sole outward and point the foot down.",
  "Trace the outer calf toward the ankle. The animation fixes the feet in place."
);
note(
  "lower",
  "Plantar aponeurosis",
  "A sheet of connective tissue helps support the lengthwise arch of the foot.",
  "Look beneath the planted foot from heel to toes. The replay cannot show arch loading."
);
note(
  "lower",
  ["Extensor hallucis longus", "Extensor digitorum longus"],
  "Extends the toes it reaches and helps lift the front of the foot.",
  "Watch the shin change angle over the foot. Individual toe motion is outside the replay."
);
note(
  "lower",
  ["Flexor hallucis longus", "Flexor digitorum longus"],
  "Bends the toes it reaches and helps point the foot down.",
  "The planted foot represents a stance. You cannot read toe pressure from the model."
);
note(
  "lower",
  "Tendon of extensor digitorum longus",
  "Carries the pull of a shin muscle to the four smaller toes.",
  "Trace it across the top of the foot. The replay omits individual toe motion."
);
note(
  "lower",
  ["Superior extensor retinaculum of ankle", "Inferior extensor retinaculum of ankle"],
  "This band keeps extensor tendons close to the front of the ankle.",
  "Look where the shin meets the foot as the knees bend into the backswing."
);
note(
  "lower",
  "Plantaris muscle",
  "A small calf muscle that can assist knee flexion and pointing the foot down.",
  "Follow its long tendon toward the heel. This muscle is absent in some people."
);
note(
  "lower",
  "Extensor digitorum brevis",
  "A short muscle on top of the foot that helps straighten several toes.",
  "The replay preserves a fixed foot shape throughout the drive."
);
note(
  "lower",
  "Flexor digitorum brevis",
  "Helps bend the four smaller toes on the sole of the foot.",
  "The fixed toe position illustrates stance without measuring pressure."
);
note(
  "lower",
  ["Medial head of flexor hallucis brevis", "Lateral head of flexor hallucis brevis"],
  "Helps bend the big toe at its base.",
  "Locate it near the ball of the planted foot. Pressure there is unknown."
);

// Trunk, neck and breathing
note(
  "abdomen",
  "Rectus abdominis muscle",
  "Flexes the trunk, drawing the rib cage toward the pelvis.",
  "Compare the trunk line at the hinge and finish. Forward tilt can come from the hips."
);
note(
  "abdomen",
  ["External abdominal oblique muscle", "Internal abdominal oblique muscle"],
  "Helps turn and side-bend the trunk.",
  "Trace the diagonal fibres between ribs and pelvis. The two-hand replay assumes a symmetric grip."
);
note(
  "abdomen",
  "Transversus abdominis muscle",
  "Compresses the abdomen through a deep layer of the abdominal wall.",
  "Its fibres wrap across the abdomen. A side view cannot measure bracing or pressure."
);
note(
  "abdomen",
  "Linea alba",
  "This connective seam joins the two sides of the abdominal wall.",
  "Use the seam to locate the front midline between rib cage and pelvis during the hinge."
);
note(
  "abdomen",
  "Quadratus lumborum muscle",
  "Links the pelvis to the lowest rib and lumbar spine and helps side-bend the trunk.",
  "The changing angle in side view shows forward tilt. It cannot isolate side bending."
);
note(
  "abdomen",
  "Diaphragm",
  "Contracts and descends to expand the chest during inhalation.",
  "The animation moves the chest with the trunk. It does not record the rhythm of breathing."
);
note(
  "abdomen",
  "External intercostal muscles",
  "Help raise the ribs during inhalation.",
  "The rib cage moves as a unit here. Its angle tracks torso movement."
);
note(
  "abdomen",
  "Internal intercostal muscles",
  "Fibres between the bony ribs can help lower them during forced exhalation.",
  "The model does not animate the breath. Watch the whole rib cage follow the trunk."
);
note(
  "back",
  [
    "Iliocostalis lumborum muscle",
    "Iliocostalis thoracis muscle",
    "Longissimus thoracis muscle",
    "Spinalis thoracis muscle"
  ],
  "Part of the erector spinae group, which extends the spine and can resist forward bending.",
  "Watch the torso tip as the hips fold. Its angle cannot show how far each vertebra moves."
);
note(
  "back",
  ["Multifidus lumborum muscle", "Multifidus thoracis muscle", "Multifidus colli muscle"],
  "These short, deep fibres span vertebrae and help control spinal movement.",
  "The replay moves several vertebrae together. It cannot assess control at a single level."
);
note(
  "back",
  ["Semispinalis colli muscle", "Semispinalis thoracis muscle"],
  "Helps extend the spine when the two sides act together.",
  "Look along the back of the trunk as it rises. The model cannot resolve individual spinal joints."
);
note(
  "back",
  [
    "Splenius capitis muscle",
    "Splenius colli muscle",
    "Longissimus capitis muscle",
    "Longissimus colli muscle",
    "Iliocostalis colli muscle",
    "Spinalis colli muscle",
    "Spinalis capitis muscle"
  ],
  "Helps extend the head or neck when both sides act together.",
  "Follow the head relative to the shoulders as the torso comes up from the hinge."
);
note(
  "back",
  "Sternocleidomastoid muscle",
  "Turns the face toward the opposite side and helps flex the neck.",
  "Trace its path from behind the ear toward the chest as the torso changes angle."
);
note(
  "back",
  ["Scalenus anterior muscle", "Scalenus medius muscle", "Scalenus posterior muscle"],
  "Helps bend the neck to one side and can assist deep inhalation.",
  "Locate it beside the neck. The replay cannot determine how the lifter breathes."
);

// Shoulder and arm
note(
  "upper",
  "Latissimus dorsi muscle",
  "Extends the upper arm and draws it toward the trunk.",
  "Watch the upper arm come back toward the ribs as the hands travel into the backswing."
);
note(
  "upper",
  "Clavicular part of deltoid muscle",
  "The front part of the deltoid helps bring the upper arm forward.",
  "Compare the start of the hip drive with the rise of the upper arm toward shoulder height."
);
note(
  "upper",
  "Acromial part of deltoid muscle",
  "The middle deltoid lifts the upper arm away from the side of the body.",
  "Turn to the front view. The two-hand grip keeps the hands close as the arms rise forward."
);
note(
  "upper",
  "Scapular spinal part of deltoid muscle",
  "The rear deltoid can move the upper arm backward.",
  "Use the side view to follow the arm as it comes back toward the trunk."
);
note(
  "upper",
  [
    "Clavicular head of pectoralis major muscle",
    "Sternocostal head of pectoralis major muscle",
    "Abdominal part of pectoralis major muscle"
  ],
  "Helps draw the upper arm toward the body and rotate it inward.",
  "Follow the chest fibres to the upper arm. A two-hand grip brings both arms toward the midline."
);
note(
  "upper",
  "Pectoralis minor muscle",
  "Runs from the ribs to the shoulder blade and can draw it forward and down.",
  "The model moves the shoulder blade with the trunk, so its independent motion is missing."
);
note(
  "upper",
  "Serratus anterior muscle",
  "Helps the shoulder blade glide forward around the rib cage.",
  "Trace its attachments along the ribs. Independent shoulder blade motion is outside this model."
);
note(
  "upper",
  "Descending part of trapezius muscle",
  "Upper trapezius fibres help raise the shoulder blade.",
  "Compare the shoulder and ear at the finish. Their separation cannot tell you muscle effort."
);
note(
  "upper",
  "Transverse part of trapezius muscle",
  "Middle trapezius fibres draw the shoulder blade toward the spine.",
  "Look from behind as the hands rise. The replay does not independently track the shoulder blades."
);
note(
  "upper",
  "Ascending part of trapezius muscle",
  "Lower trapezius fibres help draw the shoulder blade down.",
  "Find the fibres running up toward the shoulder blade. Their colour cannot reveal tension."
);
note(
  "upper",
  ["Rhomboid major muscle", "Rhomboid minor muscle"],
  "Draws the shoulder blade toward the spine.",
  "Look between the shoulder blade and spine. The replay cannot show scapular control."
);
note(
  "upper",
  "Subclavius muscle",
  "Connects the first rib and collarbone and helps steady the collarbone.",
  "Follow the collarbone toward the shoulder where the arm swings forward."
);
note(
  "upper",
  "Supraspinatus muscle",
  "Part of the rotator cuff. It helps lift the arm away from the body.",
  "Look above the ridge on the shoulder blade. A wrist path cannot isolate rotator cuff activity."
);
note(
  "upper",
  "Infraspinatus muscle",
  "This rotator cuff muscle turns the upper arm outward.",
  "Find it below the ridge of the shoulder blade. The side view cannot resolve this rotation."
);
note(
  "upper",
  "Teres minor muscle",
  "This small rotator cuff muscle helps turn the upper arm outward.",
  "Look just below infraspinatus as the arm comes forward. Its effort cannot be read from the pose."
);
note(
  "upper",
  "Subscapularis muscle",
  "This rotator cuff muscle turns the upper arm inward.",
  "It lies between the shoulder blade and ribs. The two-hand pose has a preset grip."
);
note(
  "upper",
  "Teres major muscle",
  "Helps move the upper arm back and toward the trunk.",
  "Follow the upper arm toward the torso during the backswing."
);
note(
  "upper",
  "Coracobrachialis muscle",
  "Helps bring the upper arm forward and inward.",
  "From the front, compare the spacing of the shoulders and hands on the two-hand grip."
);
note(
  "upper",
  "Long head of biceps brachii",
  "Crosses the shoulder and elbow. It bends the elbow and helps turn the palm up.",
  "Watch the elbow as the hands rise. The hands can gain height with little elbow bend."
);
note(
  "upper",
  "Short head of biceps brachii",
  "Runs from the shoulder blade to the radius and helps flex the elbow.",
  "Compare the elbow angle with the upper arm’s forward swing as the hands approach the finish."
);
note(
  "upper",
  ["Brachialis muscle", "Brachioradialis muscle"],
  "Bends the elbow by drawing the forearm toward the upper arm.",
  "Follow the elbow through the drive. Compare the small change there with the larger hip motion."
);
note(
  "upper",
  "Long head of triceps brachii",
  "Straightens the elbow and also crosses the shoulder.",
  "Trace the back of the arm as the hands descend. Both elbow and shoulder affect its position."
);
note(
  "upper",
  ["Lateral head of triceps brachii", "Medial head of triceps brachii", "Anconeus muscle"],
  "Helps straighten the elbow.",
  "Watch the elbow as the bell rises. A straight-looking arm gives no measure of muscle tension."
);
note(
  "upper",
  ["Superficial head of pronator teres", "Deep head of pronator teres", "Pronator quadratus"],
  "Turns the forearm so the palm faces down when the elbow is bent.",
  "The example uses an overhand grip. Forearm rotation is preset in the replay."
);
note(
  "upper",
  "Supinator",
  "Turns the forearm so the palm faces up when the elbow is bent.",
  "Compare that action with the overhand grip built into this example."
);

// Wrist and grip
note(
  "upper",
  [
    "Flexor carpi radialis",
    "Humeral head of flexor carpi ulnaris",
    "Ulnar head of flexor carpi ulnaris",
    "Palmaris longus muscle"
  ],
  "Helps bend the wrist toward the palm.",
  "Follow the dotted path. It shows how the wrists travel, without measuring how they bend."
);
note(
  "upper",
  [
    "Extensor carpi radialis longus",
    "Extensor carpi radialis brevis",
    "Humeral head of extensor carpi ulnaris",
    "Ulnar head of extensor carpi ulnaris"
  ],
  "Extends the wrist toward the back of the hand.",
  "Look at the hand where it meets the forearm. Wrist position and grip are fixed on this model."
);
note(
  "upper",
  "Flexor digitorum profundus",
  "Bends the end joints of the four fingers.",
  "Find the fingertips curled around the handle. Their position gives no measure of grip strength."
);
note(
  "upper",
  ["Humero-ulnar head of flexor digitorum superficialis", "Radial head of flexor digitorum superficialis"],
  "Bends the middle joints of the four fingers.",
  "Notice how each finger wraps around the handle. The model uses a fixed example grasp."
);
note(
  "upper",
  ["Extensor digitorum", "Extensor indicis", "Extensor digiti minimi"],
  "Helps straighten the fingers it reaches.",
  "The hand stays curled in this replay. Finger movement is outside the camera analysis."
);
note(
  "upper",
  "Flexor pollicis longus",
  "Bends the tip of the thumb.",
  "Look at the thumb around the handle. Grip shape is illustrative."
);
note(
  "upper",
  ["Extensor pollicis longus", "Extensor pollicis brevis"],
  "Helps straighten the thumb.",
  "Inspect the thumb near the handle. Individual thumb joints are fixed in the model."
);
note(
  "upper",
  "Opponens pollicis muscle",
  "Brings the thumb across the palm toward the fingers.",
  "Compare the direction of the thumb with the fingers in the example grip."
);
note(
  "upper",
  "Flexor retinaculum of wrist",
  "This band forms the roof of the carpal tunnel on the palm side of the wrist.",
  "Locate it where finger flexor tendons enter the hand. The swing path follows the wrists."
);
note(
  "upper",
  "Extensor retinaculum of wrist",
  "Keeps the extensor tendons close to the back of the wrist.",
  "Trace the tendons toward the fingers that wrap around the handle."
);
note(
  "upper",
  ["Abductor pollicis longus", "Abductor pollicis brevis"],
  "Helps move the thumb away from the hand.",
  "Compare the position of the thumb with the fingers in this fixed example grip."
);
note(
  "upper",
  ["Deep head of flexor pollicis brevis", "Superficial head of flexor pollicis brevis"],
  "Bends the thumb at its knuckle.",
  "Follow the thumb toward the handle. The grip stays fixed as the bell rises."
);
note(
  "upper",
  ["Oblique head of adductor pollicis", "Transverse head of adductor pollicis"],
  "Draws the thumb toward the hand.",
  "Look where the thumb meets the fingers. The model cannot measure grip force."
);
note(
  "upper",
  "Lumbrical muscles of hand",
  "Help flex the knuckles while straightening the small joints of the fingers.",
  "The preset grip holds each finger still as the wrists trace the swing."
);
note(
  "upper",
  "Palmar interossei muscles",
  "Draw the fingers toward the middle finger.",
  "Compare finger spacing along the handle. The view illustrates one possible grip."
);
note(
  "upper",
  "Dorsal interossei muscles of hand",
  "Help spread the fingers apart.",
  "The two-hand pose uses fixed finger spacing throughout the swing."
);
note(
  "upper",
  "Abductor digiti minimi of hand",
  "Moves the little finger away from the ring finger.",
  "Look at the outside edge of the grasp. The hand shape is preset."
);
note(
  "upper",
  "Flexor digiti minimi of hand",
  "Bends the little finger at its base.",
  "Look for the outermost knuckle in the example grip."
);
note(
  "upper",
  "Opponens digiti minimi muscle of hand",
  "Helps cup the palm by moving the little-finger side toward the thumb.",
  "The example hand curves around the handle. The replay cannot measure grip pressure."
);

// Skeletal landmarks
note(
  "joints",
  ["Medial meniscus", "Lateral meniscus"],
  "This pad of fibrocartilage helps distribute load between the thigh bone and shin bone.",
  "Watch the knee fold at the hinge. The replay cannot show forces inside the joint."
);
note(
  "joints",
  "Glenoid labrum",
  "This rim of fibrocartilage deepens the shoulder socket.",
  "Find the rim where the upper arm meets the shoulder blade as the hands rise."
);
note(
  "joints",
  "Acetabular labrum",
  "This fibrocartilage rim deepens the hip socket.",
  "Look where the thigh bone turns in the socket during the hinge. The rim stays fixed on this model."
);
note(
  "pelvis",
  "Interpubic disc",
  "A fibrocartilage pad joins the hip bones at the front of the pelvis.",
  "Follow the front of the pelvis as it moves forward during the drive."
);
note(
  "pelvis",
  "Hip bone",
  "The cup-shaped socket of this bone receives the head of the femur.",
  "Follow the socket backward relative to the knee as the model folds into the backswing."
);
note(
  "leg",
  "Femur",
  "The thigh bone links the ball of the hip to the knee.",
  "Compare its direction with the trunk above and shin below to separate hip and knee bend."
);
note(
  "joints",
  "Patella",
  "The kneecap slides over the thigh bone as the quadriceps straighten the knee.",
  "Use it to find the front of the knee. Its glide is simplified in this replay."
);
note(
  "leg",
  "Tibia",
  "The larger shin bone carries weight between the knee and the ankle.",
  "Compare its forward tilt with the backward travel of the hip in side view."
);
note(
  "leg",
  "Fibula",
  "The slender bone beside the tibia forms the outer bump of the ankle.",
  "Look along the outer shin toward the fixed foot as the knee bends."
);
note(
  "leg",
  "Calcaneus",
  "The heel bone supports the rear of the foot and anchors the Achilles tendon.",
  "The model keeps its heels down. Check the original footage for actual heel movement."
);
note(
  "leg",
  "Talus",
  "This bone meets the tibia and fibula at the ankle.",
  "In side view, follow the shin tipping over this joint during the backswing."
);
note(
  "leg",
  [
    "Navicular bone",
    "Cuboid bone",
    "Medial cuneiform bone",
    "Intermediate cuneiform bone",
    "Lateral cuneiform bone"
  ],
  "Part of the midfoot, between the rear of the foot and the metatarsals.",
  "The model holds the midfoot still. The pose cannot show how the foot distributes pressure."
);
note(
  "shoulder",
  "Scapula",
  "The shoulder blade provides the socket for the upper arm.",
  "Follow the arm relative to the shoulder blade. The model attaches the blade to the torso."
);
note(
  "shoulder",
  "Clavicle",
  "The collarbone links the breastbone to the shoulder blade.",
  "Use it to locate the shoulder as the hands rise. Independent collarbone motion is simplified."
);
note(
  "arm",
  "Humerus",
  "The upper arm bone forms joints at the shoulder and elbow.",
  "Watch its angle to the trunk change as the hands rise toward shoulder height."
);
note(
  "arm",
  "Radius",
  "The forearm bone on the thumb side turns around the ulna as the palm rotates.",
  "The example uses a preset overhand grip. Track the wrist end of this bone through the arc."
);
note(
  "arm",
  "Ulna",
  "Its upper end forms the point of the elbow and hinges with the upper arm.",
  "Use this landmark to compare elbow bend at the hinge and finish."
);
note(
  "arm",
  [
    "Capitate bone",
    "Hamate bone",
    "Lunate bone",
    "Pisiform bone",
    "Scaphoid bone",
    "Trapezium bone",
    "Trapezoid bone",
    "Triquetrum bone"
  ],
  "One of the eight small carpal bones between forearm and palm.",
  "The dotted arc follows the wrist as a whole. It cannot show motion of each carpal bone."
);

const digits = ["First", "Second", "Third", "Fourth", "Fifth"];
note(
  "arm",
  digits.map((n) => n + " metacarpal bone"),
  "This palm bone links the wrist and the base of a digit.",
  "Look for the knuckles on the far side of the handle in the example grip."
);
note(
  "leg",
  digits.map((n) => n + " metatarsal bone"),
  "A long bone connecting the midfoot and the base of a toe.",
  "The forefoot stays planted on the model. The animation cannot reveal pressure at the ball of the foot."
);
function phalanges(limb: "hand" | "foot") {
  return digits.flatMap((n, i) =>
    (i === 0 ? ["Proximal", "Distal"] : ["Proximal", "Middle", "Distal"]).map(
      (part) => part + " phalanx of " + n.toLowerCase() + " finger of " + limb
    )
  );
}
note(
  "arm",
  phalanges("hand"),
  "One of the short bones that articulate to bend and straighten a digit.",
  "Trace the curve of the fingers around the handle. The model uses a preset grip."
);
note(
  "leg",
  phalanges("foot"),
  "One of the small bones that form the toes.",
  "Use the toes to find the front of the stance. The model cannot show toe motion or pressure."
);

// Axial skeleton
note(
  "spine",
  "Sacrum",
  "A wedge of fused vertebrae connects the base of the spine to the two hip bones.",
  "Track it with the pelvis as the hips move backward and forward."
);
note(
  "spine",
  "Coccyx",
  "The tailbone sits at the bottom of the spine, just below the sacrum.",
  "Look from the back as the pelvis tips into the hinge. The tailbone follows the pelvis here."
);
note(
  "spine",
  "Atlas C1",
  "The first neck vertebra supports the skull and allows nodding.",
  "Compare the angle of the head and torso. This replay cannot isolate motion at the top of the neck."
);
note(
  "spine",
  "Axis C2",
  "The second neck vertebra provides a pivot for turning the head.",
  "Turning the camera around the model does not reveal the lifter’s neck rotation."
);
const levels = [
  "C3",
  "C4",
  "C5",
  "C6",
  "C7",
  ...Array.from({ length: 12 }, (_, i) => "T" + (i + 1)),
  "L1",
  "L2",
  "L3",
  "L4",
  "L5"
];
note(
  "spine",
  levels.map((level) => "Vertebra " + level),
  "Part of the column of bones that supports the trunk and protects the spinal canal.",
  "Compare the whole trunk at the hinge and finish. The rig cannot track a single vertebra."
);
note(
  "spine",
  ["C2", ...levels].map((level, i) => "Intervertebral disc " + level + "-" + (levels[i] ?? "S1")),
  "A pad of fibrocartilage between adjacent vertebral bodies helps distribute load.",
  "The model shows its location. A trunk angle cannot establish disc compression or shear."
);
const ribs = [...digits, "Sixth", "Seventh", "Eighth", "Ninth", "Tenth", "Eleventh", "Twelfth"];
note(
  "ribs",
  ribs.map((n) => n + " rib"),
  "A curved bone that joins the thoracic spine and helps form the chest wall.",
  "Follow the rib cage as the torso rises. The replay moves the ribs together."
);
note(
  "ribs",
  ribs.slice(0, 10).map((n) => "Costal cartilage of " + n.toLowerCase() + " rib"),
  "A flexible connection at the front of the rib cage allows the chest to expand.",
  "The animation illustrates the swing without simulating breathing."
);
note(
  "ribs",
  ["Manubrium of sternum", "Body of sternum", "Xiphoid process"],
  "Part of the breastbone at the front midline of the chest.",
  "Use this landmark to compare the direction the chest faces at the hinge and finish."
);
note(
  "skull",
  "Occipital bone",
  "Forms the back and base of the skull where it meets the neck.",
  "Compare the base of the skull with the shoulder as the upper body tilts into the hinge."
);
note(
  "skull",
  ["Frontal bone", "Temporal bone", "Parietal bone", "Sphenoid bone", "Ethmoid bone"],
  "Forms part of the bony case surrounding the brain.",
  "Use the head as a landmark relative to the torso. The rig simplifies neck motion."
);
note(
  "skull",
  "Mandible",
  "The lower jaw moves against the temporal bones when the mouth opens and closes.",
  "The jaw moves with the head on this model. A pose estimate cannot show jaw tension."
);
