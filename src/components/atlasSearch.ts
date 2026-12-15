import type { AtlasPart } from "../lib/atlas";
import { anatomyLabel } from "../lib/anatomyLabels";
import { segmentMembers, segmentTerms } from "../lib/segmentFamilies";

// A structure can span regions. For example, gastrocnemius crosses both
// the knee and ankle. These are ways to find a part, not activity labels.
const regions: [string, ...RegExp[]][] = [
  [
    "Head & neck",
    /atlas c1|axis c2|vertebra c|disc c|colli|capitis|platysma|scalenus|sternocleidomastoid/i,
    /crico|thyroid|hyoid|arytenoid|corniculate|digastric|ethmoid|nasal|nasi|alar cartilage/i,
    /canine|incisor|molar|masseter|mandible|maxilla|bucinator|labii|nasolabialis|\boris/i,
    /frontal|parietal|occipital|sphenoid|lacrimal|palatine|temporal|vomer|zygomatic|epicranial/i,
    /mentalis|procerus|risorius|corrugator|tendinous ring|tarsus|oculi/i,
    /(?:superior|inferior|lateral|medial) (?:oblique|rectus) muscle/i
  ],
  [
    "Trunk",
    /vertebra [tl]|disc [tl]|rib|intercostal|costarum|sternum|xiphoid|thorac|lumborum|rotatores/i,
    /abdomin|diaphragm|linea alba|pyramidalis|trapezius|latissimus|rhomboid|pectoralis|serratus/i
  ],
  [
    "Shoulder",
    /scapul|clav|glenoid|deltoid|trapezius|rhomboid|serratus anterior|latissimus|pectoralis/i,
    /spinatus|teres (major|minor)|coracobrachialis|humerus|biceps brachii|long head of triceps/i
  ],
  [
    "Arm & elbow",
    /humerus|radius|^ulna$|brachii|brachialis|brachioradialis|anconeus|pronator|supinator/i,
    /carpi |digitorum (superficialis|profundus)|pollicis longus|palmaris longus/i,
    /^extensor (indicis|digiti minimi|digitorum$|pollicis)/i
  ],
  [
    "Wrist & hand",
    /wrist|hand|palmar|carpi |metacarpal|pollicis|indicis|radius|^ulna$/i,
    /scaphoid|lunate|pisiform|trapezium|trapezoid|capitate|hamate|triquetrum/i,
    /^extensor (digiti minimi|digitorum$)|digitorum (superficialis|profundus)/i
  ],
  [
    "Hip & pelvis",
    /hip bone|sacrum|coccyx|acetabul|interpubic|inguinal|levator ani|iliacus|psoas|femur/i,
    /gemellus|obturator|piriformis|gluteus|tensor fasciae|quadratus femoris|pectineus/i,
    /adductor (brevis|longus|magnus|minimus)|gracilis|sartorius|rectus femoris/i,
    /long head of biceps femoris|semimembranosus|semitendinosus/i
  ],
  [
    "Thigh & knee",
    /cruciate ligament/i,
    /femur|patell|meniscus|tibia$|fibula$|iliotibial|gracilis|sartorius|rectus femoris|vastus/i,
    /biceps femoris|semimembranosus|semitendinosus|gastrocnemius|popliteus/i,
    /adductor (brevis|longus|magnus|minimus)|tensor fasciae|pectineus/i
  ],
  [
    "Lower leg",
    /^tibia|^fibula|soleus|plantaris|popliteus|gastrocnemius|calcaneal|ankle|fibular retinaculum/i,
    /(?:digitorum|hallucis) longus/i
  ],
  [
    "Ankle & foot",
    /ankle|foot|hallucis|metatarsal|calcane|cuboid|cuneiform|talus|navicular|plantar|plantae/i,
    /fibular retinaculum|digitorum (brevis|longus)|^tibia|^fibula|soleus|gastrocnemius/i
  ]
];

