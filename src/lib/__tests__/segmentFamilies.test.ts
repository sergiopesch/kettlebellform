/// <reference types="node" />
// @vitest-environment node
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { expect, it } from "vitest";
import { decodeAtlas } from "../atlas";
import { segmentFamilies, segmentMembers, segmentTerms } from "../segmentFamilies";

const compressed = await readFile(new URL("../../assets/atlas.bin", import.meta.url));
const atlas = decodeAtlas(Uint8Array.from(gunzipSync(compressed)).buffer);

it("resolves every member back to its source key and all declared atlas names on their original side", () => {
  const keys = new Map<string, string>();
  const mapped = new Set<string>();
  const names = new Set(atlas.catalog.map((part) => part.name));
  for (const name of names) {
    const families = segmentFamilies(name);
    if (!families.length) continue;
    mapped.add(name);
    expect(new Set(families.map((f) => f.key)).size).toBe(families.length);
    for (const { task, key, label, side, relation } of families) {
      const members = segmentMembers(key);
      expect(label).not.toContain("_");
      expect(members, key).toContain(name);
      expect(side).toBe(name.split(" · ")[1] ?? null);
      const sourceSide = key.match(/_(left|right)(?:_|$)/)?.[1];
      if (sourceSide) expect(side?.toLowerCase(), key).toBe(sourceSide);
      expect(relation).toBe(members.length === 1 ? "named" : "member");
      expect(keys.get(key) ?? task).toBe(task);
      keys.set(key, task);
    }
  }
  for (const key of keys.keys()) {
    const members = segmentMembers(key);
    expect(new Set(members).size).toBe(members.length);
    for (const name of members) expect(names.has(name), name).toBe(true);
  }
  expect(mapped.size).toBe(364);
  expect(keys.size).toBe(158);
  expect(new Set(keys.values()).size).toBe(10);
});

it("keeps the thigh compartments separate from nearby adductors, hip flexors and abdominal muscles", () => {
  expect(segmentMembers("quadriceps_femoris_left")).toEqual([
    "Rectus femoris muscle · Left",
    "Vastus lateralis muscle · Left",
    "Vastus medialis muscle · Left",
    "Vastus intermedius muscle · Left"
  ]);
  expect(segmentMembers("thigh_posterior_compartment_right")).toEqual([
    "Long head of biceps femoris · Right",
    "Short head of biceps femoris · Right",
    "Semitendinosus muscle · Right",
    "Semimembranosus muscle · Right"
  ]);
  expect(segmentMembers("thigh_medial_compartment_left")).toContain("Gracilis muscle · Left");
  expect(segmentMembers("iliopsoas_right")).toEqual(["Psoas major · Right", "Iliacus muscle · Right"]);
  expect(segmentFamilies("Psoas major · Right").map((family) => family.key)).toEqual([
    "psoas_major_right",
    "iliopsoas_right"
  ]);
  expect(segmentTerms("Multifidus lumborum muscle · Right")).toContain("transversospinalis");
});

it("keeps a combined imaging label separate from a clinical name in a text search", () => {
  const teres = "Teres minor muscle · Left";
  expect(segmentMembers("infraspinatus")).toHaveLength(4);
  expect(segmentMembers("infraspinatus")).toContain(teres);
  expect(segmentMembers("infraspinatus")).not.toContain("Teres major muscle · Left");
  expect(segmentTerms(teres)).toContain("posterior cuff");
  expect(segmentTerms(teres)).not.toContain("infraspinatus");
  expect(segmentFamilies(teres)).toMatchObject([{ relation: "member", side: "Left" }]);
});

it("distinguishes pooled bones from ligaments, similarly named muscles and tendon structures", () => {
  expect(segmentMembers("carpal")).toHaveLength(16);
  expect(segmentMembers("tarsal")).toHaveLength(14);
  for (const key of ["phalanges_hand", "phalanges_feet"]) expect(segmentMembers(key)).toHaveLength(28);
  expect(segmentMembers("metacarpal")).not.toContain("Superficial transverse metacarpal ligament · Left");
  expect(segmentMembers("tibia")).toEqual(["Tibia · Left", "Tibia · Right"]);
  expect(segmentMembers("tibia")).not.toContain("Tibialis anterior muscle · Right");
  expect(segmentMembers("patella")).not.toContain("Medial patellar retinaculum · Left");
});

it("uses exact numbered levels, preserving C1, C2, neighbouring discs and each rib", () => {
  expect(segmentMembers("vertebrae_C1")).toEqual(["Atlas C1"]);
  expect(segmentMembers("vertebrae_c2")).toEqual(["Axis C2"]);
  expect(segmentMembers("vertebrae_T1")).toEqual(["Vertebra T1"]);
  expect(segmentMembers("rib_left_1")).toEqual(["First rib · Left"]);
  expect(segmentMembers("rib_right_12")).toEqual(["Twelfth rib · Right"]);
  expect(segmentMembers("intervertebral_discs")).toHaveLength(23);
  expect(segmentMembers("intervertebral_discs")).toContain("Intervertebral disc C7-T1");
  expect(segmentMembers("intervertebral_discs")).not.toContain("Interpubic disc");
});

it("leaves ambiguous, malformed and unsupported structures unmapped", () => {
  for (const key of ["femur", "vertebrae_S1", "vertebrae_L6", "rib_right_13", "constructor", ""]) {
    expect(segmentMembers(key)).toEqual([]);
  }
  for (const name of [
    "Sacrum",
    "Vastus medialis muscle",
    "Patella · Unknown",
    "Tibialis anterior muscle · Left"
  ]) {
    expect(segmentFamilies(name)).toEqual([]);
    expect(segmentTerms(name)).toBe("");
  }
});
