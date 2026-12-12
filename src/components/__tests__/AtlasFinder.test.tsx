import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AtlasPart } from "../../lib/atlas";
import { AtlasFinder } from "../AtlasFinder";

const catalog: AtlasPart[] = [
  { kind: "bones", name: "Patella · Left" },
  { kind: "bones", name: "Patella · Right" },
  { kind: "muscles", name: "Gluteus maximus muscle · Right" },
  { kind: "muscles", name: "Long head of biceps femoris · Left" },
  { kind: "muscles", name: "Short head of biceps femoris · Left" }
];

afterEach(cleanup);

function openFinder(entries = catalog) {
  const onChoose = vi.fn();
  const onOpen = vi.fn();
  const { container } = render(<AtlasFinder catalog={entries} onOpen={onOpen} onChoose={onChoose} />);
  const dialog = container.querySelector("dialog")!;
  // JSDOM lacks the browser's native dialog stack.
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.close = () => {
    dialog.open = false;
    fireEvent(dialog, new Event("close"));
  };
  const trigger = screen.getByRole("button", { name: "Find structure" });
  fireEvent.click(trigger);
  const input = screen.getByRole("searchbox");
  const search = (value: string) => fireEvent.change(input, { target: { value } });
  return { onOpen, onChoose, dialog, trigger, input, search };
}

describe("AtlasFinder", () => {
  it("opens on the search field, suggests real catalog entries and resets on reopening", () => {
    const { onOpen, onChoose, dialog, trigger, input, search } = openFinder();
    expect(onOpen).toHaveBeenCalledOnce();
    expect(input).toHaveFocus();
    expect(screen.getByText("Quick picks")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: catalog[2].name }));
    expect(onChoose).toHaveBeenCalledWith(catalog[2]);
    expect(dialog.open).toBe(false);
    fireEvent.click(trigger);
    search("xxx");
    expect(screen.getByRole("status")).toHaveTextContent("0 matches");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChoose).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Close structure search" }));
    fireEvent.click(trigger);
    expect(input).toHaveValue("");
  });

  it("matches partial and side terms independently of order or case, including common names", () => {
    const { search, input, onChoose } = openFinder();
    search("ri KNEECAP");
    expect(screen.getByRole("status")).toHaveTextContent("1 match");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChoose).toHaveBeenCalledWith(catalog[1]);
  });

  it("supports navigating between results and the query", () => {
    const { search, input, onChoose } = openFinder();
    search("left hamstr");
    const first = screen.getByRole("button", { name: catalog[3].name });
    const second = screen.getByRole("button", { name: catalog[4].name });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "ArrowUp" });
    expect(input).toHaveFocus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(second).toHaveFocus();
    fireEvent.click(second);
    expect(onChoose).toHaveBeenCalledWith(catalog[4]);
  });

  it("searches the entire atlas even before loading a second page", () => {
    const entries = catalog.concat(
      Array.from({ length: 35 }, (_, i) => ({ kind: "bones" as const, name: "Bone " + i }))
    );
    const { search } = openFinder(entries);
    fireEvent.click(screen.getByRole("button", { name: "Browse all 40" }));
    expect(screen.queryByText("Bone 34")).toBeNull();
    fireEvent.click(screen.getByText("Show more structures"));
    expect(screen.getByText("Bone 34")).toBeVisible();
    search("34 bone");
    expect(screen.getByText("Bone 34")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("1 match");
  });
});
