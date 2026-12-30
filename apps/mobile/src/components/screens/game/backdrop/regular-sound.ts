import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { useEffect, useRef } from "react";

import type { JugSound } from "./regular-motion";

// Short, pre-rendered takes from art/skins/regular/source/knock.mjs.
const SOUNDS = {
  serve: require("@/assets/sounds/regular/serve.mp3"),
  twoThirds: require("@/assets/sounds/regular/two-thirds.mp3"),
  oneThird: require("@/assets/sounds/regular/one-third.mp3"),
  empty: require("@/assets/sounds/regular/empty.mp3"),
  toast: require("@/assets/sounds/regular/toast.mp3"),
  sip1: require("@/assets/sounds/regular/sip-1.mp3"),
  sip2: require("@/assets/sounds/regular/sip-2.mp3"),
  sip3: require("@/assets/sounds/regular/sip-3.mp3"),
} satisfies Record<JugSound, number>;

export function useJugSound(enabled: boolean): (sound: JugSound) => void {
  const players = useRef(new Map<number, AudioPlayer>());
  useEffect(() => {
    if (!enabled) return;
    const pool = players.current;
    // Prepare before the first contact. A refused audio session must never take down the table.
    void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers" }).catch(() => {});
    for (const source of Object.values(SOUNDS)) {
      try {
        pool.set(source, createAudioPlayer(source));
      } catch {}
    }
    return () => {
      for (const player of pool.values()) player.release();
      pool.clear();
    };
  }, [enabled]);

  return (sound) => {
    const player = players.current.get(SOUNDS[sound]);
    if (!enabled || !player) return;
    try {
      // Android reports isLoaded=false after playback ends. Rewind finished takes on the
      // next hand, but skip an unprepared first play rather than sounding after contact.
      if (player.currentTime > 0) void player.seekTo(0).catch(() => {});
      else if (!player.isLoaded) return;
      player.play();
    } catch {}
  };
}
