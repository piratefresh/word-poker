/* eslint-disable react/no-unknown-property -- Fiber elements */
import { useEffect, useMemo, useRef } from "react";
import type { Group } from "three";

import DOOR from "@/assets/models/friends-door.glb";
import { SceneCanvas, useFrame, useModel, useThree } from "@/components/screens/game/backdrop/scene-canvas";
import { IDLE_FPS } from "@/components/screens/game/backdrop/scene-motion";

import { doorCamera, friendsDoor } from "./door-motion";
import { ENTRANCE_MS, type FriendsLayout } from "./friends-layout";

export interface DoorProps {
  frame: FriendsLayout["door"];
  enteredAt: number;
  awake: boolean;
  onReady: () => void;
  onFail: () => void;
}

export default function DoorCanvas(props: DoorProps) {
  const model = useModel(DOOR);
  const { frame, onFail } = props;
  const { view, width, height, top } = frame;
  const shot = useMemo(() => doorCamera({ view, width, height, top }), [view, width, height, top]);
  useEffect(() => {
    if (!model) onFail();
  }, [model, onFail]);
  if (!model) return null;
  return (
    <SceneCanvas camera={shot.camera} width={width} height={height} flat frameloop="demand">
      <Door {...props} model={model.scene} shot={shot} />
    </SceneCanvas>
  );
}

function Door({ frame, enteredAt, awake, onReady, onFail, model, shot }: DoorProps & {
  model: Group;
  shot: ReturnType<typeof doorCamera>;
}) {
  const door = useMemo(() => friendsDoor(model), [model]);
  const canvas = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const clock = useRef({ shot, frames: 0, seconds: 0 });
  useEffect(() => door.dispose, [door]);
  useEffect(() => {
    canvas.addEventListener("webglcontextlost", onFail);
    return () => canvas.removeEventListener("webglcontextlost", onFail);
  }, [canvas, onFail]);
  useEffect(() => {
    if (!awake) return;
    invalidate();
    const timer = setInterval(invalidate, 1000 / IDLE_FPS);
    return () => clearInterval(timer);
  }, [invalidate, awake]);

  useFrame(({ camera, size }, delta) => {
    if (!awake || camera !== shot.camera || Math.abs(size.width - frame.width) > 1 ||
      Math.abs(size.height - frame.height) > 1) return;
    if (clock.current.shot !== shot) clock.current = { shot, frames: 0, seconds: 0 };
    const time = clock.current;
    // Wait for a complete frame at the current size. Never advance through a background gap.
    if (time.frames >= 2) time.seconds += Math.min(delta, 0.1);
    door.pose(time.seconds);
    shot.aim(time.seconds, enteredAt ? Math.min(1, (performance.now() - enteredAt) / ENTRANCE_MS) : 1);
    time.frames++;
    if (time.frames === 1) invalidate();
    if (time.frames === 2) onReady();
  });
  return <primitive object={door.scene} />;
}
