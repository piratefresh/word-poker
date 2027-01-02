import { LETTER_VALUES, type Letter } from "@wordpoker/game-rules";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { SymbolView } from "expo-symbols";
import { useEffect, useState, type ReactNode, type Ref } from "react";
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextInput,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import "./autofill-fix";

import { STREETS } from "@/components/screens/home/street-art";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  type InputGroupTone,
} from "@/components/ui/input-group";
import { fonts, layout, tileMaterial } from "@/constants/theme";

/** The menu card's paper: its own warm palette, not the felt's. */
export const paper = {
  ink: "#3a2210",
  body: "#7a5634",
  faint: "#a8967e",
  gradient: ["#fff6e2", "#f0dbb2"] as const,
  error: "#a8281e",
  link: "#a8641c",
};

const SCRIM = {
  colors: ["rgba(6,8,22,0.25)", "rgba(6,8,22,0)", "rgba(6,8,22,0.35)", "rgba(6,8,22,0.8)"],
  locations: [0, 0.22, 0.55, 1],
} as const;

const ROWS = ["WORD", "POKER"] as const;
const TILE_WIDTH = 42;
const TILE_HEIGHT = 48;
const TILE_GAP = 5;
/** Each tile's resting lean, in reading order. */
const REST_TILT = [-3, 1, -1, 2, -2, 1, -1, 2, -1];

