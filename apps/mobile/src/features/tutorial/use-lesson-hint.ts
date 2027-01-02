import { useEffect, useReducer, useState } from "react";

import type { CoachTour } from "@/components/ui/coach";

/** The player can act at every level. Only the amount of help changes. */
export type LessonHint = NonNullable<CoachTour["hint"]>;

export function useLessonHint(step: string | undefined, awake: boolean) {
  const [interaction, reset] = useReducer((n: number) => n + 1, 0);
  const [hint, setHint] = useState<{ key: string; level: LessonHint } | null>(null);
  const key = awake && step ? `${step}-${interaction}` : null;

  useEffect(() => {
    if (!key) return;
    const highlight = setTimeout(() => setHint({ key, level: "highlight" }), 3000);
    const demonstrate = setTimeout(() => setHint({ key, level: "demonstrate" }), 6000);
    const explain = setTimeout(() => setHint({ key, level: "explain" }), 10000);
    return () => {
      clearTimeout(highlight);
      clearTimeout(demonstrate);
      clearTimeout(explain);
    };
  }, [key]);

  // An interruption starts a fresh interval, even if the same step is still up on return.
  if (!key && hint !== null) setHint(null);
  const level: LessonHint = hint?.key === key ? hint.level : "prompt";
  return { level, reset };
}
