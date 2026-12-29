/**
 * store-screen.tsx — the ♦ STORE tab (STO-1045, design 1a): coin packs and tile sets.
 *
 * A tab drawn over the mounted home street: a vending machine in the club, with the shop's live
 * controls in its glass (`store-frame.ts` places both) and Home's HUD on top, whose coin pill is the
 * one balance the app shows (`useQuests().coins`). Both tabs open with the daily bonus. COINS sells RevenueCat packs through `useCoinStore`; TILES buys and equips sets
 * through `useTileSets`. Every purchase goes through the confirm sheet; a toast confirms it.
 */

import { Host } from "@expo/ui";
import { Image } from "expo-image";
import { router } from "expo-router";
import { AD_REWARD_COINS, isAccountEligible, TILE_SET_PRICES, type TileSetId } from "@wordpoker/contracts";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, type ScrollView } from "react-native";
import Animated, { FadeInUp, FadeOut } from "react-native-reanimated";

import { authClient } from "@/auth/client/auth-client";
import { useReduceMotion } from "@/components/hud/use-reduce-motion";
import { FELT } from "@/components/screens/home/account-card";
import { useHomeHeader } from "@/components/screens/home/home-frame";
import { HomeHeader } from "@/components/screens/home/home-header";
import { zoomStyle } from "@/components/screens/game/screen-scale";
import { VerifyEmailCard } from "@/components/ui/verify-email-card";
import { colors, fonts } from "@/constants/theme";
import { useQuests } from "@/lib/quests/quests-provider";
import { adOutcomeNote, useRewardedAd } from "@/lib/ads/use-rewarded-ad";
import { posthog } from "@/lib/analytics/posthog";
import { useTileSets } from "@/lib/tile-sets/tile-sets-provider";
import { formatCoins } from "@/lib/ui/format";
import { useLoopsEnabled } from "@/motion";

import type { CoinPackRow } from "./coin-packs";
import { CoinPackGrid } from "./components/coin-pack-grid";
import { ConfirmSheet, PackPreview, tileSetLine } from "./components/confirm-sheet";
import { DailyBonusCard } from "./components/daily-bonus-card";
import { ShelfScroll } from "./components/shelf-scroll";
import { STORE } from "./components/store-art";
import { StoreDialog } from "./components/store-dialog";
import { STORE_PANEL_ID, StoreTabs, storeTabId, type StoreTab } from "./components/store-tabs";
import { TILE_SET_COPY, TileSetList, TilePreview } from "./components/tile-set-list";
import { WatchAdCard } from "./components/watch-ad-card";
import { storeFrame, type Cabinet, type StoreFrame } from "./store-frame";
import { ALIGNED, storeStage, type StorePhase } from "./store-stage";
import { useCoinStore } from "./use-coin-store";
import { useDailyBonus } from "./use-daily-bonus";

type Sheet = { readonly kind: "tile"; readonly set: TileSetId } | { readonly kind: "pack"; readonly row: CoinPackRow };

const TOAST_MS = 1700;

// The short reveal also covers repeat visits without replaying the flight.
const FADE_MS = 180;
const ENTER_CLUB = {
  animationName: { from: { opacity: 0.38 }, to: { opacity: 1 } },
  animationDuration: FADE_MS,
  animationTimingFunction: "ease-out",
} as const;

// Crossfade the side walls into the wider skyline while the camera centres on the glass.
const REVEAL_EDGES = {
  ...ENTER_CLUB,
  animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
  animationDelay: ALIGNED * 1000 - FADE_MS,
  animationFillMode: "both",
} as const;

function closeStore() {
  router.navigate("/");
}

