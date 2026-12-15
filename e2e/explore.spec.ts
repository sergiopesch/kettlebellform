import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function open(page: Page, search: string) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (url: string) => document.body.setAttribute("data-link", url) }
    });
  });
  await page.goto("/?exercise=squat&at=0.48&" + search);
  const canvas = page.getByLabel("Interactive 3D exercise");
  await expect(canvas).toHaveAttribute("data-ready", "true", { timeout: 30000 });
  return canvas;
}

async function camera(page: Page) {
  await button(page, "Copy exercise link").click();
  const url = new URL((await page.locator("body").getAttribute("data-link"))!);
  const keys = ["at", "zoom", "yaw", "pitch", "x", "y", "follow", "target"];
  return Object.fromEntries(keys.map((key) => [key, url.searchParams.get(key)]));
}

test("layer changes preserve a panned camera and the on-screen joint positions", async ({
  page,
  browserName
}) => {
  test.skip(browserName !== "chromium", "WebGL2 fixture");
  test.setTimeout(120000);
  const canvas = await open(page, "layer=dissect&group=quads&zoom=2.4&yaw=-1.2&path=1");
  await canvas.press("Shift+ArrowDown");
  await canvas.press("Shift+ArrowRight");
  const before = await camera(page);
  expect(before).toMatchObject({ zoom: "2.4", follow: "quads" });
  expect(Number(before.x)).toBeLessThan(0);
  const rect = await canvas.boundingBox();
  const points = page.locator(".joint-guide polyline");
  const reference = await points.getAttribute("points");
  expect(reference).toBeTruthy();
  for (const layer of ["Body", "Bones", "Muscles", "Peel", "Explode", "Dissect"]) {
    await button(page, layer).click();
    expect(await camera(page)).toEqual(before);
    expect(await canvas.boundingBox()).toEqual(rect);
    // The clothed figure has its own bind pose.
    if (layer !== "Body") await expect(points).toHaveAttribute("points", reference!);
  }
  await expect(page.getByLabel("Dissection focus")).toHaveValue("quads");
  await expect(button(page, "Focus anatomy pair")).toHaveAttribute("aria-pressed", "true");
});

test("phone pinch, region comparison and playback stay independent", async ({ browser, browserName }) => {
  test.skip(browserName !== "chromium", "Chromium multi-touch fixture");
  test.setTimeout(120000);
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce"
  });
  try {
    const canvas = await open(page, "layer=explode&labels=0&spread=0.58");
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", ...xs: number[]) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: xs.map((x, id) => ({ x, y: 350, id })) });
    await touch("touchStart", 135, 215);
    await touch("touchMove", 95, 255);
    await touch("touchMove", 108, 268);
    await touch("touchEnd");
    const view = await camera(page);
    expect(Number(view.zoom)).toBeCloseTo(2);
    expect(Number(view.x)).not.toBe(0);
    await expect(page.locator(".pick-card")).toHaveCount(0);
    await page.getByLabel("Explode region").selectOption("legs");
    const amount = page.getByLabel("Muscle separation");
    await button(page, "Reassemble muscles").tap();
    await expect(amount).toHaveValue("0");
    await button(page, "Restore separation").tap();
    await expect(amount).toHaveValue("0.58");
    for (const layer of ["Peel", "Bones", "Explode"]) {
      await button(page, layer).tap();
      expect(await camera(page)).toEqual(view);
    }
    await expect(page.getByLabel("Explode region")).toHaveValue("legs");
    await button(page, "Play movement").tap();
    await button(page, "Muscles").tap();
    await button(page, "Explode").tap();
    await expect(page.getByLabel("Scrub movement")).not.toHaveValue("0.48");
    await button(page, "Pause movement").tap();
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(canvas).toBeVisible();
    await button(page, "Reassemble muscles").tap();
    await expect(amount).toHaveValue("0");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    for (const [width, height] of [
      [568, 320],
      [844, 390]
    ]) {
      await page.setViewportSize({ width, height });
      await expect(button(page, "Play movement")).toBeInViewport({ ratio: 1 });
      await button(page, "Restore separation").tap();
      await expect(amount).toHaveValue("0.58");
      await button(page, "Reassemble muscles").tap();
      await expect(amount).toHaveValue("0");
    }
  } finally {
    await page.close();
  }
});
