import { Image } from "expo-image";
import { lazy, Suspense, useCallback, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";

import { SceneBoundary } from "@/components/screens/game/backdrop/scene-boundary";
import { useSceneAvailable } from "@/components/screens/game/backdrop/use-scene-available";
import { useLoopsEnabled } from "@/motion";

import type { FriendsLayout } from "./friends-layout";

const DoorCanvas = lazy(() => import("./door-canvas"));
const STILLS = {
  portrait: require("@/assets/images/ui/v2/bgs/friends-portrait.webp"),
  landscape: require("@/assets/images/ui/v2/bgs/friends-landscape.webp"),
  short: require("@/assets/images/ui/v2/bgs/friends-short.webp"),
};

/** The still is already framed on first paint and stays behind the canvas during loading and recovery. */
export function FriendsScene({ frame, enteredAt, onMissing }: {
  frame: FriendsLayout["door"];
  enteredAt: number | null;
  onMissing: (missing: boolean) => void;
}) {
  const available = useSceneAvailable();
  const { view, width, height, top } = frame;
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" pointerEvents="none"
      style={{ position: "absolute", top, width, height, overflow: "hidden" }}>
      <Image source={STILLS[view]} contentFit="cover" style={StyleSheet.absoluteFill} testID="friends-still"
        onLoad={() => onMissing(false)} onError={() => onMissing(true)} />
      {available && enteredAt !== null && width > 0 && height > 0 ? (
        <LiveDoor frame={frame} enteredAt={enteredAt} onMissing={onMissing} />
      ) : null}
    </View>
  );
}

function LiveDoor({ frame, enteredAt, onMissing }: {
  frame: FriendsLayout["door"];
  enteredAt: number;
  onMissing: (missing: boolean) => void;
}) {
  const awake = useLoopsEnabled();
  const size = `${frame.view} ${frame.width} ${frame.height} ${frame.top}`;
  const [drawn, setDrawn] = useState("");
  const [failed, setFailed] = useState(false);
  const onReady = useCallback(() => { setDrawn(size); onMissing(false); }, [size, onMissing]);
  const onFail = useCallback(() => setFailed(true), []);
  if (failed) return null;
  const live = drawn === size;
  return (
    <View collapsable={false} style={[StyleSheet.absoluteFill, { opacity: live ? 1 : 0, backgroundColor: "#120a1e" }]}
      testID={live ? "friends-live" : "friends-loading"}>
      <SceneBoundary onFail={onFail}>
        <Suspense fallback={null}>
          <DoorCanvas key={Platform.OS === "android" ? size : undefined} frame={frame}
            enteredAt={enteredAt} awake={awake} onReady={onReady} onFail={onFail} />
        </Suspense>
      </SceneBoundary>
    </View>
  );
}
