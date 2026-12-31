/* eslint-disable react/no-unknown-property -- React Three Fiber elements */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimationMixer, LoopOnce, Mesh, MeshBasicMaterial, PerspectiveCamera } from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import { SHOW_REGULAR_JUG, type TableSkin } from "@/features/table/table-preferences";

import HOLOGRAM from "../../../../../../../art/skins/hologram-table/hologram-table.glb";
import PIRATE from "../../../../../../../art/skins/pirate-ship/pirate-ship.glb";
import REGULAR from "../../../../../../../art/skins/regular/regular.glb";
import SOUP from "../../../../../../../art/skins/soup-of-the-day/soup-of-the-day.glb";
import SOFA from "../../../../../../../art/skins/under-the-sofa/under-the-sofa.glb";
import WINTER from "../../../../../../../art/skins/winter-pop-up-book/winter-pop-up-book.glb";
import { FLOP_SETTLED_MS } from "../primitives/community-reveal";
import { isCompactWindow } from "../screen-scale";
import { TableMotion, type TableStage } from "./table-motion";
import { useJugSound } from "./regular-sound";
import { SceneCanvas, useFrame, useModel, useThree } from "./scene-canvas";
import { IDLE_FPS } from "./scene-motion";

const MODELS = {
  regular: REGULAR,
  "pirate-ship": PIRATE,
  "hologram-table": HOLOGRAM,
  "winter-pop-up-book": WINTER,
  "soup-of-the-day": SOUP,
  "under-the-sofa": SOFA,
} satisfies Record<TableSkin, number>;

interface TableCanvasProps {
  skin: TableSkin;
  raiseOpen: boolean;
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

function tableView(model: GLTF, wide: boolean, skin: TableSkin) {
  // The loader caches the original. A mounted table gets its own transforms and mixer.
  const scene = model.scenes.find((view) => view.name === (wide ? "Landscape" : "Portrait"))?.clone();
  const root = scene?.children[0];
  const camera = root?.getObjectByProperty("isPerspectiveCamera", true);
  if (!scene || !root || !(camera instanceof PerspectiveCamera)) throw new Error(`Missing ${skin} camera`);
  // Preserve the framing baked into each portrait and landscape scene.
  Object.assign(camera, { manual: true });
  const mixer = new AnimationMixer(root);
  const clip = (name: string) => {
    const animation = model.animations.find((item) => item.name === root.name + name);
    if (!animation) throw new Error(`Missing ${skin} clip ${root.name}${name}`);
    const action = mixer.clipAction(animation);
    action.setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.paused = true;
    return action.play();
  };
  // Every table uses two baked atlases, plus some deliberately untextured effects.
  const maps = new Set();
  scene.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const material = part.material;
    if (material instanceof MeshBasicMaterial && material.map) maps.add(material.map);
  });
  if (maps.size !== 2) throw new Error(`Missing ${skin} texture`);

  if (skin === "pirate-ship") {
    const tide = clip("Tide");
    const win = clip("Win");
    const treasure = ["Port", "Starboard", "Contact", "Sparkle", "Treasure", "Glow"]
      .map((name) => root.getObjectByName(root.name + name));
    return {
      scene, camera,
      pose(motion: TableMotion) {
        tide.time = motion.idle % tide.getClip().duration;
        win.time = motion.win;
        mixer.update(0);
        for (const part of treasure) if (part) part.visible = motion.win > 0;
      },
    };
  }

  const hand = clip("Hand");
  if (skin !== "regular") {
    const layout = clip("Layout");
    return {
      scene, camera,
      pose(motion: TableMotion, mode: number) {
        hand.time = motion.hand + motion.win;
        layout.time = mode;
        mixer.update(0);
      },
    };
  }

  const idle = clip("Idle");
  const win = clip("Win");
  const layout = wide ? null : clip("Layout");
  const jug = root.getObjectByName(root.name + "Jug");
  if (!jug) throw new Error("Missing Regular jug");
  // The ring, shadow, foam and glow all belong to the same group in both cameras.
  jug.visible = SHOW_REGULAR_JUG;
  const scale = jug.scale.x;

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
    pose(motion: TableMotion, mode: number) {
      hand.time = motion.hand;
      idle.time = motion.idle % idle.getClip().duration;
      win.time = motion.win;
      if (layout) layout.time = mode;
      mixer.update(0);
    },
  };
}

export default function TableCanvas(props: TableCanvasProps) {
  const { width, height, skin, onFail } = props;
  const model = useModel(MODELS[skin]);
  const wide = width > height;
  const view = useMemo(() => model && tableView(model, wide, skin), [model, wide, skin]);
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
  view, width, height, handId, skin, stage, sittingOut, raiseOpen, animate, sound, toast, onReady, onFail, onToastEnd,
}: TableCanvasProps & { view: ReturnType<typeof tableView> }) {
  // Layout poses clear Raise (1) and spectators (2). Regular also lifts its jug on compact phones.
  const highSpot = sittingOut || (skin === "regular" && isCompactWindow({ width, height }));
  const mode = highSpot ? 2 : raiseOpen && skin !== "regular" ? 1 : 0;
  const hearthOnly = skin === "regular" && !SHOW_REGULAR_JUG;
  const [motion] = useState(() => new TableMotion(skin));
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
    // Seek directly past the hidden jug's drop, table shake and sound cues.
    motion.sync(handId, stage, animate && !hearthOnly, toast);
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
  }, [motion, handId, stage, animate, hearthOnly, toast, invalidate]);

  useLayoutEffect(() => {
    view.fit?.(width, height);
    view.pose(motion, mode);
    invalidate();
  }, [motion, view, width, height, mode, invalidate]);

  useEffect(() => {
    if (!animate || (skin !== "regular" && skin !== "pirate-ship")) return;
    // The little flame is authored at 15 fps. Avoid redrawing the full table in between.
    const fps = hearthOnly ? 15 : IDLE_FPS;
    const timer = setInterval(() => {
      if (!motion.waitingForFlop && !motion.animating) invalidate();
    }, 1000 / fps);
    return () => clearInterval(timer);
  }, [animate, skin, hearthOnly, motion, invalidate]);

  useFrame((state, delta) => {
    if (state.camera !== view.camera) return;
    // Ignore time spent asleep or waiting for the first turn. Only active clips need every frame.
    const before = motion.win;
    if (animate && !first.current) motion.advance(Math.min(delta, 0.1), play);
    first.current = false;
    view.pose(motion, mode);
    if (before < motion.winSeconds && motion.win === motion.winSeconds) onToastEnd();
    frames.current++;
    if (frames.current === 1 || (animate && motion.animating)) invalidate();
    // The first frame uploads the textures. Only uncover the canvas after it has drawn.
    if (frames.current === 2) onReady();
  });

  return <primitive object={view.scene} />;
}
