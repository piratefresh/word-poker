import {
  Component, lazy, type ReactNode, Suspense, useCallback, useEffect, useState, useSyncExternalStore,
} from "react";
import { StyleSheet, View } from "react-native";

import { useReduceMotion } from "@/components/hud/use-reduce-motion";
import { type TableSkin, useTablePreference } from "@/features/table/table-preferences";
import { useLoopsEnabled } from "@/motion";

import type { GameScreenState } from "../game-types";

const TableCanvas = lazy(() => import("./table-canvas"));
const subscribeNever = () => () => {};

export interface TableAppearance {
  skin?: TableSkin;
  sittingOut: boolean;
  reconnecting?: boolean;
  reconnects?: number;
  won: boolean;
}

interface TableSceneProps extends TableAppearance {
  raiseOpen?: boolean;
  width: number;
  height: number;
  game: Pick<GameScreenState, "phase" | "handId" | "wordSubmission">;
  fallback: ReactNode;
  winOverlay?: ReactNode;
}

/** Decoration never takes a touch. The existing room and mat cover startup and any GPU failure. */
export function TableScene({
  game, width, height, skin = "regular", raiseOpen = false, sittingOut, reconnecting,
  reconnects = 0, won, fallback, winOverlay,
}: TableSceneProps) {
  const [enabled] = useTablePreference("table-3d");
  const [sound] = useTablePreference("jug-sounds");
  const client = useSyncExternalStore(subscribeNever, () => true, () => false);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const onReady = useCallback(() => setStatus("ready"), []);
  const onFail = useCallback(() => setStatus("failed"), []);
  const awake = useLoopsEnabled();
  const reduced = useReduceMotion();
  const live = enabled && status === "ready";
  const animate = live && awake && !reduced && !reconnecting;
  const stage = game.wordSubmission ? "final" : game.phase;
  // A restored hand starts at its live pose, even if the socket skipped a whole street.
  const playbackId = `${game.handId}:${reconnects}`;

  // Only a hand we watched being played can hold the winner's modal. A restored payout,
  // a lost context or a player who has already seen this toast goes straight to Continue.
  const [armed, setArmed] = useState<string | null>(null);
  const onToastEnd = useCallback(() => setArmed(null), []);
  if (!animate && armed !== null) setArmed(null);
  if (animate && stage !== "payout" && stage !== "preflop" && armed !== playbackId) {
    setArmed(playbackId);
  }
  const toast = animate && won && stage === "payout" && armed === playbackId;
  useEffect(() => {
    if (!toast) return;
    // A stalled graphics driver cannot keep the player out of results, even after a quick submit.
    const timeout = setTimeout(onToastEnd, 3800);
    return () => clearTimeout(timeout);
  }, [toast, onToastEnd]);

  return (
    <>
      <View
        accessibilityElementsHidden
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        style={[StyleSheet.absoluteFill, styles.passive]}
        testID={`table-scene-${enabled ? status : "flat"}`}
      >
        {client && enabled && status !== "failed" ? (
          <SceneBoundary onFail={onFail}>
            <Suspense fallback={null}>
              <TableCanvas
                animate={animate}
                handId={playbackId}
                height={height}
                onFail={onFail}
                onReady={onReady}
                onToastEnd={onToastEnd}
                raiseOpen={raiseOpen}
                sittingOut={sittingOut}
                skin={skin}
                sound={skin === "regular" && sound}
                stage={stage}
                toast={toast || (reduced && won && stage === "payout")}
                width={width}
              />
            </Suspense>
          </SceneBoundary>
        ) : null}
        {!live ? <View style={StyleSheet.absoluteFill}>{fallback}</View> : null}
      </View>
      {toast ? null : winOverlay}
    </>
  );
}

class SceneBoundary extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn("Using the 2D table because the 3D scene failed.", error);
    this.props.onFail();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const styles = StyleSheet.create({
  passive: { overflow: "hidden", pointerEvents: "none" },
});
