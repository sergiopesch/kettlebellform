import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("download an opaque 4K pose and continue using the same 3D view", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Requires WebGL2 and a browser download");
  test.setTimeout(60_000);
  await page.goto("/?view=anatomy");
  const model = page.getByLabel("3D swing model");
  await expect(model).toHaveAttribute("data-rendered", "true");
  const dimensions = () => model.evaluate((canvas: HTMLCanvasElement) => [canvas.width, canvas.height]);
  await page.getByRole("button", { name: "Find deepest hinge" }).click();
  await page.getByRole("button", { name: "Find structure" }).click();
  const finder = page.getByRole("dialog", { name: "Find structure" });
  await finder.getByRole("searchbox").fill("right glutes");
  await finder.getByRole("button", { name: /Gluteus maximus muscle/ }).click();
  await expect(page.getByRole("button", { name: "Show all", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Inspect", exact: true }).click();
  await expect(page.getByRole("button", { name: "Fit", exact: true })).toBeVisible();
  const before = await dimensions();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download 4K PNG" }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("kb-form-pose-4k.png");
  const png = await readFile(await download.path());

  // Decode the actual file and sample its interior, away from the credit.
  const result = await page.evaluate(
    async (data) => {
      const image = new Image();
      image.src = data;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 96;
      canvas.height = 54;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0, 96, 54);
      const pixels = context.getImageData(0, 0, 96, 54).data;
      const body = context.getImageData(28, 6, 40, 40).data;
      return {
        width: image.naturalWidth,
        height: image.naturalHeight,
        opaque: pixels.every((channel, i) => i % 4 !== 3 || channel === 255),
        hasForeground: body.some((channel, i) => i % 4 !== 3 && channel > 100)
      };
    },
    `data:image/png;base64,${png.toString("base64")}`
  );
  expect(result).toEqual({ width: 3840, height: 2160, opaque: true, hasForeground: true });
  expect(await dimensions()).toEqual(before);
  const front = page.getByRole("button", { name: "Front view" });
  await front.click();
  await expect(front).toHaveAttribute("aria-pressed", "true");
});
