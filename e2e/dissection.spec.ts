import { expect, test } from "@playwright/test";

test("dissection follows a pair and returns to it after inspecting either side", async ({
  page,
  browserName
}) => {
  test.skip(browserName !== "chromium", "WebGL2 fixture");
  test.setTimeout(100000);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/?exercise=squat&layer=dissect&at=0.48");
  await expect(page.getByLabel("Interactive 3D exercise")).toHaveAttribute("data-ready", "true", {
    timeout: 30000
  });
  await expect(button("Patella")).toBeVisible();
  await expect(button("Femur")).toBeVisible();
  const picker = page.getByLabel("Dissection focus");
  await picker.click({ trial: true });
  await picker.selectOption("cuff");
  await expect(button("Focus anatomy pair")).toHaveAttribute("aria-pressed", "true");
  await button("Isolate pair").click();
  await expect(button("Isolate pair")).toHaveAttribute("aria-pressed", "true");
  await button("Infraspinatus").click();
  const card = page.getByRole("region", { name: "Structure study" });
  await expect(card).toContainText("Infraspinatus");
  await button("Show skeleton").click();
  await expect(button("Show skeleton")).toHaveAttribute("aria-pressed", "false");
  await button("Left side").click();
  await expect(card).toContainText("Left");
  await expect(button("Show skeleton")).toHaveAttribute("aria-pressed", "false");
  await button("Close structure").click();
  await expect(picker).toHaveValue("cuff");
  await page.setViewportSize({ width: 390, height: 844 });
  await button("Focus anatomy pair").click();
  await expect(button("Focus anatomy pair")).toHaveAttribute("aria-pressed", "false");
  await picker.click({ trial: true });
  await button("Infraspinatus").click();
  await expect(card).toContainText("Infraspinatus");
  await button("Muscles").click();
  await expect(picker).toBeHidden();
  await expect(button("Quadriceps")).toBeInViewport();
});
