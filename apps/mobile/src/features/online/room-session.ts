/**
 * room-session.ts — the one table this device is sitting at.
 *
 * The lobby lists tables; this module is what happens after a tap: create one with a config,
 * join one by id, and hold the resulting room while a seat is held. It is one seat per device by
 * construction — a room counts connections, not identities, so a second join would take a second
 * seat rather than return to the first. The lobby's "you are already here" row, the seated screen
 * and a room deep link all read the same session through this module instead of opening their own.
 *
 * Joining is always by id (`joinById`): `joinOrCreate` would seat the player at an arbitrary
 * joinable table or auto-create a default-config one, neither of which is the table they tapped.
 *
 * The state read here is a mirror: the server owns the table, and this is its projection — name,
 * stakes and live seat count, straight off the synced schema (the schema classes themselves stay
 * in `apps/server`, per AGENTS.md).
 */

import type { Room } from "@colyseus/sdk";
import {
  DEFAULT_POWER_UP_SETTINGS,
  GameRoomCreateOptions,
  type HostedTable,
  GAME_ROOM_NAME,
  HOSTED_CLOSED_CODE,
  isPowerUpSettings,
  KNOCKOUT_OVER_CODE,
  PowerUpSettings,
  RoomPhase,
  SAT_OUT_REMOVED_CODE,
  TABLE_STARTED_MESSAGE,
  WALLET_REFUSED_CODE,
} from "@wordpoker/contracts";
import { useSyncExternalStore } from "react";

import { authenticateTableClient, tableClient } from "./game-client";
import {
  KNOCKOUT_OVER,
  SAT_OUT_REMOVED,
  SEAT_LOST,
  SEATED_ELSEWHERE,
  SIGN_IN_REQUIRED,
  TABLE_GONE,
  TABLE_UNREACHABLE,
} from "./join-refusals";

/** Colyseus's matchmaking codes, as named by its own error enum. */
const MATCHMAKE_NO_HANDLER = 520;
const MATCHMAKE_INVALID_CRITERIA = 521;
const MATCHMAKE_INVALID_ROOM_ID = 522;
const MATCHMAKE_EXPIRED = 524;
const UNIQUE_SESSION_LIMIT = 4400;

/** The table as the synced state mirrors it — enough to seat a screen, nothing more. */
export interface TableSnapshot {
  readonly name: string;
  readonly buyIn: number;
  readonly smallBlind: number;
  readonly bigBlind: number;
  readonly maxSeats: number;
  /** §40's deal mode, so the summary can say Classic or Wild before the first hand. */
  readonly powerUps: PowerUpSettings;
  /** Seats taken right now. A seat is a connection, so this is live. */
  readonly seats: number;
  readonly phase: RoomPhase;
}

export type RoomSessionStatus =
  /** No seat: the table was never taken, or has been left. */
  | "idle"
  /** A create or join is in flight. */
  | "joining"
  /** Seated at `roomId`; `table` is live. */
  | "seated"
  /** The seat went away on its own — the server dropped us or the room disposed. */
  | "lost"
  /** Taking the seat failed; `roomId` says which table, `error` says why. */
  | "error";

export interface RoomSessionView {
  readonly status: RoomSessionStatus;
  /** The table this session is about: named while joining or seated, or after a failed join. */
  readonly roomId?: string;
  readonly table?: TableSnapshot;
  /** A sentence for the player, not a stack trace. */
  readonly error?: string;
}

/** The slice of the room's synced state the session reads. The schema lives on the server. */
interface TableState {
  table: {
    name: string;
    buyIn: number;
    smallBlind: number;
    bigBlind: number;
    maxSeats: number;
    powerUps?: unknown;
  };
  phase: RoomPhase;
  seats: { size: number };
}

let view: RoomSessionView = { status: "idle" };
/** Rooms this device still owns. Creating a table may add a second room without dropping the first. */
const heldRooms = new Map<string, Room>();
let activeRoomId: string | null = null;
/** Locally created ids; unlike a seat id, this remains meaningful when a host leaves the room. */
let hostedRoomIds: ReadonlySet<string> = new Set();
const EMPTY_HOSTED_ROOM_IDS: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

/**
 * The seat request that has not landed yet, and the number it was given. The device holds one
 * seat at a time, so the request in the air is state of its own rather than something read back
 * out of `view` — which is a projection published a microtask after the request that caused it,
 * and would leave a window a second ask could slip through. A request the device has moved on
 * from gives its seat straight back on arrival.
 */
let inFlight: { readonly roomId: string | null; readonly attempt: number } | null = null;
let attempt = 0;

/** Record a seat request as the one that owns the seat from here on. */
function claim(roomId: string | null): number {
  const taken = ++attempt;
  inFlight = { roomId, attempt: taken };
  return taken;
}

