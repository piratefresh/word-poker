import { isFriendCode, type Friend } from "@wordpoker/contracts";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { authClient } from "@/auth/client/auth-client";
import { useReduceMotion } from "@/components/hud/use-reduce-motion";
import { useTrayDismiss } from "@/components/screens/home/components/use-tray-dismiss";
import { HOME_NAV_RACK_OVERLAP, HOME_NAV_TAB_RISE } from "@/components/screens/home/home-nav-rack";
import { fonts } from "@/constants/theme";
import { useActiveRoomId } from "@/features/online/room-session";
import { acceptFriend, addFriend, inviteFriend, nudgeFriend, removeFriend } from "@/lib/friends/friends-client";
import { webTestID } from "@/lib/ui/web-id";

import { AddCodeCard } from "./components/add-code-card";
import { ClipboardBoard, LOWER_MS } from "./components/clipboard-board";
import { FriendRow } from "./components/friend-row";
import { InviteCard, useShareLink } from "./components/invite-card";
import { PillButton } from "./components/pill-button";
import { friendsLayout } from "./friends-layout";
import { FriendsScene } from "./friends-scene";
import { useFriendsPage } from "./hooks/use-friends-page";
import { defaultTab, EMPTY_COPY, FRIENDS_TABS, sectionsFor, tabCounts, type FriendsTab } from "./utils/friend-lists";

const TAB_LABEL: Record<FriendsTab, string> = { online: "Online", all: "All", requests: "Requests" };
const TOAST_MS = 3000;

export function FriendsScreen() {
  const { data: session } = authClient.useSession();
  const { add, tab } = useLocalSearchParams<{ add?: string; tab?: string }>();
  const stack = useNavigation<{ setOptions: (options: { orientation: "default" | "portrait" }) => void }>("/");
  // The tabs share Home's portrait lock. Only the focused Friends screen can rotate.
  useFocusEffect(useCallback(() => {
    stack.setOptions({ orientation: "default" });
    return () => stack.setOptions({ orientation: "portrait" });
  }, [stack]));

  // An account change discards cached private rows and in-flight reads.
  return <FriendsAccount key={session?.user.id ?? "signed-out"} anonymous={!session?.user || session.user.isAnonymous === true}
    code={isFriendCode(add) ? add : null} requestedTab={tab === "requests" ? "requests" : null} />;
}

