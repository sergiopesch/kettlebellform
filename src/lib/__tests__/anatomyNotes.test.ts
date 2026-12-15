/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { anatomyNote } from "../anatomyNotes";
import { decodeAtlas } from "../atlas";
import { lessons, muscles, stepAt, teachingPins } from "../movements";
import { anatomyLabel } from "../anatomyLabels";
import { phaseAnatomy } from "../phaseAnatomy";
import { jointSample, movementRig } from "../movementRig";

const packed = await readFile(new URL("../../assets/atlas.bin", import.meta.url));
const atlas = decodeAtlas(Uint8Array.from(gunzipSync(packed)).buffer);

describe("educational anatomy notes", () => {
  it("links each selectable atlas structure to a concise note and a textbook section", () => {
    const missing = atlas.catalog.filter(({ name }) => !anatomyNote(name));
    expect(missing).toEqual([]);
    const notes = new Set(atlas.catalog.map(({ name }) => anatomyNote(name)!));
    for (const entry of notes) {
      expect(entry.action.length).toBeGreaterThan(15);
      expect(entry.action.length).toBeLessThanOrEqual(95);
      expect(entry.context.length).toBeGreaterThan(20);
      expect(entry.source).toMatch(
        /^https:\/\/openstax\.org\/books\/anatomy-and-physiology-2e\/pages\/\d+-\d+-[a-z0-9-]+$/
      );
    }
  });

  it.each(lessons)("anchors the $id skeleton and muscle pins to the selected layer", (lesson) => {
    for (const phase of [0, 1, 2, 3]) {
      for (const bones of [true, false]) {
        for (const pin of teachingPins(lesson, phase, bones)) {
          const target = atlas.catalog.find((p) => p.name === pin.name);
          expect(target?.kind, pin.name).toBe(bones ? "bones" : "muscles");
        }
      }
    }
  });
  it("marks the lifting hip and stance-side glute in the march", () => {
    const march = lessons.find((m) => m.id === "march")!;
    expect(teachingPins(march, 1, false)[0].name).toBe("Iliacus muscle · Left");
    expect(teachingPins(march, 3, false)[1].name).toBe("Gluteus medius muscle · Left");
  });
  it.each(lessons)("explains the named example muscle for every $id pin on either side", ({ focus }) => {
    for (const group of focus) {
      const name = muscles[group][1];
      for (const side of ["Left", "Right"]) {
        const label = name + " · " + side;
        expect(atlas.catalog).toContainEqual({ name: label, kind: "muscles" });
        expect(anatomyNote(label)?.source).toContain("/pages/11-");
      }
    }
  });

  it("distinguishes similar labels and adjacent structures", () => {
    for (const [first, second] of [
      ["External abdominal oblique muscle", "Internal abdominal oblique muscle"],
      ["Medial meniscus", "Lateral meniscus"],
      ["Trapezium bone", "Trapezoid bone"],
      ["Cuboid bone", "Navicular bone"],
      ["Medial head of triceps brachii", "Lateral head of triceps brachii"],
      ["Semitendinosus muscle", "Semimembranosus muscle"],
      ["Clavicular head of pectoralis major muscle", "Sternocostal head of pectoralis major muscle"],
      ["Vastus lateralis muscle", "Vastus intermedius muscle"],
      ["Psoas major", "Iliacus muscle"],
      ["Brachioradialis muscle", "Brachialis muscle"],
      ["Flexor carpi radialis", "Humeral head of flexor carpi ulnaris"],
      ["Vertebra C7", "Vertebra T1"],
      ["Tenth rib", "Eleventh rib"],
      ["Palmar interossei muscles", "Plantar interossei muscles"]
    ]) {
      expect(anatomyNote(first)?.action).toBeTruthy();
      expect(anatomyNote(second)?.action).toBeTruthy();
      expect(anatomyNote(first)?.action).not.toBe(anatomyNote(second)?.action);
    }
  });

  it("has a cited note for every actual structure highlighted by the region controls", () => {
    const muscleSurface = atlas.surfaces.find((s) => s.kind === "muscles")!;
    const tissue = muscleSurface.geometry.getAttribute("tissue");
    const structure = muscleSurface.geometry.getAttribute("structure");
    const ids = new Set<number>();
    for (let i = 0; i < tissue.count; i++) {
      if (tissue.getY(i)) ids.add(structure.getX(i));
    }
    expect(ids.size).toBeGreaterThan(0);
    expect([...ids].map((id) => atlas.names[id]).filter((name) => !anatomyNote(name))).toEqual([]);
  });

  it.each([
    ["Long head of biceps brachii · Right", "elbow", "11-5"],
    ["Clavicular part of deltoid muscle · Left", "upper arm", "11-5"],
    ["Gluteus maximus muscle · Right", "hip", "11-6"],
    ["Soleus muscle · Left", "ankle", "11-6"],
    ["Rectus abdominis muscle · Right", "trunk", "11-4"],
    ["Vertebra L5", "spinal", "7-3"],
    ["Intervertebral disc L5-S1", "vertebral", "7-3"],
    ["Scapula · Right", "shoulder", "8-1"],
    ["Femur · Left", "knee", "8-4"],
    ["Levator scapulae · Left", "shoulder blade", "11-5"],
    ["Popliteus muscle · Right", "knee", "11-6"],
    ["Palmar aponeurosis · Left", "palm", "11-5"],
    ["Medial patellar retinaculum · Right", "kneecap", "9-6"],
    ["Cricoid cartilage", "voice box", "22-1"],
    ["Upper canine · Right", "incisors", "23-3"],
    ["Trochlea of superior oblique muscle · Left", "pulley", "14-1"]
  ])("links %s to the relevant teaching section", (label, word, chapter) => {
    expect(atlas.names).toContain(label);
    const result = anatomyNote(label)!;
    expect(result.action.toLowerCase()).toContain(word);
    expect(result.context.length).toBeGreaterThan(20);
    expect(result.source).toContain(
      "https://openstax.org/books/anatomy-and-physiology-2e/pages/" + chapter + "-"
    );
  });

  it("keeps heads separate even when side formatting varies", () => {
    const short = anatomyNote("Short head of biceps femoris · Left");
    expect(short).toEqual(anatomyNote("short head of biceps femoris.r"));
    expect(short?.action).toContain("does not cross the hip");
    expect(anatomyNote("Long head of biceps femoris · Right")?.action).toContain("extend the hip");
    expect(anatomyNote("Long head of biceps brachii · Left")?.action).toContain("elbow");
  });

  it("does not guess for unrecognised or ambiguous names", () => {
    for (const label of ["", "Biceps", "Femur implant", "Unlisted muscle", "Vertebra L8", "constructor"]) {
      expect(anatomyNote(label)).toBeUndefined();
    }
  });
});

