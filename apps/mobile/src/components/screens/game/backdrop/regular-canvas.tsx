/* eslint-disable react/no-unknown-property -- React Three Fiber elements */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimationMixer, LoopOnce, Mesh, MeshBasicMaterial, PerspectiveCamera } from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import REGULAR from "../../../../../../../art/skins/regular/regular.glb";
import { FLOP_SETTLED_MS } from "../primitives/community-reveal";
import { isCompactWindow } from "../screen-scale";
import { JugMotion, TOAST_SECONDS, type TableStage } from "./regular-motion";
import { useJugSound } from "./regular-sound";
import { SceneCanvas, useFrame, useModel, useThree } from "./scene-canvas";
import { IDLE_FPS } from "./scene-motion";

interface RegularCanvasProps {
  width: number;
  height: number;
  handId: string;
  stage: TableStage;
  sittingOut: boolean;
  animate: boolean;
  sound: boolean;
  toast: boolean;
  onReady: () => void;
  onFail: () => void;
  onToastEnd: () => void;
}

function regularView(model: GLTF, wide: boolean) {
  // The loader caches the original. A mounted table gets its own transforms and mixer.
  const scene = model.scenes.find((view) => view.name === (wide ? "Landscape" : "Portrait"))?.clone();
  const root = scene?.children[0];
  const camera = root?.getObjectByProperty("isPerspectiveCamera", true);
  if (!scene || !root || !(camera instanceof PerspectiveCamera)) throw new Error("Missing Regular camera");
  // Preserve the authored frame, including the handle and the offscreen part of each sip.
  Object.assign(camera, { manual: true });
  const mixer = new AnimationMixer(root);
  const clip = (name: string) => {
    const animation = model.animations.find((item) => item.name === root.name + name);
    if (!animation) throw new Error(`Missing Regular clip ${root.name}${name}`);
    const action = mixer.clipAction(animation);
    action.setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.paused = true;
    return action.play();
  };
  const hand = clip("Hand");
  const idle = clip("Idle");
  const win = clip("Win");
  const layout = wide ? null : clip("Layout");
  const jug = root.getObjectByName(root.name + "Jug");
  if (!jug) throw new Error("Missing Regular jug");
  const scale = jug.scale.x;

  // A failed image decode can leave GLTFLoader with a valid scene but a white tabletop.
  scene.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const material = part.material;
    if (material instanceof MeshBasicMaterial && material.name !== "Glass" && !material.map) {
      throw new Error(`Missing Regular texture ${material.name}`);
    }
  });

  return {
    scene,
    camera,
    fit(width: number, height: number) {
      // The tabletop stretches to the screen. Keep the jug, its damp ring and shadow
      // proportional about their shared contact point, even on a nearly square tablet.
      const ratio = width / height / camera.aspect;
      const depth = scale * Math.min(1, ratio);
      jug.scale.set(scale / Math.max(1, ratio), depth, depth);
    },
    pose(motion: JugMotion, highSpot: boolean) {
      hand.time = motion.hand;
      idle.time = motion.idle % idle.getClip().duration;
      win.time = motion.win;
      if (layout) layout.time = highSpot ? 2 : 0;
      mixer.update(0);
    },
  };
}

export default function RegularCanvas(props: RegularCanvasProps) {
  const model = useModel(REGULAR);
  const { width, height, onFail } = props;
  const wide = width > height;
  const view = useMemo(() => model && regularView(model, wide), [model, wide]);
  useEffect(() => {
    if (!model) {
      onFail();
      return;
    }
    // The two cameras share both atlases and most geometry. Retire the renderer's resources
    // when leaving the table, keeping them resident through a change of orientation.
    return () => {
      for (const scene of model.scenes) {
        scene.traverse((part) => {
          if (!(part instanceof Mesh)) return;
          part.geometry.dispose();
          if (part.material instanceof MeshBasicMaterial) {
            part.material.map?.dispose();
            part.material.dispose();
          }
        });
      }
    };
  }, [model, onFail]);
  if (!view) return null;
  return (
    <SceneCanvas camera={view.camera} flat frameloop="demand" height={height} width={width}>
      <Table {...props} view={view} />
    </SceneCanvas>
  );
}

function Table({
  view, width, height, handId, stage, sittingOut, animate, sound, toast, onReady, onFail, onToastEnd,
}: RegularCanvasProps & { view: ReturnType<typeof regularView> }) {
  // The higher portrait spot also clears the rack on compact phones. Raise changes neither spot.
  const highSpot = sittingOut || isCompactWindow({ width, height });
  const [motion] = useState(() => new JugMotion());
  const play = useJugSound(animate && sound);
  const invalidate = useThree((state) => state.invalidate);
  const canvas = useThree((state) => state.gl.domElement);
  const frames = useRef(0);
  const first = useRef(true);

  useEffect(() => {
    canvas.addEventListener("webglcontextlost", onFail);
    return () => canvas.removeEventListener("webglcontextlost", onFail);
  }, [canvas, onFail]);

  useLayoutEffect(() => {
    motion.sync(handId, stage, animate, toast);
    first.current = true;
    invalidate();
    // No frames are needed under the three tile reveals. Rotation doesn't restart the wait.
    if (!motion.waitingForFlop) return;
    const timer = setTimeout(() => {
      motion.waitingForFlop = false;
      first.current = true;
      invalidate();
    }, FLOP_SETTLED_MS);
    return () => clearTimeout(timer);
  }, [motion, handId, stage, animate, toast, invalidate]);

  useLayoutEffect(() => {
    view.fit(width, height);
    view.pose(motion, highSpot);
    invalidate();
  }, [motion, view, width, height, highSpot, invalidate]);

  useEffect(() => {
    if (!animate || stage === "preflop" || stage === "final" || stage === "payout") return;
    const timer = setInterval(() => {
      if (!motion.waitingForFlop && !motion.animating) invalidate();
    }, 1000 / IDLE_FPS);
    return () => clearInterval(timer);
  }, [animate, stage, motion, invalidate]);

  useFrame((state, delta) => {
    if (state.camera !== view.camera) return;
    // Ignore time spent asleep or waiting for the first turn. Only active clips need every frame.
    const before = motion.win;
    if (animate && !first.current) motion.advance(Math.min(delta, 0.1), play);
    first.current = false;
    view.pose(motion, highSpot);
    if (before < TOAST_SECONDS && motion.win === TOAST_SECONDS) onToastEnd();
    frames.current++;
    if (frames.current === 1 || (animate && motion.animating)) invalidate();
    // The first frame uploads the textures. Only uncover the canvas after it has drawn.
    if (frames.current === 2) onReady();
  });

  return <primitive object={view.scene} />;
}
