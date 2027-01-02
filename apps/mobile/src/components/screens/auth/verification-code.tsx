import { useState, type Ref } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { fonts } from "@/constants/theme";

import { paper } from "./auth-shell";

const DIGITS = 6;

/** One real control for paste, autofill and screen readers. The tiles only draw its value. */
export function VerificationCode({ ref, value, onChange, onComplete, busy, error }: {
  ref: Ref<TextInput>;
  value: string;
  onChange: (digits: string) => void;
  onComplete: (digits: string) => void;
  busy: boolean;
  error?: string;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View>
      <View aria-hidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={styles.row}>
        {Array.from({ length: DIGITS }, (_, index) => (
          <View key={index} style={[styles.tile, !!value[index] && styles.filled, focused && index === value.length && styles.next]}>
            <Text style={styles.digit}>{value[index]}</Text>
          </View>
        ))}
      </View>
      <TextInput
        ref={ref}
        accessibilityLabel="Six-digit verification code"
        accessibilityHint={error ?? "Verifies automatically after six digits."}
        accessibilityState={{ busy }}
        autoComplete="one-time-code"
        autoCorrect={false}
        autoFocus
        caretHidden
        disableFullscreenUI
        inputMode="numeric"
        keyboardType="number-pad"
        onBlur={() => setFocused(false)}
        onFocus={() => setFocused(true)}
        onChangeText={(text) => {
          if (busy) return;
          // A full paste or autofill can be appended to the few digits already typed.
          const numbers = text.replace(/\D/g, "");
          const start = numbers.startsWith(value) && numbers.length >= value.length + DIGITS ? value.length : 0;
          const digits = numbers.slice(start, start + DIGITS);
          onChange(digits);
          if (digits.length === DIGITS) onComplete(digits);
        }}
        style={styles.input}
        textContentType="oneTimeCode"
        value={value}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 7 },
  tile: {
    flex: 1, minHeight: 50, alignItems: "center", justifyContent: "center",
    borderRadius: 8, borderColor: "#a8763c", borderWidth: 2, backgroundColor: "#e2c793",
  },
  filled: { borderColor: "#fff", backgroundColor: "#fff", boxShadow: "0px 4px 0px #b98d55" },
  next: { borderColor: "#7c1f33" },
  digit: { color: paper.ink, fontSize: 26, fontFamily: fonts.arcade },
  input: { ...StyleSheet.absoluteFill, opacity: 0.01, color: "transparent", fontSize: 16, backgroundColor: "transparent" },
});
