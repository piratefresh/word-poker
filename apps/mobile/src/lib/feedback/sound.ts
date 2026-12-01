/**
 * sound.ts — one-shot table sounds behind the device's sound switch.
 *
 * Players are shared across mounts and never released: a component unmounting mid-sound (the hand
 * ending) would otherwise abort the pending play, which expo-audio's web player leaves unhandled.
 * Each is created on first play, so static web rendering never builds an Audio element.
 *
 * Silent mode: expo-audio's default iOS session (`playsInSilentMode: false`, ambient) is muted by
 * the ring/silent switch, so nothing here overrides it.
 */

import { createAudioPlayer, type AudioPlayer } from "expo-audio";

import { feedbackOn } from "./feedback-prefs";

const players = new Map<number, AudioPlayer>();

/** Play `source` from the top. A refused audio session is silence, never an error. */
export function playSound(source: number, volume = 1): void {
  if (!feedbackOn("sound")) return;
  try {
    let player = players.get(source);
    if (!player) players.set(source, (player = createAudioPlayer(source)));
    // Expo's native AudioPlayer exposes volume through an imperative setter.
    player.volume = volume;
    void player.seekTo(0).catch(() => {});
    player.play();
  } catch {}
}
