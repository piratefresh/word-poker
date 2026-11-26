import { RUN_PICKS, type LongGamePickId } from "@wordpoker/contracts";
import { handBanking, type LongGameBoss, type LongGameHand } from "@wordpoker/game-rules";

import { BOSS_RULES, bankBreakdown, pickLine, pickTitle } from "./long-game-picks";
import type { LongGameVerdict } from "./use-long-game";

const HAND: LongGameHand = {
  end: "showdown",
  won: true,
  score: 30,
  privateTilesUsed: 2,
  stonePoints: 10,
  glassPoints: 0,
  glassPlayed: false,
  heroStack: 1200,
  rivalStack: 800,
};

/** A verdict off the engine's own steps, as `useLongGame` keeps them. */
function verdict(hand: LongGameHand, loadout: readonly LongGamePickId[], boss: LongGameBoss | null = null): LongGameVerdict {
  const { steps, total } = handBanking({ boss, loadout, heroStack: 1000 }, hand);
  return { hand, steps, banked: Math.max(0, total), total: Math.max(0, total), cleared: false, wonNow: false, shattered: false, rivalWord: null };
}

test("names a pick and its line from the catalogue, powers and run-only picks alike", () => {
  expect(pickTitle("cash_in")).toBe(RUN_PICKS.cash_in.title);
  expect(pickLine("hooked")).toBe(RUN_PICKS.hooked.description);
  expect(pickTitle("vowel_magnet")).toBeTruthy();
  expect(pickLine("vowel_magnet")).toBeTruthy();
});

test("lists the engine's steps in order with two picks triggering, and adds up to what banked", () => {
  const settled = verdict(HAND, ["stone", "pocket_bonus", "cash_in"]);
  const breakdown = bankBreakdown(settled, { boss: null }, "The Rival");
  expect(breakdown.lines.map((line) => line.label)).toEqual(["Word", "Stone", "Pocket Bonus", "Cash In"]);
  expect(breakdown.lines.map((line) => line.points)).toEqual(settled.steps.map((step) => step.points));
  expect(breakdown.lines.reduce((sum, line) => sum + line.points, 0)).toBe(breakdown.banked);
  expect(breakdown.why).toBeNull();
  expect(breakdown.floored).toBe(false);
});

test("says why a hand banked nothing", () => {
  const rival = "The Rival";
  expect(bankBreakdown(verdict({ ...HAND, end: "hero-folded", won: false, score: 0 }, []), { boss: null }, rival).why).toMatch(/You folded/);
  expect(bankBreakdown(verdict({ ...HAND, end: "rival-folded", score: 0 }, []), { boss: null }, rival).why).toMatch(/The Rival folded/);
  expect(bankBreakdown(verdict({ ...HAND, won: false }, []), { boss: null }, rival).why).toMatch(/Lost the showdown/);
  expect(bankBreakdown(verdict({ ...HAND, score: 0, stonePoints: 0 }, []), { boss: null }, rival).why).toMatch(/No word scored/);
  const boss = { id: "professor", rule: "both-private-tiles" } as const;
  const broke = bankBreakdown(verdict({ ...HAND, privateTilesUsed: 1 }, [], boss), { boss }, rival);
  expect(broke.why).toBe(BOSS_RULES["both-private-tiles"].broken);
  expect(broke.banked).toBe(0);
});

test("flags a loss the table's floor of 0 absorbed", () => {
  const settled = verdict({ ...HAND, won: false }, ["devils_bet"]);
  const breakdown = bankBreakdown(settled, { boss: null }, "The Rival");
  expect(breakdown.lines.map((line) => line.label)).toEqual(["Word", "Devil's Bet"]);
  expect(breakdown.floored).toBe(true);
  expect(breakdown.banked).toBe(0);
});
