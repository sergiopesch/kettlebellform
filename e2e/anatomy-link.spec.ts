import { expect, test } from "@playwright/test";

test("open the anatomy example by URL and switch workspaces without requesting a camera", async ({ page }) => {
  const workers: string[] = [];
  page.on("worker", (worker) => workers.push(worker.url()));
  await page.addInitScript(() => {
    if (navigator.mediaDevices) {
      navigator.mediaDevices.getUserMedia = async () => {
        document.documentElement.dataset.cameraRequested = "yes";
        throw new Error("Unexpected camera request");
      };
    }
  });
  await page.goto("/?view=anatomy");
  await expect(page.getByRole("heading", { name: "Swing lab" })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Scrub swing" })).toBeVisible();
  await expect(page).toHaveTitle("KB FORM · Swing lab");
  expect(workers.filter((url) => url.includes("poseWorker"))).toEqual([]);
  await page.getByRole("button", { name: "Back to setup" }).click();
  await expect(page).toHaveURL("/?view=coach");
  await expect(page).toHaveTitle("KB FORM · Live coach");
  await page.getByRole("button", { name: "Preview coaching" }).click();
  await expect(page).toHaveURL("/?view=anatomy");
  await page.getByRole("button", { name: "Analyze a clip" }).click();
  await expect(page).toHaveURL("/?view=clip");
  await expect(page.getByRole("button", { name: "Choose a video" })).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-camera-requested", "yes");
});

test("a direct clip visit waits for a usable video before loading the pose engine", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto("/?view=clip");
  await expect(page.getByRole("button", { name: "Choose a video" })).toBeVisible();
  await expect(page).toHaveTitle("KB FORM · Clip review");
  expect(requests.filter((url) => /poseWorker|atlas-.*\.bin|athlete-.*\.glb|\.wasm$|\.task$/.test(url))).toEqual([]);
});
