import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { RESEND_FAILED, useResendVerification } from "@/components/ui/verify-email-card";
import { fonts, ledger, opacity } from "@/constants/theme";
import { webTestID } from "@/lib/ui/web-id";

import type { WallTv } from "../quests-wall";

interface TableMessageProps {
  readonly title: string;
  readonly body?: string;
  readonly testID: string;
  readonly tv?: WallTv;
  readonly action?: { readonly label: string; readonly onPress: () => void; readonly disabled?: boolean };
}

/** On the wall the painted TV provides its own frame. The cabinet has room for a separate panel. */
export function TableMessage({ title, body, testID, action, tv }: TableMessageProps) {
  const text = Math.max(16, tv?.text ?? 16);
  return (
    <ScrollView contentContainerStyle={[styles.content, !tv && styles.inset]} style={tv && [styles.glass, tv.frame]}>
      <View style={[styles.message, !tv && styles.panel, { gap: text / 2 }]} testID={testID}>
        <Text accessibilityLiveRegion="polite" style={[styles.title, { fontSize: text * (tv ? 1.4 : 1.5), lineHeight: text * 1.75 }]}>
          {title}
        </Text>
        {body ? (
          <Text accessibilityLiveRegion="polite" style={[styles.body, { fontSize: text, lineHeight: text * 1.375 }]}>
            {body}
          </Text>
        ) : null}
        {action ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: action.disabled ?? false }}
            disabled={action.disabled}
            id={webTestID(`${testID}-action`)}
            onPress={action.onPress}
            style={({ pressed }) => [styles.button, action.disabled ? styles.disabled : pressed && styles.pressed]}
            testID={`${testID}-action`}
          >
            <LinearGradient colors={ledger.goldButton} style={styles.face}>
              <Text style={[styles.label, { fontSize: text + 1 }]}>{action.label}</Text>
            </LinearGradient>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}

/** How long a read may take before the player is offered another go at it. */
const SLOW_MS = 8000;

/** A known failure can be retried immediately. Only a pending read needs the timer. */
export function LoadingMessage({ failed = false, onRetry, tv }: { failed?: boolean; onRetry: () => void; tv?: WallTv }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (failed || slow) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [failed, slow]);

  const retry = () => {
    setSlow(false);
    onRetry();
  };
  return failed || slow ? (
    <TableMessage
      action={{ label: "Try again", onPress: retry }}
      body="Check your connection and try again."
      testID="quests-loading"
      title={failed ? "Couldn’t load your quests" : "Your quests are taking a while"}
      tv={tv}
    />
  ) : (
    <TableMessage testID="quests-loading" title="Checking your quests…" tv={tv} />
  );
}

export function UnverifiedMessage({ email, tv }: { email: string; tv?: WallTv }) {
  const { resend, resendVerification } = useResendVerification(email);
  return (
    <TableMessage
      action={{
        label: resend === "sent" ? "Sent" : "Resend email",
        onPress: resendVerification,
        disabled: resend === "sending" || resend === "sent",
      }}
      body={resend === "failed" ? RESEND_FAILED : resend === "sent" ? "Check your inbox for the link." : "We sent you a link when you signed up."}
      testID="quests-unverified"
      title="Verify your email to earn coins"
      tv={tv}
    />
  );
}

const styles = StyleSheet.create({
  glass: { position: "absolute" },
  content: { flexGrow: 1, alignItems: "center", justifyContent: "center" },
  inset: { padding: 14 },
  message: { width: "100%", alignItems: "center", padding: 8 },
  panel: {
    maxWidth: 370,
    paddingVertical: 24,
    paddingHorizontal: 20,
    borderRadius: 15,
    borderWidth: 3,
    borderColor: "#d99a3c",
    backgroundColor: "#211139",
    boxShadow: "0px 8px 16px rgba(4,35,29,0.5)",
  },
  title: { fontFamily: fonts.arcade, textAlign: "center", color: "#fff0d1" },
  body: { fontFamily: fonts.rubikMedium, textAlign: "center", color: "#e0d2ef" },
  button: { marginTop: 8, borderRadius: 12, outlineColor: "#fff0d1", outlineOffset: 4, boxShadow: `0px 3px 0px ${ledger.goldButtonEdge}` },
  face: { minHeight: 46, justifyContent: "center", paddingHorizontal: 22, paddingVertical: 8, borderRadius: 12 },
  label: { fontFamily: fonts.arcade, letterSpacing: 0.4, textAlign: "center", color: ledger.ink },
  disabled: { opacity: opacity.muted },
  pressed: { opacity: opacity.pressed },
});
