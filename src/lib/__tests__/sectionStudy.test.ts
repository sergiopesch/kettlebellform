/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { expect, it } from "vitest";
import { decodeAtlas } from "../atlas";
import { movementRig } from "../movementRig";
import { lessons } from "../movements";
import {
  initialSection,
  mapSpace,
  planes,
  sectionAnchor,
  sectionCursor,
  sectionTitle,
  type SectionSettings
} from "../sectionStudy";
import { home, readStudy, studyLink } from "../studyLink";

it("starts each lesson at its teaching site with a centred axial section", () => {
  const presets = Object.fromEntries(lessons.map(({ id }) => [id, initialSection(id).site]));
  expect(presets).toEqual({
    swing: "hip",
    squat: "thigh",
    deadlift: "hip",
    row: "arm",
    press: "shoulder",
    split: "thigh",
    rdl: "hip",
    curl: "arm",
    push: "shoulder",
    march: "hip"
  });
  for (const { id } of lessons) {
    const settings = readStudy("?layer=slice&exercise=" + id).section;
    expect(settings).toEqual({
      site: presets[id],
      side: "R",
      axis: "y",
      offset: { x: 0, y: 0, z: 0 },
      cut: "none",
      scale: 1,
      tissue: "all"
    });
  }
});

it("follows the chosen side through poses without modifying joints or mirroring the trunk", async () => {
  const compressed = await readFile(new URL("../../assets/atlas.bin", import.meta.url));
  const { bind } = decodeAtlas(Uint8Array.from(gunzipSync(compressed)).buffer);
  for (const phase of [0.25, 0.75]) {
    const rig = movementRig(bind, "march", phase);
    const positions = () => Object.values(rig).map((joint) => joint.position.toArray());
    const before = positions();
    for (const side of ["L", "R"] as const) {
      const anchor = (site: SectionSettings["site"]) =>
        sectionAnchor(rig, { ...initialSection("march"), side, site });
      const shoulder = rig[`shoulder${side}`].position;
      const elbow = rig[`elbow${side}`].position;
      const hip = rig[`hip${side}`].position;
      const knee = rig[`knee${side}`].position;
      expect(anchor("shoulder")).toEqual(shoulder);
      expect(anchor("elbow")).toEqual(elbow);
      expect(anchor("hip")).toEqual(hip);
      expect(anchor("knee")).toEqual(knee);
      expect(anchor("arm")).toEqual(shoulder.clone().lerp(elbow, 0.5));
      expect(anchor("forearm")).toEqual(elbow.clone().lerp(rig[`wrist${side}`].position, 0.4));
      expect(anchor("thigh")).toEqual(knee.clone().lerp(hip, 0.45));
      expect(anchor("calf")).toEqual(knee.clone().lerp(rig[`ankle${side}`].position, 0.36));
      expect(anchor("trunk")).toEqual(rig.hips.position.clone().lerp(rig.torso.position, 0.82));
    }
    expect(positions()).toEqual(before);
  }
});

it("labels the subject’s side, a midline site or the tracked structure", () => {
  const arm = initialSection("curl");
  expect(sectionTitle(arm)).toBe("Right upper arm");
  expect(sectionTitle({ ...arm, side: "L", site: "calf" })).toBe("Left lower leg");
  expect(sectionTitle({ ...arm, side: "L", site: "trunk" })).toBe("Trunk");
  expect(sectionTitle({ ...arm, track: "Ulna · Left" })).toBe("Ulna · Left");
});

const anchor = { x: -0.114, y: 1.021, z: 0.133 };
const offset = { x: 15, y: -41, z: 24 };
function frame(options: Partial<SectionSettings>) {
  const settings = { ...initialSection("swing"), offset, ...options };
  return { settings, anchor, cursor: sectionCursor(anchor, settings.offset), parts: [] };
}

