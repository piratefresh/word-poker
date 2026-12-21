/**
 * index.ts — the Wallet's server side (STO-346).
 *
 * Server-only: it holds RevenueCat's secret key. The app's API routes and `apps/server` import it;
 * client code never does (`scripts/check-boundaries.mjs` enforces that).
 */

export { adRewardsLeft, enforceAdRewardCap, type AdRewardDeps } from "./ad-rewards";
export {
  CATALOG_TTL_MS,
  clearCatalogCache,
  coinCatalog,
  type CatalogDeps,
} from "./catalog";
export {
  EconomyNotConfiguredError,
  InsufficientCoinsError,
  RevenueCatError,
  createRevenueCatClient,
  revenueCat,
  type CoinGrant,
  type RevenueCatClient,
  type RevenueCatClientOptions,
} from "./revenuecat";
export {
  applyWalletChange,
  applyPendingWalletChange,
  deleteWallet,
  getCoinBalance,
  grantWelcome,
  retryPending,
  type WalletChangeExtras,
  type WalletChangeResult,
  type WalletDeps,
  type WalletStore,
} from "./wallet";
export {
  claimQuestHand,
  claimStoryReward,
  creditDailyStreak,
  payCompletedQuests,
  payReferral,
  streakLength,
  type QuestStore,
  type ReferralStore,
  type RewardsDeps,
  type StoryRewardOutcome,
} from "./rewards";
export {
  buyTileSet,
  equipTileSet,
  readTileSets,
  type TileSetDeps,
  type TileSetOutcome,
  type TileSetStore,
} from "./tile-sets";
export {
  awardVipHand,
  awardVipMatch,
  awardVipPurchase,
  creditVipDaily,
  payVipTierUps,
  vipDay,
  vipState,
  type VipDeps,
  type VipStore,
} from "./vip";
export { CURRENCY_EVENT_TYPE, parseCurrencyEvent, type ParsedWebhook } from "./webhook";
