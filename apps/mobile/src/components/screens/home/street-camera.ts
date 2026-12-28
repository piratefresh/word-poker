import { MathUtils, PerspectiveCamera, Vector3 } from "three";

import type { HomeStreet } from "./street-art";
import frames from "./street-frames.json";

const { lerp, smoothstep } = MathUtils;

type Framing = Pick<HomeStreet, "view" | "art">;
type Window = { width: number; height: number };

/**
 * The still's own camera, cut down to the part of the picture the window shows. It takes that cut
 * from `street.art`, so the live street and the still can't be framed differently.
 */
export function streetCamera(
  street: Framing,
  window: Window,
): PerspectiveCamera {
  const frame = frames[street.view];
  const camera = new PerspectiveCamera(frame.fov, frame.width / frame.height, 0.025, 230);
  // Fiber would otherwise set the aspect from the canvas and undo the cut.
  Object.assign(camera, { manual: true });
  walkIn(camera, street, window, 0);
  return camera;
}

/** Stands the camera on its way through the door: 0 is the still's own view, 1 the lit table inside. */
export function walkIn(camera: PerspectiveCamera, { view, art }: Framing, window: Window, t: number) {
  const { position, quaternion } = frames[view];
  camera.position.fromArray(position);
  camera.quaternion.fromArray(quaternion).normalize();
  const ease = smoothstep(t, 0, 1);
  if (t > 0) {
    const start = camera.position.clone();
    const aim = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    aim.multiplyScalar((-1 - start.z) / aim.z).add(start);
    // Ease apparent size, not metres. Line up with the opening before reaching the awning.
    const z = (start.z + 0.8) * (0.54 / (start.z + 0.8)) ** ease - 0.8;
    const r = Math.max(0, z / start.z);
    camera.position.set(start.x * r ** 1.5, 1.34 + (start.y - 1.34) * r, z);
    camera.lookAt(aim.x * r ** 2, 1.26 + (aim.y - 1.26) * r ** 1.3, -1);
  }
  // The window's cut of the picture is off centre, so it slides to the middle, where the table is.
  camera.setViewOffset(
    art.width,
    art.height,
    lerp(-art.left, (art.width - window.width) / 2, ease),
    lerp(-art.top, (art.height - window.height) / 2, ease),
    window.width,
    window.height,
  );
  camera.updateMatrixWorld();
}
