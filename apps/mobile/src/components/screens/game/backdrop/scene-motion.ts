import { useCallback, useEffect, useRef } from "react";

import { useReduceMotion } from "@/components/hud/use-reduce-motion";
import { useLoopsEnabled } from "@/motion";

import { type BowlShake, useCoinBowlShake } from "./coin-bowl-motion";

/** The idle motion's pace. It is slow and small, so more frames would only cost battery. */
export const IDLE_FPS = 30;

const SHAKES = {
  small: { seconds: 0.38, slide: 0.035, turn: 0.02 },
  big: { seconds: 0.56, slide: 0.08, turn: 0.05 },
} as const satisfies Record<BowlShake, object>;

interface BowlOffset {
  x: number;
  z: number;
  turn: number;
}

/**
 * Where the bowl is `seconds` into a shake: a slide along the table and a turn about its base, dying
 * away to nothing. It never tips, as its shadow lies flat on the cloth. Null once it is over.
 */
export function bowlOffset(shake: BowlShake, seconds: number): BowlOffset | null {
  const { seconds: length, slide, turn } = SHAKES[shake];
  if (seconds >= length) return null;
  const left = (1 - seconds / length) ** 2;
  return {
    x: slide * left * Math.sin(seconds * 58),
    z: slide * 0.5 * left * Math.sin(seconds * 43),
    turn: turn * left * Math.sin(seconds * 51),
  };
}

/** The candle flame's stretch and lean at a time: waves that never line up, so it does not loop. */
export function flameAt(seconds: number): { stretch: number; lean: number } {
  return {
    stretch: 1 + 0.07 * Math.sin(seconds * 9.1) + 0.05 * Math.sin(seconds * 14.7 + 1),
    lean: 0.07 * Math.sin(seconds * 2.3) + 0.03 * Math.sin(seconds * 6.1 + 2),
  };
}

export interface SceneMotion {
  /** Loops may run: the screen is on top, the app is open and motion is not reduced. */
  moving: boolean;
  /** How far a bet's shake has the bowl from its place, by the scene's clock. */
  bowlAt: (seconds: number) => BowlOffset | null;
}

/**
 * Asks for the scene's frames; it draws none by itself. At rest, behind another screen or with the
 * app in the background, nothing is asked for and nothing is drawn.
 */
export function useSceneMotion(redraw: () => void): SceneMotion {
  const awake = useLoopsEnabled();
  const moving = !useReduceMotion() && awake;
  const shake = useRef<{ kind: BowlShake; from?: number } | null>(null);

  useCoinBowlShake(
    useCallback(
      (kind: BowlShake) => {
        if (!moving) return;
        shake.current = { kind };
        redraw();
      },
      [moving, redraw],
    ),
  );

  useEffect(() => {
    // Once on waking too: Android may have dropped the picture while the app was away.
    if (awake) redraw();
    if (!moving) return;
    const timer = setInterval(redraw, 1000 / IDLE_FPS);
    return () => clearInterval(timer);
  }, [awake, moving, redraw]);

  const bowlAt = useCallback((seconds: number) => {
    if (!shake.current) return null;
    shake.current.from ??= seconds;
    const offset = bowlOffset(shake.current.kind, seconds - shake.current.from);
    if (!offset) shake.current = null;
    return offset;
  }, []);

  return { moving, bowlAt };
}
