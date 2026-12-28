import { Canvas, useLoader } from "@react-three/fiber";
import { Asset } from "expo-asset";
import { View } from "react-native";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import type { SceneCanvasProps } from "./scene-canvas";

export { useFrame, useThree } from "@react-three/fiber";

const PASSIVE = { pointerEvents: "none" } as const;
/** The laid-out size: the measured one would take in whatever transform the scene is under. */
const RESIZE = { offsetSize: true } as const;

export function SceneCanvas({ width, height, ...props }: SceneCanvasProps) {
  return (
    <View style={{ height, width }}>
      {/* Fiber's wrapper sets `pointer-events: auto`, which would undo the scene's `none`. */}
      <Canvas dpr={[1, 2]} resize={RESIZE} style={PASSIVE} {...props} />
    </View>
  );
}

export const useModel = (model: number) => useLoader(GLTFLoader, Asset.fromModule(model).uri);
