import { useState } from "react";

import { readItem, writeItem } from "@/lib/storage/claim-store";

type Preference = "table-3d" | "jug-sounds";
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