function AuthLogo() {
  return (
    <View
      accessible
      accessibilityLabel="Word Poker"
      accessibilityRole="header"
      pointerEvents="none"
      style={styles.logo}
      testID="auth-logo"
    >
      {ROWS.map((word, row) => (
        <View aria-hidden key={word} style={styles.logoRow}>
          {[...word].map((letter, col) => (
            <View
              key={`${word}-${col}`}
              style={[
                styles.tile,
                letter === "K" && styles.tileDouble,
                { transform: [{ rotate: `${REST_TILT[ROWS.slice(0, row).join("").length + col]}deg` }] },
              ]}
            >
              <Text maxFontSizeMultiplier={1} style={styles.tileLetter}>{letter}</Text>
              <Text maxFontSizeMultiplier={1} style={styles.tilePoints}>{LETTER_VALUES[letter as Letter]}</Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** The cream menu card on the street: the logo, the card holding the form, and whatever sits under it. */
export function AuthShell({
  greeting,
  sub,
  footer,
  children,
}: {
  greeting: string;
  sub: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.canvas}>
      <StatusBar style="light" />
      <Image contentFit="cover" source={STREETS.portrait.source} style={StyleSheet.absoluteFill} />
      <LinearGradient {...SCRIM} style={StyleSheet.absoluteFill} />
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={styles.scroll}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.frame}>
            <AuthLogo />
            <View style={styles.cardEdge}>
              <LinearGradient colors={paper.gradient} style={styles.card}>
                <Text accessibilityRole="header" style={styles.greeting}>{greeting}</Text>
                <Text style={styles.sub}>{sub}</Text>
                <View style={styles.form}>{children}</View>
              </LinearGradient>
            </View>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

/** How a field looks off the cream card, laid over the card's own styles. */
export type FieldLook = {
  tone: InputGroupTone;
  eye: string;
  field?: StyleProp<ViewStyle>;
  label?: StyleProp<TextStyle>;
  group?: StyleProp<ViewStyle>;
  input?: StyleProp<TextStyle>;
  eyeButton?: StyleProp<ViewStyle>;
  hint?: StyleProp<TextStyle>;
  error?: StyleProp<TextStyle>;
};

export type FieldProps = TextInputProps & {
  label: string;
  ref?: Ref<TextInput>;
  /** Sits at the far end of the label's line: the account sheet's "✓ SAVED". */
  labelEnd?: ReactNode;
  /** Shown under the field after a submit; turns its frame red. */
  error?: string;
  /** Standing help under the field, until an error replaces it. */
  hint?: string;
  /** A password: masked, with a show / hide eye at the end (unless `end` is given). */
  secret?: boolean;
  /** An `inline-start` addon's contents: an icon, `InputGroupText` or an `InputGroupButton`. */
  start?: ReactNode;
  /** An `inline-end` addon's contents. */
  end?: ReactNode;
  /** Sits under the error: the handle's suggestion chips. */
  children?: ReactNode;
  look?: FieldLook;
};

/** Speaks a new error. iOS has no live regions, which do this on Android and the web. */
export function useSpokenError(error: string | undefined) {
  useEffect(() => {
    if (error && Platform.OS === "ios") AccessibilityInfo.announceForAccessibilityWithOptions(error, { queue: true });
  }, [error]);
}

/** A labelled `InputGroup`: label, the framed control with its addons, then error or hint. */
export function Field({ label, labelEnd, error, hint, secret = false, start, end, children, editable, look, ...input }: FieldProps) {
  const [shown, setShown] = useState(false);
  useSpokenError(error);

  const trailing =
    end ??
    (secret ? (
      <InputGroupButton label={shown ? "Hide password" : "Show password"} onPress={() => setShown(!shown)} size="icon-sm" style={look?.eyeButton}>
        <SymbolView
          name={
            shown
              ? { ios: "eye.slash", android: "visibility_off", web: "visibility_off" }
              : { ios: "eye", android: "visibility", web: "visibility" }
          }
          size={20}
          style={look?.tone === "paper" ? styles.paperEye : undefined}
          tintColor={look?.eye ?? paper.body}
        />
      </InputGroupButton>
    ) : null);

  return (
    <View style={[styles.field, look?.field]}>
      {labelEnd ? (
        <View style={styles.fieldLabelRow}>
          <Text style={[styles.fieldLabel, look?.label]}>{label}</Text>
          {labelEnd}
        </View>
      ) : (
        <Text style={[styles.fieldLabel, look?.label]}>{label}</Text>
      )}
      <InputGroup disabled={editable === false} invalid={!!error} style={look?.group} tone={look?.tone}>
        {start ? <InputGroupAddon>{start}</InputGroupAddon> : null}
        <InputGroupInput
          accessibilityHint={error}
          accessibilityLabel={label}
          secureTextEntry={secret && !shown}
          style={look?.input}
          {...input}
        />
        {trailing ? <InputGroupAddon align="inline-end">{trailing}</InputGroupAddon> : null}
      </InputGroup>
      {error ? (
        <Text accessibilityLiveRegion="polite" role="alert" style={[styles.error, look?.error]}>{error}</Text>
      ) : hint ? (
        <Text style={[styles.hint, look?.hint]}>{hint}</Text>
      ) : null}
      {children}
    </View>
  );
}

/** Primary gold action; pressing sinks it onto its edge, `pending` locks it and swaps its label. */
export function GoldButton({
  label,
  pendingLabel,
  onPress,
  pending = false,
  variant = "paper",
}: {
  label: string;
  pendingLabel?: string;
  onPress: () => void;
  pending?: boolean;
  variant?: "paper" | "id";
}) {
  const id = variant === "id";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: pending, disabled: pending }}
      disabled={pending}
      onPress={onPress}
      style={({ pressed }) => [styles.cta, id && styles.idCta, pressed && styles.ctaPressed, pending && styles.ctaPending]}
    >
      <LinearGradient colors={id ? ["#ffdd6c", "#f4a634"] : ["#ffd877", "#e6a73e"]} style={styles.ctaFace}>
        <Text style={styles.ctaLabel}>{pending && pendingLabel ? pendingLabel : label}</Text>
      </LinearGradient>
    </Pressable>
  );
}

/** Trailing line that swaps one screen for another. */
export function FooterLine({ text, cta, onPress }: { text: string; cta: string; onPress: () => void }) {
  return (
    <Text style={styles.footerText}>
      {text}{"  "}
      <Text accessibilityRole="link" onPress={onPress} style={styles.footerLink}>{cta}</Text>
    </Text>
  );
}

/** A line inside the card that belongs to no one field. */
export function CardNote({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <Text accessibilityLiveRegion={error ? "polite" : "none"} style={error ? styles.error : styles.note}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  canvas: {
    backgroundColor: "#060816",
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  scroll: {
    alignItems: "center",
    flexGrow: 1,
    paddingBottom: 24,
    paddingHorizontal: 18,
  },
  /** Frame: full width on a phone, centred and capped on a wide web window. */
  frame: {
    maxWidth: layout.maxContentWidth,
    width: "100%",
  },
  logo: {
    alignItems: "center",
    gap: TILE_GAP,
    marginTop: 24,
  },
  logoRow: {
    flexDirection: "row",
    gap: TILE_GAP,
  },
  tile: {
    alignItems: "center",
    backgroundColor: "#fff6e2",
    borderBottomColor: tileMaterial.slab,
    borderBottomWidth: 4,
    borderRadius: 7,
    boxShadow: "0px 3px 5px rgba(0, 0, 0, 0.35)",
    height: TILE_HEIGHT,
    justifyContent: "center",
    width: TILE_WIDTH,
  },
  tileDouble: {
    backgroundColor: "#a3b483",
    borderBottomColor: "#6b7d4e",
  },
  tileLetter: {
    color: paper.ink,
    fontFamily: fonts.arcade,
    fontSize: 27,
  },
  tilePoints: {
    bottom: 2,
    color: paper.ink,
    fontFamily: fonts.arcade,
    fontSize: 10,
    position: "absolute",
    right: 4,
  },
  cardEdge: {
    borderRadius: 18,
    boxShadow: `0px 6px 0px ${tileMaterial.slab}, 0px 14px 24px rgba(0, 0, 0, 0.45)`,
    marginTop: 27,
  },
  card: {
    borderRadius: 18,
    paddingHorizontal: 20,
    paddingVertical: 22,
  },
  greeting: {
    color: paper.ink,
    fontFamily: fonts.arcade,
    fontSize: 27,
  },
  sub: {
    color: paper.body,
    fontFamily: fonts.rubik,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
  },
  form: {
    gap: 12,
    marginTop: 16,
  },
  field: {
    gap: 6,
  },
  // Android and web draw the eye as a font glyph. Let it grow with the player's text size.
  paperEye: { width: "auto", height: "auto", minWidth: 20, minHeight: 20 },
  fieldLabelRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  fieldLabel: {
    color: paper.body,
    fontFamily: fonts.rubikSemiBold,
    fontSize: 12,
    letterSpacing: 0.96,
    textTransform: "uppercase",
  },
  error: {
    color: paper.error,
    fontFamily: fonts.rubikMedium,
    fontSize: 13,
    lineHeight: 18,
  },
  hint: {
    color: paper.body,
    fontFamily: fonts.rubik,
    fontSize: 13,
    lineHeight: 18,
  },
  note: {
    color: paper.body,
    fontFamily: fonts.rubik,
    fontSize: 13,
    lineHeight: 18,
  },
  cta: {
    borderColor: "#9a5f1c",
    borderRadius: 12,
    borderWidth: 2,
    boxShadow: "0px 5px 0px #8a4f14",
    minHeight: 54,
    marginBottom: 5,
    overflow: "hidden",
  },
  idCta: {
    borderColor: "#fff0b8",
    boxShadow: "0px 4px 0px #ac521c",
    minHeight: 52,
    marginBottom: 0,
  },
  ctaPressed: {
    boxShadow: "0px 2px 0px #8a4f14",
    transform: [{ translateY: 3 }],
  },
  ctaPending: {
    opacity: 0.75,
  },
  ctaFace: {
    alignItems: "center",
    flexGrow: 1,
    justifyContent: "center",
  },
  ctaLabel: {
    color: paper.ink,
    fontFamily: fonts.arcade,
    fontSize: 19,
    letterSpacing: 0.8,
    textAlign: "center",
  },
  footer: {
    gap: 16,
    marginTop: 18,
  },
  footerText: {
    color: "#f4e4c1",
    fontFamily: fonts.rubik,
    fontSize: 14,
    textAlign: "center",
  },
  footerLink: {
    color: "#ffd877",
    fontFamily: fonts.arcade,
    fontSize: 15,
    letterSpacing: 0.6,
  },
});
