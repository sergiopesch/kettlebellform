// Reuse the exact TypeScript pose, skinning and grip for the offline Cycles plate.
// This exporter intentionally only accepts the built-in illustrative examples.
import { writeFile } from "node:fs/promises";
import { loadStudy } from "./load-study.mjs";
import { Mesh, SkinnedMesh, Vector3 } from "three";

const [out, frame = "20"] = process.argv.slice(2);
if (!out || (frame !== "library" && frame !== "phases" && !/^\d+$/.test(frame)))
  throw new Error("Usage: node scripts/export-study.mjs output.kbs [frame 0–100, library or phases]");
const { lessons, movementRig, atlas, createAtlas, examples, kettlebell, solveRig } = await loadStudy();
if (frame === "phases") {
  for (const lesson of lessons) {
    for (const [i, t] of lesson.frames.entries()) {
      await exportPose(out + "/" + lesson.id + "-" + i + ".kbs", movementRig(atlas.bind, lesson.id, t), {
        time: t * lesson.seconds * 1000,
        phase: lesson.steps[i][1]
      });
    }
  }
} else if (frame === "library") {
  for (const lesson of lessons) {
    const rig = movementRig(atlas.bind, lesson.id, lesson.cover);
    await exportPose(out + "/" + lesson.id + ".kbs", rig, {
      time: lesson.seconds * lesson.cover * 1000,
      phase: lesson.title
    });
  }
} else {
  const sample = examples[0].samples[Number(frame)];
  if (!sample) throw new Error("Sample out of range");
  const rig = solveRig(atlas.bind, sample.pose);
  await exportPose(out, rig, sample);
}

async function exportPose(out, rig, sample) {
  const body = createAtlas(atlas, false);
  body.update(rig, true, 0);
  const bell = kettlebell();
  bell.position.copy(rig.handle.position);
  bell.quaternion.copy(rig.handle.rotation);
  const meshes = [],
    chunks = [];
  for (const group of [body.group, bell]) {
    group.updateMatrixWorld();
    group.traverseVisible((node) => {
      if (!(node instanceof Mesh)) return;
      const g = node.geometry;
      const { position, uv, tissue, structure } = g.attributes;
      const n = position.count;
      const kind =
        node instanceof SkinnedMesh
          ? atlas.surfaces.find((s) => s.geometry === g).kind
          : group === bell
            ? "iron"
            : "eye";
      const data = new Float32Array(n * 8);
      const p = new Vector3();
      for (let i = 0; i < n; i++) {
        node.getVertexPosition(i, p).applyMatrix4(node.matrixWorld);
        data.set(
          [
            p.x,
            -p.z,
            p.y,
            uv?.getX(i) || 0,
            uv?.getY(i) || 0,
            (tissue?.getX(i) || 0) / 255,
            structure?.getX(i) || 0,
            tissue?.getY(i) || 0
          ],
          8 * i
        );
      }
      const faces = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i);
      chunks.push(Buffer.from(data.buffer), Buffer.from(faces.buffer));
      meshes.push({
        kind,
        n,
        indices: faces.length,
        color: node.material.color.toArray(),
        metal: node.material.metalness,
        rough: node.material.roughness
      });
    });
  }
  const manifest = Buffer.from(JSON.stringify({ meshes, names: atlas.names, sample, rig }));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(manifest.length);
  await writeFile(out, Buffer.concat([length, manifest, ...chunks]));
  console.log("Exported", meshes.length, "meshes at", sample.time, "ms");
}
