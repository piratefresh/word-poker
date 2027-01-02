import type {
  PrivateWordCheckState,
  Tile as TileData,
  TilePlay,
  WordRejectionReason,
  WordScore,
} from "@wordpoker/contracts";
import { WORD_CHECKS_PER_HAND } from "@wordpoker/contracts";
import type { JSX, ReactNode } from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  AccessibilityInfo,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { isCompactWindow, useScreenScale } from "@/components/screens/game/screen-scale";
import { DraftPlate } from "./draft-line";
import {
  inStripOrder,
  RACK_INSET,
  sameDraft,
  shuffleUnheld,
  TileStrip,
  useStripOrder,
  type StripEntry,
  type StripGeometry,
  type SwapFlip,
} from "./strip";
import { handRow, WORD_PLACES } from "./rack-geometry";
import { HOLDER } from "./rack-holder-box";
import { RackPill } from "./rack-pill";
import { styles } from "./styles";

/**
 * The draft as §19's window holds it, and the shape every mode's adapter speaks.
 *
 * A table's own vocabulary — Colyseus events online, the offline engine's hand here — is the
 * adapter's business; what the builder needs is this: what the seat has played, what it
 * spells, what §7 says that is worth, whether §11 would refuse it, and whether the seat may
 * still act. Nothing in here is derived from a socket, a phase name, or a mode.
 */
export interface WordDraft {
  /** The draft in word order: what the seat has played so far. */
  readonly plays: readonly TilePlay[];
  /** The letters those plays spell, uppercase; "" when nothing is played. */
  readonly word: string;
  /** §7's score for the draft as it stands, or null while it does not spell a word yet. */
  readonly score: WordScore | null;
  /** Why the draft cannot be built from the available tiles, or null while it can. */
  readonly reason: WordRejectionReason | null;
  /** True once the seat confirmed: the word is locked and no control is live (§19). */
  readonly confirmed: boolean;
  /** True while the seat may still build its word — play tiles, take them back, sort them. This
   *  runs the whole hand: the word is shaped in parallel with the betting, not only at the end. */
  readonly open: boolean;
  /** True while confirming the word is legal: §19's window is open and waiting on this seat. The
   *  seat can build before the window, but only the window locks the word in. */
  readonly confirmable: boolean;
}

/**
 * The word builder: the tiles a seat can see, the word it is building out of them, and the taps
 * and drags that shape it — play a tile, take one back, reorder the word, shuffle the rest
 * (§10, §11, §19).
 *
 * It is two placements of one draft, because the tiles belong where the seat's hand already is:
 * `WordHand` is the strip and goes in the felt's rack slot, with the draft as one line of text
 * beside the tray's label. `WordBuilder` itself owns the draft they share — the strip's
 * order, which is the word's order — so a mode composes the two and never a copy of them:
 *
 * ```tsx
 * <WordBuilder {...window}>
 *   <GameScreen game={game} rack={<WordHand />} />
 * </WordBuilder>
 * ```
 *
 * The strip is the whole working surface, and that is the point: the tiles are sorted where
 * they lie and there is no second row of played tiles to spend the screen on. A tap toggles a
 * tile in or out of the word, a drag moves it through the strip, and the draft is one line —
 * the letters and what §7 makes them worth, which is all a seat needs while it is choosing.
 *
 * The controls belong to the table, not to this component: the shuffle is a button of the
 * row under the rack (`WordShuffleButton`) and the confirm is the action row's check, which locks
 * the draft in while §19's window is open. So the builder draws the draft and reports the
 * edits, and a mode decides which of its controls spends them.
 *
 * Nothing here decides whether the word is legal, or what it scores: the table's engine owns
 * both answers and hands them over as `reason` and `score` (§7, §11). This component draws the
 * draft it is given and reports the draft the seat has built — which is what makes it one
 * builder for every mode, offline or seated, rather than a copy per screen.
 *
 * Dragging is `react-native-reanimated-dnd`'s job, not this file's. Every place in the strip is
 * a `Droppable` and every tile a `Draggable`, so a drop names the place it landed on and the
 * strip is reordered from that. It is not the kit's `Sortable` because that keeps its own copy
 * of the list and cannot be told that a tile was played or taken back, while a draft is edited
 * from outside itself on every tap.
 */
