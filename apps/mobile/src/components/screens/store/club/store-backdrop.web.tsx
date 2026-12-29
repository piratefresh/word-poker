import { Image } from "expo-image";
import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import type { Camera, Object3D } from "three";

import { useThree } from "@/components/screens/game/backdrop/scene-canvas";

import type { StoreFrame } from "../store-frame";

/** A resized WebGL layer can go transparent even while it reports successful draws. */
export function StoreUnderlay({ frame }: { frame: StoreFrame }) {
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: "#120b2a" }]} testID="store-underlay">
      <Image contentFit="fill" source={frame.source} style={[{ position: "absolute" }, frame.art]} />
    </View>
  );
}

/** Fiber hands drawing over to the Store's positive-priority frame callback. */
export function useStoreDraw(_active: boolean) {
  const gl = useThree((state) => state.gl);
  return useCallback((scene: Object3D, camera: Camera) => {
    if (!gl.getContext().isContextLost()) gl.render(scene, camera);
  }, [gl]);
}
