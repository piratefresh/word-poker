import { useSceneSound } from "./use-scene-sound";
import type { JugSound } from "./table-motion";

// Short, pre-rendered takes from art/skins/regular/source/knock.mjs.
const SOUNDS = {
  serve: require("@/assets/sounds/regular/serve.mp3"),
  twoThirds: require("@/assets/sounds/regular/two-thirds.mp3"),
  oneThird: require("@/assets/sounds/regular/one-third.mp3"),
  empty: require("@/assets/sounds/regular/empty.mp3"),
  toast: require("@/assets/sounds/regular/toast.mp3"),
  sip1: require("@/assets/sounds/regular/sip-1.mp3"),
  sip2: require("@/assets/sounds/regular/sip-2.mp3"),
  sip3: require("@/assets/sounds/regular/sip-3.mp3"),
} satisfies Record<JugSound, number>;

export function useJugSound(enabled: boolean): (sound: JugSound) => void {
  return useSceneSound(enabled, SOUNDS);
}
