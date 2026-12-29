/**
 * confirm-sheet.tsx — the navy sheet that confirms a store purchase (STO-1045, design 1a).
 *
 * A felt-table preview (the set's POKER tiles, or a pile of coins), the title, one line, then the
 * action: BUY with the price, or GET COINS when a tile set costs more than the player holds.
 * CANCEL and the scrim close it.
 */

import { LinearGradient } from "expo-linear-gradient";
import { useRef, type ReactNode, type Ref } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { zoomStyle } from "@/components/screens/game/screen-scale";
import { fonts, layout } from "@/constants/theme";
import { formatCoins } from "@/lib/ui/format";
import { MODAL_ORIENTATIONS } from "@/lib/ui/modal-orientations";

import { DialogClose, DialogScrim } from "./dialog-parts";
import { CoinPile, GoldButton, OutlineButton, STORE } from "./store-art";

const SHEET = ["#141f45", "#0a1028"] as const;
const FELT = ["#3a8a56", "#174a2b"] as const;

export type SheetLine = { readonly text: string; readonly tone?: "short" };

export interface ConfirmSheetProps {
  title: string;
  /** What sits on the felt: tile previews, or a pile of coins. */
  preview: ReactNode;
  line: SheetLine;
  /** The primary button: BUY · price, or GET COINS. */
  action: { label: string; accessibilityLabel: string; onPress: () => void };
  /** The desktop zoom. Set only where the Store is a dialog. */
  dialogScale?: number;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
}

/** The sheet's coins for a pack: a bigger pile for a bigger pack, as on its card. */
export function PackPreview({ index }: { index: number }) {
  return <CoinPile count={Math.min(6, index + 2)} dx={36} dy={20} edge={3} size={48} top={28} />;
}

/** A phone confirms in a bottom sheet; a desktop, which passes its zoom, in a centred dialog. */
export function ConfirmSheet({ dialogScale, ...props }: ConfirmSheetProps) {
  return dialogScale === undefined ? <PhoneSheet {...props} /> : <CheckoutDialog {...props} scale={dialogScale} />;
}

type CheckoutProps = Omit<ConfirmSheetProps, "dialogScale">;

function Copy({ title, line, error, style }: Pick<CheckoutProps, "title" | "line" | "error"> & { style?: StyleProp<TextStyle> }) {
  return (
    <View style={styles.copy}>
      <Text accessibilityRole="header" style={[styles.title, style]}>{title}</Text>
      <Text style={[styles.line, style, line.tone === "short" && styles.short]} testID="store-sheet-line">{line.text}</Text>
      {error ? <Text accessibilityLiveRegion="polite" style={[styles.line, style, styles.short]} testID="store-sheet-error">{error}</Text> : null}
    </View>
  );
}

function Actions({ action, busy, onCancel, cancelDisabled, cancelRef, style }: Pick<CheckoutProps, "action" | "busy" | "onCancel"> & {
  cancelDisabled?: boolean;
  cancelRef?: Ref<View>;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.actions, style]}>
      <OutlineButton disabled={cancelDisabled} label="CANCEL" onPress={onCancel} ref={cancelRef} size="lg" style={styles.cancel} testID="store-sheet-cancel" />
      <GoldButton
        accessibilityLabel={action.accessibilityLabel}
        disabled={busy}
        label={busy ? "BUYING…" : action.label}
        onPress={action.onPress}
        size="lg"
        style={styles.confirm}
        testID="store-sheet-confirm"
      />
    </View>
  );
}

