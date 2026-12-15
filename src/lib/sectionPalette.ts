import type { SectionPart } from "./atlasSection";

// Stable tissue swatches for the 3D cut face and the linked 2D map.
// Adjacent structures separate by tone. These are illustrative colours.
const muscle = ["#cc6051", "#b94944", "#e07e64", "#a2444a", "#cd5060", "#ac4840", "#dd716d", "#c64f48"];
const bone = ["#eadbb7", "#f3e4cb", "#d8c39f", "#f6d5a5"];
export function sectionColor(part: Pick<SectionPart, "kind" | "name" | "id">): string {
  if (part.name.startsWith("Anterior cruciate ligament")) return "#b1ee56";
  if (part.name.startsWith("Posterior cruciate ligament")) return "#75bfef";
  if (part.kind === "bones" && /disc|cartilage|meniscus|labrum/i.test(part.name)) return "#8bcdca";
  const list = part.kind === "bones" ? bone : muscle;
  return list[(part.id * 3) % list.length];
}
