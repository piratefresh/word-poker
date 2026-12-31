import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { useEffect, useRef } from "react";

export function useSceneSound<K extends string>(
  enabled: boolean,
  sounds: Record<K, number>,
): (sound: K, volume?: number) => void {
  const players = useRef(new Map<number, AudioPlayer>());
  useEffect(() => {
    if (!enabled) return;
    const pool = players.current;
    // Prepare before the first contact. A refused audio session must never take down the table.
    void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers" }).catch(() => {});
    for (const source of Object.values<number>(sounds)) {
      try {
        pool.set(source, createAudioPlayer(source));
      } catch {}
    }
    return () => {
      for (const player of pool.values()) player.release();
      pool.clear();
    };
  }, [enabled, sounds]);

  return (sound, volume) => {
    const player = players.current.get(sounds[sound]);
    if (!enabled || !player) return;
    try {
      // Android reports isLoaded=false after playback ends. Rewind finished takes on the
      // next hand, but skip an unprepared first play rather than sounding after contact.
      if (player.currentTime > 0) void player.seekTo(0).catch(() => {});
      else if (!player.isLoaded) return;
      if (volume !== undefined) player.volume = volume;
      player.play();
    } catch {}
  };
}
