import { isHostedCode, isHostedId, isHostedSignupRequest, validateHostedTable } from "@wordpoker/contracts";
import {
  areFriends, createHostedTable, notifyUsers, readHostedTables, updateHostedSignup, type HostedRefusal,
} from "@wordpoker/db";
import { applyPendingWalletChange } from "@wordpoker/economy";

import { sessionUser } from "@/auth/server/session-user";

const REFUSALS: Record<HostedRefusal, string> = {
  not_found: "That table couldn't be found.",
  closed: "That table is no longer taking sign-ups.",
  changed: "Your registration changed. Check your seat and try again.",
  full: "All four seats have been taken.",
  locked: "Check-in is open. You can no longer unregister.",
  too_early: "Check-in opens 10 minutes before the start.",
  not_registered: "Register for a seat first.",
  reminder_closed: "Check-in is already open.",
};

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function problem(error: string, status: number): Response {
  return json({ error }, status);
}

async function handle(request: Request): Promise<Response> {
  // Keep paid reservations closed until the room scheduler is enabled on this deployment.
  if (process.env.HOSTED_TABLES_ENABLED !== "1") return problem("Hosted tables aren't available yet.", 503);
  try {
    const user = await sessionUser(request);
    if (!user || user.anonymous) return problem("Sign in to use hosted tables.", user ? 403 : 401);
    if (request.method === "GET") return json({ tables: await readHostedTables(user.id), now: Date.now() });
    if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") {
      return problem("Send a JSON request.", 415);
    }
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || !("action" in body)) return problem("Invalid request.", 400);

    if (body.action === "create") {
      const result = validateHostedTable(body, Date.now());
      if (!result.ok) return problem(result.error, 400);
      const id = await createHostedTable(user.id, result.options);
      return json({ id }, 201);
    }

    // The code travels in the request body, outside request logs and shared caches.
    if (body.action === "lookup") {
      const code = "code" in body ? body.code : undefined;
      const tableId = "tableId" in body ? body.tableId : undefined;
      if ((code !== undefined && !isHostedCode(code)) || (tableId !== undefined && !isHostedId(tableId)) ||
        (!code && !tableId)) return problem("Check your invite code.", 400);
      const [table] = await readHostedTables(user.id, { ...(code && { code }), ...(tableId && { tableId }) });
      if (!table) return problem(REFUSALS.not_found, 404);
      return json({ table, now: Date.now() });
    }

    if (body.action === "invite") {
      const friendId = "friendId" in body ? body.friendId : null;
      if (typeof friendId !== "string" || !friendId || friendId.length > 256 ||
        !("tableId" in body) || !isHostedId(body.tableId)) return problem("Invalid invitation.", 400);
      const [table] = await readHostedTables(user.id, { tableId: body.tableId });
      if (!table?.hosting || !table.code || table.status !== "scheduled" || Date.parse(table.startsAt) <= Date.now()) {
        return problem(REFUSALS.not_found, 404);
      }
      if (!(await areFriends(user.id, friendId))) return problem("That friend couldn't be found.", 404);
      await notifyUsers([friendId], "tableInvite", {
        title: "Table invite", body: `${user.name} invited you to ${table.name}`,
        url: `wordpoker://hosted?code=${table.code}`,
      });
      return json({ ok: true });
    }

    if (!isHostedSignupRequest(body)) return problem("Invalid sign-up request.", 400);
    if (body.action === "register" && (!process.env.REVENUECAT_PROJECT_ID || !process.env.REVENUECAT_SECRET_API_KEY)) {
      return problem("The Wallet is unavailable. Try again later.", 503);
    }
    const change = await updateHostedSignup(user.id, body);
    if (!change.ok) return problem(REFUSALS[change.reason], change.reason === "not_found" ? 404 : 409);
    if (!change.event) return json({ ok: true });
    // The reservation and its Wallet event have committed. Send that exact row, just like a Wallet retry.
    const result = await applyPendingWalletChange(change.event);
    if (result.applied) return json({ ok: true, coins: result.balance });
    if (result.reason === "insufficient_coins") return problem("You don't have enough Coins for this seat.", 402);
    if (result.reason === "pending") return json({ ok: true, pending: true }, 202);
    return problem("Your Wallet change couldn't be completed.", 502);
  } catch {
    return problem("Hosted tables couldn't be reached. Refresh and try again.", 503);
  }
}

export function GET(request: Request): Promise<Response> {
  return handle(request);
}

export function POST(request: Request): Promise<Response> {
  return handle(request);
}
