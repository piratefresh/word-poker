import { LinearGradient } from "expo-linear-gradient";
import { type ReactNode, useEffect, useState } from "react";
import { AccessibilityInfo, Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

import { POWER_UPS, type PowerUpFamily, type PowerUpId, type Tile as TileData } from "@wordpoker/contracts";

import { useCompactControls, useScreenScale } from "@/components/screens/game/screen-scale";
import { GameButton } from "@/components/ui/game-button";
import { styles as wordBuilderStyles } from "@/components/word-builder/styles";
import { colors, fonts, glow, ledger, palette, radius, spacing } from "@/constants/theme";
import type { PowerView } from "@/features/table/power-view";
import { webTestID } from "@/lib/ui/web-id";

import { POWER_CARD_ASPECT, PowerCard, PowerCardMini, powerCardLabel } from "./power-card";
import type { PowerOpponent, PowerTargeting } from "./use-power-targeting";

/**
 * The power the hero holds this hand, just left of their seat on the felt: the card the Power
 * Draw kept, drawn small.
 *
 * Lit while the table would take the power — the hero's own betting turn, or §19's window before
 * it confirms — and dimmed otherwise; once spent it wears USED until the next deal. A tap starts
 * choosing a tile, and a second tap while choosing is the cancel. While the table would not take
 * it, a tap says when it works instead (`whenItWorks`).
 */
export function PowerHeldChip({
  held,
  active,
  onPress,
}: {
  held: PowerView["held"];
  /** True while the hero is choosing a tile or confirming one: the chip stands raised. */
  active: boolean;
  onPress: () => void;
}) {
  const scale = useScreenScale();
  const compact = useCompactControls();
  const [showHint, setShowHint] = useState(false);
  const explains = held !== null && !held.used && !held.usable;
  if (!explains && showHint) setShowHint(false);
  if (held === null) return null;

  // As tall as the buttons beside it, and a card's shape at that height.
  const height = compact ? 60 : 66 * scale;
  const width = Math.round(height / POWER_CARD_ASPECT);
  const state = held.used ? "used" : held.usable ? "ready" : "waiting";
  const hint = whenItWorks(held.id);
  const automatic = POWER_UPS[held.id].family === "review";

  return (
    <View>
      {showHint ? (
        <Pressable
          accessibilityLabel={`${hint} Tap to dismiss.`}
          accessibilityRole="button"
          onPress={() => setShowHint(false)}
          style={styles.unavailableHint}
          testID="power-unavailable-hint"
        >
          <Text style={styles.hint}>{hint}</Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityHint={
          explains ? "Explains when it works" : state === "ready"
            ? (active ? "Cancels using it" : held.id === "spotlight" || held.id === "tile_lock" ? "Choose a table tile" : "Choose one of your tiles") : undefined
        }
        accessibilityLabel={`${powerCardLabel(held.id)}${held.used ? " Used." : explains && !automatic ? " Unavailable." : ""}`}
        accessibilityRole="button"
        accessibilityState={{ disabled: held.used, expanded: explains ? showHint : active }}
        disabled={held.used}
        id={webTestID("power-held")}
        onPress={explains ? () => {
          setShowHint(!showHint);
          if (!showHint) AccessibilityInfo.announceForAccessibility(hint);
        } : onPress}
        style={[
          styles.chip,
          { height, width },
          state === "ready" && styles.chipReady,
          state !== "ready" && styles.chipIdle,
          active && styles.chipActive,
        ]}
        testID="power-held"
      >
        <PowerCardMini id={held.id} width={width} />
        {held.used ? (
          <View pointerEvents="none" style={styles.usedBand}>
            <Text style={styles.usedText}>USED</Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

/** What a tap on a held power says while the table would not take it: when it works, by family. */
function whenItWorks(id: PowerUpId): string {
  const { family, title } = POWER_UPS[id];
  switch (family) {
    case "review":
      return `${title} works by itself. After the hand, it shows the 3 best words you could have played.`;
    case "spotlight":
      return `Use ${title} on your betting turn during the flop or turn.`;
    case "tileLock":
      return `Use ${title} after the flop: on your betting turn, or in the final stage before you submit your word.`;
    default:
      return `Use ${title} on your betting turn, or in the final stage before you submit your word.`;
  }
}

/** The confirm sheet's power card: wide enough that its rule reads at a glance. */
const CONFIRM_CARD_WIDTH = 150;

/**
 * The felt's side of using a power: while the hero chooses, the felt stays clear and a felt-green
 * bar above the rack says what to do; once a tile is chosen, a felt-green sheet asks to confirm the
 * swap in the catalog's words — "Discard A for a random letter?" — with a caption spelling out the
 * trade. Tapping the dimmed felt, CANCEL, or the bar's ✕ backs out.
 *
 * Drawn in `GameScreen`'s `overFelt`, so the rack below stays in reach: the tiles are what the
 * hero is choosing from.
 */
export function PowerUsePrompt({
  power,
  targeting,
  onCancel,
  onConfirm,
  opponents = [],
  onAim,
}: {
  power: PowerUpId | null;
  targeting: PowerTargeting;
  onCancel: () => void;
  onConfirm: () => void;
  /** The seats a hostile power may name (§46); with more than one the confirm lets the hero choose. */
  opponents?: readonly PowerOpponent[];
  onAim?: (targetId: string) => void;
}) {
  const family = power === null ? null : POWER_UPS[power].family;
  const aimsAtTable = family === "spotlight" || family === "tileLock";
  const confirming = targeting.stage === "confirming" ? targeting : null;
  const target = opponents.find((opponent) => opponent.id === confirming?.targetId)?.name ?? "them";
  const question = power !== null && confirming !== null ? promptQuestion(power, confirming.tile, target) : null;
  const caption = power !== null && confirming !== null ? tradeCaption(power, confirming.tile, target) : null;
  const stage = power === null ? "idle" : targeting.stage;
  // A swap hands back a plain tile, so a 2x/3x tile loses its bonus (§44). Pickpocket's tile
  // travels with its bonus, and Multiplier refuses a tile that has one.
  const bonusLost = (family === "swapTile" || family === "blankTile") && confirming?.tile.multiplier !== undefined;
  const picker = power !== null && POWER_UPS[power].hostile && opponents.length > 1 && onAim !== undefined;

  // Each stage says itself once: the rack is waiting, or the felt is asking.
  useEffect(() => {
    if (stage === "picking") AccessibilityInfo.announceForAccessibility(aimsAtTable ? "Choose a table tile" : family === "multiplier" ? "Choose one of your tiles" : "Choose one of your tiles to swap");
  }, [stage, aimsAtTable, family]);
  useEffect(() => {
    if (question !== null) AccessibilityInfo.announceForAccessibility(question);
  }, [question]);

  if (power === null || stage === "idle") return null;

  return (
    <Animated.View
      entering={FadeIn.duration(160)}
      exiting={FadeOut.duration(140)}
      // Choosing, the layer only dims: the tap that names a tile reaches the table under it.
      pointerEvents={stage === "picking" ? "box-none" : "auto"}
      style={styles.layer}
    >
      <Pressable
        accessibilityLabel="Cancel using your power"
        accessibilityRole="button"
        onPress={onCancel}
        // Picking, the felt must still take the tap that names the tile; CANCEL backs out.
        pointerEvents={stage === "picking" ? "none" : "auto"}
        style={[styles.scrim, stage === "picking" && styles.scrimClear]}
        testID="power-scrim"
      />
      {question === null ? (
        <View pointerEvents="box-none" style={styles.hintRow}>
          <FeltSheet radius={16} style={styles.hintBar}>
            <View style={styles.hintText}>
              <Text style={styles.hintTitle}>{aimsAtTable ? "TAP A TABLE TILE" : family === "multiplier" ? "TAP ONE OF YOUR TILES" : "TAP A TILE TO SWAP"}</Text>
              <Text style={styles.caption}>{POWER_UPS[power].title.toUpperCase()}</Text>
            </View>
            <Pressable
              accessibilityLabel="Cancel"
              accessibilityRole="button"
              onPress={onCancel}
              style={wordBuilderStyles.blankClose}
              testID="power-cancel"
            >
              <Text style={wordBuilderStyles.blankCloseText}>✕</Text>
            </Pressable>
          </FeltSheet>
        </View>
      ) : (
        <View pointerEvents="box-none" style={styles.center}>
          <FeltSheet radius={18} style={styles.confirmPanel} testID="power-confirm-sheet">
            <PowerCard id={power} width={CONFIRM_CARD_WIDTH} />
            <Text style={styles.question}>{question}</Text>
            {caption === null ? null : <Text style={[styles.caption, styles.tradeCaption]}>{caption}</Text>}
            {bonusLost ? <Text style={styles.warning}>This tile&apos;s bonus will be lost</Text> : null}
            {picker ? (
              <View accessibilityRole="radiogroup" style={styles.targets}>
                {opponents.map((opponent) => {
                  const on = opponent.id === confirming?.targetId;
                  return (
                    <Pressable
                      accessibilityLabel={`Use it on ${opponent.name}`}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      key={opponent.id}
                      onPress={() => onAim(opponent.id)}
                      style={[styles.target, on && styles.targetOn]}
                      testID={`power-target-${opponent.id}`}
                    >
                      <Text style={[styles.targetText, on && styles.targetTextOn]}>{opponent.name.toUpperCase()}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            <View style={styles.actions}>
              <GameButton label="CANCEL" onPress={onCancel} style={styles.action} testID="power-cancel" variant="dark" />
              <GameButton
                label={CONFIRM_LABEL[family ?? "swapTile"]}
                onPress={onConfirm}
                style={styles.action}
                testID="power-confirm"
                variant="gold"
              />
            </View>
          </FeltSheet>
        </View>
      )}
    </Animated.View>
  );
}

/**
 * The table's sheet for a power: deep felt green, the phase pill's, inside a 2pt orange edge. The
 * gradient fills the sheet rather than clipping it, so iOS keeps the drop shadow.
 */
function FeltSheet({
  radius: corner,
  style,
  testID,
  children,
}: {
  radius: number;
  style: StyleProp<ViewStyle>;
  testID?: string;
  children: ReactNode;
}) {
  return (
    <View style={[styles.sheet, { borderRadius: corner }, style]} testID={testID}>
      <LinearGradient
        colors={[ledger.modeTile, ledger.modeTileEdge]}
        pointerEvents="none"
        style={[FILL, { borderRadius: corner - 2 }]}
      />
      {children}
    </View>
  );
}

/** The letters a tile prints, as the confirm names it: "A", or a choice tile's "A/E" (§10). */
function tileLetters(tile: TileData): string {
  return "alternativeLetter" in tile ? `${tile.letter}/${tile.alternativeLetter}` : tile.letter;
}

/** The points a tile prints, both faces for a choice tile: "4", or "10/5". */
function tilePoints(tile: TileData): string {
  return "alternativeLetter" in tile ? `${tile.points}/${tile.alternativePoints}` : `${tile.points}`;
}

/** The confirm's button, by what the power does. */
const CONFIRM_LABEL: { readonly [Family in PowerUpFamily]: string } = {
  swapTile: "SWAP",
  blankTile: "SWAP",
  spotlight: "SPOTLIGHT",
  review: "USE",
  pickpocket: "STEAL",
  tileLock: "LOCK",
  multiplier: "DOUBLE",
};

/** The confirm's question in the catalog's words: "Discard A for a random letter?". */
function promptQuestion(power: PowerUpId, tile: TileData, target: string): string {
  const letters = tileLetters(tile);
  switch (POWER_UPS[power].family) {
    case "spotlight":
      return `Spotlight the ${letters}? It scores double for everyone.`;
    case "tileLock":
      return `Lock the ${letters}? ${target} can't use it this hand.`;
    case "multiplier":
      return `Double your ${letters}? It scores 2x this hand.`;
    case "pickpocket":
      return `Give ${target} your ${letters} for one of their tiles?`;
    default:
      return `Discard ${letters} for ${POWER_UPS[power].receives}?`;
  }
}

/** The confirm's small print, spelling out the trade: "YOUR P (4) GOES · THE BLANK SCORES 0". */
function tradeCaption(power: PowerUpId, tile: TileData, target: string): string {
  const named = `${tileLetters(tile)} (${tilePoints(tile)})`;
  const { family, receives } = POWER_UPS[power];
  if (family === "spotlight") return `THE ${named} SCORES DOUBLE · FOR EVERYONE`;
  if (family === "tileLock") return `THE ${named} IS OFF LIMITS · FOR ${target.toUpperCase()}`;
  if (family === "multiplier") return `YOUR ${named} SCORES 2X · THIS HAND`;
  if (family === "pickpocket") return `YOUR ${named} GOES TO ${target.toUpperCase()} · A RANDOM TILE OF THEIRS COMES IN`;
  if (family === "blankTile") return `YOUR ${named} GOES · THE BLANK SCORES 0`;
  return `YOUR ${named} GOES · ${receives.toUpperCase()} COMES IN`;
}

/**
 * The region the prompt covers, spelled out: `StyleSheet.absoluteFill` is a registered style on the
 * web and spreads to nothing there.
 */
const FILL = { bottom: 0, left: 0, position: "absolute", right: 0, top: 0 } as const;

const styles = StyleSheet.create({
  unavailableHint: {
    backgroundColor: palette.felt800,
    borderColor: colors.goldDeep,
    borderRadius: radius.card,
    borderWidth: 1,
    bottom: "100%",
    marginBottom: spacing.sm,
    padding: spacing.sm,
    position: "absolute",
    width: 220,
    zIndex: 30,
  },
  chip: { alignItems: "center", borderRadius: 6, justifyContent: "center" },
  chipReady: glow(colors.gold, 8),
  chipIdle: { opacity: 0.45 },
  chipActive: { transform: [{ translateY: -4 }, { scale: 1.12 }] },
  usedBand: {
    backgroundColor: "rgba(20,8,4,0.82)",
    borderColor: palette.gold400,
    borderBottomWidth: 1,
    borderTopWidth: 1,
    left: -3,
    paddingVertical: 1,
    position: "absolute",
    right: -3,
    transform: [{ rotate: "-18deg" }],
  },
  usedText: {
    color: colors.goldHi,
    fontFamily: fonts.arcade,
    fontSize: 7,
    letterSpacing: 0.5,
    textAlign: "center",
  },
  layer: { ...FILL, zIndex: 20 },
  scrim: { ...FILL, backgroundColor: "rgba(0,0,0,0.45)" },
  // Choosing, the felt stays lit so the tiles are easy to read.
  scrimClear: { backgroundColor: "transparent" },
  hintRow: {
    alignItems: "center",
    bottom: spacing.sm,
    left: spacing.md,
    position: "absolute",
    right: spacing.md,
  },
  center: {
    ...FILL,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.md,
  },
  sheet: {
    alignItems: "center",
    borderColor: ledger.goldEdge,
    borderWidth: 2,
    ...glow("#000", 14),
  },
  hintBar: {
    alignSelf: "stretch",
    flexDirection: "row",
    gap: spacing.sm,
    minHeight: 54,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
  },
  hintText: { flex: 1, gap: 2 },
  hintTitle: { color: ledger.onFelt, fontFamily: fonts.arcade, fontSize: 15, letterSpacing: 0.45 },
  confirmPanel: {
    gap: spacing.md,
    maxWidth: 320,
    paddingBottom: spacing.md,
    paddingHorizontal: spacing.md,
    paddingTop: 18,
    width: "100%",
  },
  hint: { color: colors.textBright, flexShrink: 1, fontFamily: fonts.sansMedium, fontSize: 13 },
  question: {
    color: ledger.onFelt,
    fontFamily: fonts.arcade,
    fontSize: 19,
    letterSpacing: 0.4,
    textAlign: "center",
  },
  caption: {
    color: "rgba(243,230,196,0.6)",
    fontFamily: fonts.rubikSemiBold,
    fontSize: 9,
    letterSpacing: 1.1,
  },
  // Tucked up under the question, as the design sets it.
  tradeCaption: { marginTop: -spacing.sm, textAlign: "center" },
  warning: { color: ledger.goldText, fontFamily: fonts.sansMedium, fontSize: 13, textAlign: "center" },
  actions: { alignSelf: "stretch", flexDirection: "row", gap: spacing.sm },
  targets: { alignSelf: "stretch", flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, justifyContent: "center" },
  target: { borderColor: colors.goldDeep, borderRadius: radius.card, borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 8 },
  targetOn: { backgroundColor: colors.goldDeep, borderColor: ledger.goldText },
  targetText: { color: ledger.goldText, fontFamily: fonts.sansMedium, fontSize: 13, letterSpacing: 1 },
  targetTextOn: { color: palette.cream100 },
  action: { flex: 1 },
});
