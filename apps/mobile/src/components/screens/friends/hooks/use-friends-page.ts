import type { FriendsPage } from "@wordpoker/contracts";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

import { getFriends } from "@/lib/friends/friends-client";

import { defaultTab, type FriendsTab } from "../utils/friend-lists";

/** How often an open friends list re-reads, so a friend's status follows the heartbeat. */
const REFRESH_MS = 15_000;

const UNREACHABLE = "Friends couldn't be reached.";

/**
 * The friends page while the screen has focus: read on focus, re-read every REFRESH_MS, and once
 * more after each action. A newer read or action discards an older one's reply (`generation`).
 */
export function useFriendsPage(anonymous: boolean) {
  const [page, setPage] = useState<FriendsPage | null>(null);
  const [landingTab, setLandingTab] = useState<FriendsTab | null>(null);
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const acting = useRef(false);
  const generation = useRef(0);

  const load = useCallback(async (current: number) => {
    setLoadError("");
    try {
      const data = await getFriends();
      if (generation.current !== current) return;
      setPage(data);
      // Only the first fresh roster of a visit chooses the initial list.
      setLandingTab((tab) => tab ?? defaultTab(data));
    } catch (error) {
      if (generation.current === current) setLoadError(error instanceof Error ? error.message : UNREACHABLE);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!acting.current) await load(++generation.current);
  }, [load]);

  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    if (!anonymous) {
      void load(++generation.current);
      timer = setInterval(() => { void refresh(); }, REFRESH_MS);
    }
    return () => {
      clearInterval(timer);
      generation.current++;
      setLandingTab(null);
    };
  }, [anonymous, load, refresh]));

  const act = async (action: () => Promise<string | void>) => {
    if (acting.current) return false;
    acting.current = true;
    setBusy(true);
    const current = ++generation.current;
    try {
      const result = await action();
      if (current !== generation.current) return false;
      setMessage(result ?? "Friends updated.");
      // Keep the controls locked until the list reflects the confirmed action.
      await load(current);
      return current === generation.current;
    } catch (error) {
      if (current === generation.current) setMessage(error instanceof Error ? error.message : UNREACHABLE);
      return false;
    } finally {
      acting.current = false;
      setBusy(false);
    }
  };

  return { page, landingTab, message, setMessage, busy, act, loadError, refresh };
}
