import { Image } from "expo-image";
import { useEffect, useEffectEvent, useState } from "react";
import { StyleSheet } from "react-native";

import { useLoopsEnabled } from "@/motion";

import type { DoorPose } from "./id-layout";

const STILLS = {
  forgot: [require("@/assets/images/ui/v2/auth/forgot-phone.webp"), require("@/assets/images/ui/v2/auth/forgot-wide.webp")],
  listen: [require("@/assets/images/ui/v2/auth/listen-phone.webp"), require("@/assets/images/ui/v2/auth/listen-wide.webp")],
  check: [require("@/assets/images/ui/v2/auth/check-phone.webp"), require("@/assets/images/ui/v2/auth/check-wide.webp")],
  in: [require("@/assets/images/ui/v2/auth/in-phone.webp"), require("@/assets/images/ui/v2/auth/in-wide.webp")],
  stop: [require("@/assets/images/ui/v2/auth/stop-phone.webp"), require("@/assets/images/ui/v2/auth/stop-wide.webp")],
};

// One pass rendered from the club model. Every gesture ends on its matching still.
const GESTURES = {
  forgot: [require("@/assets/images/ui/v2/auth/gestures/forgot-phone.webp"), require("@/assets/images/ui/v2/auth/gestures/forgot-wide.webp")],
  listen: [require("@/assets/images/ui/v2/auth/gestures/listen-phone.webp"), require("@/assets/images/ui/v2/auth/gestures/listen-wide.webp")],
  check: [require("@/assets/images/ui/v2/auth/gestures/check-phone.webp"), require("@/assets/images/ui/v2/auth/gestures/check-wide.webp")],
  in: [require("@/assets/images/ui/v2/auth/gestures/in-phone.webp"), require("@/assets/images/ui/v2/auth/gestures/in-wide.webp")],
  stop: [require("@/assets/images/ui/v2/auth/gestures/stop-phone.webp"), require("@/assets/images/ui/v2/auth/gestures/stop-wide.webp")],
  wrong: [require("@/assets/images/ui/v2/auth/gestures/wrong-phone.webp"), require("@/assets/images/ui/v2/auth/gestures/wrong-wide.webp")],
};

type Props = { pose: DoorPose; wrongCode?: boolean; wide: boolean; center: boolean; reduced: boolean };

export function IdBouncer({ pose, wrongCode, wide, center, reduced }: Props) {
  const awake = useLoopsEnabled();
  const animate = awake && !reduced;
  const [backdrop, setBackdrop] = useState(pose);
  const index = wide ? 1 : 0;
  const position = center ? "center" : { top: "20%" } as const;

  // Keep the previous frame behind the gesture until it draws. In particular, don't
  // reveal the open door before the bouncer has moved the rope.
  return (
    <>
      <Image source={STILLS[animate ? backdrop : pose][index]} contentFit="cover" contentPosition={position}
        style={StyleSheet.absoluteFill} testID={`bouncer-${pose}`} />
      {animate && (
        <Gesture key={pose} source={GESTURES[pose][index]} position={position} onReady={() => setBackdrop(pose)} />
      )}
      {animate && wrongCode && <Gesture source={GESTURES.wrong[index]} position={position} />}
    </>
  );
}

function Gesture({ source, position, onReady }: {
  source: number;
  position: "center" | { top: "20%" };
  onReady?: () => void;
}) {
  const [phase, setPhase] = useState<"loading" | "playing" | "done">("loading");
  const finish = useEffectEvent(() => {
    if (phase === "loading") onReady?.();
    setPhase("done");
  });

  // Fall back if loading stalls. Once it draws, allow one pass (at most 633 ms)
  // before releasing the animated decoder.
  useEffect(() => {
    if (phase === "done") return;
    const timer = setTimeout(() => finish(), 800);
    return () => clearTimeout(timer);
  }, [phase]);

  if (phase === "done") return null;
  return (
    <Image source={source} contentFit="cover" contentPosition={position} style={StyleSheet.absoluteFill}
      useAppleWebpCodec={false}
      onDisplay={() => { onReady?.(); setPhase("playing"); }}
      onError={() => { onReady?.(); setPhase("done"); }} />
  );
}
