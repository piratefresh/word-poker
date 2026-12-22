import type { HostedTable, HostedTableOptions } from "@wordpoker/contracts";
import {
  areFriends, createHostedTable, notifyUsers, readHostedTables, updateHostedSignup, type WalletEventRecord,
} from "@wordpoker/db";
import { applyPendingWalletChange } from "@wordpoker/economy";

import { GET, POST } from "@/app/api/hosted-tables+api";
import { sessionUser } from "@/auth/server/session-user";

jest.mock("@/auth/server/session-user", () => ({ sessionUser: jest.fn() }));
jest.mock("@wordpoker/db", () => ({
  areFriends: jest.fn(), createHostedTable: jest.fn(), notifyUsers: jest.fn(), readHostedTables: jest.fn(),
  updateHostedSignup: jest.fn(),
}));
jest.mock("@wordpoker/economy", () => ({ applyPendingWalletChange: jest.fn() }));

const url = "https://api.test/api/hosted-tables";
const tableId = "c644d2b7-1328-4ddf-a1c0-fb7a87d533ed";
const options: HostedTableOptions = {
  name: "Thursday", startsAt: "2099-07-01T18:00:00.000Z", deal: "off", visibility: "private", buyIn: 250, format: "cash", split: [],
};
const table: HostedTable = {
  ...options, id: tableId, hostName: "Ada", hosting: true, code: "ABCD2345", status: "scheduled",
  roomId: null, joinable: false, cpuSeats: [], seats: [], interestedCount: 0, interested: false, pending: false, version: 0,
  reminder: false, pushStatus: "no-device",
};
const event: WalletEventRecord = {
  id: "payment", userId: "caller", ref: "reservation", amount: -250, kind: "buy_in", createdAt: new Date(),
  status: "pending", balanceAfter: null, attempts: 0, productId: null, lastError: null,
};
const register = { tableId, action: "register", version: 0 };

function post(input: unknown, type = "application/json") {
  return POST(new Request(url, { method: "POST", body: JSON.stringify(input), headers: { "content-type": type } }));
}

const saved = { ...process.env };
beforeEach(() => {
  jest.resetAllMocks();
  process.env.HOSTED_TABLES_ENABLED = "1";
  process.env.REVENUECAT_PROJECT_ID = "mock";
  process.env.REVENUECAT_SECRET_API_KEY = "mock";
  jest.mocked(sessionUser).mockResolvedValue({ id: "caller", name: "Ada", anonymous: false });
  jest.mocked(createHostedTable).mockResolvedValue(tableId);
  jest.mocked(readHostedTables).mockResolvedValue([table]);
  jest.mocked(updateHostedSignup).mockResolvedValue({ ok: true, event: null });
});

afterAll(() => { process.env = saved; });

test("does not touch accounts or money when the hosted switch is off", async () => {
  delete process.env.HOSTED_TABLES_ENABLED;
  expect((await post(register)).status).toBe(503);
  expect(sessionUser).not.toHaveBeenCalled();
  expect(updateHostedSignup).not.toHaveBeenCalled();
});

test.each([null, { id: "guest", name: "Guest", anonymous: true }])("requires a signed-in account for %j", async (session) => {
  jest.mocked(sessionUser).mockResolvedValue(session);
  for (const response of [await GET(new Request(url)), await post(register), await post({ ...options, action: "create" })]) {
    expect(response.status).toBe(session ? 403 : 401);
  }
  expect(readHostedTables).not.toHaveBeenCalled();
  expect(createHostedTable).not.toHaveBeenCalled();
  expect(updateHostedSignup).not.toHaveBeenCalled();
});

test("never shares a cached list or accepts a caller-supplied identity", async () => {
  const result = await GET(new Request(url + "?viewer=another"));
  expect(result.headers.get("Cache-Control")).toBe("no-store");
  expect(readHostedTables).toHaveBeenCalledWith("caller");
  expect(await result.json()).toEqual({ now: expect.any(Number), tables: [table] });
  const created = await post({ action: "create", ...options, userId: "another", hostId: null, house: true, status: "open" });
  expect(created.status).toBe(201);
  expect(createHostedTable).toHaveBeenCalledWith("caller", options);
  const knockout = { ...options, format: "knockout", split: [70, 30] } as const;
  expect((await post({ action: "create", ...knockout })).status).toBe(201);
  expect(createHostedTable).toHaveBeenLastCalledWith("caller", knockout);
  expect((await post({ action: "create", ...knockout, split: [70, 20] })).status).toBe(400);
  expect((await post({ ...options, action: "create", startsAt: "2001-01-01T01:00:00.000Z" })).status).toBe(400);
  expect(createHostedTable).toHaveBeenCalledTimes(2);
});