function publish(next: RoomSessionView) {
  view = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function rememberHostedRoom(roomId: string) {
  if (hostedRoomIds.has(roomId)) return;
  hostedRoomIds = new Set([...hostedRoomIds, roomId]);
  listeners.forEach((listener) => listener());
}

/** Remove a local host hint after the lobby reports that the server disposed of the room. */
export function forgetHostedRoom(roomId: string) {
  if (!hostedRoomIds.has(roomId)) return;
  const next = new Set(hostedRoomIds);
  next.delete(roomId);
  hostedRoomIds = next;
  listeners.forEach((listener) => listener());
}

/** `onStateChange` hands us the decoded schema; the cast is where the wire meets the table. */
function tableOf(state: unknown): TableSnapshot {
  const table = state as TableState;
  return {
    name: table.table.name,
    buyIn: table.table.buyIn,
    smallBlind: table.table.smallBlind,
    bigBlind: table.table.bigBlind,
    maxSeats: table.table.maxSeats,
    // The schema mutates in place, so the deal is copied out rather than the object kept.
    powerUps: isPowerUpSettings(table.table.powerUps)
      ? { deal: table.table.powerUps.deal }
      : DEFAULT_POWER_UP_SETTINGS,
    seats: table.seats.size,
    phase: table.phase,
  };
}

/**
 * Turn a matchmaking refusal into something a player can act on. Everything the lobby can hit is
 * a room that closed under it: a table that filled up locks itself, and a locked or disposed room
 * answers `joinById` with the same "invalid room id" the matchmaker uses for a room that never was.
 */
function joinFailure(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 401) return SIGN_IN_REQUIRED;
  if (code === 503) return "Sign-in could not be verified. Try again.";
  if (code === 409) return "Your account already has a seat at that table.";
  if (code === UNIQUE_SESSION_LIMIT) return SEATED_ELSEWHERE;
  if (error instanceof Error && error.message === TABLE_STARTED_MESSAGE) return TABLE_STARTED_MESSAGE;
  if (code === WALLET_REFUSED_CODE && error instanceof Error && error.message) return error.message;
  if (code === MATCHMAKE_INVALID_ROOM_ID) return TABLE_GONE;
  if (code === MATCHMAKE_NO_HANDLER || code === MATCHMAKE_INVALID_CRITERIA) {
    return "That table isn't available. Try the list again.";
  }
  if (code === MATCHMAKE_EXPIRED) return "That table stopped waiting. Try again.";
  return TABLE_UNREACHABLE;
}

/** A create's refusal is our own validator's sentence, so the server's words are the ones shown. */
function createFailure(error: unknown): string {
  if ((error as { code?: unknown } | null)?.code === UNIQUE_SESSION_LIMIT) return joinFailure(error);
  const message = error instanceof Error ? error.message : undefined;
  return message && message.length > 0 ? message : "Couldn't create that table.";
}

/** Wire the room's own events to the session, so a dropped seat leaves the UI honestly. */
function hold(room: Room, taken: number): boolean {
  if (taken !== attempt) {
    // The device asked for something else while this seat was in the air — another table, or a
    // leave. The seat is not this request's to keep, so it goes back rather than counting as a
    // player nobody is driving. `inFlight` already belongs to the newer request.
    void room.leave();
    return false;
  }

  inFlight = null;
  heldRooms.set(room.roomId, room);
  activeRoomId = room.roomId;
  // The room's state lands a round trip after the seat does, so this first publish carries no
  // table: a screen waits in its seated-but-empty state until the first patch names one.
  publish({ status: "seated", roomId: room.roomId });

  room.onStateChange((state) => {
    if (activeRoomId !== room.roomId || heldRooms.get(room.roomId) !== room) return;
    publish({ status: "seated", roomId: room.roomId, table: tableOf(state) });
  });

  room.onLeave((code?: number) => {
    if (heldRooms.get(room.roomId) !== room) return;
    heldRooms.delete(room.roomId);
    if (activeRoomId !== room.roomId) return;
    activeRoomId = null;
    // STO-1110: the table gave the seat up after it sat out too many hands in a row.
    const error = code === HOSTED_CLOSED_CODE ? "The table closed after a minute without an opponent. Your remaining chips go back to your Wallet."
      : code === KNOCKOUT_OVER_CODE ? KNOCKOUT_OVER
      : code === SAT_OUT_REMOVED_CODE ? SAT_OUT_REMOVED : SEAT_LOST;
    publish({ status: "lost", roomId: room.roomId, error });
  });

  room.onError((code, message) => {
    if (heldRooms.get(room.roomId) !== room) return;
    console.warn("[room-session] room error", code, message);
  });
  return true;
}

/**
 * Give up whatever seat is held, and the request in the air with it — synchronously, so the seat
 * and the request that owns it can never be observed half-given-up. Returns the room whose leave
 * still has to make its round trip; the caller decides whether to wait on it.
 */
function giveUp(): Room[] {
  const rooms = [...heldRooms.values()];
  heldRooms.clear();
  activeRoomId = null;
  // A request still in the air belongs to a device that has moved on: it gives its seat back on
  // arrival (`hold`) rather than holding one this release meant to give up.
  attempt++;
  inFlight = null;
  publish({ status: "idle" });
  return rooms;
}

