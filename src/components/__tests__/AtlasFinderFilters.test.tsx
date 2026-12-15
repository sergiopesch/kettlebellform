/// <reference types="node" />
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeAtlas } from "../../lib/atlas";
import { indexPart, matches, emptyFilters, filters } from "../atlasSearch";
import { AtlasFinder } from "../AtlasFinder";

const packed = readFileSync("src/assets/atlas.bin");
const { catalog } = decodeAtlas(Uint8Array.from(gunzipSync(packed)).buffer);

afterEach(cleanup);

function openFinder() {
  const choose = vi.fn();
  const { container } = render(<AtlasFinder catalog={catalog} onOpen={vi.fn()} onChoose={choose} />);
  const dialog = container.querySelector("dialog")!;
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.close = () => {
    dialog.open = false;
  };
  fireEvent.click(screen.getByRole("button", { name: "Find structure" }));
  const input = screen.getByRole("searchbox");
  const search = (value: string) => fireEvent.change(input, { target: { value } });
  const filter = (key: string, value: string) =>
    fireEvent.change(screen.getByLabelText("Filter by " + key), { target: { value } });
  return { dialog, choose, input, search, filter };
}

describe("Anatomical search filters", () => {
  it("makes the whole shipped catalog discoverable by region", () => {
    const index = catalog.map(indexPart);
    const seen = new Set(
      filters.region.options.flatMap((region) => {
        const results = matches(index, "", { ...emptyFilters, region });
        expect(results.length).toBeGreaterThan(0);
        return results;
      })
    );
    expect(catalog.filter((part) => !seen.has(part))).toEqual([]);
    expect(matches(index, "femoris", { ...emptyFilters, region: "Head & neck" })).toEqual([]);
  });

  it("combines region, layer, side and search terms, with keyboard recovery after zero matches", () => {
    const { filter, input, search, choose } = openFinder();
    filter("region", "Shoulder");
    filter("tissue", "Soft tissue");
    filter("side", "Left");
    search("rotator cuff");
    expect(screen.getByRole("status")).toHaveTextContent("4 matches");
    expect(screen.getByRole("button", { name: "Subscapularis muscle · Left" })).toBeVisible();
    filter("tissue", "Skeleton");
    expect(screen.getByRole("status")).toHaveTextContent("0 matches");
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(input).toHaveFocus();
    search("right hip");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(choose).toHaveBeenCalledWith({ name: "Hip bone · Right", kind: "bones" });
  });

  it("distinguishes fingers and toes while selecting the original mesh identifier", () => {
    const { input, search, choose, filter } = openFinder();
    filter("region", "Ankle & foot");
    search("finger");
    expect(screen.getByRole("status")).toHaveTextContent("0 matches");
    search("big toe phalanx distal left");
    expect(screen.getByRole("button", { name: "Distal phalanx of big toe · Left" })).toBeVisible();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(choose).toHaveBeenCalledWith({
      name: "Distal phalanx of first finger of foot · Left",
      kind: "bones"
    });
  });
});
