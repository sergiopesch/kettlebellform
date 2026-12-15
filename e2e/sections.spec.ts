import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("a shared cursor, tissue and cut survive plane changes, playback, rotation and a 4K export", async ({
  page,
  browserName
}) => {
  test.skip(browserName !== "chromium", "WebGL2 fixture");
  test.setTimeout(150000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (link: string) => {
          document.body.dataset.study = link;
        }
      }
    });
  });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const map = field("Section map");
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?exercise=squat&layer=skeleton&at=0.48&zoom=1.35");
  await button("Cross-section").click({ timeout: 30000 });
  await expect(map).toBeVisible();
  const body = page.locator("body");
  const depth = field("Section depth");
  const part = field("Section structure");
  await expect(part.locator("option")).not.toHaveCount(1);
  await map.click();
  await expect(part).not.toHaveValue("");
  await part.selectOption("Vastus lateralis muscle · Right");
  await map.press("Shift+ArrowUp");
  await depth.press("ArrowRight");
  await expect(depth).toHaveValue("1");
  await button("Sagittal").click();
  await expect(depth).toHaveValue("0");
  await button("Coronal").click();
  await expect(depth).toHaveValue("10");
  await button("Centre cursor").click();
  await button("Axial").click();
  await depth.press("ArrowRight");
  await button("Coronal").click();
  await depth.press("ArrowLeft");
  await button("Axial").click();
  await expect(depth).toHaveValue("1");
  await field("3D cut").selectOption("near");
  await button("Zoom section in").click();
  await button("Copy exercise link").click();
  const link = await body.getAttribute("data-study");
  const params = new URL(link!).searchParams;
  expect(params.get("segment")).toEqual("Vastus lateralis muscle · Right");
  expect(params.get("cursor")).toEqual("0,1,-1");
  expect(params.get("zoom")).toEqual("1.35");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(link!);
  await expect(map).toBeVisible({ timeout: 30000 });
  await expect(part).toHaveValue("Vastus lateralis muscle · Right");
  await expect(field("3D cut")).toHaveValue("near");
  await expect(depth).toHaveValue("1");
  await button("Show 3D model").click();
  await expect(map).toBeHidden();
  await button("Show section map").click();
  await button("Follow structure").click();
  await expect(depth).toHaveValue("0");
  await button("Inspect").click();
  await expect(page.getByRole("region", { name: "Structure study" })).toContainText("Vastus lateralis");
  await button("Close structure").click();
  await expect(button("Follow structure")).toHaveAttribute("aria-pressed", "true");
  const before = await map.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  await page.locator(".motion-play").click();
  await expect
    .poll(async () => (await map.evaluate((el: HTMLCanvasElement) => el.toDataURL())) !== before)
    .toBe(true);
  await page.locator(".motion-play").click();
  for (const [width, height] of [
    [320, 640],
    [550, 320],
    [844, 390],
    [1280, 840]
  ]) {
    await page.setViewportSize({ width, height });
    await expect(map).toBeInViewport();
    await expect.poll(async () => (await map.boundingBox())?.height).toBeGreaterThan(64);
    await expect(button("Inspect")).toBeInViewport();
  }
  const pending = page.waitForEvent("download", { timeout: 50000 });
  await button("Download 4K PNG").click();
  const png = await readFile(await (await pending).path());
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([3840, 2160]);
  await button("Cross-section").click();
  await expect(map).toHaveCount(0);
  await expect(page.locator(".movement-stage")).toHaveClass(/close-study/);
  expect(errors).toEqual([]);
});

test("the finder opens both cruciates, with a mirrored study and linked knee section", async ({
  page,
  browserName
}) => {
  test.skip(browserName !== "chromium", "WebGL2 fixture");
  test.setTimeout(90000);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/?exercise=squat&at=0.48");
  await button("Find structure").click({ timeout: 30000 });
  await page.getByRole("searchbox").fill("left ACL");
  await button("Anterior cruciate ligament · Left").click();
  await expect(page.getByLabel("Dissection focus")).toHaveValue("cruciate");
  await button("Show right joint").click();
  await button("Isolate pair").click();
  await button("PCL").click();
  const card = page.getByRole("region", { name: "Structure study" });
  await expect(card).toContainText("Posterior cruciate ligament");
  await expect(card).toContainText("Right");
  await button("Close structure").click();
  await expect(button("Isolate pair")).toHaveAttribute("aria-pressed", "true");
  await button("Cross-section").click();
  await expect(page.getByLabel("Section landmark")).toHaveValue("knee");
  await expect(page.getByLabel("Section structure")).toContainText(/cruciate ligament · Right/);
  await page.keyboard.press("Escape");
  await expect(button("Isolate pair")).toHaveAttribute("aria-pressed", "true");
});