export interface WordBuilderProps extends WordDraft {
  /** The seat's own tiles, in the order the deal gave them. */
  privateTiles: readonly TileData[];
  /** The board as it shows; unrevealed slots are null, and bring no tile to the strip yet. */
  community: readonly (TileData | null)[];
  /** Private server/engine quota and latest explicit lookup. */
  wordCheck?: PrivateWordCheckState;
  /** Runs the current draft through the mode's authoritative check path. */
  onCheckWord?: () => void;
  /** The draft the seat has built, as one submission: the engine judges the whole of it (§19). */
  onDraft: (plays: readonly TilePlay[]) => void;
  /**
   * Set while the seat is choosing a private tile for its power (§44): the strip's own tiles pulse
   * and a tap on one hands it here instead of playing it; the board's tiles dim and nothing drags.
   */
  onPickTile?: (tile: TileData) => void;
  /** The swap the strip turns over in place once the seat has used its power (§44). */
  swapFlip?: SwapFlip | null;
  /** The felt and the panel, in whatever places the mode draws them. */
  children: ReactNode;
}

/** What `WordHand` and the felt's shuffle read: one draft, and the edits. */
export interface WordBuilderScope {
  readonly strip: readonly StripEntry[];
  readonly held: ReadonlyMap<string, string | undefined>;
  readonly live: boolean;
  readonly sortable: boolean;
  readonly draft: WordDraft;
  readonly wordCheck?: PrivateWordCheckState;
  readonly onCheckWord?: () => void;
  readonly canShuffle: boolean;
  readonly toggle: (entry: StripEntry, face?: string) => void;
  readonly reorder: (orderedIds: readonly string[]) => void;
  readonly shuffle: () => void;
  readonly pickTile?: (tile: TileData) => void;
  readonly swapFlip: SwapFlip | null;
  /** The blank whose letter is being typed on the keyboard, in the word or not yet. */
  readonly pickingBlank: string | null;
  /** Puts the keyboard away; `unplay` also takes the blank back out of the word. */
  readonly closeBlank: (unplay: boolean) => void;
}

const Scope = createContext<WordBuilderScope | null>(null);

/**
 * The draft and the edits that change it, for the parts of a screen placed outside this
 * component — the felt's action row takes the shuffle this way.
 */
export function useWordBuilderScope(): WordBuilderScope {
  const scope = useContext(Scope);
  if (scope === null) {
    throw new Error(
      "the word builder's hand and panel render inside <WordBuilder>",
    );
  }
  return scope;
}

