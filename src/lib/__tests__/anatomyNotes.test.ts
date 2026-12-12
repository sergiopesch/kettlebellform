/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { anatomyNote } from "../anatomyNotes";
import { decodeAtlas } from "../atlas";

const packed = await readFile(new URL("../../assets/atlas.bin", import.meta.url));
const atlas = decodeAtlas(Uint8Array.from(gunzipSync(packed)).buffer);

describe("educational anatomy notes", () => {
  it("has a cited note for every actual structure highlighted by the region controls", () => {
    const muscles = atlas.surfaces.find((s) => s.kind === "muscles")!;
    const tissue = muscles.geometry.getAttribute("tissue");
    const structure = muscles.geometry.getAttribute("structure");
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
    ["Femur · Left", "knee", "8-4"]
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
