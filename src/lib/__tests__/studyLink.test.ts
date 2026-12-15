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
  it("discards invalid exercise, time and camera values", () => {
    expect(readStudy("?exercise=missing&at=1.1&yaw=NaN&pitch=-3&zoom=Infinity&cut=&spread=10")).toMatchObject(
      { index: 0, layer: null, time: 0.57, view: home, cut: 0.5, spread: 0.67 }
    );
  });
});
