import { Image, type ImageSource } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import type { ComponentProps, ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { KeyboardAwareScrollView, useKeyboardState } from "react-native-keyboard-controller";
import Animated, { cubicBezier, type CSSAnimationProperties } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useReduceMotion } from "@/components/hud/use-reduce-motion";
import { fonts, layout } from "@/constants/theme";

import { Field, GoldButton, paper, useSpokenError, type FieldProps } from "./auth-shell";
import { IdBouncer } from "./id-bouncer";
import { idLayout, type DoorPose } from "./id-layout";

const PRESENT_ID = {
  animationName: {
    from: { transform: [{ translateY: 64 }, { rotate: "4deg" }] },
    to: { transform: [{ translateY: 0 }, { rotate: "0deg" }] },
  },
  animationDuration: 280,
  animationTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
} satisfies CSSAnimationProperties;

const STAMP = {
  animationName: {
    from: { opacity: 0, transform: [{ scale: 1.38 }, { rotate: "-11deg" }] },
    "65%": { opacity: 1, transform: [{ scale: 0.95 }, { rotate: "-4deg" }] },
    to: { opacity: 1, transform: [{ scale: 1 }, { rotate: "-4deg" }] },
  },
  animationTimingFunction: cubicBezier(0.77, 0, 0.175, 1),
  animationDelay: 130,
  animationDuration: 165,
  animationFillMode: "both",
} satisfies CSSAnimationProperties;

const art = { "aria-hidden": true, pointerEvents: "none", importantForAccessibility: "no-hide-descendants" } as const;

type Action = Omit<ComponentProps<typeof GoldButton>, "variant">;

type IdCheckProps = {
  pose: DoorPose;
  wrongCode?: boolean;
  title: string;
  line: string;
  children: ReactNode;
  action?: Action;
  footer?: Pick<Action, "label" | "onPress">;
  error?: string;
  stamp?: "VERIFIED" | "EXPIRED";
};

