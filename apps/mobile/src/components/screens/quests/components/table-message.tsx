import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { RESEND_FAILED, useResendVerification } from "@/components/ui/verify-email-card";
import { fonts, ledger, opacity } from "@/constants/theme";
import { webTestID } from "@/lib/ui/web-id";

interface TableMessageProps {
  readonly title: string;
  readonly body?: string;
  readonly testID: string;
  readonly action?: { readonly label: string; readonly onPress: () => void; readonly disabled?: boolean };
}

/** What the table says when it has no cards to deal. Its button is `${testID}-action`. */
export function TableMessage({ title, body, testID, action }: TableMessageProps) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.panel} testID={testID}>
        <Text style={styles.title}>{title}</Text>
        {body ? <Text accessibilityLiveRegion="polite" style={styles.body}>{body}</Text> : null}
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
              <Text style={styles.label}>{action.label}</Text>
            </LinearGradient>
          </Pressable>
        ) : null}
      </View>
    </ScrollView>
  );
}

/** How long a read may take before the player is offered another go at it. */
const SLOW_MS = 8000;

/** The provider keeps a failed read to itself, so a long wait is the only sign of one. */
export function LoadingMessage({ onRetry }: { onRetry: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [attempt]);

  const retry = () => {
    setSlow(false);
    setAttempt((count) => count + 1);
    onRetry();
  };
  return slow ? (
    <TableMessage
      action={{ label: "Try again", onPress: retry }}
      body="Check your connection and try again."
      testID="quests-loading"
      title="Your quests are taking a while"
    />
  ) : (
    <TableMessage testID="quests-loading" title="Checking your quests…" />
  );
}

export function UnverifiedMessage({ email }: { email: string }) {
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
    />
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 14 },
  panel: {
    width: "100%",
    maxWidth: 370,
    alignItems: "center",
    gap: 8,
    paddingVertical: 24,
    paddingHorizontal: 20,
    borderRadius: 15,
    borderWidth: 3,
    borderColor: "#d99a3c",
    backgroundColor: "#211139",
    boxShadow: "0px 8px 16px rgba(4,35,29,0.5)",
  },
  title: { fontFamily: fonts.arcade, fontSize: 24, lineHeight: 28, textAlign: "center", color: "#fff0d1" },
  body: { fontFamily: fonts.rubikMedium, fontSize: 16, lineHeight: 22, textAlign: "center", color: "#cdbbe0" },
  button: { marginTop: 8, borderRadius: 12, boxShadow: `0px 3px 0px ${ledger.goldButtonEdge}` },
  face: { minHeight: 46, justifyContent: "center", paddingHorizontal: 22, paddingVertical: 8, borderRadius: 12 },
  label: { fontFamily: fonts.arcade, fontSize: 17, letterSpacing: 0.4, textAlign: "center", color: ledger.ink },
  disabled: { opacity: opacity.muted },
  pressed: { opacity: opacity.pressed },
});