function useToast() {
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((text: string) => {
    clearTimeout(timer.current);
    setToast((prev) => ({ id: (prev?.id ?? 0) + 1, text }));
    timer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  return { toast, show };
}

function useStoreBackdrop({ x, y, across, up, wide, clearTop, clearBottom }: Cabinet, reduced: boolean) {
  const awake = useLoopsEnabled();
  const [fadeUntil] = useState(() => reduced ? 0 : performance.now() + FADE_MS);
  const opened = useRef(false);
  const bounds = useMemo(
    () => awake && !reduced ? { x, y, across, up, wide, clearTop, clearBottom } : undefined,
    [awake, reduced, x, y, across, up, wide, clearTop, clearBottom],
  );
  const [{ phase: shown, cabinet, fadeIn, held }, setDisplay] = useState<{
    phase: StorePhase | null;
    cabinet?: Cabinet;
    fadeIn: boolean;
    held: boolean;
  }>({
    phase: null,
    fadeIn: !!fadeUntil,
    held: false,
  });
  // Home hides the canvas during a resize. Cover it immediately, before the new camera connects.
  const phase = shown && cabinet !== bounds ? "still" : shown;
  // Keep a press on the scene from hitting a control that appears under the finger.
  const arriving = phase === "arriving" || held;
  const hold = useCallback(() => setDisplay((value) => ({ ...value, held: true })), []);
  const release = useCallback(() => setDisplay((value) => ({ ...value, held: false })), []);
  // TabScenes mounts Store only for the active route. Geometry changes settle an existing visit.
  useLayoutEffect(() => {
    const first = !opened.current;
    opened.current = true;
    const show = (next: StorePhase) => {
      setDisplay((current) => ({
        phase: next,
        cabinet: bounds,
        fadeIn: first && current.fadeIn && next !== "arriving" && !reduced,
        held: current.held && awake,
      }));
    };
    return storeStage.open(bounds, show, performance.now(), first ? fadeUntil : 0);
  }, [awake, reduced, bounds, fadeUntil]);
  useEffect(() => {
    if (phase !== "arriving") return;
    // A suspended renderer must never leave the shop waiting on another frame.
    const timer = setTimeout(storeStage.skip, 2400);
    return () => clearTimeout(timer);
  }, [phase]);
  useEffect(() => {
    if (!arriving || typeof document === "undefined") return;
    // Touch browsers hit-test the click again after pointerup. Keep the skip target until then.
    let pending: ReturnType<typeof setTimeout> | undefined;
    let clickFrame = 0;
    const down = () => {
      clearTimeout(pending);
      cancelAnimationFrame(clickFrame);
      hold();
    };
    const up = () => {
      clearTimeout(pending);
      pending = setTimeout(release, 350); // A drag can finish without a click.
    };
    const afterClick = () => {
      clearTimeout(pending);
      clickFrame = requestAnimationFrame(() => {
        release();
        storeStage.skip();
      });
    };
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeStore();
      } else {
        storeStage.skip();
      }
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", release, true);
    document.addEventListener("click", afterClick, true);
    document.addEventListener("keydown", key, true);
    document.addEventListener("wheel", storeStage.skip, true);
    window.addEventListener("blur", release);
    return () => {
      clearTimeout(pending);
      cancelAnimationFrame(clickFrame);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", release, true);
      document.removeEventListener("click", afterClick, true);
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("wheel", storeStage.skip, true);
      window.removeEventListener("blur", release);
    };
  }, [arriving, hold, release]);
  const touch = arriving && typeof document === "undefined"
    ? { onTouchStart: hold, onTouchEnd: release, onTouchCancel: release }
    : undefined;
  return { phase, fadeIn, arriving, touch };
}

/** The first paint needs no decoded images. The still covers this outline as soon as it is ready. */
function CabinetOutline({ frame }: { frame: StoreFrame }) {
  const { glass, dialog, cabinet: { up } } = frame;
  const rim = Math.max(2, Math.round(up * 0.065));
  const crown = Math.round(up * 0.77);
  return (
    <View
      style={[styles.outline, {
        left: (dialog?.left ?? 0) + glass.left - rim,
        top: (dialog?.top ?? 0) + glass.top - rim,
        width: glass.width + rim * 2,
        height: glass.height + rim * 2,
        borderWidth: rim,
      }]}
      testID="store-frame"
    >
      <Text allowFontScaling={false} style={[styles.crown, { top: -crown - rim, lineHeight: crown, fontSize: crown / 2 }]}>STORE</Text>
    </View>
  );
}

export function StoreScreen() {
  const { window, insets, scale, left, right, rackTop, headerBottom, headerStyle, onRowLayout } = useHomeHeader();
  const frame = storeFrame({ window, insets, left, right, headerBottom, rackTop, scale, fontScale: window.fontScale });
  const zoom = zoomStyle(scale);
  const reduced = useReduceMotion();
  const { phase: backdrop, fadeIn, arriving, touch } = useStoreBackdrop(frame.cabinet, reduced);
  const { data: session } = authClient.useSession();
  const user = session?.user;
  const store = useCoinStore(user?.id);
  const { coins, refreshCoins } = useQuests();
  const tileSets = useTileSets();
  const { toast, show } = useToast();
  const daily = useDailyBonus(useCallback((reward: number) => {
    posthog?.capture("daily_bonus_claimed", { reward });
    show(`+${formatCoins(reward)} DAILY BONUS`);
  }, [show]));

  const [tab, setTab] = useState<StoreTab>("coins");
  const shelf = useRef<ScrollView>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const rewardedAd = useRewardedAd("coin_store_rewarded", user?.id);
  const [adNote, setAdNote] = useState<string | null>(null);

  const showTab = (next: StoreTab) => {
    setTab(next);
    shelf.current?.scrollTo({ y: 0, animated: false });
  };

  const watchAd = async () => {
    setAdNote(null);
    const outcome = await rewardedAd.watch();
    posthog?.capture("rewarded_ad_watched", { placement: "coin_store_rewarded", outcome });
    if (outcome === "rewarded") show(`+${AD_REWARD_COINS} COINS`);
    setAdNote(adOutcomeNote(outcome));
  };

  const open = (next: Sheet) => {
    setSheetError(null);
    setSheet(next);
  };
  const close = () => {
    setSheet(null);
    setSheetError(null);
  };

  // A pack's landing closes the sheet and re-reads the HUD's balance, which bumps the coin pill.
  const buyPack = async (row: CoinPackRow) => {
    setSheetError(null);
    const notice = await store.buy(row);
    if (!notice) return;
    if (notice.kind === "error") {
      setSheetError(notice.message);
      return;
    }
    posthog?.capture("coin_pack_purchased", {
      product_id: row.productId,
      coins: notice.kind === "added" ? notice.coins : row.coins,
      fulfillment: notice.kind,
    });
    show(notice.kind === "added" ? `+${formatCoins(notice.coins)} COINS` : "COINS ON THE WAY");
    void refreshCoins();
    setSheet(null);
  };

  const buyTileSet = async (set: TileSetId) => {
    setBusy(true);
    setSheetError(null);
    try {
      const result = await tileSets.buy(set);
      if (result.ok) {
        posthog?.capture("tile_set_purchased", {
          tile_set: set,
          coins_spent: TILE_SET_PRICES[set],
        });
        show(`${TILE_SET_COPY[set].name.toUpperCase()} TILES EQUIPPED`);
        void refreshCoins();
        setSheet(null);
      } else if (result.reason === "insufficient_coins") {
        // The balance moved under the sheet: re-read it, and the line turns to "You need…".
        void refreshCoins();
      } else if (result.reason === "pending") {
        show("PURCHASE PENDING");
        setSheet(null);
      } else {
        setSheetError(result.message);
      }
    } catch {
      setSheetError("Couldn’t buy that set. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const equip = async (set: TileSetId) => {
    show(`${TILE_SET_COPY[set].name.toUpperCase()} TILES EQUIPPED`);
    try {
      const result = await tileSets.equip(set);
      if (!result.ok) show(result.message.toUpperCase());
      else posthog?.capture("tile_set_equipped", { tile_set: set });
    } catch {
      show("COULDN’T EQUIP. TRY AGAIN.");
    }
  };

  const signedOut = store.balance.status === "signed-out";
  const owned = tileSets.state?.owned ?? [tileSets.equipped];
  const packIndex = (row: CoinPackRow) => (store.packs.status === "ready" ? Math.max(0, store.packs.rows.indexOf(row)) : 0);

  // open() chooses the first phase synchronously in layout. Never mount controls for a
  // single frame before an entrance, or let hidden offers receive touches or focus.
  const showShop = backdrop !== null && !arriving;
  const tabs = (
    <View style={[styles.tabs, zoom]}>
      {/* The sign is painted on the cabinet, so this names the page for screen readers. */}
      <View accessible accessibilityLabel="Store" accessibilityRole="header" pointerEvents="none" style={styles.heading} testID="store-heading" />
      <StoreTabs onChange={showTab} showIcons={frame.showTabIcons} tab={tab} />
    </View>
  );

  const cabinet = showShop && (
    <>
      <Animated.View
        style={[
          styles.panel,
          frame.panel,
          !frame.inGlass && styles.ownPanel,
          backdrop === "landed" && !reduced && ENTER_CLUB,
        ]}
        testID="store-shop"
      >
        {!frame.scrollTabs && tabs}
        <ShelfScroll ref={shelf}>
          {frame.scrollTabs && tabs}
          <View aria-labelledby={storeTabId(tab)} id={STORE_PANEL_ID} role="tabpanel" style={[styles.content, zoom]}>
            <DailyBonusCard bonus={daily.bonus} onClaim={daily.claim} />

            {tab === "coins" && rewardedAd.visible ? (
              <WatchAdCard busy={rewardedAd.busy} left={rewardedAd.left ?? 0} note={adNote} onWatch={() => void watchAd()} />
            ) : null}

            {signedOut ? (
              <Text style={styles.body} testID="store-signed-out">Sign in to buy coins and tile sets.</Text>
            ) : store.balance.status === "error" ? (
              <Text style={styles.error} testID="wallet-error">{store.balance.message}</Text>
            ) : null}

            {user && !user.isAnonymous && !isAccountEligible(user) && store.balance.status === "ready" && !store.balance.welcomed ? (
              <Host colorScheme="dark" matchContents={{ vertical: true }} seedColor={colors.gold} style={{ width: "100%" }}>
                <VerifyEmailCard email={user.email} testID="store-verify" />
              </Host>
            ) : null}

            {tab === "coins" ? (
              signedOut ? null : store.packs.status === "unavailable" ? (
                <Text style={styles.body} testID="store-unavailable">Coin packs are available in the mobile app.</Text>
              ) : store.packs.status === "loading" ? (
                <Text style={styles.body}>Opening the store…</Text>
              ) : store.packs.status === "error" ? (
                <Text style={styles.error} testID="store-packs-error">{store.packs.message}</Text>
              ) : (
                <CoinPackGrid
                  buying={store.buying}
                  disabled={!store.canBuy || store.buying !== null}
                  onSelect={(row) => open({ kind: "pack", row })}
                  rows={store.packs.rows}
                />
              )
            ) : (
              <TileSetList
                equipped={tileSets.equipped}
                onBuy={(set) => open({ kind: "tile", set })}
                onEquip={(set) => void equip(set)}
                owned={owned}
              />
            )}
          </View>
        </ShelfScroll>
      </Animated.View>

      {toast ? (
        <Animated.View
          entering={FadeInUp.springify().damping(14)}
          exiting={FadeOut.duration(200)}
          key={toast.id}
          pointerEvents="none"
          style={[styles.toastSlot, frame.toast]}
        >
          <View style={[styles.toast, zoom]}>
            <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={styles.toastLabel} testID="store-toast">{toast.text}</Text>
          </View>
        </Animated.View>
      ) : null}
    </>
  );

  const dialogScale = frame.dialog ? scale : undefined;
  return (
    <Animated.View {...touch} style={[styles.scene, backdrop === "still" && styles.flat, fadeIn && ENTER_CLUB]} testID="store-screen">
      <View
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={[styles.room, { width: frame.artWidth }, backdrop !== "still" && styles.hidden]}
        testID="store-room"
      >
        <CabinetOutline frame={frame} />
        <Image contentFit="fill" recyclingKey={String(frame.source)} source={frame.source} style={[styles.art, frame.art]} />
      </View>
      {showShop && frame.artWidth < window.width ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.flat, { left: frame.artWidth }]} />
      ) : null}
      {frame.edges.length > 0 ? (
        <Animated.View aria-hidden pointerEvents="none" style={[StyleSheet.absoluteFill, arriving && REVEAL_EDGES]}>
          {frame.edges.map((edge, index) => (
            <Image contentFit="fill" key={index} source={frame.source} style={[styles.art, edge]} />
          ))}
        </Animated.View>
      ) : null}

      {arriving ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Skip Store entrance"
          onPress={storeStage.skip}
          style={StyleSheet.absoluteFill}
          testID="store-arrival"
        />
      ) : null}
      <View
        onLayout={frame.pills === undefined ? onRowLayout : undefined}
        // Only the avatar and pills take touches, including over the dialog's backdrop.
        pointerEvents="box-none"
        style={[styles.header, headerStyle, { width: frame.headerWidth / scale }]}
      >
        <HomeHeader width={frame.headerWidth / scale} pillsWidth={frame.pills === undefined ? undefined : frame.pills / scale} />
      </View>

      {showShop && frame.dialog ? (
        <StoreDialog bounds={frame.dialog} onClose={closeStore} scale={scale} title="Store">
          {cabinet}
        </StoreDialog>
      ) : cabinet}

      {sheet?.kind === "tile" ? (
        <TileSetSheet
          busy={busy}
          coins={coins}
          dialogScale={dialogScale}
          error={sheetError}
          onBuy={() => void buyTileSet(sheet.set)}
          onCancel={close}
          onGetCoins={() => {
            close();
            showTab("coins");
          }}
          set={sheet.set}
        />
      ) : sheet?.kind === "pack" ? (
        <ConfirmSheet
          action={{
            label: `BUY · ${sheet.row.priceString}`,
            accessibilityLabel: `Buy for ${sheet.row.priceString}`,
            onPress: () => void buyPack(sheet.row),
          }}
          busy={store.buying === sheet.row.productId}
          dialogScale={dialogScale}
          error={sheetError}
          line={{ text: sheet.row.bonusPercent > 0 ? `Includes a ${sheet.row.bonusPercent}% bonus.` : "Coins land in your wallet." }}
          onCancel={close}
          preview={<PackPreview index={packIndex(sheet.row)} />}
          title={`${formatCoins(sheet.row.coins)} coins`}
        />
      ) : null}
    </Animated.View>
  );
}

