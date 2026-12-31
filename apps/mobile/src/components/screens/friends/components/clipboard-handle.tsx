import { useCallback, useMemo } from "react";
import { type GestureResponderEvent, Pressable, StyleSheet, View } from "react-native";
import { GestureDetector, type PanGesture } from "react-native-gesture-handler";
import Animated, { cancelAnimation, type SharedValue, useSharedValue, withSpring } from "react-native-reanimated";
import { useDraggable } from "react-native-reanimated-dnd";

import { webTestID } from "@/lib/ui/web-id";

import { releaseTop } from "../friends-layout";

export function MetalClip() {
  return <View aria-hidden style={styles.clip}><View style={styles.slot} /></View>;
}

/** Only the clip and top wooden edge are draggable. The paper keeps its native scroll gesture. */
export function ClipboardHandle({ lift, manual, raised, rest, expanded, reduced }: {
  lift: SharedValue<number>;
  manual: SharedValue<boolean>;
  raised: number;
  rest: number;
  expanded: boolean;
  reduced: boolean;
}) {
  // The library memoizes its gesture by drag data. A resize needs a fresh gesture,
  // since Worklets freezes the registered callbacks on the first native frame.
  const bounds = useMemo(() => ({ raised, rest, reduced }), [raised, rest, reduced]);
  const { gesture, animatedViewRef, animatedViewProps } = useDraggable({ data: bounds, dragAxis: "y" });
  const start = useSharedValue({ y: 0, top: 0 });
  const dragged = useSharedValue(false);
  const last = useSharedValue({ y: 0, at: 0, speed: 0 });
  const travel = rest - raised;

  // The library owns recognition. Resize the paper from its Y gesture instead of moving
  // the clip independently of the board. No row or action is ever a drop target.
  const begin = useCallback(({ absoluteY }: { absoluteY: number }) => {
    "worklet";
    cancelAnimation(lift);
    dragged.set(false);
    start.set({ y: absoluteY, top: rest - lift.get() * travel });
    last.set({ y: absoluteY, at: performance.now(), speed: 0 });
  }, [dragged, last, lift, rest, start, travel]);
  const move = useCallback(({ absoluteY, velocityY }: { absoluteY: number; velocityY: number }) => {
    "worklet";
    manual.set(true);
    dragged.set(true);
    const prev = last.get();
    const at = performance.now();
    if (absoluteY !== prev.y) {
      const speed = velocityY || 1000 * (absoluteY - prev.y) / Math.max(1, at - prev.at);
      last.set({ y: absoluteY, at, speed });
    }
    const origin = start.get();
    const top = origin.top + absoluteY - origin.y;
    lift.set(Math.max(0, Math.min(1, (rest - top) / travel)));
  }, [dragged, last, lift, manual, rest, start, travel]);
  const finish = useCallback(({ absoluteY, velocityY }: { velocityY: number; absoluteY: number }, success: boolean) => {
    "worklet";
    if (!success) return;
    const origin = start.get();
    const prev = last.get();
    // Android can report the last movement only on release when frames are coalesced.
    const top = Math.max(raised, Math.min(rest, origin.top + absoluteY - origin.y));
    const idleMs = Math.abs(absoluteY - prev.y) > 1 ? 0 : performance.now() - prev.at;
    const speed = velocityY || prev.speed;
    const end = releaseTop(top, raised, rest, speed, idleMs);
    const target = (rest - end) / travel;
    lift.set(reduced || end === top ? target : withSpring(target, {
      duration: 300, dampingRatio: 0.8, overshootClamping: true,
      velocity: idleMs < 80 ? -speed / travel : 0,
    }));
  }, [last, lift, raised, reduced, rest, start, travel]);
  const resize = useMemo(() => (gesture as PanGesture).minDistance(5).maxPointers(1)
    .onBegin(begin).onChange(move).onFinalize(finish), [gesture, begin, move, finish]);

  const toggle = (event: GestureResponderEvent) => {
    // A browser can dispatch a click after pointer capture ends. Keyboard clicks have detail zero.
    if (dragged.get() && event?.nativeEvent && "detail" in event.nativeEvent && event.nativeEvent.detail !== 0) return;
    manual.set(true);
    const target = lift.get() > 0.5 ? 0 : 1;
    lift.set(reduced ? target : withSpring(target, { duration: 300, dampingRatio: 1, overshootClamping: true }));
  };

  return (
    <GestureDetector gesture={resize} touchAction="none">
      <Animated.View ref={animatedViewRef} onLayout={animatedViewProps.onLayout} style={styles.edge}>
        <Pressable accessibilityRole="button" accessibilityLabel={expanded ? "Shorter list" : "Taller list"}
          accessibilityState={{ expanded }} aria-expanded={expanded} onPress={toggle} style={styles.target}
          testID="friends-clip" id={webTestID("friends-clip")}>
          <MetalClip />
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  edge: { position: "absolute", top: 0, height: 44, left: 0, right: 0 },
  target: { flex: 1, alignItems: "center", justifyContent: "center" },
  clip: {
    width: 100, height: 30, borderTopLeftRadius: 8, borderTopRightRadius: 8,
    borderBottomLeftRadius: 14, borderBottomRightRadius: 14, backgroundColor: "#c2c3c7",
    borderTopWidth: 2, borderTopColor: "#ffffff", boxShadow: "0px 3px 6px rgba(0,0,0,0.45)",
    alignItems: "center",
  },
  slot: { marginTop: 5, width: 28, height: 9, borderRadius: 5, backgroundColor: "#5c5e64" },
});