export function WordBuilder({
  plays,
  word,
  score,
  reason,
  confirmed,
  open,
  confirmable,
  privateTiles,
  community,
  wordCheck,
  onCheckWord,
  onDraft,
  onPickTile,
  swapFlip = null,
  children,
}: WordBuilderProps): JSX.Element {
  // The seat builds its word the whole hand, so playing and taking back tiles is live from the
  // deal until it confirms; only §19's window lets it lock the word in, so confirming is the
  // narrower gate. Sorting is looser still — the seat arranges its rack whenever it holds one.
  const live = open && !confirmed;
  const sortable = !confirmed;

  // Every physical tile the seat may play: its own first, then the board's as the streets open.
  // The board's unrevealed slots are not tiles and do not appear — the felt above already
  // counts them, and a hole in a sortable strip is a place nothing can be dropped on.
  const dealt = useMemo<readonly StripEntry[]>(
    () => [
      ...privateTiles.map((tile) => ({ tile, ownership: "private" as const })),
      ...community.flatMap((tile) =>
        tile === null ? [] : [{ tile, ownership: "community" as const }],
      ),
    ],
    [privateTiles, community],
  );

  const { strip, arrange } = useStripOrder(dealt);
  // The blank whose letter picker is open before the blank is in the word.
  const [pickingBlank, setPickingBlank] = useState<string | null>(null);
  const held = useMemo(
    () => new Map(plays.map((play) => [play.tileId, play.chosenFace])),
    [plays],
  );
  const playedIds = useMemo(() => new Set(held.keys()), [held]);
  const rest = useMemo(
    () => strip.filter((entry) => !playedIds.has(entry.tile.id)),
    [strip, playedIds],
  );

  /**
   * A tap on a tile: it joins the word, leaves it, or — a choice tile tapped by one of its
   * faces — plays that letter for it.
   *
   * The tile does not move: a tap only changes whether the word holds it, and the word reads
   * the tiles it holds in the order they sit in the strip. So a joined tile takes its place in
   * the word from where it already lies, and reordering is a drag rather than a tap.
   */
  const toggle = useCallback(
    (entry: StripEntry, face?: string) => {
      const inWord = playedIds.has(entry.tile.id);
      // A choice tile has no face of its own to play: it enters the word only by a letter named.
      if (!inWord && face === undefined && "alternativeLetter" in entry.tile) return;
      // Neither has a blank: a tap opens the keyboard, and the letter typed plays it (§44). In
      // the word, the tap opens it again so the letter can change; ⌫ there takes the blank out.
      if (face === undefined && "blank" in entry.tile) {
        const id = entry.tile.id;
        setPickingBlank((open) => (open === id ? null : id));
        return;
      }
      setPickingBlank(null);
      const play: TilePlay =
        face === undefined
          ? { tileId: entry.tile.id }
          : { tileId: entry.tile.id, chosenFace: face };

      if (inWord && face === undefined) {
        onDraft(
          plays.filter((candidate) => candidate.tileId !== entry.tile.id),
        );
        return;
      }

      if (inWord) {
        // The same tile playing its other face keeps the place it holds in the word.
        onDraft(
          plays.map((candidate) =>
            candidate.tileId === entry.tile.id ? play : candidate,
          ),
        );
        return;
      }

      // A newly played tile takes its place in the word from where it lies in the strip.
      onDraft(inStripOrder(strip, [...plays, play]));
    },
    [onDraft, playedIds, plays, strip],
  );

  /**
   * A drag hands back the strip's whole order after the drop; the word follows the strip, so it
   * is re-read from the new arrangement and only reported when it actually changed.
   */
  const reorder = useCallback(
    (orderedIds: readonly string[]) => {
      const byId = new Map(strip.map((entry) => [entry.tile.id, entry]));
      const next = orderedIds.flatMap((id) => {
        const entry = byId.get(id);
        return entry === undefined ? [] : [entry];
      });

      arrange(next);
      const draft = inStripOrder(next, plays);
      if (!sameDraft(draft, plays)) onDraft(draft);
    },
    [arrange, onDraft, plays, strip],
  );

  // Shuffling rearranges the tiles the word does not hold, among the places they sit: the draft
  // the seat has built is not something a shuffle should undo, so the word's tiles stay put and
  // its reading order is unchanged.
  const shuffle = useCallback(
    () => arrange(shuffleUnheld(strip, playedIds)),
    [arrange, strip, playedIds],
  );

  const closeBlank = useCallback(
    (unplay: boolean) => {
      if (unplay && pickingBlank !== null && playedIds.has(pickingBlank)) {
        onDraft(plays.filter((candidate) => candidate.tileId !== pickingBlank));
      }
      setPickingBlank(null);
    },
    [onDraft, pickingBlank, playedIds, plays],
  );

  const scope: WordBuilderScope = {
    strip,
    held,
    live,
    sortable,
    draft: { plays, word, score, reason, confirmed, open, confirmable },
    wordCheck,
    onCheckWord,
    canShuffle: live && rest.length > 1,
    toggle,
    reorder,
    shuffle,
    pickTile: onPickTile,
    swapFlip,
    pickingBlank,
    closeBlank,
  };

  return <Scope.Provider value={scope}>{children}</Scope.Provider>;
}

/**
 * The hand, for the felt's rack slot: the tiles the seat sorts and taps, where the seat's tiles
 * already are.
 */
