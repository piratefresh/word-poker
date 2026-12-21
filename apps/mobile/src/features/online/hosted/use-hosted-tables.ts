import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { AppState } from "react-native";

import { fetchHostedTables, type HostedPage, type TableLookup } from "./hosted-client";

/** Refresh only the visible screen. Ignore an older poll if a signup finishes while it is in flight. */
export function useHostedTables(lookup?: TableLookup) {
  const [page, setPage] = useState<HostedPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const offset = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const code = lookup && "code" in lookup ? lookup.code : undefined;
  const id = lookup && "tableId" in lookup ? lookup.tableId : undefined;

  const refresh = useCallback(async () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    try {
      const next = await fetchHostedTables(code ? { code } : id ? { tableId: id } : undefined, current.signal);
      if (current.signal.aborted) return;
      offset.current = next.now - Date.now();
      setNow(next.now);
      setPage(next);
      setError(null);
    } catch (err) {
      if (!current.signal.aborted) setError(err instanceof Error ? err.message : "Couldn't load tables.");
    } finally {
      if (controller.current === current) controller.current = null;
    }
  }, [code, id]);

  const detail = !!lookup;
  const interval = !detail ? 30_000 : page?.tables[0]?.status === "open" ? 1_500 : 5_000;
  useFocusEffect(useCallback(() => {
    void refresh();
    const poll = setInterval(() => {
      if (AppState.currentState === "active" && !controller.current) void refresh();
    }, interval);
    const clock = setInterval(() => setNow(Date.now() + offset.current), detail ? 1000 : 15000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      controller.current?.abort();
      clearInterval(clock);
      clearInterval(poll);
      subscription.remove();
    };
  }, [detail, interval, refresh]));

  return { page, error, now, refresh };
}
