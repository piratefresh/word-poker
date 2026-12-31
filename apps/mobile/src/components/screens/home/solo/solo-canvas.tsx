/* eslint-disable react/no-unknown-property -- React Three Fiber */
import type { Tile } from "@wordpoker/contracts";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Color, MathUtils } from "three";
import type { SharedValue } from "react-native-reanimated";

import MODEL from "@/assets/models/solo-club.glb";
import { SceneCanvas, useFrame, useModel, useThree } from "@/components/screens/game/backdrop/scene-canvas";
import { useSceneSound } from "@/components/screens/game/backdrop/use-scene-sound";

import { clubRoom } from "./club-room";
import { CONTACT, RELEASE, type SoloClock, type SoloPhase } from "./solo-clock";
import type { SoloLayout } from "./solo-layout";

const WALL = new Color("#1c0b29");
const SOUNDS = {
  flick: require("@/assets/sounds/solo-flick.mp3"),
  land: require("@/assets/sounds/solo-land.mp3"),
};

export interface SoloCanvasProps {
  layout: SoloLayout;
  clock: SoloClock;
  phase: SoloPhase;
  tile: Tile;
  awake: boolean;
  sound: boolean;
  boards: SharedValue<number>;
  sheet: SharedValue<number>;
  onReady: () => void;
  onFail: () => void;
  onPhase: (phase: SoloPhase) => void;
}

export default function SoloCanvas(props: SoloCanvasProps) {
  const model = useModel(MODEL);
  const { tile, layout, onFail } = props;
  const view = useMemo(() => model && clubRoom(model.scene, tile), [model, tile]);
  useEffect(() => {
    if (!view) {
      onFail();
      return;
    }
    return view.dispose;
  }, [view, onFail]);
  if (!view) return null;
  return (
    <SceneCanvas
      width={layout.width}
      height={layout.height}
      camera={view.camera}
      flat
      opaque
      frameloop={props.awake ? "demand" : "never"}
    >
      <Club {...props} view={view} />
    </SceneCanvas>
  );
}

function Club({
  view,
  layout,
  clock,
  phase,
  awake,
  sound,
  sheet,
  boards,
  onReady,
  onFail,
  onPhase,
}: SoloCanvasProps & { view: ReturnType<typeof clubRoom> }) {
  const invalidate = useThree((state) => state.invalidate);
  const canvas = useThree((state) => state.gl.domElement);
  const play = useSceneSound(awake && sound, SOUNDS);
  const frames = useRef(0);
  const first = useRef(true);
  useEffect(() => {
    canvas.addEventListener("webglcontextlost", onFail);
    return () => canvas.removeEventListener("webglcontextlost", onFail);
  }, [canvas, onFail]);

  useLayoutEffect(() => {
    view.fit(layout);
    invalidate();
  }, [layout, view, invalidate]);
  useLayoutEffect(() => {
    first.current = true;
    if (awake) invalidate();
  }, [awake, invalidate]);

  useFrame((state, delta) => {
    if (state.camera !== view.camera) return;
    const moving = clock.phase;
    const before = clock.deal;
    if (awake && !first.current && frames.current >= 2) clock.advance(Math.min(0.1, delta));
    first.current = false;
    const next = clock.phase;
    if (before < RELEASE && clock.deal >= RELEASE) play("flick");
    if (before < CONTACT && clock.deal >= CONTACT) play("land");
    view.draw(layout, clock);

    if (moving === "sitting" || moving === "returning" || moving === "dealing") {
      boards.set(1 - MathUtils.smoothstep(clock.seat, 0, 0.29));
      sheet.set(
        MathUtils.smoothstep(clock.seat, clock.approach - 0.34, clock.approach) *
          (1 - MathUtils.smoothstep(clock.deal, 0, 0.2)),
      );
    }
    // React only needs to hear about arrivals. The idle clock never re-renders the controls.
    if (next !== phase) onPhase(next);
    frames.current++;
    if (frames.current === 2) onReady();
    if (frames.current < 2 || (awake && next !== "landed")) invalidate();
  });
  return (
    <>
      <primitive object={WALL} attach="background" />
      <primitive object={view.scene} />
    </>
  );
}