// Search uses everyday names, but the picker always returns the exact
// catalog entry, including its original side and tissue type.
const aliases: [RegExp, string][] = [
  [/biceps femoris|semimembranosus|semitendinosus/i, "hamstrings"],
  [/rectus femoris|vastus/i, "quadriceps quads"],
  [/^gluteus/i, "glutes buttocks"],
  [/^patella$/i, "kneecap knee cap"],
  [/^anterior cruciate ligament$/i, "acl cruciates ligaments"],
  [/^posterior cruciate ligament$/i, "pcl cruciates ligaments"],
  [/^femur$/i, "thighbone thigh bone"],
  [/^tibia$|^tibialis anterior/i, "shin"],
  [/^scapula$/i, "shoulder blade"],
  [/^clavicle$/i, "collarbone collar bone"],
  [/^latissimus dorsi/i, "lats"],
  [/^calcaneal tendon/i, "achilles heel cord"],
  [/^calcaneus/i, "heel bone"],
  [/soleus|gastrocnemius/i, "calf calves"],
  [/fibularis/i, "peroneal"],
  [/abdominal oblique|abdominis/i, "abs core"],
  [/^rectus abdominis/i, "six pack"],
  [/^iliacus|^psoas major/i, "iliopsoas hip flexors"],
  [/iliotibial/i, "it band"],
  [/trapezius/i, "traps upper back"],
  [/^rhomboid/i, "upper back"],
  [/pectoralis/i, "pecs chest"],
  [/deltoid/i, "delts"],
  [/spinatus|subscapularis|teres minor/i, "rotator cuff"],
  [/vertebra|atlas c1|axis c2|sacrum|coccyx/i, "spine backbone"],
  [/^coccyx/i, "tailbone"],
  [/^bucinator/i, "bucinator cheek"],
  [/^vertebra l|lumborum|thoracolumbar/i, "lower back lumbar"],
  [/^vertebra t|thoracis/i, "thoracic upper back"],
  [/sternum/i, "breastbone"],
  [/brachioradialis|pronator|supinator|radius|^ulna$|carpi /i, "forearm"],
  [/pollicis|first finger of hand/i, "thumb"],
  [/hallucis|first finger of foot/i, "big toe"],
  [/finger of foot/i, "toe"],
  [/mandible|masseter|maxilla/i, "jaw"],
  [/canine|incisor|molar/i, "tooth teeth"],
  [/oculi|(?:superior|inferior|lateral|medial) (?:oblique|rectus) muscle/i, "eye"]
];

export function indexPart(part: AtlasPart) {
  const [name, side = "No side"] = part.name.split(" · ");
  const areas = regions
    .filter(([, ...patterns]) => patterns.some((pattern) => pattern.test(name)))
    .map(([area]) => area);
  const terms = aliases.filter(([pattern]) => pattern.test(name)).map(([, alias]) => alias);
  const tissue = part.kind === "bones" ? "Skeleton" : "Soft tissue";
  // Keep the source identifier for picking. Searching the printed digit
  // names prevents a "finger" search from including toes.
  const label = anatomyLabel(part.name).toLowerCase();
  const text = [label, ...areas, ...terms, segmentTerms(part.name)].join(" ").toLowerCase();
  return { part, areas, tissue, side, label, text };
}

export const filters = {
  region: { label: "Region", options: regions.map(([area]) => area) },
  tissue: { label: "Tissue", options: ["Skeleton", "Soft tissue"] },
  side: { label: "Side", options: ["Left", "Right", "No side"] }
};
export const emptyFilters = { region: "", tissue: "", side: "" };

export function matches(
  index: ReturnType<typeof indexPart>[],
  query: string,
  { region, tissue, side }: typeof emptyFilters
) {
  const key = query.trim().toLowerCase();
  // A pasted TotalSegmentator ID is exact. Token search for vertebrae_T1
  // would also include T10, T11 and T12.
  const members = key.includes("_") ? segmentMembers(key) : null;
  const terms = key.match(/[a-z0-9]+/g) ?? [];
  if (!terms.length && key) return [];
  // Put direct matches before related labels so that Enter on “left hip”
  // opens the hip bone and not the first structure around the hip.
  const direct: AtlasPart[] = [];
  const related: AtlasPart[] = [];
  for (const row of index) {
    if (region && !row.areas.includes(region)) continue;
    if (tissue && row.tissue !== tissue) continue;
    if (side && row.side !== side) continue;
    if (members) {
      if (members.includes(row.part.name)) direct.push(row.part);
    } else if (terms.every((term) => row.label.includes(term))) direct.push(row.part);
    else if (terms.every((term) => row.text.includes(term))) related.push(row.part);
  }
  return [...direct, ...related];
}
