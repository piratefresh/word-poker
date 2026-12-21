import {
  isHostedId, isHostedTable, type HostedSignupRequest, type HostedTable, type HostedTableOptions,
} from "@wordpoker/contracts";

import { apiBaseURL } from "@/lib/network/api-base-url";
import { sessionInit } from "@/lib/wallet/wallet-client";

export type TableLookup = { tableId: string } | { code: string };
export interface HostedPage {
  readonly tables: HostedTable[];
  readonly now: number;
}

async function request(body?: object, signal?: AbortSignal): Promise<Record<string, unknown>> {
  const session = await sessionInit();
  const response = await fetch(`${apiBaseURL}/api/hosted-tables`, {
    ...session, signal,
    ...(body && {
      method: "POST",
      headers: { ...session.headers, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result || typeof result !== "object") {
    throw new Error(typeof result?.error === "string" ? result.error : "Hosted tables couldn't be reached.");
  }
  return result;
}

export async function fetchHostedTables(lookup?: TableLookup, signal?: AbortSignal): Promise<HostedPage> {
  const result = await request(lookup && { action: "lookup", ...lookup }, signal);
  const tables = lookup ? [result.table] : result.tables;
  if (!Array.isArray(tables) || !tables.every(isHostedTable) || typeof result.now !== "number") {
    throw new Error("The table schedule couldn't be read.");
  }
  return { tables, now: result.now };
}

export async function scheduleTable(options: HostedTableOptions): Promise<string> {
  const { id } = await request({ ...options, action: "create" });
  if (!isHostedId(id)) throw new Error("Check your tables in Mine before scheduling again.");
  return id;
}

export async function changeSignup(input: HostedSignupRequest): Promise<{ pending: boolean }> {
  const result = await request(input);
  if (result.ok !== true) throw new Error("Check your registration and try again.");
  return { pending: result.pending === true };
}

export async function inviteToHostedTable(tableId: string, friendId: string): Promise<void> {
  await request({ action: "invite", tableId, friendId });
}
