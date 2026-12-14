import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import react from "@vitejs/plugin-react";
import { build } from "vite";

const root = resolve(import.meta.dirname, "..");
const { values } = parseArgs({ options: { out: { type: "string" } } });
const destination = values.out ? resolve(values.out) : resolve(root, "dist-viewer/KB-FORM.html");

// Keep all chunks in memory. file: pages cannot import neighboring modules
// reliably, even if those files ship alongside the HTML.
const { output } = await build({
  root,
  configFile: false,
  plugins: [react()],
  publicDir: false,
  logLevel: "error",
  build: {
    write: false,
    target: "es2022",
    assetsInlineLimit: () => true,
    cssCodeSplit: false,
    modulePreload: false,
    license: { fileName: "notices.md" },
    rolldownOptions: {
      input: resolve(root, "scripts/viewer/main.tsx"),
      output: { format: "iife", codeSplitting: false }
    }
  }
});

const entry = output.find((file) => file.type === "chunk" && file.isEntry);
const css = output.find((file) => file.fileName.endsWith(".css"));
const notices = output.find((file) => file.fileName === "notices.md");
// Inlined import() calls can still reference the entry in Rolldown metadata.
if (
  !entry || !css || !notices || output.length !== 3 ||
  entry.imports.length || entry.dynamicImports.some((file) => file !== entry.fileName)
) {
  throw new Error(`Viewer must be self-contained. Emitted files: ${output.map((file) => file.fileName)}`);
}

// The Vite license manifest covers JS dependencies but omits fonts from CSS.
const fonts = ["@fontsource-variable/inter", "@fontsource/barlow-condensed"];
const fontLicenses = await Promise.all(
  fonts.map((name) => readFile(resolve(root, "node_modules", name, "LICENSE"), "utf8"))
);
const credits = [notices.source, ...fontLicenses].join("\n\n");

// Allow the loaders to fetch embedded asset data URLs only.
const script = entry.code.replace(/<\/script/gi, "<\\/script");
const digest = createHash("sha256").update(script).digest("base64");
const favicon = await readFile(resolve(root, "public/favicon.svg"), "base64");
const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#0e0f10">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; connect-src data: blob:; base-uri 'none'; form-action 'none'">
  <link rel="icon" href="data:image/svg+xml;base64,${favicon}">
  <title>KB FORM · Movement lab</title>
  <style>${css.source}</style>
</head>
<body>
  <div id="root">Open this file in a browser with JavaScript enabled to explore KB FORM.</div>
  <script>${script}</script>
  <template id="credits">
    Athlete derived from MakeHuman data (CC0).
    BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan
    Kousaku Okubo, https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
    https://creativecommons.org/licenses/by-sa/2.1/jp/
    Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0
    Gauthier Kervyn, https://github.com/Z-Anatomy/Models-of-human-anatomy
    KB FORM selected, simplified and rigged musculoskeletal meshes for the viewer.
    Adapted atlas data licensed under CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/
    ${credits.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}
  </template>
</body>
</html>`;

await mkdir(dirname(destination), { recursive: true });
await writeFile(destination, html);
console.log(`Wrote ${destination} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KiB)`);
