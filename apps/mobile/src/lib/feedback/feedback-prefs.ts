/**
 * feedback-prefs.ts — this device's sound and vibration switches (STO-1111). Local, not the
 * account's: whether a phone may beep is a fact about the phone. Both default on.
 */

import { useSyncExternalStore } from "react";

import { readItem, writeItem } from "@/lib/storage/claim-store";

export type FeedbackPref = "sound" | "vibration";

const KEY: Record<FeedbackPref, string> = { sound: "feedback-sound", vibration: "feedback-vibration" };
const cache: Partial<Record<FeedbackPref, boolean>> = {};
const listeners = new Set<() => void>();

export function feedbackOn(pref: FeedbackPref): boolean {
  if (cache[pref] === undefined) {
    try {
      cache[pref] = readItem(KEY[pref]) !== "off";
    } catch {
      cache[pref] = true;
    }
  }
  return cache[pref];
}

export function setFeedbackOn(pref: FeedbackPref, on: boolean): void {
  cache[pref] = on;
  try {
    writeItem(KEY[pref], on ? "on" : "off");
  } catch {}
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useFeedbackOn(pref: FeedbackPref): boolean {
  const read = () => feedbackOn(pref);
  return useSyncExternalStore(subscribe, read, read);
}
