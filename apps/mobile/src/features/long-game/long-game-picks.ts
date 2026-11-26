/**
 * long-game-picks.ts — the words the Long Game shows for its picks, its boss rule and a hand's
 * banked points (STO-1154, §48). Names and effect lines are the catalogue's in
 * `@wordpoker/contracts`; the banking steps are the engine's (`recordLongGameHand`), only
 * labelled here, never worked out again.
 */

import { POWER_UPS, RUN_PICKS, isRunPickId, type LongGamePickId } from "@wordpoker/contracts";
import type { LongGameBossRule, LongGameRun } from "@wordpoker/game-rules";

import type { LongGameVerdict } from "./use-long-game";

/** A pick's printed name: a power's, or a run-only pick's. */
export function pickTitle(id: LongGamePickId): string {
  return isRunPickId(id) ? RUN_PICKS[id].title : POWER_UPS[id].title;
}

/** A pick's one-line effect. */
export function pickLine(id: LongGamePickId): string {
  return isRunPickId(id) ? RUN_PICKS[id].description : POWER_UPS[id].description;
}

/** What each boss rule is called, what it asks, and what a win that breaks it is told. */
export const BOSS_RULES: Readonly<Record<LongGameBossRule, { title: string; line: string; broken: string }>> = {
  "both-private-tiles": {
    title: "Both private tiles",
    line: "Only showdown wins whose word uses both your private tiles bank.",
    broken: "Boss rule: your word didn't use both private tiles, so it banked nothing.",
  },
};

/** One line of the breakdown: the word, or a pick that triggered, and what it added or took. */
export interface BankLine {
  readonly key: string;
  readonly label: string;
  readonly points: number;
}

export interface BankBreakdown {
  /** The engine's steps in order: the word first, then each pick that triggered. */
  readonly lines: readonly BankLine[];
  /** What the table's total moved by. */
  readonly banked: number;
  /** The table's total after the hand. */
  readonly total: number;
  /** A loss came to more than the table held: its total stopped at 0. */
  readonly floored: boolean;
  /** Why the word banked nothing, or `null` when it banked. */
  readonly why: string | null;
}

/** A settled hand's banked points, step by step as the engine recorded them, and why a word banked nothing. */
export function bankBreakdown(verdict: LongGameVerdict, run: Pick<LongGameRun, "boss">, rival: string): BankBreakdown {
  const lines = verdict.steps.map((step, index) =>
    step.kind === "word" ? { key: "word", label: "Word", points: step.points } : { key: `${step.pick}-${index}`, label: pickTitle(step.pick), points: step.points });
  const sum = verdict.steps.reduce((total, step) => total + step.points, 0);
  const word = verdict.steps.find((step) => step.kind === "word")?.points ?? 0;
  return { lines, banked: verdict.banked, total: verdict.total, floored: sum !== verdict.banked, why: word > 0 ? null : whyNothing(verdict, run, rival) };
}

function whyNothing({ hand }: LongGameVerdict, run: Pick<LongGameRun, "boss">, rival: string): string {
  switch (hand.end) {
    case "hero-folded":
      return "You folded. Only a showdown win banks your word.";
    case "rival-folded":
      return `${rival} folded. Only a showdown win banks your word.`;
    default:
      if (!hand.won) return "Lost the showdown. Only a win banks your word.";
      if (hand.score === 0) return "No word scored, so there was nothing to bank.";
      return run.boss === null ? "Nothing banked." : BOSS_RULES[run.boss.rule].broken;
  }
}
