import { expect, test, type Page } from "@playwright/test";

test("exercise selection, playback, separation and structure inspection", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "WebGL2 fixture");
  test.setTimeout(110000);
  await page.goto("/");
  await expect(page).toHaveTitle(/KB FORM/);
  await expect(page.getByLabel("Interactive 3D exercise")).toHaveAttribute("data-ready", "true", {
    timeout: 20000
  });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const library = page.getByRole("complementary", { name: "Exercise library" });
  await expect(library.locator(".exercise-rail button")).toHaveCount(10);
  await library.getByText("Goblet squat").click();
  await expect(page).toHaveURL("/?exercise=squat");
  await button("View sequence").click();
  await expect(page.getByRole("dialog", { name: "Movement sequence" })).toBeVisible();
  await expect(page.locator(".sequence-poses button")).toHaveCount(4);
  await button("Study Pause").click();
  await expect(page.getByLabel("Scrub movement")).toHaveValue("0.48");
  await button("Quadriceps").click();
  await expect(page.locator(".pick-card")).toContainText("Vastus lateralis");
  await button("Left side").click();
  await expect(page.locator(".pick-card")).toContainText("Left");
  await button("In context").click();
  await expect(button("Isolate")).toBeVisible();
  await button("Close structure").click();
  await button("Bones").click();
  await expect(button("Bones")).toHaveAttribute("aria-pressed", "true");
  await expect(button("Femur")).toBeVisible();
  await button("Peel").click();
  const reveal = page.getByLabel("Reveal skeleton");
  await expect(reveal).toHaveValue("0.5");
  await reveal.press("ArrowRight");
  await expect(reveal).toHaveValue("0.505");
  await button("Explode").click();
  await page.getByLabel("Muscle separation").press("End");
  await expect(page.getByLabel("Muscle separation")).toHaveValue("1");
  await button("Brace").click();
  await button("Movement path").click();
  await expect(page.getByLabel("Illustrative joint bend")).toContainText("Knee");
  const scrub = page.getByLabel("Scrub movement");
  await expect(scrub).toHaveValue("0");
  await button("Play movement").click();
  await expect(scrub).not.toHaveValue("0");
  await button("Pause movement").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await button("Next exercise").click();
  await expect(page.getByRole("heading", { name: "Deadlift" })).toBeVisible();
  await expect(button("Play movement")).toBeInViewport();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Deadlift" })).toBeVisible();
  await button("Choose exercise").click();
  const menu = page.getByRole("dialog", { name: "Exercises" });
  await expect(menu.getByRole("button", { name: /Suitcase march/ })).toBeVisible();
  await menu.getByText("Suitcase march").click();
  await expect(page.getByRole("heading", { name: "Suitcase march" })).toBeVisible();
  await page.keyboard.press("2");
  await expect(button("Lift left")).toHaveAttribute("aria-pressed", "true");
});

