import { Image } from "expo-image";
import {
  lazy, type ReactNode, Suspense, useCallback, useEffect, useState,
} from "react";
import { StyleSheet, View } from "react-native";

import { useReduceMotion } from "@/components/hud/use-reduce-motion";
import { SHOW_REGULAR_JUG, type TableSkin, useTablePreference } from "@/features/table/table-preferences";
import { useLoopsEnabled } from "@/motion";

import type { PinballControls } from "./pinball-canvas";
import { SceneBoundary } from "./scene-boundary";
import { useSceneAvailable } from "./use-scene-available";
import type { GameScreenState } from "../game-types";

const TableCanvas = lazy(() => import("./table-canvas"));

const POSTERS = {
  portrait: {
    rest: require("@/assets/images/ui/pinball-portrait.webp"),
    raise: require("@/assets/images/ui/pinball-portrait-raise.webp"),
    clear: require("@/assets/images/ui/pinball-portrait-clear.webp"),
    lit: require("@/assets/images/ui/pinball-portrait-lit.webp"),
  },
  landscape: {
    rest: require("@/assets/images/ui/pinball-landscape.webp"),
    raise: require("@/assets/images/ui/pinball-landscape-raise.webp"),
    clear: require("@/assets/images/ui/pinball-landscape-clear.webp"),
    lit: require("@/assets/images/ui/pinball-landscape-lit.webp"),
  },
};

export interface TableAppearance {
  skin?: TableSkin;
  sittingOut: boolean;
  reconnecting?: boolean;
  reconnects?: number;
  won: boolean;
  /** After Continue, only a ready table can show through the scoreboard. */
  renderResults?: (skin: TableSkin | undefined) => ReactNode;
}

interface TableSceneProps extends TableAppearance {
  raiseOpen?: boolean;
  pinball?: PinballControls;
  width: number;
  height: number;
  game: Pick<GameScreenState, "phase" | "handId" | "wordSubmission">;
  fallback: ReactNode;
  winOverlay?: ReactNode;
}

/** Keep Regular's camera in place during loading or GPU loss. Explicit 2D mode keeps its own mat. */
export function TableScene({
  game, width, height, pinball, skin = "regular", raiseOpen = false, sittingOut, reconnecting,
  reconnects = 0, won, fallback, winOverlay, renderResults,
}: TableSceneProps) {
  const [enabled] = useTablePreference("table-3d");
  const [sound] = useTablePreference("jug-sounds");
  const available = useSceneAvailable();
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const onReady = useCallback(() => setStatus("ready"), []);
  const onFail = useCallback(() => setStatus("failed"), []);
  const awake = useLoopsEnabled();
  const reduced = useReduceMotion();
  const live = enabled && status === "ready";
  // The hearth can burn independently. Only a visible win animation can hold results.
  // Pinball lights up underneath its score display. Continue is available immediately.
  const cabinet = skin === "pinball-orbit";
  const posters = POSTERS[width > height ? "landscape" : "portrait"];
  const canToast = !cabinet && (skin !== "regular" || SHOW_REGULAR_JUG);
  // The fish swim through Results. The other tables hold their settled pose.
  const moving = renderResults ? skin === "lily-pad-lounge" : cabinet || canToast || game.phase !== "payout";
  const animate = live && awake && !reduced && !reconnecting && moving;
  const stage = game.wordSubmission ? "final" : game.phase;
  // A restored hand starts at its live pose, even if the socket skipped a whole street.
  const playbackId = `${game.handId}:${reconnects}`;

  // Only a hand we watched being played can hold the winner's modal. A restored payout,
  // a lost context or a player who has already seen this toast goes straight to Continue.
  const [armed, setArmed] = useState<string | null>(null);
  const onToastEnd = useCallback(() => setArmed(null), []);
  if ((!animate || !canToast) && armed !== null) setArmed(null);
  if (canToast && animate && stage !== "payout" && stage !== "preflop" && armed !== playbackId) {
    setArmed(playbackId);
  }
  const toast = !renderResults && animate && won && stage === "payout" && armed === playbackId;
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
        {available && enabled && status !== "failed" ? (
          <SceneBoundary onFail={onFail}>
            <Suspense fallback={null}>
              <TableCanvas
                animate={animate}
                handId={playbackId}
                height={height}
                onFail={onFail}
                onReady={onReady}
                onToastEnd={onToastEnd}
                pinball={pinball}
                raiseOpen={raiseOpen}
                results={!!renderResults}
                reduced={reduced}
                sittingOut={sittingOut}
                skin={skin}
                sound={skin === "regular" && SHOW_REGULAR_JUG && sound}
                stage={stage}
                toast={cabinet ? won : toast || (canToast && reduced && won && stage === "payout")}
                width={width}
              />
            </Suspense>
          </SceneBoundary>
        ) : null}
        {!live && !renderResults && (enabled && cabinet ? (
          <Image
            contentFit="fill"
            source={won ? posters.lit : posters[pinball?.wager ?? "rest"]}
            style={StyleSheet.absoluteFill}
            testID="pinball-poster"
          />
        ) : enabled && skin === "regular" ? (
          <Image
            contentFit="fill"
            source={width > height
              ? require("@/assets/images/table-skins/regular-table.webp")
              : require("@/assets/images/table-skins/regular-table-portrait.webp")}
            style={StyleSheet.absoluteFill}
            testID="regular-table-still"
          />
        ) : (
          <View style={StyleSheet.absoluteFill}>{fallback}</View>
        ))}
      </View>
      {renderResults ? renderResults(live ? skin : undefined) : toast ? null : winOverlay}
    </>
  );
}

const styles = StyleSheet.create({
  passive: { overflow: "hidden", pointerEvents: "none" },
});
