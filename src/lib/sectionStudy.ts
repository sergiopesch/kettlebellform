import type { Rig } from "./athleteRig";
import type { SectionAxis, SectionPart } from "./atlasSection";

// Scene X points towards the subject's left, Y up, Z forward.
// Use the default Slicer viewing directions. Screen rows run downwards.
export const planes = {
  y: { label: "Axial", color: "#ff7977", edges: ["R", "L", "A", "P"], travel: ["I", "S"], u: "x", v: "z" },
  x: { label: "Sagittal", color: "#ffd46e", edges: ["A", "P", "S", "I"], travel: ["R", "L"], u: "z", v: "y" },
  z: { label: "Coronal", color: "#79e4a2", edges: ["R", "L", "S", "I"], travel: ["P", "A"], u: "x", v: "y" }
} as const;

export const sites = {
  shoulder: "Shoulder",
  arm: "Upper arm",
  elbow: "Elbow",
  forearm: "Forearm",
  trunk: "Trunk",
  hip: "Hip",
  thigh: "Thigh",
  knee: "Knee",
  calf: "Lower leg"
} as const;
export type Site = keyof typeof sites;
export type Point3 = Record<SectionAxis, number>;
export type SectionSettings = {
  site: Site;
  side: "R" | "L";
  axis: SectionAxis;
  offset: Point3; // Millimetres from the moving landmark, along scene axes.
  cut: "none" | "near" | "far";
  scale: number;
  tissue: "all" | "bones" | "muscles";
  selected?: string;
  track?: string;
};

export type SectionFrame = {
  settings: SectionSettings;
  anchor: Point3;
  cursor: Point3;
  parts: SectionPart[];
};

export const origin = { x: 0, y: 0, z: 0 };
export function initialSection(exercise: string): SectionSettings {
  const site =
    exercise === "press" || exercise === "push"
      ? "shoulder"
      : exercise === "curl" || exercise === "row"
        ? "arm"
        : ["swing", "deadlift", "rdl", "march"].includes(exercise)
          ? "hip"
          : "thigh";
  return { site, side: "R", axis: "y", offset: origin, cut: "none", scale: 1, tissue: "all" };
}

export function sectionAnchor(rig: Rig, { site, side }: SectionSettings): Point3 {
  const knee = rig[`knee${side}`].position;
  const hip = rig[`hip${side}`].position;
  const shoulder = rig[`shoulder${side}`].position;
  const elbow = rig[`elbow${side}`].position;
  switch (site) {
    case "thigh":
      return knee.clone().lerp(hip, 0.45);
    case "calf":
      return knee.clone().lerp(rig[`ankle${side}`].position, 0.36);
    case "knee":
      return knee;
    case "hip":
      return hip;
    case "shoulder":
      return shoulder;
    case "elbow":
      return elbow;
    case "arm":
      return shoulder.clone().lerp(elbow, 0.5);
    case "forearm":
      return elbow.clone().lerp(rig[`wrist${side}`].position, 0.4);
    case "trunk":
      return rig.hips.position.clone().lerp(rig.torso.position, 0.82);
  }
}
export function sectionCursor(anchor: Point3, offset: Point3) {
  return { x: anchor.x + offset.x / 1000, y: anchor.y + offset.y / 1000, z: anchor.z + offset.z / 1000 };
}
export function sectionTitle(settings: SectionSettings) {
  if (settings.track) return settings.track;
  const site = sites[settings.site];
  return settings.site === "trunk" ? site : (settings.side === "R" ? "Right " : "Left ") + site.toLowerCase();
}
export const limitOffset = (mm: number) => Math.round(Math.min(350, Math.max(-350, mm)));
const spans: Record<Site, number> = {
  arm: 0.26,
  forearm: 0.22,
  elbow: 0.23,
  shoulder: 0.36,
  thigh: 0.43,
  knee: 0.29,
  calf: 0.24,
  hip: 0.55,
  trunk: 0.56
};

// Use one transform for rendering, hit testing and the inverse screen →
// cursor mapping. Each axis change passes through the same physical point.
export function mapSpace({ settings, anchor, cursor }: SectionFrame, width: number, height: number) {
  const { axis, scale } = settings;
  const { u, v } = planes[axis];
  const span = (settings.track ? 0.35 : spans[settings.site]) / scale;
  const pixels = Math.min(width, height) / span;
  const sign = axis === "x" ? -1 : 1;
  // Pan only at the edge. Picking a point must not continually move
  // the image under the pointer, including when the plane is rotated.
  const focus = (key: SectionAxis) =>
    cursor[key] - Math.min(0.32 * span, Math.max(-0.32 * span, cursor[key] - anchor[key]));
  const du = focus(u),
    dv = focus(v);
  const sx = (a: number) => width * 0.5 + sign * pixels * (a - du);
  const sy = (b: number) => height * 0.5 - pixels * (b - dv);
  return {
    sx,
    sy,
    pixels,
    x: sx(cursor[u]),
    y: sy(cursor[v]),
    pick(x: number, y: number): Point3 {
      return {
        ...settings.offset,
        [u]: limitOffset(1000 * (du + ((x - width * 0.5) * sign) / pixels - anchor[u])),
        [v]: limitOffset(1000 * (dv - (y - height * 0.5) / pixels - anchor[v]))
      };
    }
  };
}

export function readSection(p: URLSearchParams, exercise: string): SectionSettings {
  const defaults = initialSection(exercise);
  const site = p.get("site"),
    axis = p.get("plane"),
    cut = p.get("clip"),
    tissue = p.get("tissue");
  const scale = Number(p.get("detail"));
  const coords = (p.get("cursor") ?? "").split(",").map((field) => (field.trim() ? Number(field) : NaN));
  const valid = coords.length === 3 && coords.every((n) => Number.isFinite(n) && Math.abs(n) <= 350);
  return {
    site: site && Object.hasOwn(sites, site) ? (site as Site) : defaults.site,
    axis: axis === "x" || axis === "z" ? axis : "y",
    side: p.get("limb") === "L" ? "L" : "R",
    offset: valid
      ? { x: limitOffset(coords[0]), y: limitOffset(coords[1]), z: limitOffset(coords[2]) }
      : origin,
    cut: cut === "near" || cut === "far" ? cut : "none",
    scale: [0.5, 1, 1.5, 2, 3].includes(scale) ? scale : 1,
    tissue: tissue === "muscles" || tissue === "bones" ? tissue : "all",
    selected: p.get("segment") || undefined,
    track: p.get("landmark") || undefined
  };
}
export function writeSection(p: URLSearchParams, s: SectionSettings) {
  p.set("site", s.site);
  p.set("plane", s.axis);
  if (s.side === "L") p.set("limb", "L");
  const { x, y, z } = s.offset;
  if (x || y || z) p.set("cursor", [x, y, z].join(","));
  if (s.cut !== "none") p.set("clip", s.cut);
  if (s.scale !== 1) p.set("detail", String(s.scale));
  if (s.tissue !== "all") p.set("tissue", s.tissue);
  if (s.track) p.set("landmark", s.track);
  if (s.selected) p.set("segment", s.selected);
}
