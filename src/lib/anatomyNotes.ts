import { anatomyLabel } from "./anatomyLabels";

// OpenStax, Anatomy and Physiology 2e. These references support the anatomy.
// The swing observations are prompts to explore a model, never EMG estimates.
const sections = {
  skull: "7-2-the-skull",
  vision: "14-1-sensory-perception",
  airway: "22-1-organs-and-structures-of-the-respiratory-system",
  teeth: "23-3-the-mouth-pharynx-and-esophagus",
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
  const entry = { action, context, source };
  for (const name of typeof names === "string" ? [names] : names) {
    entries.set(name.toLowerCase(), entry);
    const display = anatomyLabel(name);
    if (display !== name) entries.set(display.toLowerCase(), entry);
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
  "Extends the hip and helps turn the thigh outward.",
  "Watch the angle between thigh and trunk open as the hips move forward in the drive."
);
note(
  "lower",
  "Gluteus medius muscle",
  "Moves the thigh sideways and helps keep the pelvis level over the standing leg.",
  "Turn to the back view to see its position above the hip. Stance width is built into the model."
);
note(
  "lower",
  "Gluteus minimus muscle",
  "Abducts the thigh and helps keep the pelvis level when standing on one leg.",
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
  "Runs from femur to fibula and helps bend the knee. It does not cross the hip.",
  "Compare the upper attachments. The long head starts on the pelvis, the short head on the femur."
);
note(
  "lower",
  "Semitendinosus muscle",
  "Extends the hip and bends the knee. Its long tendon reaches the inner shin.",
  "Trace the tendon past the inner knee to where it meets the tendons of gracilis and sartorius."
);
note(
  "lower",
  "Semimembranosus muscle",
  "Extends the hip and bends the knee, attaching to the back of the inner tibia.",
  "Look deep to semitendinosus for its broad upper tendon beside the sitting bone."
);
note(
  "lower",
  "Rectus femoris muscle",
  "The only quadriceps muscle to cross the hip. It flexes the hip and straightens the knee.",
  "Trace it from the pelvis to the kneecap, then compare it with the deeper vastus intermedius."
);
note(
  "lower",
  "Vastus lateralis muscle",
  "The outer quadriceps muscle pulls through the kneecap to straighten the knee.",
  "Watch the angle between thigh and shin open as you move from backswing to finish."
);
note(
  "lower",
  "Vastus medialis muscle",
  "This inner part of the quadriceps straightens the knee.",
  "Follow its lower fibres along the inner edge of the kneecap."
);
note(
  "lower",
  "Vastus intermedius muscle",
  "Lies beneath rectus femoris and straightens the knee.",
  "Compare its path from the thigh bone with rectus femoris, which starts on the pelvis."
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
  "Psoas major",
  "Runs from the lower spine to the thigh bone and helps bend the hip.",
  "Compare its upper attachment with iliacus, which starts inside the pelvis."
);
note(
  "lower",
  "Iliacus muscle",
  "Runs from inside the pelvis to the thigh bone. With psoas major it flexes the hip.",
  "Watch the thigh and trunk draw closer as the hips fold into the backswing."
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
  "Medial head of gastrocnemius",
  "Starts above the inner knee. Helps bend the knee and point the foot downward.",
  "Follow the inner calf toward the heel and compare its path with soleus, which begins below the knee."
);
note(
  "lower",
  "Lateral head of gastrocnemius",
  "Starts above the outer knee. Helps bend the knee and point the foot downward.",
  "Compare the two calf muscle heads as they converge toward the Achilles tendon."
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
  "External abdominal oblique muscle",
  "Helps bend the trunk to the same side and turn it to the opposite side.",
  "Follow the outer layer down and inward from the ribs. The swing model assumes a symmetric grip."
);
note(
  "abdomen",
  "Internal abdominal oblique muscle",
  "Helps turn and bend the trunk to the same side.",
  "Compare its fibre direction with the external oblique immediately above it."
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
  "Pulls the upper arm back and toward the trunk. It can also turn the arm inward.",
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
  "Clavicular head of pectoralis major muscle",
  "Runs from the collarbone to the upper arm and helps lift the arm forward.",
  "Compare its upper fibres with the lower fibres that reach the same upper arm bone."
);
note(
  "upper",
  "Sternocostal head of pectoralis major muscle",
  "Can draw a raised arm back down and pull the upper arm across the chest.",
  "Trace the fibres from the breastbone and rib cartilage toward the front of the shoulder."
);
note(
  "upper",
  "Abdominal part of pectoralis major muscle",
  "Helps draw the upper arm toward the body and rotate it inward.",
  "Follow the chest fibres to the upper arm. A two-hand grip brings both arms toward the midline."
);
note(
  "upper",
  "Pectoralis minor muscle",
  "Runs from the ribs to the shoulder blade and can draw it forward and down.",
  "Find the attachment on the front hook of the shoulder blade. Its motion here is approximate."
);
note(
  "upper",
  "Serratus anterior muscle",
  "Draws the shoulder blade forward and helps it rotate upward as the arm rises.",
  "Follow the slips from the ribs to the inner border of the shoulder blade as the arm rises."
);
note(
  "upper",
  "Descending part of trapezius muscle",
  "Upper trapezius lifts the outer collarbone and helps rotate the shoulder blade upward.",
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
  "Lower trapezius helps draw the shoulder blade down and turn its socket upward.",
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
  "Runs from above the shoulder socket to the radius. Flexes the elbow and turns the palm up.",
  "Watch the elbow as the hands rise. The hands can gain height with little elbow bend."
);
note(
  "upper",
  "Short head of biceps brachii",
  "Starts on the front hook of the shoulder blade. Helps flex the elbow and turn the palm up.",
  "Compare its origin on the coracoid process with the long head above the shoulder socket."
);
note(
  "upper",
  "Brachialis muscle",
  "Bends the elbow by pulling on the ulna, even when the palm faces down.",
  "Find it beneath the biceps and follow it across the front of the elbow."
);
note(
  "upper",
  "Brachioradialis muscle",
  "Bends the elbow, especially with the thumb pointing up.",
  "Follow the long outer forearm muscle toward the thumb side of the wrist."
);
note(
  "upper",
  "Long head of triceps brachii",
  "Straightens the elbow and helps draw the upper arm back at the shoulder.",
  "Find its upper attachment on the shoulder blade. The other two heads start on the upper arm."
);
note(
  "upper",
  "Lateral head of triceps brachii",
  "The outer head runs from the back of the upper arm to the ulna and straightens the elbow.",
  "Compare its upper attachment on the humerus with the long head on the shoulder blade."
);
note(
  "upper",
  "Medial head of triceps brachii",
  "Starts low on the back of the humerus and extends the elbow through the triceps tendon.",
  "Look deep to the long and lateral heads near the back of the elbow."
);
note(
  "upper",
  "Anconeus muscle",
  "A small muscle at the back of the elbow assists triceps in straightening it.",
  "Trace the short path from the outer edge of the humerus to the ulna."
);
note(
  "upper",
  ["Superficial head of pronator teres", "Deep head of pronator teres", "Pronator quadratus"],
  "Turns the forearm so the palm faces down when the elbow is bent.",
  "The swing uses an overhand grip. Forearm rotation is preset in the replay."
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
  "Flexor carpi radialis",
  "Flexes the wrist and draws the hand toward the thumb side.",
  "Trace the tendon toward the thumb side of the handle. Wrist bend is preset."
);
note(
  "upper",
  ["Humeral head of flexor carpi ulnaris", "Ulnar head of flexor carpi ulnaris"],
  "Flexes the wrist and draws the hand toward the little-finger side.",
  "Look for its tendon at the little-finger side of the wrist beside the handle."
);
note(
  "upper",
  "Palmaris longus muscle",
  "Helps flex the wrist and tighten the sheet of connective tissue across the palm.",
  "Look for the thin tendon at the front of the wrist. Some people lack this muscle."
);
note(
  "upper",
  ["Extensor carpi radialis longus", "Extensor carpi radialis brevis"],
  "Extends the wrist and draws the hand toward the thumb side.",
  "Look for the pair of tendons passing along the back of the wrist."
);
note(
  "upper",
  ["Humeral head of extensor carpi ulnaris", "Ulnar head of extensor carpi ulnaris"],
  "Extends the wrist and draws the hand toward the little-finger side.",
  "Look at the hand where it meets the forearm. A replay cannot measure grip force."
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
  "Anterior cruciate ligament",
  "The ACL limits how far the tibia slides forward relative to the femur.",
  "Trace it up and back from the front of the tibia toward the outer femoral condyle."
);
note(
  "joints",
  "Posterior cruciate ligament",
  "The PCL limits how far the tibia slides backward relative to the femur.",
  "Trace it up and forward from the back of the tibia toward the inner femoral condyle."
);
note(
  "joints",
  "Medial meniscus",
  "A crescent of fibrocartilage distributes load on the inner side of the knee.",
  "Look between the femur and tibia. The model cannot show local joint pressure."
);
note(
  "joints",
  "Lateral meniscus",
  "This more circular pad of fibrocartilage shares load on the outer side of the knee.",
  "Compare it with the inner meniscus. Both sit on the tibia, above the fibula."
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
  "The kneecap improves the leverage of the quadriceps as they straighten the knee.",
  "Watch the kneecap follow the groove at the front of the femur. This path is an approximation."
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
  "The swing model keeps its heels down. Check the original footage for actual heel movement."
);
note(
  "leg",
  "Talus",
  "This bone meets the tibia and fibula at the ankle.",
  "In side view, follow the shin tipping over this joint during the backswing."
);
note(
  "leg",
  "Navicular bone",
  "Connects the talus to three cuneiform bones along the inner arch of the foot.",
  "Look just in front of the ankle on the big-toe side of the foot."
);
note(
  "leg",
  "Cuboid bone",
  "Connects the heel to the fourth and fifth metatarsals on the outer edge of the foot.",
  "Follow the outer edge from the heel toward the little toe."
);
note(
  "leg",
  "Medial cuneiform bone",
  "The innermost of three wedge-shaped bones sits behind the first metatarsal.",
  "Follow the first metatarsal back from the big toe toward the arch."
);
note(
  "leg",
  "Intermediate cuneiform bone",
  "The middle wedge fits between the navicular and the base of the second metatarsal.",
  "Find it between the other two cuneiforms at the top of the arch."
);
note(
  "leg",
  "Lateral cuneiform bone",
  "The outermost wedge meets the third metatarsal and lies beside the cuboid.",
  "Look down at the midfoot and compare the three wedges behind the first three toes."
);
note(
  "shoulder",
  "Scapula",
  "The shoulder blade provides the socket for the upper arm.",
  "Compare the socket as the arm rises. This rotation is estimated from the upper arm angle."
);
note(
  "shoulder",
  "Clavicle",
  "The collarbone links the breastbone to the shoulder blade.",
  "Follow its outer end toward the shoulder blade. This model estimates its motion as the arm rises."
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
// Carpal rows, thumb side to little-finger side. The moving wrist is a
// single joint in the replay, so the prompts describe relative location.
note(
  "arm",
  "Scaphoid bone",
  "This boat-shaped carpal meets the radius on the thumb side of the wrist.",
  "Follow the radius to the hand. Compare the scaphoid with the lunate beside it."
);
note(
  "arm",
  "Lunate bone",
  "This crescent-shaped bone lies between the radius and the rounded head of the capitate.",
  "Find it near the centre of the wrist, in the row closest to the forearm."
);
note(
  "arm",
  "Triquetrum bone",
  "This three-sided carpal lies beside the lunate on the little-finger side.",
  "Rotate to the palm side and look for the pisiform sitting on it."
);
note(
  "arm",
  "Pisiform bone",
  "A pea-shaped bone in a wrist flexor tendon sits on the palm side of the triquetrum.",
  "Find the small bump at the heel of the hand on the little-finger side."
);
note(
  "arm",
  "Trapezium bone",
  "Meets the first metacarpal at the saddle joint that lets the thumb cross the palm.",
  "Trace the thumb back to the wrist. The example grip holds this joint in one position."
);
note(
  "arm",
  "Trapezoid bone",
  "A small wedge at the base of the index finger’s metacarpal lies beside the trapezium.",
  "Compare the bones at the base of the thumb and index finger."
);
note(
  "arm",
  "Capitate bone",
  "The largest carpal sits near the centre of the wrist, behind the third metacarpal.",
  "Follow the middle finger toward the wrist to locate its rounded head."
);
note(
  "arm",
  "Hamate bone",
  "The hamate meets the fourth and fifth metacarpals. Its hook projects into the palm.",
  "Look for the hook on the little-finger side of the carpal tunnel."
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
const cervical = ["C3", "C4", "C5", "C6", "C7"];
const thoracic = Array.from({ length: 12 }, (_, i) => "T" + (i + 1));
const lumbar = ["L1", "L2", "L3", "L4", "L5"];
const levels = [...cervical, ...thoracic, ...lumbar];
note(
  "spine",
  cervical.map((level) => "Vertebra " + level),
  "A neck vertebra supporting the head and surrounding the spinal canal.",
  "Compare the head and torso through the hinge. Neck motion is simplified."
);
note(
  "spine",
  thoracic.map((level) => "Vertebra " + level),
  "A spinal bone that connects to the ribs at the back of the chest.",
  "Follow a rib back toward the spine. The model moves the chest as one unit."
);
note(
  "spine",
  lumbar.map((level) => "Vertebra " + level),
  "A large weight-bearing spinal bone between the rib cage and pelvis.",
  "Watch the pelvis and trunk tilt. The rig cannot track a single vertebra."
);
note(
  "spine",
  ["C2", ...levels].map((level, i) => "Intervertebral disc " + level + "-" + (levels[i] ?? "S1")),
  "A soft core and tough outer ring help distribute load between vertebral bodies.",
  "The model shows its location. A trunk angle cannot establish disc compression or shear."
);
const ribs = [...digits, "Sixth", "Seventh", "Eighth", "Ninth", "Tenth", "Eleventh", "Twelfth"];
note(
  "ribs",
  ribs.slice(0, 7).map((n) => n + " rib"),
  "This rib joins the spine at the back and links to the breastbone through its own cartilage.",
  "Follow its curve around the chest as the torso rises."
);
note(
  "ribs",
  ribs.slice(7, 10).map((n) => n + " rib"),
  "This rib connects to the breastbone indirectly through the cartilage of the rib above.",
  "Look at the sloping edge of the lower rib cage just above the abdomen."
);
note(
  "ribs",
  ribs.slice(10).map((n) => n + " rib"),
  "A floating rib attaches to the spine with a free end in the abdominal wall.",
  "Find the shorter ribs at the back of the waist, above the pelvis."
);
note(
  "ribs",
  ribs.slice(0, 10).map((n) => "Costal cartilage of " + n.toLowerCase() + " rib"),
  "A flexible connection at the front of the rib cage allows the chest to expand.",
  "The animation illustrates the swing without simulating breathing."
);
note(
  "ribs",
  "Manubrium of sternum",
  "The broad upper end of the breastbone meets both collarbones.",
  "Trace each collarbone from this central point out toward the shoulder."
);
note(
  "ribs",
  "Body of sternum",
  "The long central portion of the breastbone anchors cartilage from several ribs.",
  "Use this landmark to compare the direction the chest faces at the hinge and finish."
);
note(
  "ribs",
  "Xiphoid process",
  "The small lower tip of the breastbone sits where the ribs form an arch.",
  "Look at the midpoint of the arch above the abdominal wall."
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

// Shoulder, palm and trunk landmarks
note(
  "upper",
  "Levator scapulae",
  "Lifts the upper inner corner of the shoulder blade toward the neck.",
  "Look from behind at its path toward the upper neck. The replay cannot measure a shrug."
);
note(
  "upper",
  "Palmar aponeurosis",
  "This tough sheet of connective tissue fans out from the wrist across the palm.",
  "Compare the broad sheet under the handle with the narrow tendons entering the fingers."
);
note(
  "upper",
  "Superficial transverse metacarpal ligament",
  "Connective fibres cross the palm near the bases of the fingers.",
  "Find the band running across the hand where the fingers curl around the handle."
);
note(
  "back",
  [
    "Anterior layer of thoracolumbar fascia",
    "Middle layer of thoracolumbar fascia",
    "Posterior layer of thoracolumbar fascia"
  ],
  "One of the sheets of connective tissue surrounding the deep muscles of the lower back.",
  "Compare the layers around the spine as the trunk tilts. Their shape cannot show tissue tension."
);
note(
  "back",
  ["Interspinales colli muscles", "Interspinales thoracis muscles", "Interspinales lumborum muscles"],
  "Short muscles link the rear projections of adjacent vertebrae and assist spinal extension.",
  "Find these near the midline. The animation groups several vertebrae together."
);
note(
  "back",
  [
    "Dorsal parts of lateral intertransversarii lumborum muscles",
    "Ventral parts of lateral intertransversarii lumborum muscles"
  ],
  "Link adjacent lumbar vertebrae at the sides and help steady the lower spine.",
  "Compare their position with the interspinales closer to the midline."
);
note(
  "back",
  "Rotatores",
  "These deep muscles run diagonally between nearby vertebrae and help steady the spine.",
  "Look along the spine from behind. The model cannot resolve rotation at each level."
);
note(
  "abdomen",
  "Innermost intercostal muscles",
  "The deepest of three muscle layers between the ribs helps move the chest wall.",
  "Compare the three layers between adjacent ribs. The replay moves the rib cage as a unit."
);
note(
  "abdomen",
  "Transversus thoracis muscle",
  "Runs from the inside of the breastbone to the cartilage of several ribs.",
  "Look behind the breastbone at the front of the chest. The replay omits breathing motion."
);
note(
  "abdomen",
  ["Levatores breves costarum", "Levatores longi costarum"],
  "Small muscles running from the spine to the ribs can help raise the ribs.",
  "The shorter slips reach the next rib below, while the longer slips cross an extra rib."
);
note(
  "abdomen",
  "Serratus posterior superior muscle",
  "A thin muscle extending from the lower neck and upper back to the upper ribs.",
  "Find the upper ribs behind the shoulder blades and trace the fibres toward the spine."
);
note(
  "abdomen",
  "Serratus posterior inferior muscle",
  "Spans the lower back and the four lowest ribs.",
  "Compare its position at the base of the rib cage with serratus posterior superior."
);
note(
  "abdomen",
  "Pyramidalis muscle",
  "This small triangular muscle can tighten the midline seam of the abdominal wall.",
  "Look just above the pubic bone. This muscle varies between people."
);
note(
  "abdomen",
  "Inguinal ligament",
  "A band of connective tissue runs from the front of the hip bone to the pubic bone.",
  "Locate the crease between the abdomen and the thigh as the model bends at the hip."
);
note(
  "abdomen",
  "Tendinous arch of levator ani",
  "This thickening of fascia provides an attachment for part of the pelvic floor.",
  "Trace it along the inside of the pelvis. The animation cannot assess pelvic floor function."
);

// Knee, lower leg and small structures of the foot
note(
  "lower",
  "Adductor minimus",
  "This short upper part of the adductor group helps draw the thigh inward.",
  "Look high on the inner thigh beside adductor magnus. The model uses a preset stance."
);
note(
  "lower",
  "Popliteus muscle",
  "Helps unlock the straight knee to begin bending it.",
  "Look behind the knee as it starts to bend. The replay simplifies rotation of the shin."
);
note(
  "joints",
  "Medial patellar retinaculum",
  "Fibrous tissue on the inside of the knee helps steady the kneecap.",
  "Compare the bands on either side of the kneecap as the knee bends."
);
note(
  "joints",
  "Lateral patellar retinaculum",
  "Fibrous tissue on the outside of the knee helps steady the kneecap.",
  "Look where the band meets the outer edge of the kneecap. The model simplifies its glide."
);
note(
  "lower",
  "Fibularis tertius muscle",
  "Helps lift the front of the foot and turn the sole outward.",
  "Find its tendon at the outer edge of the foot. Some people lack this muscle."
);
note(
  "lower",
  "Flexor retinaculum of ankle",
  "This band holds tendons close to the inner ankle behind the end of the tibia.",
  "Look behind the inner ankle bump as the shin tips forward over the foot."
);
note(
  "lower",
  ["Superior fibular retinaculum", "Inferior fibular retinaculum"],
  "A connective band guides the fibularis tendons around the outer ankle.",
  "Follow the tendons from behind the outer ankle bump toward the foot."
);
note(
  "leg",
  "Sesamoid bones of foot",
  "Small bones embedded in tendons beneath the base of the big toe.",
  "Locate them at the ball of the foot. Their position cannot reveal pressure on the sole."
);
note(
  "leg",
  "Superficial transverse metatarsal ligament",
  "A band of connective tissue runs across the forefoot near the bases of the toes.",
  "Trace it across the ball of the planted foot."
);
note(
  "lower",
  "Abductor hallucis",
  "Draws the big toe away from the second toe and helps bend it at its base.",
  "Follow the inside edge of the foot from heel to big toe."
);
note(
  "lower",
  ["Oblique head of adductor hallucis", "Transverse head of adductor hallucis"],
  "Pulls the big toe toward the second toe.",
  "Find the two heads approaching the big toe from different directions under the forefoot."
);
note(
  "lower",
  "Extensor hallucis brevis",
  "This short muscle lifts the big toe at its base.",
  "Follow it across the top of the foot. The model holds the toes in place."
);
note(
  "lower",
  "Abductor digiti minimi of foot",
  "Draws the little toe away from the fourth toe.",
  "Trace it along the outer edge of the foot from the heel."
);
note(
  "lower",
  "Flexor digiti minimi of foot",
  "Bends the little toe where it meets the foot.",
  "Look beneath the outer side of the ball of the foot."
);
note(
  "lower",
  "Opponens digiti minimi muscle of foot",
  "A variable muscle alongside the fifth metatarsal on the little-toe side of the foot.",
  "Locate it on the outer edge of the sole beside the little toe flexor."
);
note(
  "lower",
  "Quadratus plantae muscle",
  "Assists the long toe flexor in bending the four smaller toes.",
  "Look for this deep muscle running from the heel to the long flexor tendon."
);
note(
  "lower",
  "Lumbrical muscles of foot",
  "Bend the four smaller toes at their bases and help straighten their other joints.",
  "Compare the small muscles near the toes with the longer tendons running along the sole."
);
note(
  "lower",
  "Dorsal interossei muscles of foot",
  "Spread the middle toes away from the line of the second toe.",
  "Find these muscles in the spaces between the long bones of the foot."
);
note(
  "lower",
  "Plantar interossei muscles",
  "Draw the third, fourth and fifth toes toward the second toe.",
  "Compare their position on the sole with the dorsal interossei above them."
);

// Neck and throat
note(
  "back",
  "Longus colli muscle",
  "Runs along the front of the neck vertebrae and helps flex the neck.",
  "Trace its course along the spine. The replay cannot measure motion at each neck joint."
);
note(
  "back",
  "Longus capitis muscle",
  "Reaches from the upper neck to the skull and helps tip the head forward.",
  "Compare its upper attachment with longus colli, which stays on the spine."
);
note(
  "back",
  "Rectus anterior capitis muscle",
  "Helps nod the head forward where the skull meets the first neck vertebra.",
  "Find this short muscle in front of the joint beneath the skull."
);
note(
  "back",
  "Rectus lateralis capitis muscle",
  "Helps tilt the head sideways at the top of the neck.",
  "Locate it beside the joint between the skull and the first vertebra."
);
note(
  "back",
  ["Rectus posterior major capitis muscle", "Rectus posterior minor capitis muscle"],
  "A short muscle beneath the back of the skull helps tip the head backward.",
  "Compare the larger muscle reaching the second vertebra with the smaller one reaching the first."
);
note(
  "back",
  "Obliquus inferior capitis muscle",
  "Links the first two neck vertebrae and helps turn the head toward the same side.",
  "Look for the diagonal path between the atlas and axis below the skull."
);
note(
  "back",
  "Obliquus superior capitis muscle",
  "Helps tip the head backward and toward the same side.",
  "Follow it from the first neck vertebra to the back of the skull."
);
note(
  "back",
  "Hyoid bone",
  "This horseshoe-shaped bone supports the tongue and anchors muscles used in swallowing.",
  "Locate it between the lower jaw and the voice box."
);
note(
  "back",
  ["Anterior belly of digastric muscle", "Posterior belly of digastric muscle"],
  "Helps lift the hyoid bone when swallowing.",
  "Trace the two muscle bellies to the tendon beneath the jaw."
);
note(
  "back",
  "Intermediate tendon of digastric muscle",
  "Joins the two bellies of the digastric muscle near the hyoid bone.",
  "Look for the change from muscle to tendon under the jaw."
);
note(
  "back",
  "Geniohyoid muscle",
  "Draws the hyoid bone upward and forward toward the chin.",
  "Look under the tongue near the midline of the jaw."
);
note(
  "back",
  "Mylohyoid muscle",
  "Forms much of the floor of the mouth and raises it during swallowing.",
  "Find the broad sheet just inside the lower jaw."
);
note(
  "back",
  "Stylohyoid muscle",
  "Pulls the hyoid bone upward and backward during swallowing.",
  "Follow its path from the base of the skull toward the throat."
);
note(
  "back",
  "Omohyoid muscle",
  "Runs from the shoulder blade toward the hyoid bone and helps lower it.",
  "Trace its two bellies across the side of the neck."
);
note(
  "back",
  "Sternohyoid muscle",
  "Draws the hyoid bone down toward the breastbone.",
  "Find the narrow strap running up the front of the neck."
);
note(
  "back",
  "Sternothyroid muscle",
  "Pulls the thyroid cartilage of the voice box downward.",
  "Compare its upper attachment with the longer sternohyoid muscle."
);
note(
  "back",
  "Thyrohyoid muscle",
  "Can lower the hyoid bone or raise the voice box.",
  "Look for the short connection above the thyroid cartilage."
);
note(
  "airway",
  ["Oblique part of cricothyroid muscle", "Straight part of cricothyroid muscle"],
  "Helps stretch the vocal folds to raise voice pitch.",
  "Look between the cricoid and thyroid cartilages. The example has no voice or breath data."
);
note(
  "airway",
  "Thyroid cartilage",
  "Shields the front and sides of the voice box.",
  "Look for the broad cartilage below the hyoid bone."
);
note(
  "airway",
  "Cricoid cartilage",
  "Forms a complete ring at the base of the voice box.",
  "Find the ring below the thyroid cartilage at the top of the windpipe."
);
note(
  "airway",
  "Arytenoid cartilage",
  "One of two movable cartilages that position the vocal folds.",
  "Locate the pair at the back of the voice box above the cricoid cartilage."
);
note(
  "airway",
  "Corniculate cartilage",
  "A small cartilage on top of an arytenoid cartilage in the voice box.",
  "Look for the paired tips at the back of the throat."
);

// Facial skeleton and teeth
note(
  "skull",
  "Maxilla",
  "Forms the upper jaw, part of the hard palate and part of the eye socket.",
  "Look above the upper teeth and below the eye."
);
note(
  "skull",
  "Zygomatic bone",
  "The cheekbone forms part of the outer rim of the eye socket.",
  "Trace the arch from the cheek toward the ear."
);
note(
  "skull",
  "Lacrimal bone",
  "A small bone on the inner wall of the eye socket near the tear drainage passage.",
  "Find the narrow bone beside the bridge of the nose."
);
note(
  "skull",
  ["Anterior cells of ethmoid bone", "Middle cells of ethmoid bone", "Posterior cells of ethmoid bone"],
  "Air spaces inside the ethmoid bone lie between the nose and eye socket.",
  "Look for the small spaces along the inner wall of the eye socket."
);
note(
  "skull",
  "Palatine bone",
  "Forms the back of the bony roof of the mouth.",
  "Look behind the upper jaw where the mouth meets the nasal cavity."
);
note(
  "skull",
  "Nasal bone",
  "One of a pair of bones that form the bridge of the nose.",
  "Compare the bony bridge with the cartilage closer to the tip."
);
note(
  "skull",
  "Vomer",
  "Forms the lower back part of the wall dividing the nasal cavity.",
  "Find this thin bone along the midline above the roof of the mouth."
);
note(
  "skull",
  "Inferior nasal concha bone",
  "A curved bone inside the nose increases the surface area exposed to incoming air.",
  "Locate the lowest bony shelf on the side wall of the nasal cavity."
);
note(
  "airway",
  "Nasal septal cartilage",
  "Forms the flexible front portion of the wall between the nasal passages.",
  "Look in the midline, just in front of the bony septum."
);
note(
  "airway",
  "Lateral process of nasal septal cartilage",
  "Supports the side of the nose below the bony bridge.",
  "Compare the cartilage supporting the nose with the nasal bones above it."
);
note(
  "airway",
  "Major alar cartilage",
  "Supports the nasal tip and the rim of the nostril.",
  "Locate the curved cartilage around the nostril."
);

for (const jaw of ["Upper", "Lower"]) {
  const context =
    jaw === "Upper"
      ? "Follow the upper teeth along the maxilla. The model keeps the bite fixed."
      : "Follow the lower teeth along the mandible. Jaw tension cannot be seen in the replay.";
  note(
    "teeth",
    [jaw + " medial incisor", jaw + " lateral incisor"],
    "A sharp front tooth used for cutting food.",
    context
  );
  note("teeth", jaw + " canine", "A pointed tooth beside the incisors helps tear food.", context);
  note(
    "teeth",
    [jaw + " first premolar", jaw + " second premolar"],
    "A tooth between the canine and molars helps crush food.",
    context
  );
  note(
    "teeth",
    [jaw + " first molar tooth", jaw + " second molar tooth"],
    "A broad back tooth with a surface suited to grinding food.",
    context
  );
}

// Eye, jaw and facial landmarks. The replay has no expression or gaze data.
const gaze = "Compare the muscle paths around the eye. The replay moves the head without tracking gaze.";
note("back", "Superior rectus muscle", "Helps aim the eye upward.", gaze);
note("back", "Inferior rectus muscle", "Helps aim the eye downward.", gaze);
note("back", "Medial rectus muscle", "Turns the eye toward the nose.", gaze);
note("back", "Lateral rectus muscle", "Turns the eye away from the nose.", gaze);
note(
  "back",
  "Superior oblique muscle",
  "Rotates the eye and helps lower the gaze when looking inward.",
  gaze
);
note(
  "back",
  "Inferior oblique muscle",
  "Rotates the eye and helps raise the gaze when looking inward.",
  gaze
);
note("back", "Common tendinous ring", "Anchors the four rectus muscles at the back of the eye socket.", gaze);
note(
  "vision",
  "Trochlea of superior oblique muscle",
  "A small pulley redirects the superior oblique tendon inside the eye socket.",
  "Look near the upper inner corner of the eye socket."
);
note(
  "vision",
  ["Superior tarsus", "Inferior tarsus"],
  "A firm plate of connective tissue helps the eyelid keep its shape.",
  "Find the plates along the upper and lower lids."
);
note(
  "back",
  "Orbital part of orbicularis oculi",
  "Helps squeeze the eyelids shut.",
  "Trace the outer ring of muscle around the eye socket."
);
note(
  "back",
  "Palpebral part of orbicularis oculi",
  "Closes the eyelids gently during blinking.",
  "Compare the fibres in the lids with the larger ring around the eye."
);
note(
  "back",
  ["Superficial part of masseter", "Deep part of masseter"],
  "Raises the lower jaw to close the mouth.",
  "Locate the muscle between the cheek arch and jaw. The replay cannot show clenching."
);
note(
  "back",
  "Temporalis muscle",
  "Helps close the jaw and draw it backward.",
  "Follow the fan of fibres at the temple down to the lower jaw."
);

const scalp = "Look at the sheet over the skull that connects the forehead and the back of the scalp.";
note("back", "Frontalis muscle", "Raises the eyebrows and wrinkles the forehead.", scalp);
note("back", "Occipitalis muscle", "Draws the scalp backward.", scalp);
note(
  "back",
  "Epicranial aponeurosis",
  "A broad tendon joins the front and back parts of the scalp muscle.",
  scalp
);
note(
  "back",
  "Temporoparietalis muscle",
  "A thin layer of muscle lies above the ear on the side of the scalp.",
  scalp
);

const expression = "Trace the fibres toward the skin. The replay holds the facial expression fixed.";
note("back", "Corrugator supercilii", "Draws the eyebrows inward and down.", expression);
note("back", "Procerus muscle", "Wrinkles the skin over the bridge of the nose.", expression);
note("back", "Depressor septi nasi", "Helps pull the front of the nasal septum down.", expression);
note("back", "Nasalis muscle", "Changes the width of the nostril.", expression);
note("back", "Orbicularis oris muscle", "Closes and purses the lips.", expression);
note("back", "Depressor anguli oris", "Draws the corner of the mouth downward.", expression);
note("back", "Depressor labii inferioris", "Lowers the bottom lip.", expression);
note("back", "Mentalis muscle", "Pushes the lower lip forward and wrinkles the chin.", expression);
note("back", "Levator anguli oris", "Lifts the corner of the mouth.", expression);
note("back", "Levator labii superioris", "Raises the upper lip.", expression);
note("back", "Levator nasolabialis", "Helps lift the upper lip alongside the nose.", expression);
note("back", "Zygomaticus major muscle", "Pulls the corner of the mouth up and outward.", expression);
note("back", "Zygomaticus minor muscle", "Draws the upper lip toward the cheekbone.", expression);
note("back", "Risorius muscle", "Pulls the corner of the mouth sideways.", expression);
note("back", "Platysma", "Tenses the skin over the front and sides of the neck.", expression);
// The atlas label is spelled with one c.
note(
  "back",
  "Bucinator",
  "The buccinator compresses the cheek and helps keep food between the teeth.",
  expression
);
