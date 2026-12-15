import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";

const DIST_ROOT = resolve("dist");
const KIB = 1024;
const MIB = 1024 * KIB;
const budgets = {
  initialJavaScript: 300 * KIB,
  individualJavaScript: 600 * KIB,
  totalFonts: 160 * KIB,
  totalCoachVoiceAudio: 2 * MIB,
  totalOutput: 32 * MIB
};
const MODEL_SHA256 = "5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1";

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const path = join(directory, entry.name);
      return entry.isDirectory() ? walk(path) : path;
    })
  );

  return files.flat();
}

function formatBytes(bytes) {
  return `${(bytes / KIB).toFixed(1)} KiB`;
}

function fail(message) {
  throw new Error(`[build:verify] ${message}`);
}

const requiredFiles = [
  "index.html",
  "_headers",
  "_redirects",
  "demo-swing.png",
  "models/pose_landmarker_full-float16-v1.task",
  "vendor/mediapipe/0.10.35/vision_wasm_module_internal.js",
  "vendor/mediapipe/0.10.35/vision_wasm_module_internal.wasm"
];

await Promise.all(
  requiredFiles.map(async (file) => {
    const details = await stat(join(DIST_ROOT, file)).catch(() => null);
    if (!details?.isFile() || details.size === 0) {
      fail(`Required deployment file is missing or empty: dist/${file}`);
    }
  })
);

const files = await walk(DIST_ROOT);
const details = await Promise.all(
  files.map(async (file) => ({ file, size: (await stat(file)).size }))
);
const totalOutput = details.reduce((total, file) => total + file.size, 0);

// Require one hashed copy of each model and teaching guide, byte-for-byte.
async function verifyAsset(name, extension, budget) {
  const filename = name + "." + extension;
  const matches = details.filter(({ file }) =>
    basename(file).startsWith(name + "-") && file.endsWith("." + extension)
  );
  if (matches.length !== 1) fail(`Expected one production copy of ${filename}.`);
  const source = await readFile(join("src/assets", filename));
  if (!(await readFile(matches[0].file)).equals(source)) fail(`Incomplete production asset ${filename}.`);
  if (budget && source.length > budget) fail(`${filename} exceeds ${formatBytes(budget)}.`);
  return source;
}

await verifyAsset("athlete", "glb", 750 * KIB);
await verifyAsset("atlas", "bin", 5 * MIB);
await verifyAsset("motion", "bin", 200 * KIB);

// Vite shares identical frames (e.g. the two feet-down march poses).
// Check the emitted content independently of its chosen filename.
const digest = async (file) => createHash("sha256").update(await readFile(file)).digest("hex");
const rendered = new Set(await Promise.all(files.filter((file) => file.endsWith(".webp")).map(digest)));
const covers = (await readdir("src/assets/moves")).filter((name) => name.endsWith(".webp"));
if (covers.length !== 10) fail("Expected ten movement covers.");
for (const file of covers) {
  const id = basename(file, ".webp");
  const phases = [0, 1, 2, 3].map((i) => `phases/${id}-${i}.webp`);
  for (const study of ["moves/" + file, ...phases]) {
    if (!rendered.has(await digest(join("src/assets", study)))) fail("Missing study " + study);
  }
}

// Chromium writes extended WebP with 24-bit little-endian dimensions minus one.
for (const plate of ["hinge-chart", "swing-atlas"]) {
  const source = await verifyAsset(plate, "webp");
  if (
    source.toString("ascii", 8, 16) !== "WEBPVP8X" ||
    source.readUIntLE(24, 3) + 1 !== 3840 ||
    source.readUIntLE(27, 3) + 1 !== 2160
  ) {
    fail(`Expected the native 4K guide ${plate}.webp.`);
  }
}

const modelHash = createHash("sha256")
  .update(await readFile(join(DIST_ROOT, "models/pose_landmarker_full-float16-v1.task")))
  .digest("hex");
if (modelHash !== MODEL_SHA256) {
  fail(`Pose model integrity check failed: received ${modelHash}.`);
}