/** Give up one named room, preserving any other table created by this device. */
function giveUpRoom(roomId: string): Room | null {
  const room = heldRooms.get(roomId) ?? null;
  if (room !== null) heldRooms.delete(roomId);

  if (inFlight?.roomId === roomId) {
    attempt++;
    inFlight = null;
    // A join given up mid-air never arrives as this session's (`hold` hands it back), so the
    // view stops saying it is joining rather than waiting on a request nobody is driving.
    if (view.status === "joining" && view.roomId === roomId) publish({ status: "idle" });
  }

  if (activeRoomId === roomId) {
    activeRoomId = null;
    publish({ status: "idle" });
  }

  return room;
}

/** The live session, for a screen that renders the table it is sitting at. */
export function useRoomSession(): RoomSessionView {
  return useSyncExternalStore(
    subscribe,
    () => view,
    () => view,
  );
}

/**
 * The room a seat is held at, for the lobby's "already seated" row (rules §3) and for a screen
 * that joins only when it does not already hold the seat it was routed to.
 */
export function useActiveRoomId(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => (view.status === "seated" ? activeRoomId : null),
    () => (view.status === "seated" ? activeRoomId : null),
  );
}

/** Rooms this device created, kept separate from the seat it is currently occupying. */
export function useHostedRoomIds(): ReadonlySet<string> {
  return useSyncExternalStore(
    subscribe,
    () => hostedRoomIds,
    () => EMPTY_HOSTED_ROOM_IDS,
  );
}

/**
 * The live `Room` this device holds for `roomId`, or null until the seat lands there. The online
 * felt subscribes to it directly — its synced state, its targeted `privateState`/`rejected`
 * messages, and its `send` — none of which the flat `TableSnapshot` above can carry. Reactive on
 * the same store as the rest of the session, so the felt mounts the moment the seat is taken and
 * falls away with a lost seat. Only the active seat's room is handed out: a second table this
 * device created (STO-400) is held but is not the one a felt is rendering.
 */
export function useSeatedRoom(roomId: string): Room | null {
  return useSyncExternalStore(
    subscribe,
    () => (activeRoomId === roomId ? heldRooms.get(roomId) ?? null : null),
    () => null,
  );
}

/**
 * Create a table with the given config and sit down at it — Colyseus's `create` makes the room and
 * takes the seat in one call. Resolves with the new room's id, which is what a route needs to show
 * the table. A refusal from the server rejects with the sentence it refused with (§2's config).
 */
export async function createTable(options: GameRoomCreateOptions): Promise<string> {
  // Creating is intentionally additive: STO-400 allows a seated player to open another table.
  // Claiming still invalidates an older in-flight request, whose room will be returned by `hold`.
  const taken = claim(null);
  publish({ status: "joining" });

  try {
    await authenticateTableClient();
    const room = await tableClient.create(GAME_ROOM_NAME, options);
    if (hold(room, taken)) rememberHostedRoom(room.roomId);
    return room.roomId;
  } catch (error) {
    if (taken !== attempt) throw error;
    inFlight = null;
    const message = createFailure(error);
    console.warn("[room-session] create failed", (error as { code?: unknown } | null)?.code, message);
    publish({ status: "error", error: message });
    throw new Error(message);
  }
}

/**
 * Sit down at an existing table. Idempotent: asking for the table already held, or for the one a
 * join is already in the air for, resolves without a second join. Any other refusal rejects with
 * a sentence the caller can show.
 */
export async function joinTable(roomId: string, purchase?: Pick<HostedTable, "id" | "buyIn" | "code">): Promise<void> {
  // A room counts connections, so a second ask for the same table would take a second seat rather
  // than the first one again (§3's one seat per device). The screen above either ask is showing
  // "taking your seat", so the second one has nothing to wait for.
  if (inFlight?.roomId === roomId) return;
  if (view.status === "seated" && view.roomId === roomId) return;

  // As in `createTable`: the seat is given up and the next request claimed in one tick, so a
  // second ask landing during the join finds the first one rather than a half-released seat.
  const previous = giveUp();
  const taken = claim(roomId);
  publish({ status: "joining", roomId });
  await Promise.all(previous.map((room) => room.leave()));

  try {
    await authenticateTableClient();
    const room = purchase
      ? await tableClient.joinById(roomId, {
        hostedTableId: purchase.id, buyIn: purchase.buyIn, ...(purchase.code && { code: purchase.code }),
      })
      : await tableClient.joinById(roomId);
    hold(room, taken);
  } catch (error) {
    if (taken !== attempt) throw error;
    inFlight = null;
    const message = joinFailure(error);
    console.warn("[room-session] join failed", roomId, (error as { code?: unknown } | null)?.code, message);
    publish({ status: "error", roomId, error: message });
    throw new Error(message);
  }
}

/** Leave the table and give up the seat; the room disposes itself once the last seat goes. */
export async function leaveTable(roomId?: string): Promise<void> {
  const rooms =
    roomId === undefined
      ? giveUp()
      : [giveUpRoom(roomId)].filter((room): room is Room => room !== null);
  await Promise.all(rooms.map((room) => room.leave()));
}
