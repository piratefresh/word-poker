/* eslint-disable react/no-unknown-property -- React Three Fiber elements */
import { createRng } from "@wordpoker/game-rules";
import { type Ref, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AnimationMixer, Group, LoopOnce, Mesh, MeshBasicMaterial, PerspectiveCamera } from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import { SHOW_REGULAR_JUG, type TableSkin } from "@/features/table/table-preferences";

import HOLOGRAM from "../../../../../../../art/skins/hologram-table/hologram-table.glb";
import LILY from "../../../../../../../art/skins/lily-pad-lounge/lily-pad-lounge.glb";
import PIRATE from "../../../../../../../art/skins/pirate-ship/pirate-ship.glb";
import PINBALL from "../../../../../../../art/skins/pinball-orbit/pinball-orbit.glb";
import REGULAR from "../../../../../../../art/skins/regular/regular.glb";
import SOUP from "../../../../../../../art/skins/soup-of-the-day/soup-of-the-day.glb";
import SOFA from "../../../../../../../art/skins/under-the-sofa/under-the-sofa.glb";
import WINTER from "../../../../../../../art/skins/winter-pop-up-book/winter-pop-up-book.glb";
import { FLOP_SETTLED_MS } from "../primitives/community-reveal";
import { isCompactWindow } from "../screen-scale";
import { PinballCanvas, type PinballControls } from "./pinball-canvas";
import { pondMotion, type PondLayout } from "./pond-motion";
import { TableMotion, type TableStage } from "./table-motion";
import { useJugSound } from "./regular-sound";
import { SceneCanvas, useFrame, useModel, useThree } from "./scene-canvas";
import { IDLE_FPS } from "./scene-motion";

const MODELS = {
  regular: REGULAR,
  "pinball-orbit": PINBALL,
  "pirate-ship": PIRATE,
  "hologram-table": HOLOGRAM,
  "winter-pop-up-book": WINTER,
  "soup-of-the-day": SOUP,
  "under-the-sofa": SOFA,
  "lily-pad-lounge": LILY,
} satisfies Record<TableSkin, number>;

interface TableCanvasProps {
  pinball?: PinballControls;
  skin: TableSkin;
  raiseOpen: boolean;
  results: boolean;
  width: number;
  height: number;
  handId: string;
  stage: TableStage;
  sittingOut: boolean;
  animate: boolean;
  reduced: boolean;
  sound: boolean;
  toast: boolean;
  onReady: () => void;
  onFail: () => void;
  onToastEnd: () => void;
}