/** The Modal owns its focus trap, Escape key and focus restoration, above the Store's own dialog. */
function CheckoutDialog({ title, preview, line, action, busy, error, onCancel, scale }: CheckoutProps & { scale: number }) {
  const cancel = useRef<View>(null);
  return (
    <Modal
      accessibilityLabel={title}
      animationType="none"
      onRequestClose={busy ? undefined : onCancel}
      onShow={() => cancel.current?.focus()}
      transparent
      visible
    >
      <View style={[StyleSheet.absoluteFill, styles.overlay]}>
        <DialogScrim onPress={busy ? undefined : onCancel} style={styles.dialogScrim} testID="store-sheet-scrim" />
        <View style={[styles.checkout, zoomStyle(scale)]} testID="store-sheet-dialog">
          <DialogClose disabled={busy} label="Close purchase confirmation" onPress={onCancel} testID="store-sheet-close" />
          <ScrollView>
            <LinearGradient colors={SHEET} style={styles.dialog} testID="store-sheet">
              <LinearGradient colors={FELT} style={[styles.felt, styles.dialogPreview]}>{preview}</LinearGradient>
              <Copy error={error} line={line} style={styles.center} title={title} />
              <Actions action={action} busy={busy} cancelDisabled={busy} cancelRef={cancel} onCancel={onCancel} />
            </LinearGradient>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function PhoneSheet({ title, preview, line, action, busy, error, onCancel }: CheckoutProps) {
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const maxHeight = height - insets.top;
  const textScale = Math.max(1, fontScale);
  // Reserve the extra height of the title, caption and two lines of price at larger text sizes.
  const available = maxHeight - insets.bottom - 85 * (textScale - 1);
  // Keep a long price together. Stacking the actions adds a 54-point button and a 10-point gap.
  const inline = Math.min(width, layout.maxContentWidth) >= 320 * textScale && available < 350 + 64;
  const room = inline ? available : available - 64;
  // Keep the quantity in view before spending the remaining space on the felt.
  const compact = room < 350;
  const gap = compact ? 8 : 14;
  // SlideInDown locks in the first layout position, before Android finishes measuring the copy.
  const enter = FadeInDown.duration(300)
    .easing(Easing.bezier(0.32, 0.72, 0, 1))
    .withInitialValues({ opacity: 1, transform: [{ translateY: height }] });
  return (
    <Modal animationType="none" onRequestClose={onCancel} statusBarTranslucent supportedOrientations={MODAL_ORIENTATIONS} transparent visible>
      <Animated.View entering={FadeIn.duration(200)} style={styles.scrim}>
        <Pressable accessibilityLabel="Close" accessibilityRole="button" onPress={onCancel} style={StyleSheet.absoluteFill} testID="store-sheet-scrim" />
      </Animated.View>
      <Animated.View entering={enter} style={styles.slot}>
        <LinearGradient
          colors={SHEET}
          style={[styles.bottom, { maxHeight, gap, paddingTop: compact ? 8 : 12, paddingBottom: (compact ? 12 : 34) + insets.bottom }]}
          testID="store-sheet"
        >
          <View style={styles.handle} />
          {/* Keep both actions in reach when a phone turns sideways or text wraps. */}
          <ScrollView bounces={false} contentContainerStyle={{ gap }}>
            {room >= 250 ? <LinearGradient colors={FELT} style={[styles.felt, compact && styles.shortFelt]}>{preview}</LinearGradient> : null}
            <Copy error={error} line={line} title={title} />
          </ScrollView>
          <Actions action={action} busy={busy} onCancel={onCancel} style={inline && styles.inlineActions} />
        </LinearGradient>
      </Animated.View>
    </Modal>
  );
}

/** The sheet's line for a tile set: what's left after, or how many coins are missing. */
export function tileSetLine(price: number, coins: number | null): SheetLine {
  if (coins !== null && coins < price) return { text: `You need ${formatCoins(price - coins)} more coins.`, tone: "short" };
  if (coins === null) return { text: `Costs ${formatCoins(price)} coins.` };

  return { text: `Costs ${formatCoins(price)} coins. You’ll have ${formatCoins(coins - price)} left.` };
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: "rgba(4, 6, 14, 0.65)", bottom: 0, left: 0, position: "absolute", right: 0, top: 0 },
  slot: { alignSelf: "center", bottom: 0, maxWidth: layout.maxContentWidth, position: "absolute", width: "100%" },
  overlay: { alignItems: "center", justifyContent: "center" },
  dialogScrim: { backgroundColor: "rgba(9, 5, 26, 0.72)" },
  checkout: {
    backgroundColor: "#120b2a",
    borderRadius: 24,
    boxShadow: `0px 0px 0px 2px ${STORE.gold}, 0px 5px 0px 2px ${STORE.lip}, 0px 24px 72px rgba(0,0,0,0.65)`,
    maxHeight: "90%",
    maxWidth: "92%",
    overflow: "hidden",
    width: 480,
  },
  dialog: { gap: 22, paddingHorizontal: 28, paddingTop: 30, paddingBottom: 32 },
  dialogPreview: { marginHorizontal: 40 },
  center: { textAlign: "center" },
  bottom: {
    paddingHorizontal: 20,
    borderTopColor: STORE.gold,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 2,
    boxShadow: "0px -14px 40px rgba(0, 0, 0, 0.6)",
  },
  handle: { alignSelf: "center", backgroundColor: "rgba(243, 230, 196, 0.3)", borderRadius: 3, height: 5, width: 42 },
  felt: {
    alignItems: "center",
    borderColor: STORE.lip,
    borderRadius: 65,
    borderWidth: 7,
    boxShadow: "0px 4px 0px #3a1c0c",
    height: 130,
    justifyContent: "center",
  },
  shortFelt: { height: 94 },
  copy: { gap: 6 },
  title: { color: STORE.cream, fontFamily: fonts.arcade, fontSize: 24, letterSpacing: 0.7, lineHeight: 25 },
  line: { color: STORE.mute, fontFamily: fonts.rubik, fontSize: 14, lineHeight: 20 },
  short: { color: STORE.short },
  // Keep prices intact. If the two labels need more room they each get a full row.
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  inlineActions: { flexWrap: "nowrap" },
  cancel: { flexGrow: 1, flexShrink: 1, minWidth: 100 },
  confirm: { flexGrow: 1.6, flexShrink: 1, minWidth: 160 },
});
