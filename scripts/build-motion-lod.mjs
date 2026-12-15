// Index-only playback topology. The app keeps the atlas vertices, normals,
// muscle fibre coordinates, skeletal weights and per-structure identifiers.
// Run with: node scripts/build-motion-lod.mjs after rebuilding atlas.bin.
import { readFile, writeFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { MeshoptSimplifier } from "three/examples/jsm/libs/meshopt_simplifier.module.js";
import { createServer } from "vite";

const source = gunzipSync(await readFile("src/assets/atlas.bin"));
const { credits, license } = JSON.parse(source.toString("utf8", 4, 4 + source.readUInt32LE(0)));
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true }
});
try {
  const { decodeAtlas } = await server.ssrLoadModule("/src/lib/atlas.ts");
  const atlas = decodeAtlas(Uint8Array.from(source).buffer);
  await MeshoptSimplifier.ready;
  const header = Buffer.from(
    JSON.stringify({
      credits,
      license,
      adaptation: "KB FORM playback indices. Meshoptimizer simplification within each anatomical structure.",
      source: createHash("sha256").update(source).digest("hex")
    })
  );
  const headerSize = Buffer.alloc(4);
  headerSize.writeUInt32LE(header.length);
  const stream = [headerSize, header, Buffer.alloc(header.length % 2)];
  for (const { geometry, bounds, kind } of atlas.surfaces) {
    let triangles = 0;
    for (const part of bounds) {
      const indices = simplify(geometry, part, kind);
      if (!indices.length || indices.length > 65535 || part.vertices > 65535)
        throw new Error("Unsupported part size " + part.id);
      const packed = new Uint16Array(indices.length + 1);
      packed[0] = indices.length;
      packed.set(indices, 1);
      stream.push(Buffer.from(packed.buffer));
      triangles += indices.length / 3;
    }
    console.log(kind, bounds.length, "structures,", triangles, "of", geometry.index.count / 3, "triangles");
  }
  const output = gzipSync(Buffer.concat(stream), { level: 9 });
  await writeFile("src/assets/motion.bin", output);
  console.log("Wrote src/assets/motion.bin", output.length, "bytes");
} finally {
  await server.close();
}

function simplify(geometry, { firstVertex, vertices, start, count, joints }, kind) {
  const { position, normal, tissue, skinWeight, skinIndex } = geometry.attributes;
  const indices = geometry.index.array.slice(start, start + count).map((i) => i - firstVertex);
  // Discourage collapses across changes in muscle/tendon colouring, curvature
  // or skinning weights. A straight muscle in the bind pose can bend in motion.
  const weights = [0.001, 0.001, 0.001, 0.003, ...joints.map(() => 0.025)];
  const stride = weights.length;
  const attributes = new Float32Array(vertices * stride);
  for (let i = 0; i < vertices; i++) {
    const v = firstVertex + i;
    const k = i * stride;
    attributes[k] = normal.getX(v);
    attributes[k + 1] = normal.getY(v);
    attributes[k + 2] = normal.getZ(v);
    attributes[k + 3] = tissue.getX(v) / 255;
    for (let j = 0; j < 2; j++) {
      const weight = skinWeight.getComponent(v, j);
      if (weight > 0) attributes[k + 4 + joints.indexOf(skinIndex.getComponent(v, j))] = weight;
    }
  }
  // Tighter rest-space tolerance for the outer muscle surfaces. Always
  // retain small parts and never weld adjacent bones or muscles together.
  return MeshoptSimplifier.simplifyWithAttributes(
    indices,
    position.array.subarray(firstVertex * 3, (firstVertex + vertices) * 3),
    3,
    attributes,
    stride,
    weights,
    null,
    Math.min(count, 16 * 3),
    kind === "muscles" ? 0.0032 : 0.0045,
    ["ErrorAbsolute"]
  )[0];
}
