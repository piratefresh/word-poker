import { Canvas, useLoader } from "@react-three/fiber";
import { Asset } from "expo-asset";
import { View } from "react-native";
import { Loader } from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import { missingModel } from "./missing-model";
import type { SceneCanvasProps } from "./scene-canvas";

export { useFrame, useThree } from "@react-three/fiber";

const PASSIVE = { pointerEvents: "none" } as const;
/** The laid-out size: the measured one would take in whatever transform the scene is under. */
const RESIZE = { offsetSize: true } as const;

export function SceneCanvas({ width, height, opaque, ...props }: SceneCanvasProps) {
  return (
    <View style={{ height, width }}>
      {/* WebKit can stop presenting a resized WebGL surface. Give the table's two named
          cameras their own canvas on rotation. A resize within the same view reuses it. */}
      <Canvas
        key={props.camera?.name}
        gl={opaque ? { alpha: false } : undefined}
        dpr={[1, 2]}
        resize={RESIZE}
        style={PASSIVE}
        {...props}
      />
    </View>
  );
}

class ModelLoader extends Loader<GLTF | null> {
  load(...[url, onLoad, onProgress]: Parameters<Loader<GLTF | null>["load"]>) {
    new GLTFLoader().load(url, onLoad, onProgress, missingModel(onLoad));
  }
}

export const useModel = (model: number) => useLoader(ModelLoader, Asset.fromModule(model).uri);
