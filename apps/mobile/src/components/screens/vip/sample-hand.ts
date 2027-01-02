/**
 * sample-hand.ts — what a made-up hand would pay this player, for the "How to earn" list. Every
 * number comes from `@wordpoker/game-rules`; nothing here awards a point.
 */

import type { VipHandFacts } from "@wordpoker/contracts";
import { VIP_BET_CAP, VIP_COINS_PER_BET_POINT, applyVipEarn, vipPointsForHand } from "@wordpoker/game-rules";

export interface SampleHand {
  readonly letters: number;
  readonly everyTile: boolean;
  readonly bestWord: boolean;
  readonly coins: number;
  readonly allIn: boolean;
}

/** A word of each length that pays differently; the last stands for "8 or more". */
export const SAMPLE_WORDS: Readonly<Record<number, string>> = { 4: "PLAY", 5: "PLAYS", 6: "PLAYER", 7: "PLAYERS", 8: "PLAYTIME" };
export const SAMPLE_LETTERS = Object.keys(SAMPLE_WORDS).map(Number);

/** Bets worth a tenth, a fifth … all of the hand's bet cap; the last stands for "or more". */
export const SAMPLE_BETS = [0.1, 0.2, 0.4, 0.6, 1].map((share) => Math.round(VIP_BET_CAP * share) * VIP_COINS_PER_BET_POINT);

export const FIRST_SAMPLE: SampleHand = { letters: 6, everyTile: false, bestWord: false, coins: SAMPLE_BETS[1] ?? 0, allIn: false };

const NOTHING: VipHandFacts = {
  completed: false,
  showdown: true,
  wordLength: 0,
  usedEveryTile: false,
  bestWord: false,
  committed: 0,
  wonAllIn: false,
  handInSession: 0,
  betting: true,
};

/** Points `facts` pay at `tier`, with a full day's play points still to earn. */
export function samplePays(tier: number, facts: Partial<VipHandFacts>): number {
  return applyVipEarn(vipPointsForHand({ ...NOTHING, ...facts }), tier, 0).added;
}

export function wordPays(tier: number, hand: Pick<SampleHand, "letters" | "everyTile" | "bestWord">): number {
  return samplePays(tier, { wordLength: hand.letters, usedEveryTile: hand.everyTile, bestWord: hand.bestWord });
}

export function betPays(tier: number, hand: Pick<SampleHand, "coins" | "allIn">): number {
  return samplePays(tier, { committed: hand.coins, wonAllIn: hand.allIn });
}
