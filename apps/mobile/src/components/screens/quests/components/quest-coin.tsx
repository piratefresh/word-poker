import { StyleSheet, Text, View } from "react-native";

import { CoinChip } from "@/components/chip/coin-chip";
import { fonts } from "@/constants/theme";

/** The coin beside an amount on this screen: the app's flat chip with the club's W on it. */
export function QuestCoin({ size }: { size: number }) {
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={styles.coin}>
      <CoinChip size={size} />
      <Text allowFontScaling={false} style={[styles.letter, { fontSize: size * 0.58, lineHeight: size }]}>W</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  coin: { alignItems: "center", justifyContent: "center" },
  letter: { position: "absolute", fontFamily: fonts.arcade, color: "#8a4a12" },
});
