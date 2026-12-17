import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { LetterTileData } from "@/components/screens/game/game-types";
import { CommunityStrip } from "@/components/screens/game/primitives";

/** Development page: deal the community tiles street by street to watch their reveal. */
const BOARD: LetterTileData[] = [
  { id: "c1", letter: "S", points: 1 },
  { id: "c2", letter: "T", points: 1 },
  { id: "c3", letter: "O", points: 1 },
  { id: "c4", letter: "R", points: 1 },
  { id: "c5", letter: "M", points: 3 },
];
const STREETS = [0, 3, 4, 5];

export default function DevCommunityReveal() {
  const [street, setStreet] = useState(0);
  const [hand, setHand] = useState(0);
  const shown = STREETS[street];
  const tiles = BOARD.map((tile, index) =>
    index < shown ? { ...tile, id: `${tile.id}-${hand}` } : null,
  );
  return (
    <View style={styles.page}>
      <View style={styles.felt}>
        <CommunityStrip inTable key={hand} tiles={tiles} />
      </View>
      <Pressable
        onPress={() => {
          if (street === STREETS.length - 1) {
            setHand(hand + 1);
            setStreet(0);
          } else setStreet(street + 1);
        }}
        style={styles.button}
        testID="deal-next"
      >
        <Text style={styles.label}>
          {["Deal flop", "Deal turn", "Deal river", "New hand"][street]}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { alignItems: "center", backgroundColor: "#1d3a2c", flex: 1, gap: 40, justifyContent: "center" },
  felt: { alignItems: "center", backgroundColor: "#24533c", borderRadius: 120, paddingHorizontal: 60, paddingVertical: 50 },
  button: { backgroundColor: "#e7c75a", borderRadius: 8, paddingHorizontal: 20, paddingVertical: 10 },
  label: { color: "#2b1d0c", fontWeight: "700" },
});
