/**
 * vip-art.ts — the VIP Club's still artwork (STO-1384), rendered from the chip case prototype on
 * STO-1382. Everything here is decoration: words, controls and numbers are always real views.
 */

/** One chip and one perk prop per tier, in `VIP_TIERS` order. */
export const CHIP_ART = [
  require("@/assets/images/ui/vip/chip-1.webp"),
  require("@/assets/images/ui/vip/chip-2.webp"),
  require("@/assets/images/ui/vip/chip-3.webp"),
  require("@/assets/images/ui/vip/chip-4.webp"),
  require("@/assets/images/ui/vip/chip-5.webp"),
  require("@/assets/images/ui/vip/chip-6.webp"),
  require("@/assets/images/ui/vip/chip-7.webp"),
] as const;

export const PERK_ART = [
  require("@/assets/images/ui/vip/perk-1.webp"),
  require("@/assets/images/ui/vip/perk-2.webp"),
  require("@/assets/images/ui/vip/perk-3.webp"),
  require("@/assets/images/ui/vip/perk-4.webp"),
  require("@/assets/images/ui/vip/perk-5.webp"),
  require("@/assets/images/ui/vip/perk-6.webp"),
  require("@/assets/images/ui/vip/perk-7.webp"),
] as const;

export const EARN_ART = {
  play: require("@/assets/images/ui/vip/earn-play.webp"),
  word: require("@/assets/images/ui/vip/earn-word.webp"),
  bet: require("@/assets/images/ui/vip/earn-bet.webp"),
  buy: require("@/assets/images/ui/vip/earn-buy.webp"),
} as const;

export const ROOM_ART = {
  drape: require("@/assets/images/ui/vip/drape.webp"),
  handle: require("@/assets/images/ui/vip/handle.webp"),
  hinge: require("@/assets/images/ui/vip/hinge.webp"),
  sign: require("@/assets/images/ui/vip/sign.webp"),
  valance: require("@/assets/images/ui/vip/valance.webp"),
  wall: require("@/assets/images/ui/vip/wall.webp"),
} as const;
