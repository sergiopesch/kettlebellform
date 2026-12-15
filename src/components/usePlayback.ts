import { useCallback, useEffectEvent, useLayoutEffect, useRef } from "react";
import { playback } from "../lib/playback";

type Options = {
  first: number;
  end: number;
  loop: boolean;
  seconds: number;
  time: number;
  playing: boolean;
  speed: number;
  setTime: (time: number) => void;
  setPlaying: (playing: boolean) => void;
};

export function usePlayback({
  first,
  end,
  loop,
  seconds,
  time,
  playing,
  speed,
  setTime,
  setPlaying
}: Options) {
  const reverse = useRef(false);
  const changeSpeed = useRef<((speed: number) => void) | null>(null);
  const current = useEffectEvent(() => ({ time, speed }));

  useLayoutEffect(() => {
    reverse.current = false;
  }, [first, end, loop]);

  useLayoutEffect(() => {
    if (!playing) return;
    const initial = current();
    const sample = playback(first, end, initial.time, loop, reverse.current);
    let start = performance.now();
    let rate = initial.speed;
    let offset = 0;
    const elapsed = (now: number) => offset + (Math.max(0, now - start) * rate) / (1000 * seconds);
    // Change the slope of the clock at the event, including any fraction
    // of a frame since the last draw. Keep the phase and its direction.
    changeSpeed.current = (next) => {
      const now = performance.now();
      offset = elapsed(now);
      start = now;
      rate = next;
    };
    let frame: number;
    const tick = (now: number) => {
      const next = sample(elapsed(now));
      reverse.current = next.reverse;
      setTime(next.time);
      frame = requestAnimationFrame(tick);
    };
    const hide = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener("visibilitychange", hide);
    frame = requestAnimationFrame(tick);
    return () => {
      changeSpeed.current = null;
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [playing, seconds, first, end, loop, setPlaying, setTime]);

  useLayoutEffect(() => {
    changeSpeed.current?.(speed);
  }, [speed]);

  return useCallback(
    (value: number) => {
      reverse.current = false;
      setPlaying(false);
      setTime(value);
    },
    [setPlaying, setTime]
  );
}
