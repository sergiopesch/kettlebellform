import type { AtlasSelection } from "./atlas";
import { lessons } from "./movements";
export const views = { Front: 0, "¾": -1.03, Side: -Math.PI / 2, Back: Math.PI };
export type View = { yaw: number; pitch: number; zoom: number };
export const home: View = { yaw: views["¾"], pitch: 0.11, zoom: 1 };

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
  return {
    index,
    layer: params.get("layer"),
    time: read("at", lessons[index].cover),
    cut: read("cut", 0.5),
    spread: read("spread", 0.67),
    view: {
      yaw: read("yaw", home.yaw, -Math.PI, Math.PI),
      pitch: read("pitch", home.pitch, -0.32, 1.12),
      zoom: read("zoom", 1, 0.75, params.has("part") ? 48 : params.get("layer") === "dissect" ? 8 : 1.8)
    },
    part: params.get("part"),
    isolated: params.get("solo") === "1",
    hideBones: params.get("bones") === "0" && params.get("solo") === "1",
    left: params.get("side") === "left",
    specimen: params.get("group"),
    pairOnly: params.get("pair") === "1",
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
  if (state.layer === "dissect" && state.specimen && state.specimen !== "phase") {
    p.set("group", state.specimen);
    if (state.left) p.set("side", "left");
  }
  if (state.layer === "dissect" && state.pairOnly) p.set("pair", "1");
  if (state.layer === "peel" && state.cut !== 0.5) p.set("cut", round(state.cut));
  if (state.layer === "explode" && state.spread !== 0.67) p.set("spread", round(state.spread));
  const { yaw, pitch, zoom } = state.view;
  if (yaw !== home.yaw) p.set("yaw", String(Math.atan2(Math.sin(yaw), Math.cos(yaw))));
  if (pitch !== home.pitch) p.set("pitch", round(pitch));
  if (zoom !== 1) p.set("zoom", round(zoom));
  if (state.selection) {
    p.set("part", state.selection.name);
    if (state.selection.isolated) p.set("solo", "1");
    if (state.selection.isolated && state.selection.hideBones) p.set("bones", "0");
  }
  if (state.trail) p.set("path", "1");
  if (!state.pins) p.set("labels", "0");
  return url.href;
}
