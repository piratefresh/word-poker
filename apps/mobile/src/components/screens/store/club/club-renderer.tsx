import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PerspectiveCamera, type Group } from "three";

import WIDE from "@/assets/models/desktop-cabinet.glb";
import PHONE from "@/assets/models/store-machine.glb";
import { useFrame, useModel, useThree } from "@/components/screens/game/backdrop/scene-canvas";
import { IDLE_FPS } from "@/components/screens/game/backdrop/scene-motion";
import { coinStoreEnabled } from "@/lib/wallet/coin-store";

import { clubCamera, makeClub } from "./club";
import { createArrival, LAND } from "./store-arrival";
import { useStoreDraw } from "./store-backdrop";
import { ALIGNED, storeStage, type ClubView } from "../store-stage";

interface StoreBackdropProps {
  street: Group;
  width: number;
  height: number;
  wide: boolean;
  onFail: () => void;
}

/** The shop can lose its model without taking down the street that hosts it. */
export function StoreBackdrop(props: StoreBackdropProps) {
  if (!coinStoreEnabled()) return null;
  return (
    <Suspense fallback={null}>
      <ClubRenderer {...props} />
    </Suspense>
  );
}

function ClubRenderer({ street, width, height, wide, onFail }: StoreBackdropProps) {
  const model = useModel(wide ? WIDE : PHONE);
  const club = useMemo(() => {
    if (!model?.scene?.getObjectByName("screen")) return null;
    try {
      return makeClub(model.scene, wide);
    } catch (error) {
      console.warn("The Store model doesn't match its scene, so the Store keeps its artwork.", error);
      return null;
    }
  }, [model, wide]);
  const invalidate = useThree((state) => state.invalidate);
  // Undefined until the first visit. The stage sends null when it hands the canvas back.
  const [view, setView] = useState<ClubView | null>();
  const camera = useMemo(() => view && clubCamera(view.cabinet, { width, height }), [view, width, height]);
  const home = useThree((state) => state.camera);
  const draw = useStoreDraw(!!view);
  const shot = useRef<ReturnType<typeof createArrival> | null>(null);
  const seconds = useRef(0);
  const failed = useRef(false);

  // Dispose the club after the layout cleanup has returned the cabinet from the street.
  useEffect(() => () => club?.dispose(), [club]);
  useLayoutEffect(() => club ? storeStage.connect(setView) : undefined, [club]);
  useLayoutEffect(() => {
    invalidate();
    // Restore the street with Home's menu. Never draw in cleanup, which can outlive the surface.
    if (view === null && !failed.current) {
      try {
        draw(street, home);
      } catch {
        onFail();
      }
    }
    if (!view || !camera || !club) return;
    if (view.startedAt !== undefined && home instanceof PerspectiveCamera) {
      try {
        shot.current = createArrival(street, club, home, camera, view.cabinet);
      } catch (error) {
        console.warn("Skipping the Store arrival.", error);
        storeStage.skip();
      }
    }
    const timer = setInterval(invalidate, 1000 / IDLE_FPS);
    return () => {
      clearInterval(timer);
      shot.current?.dispose();
      shot.current = null;
    };
  }, [camera, club, home, invalidate, onFail, draw, street, view]);

  // A positive priority takes over Fiber's draw only while Store is in front.
  useFrame((_, delta) => {
    if (!view || !camera || !club || failed.current) return;
    try {
      const now = performance.now();
      if (now < view.fadeUntil) return;
      const elapsed = view.startedAt === undefined ? ALIGNED : (now - view.startedAt) / 1000;
      if (shot.current) {
        if (elapsed < ALIGNED) {
          const frame = shot.current.at(elapsed);
          draw(frame.scene, frame.camera);
          invalidate();
          return;
        }
        shot.current.dispose();
        shot.current = null;
      }
      seconds.current += Math.min(delta, 0.1);
      club.idle(seconds.current, view.startedAt === undefined ? undefined : elapsed - LAND);
      draw(club.room, camera);
      view.drawn();
    } catch (error) {
      // Stop the shared renderer. Retrying the street on a broken context can throw again.
      failed.current = true;
      console.warn("The 3D club failed, so the Store keeps its artwork.", error);
      onFail();
    }
  }, view ? 1 : 0);

  return null;
}
