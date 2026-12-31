/* eslint-disable react/no-unknown-property -- React Three Fiber elements */
import {
  useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState,
  type RefObject,
} from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import { haptic } from "@/components/word-builder/haptics";
import { useTablePreference } from "@/features/table/table-preferences";

import { CoinBowlGameContext } from "./coin-bowl-motion";
import { pinballMachine } from "./pinball-machine";
import { pinballMotion, type WagerPose } from "./pinball-motion";
import { SceneCanvas, useFrame, useThree } from "./scene-canvas";
import { useSceneSound } from "./use-scene-sound";

const SOUNDS = {
  flipper: require("@/assets/sounds/pinball-flipper.mp3"),
  bumper: require("@/assets/sounds/pinball-bumper.mp3"),
  shot: require("@/assets/sounds/pinball-shot.mp3"),
};

export type PinballTap = (x: number, y: number) => void;

export interface PinballControls {
  tapRef: RefObject<PinballTap | null>;
  wager?: WagerPose;
}

interface Props {
  model: GLTF;
  pinball?: PinballControls;
  width: number;
  height: number;
  animate: boolean;
  toast: boolean;
  onReady: () => void;
  onFail: () => void;
}

export function PinballCanvas({ model, pinball, width, height, animate, toast, onReady, onFail }: Props) {
  const game = useContext(CoinBowlGameContext);
  const { top, bottom } = useSafeAreaInsets();
  const wide = width > height;
  const machine = useMemo(() => pinballMachine(model, wide), [model, wide]);
  const [sound] = useTablePreference("solo-sounds");
  const play = useSceneSound(sound, SOUNDS);
  // Keep the clock and the sound pool alive when a rotation replaces the canvas.
  const [motion] = useState(() => pinballMotion(play));
  const wake = useRef<() => void>(null);
  const wager = pinball?.wager;
  useLayoutEffect(() => {
    machine.fit(width, height, top, bottom);
    wake.current?.();
  }, [machine, width, height, top, bottom]);
  useLayoutEffect(() => {
    if (game) motion.sync(game, { moving: animate, wager, celebratingWin: toast });
    wake.current?.();
  }, [animate, game, motion, toast, wager]);

  // A passive observer. A tap on the chrome only starts a local animation.
  useImperativeHandle(pinball?.tapRef, () => (x, y) => {
    if (!animate) return;
    const hit = machine.hit(x, y);
    if (hit && motion.tap(hit)) {
      wake.current?.();
      haptic("settle");
    }
  }, [animate, machine, motion]);

  return (
    <SceneCanvas camera={machine.camera} flat frameloop="demand" height={height} width={width}>
      <Cabinet machine={machine} motion={motion} wake={wake} onReady={onReady} onFail={onFail} />
    </SceneCanvas>
  );
}

function Cabinet({ machine, motion, wake, onReady, onFail }: Pick<Props, "onReady" | "onFail"> & {
  machine: ReturnType<typeof pinballMachine>;
  motion: ReturnType<typeof pinballMotion>;
  wake: RefObject<(() => void) | null>;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const canvas = useThree((state) => state.gl.domElement);
  const frames = useRef(0);
  useImperativeHandle(wake, () => invalidate, [invalidate]);
  useEffect(() => {
    canvas.addEventListener("webglcontextlost", onFail);
    return () => canvas.removeEventListener("webglcontextlost", onFail);
  }, [canvas, onFail]);
  useLayoutEffect(() => {
    invalidate();
  }, [machine, invalidate]);
  useFrame((state, delta) => {
    if (state.camera !== machine.camera) return;
    const active = motion.step(delta);
    machine.pose(motion.pose);
    frames.current++;
    if (active || frames.current === 1) invalidate();
    if (frames.current === 2) onReady();
  });

  return <primitive object={machine.table} />;
}
