import { isHostedTable, type HostedTable } from "@wordpoker/contracts";
import {
  blindLabel, blindLevelLabel, countdown, hostedTag, hostLine, isKnockoutStanding, knockoutOutcome, knockoutPayouts, localFields, ordinal,
  prizeText, splitLabel, splitProblem, tablesForTab, utcStart, withKnockoutPlaces,
} from "./hosted-view";

const startsAt = "2030-04-05T12:00:00.000Z";
const start = Date.parse(startsAt);
const table: HostedTable = {
  id: "591d9fd2-c188-4e18-9228-d78d33137029", name: "Morning words", buyIn: 250, deal: "off",
  visibility: "public", format: "cash", split: [], hostName: null, hosting: false, startsAt, status: "scheduled", version: 0,
  roomId: null, joinable: false, cpuSeats: [], code: null, interestedCount: 0, interested: false, pending: false, seats: [],
  reminder: false, pushStatus: "no-device",
};
const mine = { seat: 0, mine: true, name: "Ada", checkedIn: false, pending: false };
const registered = { ...table, seats: [mine] };

test("keeps hosting and playing distinct from free interest across Upcoming, Live and Mine", () => {
  const interested = { ...table, interested: true };
  const hosting = { ...table, hosting: true, hostName: "Ada" };
  const playing = { ...registered, status: "open", cpuSeats: [1, 2, 3], roomId: "room" } as const;
  const all = [interested, hosting, playing, registered];
  expect(tablesForTab(all, "Upcoming")).toEqual([interested, hosting, registered]);
  expect(tablesForTab(all, "Live")).toEqual([playing]);
  expect(tablesForTab(all, "Mine")).toEqual([hosting, playing, registered]);
  expect(hostLine(table)).toBe("Word Poker");
  expect(hostLine(hosting)).toBe("Hosted by you");
  expect(hostLine({ ...hosting, hosting: false })).toBe("Hosted by Ada");
  expect(isHostedTable(playing)).toBe(true);
  expect(isHostedTable({ ...playing, cpuSeats: [0, 1] })).toBe(false);
  expect(isHostedTable({ ...playing, cpuSeats: [2, 2] })).toBe(false);
});

test("shows a reminder tag until check-in without turning reminders into a reservation", () => {
  const reminded = { ...table, reminder: true };
  expect(hostedTag(reminded, start - 600_001)).toBe("Reminder");
  expect(hostedTag(reminded, start - 600_000)).toBe("Starts soon");
  expect(hostedTag({ ...registered, reminder: true }, start - 600_001)).toBe("Registered");
  expect(tablesForTab([reminded], "Mine")).toEqual([]);
  expect(isHostedTable({ ...reminded, reminder: "true" })).toBe(false);
  expect(isHostedTable({ ...reminded, pushStatus: "unknown" })).toBe(false);
});

test("uses the same exact check-in cutoff as the server, down to the final second", () => {
  expect(hostedTag(registered, start - 600_001)).toBe("Registered");
  expect(hostedTag(registered, start - 600_000)).toBe("Check in now");
  expect(hostedTag({ ...registered, pending: true }, start - 1)).toBe("Pending");
  expect(hostedTag({ ...registered, seats: [{ ...mine, checkedIn: true }] }, start - 1)).toBe("Checked in");
  expect(hostedTag(table, start - 1)).toBe("Starts soon");
  expect(hostedTag(registered, start)).toBe("Opening");
  expect(countdown(startsAt, start - 600_000)).toBe("10:00");
  expect(countdown(startsAt, start - 1)).toBe("00:01");
  expect(countdown(startsAt, start + 1)).toBe("00:00");
  expect(blindLabel(250)).toBe("2/5");
});

test("round-trips local schedule inputs and rejects impossible dates and times", () => {
  const fields = localFields(new Date(startsAt));
  expect(utcStart(fields.day, fields.time)).toBe(startsAt);
  expect(utcStart("2030-02-30", "10:00")).toBeNull();
  expect(utcStart("2030-05-01", "24:00")).toBeNull();
  expect(utcStart("2030-05-01", "")).toBeNull();
});

