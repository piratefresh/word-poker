import { isPowerUpDealMode, type PowerUpDealMode } from "./powers";
import { MAX_SEATS, ROOM_NAME_MAX_LENGTH } from "./rooms";

export const HOSTED_BUY_INS = [100, 250, 500, 1_000, 2_500] as const;
export const CHECK_IN_MS = 10 * 60_000;
/** §29: nobody joined the last player within a minute. */
export const HOSTED_CLOSED_CODE = 4404;
/** §41: the Knockout is over and its final standing has been up for a minute. */
export const KNOCKOUT_OVER_CODE = 4405;
/** §41: how long a finished Knockout stays open so every seat sees the final standing. */
export const KNOCKOUT_OVER_HOLD_MS = 60_000;
export const HOSTED_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const HOSTED_CODE_LENGTH = 8;

/** Colyseus session IDs never contain a colon. The room alone assigns these identities. */
export function isHostedCpu(playerId: string): boolean {
  return playerId.startsWith("cpu:");
}

export function hostedSeatName(playerId: string, seat: number): string {
  return isHostedCpu(playerId) ? `CPU ${playerId.slice(4)}` : `Seat ${seat + 1}`;
}

/** A hosted table is a cash game, or a Knockout Sit & Go (formats §41). */
export type HostedFormat = "cash" | "knockout";

/** The host's prize split presets for a Knockout, in percent of the pool by paid place (§41). */
export const PRIZE_SPLIT_PRESETS = {
  "winner-takes-all": [100],
  "70-30": [70, 30],
  "50-30-20": [50, 30, 20],
} as const satisfies Record<string, readonly number[]>;
export const DEFAULT_PRIZE_SPLIT: readonly number[] = PRIZE_SPLIT_PRESETS["50-30-20"];

/** One to four whole, positive percentages, by paid place, that add up to 100. */
export function isPrizeSplit(value: unknown): value is readonly number[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= MAX_SEATS &&
    value.every((share) => Number.isSafeInteger(share) && share > 0) &&
    value.reduce((sum: number, share: number) => sum + share, 0) === 100;
}

/**
 * A Knockout's public standing, broadcast whenever it changes (STO-1321, STO-1324). `places`
 * lists every seat that has a finishing place: knocked-out seats during play, every seat once
 * `over`. `prize` is the Coins won, null for a CPU (CPUs never take a prize).
 */
export interface KnockoutStanding {
  /** Hands dealt so far. */
  readonly hand: number;
  readonly smallBlind: number;
  readonly bigBlind: number;
  /** The first hand of the next blind level. */
  readonly nextLevelAtHand: number;
  /** The checked-in humans' buy-ins, in Coins. */
  readonly pool: number;
  /** Whether this Knockout's hands earn XP, quest progress and VIP Points: two or more humans (STO-1325). */
  readonly earns: boolean;
  readonly split: readonly number[];
  readonly places: readonly {
    readonly seat: number;
    readonly name: string;
    readonly place: number;
    readonly prize: number | null;
  }[];
  readonly over: boolean;
}

export interface HostedTableOptions {
  readonly name: string;
  /** ISO UTC, as returned by Date.toISOString(). */
  readonly startsAt: string;
  readonly buyIn: (typeof HOSTED_BUY_INS)[number];
  readonly visibility: "public" | "private";
  readonly deal: PowerUpDealMode;
  readonly format: HostedFormat;
  /** A Knockout's prize split; empty for a cash table. */
  readonly split: readonly number[];
}

export interface HostedSeat {
  readonly seat: number;
  readonly name: string;
  readonly mine: boolean;
  readonly checkedIn: boolean;
  readonly pending: boolean;
}

/** No account IDs, Wallet refs or private invite codes for other tables cross this boundary. */
export interface HostedTable extends HostedTableOptions {
  readonly id: string;
  readonly hostName: string | null;
  readonly hosting: boolean;
  readonly code: string | null;
  readonly status: "scheduled" | "open" | "done" | "cancelled";
  readonly roomId: string | null;
  readonly joinable: boolean;
  readonly cpuSeats: readonly number[];
  readonly seats: readonly HostedSeat[];
  readonly interestedCount: number;
  readonly interested: boolean;
  /** Per-table preference, independent of the account's notification setting and devices. */
  readonly reminder: boolean;
  readonly pushStatus: "muted" | "no-device" | "enabled";
  readonly pending: boolean;
  /** The viewer's registration version. A late retry cannot purchase or release a later seat. */
  readonly version: number;
}

export type HostedSignupRequest = {
  readonly tableId: string;
  readonly code?: string;
} & (
  | { readonly action: "interested"; readonly interested: boolean }
  | { readonly action: "reminder"; readonly reminder: boolean }
  | { readonly action: "register" | "unregister" | "check-in"; readonly version: number }
);