export function WordHand({
  actions,
  footer,
  hint,
}: {
  /** A coaching layer over the tiles, laid out in the strip's places (see `TileStrip`). */
  hint?: (geometry: StripGeometry) => ReactNode;
  /** A mode's own readout under the tiles, inside the tray (a story hand's score meter). */
  footer?: ReactNode;
  /** The word's controls — shuffle and check — centred in a row under the slots. */
  actions?: ReactNode;
}): JSX.Element {
  const { strip, held, live, sortable, toggle, reorder, pickTile, swapFlip, draft } =
    useWordBuilderScope();
  // A blank still waiting for its letter, once its swap has turned over (§44): nothing else says
  // that the "?" is tapped to name it.
  const blankWaits =
    live && swapFlip?.revealed !== false &&
    strip.some(({ tile }) => "blank" in tile && !held.has(tile.id));
  useEffect(() => {
    if (blankWaits) AccessibilityInfo.announceForAccessibility(BLANK_HINT);
  }, [blankWaits]);
  const bonus = draft.word.length === 0 ? 0 : (draft.score?.fullRackBonus ?? 0);
  // On its side the tray is one row with the controls beside the tiles, so the strip is handed
  // the room for seven tiles 5 apart rather than the row's width; its end insets hang outside.
  const window = useWindowDimensions();
  const landscape = window.width > window.height;
  const { rack: { itemHeight }, span: rowWidth } = handRow(window);
  // On its side the strip is the one thing centred in the row: the controls hang at the left edge.
  // The draft's plate runs the rail's length, with the word and its value centred in it.
  const railWidth = rowWidth + 2 * HOLDER.side;
  const landscapeStrip = landscape && {
    alignSelf: "center" as const,
    width: rowWidth + 2 * RACK_INSET,
  };

  const preview = (
    // The draft reads above the tray, on the wood: the tray is the tiles alone. The slot is
    // kept while the line is empty, so the first letter played does not move the felt.
    <View
      style={[
        styles.previewSlot,
        // Keep a guided rack under the player's finger when the first tap adds the score.
        hint && { minHeight: styles.coin.height },
        // Centred over the tiles alone, and only a line tall: the plate rises into the table's
        // corner rather than taking the table's height.
        landscape && [styles.previewSlotLandscape, { width: railWidth }],
      ]}
      testID="word-builder-preview-slot"
    >
      <DraftPreview />
    </View>
  );
  const strip_ = (
    <View style={landscapeStrip}>
      <TileStrip
        flip={swapFlip}
        held={held}
        hint={hint}
        live={live}
        onPick={pickTile}
        onReorder={reorder}
        onToggle={toggle}
        places={WORD_PLACES}
        sortable={sortable}
        strip={strip}
      />
    </View>
  );

  // The hand lies straight on the felt mat: seven dashed card slots, one for each tile a seat can
  // play (§7), with the tiles dealt so far sitting in theirs, so a hand a street short of the
  // river reads as one still filling. The strip sizes itself; this only wraps it.
  return (
    <View pointerEvents="box-none" testID="word-builder-hand">
      {landscape ? null : preview}
      <BlankPicker />
      <View
        // Landscape stretches the tray across the row; only its tiles take taps.
        pointerEvents="box-none"
        style={[styles.tray, landscape && styles.trayLandscape]}
        testID="word-builder-tray"
      >
        {bonus === 0 ? null : (
          <View style={styles.rackBonusPill}>
            <Text style={styles.rackBonus} testID="word-builder-full-rack">
              +{bonus} full rack
            </Text>
          </View>
        )}
        {/* The bonus takes all seven tiles, so the two never share the corner. */}
        {blankWaits ? (
          <View pointerEvents="none" style={styles.rackBonusPill} testID="word-builder-blank-hint">
            <Text style={styles.blankHint}>{BLANK_HINT}</Text>
          </View>
        ) : null}
        {landscape ? (
          <>
            {actions == null ? null : (
              // The controls centre on the tiles, not the strip's foot: the draft's line sits
              // above the tiles and the strip keeps a choice tile's chip row under them.
              <View
                style={[
                  styles.trayActions,
                  styles.trayActionsLandscape,
                  { height: itemHeight },
                ]}
              >
                {actions}
              </View>
            )}
            <View style={{ width: railWidth }}>
              {preview}
              {strip_}
            </View>
          </>
        ) : (
          <>
            {strip_}
            {footer}
            {actions == null ? null : (
              <View
                style={[
                  styles.trayActions,
                  // The lesson has no choice tiles. Use their spare space to keep CALL on screen.
                  hint && isCompactWindow(window) && { marginTop: -20 },
                ]}
              >
                {actions}
              </View>
            )}
          </>
        )}
      </View>
    </View>
  );
}

