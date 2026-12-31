import { TurboModuleRegistry } from "react-native";

/** Older development clients can run the app but throw as soon as WebGPU is imported. */
export function useSceneAvailable() {
  return TurboModuleRegistry.get("WebGPUModule") !== null;
}
