/**
 * shelf-scroll.tsx — the shop's scrolling shelf (STO-1357). While more waits below, its foot fades
 * out under an arrow, since a phone hides its scroll bar until the first drag.
 */

import { LinearGradient } from "expo-linear-gradient";
import { useRef, useState, type ReactNode, type Ref } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { STORE } from "./store-art";

/** Less than this left below is only the shelf's own padding. */
const SLACK = 12;

export function ShelfScroll({ children, ref }: { children: ReactNode; ref?: Ref<ScrollView> }) {
  const at = useRef({ content: 0, box: 0, y: 0 });
  const [more, setMore] = useState(false);
  const read = (next: Partial<typeof at.current>) => {
    Object.assign(at.current, next);
    const { content, box, y } = at.current;
    // Resizing or replacing the list can clamp the scroll position without a drag.
    at.current.y = Math.max(0, Math.min(y, content - box));
    setMore(box > 0 && content - box - at.current.y > SLACK);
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
