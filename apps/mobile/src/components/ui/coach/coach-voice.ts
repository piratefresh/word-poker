/**
 * coach-voice.ts — the coach's spoken line (STO-1208): each step can carry a narrated clip,
 * played once when the step opens and cut off when it changes, with the player's voice on/off
 * remembered on the device. One player, built on first use; a refused audio session is never an
 * error, as with the table's other sounds.
 */

import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useEffect, useSyncExternalStore } from "react";

import { readItem, writeItem } from "@/lib/storage/claim-store";

const VOICE_KEY = "coach-voice";
let voiceOn: boolean | null = null;
const listeners = new Set<() => void>();
let player: AudioPlayer | null = null;

/** On unless the player muted it; a store that cannot be read leaves it on. */
export function coachVoiceOn(): boolean {
  if (voiceOn === null) {
    try {
      voiceOn = readItem(VOICE_KEY) !== "off";
    } catch {
      voiceOn = true;
    }
  }
  return voiceOn;
}

export function setCoachVoiceOn(on: boolean): void {
  if (!on) hush();
  voiceOn = on;
  try {
    writeItem(VOICE_KEY, on ? "on" : "off");
  } catch {}
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function hush(): void {
  try {
    player?.pause();
  } catch {}
}

function speak(source: number): void {
  try {
    if (player === null) player = createAudioPlayer(source);
    else player.replace(source);
    player.play();
  } catch {}
}

/**
 * Speaks `clip` when it changes (a new step), while the voice is on, and stops it when the step
 * leaves. Returns the on/off and the toggle for the card's speaker button.
 */
export function useCoachVoice(clip: number | undefined): { on: boolean; toggle: () => void } {
  const on = useSyncExternalStore(subscribe, coachVoiceOn, coachVoiceOn);
  useEffect(() => {
    if (clip === undefined || !on) return;
    speak(clip);
    return hush;
  }, [clip, on]);
  return { on, toggle: () => setCoachVoiceOn(!on) };
}
