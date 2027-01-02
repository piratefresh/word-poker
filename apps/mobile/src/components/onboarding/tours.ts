/**
 * tours.ts — what the coach says, step by step.
 *
 * Two tours, as the MVP had (four-in-a-row `wordPokerTours`): the **helper** tour the felt's
 * "How to play" opens over any hand, and the **lesson** — the guided first hand (STO-251), whose
 * steps follow the scripted deal in `@wordpoker/game-rules`. The controls stay the same for every word.
 *
 * Targets are the `CoachTarget` ids `GameScreen` marks: `community`, `table`, `rack`, `raise`
 * (the RAISE button, or its slider while that is open), `actions` (the whole action row), and
 * `check`, `wager`, `raise-button` and `raise-slider` (one control each, for a step that asks for
 * that one press).
 *
 * A lesson step that waits on an action leaves only its target live: every other control on the
 * felt is locked (`lessonLiveControl`), so the one thing the player can do is what the card says.
 */

import type { WordScore } from "@wordpoker/contracts";
import { TUTORIAL_TARGET_WORD } from "@wordpoker/game-rules";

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

/** Only play a recording naming specific letters when the player actually has that deal. */
export function lessonTour({
  word,
  privateLetters,
  flop,
  score,
  fallback,
}: {
  word: string;
  privateLetters: string;
  flop: string;
  score: WordScore | null;
  fallback: boolean;
}): readonly LessonCoachStep[] {
  const original = word === TUTORIAL_TARGET_WORD;
  return [
    {
      id: "lesson-table",
      ...(!fallback && { voice: require("../../../assets/sounds/coach/lesson-table.mp3") }),
      icon: "A",
      title: "Your seat",
      body: fallback
        ? `I can’t deal that word for this hand. Let’s play ${word} instead. The blinds of 10 and 20 start the pot.`
        : "You have 1,000 practice chips. Ellis put in 10 and Jay put in 20. These opening bets are called blinds.",
      target: "table",
      side: "bottom",
      advance: "next",
    },
    {
      id: "lesson-rack",
      ...(original && { voice: require("../../../assets/sounds/coach/lesson-rack.mp3") }),
      icon: "B",
      title: "Your tiles",
      body: `Only you can use these two dark tiles, ${privateLetters}. ` +
        (original ? "The 2× mark doubles the H." : `We’ll use both to spell ${word}.`),
      target: "rack",
      side: "top",
      advance: "next",
    },
    {
      id: "lesson-call",
      voice: require("../../../assets/sounds/coach/lesson-call.mp3"),
      icon: "C",
      title: "Call the blind",
      tip: "Tap the blue CALL chip. Matching the 20 lets you see the first three shared tiles.",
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
      ...(original && { voice: require("../../../assets/sounds/coach/lesson-flop.mp3") }),
      icon: "D",
      title: "The flop",
      body: `Everyone can use ${flop}. ` + (word.length > 5
        ? `Two more tiles are coming. Watch for the rest of ${word}.`
        : `With your private tiles, you can already spell ${word}.`),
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
      tip: "Tap RAISE next to CALL. You’ll choose the amount before any chips go in.",
      body: "Jay bet 20. Tap RAISE to open the slider and make a bigger bet.",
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
      tip: "Tap MAX at the top of the slider. This practice raise stops at 60.",
      body:
        "Slide up to 60 or tap MAX. That’s your total bet for this round.",
      target: "raise-slider",
      side: "top",
      advance: "action",
      checkpoint: "flop-hero-raise",
      prep: "raise",
      // Follow the thumb from MIN to MAX, stopping just below the amount tag.
      gesture: { from: [0.17, 0.95], to: [0.17, 0.15] },
    },
    {
      id: "lesson-raise",
      voice: require("../../../assets/sounds/coach/lesson-raise.mp3"),
      icon: "G",
      title: "Make the raise",
      tip: "Tap the gold CONFIRM button. Jay will have to match your 60 to stay in.",
      body: "Tap CONFIRM to raise to $60.",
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
      tip: "Tap the blue CHECK chip. You stay in without putting more chips into the pot.",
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
      tip: "Tap CHECK to finish betting. All five shared letters are now on the table.",
      body: "The last shared letter is out. Jay checked again — tap CHECK to close the betting.",
      target: "check",
      side: "top",
      advance: "action",
      checkpoint: "river-hero-check",
      gesture: "tap",
    },
    {
      id: "lesson-word-build",
      ...(original && { voice: require("../../../assets/sounds/coach/lesson-word-build.mp3") }),
      icon: "J",
      title: `Spell ${word}`,
      tip: `Tap a tile again to remove it. Once you have the letters for ${word}, drag or tap Move to put them in order.`,
      body: `Tap ${[...word.slice(0, -1)].join(", ")} and ${word.slice(-1)}. Drag the tiles to read ${word} from left to right.`,
      target: "rack",
      side: "top",
      advance: "action",
      checkpoint: "window-hero-word",
      prep: "word",
      holds: true,
    },
    {
      id: "lesson-word",
      ...(original && { voice: require("../../../assets/sounds/coach/lesson-word.mp3") }),
      icon: "K",
      title: "Lock in your word",
      tip: `Tap the gold SUBMIT WORD button to play ${word} against Jay.`,
      body: `${word} is ready. Tap SUBMIT WORD. You can’t change it after that, even if it’s misspelled.`,
      target: "check",
      side: "top",
      advance: "action",
      checkpoint: "window-hero-word",
      gesture: "tap",
    },
    {
      id: "lesson-showdown",
      ...(original && { voice: require("../../../assets/sounds/coach/lesson-showdown.mp3") }),
      icon: "L",
      title: "Showdown",
      body: (score ? `${word} scores ${score.total} points. ` : "") +
        (score?.fullRackBonus ? `That includes ${score.fullRackBonus} for using all seven tiles. ` : "") +
        "Let’s see what Jay played. The higher score wins the pot.",
      advance: "next",
      checkpoint: "window-jay-word",
    },
  ];
}

/** The checkpoint sequence is identical for every deal. */
export const LESSON_TOUR = lessonTour({
  word: TUTORIAL_TARGET_WORD,
  privateLetters: "H and L",
  flop: "O, C and T",
  score: null,
  fallback: false,
});
