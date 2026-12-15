import { readSection, writeSection, type SectionSettings } from "./sectionStudy";
import type { AtlasSelection } from "./atlas";
import type { ExplodeRegion } from "./explode";
import { lessons, stepAt } from "./movements";
import { specimenKey, type Specimen } from "./studyFocus";

export const views = { Front: 0, "¾": -1.03, Side: -Math.PI / 2, Back: Math.PI };
export const regions = {
  all: "Whole body",
  shoulders: "Shoulders",
  arms: "Arms",
  torso: "Torso",
  hips: "Hips",
  legs: "Legs"
} satisfies Record<ExplodeRegion, string>;

// Follow a material point or the same joint/pair, even when a different
// layer hides it. A phase focus stays with the pair the user magnified.
export type FocusTarget =
  { part: string } | { group: Specimen; left: boolean; phase: number; isolated: boolean };
export type View = {
  yaw: number;
  pitch: number;
  zoom: number;
  panX?: number;
  panY?: number;
  focus?: FocusTarget;
};
export const home: View = { yaw: views["¾"], pitch: 0.11, zoom: 1 };

// Leave room for the title, layer rail and controls on narrow screens
// without cropping the drawing surface. Touch and projection must use
// the very same optical centre, including in full screen.
export function studyFraming(overhead: boolean, width: number, height: number) {
  const compact = width <= 610 && width < 1.4 * height;
  const vertical = (overhead ? 2.48 : 2.03) / (compact ? 0.77 : 1);
  const horizontal = (1.58 * height) / (width * (compact ? 1.03 : 1));
  return {
    x: compact ? 0.465 : 0.5,
    y: compact ? 0.545 : 0.5,
    span: Math.max(vertical, horizontal)
  };
}

export function readStudy(search: string) {
  const params = new URLSearchParams(search);
  const index = Math.max(
    0,
    lessons.findIndex((m) => m.id === params.get("exercise"))
  );
  const read = (key: string, fallback: number, min = 0, max = 1) => {
    const value = params.get(key);
    return value?.trim() && Number.isFinite(+value) && +value >= min && +value <= max ? +value : fallback;
  };
  const layer = params.get("layer");
  const time = read("at", lessons[index].cover);
  const part = params.get("part");
  const area = params.get("area");
  const region: ExplodeRegion = area && Object.hasOwn(regions, area) ? (area as ExplodeRegion) : "all";
  const left = params.get("side") === "left";
  const pairOnly = params.get("pair") === "1";
  const target = params.get("target") || (params.get("solo") === "1" ? part : null);
  const view: View = {
    yaw: read("yaw", home.yaw, -Math.PI, Math.PI),
    pitch: read("pitch", home.pitch, -0.32, 1.12),
    zoom: read(
      "zoom",
      1,
      0.75,
      part || target ? 48 : params.get("follow") === "cruciate" || params.get("group") === "cruciate" ? 18 : 8
    )
  };
  const panX = read("x", 0, -1.5, 1.5);
  const panY = read("y", 0, -1.5, 1.5);
  if (panX) view.panX = panX;
  if (panY) view.panY = panY;
  const group = params.get("group");
  const track = params.get("follow") || (layer === "dissect" && view.zoom > 1.3 ? group : null);
  if (target) view.focus = { part: target };
  else if (track && specimenKey(track) === track && !params.has("free")) {
    const movement = lessons[index];
    const phase = movement.steps.findIndex((step) => step === stepAt(movement, time));
    view.focus = {
      group: track,
      left: params.get("mirror") === "1" || left,
      phase: Math.floor(read("phase", phase, 0, 3)),
      isolated: params.get("tight") === "1" || pairOnly
    };
  }
  const pair = view.focus && "group" in view.focus ? view.focus : undefined;
  return {
    index,
    layer,
    section: readSection(params, lessons[index].id),
    time,
    cut: read("cut", 0.5),
    spread: read("spread", 0.67),
    region,
    view,
    part,
    isolated: params.get("solo") === "1",
    hideBones: params.get("bones") === "0" && params.get("solo") === "1",
    left: left || !!pair?.left,
    specimen: group ?? pair?.group ?? null,
    pairOnly: pairOnly || !!pair?.isolated,
    trail: params.get("path") === "1",
    pins: params.get("labels") !== "0"
  };
}

export function studyLink(
  origin: string,
  state: {
    index: number;
    layer: string;
    specimen?: string;
    left?: boolean;
    pairOnly?: boolean;
    time: number;
    cut: number;
    spread: number;
    region?: ExplodeRegion;
    section?: SectionSettings;
    view: View;
    selection: AtlasSelection | null;
    trail: boolean;
    pins: boolean;
  }
) {
  const url = new URL("/", origin);
  const p = url.searchParams;
  const round = (n: number) => String(+n.toFixed(5));
  p.set("exercise", lessons[state.index].id);
  p.set("layer", state.layer);
  p.set("at", round(state.time));
  if (state.layer === "slice" && state.section) writeSection(p, state.section);
  if (state.layer === "dissect" && state.specimen && state.specimen !== "phase") {
    p.set("group", state.specimen);
    if (state.left) p.set("side", "left");
  }
  if (state.layer === "dissect" && state.pairOnly) p.set("pair", "1");
  if (state.layer === "peel" && state.cut !== 0.5) p.set("cut", round(state.cut));
  if (state.layer === "explode") {
    if (state.spread !== 0.67) p.set("spread", round(state.spread));
    if (state.region && state.region !== "all") p.set("area", state.region);
  }
  const { yaw, pitch, zoom, panX, panY, focus } = state.view;
  if (yaw !== home.yaw) p.set("yaw", String(Math.atan2(Math.sin(yaw), Math.cos(yaw))));
  if (pitch !== home.pitch) p.set("pitch", round(pitch));
  if (zoom !== 1) p.set("zoom", round(zoom));
  if (panX) p.set("x", round(panX));
  if (panY) p.set("y", round(panY));
  if (focus && "part" in focus) {
    if (focus.part !== state.selection?.name || !state.selection.isolated) p.set("target", focus.part);
  } else if (focus) {
    p.set("follow", focus.group);
    if (focus.group === "phase") p.set("phase", String(focus.phase));
    if (focus.left && !p.has("side")) p.set("mirror", "1");
    if (focus.isolated && !p.has("pair")) p.set("tight", "1");
  } else if (state.layer === "dissect" && zoom > 1.3 && p.has("group")) p.set("free", "1");
  if (state.selection) {
    p.set("part", state.selection.name);
    if (state.selection.isolated) p.set("solo", "1");
    if (state.selection.isolated && state.selection.hideBones) p.set("bones", "0");
  }
  if (state.trail) p.set("path", "1");
  if (!state.pins) p.set("labels", "0");
  return url.href;
}