const voiceManifest = JSON.parse(
  await readFile(resolve("src/data/coachVoiceManifest.v2.json"), "utf8")
);
if (voiceManifest.packId !== "maritime-command-v2") {
  fail(`Unexpected coach voice pack: ${voiceManifest.packId ?? "missing"}.`);
}
const expectedVoiceHashes = new Set(
  Object.values(voiceManifest.profiles).flatMap((profile) =>
    Object.values(profile).map(({ sha256 }) => sha256)
  )
);
const coachVoiceFiles = details.filter(({ file }) => file.endsWith(".mp3"));
const totalCoachVoiceAudio = coachVoiceFiles.reduce((total, file) => total + file.size, 0);
const emittedVoiceHashes = new Set(
  await Promise.all(
    coachVoiceFiles.map(async ({ file }) =>
      createHash("sha256").update(await readFile(file)).digest("hex")
    )
  )
);
if (
  expectedVoiceHashes.size !== 22 ||
  coachVoiceFiles.length !== 22 ||
  emittedVoiceHashes.size !== 22 ||
  [...expectedVoiceHashes].some((hash) => !emittedVoiceHashes.has(hash))
) {
  fail("Production output must contain the exact 22-file verified coach voice pack.");
}
if (totalCoachVoiceAudio > budgets.totalCoachVoiceAudio) {
  fail(
    `Coach voice audio is ${formatBytes(totalCoachVoiceAudio)}; budget is ` +
      `${formatBytes(budgets.totalCoachVoiceAudio)}.`
  );
}

if (totalOutput > budgets.totalOutput) {
  fail(
    `Build output is ${formatBytes(totalOutput)}; budget is ${formatBytes(budgets.totalOutput)}.`
  );
}

const sourceMaps = details.filter(({ file }) => file.endsWith(".map"));
if (sourceMaps.length > 0) {
  fail(`Production source maps were emitted: ${sourceMaps.map(({ file }) => relative(DIST_ROOT, file)).join(", ")}`);
}

const fontFiles = details.filter(({ file }) => /\.(?:woff2?|ttf|otf)$/i.test(file));
const totalFonts = fontFiles.reduce((total, file) => total + file.size, 0);
if (fontFiles.length === 0 || totalFonts > budgets.totalFonts) {
  fail(
    `Expected bounded self-hosted fonts; found ${fontFiles.length} files totaling ${formatBytes(totalFonts)} ` +
      `(budget ${formatBytes(budgets.totalFonts)}).`
  );
}

const forbiddenRuntimeOrigins = [
  "api.openai.com",
  "huggingface.co",
  "hf.space",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "cdn.jsdelivr.net",
  "storage.googleapis.com"
];
const textDeploymentFiles = details.filter(({ file }) =>
  /(?:\.html|\.css|\.js|_headers|_redirects)$/i.test(file)
);
for (const { file } of textDeploymentFiles) {
  const contents = await readFile(file, "utf8");
  const forbiddenOrigin = forbiddenRuntimeOrigins.find((origin) => contents.includes(origin));
  if (forbiddenOrigin) {
    fail(`Production output references forbidden runtime origin ${forbiddenOrigin} in ${relative(DIST_ROOT, file)}.`);
  }
  if (contents.includes("/api/realtime-session") || contents.includes("/api/realtime-cue")) {
    fail(`Production output references a retired Realtime route in ${relative(DIST_ROOT, file)}.`);
  }
}

const JavaScriptFiles = details.filter(({ file }) => file.endsWith(".js"));
const oversizedJavaScript = JavaScriptFiles.filter(
  ({ size }) => size > budgets.individualJavaScript
);
if (oversizedJavaScript.length > 0) {
  fail(
    `JavaScript chunk budget exceeded: ${oversizedJavaScript
      .map(({ file, size }) => `${relative(DIST_ROOT, file)} (${formatBytes(size)})`)
      .join(", ")}`
  );
}

const indexHtml = await readFile(join(DIST_ROOT, "index.html"), "utf8");
const initialScripts = [...indexHtml.matchAll(/<script[^>]+src=["']([^"']+\.js)["']/g)];
if (initialScripts.length !== 1) {
  fail(`Expected one initial JavaScript entry, found ${initialScripts.length}.`);
}

