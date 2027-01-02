import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { fonts, layout } from "@/constants/theme";
import { webTestID } from "@/lib/ui/web-id";

import { Field, useSpokenError, type FieldProps } from "./auth-shell";
import { SIGN_MARGIN, signLayout } from "./sign-layout";
import { KEY_DEPTH, Marquee, Plate, type PlateFinish } from "./sign-plate";

const ink = {
  title: "#fff0d1",
  body: "#e6d3ea",
  faint: "#a898bf",
  error: "#ff9d94",
  gold: "#ffd77a",
  key: "#3a2210",
};

function useSignLayout() {
  const { width, height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  return signLayout(width, height, top, bottom);
}

/**
 * The lit sign across the square from the club, where every signed-out screen is read and filled in.
 * The street stays put behind it; the sign scrolls when the form, larger text or the keyboard needs room.
 */
export function AuthSign({
  greeting,
  sub,
  footer,
  children,
}: {
  greeting: string;
  sub: string;
  /** The plate hung under the sign: the other ways in. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { kind, scale, snug, clear, column, street } = useSignLayout();
  const { source, ...art } = street;
  const apart = kind === "apart";
  const leaves = Math.min(470, Math.max(170, width * 0.29)) / 319;

  return (
    // The id scopes the web's autofill colours to these fields (`autofill-fix.web.ts`).
    <View id={webTestID("auth-sign")} style={styles.canvas} testID="auth-sign">
      <StatusBar style="light" />
      <View
        accessible
        accessibilityLabel="Word Poker"
        accessibilityRole="header"
        style={styles.street}
      >
        <Image contentFit="fill" source={source} style={[styles.art, art]} />
      </View>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[
          styles.page,
          { minHeight: height, paddingBottom: insets.bottom + (snug ? 7 : 12), paddingTop: insets.top + clear },
          kind === "tall" && styles.pageTall,
          kind !== "tall" && { paddingLeft: insets.left + SIGN_MARGIN, paddingVertical: insets.bottom + SIGN_MARGIN / 2 },
        ]}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Image
          source={require("@/assets/images/ui/v2/auth/leaves-left.webp")}
          style={[styles.leaves, { height: 140 * leaves, left: 0, width: 160 * leaves }]}
        />
        <Image
          source={require("@/assets/images/ui/v2/auth/leaves-right.webp")}
          style={[styles.leaves, { height: 100 * leaves, right: 0, width: 110 * leaves }]}
        />
        <View style={[{ width: column }, kind === "wide" && { marginLeft: (width * 0.47 - column) / 2 - SIGN_MARGIN }]}>
          <View style={[styles.post, styles.postLeft]} />
          <View style={[styles.post, styles.postRight]} />
          <View
            style={[
              { paddingHorizontal: 29 * scale, paddingVertical: 31 * scale },
              snug && styles.cardSnug,
              apart && styles.cardApart,
            ]}
          >
            <Marquee />
            <View style={apart && styles.headingApart}>
              <Text accessibilityRole="header" style={[styles.greeting, { fontSize: apart ? 21 : 27 * scale }]}>
                {greeting}
              </Text>
              <Text style={[styles.sub, { fontSize: 14 * scale, lineHeight: 19 * scale }]}>{sub}</Text>
            </View>
            <View
              style={[
                { gap: snug ? 8 : 11 * scale, marginTop: snug ? 9 : 12 * scale },
                apart && styles.formApart,
              ]}
            >
              {children}
            </View>
          </View>
          {footer ? (
            <View style={[styles.footer, snug && styles.footerSnug, apart && styles.footerApart]}>
              <Plate finish="plate" />
              {footer}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

/** A field cut into the sign: dark, with a gold rim. */
export function SignField(props: Omit<FieldProps, "look">) {
  const { kind, scale } = useSignLayout();
  const small = { fontSize: 13 * scale, lineHeight: 18 * scale };
  return (
    <Field
      {...props}
      look={{
        tone: "night",
        eye: ink.faint,
        eyeButton: styles.eye,
        error: [styles.error, small],
        field: kind === "apart" && styles.half,
        group: { height: kind === "apart" ? 54 : 48 * scale },
        hint: [styles.body, small],
        input: { fontSize: Math.max(16, 15 * scale) },
        label: [styles.label, { fontSize: 12 * scale }],
      }}
    />
  );
}

/** What every raised key does: its face over its lower side, and a small sink when pressed. */
function Key({
  finish,
  onPress,
  label,
  height,
  pending = false,
  lastLogin = false,
  children,
}: {
  finish: PlateFinish;
  onPress: () => void;
  label?: string;
  height: number;
  pending?: boolean;
  lastLogin?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="button"
        accessibilityState={{ busy: pending, disabled: pending }}
        disabled={pending}
        onPress={onPress}
        style={({ pressed }) => [
          styles.key,
          { minHeight: height },
          pressed && styles.keyPressed,
          pending && styles.keyPending,
        ]}
      >
        <Plate finish={finish} />
        {children}
      </Pressable>
      {/* On the key's top edge, so showing it never moves the form. */}
      {lastLogin ? (
        <View pointerEvents="none" style={styles.lastLogin}>
          <Text maxFontSizeMultiplier={1} style={styles.lastLoginLabel}>LAST LOGIN</Text>
        </View>
      ) : null}
    </>
  );
}

/** The sign's one gold key. `pending` locks it and swaps its label. */
export function SignSubmit({
  label,
  pendingLabel,
  onPress,
  pending = false,
  lastLogin = false,
}: {
  label: string;
  pendingLabel?: string;
  onPress: () => void;
  pending?: boolean;
  lastLogin?: boolean;
}) {
  const { kind, scale } = useSignLayout();
  return (
    <View style={kind === "apart" && [styles.half, styles.submitApart]}>
      <Key finish="gold" height={kind === "apart" ? 54 : 56 * scale} lastLogin={lastLogin} onPress={onPress} pending={pending}>
        <Text style={[styles.submitLabel, { fontSize: 20 * scale }]}>{pending && pendingLabel ? pendingLabel : label}</Text>
      </Key>
    </View>
  );
}

/** Free handles under a taken one; tapping a tile fills the field. */
export function SuggestionChips({ values, onPick }: { values: string[]; onPick: (value: string) => void }) {
  return (
    <View style={styles.chips}>
      {values.map((value) => (
        <Key finish="chip" height={layout.minTouch} key={value} label={`Use ${value}`} onPress={() => onPick(value)}>
          <Text style={styles.chipLabel}>{value}</Text>
        </Key>
      ))}
    </View>
  );
}

export function PillRow({ children }: { children: ReactNode }) {
  return <View style={styles.pillRow}>{children}</View>;
}

function usePill() {
  const { kind, scale, snug } = useSignLayout();
  return { height: snug ? 48 : kind === "apart" ? 52 : 50 * scale, fontSize: snug ? 14 : kind === "apart" ? 15 : 16 };
}

export function Pill({ label, onPress }: { label: string; onPress: () => void }) {
  const { height, fontSize } = usePill();
  return (
    <View style={styles.pillSlot}>
      <Key finish="pill" height={height} onPress={onPress}>
        <Text style={[styles.pillLabel, { fontSize }]}>{label}</Text>
      </Key>
    </View>
  );
}

const SOCIAL_MARKS = {
  apple: {
    label: "Apple",
    viewBox: "0 0 814 1000",
    paths: [{ fill: "#fff", d: "M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z" }],
  },
  google: {
    label: "Google",
    viewBox: "0 0 48 48",
    paths: [
      { fill: "#EA4335", d: "M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" },
      { fill: "#4285F4", d: "M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" },
      { fill: "#FBBC05", d: "M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" },
      { fill: "#34A853", d: "M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" },
    ],
  },
};

/** A provider's own mark on its own colour: Apple's black, Google's cream. */
export function SocialPill({ provider, onPress, lastLogin = false }: { provider: keyof typeof SOCIAL_MARKS; onPress: () => void; lastLogin?: boolean }) {
  const { height, fontSize } = usePill();
  const mark = SOCIAL_MARKS[provider];
  const apple = provider === "apple";
  return (
    <View style={styles.pillSlot}>
      <Key
        finish={apple ? "black" : "cream"}
        height={height}
        label={`Continue with ${mark.label}`}
        lastLogin={lastLogin}
        onPress={onPress}
      >
        {/* In a view, or the web paints the plate over a bare svg. */}
        <View>
          <Svg height={17} viewBox={mark.viewBox} width={apple ? 14 : 17}>
            {mark.paths.map((path) => <Path d={path.d} fill={path.fill} key={path.fill} />)}
          </Svg>
        </View>
        <Text style={[styles.socialLabel, apple && styles.socialLabelApple, { fontSize }]}>{mark.label}</Text>
      </Key>
    </View>
  );
}

/** The lines that swap one screen for another, side by side where they fit. */
export function FooterLines({ children }: { children: ReactNode }) {
  return <View style={styles.lines}>{children}</View>;
}

export function FooterLine({ text, cta, onPress, disabled = false }: { text: string; cta: string; onPress: () => void; disabled?: boolean }) {
  return (
    <View style={styles.line}>
      <Text style={styles.lineText}>{text}</Text>
      <Pressable accessibilityRole="link" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.link, disabled && styles.keyPending]}>
        <Text style={styles.lineLink}>{cta}</Text>
      </Pressable>
    </View>
  );
}

/** A right-aligned link inside the form. */
export function SignLink({ label, onPress }: { label: string; onPress: () => void }) {
  const { kind, scale } = useSignLayout();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      style={[styles.link, styles.formLink, kind === "apart" && [styles.half, styles.formLinkApart]]}
    >
      <Text style={[styles.formLinkLabel, { fontSize: 15 * scale }]}>{label}</Text>
    </Pressable>
  );
}

