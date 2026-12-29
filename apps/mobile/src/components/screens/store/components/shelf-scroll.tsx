/**
 * shelf-scroll.tsx — the shop's scrolling shelf (STO-1357). While more waits below, its foot fades
 * out under an arrow, since a phone hides its scroll bar until the first drag.
 */

import { LinearGradient } from "expo-linear-gradient";
import { useRef, useState, type ReactNode, type RefObject } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { STORE } from "./store-art";

/** Less than this left below is only the shelf's own padding. */
const SLACK = 12;

interface ShelfScrollProps {
  children: ReactNode;
  ref: RefObject<ScrollView | null>;
  /** The screen keeps the scroll position, so a remounted shelf opens where it was. */
  offset: { get: () => number; set: (y: number) => void };
}

export function ShelfScroll({ children, ref, offset }: ShelfScrollProps) {
  const at = useRef({ content: 0, box: 0, restored: false });
  const [more, setMore] = useState(false);
  const read = ({ y = offset.get(), ...next }: { content?: number; box?: number; y?: number }) => {
    Object.assign(at.current, next);
    const { content, box, restored } = at.current;
    // Neither height means anything until both are measured.
    if (!content || !box) return;
    // Resizing or replacing the list can clamp the scroll position without a drag.
    const top = Math.max(0, Math.min(y, content - box));
    offset.set(top);
    if (!restored) {
      at.current.restored = true;
      if (top > 0) ref.current?.scrollTo({ y: top, animated: false });
    }
    setMore(content - box - top > SLACK);
  };

  return (
    <View style={styles.fill}>
      <ScrollView
        indicatorStyle="white"
        onContentSizeChange={(_width, content) => read({ content })}
        onLayout={({ nativeEvent }) => read({ box: nativeEvent.layout.height })}
        onScroll={({ nativeEvent }) => read({ y: nativeEvent.contentOffset.y, content: nativeEvent.contentSize.height, box: nativeEvent.layoutMeasurement.height })}
        persistentScrollbar
        ref={ref}
        scrollEventThrottle={16}
        style={styles.fill}
        testID="store-shelf"
      >
        {children}
      </ScrollView>
      {more ? (
        <LinearGradient colors={["rgba(24, 14, 52, 0)", "rgba(24, 14, 52, 0.96)"]} pointerEvents="none" style={styles.more} testID="store-more">
          <Svg height={14} viewBox="0 0 24 14" width={24}>
            <Path d="M4 3l8 7 8-7" fill="none" stroke={STORE.tagEdge} strokeLinecap="round" strokeLinejoin="round" strokeWidth={3.5} />
          </Svg>
        </LinearGradient>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  more: { alignItems: "center", bottom: 0, height: 40, justifyContent: "flex-end", left: 0, paddingBottom: 2, position: "absolute", right: 0 },
});
