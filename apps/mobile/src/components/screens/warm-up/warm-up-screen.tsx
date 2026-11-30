import { router } from "expo-router";
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import type { TilePlay } from "@wordpoker/contracts";
import { resolveSubmission, scoreWord, spellSubmission } from "@wordpoker/game-rules";

import { AuthShell, CardNote, Field, FooterLine, GoldButton as CardButton } from "@/components/screens/auth/auth-shell";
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

/**
 * The word builder warm-up (STO-1208): a fresh email sign-up picks a word, spells it on the real
 * builder, then plays the tutorial hand. Shown once, on the way in; nothing marks it done.
 */
export function WarmUpScreen() {
  const [word, setWord] = useState<string | null>(null);
  return word === null ? <PickWord onPick={setWord} /> : <SpellIt word={word} />;
}

const toTutorial = () => router.replace("/tutorial");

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

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.copy}>
        <Text accessibilityRole="header" style={styles.title}>
          {done ? `That's ${word}.` : `Spell ${word}.`}
        </Text>
        <Text accessibilityLiveRegion="polite" style={styles.coach}>
          {done
            ? "Now let's play a real hand."
            : "Drag the tiles into order, then tap each one to play it. The two gold-ringed tiles are yours; the rest are on the table."}
        </Text>
      </View>
      <WordBuilder
        community={deal.community}
        confirmable={false}
        confirmed={false}
        onDraft={setPlays}
        open={!done}
        plays={plays}
        privateTiles={deal.privateTiles}
        reason={null}
        score={resolution.ok ? scoreWord(resolution.tiles) : null}
        word={spelled}
      >
        <View style={styles.rack}>
          <WordHand actions={done ? null : <WordShuffleButton />} />
        </View>
      </WordBuilder>
      <View style={styles.footer}>
        {done ? <GoldButton label="START THE TUTORIAL" onPress={toTutorial} testID="warm-up-done" /> : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: colors.bg,
    flex: 1,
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
