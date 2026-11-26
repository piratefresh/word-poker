import { useState, type ReactElement } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { RUN_PICKS, type Tile } from "@wordpoker/contracts";

import { fonts, ledger } from "@/constants/theme";
import type { HeroRunPicks } from "@/features/offline/use-offline-game";

export interface LongGameMarksProps {
  /** The hero's picks on its own tiles, read off the engine; `null` without any. */
  picks: HeroRunPicks | null;
  /** Hooked has stopped the rival's fold on this hand. */
  hooked: boolean;
  rival: string;
  /** The river has been dealt: Blind River is face down now. */
  riverDealt: boolean;
  /** The hero's private tiles as the rack shows them: what Stone may turn. */
  privateTiles: readonly Tile[];
  /** A tile can still be turned to stone: the word is not confirmed and the hand is on. */
  canStone: boolean;
  onStone: (tileId: string) => void;
}

/** A tile's face as printed: A/E for a choice tile. */
function face(tile: Tile): string {
  return "alternativeLetter" in tile ? `${tile.letter}/${tile.alternativeLetter}` : tile.letter;
}

/**
 * The picks that act at the table, marked over the felt as they do (STO-1154, §48): the glass
 * tile, the stone (and, before it is turned, the choice of which tile), Hooked once it has kept
 * the rival in, and Blind River once the river is face down.
 */
export function LongGameMarks({ picks, hooked, rival, riverDealt, privateTiles, canStone, onStone }: LongGameMarksProps): ReactElement | null {
  const [choosing, setChoosing] = useState(false);
  const stone = picks?.stone ?? null;
  const marks = [
    hooked ? { key: "hooked", text: `HOOKED · ${rival.toUpperCase()} CAN'T FOLD` } : null,
    picks?.glass && picks.glass.id !== stone?.tile?.id ? { key: "glass", text: `GLASS · ${face(picks.glass)} COUNTS TRIPLE` } : null,
    stone?.tile ? { key: "stone", text: `STONE · ${face(stone.tile)} +${stone.points}` } : null,
    picks?.blindRiver && riverDealt ? { key: "blind_river", text: `${RUN_PICKS.blind_river.title.toUpperCase()} · RIVER FACE DOWN` } : null,
  ].filter((mark) => mark !== null);
  const offerStone = stone !== null && stone.tile === null && canStone;
  if (marks.length === 0 && !offerStone) return null;

  return (
    <View pointerEvents="box-none" style={styles.marks} testID="long-game-marks">
      {marks.map((mark) => (
        <Text key={mark.key} style={styles.mark} testID={`long-game-mark-${mark.key}`}>
          {mark.text}
        </Text>
      ))}
      {!offerStone ? null : choosing ? (
        <View style={styles.row}>
          {privateTiles.map((tile) => (
            <Pressable
              accessibilityLabel={`Turn ${face(tile)} to stone`}
              accessibilityRole="button"
              key={tile.id}
              onPress={() => {
                setChoosing(false);
                onStone(tile.id);
              }}
              style={styles.button}
              testID={`long-game-stone-${tile.id}`}
            >
              <Text style={styles.buttonText}>{face(tile)}</Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={() => setChoosing(false)} style={styles.button}>
            <Text style={styles.buttonText}>CANCEL</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          accessibilityHint={RUN_PICKS.stone.description}
          accessibilityRole="button"
          onPress={() => setChoosing(true)}
          style={styles.button}
          testID="long-game-stone"
        >
          <Text style={styles.buttonText}>{`STONE A TILE · +${stone.points}`}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  marks: { alignItems: "center", gap: 4 },
  mark: {
    backgroundColor: "rgba(24,35,30,0.85)",
    borderRadius: 999,
    color: ledger.goldText,
    fontFamily: fonts.arcade,
    fontSize: 11,
    letterSpacing: 0.8,
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  row: { flexDirection: "row", gap: 6 },
  button: { backgroundColor: "rgba(24,35,30,0.92)", borderColor: "#c9c2b0", borderRadius: 999, borderWidth: 2, paddingHorizontal: 12, paddingVertical: 6 },
  buttonText: { color: ledger.parchment, fontFamily: fonts.arcade, fontSize: 11, letterSpacing: 0.8 },
});
