/**
 * home-notice.tsx — the one-line notices that take turns between Home's sign and its boards
 * (STO-1351). The gap is only 50 px tall on a sideways phone, so each is a single compact row.
 */

import { Pressable, StyleSheet, Text, View } from "react-native";

import { RESEND_FAILED, useResendVerification, VERIFY_PROMPT } from "@/components/ui/verify-email-card";
import { colors, fonts, fontSize, radius, spacing } from "@/constants/theme";
import { webTestID } from "@/lib/ui/web-id";

/** Enlarged text stops here, so two lines still fit the gap. */
const MAX_TEXT = 1.2;

/** A paid reward. The whole row dismisses it. */
export function RewardNotice({ text, onPress, testID }: { text: string; onPress: () => void; testID: string }) {
  return (
    <Pressable
      accessibilityHint="Dismisses this message"
      accessibilityRole="button"
      id={webTestID(testID)}
      onPress={onPress}
      style={({ pressed }) => [styles.row, styles.reward, pressed && styles.pressed]}
      testID={testID}
    >
      <Text maxFontSizeMultiplier={MAX_TEXT} style={[styles.text, styles.rewardText]}>{text}</Text>
      <Text aria-hidden importantForAccessibility="no" maxFontSizeMultiplier={MAX_TEXT} style={styles.rewardText}>✕</Text>
    </Pressable>
  );
}

const RESEND_LABEL = { idle: "Resend", sending: "Sending…", sent: "Sent", failed: "Resend" } as const;

export function VerifyNotice({ email, testID }: { email: string; testID: string }) {
  const { resend, resendVerification } = useResendVerification(email);
  const disabled = resend === "sending" || resend === "sent";
  return (
    <View style={[styles.row, styles.verify]} testID={testID}>
      <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={MAX_TEXT} style={[styles.text, resend === "failed" && styles.failed]}>
        {resend === "sent" ? "Sent — check your inbox" : resend === "failed" ? RESEND_FAILED : VERIFY_PROMPT}
      </Text>
      <Pressable
        accessibilityLabel={disabled ? RESEND_LABEL[resend] : "Resend email"}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        hitSlop={{ top: 4, bottom: 4 }}
        id={webTestID(`${testID}-resend`)}
        onPress={resendVerification}
        style={({ pressed }) => [styles.resend, disabled && styles.resendOff, pressed && styles.pressed]}
        testID={`${testID}-resend`}
      >
        <Text maxFontSizeMultiplier={MAX_TEXT} style={styles.resendText}>{RESEND_LABEL[resend]}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 44,
    borderRadius: radius.card,
    borderWidth: 1,
    paddingLeft: spacing.md,
  },
  text: { flex: 1, color: colors.text, fontFamily: fonts.sansBold, fontSize: fontSize.small },
  reward: { backgroundColor: colors.goldDeep, borderColor: colors.gold, paddingRight: spacing.md },
  rewardText: { color: colors.goldHi, fontFamily: fonts.monoBold, fontSize: fontSize.small, letterSpacing: 0.6 },
  verify: { backgroundColor: colors.bgElevated, borderColor: colors.borderStrong },
  failed: { color: colors.danger },
  resend: {
    alignSelf: "stretch",
    minHeight: 42,
    minWidth: 76,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderLeftWidth: 1,
    borderLeftColor: colors.borderStrong,
  },
  resendOff: { opacity: 0.6 },
  resendText: { color: colors.gold, fontFamily: fonts.sansBold, fontSize: fontSize.small },
  pressed: { opacity: 0.75 },
});
