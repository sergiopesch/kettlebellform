import { expect, test } from "@playwright/test";

test("explore, compare and replay examples without camera access", async ({ page }) => {
  test.setTimeout(60000);
  await page.addInitScript(() => {
    if (navigator.mediaDevices) {
      navigator.mediaDevices.getUserMedia = async () => {
        document.body.dataset.requestedCamera = "yes";
        throw new Error("No camera in example mode");
      };
    }
  });
  await page.goto("/?view=coach");
  await page.getByRole("button", { name: "Swing lab" }).click();
  const scrubber = page.getByRole("slider", { name: "Scrub swing" });
  await page.getByRole("button", { name: "Backswing" }).click();
  await expect(scrubber).toHaveValue("0");
  await page.getByLabel("Compare with").selectOption({ label: "Rep 2" });
  await expect(page.getByText(/Blue outline · Rep 2/)).toBeVisible();
  await page.getByRole("button", { name: /Jump to largest difference/ }).click();
  await expect(scrubber).toHaveValue("360");
  await expect(page.getByText(/13° of knee bend/)).toBeVisible();
  await page.getByRole("button", { name: "Rep 2" }).click();
  await expect(page.getByText(/Blue outline · Rep 1/)).toBeVisible();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(scrubber).toHaveAttribute("aria-valuetext", /Finish/);
  await scrubber.press("ArrowRight");
  const beforePlay = await scrubber.inputValue();
  await page.getByRole("button", { name: "Play replay" }).click();
  await expect(scrubber).not.toHaveValue(beforePlay);
  await page.getByRole("button", { name: "Pause replay" }).click();
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    // Software WebGL can keep the previous viewport until the next paint.
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole("button", { name: "Back to setup" }).click();
  await expect(page.getByRole("button", { name: "Start camera" })).toBeVisible();
  await expect(page.locator("body")).not.toHaveAttribute("data-requested-camera", "yes");
});

test("rotate, inspect and loop the skinned model", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Other runners can lack WebGL2");
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /shader|webgl|three\.js/i.test(m.text())) errors.push(m.text());
  });
  await page.goto("/?view=coach");
  const asset = page.waitForResponse((response) => response.url().endsWith(".glb"));
  await page.getByRole("button", { name: "Swing lab" }).click();
  expect((await asset).ok()).toBe(true);
  const canvas = page.getByLabel("3D swing model");
  await expect(canvas).toHaveAttribute("data-rendered", "true");
  const initial = await canvas.screenshot();
  await page.getByRole("button", { name: "Front view" }).click();
  await expect.poll(async () => !(await canvas.screenshot()).equals(initial)).toBe(true);
  const bounds = (await canvas.boundingBox())!;
  const x = bounds.x + bounds.width / 2,
    y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 90, y + 10);
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "Front view" })).toHaveAttribute("aria-pressed", "false");
  for (const name of [
    "Zoom in",
    "Reset view",
    "Regions",
    "Shoulders",
    "Back view",
    "Joints",
    "Find deepest hinge",
    "Loop current phase"
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
  }
  await expect(page.getByText("Looping Backswing")).toBeVisible();
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", /Backswing/);
  await page.getByRole("button", { name: "Pause replay" }).click();
  expect(errors).toEqual([]);
});

test("keeps a scrubbable joint trace without WebGL", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "WebGL2RenderingContext", { value: undefined })
  );
  await page.goto("/?view=coach");
  await page.getByRole("button", { name: "Swing lab" }).click();
  await expect(page.getByRole("img", { name: "2D pose trace" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Regions" })).toBeHidden();
  await page.getByRole("button", { name: "4K anatomy guide" }).click();
  const guide = page.getByRole("dialog", { name: "Kettlebell swing anatomy" });
  await expect(guide).toBeVisible();
  await expect
    .poll(() =>
      guide.getByRole("img").evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])
    )
    .toEqual([3840, 2160]);
  await guide.getByRole("button", { name: "See detail" }).click();
  await expect(guide.getByRole("button", { name: "Fit guide" })).toBeVisible();
  await guide.getByRole("button", { name: "Full swing" }).click();
  await expect(guide.getByRole("link", { name: "Save 4K" })).toHaveAttribute(
    "download",
    "KB-FORM-study.webp"
  );
  await expect(guide.getByRole("img")).toHaveAttribute("alt", /Two-hand swing/);
  await expect
    .poll(() =>
      guide.getByRole("img").evaluate(async (image: HTMLImageElement) => {
        await image.decode();
        return [image.naturalWidth, image.naturalHeight];
      })
    )
    .toEqual([3840, 2160]);
  await guide.getByRole("button", { name: "Hip hinge" }).click();
  await expect(guide.getByRole("link", { name: "Save 4K" })).toHaveAttribute(
    "download",
    "KB-FORM-hinge.webp"
  );
  await page.keyboard.press("Escape");
  await expect(guide).toBeHidden();
  await page.getByRole("button", { name: "Rep 2" }).click();
  await page.getByRole("button", { name: "4K anatomy guide" }).click();
  await guide.getByRole("button", { name: "Full swing" }).click();
  await guide.getByRole("button", { name: /Drive/ }).click();
  await expect(guide).toBeHidden();
  await expect(page.getByRole("button", { name: "Rep 1" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("slider")).toHaveValue("648");
  await page.getByText("How angles are measured").click();
  await expect(page.getByText(/Straight is 0°/)).toBeVisible();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", /Finish/);
});
