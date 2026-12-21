import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

import { localFields } from "@/features/online/hosted/hosted-view";
import { s } from "./hosted-layout";

export interface ScheduleFieldProps {
  mode: "date" | "time";
  label: string;
  value: string;
  day?: string;
  onChange: (value: string) => void;
}

export function ScheduleField({ mode, value, day, label, onChange }: ScheduleFieldProps) {
  const [open, setOpen] = useState(false);
  const date = new Date(mode === "date" ? `${value}T12:00` : `${day}T${value}`);
  const compact = Platform.OS === "ios";
  const text = new Intl.DateTimeFormat(undefined, mode === "date"
    ? { day: "numeric", month: "short", year: "numeric" }
    : { hour: "numeric", minute: "2-digit" }).format(date);
  return (
    <View style={[s.group, s.flex]}>
      <Text style={s.label}>{label}</Text>
      {!compact && <Pressable accessibilityLabel={`${label}, ${text}`} accessibilityRole="button"
        accessibilityState={{ expanded: open }} testID={`hosted-${mode}`} onPress={() => setOpen(!open)}>
        <Text style={s.input}>{text}</Text>
      </Pressable>}
      {(compact || open) && (
        <DateTimePicker mode={mode} value={date} testID={compact ? `hosted-${mode}` : `hosted-${mode}-picker`}
          display={compact ? "compact" : "default"} themeVariant="dark"
          onDismiss={() => setOpen(false)}
          onValueChange={(_, next) => {
            const fields = localFields(next);
            onChange(mode === "date" ? fields.day : fields.time);
            if (!compact) setOpen(false);
          }} />
      )}
    </View>
  );
}
