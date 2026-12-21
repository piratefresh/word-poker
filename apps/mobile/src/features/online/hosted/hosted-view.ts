import { blindsFor, hostedTableWindow, type HostedTable } from "@wordpoker/contracts";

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
