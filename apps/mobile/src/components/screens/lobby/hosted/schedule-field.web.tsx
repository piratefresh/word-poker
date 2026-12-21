import { Text, View } from "react-native";

import { fonts, nightLobby as night } from "@/constants/theme";
import { s } from "./hosted-layout";
import type { ScheduleFieldProps } from "./schedule-field";

// The native @expo/ui picker renders null on web. Let the browser supply its local date/time UI.
export function ScheduleField({ mode, value, label, onChange }: ScheduleFieldProps) {
  return (
    <View style={[s.group, s.flex]}>
      <Text style={s.label}>{label}</Text>
      <input type={mode} value={value} aria-label={label} id={`hosted-${mode}`} data-testid={`hosted-${mode}`}
        onChange={(event) => onChange(event.target.value)}
        style={{
          width: "100%", minWidth: 0, boxSizing: "border-box", height: 50, padding: "0 9px",
          fontFamily: fonts.arcade, fontSize: 16, border: 0, borderBottom: `4px solid ${night.cream.edge}`,
          borderRadius: 12, color: night.gold.buttonText, backgroundColor: night.cream.face, colorScheme: "light",
        }} />
    </View>
  );
}