test("rejects malformed, cross-site form and unversioned requests before a Wallet change", async () => {
  expect((await post(register, "text/plain")).status).toBe(415);
  expect((await post({ ...register, version: undefined })).status).toBe(400);
  expect((await post({ ...register, action: "cancel" })).status).toBe(400);
  expect((await post({ action: "lookup", code: "bad" })).status).toBe(400);
  delete process.env.REVENUECAT_PROJECT_ID;
  expect((await post(register)).status).toBe(503);
  expect(updateHostedSignup).not.toHaveBeenCalled();
});

test("saves only the caller's reminder and rejects late changes, even without a Wallet", async () => {
  delete process.env.REVENUECAT_PROJECT_ID;
  const reminder = { tableId, action: "reminder", reminder: true };
  expect((await post({ ...reminder, reminder: "yes" })).status).toBe(400);
  expect(updateHostedSignup).not.toHaveBeenCalled();
  expect((await post(reminder)).status).toBe(200);
  expect(updateHostedSignup).toHaveBeenCalledWith("caller", reminder);
  jest.mocked(updateHostedSignup).mockResolvedValueOnce({ ok: false, reason: "reminder_closed" });
  const response = await post(reminder);
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: "Check-in is already open." });
  expect(applyPendingWalletChange).not.toHaveBeenCalled();
  expect(notifyUsers).not.toHaveBeenCalled();
});

test("handles free interest and no-op retries without contacting the Wallet", async () => {
  expect((await post({ tableId, action: "interested", interested: true })).status).toBe(200);
  expect((await post(register)).status).toBe(200);
  expect(updateHostedSignup).toHaveBeenLastCalledWith("caller", register);
  expect(applyPendingWalletChange).not.toHaveBeenCalled();
});

test.each([["full", 409], ["not_found", 404], ["changed", 409], ["locked", 409], ["too_early", 409]] as const)(
  "maps %s without charging", async (reason, status) => {
    jest.mocked(updateHostedSignup).mockResolvedValue({ ok: false, reason });
    expect((await post(register)).status).toBe(status);
    expect(applyPendingWalletChange).not.toHaveBeenCalled();
  },
);

test("only dispatches the event attached to the reservation, even on a forged amount", async () => {
  jest.mocked(updateHostedSignup).mockResolvedValue({ ok: true, event });
  jest.mocked(applyPendingWalletChange)
    .mockResolvedValueOnce({ applied: false, reason: "insufficient_coins" })
    .mockResolvedValueOnce({ applied: false, reason: "pending" })
    .mockResolvedValueOnce({ applied: true, balance: 1000 });
  expect((await post({ ...register, amount: -1, userId: "another" })).status).toBe(402);
  expect(applyPendingWalletChange).toHaveBeenCalledWith(event);
  const uncertain = await post(register);
  expect(uncertain.status).toBe(202);
  expect(await uncertain.json()).toEqual({ ok: true, pending: true });
  expect(await (await post(register)).json()).toEqual({ ok: true, coins: 1000 });
});

test("invites only an existing friend of a private host and uses the stored code", async () => {
  const invite = { action: "invite", tableId, friendId: "friend", code: "FORGED" };
  jest.mocked(readHostedTables).mockResolvedValueOnce([{ ...table, hosting: false }]);
  expect((await post(invite)).status).toBe(404);
  jest.mocked(areFriends).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  expect((await post(invite)).status).toBe(404);
  expect(notifyUsers).not.toHaveBeenCalled();
  expect((await post(invite)).status).toBe(200);
  expect(areFriends).toHaveBeenCalledWith("caller", "friend");
  expect(notifyUsers).toHaveBeenCalledWith(["friend"], "tableInvite", expect.objectContaining({
    url: "wordpoker://hosted?code=ABCD2345",
  }));
});
