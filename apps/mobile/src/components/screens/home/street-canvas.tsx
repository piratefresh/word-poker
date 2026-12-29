/* eslint-disable react/no-unknown-property -- three elements, not DOM ones */
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, MathUtils, type Group } from "three";

import STREET from "@/assets/models/after-hours.glb";
import { SceneCanvas, useFrame, useModel, useThree } from "@/components/screens/game/backdrop/scene-canvas";
import { IDLE_FPS } from "@/components/screens/game/backdrop/scene-motion";
import { StoreBackdrop } from "@/components/screens/store/club/club-renderer";
import { StoreUnderlay } from "@/components/screens/store/club/store-backdrop";
import { storeFrame } from "@/components/screens/store/store-frame";

import { useHomeHeader } from "./home-frame";
import { ENTER_MS, type HomeStreet } from "./street-art";
import { streetCamera, walkIn } from "./street-camera";
import { streetMotion, type StreetPart } from "./street-motion";

/** Light rather than paint. glTF has no additive blending, so the model can't say so itself. */
const GLOWS = ["lights", "glow", "neon_glow", "spill_glow", "bulbs_glow"];

export interface StreetCanvasProps {
  street: HomeStreet;
  storeOpen: boolean;
  width: number;
  height: number;
  /** On top, uncovered and in the foreground: the only time the street moves. */
  awake: boolean;
  /** Walks through the door while set, and stays inside until it is cleared. */
  entering: boolean;
  /** The street has drawn at this size and view, so it can cover the still. */
  ready: boolean;
  onReady: () => void;
  onFail: () => void;
}

/** The live 3D street. Loaded lazily by `StreetScene`, which keeps three out of the first bundle. */
export default function StreetCanvas(props: StreetCanvasProps) {
  const { width, height, street, onFail } = props;
  const model = useModel(STREET);
  const header = useHomeHeader();
  const club = storeFrame({ ...header, fontScale: header.window.fontScale });
  useEffect(() => {
    if (!model) onFail();
  }, [model, onFail]);
  const { view } = street;
  const { left, top, width: artWidth, height: artHeight } = street.art;
  const camera = useMemo(
    () =>
      streetCamera(
        { view, art: { left, top, width: artWidth, height: artHeight } },
        { width, height },
      ),
    [view, left, top, artWidth, artHeight, width, height],
  );
  if (!model) return null;
  return (
    <>
      {props.storeOpen ? <StoreUnderlay frame={club} /> : null}
      {/* No tone mapping: the light is painted in, so colours must land as they were made. */}
      <SceneCanvas camera={camera} flat frameloop="demand" height={height} width={width}>
        <Street {...props} camera={camera} scenes={model.scenes} wide={club.cabinet.wide} />
      </SceneCanvas>
    </>
  );
}

function Street({
  wide,
  scenes,
  street,
  width,
  height,
  awake,
  entering,
  camera,
  ready,
  onReady,
  onFail,
}: StreetCanvasProps & { wide: boolean; scenes: Group[]; camera: ReturnType<typeof streetCamera> }) {
  const { view, compact } = street;
  const canvas = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);

  // The browser's way of losing the GPU; on native `SceneCanvas` throws instead.
  // Fiber drops the context itself on unmount. Home outlives the canvas, so by then nobody may be
  // listening, or every trip to a table would count as a failure.
  useEffect(() => {
    canvas.addEventListener("webglcontextlost", onFail);
    return () => canvas.removeEventListener("webglcontextlost", onFail);
  }, [canvas, onFail]);

  // The loader shares one copy between mounts, and an object can only be in one scene.
  const { scene, pose, swing } = useMemo(() => {
    const authored = scenes.find((each) => each.name === view);
    if (!authored) throw new Error(`The street model has no "${view}" view.`);
    const copy = authored.clone();
    const part = (name: string) => {
      const mesh = copy.getObjectByName(`${view}_${name}`) as StreetPart;
      if (!mesh) throw new Error(`The street model has no "${view}_${name}".`);
      return mesh;
    };
    for (const name of GLOWS)
      Object.assign(part(name).material, {
        blending: AdditiveBlending,
        depthWrite: false,
        forceSinglePass: true,
      });
    part("scores").visible = !compact;
    const door = part("door");
    const shut = door.rotation.y;
    return {
      scene: copy,
      pose: streetMotion(part, view === "landscape"),
      swing: (t: number) => {
        door.rotation.y = MathUtils.lerp(shut, -Math.PI / 2, MathUtils.smoothstep(t, 0.035, 0.55));
      },
    };
  }, [scenes, view, compact]);

  // The loader keeps the model for the next visit, and each renderer that drew it listens on it for
  // its disposal. Undisposed, it would hold every visit's canvas for good.
  useEffect(
    () => () =>
      scene.traverse((part) => {
        const { geometry, material } = part as StreetPart;
        geometry?.dispose();
        material?.dispose();
      }),
    [scene],
  );

  // Asleep, nothing asks for a frame, so nothing is drawn. Once on waking too: Android may have
  // dropped the picture while the app was away.
  useEffect(() => {
    if (!awake) return;
    invalidate();
    const timer = setInterval(invalidate, 1000 / IDLE_FPS);
    return () => clearInterval(timer);
  }, [awake, invalidate]);

  // Starts the walk, or puts the street back after one that was called off.
  const enteredAt = useRef<number>(undefined);
  useEffect(() => {
    enteredAt.current = entering ? performance.now() : undefined;
    invalidate();
  }, [entering, invalidate]);

  // The first frame uploads the model; the second is drawn over a finished one. A frame counts
  // only once the canvas has caught up with a new size. Until then the loop waits at its start,
  // which is the moment the still shows.
  const drawn = useRef({ camera, frames: 0, seconds: 0 });
  useFrame((state, delta) => {
    if (drawn.current.camera !== camera) drawn.current = { camera, frames: 0, seconds: 0 };
    // The gap after a sleep or a stall doesn't count, so the loop picks up where it stopped.
    else if (awake && drawn.current.frames >= 2) drawn.current.seconds += Math.min(delta, 0.1);
    if (!awake && !entering && drawn.current.frames >= 2) return;
    pose(drawn.current.seconds);
    const { size } = state;
    if (
      state.camera !== camera ||
      Math.abs(size.width - width) > 1 ||
      Math.abs(size.height - height) > 1
    )
      return;
    // By the clock, not by frames: Home opens the route on time, however slow the phone.
    const from = enteredAt.current;
    const entered = from === undefined ? 0 : Math.min(1, (performance.now() - from) / ENTER_MS);
    walkIn(camera, street, { width, height }, entered);
    swing(entered);
    if (entered > 0 && entered < 1) state.invalidate();
    drawn.current.frames += 1;
    if (drawn.current.frames === 1) state.invalidate();
    if (drawn.current.frames === 2) onReady();
  });

  return (
    <>
      <primitive object={scene} />
      {ready ? <StoreBackdrop street={scene} wide={wide} width={width} height={height} onFail={onFail} /> : null}
    </>
  );
}