/**
 * A blank (§44) names the letter it plays on the device's own keyboard (STO-1031): a tap on the
 * blank raises it, dark and with autocorrect off, and a bar pinned on top of it shows the word as
 * it will read with the blank in it and what that scores. The first A–Z typed names the blank,
 * plays it and puts the keyboard away. Return or ✕ close it as it stands — a blank not yet named
 * stays in the rack — and ⌫ takes a named blank back out of the word. The board does not move:
 * the keyboard covers the bottom of the screen for the moment it is up. The pick lives in the
 * draft's `chosenFace`, the same place a choice tile's face does.
 */
function BlankPicker(): JSX.Element | null {
  const { strip, live, pickingBlank } = useWordBuilderScope();
  const entry = strip.find(({ tile }) => tile.id === pickingBlank && "blank" in tile);
  if (entry === undefined || !live) return null;
  return <BlankKeyboard entry={entry} />;
}

function BlankKeyboard({ entry }: { entry: StripEntry }): JSX.Element {
  const { strip, held, toggle, closeBlank, draft } = useWordBuilderScope();
  const insets = useSafeAreaInsets();
  const chosen = held.get(entry.tile.id);
  // The word in strip order, with the blank in its place: its letter, or "?" until it has one.
  const letters = strip.flatMap(({ tile }) => {
    if (tile.id === entry.tile.id) return [{ id: tile.id, letter: chosen ?? "?", blank: true }];
    if (!held.has(tile.id)) return [];
    return [{ id: tile.id, letter: held.get(tile.id) ?? tile.letter, blank: false }];
  });
  const score = chosen === undefined || draft.reason !== null ? null : (draft.score?.total ?? null);

  const type = (text: string) => {
    const letter = text.match(/[a-z]/i)?.[0]?.toUpperCase();
    if (letter !== undefined) toggle(entry, letter);
  };

  return (
    <Modal
      animationType="none"
      navigationBarTranslucent
      onRequestClose={() => closeBlank(false)}
      statusBarTranslucent
      transparent
      visible
    >
      <Pressable
        accessibilityLabel="Close the letter picker"
        onPress={() => closeBlank(false)}
        style={styles.blankScrim}
      />
      <KeyboardStickyView
        offset={{ closed: 0, opened: insets.bottom }}
        style={styles.blankSticky}
      >
        <View
          style={[
            styles.blankBar,
            {
              // The home indicator's room while no keyboard is up; the offset tucks it under one.
              paddingBottom: insets.bottom + 6,
              paddingLeft: Math.max(insets.left, 12),
              paddingRight: Math.max(insets.right, 12),
            },
          ]}
          testID="word-builder-blank-picker"
        >
          <Pressable
            accessibilityLabel="Close"
            accessibilityRole="button"
            onPress={() => closeBlank(false)}
            style={styles.blankClose}
            testID="word-builder-blank-close"
          >
            <Text style={styles.blankCloseText}>✕</Text>
          </Pressable>
          <View style={styles.blankMiddle}>
            <Text style={styles.blankCaption}>TYPE A LETTER</Text>
            <View
              accessible
              accessibilityLabel={`${letters.map(({ letter }) => letter).join("")}${score === null ? "" : `, ${score} points`}`}
              style={styles.blankWord}
            >
              <View style={styles.blankTiles}>
                {letters.map(({ id, letter, blank }) => (
                  <View
                    key={id}
                    style={[
                      styles.blankTile,
                      blank && (chosen === undefined ? styles.blankTileOpen : styles.blankTileNamed),
                    ]}
                  >
                    <Text
                      style={[styles.blankTileText, blank && styles.blankTileTextOpen]}
                    >
                      {letter}
                    </Text>
                  </View>
                ))}
              </View>
              {score === null ? null : <Text style={styles.blankScore}>= {score}</Text>}
            </View>
          </View>
          <View style={styles.blankSpacer} />
        </View>
        {/* Out of sight: it only raises the keyboard and reads what is typed on it. */}
        <TextInput
          accessibilityLabel="Type the blank's letter"
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect={false}
          autoFocus
          caretHidden
          keyboardAppearance="dark"
          onChangeText={type}
          onKeyPress={({ nativeEvent }) => {
            if (nativeEvent.key === "Backspace") closeBlank(true);
            else if (nativeEvent.key === "Escape") closeBlank(false);
          }}
          onSubmitEditing={() => closeBlank(false)}
          returnKeyType="done"
          spellCheck={false}
          style={styles.blankInput}
          submitBehavior="blurAndSubmit"
          testID="word-builder-blank-input"
          value=""
        />
      </KeyboardStickyView>
    </Modal>
  );
}

