/**
 * tours.ts — what the coach says, step by step.
 *
 * Two tours, as the MVP had (four-in-a-row `wordPokerTours`): the **helper** tour the felt's
 * "How to play" opens over any hand, and the **lesson** — the guided first hand (STO-251), whose
 * steps follow the scripted deal in `@wordpoker/game-rules`' tutorial. The MVP's copy taught a
 * different deal (STRONG, a server-held showdown); this is rewritten against seed 999's hand.
 *
 * Targets are the `CoachTarget` ids `GameScreen` marks: `community`, `table`, `rack`, `raise`
 * (the RAISE button, or its slider while that is open), `actions` (the whole action row), and
 * `check`, `wager`, `raise-button` and `raise-slider` (one control each, for a step that asks for
 * that one press).
 *
 * A lesson step that waits on an action leaves only its target live: every other control on the
 * felt is locked (`lessonLiveControl`), so the one thing the player can do is what the card says.
 */

import type { CoachStep } from "@/components/ui/coach";

/** The `CoachTarget` ids `GameScreen` provides. */
export const FELT_TARGETS = [
  "community",
  "table",
  "rack",
  "raise",
  "actions",
  "check",
  "wager",
  "raise-button",
  "raise-slider",
] as const;

/** The controls a lesson step can leave live — one at a time. */
export type LessonControl = "check" | "raise-button" | "raise-slider" | "rack";

/** The felt's "How to play": every control, one at a time. */
export const HELPER_TOUR: readonly CoachStep[] = [
  {
    id: "helper-community",
    icon: "1",
    title: "Community letters",
    body:
      "The flop, turn and river reveal shared letters everyone can use. Each reveal can change " +
      "your best word — and your bet.",
    target: "community",
    side: "bottom",
    advance: "next",
  },
  {
    id: "helper-table",
    icon: "2",
    title: "The table",
    body:
      "Every seat shows its stack and what it did this street. The pot in the middle goes to " +
      "the best word at the showdown.",
    target: "table",
    side: "bottom",
    advance: "next",
  },
  {
    id: "helper-rack",
    icon: "3",
    title: "Build your word",
    body:
      "Your two private tiles plus the board. Tap a tile to put it in your word — it stays " +
      "where it is — and drag to reorder: the word reads left to right. Gold-marked tiles " +
      "double or triple their letter.",
    target: "rack",
    side: "top",
    advance: "next",
  },
  {
    id: "helper-raise",
    icon: "4",
    title: "Bet or raise",
    body:
      "Tap BET or RAISE, slide to an amount, then tap CONFIRM. The amount is your total for the " +
      "round, not what you add on top.",
    target: "raise",
    side: "top",
    advance: "next",
  },
  {
    id: "helper-actions",
    icon: "5",
    title: "Your action",
    body:
      "CHECK passes when nothing is owed, CALL matches the bet, FOLD gives up the hand. Once " +
      "the river's betting is done the final stage opens, and SUBMIT WORD locks your word in.",
    target: "actions",
    side: "top",
    advance: "next",
  },
];

/**
 * What the seat sets up before a move, which the script never sees: the slider standing on an
 * amount the lesson accepts, and the rack spelling the coached word.
 */
export type LessonPrep = "slider" | "raise" | "word";

/**
 * One step of the lesson. `checkpoint` names the scripted move (`TUTORIAL_SCRIPT`'s step id) the
 * step waits for: an `action` step is done when the player has made it, and a `next` step with
 * one is shown when the lesson reaches it. An `action` step with `prep` is the set-up for that
 * move — it is done as soon as the seat has it ready, so the coach moves on to the press itself.
 * An `action` step's `target` is the one control the felt leaves live while it is up.
 */
export interface LessonCoachStep extends CoachStep {
  checkpoint?: string;
  prep?: LessonPrep;
  /**
   * The step holds the player on it until it is done: the card offers no way back, so the only
   * thing left to do is what it asks.
   */
  holds?: boolean;
}