function TileSetSheet({
  set,
  coins,
  busy,
  dialogScale,
  error,
  onBuy,
  onGetCoins,
  onCancel,
}: {
  set: TileSetId;
  coins: number | null;
  busy: boolean;
  dialogScale?: number;
  error: string | null;
  onBuy: () => void;
  onGetCoins: () => void;
  onCancel: () => void;
}) {
  const price = TILE_SET_PRICES[set];
  const line = tileSetLine(price, coins);
  const short = line.tone === "short";

  return (
    <ConfirmSheet
      action={
        short
          ? { label: "GET COINS", accessibilityLabel: "Get coins", onPress: onGetCoins }
          : { label: `BUY · ${formatCoins(price)}`, accessibilityLabel: `Buy for ${formatCoins(price)} coins`, onPress: onBuy }
      }
      busy={busy}
      dialogScale={dialogScale}
      error={error}
      line={line}
      onCancel={onCancel}
      preview={<TilePreview gap={5} scale={1.1} set={set} tilt word="POKER" />}
      title={`${TILE_SET_COPY[set].name} tiles`}
    />
  );
}

const styles = StyleSheet.create({
  scene: { flex: 1, overflow: "hidden" },
  flat: { backgroundColor: "#120b2a" },
  hidden: { opacity: 0 },
  room: { bottom: 0, left: 0, overflow: "hidden", position: "absolute", top: 0 },
  outline: { backgroundColor: "#271947", borderColor: STORE.gold, position: "absolute" },
  crown: {
    backgroundColor: "#c62664",
    borderTopLeftRadius: 9,
    borderTopRightRadius: 9,
    color: STORE.cream,
    fontFamily: fonts.arcade,
    left: -12,
    position: "absolute",
    right: -12,
    textAlign: "center",
  },
  art: { position: "absolute" },
  header: { zIndex: 2 },
  panel: { overflow: "hidden", position: "absolute" },
  ownPanel: { backgroundColor: "#1d1138", borderColor: STORE.gold, borderRadius: 16, borderWidth: 2 },
  tabs: { paddingBottom: 6, paddingHorizontal: 8, paddingTop: 8 },
  heading: { height: 1, position: "absolute", width: 1 },
  content: { gap: 12, paddingBottom: 12, paddingHorizontal: 8, paddingTop: 4 },
  body: { color: STORE.cream, fontFamily: fonts.rubik, fontSize: 14, textAlign: "center" },
  error: { color: STORE.short, fontFamily: fonts.rubik, fontSize: 14, textAlign: "center" },
  toastSlot: { alignItems: "center", position: "absolute", zIndex: 3 },
  toast: {
    backgroundColor: FELT.face,
    borderColor: FELT.edge,
    borderRadius: 999,
    borderWidth: 2,
    boxShadow: "0px 6px 14px rgba(0, 0, 0, 0.45)",
    maxWidth: "100%",
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  toastLabel: { color: FELT.ink, fontFamily: fonts.arcade, fontSize: 14, letterSpacing: 0.7, textAlign: "center" },
});
