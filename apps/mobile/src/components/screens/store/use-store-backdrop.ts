import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useLoopsEnabled } from "@/motion";

import type { Cabinet } from "./store-frame";
import { storeStage, type StorePhase } from "./store-stage";
import { useArrivalInput } from "./use-arrival-input";

/** The short reveal also covers repeat visits without replaying the flight. */
export const FADE_MS = 180;
/** A suspended renderer must never leave the shop waiting on another frame. */
const STALLED_MS = 2400;

interface Display {
  phase: StorePhase | null;
  cabinet?: Cabinet;
  fadeIn: boolean;
  held: boolean;
}

/** Which backdrop the Store shows, and whether the arrival still keeps the shop's controls away. */
export function useStoreBackdrop({ x, y, across, up, wide, clearTop, clearBottom }: Cabinet, reduced: boolean, onClose: () => void) {
  const awake = useLoopsEnabled();
  const [fadeUntil] = useState(() => reduced ? 0 : performance.now() + FADE_MS);
  const opened = useRef(false);
  // `storeFrame` builds a new cabinet each render. Keep one while its numbers hold.
  const bounds = useMemo(
    () => awake && !reduced ? { x, y, across, up, wide, clearTop, clearBottom } : undefined,
    [awake, reduced, x, y, across, up, wide, clearTop, clearBottom],
  );
  const [{ phase: shown, cabinet, fadeIn, held }, setDisplay] = useState<Display>({
    phase: null,
    fadeIn: !!fadeUntil,
    held: false,
  });
  // Home hides the canvas during a resize. Cover it immediately, before the new camera connects.
  const phase = shown && cabinet !== bounds ? "still" : shown;
  // Keep a press on the scene from hitting a control that appears under the finger.
  const arriving = phase === "arriving" || held;
  const hold = useCallback(() => setDisplay((value) => ({ ...value, held: true })), []);
  const release = useCallback(() => setDisplay((value) => ({ ...value, held: false })), []);
  // TabScenes mounts Store only for the active route. Geometry changes settle an existing visit.
  useLayoutEffect(() => {
    const first = !opened.current;
    opened.current = true;
    const show = (next: StorePhase) => {
      setDisplay((current) => ({
        phase: next,
        cabinet: bounds,
        fadeIn: first && current.fadeIn && next !== "arriving" && !reduced,
        held: current.held && awake,
      }));
    };
    return storeStage.open(bounds, show, performance.now(), first ? fadeUntil : 0);
  }, [awake, reduced, bounds, fadeUntil]);
  useEffect(() => {
    if (phase !== "arriving") return;
    const timer = setTimeout(storeStage.skip, STALLED_MS);
    return () => clearTimeout(timer);
  }, [phase]);
  const touch = useArrivalInput({ arriving, hold, release, onClose });
  return { phase, fadeIn, arriving, touch };
}
