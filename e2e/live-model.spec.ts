import { expect, test } from "@playwright/test";

test("a local camera fixture drives the live model and releases on page hide", async ({
  page,
  browserName
}) => {
  test.skip(browserName !== "chromium", "Uses Chromium canvas capture and WebGL2");
  test.setTimeout(60_000);
  await page.goto("/?view=coach");
  const start = page.getByRole("button", { name: "Start camera" });
  await expect(start).toBeEnabled({ timeout: 25_000 });

  // The only input is the site's existing guide photo. Keep the real worker,
  // MediaPipe model, tracking gate and renderer, with no device permission.
  const camera = await page.evaluateHandle(async () => {
    const image = new Image();
    image.src = document.querySelector(".studio-guide image")!.getAttribute("href")!;
    await image.decode();
    const source = document.createElement("canvas");
    source.width = image.width;
    source.height = image.height;
    const ctx = source.getContext("2d")!;
    const draw = () => ctx.drawImage(image, 0, 0);
    draw();
    const timer = window.setInterval(draw, 80);
    const stream = source.captureStream(12);
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", { value: async () => stream });
    Object.defineProperty(navigator.permissions, "query", {
      value: async () => Object.assign(new EventTarget(), { state: "granted" })
    });
    return { track: stream.getVideoTracks()[0], timer };
  });
  await start.click();
  await page.getByRole("button", { name: "3D movement detail" }).click();
  const model = page.getByLabel("3D swing model");
  await expect(model).toHaveAttribute("data-rendered", "true", { timeout: 20_000 });
  await expect.poll(() => camera.evaluate(({ track }) => track.readyState)).toBe("live");
  await camera.evaluate(({ timer }) => window.clearInterval(timer));
  await expect(model).toBeHidden();
  await expect(page.getByText("Waiting for a clear side view")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect.poll(() => camera.evaluate(({ track }) => track.readyState)).toBe("ended");
  await expect(start).toBeVisible();
});
