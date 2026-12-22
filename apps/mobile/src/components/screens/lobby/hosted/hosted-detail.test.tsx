import type { HostedTable } from "@wordpoker/contracts";
import { render } from "@testing-library/react-native";

import { HostedDetail } from "./hosted-detail";

const mockNow = Date.parse("2026-12-20T20:30:00.000Z");
let mockTable: HostedTable;

jest.mock("@/features/online/hosted/use-hosted-tables", () => ({
  useHostedTables: () => ({ page: { tables: [mockTable] }, now: mockNow, error: null, refresh: jest.fn() }),
}));
jest.mock("@/features/online/hosted/hosted-client", () => ({ changeSignup: jest.fn() }));
jest.mock("@/features/online/room-session", () => ({ joinTable: jest.fn(), useRoomSession: () => ({ status: "idle" }) }));
jest.mock("@/lib/quests/quests-provider", () => ({ useQuests: () => ({ refreshCoins: jest.fn(), coins: 1000 }) }));
jest.mock("./private-invites", () => ({ PrivateInvites: () => null }));
jest.mock("./hosted-reminder", () => ({ HostedReminder: () => null }));
jest.mock("expo-router", () => ({ router: { replace: jest.fn() } }));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);

const seat = (index: number, name: string) => ({ seat: index, name, mine: false, checkedIn: true, pending: false });

const KNOCKOUT: HostedTable = {
  id: "11111111-2222-3333-4444-555555555555", name: "Friday Knockout", startsAt: "2026-12-20T20:00:00.000Z",
  buyIn: 250, visibility: "public", deal: "off", format: "knockout", split: [50, 30, 20],
  hostName: "Bea", hosting: false, code: null, status: "open", roomId: "room-1", joinable: true, cpuSeats: [3, 4, 5],
  seats: [seat(0, "Bea"), seat(1, "Cal"), seat(2, "Dee")], interestedCount: 4, interested: false, pending: false, version: 0,
  reminder: false, pushStatus: "enabled",
};

test("an open Knockout shows its format, prize pool, per-place Coins and the one-player rule, with no Join", async () => {
  mockTable = KNOCKOUT;
  const view = await render(<HostedDetail lookup={{ tableId: KNOCKOUT.id }} back={() => {}} />);
  expect(view.getByText(/^Knockout · Classic · Public$/)).toBeTruthy();
  expect(view.getByTestId("hosted-knockout-pool")).toHaveTextContent("Prize pool so far · 750 Coins (3 × 250)");
  expect(view.getByText("1st 50% · 375 Coins")).toBeTruthy();
  expect(view.getByText("2nd 30% · 225 Coins")).toBeTruthy();
  expect(view.getByText("3rd 20% · 150 Coins")).toBeTruthy();
  expect(view.getByTestId("hosted-knockout-solo")).toHaveTextContent("With only one player, a Knockout earns no XP, quests or VIP Points.");
  expect(view.queryByTestId("hosted-buy-live")).toBeNull();
  expect(view.getByText("This Knockout has started. Entries are closed.")).toBeTruthy();
});