function FriendsAccount({ anonymous, code, requestedTab }: { anonymous: boolean; code: string | null; requestedTab: FriendsTab | null }) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const navigation = useNavigation<{
    setParams: (params: { tab?: string }) => void;
    setOptions: (options: { tabBarBadge?: number }) => void;
  }>();
  const reduceMotion = useReduceMotion();
  const [headerHeight, setHeaderHeight] = useState(44);
  const [covered, setCovered] = useState(false);
  const [missing, setMissing] = useState(false);
  const layout = friendsLayout(window, insets, headerHeight);
  const addButton = useRef<View>(null);
  const tabButtons = useRef<Partial<Record<FriendsTab, View | null>>>({});
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roomId = useActiveRoomId();
  const { page, landingTab, loadError, message, setMessage, busy, act, refresh } = useFriendsPage(anonymous);
  const { share, sharing, showLink } = useShareLink(page?.code ?? null, setMessage);
  const [picked, setPicked] = useState<FriendsTab | null>(null);
  const [adding, setAdding] = useState(false);
  // A friend link's add card closes for good once used or dismissed; `+ Add` opens an empty one.
  const [usedCode, setUsedCode] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Start the clipboard and the approach together, once per visit.
  const [visit, setVisit] = useState<number | null>(null);
  const [lowered, setLowered] = useState(false);

  useFocusEffect(useCallback(() => {
    setVisit(performance.now());
    setCovered(false);
    setPicked(null);
    setLowered(false);
    return () => {
      if (closing.current) clearTimeout(closing.current);
      closing.current = null;
      setVisit(null);
      // A push's `?tab=requests` is for that landing only; the tab bar re-sends a route's params.
      navigation.setParams({ tab: undefined });
    };
  }, [navigation]));

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), TOAST_MS);
    return () => clearTimeout(timer);
  }, [message, setMessage]);

  const close = useCallback(() => {
    if (closing.current) return;
    setLowered(true);
    closing.current = setTimeout(() => router.navigate("/"), reduceMotion ? 0 : LOWER_MS);
  }, [reduceMotion]);
  useTrayDismiss(close);

  const counts = page ? tabCounts(page) : null;
  const badge = counts?.requests || undefined;
  useEffect(() => navigation.setOptions({ tabBarBadge: badge }), [badge, navigation]);
  const tab = picked ?? requestedTab ?? landingTab ?? (page ? defaultTab(page) : "online");
  const sections = page && !anonymous ? sectionsFor(page, tab) : [];
  const subline = anonymous ? "Play together" : counts ? `${counts.online} of ${counts.all} friends online`
    : loadError ? "Friends unavailable" : "Loading friends…";
  const formOpen = !!page && (adding || (!!code && code !== usedCode));
  const closeForm = () => {
    setAdding(false);
    setUsedCode(code);
    addButton.current?.focus();
  };
  const onRefresh = () => {
    setRefreshing(true);
    void refresh().finally(() => setRefreshing(false));
  };

  // In a room, Invite seats them at it; otherwise it hands out the friend link (STO-584 invites need a room).
  const invite = (friend: Friend) => async (): Promise<boolean> => {
    if (!roomId) {
      await share();
      return false;
    }
    try {
      await inviteFriend(friend.userId, roomId);
      setMessage(`Invite sent to ${friend.name}`);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The invite couldn't be sent.");
      return false;
    }
  };

  const nudge = (friend: Friend) => async (): Promise<boolean> => {
    try {
      setMessage(await nudgeFriend(friend.userId));
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The nudge couldn't be sent.");
      return false;
    }
  };

  // Joining a friend's table is the table's own route; it says so when the table has already started.
  const join = (seat: string) => () => router.push({ pathname: "/online/[roomId]", params: { roomId: seat } });

  const tabs = counts ? <View accessibilityRole="tablist" accessibilityLabel="Friends lists" style={styles.tabs}>
    {FRIENDS_TABS.map((id, index) => {
      const selected = id === tab;
      const alert = id === "requests" && counts.requests > 0;
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const n = FRIENDS_TABS.length;
        const next = event.key === "ArrowRight" ? (index + 1) % n : event.key === "ArrowLeft" ? (index + n - 1) % n
          : event.key === "Home" ? 0 : event.key === "End" ? n - 1 : event.key === " " ? index : null;
        if (next === null) return;
        event.preventDefault();
        const target = FRIENDS_TABS[next];
        setPicked(target);
        tabButtons.current[target]?.focus();
      };
      const web = Platform.OS === "web" ? { onKeyDown, "aria-controls": "friends-paper", tabIndex: selected ? 0 as const : -1 as const } : null;
      return <Pressable key={id} ref={(node) => { tabButtons.current[id] = node; }} {...web}
        accessibilityRole="tab" accessibilityState={{ selected }} aria-selected={selected} onPress={() => setPicked(id)}
        style={[styles.tab, selected && styles.tabSelected]} testID={`friends-tab-${id}`} id={webTestID(`friends-tab-${id}`)}>
        <Text style={[styles.tabLabel, selected && styles.tabLabelSelected]}>{TAB_LABEL[id]}</Text>
        <Text style={[styles.count, selected && styles.countSelected, alert && styles.countAlert]}>{counts[id]}</Text>
      </Pressable>;
    })}
  </View> : null;
  const titleVisible = covered || missing;

  return <View style={styles.screen} testID="friends-screen">
    <FriendsScene frame={layout.door} enteredAt={reduceMotion ? null : visit} onMissing={setMissing} />
    <LinearGradient pointerEvents="none" colors={["#180d26f5", "#180d2600"]}
      style={[styles.shade, { height: layout.headerTop + (titleVisible ? 150 : 62) }]} />
    <View style={[styles.header, {
      top: layout.headerTop, width: layout.headerWidth, paddingLeft: insets.left + 16,
      paddingRight: layout.wide ? 10 : insets.right + 16,
    }]} onLayout={({ nativeEvent }) => setHeaderHeight(nativeEvent.layout.height)}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to home" onPress={close} style={styles.back}
        testID="friends-close" id={webTestID("friends-close")}>
        <Text style={styles.backGlyph}>‹</Text>
      </Pressable>
      <View style={styles.headerCopy} pointerEvents="none">
        <View accessible accessibilityRole="header" accessibilityLabel="Friends" style={!titleVisible && styles.hiddenTitle}>
          {titleVisible ? <Text numberOfLines={1} adjustsFontSizeToFit style={styles.title}>FRIENDS</Text> : null}
        </View>
        <Text style={styles.subline}>{subline}</Text>
      </View>
      {anonymous || !page ? <View style={styles.addSpacer} /> : (
        <Pressable ref={addButton} accessibilityRole="button" accessibilityLabel="Add a friend by code"
          accessibilityState={{ expanded: formOpen }} aria-expanded={formOpen} onPress={() => formOpen ? closeForm() : setAdding(true)}
          style={styles.add} testID="friends-add" id={webTestID("friends-add")}>
          <Text style={styles.addLabel}>+ Add</Text>
        </Pressable>
      )}
    </View>

    <ClipboardBoard key={visit} layout={layout} lowered={lowered} reduced={reduceMotion || visit === null}
      tab={tab} tabs={tabs} adding={formOpen} onCover={setCovered}
      refreshing={refreshing} onRefresh={anonymous ? undefined : onRefresh}>
      {anonymous ? <View style={styles.empty}>
        <Text style={styles.emptyText}>Sign up to add friends.</Text>
        <PillButton label="Create account" tone="primary" onPress={() => router.push("/sign-up")} testID="friends-sign-up" />
      </View> : <>
        {!page && !loadError ? <View aria-hidden pointerEvents="none" testID="friends-placeholders">
          {[0, 1, 2, 3, 4].map((i) => <View style={styles.placeholder} key={i}>
            <View style={styles.placeholderFace} />
            <View style={styles.placeholderLines}>
              <View style={styles.placeholderName} />
              <View style={styles.placeholderNote} />
            </View>
          </View>)}
        </View> : null}
        {loadError ? <View style={styles.empty}>
          <Text style={styles.emptyText} accessibilityLiveRegion="polite">{loadError}</Text>
          <PillButton label="Try again" tone="primary" onPress={onRefresh} testID="friends-retry" />
        </View> : null}
        {formOpen ? <AddCodeCard key={code} initialCode={adding ? "" : code ?? ""} busy={busy} compact={layout.short}
          onAdd={async (entered) => { if (await act(() => addFriend(entered))) closeForm(); }}
          onClose={closeForm} /> : null}
        {sections.map((section) => <View key={section.kind} accessibilityLabel={section.title ?? TAB_LABEL[tab]} style={styles.section}>
          {section.title ? <View style={styles.sectionHead}>
            <Text style={[styles.sectionTitle, section.kind === "incoming" && styles.sectionAlert]}>{section.title}</Text>
            <Text style={[styles.count, styles.countSelected, section.kind === "incoming" && styles.countAlert]}>{section.rows.length}</Text>
            <View style={[styles.rule, section.kind === "incoming" && styles.ruleAlert]} />
          </View> : null}
          {section.rows.map((friend) => <FriendRow key={friend.userId} friend={friend} kind={section.kind} busy={busy}
            onAccept={() => { void act(() => acceptFriend(friend.userId)); }}
            onRemove={() => { void act(() => removeFriend(friend.userId)); }}
            onInvite={section.kind === "friends" && friend.status === "online" ? invite(friend) : undefined}
            onJoin={section.kind === "friends" && friend.status === "at-table" && friend.roomId && friend.roomId !== roomId ? join(friend.roomId) : undefined}
            onNudge={section.kind === "friends" && friend.status === "offline" ? nudge(friend) : undefined} />)}
        </View>)}
        {page && sections.length === 0 ? <Text style={[styles.emptyText, styles.emptyLine]}>{EMPTY_COPY[tab]}</Text> : null}
        {page && tab !== "requests" ? <InviteCard code={page.code} referrals={page.referrals} sharing={sharing} showLink={showLink}
          onShare={() => { void share(); }} onMessage={setMessage} /> : null}
      </>}
    </ClipboardBoard>

    {message ? <View accessibilityLiveRegion="polite" role="status" style={styles.toast} pointerEvents="none">
      <Text style={styles.toastText} testID="friends-message">{message}</Text>
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#120a1e", overflow: "hidden" },
  shade: { position: "absolute", left: 0, right: 0, top: 0 },
  header: { position: "absolute", flexDirection: "row", alignItems: "flex-start" },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: "rgba(255,232,196,0.5)",
    backgroundColor: "rgba(0,0,0,0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  backGlyph: { fontFamily: fonts.arcade, fontSize: 26, lineHeight: 30, color: "#fff4dc" },
  headerCopy: { flex: 1, alignItems: "center", paddingHorizontal: 4 },
  hiddenTitle: { position: "absolute", height: 1, width: 1 },
  title: { fontFamily: fonts.arcade, fontSize: 24, lineHeight: 24, letterSpacing: 2, color: "#ffe3ef", textShadowColor: "#ff2a6a", textShadowRadius: 14, textShadowOffset: { width: 0, height: 0 } },
  subline: { marginTop: 4, textAlign: "center", fontFamily: fonts.rubikSemiBold, fontSize: 13, color: "#ffe0ea", textShadowColor: "#180d26", textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  add: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: "#f0bd5a", boxShadow: "0px 3px 0px #9a5f1c", justifyContent: "center" },
  addLabel: { fontFamily: fonts.arcade, fontSize: 15, letterSpacing: 0.5, color: "#3a2210" },
  addSpacer: { width: 44 },
  tabs: {
    flexDirection: "row",
    gap: 4,
    minHeight: 48,
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "rgba(20,6,12,0.9)",
  },
  tab: { flexGrow: 1, minHeight: 44, flexShrink: 1, flexDirection: "row", gap: 4, alignItems: "center", justifyContent: "center", borderRadius: 999 },
  tabSelected: { backgroundColor: "#fffdf6", boxShadow: "0px 2px 6px rgba(0,0,0,0.35)" },
  tabLabel: { flexShrink: 1, fontFamily: fonts.rubikSemiBold, fontSize: 14, color: "#ffe3ef" },
  tabLabelSelected: { color: "#1e1a14" },
  count: {
    minWidth: 20,
    minHeight: 18,
    paddingHorizontal: 6,
    borderRadius: 9,
    overflow: "hidden",
    textAlign: "center",
    fontFamily: fonts.rubikSemiBold,
    fontSize: 11,
    lineHeight: 18,
    color: "#ffe3ef",
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  countSelected: { color: "#6a6152", backgroundColor: "#efe6d2" },
  countAlert: { color: "#ffffff", backgroundColor: "#e2493a" },
  section: { marginBottom: 6 },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 12, paddingHorizontal: 14, paddingBottom: 6 },
  sectionTitle: { fontFamily: fonts.hand, fontSize: 20, color: "#6a6152" },
  sectionAlert: { color: "#c0392b" },
  rule: { flex: 1, height: 2, borderRadius: 1, backgroundColor: "rgba(106,97,82,0.25)" },
  ruleAlert: { backgroundColor: "rgba(192,57,43,0.3)" },
  placeholder: { marginHorizontal: 14, height: 62, alignItems: "center", flexDirection: "row", gap: 12, borderBottomWidth: 1, borderColor: "#ece4d2" },
  placeholderFace: { height: 44, width: 44, borderRadius: 22, backgroundColor: "#efe9dc" },
  placeholderLines: { gap: 7, flex: 1 },
  placeholderName: { height: 12, width: "40%", backgroundColor: "#efe9dc" },
  placeholderNote: { height: 8, width: "26%", backgroundColor: "#f4efe5" },
  empty: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 16 },
  emptyText: { fontFamily: fonts.hand, fontSize: 22, textAlign: "center", color: "#2a2f6a" },
  emptyLine: { marginTop: 28, marginHorizontal: 16 },
  toast: {
    position: "absolute",
    bottom: HOME_NAV_RACK_OVERLAP + HOME_NAV_TAB_RISE + 9,
    alignSelf: "center",
    maxWidth: "90%",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: "#e0974a",
    backgroundColor: "rgba(10,16,30,0.92)",
  },
  toastText: { fontFamily: fonts.rubikMedium, fontSize: 13, textAlign: "center", color: "#fff4dc" },
});
