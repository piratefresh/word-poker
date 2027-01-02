import { HistoryProvider } from "@/lib/history/history-provider";
import { Caveat_700Bold } from "@expo-google-fonts/caveat";
import { Fredoka_600SemiBold, Fredoka_700Bold } from "@expo-google-fonts/fredoka";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_700Bold,
  Inter_800ExtraBold,
} from "@expo-google-fonts/inter";
import {
  JetBrainsMono_400Regular,
  JetBrainsMono_600SemiBold,
} from "@expo-google-fonts/jetbrains-mono";
import { LilitaOne_400Regular } from "@expo-google-fonts/lilita-one";
import {
  NotoSerif_400Regular,
  NotoSerif_700Bold,
  NotoSerif_700Bold_Italic,
} from "@expo-google-fonts/noto-serif";
import { RobotoSlab_800ExtraBold } from "@expo-google-fonts/roboto-slab";
import { useFonts } from "expo-font";
import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import { DarkTheme, router, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { PostHogProvider } from "posthog-react-native";

import { authClient } from "@/auth/client/auth-client";
import { GAME_CENTER_AVAILABLE, restoreWithGameCenter } from "@/auth/client/game-center";
import { changeSessionIfSignedOut } from "@/auth/client/session-coordinator";
import { AnimatedSplashOverlay } from "@/components/animated-icon";
import { TableInviteBanner } from "@/components/ui/table-invite-banner";
import { LoaderOverlay } from "@/components/ui/loader-overlay";
import { leaveTable } from "@/features/online/room-session";
import { usePresence } from "@/lib/friends/use-presence";
import { posthog } from "@/lib/analytics/posthog";
import { usePushRegistration } from "@/lib/friends/use-push-registration";
import {
  destinationFromURL,
  rememberDestination,
  rememberReferral,
  takeDestination,
  type Destination,
} from "@/lib/navigation/pending-destination";
import { QuestsProvider } from "@/lib/quests/quests-provider";
import { TierUpOverlay } from "@/components/screens/vip/tier-up-overlay";
import { TileSetsProvider } from "@/lib/tile-sets/tile-sets-provider";
import { E2E_AUTH_BYPASS } from "@/lib/testing/e2e";
import { useRevenueCatIdentity } from "@/lib/wallet/use-revenuecat";

SplashScreen.preventAutoHideAsync();

/**
 * Gesture Handler's root, because the app now owns gestures: the word builder's tiles are
 * dragged with `react-native-reanimated-dnd`, which rides on this view the same way every
 * Gesture Handler app does. Above the theme provider, so nothing inside has to know.
 */
const styles = StyleSheet.create({
  root: { flex: 1 },
});

const RESTORING = [{ atMs: 0, message: "Signing in", detail: "Game Center" }] as const;

/** How long a signed-out iOS launch hides sign-in while Game Center answers. */
const RESTORE_COVER_MS = 15_000;

export function RootLayout() {
  const { data: session, isPending } = authClient.useSession();
  const identifiedUserId = useRef<string | null>(null);
  // Better Auth puts a signed-out session back to pending on every refetch (each return to the
  // foreground). Only the first check may hold the UI: unmounting the Stack on a later one remounts
  // it at sign-in, which throws away the route a link just opened (the emailed reset link).
  const [sessionChecked, setSessionChecked] = useState(false);
  if (!isPending && !sessionChecked) setSessionChecked(true);
  // Purchases credit the signed-in player's Wallet, so RevenueCat follows the session (STO-346).
  useRevenueCatIdentity(session?.user.id);
  const account = !!session && !session.user.isAnonymous;
  const presence = usePresence(account);
  usePushRegistration(account ? session.user.id : undefined);

  // E2E builds have no auth server and no account: the guard takes their word for it instead
  // of holding the table behind a session nothing can start (`src/lib/testing/e2e.ts`).
  const authed = E2E_AUTH_BYPASS || !!session;
  // A guest can still reach sign-up: the results screen offers to turn the guest into an account.
  const showAuth = !authed || !!session?.user.isAnonymous;

  // The design system asks for these families by name (`fonts.*`), so they have to
  // be registered before the first frame paints.
  const [fontsLoaded] = useFonts({
    Rubik_400Regular: require("@/assets/fonts/rubik-regular.ttf"),
    Rubik_500Medium: require("@/assets/fonts/rubik-medium.ttf"),
    Rubik_600SemiBold: require("@/assets/fonts/rubik-semibold.ttf"),
    Caveat_700Bold,
    Fredoka_600SemiBold,
    Fredoka_700Bold,
    RobotoSlab_800ExtraBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_700Bold,
    Inter_800ExtraBold,
    JetBrainsMono_400Regular,
    JetBrainsMono_600SemiBold,
    LilitaOne_400Regular,
    NotoSerif_400Regular,
    NotoSerif_700Bold,
    NotoSerif_700Bold_Italic,
  });

  // Signed out on iOS: Game Center may sign straight back in (STO-591) once the UI is up to present
  // its sheet. It checks the guest/sign-out choice and yields to any session that appears first.
  // Until it settles a plain cover hides the sign-in screen, so a returning player never sees it
  // flash; the cover is a view, not the native splash, so Apple's sheet can still present over it.
  // Capped, in case GameKit never answers.
  const signedOut = !E2E_AUTH_BYPASS && sessionChecked && !session && fontsLoaded;
  const [restoring, setRestoring] = useState(GAME_CENTER_AVAILABLE && !E2E_AUTH_BYPASS);

  // The session is the authentication boundary for every login method, including social and
  // platform restores. Identifying here lets all subsequent events and captured exceptions
  // inherit Better Auth's stable user ID without repeating identity at individual call sites.
  useEffect(() => {
    const user = session?.user;
    const userId = user && !user.isAnonymous ? user.id : null;
    if (identifiedUserId.current === userId) return;

    if (identifiedUserId.current !== null) posthog?.reset();
    if (userId && user) {
      posthog?.identify(userId, {
        $set: {
          email: user.email,
          name: user.name,
        },
      });
    }
    identifiedUserId.current = userId;
  }, [session]);

  useEffect(() => {
    if (!signedOut) return;
    const cap = setTimeout(() => setRestoring(false), RESTORE_COVER_MS);
    // Signed in: lifted only once the new session has been read, so sign-in does not flash first.
    void restoreWithGameCenter()
      .then((signedIn) => (signedIn ? authClient.getSession() : null))
      .catch(() => null)
      .finally(() => setRestoring(false));
    return () => clearTimeout(cap);
  }, [signedOut]);

  // Keep the splash screen up until the first session check and the fonts resolve, so
  // a signed-in user never sees the sign-in screen flash on a cold load. An E2E build's
  // session check can only fail — nothing is listening — so it does not wait on one.
  if ((!sessionChecked && !E2E_AUTH_BYPASS) || !fontsLoaded) return null;

  const content = (
    <DeepLinks session={!!session} account={account}>
      <GestureHandlerRootView style={styles.root}>
        <KeyboardProvider>
        <ThemeProvider value={DarkTheme}>
          <QuestsProvider>
          <TileSetsProvider>
            <HistoryProvider>
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Protected guard={showAuth}>
                  {/* One street behind them all, so it holds still while the sign changes. */}
                  <Stack.Screen name="sign-in" options={{ animation: 'fade' }} />
                  <Stack.Screen name="sign-up" options={{ animation: 'fade' }} />
                  <Stack.Screen name="forgot-password" options={{ animation: 'fade' }} />
                </Stack.Protected>
                <Stack.Protected guard={authed}>
                  <Stack.Screen name="(tabs)" options={{ orientation: 'portrait' }} />
                  <Stack.Screen name="warm-up" />
                  {/* Home's door walk ends on Tutorial's own green, so a slide would break it. */}
                  <Stack.Screen name="tutorial" options={{ animation: 'fade' }} />
                  <Stack.Screen name="story" />
                  <Stack.Screen name="story-hand" />
                  <Stack.Screen name="offline" options={{ animation: "none" }} />
                  <Stack.Screen name="online" />
                  <Stack.Screen name="hosted" />
                  <Stack.Screen name="friend/[code]" />
                  <Stack.Screen name="online/[roomId]" />
                  {/* The VIP back room brings its own velvet-curtain transition (STO-1170). */}
                  <Stack.Screen name="vip" options={{ animation: "none" }} />
                </Stack.Protected>
                <Stack.Protected guard={__DEV__}>
                  <Stack.Screen name="dev-ledger" />
                </Stack.Protected>
                {/* Outside the guards: the emailed reset link may land while a stale
                    session is still on the device, and the reset has to win. */}
                <Stack.Screen name="reset-password" />
                {/* So is the verification link: it may be opened where nobody is signed in. */}
                <Stack.Screen name="verify-email" options={{ animation: 'fade' }} />
                <Stack.Screen name="delete-account" />
                <Stack.Screen name="privacy" />
                <Stack.Screen name="beta" />
                <Stack.Screen name="policy" />
              </Stack>
              {restoring && !session ? (
                <LoaderOverlay steps={RESTORING} testID="game-center-restoring" tips={false} />
              ) : null}
              <AnimatedSplashOverlay />
              <TableInviteBanner invite={presence.invite} onDismiss={presence.dismiss} />
              <TierUpOverlay />
            </HistoryProvider>
          </TileSetsProvider>
          </QuestsProvider>
        </ThemeProvider>
        </KeyboardProvider>
      </GestureHandlerRootView>
    </DeepLinks>
  );

  return posthog ? <PostHogProvider client={posthog}>{content}</PostHogProvider> : content;
}

/**
 * The app's arrival links — `wordpoker://online?room=…` and its web equivalent.
 *
 * A link can arrive before the device can take it: the guard bounces a signed-out device to
 * sign-in, and by the time a session exists the URL that started it is long gone. So the launch
 * URL and every later one are read here, above the guard, and a link that names a table is held
 * (`pending-destination`) until there is a session to land it with. Nothing is navigated to that
 * the guard would immediately throw away.
 */
// On web the guard has already bounced a signed-out visitor to /sign-in by the time an effect asks
// Linking for the launch URL, so the invite is read here, before the router renders.
const WEB_LAUNCH_URL = typeof document === "undefined" ? null : document.URL;

function needsAccount(destination: Destination): boolean {
  return destination.pathname === "/friends" || destination.pathname === "/hosted" || destination.pathname === "/verify-email";
}

function DeepLinks({
  session,
  account,
  children,
}: {
  session: boolean;
  account: boolean;
  children: ReactNode;
}) {
  // The launch URL is the app's own; only the first run may read it, or a later session change
  // would re-follow the link the device was already started with.
  const launchRead = useRef(false);
  const initialConsumed = useRef(false);
  const [initialDestination, setInitialDestination] =
    useState<Destination | null>(null);

  // A friend arriving by invite link has no account and should not need one: a link that names a
  // table opens a guest session on its own (STO-581), whether it launched the app or arrived while
  // it was open. One try per launch; if it fails, the sign-in screen's "Play as guest" is still there.
  const guestTried = useRef(false);
  const playAsGuest = useCallback(() => {
    if (guestTried.current) return;
    guestTried.current = true;
    // On iOS the launch's Game Center restore goes first: a guest queued ahead of it would win the
    // session, so a returning player would land as a guest with sign-in flashing underneath.
    const restored = GAME_CENTER_AVAILABLE ? restoreWithGameCenter().catch(() => false) : Promise.resolve(false);
    void restored.then(() => changeSessionIfSignedOut(() => authClient.signIn.anonymous())).catch(() => {});
  }, []);

  useEffect(() => {
    if (!launchRead.current) {
      launchRead.current = true;
      // Do not cancel this promise when auth changes: a signed-out launch can resolve after the
      // user signs in, and the current session must decide whether it is routed or remembered.
      void (WEB_LAUNCH_URL !== null ? Promise.resolve(WEB_LAUNCH_URL) : Linking.getInitialURL())
        .then((url) => {
          rememberReferral(url);
          setInitialDestination(destinationFromURL(url) ?? null);
        })
        .catch(() => {});
    }
  }, []);

  // A link that arrives while the app is open: a URL, or a tapped notification carrying one (STO-585).
  const follow = useCallback((url: string) => {
    rememberReferral(url);
    const destination = destinationFromURL(url);
    if (!destination) return;
    if (session && (!needsAccount(destination) || account)) {
      router.replace(destination);
      return;
    }
    rememberDestination(destination);
    if (!session && !needsAccount(destination)) playAsGuest();
  }, [account, session, playAsGuest]);

  useEffect(() => {
    const arriving = Linking.addEventListener("url", ({ url }) => follow(url));
    return () => arriving.remove();
  }, [follow]);

  // A notification tapped while the app was closed is the launch's own link, read once.
  const notificationRead = useRef(false);
  useEffect(() => {
    if (Platform.OS === "web") return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const url = response?.notification.request.content.data?.url;
      if (typeof url === "string") {
        follow(url);
        // A handled push must not send a later cold launch back to an old table.
        Notifications.clearLastNotificationResponse();
      }
    };
    if (!notificationRead.current) {
      notificationRead.current = true;
      open(Notifications.getLastNotificationResponse());
    }
    const tapped = Notifications.addNotificationResponseReceivedListener(open);
    return () => tapped.remove();
  }, [follow]);

  // Signed out, the seat is not a seat: the guarded routes are unreachable until someone signs in
  // again, so the device gives the table up rather than leaving the server counting a player who
  // cannot reach it — a room counts connections, and this one would count a ghost.
  useEffect(() => {
    if (session) return;
    void leaveTable();
  }, [session]);

  useEffect(() => {
    if (
      !session &&
      !initialConsumed.current &&
      initialDestination !== null &&
      !needsAccount(initialDestination)
    ) playAsGuest();
  }, [initialDestination, session, playAsGuest]);

  // Signed in: land on whatever link was waiting for a session, once. The launch URL is kept in
  // state until it resolves, so auth can finish before Linking answers without losing the route.
  useEffect(() => {
    if (!session) return;
    const destination = takeDestination() ?? (initialConsumed.current ? null : initialDestination);
    if (!destination) return;
    if (needsAccount(destination) && !account) {
      rememberDestination(destination);
      return;
    }
    initialConsumed.current = true;
    router.replace(destination);
  }, [account, initialDestination, session]);

  return children;
}

export default RootLayout;
