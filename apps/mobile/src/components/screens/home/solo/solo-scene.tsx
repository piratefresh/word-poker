import type { Tile as TileData } from "@wordpoker/contracts";
import { Image } from "expo-image";
import { lazy, Suspense } from "react";
import { StyleSheet, View } from "react-native";

import { Tile } from "@/components/game/word-tile";
import { SceneBoundary } from "@/components/screens/game/backdrop/scene-boundary";
import { useSceneAvailable } from "@/components/screens/game/backdrop/use-scene-available";
import { FeltMat } from "@/components/screens/game/backdrop/felt-mat";
import { TableBackdrop } from "@/components/screens/game/backdrop/table-backdrop";
import { WORD_PLACES } from "@/components/word-builder/rack-geometry";
import { RackPlaces } from "@/components/word-builder/strip";

import type { SoloCanvasProps } from "./solo-canvas";
import type { SoloLayout } from "./solo-layout";

// Only a visit to the live room needs the model, renderer and sound players.
const SoloCanvas = lazy(() => import("./solo-canvas"));

export function SoloScene({
  enabled,
  live,
  ...props
}: SoloCanvasProps & { enabled: boolean; live: boolean }) {
  const available = useSceneAvailable();
  const landed = live && props.phase === "landed";
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    >
      {!live && (
        <ClubStill
          seated={props.phase === "seated" || props.phase === "landed"}
          layout={props.layout}
          tile={props.tile}
        />
      )}
      {live && (landed || props.phase === "dealing") && (
        <FirstPlace layout={props.layout} tile={props.tile} landed={landed} />
      )}
      {enabled && available && !landed && (
        <View
          collapsable={false}
          testID={live ? "solo-live" : "solo-loading"}
          style={[StyleSheet.absoluteFill, { opacity: live ? 1 : 0 }]}
        >
          <SceneBoundary onFail={props.onFail}>
            <Suspense fallback={null}>
              <SoloCanvas {...props} />
            </Suspense>
          </SceneBoundary>
        </View>
      )}
    </View>
  );
}

/** Prepare the table under the flight. At rest the real tile owns the slot, even while
 * the native stack is detaching the WebGPU surface. No CPU or turn clock is running yet. */
function FirstPlace({ layout, tile, landed }: { layout: SoloLayout; tile: TileData; landed: boolean }) {
  const {
    slot: { x, y, span, step, rack, mat },
  } = layout;
  return (
    <View style={StyleSheet.absoluteFill}>
      <TableBackdrop />
      <FeltMat box={mat} />
      <View style={{ position: "absolute", left: x, top: y, width: span, height: rack.height }}>
        <RackPlaces count={WORD_PLACES} rack={rack} step={step} />
        {landed && (
          <Tile
            testID="solo-landing"
            tile={tile}
            side="front"
            size={rack.size}
            scale={rack.scale}
            ownership="private"
            shadow={false}
            animation="none"
            dimmed
          />
        )}
      </View>
    </View>
  );
}

// Screen-space crops from the club camera at a focal length of 1000.
const MENU = { source: require("@/assets/images/solo-club.webp"), width: 1320, height: 1250, x: 660, y: 495 };
const SEAT = { source: require("@/assets/images/solo-seat.webp"), width: 1520, height: 1000, x: 760, y: 350 };
const MENU_WIDE = {
  source: require("@/assets/images/solo-club-wide.webp"),
  width: 3120,
  height: 1150,
  x: 1850,
  y: 520,
};
const SEAT_WIDE = {
  source: require("@/assets/images/solo-seat-wide.webp"),
  width: 3120,
  height: 1350,
  x: 840,
  y: 385,
};

/** Local renders of the same two camera stops. The empty palm holds the real WordTile even offline. */
function ClubStill({ layout, seated, tile }: { layout: SoloLayout; seated: boolean; tile: TileData }) {
  const lens = seated ? layout.seatLens : layout.startLens;
  const x = seated ? layout.seatX : layout.startX;
  const y = seated ? layout.seatY : layout.startY;
  const scale = lens / 1000;
  const piece = {
    left: x + (seated ? 15.3 : 105) * scale - 22,
    top: y + (seated ? 297.74 : 107.32) * scale - 30,
    transform: [{ scale: (scale * (seated ? 76.51 : 35.97)) / 60 }],
  };
  return (
    <View style={StyleSheet.absoluteFill} testID="solo-still">
      {/* Decode both stops together so the palm and tile move in the same frame. */}
      <StillCamera
        shot={layout.wide ? MENU_WIDE : MENU}
        x={layout.startX}
        y={layout.startY}
        lens={layout.startLens}
        visible={!seated}
      />
      <StillCamera
        shot={layout.wide ? SEAT_WIDE : SEAT}
        x={layout.seatX}
        y={layout.seatY}
        lens={layout.seatLens}
        visible={seated}
      />
      <View style={[{ position: "absolute", width: 44, height: 60 }, piece]}>
        <Tile
          tile={tile}
          size="medium"
          side="front"
          ownership="private"
          shadow={false}
          animation="none"
          interactive={false}
        />
      </View>
    </View>
  );
}

function StillCamera({
  shot,
  x,
  y,
  lens,
  visible,
}: {
  shot: typeof MENU;
  x: number;
  y: number;
  lens: number;
  visible: boolean;
}) {
  const scale = lens / 1000;
  return (
    <Image
      contentFit="fill"
      source={shot.source}
      recyclingKey={String(shot.width) + "-" + shot.height}
      style={{
        position: "absolute",
        opacity: visible ? 1 : 0,
        width: shot.width * scale,
        height: shot.height * scale,
        left: x - shot.x * scale,
        top: y - shot.y * scale,
      }}
    />
  );
}
