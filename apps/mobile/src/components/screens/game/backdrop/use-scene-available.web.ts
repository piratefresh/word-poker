import { useSyncExternalStore } from "react";

const subscribeNever = () => () => {};
const available = () => typeof WebGL2RenderingContext !== "undefined";
const server = () => false;

/** Leave the still in place on the server and browsers without WebGL 2. */
export function useSceneAvailable() {
  return useSyncExternalStore(subscribeNever, available, server);
}
