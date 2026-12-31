import { useState } from "react";

import { readItem, writeItem } from "@/lib/storage/claim-store";

// Keep the authored jug and the player's sound preference for when it returns.
export const SHOW_REGULAR_JUG = false;

export const TABLE_SKINS = [
  {
    id: "regular",
    name: "Regular",
    preview: SHOW_REGULAR_JUG
      ? require("@/assets/images/table-skins/regular.webp")
      : require("@/assets/images/table-skins/regular-table.webp"),
  },
  { id: "pirate-ship", name: "Pirate Ship", preview: require("@/assets/images/table-skins/pirate-ship.webp") },
  { id: "hologram-table", name: "Hologram", preview: require("@/assets/images/table-skins/hologram-table.webp") },
  { id: "winter-pop-up-book", name: "Winter Pop-Up Book", preview: require("@/assets/images/table-skins/winter-pop-up-book.webp") },
  { id: "soup-of-the-day", name: "Soup of the Day", preview: require("@/assets/images/table-skins/soup-of-the-day.webp") },
  { id: "under-the-sofa", name: "Under the Sofa", preview: require("@/assets/images/table-skins/under-the-sofa.webp") },
  { id: "pinball-orbit", name: "Pinball Orbit", preview: require("@/assets/images/table-skins/pinball-orbit.webp") },
  { id: "lily-pad-lounge", name: "Lily Pad Lounge", preview: require("@/assets/images/table-skins/lily-pad-lounge.webp") },
] as const;
export type TableSkin = (typeof TABLE_SKINS)[number]["id"];

const SKIN_KEY = "offline-skin";
let sessionSkin: TableSkin | undefined;

/** Read once when opening the picker or sitting down at a practice table. */
export function readOfflineSkin(): TableSkin {
  if (sessionSkin) return sessionSkin;
  try {
    const saved = readItem(SKIN_KEY);
    return TABLE_SKINS.find(({ id }) => id === saved)?.id ?? "regular";
  } catch {
    return "regular";
  }
}

export function saveOfflineSkin(skin: TableSkin) {
  sessionSkin = skin;
  try {
    writeItem(SKIN_KEY, skin);
  } catch {
    // The current session can still use the selected table.
  }
}

type Preference = "table-3d" | "jug-sounds" | "solo-sounds";
const session: Partial<Record<Preference, boolean>> = {};

/** Local to the device. The table reads the switches when the player sits down. */
export function useTablePreference(key: Preference) {
  const [enabled, setEnabled] = useState(() => {
    if (session[key] !== undefined) return session[key];
    try {
      return readItem(key) !== "off";
    } catch {
      return true;
    }
  });
  const change = (value: boolean) => {
    session[key] = value;
    try {
      writeItem(key, value ? "on" : "off");
    } catch {
      // Keep the choice for this session if the device store is unavailable.
    }
    setEnabled(value);
  };
  return [enabled, change] as const;
}
