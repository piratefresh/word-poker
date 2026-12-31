import type { LetterMultiplier, Tile as WireTile } from "@wordpoker/contracts";
import { LinearGradient } from "expo-linear-gradient";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";

import {
  border,
  colors,
  duration,
  easing as motionEasing,
  fonts,
  gradients,
  ledger,
  opacity,
  tileMaterial,
} from "@/constants/theme";
import { ShadowBox } from "@/components/ui/shadow-box";
import { useTileSetMaterial } from "@/lib/tile-sets/tile-set-paint";
import { webTestID } from "@/lib/ui/web-id";

/**
 * The tile this component draws: the wire shape (contracts' `Tile`, aliased here because
 * this module's own `Tile` is the renderer). A tile is one of two shapes — a single letter, or
 * a choice pair (A/E) — and the component reads the second face from the choice shape.
 */
export type TileData = WireTile;
export type TileSide = "front" | "back";
export type TileSize = "small" | "medium" | "large";
export type TileOwnership = "private" | "community" | "neutral";
export interface TileProps {
  tile: TileData;
  side: TileSide;
  size?: TileSize;
  /** Grows the size's metrics by a factor, for a window larger than the size was drawn for. */
  scale?: number;
  ownership?: TileOwnership;
  /** The cast shadow on the wood; the word builder's tiles draw none. */
  shadow?: boolean;
  selected?: boolean;
  /**
   * The letter a choice tile is playing (§10): the face it prints in place of its pair — that
   * letter, at a single letter's size, with that face's own value — and the points it
   * highlights. Absent while nothing is chosen, and on a single-letter tile, which prints its
   * one face either way.
   */
  chosenFace?: string;
  dimmed?: boolean;
  /** The face's paint: the ledger's rack tiles are gold. */
  fill?: "ivory" | "gold";
  disabled?: boolean;
  interactive?: boolean;
  animation?: "none" | "flip" | "deal";
  /**
   * The beat a dealing tile waits on before it leaves the deck, in milliseconds. A row
   * staggers by handing each position its own beat; 0 is the undealt deal, as it was.
   */
  dealDelayMs?: number;
  onPress?: () => void;
  onFlipComplete?: (side: TileSide) => void;
  /**
   * §44: a power handed the seat this tile. Its face wears a small ⚡, in the rack and at
   * showdown, which says a power made the tile and nothing about what it replaced.
   */
  powered?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

interface TileMetrics {
  width: number;
  /** The whole tile, slab included: the box a place lays out, so the slab adds no height. */
  height: number;
  /** The slab under the face — the tile's thickness, about 11% of its height. */
  slab: number;
  radius: number;
  borderWidth: number;
  letterSize: number;
  alternateSize: number;
  pointSize: number;
  badgeSize: number;
  /** The 2x / 3x pill's type. */
  multiplierSize: number;
  inset: number;
}
export const TILE_METRICS: Record<TileSize, TileMetrics> = {
  small: {
    width: 34,
    height: 46,
    slab: 5,
    radius: 5,
    borderWidth: 2,
    letterSize: 21,
    alternateSize: 15,
    pointSize: 8,
    badgeSize: 7,
    multiplierSize: 10,
    inset: 3,
  },
  medium: {
    width: 44,
    height: 60,
    slab: 7,
    radius: 7,
    borderWidth: 2.5,
    letterSize: 27,
    alternateSize: 19,
    pointSize: 9,
    badgeSize: 8,
    multiplierSize: 11,
    inset: 4,
  },
  large: {
    width: 58,
    height: 79,
    slab: 9,
    radius: 9,
    borderWidth: 3,
    letterSize: 34,
    alternateSize: 24,
    pointSize: 10,
    badgeSize: 10,
    multiplierSize: 13,
    inset: 5,
  },
};

/** A size's metrics grown by `factor`; a factor of 1 hands back the size's own object. */
export function scaleTileMetrics(size: TileSize, factor: number): TileMetrics {
  const base = TILE_METRICS[size];
  if (factor === 1) return base;
  const scaled = {} as TileMetrics;
  for (const key of Object.keys(base) as (keyof TileMetrics)[]) {
    scaled[key] = base[key] * factor;
  }
  return scaled;
}

/** The letter and its points: Lilita One's heavy round face, against the reference's lettering. */
const TILE_FONT = fonts.arcade;

const FLIP_EASING = Easing.bezier(...motionEasing.flip);
const DEAL_EASING = Easing.bezier(...motionEasing.deal);
const FLIP_PERSPECTIVE = 900;
export const MULTIPLIER_LABEL: Record<LetterMultiplier, string> = {
  "double-letter": "2×",
  "triple-letter": "3×",
};
export const MULTIPLIER_FILL: Record<LetterMultiplier, string> = {
  "double-letter": tileMaterial.multiplier.double,
  "triple-letter": tileMaterial.multiplier.triple,
};

/** §10's choice tiles wear an accent no single letter does: the pair is one tile, not two. */
const CHOICE_STRIP = ["#9a72e0", "#7a4fc0"] as const;
const CHOICE_UNCHOSEN = "#a89a78";

/**
 * The second face a choice tile prints — `E` for A/E — or null on a single-letter tile, which
 * has only the one face to show (§10).
 */
function secondFace(tile: TileData): string | null {
  return "alternativeLetter" in tile ? tile.alternativeLetter : null;
}

/**
 * The one face a choice tile shows while the word plays it (§10): `A` for an A/E played as A,
 * the other letter left to the chips under the rack. Null when no face is named — both letters
 * keep printing — and on a single-letter tile, which has only the one.
 */
/** A blank (§44) plays any letter the seat names; until it names one it prints its "?". */
function playedFace(tile: TileData, chosenFace: string | undefined): string | null {
  if ("blank" in tile) return chosenFace !== undefined && /^[A-Z]$/.test(chosenFace) ? chosenFace : null;
  const second = secondFace(tile);
  if (second === null || chosenFace === undefined) return null;
  return chosenFace === tile.letter || chosenFace === second ? chosenFace : null;
}

/** What one face of the tile is worth: the picked face's own value where the pair disagrees (§10). */
function faceValue(tile: TileData, face: string): number {
  return "alternativeLetter" in tile && face === tile.alternativeLetter
    ? tile.alternativePoints
    : tile.points;
}

/**
 * What the face shows as the tile's value: the one value of a single letter, and a choice
 * tile's separate values only when its faces disagree — A/E showing `1`, a Q/K showing `10/5`.
 */
export function facePoints(tile: TileData): readonly number[] {
  if ("alternativeLetter" in tile && tile.alternativePoints !== tile.points) {
    return [tile.points, tile.alternativePoints];
  }
  return [tile.points];
}

/** §39: a tile read aloud gives both faces of a choice tile, its points, and its multiplier. */
export function getTileAccessibilityLabel(tile: TileData): string {
  const second = secondFace(tile);
  const letters = second === null ? tile.letter : `${tile.letter} or ${second}`;
  const values = facePoints(tile);
  const points = values.length === 1 && values[0] === 1 ? "1 point" : `${values.join(" or ")} points`;
  return `${letters}, ${points}${tile.multiplier ? `, ${tile.multiplier.replace("-", " ")}` : ""}`;
}

/** The ⚡ a powered tile wears: a gold bolt with a dark rim, legible on the tile's cream face. */
function Bolt({ size }: { size: number }) {
  return (
    <Svg height={size} viewBox="0 0 12 12" width={size}>
      <Path
        d="M7.2 0.6 2 6.9h3.3L4.4 11.4 10 4.8H6.6z"
        fill={colors.gold}
        stroke="#5a3508"
        strokeLinejoin="round"
        strokeWidth={0.9}
      />
    </Svg>
  );
}

/** Canonical tile: consumers own position; this component owns faces and local feedback. */
export function Tile({
  tile,
  side,
  size = "medium",
  scale = 1,
  ownership = "neutral",
  shadow = true,
  selected = false,
  chosenFace,
  dimmed = false,
  fill = "ivory",
  disabled = false,
  interactive = false,
  animation = "flip",
  dealDelayMs = 0,
  powered = false,
  onPress,
  onFlipComplete,
  accessibilityLabel,
  style,
  testID,
}: TileProps) {
  const metrics = scaleTileMetrics(size, scale);
  const second = secondFace(tile);
  const played = playedFace(tile, chosenFace);
  // A choice tile prints "?" until a face is picked (§10); a blank keeps its own "?".
  const unchosen = second !== null && played === null;
  /** A seat's own letters: the dark, gold-ringed face. The ledger's gold fill keeps its own paint. */
  const mine = ownership === "private" && fill === "ivory";
  /** Every other ivory tile wears the player's tile set (STO-1045); the default set is plain ivory. */
  const set = useTileSetMaterial();
  const painted = !mine && fill === "ivory";
  const ink = mine ? tileMaterial.private.ink : painted ? set.ink : tileMaterial.ink;
  const reduceMotion = useReducedMotion();
  const target = side === "front" ? 1 : 0;
  const rotation = useSharedValue(target);
  const dealProgress = useSharedValue(
    animation === "deal" && side === "front" && !reduceMotion ? 0 : 1,
  );
  const pressScale = useSharedValue(1);
  const selectedProgress = useSharedValue(selected ? 1 : 0);
  const previousSide = useRef(side);
  const initialDealPending = useRef(
    animation === "deal" && side === "front" && !reduceMotion,
  );
  const latestSide = useRef(side);
  const activeTransitionSide = useRef<TileSide | null>(null);
  const transitionId = useRef(0);
  const mounted = useRef(true);
  const onFlipCompleteRef = useRef(onFlipComplete);
  const [publishedSide, setPublishedSide] = useState<TileSide>(side);
  const [revealing, setRevealing] = useState(false);

  const finishFlip = useCallback(
    (id: number, completedSide: TileSide) => {
      if (
        !mounted.current ||
        transitionId.current !== id ||
        latestSide.current !== completedSide
      )
        return;
      activeTransitionSide.current = null;
      setPublishedSide(completedSide);
      setRevealing(false);
      onFlipCompleteRef.current?.(completedSide);
    },
    [],
  );

  useLayoutEffect(() => {
    latestSide.current = side;
    onFlipCompleteRef.current = onFlipComplete;
  }, [onFlipComplete, side]);

  useEffect(() => {
    // React Strict Mode runs this setup/cleanup pair twice in development.
    mounted.current = true;
    return () => {
      mounted.current = false;
      transitionId.current += 1;
      cancelAnimation(rotation);
      cancelAnimation(dealProgress);
      cancelAnimation(pressScale);
      cancelAnimation(selectedProgress);
    };
  }, [dealProgress, pressScale, rotation, selectedProgress]);

  useEffect(() => {
    selectedProgress.set(
      withTiming(selected ? 1 : 0, {
        duration: duration.fast,
        easing: FLIP_EASING,
      }),
    );
  }, [selected, selectedProgress]);

  useEffect(() => {
    const immediate = animation === "none" || reduceMotion;
    const runDeal = (id: number) => {
      cancelAnimation(dealProgress);
      cancelAnimation(rotation);
      rotation.set(1);
      dealProgress.set(0);
      setRevealing(true);
      // The delay is the row's stagger and nothing else: the sequence is the deal it has
      // always been, and its completion still runs on the same clock, so a tile that waits
      // its beat stays busy until it has actually landed.
      dealProgress.set(
        withDelay(
          dealDelayMs,
          withSequence(
            withTiming(0.58, {
              duration: Math.round(duration.deal * 0.58),
              easing: DEAL_EASING,
            }),
            withTiming(
              1,
              {
                duration: Math.round(duration.deal * 0.42),
                easing: DEAL_EASING,
              },
              (finished) => {
                "worklet";
                if (finished) scheduleOnRN(finishFlip, id, side);
              },
            ),
          ),
        ),
      );
    };

    if (previousSide.current === side) {
      if (initialDealPending.current) {
        initialDealPending.current = false;
        const id = ++transitionId.current;
        activeTransitionSide.current = side;
        runDeal(id);
        return;
      }
      if (!immediate || activeTransitionSide.current !== side) return;
      const id = ++transitionId.current;
      cancelAnimation(rotation);
      rotation.set(target);
      finishFlip(id, side);
      return;
    }
    previousSide.current = side;
    const id = ++transitionId.current;
    activeTransitionSide.current = side;
    cancelAnimation(rotation);
    setRevealing(true);
    if (immediate) {
      cancelAnimation(dealProgress);
      dealProgress.set(1);
      rotation.set(target);
      finishFlip(id, side);
      return;
    }
    if (animation === "deal") {
      if (side === "front") {
        runDeal(id);
      } else {
        cancelAnimation(dealProgress);
        dealProgress.set(1);
        rotation.set(0);
        finishFlip(id, side);
      }
      return;
    }
    rotation.set(
      withTiming(
        target,
        { duration: duration.flip, easing: FLIP_EASING },
        (finished) => {
          "worklet";
          if (finished) scheduleOnRN(finishFlip, id, side);
        },
      ),
    );
  }, [
    animation,
    dealDelayMs,
    dealProgress,
    finishFlip,
    reduceMotion,
    rotation,
    side,
    target,
  ]);

  const shellMotion = useAnimatedStyle(() => {
    // A lifted tile rises but keeps its size: iOS scales a text layer's drawn pixels, so even a 4%
    // grow softened the letter's edges, plainly on dark sets such as Midnight.
    const selectedOffset = interpolate(
      selectedProgress.get(),
      [0, 1],
      [0, -4],
    );

    if (animation === "deal") {
      const progress = dealProgress.get();
      return {
        opacity: interpolate(progress, [0, 0.58, 1], [0, 1, 1]),
        transform: [
          {
            translateY:
              selectedOffset +
              interpolate(progress, [0, 0.58, 1], [-52, 4, 0]),
          },
          {
            rotateX: `${interpolate(progress, [0, 0.58, 1], [76, -10, 0])}deg`,
          },
          {
            scale:
              pressScale.get() *
              interpolate(progress, [0, 0.58, 1], [0.92, 1.04, 1]),
          },
        ],
      };
    }

    const flipProgress = rotation.get();
    const flipLift = Math.round(metrics.height * 0.08);

    return {
      transform: [
        {
          translateY:
            selectedOffset +
            interpolate(flipProgress, [0, 0.5, 1], [0, -flipLift, 0]),
        },
        {
          scale:
            pressScale.get() *
            interpolate(flipProgress, [0, 0.5, 1], [1, 1.055, 1]),
        },
      ],
    };
  });
  // The slab is the tile's body, so it turns with the face: ivory under the front, crimson under
  // the back. It flips colour as the tile goes edge-on, which is when neither face can be seen.
  const frontSlab = mine ? tileMaterial.private.slab : painted ? set.slab : tileMaterial.slab;
  const slabMotion = useAnimatedStyle(() => {
    const front = rotation.get() > 0.5;
    return {
      backgroundColor: front ? frontSlab : tileMaterial.back.slab,
      borderColor: front ? tileMaterial.edge : tileMaterial.back.edge,
    };
  });
  const dealGlintMotion = useAnimatedStyle(() => ({
    opacity:
      animation === "deal"
        ? interpolate(
            dealProgress.get(),
            [0, 0.3, 0.58, 0.78, 1],
            [0, 0, 0.32, 0.12, 0],
          )
        : 0,
  }));
  // Leave the visible face and its bonus in the native pixel grid between flips.
  const frontMotion = useAnimatedStyle(() => {
    const turn = rotation.get();
    if (turn === 1) return { transform: [] };
    return {
      transform: [{ perspective: FLIP_PERSPECTIVE }, { rotateY: `${180 + 180 * turn}deg` }],
    };
  });
  const backMotion = useAnimatedStyle(() => {
    const turn = rotation.get();
    if (turn === 0) return { transform: [] };
    return {
      transform: [{ perspective: FLIP_PERSPECTIVE }, { rotateY: `${180 * turn}deg` }],
    };
  });
  const spokenLabel =
    side === "front" && publishedSide === side && !revealing
      ? (accessibilityLabel ?? getTileAccessibilityLabel(tile))
      : "Hidden letter tile";
  // A pill tilted over the tile's top-left corner, hanging past its edge.
  const multiplierBadge = tile.multiplier ? (
    <View
      pointerEvents="none"
      style={[
        styles.multiplierBadge,
        {
          backgroundColor: MULTIPLIER_FILL[tile.multiplier],
          left: -metrics.inset - 2,
          top: -metrics.inset - 2,
        },
      ]}
    >
      <Text
        maxFontSizeMultiplier={1.2}
        style={[
          styles.multiplier,
          { fontSize: metrics.multiplierSize, lineHeight: Math.round(metrics.multiplierSize * 1.15) },
        ]}
      >
        {MULTIPLIER_LABEL[tile.multiplier]}
      </Text>
    </View>
  ) : null;
  const setPressed = (pressed: boolean) => {
    pressScale.set(
      withTiming(pressed ? 0.95 : 1, {
        duration: duration.instant,
        easing: FLIP_EASING,
      }),
    );
  };

  return (
    <Pressable
      accessibilityLabel={spokenLabel}
      accessibilityRole={interactive ? "button" : "image"}
      accessibilityState={{
        busy: revealing,
        disabled: disabled || undefined,
        selected: selected || undefined,
      }}
      disabled={!interactive || disabled}
      onPress={interactive && !disabled ? onPress : undefined}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[
        styles.outer,
        { height: metrics.height, width: metrics.width },
        dimmed && styles.dimmed,
        disabled && styles.disabled,
        style,
      ]}
      // A tile a flow names carries its test id as the page's own id (webTestID): the strip's
      // tiles are the ones a word is built from, and the felt's copies pass no test id at all.
      id={webTestID(testID)}
      testID={testID}
    >
      <Animated.View
        style={[
          styles.shell,
          { height: metrics.height, width: metrics.width },
          shellMotion,
        ]}
      >
        {/* The tile's cast shadow on the wood, scaled with its thickness like the slab. */}
        {shadow ? (
          <ShadowBox
            radius={metrics.radius}
            // A tight contact shadow at the foot, and a short soft one: the tile sits on the wood.
            shadows={[
              { dy: metrics.slab * 0.3, blur: metrics.slab * 0.8, color: "rgba(30,14,0,0.7)" },
              { dy: metrics.slab * 0.8, blur: metrics.slab * 2, color: "rgba(30,14,0,0.35)" },
            ]}
          />
        ) : null}
        {/* The slab: the tile's thickness, one static view under the face. It is the whole tile's
            size with rounded corners, so the face covers all of it but the foot. */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.slab,
            {
              borderRadius: metrics.radius,
            },
            slabMotion,
          ]}
        />
        {/* Only a seat's own letters wear the gold ring; a lifted tile lights it on any tile. */}
        <View
          style={[
            styles.frame,
            {
              borderColor: selected ? colors.goldHi : tileMaterial.private.ring,
              borderRadius: metrics.radius,
              borderWidth: selected || mine ? metrics.borderWidth : 0,
              height: metrics.height - metrics.slab,
            },
            selected && styles.selectedShell,
          ]}
        >
        <Animated.View
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.face,
            { borderRadius: metrics.radius - 1 },
            frontMotion,
          ]}
        >
          <LinearGradient
            {...gradients.tile}
            colors={
              fill === "gold"
                ? ledger.goldButton
                : mine
                  ? tileMaterial.private.gradient
                  : set.gradient
            }
            style={styles.faceFill}
          >
            {second === null ? null : (
              // §10: a choice tile is a MULTI tile. It wears a purple strip no single letter
              // does, over the tile's own ownership border.
              <LinearGradient
                colors={CHOICE_STRIP}
                pointerEvents="none"
                style={[styles.choiceAccent, { height: Math.round(metrics.height * 0.26) }]}
                testID="tile-choice-accent"
              >
                <Text
                  maxFontSizeMultiplier={1.2}
                  style={[styles.choiceLabel, { fontSize: metrics.badgeSize + 1 }]}
                >
                  MULTI
                </Text>
              </LinearGradient>
            )}
            {powered ? (
              // A swapped tile is always plain (§44), so the ⚡ takes the corner a multiplier
              // badge would otherwise hold.
              <View
                pointerEvents="none"
                style={[styles.poweredBadge, { left: metrics.inset, top: metrics.inset }]}
                testID={testID === undefined ? undefined : `${testID}-powered`}
              >
                <Bolt size={metrics.badgeSize + 3} />
              </View>
            ) : null}
            {/* A bolt in the corner would sit on a wide letter's arm, so the letter steps down. */}
            <View
              style={[
                styles.letters,
                powered && {
                  marginTop: Math.round(metrics.badgeSize * 0.5),
                },
              ]}
            >
              <Text
                maxFontSizeMultiplier={1.2}
                style={[
                  styles.letter,
                  { color: unchosen ? CHOICE_UNCHOSEN : ink, fontSize: metrics.letterSize },
                ]}
              >
                {unchosen ? "?" : (played ?? tile.letter)}
              </Text>
            </View>
            <Text
              maxFontSizeMultiplier={1.2}
              style={[
                styles.points,
                { color: ink },
                {
                  bottom: metrics.inset - 1,
                  fontSize: metrics.pointSize,
                  right: metrics.inset,
                },
              ]}
            >
              {played !== null ? (
                // The played face prints its own value alone: the other face is not scored (§10).
                <Text style={{ color: ink }}>
                  {faceValue(tile, played)}
                </Text>
              ) : facePoints(tile).join("/")}
            </Text>
          </LinearGradient>
        </Animated.View>
        {/* WebKit can paint the rotated back over a fixed letter in Store previews. */}
        {animation !== "none" || side === "back" ? (
          <Animated.View
            importantForAccessibility="no-hide-descendants"
            style={[
              styles.face,
              { borderRadius: metrics.radius - 1 },
              backMotion,
            ]}
          >
            {/* Crimson, with a lighter line set just inside the edge and a lighter diamond in the
                middle: the back is all views, with no monogram to read. */}
            <LinearGradient
              colors={tileMaterial.back.gradient}
              end={{ x: 0.85, y: 1 }}
              start={{ x: 0.1, y: 0 }}
              style={styles.backFill}
            >
              <View
                style={[
                  styles.backInset,
                  { borderRadius: Math.max(2, metrics.radius - 3) },
                ]}
              >
                <View style={styles.backDiamond} />
              </View>
            </LinearGradient>
          </Animated.View>
        ) : null}
        {animation === "deal" ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.dealGlint,
              { borderRadius: metrics.radius - 1 },
              dealGlintMotion,
            ]}
          />
        ) : null}
        </View>
        {multiplierBadge !== null ? (
          <Animated.View
            aria-hidden
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.outsideBadgeFace, frontMotion]}
          >
            {multiplierBadge}
          </Animated.View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outer: { overflow: "visible" },
  shell: { overflow: "visible" },
  outsideBadgeFace: { backfaceVisibility: "hidden" },
  // The dark rim shows only where the face does not cover the slab: its foot and corners.
  slab: { ...StyleSheet.absoluteFill, borderWidth: border.hairline },
  /** The face's frame: the ownership border, sitting above the slab it leaves the foot of. */
  frame: { width: "100%" },
  face: {
    backfaceVisibility: "hidden",
    bottom: 0,
    left: 0,
    overflow: "hidden",
    position: "absolute",
    right: 0,
    top: 0,
  },
  faceFill: { alignItems: "center", flex: 1, justifyContent: "center" },
  choiceLabel: {
    color: "#ffffff",
    // ponytail: SemiBold stands in for Rubik 700, which the app does not load.
    fontFamily: fonts.rubikSemiBold,
    letterSpacing: 1.4,
  },
  choiceAccent: {
    alignItems: "center",
    justifyContent: "center",
    left: 0,
    overflow: "hidden",
    position: "absolute",
    right: 0,
    top: 0,
  },
  letters: {
    alignItems: "baseline",
    flexDirection: "row",
    justifyContent: "center",
  },
  letter: {
    color: tileMaterial.ink,
    fontFamily: fonts.arcade,
  },
  slash: {
    fontFamily: TILE_FONT,
    marginHorizontal: 1,
    opacity: 0.5,
  },
  points: {
    color: tileMaterial.ink,
    fontFamily: fonts.rubikSemiBold,
    position: "absolute",
  },
  poweredBadge: { position: "absolute" },
  multiplierBadge: {
    alignItems: "center",
    borderColor: tileMaterial.multiplier.ink,
    borderRadius: 999,
    borderWidth: 2,
    boxShadow: [{ offsetX: 0, offsetY: 2, blurRadius: 2, color: "rgba(0,0,0,0.35)" }],
    paddingHorizontal: 5,
    position: "absolute",
    transform: [{ rotate: "-8deg" }],
  },
  multiplier: {
    color: tileMaterial.multiplier.ink,
    fontFamily: fonts.arcade,
  },
  backFill: { flex: 1, padding: 3 },
  backInset: {
    alignItems: "center",
    borderColor: tileMaterial.back.inset,
    borderWidth: border.hairline,
    flex: 1,
    justifyContent: "center",
  },
  backDiamond: {
    aspectRatio: 1,
    backgroundColor: tileMaterial.back.diamond,
    transform: [{ rotate: "45deg" }],
    width: "46%",
  },
  selectedShell: {
    shadowColor: colors.goldHi,
    shadowOpacity: 0.3,
    shadowRadius: 3,
  },
  dealGlint: {
    backgroundColor: "#ffffff",
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  dimmed: { opacity: opacity.muted },
  disabled: { opacity: opacity.disabled },
});
