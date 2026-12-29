import { Canvas, useLoader } from "@react-three/fiber";
import { Asset } from "expo-asset";
import { View } from "react-native";
import { Loader } from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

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

// Fiber reports rejected loads as uncaught browser errors, even inside a React boundary.
// A missing backdrop is a supported state. Resolve it once so its still can stay on screen.
class ModelLoader extends Loader<GLTF | null> {
  load(...[url, onLoad, onProgress]: Parameters<Loader<GLTF | null>["load"]>) {
    new GLTFLoader().load(url, onLoad, onProgress, (error) => {
      console.warn("Using the backdrop artwork because its model could not load.", error);
      onLoad(null);
    });
  }
}

export const useModel = (model: number) => useLoader(ModelLoader, Asset.fromModule(model).uri);
