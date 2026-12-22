/**
 * Knockout Sit & Go (formats §41, STO-1319): one table, a fixed starting stack, blinds that rise
 * by hands dealt, seats knocked out at zero, and a prize pool split by finishing place among the
 * human seats only.
 *
 * Pure: the room tells it what happened (stacks, leaves, disconnects); it answers with places,
 * blinds and prizes.
 */

import type { PlayerId } from "@wordpoker/contracts";

/** Every seat, human or CPU, starts on this many tournament chips, whatever the buy-in. */
export const KNOCKOUT_STARTING_STACK = 1_000;
/** Blinds rise every this many hands dealt. */
export const KNOCKOUT_HANDS_PER_LEVEL = 4;

/**
 * Whether a Knockout's hands earn XP, quest progress and VIP Points (STO-1325). With one human
 * the only buy-in comes back as the prize, so the game is free to play and earns nothing.
 */
export function knockoutEarns(humans: number): boolean {
  return humans >= 2;
}
/** §41's level table; past the last level each level doubles the one before. */
const LEVELS: readonly (readonly [number, number])[] = [[10, 20], [25, 50], [50, 100], [100, 200], [200, 400]];

/** The blinds for the `hand`-th hand dealt (1-based). */
export function knockoutBlinds(hand: number): { smallBlind: number; bigBlind: number } {
  const level = Math.floor((Math.max(1, hand) - 1) / KNOCKOUT_HANDS_PER_LEVEL);
  const last = LEVELS.length - 1;
  const [small, big] = LEVELS[Math.min(level, last)]!;
  const doubling = 2 ** Math.max(0, level - last);
  return { smallBlind: small * doubling, bigBlind: big * doubling };
}

/**
 * Finishing places so far. Place 1 is the winner. Seats that share places all hold the best
 * place of their group, so two seats sharing 3rd and 4th both hold 3.
 */
export type KnockoutPlaces = Readonly<Record<PlayerId, number>>;

/** The seats in `seats` still in the game. */
export function stillIn(places: KnockoutPlaces, seats: readonly PlayerId[]): PlayerId[] {
  return seats.filter((id) => places[id] === undefined);
}

/**
 * Places `out` (all still in) in the lowest places open, ordered by `rank` largest first. Seats
 * with equal rank share places.
 */
function placeLowest(
  places: KnockoutPlaces,
  seats: readonly PlayerId[],
  out: readonly PlayerId[],
  rank: (id: PlayerId) => number,
): KnockoutPlaces {
  if (out.length === 0) return places;
  const first = stillIn(places, seats).length - out.length + 1;
  const sorted = [...out].sort((a, b) => rank(b) - rank(a));
  const next: Record<PlayerId, number> = { ...places };
  sorted.forEach((id, index) => {
    const tiedAbove = index > 0 && rank(sorted[index - 1]!) === rank(id);
    next[id] = tiedAbove ? next[sorted[index - 1]!]! : first + index;
  });
  return next;
}

/**
 * A hand paid out: every seat still in whose stack is now zero is knocked out. Seats knocked
 * out on the same hand are placed by the stack they started that hand with.
 */
export function knockOutAfterHand(
  places: KnockoutPlaces,
  seats: readonly PlayerId[],
  startStacks: Readonly<Record<PlayerId, number>>,
  endStacks: Readonly<Record<PlayerId, number>>,
): KnockoutPlaces {
  const busted = stillIn(places, seats).filter((id) => (endStacks[id] ?? 0) <= 0);
  return placeLowest(places, seats, busted, (id) => startStacks[id] ?? 0);
}

/** A player left: knocked out at once in the lowest place still open. */
export function leaveKnockout(places: KnockoutPlaces, seats: readonly PlayerId[], id: PlayerId): KnockoutPlaces {
  return places[id] === undefined ? placeLowest(places, seats, [id], () => 0) : places;
}

/** Ends the game now: the seats still in are placed by stack, largest first. */
export function placeByStack(
  places: KnockoutPlaces,
  seats: readonly PlayerId[],
  stacks: Readonly<Record<PlayerId, number>>,
): KnockoutPlaces {
  return placeLowest(places, seats, stillIn(places, seats), (id) => stacks[id] ?? 0);
}

/** One seat is left, or no human is: CPUs do not play on among themselves. */
export function knockoutOver(
  places: KnockoutPlaces,
  seats: readonly PlayerId[],
  isHuman: (id: PlayerId) => boolean,
): boolean {
  const left = stillIn(places, seats);
  return left.length <= 1 || !left.some(isHuman);
}

/**
 * Coins won by each human seat. `seats` is in seat order (the tie-break for an odd Coin);
 * `places` must place every seat. CPUs never take a prize: paid places count humans only, and
 * shares no human claims are divided among the paid humans in proportion to their own shares.
 */
export function knockoutPrizes(
  pool: number,
  split: readonly number[],
  seats: readonly PlayerId[],
  places: KnockoutPlaces,
  isHuman: (id: PlayerId) => boolean,
): Record<PlayerId, number> {
  const humans = seats.filter(isHuman);
  const prizes: Record<PlayerId, number> = Object.fromEntries(humans.map((id) => [id, 0]));
  if (pool <= 0 || humans.length === 0) return prizes;

  // Humans grouped by shared place, best first; each group covers the next ranks among humans.
  const groups: PlayerId[][] = [];
  for (const id of [...humans].sort((a, b) => places[a]! - places[b]!)) {
    const last = groups[groups.length - 1];
    if (last && places[last[0]!] === places[id]) last.push(id);
    else groups.push([id]);
  }

  const paid = split.slice(0, humans.length);
  const claimed = paid.reduce((sum, share) => sum + share, 0);
  const shares = paid.map((share) => Math.floor((pool * share) / claimed));
  shares[0]! += pool - shares.reduce((sum, coins) => sum + coins, 0);

  let rank = 0;
  for (const group of groups) {
    const total = shares.slice(rank, rank + group.length).reduce((sum, coins) => sum + coins, 0);
    rank += group.length;
    const each = Math.floor(total / group.length);
    // Seat order breaks the odd Coin: `group` keeps `humans`' seat order within a place.
    group.forEach((id, index) => { prizes[id] = each + (index < total - each * group.length ? 1 : 0); });
  }
  return prizes;
}
