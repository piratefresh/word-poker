import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useSegments } from "expo-router";
import {
  Component,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { StyleSheet, View } from "react-native";

import { useReduceMotion } from "@/components/hud/use-reduce-motion";
import { useLoopsEnabled } from "@/motion";

import { SKY, type HomeStreet } from "./street-art";

/** Lazy, so three stays out of the first bundle and off the server. */
const StreetCanvas = lazy(() => import("./street-canvas"));

const subscribeNever = () => () => {};

export interface StreetSceneProps {
  street: HomeStreet;
  width: number;
  height: number;
  /** Something on Home hides the street, so it holds still. */
  covered?: boolean;
  /** The Store takes over the canvas and the still beneath it. */
  storeOpen?: boolean;
  /** Walks through the door while set, and stays inside until it is cleared. */
  entering?: boolean;
  /** Says when the live street can be walked into, and when it no longer can. */
  onLive?: (live: boolean) => void;
}

/**
 * The street behind the menu. The still is always there; the live one covers it once it has drawn,
 * and lets go of it again while it catches up with a new size, or for good if it fails.
 *
 * The other tabs show Home behind them, so the canvas stays for those and holds still. A screen pushed over the
 * tabs hides it, so it goes and gives its memory to the table.
 */
export function StreetScene(props: StreetSceneProps) {
  // The server renders the still: there is no GL there.
  const onClient = useSyncExternalStore(subscribeNever, () => true, () => false);
  const inTabs = useSegments()[0] === "(tabs)";
  const live = !useReduceMotion() && onClient && inTabs;
  return (
    <View
      accessibilityElementsHidden
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.passive]}
      testID="home-street"
    >
      <Image contentFit="fill" source={props.street.source} style={[styles.art, props.street.art]} />
      {/* The moon's glow reaches the picture's top edge, which shows where the sky runs on above it. */}
      {props.street.art.top > 0 ? (
        <LinearGradient colors={[SKY, `${SKY}00`]} style={[styles.art, styles.seam, { top: props.street.art.top }]} />
      ) : null}
      {live ? <LiveStreet {...props} /> : null}
    </View>
  );
}

function LiveStreet({ street, width, height, covered, storeOpen = false, entering = false, onLive }: StreetSceneProps) {
  const awake = useLoopsEnabled() && !covered && !storeOpen;
  const framing = `${street.view} ${width} ${height} ${street.art.top}`;
  const [shown, setShown] = useState({ framing, ready: false });
  if (shown.framing !== framing) setShown({ framing, ready: false });
  const ready = shown.ready && shown.framing === framing;
  const [failed, setFailed] = useState(false);
  const onReady = useCallback(() => setShown({ framing, ready: true }), [framing]);
  const onFail = useCallback(() => setFailed(true), []);
  const live = ready && !failed;
  useEffect(() => {
    if (!live) return;
    onLive?.(true);
    return () => onLive?.(false);
  }, [live, onLive]);
  if (failed) return null;
  return (
    <View
      // At full opacity Android would flatten this view and move the canvas to another parent,
      // which throws the canvas away the moment it is shown.
      collapsable={false}
      style={[StyleSheet.absoluteFill, { opacity: ready ? 1 : 0 }]}
      testID={`home-street-${ready ? "live" : "loading"}`}
    >
      <StreetBoundary onFail={onFail}>
        <Suspense fallback={null}>
          <StreetCanvas
            awake={awake}
            entering={entering}
            height={height}
            onFail={onFail}
            onReady={onReady}
            ready={ready}
            storeOpen={storeOpen}
            street={street}
            width={width}
          />
        </Suspense>
      </StreetBoundary>
    </View>
  );
}

class StreetBoundary extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("The 3D street failed, so the still stays.", error);
    this.props.onFail();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const styles = StyleSheet.create({
  passive: { overflow: "hidden", pointerEvents: "none" },
  art: { position: "absolute" },
  seam: { left: 0, right: 0, height: 10 },
});
