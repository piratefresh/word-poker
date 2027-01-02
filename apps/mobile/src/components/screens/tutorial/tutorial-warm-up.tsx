import { useMemo, useState } from "react";
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { KeyboardAvoidingView, useKeyboardState } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";

import type { TilePlay } from "@wordpoker/contracts";
import { LETTER_VALUES, resolveSubmission, scoreWord, spellSubmission, type Dictionary, type Letter } from "@wordpoker/game-rules";

import { Tile, TILE_METRICS } from "@/components/game";
import { FingerHint, useRackHint, WARM_UP_VOICE } from "@/components/screens/warm-up/finger-hint";
import { CoachArrow, CoachCard, coachCardWidth, useCoachVoice } from "@/components/ui/coach";
import { GameButton } from "@/components/ui/game-button";
import { WordBuilder, WordHand, WordShuffleButton, useWordBuilderScope } from "@/components/word-builder";
import { haptic } from "@/components/word-builder/haptics";
import { RackHolder } from "@/components/word-builder/rack-holder";
import { fonts, palette } from "@/constants/theme";
import { useLessonHint } from "@/features/tutorial/use-lesson-hint";
import { dealWarmUp, warmUpLetters, warmUpWordError, WARM_UP_MAX_LETTERS } from "@/features/warm-up/warm-up";
import { webTestID } from "@/lib/ui/web-id";
import { useLoopsEnabled } from "@/motion";

import { DealerPortrait, TutorialLink } from "./dealer";

const EXAMPLES = ["POKER", "MANGO", "QUIZ", "ROCKET", "BANANA", "MONSTER", "CLOTH"];

