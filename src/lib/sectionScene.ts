import { Plane, Vector3, type Scene } from "three";
import type { createAtlas, decodeAtlas } from "./atlas";
import type { Rig } from "./athleteRig";
import { createSectionSampler } from "./atlasSection";
import { createSlicePlane } from "./slicePlane";
import {
  sectionAnchor,
  sectionCursor,
  planes,
  sectionTitle,
  type SectionFrame,
  type SectionSettings
} from "./sectionStudy";
import { sectionExport } from "./sectionExport";
import { paintSection } from "./paintSection";
import { stepAt, type Movement } from "./movements";

export function createSectionScene(
  scene: Scene,
  atlas: ReturnType<typeof decodeAtlas>,
  body: ReturnType<typeof createAtlas>
) {
  const plane = createSlicePlane(scene);
  const sample = createSectionSampler(atlas, body.group);
  const clip = new Plane();
  let frame: SectionFrame | undefined;
  function update(rig: Rig, s: SectionSettings) {
    const { axis, selected } = s;
    const anchor = (s.track && body.landmark(s.track)) || sectionAnchor(rig, s);
    const cursor = sectionCursor(anchor, s.offset);
    const clipOn = s.cut !== "none";
    if (clipOn) {
      const normal = new Vector3();
      normal[axis] = s.cut === "near" ? 1 : -1;
      clip.set(normal, -normal[axis] * cursor[axis]);
    }
    body.reveal(clipOn ? clip : null, clipOn);
    const all = sample(axis, cursor[axis]);
    const parts = s.tissue === "all" ? all : all.filter((part) => part.kind === s.tissue);
    frame = { settings: s, anchor, cursor, parts };
    const { u, v, color } = planes[axis];
    // A stable plane extent for each axis, even when a hand enters the section.
    const center = { x: 0, y: 0.94, z: 0.04, [axis]: cursor[axis] };
    const width = axis === "x" ? 1.55 : 1.45;
    const height = axis === "y" ? 1.44 : 1.93;
    let rx = Math.max(Math.abs(cursor[u] - center[u]), width / 2),
      ry = Math.max(Math.abs(cursor[v] - center[v]), height / 2);
    for (const part of all)
      for (const { points } of part.contours) {
        for (let i = 0; i < points.length; i += 2) {
          rx = Math.max(rx, Math.abs(points[i] - center[u]) + 0.025);
          ry = Math.max(ry, Math.abs(points[i + 1] - center[v]) + 0.025);
        }
      }
    // The 3D cut face stays complete while the map can filter tissues.
    const geometry = {
      axis,
      center,
      cursor,
      width: 2 * rx,
      height: 2 * ry,
      color,
      parts: all,
      selected,
      cut: clipOn
    };
    plane.update(geometry);
  }
  function sheet(movement: Movement, time: number) {
    const data = frame;
    if (!data) return;
    const settings = data.settings;
    const { label, color } = planes[settings.axis];
    return (canvas: HTMLCanvasElement) =>
      sectionExport(canvas, {
        title: movement.title,
        phase: stepAt(movement, time)[1],
        seconds: time * movement.seconds,
        target: sectionTitle(settings),
        plane: label,
        color,
        selected: data.parts.some((p) => p.name === settings.selected) ? settings.selected : undefined,
        count: data.parts.length,
        draw: (map) => paintSection(map, data)
      });
  }
  return {
    update,
    get: () => frame,
    sheet,
    hide() {
      if (frame) {
        frame = undefined;
        plane.update();
      }
    },
    dispose: plane.dispose
  };
}
