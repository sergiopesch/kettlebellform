import { BufferAttribute, BufferGeometry, DynamicDrawUsage } from "three";
import { specimens } from "./studyFocus";

type Range = { id: number; start: number; count: number };

// A single draw call for an arbitrary set of complete, named anatomical meshes.
// The vertices, deformation, surface detail and normal data stay shared.
// Remap range offsets for picking, so a hidden surface never blocks a tap.
export function tissueWindow<T extends Range>(source: BufferGeometry, ranges: T[], names: string[]) {
  const view = new BufferGeometry();
  for (const [key, attr] of Object.entries(source.attributes)) view.setAttribute(key, attr);
  const original = source.index!.array;
  // A phase can show any two parts. Larger sets are limited to the
  // curated muscle groups. Reserve only the largest such index stream.
  const lengths = new Map(ranges.map((p) => [names[p.id], p.count]));
  const [a = 0, b = 0] = [...lengths.values()].sort((x, y) => y - x);
  const largest = Math.max(
    a + b,
    ...Object.values(specimens).map(({ visible }) =>
      visible.reduce((sum, name) => sum + (lengths.get(name) ?? 0), 0)
    )
  );
  const vertices = new Uint32Array(largest);
  const index = new BufferAttribute(vertices, 1).setUsage(DynamicDrawUsage);
  view.setIndex(index);
  source.addEventListener("dispose", () => view.dispose());
  return {
    view,
    show(ids: ReadonlySet<number>) {
      const visible: T[] = [];
      let length = 0;
      for (const part of ranges) {
        if (!ids.has(part.id)) continue;
        vertices.set(original.subarray(part.start, part.start + part.count), length);
        visible.push({ ...part, start: length });
        length += part.count;
      }
      view.setDrawRange(0, length);
      if (length) {
        index.clearUpdateRanges();
        index.addUpdateRange(0, length);
        index.needsUpdate = true;
      }
      return visible;
    }
  };
}

// A useful initial field of view for both a femur and a distal phalanx.
// This is a framing heuristic on the resting specimen, not a measurement.
export function specimenZoom(size: number) {
  return Math.min(42, Math.max(1.85, 1.15 / Math.max(0.02, size)));
}
