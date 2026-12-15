// Optional geometric check on the rendered triangles, using libigl/CGAL.
// No Blender extraction or installation of extra browser dependencies required.
// See docs/cruciates.md for the Python dependencies and scope of the test.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { loadStudy } from "./load-study.mjs";

const { atlas, createAtlas, lessons, movementRig } = await loadStudy();
const body = createAtlas(atlas, false);
const samples = 51;
const detect = `
import sys
import numpy as np
from igl.copyleft.cgal import remesh_self_intersections

count, triangles, vertices = map(int, sys.argv[1:])
stream = sys.stdin.buffer
faces = np.frombuffer(stream.read(12 * triangles), dtype=np.int32).reshape(-1, 3).astype(np.int64)
for i in range(count):
    xyz = np.frombuffer(stream.read(12 * vertices), dtype=np.float32).reshape(-1, 3)
    if not np.isfinite(xyz).all():
        raise SystemExit(f"Unexpected vertex coordinates in sample {i}")
    pairs = remesh_self_intersections(xyz.astype(np.float64), faces, detect_only=True)[2]
    if len(pairs):
        raise SystemExit(f"Found {len(pairs)} intersecting face pairs in sample {i}")
`;

for (const side of ["Left", "Right"]) {
  const names = ["Anterior", "Posterior"].map((prefix) => prefix + " cruciate ligament · " + side);
  const selection = { name: names[0], isolated: false };
  body.select(selection);
  const meshes = names.map((name) => body.group.getObjectByName(name));
  const indices = [];
  let vertices = 0;
  for (const mesh of meshes) {
    for (const index of mesh.geometry.index.array) indices.push(index + vertices);
    vertices += mesh.geometry.attributes.position.count;
  }
  const frames = [Buffer.from(Int32Array.from(indices).buffer)];
  for (const { id } of lessons) {
    for (let i = 0; i < samples; i++) {
      body.update(movementRig(atlas.bind, id, i / (samples - 1)), false, 0);
      body.select(selection);
      for (const mesh of meshes) {
        assert(mesh.visible, mesh.name);
        const positions = mesh.geometry.attributes.position.array;
        frames.push(Buffer.copyBytesFrom(positions));
      }
    }
  }
  const count = lessons.length * samples;
  execFileSync("python3", ["-c", detect, count, indices.length / 3, vertices], {
    input: Buffer.concat(frames)
  });
  console.log(side, count, "posed ACL/PCL pairs without self-intersections or crossings");
}
body.dispose();
