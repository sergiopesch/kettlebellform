import { expect, test } from "@playwright/test";

test("open the anatomy example by URL and switch workspaces without requesting a camera", async ({ page }) => {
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
  await page.getByRole("button", { name: "Back to setup" }).click();
  await expect(page).toHaveURL("/?view=coach");
  await page.getByRole("button", { name: "Preview coaching" }).click();
  await expect(page).toHaveURL("/?view=anatomy");
  await page.getByRole("button", { name: "Analyze a clip" }).click();
  await expect(page).toHaveURL("/?view=clip");
  await expect(page.getByRole("button", { name: "Choose a video" })).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-camera-requested", "yes");
});
