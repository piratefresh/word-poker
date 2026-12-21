import { blindsFor, hostedTableWindow, isPrizeSplit, type HostedTable, type KnockoutStanding } from "@wordpoker/contracts";
import { knockoutPrizes } from "@wordpoker/game-rules";

import { formatCoins } from "@/lib/ui/format";

export type HostedTab = "Upcoming" | "Live" | "Mine";

export function tablesForTab(tables: readonly HostedTable[], tab: HostedTab): HostedTable[] {
  return tables.filter((table) => {
    if (tab === "Mine") return table.hosting || table.seats.some((seat) => seat.mine);
    return table.status === (tab === "Live" ? "open" : "scheduled");
  });
}

export function hostedTag(table: HostedTable, now: number): string | null {
  const mine = table.seats.find((seat) => seat.mine);
  const window = hostedTableWindow(table.startsAt, now);
  if (table.status === "open") return "Live";
  if (window === "started") return "Opening";
  if (table.pending) return "Pending";
  if (mine?.checkedIn) return "Checked in";
  if (mine) return window === "check-in" ? "Check in now" : "Registered";
  if (table.hosting) return "Hosting";
  if (window === "check-in") return "Starts soon";
  if (table.interested) return "Interested";
  return table.reminder ? "Reminder" : null;
}

export function hostLine(table: HostedTable): string {
  return table.hostName === null ? "Word Poker" : `Hosted by ${table.hosting ? "you" : table.hostName}`;
}

export function startLabel(startsAt: string): string {
  const date = new Date(startsAt);
  const day = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });
  const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  return `${day.format(date)} · ${time.format(date)}`;
}

export function blindLabel(buyIn: number): string {
  const { smallBlind, bigBlind } = blindsFor(buyIn);
  return `${smallBlind}/${bigBlind}`;
}

export function countdown(startsAt: string, now: number): string {
  const seconds = Math.max(0, Math.ceil((Date.parse(startsAt) - now) / 1000));
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  return `${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function localFields(date: Date): { day: string; time: string } {
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

/** A missing hour on the spring clock change must not silently schedule a different time. */
export function utcStart(day: string, time: string): string | null {
  const date = new Date(`${day}T${time}:00`);
  if (!Number.isFinite(date.getTime())) return null;
  const fields = localFields(date);
  return fields.day === day && fields.time === time ? date.toISOString() : null;
}

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th, 21st. */
export function ordinal(place: number): string {
  const teen = place % 100 >= 11 && place % 100 <= 13;
  const suffix = teen ? "th" : ["th", "st", "nd", "rd"][place % 10] ?? "th";
  return `${place}${suffix}`;
}

/** "1st 50% · 2nd 30% · 3rd 20%". */
export function splitLabel(split: readonly number[]): string {
  return split.map((share, index) => `${ordinal(index + 1)} ${share}%`).join(" · ");
}

/** Why a custom prize split can't be scheduled yet, or null when it adds up (§41). */
export function splitProblem(split: readonly number[]): string | null {
  if (!split.every((share) => Number.isSafeInteger(share) && share > 0)) {
    return "Give every paid place a whole percentage above 0.";
  }
  const total = split.reduce((sum, share) => sum + share, 0);
  return isPrizeSplit(split) ? null : `The split adds up to ${total}%. Make it add up to 100% to schedule.`;
}

/** A Knockout's public standing, checked at the socket boundary before the felt reads it. */
export function isKnockoutStanding(value: unknown): value is KnockoutStanding {
  if (!value || typeof value !== "object") return false;
  const input = value as Partial<KnockoutStanding>;
  const counts = [input.hand, input.smallBlind, input.bigBlind, input.nextLevelAtHand, input.pool];
  return counts.every((n) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0) &&
    Array.isArray(input.split) && input.split.every((share) => typeof share === "number") &&
    typeof input.over === "boolean" && typeof input.earns === "boolean" && Array.isArray(input.places) &&
    input.places.every((entry) => !!entry && typeof entry.seat === "number" && typeof entry.name === "string" &&
      typeof entry.place === "number" && (entry.prize === null || typeof entry.prize === "number"));
}

/** What a knocked-out viewer reads: their place, and their Coins once the game is over. */
export function knockoutOutcome(standing: KnockoutStanding, heroSeat: number | null): string | null {
  const mine = standing.places.find((entry) => entry.seat === heroSeat);
  if (!mine) return null;
  const place = `You finished ${ordinal(mine.place)}.`;
  if (!standing.over) return `${place} Prizes are paid when the game ends.`;
  return mine.prize ? `${place} You won ${formatCoins(mine.prize)} Coins.` : `${place} You finished outside the prizes.`;
}

/** A results row's prize: Coins for a human, nothing for a CPU, "—" outside the prizes. */
export function prizeText(prize: number | null): string {
  if (prize === null) return "";
  return prize > 0 ? `${formatCoins(prize)} Coins` : "—";
}

/** "Blinds 25/50 · up at hand 9". */
export function blindLevelLabel(standing: KnockoutStanding): string {
  return `Blinds ${standing.smallBlind}/${standing.bigBlind} · up at hand ${standing.nextLevelAtHand}`;
}

/** §41: each knocked-out seat on the felt carries its place, whoever is watching. */
export function withKnockoutPlaces<T extends { id: string; outPlace?: number }>(
  players: readonly (T | null)[],
  standing: KnockoutStanding,
  seats: readonly { playerId: string; seat: number }[],
): (T | null)[] {
  return players.map((player) => {
    if (!player) return player;
    const seat = seats.find((entry) => entry.playerId === player.id)?.seat;
    const out = standing.places.find((entry) => entry.seat === seat);
    return out ? { ...player, outPlace: out.place } : player;
  });
}

/**
 * A Knockout's pool so far and each paid place's Coins if it ended with the humans held now
 * (§41): "1st 50% · 313 Coins". A place no human can reach yet shows its share alone.
 */
export function knockoutPayouts(buyIn: number, split: readonly number[], humans: number): { pool: number; places: string[] } {
  const pool = buyIn * humans;
  const ids = Array.from({ length: humans }, (_, index) => String(index));
  const prizes = knockoutPrizes(pool, split, ids, Object.fromEntries(ids.map((id, index) => [id, index + 1])), () => true);
  return {
    pool,
    places: split.map((share, index) => {
      const coins = prizes[String(index)];
      return `${ordinal(index + 1)} ${share}%${coins ? ` · ${formatCoins(coins)} Coins` : ""}`;
    }),
  };
}