test("local recording releases camera, saves silent video and withholds unsupported feedback", async ({
  page,
  browserName
}) => {
  test.skip(browserName !== "chromium", "Canvas stream and MediaRecorder fixture");
  test.setTimeout(60000);
  await page.goto("/?exercise=press");
  const camera = await canvasCamera(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Record form").click();
  await expect(page.getByRole("dialog")).toContainText("Strict press");
  expect(await camera.evaluate((c) => c.requests.length)).toBe(0);
  await button("Enable camera").click();
  await expect(page.getByText("Check framing")).toBeVisible({ timeout: 20000 });
  expect(await camera.evaluate((c) => c.requests[0].audio)).toBe(false);
  await button("Start recording").click();
  await expect(page.getByText(/REC [1-9]/)).toBeVisible();
  await button("Stop recording").click();
  await expect(page.getByText(/No clear movement/)).toBeVisible();
  expect(await camera.evaluate((c) => c.tracks[0].readyState)).toBe("ended");
  const video = page.getByLabel("Recorded exercise");
  await expect.poll(() => video.evaluate((v) => (v as HTMLVideoElement).videoWidth)).toBe(480);
  await button("Compare with example").click();
  const reference = page.getByRole("region", { name: "Example poses" });
  await reference.getByRole("button", { name: "Stack" }).click();
  await expect(reference.getByAltText("Strict press · Stack")).toBeVisible();
  await button("Return to review").click();
  await expect(page.getByText(/No clear movement/)).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Save clip" }).click();
  expect((await download).suggestedFilename()).toMatch(/^KB-FORM-press\.(webm|mp4)$/);
  await button("Record again").click();
  await page.getByRole("button", { name: /^left$/i }).click();
  await expect(page.getByRole("dialog")).toContainText("Left side closest");
  await page.getByRole("button", { name: /5s timer/i }).click();
  await button("Enable camera").click();
  await button("Start recording").click();
  await button("Cancel").click();
  expect(await camera.evaluate((c) => c.tracks[1].readyState)).toBe("ended");
  await button("Enable camera").click();
  await expect(button("Start recording")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect.poll(() => camera.evaluate((c) => c.tracks[2].readyState)).toBe("ended");
  await button("Close recorder").click();
  await camera.evaluate((c) => window.clearInterval(c.timer));
});

function canvasCamera(page: Page) {
  return page.evaluateHandle(() => {
    const source = document.createElement("canvas");
    source.width = 480;
    source.height = 320;
    const ctx = source.getContext("2d")!;
    const timer = window.setInterval(() => {
      ctx.fillStyle = "#141719";
      ctx.fillRect(0, 0, 480, 320);
      ctx.fillStyle = "#fff";
      ctx.fillText(String(Date.now()), 20, 20);
    }, 75);
    const requests: MediaStreamConstraints[] = [],
      tracks: MediaStreamTrack[] = [];
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async (opts: MediaStreamConstraints) => {
        requests.push(opts);
        const stream = source.captureStream(12);
        tracks.push(stream.getVideoTracks()[0]);
        return stream;
      }
    });
    return { tracks, requests, timer };
  });
}
// Keep the real camera lifecycle, recorder, video decoder and feedback rules.
// Only the landmark stream is synthetic here. The no-person test uses MediaPipe.
test("seeks the recorded clip to an observed improvement", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Canvas stream and MediaRecorder fixture");
  test.setTimeout(45000);
  await page.route("**/poseWorker-*.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
 self.onmessage=({data})=>{
   if(data.type==="initialize")return self.postMessage({type:"ready"});
   data.frame.close();
   const {jobId, sourceTimestamp:t}=data;
   const a=.7+1.3*Math.sin(Math.PI*Math.min((t%2300)/1900,1))**2;
   const landmarks=Array(33).fill(null);
   const point=(x,y)=>({x,y,visibility:1});
   landmarks[11]=landmarks[12]=point(.5,.24);
   landmarks[14]=point(.5,.41);
   landmarks[16]=point(.5+Math.sin(a)*.1,.41+Math.cos(a)*.15);
   landmarks[24]=point(.5,.52);
   landmarks[26]=point(.5,.7);
   landmarks[28]=point(.5,.9);
   self.postMessage({type:"result",jobId,engineTimestamp:data.engineTimestamp,sourceTimestamp:t,poseCount:1,landmarks});
 };`
    })
  );
  await page.goto("/?exercise=curl");
  const camera = await canvasCamera(page);
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await click("Record form");
  await click("Enable camera");
  await expect(page.getByText("Tracking motion")).toBeVisible();
  await click("Start recording");
  await expect(page.getByText(/REC [5-9]/)).toBeVisible();
  await click("Stop recording");
  await expect(page.getByText("Keep", { exact: true })).toBeVisible();
  const focus = page.getByRole("button", { name: /Try next/ });
  await expect(focus).toContainText("Lower slowly");
  const replay = page.getByLabel("Recorded exercise");
  await expect.poll(() => replay.evaluate((v) => (v as HTMLVideoElement).readyState)).toBeGreaterThan(0);
  await focus.click();
  await expect.poll(() => replay.evaluate((v) => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(1);
  await click("Rep 2");
  await expect.poll(() => replay.evaluate((v) => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(2.3);
  await expect(page.locator(".review-trace")).toBeVisible();
  await click("Pose overlay");
  await expect(page.locator(".review-trace")).toHaveCount(0);
  await click("Half-speed replay");
  expect(await replay.evaluate((v) => (v as HTMLVideoElement).playbackRate)).toBe(0.5);
  await page.getByLabel("Seek recorded movement").press("Home");
  await expect.poll(() => replay.evaluate((v) => (v as HTMLVideoElement).currentTime)).toBe(0);
  await click("Close recorder");
  await camera.evaluate((c) => window.clearInterval(c.timer));
});

test("plays and loops illustrated phases without WebGL and shares the selected moment", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "WebGL2RenderingContext", { value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (url: string) => {
          document.body.dataset.copied = url;
        }
      }
    });
  });
  await page.goto("/?exercise=squat&layer=peel&at=0.29");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(page.getByText(/Four-phase playback/)).toBeVisible();
  await expect(button("Lower")).toHaveAttribute("aria-pressed", "true");
  await button("Pause").click();
  await expect(page.locator(".cover-fallback img")).toHaveAttribute("alt", "Goblet squat · Pause");
  await expect
    .poll(() => page.locator(".cover-fallback img").evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBe(384);
  await button("Copy exercise link").click();
  await expect(page.locator("body")).toHaveAttribute("data-copied", /exercise=squat&layer=peel&at=0.48$/);
  await button("Loop current phase").click();
  await button("Play movement").click();
  const scrub = page.getByLabel("Scrub movement");
  await expect.poll(async () => Number(await scrub.inputValue())).toBeLessThan(0.48);
  await button("Pause movement").click();
  await expect(button("Pause")).toHaveAttribute("aria-pressed", "true");
  await button("Next exercise").click();
  await expect(button("Loop current phase")).toHaveAttribute("aria-pressed", "false");
});