// Module preloads are part of the cold visit even when a stable runtime
// chunk can be reused across deployments.
const initialFiles = new Set([initialScripts[0][1]]);
for (const [link] of indexHtml.matchAll(/<link\b[^>]*>/g)) {
  if (!/\brel=["']modulepreload["']/.test(link)) continue;
  const href = link.match(/\bhref=["']([^"']+\.js)["']/)?.[1];
  if (!href) fail("Expected a local JavaScript URL in modulepreload.");
  initialFiles.add(href);
}
let initialScriptSize = 0;
for (const src of initialFiles) {
  const path = join(DIST_ROOT, src.replace(/^\.?\//, ""));
  initialScriptSize += (await stat(path)).size;
}
if (initialScriptSize > budgets.initialJavaScript) {
  fail(
    `Initial JavaScript is ${formatBytes(initialScriptSize)}; budget is ${formatBytes(budgets.initialJavaScript)}.`
  );
}

const headers = await readFile(join(DIST_ROOT, "_headers"), "utf8");
for (const header of [
  "Content-Security-Policy:",
  "Permissions-Policy:",
  "Referrer-Policy:",
  "X-Content-Type-Options:"
]) {
  if (!headers.includes(header)) {
    fail(`Deployment headers are missing ${header}`);
  }
}
const staticCsp = headers.split("\n").find((line) => line.includes("Content-Security-Policy:"));
if (!staticCsp?.includes("connect-src 'self'") || /https?:\/\//.test(staticCsp)) {
  fail("Static-host CSP must keep connections and runtime assets same-origin.");
}

function staticCachePolicy(pathPattern) {
  const escapedPattern = pathPattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const section = headers.match(
    new RegExp(`(?:^|\\n)${escapedPattern}\\n((?:[ \\t]+[^\\n]+\\n?)*)`, "u")
  )?.[1];
  return section
    ?.split("\n")
    .map((line) => line.trim())
    .find((line) => line.startsWith("Cache-Control:"));
}

if (staticCachePolicy("/assets/*") !== "Cache-Control: public, max-age=31536000, immutable") {
  fail("Static-host hashed assets must use the immutable cache policy.");
}
if (staticCachePolicy("/index.html") !== "Cache-Control: public, max-age=0, must-revalidate") {
  fail("Static-host application HTML must revalidate.");
}
for (const pathPattern of ["/models/*", "/vendor/*"]) {
  if (staticCachePolicy(pathPattern) !== "Cache-Control: public, max-age=0, must-revalidate") {
    fail(`Static-host fixed-path assets must revalidate: ${pathPattern}`);
  }
}

const vercel = JSON.parse(await readFile(resolve("vercel.json"), "utf8"));
if (vercel.outputDirectory !== "dist" || vercel.rewrites?.[0]?.destination !== "/index.html") {
  fail("vercel.json must publish dist and retain the SPA fallback.");
}
if (vercel.functions !== undefined) {
  fail("The static voice deployment must not define serverless functions.");
}

const globalVercelHeaders = vercel.headers?.find(({ source }) => source === "/(.*)")?.headers;
if (!Array.isArray(globalVercelHeaders)) {
  fail("vercel.json must define global deployment headers.");
}

const vercelHeaderNames = new Set(globalVercelHeaders.map(({ key }) => key));
for (const header of [
  "Content-Security-Policy",
  "Permissions-Policy",
  "Referrer-Policy",
  "X-Content-Type-Options"
]) {
  if (!vercelHeaderNames.has(header)) {
    fail(`vercel.json is missing ${header}.`);
  }
}
const vercelCsp = globalVercelHeaders.find(({ key }) => key === "Content-Security-Policy")?.value;
if (!vercelCsp?.includes("connect-src 'self'") || /https?:\/\//.test(vercelCsp)) {
  fail("Vercel CSP must keep connections and runtime assets same-origin.");
}

function vercelCachePolicy(source) {
  return vercel.headers
    ?.find((entry) => entry.source === source)
    ?.headers?.find(({ key }) => key === "Cache-Control")?.value;
}

if (vercelCachePolicy("/assets/(.*)") !== "public, max-age=31536000, immutable") {
  fail("Vercel hashed assets must use the immutable cache policy.");
}
if (vercelCachePolicy("/index.html") !== "public, max-age=0, must-revalidate") {
  fail("Vercel application HTML must revalidate.");
}
for (const source of ["/models/(.*)", "/vendor/(.*)"]) {
  if (vercelCachePolicy(source) !== "public, max-age=0, must-revalidate") {
    fail(`Vercel fixed-path assets must revalidate: ${source}`);
  }
}

console.log(
  `[build:verify] OK — initial JS ${formatBytes(initialScriptSize)}, largest JS ${formatBytes(
    Math.max(...JavaScriptFiles.map(({ size }) => size))
  )}, voice pack ${formatBytes(totalCoachVoiceAudio)}, output ${formatBytes(totalOutput)}.`
);