test("names places and splits the way the Knockout screens print them", () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"]);
  expect(splitLabel([50, 30, 20])).toBe("1st 50% · 2nd 30% · 3rd 20%");
});

test("blocks a custom split until whole percentages add up to 100", () => {
  expect(splitProblem([60, 40])).toBeNull();
  expect(splitProblem([100])).toBeNull();
  expect(splitProblem([50, 30])).toBe("The split adds up to 80%. Make it add up to 100% to schedule.");
  expect(splitProblem([50, 0, 50])).toBe("Give every paid place a whole percentage above 0.");
  expect(splitProblem([50.5, 49.5])).toBe("Give every paid place a whole percentage above 0.");
  expect(splitProblem([Number.NaN, 100])).toBe("Give every paid place a whole percentage above 0.");
});

const standing = {
  hand: 6, smallBlind: 25, bigBlind: 50, nextLevelAtHand: 9, pool: 1_000, earns: true, split: [70, 30], over: false,
  places: [{ seat: 2, name: "Seat 3", place: 4, prize: null }],
};

test("tells a knocked-out viewer their place, and their Coins only once the game ends", () => {
  expect(isKnockoutStanding(standing)).toBe(true);
  expect(isKnockoutStanding({ ...standing, places: [{ seat: 2 }] })).toBe(false);
  expect(knockoutOutcome(standing, 0)).toBeNull();
  expect(knockoutOutcome(standing, 2)).toBe("You finished 4th. Prizes are paid when the game ends.");
  const over = { ...standing, over: true, places: [
    { seat: 0, name: "Seat 1", place: 1, prize: 1_400 },
    { seat: 1, name: "CPU 2", place: 2, prize: null },
    { seat: 2, name: "Seat 3", place: 3, prize: 0 },
  ] };
  expect(knockoutOutcome(over, 0)).toBe("You finished 1st. You won 1,400 Coins.");
  expect(knockoutOutcome(over, 2)).toBe("You finished 3rd. You finished outside the prizes.");
  expect(over.places.map((entry) => prizeText(entry.prize))).toEqual(["1,400 Coins", "", "—"]);
  expect(blindLevelLabel(standing)).toBe("Blinds 25/50 · up at hand 9");
});

test("shows a Knockout's pool so far and each paid place's Coins, by §41's floor math", () => {
  expect(knockoutPayouts(250, [50, 30, 20], 0)).toEqual({ pool: 0, places: ["1st 50%", "2nd 30%", "3rd 20%"] });
  // Two humans on 50/30/20 share 80%: 62.5% and 37.5% of 1,000.
  expect(knockoutPayouts(500, [50, 30, 20], 2)).toEqual({ pool: 1000, places: ["1st 50% · 625 Coins", "2nd 30% · 375 Coins", "3rd 20%"] });
  expect(knockoutPayouts(250, [50, 30, 20], 3).places).toEqual(["1st 50% · 375 Coins", "2nd 30% · 225 Coins", "3rd 20% · 150 Coins"]);
  expect(knockoutPayouts(1000, [100], 4)).toEqual({ pool: 4000, places: ["1st 100% · 4,000 Coins"] });
});

test("marks every knocked-out seat on the felt with its place, and nobody else", () => {
  const standing = {
    hand: 6, smallBlind: 25, bigBlind: 50, nextLevelAtHand: 9, pool: 500, earns: true, split: [50, 30, 20], over: false,
    places: [{ seat: 2, name: "Bea", place: 4, prize: null }],
  };
  const seats = [{ playerId: "a", seat: 0 }, { playerId: "b", seat: 2 }];
  expect(withKnockoutPlaces([{ id: "a" }, null, { id: "b" }], standing, seats)).toEqual([{ id: "a" }, null, { id: "b", outPlace: 4 }]);
});