function tableView(model: GLTF, wide: boolean, skin: TableSkin, pondSeed: number, pondLayout: PondLayout) {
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

  if (skin === "lily-pad-lounge") {
    const swim = pondMotion(root, camera, createRng(pondSeed), pondLayout);
    const win = clip("Win");
    return {
      scene, camera,
      pose(motion: TableMotion, mode: number, reduced: boolean) {
        win.time = reduced ? motion.winSeconds : motion.win;
        mixer.update(0);
        swim(motion.idle, mode === 1);
      },
    };
  }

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
  if (!jug?.parent) throw new Error("Missing Regular jug");
  // The ring, shadow, foam and glow all belong to the same group in both cameras.
  jug.visible = SHOW_REGULAR_JUG;
  const scale = jug.scale.x;
  // Offset the whole jug, including its shadow, without writing over the portrait layout clip.
  const spot = new Group();
  jug.parent.add(spot);
  spot.add(jug);

  return {
    scene,
    camera,
    fit(width: number, height: number, results: boolean) {
      // Park above the scorecards in each camera's table coordinates.
      spot.position.y = results ? (wide ? 1.22 : 3.9) : 0;
      // The tabletop stretches to the screen. Keep the jug, its damp ring and shadow
      // proportional about their shared contact point, even on a nearly square tablet.
      const ratio = width / height / camera.aspect;
      const size = results ? scale * (wide ? 0.72 : 0.83) : scale;
      const depth = size * Math.min(1, ratio);
      jug.scale.set(size / Math.max(1, ratio), depth, depth);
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
  const { skin, onFail } = props;
  const model = useModel(MODELS[skin]);
  useEffect(() => {
    if (!model) {
      onFail();
      return;
    }
    // The two cameras share both atlases and most geometry. Dispose only on leaving the table.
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
  if (!model) return null;
  if (skin === "pinball-orbit") return <PinballCanvas {...props} model={model} />;
  return <TablePlayback {...props} model={model} />;
}

function TablePlayback({ model, ...props }: TableCanvasProps & { model: GLTF }) {
  const { width, height, skin, handId, stage, animate, toast, sound } = props;
  const { top } = useSafeAreaInsets();
  const wide = width > height;
  // The pond fills the screen. The HUD sits below the status bar, and the Raise panel
  // occupies 123 points of the 125-point reflection at the 844-point reference width.
  let pondLayout: PondLayout = "regular";
  if (skin === "lily-pad-lounge" && wide) {
    const reflectionWidth = width * 125 / 844;
    if (reflectionWidth < 123) pondLayout = "narrow";
    else if (top > 0 || height < 390) pondLayout = "inset";
  }
  // Rotation rebuilds the camera. Replay the same two fish streams at the table's current idle time.
  const [pondSeed] = useState(() => skin === "lily-pad-lounge" ? Math.random() * 2 ** 32 : 0);
  const view = useMemo(() => tableView(model, wide, skin, pondSeed, pondLayout),
    [model, wide, skin, pondSeed, pondLayout]);
  // A camera change can replace the web canvas. Keep hand timing and audio on this side of it.
  const [motion] = useState(() => new TableMotion(skin));
  const play = useJugSound(animate && sound);
  const wake = useRef<() => void>(null);
  const hearthOnly = skin === "regular" && !SHOW_REGULAR_JUG;
  // The fire is authored at 15 fps. The jug, tide and pond share the faster idle clock.
  const idleFps = hearthOnly ? 15 : skin === "regular" || motion.continuousIdle ? IDLE_FPS : 0;
  useLayoutEffect(() => {
    // Seek past the hidden jug's drop, table shake and sound cues while the fire runs.
    motion.sync(handId, stage, animate && !hearthOnly, toast);
    wake.current?.();
    if (!motion.waitingForFlop) return;
    const timer = setTimeout(() => {
      motion.waitingForFlop = false;
      wake.current?.();
    }, FLOP_SETTLED_MS);
    return () => clearTimeout(timer);
  }, [motion, handId, stage, animate, hearthOnly, toast]);

  return (
    <SceneCanvas camera={view.camera} flat frameloop="demand" height={height} width={width}>
      <Table {...props} ref={wake} idleFps={idleFps} motion={motion} play={play} view={view} />
    </SceneCanvas>
  );
}

function Table({
  ref, idleFps, motion, play, view, width, height, skin, sittingOut, raiseOpen, results, animate, reduced, onReady, onFail, onToastEnd,
}: TableCanvasProps & {
  ref: Ref<() => void>;
  idleFps: number;
  motion: TableMotion;
  play: ReturnType<typeof useJugSound>;
  view: ReturnType<typeof tableView>;
}) {
  // Layout poses clear Raise (1) and spectators (2). Regular also lifts its jug on compact phones.
  const highSpot = sittingOut || (skin === "regular" && isCompactWindow({ width, height }));
  const mode = results ? 0 : highSpot ? 2 : raiseOpen && skin !== "regular" ? 1 : 0;
  const invalidate = useThree((state) => state.invalidate);
  const canvas = useThree((state) => state.gl.domElement);
  const frames = useRef(0);
  const first = useRef(true);

  useEffect(() => {
    canvas.addEventListener("webglcontextlost", onFail);
    return () => canvas.removeEventListener("webglcontextlost", onFail);
  }, [canvas, onFail]);

  useImperativeHandle(ref, () => () => {
    first.current = true;
    invalidate();
  }, [invalidate]);

  useLayoutEffect(() => {
    view.fit?.(width, height, results);
    view.pose(motion, mode, reduced);
    invalidate();
  }, [motion, view, width, height, mode, results, reduced, invalidate]);

  useEffect(() => {
    if (!animate || !idleFps) return;
    const timer = setInterval(() => {
      if (!motion.waitingForFlop && !motion.animating) invalidate();
    }, 1000 / idleFps);
    return () => clearInterval(timer);
  }, [animate, idleFps, motion, invalidate]);

  useFrame((state, delta) => {
    if (state.camera !== view.camera) return;
    // Ignore time spent asleep or waiting for the first turn. Only active clips need every frame.
    const before = motion.win;
    if (animate && !first.current) motion.advance(Math.min(delta, 0.1), play);
    first.current = false;
    view.pose(motion, mode, reduced);
    if (before < motion.winSeconds && motion.win === motion.winSeconds) onToastEnd();
    frames.current++;
    if (frames.current === 1 || (animate && motion.animating)) invalidate();
    // The first frame uploads the textures. Only uncover the canvas after it has drawn.
    if (frames.current === 2) onReady();
  });

  return <primitive object={view.scene} />;
}
