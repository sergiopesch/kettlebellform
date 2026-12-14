import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { createServer } from "vite";

// Both offline tools must read the shipped atlas and the same pose solver
// as Swing lab. Vite handles the TypeScript and asset imports without a port.
export async function loadStudy() {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: "custom",
    optimizeDeps: { noDiscovery: true }
  });
  try {
    const load = (name) => server.ssrLoadModule("/src/lib/" + name + ".ts");
    const { decodeAtlas, createAtlas } = await load("atlas");
    const { solveRig } = await load("athleteRig");
    const { examples } = await load("swingExample");
    const { kettlebell } = await load("athleteScene");
    const { movementRig } = await load("movementRig");
    const { lessons } = await load("movements");
    const data = gunzipSync(await readFile("src/assets/atlas.bin"));
    const atlas = decodeAtlas(Uint8Array.from(data).buffer);
    return { lessons, movementRig, atlas, createAtlas, examples, kettlebell, solveRig };
  } finally {
    await server.close();
  }
}