it("projects onto the anatomical axes and inverts each plane without moving its depth", () => {
  // 550 mm across 550 pixels. A click 20 px right and 30 px up is
  // posterior in sagittal view and toward the athlete's left in the others.
  const expected = {
    x: { label: "Sagittal", edges: "APSI", travel: "RL", dx: -24, dy: 41, pick: { x: 15, y: 30, z: -20 } },
    y: { label: "Axial", edges: "RLAP", travel: "IS", dx: 15, dy: -24, pick: { x: 20, y: -41, z: 30 } },
    z: { label: "Coronal", edges: "RLSI", travel: "PA", dx: 15, dy: 41, pick: { x: 20, y: 30, z: 24 } }
  };
  for (const axis of ["x", "y", "z"] as const) {
    const { label, edges, travel, dx, dy, pick } = expected[axis];
    expect(planes[axis].label).toBe(label);
    expect(planes[axis].edges.join("")).toBe(edges);
    expect(planes[axis].travel.join("")).toBe(travel);
    const map = mapSpace(frame({ axis }), 1100, 550);
    expect(map.pixels).toBeCloseTo(1000);
    expect(map.x).toBeCloseTo(550 + dx);
    expect(map.y).toBeCloseTo(275 + dy);
    expect(map.pick(570, 245)).toEqual(pick);
    expect(map.pick(map.x, map.y)).toEqual(offset);
  }
});

it("preserves a shared cursor while panning and zooming in portrait and landscape", () => {
  const offset = { x: -350, y: 347, z: 350 };
  for (const axis of ["x", "y", "z"] as const) {
    for (const [width, height] of [
      [314, 507],
      [1280, 693]
    ]) {
      for (const scale of [0.5, 1, 1.5, 2, 3]) {
        const f = frame({ axis, offset, scale, track: "Humerus · Right" });
        const map = mapSpace(f, width, height);
        const size = Math.min(width, height);
        expect(map.pixels).toBeCloseTo((size * scale) / 0.35);
        expect(Math.abs(map.x - width / 2)).toBeLessThan(0.321 * size);
        expect(Math.abs(map.y - height / 2)).toBeLessThan(0.321 * size);
        expect(map.pick(map.x, map.y)).toEqual(offset);
      }
    }
  }
});

it("rounds to the nearest millimetre and clamps both ends of the in-plane axes", () => {
  const map = mapSpace(frame({ axis: "x" }), 1100, 550);
  expect(map.pick(557.7, 268.6)).toEqual({ x: 15, y: 6, z: -8 });
  expect(map.pick(2000, -2000)).toEqual({ x: 15, y: 350, z: -350 });
  expect(map.pick(-2000, 2000)).toEqual({ x: 15, y: -350, z: 350 });
});

const base = {
  index: 1,
  layer: "slice",
  time: 0.48,
  view: home,
  cut: 0.5,
  spread: 0.67,
  trail: false,
  pins: true,
  selection: null
};
const siteUrl = "https://example.org/";
it("shares the moving landmark, cursor and selected contour independently of the 3D view", () => {
  const section: SectionSettings = {
    site: "knee",
    axis: "x",
    side: "L",
    offset: { x: -350, y: 0, z: 350 },
    scale: 1.5,
    cut: "far",
    tissue: "bones",
    selected: "Patella · Left",
    track: "Femur · Left"
  };
  const url = new URL(studyLink(siteUrl, { ...base, section }));
  expect(readStudy(url.search)).toMatchObject({
    index: 1,
    layer: "slice",
    time: 0.48,
    view: home,
    section,
    left: false,
    part: null
  });
  const clean = new URL(studyLink(url.href, { ...base, layer: "muscles", section }));
  expect(clean.search).toBe("?exercise=squat&layer=muscles&at=0.48");
});

it("omits defaults and rejects unsupported settings, inherited properties and partial cursors", () => {
  const section = initialSection("squat");
  const url = new URL(studyLink(siteUrl, { ...base, section }));
  expect(url.search).toBe("?exercise=squat&layer=slice&at=0.48&site=thigh&plane=y");
  expect(readStudy(url.search).section).toEqual(section);
  const invalid =
    "?exercise=squat&layer=slice&site=constructor&plane=q&clip=wrong&tissue=skin&limb=X&detail=4";
  for (const coords of ["351,2,3", "0,-351,0", "1,2", "1,2,3,4", "NaN,2,3", "1,2,Infinity"]) {
    expect(readStudy(invalid + "&cursor=" + coords).section).toEqual(section);
  }
  expect(
    readStudy("?exercise=press&plane=z&clip=near&tissue=muscles&detail=0.5&cursor=2.8,6,-2.1").section
  ).toMatchObject({
    site: "shoulder",
    axis: "z",
    cut: "near",
    tissue: "muscles",
    scale: 0.5,
    offset: { x: 3, y: 6, z: -2 }
  });
});
