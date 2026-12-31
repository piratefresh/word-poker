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
import { Component, createContext, type ReactNode, type RefObject, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PixelRatio } from "react-native";
import { Canvas, type CanvasRef, type RNCanvasContext } from "react-native-webgpu";
import { type Camera, Loader, type Object3D, RepeatWrapping, Texture } from "three";
import { GLTFLoader, type GLTF, type GLTFParser } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DirectRenderPipeline, WebGPURenderer } from "three/webgpu";

import { missingModel } from "./missing-model";

export { useFrame, useThree };

export type SceneCanvasProps = Pick<CanvasProps, "camera" | "children" | "flat" | "frameloop"> & {
  width: number;
  height: number;
  /** A full-bleed room can present directly instead of copying a transparent texture per frame. */
  opaque?: boolean;
};

const DPR = Math.min(2, PixelRatio.get());

/** Draws with WebGPU. Throws to the nearest error boundary if it can't start or loses the GPU. */
export function SceneCanvas({ width, height, children, opaque, ...props }: SceneCanvasProps) {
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
          <Present canvas={canvas} context={context} sceneCamera={props.camera} onError={(error) => setFailure({ error })}>
            {children}
          </Present>
        </Suspense>
      </SceneBoundary>,
    );
  });
  // Detach the renderer in the same commit as the native view. Passive effects can run
  // a frame later, after Android has already destroyed the surface texture.
  useLayoutEffect(
    () => () => {
      root.current?.fiber.unmount();
      root.current = null;
    },
    [],
  );

  // Let the surface fill the native view while a rotation reaches the camera.
  return <Canvas ref={canvas} android={opaque ? { backingView: "SurfaceView" } : undefined} style={{ flex: 1 }} />;
}

type OnError = (error: unknown) => void;

/** A shot can take over the surface without spinning up a second WebGPU renderer. */
export const SceneRenderer = createContext<{
  draw: (scene: Object3D, camera: Camera) => void;
  takeOver: () => () => void;
} | null>(null);

/** Draws each frame and puts it on screen, which React Native leaves to us. */
function Present({ canvas, context, sceneCamera, onError, children }: {
  canvas: RefObject<CanvasRef | null>;
  context: RNCanvasContext;
  sceneCamera: SceneCanvasProps["camera"];
  onError: OnError;
  children: ReactNode;
}) {
  const gl = useThree((state) => state.gl) as unknown as WebGPURenderer;
  // Blends see-through parts after the colours are encoded, as WebGL does. The usual pipeline
  // blends before, and light painted for the one is wrong in the other.
  const pipeline = useMemo(() => new DirectRenderPipeline(gl), [gl]);
  useEffect(() => () => pipeline.dispose(), [pipeline]);
  const manual = useRef(false);
  const renderer = useMemo(() => ({
    takeOver() {
      manual.current = true;
      return () => {
        manual.current = false;
      };
    },
    draw(scene: Object3D, camera: Camera) {
      // Fiber unmounts asynchronously. Its last queued frame can outlive the native surface.
      if (!canvas.current) return;
      pipeline.render(scene, camera);
      context.present();
    },
  }), [pipeline, canvas, context]);
  // A priority above 0 takes the drawing over from fiber.
  useFrame(({ scene, camera }) => {
    // On rotation Fiber can switch cameras before committing the matching scene.
    // Keep the last frame until the two agree, even when Results has paused the clock.
    if (manual.current || (sceneCamera?.isCamera && camera !== sceneCamera)) return;
    try {
      renderer.draw(scene, camera);
    } catch (error) {
      onError(error);
    }
  }, 1);
  return <SceneRenderer.Provider value={renderer}>{children}</SceneRenderer.Provider>;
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

// GLTFLoader normally turns embedded images into Blob URLs. Hermes can't build a Blob from
// an ArrayBuffer, but react-native-webgpu can decode the GLB's image bytes directly.
function embeddedTextures(parser: GLTFParser) {
  return {
    name: "NativeEmbeddedTextures",
    loadTexture(index: number) {
      const texture = parser.json.textures[index];
      const image = parser.json.images[texture.source];
      if (image.bufferView === undefined || texture.sampler !== undefined) return null;
      return parser.loadBufferView(image.bufferView).then(async (bytes) => {
        const map = new Texture(await createImageBitmap(bytes));
        map.name = image.name;
        map.flipY = false;
        map.wrapS = map.wrapT = RepeatWrapping;
        map.needsUpdate = true;
        return map;
      });
    },
  };
}

/** three fetches with browser streams, which native lacks, so the file is read here. */
class ModelLoader extends Loader<GLTF | null> {
  load(...[model, onLoad]: Parameters<Loader<GLTF | null>["load"]>) {
    Asset.loadAsync(Number(model))
      .then(([asset]) => new File(asset.localUri!).arrayBuffer())
      .then((bytes) => new GLTFLoader().register(embeddedTextures).parseAsync(bytes, ""))
      .then(onLoad, missingModel(onLoad));
  }
}

export const useModel = (model: number) => useLoader(ModelLoader, String(model));
