// Keep the original atlas identifiers for selection, shared links and source
// correspondence. Use familiar digit names in the interface and exports.
const hand = ["thumb", "index finger", "middle finger", "ring finger", "little finger"];
const foot = ["big toe", "second toe", "third toe", "fourth toe", "little toe"];
const ordinals = ["first", "second", "third", "fourth", "fifth"];

export function anatomyLabel(name: string): string {
  if (name.startsWith("Bucinator")) return name.replace(/^Bucinator\b/, "Buccinator");
  return name.replace(
    /^(Proximal|Middle|Distal) phalanx of (first|second|third|fourth|fifth) finger of (hand|foot)\b/,
    (_, part: string, ordinal: string, limb: string) => {
      const digits = limb === "hand" ? hand : foot;
      return part + " phalanx of " + digits[ordinals.indexOf(ordinal)];
    }
  );
}
