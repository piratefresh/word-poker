import { router } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { ScrollView } from "react-native-gesture-handler";
import Animated, { FadeInUp, useReducedMotion } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { ChipPile } from "@/components/chip/chip-pile";
import { Tile } from "@/components/game";
import type { ResultsSnapshot } from "@/components/screens/results/results-types";
import { useCoachVoice } from "@/components/ui/coach";
import { GameButton } from "@/components/ui/game-button";
import { haptic } from "@/components/word-builder/haptics";
import { fonts, palette } from "@/constants/theme";
import { TUTORIAL_DONE, writeItem } from "@/lib/storage/claim-store";

import { Dealer, TutorialLink } from "./dealer";

const WIN_VOICE: number = require("../../../../assets/sounds/coach/lesson-win.mp3");

/** The scripted win carries a practice badge only. It never awards coins or inventory. */
export function TutorialResult({ snapshot, awake, onReplay, onHome }: {
  snapshot: ResultsSnapshot;
  awake: boolean;
  onReplay: () => void;
  onHome: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const compact = height < 635;
  const size = width < 365 || height < 460 ? "small" : width < 510 || compact ? "medium" : "large";
  const [winner, runnerUp] = snapshot.seats;
  useCoachVoice(awake ? WIN_VOICE : undefined);
  useEffect(() => {
    haptic("success");
    writeItem(TUTORIAL_DONE, "1");
  }, []);

  return (
    <SafeAreaView style={styles.screen} testID="tutorial-result">
      <ScrollView contentContainerStyle={[styles.content, compact && styles.tight]}>
        <Dealer title="You won!" compact={compact}>
          Your word takes the pot of{compact ? "\n" : " "}{snapshot.pot} practice chips.
        </Dealer>
        <View style={styles.score}>
          <View style={styles.letters} accessible accessibilityLabel={`${winner.word}, ${winner.total} points`}>
            {winner.tiles.map((tile) => (
              <Tile key={tile.id} tile={tile} size={size} side="front" animation="deal" />
            ))}
          </View>
          <Text style={styles.points}>{winner.total} points</Text>
          {winner.rack > 0 ? <Text style={styles.detail}>Includes +{winner.rack} for a full rack</Text> : null}
          <Text style={styles.detail}>{runnerUp.name} played {runnerUp.word} for {runnerUp.total}.</Text>
        </View>
        <Animated.View entering={reduced ? undefined : FadeInUp.delay(180).duration(300)} style={styles.badge}>
          <ChipPile amount={snapshot.pot} scale={0.72} />
          <Text style={styles.medal}>First hand won</Text>
        </Animated.View>
        <View style={styles.choices}>
          <GameButton label="Keep Playing Solo" variant="gold" onPress={() => router.replace("/offline")} testID="tutorial-solo" />
          <View style={styles.links}>
            <TutorialLink label="Story" onPress={() => router.replace("/story")} testID="tutorial-story" />
            <TutorialLink label="Replay" onPress={onReplay} testID="tutorial-replay" />
            <TutorialLink label="Home" onPress={onHome} testID="tutorial-home" />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#041b1660" },
  content: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 22, paddingVertical: 16 },
  tight: { gap: 12, paddingVertical: 8 },
  score: { alignItems: "center", gap: 4 },
  letters: { flexDirection: "row", gap: 4, marginBottom: 6 },
  points: { fontFamily: fonts.arcade, color: palette.gold200, fontSize: 30 },
  detail: { fontFamily: fonts.rubikMedium, color: palette.cream100, fontSize: 16, textAlign: "center" },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: palette.gold300,
    backgroundColor: "#622516",
    paddingVertical: 2,
    paddingRight: 22,
    boxShadow: "0 3px 0 #36190a, inset 0 2px 3px #a74924",
  },
  medal: { color: palette.gold200, fontFamily: fonts.uiMedium, fontSize: 16 },
  choices: { width: 260, gap: 4 },
  links: { flexDirection: "row", justifyContent: "space-between" },
});
