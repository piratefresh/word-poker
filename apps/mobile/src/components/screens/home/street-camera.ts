import { PerspectiveCamera } from "three";

import type { HomeStreet } from "./street-art";
import frames from "./street-frames.json";

/**
 * The still's own camera, cut down to the part of the picture the window shows. It takes that cut
 * from `street.art`, so the live street and the still can't be framed differently.
 */
export function streetCamera(
  { view, art }: Pick<HomeStreet, "view" | "art">,
  window: { width: number; height: number },
): PerspectiveCamera {
  const frame = frames[view];
  const camera = new PerspectiveCamera(frame.fov, frame.width / frame.height, 0.025, 230);
  camera.position.fromArray(frame.position);
  camera.quaternion.fromArray(frame.quaternion).normalize();
  // Fiber would otherwise set the aspect from the canvas and undo the cut.
  Object.assign(camera, { manual: true });
  camera.setViewOffset(art.width, art.height, -art.left, -art.top, window.width, window.height);
  camera.updateMatrixWorld();
  return camera;
}