export function hostedTableWindow(startsAt: string, now: number): "upcoming" | "check-in" | "started" {
  const remaining = Date.parse(startsAt) - now;
  if (remaining <= 0) return "started";
  return remaining <= CHECK_IN_MS ? "check-in" : "upcoming";
}

export function isHostedCode(value: unknown): value is string {
  return typeof value === "string" && value.length === HOSTED_CODE_LENGTH &&
    [...value].every((char) => HOSTED_CODE_ALPHABET.includes(char));
}

export function isHostedId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
}

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isHostedSignupRequest(value: unknown): value is HostedSignupRequest {
  if (!value || typeof value !== "object") return false;
  const input = value as Record<string, unknown>;
  if (!isHostedId(input.tableId) || (input.code !== undefined && !isHostedCode(input.code))) return false;
  if (input.action === "interested") return typeof input.interested === "boolean";
  if (input.action === "reminder") return typeof input.reminder === "boolean";
  return (input.action === "register" || input.action === "unregister" || input.action === "check-in") &&
    count(input.version);
}

function isStake(value: unknown): value is HostedTableOptions["buyIn"] {
  return HOSTED_BUY_INS.some((stake) => stake === value);
}

function isStart(value: unknown): value is string {
  if (typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{3}Z$/.test(value) ||
    !Number.isFinite(Date.parse(value))) return false;
  // Date.parse normalizes February 30 into March. Keep the day inside its original month.
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  return Date.UTC(year, month - 1, day) < Date.UTC(year, month, 1);
}

export function validateHostedTable(value: unknown, now: number):
  | { ok: true; options: HostedTableOptions }
  | { ok: false; error: string } {
  const input = (value ?? {}) as Record<string, unknown>;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const { startsAt, buyIn, visibility, deal } = input;
  const format = input.format ?? "cash";
  if (!name || name.length > ROOM_NAME_MAX_LENGTH || /[\u0000-\u001f]/.test(name)) {
    return { ok: false, error: `Give the table a name up to ${ROOM_NAME_MAX_LENGTH} characters long.` };
  }
  if (!isStart(startsAt)) {
    return { ok: false, error: "Choose a valid day and time." };
  }
  if (Date.parse(startsAt) <= now) return { ok: false, error: "Choose a start time in the future." };
  if (!isStake(buyIn)) return { ok: false, error: "Choose a hosted buy-in." };
  if (visibility !== "public" && visibility !== "private") return { ok: false, error: "Choose Public or Private." };
  if (!isPowerUpDealMode(deal)) return { ok: false, error: "Choose Classic or Wild." };
  if (format !== "cash" && format !== "knockout") return { ok: false, error: "Choose Cash table or Knockout." };
  if (format === "knockout" && !isPrizeSplit(input.split)) {
    return { ok: false, error: "The prize split must add up to 100%." };
  }
  const split = format === "knockout" ? [...(input.split as readonly number[])] : [];
  return { ok: true, options: { name, startsAt, buyIn, visibility, deal, format, split } };
}

function isSeat(value: unknown): value is HostedSeat {
  if (!value || typeof value !== "object") return false;
  const seat = value as Partial<HostedSeat>;
  return count(seat.seat) && seat.seat < MAX_SEATS && typeof seat.name === "string" &&
    typeof seat.mine === "boolean" && typeof seat.checkedIn === "boolean" && typeof seat.pending === "boolean";
}

export function isHostedTable(value: unknown): value is HostedTable {
  if (!value || typeof value !== "object" || !validateHostedTable(value, -Infinity).ok) return false;
  const table = value as Partial<HostedTable>;
  return isHostedId(table.id) && (table.hostName === null || typeof table.hostName === "string") &&
    typeof table.joinable === "boolean" && Array.isArray(table.cpuSeats) &&
    table.cpuSeats.every((seat) => count(seat) && seat < MAX_SEATS) &&
    new Set(table.cpuSeats).size === table.cpuSeats.length &&
    typeof table.hosting === "boolean" && (table.code === null || isHostedCode(table.code)) &&
    (table.status === "scheduled" || table.status === "open" || table.status === "done" || table.status === "cancelled") &&
    (table.roomId === null || typeof table.roomId === "string") &&
    Array.isArray(table.seats) && table.seats.length <= MAX_SEATS && table.seats.every(isSeat) &&
    !table.seats.some((seat) => table.cpuSeats?.includes(seat.seat)) &&
    new Set(table.seats.map((seat) => seat.seat)).size === table.seats.length &&
    count(table.interestedCount) && typeof table.interested === "boolean" &&
    typeof table.reminder === "boolean" &&
    (table.pushStatus === "muted" || table.pushStatus === "no-device" || table.pushStatus === "enabled") &&
    typeof table.pending === "boolean" && count(table.version);
}