/** What a rack holding an unnamed blank says. */
const BLANK_HINT = "Tap ? to choose its letter";

/**
 * The draft as the seat reads it, beside the tray's label: the letters the strip spells, what §7
 * makes them worth, and §11's reason when the word cannot stand. It draws nothing at all until
 * there is a word or a refusal to show.
 */
function DraftPreview(): JSX.Element | null {
  const { draft, wordCheck } = useWordBuilderScope();

  const result = wordCheck?.result ?? null;
  const checkedResult =
    result !== null && sameSubmission(result.submission.plays, draft.plays)
      ? result
      : null;

  if (draft.word.length === 0 && draft.reason === null) return null;

  return (
    <DraftPlate
      checkedResult={checkedResult}
      reason={draft.reason}
      score={draft.score}
      word={draft.word}
    />
  );
}



/**
 * The explicit dictionary lookup, for the row under the rack (`GameScreen`'s `rackActions` prop):
 * it sits beside the shuffle, and draws nothing in a mode without a check path.
 */
export function WordCheckButton(): JSX.Element | null {
  const { draft, wordCheck, onCheckWord } = useWordBuilderScope();
  const scale = useScreenScale();

  const remaining = wordCheck?.checksRemaining ?? 0;
  const canCheck =
    onCheckWord !== undefined &&
    wordCheck !== undefined &&
    draft.open &&
    !draft.confirmed &&
    draft.word.length >= 2 &&
    draft.word.length <= 7 &&
    remaining > 0;

  // `canCheck` mirrors the adapters' own guards, so a press that gets this far spends a check:
  // the count left is known here, without waiting for the result to come back.
  const handleCheck = () => {
    onCheckWord?.();
    if (Platform.OS !== "ios") return;
    const left = remaining - 1;
    AccessibilityInfo.announceForAccessibility(
      left === 0
        ? "No checks remaining this hand."
        : `You have ${left} check${left === 1 ? "" : "s"} remaining.`,
    );
  };

  if (onCheckWord === undefined) return null;

  return (
    <RackPill
      disabled={!canCheck}
      label={`CHECK WORD ${remaining}/${WORD_CHECKS_PER_HAND}`}
      accessibilityLabel={`Check Word, ${remaining} of ${WORD_CHECKS_PER_HAND} checks remaining. Checks validity without submitting.`}
      scale={scale}
      onPress={handleCheck}
      testID="word-check-button"
    />
  );
}

function sameSubmission(
  left: readonly TilePlay[],
  right: readonly TilePlay[],
): boolean {
  if (left.length !== right.length) return false;
  return left.every((play, index) => {
    const candidate = right[index];
    return (
      candidate?.tileId === play.tileId &&
      candidate?.chosenFace === play.chosenFace
    );
  });
}
