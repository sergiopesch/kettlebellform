import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { MotionSample } from "../../lib/repReview";
import { examples } from "../../lib/swingExample";
import { AngleStudy } from "../AngleStudy";

afterEach(cleanup);

function show(sample: MotionSample, example = true) {
  const view = render(<AngleStudy sample={sample} example={example} />);
  const toggle = screen.getByText("How angles are measured");
  expect(toggle.parentElement).not.toHaveAttribute("open");
  fireEvent.click(toggle);
  return view;
}

const deepest = examples[0].samples.reduce((a, b) => (a.hip > b.hip ? a : b));

describe("AngleStudy", () => {
  it("follows both simulated cycles from the pose, including the straight finish", async () => {
    const { rerender } = show(deepest);
    const image = await screen.findByRole("img");
    for (const rep of examples) {
      // Sample across phases and include all four phase boundaries.
      for (const sample of rep.samples.filter(
        (item, i, items) => i % 10 === 0 || item.phase !== items[i - 1].phase
      )) {
        rerender(<AngleStudy sample={sample} example />);
        expect(image).toHaveAccessibleName(
          `Side view in 2D. Hip bend ${Math.round(sample.hip)}°, knee bend ${Math.round(sample.knee)}°.`
        );
      }
    }
    expect(screen.getByText(/simulated side view/)).toBeVisible();
    fireEvent.click(screen.getByText("How angles are measured"));
    await waitFor(() => expect(image).not.toBeInTheDocument());
  });

  it("keeps projected turns separate from the analyzer’s upright-relative deltas", async () => {
    const sample = { ...deepest, hip: 71.7, knee: 36.1 };
    show(sample, false);
    expect(await screen.findByRole("img")).toHaveAccessibleName(/Hip bend 85°, knee bend 43°/);
    expect(screen.getByText("Replay 72°")).toBeVisible();
    expect(screen.getByText("Replay 36°")).toBeVisible();
    expect(screen.getByText(/upright reference/)).toBeVisible();
  });

  it("reverses each arc’s sweep for a mirrored view without changing either angle", async () => {
    const { rerender } = show(deepest);
    const image = await screen.findByRole("img");
    const arc = (joint: string) =>
      image.querySelector(`g[data-joint="${joint}"] path:last-of-type`)!.getAttribute("d");
    expect(arc("Hip")).toContain(" 0 0 0 ");
    expect(arc("Knee")).toContain(" 0 0 1 ");
    const pose = { ...deepest.pose };
    for (const key of Object.keys(pose) as (keyof MotionSample["pose"])[]) {
      const { x, y } = pose[key];
      pose[key] = { x: 1 - x * 2, y: y * 2 + 0.5 };
    }
    rerender(<AngleStudy sample={{ ...deepest, pose }} example />);
    expect(arc("Hip")).toContain(" 0 0 1 ");
    expect(arc("Knee")).toContain(" 0 0 0 ");
    expect(image).toHaveAccessibleName(/Hip bend 85°, knee bend 43°/);
  });

  it("withholds the diagram if a limb collapses in projection", async () => {
    show({ ...deepest, pose: { ...deepest.pose, knee: deepest.pose.hip } });
    expect(await screen.findByText(/overlapping landmarks/)).toBeVisible();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
