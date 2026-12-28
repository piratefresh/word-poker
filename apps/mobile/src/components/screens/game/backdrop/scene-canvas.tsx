import {
  type CanvasProps,
  createRoot,
  type ReconcilerRoot,
  useFrame,
  useLoader,
  useThree,
} from "@react-three/fiber";
import { Asset } from "expo-asset";
import { File } from "expo-file-system";
import { Component, type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { PixelRatio } from "react-native";
import { Canvas, type CanvasRef, type RNCanvasContext } from "react-native-webgpu";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DirectRenderPipeline, WebGPURenderer } from "three/webgpu";

export { useFrame, useThree };

export type SceneCanvasProps = Pick<CanvasProps, "camera" | "children" | "flat" | "frameloop"> & {
  width: number;
  height: number;
};

const DPR = Math.min(2, PixelRatio.get());

/** Draws with WebGPU. Throws to the nearest error boundary if it can't start or loses the GPU. */
export function SceneCanvas({ width, height, children, ...props }: SceneCanvasProps) {
  const canvas = useRef<CanvasRef>(null);
  const root = useRef<{ fiber: ReconcilerRoot<HTMLCanvasElement>; context: RNCanvasContext } | null>(null);
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  if (failure) throw failure.error;

  useEffect(() => {
    if (!root.current) {
      const context = canvas.current!.getContext("webgpu")!;
      // It stands in for a DOM canvas: the parts three and fiber use are there.
      const surface = context.canvas as unknown as HTMLCanvasElement;
      root.current = { fiber: createRoot(surface), context };
    }
    const { fiber, context } = root.current;
    fiber
      .configure({
        ...props,
        dpr: DPR,
        size: { width, height, top: 0, left: 0 },
        // Fiber calls this once, and disposes of what it returns on unmount.
        gl: async () => {
          const surface = context.canvas as unknown as HTMLCanvasElement;
          const renderer = new WebGPURenderer({ antialias: true, canvas: surface, context });
          renderer.onDeviceLost = ({ message }) =>
            setFailure({ error: new Error(`The GPU was lost: ${message}`) });
          await renderer.init();
          return renderer;
        },
      })
      .catch((error: unknown) => setFailure({ error }));
    // Waits for the renderer by itself, and does nothing if the canvas goes first.
    fiber.render(
      <SceneBoundary onError={(error) => setFailure({ error })}>
        <Suspense fallback={null}>
          {children}
          <Present context={context} onError={(error) => setFailure({ error })} />
        </Suspense>
      </SceneBoundary>,
    );
  });
  useEffect(
    () => () => {
      root.current?.fiber.unmount();
      root.current = null;
    },
    [],
  );

  return <Canvas ref={canvas} style={{ height, width }} />;
}

type OnError = (error: unknown) => void;

/** Draws each frame and puts it on screen, which React Native leaves to us. */
function Present({ context, onError }: { context: RNCanvasContext; onError: OnError }) {
  const gl = useThree((state) => state.gl) as unknown as WebGPURenderer;
  // Blends see-through parts after the colours are encoded, as WebGL does. The usual pipeline
  // blends before, and light painted for the one is wrong in the other.
  const pipeline = useMemo(() => new DirectRenderPipeline(gl), [gl]);
  useEffect(() => () => pipeline.dispose(), [pipeline]);
  // A priority above 0 takes the drawing over from fiber.
  useFrame(({ scene, camera }) => {
    try {
      pipeline.render(scene, camera);
      context.present();
    } catch (error) {
      onError(error);
    }
  }, 1);
  return null;
}

/** An error inside the scene stops at fiber's own root, so it is handed out to the app's. */
class SceneBoundary extends Component<{ children: ReactNode; onError: OnError }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** three fetches with browser streams, which native lacks, so the file is read here. */
class ModelLoader extends GLTFLoader {
  load(...[model, onLoad, , onError]: Parameters<GLTFLoader["load"]>) {
    Asset.loadAsync(Number(model))
      .then(([asset]) => new File(asset.localUri!).arrayBuffer())
      .then((bytes) => this.parse(bytes, "", onLoad, onError))
      .catch(onError);
  }
}

export const useModel = (model: number) => useLoader(ModelLoader, String(model));