/** A line of the form that belongs to no one field. */
export function SignNote({ children, error = false }: { children: string; error?: boolean }) {
  const { kind, scale } = useSignLayout();
  useSpokenError(error ? children : undefined);
  return (
    <Text
      accessibilityLiveRegion={error ? "polite" : "none"}
      role={error ? "alert" : undefined}
      style={[
        error ? styles.error : styles.body,
        { fontSize: 13 * scale, lineHeight: 18 * scale },
        kind === "apart" && styles.whole,
      ]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  canvas: {
    backgroundColor: "#04061c",
    flex: 1,
  },
  street: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
    pointerEvents: "none",
  },
  art: {
    position: "absolute",
  },
  /** Clips the posts, which run on past the bottom however tall the sign gets. */
  page: {
    overflow: "hidden",
    justifyContent: "center",
  },
  pageTall: {
    alignItems: "center",
    justifyContent: "flex-start",
  },
  leaves: {
    bottom: 0,
    pointerEvents: "none",
    position: "absolute",
  },
  post: {
    backgroundColor: "#4a2438",
    borderColor: "#2a1226",
    borderLeftColor: "#c06a5c",
    borderLeftWidth: 5,
    borderRightWidth: 8,
    bottom: -900,
    position: "absolute",
    top: 60,
    width: 26,
  },
  postLeft: {
    left: "14%",
  },
  postRight: {
    right: "14%",
  },
  cardSnug: {
    paddingBottom: 25,
    paddingTop: 27,
  },
  cardApart: {
    paddingBottom: 23,
    paddingHorizontal: 30,
    paddingTop: 26,
  },
  headingApart: {
    alignItems: "baseline",
    columnGap: 10,
    flexDirection: "row",
    flexWrap: "wrap",
  },
  greeting: {
    color: ink.title,
    fontFamily: fonts.arcade,
  },
  sub: {
    color: ink.body,
    fontFamily: fonts.rubikMedium,
    marginTop: 3,
  },
  formApart: {
    columnGap: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 6,
    rowGap: 8,
  },
  /** Half of a two-column row: basis plus growth, so the gap never pushes the second one down. */
  half: {
    flexBasis: "45%",
    flexGrow: 1,
  },
  whole: {
    width: "100%",
  },
  label: {
    color: ink.body,
  },
  body: {
    color: ink.body,
    fontFamily: fonts.rubikMedium,
  },
  error: {
    color: ink.error,
    fontFamily: fonts.rubikSemiBold,
  },
  eye: {
    height: layout.minTouch,
    width: 48,
  },
  key: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
    justifyContent: "center",
    paddingBottom: KEY_DEPTH,
    paddingHorizontal: 10,
  },
  keyPressed: {
    transform: [{ translateY: 3 }],
  },
  keyPending: {
    opacity: 0.75,
  },
  submitLabel: {
    color: ink.key,
    fontFamily: fonts.arcade,
    letterSpacing: 0.8,
  },
  submitApart: {
    justifyContent: "flex-end",
  },
  lastLogin: {
    alignSelf: "center",
    backgroundColor: "#3a2210",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    position: "absolute",
    top: -9,
  },
  lastLoginLabel: {
    color: "#ffd877",
    fontFamily: fonts.rubikSemiBold,
    fontSize: 11,
    letterSpacing: 0.6,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
  },
  chipLabel: {
    color: ink.key,
    fontFamily: fonts.arcade,
    fontSize: 14,
  },
  footer: {
    gap: 9,
    marginTop: 9,
    paddingHorizontal: 16,
    paddingVertical: 5,
  },
  footerSnug: {
    gap: 4,
    paddingHorizontal: 13,
  },
  footerApart: {
    gap: 0,
    marginTop: 5,
    paddingVertical: 2,
  },
  pillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 9,
  },
  pillSlot: {
    flexGrow: 1,
  },
  pillLabel: {
    color: "#ffe9c4",
    fontFamily: fonts.arcade,
  },
  socialLabel: {
    color: "#1f1f1f",
    fontFamily: fonts.rubikMedium,
  },
  socialLabelApple: {
    color: "#fff",
  },
  lines: {
    columnGap: 22,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
  },
  line: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
  },
  lineText: {
    color: "#f8e9cc",
    fontFamily: fonts.rubikMedium,
    fontSize: 14,
  },
  link: {
    justifyContent: "center",
    minHeight: layout.minTouch,
  },
  lineLink: {
    color: "#ffd877",
    fontFamily: fonts.arcade,
    fontSize: 16,
    letterSpacing: 0.5,
  },
  /** Its tap area overlaps the gaps either side, so 44 points cost the form less height. */
  formLink: {
    alignSelf: "flex-end",
    marginVertical: -8,
  },
  formLinkApart: {
    alignItems: "flex-start",
    alignSelf: "center",
    marginVertical: 0,
  },
  formLinkLabel: {
    color: ink.gold,
    fontFamily: fonts.arcade,
    textDecorationLine: "underline",
  },
});
