import { CHECK_IN_MS, type HostedTable } from "@wordpoker/contracts";
import { Linking, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { CardSwitch } from "@/components/screens/home/account-card";
import { nightLobby as night } from "@/constants/theme";
import { usePushDevice } from "@/lib/friends/use-push-registration";
import { s } from "./hosted-layout";

type Props = {
  table: Pick<HostedTable, "reminder" | "pushStatus">;
  busy: boolean;
  onChange: () => void;
};

const minutes = CHECK_IN_MS / 60_000;

export function HostedReminder({ table: { reminder, pushStatus }, busy, onChange }: Props) {
  const device = usePushDevice();
  const muted = pushStatus === "muted";
  const help = !reminder ? null
    : muted ? "Turn on Hosted tables in Account → Notifications."
    : device === "denied" ? "Notifications are off on this phone."
    : device === "unavailable" ? "Couldn’t connect this phone. Reopen the app to retry."
    : device === "checking" ? "Checking notification permissions…"
    : device === "web" && pushStatus === "no-device" ? "Open Word Poker on your phone and allow notifications."
    : null;
  const color = reminder ? night.gold.light : night.text.muted;
  return (
    <View style={styles.section}>
      <View style={s.row}>
        <Svg width={23} height={23} viewBox="0 0 24 24" accessible={false}>
          <Path d="M5.5 10a6.5 6.5 0 0 1 13 0c0 3.2.6 4.6 2 6.2a1 1 0 0 1-.8 1.6H4.3a1 1 0 0 1-.8-1.6c1.4-1.6 2-3 2-6.2Z"
            fill={reminder ? color : "none"} stroke={color} strokeWidth={1.8} />
          <Path d="M12 2v1.5M9.8 20.5a3 3 0 0 0 4.4 0" stroke={color} strokeWidth={2} strokeLinecap="round" fill="none" />
        </Svg>
        <View style={s.flex}>
          <Text accessibilityLiveRegion="polite" style={s.text}>{!reminder ? "Remind me" : help ? "Reminder saved" : "Reminder set"}</Text>
          <Text style={s.caption}>Mobile push · {minutes} min before play</Text>
        </View>
        <CardSwitch label={`Remind me ${minutes} minutes before play`} value={reminder} onChange={onChange}
          testID="hosted-reminder" disabled={busy} />
      </View>
      {help && (
        <Text style={s.caption} accessibilityLiveRegion="polite">
          {help}
          {!muted && device === "denied" && (
            <Text accessibilityRole="link" testID="hosted-reminder-settings" style={[s.gold, styles.link]}
              onPress={() => { void Linking.openSettings(); }}> Open settings</Text>
          )}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { borderTopWidth: 1, borderColor: night.border.subtle, paddingTop: 10, gap: 7 },
  link: { textDecorationLine: "underline" },
});