describe("anatomy labels", () => {
  it("shows familiar names without losing side, link identity or note lookup", () => {
    expect(anatomyLabel("Bucinator · Right")).toBe("Buccinator · Right");
    expect(anatomyLabel("Proximal phalanx of first finger of hand")).toBe("Proximal phalanx of thumb");
    expect(anatomyLabel("Middle phalanx of third finger of foot · Left")).toBe(
      "Middle phalanx of third toe · Left"
    );
    const names = atlas.catalog.map(({ name }) => anatomyLabel(name));
    expect(new Set(names).size).toBe(atlas.catalog.length);
    expect(names.filter((name) => /finger of foot|Bucinator/.test(name))).toEqual([]);
    for (const { name } of atlas.catalog) {
      expect(anatomyNote(anatomyLabel(name))).toBe(anatomyNote(name));
    }
  });
});

describe("illustrated phase studies", () => {
  it.each(lessons)("links the four $id comparisons to exact, distinct structures with sources", (lesson) => {
    const explanations = new Set<string>();
    for (const [index, time] of lesson.frames.entries()) {
      expect(stepAt(lesson, time)).toEqual(lesson.steps[index]);
      const { explanation, structures } = phaseAnatomy(lesson, index);
      expect(explanation.length).toBeLessThanOrEqual(120);
      expect(explanation.length).toBeGreaterThan(30);
      explanations.add(explanation);
      expect(new Set(structures.map((s) => s.name)).size).toBe(2);
      expect(new Set(structures.map((s) => s.label)).size).toBe(2);
      for (const { name, label } of structures) {
        expect(atlas.names).toContain(name);
        expect(anatomyNote(name)?.source).toContain("openstax.org");
        expect(label.length).toBeLessThanOrEqual(18);
      }
    }
    expect(explanations.size).toBe(4);
  });

  it("follows the model's leading and standing legs, independent of the camera", () => {
    const march = lessons.find((l) => l.id === "march")!;
    for (const i of [1, 3]) {
      const pose = movementRig(atlas.bind, march.id, march.frames[i]);
      const leftLift = pose.kneeL.position.y > pose.kneeR.position.y;
      expect(phaseAnatomy(march, i).structures.map((s) => s.name)).toEqual([
        "Iliacus muscle · " + (leftLift ? "Left" : "Right"),
        "Gluteus medius muscle · " + (leftLift ? "Right" : "Left")
      ]);
    }
    const split = lessons.find((l) => l.id === "split")!;
    for (const i of [0, 1, 2]) {
      const pose = movementRig(atlas.bind, split.id, split.frames[i]);
      expect(pose.ankleR.position.z).toBeGreaterThan(pose.ankleL.position.z);
      const [front, rear] = phaseAnatomy(split, i).structures;
      expect(front.name).toMatch(/ · Right$/);
      expect(rear.name).toMatch(/ · Left$/);
    }
  });

  it("preserves the sequence of visible actions in the swing and push press", () => {
    const swing = lessons.find((l) => l.id === "swing")!;
    const top = movementRig(atlas.bind, swing.id, swing.frames[2]);
    const fall = movementRig(atlas.bind, swing.id, swing.steps[3][0] + 0.05);
    expect(fall.wristR.position.y).toBeLessThan(top.wristR.position.y);
    expect(fall.hipR.position.z).toBeCloseTo(top.hipR.position.z, 2);

    const push = lessons.find((l) => l.id === "push")!;
    const dipAt = push.steps[1][0];
    const risingAt = dipAt + 0.06;
    const dip = movementRig(atlas.bind, push.id, dipAt);
    const rising = movementRig(atlas.bind, push.id, risingAt);
    expect(rising.kneeR.position.z).toBeLessThan(dip.kneeR.position.z);
    const initial = jointSample(push, dip, dipAt).angle;
    expect(Math.abs(jointSample(push, rising, risingAt).angle - initial)).toBeLessThan(3);
  });
});
