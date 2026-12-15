import { useCallback, useEffect, useRef, useState } from "react";
import type { ExplodeRegion } from "../lib/explode";

// The range is always direct manipulation. A button request eases to its
// destination, and a drag or second request can take over mid-transition.
export function useSeparation(amount: number, area: ExplodeRegion) {
  const [spread, setSpread] = useState(amount);
  const [region, setRegion] = useState(area);
  const [targetRegion, setTargetRegion] = useState(area);
  const [target, setTarget] = useState(amount);
  const last = useRef(amount || 0.67);
  const frame = useRef(0);
  const cancel = useCallback(() => cancelAnimationFrame(frame.current), []);
  useEffect(() => cancel, [cancel]);

  function change(next: number, animate = false, area = targetRegion, from = spread) {
    cancel();
    if (next > 0) last.current = next;
    setTarget(next);
    setTargetRegion(area);
    if (
      !animate ||
      (next === from && area === region) ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setRegion(area);
      setSpread(next);
      return;
    }
    // A compartment change passes through the intact pose, so a muscle
    // never teleports between two paths, even if interrupted mid-flight.
    const swap = area !== region && from > 0;
    const ease = (t: number) => t * t * (3 - 2 * t);
    const start = performance.now();
    setSpread(from);
    function tick(now: number) {
      const t = Math.min(1, Math.max(0, (now - start) / (swap ? 490 : 360)));
      if (swap && t < 0.5) setSpread(from * (1 - ease(2 * t)));
      else {
        setRegion(area);
        setSpread(t === 1 ? next : swap ? next * ease(2 * t - 1) : from + (next - from) * ease(t));
      }
      if (t < 1) frame.current = requestAnimationFrame(tick);
    }
    frame.current = requestAnimationFrame(tick);
  }
  return {
    spread,
    region,
    targetRegion,
    target,
    change,
    enter: () => change(target, true, targetRegion, 0),
    finish: () => change(target),
    moveTo: (area: ExplodeRegion) => change(target || last.current, true, area),
    toggle: () => change(target > 0 ? 0 : last.current, true)
  };
}
