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
  // The shoulder stays in view until the user asks for the entire pose.
  await expect(page.locator(".movement-stage")).toHaveClass(/close-study/);
  const muscle = button("Infraspinatus muscle");
  await expect(muscle).toBeInViewport();
  await button("Show muscle labels").click();
  await expect(muscle).toBeHidden();
  await button("Show muscle labels").click();
  await muscle.click();
  await expect(card).toBeVisible();
  await page.getByLabel("Interactive 3D exercise").press("Home");
  await expect(card).toBeHidden();
  await expect(button("Quadriceps")).toBeInViewport();
});

test("a left joint close-up survives isolation, link sharing and mobile inspection", async ({
  page,
  browserName
}) => {
  test.skip(browserName !== "chromium", "WebGL2 fixture");
  test.setTimeout(90000);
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
  await page.goto("/?exercise=squat&layer=dissect&at=0.79");
  const picker = page.getByLabel("Dissection focus");
  await picker.waitFor({ timeout: 30000 });
  await picker.selectOption("inner");
  const graph = button("Toggle joint guide");
  await expect(graph).toContainText("Hip bend");
  await button("Show left joint").click();
  await button("Isolate pair").click();
  await button("Copy exercise link").click();
  const link = await page.locator("body").getAttribute("data-study");
  expect(link).toContain("group=inner&side=left&pair=1");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(link!);
  await expect(button("Show right joint")).toBeVisible({ timeout: 30000 });
  await expect(button("Isolate pair")).toHaveAttribute("aria-pressed", "true");
  await graph.click();
  await expect(page.getByLabel("Illustrative joint bend")).toContainText("L Hip");
  await graph.click();
  await expect(button("Isolate pair")).toHaveAttribute("aria-pressed", "true");
  await button("Adductor magnus").click();
  await expect(page.getByRole("region", { name: "Structure study" })).toContainText("Left");
  await button("Close structure").click();
  await picker.selectOption("cap");
  await expect(graph).toContainText("Arm lift");
  await picker.selectOption("menisci");
  await expect(graph).toContainText("Knee bend");
  await expect(button("Medial")).toBeInViewport();
  await expect(button("Lateral")).toBeInViewport();
  await expect(button("Isolate pair")).toHaveAttribute("aria-pressed", "false");
});
