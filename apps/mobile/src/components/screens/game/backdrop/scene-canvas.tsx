import { Canvas, type CanvasProps } from "@react-three/fiber/native";
import { PixelRatio, View } from "react-native";

export { useFrame, useLoader, useThree } from "@react-three/fiber/native";

export type SceneCanvasProps = Pick<
  CanvasProps,
  "camera" | "children" | "flat" | "frameloop" | "onCreated"
> & {
  width: number;
  height: number;
};

/** expo-gl always draws at the screen's own density, so past 2x the view is smaller and scaled up. */
export const CANVAS_SCALE = Math.min(1, 2 / PixelRatio.get());

export function SceneCanvas({ width, height, ...props }: SceneCanvasProps) {
  return (
    <View
      style={{
        height: height * CANVAS_SCALE,
        transform: [{ scale: 1 / CANVAS_SCALE }],
        transformOrigin: "top left",
        width: width * CANVAS_SCALE,
      }}
    >
      {/* expo-gl never resizes its buffer on Android, so a new size takes a new canvas. */}
      <Canvas key={`${width}x${height}`} {...props} />
    </View>
  );
}

/** Fiber's native loaders take the bundled module itself and unpack it. */
export const modelSource = (model: number) => model as unknown as string;