export const LESSON_TOUR: readonly LessonCoachStep[] = [
  {
    id: "lesson-table",
    voice: require("../../../assets/sounds/coach/lesson-table.mp3"),
    icon: "A",
    title: "Your seat",
    body:
      "You're on the dealer button with 1,000 practice chips. Ellis posted the small blind (10) " +
      "and Jay the big blind (20) before anything was dealt.",
    target: "table",
    side: "bottom",
    advance: "next",
  },
  {
    id: "lesson-rack",
    voice: require("../../../assets/sounds/coach/lesson-rack.mp3"),
    icon: "B",
    title: "Your tiles",
    body:
      "H and L are your private tiles — only you see them. The H is gold-marked: it scores " +
      "double. Shared letters join them as the board opens.",
    target: "rack",
    side: "top",
    advance: "next",
  },
  {
    id: "lesson-call",
    voice: require("../../../assets/sounds/coach/lesson-call.mp3"),
    icon: "C",
    title: "Call the blind",
    body:
      "Mira folded. Now it's your turn, and Jay's big blind means you owe 20. Tap CALL to stay " +
      "in the hand.",
    target: "check",
    side: "top",
    advance: "action",
    checkpoint: "preflop-hero-call",
    gesture: "tap",
  },
  {
    id: "lesson-flop",
    voice: require("../../../assets/sounds/coach/lesson-flop.mp3"),
    icon: "D",
    title: "The flop",
    body:
      "Three shared letters: O, C and T. With your H and L they spell CLOTH — a strong word. " +
      "You'll lay it out once the betting is done.",
    target: "community",
    side: "bottom",
    advance: "next",
    checkpoint: "flop-hero-raise",
  },
  {
    id: "lesson-raise-open",
    voice: require("../../../assets/sounds/coach/lesson-raise-open.mp3"),
    icon: "E",
    title: "Raise",
    body: "Jay bet 20. With a word that strong, raise: tap RAISE to open the slider.",
    target: "raise-button",
    side: "top",
    advance: "action",
    checkpoint: "flop-hero-raise",
    prep: "slider",
    gesture: "tap",
  },
  {
    id: "lesson-raise-amount",
    voice: require("../../../assets/sounds/coach/lesson-raise-amount.mp3"),
    icon: "F",
    title: "Pick the amount",
    body:
      "Slide up to 60, or tap MAX. That's your total for the round, not what you add on top.",
    target: "raise-slider",
    side: "top",
    advance: "action",
    checkpoint: "flop-hero-raise",
    prep: "raise",
    // Up the slider from MIN to the top, along its thumb.
    gesture: { from: [0.19, 0.92], to: [0.19, 0.1] },
  },
  {
    id: "lesson-raise",
    voice: require("../../../assets/sounds/coach/lesson-raise.mp3"),
    icon: "G",
    title: "Make the raise",
    body: "Now tap CONFIRM $60 to put your 60 in.",
    target: "raise-button",
    side: "top",
    advance: "action",
    checkpoint: "flop-hero-raise",
    gesture: "tap",
  },
  {
    id: "lesson-turn",
    voice: require("../../../assets/sounds/coach/lesson-turn.mp3"),
    icon: "H",
    title: "The turn",
    body:
      "Ellis folded and Jay called. Nothing is owed now, so tap CHECK to see the next letter " +
      "for free.",
    target: "check",
    side: "top",
    advance: "action",
    checkpoint: "turn-hero-check",
    gesture: "tap",
  },
  {
    id: "lesson-river",
    voice: require("../../../assets/sounds/coach/lesson-river.mp3"),
    icon: "I",
    title: "The river",
    body: "The last shared letter is out. Jay checked again — tap CHECK to close the betting.",
    target: "check",
    side: "top",
    advance: "action",
    checkpoint: "river-hero-check",
    gesture: "tap",
  },
  {
    id: "lesson-word-build",
    voice: require("../../../assets/sounds/coach/lesson-word-build.mp3"),
    icon: "J",
    title: "Spell your word",
    body:
      "The Word Window is open. Tap C, L, O, T and H to put them in your word, and drag them " +
      "into that order: it reads left to right. SUBMIT WORD unlocks once your rack spells CLOTH.",
    target: "rack",
    side: "top",
    advance: "action",
    checkpoint: "window-hero-word",
    prep: "word",
    holds: true,
    // Recorded off `/dev-word-demo` on the web build: the lesson's own tiles, tapped and dragged
    // into CLOTH. Re-record it there when the strip's look or the deal changes.
    media: {
      // Relative, not `@/assets`: Jest maps `@/` to `src/` alone.
      source: require("../../../assets/images/tutorial/spell-word.gif"),
      aspectRatio: 412 / 260,
      label: "Tapping C, L, O, T and H, then dragging C and H into place to spell CLOTH",
    },
  },
  {
    id: "lesson-word",
    voice: require("../../../assets/sounds/coach/lesson-word.mp3"),
    icon: "K",
    title: "Lock in your word",
    body:
      "Betting is complete. Your rack spells CLOTH. Tap SUBMIT WORD to lock it in. A locked word is final — even if it " +
      "isn't in the dictionary.",
    target: "check",
    side: "top",
    advance: "action",
    checkpoint: "window-hero-word",
    gesture: "tap",
  },
  {
    id: "lesson-showdown",
    voice: require("../../../assets/sounds/coach/lesson-showdown.mp3"),
    icon: "L",
    title: "Showdown",
    body:
      "CLOTH scores 19: C 4, L 2, O 1, T 2, H 5×2. When Jay locks in, the best word takes " +
      "the pot.",
    advance: "next",
    checkpoint: "window-jay-word",
  },
];
