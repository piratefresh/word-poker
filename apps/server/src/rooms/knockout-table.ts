import { isHostedCpu, type KnockoutStanding } from "@wordpoker/contracts";
import {
  KNOCKOUT_HANDS_PER_LEVEL, knockOutAfterHand, knockoutBlinds, knockoutEarns, knockoutOver, knockoutPrizes, leaveKnockout,
  placeByStack, stillIn, type KnockoutPlaces,
} from "@wordpoker/game-rules";

type Stacks = Readonly<Record<string, number>>;

const isHuman = (id: string) => !isHostedCpu(id);

/**
 * One hosted Knockout Sit & Go's progress (formats §41): hands dealt, places and, once it is
 * over, prizes. The room reports what happened; the pure engine in `game-rules` decides.
 */
export class KnockoutTable {
  /** Every seat dealt into hand 1, in seat order. A human stays listed after leaving. */
  private entrants: { readonly id: string; readonly seat: number }[] = [];
  places: KnockoutPlaces = {};
  /** Hands dealt so far. */
  hand = 0;
  /** Coins won by each human; null until the game is over. */
  prizes: Record<string, number> | null = null;

  constructor(private readonly buyIn: number, private readonly split: readonly number[]) {}

  get begun(): boolean {
    return this.entrants.length > 0;
  }

  get over(): boolean {
    return this.prizes !== null;
  }

  /** The checked-in humans' buy-ins: nothing added, nothing taken. */
  get pool(): number {
    return this.buyIn * this.ids.filter(isHuman).length;
  }

  /** Whether its hands earn XP, quests and VIP Points: false with one human (STO-1325). */
  get earns(): boolean {
    return knockoutEarns(this.ids.filter(isHuman).length);
  }

  private get ids(): string[] {
    return this.entrants.map((entrant) => entrant.id);
  }

  begin(seats: readonly { readonly playerId: string; readonly seat: number }[]): void {
    this.entrants = seats.map((seat) => ({ id: seat.playerId, seat: seat.seat })).sort((a, b) => a.seat - b.seat);
  }

  /** Still playing: dealt into the next hand. */
  isIn(id: string): boolean {
    return this.places[id] === undefined;
  }

  stillIn(): string[] {
    return stillIn(this.places, this.ids);
  }

  /** The next hand's blinds; counts it as dealt. */
  deal(): { smallBlind: number; bigBlind: number } {
    this.hand += 1;
    return knockoutBlinds(this.hand);
  }

  /** A hand paid out. True when that ended the game. */
  settled(startStacks: Stacks, endStacks: Stacks): boolean {
    if (this.over) return false;
    this.places = knockOutAfterHand(this.places, this.ids, startStacks, endStacks);
    return this.endIfOver(endStacks);
  }

  /** A player left: knocked out at once. True when that ended the game. */
  leave(id: string, stacks: Stacks): boolean {
    if (this.over) return false;
    this.places = leaveKnockout(this.places, this.ids, id);
    return this.endIfOver(stacks);
  }

  /** Ends the game now: the seats still in are placed by stack, and prizes are fixed. */
  end(stacks: Stacks): void {
    if (this.over) return;
    this.places = placeByStack(this.places, this.ids, stacks);
    this.prizes = knockoutPrizes(this.pool, this.split, this.ids, this.places, isHuman);
  }

  private endIfOver(stacks: Stacks): boolean {
    if (knockoutOver(this.places, this.ids, isHuman)) this.end(stacks);
    return this.over;
  }

  standing(name: (id: string, seat: number) => string): KnockoutStanding {
    const blinds = knockoutBlinds(this.hand);
    return {
      hand: this.hand,
      ...blinds,
      nextLevelAtHand: Math.ceil(Math.max(1, this.hand) / KNOCKOUT_HANDS_PER_LEVEL) * KNOCKOUT_HANDS_PER_LEVEL + 1,
      pool: this.pool,
      earns: this.earns,
      split: [...this.split],
      places: this.entrants
        .filter(({ id }) => !this.isIn(id))
        .map(({ id, seat }) => ({
          seat, name: name(id, seat), place: this.places[id]!,
          prize: isHuman(id) ? this.prizes?.[id] ?? null : null,
        }))
        .sort((a, b) => a.place - b.place || a.seat - b.seat),
      over: this.over,
    };
  }
}
