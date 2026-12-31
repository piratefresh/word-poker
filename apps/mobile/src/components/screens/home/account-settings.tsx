/**
 * account-settings.tsx — the Account sheet (STO-1044): the login form's cream menu card, sliding up
 * over the dimmed street with the HUD still showing above it.
 *
 * Every change saves on its own: a switch on tap, the display name on blur or Return, a link once
 * its flow finishes. A felt-green tag drops in near the top of the sheet to confirm each one, so
 * there is no Save or Cancel, only DONE.
 */

import { isPlaceholderEmail } from "@wordpoker/contracts";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { openBrowserAsync } from "expo-web-browser";
import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeInUp, FadeOut, SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { authClient } from "@/auth/client/auth-client";
import { GAME_CENTER_AVAILABLE, linkGameCenter } from "@/auth/client/game-center";
import { linkSocial, SOCIAL_PROVIDERS, type SocialProvider } from "@/auth/client/social-sign-in";
import { Field, paper } from "@/components/screens/auth/auth-shell";
import { BadgeMedal } from "@/components/screens/story/components/chapter-map/badge-medal";
import { storyBadges } from "@/features/story/story-badges";
import { useStoryProgress } from "@/features/story/story-progress";
import { SHOW_REGULAR_JUG, useTablePreference } from "@/features/table/table-preferences";
import { privacyOptionsRequired, showPrivacyOptions } from "@/lib/ads/rewarded-ad";
import { pickAvatarPhoto, removeAvatar, uploadAvatar } from "@/lib/avatar/avatar-client";
import { webOrigin } from "@/lib/navigation/invite-link";
import { fonts, layout } from "@/constants/theme";
import { MODAL_ORIENTATIONS } from "@/lib/ui/modal-orientations";
import { webTestID } from "@/lib/ui/web-id";

import { CardSwitch, FELT, FeltPill, Panel, Row, SectionLabel, SmallGoldButton } from "./account-card";
import { DeleteAccount } from "./delete-account";
import { NotificationSettings } from "./notification-settings";

/** Better Auth's provider ids, as the player knows them. */
const LOGIN_METHODS: Record<string, string> = { credential: "Email", "game-center": "Game Center", google: "Google", apple: "Apple" };
/** Placeholder until the real display-name rule is settled (STO-1044's open question). */
export const DISPLAY_NAME_MAX = 16;
const TAG_MS = 1600;
/** The design's sheet starts 112pt down a 54pt status bar: the HUD row's height plus a little air. */
const SHEET_BELOW_SAFE_TOP = 58;

export function displayNameError(value: string): string | null {
  const name = value.trim();
  if (!name) return "Enter a display name.";
  if (name.length > DISPLAY_NAME_MAX) return `Use ${DISPLAY_NAME_MAX} characters or fewer.`;
  return null;
}

