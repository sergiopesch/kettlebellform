// Elapsed time is measured in complete reps. The result is independent of
// how many frames were drawn, including after a long interval on a slow GPU.
export function playback(first: number, end: number, time: number, loop: boolean, reverse = false) {
  if (!loop) return (elapsed: number) => ({ time: (time + elapsed) % 1, reverse: false });

  // A phase is an open section of the lift. Retrace it at each end with
  // zero speed instead of jumping between two unrelated poses. Invert the
  // curve on the same branch when resuming an interrupted return stroke.
  const length = end - first;
  const u = Math.max(0, Math.min(1, (time - first) / length));
  const offset = Math.acos(1 - 2 * u) / Math.PI;
  const origin = reverse ? 2 - offset : offset;
  return (elapsed: number) => {
    const progress = (origin + elapsed / length) % 2;
    const position = 0.5 - 0.5 * Math.cos(Math.PI * progress);
    // Keep the last instant under the current cue.
    return { time: Math.min(end - Number.EPSILON, first + length * position), reverse: progress >= 1 };
  };
}
