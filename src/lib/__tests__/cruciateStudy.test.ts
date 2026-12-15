// @vitest-environment node
import { expect, it } from "vitest";
import { emptyFilters, indexPart, matches } from "../../components/atlasSearch";
import { anatomyNote } from "../anatomyNotes";
import { cruciateParts } from "../kneeLigaments";
import { lessons } from "../movements";
import { dissectionAt, jointStudies, specimenKey } from "../studyFocus";
import { readStudy } from "../studyLink";

it("offers a bilateral cruciate study with separate labels and a source for each action", () => {
  expect(specimenKey("cruciate")).toBe("cruciate");
  expect(cruciateParts).toHaveLength(4);
  const { visible } = jointStudies.cruciate;
  expect(visible).toHaveLength(12);
  for (const { name } of cruciateParts) {
    expect(visible).toContain(name);
    const note = anatomyNote(name);
    expect(note?.source).toContain("openstax.org/books/anatomy-and-physiology-2e/pages/9-6-");
    expect(note?.action).toContain(name.startsWith("Anterior") ? "forward" : "backward");
    expect(note?.action.length).toBeLessThanOrEqual(95);
  }
});

it("keeps the ligament close-up when reopening the dissection or a comparison layer", () => {
  const { zoom } = jointStudies.cruciate.joint.view;
  for (const params of ["layer=dissect&group=cruciate&side=left", "layer=muscles&follow=cruciate&mirror=1"]) {
    expect(readStudy("?" + params + "&zoom=" + zoom).view).toMatchObject({
      zoom,
      focus: { group: "cruciate", left: true }
    });
  }
});

it.each(["Left", "Right"] as const)("frames and finds the %s ligaments with the menisci exposed", (side) => {
  const study = dissectionAt(lessons[1], 1, "cruciate", side, true);
  expect(study.joint).toMatchObject({ region: "knee", side: side[0] });
  const names = ["Anterior cruciate ligament", "Posterior cruciate ligament"].map((n) => n + " · " + side);
  expect(study.structures).toEqual([
    { name: names[0], label: "ACL" },
    { name: names[1], label: "PCL" }
  ]);
  const context = ["Tibia", "Fibula", "Medial meniscus", "Lateral meniscus"].map((n) => n + " · " + side);
  expect(new Set(study.visible)).toEqual(new Set([...names, ...context]));

  const index = cruciateParts.map(indexPart);
  const filters = { ...emptyFilters, region: "Thigh & knee", side };
  expect(matches(index, "knee ligaments", filters)).toHaveLength(2);
  for (const { name, label } of study.structures) {
    expect(matches(index, label, filters)).toEqual([{ name, kind: "bones" }]);
    expect(matches(index, side + " " + label, emptyFilters)).toEqual([{ name, kind: "bones" }]);
  }
});
