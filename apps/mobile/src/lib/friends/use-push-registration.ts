/**
 * use-push-registration.ts — registers this device's Expo push token against the signed-in account
 * (STO-585). Accounts only: guests have no friends to be notified about. The web build has none
 * (`.web.ts`); its in-app banner covers invites.
 */

import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { useEffect, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";

import { registerPushToken, unregisterPushToken } from "@/lib/friends/friends-client";
import { cancelStreakReminder } from "@/lib/quests/streak-reminder";

/**
 * Shows pushes that arrive while the app is open; without a handler, expo-notifications drops
 * them. No duplicates with the in-app invite banner: the server pushes an invite only to an offline friend.
 */
export const FOREGROUND_BEHAVIOR: Notifications.NotificationBehavior = {
  shouldShowBanner: true,
  shouldShowList: true,
  shouldPlaySound: true,
  shouldSetBadge: false,
};
Notifications.setNotificationHandler({ handleNotification: async () => FOREGROUND_BEHAVIOR });

/** The token this device last registered, kept across restarts so sign-out can take it back. */
const TOKEN_KEY = "push-token";

/** The registration in flight, so sign-out can wait for it instead of racing it. */
let pending: Promise<void> | null = null;
let stopRegistration: (() => void) | undefined;

type PushDevice = "checking" | "ready" | "denied" | "unavailable" | "web";
let device: PushDevice = "checking";
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function setDevice(next: PushDevice) {
  if (next === device) return;
  device = next;
  for (const listener of listeners) listener();
}

/** A token on another phone doesn't tell us whether this device can receive a push. */
export function usePushDevice(): PushDevice {
  return useSyncExternalStore(subscribe, () => device);
}

export function usePushRegistration(accountId: string | undefined): void {
  useEffect(() => {
    if (!accountId) return;
    let active = true;
    let busy = false;
    async function register(initial: boolean) {
      if (initial && Platform.OS === "android") {
        // Android 13+ only asks for permission once a channel exists.
        await Notifications.setNotificationChannelAsync("default", {
          name: "Word Poker",
          importance: Notifications.AndroidImportance.DEFAULT,
        });
      }
      if (!active) return;
      const { status } = initial
        ? await Notifications.requestPermissionsAsync()
        : await Notifications.getPermissionsAsync();
      if (!active) return;
      if (status !== "granted") return setDevice("denied");
      if (!initial && device === "ready") return;
      setDevice("checking");
      const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
      const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
      if (!active) return;
      await registerPushToken(data);
      await SecureStore.setItemAsync(TOKEN_KEY, data);
      if (active) setDevice("ready");
    }
    function sync(initial: boolean) {
      if (!active || busy) return;
      busy = true;
      pending = register(initial).catch((error: unknown) => {
        if (active) setDevice("unavailable");
        console.warn("[push] registration failed:", error);
      }).finally(() => { busy = false; });
    }
    sync(true);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") sync(false);
    });
    const stop = () => {
      if (!active) return;
      active = false;
      subscription.remove();
      setDevice("checking");
      stopRegistration = undefined;
    };
    stopRegistration = stop;
    return stop;
  }, [accountId]);
}

/** Sign-out: stop pushes (and the local streak reminder) to this device. Call it before the session goes, the API needs it. */
export async function unregisterPush(): Promise<void> {
  stopRegistration?.();
  await cancelStreakReminder();
  await pending;
  const token = await SecureStore.getItemAsync(TOKEN_KEY);
  if (token === null) return;
  await unregisterPushToken(token);
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}
