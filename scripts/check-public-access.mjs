// Probe a deployed KB FORM without a Vercel session, bypass token or camera permission.
// From the repo root: node scripts/check-public-access.mjs https://kettlebellform.vercel.app
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

const production = "https://kettlebellform.vercel.app";
const origin = process.argv[2] ?? production;
const local = /^http:\/\/127\.0\.0\.1:\d+$/.test(origin);
const preview = /^https:\/\/kettlebellform-[a-z0-9-]+-sergiopeschs-projects\.vercel\.app$/.test(origin);
assert.ok(origin === production || preview || local, "Expected a KB FORM origin, without a path or query");
const destination = new URL("/?exercise=squat&layer=slice&plane=y&site=thigh&at=0.48", origin);
const output = process.env.KB_SCREENSHOTS;
const browser = await chromium.launch({
  executablePath: process.env.KB_CHROMIUM || undefined,
  args: ["--enable-unsafe-swiftshader"]
});

async function capture(page, name) {
  if (!output) return;
  await mkdir(output, { recursive: true });
  await page.screenshot({ path: join(output, destination.hostname + "-" + name + ".png") });
}

async function check() {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 940 },
    permissions: [],
    serviceWorkers: "block"
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text().slice(0, 200));
  });
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.origin === origin && response.status() >= 400)
      errors.push(response.status() + " " + url.pathname);
  });

  // Stop at an authorization challenge. Never follow a sign-in redirect or
  // count its HTTP 200 as a successful public visit.
  const first = await context.request.get(destination.href, { maxRedirects: 0, timeout: 30000 });
  const status = first.status();
  const redirect = first.headers().location;
  const login = redirect && new URL(redirect, destination).hostname === "vercel.com";
  if (preview && (status === 401 || status === 403 || (status >= 300 && status < 400 && login))) {
    console.log("Anonymous preview unavailable (HTTP " + status + ")");
    return "restricted";
  }
  assert.equal(status, 200, "Unexpected HTTP response from " + origin);
  assert.match(first.headers()["content-type"] ?? "", /^text\/html/i);
  await first.dispose();
  await context.clearCookies();
  const response = await page.goto(destination.href, { waitUntil: "domcontentloaded", timeout: 45000 });
  assert.equal(response?.status(), 200);
  assert.equal(page.url(), destination.href);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const title = await page.title();
  let result;
  if (title === "KB FORM · On-device swing coach" && origin === production) {
    await expect(page.getByRole("heading", { name: "Set up your camera" })).toBeVisible();
    await button("Open settings").click();
    await expect(page.getByRole("dialog", { name: "Coaching setup" })).toBeVisible();
    await button("Close settings").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await capture(page, "coach");
    result = "coach";
  } else {
    assert.equal(title, "KB FORM · Movement lab");
    await expect(page.getByRole("heading", { name: "Goblet squat" })).toBeVisible();
    await expect(page.getByLabel("Interactive 3D exercise")).toHaveAttribute("data-ready", "true", {
      timeout: 45000
    });
    const map = page.getByLabel("Section map", { exact: true });
    const structures = page.getByLabel("Section structure", { exact: true });
    await expect(map).toBeVisible();
    await expect(button("Axial")).toHaveAttribute("aria-pressed", "true");
    await structures.selectOption("Vastus lateralis muscle · Right", { timeout: 15000 });
    await expect(button("Inspect")).toBeVisible();
    await capture(page, "desktop");
    const axial = await map.evaluate((canvas) => canvas.toDataURL());
    await button("Sagittal").click();
    await expect(button("Sagittal")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(async () => (await map.evaluate((canvas) => canvas.toDataURL())) !== axial).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(map).toBeInViewport();
    await button("Show 3D model").click();
    await expect(page.getByLabel("Interactive 3D exercise")).toBeVisible();
    await button("Show section map").click();
    await expect(map).toBeVisible();
    await expect(button("Sagittal")).toHaveAttribute("aria-pressed", "true");
    await capture(page, "mobile");
    result = "lab";
  }
  await expect(page.locator("vite-error-overlay")).toHaveCount(0);
  assert.deepEqual(errors, [], "Runtime, console or asset errors");
  console.log("HTTP 200, signed-out interaction passed for " + title);
  return result;
}

try {
  console.log("Checking " + destination.href);
  const result = await check();
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, "result=" + result + "\n");
  if (process.env.GITHUB_STEP_SUMMARY) {
    const label = {
      lab: "Public movement lab. Tested the squat section, plane change and mobile controls.",
      coach: "Public legacy swing coach. Settings opened. The anatomy lab is absent.",
      restricted: "Anonymous preview unavailable. No app interactions were verified."
    };
    await appendFile(
      process.env.GITHUB_STEP_SUMMARY,
      "- [" + destination.hostname + "](" + destination.href + ") — " + label[result] + "\n"
    );
  }
  // A protected preview is an explicit, separate outcome for the workflow.
  if (result === "restricted" && !process.env.GITHUB_OUTPUT) process.exitCode = 2;
} finally {
  await browser.close();
}