export function AccountSettings({ onDismiss }: { onDismiss: () => void }) {
  const insets = useSafeAreaInsets();
  const { data: session } = authClient.useSession();
  // The story badges this device's run has won (STO-1129); the section waits for the first one.
  const badges = storyBadges(useStoryProgress());
  const isGuest = !!session?.user.isAnonymous;
  const userId = isGuest ? null : session?.user.id;
  const [table3D, setTable3D] = useTablePreference("table-3d");
  const [jugSounds, setJugSounds] = useTablePreference("jug-sounds");

  // Kept with the account it was read for, so a different (or no) account never shows these.
  const [loaded, setLoaded] = useState<{ userId: string; providers: string[] } | null>(null);
  const providers = userId && loaded?.userId === userId ? loaded.providers : null;
  const [listed, setListed] = useState(0);
  useEffect(() => {
    if (!userId) return;
    let current = true;
    void authClient.listAccounts().then(({ data }) => {
      if (current && data?.length) setLoaded({ userId, providers: data.map((account) => account.providerId) });
    }, () => {});
    return () => { current = false; };
  }, [userId, listed]);

  // The confirmation tag. Its id restarts the drop-in when the same message comes twice.
  const [tag, setTag] = useState<{ id: number; text: string } | null>(null);
  const tagTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flash = (text: string) => {
    clearTimeout(tagTimer.current);
    setTag((prev) => ({ id: (prev?.id ?? 0) + 1, text }));
    tagTimer.current = setTimeout(() => setTag(null), TAG_MS);
  };
  useEffect(() => () => clearTimeout(tagTimer.current), []);

  // Display name: saved on blur or Return, never while invalid.
  const [name, setName] = useState(session?.user.name ?? "");
  const savedName = useRef((session?.user.name ?? "").trim());
  const [nameSaved, setNameSaved] = useState(false);
  const [nameFailed, setNameFailed] = useState(false);
  const nameError = displayNameError(name);
  const commitName = async () => {
    const next = name.trim();
    if (displayNameError(next) || next === savedName.current) return;
    const previous = savedName.current;
    savedName.current = next;
    setName(next);
    setNameFailed(false);
    try {
      const result = await authClient.updateUser({ name: next });
      if (result.error) throw new Error(result.error.message);
      setNameSaved(true);
      flash("SAVED");
    } catch {
      savedName.current = previous;
      setNameSaved(false);
      setNameFailed(true);
    }
  };

  // Sign-in links: one at a time, since each opens a system flow.
  const [linking, setLinking] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const link = async (provider: "game-center" | SocialProvider) => {
    setLinking(provider);
    setLinkError(null);
    try {
      const result = await (provider === "game-center" ? linkGameCenter() : linkSocial(provider));
      // An identity already linked to another account stays there: nothing merges.
      if (!result.ok) {
        setLinkError(result.message);
        return;
      }
      setListed((n) => n + 1);
      flash(`${LOGIN_METHODS[provider].toUpperCase()} LINKED`);
    } catch {
      setLinkError(`Couldn’t link ${LOGIN_METHODS[provider]}. Try again.`);
    } finally {
      setLinking(null);
    }
  };

  // Avatar photo (STO-1050): accounts only. The phone shrinks the photo; the session follows the server.
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const changePhoto = async (change: () => Promise<unknown>, done: string) => {
    setPhotoBusy(true);
    setPhotoError(null);
    try {
      await change();
      flash(done);
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : "Couldn’t save your photo. Try again.");
    } finally {
      setPhotoBusy(false);
    }
  };
  const pickPhoto = async () => {
    const uri = await pickAvatarPhoto().catch(() => null);
    if (uri) await changePhoto(() => uploadAvatar(uri), "PHOTO SAVED");
  };

  // Ad consent (UMP): a way back into the form, only where the player's region requires one.
  const [privacyChoices, setPrivacyChoices] = useState(false);
  useEffect(() => {
    let current = true;
    void privacyOptionsRequired().then((required) => current && setPrivacyChoices(required), () => {});
    return () => { current = false; };
  }, []);

  const [deleting, setDeleting] = useState(false);

  const close = () => {
    // A name typed and never blurred still counts: DONE saves it on the way out.
    void commitName();
    onDismiss();
  };

  const displayName = (session?.user.name?.trim() || session?.user.email || "Player").trim();
  const email = session?.user.email && !isPlaceholderEmail(session.user.email) ? session.user.email : null;
  const signedInWith = isGuest
    ? "Guest account"
    : providers?.length
      ? `Signed in with ${providers.includes("credential") ? "email" : LOGIN_METHODS[providers[0]] ?? providers[0]}`
      : "";

  const linkRow = (provider: "game-center" | SocialProvider, linked: { caption: string }, unlinked: { caption: string }) => {
    const isLinked = !!providers?.includes(provider);
    return (
      <Row
        caption={isLinked ? linked.caption : unlinked.caption}
        end={
          isLinked ? (
            <FeltPill label="LINKED" />
          ) : (
            <SmallGoldButton
              busy={linking !== null}
              label={linking === provider ? "LINKING…" : "LINK"}
              onPress={() => { void link(provider); }}
              testID={`account-link-${provider}`}
            />
          )
        }
        key={provider}
        title={LOGIN_METHODS[provider]}
      />
    );
  };

  return (
    <Modal
      animationType="none"
      onRequestClose={close}
      statusBarTranslucent
      supportedOrientations={MODAL_ORIENTATIONS}
      transparent
      visible
    >
      <Animated.View entering={FadeIn.duration(200)} style={styles.scrim}>
        <Pressable accessibilityLabel="Close account settings" onPress={close} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View
        entering={SlideInDown.springify().damping(18).stiffness(160)}
        style={[styles.sheet, { top: insets.top + SHEET_BELOW_SAFE_TOP }]}
        testID="account-settings"
      >
        <LinearGradient colors={paper.gradient} style={StyleSheet.absoluteFill} />
        <ScrollView
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={[styles.content, { paddingBottom: 34 + insets.bottom }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.handle} />

          <View style={styles.header}>
            {/* The id says which face shows, so a flow can tell a photo from the initial. */}
            <Pressable
              accessibilityHint={isGuest ? undefined : "Choose a photo from your library"}
              accessibilityLabel={`Avatar for ${displayName}`}
              accessibilityRole={isGuest ? "image" : "button"}
              disabled={isGuest || photoBusy}
              id={webTestID(session?.user.image ? "account-avatar-photo" : "account-avatar-initial")}
              onPress={() => { void pickPhoto(); }}
              style={[styles.avatar, photoBusy && styles.busy]}
              testID={session?.user.image ? "account-avatar-photo" : "account-avatar-initial"}
            >
              {session?.user.image ? (
                <Image contentFit="cover" source={{ uri: session.user.image }} style={StyleSheet.absoluteFill} />
              ) : (
                <Text style={styles.initial}>{displayName.charAt(0).toUpperCase()}</Text>
              )}
            </Pressable>
            <View style={styles.titleBlock}>
              <Text accessibilityRole="header" style={styles.title}>Account</Text>
              {signedInWith ? <Text style={styles.subtitle}>{signedInWith}</Text> : null}
              {isGuest ? null : (
                <View style={styles.photoLinks}>
                  <Pressable accessibilityRole="button" disabled={photoBusy} hitSlop={6} id={webTestID("account-photo-change")} onPress={() => { void pickPhoto(); }} testID="account-photo-change">
                    <Text style={styles.photoLink}>{photoBusy ? "Saving…" : session?.user.image ? "Change photo" : "Add photo"}</Text>
                  </Pressable>
                  {session?.user.image && !photoBusy ? (
                    <Pressable
                      accessibilityRole="button"
                      hitSlop={6}
                      id={webTestID("account-photo-remove")}
                      onPress={() => { void changePhoto(removeAvatar, "PHOTO REMOVED"); }}
                      testID="account-photo-remove"
                    >
                      <Text style={styles.photoLink}>Remove</Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
            </View>
            <SmallGoldButton label="DONE" onPress={close} testID="account-done" />
          </View>

          {photoError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{photoError}</Text> : null}

          <Field
            autoCapitalize="words"
            autoCorrect={false}
            error={nameError ?? (nameFailed ? "Couldn’t save your name. Try again." : undefined)}
            hint="Other players see this at the table."
            label="Display name"
            labelEnd={nameSaved && !nameError ? <Text style={styles.saved}>✓ SAVED</Text> : undefined}
            onBlur={() => { void commitName(); }}
            onChangeText={(value) => {
              setName(value);
              setNameSaved(false);
            }}
            onSubmitEditing={() => { void commitName(); }}
            placeholder="Shown at the table"
            returnKeyType="done"
            testID="account-display-name"
            value={name}
          />

          {badges.some((badge) => badge.won) ? (
            <View style={styles.section} testID="account-story-badges">
              <SectionLabel>Story badges</SectionLabel>
              <View style={styles.badges}>
                {badges.map((badge) => (
                  <BadgeMedal key={badge.id} badge={badge} size={36} />
                ))}
              </View>
            </View>
          ) : null}

          {providers ? (
            <View style={styles.section}>
              <SectionLabel>Sign-in</SectionLabel>
              <Panel>
                {providers.includes("credential") ? (
                  <Row caption={email ?? "Email and password"} end={<FeltPill label="SIGNED IN" />} title="Email" />
                ) : null}
                {GAME_CENTER_AVAILABLE || providers.includes("game-center")
                  ? linkRow(
                      "game-center",
                      { caption: "Linked. Your progress follows you to any iPhone." },
                      { caption: "Link to keep your progress on any iPhone." },
                    )
                  : null}
                {(["google", "apple"] as const)
                  .filter((provider) => providers.includes(provider) || SOCIAL_PROVIDERS.includes(provider))
                  .map((provider) =>
                    linkRow(
                      provider,
                      { caption: `Linked. You can sign in with ${LOGIN_METHODS[provider]} too.` },
                      { caption: `Link to sign in with ${LOGIN_METHODS[provider]} too.` },
                    ),
                  )}
              </Panel>
              {linkError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{linkError}</Text> : null}
            </View>
          ) : null}

          <View style={styles.section}>
            <SectionLabel>Table on this device</SectionLabel>
            <Panel>
              <Row
                title="3D table"
                caption="Practice and online games"
                end={
                  <CardSwitch
                    label="3D table"
                    onChange={(on) => { setTable3D(on); flash("SAVED"); }}
                    testID="table-3d"
                    value={table3D}
                  />
                }
              />
              {SHOW_REGULAR_JUG ? (
                <Row
                  title="Jug sounds"
                  caption={table3D ? "Sips and knocks on the wood" : "Available with the 3D table"}
                  end={
                    <CardSwitch
                      disabled={!table3D}
                      label="Jug sounds"
                      onChange={(on) => { setJugSounds(on); flash("SAVED"); }}
                      testID="jug-sounds"
                      value={table3D && jugSounds}
                    />
                  }
                />
              ) : null}
            </Panel>
          </View>

          {isGuest ? null : <NotificationSettings onSaved={() => flash("SAVED")} />}

          <Pressable
            accessibilityRole="link"
            hitSlop={8}
            onPress={() => { void openBrowserAsync(`${webOrigin()}/privacy`).catch(() => {}); }}
            style={styles.deleteLink}
            testID="account-privacy-policy"
          >
            <Text style={styles.photoLink}>Privacy policy</Text>
          </Pressable>

          {privacyChoices ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => { void showPrivacyOptions().catch(() => {}); }}
              style={styles.deleteLink}
              testID="account-privacy-choices"
            >
              <Text style={styles.photoLink}>Privacy choices</Text>
            </Pressable>
          ) : null}

          {/* Waits on the sign-in methods, which guests never load: they have no account to delete. */}
          {providers ? (
            <View style={styles.danger}>
              {deleting ? (
                <DeleteAccount onBack={() => setDeleting(false)} onDeleted={onDismiss} providers={providers} />
              ) : (
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setDeleting(true)} style={styles.deleteLink} testID="account-delete">
                  <Text style={styles.deleteLabel}>Delete account</Text>
                </Pressable>
              )}
            </View>
          ) : null}
        </ScrollView>

        {tag ? (
          <Animated.View
            accessibilityLiveRegion="polite"
            entering={FadeInUp.springify().damping(14)}
            exiting={FadeOut.duration(200)}
            key={tag.id}
            pointerEvents="none"
            style={styles.tagSlot}
          >
            <View style={styles.tag}>
              <Text accessibilityRole="alert" style={styles.tagLabel} testID="account-tag">{tag.text}</Text>
            </View>
          </Animated.View>
        ) : null}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: "rgba(4, 6, 14, 0.6)", bottom: 0, left: 0, position: "absolute", right: 0, top: 0 },
  sheet: {
    alignSelf: "center",
    borderTopColor: "#c4743a",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 4,
    bottom: 0,
    boxShadow: "0px -14px 40px rgba(0, 0, 0, 0.6)",
    maxWidth: layout.maxContentWidth,
    overflow: "hidden",
    position: "absolute",
    width: "100%",
  },
  content: { gap: 18, paddingHorizontal: 20, paddingTop: 12 },
  handle: { alignSelf: "center", backgroundColor: "rgba(122, 86, 52, 0.3)", borderRadius: 3, height: 5, width: 42 },
  header: { alignItems: "center", flexDirection: "row", gap: 12 },
  avatar: {
    alignItems: "center",
    backgroundColor: "#d4a24c",
    borderColor: "#e0974a",
    borderRadius: 32,
    borderWidth: 3,
    boxShadow: "0px 3px 0px #6b3416",
    height: 64,
    justifyContent: "center",
    overflow: "hidden",
    width: 64,
  },
  initial: { color: "#2a1906", fontFamily: fonts.arcade, fontSize: 28 },
  busy: { opacity: 0.5 },
  photoLinks: { flexDirection: "row", gap: 14 },
  photoLink: { color: paper.body, fontFamily: fonts.rubikSemiBold, fontSize: 13, textDecorationLine: "underline" },
  titleBlock: { flex: 1, gap: 5, minWidth: 0 },
  title: { color: paper.ink, fontFamily: fonts.arcade, fontSize: 26, lineHeight: 28 },
  subtitle: { color: paper.body, fontFamily: fonts.rubik, fontSize: 13 },
  saved: { color: "#2f7a52", fontFamily: fonts.rubikSemiBold, fontSize: 12, letterSpacing: 0.72 },
  section: { gap: 6 },
  badges: { flexDirection: "row", gap: 10 },
  error: { color: paper.error, fontFamily: fonts.rubikMedium, fontSize: 13, lineHeight: 18 },
  danger: { paddingTop: 6 },
  deleteLink: { alignSelf: "center", paddingHorizontal: 12, paddingVertical: 8 },
  deleteLabel: {
    color: paper.error,
    fontFamily: fonts.rubikSemiBold,
    fontSize: 14,
    textDecorationLine: "underline",
  },
  tagSlot: { alignItems: "center", left: 0, position: "absolute", right: 0, top: 10 },
  tag: {
    backgroundColor: FELT.face,
    borderColor: FELT.edge,
    borderRadius: 999,
    borderWidth: 2,
    boxShadow: "0px 6px 14px rgba(0, 0, 0, 0.45)",
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  tagLabel: { color: FELT.ink, fontFamily: fonts.arcade, fontSize: 14, letterSpacing: 0.7 },
});
