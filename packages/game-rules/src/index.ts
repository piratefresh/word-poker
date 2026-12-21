/** The pure, deterministic engine: no I/O, no framework, no ambient clock or randomness. */

export { LETTER_VALUES } from "./tiles/letters";
export type { Letter } from "./tiles/letters";
export { createRng, mixSeed } from "./core/rng";
export type { PowerSeedSalt } from "./core/rng";
export { weightedSampleWithoutReplacement } from "./core/sample";
export { COMMUNITY_TILE_COUNT, PRIVATE_TILES_PER_PLAYER, dealHand, shuffle } from "./tiles/deal";
export { fixedDeal } from "./tiles/fixed-deal";
export type { FixedDealSpec } from "./tiles/fixed-deal";
export { NotEnoughTilesError, TILE_BAG_SIZE, createTileBag, draw } from "./tiles/tiles";
export {
  CHOICE_TILE_PAIRS,
  DEFAULT_SPECIAL_TILES,
  NO_SPECIAL_TILES,
  TWO_LETTER_TILE_LIMIT,
  applySpecialTiles,
} from "./tiles/special-tiles";
export type { SpecialTilesConfig, SpecialTilesResult } from "./tiles/special-tiles";
export { evaluateWord, resolveSubmission, spellSubmission } from "./words/building";
export type { EvaluateWordOptions, ResolveSubmissionOptions, SubmissionResolution } from "./words/building";
export {
  DICTIONARIES,
  DictionaryArtifactError,
  createDictionary,
  loadDictionary,
} from "./words/dictionary";
export type {
  Dictionary,
  DictionaryArtifact,
  DictionaryInfo,
  DictionarySource,
} from "./words/dictionary";
export {
  DRAW_SEED_SALT,
  DrawPoolExhaustedError,
  NoContestantsError,
  rankShowdown,
  showdownDrawPool,
  showdownDrawValue,
} from "./money/showdown";
export type { RankShowdownOptions, ShowdownEntry } from "./money/showdown";
export { decideBotWord, decideOfflineMove, chooseOfflineWord } from "./bot/bot";
export { BOSS_IDS, BOSS_TELL, PRESSURE_FULL, bossStyle, bossTells, isBossId } from "./bot/boss";
export type { BossId, BossStyle, BossTell, TellKind } from "./bot/boss";
export type { ChooseWordOptions } from "./bot/bot";
export { bestWordToTeach, evaluateBestWord, topWords } from "./bot/bot-word";
export { RIVER_REVIEW_WORDS, riverReview } from "./words/river-review";
export type { BotWord } from "./bot/bot-word";
export {
  OFFLINE_TURN_MS,
  availableTiles,
  canUsePower,
  handSeed,
  reduce,
  revealedCount,
  startHand,
} from "./table/offline";
export {
  IDLE_TIMEOUTS_TO_SIT_OUT,
  NEXT_HAND_COUNTDOWN_MS,
  RESULTS_HOLD_MS,
  SAT_OUT_HANDS_TO_REMOVE,
  SEATED,
  afterDeal,
  afterOwnAction,
  afterTurnTimeout,
  chooseSitOut,
  dealtInNext,
  lineupOf,
  nextHandAt,
  nextHandCountdown,
  removedBeforeDeal,
} from "./table/continuous-play";
export type { SeatPresence } from "./table/continuous-play";
export {
  KNOCKOUT_HANDS_PER_LEVEL,
  KNOCKOUT_STARTING_STACK,
  knockOutAfterHand,
  knockoutBlinds,
  knockoutEarns,
  knockoutOver,
  knockoutPrizes,
  leaveKnockout,
  placeByStack,
  stillIn,
} from "./table/knockout";
export type { KnockoutPlaces } from "./table/knockout";
export {
  TUTORIAL_HERO,
  TUTORIAL_MAX_RAISE_TO,
  TUTORIAL_PLAYERS,
  TUTORIAL_RAISE_TO,
  TUTORIAL_SCRIPT,
  TUTORIAL_SEED,
  TUTORIAL_TARGET_WORD,
  TUTORIAL_VERSION,
  applyTutorialAction,
  nextScriptedAction,
  startTutorial,
  tutorialCheckpoint,
} from "./table/tutorial";
export type {
  StartTutorialOptions,
  TutorialApply,
  TutorialCheckpoint,
  TutorialDivergence,
  TutorialHeroMove,
  TutorialRun,
  TutorialStep,
} from "./table/tutorial";
export type {
  HandPowers,
  HandResult,
  OfflineSeat,
  OfflineStanding,
  OfflineState,
  StartHandOptions,
} from "./table/offline";
export { RULES_VERSION, replayHand, summarizeHand, verifyHandRecord } from "./table/replay";
export type {
  ReplayOutcome,
  ReplayRefusal,
  ReplayRefusalKind,
  ReplayRefused,
  ReplayVerified,
} from "./table/replay";
export {
  BettingRejectionError,
  OfflineActionError,
  PowerRejectionError,
  WordRejectionError,
} from "./core/errors";
export { drawOffers } from "./powers/power-draw";
export type { DrawSlot, HeldPower, PowerDraw } from "./powers/power-draw";
export { isSwappedTileId, swappedTileId } from "./powers/power-swap";
export { WORD_WINDOW_MS } from "./words/word-window";
export type { WordSlot, WordWindow } from "./words/word-window";
export { scoreWord } from "./words/scoring";
export { playedWord } from "./words/played-word";
export type { PlayedWord } from "./words/played-word";
export { awardChips, commitChips } from "./money/chips";
export type { ChipSeat, CommitResult } from "./money/chips";
export { DEFAULT_STAKES, applyBettingAction, bettingBounds, nextActor } from "./money/betting";
export type {
  BettingApply,
  BettingBounds,
  BettingRoundState,
  BettingSeatState,
  BettingStep,
  BettingStepStatus,
  Stakes,
} from "./money/betting";
export { buildLivePots, buildPots, resolvePayout, splitAward } from "./money/pots";
export type { JudgedSeat, PotContest, ResolvePayoutOptions, ResolvedPayout } from "./money/pots";
export { chooseBotPower, decideBotPowerUse } from "./bot/bot-power";
export { QUEST_CATALOG, applyQuestHand, emptyQuestProgress } from "./quests";
export type { QuestDefinition, QuestProgressEntry, QuestProgressMap } from "./quests";
export {
  LEVEL_REWARD_BASE,
  LEVEL_XP_BASE,
  XP_PER_HAND,
  XP_WIN_BONUS,
  levelForXp,
  levelReward,
  xpForHand,
  xpToReach,
} from "./xp";
export type { LevelStanding } from "./xp";
export {
  VIP_DAILY_PLAY_CAP,
  VIP_MATCH_MIN_HANDS,
  VIP_MATCH_POINTS,
  VIP_PURCHASE_POINTS,
  VIP_TIERS,
  applyVipEarn,
  vipPointsForHand,
  vipProgress,
  vipPurchaseBonus,
  vipStreakPoints,
  vipTier,
  vipTierFor,
  vipTierRewards,
  vipFactsFromReplay,
  vipWordLengthPoints,
} from "./vip";
export type { VipTier } from "./vip";
export { STORY_CHAPTERS, STORY_RULES, nodeStarGoals, nodeThreshold, storyChapter, storyNode } from "./story/chapters";
export type { StoryChapter, StoryNode, StoryNodeKind } from "./story/chapters";
export {
  EMPTY_STORY_PROGRESS,
  chapterRecord,
  chapterStars,
  chapterUnlocked,
  draftOffers,
  newPowers,
  nodeStars,
  nodeState,
  pickDraft,
  recordHand,
  seePowers,
  setLoadout,
  skipDraft,
} from "./story/chapter-run";
export type { ChapterRecord, HandOutcome, RecordedHand, StoryNodeState, StoryProgress } from "./story/chapter-run";
export { DEFAULT_SLOT_SPELLER_CONFIG, roundTarget } from "./slot-speller/config";
export type { LengthMultiplier, SlotCellConfig, SlotSpellerConfig, SlotTileRates } from "./slot-speller/config";
export { SLOT_POWERS, hasPower, powerCount } from "./slot-speller/powers";
export type { SlotPower, SlotPowerCounts, SlotPowerId, SlotPowerType } from "./slot-speller/powers";
export { hashSeed, slotRng } from "./slot-speller/seed";
export type { SlotSeedStream } from "./slot-speller/seed";
export { addWildBlanks, buildStrip, rowCount, stripTileId, windowAt } from "./slot-speller/reels";
export { addPermanentCell, cellAt, isSwapLocked, patternCell, rollCells } from "./slot-speller/cells";
export type { SlotCellKind, SlotPremiumCell } from "./slot-speller/cells";
export { createSlotRun } from "./slot-speller/state";
export type { SlotBestWord, SlotCell, SlotPhase, SlotShop, SlotSpellerState } from "./slot-speller/state";
export { canHold, holdLimit, movesPerSpin, nudge, spin, swap, toggleHold } from "./slot-speller/actions";
export type { NudgeDirection, SlotActionResult, SlotRejectionReason } from "./slot-speller/actions";
export { payLines } from "./slot-speller/lines";
export type { PayLine } from "./slot-speller/lines";
export { payLine } from "./slot-speller/pay-line";
export type { PayLineContext, SlotWord } from "./slot-speller/pay-line";
export { scoreSlotWord } from "./slot-speller/word-score";
export type { PlayedFace, SlotLetterScore, SlotWordBreakdown } from "./slot-speller/word-score";
export { evaluateSlotGrid, slotLines } from "./slot-speller/evaluate";
export type { SlotEvaluation } from "./slot-speller/evaluate";
export { buyExtraSpin, endRun, nextRound, pay } from "./slot-speller/run";
export type { SlotPayResult } from "./slot-speller/run";
export {
  addReelPrice,
  addRowPrice,
  buyPower,
  buyReel,
  buyRow,
  freeZigzagPairs,
  rerollPrice,
  rerollShop,
  rollShopStock,
} from "./slot-speller/shop";
