import { describe, it, expect } from "vitest";
import { readStudy, studyLink, home, views } from "../studyLink";

const base = {
  index: 1,
  layer: "peel",
  time: 0.48,
  view: home,
  cut: 0.5,
  spread: 0.67,
  trail: false,
  pins: true,
  selection: null
};
describe("study links", () => {
  it("shares only the selected view, discarding unrelated URL parameters", () => {
    const link = studyLink("https://example.org/?view=coach&file=personal#clip", base);
    expect(link).toBe("https://example.org/?exercise=squat&layer=peel&at=0.48");
    expect(readStudy(new URL(link).search)).toMatchObject({
      index: 1,
      time: 0.48,
      view: home,
      layer: "peel",
      cut: 0.5
    });
  });
  it("round trips posed structures and lever settings", () => {
    const part = "Acromial part of deltoid muscle · Left";
    const view = { yaw: views.Side, pitch: 0.02, zoom: 3 };
    const link = studyLink("https://example.org/", {
      ...base,
      layer: "muscles",
      selection: { name: part, kind: "muscles", isolated: true },
      view,
      pins: false
    });
    expect(readStudy(new URL(link).search)).toMatchObject({ part, isolated: true, pins: false, view });
    for (const props of [
      { layer: "peel", cut: 0.21, trail: true },
      { layer: "explode", spread: 0.3 }
    ]) {
      const parsed = readStudy(new URL(studyLink("https://example.org/", { ...base, ...props })).search);
      expect(parsed).toMatchObject(props);
    }
  });
  it("restores a close-up inside a dissection and excludes irrelevant settings", () => {
    const name = "Infraspinatus muscle · Left";
    const link = studyLink("https://example.org/", {
      ...base,
      view: { ...home, zoom: 7 },
      selection: { name, kind: "muscles", isolated: true, hideBones: true },
      layer: "dissect",
      specimen: "cuff"
    });
    expect(readStudy(new URL(link).search)).toMatchObject({
      layer: "dissect",
      specimen: "cuff",
      part: name,
      hideBones: true,
      isolated: true,
      view: { zoom: 7 }
    });
    const focus = studyLink("https://example.org/", {
      ...base,
      view: { ...home, zoom: 4.2 },
      layer: "dissect",
      specimen: "rotators",
      pairOnly: true
    });
    expect(readStudy(new URL(focus).search)).toMatchObject({
      specimen: "rotators",
      pairOnly: true,
      view: { zoom: 4.2 }
    });
    expect(readStudy("?zoom=42&bones=0")).toMatchObject({ hideBones: false, view: home });
    expect(studyLink("https://example.org/", { ...base, specimen: "cuff" })).not.toContain("group=");
  });
  it("discards invalid exercise, time and camera values", () => {
    expect(readStudy("?exercise=missing&at=1.1&yaw=NaN&pitch=-3&zoom=Infinity&cut=&spread=10")).toMatchObject(
      { index: 0, layer: null, time: 0.57, view: home, cut: 0.5, spread: 0.67 }
    );
  });
});

it("keeps the selected side and framing of an isolated joint window", () => {
  const state = {
    ...base,
    view: { yaw: 2.68, pitch: 0.02, zoom: 3.85 },
    layer: "dissect",
    specimen: "inner",
    left: true,
    pairOnly: true
  };
  const url = new URL(studyLink("https://example.test/", state));
  expect(readStudy(url.search)).toMatchObject({
    left: true,
    pairOnly: true,
    specimen: "inner",
    view: state.view
  });
  expect(studyLink(url.href, { ...state, layer: "muscles" })).not.toContain("side=");
});

it("keeps the panned focus of an isolated joint while comparing its layers", () => {
  const view = {
    ...home,
    zoom: 3.25,
    panX: 0.028,
    panY: -0.016,
    focus: { group: "cap" as const, phase: 2, left: true, isolated: true }
  };
  const link = studyLink("https://example.test/", {
    ...base,
    layer: "explode",
    view,
    region: "shoulders",
    spread: 0.44
  });
  expect(readStudy(new URL(link).search)).toMatchObject({
    left: true,
    pairOnly: true,
    specimen: "cap",
    region: "shoulders",
    spread: 0.44,
    view
  });
});

it("distinguishes free framing, tracked phases and hidden parts", () => {
  const share = (view: Parameters<typeof studyLink>[1]["view"]) =>
    readStudy(
      new URL(
        studyLink("https://example.test/", {
          ...base,
          layer: "dissect",
          specimen: "quads",
          view
        })
      ).search
    );
  expect(share({ ...home, zoom: 3 }).view).toEqual({ ...home, zoom: 3 });
  const part = { ...home, zoom: 17, focus: { part: "Hip bone · Right" } };
  expect(share(part).view).toEqual(part);
  const phase = {
    ...home,
    zoom: 2,
    focus: { group: "phase" as const, phase: 0, left: false, isolated: false }
  };
  expect(share(phase).view).toEqual(phase);
  expect(readStudy("?layer=explode&area=constructor&x=NaN&y=-2&follow=invalid&zoom=45")).toMatchObject({
    region: "all",
    view: home
  });
});
