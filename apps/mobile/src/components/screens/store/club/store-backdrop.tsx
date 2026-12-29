import { useContext, useLayoutEffect } from "react";

import { SceneRenderer } from "@/components/screens/game/backdrop/scene-canvas";

import type { StoreFrame } from "../store-frame";

/** Adding a sibling to Android's WebGPU surface can blank the first frames. */
export function StoreUnderlay(_props: { frame: StoreFrame }) {
  return null;
}

/** Present the chosen shot once through Home's WebGPU surface, including on the way out. */
export function useStoreDraw(active: boolean) {
  const renderer = useContext(SceneRenderer);
  if (!renderer) throw new Error("Store needs Home's SceneCanvas.");
  useLayoutEffect(() => active ? renderer.takeOver() : undefined, [active, renderer]);
  return renderer.draw;
}
