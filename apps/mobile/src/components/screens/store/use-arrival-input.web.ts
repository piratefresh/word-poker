import { useEffect } from "react";

import { closeOnEscape, popupOpen } from "./dialog-escape";
import { storeStage } from "./store-stage";
import type { ArrivalInput } from "./use-arrival-input";

/** A drag can finish without a click. */
const NO_CLICK_MS = 350;

/** Any press, key or scroll skips the arrival. Touch browsers hit-test the click again after
 * pointerup, so the skip target stays until then. */
export function useArrivalInput({ arriving, hold, release, onClose }: ArrivalInput): undefined {
  useEffect(() => {
    if (!arriving) return;
    let pending: ReturnType<typeof setTimeout> | undefined;
    let clickFrame = 0;
    const down = () => {
      clearTimeout(pending);
      cancelAnimationFrame(clickFrame);
      hold();
    };
    const up = () => {
      clearTimeout(pending);
      pending = setTimeout(release, NO_CLICK_MS);
    };
    const afterClick = () => {
      clearTimeout(pending);
      clickFrame = requestAnimationFrame(() => {
        release();
        storeStage.skip();
      });
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeOnEscape(event, document, onClose);
      else if (!event.defaultPrevented && !popupOpen(document)) storeStage.skip();
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", release, true);
    document.addEventListener("click", afterClick, true);
    document.addEventListener("keydown", key, true);
    document.addEventListener("wheel", storeStage.skip, true);
    window.addEventListener("blur", release);
    return () => {
      clearTimeout(pending);
      cancelAnimationFrame(clickFrame);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", release, true);
      document.removeEventListener("click", afterClick, true);
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("wheel", storeStage.skip, true);
      window.removeEventListener("blur", release);
    };
  }, [arriving, hold, release, onClose]);
}
