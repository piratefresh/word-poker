import { Image } from "expo-image";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";

import { fonts, palette } from "@/constants/theme";
import { webTestID } from "@/lib/ui/web-id";

// A still of the Play Solo dealer tipping his visor, shared by every tutorial portrait.
const DEALER = require("../../../../assets/images/tutorial/dealer.webp");

export function DealerPortrait({ size }: { size: number }) {
  return (
    <View pointerEvents="none" style={[styles.medallion, { width: size, height: size, borderRadius: size / 2 }]}>
      <Image accessible={false} contentFit="contain" source={DEALER} style={StyleSheet.absoluteFill} />
    </View>
  );
}

/** A speaker and two lines of copy directly on the felt, including on short windows. */
export function Dealer({
  title,
  children,
  compact = false,
}: {
  title: string;
  children: ReactNode;
  compact?: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const small = compact || height < 495;
  const size = small ? 62 : Math.min(190, width * 0.36, height * 0.19);
  return (
    <Animated.View
      entering={reduced ? undefined : FadeIn.duration(200)}
      style={[styles.intro, small && styles.small]}
    >
      <DealerPortrait size={size} />
      <View style={[styles.spoken, small && styles.beside]}>
        <Text accessibilityRole="header" style={[styles.title, { fontSize: small ? 26 : Math.min(46, width * 0.095) }]}>
          {title}
        </Text>
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.line, small && styles.smallLine]}
        >
          {children}
        </Text>
      </View>
    </Animated.View>
  );
}

export function TutorialLink({ label, onPress, testID }: {
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      id={webTestID(testID)}
      onPress={onPress}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}
      testID={testID}
    >
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  intro: { alignItems: "center", gap: 16, maxWidth: 490, paddingHorizontal: 20, width: "100%" },
  small: { flexDirection: "row", gap: 10, maxWidth: 440 },
  medallion: {
    overflow: "hidden",
    backgroundColor: "#31102e",
    borderColor: "#ffd579",
    borderWidth: 3,
    boxShadow: "0 3px 0 #5a2d12, 0 9px 15px #071d1570, inset 0 2px 16px #1c0b29",
  },
  spoken: { alignItems: "center", gap: 4 },
  beside: { flex: 1 },
  title: {
    color: "#fff0ca",
    fontFamily: fonts.arcade,
    textAlign: "center",
    textShadowColor: "#3f200e",
    textShadowOffset: { width: 0, height: 3 },
    textShadowRadius: 1,
  },
  line: {
    color: "#fff5dd",
    fontFamily: fonts.rubikMedium,
    fontSize: 17,
    lineHeight: 22,
    textAlign: "center",
    textShadowColor: "#07180e",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  smallLine: { fontSize: 14, lineHeight: 18 },
  link: { minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  linkText: {
    color: palette.cream100,
    fontFamily: fonts.uiMedium,
    fontSize: 16,
    textShadowColor: "#231104",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  pressed: { opacity: 0.65 },
});
