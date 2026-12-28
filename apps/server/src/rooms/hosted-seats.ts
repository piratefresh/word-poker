import type { MikroORM } from "@mikro-orm/postgresql";
import { MAX_SEATS, hostedSeatName, isHostedCpu, type OfflineAction } from "@wordpoker/contracts";
import { saveHostedLineup, type HostedEntry, type HostedPlan, type HostedStack } from "@wordpoker/db";
import {
  KNOCKOUT_STARTING_STACK, SEATED, chooseBotPower, decideBotPowerUse, decideBotWord, decideOfflineMove,
  type OfflineState, type SeatPresence,
} from "@wordpoker/game-rules";

/** A CPU has a stack and a place on the felt, never an account, Wallet or socket. */
export interface TablePlayer {
  readonly playerId: string;
  readonly seat: number;
  publicName: string;
  connected: boolean;
  present: boolean;
  tableStack: number;
  ready: boolean;
  seenResults: boolean;
  presence: SeatPresence;
}

export const HOSTED_ARRIVAL_MS = 60_000;

export class HostedSeats {
  readonly waiting = new Map<string, HostedEntry>();
  readonly cpus = new Map<string, TablePlayer>();
  readonly arrivalDeadline: number;
  closesAt = 0;
  closing = false;
  started = false;
  nextMoveAt = 0;
  private previous = "";
  private writes = 0;
  private retry = false;
  private saving = Promise.resolve();
  lost = false;
  heartbeatAt = 0;

  constructor(readonly orm: MikroORM, readonly plan: HostedPlan, now: number) {
    for (const entry of plan.entries) this.waiting.set(entry.userId, entry);
    // Allow time for the start push, app resume, authentication and a socket handshake.
    this.arrivalDeadline = now + HOSTED_ARRIVAL_MS;
  }

  /** Only lineup changes, settled stacks and a 15-second heartbeat go to Postgres. */
  save(roomId: string, players: HostedStack[], joinable: boolean, now: number): void {
    if (this.lost) return;
    for (const entry of this.waiting.values()) players.push({ ...entry, amount: this.plan.buyIn });
    const played = this.started;
    const next = JSON.stringify([players, played, joinable]);
    if (this.previous === next && now < this.heartbeatAt) return;
    this.previous = next;
    this.heartbeatAt = now + 15_000;
    this.writes++;
    this.saving = this.saving.then(async () => {
      if (this.lost) return;
      const active = await saveHostedLineup(this.orm, roomId, players, played, joinable);
      this.lost = !active;
      this.retry = false;
    }).catch((error) => {
      this.retry = true;
      this.heartbeatAt = now + 2_000;
      console.error("hosted: lineup write failed", error);
    }).finally(() => { this.writes--; });
  }

  get pending(): boolean {
    return this.writes > 0 || this.retry;
  }

  idle(): Promise<void> {
    return this.saving;
  }

  /** Keep the deadline across patches, including a reconnect. A new opponent cancels it. */
  updateClosingTime(waiting: boolean, seated: readonly TablePlayer[], now: number): void {
    const alone = seated.length === 1 && !isHostedCpu(seated[0]!.playerId);
    this.closesAt = this.started && waiting && alone ? this.closesAt || now + 60_000 : 0;
  }

  /** Pay only on an explicit, matching seat purchase. A room link alone can never buy in. */
  canPurchase(options: unknown): boolean {
    // A Knockout is one entry, bought before the start (§41): no seat is sold once it plays.
    if (!this.started || this.plan.format === "knockout" || !options || typeof options !== "object") return false;
    const input = options as Record<string, unknown>;
    return input.hostedTableId === this.plan.id && input.buyIn === this.plan.buyIn &&
      (this.plan.code === null || input.code === this.plan.code);
  }

  /** Fund the initial empty seats exactly once. Never replenish a busted or replaced CPU. */
  start(humans: readonly TablePlayer[], now: number): void {
    if (this.started || this.waiting.size > 0 || humans.length === 0) return;
    this.started = true;
    this.nextMoveAt = now + 850;
    for (let seat = 0; seat < MAX_SEATS; seat++) {
      if (humans.some((player) => player.seat === seat)) continue;
      const playerId = `cpu:${seat + 1}`;
      this.cpus.set(playerId, {
        playerId, seat, publicName: hostedSeatName(playerId, seat),
        tableStack: this.plan.format === "knockout" ? KNOCKOUT_STARTING_STACK : this.plan.buyIn,
        connected: true, present: true, ready: true, seenResults: true, presence: SEATED,
      });
    }
  }

  /** Prefer a genuinely vacant seat. Keep the CPU until the Wallet answers. */
  availableSeat(humans: readonly TablePlayer[]): number | null {
    const free = Array.from({ length: MAX_SEATS }, (_, seat) => seat)
      .filter((seat) => !humans.some((player) => player.seat === seat));
    const cpuSeats = new Set([...this.cpus.values()].filter((cpu) => cpu.tableStack > 0).map((cpu) => cpu.seat));
    return free.find((seat) => !cpuSeats.has(seat)) ?? free[0] ?? null;
  }

  removeCpu(seat: number): void {
    this.cpus.delete(`cpu:${seat + 1}`);
  }

  /** The room drives the same one-step policy as offline, on the authoritative clock. */
  nextMove(game: OfflineState, now: number): OfflineAction | null {
    if (!this.cpus.size || now < this.nextMoveAt || game.phase === "payout") return null;
    this.nextMoveAt = now + 850;
    const draw = game.powers?.draw;
    if (draw?.status === "open") {
      if (now >= draw.endsAtMs) return null;
      const slot = draw.slots.find((item) => isHostedCpu(item.playerId) && item.picked === null);
      return slot ? { type: "pickPower", playerId: slot.playerId, powerUpId: chooseBotPower(game, slot.playerId) } : null;
    }
    if (now >= game.endsAtMs) return null;
    if (game.wordWindow?.status === "open") {
      for (const slot of game.wordWindow.slots) {
        if (!isHostedCpu(slot.playerId) || slot.status !== "drafting") continue;
        const use = decideBotPowerUse(game, slot.playerId, now);
        if (use) return { type: "usePowerUp", playerId: slot.playerId, ...use };
        const submission = decideBotWord(game, slot.seat);
        if (submission) return { type: "confirmWord", playerId: slot.playerId, submission };
      }
      return null;
    }
    const actor = game.toActIndex === null ? undefined : game.seats[game.toActIndex];
    if (!actor || !isHostedCpu(actor.id) || !game.betting) return null;
    const use = decideBotPowerUse(game, actor.id, now);
    return use ? { type: "usePowerUp", playerId: actor.id, ...use } : decideOfflineMove(game, actor.id);
  }
}
