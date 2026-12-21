import { LinearGradient } from "expo-linear-gradient";
import { type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { CoinChip } from "@/components/chip/coin-chip";
import { fonts, nightLobby as night } from "@/constants/theme";
import { useQuests } from "@/lib/quests/quests-provider";
import { formatCoins } from "@/lib/ui/format";
import { webTestID } from "@/lib/ui/web-id";

interface FrameProps {
  title: string;
  label: string;
  back: () => void;
  children: ReactNode;
  footer?: ReactNode;
  testID: string;
}

export function HostedLayout({ title, label, back, children, footer, testID }: FrameProps) {
  const insets = useSafeAreaInsets();
  const compact = useWindowDimensions().width < 370;
  const { coins } = useQuests();
  return (
    <LinearGradient colors={night.sky} style={s.screen} testID={testID}>
      <View style={[s.frame, { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 12 }]}>
        <View style={s.row}>
          <Pressable accessibilityLabel="Back" accessibilityRole="button" onPress={back}
            id={webTestID("hosted-back")} testID="hosted-back" style={({ pressed }) => [s.back, pressed && s.pressed]}>
            <Svg height={20} width={20} viewBox="0 0 24 24">
              <Path d="M15 18l-6-6 6-6" stroke={night.text.cream} strokeWidth={2.5}
                strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
          </Pressable>
          <View style={s.flex}>
            <Text style={s.label} numberOfLines={1}>{label}</Text>
            <Text accessibilityRole="header" style={[s.title, compact && s.shortTitle]} numberOfLines={2}>{title}</Text>
          </View>
          {coins !== null && (
            <View accessibilityLabel={`Wallet, ${formatCoins(coins)} Coins`} accessible style={s.wallet}>
              <CoinChip size={14} /><Text style={s.value}>{formatCoins(coins)}</Text>
            </View>
          )}
        </View>
        <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={s.flex}
          contentContainerStyle={s.content} showsVerticalScrollIndicator={false} testID="hosted-scroll">
          {children}
        </ScrollView>
        {footer && <View style={s.footer}>{footer}</View>}
      </View>
    </LinearGradient>
  );
}

interface ChoiceProps {
  label: string;
  sub?: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID: string;
  tab?: boolean;
}

export function Choice({ label, sub, selected, disabled, onPress, testID, tab }: ChoiceProps) {
  return (
    <Pressable accessibilityLabel={sub ? `${label}, ${sub}` : label} accessibilityRole={tab ? "tab" : "button"}
      accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress} id={webTestID(testID)} testID={testID}
      style={({ pressed }) => [s.choice, selected && s.selected, disabled && s.disabled, pressed && s.pressed]}>
      <Text style={[s.choiceText, selected && s.ink]}>{label}</Text>
      {sub && <Text style={[s.sub, selected && s.ink]}>{sub}</Text>}
    </Pressable>
  );
}

export function Message({ error }: { error: string | null }) {
  return error ? <Text accessibilityRole="alert" testID="hosted-error" style={s.error}>{error}</Text> : null;
}

export const s = StyleSheet.create({
  screen: { flex: 1, alignItems: "center" },
  frame: { width: "100%", maxWidth: 540, flex: 1, paddingHorizontal: 18 },
  content: { gap: 14, paddingTop: 18, paddingBottom: 18 },
  footer: { gap: 8, borderTopWidth: 1, borderColor: night.border.subtle, paddingTop: 12 },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", gap: 10, alignItems: "center" },
  group: { gap: 8 },
  options: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 14,
    backgroundColor: night.panel.navy[1], borderWidth: 1, borderColor: night.border.row },
  wallet: { flexDirection: "row", gap: 5, alignItems: "center", paddingVertical: 7, paddingHorizontal: 10,
    backgroundColor: night.panel.navy[0], borderRadius: 24, borderWidth: 1, borderColor: night.border.row },
  title: { fontFamily: fonts.arcade, fontSize: 28, color: night.text.cream, marginTop: 2 },
  shortTitle: { fontSize: 21 },
  label: { color: night.text.label, fontFamily: fonts.rubikSemiBold, textTransform: "uppercase", fontSize: 11, letterSpacing: 1.3 },
  heading: { color: night.text.cream, fontFamily: fonts.arcade, fontSize: 22, letterSpacing: 0.35 },
  value: { color: night.text.cream, fontFamily: fonts.arcade, fontSize: 17 },
  text: { color: night.text.cream, fontFamily: fonts.rubikMedium, fontSize: 15, lineHeight: 21 },
  caption: { color: night.text.muted, fontFamily: fonts.rubik, fontSize: 13, lineHeight: 19 },
  center: { textAlign: "center" },
  gold: { color: night.gold.light },
  good: { color: night.status.open },
  card: { gap: 10, borderRadius: 16, borderColor: night.border.row, borderWidth: 1, backgroundColor: night.panel.row, padding: 15 },
  input: { fontFamily: fonts.arcade, fontSize: 17, color: night.gold.buttonText, backgroundColor: night.cream.face,
    borderRadius: 12, borderBottomColor: night.cream.edge, borderBottomWidth: 4, paddingHorizontal: 12, paddingVertical: 9, minHeight: 50 },
  choice: { flexGrow: 1, flexBasis: 0, minWidth: 52, justifyContent: "center", alignItems: "center", borderRadius: 12,
    borderWidth: 2, borderBottomWidth: 4, minHeight: 46, paddingHorizontal: 5, paddingVertical: 7,
    borderColor: "#343c55", backgroundColor: night.panel.navy[1] },
  choiceText: { fontFamily: fonts.arcade, fontSize: 16, color: night.text.cream, textAlign: "center" },
  sub: { color: night.text.muted, fontSize: 12, fontFamily: fonts.rubik, textAlign: "center", marginTop: 3 },
  selected: { backgroundColor: night.gold.button[0], borderColor: night.gold.ring, borderBottomColor: night.gold.buttonEdge },
  ink: { color: night.gold.buttonText },
  error: { color: night.alert.text, fontFamily: fonts.rubikMedium, textAlign: "center", fontSize: 14, lineHeight: 20 },
  disabled: { opacity: 0.6 },
  pressed: { opacity: 0.78, transform: [{ translateY: 1 }] },
});
