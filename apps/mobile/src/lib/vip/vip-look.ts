/**
 * vip-look.ts — how a VIP tier looks in the app (STO-1170): one color per tier, the ladder's
 * order from `VIP_TIERS`. The design is the chip case prototype on STO-1382.
 */

import { VIP_PURCHASE_POINTS, VIP_TIERS, vipTier } from "@wordpoker/game-rules";
import { COIN_PACK_IDS, isCoinPackId } from "@wordpoker/contracts";

const TIER_COLORS = ["#9aa3bb", "#6cc48c", "#f0c04e", "#ee8a46", "#5ab0ec", "#b47ff0", "#ff6b7d"] as const;
/** The same colors a quarter of the way to white, for small type on the case's dark purple. */
const TIER_INKS = ["#b3bacc", "#91d3a9", "#f4d07a", "#f2a774", "#83c4f1", "#c79ff4", "#ff909e"] as const;

/** What a tier adds besides coins, in `VIP_TIERS` order. */
export const VIP_PERKS = ["", "", "Gold name tag", "1 free Swap a day", "Card back and felt", "Monthly VIP tournament", "Priority support"] as const;

/** One color per way of earning points. */
export const VIP_EARN_COLORS = { play: "#7fd39a", word: "#f7d77a", bet: "#ff9f7a", buy: "#7fc4ff" } as const;

/** The tier's own color, used for its chip, diamond and name. */
export function tierColor(tier: number): string {
  return TIER_COLORS[tier] ?? TIER_COLORS[0];
}

/** `tierColor` for small text. */
export function tierInk(tier: number): string {
  return TIER_INKS[tier] ?? TIER_INKS[0];
}

/** "Card Shark" → "CARD SHARK", the arcade face every tier name is set in. */
export function tierLabel(tier: number): string {
  return (VIP_TIERS[tier] ?? vipTier(0)).name.toUpperCase();
}

/** VIP Points a coin pack gives, or 0 for a product that isn't one. */
export function packVipPoints(productId: string): number {
  return isCoinPackId(productId) ? VIP_PURCHASE_POINTS[productId] : 0;
}

/**
 * The packs as `docs/rules/loyalty.md` §47.1 lists them. The coins a pack really grants are
 * RevenueCat's catalog data; STO-1386 reads them from there.
 */
const PACK_COINS = { coins_small: 100, coins_medium: 1_000, coins_large: 10_000 } as const;
export const VIP_PACKS = COIN_PACK_IDS.map((id) => ({ coins: PACK_COINS[id], points: VIP_PURCHASE_POINTS[id] }));
