// Sample the actual runtime rig before corrective shapes. Running this on an
// already baked atlas must not feed the correction back into its own input.
import { writeFile } from "node:fs/promises";
import { loadStudy } from "./load-study.mjs";

const [file] = process.argv.slice(2);
if (!file) throw new Error("Usage: node scripts/contact-samples.mjs samples.json");
const { lessons, movementRig, atlas, createAtlas } = await loadStudy();
const body = createAtlas(atlas, false);
const skeleton = body.group.children.find((m) => m.isSkinnedMesh).skeleton;
const { joints, names } = atlas;
const surfaces = atlas.surfaces.map(({ geometry, bounds }) => {
  const encode = (attr) =>
    Buffer.from(attr.array.buffer, attr.array.byteOffset, attr.array.byteLength).toString("base64");
  const { position, skinIndex, skinWeight } = geometry.attributes;
  return {
    bounds: bounds.map(({ id, start, count, firstVertex, vertices }) => ({
      id,
      start,
      count,
      firstVertex,
      vertices
    })),
    position: encode(position),
    index: encode(geometry.index),
    skinIndex: encode(skinIndex),
    skinWeight: encode(skinWeight)
  };
});
const poses = {};
for (const lesson of lessons) {
  for (const t of lesson.frames) {
    const rig = movementRig(atlas.bind, lesson.id, t);
    atlas.skinning.update(rig, skeleton.bones);
    body.group.updateMatrixWorld();
    skeleton.update();
    poses[lesson.id + t] = Array.from(skeleton.boneMatrices);
  }
}
await writeFile(file, JSON.stringify({ joints, names, surfaces, poses }));
