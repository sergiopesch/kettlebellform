// Compose the science plate directly at delivery resolution with local fonts.
// Joint markers are camera projections from render-study.py, never hand placed.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";

const [raw, output] = process.argv.slice(2);
if (!raw?.endsWith(".png") || !output)
  throw new Error("Expected cycles.png and an output path without extension");
const data = async (path, type) => "data:" + type + ";base64," + (await readFile(path)).toString("base64");
const input = {
  image: await data(raw, "image/png"),
  inter: await data(
    "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
    "font/woff2"
  ),
  display: await data(
    "node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2",
    "font/woff2"
  ),
  ...JSON.parse(await readFile(raw.slice(0, -4) + ".json", "utf8"))
};
const phases = input.sequence?.map(({ sample }) => sample.phase).join(" ");
if (input.sequence ? phases !== "Backswing Drive Finish" : input.sample?.phase !== "Backswing")
  throw new Error("Expected the hinge or the three example phases in order.");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, offline: true });
  await page.setContent(
    `<!doctype html><body style="margin:0;background:#090d11"><canvas width="3840" height="2160" style="width:100%;display:block"></canvas>`
  );
  await page.evaluate(async ({ image, inter, display, labels, sample, sequence }) => {
    const photo = new Image();
    photo.src = image;
    await photo.decode();
    for (const [name, src, weight] of [
      ["Inter", inter, "100 900"],
      ["Barlow", display, "700"]
    ]) {
      const face = new FontFace(name, "url(" + src + ")", { weight });
      await face.load();
      document.fonts.add(face);
    }
    const canvas = document.querySelector("canvas");
    const ctx = canvas.getContext("2d", { alpha: false });
    const w = canvas.width,
      h = canvas.height;
    if (photo.naturalWidth !== w || photo.naturalHeight !== h)
      throw new Error("Render at native 3840 × 2160 before adding labels");
    ctx.drawImage(photo, 0, 0, w, h);
    const lime = "#c1fa55",
      sky = "#8ac7ff",
      white = "#f4f6f6",
      grey = "#b6c3cc";
    function line(path, color, width = 3) {
      ctx.beginPath();
      for (const [x, y] of path) ctx.lineTo(x, y);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    function text(label, x, y, size, colour = white, weight = 500, condensed = false, tracking = 0) {
      ctx.fillStyle = colour;
      ctx.font = weight + " " + size + "px " + (condensed ? "Barlow" : "Inter");
      ctx.letterSpacing = tracking + "px";
      ctx.fillText(label, x, y);
    }
    const shade = ctx.createLinearGradient(0, 1490, 0, 2160);
    shade.addColorStop(0, "#070b1000");
    shade.addColorStop(0.59, "#070b1011");
    shade.addColorStop(1, "#070b10e8");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 1490, w, 670);
    const side = 105;
    line(
      [
        [side, 58],
        [side + 31, 90],
        [side, 122]
      ],
      lime,
      14
    );
    line(
      [
        [side + 36, 58],
        [side + 67, 90],
        [side + 36, 122]
      ],
      lime,
      14
    );
    ctx.save();
    ctx.translate(side + 99, 128);
    ctx.transform(1, 0, -0.11, 1, 0, 0);
    text("KB FORM", 0, 0, 98, white, 700, true);
    ctx.restore();
    text("S W I N G    L A B", 616, 114, 35, lime, 700);
    line(
      [
        [976, 100],
        [3190, 100]
      ],
      "#394148",
      2
    );
    text("ANATOMY   /   " + (sequence ? "02" : "01"), 3260, 114, 36, grey, 620, false, 6);
    function marker(x, y, colour) {
      ctx.beginPath();
      ctx.arc(x, y, 19, 0, 2 * Math.PI);
      ctx.fillStyle = "#131719ed";
      ctx.fill();
      ctx.strokeStyle = colour;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, 2 * Math.PI);
      ctx.fillStyle = colour;
      ctx.fill();
    }
    if (sequence) {
      const parts = ["Hip", "Knee", "Shoulder"];
      const captions = [
        ["The hips move back as the bell", "passes between the thighs."],
        ["The hips and knees extend as", "the bell swings forward."],
        ["The torso is upright as the bell", "reaches shoulder height."]
      ];
      sequence.forEach(({ sample, labels }, i) => {
        const column = side + (i * w) / 3;
        const joint = parts[i];
        const [u, v] = labels[joint];
        const x = u * w,
          y = v * h;
        const colour = i === 1 ? sky : lime;
        text("0" + (i + 1), column, 278, 94, colour, 700, true);
        text(sample.phase.toUpperCase(), column + 112, 278, 94, white, 700, true);
        text("Example   ·   " + (sample.time / 1000).toFixed(2) + " s", column, 339, 38, grey);
        const last = i === 2;
        const elbow = x - 170;
        const end = last ? 2240 : column;
        const path = [
          [x, y],
          [elbow, y - 202],
          [end, y - 202]
        ];
        line(path, "#10171bcc", 9);
        line(path, colour, 3);
        marker(x, y, colour);
        text(joint.toUpperCase(), end, y - 239, 42, colour, 670, false, 5);
        line(
          [
            [column, 1852],
            [column + 1030, 1852]
          ],
          "#677780",
          2
        );
        line(
          [
            [column, 1852],
            [column + 100, 1852]
          ],
          colour,
          5
        );
        text(captions[i][0], column, 1934, 47);
        text(captions[i][1], column, 1998, 47);
      });
    } else {
      text("THE HIP", side, 384, 167, white, 700, true);
      text("HINGE", side, 535, 167, white, 700, true);
      line(
        [
          [side, 628],
          [side + 104, 628]
        ],
        lime,
        8
      );
      text("BACKSWING", side, 733, 43, lime, 700, false, 5);
      text("Example  ·  " + (sample.time / 1000).toFixed(2) + " s", side, 803, 43, grey);
      const callout = (label, degree, colour, leader, endY) => {
        const [u, v] = labels[label],
          x = w * u,
          y = h * v;
        line(
          [
            [x, y],
            [leader, y],
            [leader + 93, endY],
            [3165, endY]
          ],
          "#10171bcc",
          9
        );
        line(
          [
            [x, y],
            [leader, y],
            [leader + 93, endY],
            [3165, endY]
          ],
          colour,
          3
        );
        marker(x, y, colour);
        text(label.toUpperCase() + " BEND", 3220, endY - 37, 39, colour, 680, false, 4);
        text(Math.round(degree) + "°", 3213, endY + 104, 139, white, 700, true);
      };
      callout("Hip", sample.hip, lime, 2900, 896);
      callout("Knee", sample.knee, sky, 2900, 1302);
      text("Model inputs", 3220, 1620, 37, white, 670);
      text("Measured from", 3220, 1678, 36, grey);
      text("straight alignment", 3220, 1726, 36, grey);
      text("in the side view.", 3220, 1774, 36, grey);
      text("A", side, 1248, 65, lime, 700, true);
      text("Muscle layers", side + 82, 1244, 45, white, 670);
      text("The hips move back", side, 1325, 42);
      text("as the torso inclines", side, 1384, 42);
      text("over the thighs.", side, 1443, 42);
      text("B", side, 1616, 65, lime, 700, true);
      text("Hip extensors", side + 82, 1612, 45, white, 670);
      text("Gluteus maximus", side, 1693, 42);
      text("and the hamstrings", side, 1752, 42);
      text("that cross the hip.", side, 1811, 42);
      line(
        [
          [side, 1975],
          [3735, 1975]
        ],
        "#819098",
        2
      );
      text("A   /   MUSCLE LAYERS", 981, 2019, 32, white, 700, false, 4);
      text("B   /   SELECTED HIP EXTENSORS", 2152, 2019, 32, white, 700, false, 4);
    }
    text(
      "Anatomy adapted from Z-Anatomy (G. Kervyn) and BodyParts3D (DBCLS)   ·   CC BY-SA 4.0   ·   creativecommons.org/licenses/by-sa/4.0/",
      side,
      2100,
      31,
      grey
    );
    text("Illustration only   /   No activation data", 3090, 2100, 31, grey);
  }, input);
  const exportImage = async (suffix, type, quality) => {
    const encoded = await page.evaluate(
      ({ type, quality }) => document.querySelector("canvas").toDataURL(type, quality).split(",")[1],
      { type, quality }
    );
    await writeFile(resolve(output + suffix), Buffer.from(encoded, "base64"));
  };
  await exportImage(".png", "image/png");
  await exportImage(".webp", "image/webp", 0.95);
  await page.screenshot({ path: output + ".jpg", type: "jpeg", quality: 95 });
} finally {
  await browser.close();
}
