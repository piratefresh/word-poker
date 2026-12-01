import { router } from "expo-router";
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { ScrollView } from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";

import type { TilePlay } from "@wordpoker/contracts";
import { resolveSubmission, scoreWord, spellSubmission } from "@wordpoker/game-rules";

import { AuthShell, CardNote, Field, FooterLine, GoldButton as CardButton } from "@/components/screens/auth/auth-shell";
import { CoachCard, useCoachVoice } from "@/components/ui/coach";
import { GoldButton } from "@/components/ui/gold-button";
import { WordBuilder, WordHand, WordShuffleButton } from "@/components/word-builder";
import { colors, fonts, fontSize, spacing } from "@/constants/theme";
import { useDictionary } from "@/features/table/use-dictionary";
import {
  dealWarmUp,
  warmUpLetters,
  warmUpWordError,
  WARM_UP_MAX_LETTERS,
  WARM_UP_MIN_LETTERS,
} from "@/features/warm-up/warm-up";

import { FingerHint } from "./finger-hint";

/**
 * The word builder warm-up (STO-1208): a fresh email sign-up picks a word, spells it on the real
 * builder, then plays the tutorial hand. Shown once, on the way in; nothing marks it done.
 */
export function WarmUpScreen() {
  const [word, setWord] = useState<string | null>(null);
  return word === null ? <PickWord onPick={setWord} /> : <SpellIt word={word} />;
}

const toTutorial = () => router.replace("/tutorial");

/** The coach's two lines, read aloud (relative, not `@/assets`: Jest maps `@/` to `src/` alone). */
const VOICE = {
  tap: require("../../../../assets/sounds/coach/warm-up-tap.mp3"),
  order: require("../../../../assets/sounds/coach/warm-up-order.mp3"),
} satisfies Record<string, number>;

function PickWord({ onPick }: { onPick: (word: string) => void }) {
  const dictionary = useDictionary();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    if (dictionary === null) return;
    const problem = warmUpWordError(typed, dictionary);
    if (problem === null) onPick(typed);
    else setError(problem);
  };

  return (
    <AuthShell
      footer={<FooterLine cta="SKIP" onPress={toTutorial} text="Know the drill?" />}
      greeting="Pick a word you love."
      sub={`${WARM_UP_MIN_LETTERS} to ${WARM_UP_MAX_LETTERS} letters. You'll spell it in a second.`}
    >
      <Field
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect={false}
        autoFocus
        label="Your word"
        maxLength={WARM_UP_MAX_LETTERS}
        onChangeText={(value) => {
          setTyped(warmUpLetters(value));
          setError(null);
        }}
        onSubmitEditing={submit}
        placeholder="POKER"
        spellCheck={false}
        value={typed}
      />
      {error ? <CardNote error>{error}</CardNote> : null}
      <CardButton label="SPELL IT" onPress={submit} pending={dictionary === null} pendingLabel="LOADING…" />
    </AuthShell>
  );
}

function SpellIt({ word }: { word: string }) {
  const deal = useMemo(() => dealWarmUp(word, Math.random), [word]);
  const available = useMemo(() => [...deal.privateTiles, ...deal.community], [deal]);
  const [plays, setPlays] = useState<readonly TilePlay[]>([]);

  const submission = { plays: [...plays] };
  const spelled = spellSubmission({ available, submission });
  const resolution = resolveSubmission({ available, submission });
  const done = spelled === word;
  // Every tile is in the word, so what's left is the order: the word reads the rack left to right.
  const ordering = !done && plays.length === word.length;
  const voice = useCoachVoice(done ? undefined : ordering ? VOICE.order : VOICE.tap);

  return (
    <SafeAreaView style={styles.screen}>
      {/* Fills the screen on a phone held upright; on a short window (a phone on its side, large
          text) it scrolls, so START THE TUTORIAL can always be reached. Gesture-handler's own
          scroll view, so a sideways drag on the rack still goes to the tile. */}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.copy}>
          <Text accessibilityRole="header" style={styles.title}>
            {done ? `That's ${word}.` : `Spell ${word}.`}
          </Text>
          {done ? (
            <Text accessibilityLiveRegion="polite" style={styles.coach}>
              {"Now let's play a real hand."}
            </Text>
          ) : (
            <CoachCard
              advance="action"
              body={
                ordering
                  ? `Your word reads the rack left to right, so it says ${spelled} now. Drag a tile along the rack, the way the finger shows, until it reads ${word}.`
                  : "Tap a tile to play it into your word, and tap it again to take it back. Follow the finger. The two gold-ringed tiles are yours; the rest are on the table."
              }
              icon={ordering ? "2" : "1"}
              index={ordering ? 1 : 0}
              kind="coach"
              title={ordering ? "Put them in order" : "Tap your tiles"}
              total={2}
              voice={voice}
            />
          )}
        </View>
        <WordBuilder
          community={deal.community}
          confirmable={false}
          // Spelled, the rack locks: no tap and no drag can undo the word the player just made.
          confirmed={done}
          onDraft={setPlays}
          open={!done}
          plays={plays}
          privateTiles={deal.privateTiles}
          reason={null}
          score={resolution.ok ? scoreWord(resolution.tiles) : null}
          word={spelled}
        >
          <View style={styles.rack}>
            <WordHand
              actions={done ? null : <WordShuffleButton />}
              hint={(geometry) => <FingerHint geometry={geometry} word={word} />}
            />
          </View>
        </WordBuilder>
        <View style={styles.footer}>
          {done ? <GoldButton label="START THE TUTORIAL" onPress={toTutorial} testID="warm-up-done" /> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.bg, flex: 1 },
  content: {
    flexGrow: 1,
    gap: spacing.lg,
    justifyContent: "space-between",
    paddingHorizontal: spacing.gutter,
  },
  copy: { gap: spacing.sm, paddingTop: spacing.huge },
  title: {
    color: colors.gold,
    fontFamily: fonts.serifBold,
    fontSize: fontSize.display / 1.6,
    textAlign: "center",
  },
  coach: {
    color: colors.text,
    fontFamily: fonts.sans,
    fontSize: 16,
    lineHeight: 22,
    textAlign: "center",
  },
  rack: { paddingVertical: spacing.md, width: "100%" },
  footer: { minHeight: 64, paddingBottom: spacing.xl },
});