export function IdCheck({ pose, wrongCode, title, line, children, action, footer, error, stamp }: IdCheckProps) {
  const reduced = useReduceMotion();
  const { width, height } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const keyboard = useKeyboardState((state) => state.isVisible ? state.height : 0);
  // The reset acknowledgement uses the looking-down pose with a full-size button card.
  const card = pose === "check" && action ? "forgot" : pose;
  const { wide, sideways, compact, column, left, top, bottom, visible, cardTop, cardHeight, handWidth, handRight, titleSize, lineSize } =
    idLayout(width, height, safe, keyboard, card);
  const handHeight = handWidth * 440 / 390;
  const grip = card === "check" && width < 360 ? 46 : 60;
  const hand = { width: handWidth, height: handHeight, bottom: grip - handHeight, right: handRight };
  // Keep the form centred as the keyboard opens. The code card sits against the keypad instead.
  const centerInWindow = sideways && (keyboard === 0 || card !== "check");
  // Some landscape keyboards leave barely two rows. Reserve the first for the
  // active field and use the remaining space for the next tap.
  const bottomOffset = sideways ? Math.min(52, Math.max(32, visible - safe.top - 78)) : card === "check" ? 86 : 94;
  const heading = (
    <>
      <Text accessibilityRole="header" accessibilityLiveRegion="polite"
        style={[styles.title, !wide && styles.center, { fontSize: titleSize, lineHeight: titleSize + 6 }]}>{title}</Text>
      <Text style={[styles.line, !wide && styles.center, { fontSize: lineSize, lineHeight: lineSize + 6 }]}>{line}</Text>
    </>
  );
  const footerLink = footer && (
    <Pressable accessibilityRole="link" onPress={footer.onPress} style={({ pressed }) => [styles.footer, pressed && styles.pressed]}>
      <Text style={styles.footerLabel}>{footer.label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.canvas} testID="id-check">
      <StatusBar style="light" />
      <View {...art} style={StyleSheet.absoluteFill}>
        <IdBouncer pose={pose} wrongCode={wrongCode} wide={wide} center={wide || (compact && width < 360)} reduced={reduced} />
        {wide && !sideways ? (
          <LinearGradient colors={["#04061c00", "#04061c9e", "#04061c9e"]} locations={[0, 0.3, 1]}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.sideShade} />
        ) : (
          <>
            <LinearGradient colors={["#04061cf0", "#04061cb8", "#04061c00"]} locations={[0.3, 0.54, 1]}
              style={{ height: sideways ? 130 : Math.max(180, height * 250 / 844) }} />
            <LinearGradient colors={["#04061c00", "#04061ccc"]} style={styles.footShade} />
          </>
        )}
      </View>
      {sideways && (
        <ScrollView
          style={{ position: "absolute", left: 0, width: left, height: visible, zIndex: 1 }}
          contentContainerStyle={{ minHeight: height, paddingTop: top, paddingLeft: safe.left + 16, paddingRight: 14, paddingBottom: bottom }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {heading}
          {footerLink}
        </ScrollView>
      )}
      <KeyboardAwareScrollView
        bottomOffset={bottomOffset}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        style={{ maxHeight: height }}
      >
        <View style={[styles.page, { minHeight: centerInWindow ? height : visible, paddingBottom: sideways ? 0 : bottom }, sideways && styles.beside]}>
          {!sideways && (
            <View style={{ paddingTop: top, minHeight: Math.max(0, cardTop), paddingBottom: 18,
              marginLeft: wide ? left : safe.left + 12, marginRight: wide ? safe.right + 20 : safe.right + 12 }}>
              {heading}
            </View>
          )}
          <Animated.View style={[{ marginLeft: left, width: column, marginVertical: centerInWindow ? 14 : 0 }, !reduced && PRESENT_ID]}>
            <Image {...art} source={require("@/assets/images/ui/v2/auth/hand-back.webp")} style={[styles.hand, hand]} />
            <LinearGradient colors={paper.gradient} testID="player-id"
              style={[styles.card, { minHeight: cardHeight, paddingBottom: action && !stamp ? 42 : 0 }]}>
              <View {...art} style={styles.band}>
                <Text style={styles.brand}>WORD POKER</Text>
                <Text style={styles.brand}>PLAYER ID</Text>
              </View>
              <View style={[styles.body, (pose === "check" || pose === "listen") && styles.snug]}>
                {children}
                {error && <IdError message={error} />}
                {action && <GoldButton {...action} variant="id" />}
                {stamp && (
                  <Animated.View style={[styles.stamp, { borderColor: stamp === "VERIFIED" ? "#1d6b42" : paper.error },
                    !reduced && { opacity: 0 }, !reduced && STAMP]}>
                    <Text maxFontSizeMultiplier={1} style={[styles.stampText, stamp === "EXPIRED" && styles.expired]}>{stamp}</Text>
                  </Animated.View>
                )}
              </View>
            </LinearGradient>
            {/* Android needs pointerEvents on the enclosing View so the clear pixels over the links don't eat taps. */}
            <View {...art} style={[styles.hand, hand]}>
              <Image source={require("@/assets/images/ui/v2/auth/hand-thumb.webp")} style={StyleSheet.absoluteFill} />
            </View>
          </Animated.View>
          {!sideways && footerLink && <View style={[styles.foot, { marginLeft: left, paddingTop: compact ? 6 : 16 }]}>{footerLink}</View>}
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

export function IdError({ message }: { message: string }) {
  useSpokenError(message);
  return <Text accessibilityLiveRegion="polite" role="alert" style={styles.error}>{message}</Text>;
}

export function IdField(props: Omit<FieldProps, "look">) {
  const { fontScale } = useWindowDimensions();
  return (
    <Field
      autoCapitalize="none"
      autoCorrect={false}
      disableFullscreenUI
      placeholderTextColor="#757575"
      {...props}
      look={{
        tone: "paper",
        eye: paper.body,
        field: styles.field,
        eyeButton: styles.eye,
        group: [!props.error && styles.frame, { height: Math.max(props.secret ? 48 : 50, 24 * fontScale + 16) }],
        input: styles.input,
        label: styles.label,
      }}
    />
  );
}

/** No photo is looked up for an address typed into the password form. */
export function IdHolder({ photo, children }: { photo?: ImageSource; children: ReactNode }) {
  return (
    <View style={styles.holder}>
      {photo ? (
        <Image {...art} source={photo} style={styles.photo} testID="id-photo" />
      ) : (
        <View {...art} style={styles.blank} testID="blank-photo">
          <View style={styles.head}><Text allowFontScaling={false} style={styles.question}>?</Text></View>
          <View style={styles.shoulders} />
        </View>
      )}
      <View style={[styles.details, !photo && styles.middle]}>{children}</View>
    </View>
  );
}

export function IdNote({ children }: { children: ReactNode }) {
  return <Text style={styles.note}>{children}</Text>;
}

const styles = StyleSheet.create({
  canvas: { backgroundColor: "#04061c", flex: 1 },
  sideShade: { position: "absolute", right: 0, width: "59.375%", height: "100%" },
  footShade: { position: "absolute", bottom: 0, width: "100%", height: 130 },
  page: { overflow: "hidden" },
  beside: { justifyContent: "center" },
  title: { fontFamily: fonts.arcade, color: "#fff0d1", textShadowColor: "#04061c", textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } },
  line: {
    marginTop: 6, fontFamily: fonts.rubikMedium, color: "#e6d3ea",
    textShadowColor: "#04061c", textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 },
  },
  center: { textAlign: "center" },
  hand: { position: "absolute" },
  card: {
    backgroundColor: paper.gradient[0], borderRadius: 16, overflow: "hidden",
    boxShadow: "0px 5px 0px #b98d55, 0px 16px 30px rgba(0,0,0,0.5)", transform: [{ rotate: "-2deg" }],
  },
  band: {
    minHeight: 36, paddingHorizontal: 16, backgroundColor: "#7c1f33",
    flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", alignContent: "center",
  },
  brand: { fontFamily: fonts.arcade, fontSize: 15, letterSpacing: 0.8, color: "#ffe9c4" },
  body: { paddingHorizontal: 16, paddingTop: 14, gap: 12 },
  snug: { paddingTop: 11 },
  note: { fontFamily: fonts.rubikMedium, fontSize: 15, color: paper.ink, lineHeight: 21 },
  error: { fontFamily: fonts.rubikSemiBold, fontSize: 14, color: paper.error, lineHeight: 19 },
  stamp: {
    alignSelf: "flex-start", marginTop: 6, paddingHorizontal: 12, paddingVertical: 3, borderWidth: 4, borderRadius: 9,
    backgroundColor: "rgba(255,246,226,0.72)", transform: [{ rotate: "-4deg" }],
  },
  stampText: { fontFamily: fonts.arcade, color: "#1d6b42", fontSize: 25, lineHeight: 30, letterSpacing: 1.5 },
  expired: { color: paper.error },
  foot: { marginTop: "auto", paddingRight: 16 },
  footer: { minHeight: layout.minTouch, alignSelf: "flex-start", justifyContent: "center", marginTop: "auto" },
  pressed: { opacity: 0.7 },
  footerLabel: {
    fontFamily: fonts.arcade, fontSize: 17, color: "#ffd877", letterSpacing: 0.5,
    textShadowColor: "#04061c", textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 },
  },
  field: { gap: 5 },
  eye: { height: layout.minTouch, width: layout.minTouch },
  frame: { borderColor: "#a8763c" },
  input: { paddingHorizontal: 12 },
  label: { color: paper.ink, fontSize: 14, lineHeight: 17, letterSpacing: 0, textTransform: "none" },
  holder: { flexDirection: "row", gap: 14 },
  details: { flex: 1, minWidth: 0 },
  middle: { justifyContent: "center" },
  photo: { width: 88, height: 105, borderRadius: 8 },
  blank: { width: 78, height: 94, borderRadius: 8, overflow: "hidden", alignItems: "center", backgroundColor: "#d9bd8c" },
  head: { borderRadius: 17, backgroundColor: "#a98553", marginTop: 21, width: 34, height: 34, alignItems: "center" },
  question: { fontFamily: fonts.arcade, fontSize: 25, lineHeight: 34, color: paper.gradient[0] },
  shoulders: { marginTop: 5, width: 62, height: 62, borderRadius: 31, backgroundColor: "#a98553" },
});
