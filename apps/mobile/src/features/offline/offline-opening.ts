import type { PlayerId } from "@wordpoker/contracts";
import { dealHand } from "@wordpoker/game-rules";

import { randomSeed } from "./offline-seed";

/** The hero always sits in this seat; the bots fill the rest. */
export const HERO_ID: PlayerId = "hero";

/**
 * The slice's roster. Names are fixed: there is no lobby and nobody to invite yet.
 *
 * The hero is a guest rather than "You" because the felt prints its own "· YOU" badge
 * beside the name of whoever holds `isHero` — naming the seat that same word would put
 * it on the felt twice.
 */
export const ROSTER: readonly { id: PlayerId; name: string }[] = [
  { id: HERO_ID, name: "Guest" },
  { id: "ellis", name: "Ellis" },
  { id: "jay", name: "Jay" },
  { id: "mira", name: "Mira" },
];

/** Preview the same seeded deal as openTable, without starting a session or any turn clocks. */
export function offlineOpening(seed = randomSeed()) {
  const { privateTiles } = dealHand({ seed, playerCount: ROSTER.length });
  return { seed, tile: privateTiles[0][0] };
}
