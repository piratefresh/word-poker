export const FRIEND_CODE_PATTERN = /^[2-9A-HJKMNP-Z]{8}$/;

export interface Friend {
  readonly userId: string;
  readonly name: string;
  /** Accepted friends only; absent on request rows. */
  readonly status?: FriendStatus;
  /** The avatar photo's URL; absent when the player has none, and the app draws their initial. */
  readonly image?: string;
  /** An `at-table` friend's table, so the player can Join it. Absent from older friend apps. */
  readonly roomId?: string;
  /** An `offline` friend's last heartbeat (ISO 8601); absent when longer ago than `LAST_SEEN_DAYS`. */
  readonly lastSeen?: string;
}

/** Older than this, "last seen" says nothing useful, so it isn't sent. */
export const LAST_SEEN_DAYS = 30;

export interface FriendsPage {
  readonly code: string;
  readonly friends: Friend[];
  readonly incoming: Friend[];
  readonly outgoing: Friend[];
  /** Players who signed up through this player's invite link. */
  readonly referrals: number;
}

export type FriendRequestResult = "requested" | "accepted" | "already-friends" | "already-requested" | "self" | "not-found" | "guest";

export const FRIEND_REQUEST_MESSAGES = {
  requested: "Friend request sent",
  accepted: "You're now friends",
  "already-friends": "You're already friends",
  "already-requested": "Request already sent",
  self: "That's your own code.",
  "not-found": "That player couldn't be found.",
  guest: "Guests can't be added as friends",
} as const satisfies Record<FriendRequestResult, string>;

export function isFriendCode(value: unknown): value is string {
  return typeof value === "string" && value.length === 8 && FRIEND_CODE_PATTERN.test(value);
}

export function isFriendRequestResult(value: unknown): value is FriendRequestResult {
  return typeof value === "string" && Object.hasOwn(FRIEND_REQUEST_MESSAGES, value);
}

function isFriend(value: unknown): value is Friend {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return (row.status === undefined || isFriendStatus(row.status)) &&
    (row.image === undefined || (typeof row.image === "string" && row.image.length <= 2048)) &&
    (row.roomId === undefined || (typeof row.roomId === "string" && ROOM_ID_PATTERN.test(row.roomId))) &&
    (row.lastSeen === undefined || (typeof row.lastSeen === "string" && !Number.isNaN(Date.parse(row.lastSeen)))) &&
    typeof row.userId === "string" && row.userId.length > 0 && row.userId.length <= 256 &&
    typeof row.name === "string" && row.name.length <= 512;
}

export function isFriendsPage(value: unknown): value is FriendsPage {
  if (typeof value !== "object" || value === null) return false;
  const page = value as Record<string, unknown>;
  return isFriendCode(page.code) && Number.isInteger(page.referrals) && (page.referrals as number) >= 0 && [page.friends, page.incoming, page.outgoing].every(
    (rows) => Array.isArray(rows) && rows.length <= 10000 && rows.every(isFriend),
  );
}

export interface BefriendAction { readonly playerId: string }
export interface BefriendResult extends BefriendAction { readonly message: string }

export function isBefriendAction(value: unknown): value is BefriendAction {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.playerId === "string" && row.playerId.length > 0 && row.playerId.length <= 256;
}

export function isBefriendResult(value: unknown): value is BefriendResult {
  return isBefriendAction(value) && "message" in value && typeof value.message === "string" && value.message.length <= 512;
}

/** A friend's presence (STO-584): `at-table` while their app holds a room, `offline` once the heartbeat lapses. */
export const FRIEND_STATUSES = ["online", "at-table", "offline"] as const;
export type FriendStatus = (typeof FRIEND_STATUSES)[number];

/** A friend's invitation to their table, delivered on the invitee's next heartbeat. */
export interface TableInvite { readonly fromName: string; readonly roomId: string }

/** `POST /api/friends/presence`: the invites waiting for this player, and whether their email is verified (STO-627). */
export interface PresenceResponse { readonly invites: TableInvite[]; readonly emailVerified: boolean }

/** How often one player may nudge the same friend. */
export const NUDGE_COOLDOWN_HOURS = 4;

/** What a nudge came to: sent, refused inside the cooldown, or refused for a non-friend. */
export type NudgeResult = "sent" | "too-soon" | "not-friends";

export const NUDGE_MESSAGES = {
  sent: "Nudge sent",
  "too-soon": "You nudged them recently. Try again later.",
  "not-friends": "That friend couldn't be found.",
} as const satisfies Record<NudgeResult, string>;

export const TABLE_STARTED_MESSAGE = "That table has already started.";

/** A join the Wallet turned down (short of the buy-in, or unreachable); its message is the sentence to show. */
export const WALLET_REFUSED_CODE = 4402;

/** The table removed a seat that sat out too many hands in a row (STO-1110); its Table Stack went back to the Wallet. */
export const SAT_OUT_REMOVED_CODE = 4403;

/** What a room id may look like on the wire: a Colyseus id, nothing a URL could bend. */
export const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function isFriendStatus(value: unknown): value is FriendStatus {
  return (FRIEND_STATUSES as readonly unknown[]).includes(value);
}

export function isTableInvite(value: unknown): value is TableInvite {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.fromName === "string" && row.fromName.length <= 512 &&
    typeof row.roomId === "string" && ROOM_ID_PATTERN.test(row.roomId);
}

export function isPresenceResponse(value: unknown): value is PresenceResponse {
  if (typeof value !== "object" || value === null) return false;
  const { invites, emailVerified } = value as Record<string, unknown>;
  return Array.isArray(invites) && invites.length <= 100 && invites.every(isTableInvite) && typeof emailVerified === "boolean";
}