export function TutorialWarmUp({ dictionary, onHand, onLeave }: {
  dictionary: Dictionary;
  onHand: (word?: string) => void;
  onLeave: () => void;
}) {
  const [word, setWord] = useState<string | null>(null);
  const keyboard = useKeyboardState((state) => state.isVisible);
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.nav}>
        <TutorialLink label={word ? "Change word" : "Home"} onPress={word ? () => setWord(null) : onLeave} testID="tutorial-back" />
        <TutorialLink
          label="Skip warm-up"
          onPress={() => {
            Keyboard.dismiss();
            onHand(word ?? undefined);
          }}
          testID="tutorial-skip-warm-up"
        />
      </View>
      <KeyboardAvoidingView behavior="padding" style={styles.screen}>
        {/* A native scroll view lets the rack take a sideways drag even if the finger lifts first. */}
        <ScrollView
          contentContainerStyle={[styles.content, (keyboard || word !== null) && styles.flush]}
          keyboardShouldPersistTaps="handled"
        >
          {word ? (
            <Practice word={word} onPlay={() => onHand(word)} />
          ) : (
            <PickWord dictionary={dictionary} keyboard={keyboard} onPick={setWord} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function WarmUpTooltip({ title, body, index, clip }: {
  title: string;
  body: string;
  index: 0 | 1 | 2;
  clip?: number;
}) {
  const { width } = useWindowDimensions();
  const voice = useCoachVoice(clip);
  return (
    <View style={{ width: coachCardWidth(width), maxWidth: "100%" }}>
      <CoachCard
        advance="action"
        body={body}
        index={index}
        kind="coach"
        portrait={<DealerPortrait size={38} />}
        reserveLines={index === 0 ? 1 : width < 370 ? 3 : 2}
        title={title}
        total={3}
        voice={voice}
      />
      <CoachArrow side="top" />
    </View>
  );
}

function PickWord({ dictionary, keyboard, onPick }: {
  dictionary: Dictionary;
  keyboard: boolean;
  onPick: (word: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const { height, width } = useWindowDimensions();
  const compact = keyboard || height < 500;
  const size = width < 380 || keyboard ? "small" : width < 520 || compact ? "medium" : "large";
  const tile = TILE_METRICS[size];
  const update = (value: string) => {
    const word = warmUpLetters(value);
    if (word.length !== typed.length) haptic("settle");
    setTyped(word);
    setError(null);
  };
  const submit = () => {
    const problem = warmUpWordError(typed, dictionary);
    if (problem) {
      setError(problem);
      return;
    }
    Keyboard.dismiss();
    onPick(typed);
  };
  const surprise = () => {
    const options = EXAMPLES.filter((word) => word !== typed && dictionary.isWord(word));
    update(options[Math.floor(Math.random() * options.length)] ?? "CLOTH");
    Keyboard.dismiss();
  };
  return (
    <View style={[styles.stage, compact && styles.tight]}>
      <WarmUpTooltip
        title={keyboard ? "Your word" : "Pick a word you love"}
        body={keyboard ? "Use 3 to 7 letters." : "Type 3 to 7 letters. I’ll deal them."}
        index={0}
      />
      <View style={[styles.entry, compact && styles.entryTight]}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          style={styles.row}
        >
          <RackHolder width={tile.width * WARM_UP_MAX_LETTERS + (WARM_UP_MAX_LETTERS - 1) * 4} tileHeight={tile.height} />
          {Array.from({ length: WARM_UP_MAX_LETTERS }, (_, index) => {
            const letter = typed[index] as Letter | undefined;
            const active = typed.length === index;
            return letter ? (
              <Tile
                key={`${index}-${letter}`}
                animation="deal"
                shadow={false}
                side="front"
                size={size}
                tile={{ id: String(index), letter, points: LETTER_VALUES[letter] }}
              />
            ) : (
              <View
                key={index}
                style={[styles.slot, { width: tile.width, height: tile.height }, active && styles.activeSlot]}
              >
                {active ? <View style={[styles.caret, !focused && styles.caretDim]} /> : null}
              </View>
            );
          })}
        </View>
        <TextInput
          accessibilityLabel="Your word"
          accessibilityHint="Type three to seven letters"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect={false}
          caretHidden
          id={webTestID("tutorial-word")}
          keyboardAppearance="dark"
          maxLength={WARM_UP_MAX_LETTERS}
          onBlur={() => setFocused(false)}
          onChangeText={update}
          onFocus={() => setFocused(true)}
          onSubmitEditing={submit}
          returnKeyType="done"
          selection={{ start: typed.length, end: typed.length }}
          spellCheck={false}
          style={styles.input}
          submitBehavior="submit"
          testID="tutorial-word"
          value={typed}
        />
      </View>
      <Text accessibilityLiveRegion="polite" style={[styles.note, error && styles.error]}>
        {error ?? (typed || focused ? dictionary.label : "Tap the rack to type")}
      </Text>
      <View style={[styles.actions, (compact || width >= 500) && styles.inline]}>
        <GameButton label="Deal My Tiles" onPress={submit} testID="tutorial-deal" variant="gold" />
        <GameButton label="Surprise Me" onPress={surprise} variant="dark" testID="tutorial-surprise" />
      </View>
    </View>
  );
}

function Practice({ word, onPlay }: { word: string; onPlay: () => void }) {
  const [deal] = useState(() => dealWarmUp(word, Math.random));
  const available = useMemo(() => [...deal.privateTiles, ...deal.community], [deal]);
  const [plays, setPlays] = useState<readonly TilePlay[]>([]);
  const submission = { plays: [...plays] };
  const spelled = spellSubmission({ available, submission });
  const resolved = resolveSubmission({ available, submission });
  const done = word === spelled;
  return (
    <WordBuilder
      {...deal}
      plays={plays}
      word={spelled}
      score={resolved.ok ? scoreWord(resolved.tiles) : null}
      confirmable={false}
      confirmed={done}
      onDraft={setPlays}
      open={!done}
      reason={null}
    >
      <PracticeRack word={word} onPlay={onPlay} />
    </WordBuilder>
  );
}

function PracticeRack({ word, onPlay }: { word: string; onPlay: () => void }) {
  const { draft } = useWordBuilderScope();
  const hint = useRackHint(word);
  const awake = useLoopsEnabled();
  const { level, reset } = useLessonHint(hint?.instruction, awake);
  const { height } = useWindowDimensions();
  const done = draft.confirmed;
  const ordering = !!hint?.arrange;
  const compact = height < 540;
  const cue = ordering ? WARM_UP_VOICE.order : WARM_UP_VOICE.tap;
  const instruction = done
    ? `You scored ${draft.score?.total} points. Now let’s play for practice chips.`
    : level === "explain" && hint
      ? hint.instruction
      : ordering
        ? `Drag the tiles to spell ${word} from left to right, or tap Move below.`
        : "Tap to add a tile. Tap again to undo. Dark tiles are yours. The rest are shared.";
  return (
    <View
      onPointerDown={reset}
      onTouchStart={reset}
      style={[styles.stage, compact && styles.tight]}
    >
      <WarmUpTooltip
        title={done ? `That’s ${word}!` : `Spell ${word}`}
        body={instruction}
        index={ordering || done ? 2 : 1}
        clip={awake && !done ? cue : undefined}
      />
      <View style={[styles.rack, compact && styles.shortRack]}>
        <WordHand hint={(geometry) => <FingerHint geometry={geometry} word={word} level={level} />} />
      </View>
      <View style={styles.practiceAction}>
        {done ? (
          <GameButton label="Play My First Hand" onPress={onPlay} testID="warm-up-done" variant="gold" />
        ) : hint?.arrange ? (
          <GameButton label={hint.label} variant="dark" onPress={hint.arrange} testID="tutorial-move" />
        ) : <WordShuffleButton />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, minHeight: 52 },
  content: { flexGrow: 1, justifyContent: "center", alignItems: "center", paddingBottom: 48 },
  flush: { paddingBottom: 0 },
  stage: { width: "100%", alignItems: "center", gap: 18, paddingVertical: 12 },
  tight: { gap: 6, paddingVertical: 3 },
  entry: { marginTop: 12, paddingTop: 10, paddingBottom: 16, paddingHorizontal: 14 },
  entryTight: { marginTop: 5 },
  row: { flexDirection: "row", gap: 4, alignItems: "center" },
  slot: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#49261188",
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: "#623913",
    boxShadow: "inset 0 3px 3px #391e1480",
  },
  activeSlot: { borderWidth: 2, borderColor: "#ffe999" },
  caret: { backgroundColor: palette.cream100, width: 2, height: "52%" },
  caretDim: { opacity: 0.65 },
  input: { ...StyleSheet.absoluteFill, fontSize: 18, opacity: 0.01, color: "transparent", backgroundColor: "transparent" },
  note: { color: palette.cream100, fontFamily: fonts.rubikMedium, fontSize: 14, textAlign: "center" },
  error: { color: "#ffe092", fontFamily: fonts.rubikSemiBold },
  actions: { width: 220, gap: 10 },
  inline: { width: "100%", flexDirection: "row", justifyContent: "center", flexWrap: "wrap" },
  rack: { width: "100%", maxWidth: 650 },
  // The landscape score extends 16 points above its slot. The button can use the
  // space below the rack for choice tiles, which practice never deals.
  shortRack: { marginTop: 16, marginBottom: -20 },
  practiceAction: { alignItems: "center", justifyContent: "center", minHeight: 50, minWidth: 215 },
});
